// E3e: reader for reMarkable native notebook files, the .rmdoc archive and its version 6 page
// files (.rm). Pure: bytes in, strokes out, with no I/O. Bounded and dependency-free.
//
// Format sources (2026-12-15). None is verified on this tablet yet:
// - .rmdoc is the "raw notebook archive" served by GET /download/<id>/rmdoc on the USB web
//   interface. A community API guide says this was added in software 3.9; the official support
//   page names .rmdoc only as an import format. It is a ZIP holding <doc>.content,
//   <doc>.metadata and <doc>/<page>.rm.
// - .rm version 6 follows the block and tag layout of the MIT-licensed reference reader rmscene
//   (tagged_block_common.py, tagged_block_reader.py, scene_stream.py, crdt_sequence.py).
//
// The reader reports evidence about the file and assumes nothing about it. Every property that
// recognition could rely on (writing order, point order, pressure, page identity, erasures) is
// returned with counts, so it can be checked on real data. The format stores no real time,
// only a per-point speed, and none is invented here.
//
// Identifiers (document and page UUIDs) are private: callers must never print or log them.
import zlib from 'node:zlib';
import { BridgeError } from '../errors.ts';

export const NATIVE_LIMITS = Object.freeze({
  /** Below the tablet's own 100 MiB .rmdoc import limit, for the RAM floor (the capture's download cap is 32 MiB). */
  maxArchiveBytes: 64 * 1048576,
  maxEntries: 4096,
  maxEntryBytes: 32 * 1048576,
  maxTotalBytes: 128 * 1048576,
  maxContentJsonBytes: 1048576,
  /** Uncompressed : compressed ratio above which an entry is refused before it is inflated. */
  maxRatio: 1000,
  maxPages: 2000,
  // Budgets for the WHOLE document, shared by all of its pages (S9-NR2). Every block and every
  // sequence item (deleted-item markers included) costs memory whether or not it is drawn, so
  // each is charged before anything is built. Beyond any budget the document is refused
  // (TOO_LARGE): never read in part. Kind and size follow Agent 11's measured reference
  // (ed3462d: +181 MB at every limit at once); none may be relaxed alone without re-measuring.
  /** Inflated page-file bytes held at once (the background PDF and thumbnails are checked and released). */
  maxPageBytes: 24 * 1048576,
  maxBlocks: 40_000,
  maxItems: 40_000,
  maxStrokes: 12_000,
  maxPointsPerStroke: 100_000,
  maxTotalPoints: 400_000,
});
export type NativeLimits = { readonly [K in keyof typeof NATIVE_LIMITS]: number };

const invalid = (check: string) => new BridgeError('UNEXPECTED_STRUCTURE', 'The native notebook file is not in the expected format', { check });
const tooLarge = (limit: string) => new BridgeError('TOO_LARGE', 'The native notebook file exceeds a processing limit', { limit });

// ---------------------------------------------------------------- ZIP (store and deflate only)

