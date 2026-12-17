import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPdf, E2_PAGE, filledOutlineContent, IMAGE, RM_LIKE, TEXT, VECTOR } from '../export/syntheticPdf.ts';
import { inspectPdf, LIMITS } from '../export/pdfInspect.ts';
import { routeDocument, routePage } from '../export/route.ts';

const vec = { content: VECTOR }, img = { content: IMAGE, image: true }, txt = { content: TEXT };

test('page classes: vector, raster, text layer, mixed, empty', () => {
  const o = inspectPdf(buildPdf([vec, img, txt, { content: `${VECTOR} ${IMAGE}`, image: true }, { content: '' }]));
  assert.deepEqual(o.pages.map((p) => p.pageClass), ['vector-only', 'raster-only', 'text-only', 'mixed', 'empty']);
  assert.deepEqual(o.problems, []);
  assert.equal(o.pageCount, 5);
  assert.equal(o.declaredCount, 5);
});

test('inline images and FlateDecode content are handled', () => {
  const o = inspectPdf(buildPdf([{ content: 'q 10 0 0 10 0 0 cm BI /W 1 /H 1 /CS /G /BPC 8 ID \x80 EI Q' }, { content: VECTOR, deflate: true }]));
  assert.equal(o.pages[0]!.ops.inlineImage, 1);
  assert.equal(o.pages[0]!.pageClass, 'raster-only');
  assert.equal(o.pages[1]!.pageClass, 'vector-only');
});

test('a name that is not an image XObject does not count as an image', () => {
  const o = inspectPdf(buildPdf([{ content: '/Im1 Do' }]));
  assert.equal(o.pages[0]!.ops.image, 0, 'no /XObject resource declared');
});

test('the observation is sanitized: no document strings survive', () => {
  const o = inspectPdf(buildPdf([txt, vec]));
  const json = JSON.stringify(o);
  for (const s of ['SYNTHETIC', 'Helvetica', 'F1', 'Im1']) assert.ok(!json.includes(s), s);
});

test('rotation: inherited, normalised, invalid', () => {
  const o = inspectPdf(buildPdf([vec, { content: VECTOR, rotate: -90 }, { content: VECTOR, rotate: 45 }], { inheritRotate: 180 }));
  assert.deepEqual(o.pages.map((p) => p.rotate), [180, 270, null]);
  assert.ok(o.pages[2]!.problems.includes('invalid-rotate'));
});

test('MediaBox: inherited, unexpected aspect, invalid, missing', () => {
  const a = inspectPdf(buildPdf([vec], { inheritMediaBox: RM_LIKE }));
  assert.deepEqual(a.pages[0]!.size, [447.3, 596.4]);
  const b = inspectPdf(buildPdf([{ content: VECTOR, mediaBox: [0, 0, 612, 792] }, { content: VECTOR, mediaBox: [0, 0, 0, 10] }, { content: VECTOR, mediaBox: '(oops)' }]));
  assert.deepEqual(b.pages[0]!.size, [612, 792]);
  assert.ok(b.pages[1]!.problems.includes('invalid-mediabox'));
  assert.ok(b.pages[2]!.problems.includes('invalid-mediabox'));
});

test('malformed documents produce problem codes, never exceptions', () => {
  const cases: [Uint8Array, string][] = [
    [Buffer.from('<html>not a pdf</html>'), 'not-a-pdf'],
    [buildPdf([vec, vec], { countOverride: 5 }), 'count-mismatch'],
    [buildPdf([vec], { brokenKidRef: true }), 'missing-object'],
    [buildPdf([vec], { cycle: true }), 'page-tree-cycle'],
    [buildPdf([{ content: VECTOR, noContents: true }]), 'missing-contents'],
    [buildPdf([{ content: VECTOR, deflate: true }], { unsupportedFilter: true }), 'unsupported-filter'],
    [buildPdf([{ content: VECTOR, deflate: true }], { corruptDeflate: true }), 'inflate-failed'],
  ];
  for (const [bytes, code] of cases) assert.ok(inspectPdf(bytes).problems.includes(code as never), `${code}: ${inspectPdf(bytes).problems}`);
  for (let cut = 0; cut < buildPdf([vec, img]).length; cut += 37) assert.doesNotThrow(() => inspectPdf(buildPdf([vec, img], { truncateAt: cut })), `truncated at ${cut}`);
});

