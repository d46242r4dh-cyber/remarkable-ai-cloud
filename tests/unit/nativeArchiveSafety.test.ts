// E3e #5 (S9-NR1, S9-NR2, O-N1/O-N2; C1's C3-C5): whole-archive validation and document-wide
// budgets of the native notebook reader. Synthetic archives only. Each hostile variant is a
// valid control archive with exactly one change, so a refusal is about that change.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { BridgeError } from '../../src/errors.ts';
import { NATIVE_LIMITS, parseRmV6, readNativeNotebook, readZipDirectory, readZipEntry, summarizeNotebook } from '../../src/extraction/nativeNotebook.ts';
import { rmV6, zip, type SynthStroke, type ZipFile } from '../fixtures/syntheticRmdoc.ts';

const DOC = '00000000-0000-4000-8000-0000000000d1';
const OTHER = '00000000-0000-4000-8000-0000000000d2';
const P1 = '00000000-0000-4000-8000-0000000000a1';
const P2 = '00000000-0000-4000-8000-0000000000a2';
const enc = (o: unknown) => Uint8Array.from(Buffer.from(JSON.stringify(o), 'utf8'));
const strokes = (n: number, pts = 3): SynthStroke[] => Array.from({ length: n }, (_, i) => ({ points: Array.from({ length: pts }, (_, k) => ({ x: i + k, y: k, pressure: 40 })) }));
const content = (ids: readonly string[], deleted: readonly string[] = []) =>
  enc({ cPages: { pages: [...ids.map((p, i) => ({ id: p, idx: { timestamp: '1:2', value: `b${i}` } })), ...deleted.map((p) => ({ id: p, idx: { timestamp: '1:2', value: 'z' }, deleted: { timestamp: '1:3', value: 1 } }))] }, fileType: 'notebook' });
const base = (extra: ZipFile[] = [], page: Uint8Array = rmV6(strokes(2))): ZipFile[] => [
  { name: `${DOC}.content`, data: content([P1]) },
  { name: `${DOC}.metadata`, data: enc({ visibleName: 'Synthetic' }) },
  { name: `${DOC}/${P1}.rm`, data: page },
  ...extra,
];
const refuses = (bytes: Uint8Array, code: string, key: 'check' | 'limit', value: string) =>
  assert.throws(() => readNativeNotebook(bytes), (e: unknown) => e instanceof BridgeError && e.code === code && e.details[key] === value, `${key} ${value}`);

/** Offsets of the central record and local record of entry `name`. */
function locate(bytes: Uint8Array, name: string): { central: number; local: number } {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = bytes.length - 22;
  while (dv.getUint32(eocd, true) !== 0x06054b50) eocd--;
  for (let p = dv.getUint32(eocd + 16, true); p < eocd;) {
    const n = dv.getUint16(p + 28, true), x = dv.getUint16(p + 30, true), c = dv.getUint16(p + 32, true);
    if (Buffer.from(bytes.subarray(p + 46, p + 46 + n)).toString('utf8') === name) return { central: p, local: dv.getUint32(p + 42, true) };
    p += 46 + n + x + c;
  }
  throw new Error('entry not found');
}
function patched(files: ZipFile[], fn: (b: Uint8Array, dv: DataView) => void): Uint8Array {
  const b = Uint8Array.from(zip(files));
  fn(b, new DataView(b.buffer));
  return b;
}

describe('control', () => {
  test('the unmodified control archive is read in full', () => {
    const nb = readNativeNotebook(zip(base()));
    assert.equal(nb.complete, true);
    assert.deepEqual(nb.pages.map((p) => p.status), ['ink']);
    assert.equal(nb.pages[0]!.page!.strokes.length, 2);
  });
  test('deleted-page history is checked but not read; thumbnails and page metadata are checked and released', () => {
    const nb = readNativeNotebook(zip([
      { name: `${DOC}.content`, data: content([P1], [P2]) }, { name: `${DOC}.metadata`, data: enc({}) },
      { name: `${DOC}/${P1}.rm`, data: rmV6(strokes(1)) }, { name: `${DOC}/${P2}.rm`, data: rmV6(strokes(4)) },
      { name: `${DOC}.thumbnails/${P1}.png`, data: Uint8Array.from([1, 2, 3]) }, { name: `${DOC}/${P1}-metadata.json`, data: enc({}) },
    ]));
    assert.equal(nb.complete, true);
    assert.equal(nb.pages.length, 1);
    assert.deepEqual(nb.entries, { total: 6, pageFiles: 2, deletedPagesWithInk: 1, deletedPages: 1, other: 3 });
  });
});