export interface ZipEntry {
  readonly name: string;
  readonly method: 0 | 8;
  readonly flags: number;
  readonly compressedSize: number;
  readonly size: number;
  readonly crc32: number;
  readonly offset: number;
  /** Where the entry's compressed data starts (after the reconciled local header). */
  readonly dataStart: number;
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const safeEntryName = (n: string) =>
  n.length > 0 && n.length <= 512 && !n.startsWith('/') && !n.includes('\\') && !n.includes('\0') && !n.includes(':') && !/^[a-zA-Z]:/.test(n)
  && n.split('/').every((s, i, all) => s !== '..' && s !== '.' && (s !== '' || i === all.length - 1));
/** General purpose flags that may be set: bit 3 (sizes in a data descriptor) and bit 11 (UTF-8 names). */
const ALLOWED_FLAGS = 0x0808;
const S_IFMT = 0o170000, S_IFREG = 0o100000;

/**
 * Reads and reconciles the whole archive structure before any entry is inflated (S9-NR1, O-N2):
 * the end record (exactly at the end: no trailing data, no undeclared comment), the central
 * directory (consumed exactly), and for every entry its local record (same name bytes, flags,
 * method, and sizes and CRC unless they follow in a data descriptor), its data span inside the
 * archive and disjoint from every other entry's, plain regular-file attributes and only the
 * flags above. Refuses encryption, ZIP64, multi-disk archives, unsafe names, names that differ
 * only in case, zip-bomb ratios and oversize entries.
 */
export function readZipDirectory(bytes: Uint8Array, limits: NativeLimits = NATIVE_LIMITS): ZipEntry[] {
  if (bytes.length > limits.maxArchiveBytes) throw tooLarge('archive-bytes');
  if (bytes.length < 22) throw invalid('zip-end-record');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (o: number) => dv.getUint16(o, true), u32 = (o: number) => dv.getUint32(o, true);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    // The declared comment must end exactly at the end of the archive.
    if (u32(i) === 0x06054b50 && i + 22 + u16(i + 20) === bytes.length) { eocd = i; break; }
  }
  if (eocd < 0) throw invalid('zip-end-record');
  const count = u16(eocd + 10);
  const cdSize = u32(eocd + 12), cdOffset = u32(eocd + 16);
  if (u16(eocd + 4) !== 0 || u16(eocd + 6) !== 0 || u16(eocd + 8) !== count) throw invalid('zip-multi-disk');
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw invalid('zip64-unsupported');
  if (count > limits.maxEntries) throw tooLarge('archive-entries');
  if (cdOffset + cdSize !== eocd) throw invalid('zip-directory-bounds');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const entries: ZipEntry[] = [];
  const folded = new Set<string>();
  const spans: Array<readonly [number, number]> = [];
  let total = 0;
  let p = cdOffset;
  for (let k = 0; k < count; k++) {
    if (p + 46 > eocd || u32(p) !== 0x02014b50) throw invalid('zip-directory-entry');
    const madeBy = u16(p + 4) >> 8;
    const flags = u16(p + 8), method = u16(p + 10);
    const crc = u32(p + 16), csize = u32(p + 20), size = u32(p + 24);
    const nlen = u16(p + 28), xlen = u16(p + 30), clen = u16(p + 32), disk = u16(p + 34);
    const external = u32(p + 38), offset = u32(p + 42);
    if (p + 46 + nlen + xlen + clen > eocd) throw invalid('zip-directory-entry');
    const rawName = bytes.subarray(p + 46, p + 46 + nlen);
    let name: string;
    try { name = decoder.decode(rawName); } catch { throw invalid('zip-entry-name'); }
    if ((flags & 0x1) !== 0) throw invalid('zip-encrypted');
    if ((flags & ~ALLOWED_FLAGS) !== 0) throw invalid('zip-entry-flags');
    if (method !== 0 && method !== 8) throw invalid('zip-method');
    if (disk !== 0) throw invalid('zip-multi-disk');
    if (csize === 0xffffffff || size === 0xffffffff || offset === 0xffffffff) throw invalid('zip64-unsupported');
    if (!safeEntryName(name)) throw invalid('zip-entry-name');
    // Names are compared case-folded: on Windows and in the page map two spellings are one file.
    const key = name.normalize('NFC').toLowerCase();
    if (folded.has(key)) throw invalid('zip-duplicate-entry');
    folded.add(key);
    // Regular files only: no directory, link or device, whatever the host system.
    if ((external & 0x10) !== 0 || name.endsWith('/')) throw invalid('zip-entry-type');
    if (madeBy === 3) {
      const mode = external >>> 16;
      if (mode !== 0 && (mode & S_IFMT) !== S_IFREG) throw invalid('zip-entry-type');
    }
    if (size > limits.maxEntryBytes) throw tooLarge('entry-bytes');
    total += size;
    if (total > limits.maxTotalBytes) throw tooLarge('archive-total-bytes');
    if (method === 0 ? csize !== size : size > Math.max(1, csize) * limits.maxRatio) throw tooLarge('entry-ratio');

    // The local record must say what the central record says.
    if (offset + 30 > cdOffset || u32(offset) !== 0x04034b50) throw invalid('zip-local-header');
    const lnlen = u16(offset + 26), lxlen = u16(offset + 28);
    if (u16(offset + 6) !== flags || u16(offset + 8) !== method) throw invalid('zip-local-header');
    if (lnlen !== nlen || offset + 30 + lnlen > cdOffset) throw invalid('zip-local-name');
    for (let i = 0; i < nlen; i++) if (bytes[offset + 30 + i] !== rawName[i]) throw invalid('zip-local-name');
    const dataStart = offset + 30 + lnlen + lxlen;
    let spanEnd = dataStart + csize;
    if (spanEnd > cdOffset) throw invalid('zip-entry-bounds');
    if ((flags & 0x8) === 0) {
      if (u32(offset + 14) !== crc || u32(offset + 18) !== csize || u32(offset + 22) !== size) throw invalid('zip-local-header');
    } else {
      // Data descriptor (optional signature, then CRC-32, compressed and uncompressed size).
      let d = spanEnd;
      if (d + 4 <= cdOffset && u32(d) === 0x08074b50) d += 4;
      if (d + 12 > cdOffset || u32(d) !== crc || u32(d + 4) !== csize || u32(d + 8) !== size) throw invalid('zip-data-descriptor');
      spanEnd = d + 12;
    }
    spans.push([offset, spanEnd]);
    entries.push(Object.freeze({ name, method: method as 0 | 8, flags, compressedSize: csize, size, crc32: crc, offset, dataStart }));
    p += 46 + nlen + xlen + clen;
  }
  if (p !== eocd) throw invalid('zip-directory-bounds');
  // No two entries may share bytes (a shared or overlapping local record).
  spans.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < spans.length; i++) if (spans[i]![0] < spans[i - 1]![1]) throw invalid('zip-overlapping-entries');
  return entries;
}

