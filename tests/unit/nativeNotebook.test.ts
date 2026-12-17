// E3e: the native notebook reader (.rmdoc archive, .rm version 6 pages). Every property that
// native recognition will rely on is read back from synthetic files of known content: point
// values, writing order from the CRDT sequence (not file order), erased strokes, layers, tool
// kinds and page order. Malformed and oversize input is refused with a check name.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { BridgeError } from '../../src/errors.ts';
import { NATIVE_LIMITS, parseRmV6, readNativeNotebook, readZipDirectory, readZipEntry, toolKind } from '../../src/extraction/nativeNotebook.ts';
import { rmV6, rmdoc, zip, type SynthStroke } from '../fixtures/syntheticRmdoc.ts';

const DOC = '00000000-0000-4000-8000-0000000000d1';
const P1 = '00000000-0000-4000-8000-0000000000a1';
const P2 = '00000000-0000-4000-8000-0000000000a2';
const P3 = '00000000-0000-4000-8000-0000000000a3';

/** Strokes whose first point's x is its index, so order is easy to read back. */
const strokes = (n: number, pts = 3): SynthStroke[] =>
  Array.from({ length: n }, (_, i) => ({ points: Array.from({ length: pts }, (_, k) => ({ x: i + k / 4, y: -10.5 + k, speed: 7 + k, width: 9 + k, direction: 200 + k, pressure: 30 + k })) }));
const firstX = (page: ReturnType<typeof parseRmV6>) => page.strokes.map((s) => s.xy[0]);
const refuses = (fn: () => unknown, code: string, key: 'check' | 'limit', value: string) =>
  assert.throws(fn, (e: unknown) => e instanceof BridgeError && e.code === code && e.details[key] === value);