describe('membership and ambiguity (S9-NR1, C3)', () => {
  const alias = { name: `${DOC}/${P1.toUpperCase()}.rm`, data: rmV6([]) };
  test('a case-variant page file is refused in either order, before any page is read', () => {
    refuses(zip(base([alias])), 'UNEXPECTED_STRUCTURE', 'check', 'zip-duplicate-entry');
    const [c, m, page] = base();
    refuses(zip([c!, m!, alias, page!]), 'UNEXPECTED_STRUCTURE', 'check', 'zip-duplicate-entry');
  });
  test('a case change in the document folder is refused as well', () => {
    refuses(zip(base([{ name: `${DOC.toUpperCase()}/${P1}.rm`, data: rmV6([]) }])), 'UNEXPECTED_STRUCTURE', 'check', 'zip-duplicate-entry');
  });
  test('a lone uppercase spelling is not a member', () => {
    const [c, m] = base();
    refuses(zip([c!, m!, alias]), 'UNEXPECTED_STRUCTURE', 'check', 'rmdoc-member');
  });
  const foreign: Array<[string, string]> = [
    ['another document', `${OTHER}/${P1}.rm`],
    ['a nested archive', `${DOC}/inner.zip`],
    ['an executable', `${DOC}.exe`],
    ['a stream name', `${DOC}/${P1}.rm:hidden`],
    ['a reserved device name', `${DOC}/CON`],
    ['a fullwidth page identifier', `${DOC}/${P1.replace('a1', 'ａ1')}.rm`],
  ];
  for (const [what, name] of foreign) {
    test(`a member that is ${what} is refused`, () => {
      assert.throws(() => readNativeNotebook(zip(base([{ name, data: Uint8Array.from([1]) }]))),
        (e: unknown) => e instanceof BridgeError && e.code === 'UNEXPECTED_STRUCTURE' && ['rmdoc-member', 'zip-entry-name'].includes(String(e.details.check)));
    });
  }
  test('a page file that is neither listed nor a deleted page is refused', () => {
    refuses(zip(base([{ name: `${DOC}/${P2}.rm`, data: rmV6(strokes(1)) }])), 'UNEXPECTED_STRUCTURE', 'check', 'rmdoc-unlisted-page');
  });
  test('a page listed twice (also once deleted) is refused', () => {
    const twice = enc({ cPages: { pages: [{ id: P1, idx: { value: 'a' } }, { id: P1, idx: { value: 'b' }, deleted: { value: 1 } }] } });
    const [, m, page] = base();
    refuses(zip([{ name: `${DOC}.content`, data: twice }, m!, page!]), 'UNEXPECTED_STRUCTURE', 'check', 'rmdoc-page-repeated');
  });
  test('the .metadata member is required', () => {
    const [c, , page] = base();
    refuses(zip([c!, page!]), 'UNEXPECTED_STRUCTURE', 'check', 'rmdoc-metadata');
  });
});