/**
 * Reads one entry of a directory from readZipDirectory: bounded inflation at the declared size,
 * the whole compressed stream consumed exactly, then length and CRC-32.
 */
export function readZipEntry(bytes: Uint8Array, e: ZipEntry): Uint8Array {
  if (e.dataStart + e.compressedSize > bytes.length) throw invalid('zip-entry-bounds');
  const raw = bytes.subarray(e.dataStart, e.dataStart + e.compressedSize);
  let out: Uint8Array;
  if (e.method === 0) {
    if (e.compressedSize !== e.size) throw invalid('zip-stored-size');
    out = raw;
  } else {
    let r: { buffer: Buffer; engine: zlib.InflateRaw };
    try {
      r = zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, e.size), info: true }) as unknown as { buffer: Buffer; engine: zlib.InflateRaw };
    } catch { throw invalid('zip-inflate'); }
    out = r.buffer;
    if (r.engine.bytesWritten !== raw.length) throw invalid('zip-stream-length');
  }
  if (out.length !== e.size) throw invalid('zip-entry-size');
  if ((zlib.crc32(out) >>> 0) !== (e.crc32 >>> 0)) throw invalid('zip-crc');
  return out;
}

// ---------------------------------------------------------------- .rm version 6

export type StrokeKind = 'ink' | 'eraser' | 'erase-area' | 'highlighter';
/** Tool numbers from the reference reader's Pen enum: 6 eraser, 8 erase area, 5 and 18 highlighters. */
export const toolKind = (tool: number): StrokeKind => (tool === 6 ? 'eraser' : tool === 8 ? 'erase-area' : tool === 5 || tool === 18 ? 'highlighter' : 'ink');

export interface NativeStroke {
  /**
   * Position in the page's stroke sequence: layers in order of first appearance, then CRDT order.
   * Across layers this order is not established (A11 X3): see NativePage.orderCertain.
   */
  readonly order: number;
  readonly layer: number;
  readonly tool: number;
  readonly kind: StrokeKind;
  readonly color: number;
  readonly thicknessScale: number;
  /** x0, y0, x1, y1, ... in the file's own units, in stored point order. */
  readonly xy: Float64Array;
  /** Per point, as stored. Point version 1 is rescaled to version 2's ranges, as the reference reader does. */
  readonly speed: Float32Array;
  readonly width: Float32Array;
  readonly direction: Float32Array;
  readonly pressure: Float32Array;
}

export interface NativePageStats {
  readonly blocks: number;
  readonly unknownBlocks: number;
  /** Line items and tombstones in the page's sequences. */
  readonly items: number;
  /** Tombstones and deleted line items: strokes erased whole. They are not returned as strokes. */
  readonly deletedItems: number;
  readonly layers: number;
  /** Typed text blocks (not handwriting). */
  readonly textBlocks: number;
  /** Highlight-glyph blocks (0x03): content this reader does not interpret (A11 X2). */
  readonly glyphBlocks: number;
  /**
   * Tree nodes that anchor their group (fields 7-10), carry another uninterpreted field, or whose
   * fields cannot be walked: the group's contents may be offset, which this reader does not
   * apply (A11 X1).
   */
  readonly anchoredGroups: number;
  readonly pointVersions: readonly number[];
  readonly points: number;
}

export interface NativePage {
  readonly strokes: readonly NativeStroke[];
  readonly stats: NativePageStats;
  /**
   * True only when the page has at most one layer. With more than one layer the order between
   * layers is not established (A11 X3), so any use that depends on stroke order must refuse.
   */
  readonly orderCertain: boolean;
}

/**
 * A tree node block (0x02): true when it carries an anchor field (7-10) or any other field this
 * reader does not interpret, or when its top-level fields cannot be walked (fail closed). Only
 * fields 1-3 (id, label, visibility) are interpreted as harmless.
 */
