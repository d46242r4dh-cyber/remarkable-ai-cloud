// Agent 11 O-N1 remediation (owner decision): a page the document lists but whose native page file is ABSENT is
// MISSING (content unknown), never blank. It suspends ANSWER and refuses UNLOCK AI for the whole document; LOCK AI
// still passes; nothing is created, raised or invented. A page file that holds no ink is a CONFIRMED blank page.
// Synthetic archives built in memory only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readNativeDocument, RMDOC_LIMITS } from '../../../prototypes/agent11/nativeDocument.ts';
import { assessNativeDocument, nativeActivationPolicy, gateNativeActivations } from '../../../prototypes/agent11/nativeActivation.ts';
import { toVariableInput } from '../../../prototypes/agent11/nativeIntegration.ts';
import { buildRmdoc, nodeInflate, synPage, SYN_DOC, type SynPageSpec, type ZEntry } from '../../fixtures/agent11/rmdocWriter.ts';
import { writeRmV6, type WPage } from '../../fixtures/agent11/rmV6Writer.ts';

const INK: WPage = { layers: [{ lines: [{ points: [{ x: -100, y: 100 }, { x: 0, y: 140 }] }] }] };
const BLANK: WPage = { layers: [{ lines: [] }] };                                   // a page file with no ink
const ERASED: WPage = { layers: [{ lines: [{ points: [{ x: 0, y: 0 }, { x: 5, y: 5 }], deleted: true }] }] };
const inked: SynPageSpec = { ink: INK }, missing: SynPageSpec = {}, blank: SynPageSpec = { ink: BLANK };
const assess = (pages: SynPageSpec[], extra: ZEntry[] = []) => assessNativeDocument(readNativeDocument(buildRmdoc({ pages, extraEntries: extra }).bytes, { documentId: SYN_DOC, inflate: nodeInflate }));
const ev = (kind: 'ANSWER' | 'LOCK_AI' | 'UNLOCK_AI', pageIndex: number, confidence = 0.97) => Object.freeze({ kind, pageIndex, confidence, ledgerKey: `syn-${kind}-${pageIndex}` });
const ALL = [ev('ANSWER', 0), ev('LOCK_AI', 0, 0.91), ev('UNLOCK_AI', 0, 0.99)];

function expectSuspended(a: ReturnType<typeof assess>, reasons: string[]) {
  assert.equal(a.complete, false);
  const pol = nativeActivationPolicy(a);
  assert.deepEqual([pol.answer, pol.unlock, pol.lock], ['suspended', 'refused', 'honoured']);
  for (const r of reasons) assert.ok(pol.reasons.includes(r), `${r} in ${pol.reasons.join(',')}`);
  const g = gateNativeActivations(ALL, a);
  assert.deepEqual(g.passed, [ALL[1]], 'only LOCK AI passes, the same object, confidence unchanged');
  assert.deepEqual(g.withheld.map((w) => [w.event, w.reason]), [[ALL[0], 'answer-suspended:document-incomplete'], [ALL[2], 'unlock-refused:document-incomplete']]);
  assert.equal(g.passed.length + g.withheld.length, ALL.length, 'no event created');
}

describe('O-N1: a missing page file is unknown, never blank', () => {
  for (const [where, pages, idx] of [
    ['first', [missing, inked, inked], 0], ['middle', [inked, missing, inked], 1], ['final', [inked, inked, missing], 2],
  ] as const) {
    test(`missing ${where} page file: status missing, not blank, document suspended`, () => {
      const a = assess([...pages]);
      const p = a.pages[idx]!;
      assert.deepEqual([p.status, p.blank, p.strokes, p.page, p.ink, [...p.reasons]], ['missing', false, 0, null, null, ['no-page-file']], 'no content invented');
      assert.ok(a.pages.filter((q) => q.index !== idx).every((q) => q.status === 'complete' && !q.blank));
      expectSuspended(a, [`page-${idx}:no-page-file`]);
    });
  }
  test('several missing pages are each reported', () => {
    const a = assess([missing, inked, missing, missing]);
    assert.deepEqual(a.pages.map((p) => p.status), ['missing', 'complete', 'missing', 'missing']);
    expectSuspended(a, ['page-0:no-page-file', 'page-2:no-page-file', 'page-3:no-page-file']);
  });
  test('a valid ANSWER on a complete page is withheld while another page is missing', () => {
    const a = assess([inked, missing]);
    const g = gateNativeActivations([ev('ANSWER', 0, 0.99)], a);
    assert.deepEqual([g.passed.length, g.withheld[0]!.reason, g.withheld[0]!.event.confidence], [0, 'answer-suspended:document-incomplete', 0.99]);
  });
  test('LOCK AI on any page passes unchanged while a page is missing (also on the missing page index)', () => {
    const a = assess([inked, missing]);
    const locks = [ev('LOCK_AI', 0, 0.8), ev('LOCK_AI', 1, 0.7)];
    assert.deepEqual(gateNativeActivations(locks, a).passed, locks);
  });
  test('evaluation (variables, recalculation) is refused while a page is missing', () => {
    const a = assess([inked, missing]);
    const v = toVariableInput(a, [{ pageIndex: 0, calibrated: true, lines: [{ kind: 'math', bbox: { x: 0, y: 0, width: 445, height: 594 }, candidates: [{ content: 'm = 5 kg', score: 0.99 }] }] }]);
    assert.deepEqual([v.evaluate, v.reasons.includes('document-incomplete')], [false, true]);
  });
});