describe('whole-archive structure (S9-NR1, O-N2, C4)', () => {
  test('a corrupt member that is never interpreted (metadata) is still refused', () => {
    const files = base();
    files[1] = { ...files[1]!, corruptCrc: true };
    refuses(zip(files), 'UNEXPECTED_STRUCTURE', 'check', 'zip-crc');
  });
  test('a local name that differs from the central name is refused', () => {
    const b = patched(base(), (bytes) => { const { local } = locate(bytes, `${DOC}/${P1}.rm`); bytes[local + 30 + 3] ^= 0x01; });
    refuses(b, 'UNEXPECTED_STRUCTURE', 'check', 'zip-local-name');
  });
  test('local flags or method that differ from the central record are refused', () => {
    const b = patched(base(), (bytes, dv) => { const { local } = locate(bytes, `${DOC}/${P1}.rm`); dv.setUint16(local + 6, 0x0800, true); });
    refuses(b, 'UNEXPECTED_STRUCTURE', 'check', 'zip-local-header');
  });
  test('unsupported flags are refused (0x40, and bit 1 of the deflate options)', () => {
    for (const flags of [0x40, 0x2]) {
      const files = base();
      files[2] = { ...files[2]!, flags };
      refuses(zip(files), 'UNEXPECTED_STRUCTURE', 'check', 'zip-entry-flags');
    }
  });
  test('a symbolic-link mode with intact page bytes is refused (mode-only change)', () => {
    const b = patched(base(), (bytes, dv) => { const { central } = locate(bytes, `${DOC}/${P1}.rm`); dv.setUint16(central + 4, (3 << 8) | 20, true); dv.setUint32(central + 38, (0o120777 << 16) >>> 0, true); });
    refuses(b, 'UNEXPECTED_STRUCTURE', 'check', 'zip-entry-type');
    const regular = patched(base(), (bytes, dv) => { const { central } = locate(bytes, `${DOC}/${P1}.rm`); dv.setUint16(central + 4, (3 << 8) | 20, true); dv.setUint32(central + 38, (0o100644 << 16) >>> 0, true); });
    assert.equal(readNativeNotebook(regular).complete, true, 'control: a regular-file mode is accepted');
  });
  test('a directory entry (attribute or trailing slash) is refused', () => {
    const b = patched(base(), (bytes, dv) => { const { central } = locate(bytes, `${DOC}/${P1}.rm`); dv.setUint32(central + 38, 0x10, true); });
    refuses(b, 'UNEXPECTED_STRUCTURE', 'check', 'zip-entry-type');
    refuses(zip(base([{ name: `${DOC}/`, data: new Uint8Array(0) }])), 'UNEXPECTED_STRUCTURE', 'check', 'zip-entry-type');
  });
  test('overlapping entries are refused before anything is inflated', () => {
    const b = patched(base(), (bytes, dv) => {
      // The metadata entry claims 8 more compressed bytes: its data now runs into the page's local record.
      const { central, local } = locate(bytes, `${DOC}.metadata`);
      dv.setUint32(central + 20, dv.getUint32(central + 20, true) + 8, true);
      dv.setUint32(local + 18, dv.getUint32(local + 18, true) + 8, true);
    });
    refuses(b, 'UNEXPECTED_STRUCTURE', 'check', 'zip-overlapping-entries');
  });
  test('an end record that declares an absent comment, or trailing data after it, is refused', () => {
    const declared = patched(base(), (bytes, dv) => dv.setUint16(bytes.length - 2, 1, true));
    refuses(declared, 'UNEXPECTED_STRUCTURE', 'check', 'zip-end-record');
    refuses(Uint8Array.from([...zip(base()), 0, 0, 0]), 'UNEXPECTED_STRUCTURE', 'check', 'zip-end-record');
  });
  test('a central directory that is not consumed exactly is refused', () => {
    const b = patched(base(), (bytes, dv) => { dv.setUint16(bytes.length - 12, 2, true); dv.setUint16(bytes.length - 14, 2, true); });
    refuses(b, 'UNEXPECTED_STRUCTURE', 'check', 'zip-directory-bounds');
  });
  test('compressed bytes after the end of the deflate stream are refused (exact stream use)', () => {
    const page = rmV6(strokes(2));
    const body = Buffer.concat([zlib.deflateRawSync(page), Buffer.from([0, 0, 0, 0])]);
    // Rebuild the page entry stored as deflate with the padded body (same sizes in both records).
    const b = patched([...base().slice(0, 2), { name: `${DOC}/${P1}.rm`, data: body, method: 0 }], (bytes, dv) => {
      const { central, local } = locate(bytes, `${DOC}/${P1}.rm`);
      for (const [h, o] of [[central, 10], [local, 8]] as const) dv.setUint16(h + o, 8, true);
      for (const [h, o] of [[central, 16], [local, 14]] as const) dv.setUint32(h + o, zlib.crc32(page) >>> 0, true);
      for (const [h, o] of [[central, 24], [local, 22]] as const) dv.setUint32(h + o, page.length, true);
    });
    refuses(b, 'UNEXPECTED_STRUCTURE', 'check', 'zip-stream-length');
  });
  test('a declared size off by one, and a truncated stream, are refused', () => {
    for (const d of [-1, 1]) {
      const files = base();
      files[2] = { ...files[2]!, declaredSize: files[2]!.data.length + d };
      assert.throws(() => readNativeNotebook(zip(files)), (e: unknown) => e instanceof BridgeError && e.code === 'UNEXPECTED_STRUCTURE');
    }
    const entries = readZipDirectory(zip(base()));
    const e = entries[2]!;
    const cut = zip(base());
    assert.throws(() => readZipEntry(cut.subarray(0, e.dataStart + e.compressedSize - 1), e), (x: unknown) => x instanceof BridgeError);
  });
  test('an expansion ratio above the limit is refused before inflating', () => {
    const zeros = new Uint8Array(8 * 1048576);
    assert.throws(() => readNativeNotebook(zip(base([], zeros))), (e: unknown) => e instanceof BridgeError && e.code === 'TOO_LARGE' && e.details.limit === 'entry-ratio');
  });
});

