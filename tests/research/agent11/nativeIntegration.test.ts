// Agent 11 native integration adapters: branch tests. Synthetic documents built in memory only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readNativeDocument } from '../../../prototypes/agent11/nativeDocument.ts';
import { assessNativeDocument } from '../../../prototypes/agent11/nativeActivation.ts';
import { linkLinesToInk, writingOrder, contextByWritingTime, toVariableInput, recalculationRequest, toNativeSearchRecord, UNSCORED_CONFIDENCE, type NativeRecognizedPage, type NativeLineReading } from '../../../prototypes/agent11/nativeIntegration.ts';
import { SearchServiceV3 } from '../../../prototypes/agent11/searchV3.ts';
import { PrototypeError } from '../../../prototypes/agent11/common.ts';
import { buildRmdoc, nodeInflate, synPage, SYN_DOC } from '../../fixtures/agent11/rmdocWriter.ts';
import type { WLine, WPage } from '../../fixtures/agent11/rmV6Writer.ts';

const E2 = { widthPt: 445, heightPt: 594 };
const k = 1404 / E2.widthPt;
/** A short horizontal pen stroke at page point (x, y), written in screen units. */
const stroke = (x: number, y: number): WLine => ({ points: [{ x: x * k - 702, y: y * k }, { x: (x + 12) * k - 702, y: y * k }] });
// Writing order: line A (y 100) strokes 0,1; line B (y 200) strokes 2,3; A amended (stroke 4); line C squeezed ABOVE A (y 50), written last (5).
const INK: WPage = { layers: [{ lines: [stroke(30, 100), stroke(60, 100), stroke(30, 200), stroke(60, 200), stroke(90, 100), stroke(30, 50)] }] };
const box = (y: number) => ({ x: 20, y: y - 10, width: 200, height: 20 });
const line = (y: number, content: string, extra: Partial<NativeLineReading> = {}): NativeLineReading => ({ kind: 'math', bbox: box(y), candidates: [{ content }], ...extra });
const A = line(100, 'm = 5 kg'), B = line(200, 'a = 2 m/s^2'), C = line(50, 'm = 4 kg (corrected)');
const page = (lines: NativeLineReading[], calibrated = false): NativeRecognizedPage => ({ pageIndex: 0, calibrated, lines });

function assess(second?: WPage, ink: WPage = INK) {
  const d = buildRmdoc({ pages: second === undefined ? [{ ink }] : [{ ink }, { ink: second }] });
  return assessNativeDocument(readNativeDocument(d.bytes, { documentId: SYN_DOC, inflate: nodeInflate }), E2);
}

describe('linking recognized lines to native ink (writing time, revisions)', () => {
  test('strokes go to their lines; writing order; a later addition to a line is a revision', () => {
    const a = assess();
    const linked = linkLinesToInk(page([A, B, C]), a.pages[0]!.ink!, synPage(0));
    assert.deepEqual(linked.map((l) => [...l.strokes]), [[0, 1, 4], [2, 3], [5]]);
    assert.deepEqual(linked.map((l) => l.sessions), [2, 1, 1]);
    assert.deepEqual([...linked[0]!.amendedAfter], [1], 'line A was amended after line B was written');
    assert.deepEqual(writingOrder(linked), [0, 1, 2], 'C is last although it is highest on the page');
  });
  test('line ids are stable for the same ink across exports and change when the ink changes', () => {
    const id = (w: WPage) => linkLinesToInk(page([A, B, C]), assess(undefined, w).pages[0]!.ink!, synPage(0)).map((l) => l.lineId);
    assert.deepEqual(id(INK), id(INK));
    const moved: WPage = { layers: [{ lines: [...INK.layers[0]!.lines.slice(0, 5), stroke(31, 50)] }] };
    const [x, y] = [id(INK), id(moved)];
    assert.deepEqual(x.slice(0, 2), y.slice(0, 2));
    assert.notEqual(x[2], y[2]);
    assert.ok(x.every((s) => s.startsWith(`${synPage(0)}:`)));
  });
  test('context by writing time: everything written before the command, most recent first', () => {
    const linked = linkLinesToInk(page([A, B, C]), assess().pages[0]!.ink!, synPage(0));
    const c = contextByWritingTime(linked, 2);
    assert.deepEqual([[...c.before], [...c.after]], [[0, 1], []]);
    const b = contextByWritingTime(linked, 1);
    assert.deepEqual([[...b.before], [...b.after]], [[0], [2]]);
    assert.throws(() => contextByWritingTime(linkLinesToInk(page([A, B, C, line(400, 'x')]), assess().pages[0]!.ink!, synPage(0)), 3), PrototypeError);
  });
});

