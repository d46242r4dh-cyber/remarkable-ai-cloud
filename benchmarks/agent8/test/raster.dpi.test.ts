import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DPIS, maskIoU, pageGeometry, rasterize, rasterizeInk, scoreRegion, toPt, toPx } from '../raster/rasterEval.ts';
import { lowestPassingDpi, RASTER_REGIONS, rasterReport, regionScores, type RasterCategory } from '../raster/fixtures.ts';

test('page geometry: E2 page at each DPI, aspect kept, memory computed (300 DPI matches Agent 1 E3-PLAN §4)', () => {
  assert.deepEqual([...DPIS], [96, 150, 200, 300, 400]);
  const g = pageGeometry(300);
  assert.equal(g.widthPx, 1854); assert.equal(g.heightPx, 2475);
  assert.equal(g.bytesGray8, 1854 * 2475);
  assert.equal(pageGeometry(400).bytesRgba, 2472 * 3300 * 4);
  for (const d of DPIS) assert.ok(pageGeometry(d).aspectError < 0.001, `aspect at ${d}`);
});

test('coordinate mapping round-trips exactly within a crop window', () => {
  const r = { scale: 300 / 72, win: { x0: 70, y0: 355, x1: 120, y1: 375 } };
  for (const p of [[70, 355], [95.123, 360.5], [120, 375]] as const) {
    const q = toPt(r, toPx(r, p));
    assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-9);
  }
  assert.deepEqual(toPx(r, [70, 355]), [0, 0]);
});

test('true-ink raster: a 10 x 1 pt line covers about its area; outline and ink rasters agree on a straight stroke', () => {
  const win = { x0: 0, y0: 0, x1: 20, y1: 10 };
  const ink = rasterizeInk([{ centre: [[5, 5], [15, 5]], width: 1 }], 72, win, 8);
  const area = ink.ink.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(area - (10 + Math.PI / 4)) < 0.4, `area ${area}`);
  const outline = rasterize([[[5, 4.5], [15, 4.5], [15, 5.5], [5, 5.5]]], 288, win);
  const ink4 = rasterizeInk([{ centre: [[5, 5], [15, 5]], width: 1 }], 288, win);
  assert.ok(maskIoU(outline, ink4) > 0.9);
  assert.equal(maskIoU(ink4, ink4), 1);
});

test('regions cover every Part E category and the report is deterministic', () => {
  const cats: RasterCategory[] = ['thin-strokes', 'small-symbols', 'superscripts', 'subscripts', 'fraction-bars', 'greek-letters', 'diagram-labels', 'cropped-regions', 'low-contrast'];
  for (const c of cats) assert.ok(RASTER_REGIONS.some((r) => r.category === c), c);
  assert.equal(rasterReport(), rasterReport());
});

test('resolution matters: 0.3 pt strokes break at 96 DPI and hold from 300; mapping error is zero at every DPI', () => {
  const thin = RASTER_REGIONS.find((r) => r.id === 'rs-01')!;
  const s = regionScores(thin);
  assert.ok(s[0]!.continuityAdaptive < 0.5, '96 DPI');
  assert.equal(lowestPassingDpi(s), 300);
  for (const r of RASTER_REGIONS) for (const x of regionScores(r)) assert.ok(x.mappingErrPt < 1e-9, r.id);
});

test('low contrast: a fixed grey < 128 threshold loses grey ink at every DPI; an ink-relative threshold keeps it', () => {
  for (const id of ['rs-10', 'rs-11']) {
    const sc = regionScores(RASTER_REGIONS.find((r) => r.id === id)!);
    assert.ok(sc.every((x) => x.continuity === 0), id);
    assert.ok(sc.at(-1)!.continuityAdaptive > 0.98, id);
  }
});

test('lowestPassingDpi requires every higher DPI to pass too', () => {
  const mk = (dpi: number, ok: boolean) => ({ dpi, continuity: 1, continuityAdaptive: ok ? 1 : 0, components: { truth: 1, raster: 1, reference600: 1 }, outlineVsInkIoU: 1, heightPx: 1, minStrokePx: 1, mappingErrPt: 0 });
  assert.equal(lowestPassingDpi([mk(96, true), mk(150, false), mk(200, true)]), 200);
  assert.equal(lowestPassingDpi([mk(96, false), mk(150, false)]), null);
  assert.equal(scoreRegion(RASTER_REGIONS[0]!.strokes, 300).dpi, 300);
});
