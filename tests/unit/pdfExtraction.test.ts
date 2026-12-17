// E3a checkpoint 1: bounded PDF structure and vector extraction (synthetic only).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { BridgeError } from '../../src/errors.ts';
import { PDF_LIMITS, effectiveLimits, openPdf } from '../../src/extraction/pdfDocument.ts';
import { CONTENT_LIMITS, extractPageVectors } from '../../src/extraction/vectorContent.ts';
import { PageBuilder, assemblePdf, buildHandwritingPdf, outlineRings, type RawObj } from '../fixtures/syntheticHandwriting.ts';

/** A minimal one-page PDF with raw content (identity CTM; user space = PDF space). */
function rawPdf(content: string, o: { media?: string; pageExtra?: string; trailerExtra?: string; extra?: RawObj[]; streamDict?: string; stream?: Uint8Array; pagesExtra?: string } = {}): Buffer {
  const objs: RawObj[] = [
    { num: 1, body: '<</Type/Catalog/Pages 2 0 R>>' },
    { num: 2, body: `<</Type/Pages/Count 1/Kids[3 0 R]${o.pagesExtra ?? ''}>>` },
    { num: 3, body: `<</Type/Page/Parent 2 0 R/MediaBox${o.media ?? '[0 0 200 200]'}/Contents 4 0 R/Resources<<>>${o.pageExtra ?? ''}>>` },
    { num: 4, body: o.streamDict ?? '<<>>', stream: o.stream ?? Buffer.from(content, 'latin1') },
    ...(o.extra ?? []),
  ];
  return assemblePdf(objs, `<</Root 1 0 R/Size ${objs.length + 1}${o.trailerExtra ?? ''}>>`);
}
const vectors = (pdf: Buffer, limits = {}) => { const d = openPdf(pdf); return extractPageVectors(d, d.pages[0]!, limits); };
function refused(reason: string | RegExp, key: 'reason' | 'feature' | 'limit' = 'reason') {
  return (err: unknown) => {
    assert.ok(err instanceof BridgeError, String(err));
    const v = String(err.details[key]);
    if (typeof reason === 'string') assert.equal(v, reason); else assert.match(v, reason);
    assert.ok(!/synthetic|[0-9]{3,}/.test(err.message), 'fixed message');
    return true;
  };
}
const unsupported = (feature: string) => refused(feature, 'feature');
const limit = (name: string) => refused(name, 'limit');
function ringBox(r: Float64Array) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]!); x1 = Math.max(x1, r[i]!); y0 = Math.min(y0, r[i + 1]!); y1 = Math.max(y1, r[i + 1]!); }
  return { x0, y0, x1, y1 };
}
function textPage(s = 'lot 12 + x', size = 30) {
  const b = new PageBuilder();
  const r = b.region('text');
  b.newLine();
  b.text(s, 40, 100, size, r);
  return b;
}