describe('variables and recalculation (Agent 3 input), gated', () => {
  test('writing order, stable ids, placeholder confidence when uncalibrated, real score only when calibrated', () => {
    const v = toVariableInput(assess(), [page([A, B, C])]);
    assert.equal(v.evaluate, true);
    assert.deepEqual(v.lines.map((l) => l.text), ['m = 5 kg', 'a = 2 m/s^2', 'm = 4 kg (corrected)'], 'the correction comes last');
    assert.ok(v.lines.every((l) => l.confidence === UNSCORED_CONFIDENCE && l.page === 0 && l.lineId!.startsWith(synPage(0))));
    const cal = toVariableInput(assess(), [page([{ ...A, candidates: [{ content: 'm = 5 kg', score: 0.93 }] }, B, C], true)]);
    assert.deepEqual(cal.lines.map((l) => l.confidence), [0.93, UNSCORED_CONFIDENCE, UNSCORED_CONFIDENCE], 'calibrated but unscored stays the placeholder');
  });
  test('a result-changing or unsupported alternative blocks evaluation and asks for clarification', () => {
    const amb = { ...B, candidates: [{ content: 'a = 2 m/s^2' }, { content: 'a = z m/s^2', ambiguityClass: 'result-changing' as const }] };
    const v = toVariableInput(assess(), [page([A, amb, C])]);
    assert.equal(v.evaluate, false);
    assert.deepEqual(v.clarify.map((c) => c.line), [1]);
    assert.equal(v.lines.length, 3, 'all lines still go to Agent 3 for display');
    const eq = { ...B, candidates: [{ content: 'a = 2 m/s^2' }, { content: 'a = 2 m s^-2', ambiguityClass: 'equivalent' as const }] };
    assert.equal(toVariableInput(assess(), [page([A, eq, C])]).evaluate, true, 'an equivalent alternative does not block');
  });
  test('an incomplete page anywhere blocks evaluation (coverage gates everything that evaluates)', () => {
    const v = toVariableInput(assess({ ...INK, typedText: true }), [page([A, B, C])]);
    assert.deepEqual([v.evaluate, [...v.reasons]], [false, ['document-incomplete']]);
  });
  test('crossed-out lines and diagrams are never definitions; a line with no ink blocks evaluation', () => {
    const v = toVariableInput(assess(), [page([A, B, { ...C, struck: true }, { ...line(300, 'graph'), kind: 'diagram' }])]);
    assert.deepEqual([v.lines.length, v.excluded.struck, v.excluded.diagram], [2, 1, 1]);
    const w = toVariableInput(assess(), [page([A, B, C, line(400, 'x = 1')])]);
    assert.deepEqual([w.evaluate, [...w.reasons]], [false, ['page-0:line-without-ink']]);
  });
  test('recalculation: never automatic; refused unless evaluation is safe; otherwise only a request for a proposal', () => {
    const ok = toVariableInput(assess(), [page([A, B, C])]);
    assert.deepEqual(recalculationRequest(ok, { symbol: 'm', text: 'm = 6 kg' }, 'automatic'), { status: 'refused', reasons: ['automatic-recalculation-disabled'] });
    assert.equal(recalculationRequest(ok, { symbol: 'm', text: 'm = 6 kg' }, 'answer-command').status, 'ready');
    const bad = toVariableInput(assess({ ...INK, unknownBlock: true }), [page([A, B, C])]);
    assert.deepEqual(recalculationRequest(bad, { symbol: 'm', text: 'm = 6 kg' }, 'answer-command'), { status: 'refused', reasons: ['document-incomplete'] });
  });
});