function treeNodeAnchored(c: Cursor): boolean {
  try {
    while (c.pos < c.end) {
      const t = c.varuint();
      const index = Math.floor(t / 16), type = t & 0xf;
      if (index < 1 || index > 3) return true; // anchor fields 7-10, or uninterpreted
      if (type === T_ID) { c.crdt(); continue; }
      const size = type === 0x1 ? 1 : type === T_BYTE4 ? 4 : type === T_BYTE8 ? 8 : type === T_LENGTH4 ? c.u32() : -1;
      if (size < 0) return true; // a field type this reader does not know
      c.need(size);
      c.pos += size;
    }
    return false;
  } catch {
    return true;
  }
}

const HEADER = 'reMarkable .lines file, version=';
const HEADER_BYTES = 43;
const T_BYTE4 = 0x4, T_BYTE8 = 0x8, T_LENGTH4 = 0xc, T_ID = 0xf;
interface Crdt { readonly a: number; readonly b: number }
const crdtKey = (c: Crdt) => `${c.a}:${c.b}`;

class Cursor {
  pos: number;
  readonly end: number;
  private readonly b: Uint8Array;
  private readonly dv: DataView;
  constructor(b: Uint8Array, dv: DataView, pos: number, end: number) { this.b = b; this.dv = dv; this.pos = pos; this.end = end; }
  need(n: number): void { if (n < 0 || this.pos + n > this.end) throw invalid('rm-truncated'); }
  u8(): number { this.need(1); return this.b[this.pos++]!; }
  u16(): number { this.need(2); const v = this.dv.getUint16(this.pos, true); this.pos += 2; return v; }
  u32(): number { this.need(4); const v = this.dv.getUint32(this.pos, true); this.pos += 4; return v; }
  f32(): number { this.need(4); const v = this.dv.getFloat32(this.pos, true); this.pos += 4; return v; }
  f64(): number { this.need(8); const v = this.dv.getFloat64(this.pos, true); this.pos += 8; return v; }
  varuint(): number {
    let r = 0;
    for (let i = 0, mul = 1; i < 5; i++, mul *= 128) {
      const x = this.u8();
      r += (x & 0x7f) * mul;
      if ((x & 0x80) === 0) return r;
    }
    throw invalid('rm-varuint');
  }
  crdt(): Crdt { const a = this.u8(); return { a, b: this.varuint() }; }
  peekTag(): { index: number; type: number } | null {
    if (this.pos >= this.end) return null;
    const save = this.pos;
    try { const t = this.varuint(); return { index: Math.floor(t / 16), type: t & 0xf }; } catch { return null; } finally { this.pos = save; }
  }
  tag(index: number, type: number): void {
    const t = this.varuint();
    if (Math.floor(t / 16) !== index || (t & 0xf) !== type) throw invalid('rm-tag');
  }
}

interface Item { readonly parent: Crdt; readonly id: Crdt; readonly left: Crdt; readonly right: Crdt; readonly live: boolean; readonly value: Omit<NativeStroke, 'order' | 'layer'> | null }

/** Kahn's algorithm with a priority queue, as in the reference reader: among items ready at the same time, the higher author id comes first, then the lower counter. */
function crdtOrder(items: readonly Item[]): Item[] {
  const byId = new Map<string, Item>();
  for (const it of items) {
    const k = crdtKey(it.id);
    if (byId.has(k)) throw invalid('rm-duplicate-item');
    byId.set(k, it);
  }
  const indeg = new Map<string, number>([...byId.keys()].map((k) => [k, 0]));
  const next = new Map<string, string[]>();
  const edge = (from: string, to: string) => { (next.get(from) ?? next.set(from, []).get(from)!).push(to); indeg.set(to, indeg.get(to)! + 1); };
  for (const it of items) {
    const k = crdtKey(it.id), l = crdtKey(it.left), r = crdtKey(it.right);
    // As in the reference reader: an unknown neighbour id stands for the start or the end of the
    // sequence, which adds no constraint. A self-reference is a cycle.
    if (byId.has(l)) edge(l, k); // after its left neighbour
    if (byId.has(r)) edge(k, r); // before its right neighbour
  }
  const before = (x: Item, y: Item) => (x.id.a !== y.id.a ? x.id.a > y.id.a : x.id.b < y.id.b);
  const heap: Item[] = [];
  const push = (it: Item) => {
    heap.push(it);
    for (let i = heap.length - 1; i > 0;) { const p = (i - 1) >> 1; if (!before(heap[i]!, heap[p]!)) break; [heap[i], heap[p]] = [heap[p]!, heap[i]!]; i = p; }
  };
  const pop = (): Item => {
    const top = heap[0]!, last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && before(heap[l]!, heap[m]!)) m = l;
        if (r < heap.length && before(heap[r]!, heap[m]!)) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m]!, heap[i]!];
        i = m;
      }
    }
    return top;
  };
  for (const it of items) if (indeg.get(crdtKey(it.id)) === 0) push(it);
  const out: Item[] = [];
  while (heap.length > 0) {
    const it = pop();
    out.push(it);
    for (const k of next.get(crdtKey(it.id)) ?? []) {
      const d = indeg.get(k)! - 1;
      indeg.set(k, d);
      if (d === 0) push(byId.get(k)!);
    }
  }
  if (out.length !== items.length) throw invalid('rm-cyclic-order');
  return out;
}

