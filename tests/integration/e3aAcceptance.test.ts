// E3a checkpoint 5: end-to-end synthetic acceptance (SYNTHETIC ONLY). Results describe
// synthetic geometry; they are not handwriting recognition accuracy.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { BridgeError } from '../../src/errors.ts';
import { extractNotebook, PAGE_EXTRACTION_SCHEMA, type PageExtraction } from '../../src/extraction/pageExtraction.ts';
import { PageBuilder, assemblePdf, buildHandwritingPdf } from '../fixtures/syntheticHandwriting.ts';
import { SIZE, circle, fraction, graph, paragraph, rectangle, script, strikeThrough } from '../fixtures/syntheticLayouts.ts';

function notebook() {
  const p1 = new PageBuilder();
  paragraph(p1, 30, 60, ['lot oz ice', 'zoo 12 tax']);
  const r = p1.region('math');
  let l = p1.newLine();
  const e = script(p1, 30, 200, 'x', '2', 'superscript', r, l);
  p1.text('+ 1 = 7', e + 10, 200, SIZE, r, { line: l });
  l = p1.newLine();
  const f = fraction(p1, 30, 280, '12', '7', r, l);
  p1.text('= 3', f, 280, SIZE, r, { line: l });
  l = p1.newLine();
  p1.text('12 + 7', 30, 360, SIZE, r, { line: l }); // a crossed-out calculation
  strikeThrough(p1, 30, 120, 360 - SIZE * 0.3, r, l);
  const p2 = new PageBuilder();
  const d = p2.region('diagram');
  rectangle(p2, 40, 60, 120, 70, d);
  circle(p2, 260, 95, 35, d);
  p2.free([[160, 95], [225, 95]], 1.7, 'diagram', d);
  const g = p2.region('graph');
  graph(p2, 60, 220, 200, 150, g);
  const p3 = new PageBuilder(); // empty page
  return { pdf: buildHandwritingPdf([{ builder: p1 }, { builder: p2, strokesPerFill: 2 }, { builder: p3 }], { nestedTree: true }).pdf, pages: [p1, p2, p3] };
}
const collect = (pdf: Uint8Array, opts = {}) => { const pages: PageExtraction[] = []; const nb = extractNotebook(pdf, (p) => pages.push(p), opts); return { nb, pages }; };

describe('end-to-end synthetic notebook', () => {
  test('three pages (text, math, crossed-out calculation | diagram, graph | empty), orphan page ignored', () => {
    const { pdf, pages: truth } = notebook();
    const { nb, pages } = collect(pdf);
    assert.deepEqual([nb.pageCount, nb.orphanPageObjects, nb.warnings.length, nb.schema], [3, 1, 0, PAGE_EXTRACTION_SCHEMA]);
    assert.deepEqual(pages.map((p) => p.pageIndex), [0, 1, 2]);
    assert.deepEqual(pages.map((p) => p.units.length), truth.map((t) => t.truth.strokes.length));
    const [a, b, c] = pages as [PageExtraction, PageExtraction, PageExtraction];
    // page 1
    // the paragraph is one text region; the math lines (spaced about two line-heights apart) form
    // math or mixed regions; no region mixes paragraph strokes with math strokes (ground truth)
    assert.equal(a.regions[0]!.kind, 'text');
    assert.ok(a.regions.slice(1).every((x) => x.kind === 'math' || x.kind === 'mixed'), a.regions.map((x) => x.kind).join());
    const truthRegionKind = (unit: number) => truth[0]!.truth.regions[truth[0]!.truth.strokes[a.units[unit]!.source.shape]!.region]!.kind;
    for (const reg of a.regions) {
      const ids = reg.lines.flatMap((l) => l.words.flatMap((w) => a.words[w]!.groups.flatMap((g) => [...a.groups[g]!.units])));
      assert.equal(new Set(ids.map(truthRegionKind)).size, 1, `region ${reg.id} mixes truth regions`);
    }
    assert.ok(a.groups.some((g) => g.role === 'superscript'));
    assert.ok(a.groups.some((g) => g.structure === 'fraction'));
    assert.equal(a.groups.filter((g) => g.structure === 'equals').length, 2);
    assert.equal(a.strikes.length, 1);
    assert.ok(a.words.some((w) => w.crossedOut));
    assert.ok(a.units.every((u) => u.reconstruction !== 'not-reconstructed' || u.kind === 'dot'));
    // page 2
    assert.deepEqual(b.regions.map((x) => x.kind).sort(), ['diagram', 'graph']);
    assert.equal(b.words.length, 0);
    // page 3
    assert.deepEqual([c.units.length, c.regions.length, c.status], [0, 0, 'ok']);
    for (const p of pages) assert.deepEqual(p.provenance, { geometry: 'vector-outlines-from-pdf', centrelines: 'reconstructed', penPoints: 'unavailable', timing: 'unavailable', pressure: 'unavailable', penOrder: 'unavailable', recognition: 'none' });
  });

  test('output is deterministic, JSON-serializable and carries no text from the PDF', () => {
    const { pdf } = notebook();
    const tagged = Buffer.from(pdf.toString('latin1').replace('/Creator(synthetic)', '/Creator(PRIVATE-MARKER)'), 'latin1');
    const fixed = Buffer.from(tagged.toString('latin1').replace(/(\d{10}) 00000 n/g, (m) => m), 'latin1');
    const one = JSON.stringify(collect(fixed).pages);
    const two = JSON.stringify(collect(fixed).pages);
    assert.equal(one, two);
    assert.doesNotMatch(one, /PRIVATE-MARKER|synthetic/);
    assert.ok(one.length > 1000);
  });

  test('region images: greyscale PNGs of each region at the requested resolution, with origin', () => {
    const { pdf } = notebook();
    const { pages } = collect(pdf, { regionImageDpi: 150 });
    const img = pages[0]!.regions[0]!.image!;
    assert.equal(img.dpi, 150);
    assert.deepEqual([...img.png.subarray(1, 4)].map((c) => String.fromCharCode(c)).join(''), 'PNG');
    assert.ok(img.width > 50 && img.height > 20);
    assert.equal(collect(pdf).pages[0]!.regions[0]!.image, null, 'no images unless requested');
  });
});