describe('page tree and structure', () => {
  test('observed structure: one page from the tree, the orphan page object ignored, version and counts', () => {
    const { pdf, truth } = buildHandwritingPdf([{ builder: textPage() }]);
    const doc = openPdf(pdf);
    assert.equal(doc.version, '1.7');
    assert.equal(doc.pages.length, 1);
    assert.equal(doc.orphanPageObjects, 1);
    assert.equal(doc.declaredPageCount, 1);
    assert.deepEqual(doc.warnings, []);
    const v = extractPageVectors(doc, doc.pages[0]!);
    assert.equal(v.status, 'ok');
    assert.deepEqual([v.width, v.height], [445, 594]);
    assert.equal(v.shapes.length, truth[0]!.strokes.length);
  });

  test('every extracted shape matches its synthetic outline after the CTM (scale + y-flip) within 0.01 pt', () => {
    const b = textPage('ox 7 = c', 24);
    const { pdf } = buildHandwritingPdf([{ builder: b }]);
    const v = vectors(pdf);
    b.truth.strokes.forEach((s, i) => {
      const rings = outlineRings(s);
      const shape = v.shapes[i]!;
      assert.equal(shape.subpaths.length, rings.length, 'subpaths per stroke (closed strokes have an inner ring)');
      rings.forEach((r, k) => {
        const got = shape.subpaths[k]!;
        assert.equal(got.length, r.length);
        for (let j = 0; j < r.length; j++) assert.ok(Math.abs(got[j]! - r[j]!) < 0.01, `stroke ${i} ring ${k} coordinate ${j}`);
      });
      const boxes = rings.map(ringBox);
      const e = { x0: Math.min(...boxes.map((x) => x.x0)), y1: Math.max(...boxes.map((x) => x.y1)) };
      assert.ok(Math.abs(shape.bbox.x0 - e.x0) < 0.01 && Math.abs(shape.bbox.y1 - e.y1) < 0.01);
      assert.equal(shape.paint, 'fill');
      assert.equal(shape.fillRule, 'evenodd');
      assert.deepEqual(shape.fillColor, { r: 0, g: 0, b: 0 });
      assert.equal(shape.index, i, 'drawing order kept as provenance');
    });
  });

  test('identity CTM and page-space content give the same geometry as the scaled form', () => {
    const b = textPage('z1', 40);
    const a = vectors(buildHandwritingPdf([{ builder: b }], { scale: 0 }).pdf);
    const c = vectors(buildHandwritingPdf([{ builder: b }]).pdf);
    a.shapes.forEach((s, i) => assert.ok(Math.abs(s.bbox.x0 - c.shapes[i]!.bbox.x0) < 0.01 && Math.abs(s.bbox.y0 - c.shapes[i]!.bbox.y0) < 0.01));
  });

  test('multi-page nested page tree: pages in tree order, orphan never counted', () => {
    const specs = [textPage('l'), textPage('ll'), textPage('lll')].map((builder) => ({ builder }));
    const doc = openPdf(buildHandwritingPdf(specs, { nestedTree: true }).pdf);
    assert.equal(doc.pages.length, 3);
    assert.equal(doc.orphanPageObjects, 1);
    assert.deepEqual(doc.pages.map((p) => extractPageVectors(doc, p).shapes.length), [1, 2, 3]);
    assert.deepEqual(doc.pages.map((p) => p.index), [0, 1, 2]);
  });

  test('MediaBox, Resources and Rotate are inherited from page-tree nodes; CropBox clips the visible page', () => {
    const pdf = assemblePdf([
      { num: 1, body: '<</Type/Catalog/Pages 2 0 R>>' },
      { num: 2, body: '<</Type/Pages/Count 1/Kids[3 0 R]/MediaBox[0 0 300 400]/Rotate 90>>' },
      { num: 3, body: '<</Type/Page/Parent 2 0 R/CropBox[10 20 210 320]/Contents 4 0 R>>' },
      { num: 4, body: '<<>>', stream: Buffer.from('15 25 m 25 25 l 25 35 l f') },
    ], '<</Root 1 0 R/Size 5>>');
    const doc = openPdf(pdf);
    const p = doc.pages[0]!;
    assert.deepEqual(p.mediaBox, { x0: 0, y0: 0, x1: 300, y1: 400 });
    assert.deepEqual(p.cropBox, { x0: 10, y0: 20, x1: 210, y1: 320 });
    assert.equal(p.rotate, 90);
    const v = extractPageVectors(doc, p);
    assert.deepEqual([v.width, v.height], [300, 200], 'rotated: displayed width is the crop height');
    // unrotated top-left (u, v) = (x - 10, 320 - y); rotated clockwise: (H - v, u) with H = 300
    const pts = Array.from(v.shapes[0]!.subpaths[0]!);
    assert.deepEqual(pts, [5, 5, 5, 15, 15, 15]);
  });

  test('rotation 180 and 270 map the page corners correctly', () => {
    // user (10, 10) on a 200 x 200 page: unrotated top-left (u, v) = (10, 190)
    // 180: (W - u, H - v) = (190, 10); 270: (v, W - u) = (190, 190)
    for (const [rot, expect] of [[180, [190, 10]], [270, [190, 190]]] as const) {
      const v = vectors(rawPdf('10 10 m 12 10 l 12 12 l f', { pageExtra: `/Rotate ${rot}` }));
      assert.deepEqual([v.shapes[0]!.subpaths[0]![0], v.shapes[0]!.subpaths[0]![1]], expect, `rotate ${rot}`);
    }
  });

  test('a declared page count that disagrees with the tree is reported, never trusted', () => {
    const doc = openPdf(Buffer.from(rawPdf('').toString('latin1').replace('/Count 1', '/Count 7'), 'latin1'));
    assert.equal(doc.pages.length, 1);
    assert.equal(doc.declaredPageCount, 7);
    assert.deepEqual(doc.warnings, ['page-count-mismatch']);
  });

  test('a later definition of an object wins (incremental update)', () => {
    const base = rawPdf('0 0 m 10 0 l 10 10 l f');
    const update = Buffer.from('\n4 0 obj\n<</Length 23>>\nstream\n0 0 m 10 0 l 0 10 l f f\nendstream\nendobj\ntrailer\n<</Root 1 0 R/Size 5>>\n%%EOF\n', 'latin1');
    const v = vectors(Buffer.concat([base, update]));
    assert.equal(v.shapes.length, 1);
    assert.deepEqual(Array.from(v.shapes[0]!.subpaths[0]!), [0, 200, 10, 200, 0, 190]);
  });
});

