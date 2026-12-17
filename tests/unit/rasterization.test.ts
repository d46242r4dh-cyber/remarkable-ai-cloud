// E3a checkpoint 3: experimental rasterization of the supported vector subset (synthetic only).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { BridgeError } from '../../src/errors.ts';
import { openPdf } from '../../src/extraction/pdfDocument.ts';
import { extractPageVectors, type PageVectors } from '../../src/extraction/vectorContent.ts';
import { encodePng, renderPage, renderPagesSequentially, MAX_DPI } from '../../src/extraction/render.ts';
import { analyzeInk } from '../../src/extraction/strokes.ts';
import { PageBuilder, assemblePdf, buildHandwritingPdf } from '../fixtures/syntheticHandwriting.ts';

function raw(content: string, media = '[0 0 100 100]', extra = '', resources = '<<>>'): PageVectors {
  const d = openPdf(assemblePdf([
    { num: 1, body: '<</Type/Catalog/Pages 2 0 R>>' }, { num: 2, body: '<</Type/Pages/Count 1/Kids[3 0 R]>>' },
    { num: 3, body: `<</Type/Page/Parent 2 0 R/MediaBox${media}/Contents 4 0 R/Resources${resources}${extra}>>` },
    { num: 4, body: '<<>>', stream: Buffer.from(content) },
  ], '<</Root 1 0 R/Size 5>>'));
  return extractPageVectors(d, d.pages[0]!);
}
const at = (img: { width: number; pixels: Uint8Array }, x: number, y: number) => img.pixels[y * img.width + x]!;
const inkCount = (img: { pixels: Uint8Array }) => img.pixels.reduce((n, p) => n + (p < 128 ? 1 : 0), 0);

describe('geometry of the image', () => {
  test('a 10 x 10 pt square at 72 dpi is exactly 100 black pixels, top-left oriented', () => {
    // PDF user space y-up: square from (10, 70) to (20, 80) is page space (10, 20)-(20, 30)
    const img = renderPage(raw('10 70 10 10 re f'), { dpi: 72, supersample: 1 });
    assert.deepEqual([img.width, img.height], [100, 100]);
    assert.equal(inkCount(img), 100);
    assert.equal(at(img, 10, 20), 0);
    assert.equal(at(img, 19, 29), 0);
    assert.equal(at(img, 20, 29), 255);
    assert.equal(at(img, 9, 20), 255);
  });

  test('page proportions at every tested resolution (445 x 594 pt page)', () => {
    const b = new PageBuilder();
    const d = openPdf(buildHandwritingPdf([{ builder: b }]).pdf);
    const v = extractPageVectors(d, d.pages[0]!);
    for (const [dpi, w, h] of [[96, 593, 792], [150, 927, 1238], [200, 1236, 1650], [300, 1854, 2475], [400, 2472, 3300]] as const) {
      const img = renderPage(v, { dpi, supersample: 1 });
      assert.deepEqual([img.width, img.height], [w, h], `${dpi} dpi`);
      assert.ok(Math.abs(img.width / img.height - 445 / 594) < 0.002);
    }
  });

  test('rotated pages render with swapped dimensions', () => {
    const img = renderPage(raw('0 0 10 10 re f', '[0 0 100 50]', '/Rotate 90'), { dpi: 72 });
    assert.deepEqual([img.width, img.height], [50, 100]);
  });

  test('even-odd leaves the hole of a ring empty; nonzero fills it when both rings turn the same way', () => {
    const ring = '10 10 m 90 10 l 90 90 l 10 90 l h 30 30 m 70 30 l 70 70 l 30 70 l h';
    const eo = renderPage(raw(`${ring} f*`), { dpi: 72, supersample: 1 });
    const nz = renderPage(raw(`${ring} f`), { dpi: 72, supersample: 1 });
    assert.equal(at(eo, 50, 50), 255);
    assert.equal(at(nz, 50, 50), 0);
    assert.equal(inkCount(eo), 80 * 80 - 40 * 40);
  });

  test('supersampling anti-aliases a half-covered pixel column to mid-grey', () => {
    const img = renderPage(raw('10.5 10 20 20 re f'), { dpi: 72, supersample: 4 });
    const v = at(img, 10, 80);
    assert.ok(v > 100 && v < 156, String(v));
    assert.equal(at(img, 15, 80), 0);
  });

  test('a cropped region equals the same window of the full page (pixel-exact on a grid-aligned crop)', () => {
    const b = new PageBuilder();
    const r = b.region('text');
    b.text('lox 12', 40, 100, 30, r);
    const d = openPdf(buildHandwritingPdf([{ builder: b }]).pdf);
    const v = extractPageVectors(d, d.pages[0]!);
    const full = renderPage(v, { dpi: 144 });
    const crop = renderPage(v, { dpi: 144, crop: { x0: 30, y0: 60, x1: 80, y1: 110 } });
    assert.deepEqual([crop.width, crop.height, crop.originX, crop.originY], [100, 100, 30, 60]);
    for (let y = 0; y < crop.height; y++) for (let x = 0; x < crop.width; x++) assert.equal(at(crop, x, y), at(full, x + 60, y + 120));
    assert.ok(inkCount(crop) > 100);
    assert.ok(crop.stats.shapesSkipped > 0, 'shapes outside the crop are skipped');
  });

  test('stroked paths render at their line width; colour modes and opacity', () => {
    const s = renderPage(raw('4 w 10 50 m 90 50 l S'), { dpi: 72, supersample: 1 });
    let col = 0;
    for (let y = 0; y < 100; y++) if (at(s, 50, y) < 128) col++;
    assert.equal(col, 4);
    const red = raw('1 0 0 rg 0 0 100 100 re f');
    assert.equal(at(renderPage(red, { dpi: 72 }), 50, 50), 0, 'black mode');
    assert.equal(at(renderPage(red, { dpi: 72, mode: 'luminance' }), 50, 50), Math.round(0.299 * 255));
    const translucent = raw('/H gs 0 0 100 100 re f', '[0 0 100 100]', '', '<</ExtGState<</H<</ca 0.5>>>>>>');
    assert.equal(at(renderPage(translucent, { dpi: 72 }), 50, 50), 128);
  });
});