describe('pages: missing, incomplete, blank (O-N1, S9-NR3, C5)', () => {
  test('a missing first, middle or last page beside ink makes the notebook incomplete', () => {
    const pages = [P1, P2, '00000000-0000-4000-8000-0000000000a3'];
    for (let missing = 0; missing < 3; missing++) {
      const files: ZipFile[] = [{ name: `${DOC}.content`, data: content(pages) }, { name: `${DOC}.metadata`, data: enc({}) },
        ...pages.filter((_, i) => i !== missing).map((p) => ({ name: `${DOC}/${p}.rm`, data: rmV6(strokes(2)) }))];
      const nb = readNativeNotebook(zip(files));
      assert.equal(nb.complete, false);
      assert.deepEqual(nb.pages.map((p) => p.status), pages.map((_, i) => (i === missing ? 'missing' : 'ink')));
    }
  });
  test('an explicit empty page file is blank, read in full, and complete', () => {
    const nb = readNativeNotebook(zip(base([], rmV6([]))));
    assert.equal(nb.pages[0]!.status, 'blank');
    assert.equal(nb.complete, true);
  });
  test('typed text or an unknown block makes a page incomplete', () => {
    const nb = readNativeNotebook(zip(base([], rmV6(strokes(2), { extraBlocks: true }))));
    assert.equal(nb.pages[0]!.status, 'incomplete');
    assert.equal(nb.complete, false);
  });
  test('non-finite sample attributes (version 1 NaN pressure) are refused', () => {
    const page = rmV6([{ points: [{ x: 1, y: 1, pressure: Number.NaN }, { x: 2, y: 2, pressure: 1 }] }], { pointVersion: 1 });
    refuses(zip(base([], page)), 'UNEXPECTED_STRUCTURE', 'check', 'rm-point-value');
  });
});

describe('document-wide budgets (S9-NR2, C1)', () => {
  const lim = { ...NATIVE_LIMITS };
  const twoPages = (perPage: Uint8Array) => zip([{ name: `${DOC}.content`, data: content([P1, P2]) }, { name: `${DOC}.metadata`, data: enc({}) },
    { name: `${DOC}/${P1}.rm`, data: perPage }, { name: `${DOC}/${P2}.rm`, data: perPage }]);
  const over = (bytes: Uint8Array, limits: typeof lim, limit: string) =>
    assert.throws(() => readNativeNotebook(bytes, limits), (e: unknown) => e instanceof BridgeError && e.code === 'TOO_LARGE' && e.details.limit === limit, limit);
  test('budgets are shared by all pages: each page fits alone, the document does not', () => {
    const page = rmV6(strokes(3, 3)); // 3 strokes, 9 points, 3 blocks per page
    assert.equal(readNativeNotebook(twoPages(page), { ...lim, maxStrokes: 6, maxTotalPoints: 18, maxBlocks: 6, maxItems: 6 }).complete, true, 'control: exactly at every budget');
    over(twoPages(page), { ...lim, maxStrokes: 5 }, 'strokes');
    over(twoPages(page), { ...lim, maxTotalPoints: 17 }, 'total-points');
    over(twoPages(page), { ...lim, maxBlocks: 5 }, 'blocks');
    over(twoPages(page), { ...lim, maxItems: 5 }, 'items');
    over(twoPages(page), { ...lim, maxPageBytes: 2 * page.length - 1 }, 'page-bytes');
  });
  test('deleted-item markers are charged like strokes: a page of markers alone exceeds the block budget', () => {
    const n = 60;
    const page = rmV6(Array.from({ length: n }, () => ({ points: [] })), { tombstones: Array.from({ length: n }, (_, i) => i) });
    assert.equal(readNativeNotebook(zip(base([], page)), { ...lim, maxBlocks: n, maxItems: n }).pages[0]!.status, 'blank', 'control: within budget');
    over(zip(base([], page)), { ...lim, maxBlocks: n - 1 }, 'blocks');
  });
  test('the default budgets are the measured reference set', () => {
    assert.deepEqual({ pageBytes: NATIVE_LIMITS.maxPageBytes, blocks: NATIVE_LIMITS.maxBlocks, items: NATIVE_LIMITS.maxItems, strokes: NATIVE_LIMITS.maxStrokes, points: NATIVE_LIMITS.maxTotalPoints, ratio: NATIVE_LIMITS.maxRatio },
      { pageBytes: 24 * 1048576, blocks: 40_000, items: 40_000, strokes: 12_000, points: 400_000, ratio: 1000 });
  });
});