describe('vector content', () => {
  test('cm with q/Q nesting, rectangles, closepath, nonzero vs even-odd, stroke width scaled to page units', () => {
    const v = vectors(rawPdf('q 2 0 0 2 10 10 cm 0 0 m 10 0 l 10 10 l h f Q 0 0 5 5 re f* q 3 w 0 0 1 RG 0 50 m 50 50 l S Q'));
    assert.equal(v.shapes.length, 3);
    assert.deepEqual(Array.from(v.shapes[0]!.subpaths[0]!), [10, 190, 30, 190, 30, 170]);
    assert.equal(v.shapes[0]!.closed[0], true);
    assert.equal(v.shapes[0]!.fillRule, 'nonzero');
    assert.equal(v.shapes[1]!.fillRule, 'evenodd');
    assert.deepEqual(Array.from(v.shapes[1]!.subpaths[0]!), [0, 200, 5, 200, 5, 195, 0, 195]);
    assert.equal(v.shapes[2]!.paint, 'stroke');
    assert.equal(v.shapes[2]!.lineWidth, 3);
    assert.deepEqual(v.shapes[2]!.strokeColor, { r: 0, g: 0, b: 1 });
    assert.equal(v.status, 'ok');
  });

  test('successive cm operators compose in PDF order (the later one applies first to coordinates)', () => {
    // 2x scale, then translate by 10 in the scaled space: (0, 0) -> (20, 0) user -> (20, 200) page
    const v = vectors(rawPdf('2 0 0 2 0 0 cm 1 0 0 1 10 0 cm 0 0 m 1 0 l 1 1 l f'));
    assert.deepEqual(Array.from(v.shapes[0]!.subpaths[0]!), [20, 200, 22, 200, 22, 198]);
  });

  test('curves are flattened into bounded straight segments on the curve and recorded per shape', () => {
    const v = vectors(rawPdf('0 0 m 100 0 100 100 0 100 c f'));
    const s = v.shapes[0]!;
    assert.equal(s.flattenedCurves, 1);
    assert.ok(s.segments > 10 && s.segments <= CONTENT_LIMITS.maxCurveSteps + 1);
    const pts = s.subpaths[0]!;
    // every flattened point lies on the cubic for some t (check against dense samples)
    const curve = Array.from({ length: 2001 }, (_, i) => { const t = i / 2000, u = 1 - t; return [3 * u * u * t * 100 + 3 * u * t * t * 100, 200 - (3 * u * t * t * 100 + t * t * t * 100)]; });
    for (let i = 0; i < pts.length; i += 2) {
      const d = Math.min(...curve.map(([x, y]) => Math.hypot(x! - pts[i]!, y! - pts[i + 1]!)));
      assert.ok(d < 0.1, `point ${i / 2} off the curve by ${d}`);
    }
    assert.ok(s.bbox.x1 <= 75.01, 'inside the convex hull');
  });

  test('v and y curve forms and colour spaces: gray, CMYK, named DeviceRGB, ICCBased by component count', () => {
    const extra: RawObj[] = [{ num: 5, body: '<</N 3>>', stream: Buffer.from('icc') }];
    const v = vectors(Buffer.from(assemblePdf([
      { num: 1, body: '<</Type/Catalog/Pages 2 0 R>>' }, { num: 2, body: '<</Type/Pages/Count 1/Kids[3 0 R]>>' },
      { num: 3, body: '<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R/Resources<</ColorSpace<</C1/DeviceRGB/C2[/ICCBased 5 0 R]>>>>>>' },
      { num: 4, body: '<<>>', stream: Buffer.from('0.5 g 0 0 m 10 10 20 0 v f 0 0 0 1 k 0 0 m 10 10 20 0 y f /C1 cs 1 0 0 sc 0 0 1 1 re f /C2 cs 0 1 0 scn 0 0 1 1 re f') },
      ...extra,
    ], '<</Root 1 0 R/Size 6>>')));
    assert.equal(v.status, 'ok', v.unsupported.join());
    assert.deepEqual(v.shapes.map((s) => s.fillColor), [{ r: 0.5, g: 0.5, b: 0.5 }, { r: 0, g: 0, b: 0 }, { r: 1, g: 0, b: 0 }, { r: 0, g: 1, b: 0 }]);
    assert.equal(v.shapes[0]!.flattenedCurves, 1);
  });

  test('disconnected and overlapping shapes stay separate, in drawing order; several subpaths per fill are kept together', () => {
    const b = new PageBuilder();
    const r = b.region('text');
    b.text('x', 40, 100, 30, r); // two crossing strokes
    b.text('l', 200, 100, 30, r); // disconnected
    const v1 = vectors(buildHandwritingPdf([{ builder: b }]).pdf);
    assert.equal(v1.shapes.length, 3);
    const v3 = vectors(buildHandwritingPdf([{ builder: b, strokesPerFill: 3 }]).pdf);
    assert.equal(v3.shapes.length, 1);
    assert.equal(v3.shapes[0]!.subpaths.length, 3);
  });

  test('opacity from ExtGState is recorded (highlighter-like fills)', () => {
    const v = vectors(Buffer.from(assemblePdf([
      { num: 1, body: '<</Type/Catalog/Pages 2 0 R>>' }, { num: 2, body: '<</Type/Pages/Count 1/Kids[3 0 R]>>' },
      { num: 3, body: '<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R/Resources<</ExtGState<</H<</ca 0.3/CA 0.4>>>>>>>>' },
      { num: 4, body: '<<>>', stream: Buffer.from('/H gs 1 1 0 rg 0 0 50 10 re f') },
    ], '<</Root 1 0 R/Size 5>>')));
    assert.equal(v.shapes[0]!.fillAlpha, 0.3);
    assert.equal(v.shapes[0]!.strokeAlpha, 0.4);
  });
});

