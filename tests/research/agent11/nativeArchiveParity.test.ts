// EXPERIMENTAL — Agent 11 cross-check of Agent 1's .rmdoc reader (readNativeNotebook; A1 b235022 for #5 S9-NR3,
// updated for A1 dc8c303, #21 X1-X3) against Agent 11's reader and page assessment, on synthetic archives built in memory.
// It runs only in the combined tree, where src/extraction/nativeNotebook.ts with readNativeNotebook is present.
// On the Agent 11 branch alone every test is SKIPPED (reason given). Agreement is asserted; the known divergences
// are pinned as DIVERGENCE tests so that a change on either side is noticed and re-reviewed.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readNativeDocument } from '../../../prototypes/agent11/nativeDocument.ts';
import { assessNativeDocument } from '../../../prototypes/agent11/nativeActivation.ts';
import { parseRmV6 } from '../../../prototypes/agent11/nativeNotebook.ts';
import { toVariableInput } from '../../../prototypes/agent11/nativeIntegration.ts';
import { writeRmV6, type WPage } from '../../fixtures/agent11/rmV6Writer.ts';
import * as RMDOC from '../../fixtures/agent11/rmdocWriter.ts';
import { buildRmdoc, nodeInflate, SYN_DOC, type SynDocSpec } from '../../fixtures/agent11/rmdocWriter.ts';

async function load(rel: string): Promise<any> {
  try { return await import(new URL(rel, import.meta.url).href); } catch (e) {
    if ((e as { code?: string }).code === 'ERR_MODULE_NOT_FOUND') return null;
    throw e;
  }
}
const A1 = await load('../../../src/extraction/nativeNotebook.ts');
const skip = A1 === null || typeof A1.readNativeNotebook !== 'function' ? "Agent 1's readNativeNotebook is not in this tree (runs in the combined tree)" : false;
/** X1-X3 tests need A1 dc8c303 or later (stats.anchoredGroups, orderCertain). */
const skipX = skip !== false ? skip : !('orderCertain' in A1.parseRmV6(writeRmV6({ layers: [{ lines: [] }] }))) ? 'Agent 1 reader predates dc8c303 (#21 X1-X3)' : false;

const ln = (x: number, n = 2) => ({ points: Array.from({ length: n }, (_, i) => ({ x: x + i, y: 100 + i })) });
const ONE: WPage = { layers: [{ lines: [ln(1)] }] };
const a11 = (spec: SynDocSpec) => assessNativeDocument(readNativeDocument(buildRmdoc(spec).bytes, { documentId: SYN_DOC, inflate: nodeInflate })).pages.map((p) => p.status);
const a1 = (spec: SynDocSpec) => { const n = A1.readNativeNotebook(buildRmdoc(spec).bytes); return { pages: n.pages.map((p: { status: string }) => p.status), complete: n.complete }; };
/** Appends one block of the given type with an empty body to a page file. */
const withBlock = (b: Uint8Array, type: number) => { const o = new Uint8Array(b.length + 8); o.set(b); o.set([0, 0, 0, 0, 0, 1, 1, type], b.length); return o; };

