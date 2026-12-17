// E3a checkpoint 2: vector handwriting analysis and stroke reconstruction (synthetic only).
// Accuracy here is measured against SYNTHETIC ground truth; it is not handwriting
// recognition accuracy and says nothing about real notebooks.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { BridgeError } from '../../src/errors.ts';
import { openPdf } from '../../src/extraction/pdfDocument.ts';
import { extractPageVectors, type PageVectors } from '../../src/extraction/vectorContent.ts';
import { analyzeInk, inflate, INK_LIMITS } from '../../src/extraction/strokes.ts';
import { pointPolylineDist, signedArea } from '../../src/extraction/geometry.ts';
import { GLYPHS, PageBuilder, assemblePdf, buildHandwritingPdf, type TruthStroke, type WriterOptions } from '../fixtures/syntheticHandwriting.ts';

function page(build: (b: PageBuilder, region: number) => void, strokesPerFill = 1): { v: PageVectors; b: PageBuilder } {
  const b = new PageBuilder();
  const r = b.region('text');
  b.newLine();
  build(b, r);
  const d = openPdf(buildHandwritingPdf([{ builder: b, strokesPerFill }]).pdf);
  return { v: extractPageVectors(d, d.pages[0]!), b };
}
function rawVectors(content: string, resources = '<<>>'): PageVectors {
  const pdf = assemblePdf([
    { num: 1, body: '<</Type/Catalog/Pages 2 0 R>>' }, { num: 2, body: '<</Type/Pages/Count 1/Kids[3 0 R]>>' },
    { num: 3, body: `<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 400]/Contents 4 0 R/Resources${resources}>>` },
    { num: 4, body: '<<>>', stream: Buffer.from(content) },
  ], '<</Root 1 0 R/Size 5>>');
  const d = openPdf(pdf);
  return extractPageVectors(d, d.pages[0]!);
}
const flat = (s: TruthStroke) => Float64Array.from(s.centreline.flat());
/** Symmetric Hausdorff distance between a reconstructed and a true centre-line, in widths. */
function hausdorffWidths(c: Float64Array, closed: boolean, s: TruthStroke): number {
  const t = flat(s);
  let d = 0;
  for (let k = 0; k < c.length; k += 2) d = Math.max(d, pointPolylineDist(c[k]!, c[k + 1]!, t, s.closed));
  if (s.kind !== 'dot') for (let k = 0; k < t.length; k += 2) d = Math.max(d, pointPolylineDist(t[k]!, t[k + 1]!, c, closed));
  return d / s.width;
}

const ALL = Object.keys(GLYPHS).join('');
const VARIANTS: Array<[string, number, WriterOptions, number]> = [
  ['28 pt', 28, {}, 1],
  ['12 pt', 12, {}, 1],
  ['slant and jitter', 24, { slant: 0.25, jitter: 0.6, seed: 7 }, 1],
  ['three strokes per fill (overlaps in one even-odd fill)', 20, {}, 3],
  ['thick pen', 30, { width: 4 }, 1],
  ['fine pen', 18, { width: 0.6 }, 1],
];

describe('reconstruction accuracy against synthetic ground truth', () => {
  for (const [label, size, opts, per] of VARIANTS) {
    test(`${label}: every stroke found; centre-line within 0.6 widths; width within 20%`, () => {
      const { v, b } = page((pb, r) => { pb.text(ALL.slice(0, 15), 20, 100, size, r, opts); pb.text(ALL.slice(15), 20, 100 + 2 * size, size, r, opts); }, per);
      const ink = analyzeInk(v);
      assert.equal(ink.units.length, b.truth.strokes.length);
      let worst = 0, worstW = 0, minIou = 1;
      for (const u of ink.units) {
        // match by geometry (fills may hold several strokes)
        const s = b.truth.strokes.map((t) => ({ t, d: hausdorffWidths(u.centreline!, u.closed, t) })).sort((a, c) => a.d - c.d)[0]!;
        worst = Math.max(worst, s.d);
        if (u.kind !== 'dot') worstW = Math.max(worstW, Math.abs(u.width.median - s.t.width) / s.t.width);
        if (u.quality.iou !== null) minIou = Math.min(minIou, u.quality.iou);
        assert.equal(u.kind, s.t.kind === 'dot' ? 'dot' : s.t.closed ? 'loop' : 'stroke', `${s.t.char}`);
      }
      assert.ok(worst <= 0.6, `Hausdorff ${worst.toFixed(2)} widths`);
      assert.ok(worstW <= 0.2, `width error ${worstW.toFixed(2)}`);
      assert.ok(minIou >= 0.75, `IoU ${minIou.toFixed(2)}`);
      const notOk = ink.units.filter((u) => u.quality.status !== 'reconstructed').length;
      assert.ok(notOk <= 1, `${notOk} uncertain`);
      assert.equal(ink.stats.reconstructed + ink.stats.uncertain + ink.stats.notReconstructed, ink.units.length);
    });
  }
});