describe('unsupported content is recorded, never guessed', () => {
  const cases: Array<[string, string, string]> = [
    ['text objects', 'BT /F1 12 Tf 10 10 Td (hello) Tj ET 0 0 1 1 re f', 'text'],
    ['XObjects', '/Im1 Do 0 0 1 1 re f', 'xobject'],
    ['shadings', '/Sh1 sh 0 0 1 1 re f', 'shading'],
    ['clipping', '0 0 10 10 re W n 0 0 1 1 re f', 'clipping-ignored'],
    ['pattern colour', '/Pattern cs /P1 scn 0 0 1 1 re f', 'colour-space'],
    ['unknown operators', 'foo 0 0 1 1 re f', 'unknown-operator'],
    ['unbalanced restore', 'Q 0 0 1 1 re f', 'unbalanced-restore'],
  ];
  for (const [label, content, token] of cases) {
    test(`${label}: page is "partial", the token is recorded, vector shapes are still extracted`, () => {
      const v = vectors(rawPdf(content));
      assert.equal(v.status, 'partial');
      assert.ok(v.unsupported.includes(token), v.unsupported.join());
      assert.equal(v.shapes.length, 1);
    });
  }
  test('text objects are counted, and shapes painted under a clip are flagged', () => {
    const v = vectors(rawPdf('BT ET BT ET q 0 0 10 10 re W n 0 0 1 1 re f Q 0 0 1 1 re f'));
    assert.equal(v.stats.textObjects, 2);
    assert.deepEqual(v.shapes.map((s) => s.clipped), [true, false]);
  });
  test('an inline image makes the whole page unsupported, with no geometry', () => {
    const v = vectors(rawPdf('0 0 1 1 re f BI /W 1 /H 1 /CS /G /BPC 8 ID \x00 EI 0 0 1 1 re f'));
    assert.equal(v.status, 'unsupported');
    assert.deepEqual(v.unsupported, ['inline-image']);
    assert.equal(v.shapes.length, 0);
  });
});

