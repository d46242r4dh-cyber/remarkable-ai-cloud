// Agent 11: stroke-order certainty on native pages, and a cross-check against Agent 1's independent .rm parser.
// Concurrent inserts (two strokes with the same sequence neighbour) are ordered by an id convention, not by the file,
// so their writing order is uncertain: it is COUNTED (order.ties) and evaluation that depends on writing order is
// refused. Activation is unaffected (order does not enter the command detector). Synthetic bytes in memory only.
// Part 2 runs only in the combined tree, where Agent 1's src/extraction/nativeNotebook.ts (507b6ed) is present.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRmV6, nativeToPageInk } from '../../../prototypes/agent11/nativeNotebook.ts';
import { readNativeDocument } from '../../../prototypes/agent11/nativeDocument.ts';
import { assessNativeDocument, nativeActivationPolicy } from '../../../prototypes/agent11/nativeActivation.ts';
import { toVariableInput } from '../../../prototypes/agent11/nativeIntegration.ts';
import { writeRmV6, type WLine, type WPage } from '../../fixtures/agent11/rmV6Writer.ts';
import { buildRmdoc, nodeInflate, SYN_DOC } from '../../fixtures/agent11/rmdocWriter.ts';

const L = (x: number, tool = 17, p = 0.4): WLine => ({ tool, points: [{ x, y: 100, pressure: p }, { x: x + 3, y: 160, pressure: p + 0.2 }, { x, y: 220, pressure: p + 0.4 }] });
const LINEAR: WPage = { layers: [{ lines: [L(-300), L(-200), L(-100), L(0)] }] };
const TIE: WPage = { layers: [{ lines: [L(-300), L(-200), { ...L(-100), seqLeft: 0 }, L(0)] }] };

describe('stroke-order ties', () => {
  test('a linear page has no ties; concurrent inserts are counted, the order stays complete', () => {
    assert.deepEqual(parseRmV6(writeRmV6(LINEAR)).order, { basis: 'crdt-sequence', complete: true, ties: 0 });
    const t = parseRmV6(writeRmV6(TIE));
    assert.deepEqual([t.order.complete, t.order.ties, t.integrity.complete], [true, 1, true]);
    assert.equal(nativeToPageInk(t).orderTies, 1);
  });
  test('ordering is not quadratic: 50,000 concurrent deleted-item markers are read within 10 s (Agent 6 S9-NR2c)', () => {
    const bytes = writeRmV6({ layers: [{ lines: [L(0)] }], tombstones: 50_000 });
    const t = performance.now();
    const p = parseRmV6(bytes);
    const ms = performance.now() - t;
    assert.ok(ms < 10_000, `${Math.round(ms)} ms`);
    assert.deepEqual([p.deletedItems, p.lines.length, p.order.complete, p.order.ties > 0], [50_000, 1, true, true]);
  });
  test('a multi-layer page is treated like a tie: order-dependent evaluation refused, activation unaffected (#12 N2)', () => {
    const two: WPage = { layers: [{ lines: [L(-300), L(-200)] }, { lines: [L(-100)] }] };
    const v = toVariableInput(doc(two), reading);
    assert.deepEqual([v.evaluate, v.reasons.includes('page-0:order-ambiguous')], [false, true]);
    assert.equal(parseRmV6(writeRmV6(two)).order.ties, 0, 'no tie inside a layer');
    assert.equal(nativeActivationPolicy(doc(two)).answer, 'allowed');
  });
  test('an empty or fully erased second layer adds no strokes, so it creates no order ambiguity (#21)', () => {
    for (const two of [{ layers: [{ lines: [L(-300), L(-200)] }, { lines: [] }] }, { layers: [{ lines: [] }, { lines: [L(-300), L(-200)] }] },
      { layers: [{ lines: [L(-300), L(-200)] }, { lines: [{ ...L(-100), deleted: true }] }] }] as WPage[]) {
      assert.equal(toVariableInput(doc(two), reading).reasons.includes('page-0:order-ambiguous'), false);
    }
  });
  test('file order alone never creates a tie', () => {
    assert.equal(parseRmV6(writeRmV6({ ...LINEAR, fileOrder: [3, 1, 0, 2] })).order.ties, 0);
  });
  const doc = (page: WPage) => assessNativeDocument(readNativeDocument(buildRmdoc({ pages: [{ ink: page }] }).bytes, { documentId: SYN_DOC, inflate: nodeInflate }));
  const reading = [{ pageIndex: 0, calibrated: true, lines: [
    { kind: 'math' as const, bbox: { x: 0, y: 0, width: 445, height: 594 }, candidates: [{ content: 'm = 4 kg', score: 0.99 }] }] }];
  test('evaluation that relies on writing order is refused on a page with a tie; activation is unaffected', () => {
    const lin = toVariableInput(doc(LINEAR), reading), tie = toVariableInput(doc(TIE), reading);
    assert.equal(lin.reasons.includes('page-0:order-ambiguous'), false);
    assert.deepEqual([tie.evaluate, tie.reasons.includes('page-0:order-ambiguous')], [false, true]);
    assert.equal(nativeActivationPolicy(doc(TIE)).answer, 'allowed', 'order does not enter the command detector');
  });
});

