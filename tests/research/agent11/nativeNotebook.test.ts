// Agent 11 native notebook interpretation: branch tests. Synthetic bytes built in memory only (no .rm/.rmdoc files).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRmV6, nativeToContractStrokes, nativeToPageInk, nativeEngineStrokes, nativeToPageVectors, restoreNativeDirection, alignNativeToUnits, interpretContent, interpretRmdocEntries, FRAME_226DPI, RM_FRAME } from '../../../prototypes/agent11/nativeNotebook.ts';
import { PrototypeError } from '../../../prototypes/agent11/common.ts';
import { writeRmV6, type WLine } from '../../fixtures/agent11/rmV6Writer.ts';

const line = (pts: [number, number][], extra: Partial<WLine> = {}): WLine => ({ points: pts.map(([x, y]) => ({ x, y, pressure: 0.5 })), ...extra });
const E2 = { widthPt: 445, heightPt: 594 };
const refuses = (f: () => unknown, code: string) => assert.throws(f, (e: unknown) => e instanceof PrototypeError && e.code === code && !/\d{3,}|[0-9a-f]{8}-/.test(e.message));

describe('parseRmV6: structure', () => {
  test('reads lines, layer, points (v2) and pen order with direction', () => {
    const p = parseRmV6(writeRmV6({ layers: [{ lines: [line([[-100, 100], [-50, 110], [0, 120]]), line([[10, 300], [10, 200]])] }] }));
    assert.equal(p.format, 'rm-v6');
    assert.deepEqual(p.layers, ['0:11']);
    assert.equal(p.lines.length, 2);
    assert.deepEqual(p.lines[0]!.points.map((q) => [q.x, q.y]), [[-100, 100], [-50, 110], [0, 120]]);
    assert.deepEqual(p.lines[1]!.points.map((q) => q.y), [300, 200], 'upward stroke keeps its direction');
    assert.equal(p.lines[0]!.toolName, 'fineliner');
    assert.ok(Math.abs(p.lines[0]!.points[0]!.pressure - 128 / 255) < 1e-9);
    assert.equal(p.order.complete, true);
    assert.deepEqual({ ...p.integrity, reasons: [...p.integrity.reasons] }, { complete: true, reasons: [] });
    assert.equal(nativeToPageVectors(nativeToPageInk(p, E2), 0).status, 'ok');
  });
  test('v1 points (24 bytes) are read and rescaled like v2', () => {
    const p = parseRmV6(writeRmV6({ pointVersion: 1, layers: [{ lines: [{ points: [{ x: 1.5, y: 2.5, pressure: 0.25, width: 9, speed: 20, direction: 64 }] }] }] }));
    const q = p.lines[0]!.points[0]!;
    assert.equal(p.lines[0]!.pointVersion, 1);
    assert.deepEqual([q.x, q.y, q.pressure, q.width, q.speed], [1.5, 2.5, 0.25, 9, 20]);
    assert.ok(Math.abs(q.direction - 64) < 1e-4);
  });
  test('sequence order (CRDT links) wins over file order', () => {
    const lines = [0, 1, 2, 3].map((i) => line([[i * 10, 0], [i * 10 + 5, 0]]));
    const p = parseRmV6(writeRmV6({ layers: [{ lines }], fileOrder: [2, 0, 3, 1] }));
    assert.deepEqual(p.lines.map((l) => l.points[0]!.x), [0, 10, 20, 30]);
    assert.deepEqual(p.lines.map((l) => l.fileOrder), [1, 3, 0, 2]);
  });
  test('erased (deleted) lines are dropped and counted; neighbours keep their order', () => {
    const p = parseRmV6(writeRmV6({ layers: [{ lines: [line([[0, 0], [1, 1]]), line([[5, 5], [6, 6]], { deleted: true }), line([[9, 9], [8, 8]])] }], fileOrder: [2, 1, 0] }));
    assert.equal(p.deletedItems, 1);
    assert.deepEqual(p.lines.map((l) => l.points[0]!.x), [0, 9]);
  });
  test('two layers keep layer order; lines stay with their layer', () => {
    const p = parseRmV6(writeRmV6({ layers: [{ lines: [line([[0, 0], [1, 0]])] }, { lines: [line([[50, 0], [51, 0]]), line([[60, 0], [61, 0]])] }] }));
    assert.deepEqual(p.layers, ['0:11', '0:12']);
    assert.deepEqual(p.lines.map((l) => [l.parent, l.points[0]!.x]), [['0:11', 0], ['0:12', 50], ['0:12', 60]]);
  });
  test('typed text, anchored groups and unknown blocks are counted, not interpreted', () => {
    const p = parseRmV6(writeRmV6({ layers: [{ lines: [line([[0, 0], [1, 1]])] }], typedText: true, anchoredLayer: true, unknownBlock: true }));
    assert.deepEqual({ ...p.unsupported }, { 'typed-text': 1, 'anchored-group': 1, 'block-0x2a': 1 });
    assert.equal(p.lines.length, 1);
    assert.deepEqual({ ...p.integrity, reasons: [...p.integrity.reasons] }, { complete: false, reasons: ['anchored-group', 'block-0x2a', 'typed-text'] });
    const ink = nativeToPageInk(p, E2);
    assert.equal(ink.complete, false);
    assert.equal(nativeToPageVectors(ink, 0).status, 'partial', 'Agent 1 sees a partial page, not ok');
  });
  test('tree nodes: fields 1-3 (id, label, visibility) are harmless; anchors 7-10 and any other field are not (#21)', () => {
    const base = { layers: [{ lines: [line([[0, 0], [1, 1]])] }, { lines: [line([[2, 2], [3, 3]])] }], layerLabels: true };
    assert.equal(parseRmV6(writeRmV6(base)).integrity.complete, true, 'a labelled, visible layer node is an ordinary layer');
    assert.deepEqual(parseRmV6(writeRmV6({ ...base, anchoredLayer: 'reference' })).integrity.reasons, ['anchored-group']);
    for (const f of [4, 5, 6, 11]) assert.deepEqual(parseRmV6(writeRmV6({ ...base, extraNodeField: f })).integrity.reasons, ['tree-node-field'], `field ${f}`);
  });
});