describe('document-level refusals (safe failure)', () => {
  const page = '0 0 1 1 re f';
  test('unsupported structures', () => {
    assert.throws(() => openPdf(rawPdf(page, { trailerExtra: '/Encrypt<</Filter/Standard>>' })), unsupported('encryption'));
    assert.throws(() => openPdf(rawPdf(page, { extra: [{ num: 5, body: '<</Type/XRef/W[1 1 1]>>', stream: Buffer.from('x') }] })), unsupported('xref-stream'));
    assert.throws(() => openPdf(rawPdf(page, { extra: [{ num: 5, body: '<</Type/ObjStm/N 1/First 2>>', stream: Buffer.from('x') }] })), unsupported('object-stream'));
    assert.throws(() => vectors(rawPdf(page, { streamDict: '<</Filter/LZWDecode>>' })), unsupported('filter'));
    assert.throws(() => vectors(rawPdf(page, { streamDict: '<</Filter[/FlateDecode/ASCIIHexDecode]>>' })), unsupported('filter-chain'));
    assert.throws(() => vectors(rawPdf(page, { streamDict: '<</Filter/FlateDecode/DecodeParms<</Predictor 12>>>>', stream: zlib.deflateSync(page) })), unsupported('decode-parameters'));
    assert.throws(() => openPdf(rawPdf(page, { pageExtra: '/Rotate 45' })), unsupported('rotation'));
  });

  test('malformed structures', () => {
    const good = rawPdf(page).toString('latin1');
    const b = (s: string) => Buffer.from(s, 'latin1');
    assert.throws(() => openPdf(b(good.replace('%PDF-1.7', 'XPDF-1.7'))), refused('header'));
    assert.throws(() => openPdf(b(good.replace(/trailer[\s\S]*$/, ''))), refused('no-trailer'));
    assert.throws(() => openPdf(b(good.replace('/Root 1 0 R', '/Root 9 0 R'))), refused('no-root'));
    assert.throws(() => openPdf(b(good.replace('/Type/Pages', '/Type/Bogus'))), refused('no-page-tree'));
    assert.throws(() => openPdf(b(good.replace('/Kids[3 0 R]', '/Kids[3 0 R 3 0 R]'))), refused('page-tree-cycle'));
    assert.throws(() => openPdf(b(good.replace('/Kids[3 0 R]', '/Kids[2 0 R]'))), refused('page-tree-cycle'));
    assert.throws(() => openPdf(b(good.replace('/Kids[3 0 R]', '/Kids[3]'))), refused('page-tree-kid-not-reference'));
    assert.throws(() => openPdf(b(good.replace(/\/Length \d+/, '/Length 9999'))), refused('stream-length'));
    assert.throws(() => openPdf(b(good.replace(/\/Length \d+/, '/Length 3'))), refused('stream-length'));
    assert.throws(() => openPdf(b(good.slice(0, Math.floor(good.length / 2)))), (e: unknown) => e instanceof BridgeError);
    assert.throws(() => openPdf(b(good.replace('/MediaBox[0 0 200 200]', '/MediaBox[0 0 0 0]'))), refused('media-box'));
    assert.throws(() => openPdf(b(good.replace('/MediaBox[0 0 200 200]', '/MediaBox[0 0 abc 1]'))), (e: unknown) => e instanceof BridgeError);
    assert.throws(() => openPdf(b(good.replace('endobj', 'endobx'))), refused('missing-endobj'));
    assert.throws(() => vectors(rawPdf(page, { streamDict: '<</Filter/FlateDecode>>', stream: Buffer.from('not zlib data') })), refused('stream-corrupt'));
    assert.throws(() => vectors(rawPdf('0 0 m 1 1 l (unterminated f')), refused('unterminated-string'));
    assert.throws(() => openPdf(rawPdf(page, { extra: [{ num: 5, body: '['.repeat(40) + ']'.repeat(40) }] })), limit('nesting'));
  });

  test('resource limits: size, objects, pages, page size, decoded size (bomb), work, operators, points, shapes, state depth', () => {
    const p = rawPdf(page);
    assert.throws(() => openPdf(p, { limits: { maxFileBytes: 100 } }), limit('file-size'));
    assert.throws(() => openPdf(p, { limits: { maxObjects: 2 } }), limit('objects'));
    const three = buildHandwritingPdf([textPage('l'), textPage('l'), textPage('l')].map((builder) => ({ builder }))).pdf;
    assert.throws(() => openPdf(three, { limits: { maxPages: 2 } }), limit('pages'));
    assert.throws(() => openPdf(rawPdf(page, { media: '[0 0 20000 100]' })), limit('page-size'));
    const bomb = zlib.deflateSync(Buffer.alloc(4 * 1024 * 1024, 0x20));
    assert.ok(bomb.length < 20_000);
    assert.throws(() => openPdf(rawPdf('', { streamDict: '<</Filter/FlateDecode>>', stream: bomb }), { limits: { maxStreamDecodedBytes: 1024 * 1024 } }), limit('stream-decoded-size'));
    assert.throws(() => openPdf(three, { limits: { maxWork: 50 } }), limit('work'));
    assert.throws(() => vectors(rawPdf(page.repeat(1).replace('f', 'f 0 0 1 1 re f 0 0 1 1 re f')), { maxOperators: 3 }), limit('content-operators'));
    assert.throws(() => vectors(rawPdf('0 0 m 1 1 l 2 2 l 3 3 l f'), { maxPoints: 3 }), limit('content-points'));
    assert.throws(() => vectors(rawPdf('0 0 1 1 re f 0 0 1 1 re f'), { maxShapes: 1 }), limit('content-shapes'));
    assert.throws(() => vectors(rawPdf('q '.repeat(CONTENT_LIMITS.maxStateDepth + 1))), limit('content-state-depth'));
    assert.throws(() => vectors(rawPdf('1 '.repeat(CONTENT_LIMITS.maxOperands + 1))), limit('content-operands'));
  });

  test('decompression is capped while inflating (a bomb is never fully expanded in memory)', () => {
    const seen: number[] = [];
    const original = zlib.inflateSync;
    (zlib as { inflateSync: typeof zlib.inflateSync }).inflateSync = ((buf: zlib.InputType, opts?: zlib.ZlibOptions) => {
      seen.push(opts?.maxOutputLength ?? Infinity);
      return original(buf, opts);
    }) as typeof zlib.inflateSync;
    try {
      const bomb = zlib.deflateSync(Buffer.alloc(4 * 1024 * 1024, 0x20));
      assert.throws(() => openPdf(rawPdf('', { streamDict: '<</Filter/FlateDecode>>', stream: bomb }), { limits: { maxStreamDecodedBytes: 65_536 } }), limit('stream-decoded-size'));
    } finally {
      (zlib as { inflateSync: typeof zlib.inflateSync }).inflateSync = original;
    }
    assert.ok(seen.length >= 1 && seen.every((n) => n <= 65_536), `maxOutputLength ${seen}`);
  });

  test('a document with excessive vector complexity is refused within the default limits, quickly', () => {
    const many = '0 0 m ' + '1 1 l '.repeat(CONTENT_LIMITS.maxPoints + 1) + 'f';
    const pdf = rawPdf('', { streamDict: '<</Filter/FlateDecode>>', stream: zlib.deflateSync(many) });
    const t0 = performance.now();
    assert.throws(() => vectors(pdf), (e: unknown) => e instanceof BridgeError && e.code === 'TOO_LARGE');
    assert.ok(performance.now() - t0 < 30_000);
  });

  test('callers can only lower limits; unknown limit names are rejected', () => {
    assert.equal(effectiveLimits({ maxFileBytes: 1e12 }).maxFileBytes, PDF_LIMITS.maxFileBytes);
    assert.equal(effectiveLimits({ maxFileBytes: 10 }).maxFileBytes, 10);
    assert.throws(() => effectiveLimits({ bogus: 1 } as never), /unknown limit/);
    assert.ok(Object.isFrozen(PDF_LIMITS) && Object.isFrozen(CONTENT_LIMITS));
  });

  test('errors carry fixed messages and tokens only (no document text)', () => {
    try {
      openPdf(Buffer.from('%PDF-1.7\n1 0 obj\n(secret synthetic text\nendobj', 'latin1'));
      assert.fail('should refuse');
    } catch (err) {
      assert.ok(err instanceof BridgeError);
      assert.doesNotMatch(JSON.stringify({ m: err.message, d: err.details }), /secret/);
    }
  });
});