describe('search records from native pages', () => {
  const ALL = { principal: 'owner', notebooks: ['nb_syn_native'] };
  const meta = { notebook: 'nb_syn_native', date: '2026-12-15', source: 'note' as const, subject: 'physics' as const };
  test('stable native page key; alternatives searchable but flagged and shown as the primary reading', () => {
    const amb = { ...line(100, 'momentum p = m v', { kind: 'text' }), candidates: [{ content: 'momentum p = m v', score: 0.9 }, { content: 'momentvm impulse', ambiguityClass: 'result-changing' as const }] };
    const r = toNativeSearchRecord(assess(), page([amb, { ...B, struck: true }], true), meta);
    assert.equal(r.record.pageKey, `nat-${synPage(0)}`);
    assert.deepEqual([r.record.blocks.length, r.skipped, r.documentComplete], [2, 1, true]);
    const s = new SearchServiceV3(); s.optIn('nb_syn_native'); s.upsert(r.record);
    const direct = s.search('momentum', {}, ALL);
    assert.equal(direct.length, 1); assert.equal(direct[0]!.viaAlternative, undefined);
    assert.equal(s.search('impulse', {}, ALL).length, 0, 'alternatives are uncertain: hidden by default');
    const alt = s.search('impulse', { includeUncertain: true }, ALL);
    assert.equal(alt.length, 1);
    assert.deepEqual([alt[0]!.viaAlternative, alt[0]!.uncertain, alt[0]!.excerpt.includes('impulse')], [true, true, false]);
  });
  test('an alternative must point at an earlier primary block', () => {
    const s = new SearchServiceV3(); s.optIn('nb_syn_native');
    const r = toNativeSearchRecord(assess(), page([A]), meta).record;
    assert.throws(() => s.upsert({ ...r, blocks: [{ kind: 'math', content: 'x', confidence: 0.5, alternativeOf: 0 }] }), PrototypeError);
  });
});

describe('templates on the native route (identification, no ink masking)', async () => {
  const { identifyNativeTemplates } = await import('../../../prototypes/agent11/nativeTemplates.ts');
  const { buildTemplate3 } = await import('../../../prototypes/agent11/templatesV3.ts');
  const { createHash } = await import('node:crypto');
  const { PLACEHOLDER_PDF } = await import('../../fixtures/agent11/rmdocWriter.ts');
  const tpl = buildTemplate3({ kind: 'practice-exam' });
  const reg = [{ pdfSha256: createHash('sha256').update(PLACEHOLDER_PDF).digest('hex'), template: tpl }];
  const doc = (spec: Parameters<typeof buildRmdoc>[0]) => readNativeDocument(buildRmdoc(spec).bytes, { documentId: SYN_DOC, inflate: nodeInflate });
  test('bridge template by background-PDF hash and page link; inserted and out-of-range pages are not guessed', () => {
    const m = identifyNativeTemplates(doc({ backgroundPdf: true, pages: [{ sourcePdfPage: 0, ink: INK }, {}, { sourcePdfPage: 99 }] }), reg);
    assert.deepEqual(m.map((x) => x.kind === 'none' ? x.reason : x.kind), ['bridge', 'inserted-page', 'page-out-of-range']);
    assert.equal(m[0]!.kind === 'bridge' ? m[0].page.identity.pageId : '', tpl.pages[0]!.identity.pageId);
  });
  test('an unregistered PDF is never taken for a bridge template; built-in templates are named only', () => {
    assert.deepEqual(identifyNativeTemplates(doc({ backgroundPdf: new Uint8Array([1, 2, 3]), pages: [{ sourcePdfPage: 0 }] }), reg).map((x) => x.kind === 'none' ? x.reason : x.kind), ['unregistered-pdf']);
    const b = identifyNativeTemplates(doc({ pages: [{ template: 'Lined' }, { template: 'Blank' }, {}] }), reg);
    assert.deepEqual(b.map((x) => (x.kind === 'built-in' ? x.name : x.kind)), ['Lined', 'none', 'none']);
    assert.throws(() => identifyNativeTemplates(doc({ pages: [{}] }), [{ pdfSha256: 'x', template: tpl }]), PrototypeError);
  });
});