test('truncation loses pages or the catalogue and is never reported as complete', () => {
  const full = buildPdf([vec, img, vec]);
  const t = inspectPdf(full.subarray(0, Math.floor(full.length * 0.6)));
  assert.equal(routeDocument(t, 3).coverageComplete, false);
});

test('size cap is enforced before parsing', () => {
  const big = new Uint8Array(LIMITS.maxBytes + 1); big.set(Buffer.from('%PDF-1.7'));
  assert.deepEqual(inspectPdf(big).problems, ['too-large']);
});

test('routes: vector → strokes, raster → OCR, text layer never ink, rotated and odd sizes not command-eligible', () => {
  const o = inspectPdf(buildPdf([vec, img, txt, { content: `${VECTOR} ${IMAGE} ${TEXT}`, image: true, rotate: 90 }, { content: VECTOR, mediaBox: [0, 0, 612, 792] }]));
  const r = routeDocument(o, 5);
  assert.deepEqual(r.pages.map((p) => p.route), ['strokes-from-vector', 'raster-ocr', 'blank', 'vector-and-raster', 'strokes-from-vector']);
  // R8.4: none of these pages has the E2-verified structure (stroked paths, raster, R8.3 page size), so none is
  // ANSWER/UNLOCK-eligible any more (R8.3 expected [true, true, false, false, false]).
  assert.deepEqual(r.pages.map((p) => p.commandEligible), [false, false, false, false, false]);
  assert.ok(r.pages.every((p) => p.structure === 'unverified'));
  assert.equal(r.pages[2]!.textLayer, 'present-not-ink');
  assert.ok(r.pages[4]!.flags.includes('unexpected-dimensions'));
  assert.equal(r.pages[3]!.undoRotate, 90);
  assert.equal(r.coverageComplete, true);
  assert.ok(Math.abs(r.pages[0]!.scale! - 1404 / 447.3) < 1e-9);
});

test('document coverage fails closed on page-count mismatch with the expected count, or an unreadable page', () => {
  const o = inspectPdf(buildPdf([vec, vec]));
  assert.equal(routeDocument(o, 3).coverageComplete, false);
  const bad = inspectPdf(buildPdf([vec, { content: VECTOR, deflate: true }], { corruptDeflate: true }));
  const r = routeDocument(bad, 2);
  assert.equal(r.pages[1]!.route, 'fail-closed');
  assert.equal(r.coverageComplete, false);
  assert.equal(routePage({ ...o.pages[0]!, problems: ['stream-truncated'] }).route, 'fail-closed');
});

test('multi-page documents up to a bounded size', () => {
  const o = inspectPdf(buildPdf(Array.from({ length: 120 }, (_, i) => (i % 3 === 0 ? vec : i % 3 === 1 ? img : txt))));
  assert.equal(o.pageCount, 120);
  assert.deepEqual(o.classes, { 'vector-only': 40, 'raster-only': 40, 'text-only': 40, mixed: 0, empty: 0, unreadable: 0 });
});

// ---------- R8.4 Part A: E2 structural profile ----------
import { E2_EVIDENCE, matchesE2Structure } from '../export/route.ts';

/** Invented outline polygons: n thin quadrilateral "strokes" with k straight segments each (no real handwriting). */
function outlines(n: number, k: number): [number, number][][][] {
  return Array.from({ length: n }, (_, i) => {
    const x = 40 + (i % 10) * 35, y = 500 - Math.floor(i / 10) * 40;
    const top: [number, number][] = Array.from({ length: k }, (_, j) => [x + j * 2, y + Math.sin(j) * 3 + 0.6]);
    const bottom: [number, number][] = top.map(([px, py]) => [px, py - 1.2]).reverse();
    return [[...top, ...bottom]];
  });
}