describe('limits', () => {
  test('pixel limit is enforced before allocation; resolution range and crop are checked', () => {
    const v = raw('0 0 1 1 re f', '[0 0 14000 14000]');
    assert.throws(() => renderPage(v, { dpi: 400 }), (e: unknown) => e instanceof BridgeError && e.details.limit === 'raster-pixels');
    assert.throws(() => renderPage(raw('0 0 1 1 re f'), { dpi: 72, maxPixels: 100 }), (e: unknown) => e instanceof BridgeError && e.details.limit === 'raster-pixels');
    assert.throws(() => renderPage(raw(''), { dpi: MAX_DPI + 1 }), RangeError);
    assert.throws(() => renderPage(raw(''), { dpi: 10 }), RangeError);
    assert.throws(() => renderPage(raw(''), { dpi: 72, crop: { x0: 200, y0: 200, x1: 300, y1: 300 } }), RangeError);
    assert.throws(() => renderPage(raw(''), { dpi: 72, supersample: 5 }), RangeError);
  });
});

describe('resolution comparison (synthetic; 96 to 400 dpi)', () => {
  test('ink area converges to the exact vector area as resolution rises; thinnest stroke width in pixels recorded', () => {
    // strokes that do not overlap each other, so the exact ink area is the sum of the outline areas
    const b = new PageBuilder();
    const r = b.region('text');
    b.text('lo c z 17 /', 40, 120, 30, r);
    b.text('lo c z 17 /', 40, 220, 14, r, { width: 0.8 });
    const d = openPdf(buildHandwritingPdf([{ builder: b }]).pdf);
    const v = extractPageVectors(d, d.pages[0]!);
    const exact = analyzeInk(v).units.reduce((s, u) => s + u.area, 0);
    const rows: Array<{ dpi: number; err: number; thinPx: number; ms: number; bytes: number }> = [];
    for (const dpi of [96, 150, 200, 300, 400]) {
      const img = renderPage(v, { dpi, supersample: 4 });
      const inkArea = img.pixels.reduce((s, p) => s + (255 - p) / 255, 0) * (72 / dpi) ** 2;
      rows.push({ dpi, err: Math.abs(inkArea - exact) / exact, thinPx: 0.8 * dpi / 72, ms: img.stats.ms, bytes: img.pixels.length });
    }
    for (const row of rows) assert.ok(row.err < 0.03, `${row.dpi} dpi: area error ${(row.err * 100).toFixed(2)}%`);
    assert.ok(rows[4]!.err <= rows[0]!.err + 0.005, 'no worse at 400 than at 96 dpi');
    assert.ok(rows[0]!.thinPx < 1.1 && rows[3]!.thinPx > 3, 'a 0.8 pt pen is ~1 px at 96 dpi and >3 px at 300 dpi');
    assert.equal(rows[3]!.bytes, 1854 * 2475, 'one byte per pixel');
  });
});

describe('sequential processing and image encoding', () => {
  test('pages are extracted and rendered one at a time, in page order', () => {
    const pages = [1, 2, 3].map((n) => { const b = new PageBuilder(); const r = b.region('text'); b.text('l'.repeat(n), 40, 100, 20, r); return { builder: b }; });
    const d = openPdf(buildHandwritingPdf(pages).pdf);
    const seen: Array<[number, number]> = [];
    const n = renderPagesSequentially(d, { dpi: 50 }, (i, img, vec) => seen.push([i, vec.shapes.length + (img.width > 0 ? 0 : 99)]));
    assert.equal(n, 3);
    assert.deepEqual(seen, [[0, 1], [1, 2], [2, 3]]);
  });

  test('PNG encoding: valid signature, IHDR and CRCs; pixel data round-trips', () => {
    const img = renderPage(raw('10 70 10 10 re f'), { dpi: 72, supersample: 1 });
    const png = encodePng(img);
    assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    let off = 8;
    const chunks: Array<[string, Buffer]> = [];
    while (off < png.length) {
      const len = png.readUInt32BE(off);
      const type = png.toString('latin1', off + 4, off + 8);
      const data = png.subarray(off + 8, off + 8 + len);
      assert.equal(png.readUInt32BE(off + 8 + len), zlib.crc32(png.subarray(off + 4, off + 8 + len)) >>> 0, `${type} CRC`);
      chunks.push([type, data]);
      off += 12 + len;
    }
    assert.deepEqual(chunks.map((c) => c[0]), ['IHDR', 'IDAT', 'IEND']);
    assert.deepEqual([chunks[0]![1].readUInt32BE(0), chunks[0]![1].readUInt32BE(4), chunks[0]![1][8], chunks[0]![1][9]], [100, 100, 8, 0]);
    const rawRows = zlib.inflateSync(chunks[1]![1]);
    for (let y = 0; y < 100; y++) assert.deepEqual(rawRows.subarray(y * 101 + 1, (y + 1) * 101), Buffer.from(img.pixels.subarray(y * 100, (y + 1) * 100)));
  });
});
