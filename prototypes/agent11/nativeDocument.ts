// EXPERIMENTAL — Agent 11 native document (.rmdoc) reader. NOT production code; synthetic data only.
// Pure: only `./` imports, no I/O, no network, no Node built-ins. Decompression is INJECTED (the caller passes a raw
// DEFLATE function with an output limit, e.g. Node's zlib in tests), so this file adds no dependency and starts nothing.
//
// Reads an .rmdoc archive (a ZIP made by the tablet) held IN MEMORY and returns the document's pages with their .rm
// bytes, in page order, plus the archive's SHA-256. Fail closed: every bound is checked before the work it bounds,
// unknown or ambiguous entries refuse the whole archive, and errors carry fixed codes and texts only (never names,
// ids, offsets or content). The ZIP checks follow Agent 6's S8 kit (tests/security/agent6/s8NativeKit.test.ts):
// path, duplicate, entry type, unexpected entry, bomb and structure groups, identity and integrity.
//
// Entry-name ALLOWLIST (community layout; to be reviewed against the real archive in E3e, see the acceptance tests):
//   <doc>.content  <doc>.metadata  <doc>.pagedata  <doc>.pdf  <doc>.epub  <doc>/<page>.rm  <doc>/<page>-metadata.json
//   <doc>.thumbnails/<page>.png|.jpg      where <doc> and <page> are lowercase UUIDs.
// The .metadata JSON (it holds the notebook's visible name: private) is size-checked but NEVER parsed or returned.

import { fail, isRecord } from './common.ts';
import { interpretContent, RM_LIMITS, type ContentPages } from './nativeNotebook.ts';

export const RMDOC_LIMITS = Object.freeze({
  maxArchiveBytes: 64 * 1024 * 1024,
  maxEntries: 4096,
  maxEntryBytes: 32 * 1024 * 1024,
  maxTotalBytes: 128 * 1024 * 1024,
  maxPageBytes: RM_LIMITS.maxBytes,
  /** Page-file bytes kept with the document (the rest, e.g. a background PDF, is hashed and released before parsing). */
  maxDocumentPageBytes: 24 * 1024 * 1024,
  maxJsonBytes: 1024 * 1024,
  maxJsonDepth: 32,
  /** Uncompressed : compressed ratio above which an entry is refused before inflating (zip-bomb shape). */
  maxRatio: 1000,
  /**
   * Budgets across ALL pages of one document (assessNativeDocument), for the owner's 300 MB RAM floor (Agent 6
   * S9-NR2/NR2b, measured: ~200 B per point and ~2 KB per stroke once converted). Beyond any of them the page is
   * unreadable (TOO_LARGE) and ANSWER is suspended: never cut short, never partially read.
   */
  maxDocumentPoints: 400_000,
  maxDocumentLines: 12_000,
  maxDocumentBlocks: 40_000,
});
/** Raw DEFLATE (no zlib header). MUST throw or stop once more than `maxOutput` bytes would be produced. */
export type Inflate = (data: Uint8Array, maxOutput: number) => Uint8Array;

const NO = (what: string): never => fail('RMDOC_FORMAT', `unreadable .rmdoc (${what})`);
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const UUID_RE = new RegExp(`^${UUID}$`);
const NAME_RE = new RegExp(`^(${UUID})(?:\\.(content|metadata|pagedata|pdf|epub)|/(${UUID})(\\.rm|-metadata\\.json)|\\.thumbnails/(${UUID})\\.(png|jpg))$`);