describe('.rm version 6 pages', () => {
  test('point values are read back exactly (point version 2), with tool kinds', () => {
    const page = parseRmV6(rmV6([...strokes(2), { points: [{ x: 1, y: 2 }], tool: 6 }]));
    assert.equal(page.strokes.length, 3);
    const s = page.strokes[0]!;
    assert.deepEqual(Array.from(s.xy), [0, -10.5, 0.25, -9.5, 0.5, -8.5]);
    assert.deepEqual(Array.from(s.speed), [7, 8, 9]);
    assert.deepEqual(Array.from(s.width), [9, 10, 11]);
    assert.deepEqual(Array.from(s.direction), [200, 201, 202]);
    assert.deepEqual(Array.from(s.pressure), [30, 31, 32]);
    assert.equal(s.tool, 2);
    assert.equal(s.kind, 'ink');
    assert.equal(page.strokes[2]!.kind, 'eraser');
    assert.deepEqual(page.stats.pointVersions, [2]);
    assert.equal(page.stats.points, 7);
    assert.deepEqual([toolKind(8), toolKind(5), toolKind(18), toolKind(15)], ['erase-area', 'highlighter', 'highlighter', 'ink']);
  });

  test('point version 1 is rescaled to version 2 ranges', () => {
    const s = parseRmV6(rmV6(strokes(1), { pointVersion: 1 })).strokes[0]!;
    assert.deepEqual(Array.from(s.xy), [0, -10.5, 0.25, -9.5, 0.5, -8.5]);
    assert.deepEqual(Array.from(s.speed, Math.round), [7, 8, 9]);
    assert.deepEqual(Array.from(s.width), [9, 10, 11]);
    assert.deepEqual(Array.from(s.direction, Math.round), [200, 201, 202]);
    assert.deepEqual(Array.from(s.pressure, Math.round), [30, 31, 32]);
  });

  test('stroke order comes from the CRDT sequence, not from the order of blocks in the file', () => {
    const page = parseRmV6(rmV6(strokes(6), { blockOrder: [5, 3, 1, 0, 4, 2] }));
    assert.deepEqual(firstX(page), [0, 1, 2, 3, 4, 5]);
    assert.deepEqual(page.strokes.map((s) => s.order), [0, 1, 2, 3, 4, 5]);
  });

  test('an insertion is placed by its neighbours; concurrent insertions put the higher author first', () => {
    // Stroke 3 was inserted between strokes 0 and 1.
    const between = parseRmV6(rmV6(strokes(4), { leftOf: (i) => (i === 3 ? 0 : undefined), rightOf: (i) => (i === 3 ? 1 : undefined) }));
    assert.deepEqual(firstX(between), [0, 3, 1, 2]);
    // Strokes 1 and 2 both follow stroke 0: higher author id first, then the lower counter.
    const concurrent = (authorOf: (i: number) => number) =>
      firstX(parseRmV6(rmV6(strokes(3), { leftOf: (i) => (i === 0 ? undefined : 0), authorOf })));
    assert.deepEqual(concurrent(() => 1), [0, 1, 2]);
    assert.deepEqual(concurrent((i) => (i === 2 ? 2 : 1)), [0, 2, 1]);
    // An unknown neighbour id adds no constraint; a self-reference is a cycle.
    assert.deepEqual(firstX(parseRmV6(rmV6(strokes(3), { leftOf: (i) => (i === 2 ? 7 : undefined) }))), [0, 1, 2]);
    refuses(() => parseRmV6(rmV6(strokes(2), { leftOf: (i) => (i === 1 ? 1 : undefined) })), 'UNEXPECTED_STRUCTURE', 'check', 'rm-cyclic-order');
  });

  test('erased strokes (tombstones and deleted items) are counted and not returned', () => {
    const page = parseRmV6(rmV6(strokes(5), { tombstones: [1], deleted: [3] }));
    assert.deepEqual(firstX(page), [0, 2, 4]);
    assert.equal(page.stats.items, 5);
    assert.equal(page.stats.deletedItems, 2);
  });

  test('layers are separate sequences, in order of first appearance', () => {
    const page = parseRmV6(rmV6(strokes(4), { layerOf: (i) => (i % 2 === 0 ? 1 : 0), blockOrder: [1, 0, 3, 2] }));
    assert.equal(page.stats.layers, 2);
    assert.deepEqual(firstX(page), [1, 3, 0, 2]);
    assert.deepEqual(page.strokes.map((s) => s.layer), [0, 0, 1, 1]);
  });

  test('other block types are skipped and counted', () => {
    const page = parseRmV6(rmV6(strokes(2), { extraBlocks: true }));
    assert.equal(page.strokes.length, 2);
    assert.equal(page.stats.textBlocks, 1);
    assert.equal(page.stats.unknownBlocks, 1);
  });

  test('malformed pages are refused', () => {
    const good = rmV6(strokes(2));
    refuses(() => parseRmV6(good.subarray(0, 20)), 'UNEXPECTED_STRUCTURE', 'check', 'rm-header');
    const v5 = Uint8Array.from(good);
    v5[32] = 0x35;
    refuses(() => parseRmV6(v5), 'UNEXPECTED_STRUCTURE', 'check', 'rm-version');
    refuses(() => parseRmV6(good.subarray(0, good.length - 3)), 'UNEXPECTED_STRUCTURE', 'check', 'rm-block-header');
    refuses(() => parseRmV6(rmV6(strokes(3), { leftOf: (i) => (i === 0 ? 2 : undefined) })), 'UNEXPECTED_STRUCTURE', 'check', 'rm-cyclic-order');
    // A point block whose length is not a whole number of points.
    const odd = Uint8Array.from(rmV6([{ points: [{ x: 1, y: 1 }] }]));
    const at = Buffer.from(odd).indexOf(Buffer.from([0x5c, 14, 0, 0, 0]));
    assert.ok(at > 0);
    odd[at + 1] = 13;
    assert.throws(() => parseRmV6(odd), (e: unknown) => e instanceof BridgeError && e.code === 'UNEXPECTED_STRUCTURE');
  });

  test('limits are enforced', () => {
    const lim = { ...NATIVE_LIMITS };
    refuses(() => parseRmV6(rmV6(strokes(1, 5)), { ...lim, maxPointsPerStroke: 4 }), 'TOO_LARGE', 'limit', 'points-per-stroke');
    refuses(() => parseRmV6(rmV6(strokes(3, 5)), { ...lim, maxTotalPoints: 12 }), 'TOO_LARGE', 'limit', 'total-points');
    refuses(() => parseRmV6(rmV6(strokes(3)), { ...lim, maxBlocks: 2 }), 'TOO_LARGE', 'limit', 'blocks');
    refuses(() => parseRmV6(rmV6(strokes(3)), { ...lim, maxItems: 2 }), 'TOO_LARGE', 'limit', 'items');
  });
});