describe("cross-check with Agent 1's .rmdoc reader (combined tree, A1 b235022)", () => {
  test('page status agrees: ink, explicit empty page file, missing page, typed text, unknown block', { skip }, () => {
    const rows: [SynDocSpec, string[], string[], boolean][] = [
      [{ pages: [{ ink: ONE }] }, ['complete'], ['ink'], true],
      [{ pages: [{ ink: { layers: [{ lines: [] }] } }] }, ['complete'], ['blank'], true],
      [{ pages: [{ ink: ONE }, {}] }, ['complete', 'missing'], ['ink', 'missing'], false],
      [{ pages: [{ ink: { ...ONE, typedText: true } }] }, ['incomplete'], ['incomplete'], false],
      [{ pages: [{ ink: { ...ONE, unknownBlock: true } }] }, ['incomplete'], ['incomplete'], false],
    ];
    for (const [spec, mine, theirs, complete] of rows) {
      assert.deepEqual(a11(spec), mine);
      assert.deepEqual(a1(spec), { pages: theirs, complete });
    }
  });

  test('archive shapes agree: legacy page list, deleted page with ink, extra members', { skip }, () => {
    for (const spec of [{ pages: [{ ink: ONE }], legacy: true }, { pages: [{ ink: ONE }, { ink: ONE, deleted: true }] }, { pages: [{ ink: ONE }], extras: true }] as SynDocSpec[]) {
      assert.deepEqual(a11(spec), ['complete']);
      assert.deepEqual(a1(spec), { pages: ['ink'], complete: true });
    }
  });

  test('over the document point budget: neither reader returns a partial page (A1 refuses the document)', { skip }, () => {
    const big: WPage = { layers: [{ lines: Array.from({ length: 70 }, (_, i) => ln(i, 2000)) }] };
    const spec: SynDocSpec = { pages: [{ ink: big }, { ink: big }, { ink: big }] };
    assert.equal(a11(spec)[2], 'unreadable');
    assert.throws(() => A1.readNativeNotebook(buildRmdoc(spec).bytes), (e: { code?: string }) => e.code === 'TOO_LARGE');
  });

  test('X1 agrees (A1 dc8c303): anchored groups, in field-7-only or reference 7-10 form, make the page incomplete', { skip: skipX }, () => {
    for (const anchoredLayer of [true, 'reference'] as const) {
      const spec: SynDocSpec = { pages: [{ ink: { ...ONE, layerLabels: true, anchoredLayer } }] };
      assert.deepEqual(a11(spec), ['incomplete']);
      assert.deepEqual(a1(spec), { pages: ['incomplete'], complete: false });
    }
  });

  test('X1 no false positive: labelled, visible layer nodes (fields 1-3, reference form) stay complete in both', { skip: skipX }, () => {
    const spec: SynDocSpec = { pages: [{ ink: { layers: [{ lines: [ln(1)] }, { lines: [ln(3)] }], layerLabels: true } }] };
    assert.deepEqual(a11(spec), ['complete']);
    assert.deepEqual(a1(spec), { pages: ['ink'], complete: true });
  });

  test('X1 fail closed: any other tree-node field (4, 5, 6, 11) makes the page incomplete in both', { skip: skipX }, () => {
    for (const extraNodeField of [4, 5, 6, 11]) {
      const spec: SynDocSpec = { pages: [{ ink: { ...ONE, layerLabels: true, extraNodeField } }] };
      assert.deepEqual(a11(spec), ['incomplete'], `A11 field ${extraNodeField}`);
      assert.deepEqual(a1(spec), { pages: ['incomplete'], complete: false }, `A1 field ${extraNodeField}`);
    }
  });

  test('X2 agrees (A1 dc8c303): a highlight-glyph block (0x03) makes the page incomplete', { skip: skipX }, () => {
    const bytes = withBlock(writeRmV6(ONE), 0x03);
    assert.deepEqual(parseRmV6(bytes).integrity.reasons, ['highlight-glyph']);
    assert.equal(A1.parseRmV6(bytes).stats.glyphBlocks, 1);
    const doc = buildRmdoc({ pages: [{ ink: ONE }] });
    const rm = doc.entries.find((e) => e.name.endsWith('.rm'))!;
    rm.data = withBlock(rm.data, 0x03);
    const { zipEntries } = RMDOC;
    const n = A1.readNativeNotebook(zipEntries(doc.entries));
    assert.deepEqual([n.pages[0].status, n.complete], ['incomplete', false]);
  });

  test('X3 agrees on refusal: strokes in two layers are order-uncertain in both, whatever the file order', { skip: skipX }, () => {
    for (const fileOrder of [[0, 1], [1, 0]]) {
      const p: WPage = { layers: [{ lines: [ln(1)] }, { lines: [ln(3)] }], fileOrder };
      assert.equal(A1.parseRmV6(writeRmV6(p)).orderCertain, false);
      const v = toVariableInput(assessNativeDocument(readNativeDocument(buildRmdoc({ pages: [{ ink: p }] }).bytes, { documentId: SYN_DOC, inflate: nodeInflate })),
        [{ pageIndex: 0, calibrated: true, lines: [{ kind: 'math', bbox: { x: 0, y: 0, width: 445, height: 594 }, candidates: [{ content: 'm = 4', score: 0.99 }] }] }]);
      assert.equal(v.reasons.includes('page-0:order-ambiguous'), true);
    }
    // The emitted order still differs (A1 file appearance, A11 scene tree); both mark it uncertain, so neither is used.
    const p: WPage = { layers: [{ lines: [ln(1)] }, { lines: [ln(3)] }], fileOrder: [1, 0] };
    assert.deepEqual(A1.parseRmV6(writeRmV6(p)).strokes.map((s: { xy: Float64Array }) => s.xy[0]), [3, 1]);
    assert.deepEqual(parseRmV6(writeRmV6(p)).lines.map((l) => l.points[0]!.x), [1, 3]);
  });

  test('X3 edge: an empty layer leaves order certain in both; a layer holding only erased strokes is uncertain in A1 only (stricter, safe)', { skip: skipX }, () => {
    const empty: WPage = { layers: [{ lines: [ln(1), ln(2)] }, { lines: [] }] };
    assert.equal(A1.parseRmV6(writeRmV6(empty)).orderCertain, true);
    const erased: WPage = { layers: [{ lines: [ln(1), ln(2)] }, { lines: [{ ...ln(3), deleted: true }] }] };
    assert.equal(A1.parseRmV6(writeRmV6(erased)).orderCertain, false);
  });

  test('DIVERGENCE (known, #12 N1): A1 reports no stroke-order ties; A11 counts them', { skip }, () => {
    const p: WPage = { layers: [{ lines: [ln(1), { ...ln(2), seqLeft: -1 }] }] };
    assert.equal(parseRmV6(writeRmV6(p)).order.ties, 1);
    assert.equal('ties' in A1.parseRmV6(writeRmV6(p)).stats, false);
  });
});