describe('confirmed blank pages stay distinguishable from missing pages', () => {
  test('an explicit blank page file is complete and blank; the document is complete and ANSWER passes', () => {
    const a = assess([inked, blank, blank]);
    assert.deepEqual(a.pages.map((p) => [p.status, p.blank, p.strokes]), [['complete', false, 1], ['complete', true, 0], ['complete', true, 0]]);
    assert.equal(a.complete, true);
    assert.deepEqual(gateNativeActivations(ALL, a).passed, ALL);
  });
  test('blank (read, no ink) and missing (no file) differ in status, flag, reasons and policy', () => {
    const b = assess([inked, blank]).pages[1]!, m = assess([inked, missing]).pages[1]!;
    assert.deepEqual([b.status, b.blank, [...b.reasons]], ['complete', true, []]);
    assert.deepEqual([m.status, m.blank, [...m.reasons]], ['missing', false, ['no-page-file']]);
    assert.notDeepEqual(nativeActivationPolicy(assess([inked, blank])), nativeActivationPolicy(assess([inked, missing])));
  });
  test('a page whose ink was all erased is a confirmed blank page (the file says so)', () => {
    const p = assess([{ ink: ERASED }]).pages[0]!;
    assert.deepEqual([p.status, p.blank, p.page!.deletedItems], ['complete', true, 1]);
  });
});

describe('corrupt and incomplete page files', () => {
  const file = (bytes: Uint8Array): ZEntry[] => [{ name: `${SYN_DOC}/${synPage(1)}.rm`, data: bytes }];
  const good = writeRmV6(INK);
  for (const [name, bytes, status, reason] of [
    ['garbage', Uint8Array.from([1, 2, 3]), 'unreadable', 'RM_FORMAT'],
    ['truncated page', good.subarray(0, good.length - 5), 'unreadable', 'RM_FORMAT'],
    ['empty file', new Uint8Array(0), 'unreadable', 'RM_FORMAT'],
    ['unknown block', writeRmV6({ ...INK, unknownBlock: true }), 'incomplete', 'block-0x2a'],
    ['typed text', writeRmV6({ ...INK, typedText: true }), 'incomplete', 'typed-text'],
  ] as const) {
    test(`${name}: ${status}, never blank, document suspended`, () => {
      const a = assess([inked, missing], file(bytes));
      const p = a.pages[1]!;
      assert.deepEqual([p.status, p.blank, p.reasons.includes(reason)], [status, false, true]);
      expectSuspended(a, [`page-1:${reason}`]);
    });
  }
});

describe('complete documents', () => {
  test('every listed page has a complete page file: nothing is withheld', () => {
    const a = assess([inked, inked, blank]);
    assert.equal(a.complete, true);
    const pol = nativeActivationPolicy(a);
    assert.deepEqual([pol.answer, pol.unlock, [...pol.reasons]], ['allowed', 'allowed', []]);
    assert.deepEqual(gateNativeActivations(ALL, a), { passed: ALL, withheld: [] });
  });
});

