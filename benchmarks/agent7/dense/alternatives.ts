// Agent 7 P7.2 Part D: alternatives to the string page fingerprints in Agent 1's change detection.
// RESEARCH MODELS ONLY: not production code, never imported by src/. Agent 1 owns change detection.
//
// Semantics preserved from Agent 1's diffPages (src/pipeline/changeDetection.ts @ eb15e33):
//   - pages are compared BY INDEX; only indexes present in the current export are reported;
//   - a page with no previous fingerprint, or with no comparable content on either side, is CHANGED;
//   - stroke content is compared EXACTLY: x, y and pressure at full precision; absent pressure differs from 0;
//   - output is sorted ascending.
// Deliberate, documented differences (all in the fail-toward-checking direction, never fewer changes):
//   - D1: a page with strokes [] and a page with strokes [{points: []}] compare as different (the string form
//         renders both as "s:"); an empty stroke is not something the tablet produces.
//   - D2: a 128-bit digest replaces string equality. Accidental collision probability ≈ n² / 2^129 for n page
//         versions (non-cryptographic; not designed to resist a crafted collision: see P72-DENSE-NOTEBOOK.md §5).
// Canonicalisation that keeps string-form equality: −0 is hashed as +0 and every NaN as one NaN (String() does the same).

export interface Pt { readonly x: number; readonly y: number; readonly pressure?: number | null }
export interface Stroke { readonly points: readonly Pt[] }
export interface PageLike { readonly pageIndex: number; readonly strokes?: readonly Stroke[]; readonly image?: Uint8Array }

// ───────────── 128-bit streaming hash (4 × 32-bit lanes, MurmurHash3-style mixing), pure JS ─────────────

const C1 = [0x239b961b, 0xab0e9789, 0x38b34ae5, 0xa1e38b93];
const C2 = [0xab0e9789, 0x38b34ae5, 0xa1e38b93, 0x239b961b];
const rotl = (x: number, r: number): number => (x << r) | (x >>> (32 - r));
function fmix(h: number): number { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; }

export class Hash128 {
  private h0 = 0x9747b28c; private h1 = 0x5bd1e995; private h2 = 0x1b873593; private h3 = 0xcc9e2d51;
  private n = 0;
  private readonly f64 = new Float64Array(1);
  private readonly u32 = new Uint32Array(this.f64.buffer);
  word(w: number): void {
    // Each lane absorbs the word with its own constants, then the lanes are cross-mixed (as in MurmurHash3 x86_128).
    const k0 = Math.imul(rotl(Math.imul(w, C1[0]!), 15), C2[0]!); const k1 = Math.imul(rotl(Math.imul(w, C1[1]!), 16), C2[1]!);
    const k2 = Math.imul(rotl(Math.imul(w, C1[2]!), 17), C2[2]!); const k3 = Math.imul(rotl(Math.imul(w, C1[3]!), 18), C2[3]!);
    this.h0 ^= k0; this.h0 = (Math.imul(rotl(this.h0, 19) + this.h1, 5) + 0x561ccd1b) | 0;
    this.h1 ^= k1; this.h1 = (Math.imul(rotl(this.h1, 17) + this.h2, 5) + 0x0bcaa747) | 0;
    this.h2 ^= k2; this.h2 = (Math.imul(rotl(this.h2, 15) + this.h3, 5) + 0x96cd1c35) | 0;
    this.h3 ^= k3; this.h3 = (Math.imul(rotl(this.h3, 13) + this.h0, 5) + 0x32ac3b17) | 0;
    this.n++;
  }
  num(x: number): void {
    this.f64[0] = x === 0 ? 0 : Number.isNaN(x) ? Number.NaN : x; // −0 → +0, canonical NaN (matches String())
    this.word(this.u32[0]!); this.word(this.u32[1]!);
  }
  bytes(b: Uint8Array): void {
    const full = b.length & ~3;
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let i = 0; i < full; i += 4) this.word(dv.getUint32(i, true));
    let tail = 0; for (let i = full; i < b.length; i++) tail |= b[i]! << (8 * (i - full));
    this.word(tail); this.word(b.length);
  }
  digest(): string {
    let h0 = (this.h0 ^ this.n) >>> 0, h1 = (this.h1 ^ this.n) >>> 0, h2 = (this.h2 ^ this.n) >>> 0, h3 = (this.h3 ^ this.n) >>> 0;
    h0 = (h0 + h1 + h2 + h3) >>> 0; h1 = (h1 + h0) >>> 0; h2 = (h2 + h0) >>> 0; h3 = (h3 + h0) >>> 0;
    h0 = fmix(h0); h1 = fmix(h1); h2 = fmix(h2); h3 = fmix(h3);
    h0 = (h0 + h1 + h2 + h3) >>> 0; h1 = (h1 + h0) >>> 0; h2 = (h2 + h0) >>> 0; h3 = (h3 + h0) >>> 0;
    return [h0, h1, h2, h3].map((x) => x.toString(16).padStart(8, '0')).join('');
  }
}