describe('parseRmV6: refusals (fixed, content-free messages)', () => {
  const good = writeRmV6({ layers: [{ lines: [line([[0, 0], [1, 1]])] }] });
  test('wrong header (older .lines versions, PDF, anything else)', () => {
    const v5 = good.slice(); v5[32] = '5'.charCodeAt(0);
    refuses(() => parseRmV6(v5), 'RM_FORMAT');
    refuses(() => parseRmV6(new TextEncoder().encode('%PDF-1.7 not a page')), 'RM_FORMAT');
    refuses(() => parseRmV6(new Uint8Array(10)), 'RM_FORMAT');
  });
  test('every truncation is refused or parsed consistently, never thrown raw', () => {
    for (let n = 43; n < good.length; n++) {
      try { parseRmV6(good.slice(0, n)); } catch (e) { assert.ok(e instanceof PrototypeError, `raw error at ${n}`); }
    }
  });
  test('random byte flips never throw a raw error', () => {
    let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let k = 0; k < 400; k++) {
      const b = good.slice(); for (let j = 0; j < 3; j++) b[43 + Math.floor(rnd() * (b.length - 43))] = Math.floor(rnd() * 256);
      try { parseRmV6(b); } catch (e) { assert.ok(e instanceof PrototypeError); }
    }
  });
  test('size and non-bytes', () => {
    refuses(() => parseRmV6(new Uint8Array(16 * 1024 * 1024 + 1)), 'TOO_LARGE');
    refuses(() => parseRmV6('x' as unknown as Uint8Array), 'INVALID_INPUT');
  });
});