async function load(rel: string): Promise<any> {
  try { return await import(new URL(rel, import.meta.url).href); } catch (e) {
    if ((e as { code?: string }).code === 'ERR_MODULE_NOT_FOUND') return null;
    throw e;
  }
}
const A1_NATIVE = await load('../../../src/extraction/nativeNotebook.ts');
const skip = A1_NATIVE === null ? 'partner module not in this tree (runs in the combined tree)' : false;

describe("cross-check with Agent 1's .rm parser (combined tree)", () => {
  const firstX = (p: WPage) => ({ a11: parseRmV6(writeRmV6(p)).lines.map((l) => l.points[0]!.x), a1: A1_NATIVE.parseRmV6(writeRmV6(p)).strokes.map((s: { xy: Float64Array }) => s.xy[0]) });
  test('same strokes, order, coordinates, pressure and width on single-layer pages (v1, v2, shuffled, deletions, tie)', { skip }, () => {
    for (const p of [LINEAR, TIE, { ...LINEAR, fileOrder: [3, 1, 0, 2] }, { ...LINEAR, pointVersion: 1 as const }, { layers: [{ lines: [L(0), { ...L(10), deleted: true }, L(20)] }] }]) {
      const a11 = parseRmV6(writeRmV6(p)).lines, a1 = A1_NATIVE.parseRmV6(writeRmV6(p)).strokes;
      assert.equal(a1.length, a11.length);
      a11.forEach((l, i) => {
        const s = a1[i];
        assert.deepEqual(Array.from(s.xy), l.points.flatMap((q) => [q.x, q.y]));
        assert.deepEqual(Array.from(s.pressure, (v: number) => +(v / 255).toFixed(4)), l.points.map((q) => +q.pressure.toFixed(4)));
        assert.deepEqual(Array.from(s.width), l.points.map((q) => q.width));
      });
    }
  });
  test('DIVERGENCE: with two layers, Agent 1 orders layers by first line in the file; Agent 11 by the scene tree (both mark the order uncertain from A1 dc8c303)', { skip }, () => {
    const p: WPage = { layers: [{ lines: [L(0), L(10)] }, { lines: [L(50), L(60)] }], fileOrder: [2, 3, 0, 1] };
    assert.deepEqual(firstX(p), { a11: [0, 10, 50, 60], a1: [50, 60, 0, 10] });
  });
  test('completeness — Agent 1 counts typed text and unknown blocks; anchored groups only from A1 dc8c303 (#21 X1)', { skip }, () => {
    const a1 = (p: WPage) => A1_NATIVE.parseRmV6(writeRmV6(p)).stats;
    assert.deepEqual([a1({ ...LINEAR, typedText: true }).textBlocks, a1({ ...LINEAR, unknownBlock: true }).unknownBlocks], [1, 1]);
    const anchored = a1({ ...LINEAR, anchoredLayer: true });
    if ('anchoredGroups' in anchored) assert.equal(anchored.anchoredGroups, 1);
    else assert.deepEqual([anchored.textBlocks, anchored.unknownBlocks], [0, 0], 'before dc8c303 nothing marks the anchored page as partial');
    assert.equal(parseRmV6(writeRmV6({ ...LINEAR, anchoredLayer: true })).integrity.complete, false);
  });
  test('tool kinds agree except erase-area (Agent 1 keeps it apart; Agent 11 counts it as an eraser — neither is ink)', { skip }, () => {
    const p: WPage = { layers: [{ lines: [L(0), L(10, 6), L(20, 5), L(30, 18), L(40, 8)] }] };
    assert.deepEqual(A1_NATIVE.parseRmV6(writeRmV6(p)).strokes.map((s: { kind: string }) => s.kind), ['ink', 'eraser', 'highlighter', 'highlighter', 'erase-area']);
    assert.deepEqual(parseRmV6(writeRmV6(p)).lines.map((l) => l.penKind), ['writing', 'eraser', 'highlighter', 'highlighter', 'eraser']);
  });
});