// #21: A11's divergences X1-X3 (#5 7790402147). Anything the reader does not interpret makes the
// page incomplete; stroke order across layers is not established.
describe('uninterpreted content and layer order (#21, A11 X1-X3)', () => {
  const u32 = (v: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return [...b]; };
  const blk = (type: number, body: number[]) => [...u32(body.length), 0, 1, 1, type, ...body];
  const withBlocks = (rm: Uint8Array, ...bs: number[][]) => Uint8Array.from([...rm, ...bs.flat()]);
  /** Tag (index, type) as a varuint. */
  const tag = (index: number, type: number) => { const out: number[] = []; let v = index * 16 + type; while (v >= 0x80) { out.push((v & 0x7f) | 0x80); v >>= 7; } out.push(v); return out; };
  const id = [...tag(1, 0xf), 0, 11];
  const lww = (index: number, body: number[] = [...tag(1, 0xf), 1, 5, ...tag(2, 0x4), 1, 0, 0, 0]) => [...tag(index, 0xc), ...u32(body.length), ...body];
  const node = (...fields: number[][]) => blk(0x02, [...id, ...lww(2), ...lww(3), ...fields.flat()]);
  const page = (rm: Uint8Array) => readNativeNotebook(zip(base([], rm)));
  const ink = rmV6(strokes(2));

  test('control: a tree node with only id, label and visibility leaves the page read in full', () => {
    const nb = page(withBlocks(ink, node()));
    assert.deepEqual(nb.pages.map((p) => p.status), ['ink']);
    assert.equal(nb.pages[0]!.page!.stats.anchoredGroups, 0);
    assert.equal(nb.complete, true);
  });

  test('X1: an anchored group (any of fields 7-10) makes the page incomplete', () => {
    for (const f of [7, 8, 9, 10]) {
      const nb = page(withBlocks(ink, node(lww(f))));
      assert.deepEqual(nb.pages.map((p) => p.status), ['incomplete'], `field ${f}`);
      assert.equal(nb.pages[0]!.page!.stats.anchoredGroups, 1, `field ${f}`);
      assert.equal(nb.complete, false, `field ${f}`);
    }
  });

  test('X1, fail closed: an uninterpreted field, an unknown field type or a truncated field also makes the page incomplete', () => {
    for (const [name, extra] of [
      ['field 5', lww(5)],
      ['unknown field type', [...tag(4, 0x5), 1, 2]],
      ['truncated length', [...tag(7, 0xc), ...u32(100), 1, 2]],
    ] as const) {
      const nb = page(withBlocks(ink, node([...extra])));
      assert.deepEqual(nb.pages.map((p) => p.status), ['incomplete'], name);
      assert.equal(nb.complete, false, name);
    }
  });

  test('X2: a highlight-glyph block (0x03) makes the page incomplete, with or without ink', () => {
    for (const rm of [ink, rmV6([])]) {
      const nb = page(withBlocks(rm, blk(0x03, [...id])));
      assert.deepEqual(nb.pages.map((p) => p.status), ['incomplete']);
      assert.equal(nb.pages[0]!.page!.stats.glyphBlocks, 1);
      assert.equal(nb.complete, false);
      assert.equal(summarizeNotebook(nb).incompletePages, 1);
    }
  });

  test('X3: a page with more than one layer is read in full, but its stroke order is uncertain', () => {
    const two = page(rmV6(strokes(4), { layerOf: (i) => i % 2 }));
    assert.equal(two.complete, true);
    assert.equal(two.pages[0]!.page!.stats.layers, 2);
    assert.equal(two.pages[0]!.page!.orderCertain, false);
    assert.equal(summarizeNotebook(two).orderUncertainPages, 1);
    for (const rm of [ink, rmV6([])]) {
      const one = page(rm);
      assert.equal(one.pages[0]!.page!.orderCertain, true);
      assert.equal(summarizeNotebook(one).orderUncertainPages, 0);
    }
    assert.equal(parseRmV6(rmV6(strokes(3), { layerOf: (i) => (i === 2 ? 1 : 0) })).orderCertain, false);
  });
});
