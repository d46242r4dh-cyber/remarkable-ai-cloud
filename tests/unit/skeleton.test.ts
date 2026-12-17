// E3c-R: raster-skeleton centre-lines (SYNTHETIC shapes with known centre-lines).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { skeletonPath, SKELETON_LIMITS } from '../../src/extraction/skeleton.ts';
import { analyzeInk, inflate } from '../../src/extraction/strokes.ts';
import { bboxOf, pointPolylineDist } from '../../src/extraction/geometry.ts';
import { openPdf } from '../../src/extraction/pdfDocument.ts';
import { extractPageVectors } from '../../src/extraction/vectorContent.ts';
import { assemblePdf } from '../fixtures/syntheticHandwriting.ts';

const P = (pts: Array<[number, number]>) => Float64Array.from(pts.flat());
/** The ink a pen of `width` leaves along `path` (union of capsules, nonzero rule). */
const ink = (path: Float64Array, width: number, closed = false) => inflate(path, width, closed);
/** Largest distance from any point of `a` to polyline `b`. */
function directed(a: Float64Array, b: Float64Array, bClosed = false): number {
  let d = 0;
  for (let i = 0; i < a.length; i += 2) d = Math.max(d, pointPolylineDist(a[i]!, a[i + 1]!, b, bClosed));
  return d;
}
function densify(p: Float64Array, step = 0.25): Float64Array {
  const out: number[] = [];
  for (let i = 0; i + 3 < p.length; i += 2) {
    const n = Math.max(1, Math.ceil(Math.hypot(p[i + 2]! - p[i]!, p[i + 3]! - p[i + 1]!) / step));
    for (let k = 0; k < n; k++) out.push(p[i]! + ((p[i + 2]! - p[i]!) * k) / n, p[i + 1]! + ((p[i + 3]! - p[i + 1]!) * k) / n);
  }
  out.push(p[p.length - 2]!, p[p.length - 1]!);
  return Float64Array.from(out);
}
function circle(cx: number, cy: number, r: number, n = 48): Float64Array {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * 2 * Math.PI; out.push(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
  return Float64Array.from(out);
}
function run(truth: Float64Array[], width: number, closed: boolean[] = truth.map(() => false)) {
  const rings = truth.flatMap((t, i) => ink(t, width, closed[i]));
  const box = bboxOf(rings);
  const sk = skeletonPath(rings, 'nonzero', box, width);
  assert.ok(sk !== null, 'a skeleton is found');
  return sk!;
}

describe('E3c-R skeleton centre-lines (synthetic)', () => {
  test('a straight bar: one branch, no retrace, close to the true line, walked left to right', () => {
    const t = P([[10, 20], [50, 20]]);
    const sk = run([t], 1.2);
    assert.equal(sk.branches, 1);
    assert.equal(sk.junctions, 0);
    assert.equal(sk.retraced, 0);
    assert.ok(directed(sk.path, t) < 0.3, 'every path point lies on the true line');
    assert.ok(directed(densify(P([[11.2, 20], [48.8, 20]])), sk.path) < 0.3, 'the path covers the line (caps excepted)');
    assert.ok(sk.path[0]! < sk.path[sk.path.length - 2]!, 'left to right');
  });

  test('a T junction (as in "n" or "t"): every arm is drawn, one arm retraced, start at the left-most end', () => {
    const stem = P([[10, 0], [10, 30]]), arm = P([[10, 15], [30, 15]]);
    const sk = run([stem, arm], 1.2);
    assert.equal(sk.junctions, 1);
    assert.equal(sk.ends, 3);
    assert.ok(directed(densify(P([[10, 1.2], [10, 28.8]])), sk.path) < 0.4, 'the stem is covered');
    assert.ok(directed(densify(P([[11, 15], [28.8, 15]])), sk.path) < 0.4, 'the arm is covered');
    for (let i = 0; i < sk.path.length; i += 2) {
      const d = Math.min(pointPolylineDist(sk.path[i]!, sk.path[i + 1]!, stem), pointPolylineDist(sk.path[i]!, sk.path[i + 1]!, arm));
      assert.ok(d < 0.5, 'no ink is invented');
    }
    assert.ok(sk.retraced > 10 && sk.retraced < 20, `about one stem half is retraced (${sk.retraced.toFixed(1)})`);
    assert.ok(Math.abs(sk.path[0]! - 10) < 0.5 && sk.path[1]! < 5, 'starts at the top of the stem (left-most, then top-most end)');
  });

  test('a closed ring ("o"): one loop branch, no ends, covers the circle', () => {
    const t = circle(20, 20, 8);
    const sk = run([t], 1.2, [true]);
    assert.equal(sk.ends, 0);
    assert.equal(sk.branches, 1);
    assert.ok(directed(sk.path, t, true) < 0.35);
    assert.ok(directed(densify(t), sk.path) < 0.6);
  });

  test('a loop with a tail ("9"): loop and tail are both covered', () => {
    const loop = circle(20, 20, 6), tail = P([[26, 20], [26, 40]]);
    const sk = run([loop, tail], 1.2, [true, false]);
    assert.equal(sk.junctions, 1);
    assert.equal(sk.ends, 1);
    assert.ok(directed(densify(P([[26, 21], [26, 38.8]])), sk.path) < 0.5, 'tail covered');
    assert.ok(directed(densify(circle(20, 20, 6)), sk.path) < 0.7, 'loop covered');
  });

  test('a band with two holes (the E3a "complex" case) is fully drawn; Euler path needs no retrace', () => {
    // centre-lines: a 50 x 20 rectangle with a middle bar
    const rect = P([[5, 5], [55, 5], [55, 25], [5, 25], [5, 5]]), bar = P([[30, 5], [30, 25]]);
    const sk = run([rect, bar], 1.5, [true, false]);
    assert.equal(sk.junctions, 2);
    assert.ok(directed(densify(rect), sk.path) < 1.2, 'rectangle covered (corners rounded)');
    assert.ok(directed(densify(P([[30, 6.5], [30, 23.5]])), sk.path) < 0.5, 'middle bar covered');
    assert.ok(sk.retraced < 2, `no retrace needed (${sk.retraced.toFixed(2)})`);
  });

  test('work is bounded: a huge unit is coarsened under the pixel limit or refused', () => {
    const t = P([[0, 0], [3000, 3000]]);
    const rings = ink(t, 1);
    const sk = skeletonPath(rings, 'nonzero', bboxOf(rings), 1);
    assert.ok(sk === null || sk.pixels <= SKELETON_LIMITS.maxPixels);
  });
});

describe('E3c-R skeleton in analyzeInk (synthetic)', () => {
  function rawVectors(content: string) {
    const pdf = assemblePdf([
      { num: 1, body: '<</Type/Catalog/Pages 2 0 R>>' }, { num: 2, body: '<</Type/Pages/Count 1/Kids[3 0 R]>>' },
      { num: 3, body: '<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 400]/Contents 4 0 R/Resources<<>>>>' },
      { num: 4, body: '<<>>', stream: Buffer.from(content) },
    ], '<</Root 1 0 R/Size 5>>');
    const d = openPdf(pdf);
    return extractPageVectors(d, d.pages[0]!);
  }
  const TWO_HOLES = '0 0 m 60 0 l 60 30 l 0 30 l h 5 5 m 25 5 l 25 25 l 5 25 l h 35 5 m 55 5 l 55 25 l 35 25 l h f*';

  test('a unit with two holes gets a skeleton centre-line; skeleton:false keeps the E3a result', () => {
    const v = rawVectors(TWO_HOLES);
    const on = analyzeInk(v);
    const u = on.units[0]!;
    assert.equal(u.kind, 'complex');
    assert.equal(u.method, 'skeleton');
    assert.ok(u.centreline !== null && u.centreline.length >= 8);
    assert.ok(u.quality.iou !== null && u.quality.iou > 0.6, `IoU ${u.quality.iou}`);
    assert.equal(u.direction.basis, 'heuristic-skeleton-walk');
    assert.equal(on.stats.skeletons, 1);
    const off = analyzeInk(v, { skeleton: false }).units[0]!;
    assert.deepEqual([off.kind, off.quality.status, off.centreline, off.method], ['complex', 'not-reconstructed', null, 'none']);
  });

  test('the raster budget is enforced with a fixed token', () => {
    const v = rawVectors(TWO_HOLES);
    assert.throws(() => analyzeInk(v, { limits: { maxRasterPixels: 10 } }), (e: unknown) => (e as { details?: { limit?: string } }).details?.limit === 'ink-raster-pixels');
  });
});