describe('nativeToPageInk: frame, tools, provenance', () => {
  test('frame transform: x centred, k = page width / 1404', () => {
    const p = parseRmV6(writeRmV6({ layers: [{ lines: [line([[-702, 0], [0, 936], [702, 1872]])] }] }));
    const ink = nativeToPageInk(p, E2);
    assert.deepEqual(Array.from(ink.strokes[0]!.points).map((v) => Math.round(v * 1000) / 1000), [0, 0, 222.5, 296.667, 445, 593.333]);
    assert.equal(ink.strokes[0]!.outsideFrame, false);
    assert.ok(Math.abs(FRAME_226DPI.widthPt - (1404 * 72) / 226) < 1e-9 && RM_FRAME.heightPx === 1872);
  });
  test('ink beyond the default frame is flagged (scrolled or extended page)', () => {
    const ink = nativeToPageInk(parseRmV6(writeRmV6({ layers: [{ lines: [line([[0, 2000], [10, 2100]])] }] })), E2);
    assert.equal(ink.strokes[0]!.outsideFrame, true);
    assert.ok(ink.cautions.includes('outside-default-frame'));
  });
  test('erasers are not ink; highlighters only on request; provenance says original pen data, no timing', () => {
    const p = parseRmV6(writeRmV6({ layers: [{ lines: [line([[0, 0], [1, 1]]), line([[0, 0], [1, 1]], { tool: 6 }), line([[0, 0], [1, 1]], { tool: 8 }), line([[0, 0], [1, 1]], { tool: 18 }), line([[0, 0], [1, 1]], { tool: 99 })] }] }));
    const ink = nativeToPageInk(p, E2);
    assert.equal(ink.strokes.length, 1);
    assert.deepEqual({ ...ink.excluded }, { eraser: 2, highlighter: 1, unknownTool: 1, empty: 0 });
    assert.equal(nativeToPageInk(p, E2, { includeHighlighter: true }).strokes.length, 2);
    assert.deepEqual({ ...ink.strokes[0]!.provenance, source: null }, { geometry: 'native-pen-points', penOrder: 'crdt-sequence', direction: 'original', pressure: 'original', timing: 'unavailable', source: null });
  });
  test('engine strokes: DIPs in pen order, dots become two points (as Agent 1 jobStrokes)', () => {
    const ink = nativeToPageInk(parseRmV6(writeRmV6({ layers: [{ lines: [line([[-702, 72], [-702 + 72 * 1404 / 445, 72]]), line([[0, 0]])] }] })), E2);
    const e = nativeEngineStrokes(ink.strokes);
    assert.equal(e[0]!.length, 4);
    assert.ok(Math.abs(e[0]![2]! - 96) < 0.02, 'one inch to the right = 96 DIP');
    assert.equal(e[1]!.length, 4);
  });
  test('vectors for Agent 1: one stroked shape per stroke, in pen order; direction restore', () => {
    const ink = nativeToPageInk(parseRmV6(writeRmV6({ layers: [{ lines: [line([[100, 100], [0, 100]]), line([[0, 0]])] }] })), E2);
    const v = nativeToPageVectors(ink, 0);
    assert.deepEqual(v.shapes.map((s) => [s.index, s.paint, s.subpaths[0]!.length]), [[0, 'stroke', 4], [1, 'fill', 32]], 'a dot goes in as a filled disc, as the PDF export draws it');
    const s0 = ink.strokes[0]!.points;
    const flipped = Float64Array.of(s0[2]!, s0[3]!, s0[0]!, s0[1]!);
    const r = restoreNativeDirection([{ centreline: flipped, shapeIndex: 0 }, { centreline: v.shapes[1]!.subpaths[0]!, source: { shape: 1 } }, { centreline: [1, 2, 3, 4], shapeIndex: 0 }, { centreline: null, shapeIndex: 0 }], ink);
    assert.deepEqual([r.kept, r.reversed, r.unmatched], [1, 1, 1]);
    assert.deepEqual(Array.from(r.centrelines[0]!), Array.from(s0));
  });
  test('existing shared Stroke[] (NotebookPage.strokes): 1404 x 1872, top-left, same selection and order as page ink', () => {
    const p = parseRmV6(writeRmV6({ layers: [{ lines: [line([[-702, 0], [702, 1872]]), line([[0, 0], [1, 1]], { tool: 6 }), line([[0, 5]], { tool: 18 }), line([[10, 20], [11, 21]])] }], fileOrder: [3, 2, 1, 0] }));
    const s = nativeToContractStrokes(p);
    assert.deepEqual(s.map((k) => k.points.map((q) => [q.x, q.y])), [[[0, 0], [1404, 1872]], [[712, 20], [713, 21]]]);
    assert.ok(s.every((k) => k.points.every((q) => q.pressure >= 0 && q.pressure <= 1)));
    assert.equal(nativeToContractStrokes(p, { includeHighlighter: true }).length, 3);
    assert.equal(s.length, nativeToPageInk(p, E2).strokes.length);
  });
  test('alignment metric (E3e paired check) reports numbers only', () => {
    const ink = nativeToPageInk(parseRmV6(writeRmV6({ layers: [{ lines: [line([[-600, 100], [-400, 300]])] }] })), E2);
    const b = ink.strokes[0]!.bbox;
    const a = alignNativeToUnits(ink.strokes, [{ bbox: [b[0] + 1, b[1] + 2, b[2] + 1, b[3] + 2] }]);
    assert.equal(a.matchedShare, 1); assert.equal(a.medianDx, 1); assert.equal(a.medianDy, 2); assert.equal(a.scale, 1);
    assert.deepEqual(Object.keys(a).sort(), ['matchedShare', 'medianDx', 'medianDy', 'medianIou', 'scale', 'strokes', 'units']);
  });
});