// ------------------------------------------------------------------------------------------------ CRC-32 and SHA-256 (pure)

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const K256 = Uint32Array.from([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
/** SHA-256 of bytes, lowercase hex (FIPS 180-4). */
export function sha256Hex(data: Uint8Array): string {
  const h = Uint32Array.from([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const total = Math.ceil((data.length + 9) / 64) * 64;
  const tail = new Uint8Array(total - Math.floor(data.length / 64) * 64);
  const full = Math.floor(data.length / 64) * 64;
  tail.set(data.subarray(full));
  tail[data.length - full] = 0x80;
  const bits = data.length * 8;
  const dv = new DataView(tail.buffer);
  dv.setUint32(tail.length - 8, Math.floor(bits / 2 ** 32));
  dv.setUint32(tail.length - 4, bits >>> 0);
  const block = (src: Uint8Array, off: number) => {
    for (let i = 0; i < 16; i++) w[i] = ((src[off + 4 * i]! << 24) | (src[off + 4 * i + 1]! << 16) | (src[off + 4 * i + 2]! << 8) | src[off + 4 * i + 3]!) >>> 0;
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15]!, b = w[i - 2]!;
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h as unknown as number[];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e! >>> 6) | (e! << 26)) ^ ((e! >>> 11) | (e! << 21)) ^ ((e! >>> 25) | (e! << 7));
      const t1 = (hh! + S1 + ((e! & f!) ^ (~e! & g!)) + K256[i]! + w[i]!) >>> 0;
      const S0 = ((a! >>> 2) | (a! << 30)) ^ ((a! >>> 13) | (a! << 19)) ^ ((a! >>> 22) | (a! << 10));
      const t2 = (S0 + ((a! & b!) ^ (a! & c!) ^ (b! & c!))) >>> 0;
      hh = g; g = f; f = e; e = (d! + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0]! + a!) >>> 0; h[1] = (h[1]! + b!) >>> 0; h[2] = (h[2]! + c!) >>> 0; h[3] = (h[3]! + d!) >>> 0;
    h[4] = (h[4]! + e!) >>> 0; h[5] = (h[5]! + f!) >>> 0; h[6] = (h[6]! + g!) >>> 0; h[7] = (h[7]! + hh!) >>> 0;
  };
  for (let off = 0; off < full; off += 64) block(data, off);
  for (let off = 0; off < tail.length; off += 64) block(tail, off);
  return Array.from(h, (x) => x.toString(16).padStart(8, '0')).join('');
}

// ------------------------------------------------------------------------------------------------ ZIP (central directory first)

export interface ZipEntry { readonly name: string; readonly data: Uint8Array }

/** Reads every entry of a ZIP held in memory, with all structural checks. Names are returned only to the caller. */
/**
 * `visit`, when given, sees each entry as soon as it is inflated; only entries it returns true for are kept, so large
 * entries (a background PDF, thumbnails) are hashed and released one at a time instead of all being held (S9-NR2d).
 */
