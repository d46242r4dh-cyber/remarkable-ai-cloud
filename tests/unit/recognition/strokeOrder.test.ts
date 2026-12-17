// #6 I9-R1 (C3 queue, P0; Agent 5 I9 register): an online (stroke) recognizer reads the pen's path in the
// order it was written. Native strokes carry that order (E3e), so route H must hand a region's strokes to the
// helper in the producer's order, never re-sorted by position. The classification itself (kinds, boxes,
// confidence, segmentation) and the reading order of the regions are unchanged. Synthetic strokes only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Stroke } from '../../../src/contracts/index.ts';
import type { HelperRequest, HelperTransport, Region } from '../../../src/recognition/index.ts';
import { MODEL_DESCRIPTORS, classifyRegions, createEnsembleRecognizer, createHelperRegionRecognizer } from '../../../src/recognition/index.ts';
import { equation, fraction, graph, letter, scribble, straight, table, textLine, word } from '../../fixtures/recognition/strokes.ts';

type P = { x: number; y: number };
const stroke = (x0: number, y0: number, x1: number, y1: number, n: number): Stroke =>
  ({ points: Array.from({ length: n }, (_, i): P => ({ x: x0 + (x1 - x0) * i / (n - 1), y: y0 + (y1 - y0) * i / (n - 1) })) });

/**
 * One line in WRITING order: three glyphs of two strokes each, left to right, then a late stroke across the
 * first glyph (the cross of a t, written after the word). Each stroke has its own point count (10..15, 6).
 */
const WRITTEN: readonly Stroke[] = [
  stroke(200, 300, 230, 360, 10), stroke(230, 360, 260, 300, 11),
  stroke(300, 300, 300, 360, 12), stroke(300, 330, 340, 330, 13),
  stroke(380, 300, 410, 360, 14), stroke(410, 360, 440, 300, 15),
  stroke(205, 335, 255, 335, 6),
];

const ascending = (xs: readonly number[]) => xs.every((v, k) => k === 0 || xs[k - 1]! < v);
const orderOf = (regions: readonly Region[]) => regions.map((r) => [r.kind, [...r.strokes]] as const);