describe('.content and .rmdoc names (field names UNVERIFIED)', () => {
  test('cPages: idx order, template, PDF page, deleted pages', () => {
    const c = interpretContent({ cPages: { pages: [
      { id: 'b-page', idx: { timestamp: '1:2', value: 'bb' }, template: { value: 'Blank' } },
      { id: 'a-page', idx: { value: 'ba' }, redir: { value: 3 } },
      { id: 'gone', idx: { value: 'aa' }, deleted: { value: 1 } },
      { nonsense: true },
    ] } });
    assert.equal(c.schema, 'cPages'); assert.equal(c.orderBasis, 'idx-value');
    assert.deepEqual(c.pages.map((p) => [p.id, p.index, p.template, p.sourcePdfPage]), [['a-page', 0, null, 3], ['b-page', 1, 'Blank', null]]);
    assert.equal(c.deletedPages, 1); assert.equal(c.unrecognized, 1);
  });
  test('legacy pages list; refusals', () => {
    const c = interpretContent({ pages: ['p1', 'p2', 7] });
    assert.deepEqual([c.schema, c.pages.length, c.unrecognized], ['legacy-pages', 2, 1]);
    refuses(() => interpretContent({ pages: ['p1', 'p1'] }), 'INVALID_INPUT');
    refuses(() => interpretContent({ fileType: 'notebook' }), 'INVALID_INPUT');
    refuses(() => interpretContent([]), 'INVALID_INPUT');
  });
  const D = '00000000-0000-4000-8000-00000000abcd';
  test('rmdoc entries: maps page ids to .rm files', () => {
    const l = interpretRmdocEntries([`${D}.content`, `${D}.metadata`, `${D}/p1.rm`, `${D}/p2.rm`, `${D}/p1-metadata.json`, `${D}.thumbnails/p1.png`, `${D}.pdf`]);
    assert.equal(l.docId, D); assert.equal(l.hasContent, true); assert.equal(l.backgroundPdf, true);
    assert.deepEqual([...l.rmFiles.keys()], ['p1', 'p2']); assert.equal(l.other, 2);
  });
  test('rmdoc entries: traversal, absolute, backslash, duplicate, second document, unknown shapes refused', () => {
    for (const bad of [[`../${D}.content`], [`/${D}.content`], [`${D}\\p1.rm`], [`${D}/p1.rm`, `${D}/P1.RM`], [`${D}.content`, `00000000-0000-4000-8000-0000000000ef.content`], [`${D}/x/p1.rm`], ['notes.txt'], [`${D}/p1.exe`], []])
      refuses(() => interpretRmdocEntries(bad), 'INVALID_INPUT');
  });
});