describe('memory floor: point, stroke and block budgets per document (Agent 6 S9-NR2, NR2b)', () => {
  const doc = readNativeDocument(buildRmdoc({ pages: [inked, inked, inked] }).bytes, { documentId: SYN_DOC, inflate: nodeInflate });
  const BIG = { maxDocumentPoints: 1e9, maxDocumentLines: 1e9, maxDocumentBlocks: 1e9 };
  const blocksPerPage = assessNativeDocument(doc).pages[0]!.page!.blocks;
  for (const [name, lim] of [['points', { ...BIG, maxDocumentPoints: 5 }], ['strokes', { ...BIG, maxDocumentLines: 2 }], ['blocks', { ...BIG, maxDocumentBlocks: 2 * blocksPerPage + 1 }]] as const) {
    test(`${name}: a page beyond the document budget is unreadable (TOO_LARGE), never cut short; ANSWER suspended, LOCK AI passes`, () => {
      const a = assessNativeDocument(doc, undefined, lim);   // each page: 1 stroke of 2 points
      assert.deepEqual(a.pages.map((p) => [p.status, p.strokes]), [['complete', 1], ['complete', 1], ['unreadable', 0]]);
      assert.deepEqual([...a.pages[2]!.reasons], ['TOO_LARGE']);
      expectSuspended(a, ['page-2:TOO_LARGE']);
    });
  }
  test('within the budget nothing changes', () => {
    assert.equal(assessNativeDocument(doc, undefined, { maxDocumentPoints: 6, maxDocumentLines: 3, maxDocumentBlocks: 3 * blocksPerPage }).complete, true);
    assert.equal(assessNativeDocument(doc).complete, true);
  });
});

describe('memory floor: the default budgets (Agent 6 S9-NR2b archive shape)', () => {
  test('deleted-item markers beyond the block budget: refused by the header pre-scan; ANSWER suspended', () => {
    const a = assess([{ ink: { layers: [{ lines: [] }], tombstones: RMDOC_LIMITS.maxDocumentBlocks } }, inked]);
    assert.deepEqual(a.pages.map((p) => p.status), ['unreadable', 'unreadable']);
    expectSuspended(a, ['page-0:TOO_LARGE']);
  });
  test('one-point strokes beyond the stroke budget: refused by the header pre-scan, never parsed; ANSWER suspended', () => {
    const many: WPage = { layers: [{ lines: Array.from({ length: RMDOC_LIMITS.maxDocumentLines + 1 }, (_, i) => ({ points: [{ x: (i % 1000) - 500, y: 1 }] })) }] };
    const a = assess([{ ink: many }, inked]);
    assert.deepEqual(a.pages.map((p) => [p.status, [...p.reasons]]), [['unreadable', ['TOO_LARGE']], ['unreadable', ['TOO_LARGE']]], 'budget spent: later pages build nothing');
    expectSuspended(a, ['page-0:TOO_LARGE', 'page-1:TOO_LARGE']);
  });
  test('page files kept with the document are bounded in total; a background PDF is not kept', () => {
    const spec = { pages: [inked, inked] };
    const one = buildRmdoc(spec).entries.find((e) => e.name.endsWith('.rm'))!.data.length;
    const read = (max: number) => readNativeDocument(buildRmdoc(spec).bytes, { documentId: SYN_DOC, inflate: nodeInflate, limits: { ...RMDOC_LIMITS, maxDocumentPageBytes: max } });
    assert.equal(read(2 * one).pages.length, 2);
    assert.throws(() => read(2 * one - 1), (e: unknown) => (e as { code?: string }).code === 'TOO_LARGE');
    assert.deepEqual([RMDOC_LIMITS.maxDocumentPoints, RMDOC_LIMITS.maxDocumentLines, RMDOC_LIMITS.maxDocumentBlocks, RMDOC_LIMITS.maxDocumentPageBytes], [400_000, 12_000, 40_000, 24 * 1048576]);
  });
  test('entries are handed over as they are inflated; only what the visitor keeps is retained (S9-NR2d)', async () => {
    const { readZipStrict } = await import('../../../prototypes/agent11/nativeDocument.ts');
    const b = buildRmdoc({ pages: [inked], backgroundPdf: true });
    const seen: string[] = [];
    assert.deepEqual(readZipStrict(b.bytes, nodeInflate, RMDOC_LIMITS, (name) => { seen.push(name); return false; }), []);
    assert.deepEqual(seen.sort(), b.entries.map((e) => e.name).sort());
    assert.equal(readZipStrict(b.bytes, nodeInflate).length, b.entries.length, 'without a visitor every entry is returned');
  });
});