describe('ZIP archive reading', () => {
  const data = Uint8Array.from(Buffer.from('native notebook test data '.repeat(20)));
  test('stored and deflated entries read back exactly, with CRC checked', () => {
    for (const method of [0, 8] as const) {
      const bytes = zip([{ name: 'a/b.rm', data, method }]);
      const [e] = readZipDirectory(bytes);
      assert.equal(e!.name, 'a/b.rm');
      assert.deepEqual(Buffer.from(readZipEntry(bytes, e!)), Buffer.from(data));
    }
    const bad = zip([{ name: 'x', data, corruptCrc: true }]);
    refuses(() => readZipEntry(bad, readZipDirectory(bad)[0]!), 'UNEXPECTED_STRUCTURE', 'check', 'zip-crc');
    const short = zip([{ name: 'x', data, declaredSize: data.length - 1 }]);
    assert.throws(() => readZipEntry(short, readZipDirectory(short)[0]!), (e: unknown) => e instanceof BridgeError && e.code === 'UNEXPECTED_STRUCTURE');
  });

  test('unsafe, encrypted and duplicate entries are refused', () => {
    for (const name of ['../x.rm', '/abs.rm', 'C:x.rm', 'a\\b.rm', 'a/../b', 'a//b', './a']) {
      refuses(() => readZipDirectory(zip([{ name, data }])), 'UNEXPECTED_STRUCTURE', 'check', 'zip-entry-name');
    }
    refuses(() => readZipDirectory(zip([{ name: 'x', data, flags: 1 }])), 'UNEXPECTED_STRUCTURE', 'check', 'zip-encrypted');
    refuses(() => readZipDirectory(zip([{ name: 'x', data }, { name: 'x', data }])), 'UNEXPECTED_STRUCTURE', 'check', 'zip-duplicate-entry');
    refuses(() => readZipDirectory(Uint8Array.from(data)), 'UNEXPECTED_STRUCTURE', 'check', 'zip-end-record');
  });

  test('size and count limits are enforced before inflating', () => {
    const lim = { ...NATIVE_LIMITS };
    const bytes = zip([{ name: 'x', data }, { name: 'y', data }]);
    refuses(() => readZipDirectory(bytes, { ...lim, maxArchiveBytes: bytes.length - 1 }), 'TOO_LARGE', 'limit', 'archive-bytes');
    refuses(() => readZipDirectory(bytes, { ...lim, maxEntries: 1 }), 'TOO_LARGE', 'limit', 'archive-entries');
    refuses(() => readZipDirectory(bytes, { ...lim, maxEntryBytes: data.length - 1 }), 'TOO_LARGE', 'limit', 'entry-bytes');
    refuses(() => readZipDirectory(bytes, { ...lim, maxTotalBytes: data.length * 2 - 1 }), 'TOO_LARGE', 'limit', 'archive-total-bytes');
    // A small entry that claims a huge size is refused before any inflation.
    refuses(() => readZipDirectory(zip([{ name: 'x', data, declaredSize: 2 ** 31 }])), 'TOO_LARGE', 'limit', 'entry-bytes');
  });
});

describe('.rmdoc notebooks', () => {
  test('pages follow the cPages index; deleted pages are skipped; a listed page without a page file is missing (never blank)', () => {
    const bytes = rmdoc(DOC, [
      { id: P1, strokes: strokes(2), idx: 'bc' },
      { id: P2, idx: 'ba' },
      { id: P3, strokes: strokes(1), idx: 'bb', deleted: true },
    ]);
    const nb = readNativeNotebook(bytes);
    assert.equal(nb.documentId, DOC);
    assert.equal(nb.pageOrder, 'content-cpages');
    assert.deepEqual(nb.pages.map((p) => p.id), [P2, P1]);
    assert.equal(nb.pages[0]!.page, null);
    assert.equal(nb.pages[0]!.status, 'missing');
    assert.equal(nb.pages[1]!.page!.strokes.length, 2);
    assert.equal(nb.pages[1]!.status, 'ink');
    assert.equal(nb.complete, false);
    assert.deepEqual(nb.entries, { total: 4, pageFiles: 2, deletedPagesWithInk: 1, deletedPages: 1, other: 1 });
  });

  test('a version 1 page list, or file names, give the order when cPages is absent', () => {
    const pages = [{ id: P2, strokes: strokes(1) }, { id: P1, strokes: strokes(2) }];
    const v1 = readNativeNotebook(rmdoc(DOC, pages, { content: 'pages', method: 0 }));
    assert.equal(v1.pageOrder, 'content-pages');
    assert.deepEqual(v1.pages.map((p) => p.id), [P2, P1]);
    const none = readNativeNotebook(rmdoc(DOC, pages, { content: 'none' }));
    assert.equal(none.pageOrder, 'file-names');
    assert.deepEqual(none.pages.map((p) => p.id), [P1, P2]);
  });

  test('archives that are not one notebook are refused', () => {
    const enc = (s: string) => Uint8Array.from(Buffer.from(s, 'utf8'));
    const meta = { name: `${DOC}.metadata`, data: enc('{}') };
    refuses(() => readNativeNotebook(zip([{ name: 'a.txt', data: enc('{}') }])), 'UNEXPECTED_STRUCTURE', 'check', 'rmdoc-content');
    refuses(() => readNativeNotebook(zip([{ name: `${DOC}.content`, data: enc('{}') }, { name: `${P1}.content`, data: enc('{}') }])), 'UNEXPECTED_STRUCTURE', 'check', 'rmdoc-content');
    refuses(() => readNativeNotebook(zip([{ name: `${DOC}.content`, data: enc('{not json') }, meta])), 'UNEXPECTED_STRUCTURE', 'check', 'rmdoc-content-json');
    refuses(() => readNativeNotebook(zip([{ name: `${DOC}.content`, data: enc('{"cPages":{"pages":[{"id":"x"}]}}') }, meta])), 'UNEXPECTED_STRUCTURE', 'check', 'rmdoc-page-entry');
    refuses(() => readNativeNotebook(zip([{ name: `${DOC}.content`, data: enc(`{"pages":["${P1}","${P1}"]}`) }, meta])), 'UNEXPECTED_STRUCTURE', 'check', 'rmdoc-page-repeated');
    refuses(() => readNativeNotebook(rmdoc(DOC, [{ id: P1, strokes: strokes(1) }, { id: P2 }]), { ...NATIVE_LIMITS, maxPages: 1 }), 'TOO_LARGE', 'limit', 'pages');
  });
});