// ───────────── (C) incremental hashing over the existing object form ─────────────

const TAG_STROKES = 0x53, TAG_IMAGE = 0x49, STROKE = 0x7374726b;

/** Digest of one page in the object form, or null when it carries nothing comparable (same rule as Agent 1). */
export function digestObjects(page: PageLike): string | null {
  if (page.strokes !== undefined) {
    const h = new Hash128();
    h.word(TAG_STROKES); h.word(page.strokes.length);
    for (const s of page.strokes) {
      h.word(STROKE); h.word(s.points.length);
      for (const p of s.points) { h.num(p.x); h.num(p.y); if (p.pressure == null) h.word(0); else { h.word(1); h.num(p.pressure); } }
    }
    return h.digest();
  }
  if (page.image !== undefined && page.image.length > 0) { const h = new Hash128(); h.word(TAG_IMAGE); h.bytes(page.image); return h.digest(); }
  return null;
}

// ───────────── (D) compact points: one typed array per page ─────────────

export interface PackedPage {
  readonly pageIndex: number;
  /** x, y, pressure triples; whether a point HAS a pressure is kept separately in `hasPressure`. */
  readonly coords: Float32Array | Float64Array;
  readonly hasPressure: Uint8Array;       // 1 bit per point, packed
  readonly strokeStarts: Uint32Array;     // point index where each stroke starts; length = strokes + 1
}

/** Packs a page. Uses Float32 only when EVERY value round-trips exactly through float32 (no precision is lost). */
export function packPage(page: PageLike): PackedPage | null {
  if (page.strokes === undefined) return null;
  let n = 0; for (const s of page.strokes) n += s.points.length;
  let f32ok = true;
  for (const s of page.strokes) { for (const p of s.points) { if (Math.fround(p.x) !== p.x || Math.fround(p.y) !== p.y || (p.pressure != null && Math.fround(p.pressure) !== p.pressure)) { f32ok = false; break; } } if (!f32ok) break; }
  const coords = f32ok ? new Float32Array(n * 3) : new Float64Array(n * 3);
  const hasPressure = new Uint8Array((n + 7) >> 3);
  const strokeStarts = new Uint32Array(page.strokes.length + 1);
  let i = 0;
  page.strokes.forEach((s, k) => {
    strokeStarts[k] = i;
    for (const p of s.points) { coords[i * 3] = p.x; coords[i * 3 + 1] = p.y; if (p.pressure != null) { coords[i * 3 + 2] = p.pressure; hasPressure[i >> 3]! |= 1 << (i & 7); } i++; }
  });
  strokeStarts[page.strokes.length] = i;
  return { pageIndex: page.pageIndex, coords, hasPressure, strokeStarts };
}