describe('what is and is not claimed', () => {
  test('provenance: pen points, timing, pressure and pen order are unavailable; direction is a stated heuristic with two alternatives', () => {
    const { v } = page((b, r) => b.text('lo i', 40, 100, 30, r));
    const ink = analyzeInk(v);
    for (const u of ink.units) {
      assert.deepEqual({ ...u.provenance, drawingOrder: 0 }, { geometry: 'reconstructed-from-outline', penPoints: 'unavailable', timing: 'unavailable', pressure: 'unavailable', penOrder: 'unavailable', drawingOrder: 0 });
      assert.equal(u.provenance.drawingOrder, u.shapeIndex);
      assert.equal(u.direction.penDirection, 'unknown');
      assert.ok(!('timestamps' in u) && !('pressure' in u) && !('speed' in u));
    }
    const l = ink.units.find((u) => u.kind === 'stroke')!;
    assert.deepEqual([l.direction.basis, l.direction.alternatives], ['heuristic-left-to-right-then-top-to-bottom', 2]);
    const loop = ink.units.find((u) => u.kind === 'loop')!;
    assert.deepEqual([loop.direction.basis, loop.direction.alternatives], ['none', 0]);
  });

  test('a stroke written right-to-left is oriented left-to-right by the heuristic (pen direction stays unknown)', () => {
    const { v } = page((b, r) => b.free([[200, 100], [100, 102]], 2, 'base', r));
    const u = analyzeInk(v).units[0]!;
    assert.ok(u.centreline![0]! < u.centreline![u.centreline!.length - 2]!);
  });

  test('the stated direction heuristic holds for every open stroke (left-to-right when wider, else top-to-bottom)', () => {
    const { v } = page((b, r) => { b.text(ALL.slice(0, 15), 20, 100, 28, r); b.text(ALL.slice(15), 20, 160, 28, r); b.free([[300, 300], [200, 302]], 2, 'base', r); b.free([[300, 400], [302, 330]], 2, 'base', r); });
    let checked = 0;
    for (const u of analyzeInk(v).units) {
      if (u.kind !== 'stroke' || u.closed) continue;
      const c = u.centreline!;
      const dx = c[c.length - 2]! - c[0]!, dy = c[c.length - 1]! - c[1]!;
      assert.ok(Math.abs(dx) >= Math.abs(dy) ? dx >= 0 : dy >= 0, `unit ${u.id}`);
      checked++;
    }
    assert.ok(checked > 30);
  });

  test('a filled shape that is not stroke-like is marked uncertain, never reported as a confident stroke', () => {
    const v = rawVectors('100 100 m 120 100 l 110 120 l h f');
    const u = analyzeInk(v).units[0]!;
    assert.notEqual(u.quality.status, 'reconstructed');
  });

  test('a ring with two holes is "complex": no outline fit is invented; E3c-R gives it a skeleton of its ink instead', () => {
    const v = rawVectors('0 0 m 60 0 l 60 30 l 0 30 l h 5 5 m 25 5 l 25 25 l 5 25 l h 35 5 m 55 5 l 55 25 l 35 25 l h f*');
    const off = analyzeInk(v, { skeleton: false }).units[0]!;
    assert.deepEqual([off.kind, off.quality.status, off.centreline], ['complex', 'not-reconstructed', null]);
    assert.deepEqual(off.subpaths, [0, 1, 2]);
    const on = analyzeInk(v).units[0]!;
    assert.deepEqual([on.kind, on.method], ['complex', 'skeleton']);
    assert.notEqual(on.quality.status, 'not-reconstructed');
  });

  test('subpaths of a fill that enclose no area paint nothing: counted, not turned into ink units (E3c)', () => {
    // a stroke-like band, a single-point subpath (as in the real E2 export) and a collinear one
    const v = rawVectors('100 100 m 140 100 l 140 104 l 100 104 l h 150 150 m 160 150 m 170 150 l 180 150 l h f*');
    const ink = analyzeInk(v);
    assert.equal(v.shapes[0]!.subpaths.length, 3);
    assert.equal(ink.units.length, 1);
    assert.deepEqual(ink.units[0]!.subpaths, [0]);
    assert.notEqual(ink.units[0]!.kind, 'complex');
    assert.equal(ink.stats.emptySubpaths, 2);
    // a stroked path is different: it paints even without area
    assert.equal(analyzeInk(rawVectors('2 w 150 150 m 170 150 l S')).units.length, 1);
  });

  test('wide translucent fills (highlighter-like) are fill regions with their opacity kept', () => {
    const v = rawVectors('/H gs 1 1 0 rg 10 10 200 14 re f', '<</ExtGState<</H<</ca 0.35>>>>>>');
    const u = analyzeInk(v).units[0]!;
    assert.deepEqual([u.kind, u.quality.status, u.alpha], ['fill-region', 'not-reconstructed', 0.35]);
  });

  test('stroked paths keep their own path as the centre-line and the line width', () => {
    const v = rawVectors('3 w 10 10 m 100 10 l S');
    const u = analyzeInk(v).units[0]!;
    assert.equal(u.kind, 'stroke');
    assert.equal(u.width.median, 3);
    assert.deepEqual(Array.from(u.centreline!), [10, 390, 100, 390]);
  });

  test('inflated reconstructions use one orientation, so overlapping pieces form a union', () => {
    const pieces = inflate(Float64Array.from([0, 0, 10, 0, 10, 10, 0, 10]), 2, false);
    assert.ok(pieces.every((p) => signedArea(p) > 0));
  });
});