export function readZipStrict(bytes: Uint8Array, inflate: Inflate, L = RMDOC_LIMITS, visit?: (name: string, data: Uint8Array) => boolean): ZipEntry[] {
  if (!(bytes instanceof Uint8Array)) fail('INVALID_INPUT', 'bytes expected');
  if (typeof inflate !== 'function') fail('INVALID_INPUT', 'inflate expected');
  if (bytes.length > L.maxArchiveBytes) fail('TOO_LARGE', '.rmdoc too large');
  if (bytes.length < 22) NO('end record');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (o: number) => dv.getUint16(o, true), u32 = (o: number) => dv.getUint32(o, true);
  // End of central directory: the last 22 bytes plus at most a 65535-byte comment.
  let eocd = -1;
  for (let p = bytes.length - 22; p >= Math.max(0, bytes.length - 22 - 65535); p--) if (u32(p) === 0x06054b50 && p + 22 + u16(p + 20) === bytes.length) { eocd = p; break; }
  if (eocd < 0) NO('end record');
  const n = u16(eocd + 10), cdSize = u32(eocd + 12), cdOff = u32(eocd + 16);
  if (u16(eocd + 4) !== 0 || u16(eocd + 6) !== 0 || u16(eocd + 8) !== n) NO('multi-disk');
  if (n === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) NO('zip64');
  if (n > L.maxEntries) fail('TOO_LARGE', 'too many entries');
  if (cdOff + cdSize !== eocd) NO('central directory');
  const seen = new Set<string>(), spans: [number, number][] = [], out: ZipEntry[] = [];
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let total = 0;
  const recs: { name: string; flags: number; method: number; crc: number; csize: number; usize: number; lo: number; raw: Uint8Array }[] = [];
  for (let i = 0, p = cdOff; i < n; i++) {
    if (p + 46 > eocd || u32(p) !== 0x02014b50) NO('central record');
    const flags = u16(p + 8), method = u16(p + 10), crc = u32(p + 16), csize = u32(p + 20), usize = u32(p + 24);
    const nl = u16(p + 28), xl = u16(p + 30), cl = u16(p + 32), disk = u16(p + 34), mode = u32(p + 38) >>> 16, lo = u32(p + 42);
    if (p + 46 + nl + xl + cl > eocd) NO('central record');
    const raw = bytes.subarray(p + 46, p + 46 + nl);
    p += 46 + nl + xl + cl;
    let name = '';
    try { name = decoder.decode(raw); } catch { NO('entry name'); }
    if (!/^[A-Za-z0-9._/-]{1,200}$/.test(name)) NO('entry name');               // no NUL, ':', '\\', spaces, non-ASCII
    if (name.split('/').some((s) => s === '' || s === '.' || s === '..')) NO('entry name');
    const low = name.toLowerCase();
    if (seen.has(low)) NO('duplicate entry');
    seen.add(low);
    if (disk !== 0) NO('multi-disk');
    if ((flags & ~0x0808) !== 0) NO('entry flags');                                // only UTF-8 names and data descriptor
    if (method !== 0 && method !== 8) NO('compression method');
    if (mode !== 0 && (mode & 0o170000) !== 0o100000) NO('entry type');             // regular files only (no link, no directory)
    if (csize === 0xffffffff || usize === 0xffffffff) NO('zip64');
    if (usize > L.maxEntryBytes) fail('TOO_LARGE', 'entry too large');
    if ((total += usize) > L.maxTotalBytes) fail('TOO_LARGE', 'archive content too large');
    if (method === 0 ? csize !== usize : usize > Math.max(1, csize) * L.maxRatio) NO('entry size');
    recs.push({ name, flags, method, crc, csize, usize, lo, raw });
  }
  for (const r of recs) {
    if (r.lo + 30 > cdOff || u32(r.lo) !== 0x04034b50) NO('local record');
    const lnl = u16(r.lo + 26), lxl = u16(r.lo + 28);
    const local = bytes.subarray(r.lo + 30, r.lo + 30 + lnl);
    if (local.length !== r.raw.length || local.some((b, i) => b !== r.raw[i])) NO('local name');
    if (u16(r.lo + 6) !== r.flags || u16(r.lo + 8) !== r.method) NO('local record');
    if ((r.flags & 0x08) === 0 && (u32(r.lo + 14) !== r.crc || u32(r.lo + 18) !== r.csize || u32(r.lo + 22) !== r.usize)) NO('local record');
    const start = r.lo + 30 + lnl + lxl, end = start + r.csize + ((r.flags & 0x08) !== 0 ? 16 : 0);
    if (start + r.csize > cdOff) NO('entry bounds');
    if (spans.some(([s, t]) => r.lo < t && s < Math.min(end, cdOff))) NO('overlapping entries');
    spans.push([r.lo, Math.min(end, cdOff)]);
  }
  for (const r of recs) {
    const start = r.lo + 30 + u16(r.lo + 26) + u16(r.lo + 28);
    const body = bytes.subarray(start, start + r.csize);
    let data: Uint8Array;
    if (r.method === 0) data = body.slice();
    else { try { data = inflate(body, Math.max(1, r.usize)); } catch { return NO('entry data'); } }
    if (!(data instanceof Uint8Array) || data.length !== r.usize || crc32(data) !== r.crc) NO('entry data');
    if (visit === undefined || visit(r.name, data)) out.push(Object.freeze({ name: r.name, data }));
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ the document

export interface NativeDocumentPage {
  readonly pageId: string;
  /** Position in the document's page order (.content), 0-based. */
  readonly index: number;
  readonly template: string | null;
  readonly sourcePdfPage: number | null;
  /** The page's .rm bytes, or null when the page has no ink (no .rm file). */
  readonly rm: Uint8Array | null;
}
export interface NativeDocument {
  readonly documentId: string;
  /** SHA-256 of the archive bytes as received (source identity for provenance). */
  readonly sha256: string;
  readonly pages: readonly NativeDocumentPage[];
  readonly content: Pick<ContentPages, 'schema' | 'orderBasis' | 'deletedPages' | 'unrecognized'>;
  readonly backgroundPdf: boolean;
  /** SHA-256 of the imported PDF (<doc>.pdf), or null: identifies a bridge-generated template without reading its ink. */
  readonly backgroundPdfSha256: string | null;
  /** .rm files of pages the list marks deleted: never read. */
  readonly deletedPagesWithInk: number;
  /** Entries accepted by name but not interpreted (metadata, pagedata, thumbnails, page metadata). */
  readonly otherEntries: number;
}

/** JSON size and nesting are bounded BEFORE JSON.parse. */
function boundedJson(b: Uint8Array, L = RMDOC_LIMITS): unknown {
  if (b.length > L.maxJsonBytes) fail('TOO_LARGE', 'JSON entry too large');
  let depth = 0, inStr = false;
  for (let i = 0; i < b.length; i++) {
    const c = b[i]!;
    if (inStr) { if (c === 0x5c) i++; else if (c === 0x22) inStr = false; continue; }
    if (c === 0x22) inStr = true;
    else if (c === 0x7b || c === 0x5b) { if (++depth > L.maxJsonDepth) NO('JSON depth'); }
    else if (c === 0x7d || c === 0x5d) depth--;
  }
  let text = '';
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { NO('JSON text'); }
  try { return JSON.parse(text) as unknown; } catch { return NO('JSON'); }
}

/**
 * Reads one .rmdoc held in memory. `documentId` is the id the caller expects (from the device listing); an archive of
 * another document is refused. Every .rm must belong to a page the .content lists; pages without ink have rm = null.
 */
export function readNativeDocument(bytes: Uint8Array, opts: { readonly documentId: string; readonly inflate: Inflate; readonly limits?: typeof RMDOC_LIMITS }): NativeDocument {
  const L = opts.limits ?? RMDOC_LIMITS;
  if (typeof opts.documentId !== 'string' || !UUID_RE.test(opts.documentId)) fail('INVALID_INPUT', 'document id');
  const doc = opts.documentId;
  let content: Uint8Array | null = null, metadata = false, backgroundPdf = false, pdfHash: string | null = null, other = 0;
  const rm = new Map<string, Uint8Array>();
  let pageBytes = 0;
  // Entries are handled as they are inflated; only .content and page files are kept (nothing else stays in memory).
  readZipStrict(bytes, opts.inflate, L, (name, data) => {
    const m = NAME_RE.exec(name);
    if (m === null || m[1] !== doc) NO('unexpected entry');
    if (m[2] === 'content') content = data;
    else if (m[2] === 'metadata') { if (data.length > L.maxJsonBytes) fail('TOO_LARGE', 'JSON entry too large'); metadata = true; }
    else if (m[2] === 'pdf') { backgroundPdf = true; pdfHash = sha256Hex(data); }
    else if (m[4] === '.rm') {
      if (data.length > L.maxPageBytes) fail('TOO_LARGE', 'page too large');
      if ((pageBytes += data.length) > L.maxDocumentPageBytes) fail('TOO_LARGE', 'pages too large');
      rm.set(m[3]!, data);
    }
    else other++;
    return false;
  });
  if (content === null || !metadata) NO('missing .content or .metadata');
  const json = boundedJson(content!, L);
  if (!isRecord(json)) NO('.content');
  const list = interpretContent(json);
  const listed = new Set(list.pages.map((p) => p.id)), deleted = new Set(list.deletedPageIds);
  let deletedPagesWithInk = 0;
  for (const id of rm.keys()) {
    if (deleted.has(id)) { deletedPagesWithInk++; continue; }
    if (!listed.has(id)) NO('page not listed');
  }
  for (const p of list.pages) if (!UUID_RE.test(p.id)) NO('page id');
  const pages = list.pages.map((p) => Object.freeze({ pageId: p.id, index: p.index, template: p.template, sourcePdfPage: p.sourcePdfPage, rm: rm.get(p.id) ?? null }));
  return Object.freeze({
    documentId: doc, sha256: sha256Hex(bytes), pages: Object.freeze(pages),
    content: Object.freeze({ schema: list.schema, orderBasis: list.orderBasis, deletedPages: list.deletedPages, unrecognized: list.unrecognized }),
    backgroundPdf, backgroundPdfSha256: pdfHash, deletedPagesWithInk, otherEntries: other + (metadata ? 1 : 0),
  });
}