describe('refusals and resource safeguards (end to end)', () => {
  const minimal = (content: string, extra = '') => assemblePdf([
    { num: 1, body: '<</Type/Catalog/Pages 2 0 R>>' }, { num: 2, body: '<</Type/Pages/Count 1/Kids[3 0 R]>>' },
    { num: 3, body: `<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R${extra}>>` },
    { num: 4, body: '<<>>', stream: Buffer.from(content) },
  ], '<</Root 1 0 R/Size 5>>');
  const code = (fn: () => unknown) => { try { fn(); return 'none'; } catch (e) { assert.ok(e instanceof BridgeError); return `${e.code}:${e.details.reason ?? ''}:${e.details.feature ?? e.details.limit ?? ''}`; } };

  test('malformed, unsupported, oversized and over-complex inputs are refused with fixed tokens', () => {
    const page = '0 0 1 1 re f';
    assert.equal(code(() => extractNotebook(Buffer.from('not a pdf'), () => {})), 'PDF_INVALID:header:');
    assert.equal(code(() => extractNotebook(minimal(page).subarray(0, 200), () => {})), code(() => extractNotebook(minimal(page).subarray(0, 200), () => {})));
    assert.match(code(() => extractNotebook(minimal(page, '/Rotate 33'), () => {})), /unsupported:rotation/);
    assert.match(code(() => extractNotebook(Buffer.from(minimal(page).toString('latin1').replace('[0 0 200 200]', '[0 0 99999 200]'), 'latin1'), () => {})), /TOO_LARGE::page-size/);
    assert.match(code(() => extractNotebook(minimal('0 0 m ' + '1 1 l '.repeat(5000) + 'f'), () => {}, { contentLimits: { maxPoints: 1000 } })), /TOO_LARGE::content-points/);
    const bomb = assemblePdf([
      { num: 1, body: '<</Type/Catalog/Pages 2 0 R>>' }, { num: 2, body: '<</Type/Pages/Count 1/Kids[3 0 R]>>' },
      { num: 3, body: '<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R>>' },
      { num: 4, body: '<</Filter/FlateDecode>>', stream: zlib.deflateSync(Buffer.alloc(16 * 1024 * 1024, 0x20)) },
    ], '<</Root 1 0 R/Size 5>>');
    assert.match(code(() => extractNotebook(bomb, () => {})), /TOO_LARGE::stream-decoded-size/);
  });

  test('a page with unsupported content is reported as partial or unsupported, never silently complete', () => {
    const { pages } = collect(minimal('BT /F1 9 Tf (x) Tj ET 0 0 m 10 0 l 10 10 l f'));
    assert.equal(pages[0]!.status, 'partial');
    assert.deepEqual(pages[0]!.unsupported, ['text']);
    const { pages: p2 } = collect(minimal('BI /W 1 /H 1 ID x EI'));
    assert.equal(p2[0]!.status, 'unsupported');
  });

  test('memory and time: a 10-page dense synthetic notebook is processed one page at a time within bounds', () => {
    const builders = Array.from({ length: 10 }, (_, k) => { const b = new PageBuilder(); const r = b.region('text'); for (let line = 0; line < 20; line++) { const l = b.newLine(); b.text('lot 12 + x = 7 ozz', 20, 40 + line * 27, 16, r, { line: l, seed: k * 100 + line }); } return { builder: b }; });
    const pdf = buildHandwritingPdf(builders).pdf;
    const rss0 = process.memoryUsage().rss;
    let peak = rss0, n = 0;
    const t0 = performance.now();
    extractNotebook(pdf, (p) => { n++; assert.equal(p.units.length, 320); peak = Math.max(peak, process.memoryUsage().rss); });
    const ms = performance.now() - t0;
    assert.equal(n, 10);
    assert.ok(peak - rss0 < 250 * 1024 * 1024, `RSS growth ${(peak - rss0) / 1048576} MB`);
    assert.ok(ms < 60_000, `${ms} ms`);
    if (process.env.E3A_REPORT) console.log(`10 pages, 3200 strokes: ${ms.toFixed(0)} ms, RSS growth ${((peak - rss0) / 1048576).toFixed(1)} MB`);
  });
});