/**
 * What one document has used so far, shared by all of its pages. Each count is charged before
 * the memory it stands for is allocated.
 */
export interface NativeBudget { blocks: number; items: number; strokes: number; points: number; pageBytes: number }
export const newNativeBudget = (): NativeBudget => ({ blocks: 0, items: 0, strokes: 0, points: 0, pageBytes: 0 });

/**
 * Walks a page's block headers only (no content is built) and charges its blocks to the
 * document budget: a page with too many blocks (deleted-item markers included) is refused
 * before any item is allocated. Returns the page's block count.
 */
export function prescanRmV6(bytes: Uint8Array, budget: NativeBudget, limits: NativeLimits = NATIVE_LIMITS): number {
  if (bytes.length < HEADER_BYTES) throw invalid('rm-header');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let n = 0;
  for (let p = HEADER_BYTES; p < bytes.length;) {
    if (p + 8 > bytes.length) throw invalid('rm-block-header');
    const end = p + 8 + dv.getUint32(p, true);
    if (bytes[p + 4] !== 0 || bytes[p + 5]! > bytes[p + 6]! || end > bytes.length) throw invalid('rm-block-header');
    n++;
    if (++budget.blocks > limits.maxBlocks) throw tooLarge('blocks');
    p = end;
  }
  return n;
}

function readLine(c: Cursor, pointVersion: number, budget: NativeBudget, limits: NativeLimits): Item['value'] {
  if (c.u8() !== 3) throw invalid('rm-item-type');
  c.tag(1, T_BYTE4); const tool = c.u32();
  c.tag(2, T_BYTE4); const color = c.u32();
  c.tag(3, T_BYTE8); const thicknessScale = c.f64();
  c.tag(4, T_BYTE4); c.f32(); // starting length
  c.tag(5, T_LENGTH4);
  const len = c.u32();
  c.need(len);
  const size = pointVersion === 1 ? 24 : pointVersion === 2 ? 14 : 0;
  if (size === 0) throw invalid('rm-point-version');
  if (len % size !== 0) throw invalid('rm-point-size');
  const n = len / size;
  if (n > limits.maxPointsPerStroke) throw tooLarge('points-per-stroke');
  if (++budget.strokes > limits.maxStrokes) throw tooLarge('strokes');
  budget.points += n;
  if (budget.points > limits.maxTotalPoints) throw tooLarge('total-points');
  const xy = new Float64Array(2 * n), speed = new Float32Array(n), width = new Float32Array(n), direction = new Float32Array(n), pressure = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    xy[2 * i] = c.f32();
    xy[2 * i + 1] = c.f32();
    if (pointVersion === 1) {
      speed[i] = c.f32() * 4;
      direction[i] = (255 * c.f32()) / (Math.PI * 2);
      width[i] = Math.round(c.f32() * 4);
      pressure[i] = c.f32() * 255;
    } else {
      speed[i] = c.u16();
      width[i] = c.u16();
      direction[i] = c.u8();
      pressure[i] = c.u8();
    }
  }
  // Every sample attribute must be a finite number (version 1 stores them as floats).
  for (let i = 0; i < xy.length; i++) if (!Number.isFinite(xy[i]!)) throw invalid('rm-point-value');
  for (const a of [speed, width, direction, pressure]) for (let i = 0; i < n; i++) if (!Number.isFinite(a[i]!)) throw invalid('rm-point-value');
  if (!Number.isFinite(thicknessScale)) throw invalid('rm-point-value');
  return { tool, kind: toolKind(tool), color, thicknessScale, xy, speed, width, direction, pressure };
}

/**
 * Parses one version 6 page file. `budget` is the document's shared budget (a fresh one for a
 * single page); pass `prescanned` when prescanRmV6 has already charged this page's blocks.
 */