test('R8.4 E2 profile: filled straight-segment outlines on a 445 x 594 page, orphan page object ignored', () => {
  const bytes = buildPdf([{ content: filledOutlineContent(outlines(33, 8)), mediaBox: E2_PAGE, deflate: true }], { orphanPage: true, noFontOrImage: true });
  const o = inspectPdf(bytes);
  assert.equal(o.version, '1.7');
  assert.equal(o.pageCount, 1, 'the orphan /Page object is not counted');
  assert.equal(o.orphanPageObjects, 1);
  assert.equal(o.fontObjects, 0); assert.equal(o.imageObjects, 0);
  const p = o.pages[0]!;
  assert.deepEqual(p.size, [445, 594]);
  assert.equal(p.shape.evenOddFills, 33);
  assert.equal(p.shape.subpaths, 33);
  assert.equal(p.shape.lineSegments, 33 * 15);
  assert.equal(p.shape.curves, 0);
  assert.equal(matchesE2Structure(p), true);
  const r = routeDocument(o, 1);
  assert.equal(r.coverageComplete, true);
  assert.deepEqual(r.unverified, []);
  assert.equal(r.pages[0]!.route, 'strokes-from-vector');
  assert.equal(r.pages[0]!.structure, 'matches-e2');
  assert.equal(r.pages[0]!.commandEligible, true);
  assert.ok(Math.abs(r.pages[0]!.scale! - 1404 / 445) < 1e-9, 'E2 aspect 445/594 is within 1 % of 1404/1872');
  assert.equal(E2_EVIDENCE.penTiming, 'unavailable');
});

test('R8.4: structures NOT covered by E2 are recognized but never ANSWER/UNLOCK-eligible', () => {
  const good = filledOutlineContent(outlines(5, 4));
  const variants: [string, Uint8Array][] = [
    ['curves', buildPdf([{ content: '0 0 0 rg 100 100 m 120 140 160 140 180 100 c h f* 0 0 0 rg 10 10 m 20 20 l h f*', mediaBox: E2_PAGE }], { noFontOrImage: true })],
    ['stroked paths', buildPdf([{ content: VECTOR, mediaBox: E2_PAGE }], { noFontOrImage: true })],
    ['text layer (imported PDF)', buildPdf([{ content: `${good} ${TEXT}`, mediaBox: E2_PAGE }])],
    ['raster page', buildPdf([{ content: IMAGE, image: true, mediaBox: E2_PAGE }])],
    ['other page size', buildPdf([{ content: good, mediaBox: RM_LIKE }], { noFontOrImage: true })],
    ['rotated', buildPdf([{ content: good, mediaBox: E2_PAGE, rotate: 90 }], { noFontOrImage: true })],
  ];
  for (const [name, bytes] of variants) {
    const r = routeDocument(inspectPdf(bytes), 1);
    assert.equal(r.pages[0]!.structure, 'unverified', name);
    assert.equal(r.pages[0]!.commandEligible, false, name);
    assert.ok(r.unverified.length > 0, name);
  }
});

test('R8.4: a multi-page export of E2-like pages is flagged unverified at document level (pages may still match)', () => {
  const page = { content: filledOutlineContent(outlines(3, 4)), mediaBox: E2_PAGE };
  const r = routeDocument(inspectPdf(buildPdf([page, page, page], { orphanPage: true, noFontOrImage: true })), 3);
  assert.equal(r.coverageComplete, true);
  assert.ok(r.unverified.some((u) => /multi-page/.test(u)));
  assert.ok(r.pages.every((p) => p.structure === 'matches-e2'));
  assert.equal(routeDocument(inspectPdf(buildPdf([page, page], { noFontOrImage: true })), 3).coverageComplete, false, 'a missing page still fails coverage');
});

test('R8.4: the observation stays sanitized (new fields are counts only)', () => {
  const o = inspectPdf(buildPdf([{ content: `${filledOutlineContent(outlines(2, 3))} ${TEXT}`, mediaBox: E2_PAGE }], { orphanPage: true }));
  const json = JSON.stringify(o);
  assert.doesNotMatch(json, /SYNTHETIC|Helvetica/);
  for (const v of Object.values(o.pages[0]!.shape)) assert.equal(typeof v, 'number');
});