export function packedBytes(p: PackedPage): number { return p.coords.byteLength + p.hasPressure.byteLength + p.strokeStarts.byteLength; }

/** Digest of a packed page; identical to digestObjects() of the page it was packed from. */
export function digestPacked(p: PackedPage): string {
  const h = new Hash128();
  const strokes = p.strokeStarts.length - 1;
  h.word(TAG_STROKES); h.word(strokes);
  for (let k = 0; k < strokes; k++) {
    const a = p.strokeStarts[k]!, b = p.strokeStarts[k + 1]!;
    h.word(STROKE); h.word(b - a);
    for (let i = a; i < b; i++) {
      h.num(p.coords[i * 3]!); h.num(p.coords[i * 3 + 1]!);
      if ((p.hasPressure[i >> 3]! & (1 << (i & 7))) === 0) h.word(0); else { h.word(1); h.num(p.coords[i * 3 + 2]!); }
    }
  }
  return h.digest();
}

// ───────────── diff over digests (same rule as Agent 1's diffPages) ─────────────

/** Previous state = digest per page index (null = uncomparable). Only this is kept between polls: 32 B per page + key. */
export type DigestIndex = ReadonlyMap<number, string | null>;

export function diffDigests(previous: DigestIndex | null, current: Iterable<{ pageIndex: number; digest: string | null }>): number[] {
  const changed: number[] = [];
  for (const c of current) {
    if (!Number.isSafeInteger(c.pageIndex) || c.pageIndex < 0) throw new TypeError('invalid page index');
    const was = previous?.get(c.pageIndex);
    if (previous === null || was === undefined || was === null || c.digest === null || was !== c.digest) changed.push(c.pageIndex);
  }
  return [...new Set(changed)].sort((a, b) => a - b);
}

/** (E) Bounded streaming: pages arrive one at a time (e.g. parsed from one page file), are digested and dropped. */
export function* streamDigests(source: Iterable<() => PageLike>): Generator<{ pageIndex: number; digest: string | null }> {
  for (const load of source) { const p = load(); yield { pageIndex: p.pageIndex, digest: digestObjects(p) }; }
}

/**
 * (F) Metadata-first: a per-page marker (e.g. page-file size + modification marker) lets unchanged pages be skipped
 * WITHOUT loading them. A missing marker on either side means UNKNOWN → load and digest (never "unchanged").
 * Equal markers are trusted only together with an equal previous digest that exists (no digest → check).
 */
export interface PageMeta { readonly pageIndex: number; readonly marker: string | null; readonly load: () => PageLike }
export function diffMetadataFirst(previous: ReadonlyMap<number, { marker: string | null; digest: string | null }> | null, current: readonly PageMeta[]): { changed: number[]; loaded: number; next: Map<number, { marker: string | null; digest: string | null }> } {
  const next = new Map<number, { marker: string | null; digest: string | null }>();
  const changed: number[] = [];
  let loaded = 0;
  for (const m of current) {
    const was = previous?.get(m.pageIndex);
    if (was !== undefined && m.marker !== null && was.marker !== null && m.marker === was.marker && was.digest !== null) { next.set(m.pageIndex, was); continue; }
    loaded++;
    const d = digestObjects(m.load());
    next.set(m.pageIndex, { marker: m.marker, digest: d });
    if (was === undefined || was.digest === null || d === null || was.digest !== d) changed.push(m.pageIndex);
  }
  return { changed: changed.sort((a, b) => a - b), loaded, next };
}

// ───────────── reference of the string form (for equivalence tests without Agent 1's checkout) ─────────────

/** Same output format as Agent 1's pageFingerprint for stroke pages (used only as an independent test oracle). */
export function stringFingerprintReference(page: PageLike): string | null {
  if (page.strokes !== undefined) return 's:' + page.strokes.map((s) => s.points.map((p) => `${p.x},${p.y},${p.pressure ?? ''}`).join(';')).join('|');
  return null;
}