export function parseRmV6(bytes: Uint8Array, limits: NativeLimits = NATIVE_LIMITS, budget: NativeBudget = newNativeBudget(), prescanned = false): NativePage {
  if (bytes.length < HEADER_BYTES) throw invalid('rm-header');
  const head = Buffer.from(bytes.subarray(0, HEADER_BYTES)).toString('latin1');
  if (!head.startsWith(HEADER)) throw invalid('rm-header');
  if (head.slice(HEADER.length).trimEnd() !== '6') throw invalid('rm-version');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const items: Item[] = [];
  const versions = new Set<number>();
  const pointsBefore = budget.points;
  if (!prescanned) prescanRmV6(bytes, budget, limits);
  let blocks = 0, unknownBlocks = 0, textBlocks = 0, glyphBlocks = 0, anchoredGroups = 0;
  for (let p = HEADER_BYTES; p < bytes.length;) {
    if (p + 8 > bytes.length) throw invalid('rm-block-header');
    const len = dv.getUint32(p, true);
    const minV = bytes[p + 5]!, curV = bytes[p + 6]!, type = bytes[p + 7]!;
    const start = p + 8, end = start + len;
    if (bytes[p + 4] !== 0 || minV > curV || end > bytes.length) throw invalid('rm-block-header');
    blocks++;
    if (type === 0x05 || type === 0x08) {
      const c = new Cursor(bytes, dv, start, end);
      c.tag(1, T_ID); const parent = c.crdt();
      c.tag(2, T_ID); const id = c.crdt();
      c.tag(3, T_ID); const left = c.crdt();
      c.tag(4, T_ID); const right = c.crdt();
      c.tag(5, T_BYTE4); const deletedLength = c.u32();
      let value: Item['value'] = null;
      const t = c.peekTag();
      if (type === 0x05 && t !== null && t.index === 6 && t.type === T_LENGTH4) {
        c.tag(6, T_LENGTH4);
        const sub = c.u32();
        c.need(sub);
        value = readLine(new Cursor(bytes, dv, c.pos, c.pos + sub), curV, budget, limits);
        versions.add(curV);
      }
      if (++budget.items > limits.maxItems) throw tooLarge('items');
      const live = type === 0x05 && value !== null && deletedLength === 0;
      items.push({ parent, id, left, right, live, value: live ? value : null }); // an erased stroke's points are released
    } else if (type === 0x06 || type === 0x07) {
      textBlocks++;
    } else if (type === 0x03) {
      glyphBlocks++;
    } else if (type === 0x02) {
      if (treeNodeAnchored(new Cursor(bytes, dv, start, end))) anchoredGroups++;
    } else if (![0x00, 0x01, 0x04, 0x09, 0x0a, 0x0d].includes(type)) {
      unknownBlocks++;
    }
    p = end;
  }
  // One sequence per parent (layer); layers in order of first appearance in the file.
  const layers = new Map<string, Item[]>();
  for (const it of items) { const k = crdtKey(it.parent); (layers.get(k) ?? layers.set(k, []).get(k)!).push(it); }
  const strokes: NativeStroke[] = [];
  let layer = 0;
  for (const seq of layers.values()) {
    for (const it of crdtOrder(seq)) if (it.live) strokes.push(Object.freeze({ ...it.value!, order: strokes.length, layer }));
    layer++;
  }
  return Object.freeze({
    strokes: Object.freeze(strokes),
    orderCertain: layers.size <= 1,
    stats: Object.freeze({
      blocks, unknownBlocks, items: items.length, deletedItems: items.filter((i) => !i.live).length, layers: layers.size, textBlocks, glyphBlocks, anchoredGroups,
      pointVersions: Object.freeze([...versions].sort()), points: budget.points - pointsBefore,
    }),
  });
}

// ---------------------------------------------------------------- the .rmdoc archive

/**
 * What the reader can say about one listed page (O-N1, S9-NR3): `ink` and `blank` are read in
 * full; `missing` (listed, no page file) is never taken for a blank page; `incomplete` holds
 * content the reader does not interpret (typed text, unknown blocks).
 */
export type NativePageStatus = 'ink' | 'blank' | 'missing' | 'incomplete';