describe('#6 I9-R1: a region lists its strokes in the order they were written', () => {
  test('a line with a late stroke: the strokes come in writing order, not by left edge ([0,6,1,...])', () => {
    const r = classifyRegions(WRITTEN);
    assert.equal(r.length, 1);
    assert.deepEqual(r[0]!.strokes, [0, 1, 2, 3, 4, 5, 6]);
  });

  test('control: the classification itself is unchanged (one writing region, its box, every stroke once)', () => {
    const [r] = classifyRegions(WRITTEN);
    assert.equal(r!.kind, 'writing');
    assert.deepEqual([r!.bbox.x, r!.bbox.y, r!.bbox.x + r!.bbox.width, r!.bbox.y + r!.bbox.height], [200, 300, 440, 360]);
    assert.deepEqual([...r!.strokes].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6]);
  });

  test('crossed-out lines (horizontal, diagonal, X, scribble) keep writing order, the crossing where it was written', () => {
    const words = () => textLine(80, 400, [4, 3]).reverse(); // written right to left
    const span = 80 + 7 * 18 + 30;
    const cases: { name: string; page: Stroke[]; strike: string }[] = [
      { name: 'horizontal', page: [...words(), straight(76, 410, span + 10, 410)], strike: 'horizontal' },
      { name: 'diagonal', page: [...textLine(80, 400, [5]).reverse(), straight(78, 398, 80 + 5 * 18, 420)], strike: 'diagonal' },
      { name: 'cross', page: [straight(78, 398, 170, 420), ...textLine(80, 400, [5]).reverse(), straight(78, 420, 170, 398)], strike: 'cross' },
      { name: 'scribble', page: [...textLine(80, 400, [5]).reverse(), scribble(80, 400, 90)], strike: 'scribble' },
    ];
    for (const c of cases) {
      const r = classifyRegions(c.page);
      assert.deepEqual(r.map((x) => [x.kind, x.detail?.strike]), [['struck', c.strike]], c.name);
      assert.deepEqual(r[0]!.strokes, c.page.map((_, i) => i), `${c.name}: ${JSON.stringify(r[0]!.strokes)}`);
    }
  });

  test('maths and structures keep writing order: a fraction written bottom first, "x = 3" written backwards, graph labels written first', () => {
    const frac = [...fraction(100, 100)].reverse();
    assert.deepEqual(orderOf(classifyRegions(frac)), [['math', [0, 1, 2]]]);
    const eq = [...equation(100, 100)].reverse();
    assert.deepEqual(orderOf(classifyRegions(eq)), [['math', [0, 1, 2, 3]]]);
    const [yAxis, xAxis, curve, label] = graph(100, 200);
    assert.deepEqual(orderOf(classifyRegions([label!, curve!, xAxis!, yAxis!])), [['graph', [0, 1, 2, 3]]]);
    const grid = table(100, 200, 2, 2).reverse();
    assert.deepEqual(orderOf(classifyRegions(grid)), [['table', grid.map((_, i) => i)]]);
  });

  test('regions stay in reading order; each keeps writing order (two segments of one line, a lower line written first)', () => {
    const right = word(400, 300, 3).reverse(); // 0..2, written first
    const left = word(80, 300, 3).reverse(); // 3..5
    assert.deepEqual(orderOf(classifyRegions([...right, ...left])), [['writing', [3, 4, 5]], ['writing', [0, 1, 2]]]);
    const lower = textLine(80, 300, [3]).reverse(); // 0..2
    const upper = textLine(80, 100, [3]).reverse(); // 3..5
    const r = classifyRegions([...lower, ...upper]);
    assert.ok(r[0]!.bbox.y < r[1]!.bbox.y, 'reading order: top line first');
    assert.deepEqual(r.map((x) => [...x.strokes]), [[3, 4, 5], [0, 1, 2]]);
  });

  test('beside an ambiguous gutter (order uncertain) each region still keeps writing order', () => {
    const x2 = 80 + 4 * 18 + 48;
    const page = [...textLine(x2, 160, [4]).reverse(), ...textLine(80, 160, [4]).reverse(), ...textLine(x2, 100, [4]).reverse(), ...textLine(80, 100, [4]).reverse()];
    const r = classifyRegions(page, { segmentGap: 20 });
    assert.ok(r.some((x) => x.orderUncertain === true), 'the ambiguous gutter case is reached');
    for (const x of r) assert.ok(ascending(x.strokes), JSON.stringify(x.strokes));
  });

  test('a mixed page: every region keeps writing order, and every stroke is in exactly one region (nothing lost or repeated)', () => {
    const page = [
      ...textLine(80, 100, [4, 4]).reverse(), ...equation(80, 180).reverse(), ...table(80, 300, 2, 2),
      ...graph(80, 600).reverse(), ...textLine(80, 1100, [4, 3]).reverse(), straight(76, 1110, 80 + 7 * 18 + 40, 1110),
      letter(700, 1500, 2),
    ];
    const r = classifyRegions(page);
    for (const x of r) assert.ok(ascending(x.strokes), `${x.kind}: ${JSON.stringify(x.strokes)}`);
    const all = r.flatMap((x) => x.strokes).sort((a, b) => a - b);
    assert.deepEqual(all, page.map((_, i) => i));
  });
});

describe('#6 I9-R1 through the helper (route H, stroke-native model)', () => {
  /** Runs the ensemble with one stroke helper and returns what the helper received. */
  async function helperReceives(strokes: readonly Stroke[]) {
    const requests: HelperRequest[] = [];
    const transport: HelperTransport = {
      async exchange(line: string, signal: AbortSignal) {
        signal.throwIfAborted();
        const req = JSON.parse(line) as HelperRequest;
        requests.push(req);
        return JSON.stringify({ v: 1, id: req.id, status: 'ok', candidates: [{ content: 'synthetic', kind: 'text', confidence: 0.5 }] });
      },
    };
    const rec = createEnsembleRecognizer({ recognizers: [createHelperRegionRecognizer({ transport, model: MODEL_DESCRIPTORS['stroke-native'], mock: true })] });
    const page = { snapshot: 'snap-6-order', notebook: 'nb-6-order', pageIndex: 0, width: 1404, height: 1872, strokes };
    await rec.recognize(page as never, new AbortController().signal);
    return requests.filter((r) => r.input.kind === 'strokes');
  }

  test('the helper receives the strokes in writing order, each with its points in pen order and unchanged geometry', async () => {
    const sent = await helperReceives(WRITTEN);
    assert.equal(sent.length, 1, 'one region, one request');
    const input = sent[0]!.input;
    assert.equal(input.kind, 'strokes');
    if (input.kind !== 'strokes') return;
    const order = input.strokes.map((s) => WRITTEN.findIndex((w) => w.points.length === s.length));
    assert.deepEqual(order, [0, 1, 2, 3, 4, 5, 6]);
    // Geometry: every point is the original point relative to the region's box (200, 300), in pen order.
    input.strokes.forEach((got, k) => {
      const src = WRITTEN[k]!.points;
      assert.deepEqual(got, src.map((p) => [Math.round((p.x - 200) * 10) / 10, Math.round((p.y - 300) * 10) / 10]), `stroke ${k}`);
    });
  });
});