describe('overlaps, connected components and regions', () => {
  test('crossing strokes (x, +, t) are separate units joined in one component, with the crossing located', () => {
    const { v, b } = page((pb, r) => { pb.text('x', 40, 100, 40, r); pb.text('+', 120, 100, 40, r); pb.text('t', 200, 100, 40, r); });
    const ink = analyzeInk(v);
    assert.equal(ink.units.length, 6);
    assert.equal(ink.components.length, 3);
    assert.ok(ink.components.every((c) => c.units.length === 2));
    assert.equal(ink.crossings.length, 3);
    // the x crossing is where the two true centre-lines cross
    const [s1, s2] = b.truth.strokes;
    const t = (p: number) => [s1!.centreline[0]![0] + p * (s1!.centreline[1]![0] - s1!.centreline[0]![0]), s1!.centreline[0]![1] + p * (s1!.centreline[1]![1] - s1!.centreline[0]![1])];
    const mid = t(0.5);
    const xc = ink.crossings.find((c) => c.a === 0 || c.b === 0)!;
    assert.ok(Math.hypot(xc.x - mid[0]!, xc.y - mid[1]!) < s2!.width * 2);
  });

  test('strokes that only touch (no proper crossing) join one component; a gap keeps strokes apart', () => {
    const { v } = page((b, r) => { b.text('n', 40, 100, 40, r); b.text('r', 120, 100, 40, r); b.text('=', 200, 100, 40, r); });
    const ink = analyzeInk(v);
    assert.equal(ink.units.length, 6);
    assert.deepEqual(ink.components.map((c) => c.units.length), [2, 2, 1, 1]);
  });

  test('disconnected handwriting: the dot of an i and separate letters are separate components', () => {
    const { v } = page((b, r) => b.text('i l', 40, 100, 30, r));
    const ink = analyzeInk(v);
    assert.equal(ink.units.length, 3);
    assert.equal(ink.components.length, 3);
    assert.equal(ink.regions.length, 1, 'close together: one handwriting region');
  });

  test('handwriting regions: two blocks far apart are two regions; their boxes contain their ink', () => {
    const { v } = page((b, r) => { b.text('lo', 40, 80, 20, r); b.text('ox', 40, 480, 20, r); });
    const ink = analyzeInk(v);
    assert.equal(ink.regions.length, 2);
    for (const reg of ink.regions) {
      for (const ci of reg.components) {
        const c = ink.components[ci]!;
        assert.ok(c.bbox.x0 >= reg.bbox.x0 && c.bbox.y1 <= reg.bbox.y1);
      }
    }
  });

  test('limits: callers can only lower them; exceeding one refuses with a limit token', () => {
    const { v } = page((b, r) => b.text('lolol', 40, 100, 30, r));
    assert.throws(() => analyzeInk(v, { limits: { maxUnits: 2 } }), (e: unknown) => e instanceof BridgeError && e.details.limit === 'ink-units');
    assert.throws(() => analyzeInk(v, { limits: { maxPairChecks: 3 } }), (e: unknown) => e instanceof BridgeError && e.details.limit === 'ink-pair-checks');
    assert.throws(() => analyzeInk(v, { limits: { bogus: 1 } as never }), /unknown limit/);
    assert.ok(Object.isFrozen(INK_LIMITS));
  });

  test('performance: a dense synthetic page (320 strokes) is analysed within a few seconds', () => {
    const { v } = page((b, r) => { for (let line = 0; line < 20; line++) b.text('lot 12 + x = 7 ozz', 20, 40 + line * 27, 16, r, { seed: line }); });
    const t0 = performance.now();
    const ink = analyzeInk(v);
    const ms = performance.now() - t0;
    assert.equal(ink.units.length, 320);
    assert.ok(ms < 15_000, `${ms} ms`);
  });
});