export interface NativeNotebook {
  /** The document identifier taken from the entry names. Private: never print or log it. */
  readonly documentId: string;
  /** Where the page order came from. `file-names` is a fallback, not the notebook's own order. */
  readonly pageOrder: 'content-cpages' | 'content-pages' | 'file-names';
  /** Pages in notebook order. `page` is null only for a missing page. Page ids are private. */
  readonly pages: ReadonlyArray<{ readonly id: string; readonly status: NativePageStatus; readonly page: NativePage | null }>;
  /**
   * True only when every listed page was read in full (ink or blank) and the page order is the
   * notebook's own. Anything else must not be scored or used as an ordinary capture.
   */
  readonly complete: boolean;
  readonly entries: { readonly total: number; readonly pageFiles: number; readonly deletedPagesWithInk: number; readonly deletedPages: number; readonly other: number };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const UUID_ONLY = new RegExp(`^${UUID}$`);

/**
 * Reads an .rmdoc: one document, its page order and every page's strokes. The whole archive is
 * validated first (readZipDirectory); every member must belong to this one document and be of a
 * known kind; every member is inflated within bounds and checked (length, CRC, stream use),
 * page files are kept within the document's page-byte budget and pre-scanned, everything else
 * (metadata, thumbnails, a background PDF) is checked and released at once. Only then are the
 * listed pages parsed, one at a time, against one budget for the whole document.
 */
export function readNativeNotebook(bytes: Uint8Array, limits: NativeLimits = NATIVE_LIMITS): NativeNotebook {
  const entries = readZipDirectory(bytes, limits);
  const contentRe = new RegExp(`^(${UUID})\\.content$`);
  const contents = entries.filter((e) => contentRe.test(e.name));
  if (contents.length !== 1) throw invalid('rmdoc-content');
  const documentId = contentRe.exec(contents[0]!.name)![1]!;
  // Membership: this document's own files of known kinds, lowercase identifiers only.
  const memberRe = new RegExp(`^${documentId}(?:\\.(content|metadata|pagedata|pdf|epub)|/(${UUID})(\\.rm|-metadata\\.json)|\\.thumbnails/${UUID}\\.(?:png|jpg))$`);
  const kinds = entries.map((e) => {
    const m = memberRe.exec(e.name);
    if (m === null) throw invalid('rmdoc-member');
    return m[1] !== undefined ? m[1] : m[3] === '.rm' ? 'page' : m[3] !== undefined ? 'page-metadata' : 'thumbnail';
  });
  if (kinds.filter((k) => k === 'metadata').length !== 1) throw invalid('rmdoc-metadata');
  // The page-byte budget is charged from the declared sizes before anything is inflated.
  const budget = newNativeBudget();
  entries.forEach((e, i) => { if (kinds[i] === 'page') budget.pageBytes += e.size; });
  if (budget.pageBytes > limits.maxPageBytes) throw tooLarge('page-bytes');

  const pageFiles = new Map<string, Uint8Array>();
  let content: unknown = null;
  entries.forEach((e, i) => {
    const kind = kinds[i]!;
    if ((kind === 'content' || kind === 'metadata' || kind === 'pagedata' || kind === 'page-metadata') && e.size > limits.maxContentJsonBytes) throw tooLarge('content-json');
    const data = readZipEntry(bytes, e); // every member: bounded, length, CRC, exact stream use
    if (kind === 'content') {
      try { content = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data)); } catch { throw invalid('rmdoc-content-json'); }
    } else if (kind === 'page') {
      prescanRmV6(data, budget, limits);
      pageFiles.set(memberRe.exec(e.name)![2]!, data);
    }
    // Anything else (the .metadata holds the private visible name) is checked, never parsed, and released.
  });

  let order: string[];
  let pageOrder: NativeNotebook['pageOrder'];
  const deleted = new Set<string>();
  const cp = isObj(content) && isObj(content.cPages) ? content.cPages : null;
  if (cp !== null && Array.isArray(cp.pages)) {
    const listed: Array<{ id: string; idx: string }> = [];
    const seen = new Set<string>();
    for (const pg of cp.pages) {
      if (!isObj(pg) || typeof pg.id !== 'string' || !UUID_ONLY.test(pg.id)) throw invalid('rmdoc-page-entry');
      if (seen.has(pg.id)) throw invalid('rmdoc-page-repeated');
      seen.add(pg.id);
      if (isObj(pg.deleted) && Number(pg.deleted.value) > 0) { deleted.add(pg.id); continue; }
      listed.push({ id: pg.id, idx: isObj(pg.idx) && typeof pg.idx.value === 'string' ? pg.idx.value : '' });
    }
    listed.sort((x, y) => (x.idx < y.idx ? -1 : x.idx > y.idx ? 1 : x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
    order = listed.map((x) => x.id);
    pageOrder = 'content-cpages';
  } else if (isObj(content) && Array.isArray(content.pages) && content.pages.every((x) => typeof x === 'string' && UUID_ONLY.test(x))) {
    order = [...(content.pages as string[])];
    pageOrder = 'content-pages';
  } else {
    order = [...pageFiles.keys()].sort();
    pageOrder = 'file-names';
  }
  if (new Set(order).size !== order.length) throw invalid('rmdoc-page-repeated');
  if (order.length > limits.maxPages) throw tooLarge('pages');
  const listedSet = new Set(order);
  // A page file that is neither listed nor a deleted page's history is not part of the notebook.
  for (const id of pageFiles.keys()) if (!listedSet.has(id) && !deleted.has(id)) throw invalid('rmdoc-unlisted-page');
  const deletedPagesWithInk = [...pageFiles.keys()].filter((id) => deleted.has(id)).length;
  for (const id of deleted) pageFiles.delete(id); // deleted pages are checked, not read

  const pages = order.map((id) => {
    const raw = pageFiles.get(id);
    if (raw === undefined) return Object.freeze({ id, status: 'missing' as const, page: null });
    const page = parseRmV6(raw, limits, budget, true);
    pageFiles.delete(id); // released once read
    const s = page.stats;
    // Anything not interpreted makes the page incomplete: typed text, unknown blocks, highlight
    // glyphs (X2) and anchored groups (X1).
    const status: NativePageStatus = s.textBlocks > 0 || s.unknownBlocks > 0 || s.glyphBlocks > 0 || s.anchoredGroups > 0 ? 'incomplete' : page.strokes.length > 0 ? 'ink' : 'blank';
    return Object.freeze({ id, status, page });
  });
  return Object.freeze({
    documentId,
    pageOrder,
    pages: Object.freeze(pages),
    complete: pageOrder !== 'file-names' && pages.every((p) => p.status === 'ink' || p.status === 'blank'),
    entries: Object.freeze({
      total: entries.length,
      pageFiles: kinds.filter((k) => k === 'page').length,
      deletedPagesWithInk,
      deletedPages: deleted.size,
      other: kinds.filter((k) => k !== 'page' && k !== 'content').length,
    }),
  });
}

/** Numbers only: what an archive holds. No identifiers, no names, no coordinates. */
export interface NativeSummary {
  readonly pageOrder: NativeNotebook['pageOrder'];
  readonly pages: number;
  readonly pagesWithInk: number;
  /** Listed pages with no page file: never counted as blank. */
  readonly missingPages: number;
  /** Pages holding content the reader does not interpret. */
  readonly incompletePages: number;
  /** Page files read in full with no live stroke. */
  readonly blankPages: number;
  /** Pages with more than one layer: stroke order across layers not established (X3). */
  readonly orderUncertainPages: number;
  /** See NativeNotebook.complete. */
  readonly complete: boolean;
  readonly inkStrokes: number;
  readonly otherStrokes: number;
  readonly points: number;
  readonly erasedItems: number;
  readonly layers: number;
  readonly textBlocks: number;
  readonly unknownBlocks: number;
  readonly pointVersions: readonly number[];
  readonly entries: NativeNotebook['entries'];
}

export function summarizeNotebook(nb: NativeNotebook): NativeSummary {
  let inkStrokes = 0, otherStrokes = 0, points = 0, erasedItems = 0, layers = 0, textBlocks = 0, unknownBlocks = 0, pagesWithInk = 0;
  const versions = new Set<number>();
  for (const { page } of nb.pages) {
    if (page === null) continue;
    const ink = page.strokes.filter((s) => s.kind === 'ink').length;
    if (ink > 0) pagesWithInk++;
    inkStrokes += ink;
    otherStrokes += page.strokes.length - ink;
    points += page.stats.points;
    erasedItems += page.stats.deletedItems;
    layers = Math.max(layers, page.stats.layers);
    textBlocks += page.stats.textBlocks;
    unknownBlocks += page.stats.unknownBlocks;
    for (const v of page.stats.pointVersions) versions.add(v);
  }
  return Object.freeze({
    pageOrder: nb.pageOrder, pages: nb.pages.length, pagesWithInk,
    missingPages: nb.pages.filter((p) => p.status === 'missing').length,
    incompletePages: nb.pages.filter((p) => p.status === 'incomplete').length,
    blankPages: nb.pages.filter((p) => p.status === 'blank').length,
    orderUncertainPages: nb.pages.filter((p) => p.page !== null && !p.page.orderCertain).length,
    complete: nb.complete, inkStrokes, otherStrokes, points, erasedItems, layers, textBlocks, unknownBlocks,
    pointVersions: Object.freeze([...versions].sort()), entries: nb.entries,
  });
}
