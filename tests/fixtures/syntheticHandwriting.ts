// E3a synthetic handwriting fixtures (SYNTHETIC ONLY; no real notebook data).
//
// Builds PDFs modelled on the STRUCTURE observed in E2 (PDF 1.7, a 445 x 594 pt
// page, Flate content split over a Contents array, one "q RG rg ... f* Q"
// group per stroke, strokes drawn as straight-segment outline polygons, an
// unreferenced 100 x 100 page object). The exact tablet coordinate transform
// was not verified; the default here uses a scale + y-flip CTM so the
// extractor's transform handling is exercised.
//
// Every stroke has a known centre-line, width, glyph, word, line and region
// (ground truth). Glyph shapes are simple single-stroke polylines; they are
// NOT a model of anyone's handwriting.

import zlib from 'node:zlib';

export type Pt = readonly [number, number];

// ---- glyphs: unit em, y DOWN, ascender top 0, x-height top 0.35, baseline 0.8
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 16): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return out;
}
interface GlyphDef { readonly w: number; readonly strokes: readonly (readonly Pt[])[]; readonly closed?: readonly boolean[]; readonly dots?: readonly Pt[] }
const X = 0.35, B = 0.8, M = (X + B) / 2;
export const GLYPHS: Readonly<Record<string, GlyphDef>> = {
  o: { w: 0.5, strokes: [arc(0.25, M, 0.2, 0.22, 0, 360, 24).slice(0, -1)], closed: [true] },
  c: { w: 0.45, strokes: [arc(0.25, M, 0.2, 0.22, -40, -320, 16).reverse()] },
  e: { w: 0.5, strokes: [[[0.05, M], [0.45, M]], arc(0.25, M, 0.2, 0.22, -2, -310, 16)] },
  l: { w: 0.2, strokes: [[[0.1, 0], [0.1, B]]] },
  i: { w: 0.2, strokes: [[[0.1, X], [0.1, B]]], dots: [[0.1, 0.18]] },
  t: { w: 0.4, strokes: [[[0.18, 0.1], [0.18, B]], [[0.02, X], [0.36, X]]] },
  x: { w: 0.45, strokes: [[[0.03, X], [0.42, B]], [[0.42, X], [0.03, B]]] },
  v: { w: 0.45, strokes: [[[0.02, X], [0.22, B], [0.43, X]]] },
  w: { w: 0.65, strokes: [[[0.02, X], [0.17, B], [0.32, 0.5], [0.47, B], [0.62, X]]] },
  z: { w: 0.42, strokes: [[[0.03, X], [0.39, X], [0.03, B], [0.39, B]]] },
  n: { w: 0.45, strokes: [[[0.05, X], [0.05, B]], [[0.05, 0.5], ...arc(0.22, 0.52, 0.17, 0.15, 180, 360, 10), [0.39, B]]] },
  u: { w: 0.45, strokes: [[[0.05, X], ...arc(0.22, 0.63, 0.17, 0.17, 180, 0, 10), [0.39, X]], [[0.39, X], [0.39, B]]] },
  a: { w: 0.5, strokes: [arc(0.22, M, 0.18, 0.21, -30, -330, 16), [[0.4, X], [0.4, B]]] },
  s: { w: 0.4, strokes: [[...arc(0.2, 0.46, 0.15, 0.11, -20, -270, 10), ...arc(0.2, 0.68, 0.15, 0.11, -90, 160, 10)]] },
  r: { w: 0.35, strokes: [[[0.05, X], [0.05, B]], [[0.05, 0.52], ...arc(0.2, 0.5, 0.15, 0.12, 180, 330, 6)]] },
  '0': { w: 0.5, strokes: [arc(0.25, 0.42, 0.2, 0.38, 0, 360, 28).slice(0, -1)], closed: [true] },
  '1': { w: 0.3, strokes: [[[0.05, 0.15], [0.18, 0.04], [0.18, B]]] },
  '2': { w: 0.45, strokes: [[...arc(0.22, 0.25, 0.18, 0.2, 200, 380, 10), [0.03, B], [0.42, B]]] },
  '3': { w: 0.45, strokes: [[...arc(0.2, 0.25, 0.18, 0.18, 210, 450, 10), ...arc(0.2, 0.6, 0.2, 0.2, 270, 500, 10)]] },
  '4': { w: 0.45, strokes: [[[0.3, 0.04], [0.02, 0.55], [0.42, 0.55]], [[0.3, 0.3], [0.3, B]]] },
  '5': { w: 0.45, strokes: [[[0.4, 0.04], [0.08, 0.04], [0.05, 0.38], ...arc(0.22, 0.58, 0.2, 0.2, 230, 480, 10)]] },
  '7': { w: 0.42, strokes: [[[0.02, 0.04], [0.4, 0.04], [0.15, B]]] },
  '+': { w: 0.5, strokes: [[[0.05, M], [0.45, M]], [[0.25, M - 0.2], [0.25, M + 0.2]]] },
  '-': { w: 0.45, strokes: [[[0.05, M], [0.4, M]]] },
  '=': { w: 0.5, strokes: [[[0.05, M - 0.08], [0.45, M - 0.08]], [[0.05, M + 0.08], [0.45, M + 0.08]]] },
  '(': { w: 0.25, strokes: [arc(0.3, 0.45, 0.22, 0.5, 220, 140, 10).reverse()] },
  ')': { w: 0.25, strokes: [arc(-0.05, 0.45, 0.22, 0.5, -40, 40, 10)] },
  '/': { w: 0.35, strokes: [[[0.3, 0.02], [0.03, B]]] },
};

/**
 * E3b additions (the E3a set above stays frozen: E3a tests write all of it).
 * Rest of the lowercase alphabet, 6 8 9, the capitals of ANSWER, and ? < >.
 * No single stroke crosses or overlaps itself (each stroke is one even-odd
 * fill, so self-overlap would punch a hole); 8 and 9 use closed loops, and 6 is
 * one open stroke whose bowl stops short of its stem.
 * Descenders reach about 1.1 em.
 */
export const EXTRA_GLYPHS: Readonly<Record<string, GlyphDef>> = {
  b: { w: 0.5, strokes: [[[0.07, 0], [0.07, B]], arc(0.26, M, 0.19, 0.21, 180, 500, 16)] },
  d: { w: 0.5, strokes: [arc(0.22, M, 0.18, 0.21, -30, -330, 16), [[0.4, 0], [0.4, B]]] },
  f: { w: 0.38, strokes: [[...arc(0.28, 0.13, 0.1, 0.1, -10, -180, 6), [0.18, B]], [[0.04, X], [0.34, X]]] },
  g: { w: 0.5, strokes: [arc(0.22, M, 0.18, 0.21, -30, -330, 16), [[0.4, X], [0.4, 1.0], ...arc(0.23, 1.0, 0.17, 0.1, 0, 160, 6).slice(1)]] },
  h: { w: 0.45, strokes: [[[0.05, 0], [0.05, B]], [[0.05, 0.5], ...arc(0.22, 0.52, 0.17, 0.15, 180, 360, 10), [0.39, B]]] },
  j: { w: 0.25, strokes: [[[0.17, X], [0.17, 1.0], ...arc(0.05, 1.0, 0.12, 0.1, 0, 160, 5).slice(1)]], dots: [[0.17, 0.18]] },
  k: { w: 0.42, strokes: [[[0.05, 0], [0.05, B]], [[0.38, X], [0.06, 0.6], [0.4, B]]] },
  m: { w: 0.68, strokes: [[[0.05, X], [0.05, B]], [[0.05, 0.5], ...arc(0.185, 0.52, 0.135, 0.15, 180, 360, 8), [0.32, B]], [[0.32, 0.5], ...arc(0.455, 0.52, 0.135, 0.15, 180, 360, 8), [0.59, B]]] },
  p: { w: 0.5, strokes: [[[0.07, X], [0.07, 1.1]], arc(0.26, M, 0.19, 0.21, 180, 500, 16)] },
  q: { w: 0.5, strokes: [arc(0.22, M, 0.18, 0.21, -30, -330, 16), [[0.4, X], [0.4, 1.1]]] },
  y: { w: 0.45, strokes: [[[0.03, X], [0.22, 0.78]], [[0.42, X], [0.06, 1.12]]] },
  '6': { w: 0.45, strokes: [[...arc(0.42, 0.6, 0.36, 0.56, -100, -180, 10), ...arc(0.24, 0.6, 0.18, 0.2, 180, -80, 18).slice(1)]] },
  '8': { w: 0.45, strokes: [arc(0.22, 0.22, 0.15, 0.18, -90, -450, 20).slice(0, -1), arc(0.22, 0.6, 0.19, 0.2, -90, 270, 22).slice(0, -1)], closed: [true, true] },
  '9': { w: 0.45, strokes: [arc(0.22, 0.27, 0.18, 0.2, 0, -360, 22).slice(0, -1), [[0.4, 0.29], [0.38, B]]], closed: [true, false] },
  A: { w: 0.5, strokes: [[[0.03, B], [0.25, 0.02], [0.47, B]], [[0.12, 0.52], [0.38, 0.52]]] },
  E: { w: 0.45, strokes: [[[0.4, 0.02], [0.05, 0.02], [0.05, B], [0.4, B]], [[0.05, 0.41], [0.33, 0.41]]] },
  N: { w: 0.47, strokes: [[[0.05, B], [0.05, 0.02], [0.42, B], [0.42, 0.02]]] },
  R: { w: 0.47, strokes: [[[0.05, 0.02], [0.05, B]], [[0.05, 0.02], [0.24, 0.02], ...arc(0.24, 0.22, 0.17, 0.2, -90, 90, 8).slice(1), [0.05, 0.42]], [[0.2, 0.42], [0.42, B]]] },
  S: { w: 0.45, strokes: [[...arc(0.22, 0.21, 0.18, 0.19, -20, -270, 10), ...arc(0.22, 0.6, 0.2, 0.2, -90, 160, 10)]] },
  W: { w: 0.62, strokes: [[[0.02, 0.02], [0.15, B], [0.3, 0.3], [0.45, B], [0.58, 0.02]]] },
  '?': { w: 0.4, strokes: [[...arc(0.2, 0.2, 0.16, 0.16, 200, 400, 10), [0.2, 0.42], [0.2, 0.58]]], dots: [[0.2, 0.76]] },
  '<': { w: 0.45, strokes: [[[0.4, 0.38], [0.05, M], [0.4, 0.77]]] },
  '>': { w: 0.45, strokes: [[[0.05, 0.38], [0.4, M], [0.05, 0.77]]] },
};
const ALL_GLYPHS: Readonly<Record<string, GlyphDef>> = { ...GLYPHS, ...EXTRA_GLYPHS };

/**
 * Opt-in E3b revisions (PageBuilder option): the E3a parentheses are almost straight
 * (about 8% curvature) and are read as I or 1; these curve about 17%. Kept out of
 * the default table so E3a tests are unchanged.
 */
export const E3B_REVISED_GLYPHS: Readonly<Record<string, GlyphDef>> = {
  '(': { w: 0.3, strokes: [arc(0.3, 0.42, 0.25, 0.42, 240, 120, 12)] },
  ')': { w: 0.3, strokes: [arc(0.0, 0.42, 0.25, 0.42, -60, 60, 12)] },
};

// ---- ground truth
export type Role = 'base' | 'superscript' | 'subscript' | 'numerator' | 'denominator' | 'fraction-bar' | 'strike' | 'diagram' | 'graph';
export interface TruthStroke {
  readonly id: number;
  /** Centre-line in page space (points, top-left origin, y down). One point for a dot. */
  readonly centreline: readonly Pt[];
  readonly width: number;
  readonly closed: boolean;
  readonly kind: 'stroke' | 'dot';
  readonly char: string | null;
  readonly role: Role;
  readonly glyph: number;
  readonly word: number;
  readonly line: number;
  readonly region: number;
}
export interface PageTruth {
  readonly strokes: TruthStroke[];
  readonly regions: { id: number; kind: 'text' | 'math' | 'diagram' | 'graph'; column: number }[];
}

export interface WriterOptions { readonly width?: number; readonly slant?: number; readonly seed?: number; readonly jitter?: number }

/** Deterministic pseudo-random generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class PageBuilder {
  readonly truth: PageTruth = { strokes: [], regions: [] };
  #glyph = 0;
  #word = 0;
  #line = 0;
  readonly width: number;
  readonly height: number;
  readonly #glyphs: Readonly<Record<string, GlyphDef>>;
  constructor(width = 445, height = 594, glyphOverrides: Readonly<Record<string, GlyphDef>> = {}) {
    this.width = width;
    this.height = height;
    this.#glyphs = { ...ALL_GLYPHS, ...glyphOverrides };
  }
  region(kind: PageTruth['regions'][number]['kind'], column = 0): number {
    const id = this.truth.regions.length;
    this.truth.regions.push({ id, kind, column });
    return id;
  }
  newLine(): number {
    return ++this.#line;
  }
  /** Writes text; spaces start new words. Returns the advance end x. */
  text(s: string, x: number, baseline: number, size: number, region: number, opts: WriterOptions & { role?: Role; line?: number } = {}): number {
    const r = rng(opts.seed ?? 1);
    const width = opts.width ?? size * 0.07;
    const slant = opts.slant ?? 0;
    const jitter = opts.jitter ?? 0;
    const line = opts.line ?? this.#line;
    let pen = x;
    let inWord = false;
    for (const ch of s) {
      if (ch === ' ') { pen += size * 0.45; inWord = false; continue; }
      const g = this.#glyphs[ch];
      if (g === undefined) throw new Error(`no synthetic glyph for ${ch}`);
      if (!inWord) { this.#word++; inWord = true; }
      const glyph = this.#glyph++;
      const map = (p: Pt): Pt => {
        const gy = (p[1] - B) * size; // relative to baseline
        return [pen + p[0] * size - gy * slant + (r() - 0.5) * jitter, baseline + gy + (r() - 0.5) * jitter];
      };
      g.strokes.forEach((st, k) => this.add(st.map(map), width, g.closed?.[k] ?? false, ch, opts.role ?? 'base', glyph, this.#word, line, region));
      for (const d of g.dots ?? []) this.add([map(d)], width, false, ch, opts.role ?? 'base', glyph, this.#word, line, region, 'dot');
      pen += (g.w + 0.12) * size;
    }
    return pen;
  }
  add(centreline: readonly Pt[], width: number, closed: boolean, char: string | null, role: Role, glyph: number, word: number, line: number, region: number, kind: 'stroke' | 'dot' = 'stroke'): TruthStroke {
    const s: TruthStroke = { id: this.truth.strokes.length, centreline, width, closed, kind, char, role, glyph, word, line, region };
    this.truth.strokes.push(s);
    return s;
  }
  /** A free stroke (strike-through, fraction bar, diagram line) that belongs to no glyph. */
  free(centreline: readonly Pt[], width: number, role: Role, region: number, line = -1, closed = false): TruthStroke {
    return this.add(centreline, width, closed, null, role, -1, -1, line, region);
  }
}

// ---- outlines: what the tablet draws (filled polygons around each stroke)
export function outlineRings(s: TruthStroke, capSteps = 6): Float64Array[] {
  const h = s.width / 2;
  if (s.kind === 'dot' || s.centreline.length === 1) {
    const [cx, cy] = s.centreline[0]!;
    const ring: number[] = [];
    for (let i = 0; i < 16; i++) { const a = (i / 16) * 2 * Math.PI; ring.push(cx + h * 1.3 * Math.cos(a), cy + h * 1.3 * Math.sin(a)); }
    return [Float64Array.from(ring)];
  }
  const pts = dedupe(s.centreline);
  const n = pts.length;
  const normalAt = (i: number): Pt => {
    const seg = (a: Pt, b: Pt): Pt => { const dx = b[0] - a[0], dy = b[1] - a[1]; const L = Math.hypot(dx, dy) || 1; return [-dy / L, dx / L]; };
    const prev = s.closed ? pts[(i - 1 + n) % n]! : pts[Math.max(0, i - 1)]!;
    const next = s.closed ? pts[(i + 1) % n]! : pts[Math.min(n - 1, i + 1)]!;
    const n1 = i === 0 && !s.closed ? seg(pts[0]!, pts[1]!) : seg(prev, pts[i]!);
    const n2 = i === n - 1 && !s.closed ? seg(pts[n - 2]!, pts[n - 1]!) : seg(pts[i]!, next);
    let mx = n1[0] + n2[0], my = n1[1] + n2[1];
    const L = Math.hypot(mx, my);
    if (L < 1e-9) return n1;
    mx /= L; my /= L;
    const cos = mx * n1[0] + my * n1[1];
    const k = Math.min(2, 1 / Math.max(0.5, cos));
    return [mx * k, my * k];
  };
  const left: number[] = [], right: number[] = [];
  for (let i = 0; i < n; i++) { const [nx, ny] = normalAt(i); left.push(pts[i]![0] + nx * h, pts[i]![1] + ny * h); right.push(pts[i]![0] - nx * h, pts[i]![1] - ny * h); }
  if (s.closed) {
    return [Float64Array.from(left), Float64Array.from(right)];
  }
  const cap = (p: Pt, dir: Pt): number[] => {
    const out: number[] = [];
    const a0 = Math.atan2(dir[1], dir[0]);
    // from the left side (a0 + 90 deg) round the tip (a0) to the right side (a0 - 90 deg)
    for (let k = 1; k < capSteps; k++) { const a = a0 + Math.PI / 2 - (Math.PI * k) / capSteps; out.push(p[0] + h * Math.cos(a), p[1] + h * Math.sin(a)); }
    return out;
  };
  const end = pts[n - 1]!, pre = pts[n - 2]!;
  const start = pts[0]!, post = pts[1]!;
  const dirEnd: Pt = norm([end[0] - pre[0], end[1] - pre[1]]);
  const dirStart: Pt = norm([start[0] - post[0], start[1] - post[1]]);
  const ring: number[] = [...left];
  // end cap: from left side to right side around the end point
  ring.push(...cap(end, dirEnd));
  for (let i = n - 1; i >= 0; i--) ring.push(right[2 * i]!, right[2 * i + 1]!);
  ring.push(...cap(start, dirStart));
  return [Float64Array.from(ring)];
}
function norm(v: Pt): Pt { const L = Math.hypot(v[0], v[1]) || 1; return [v[0] / L, v[1] / L]; }
function dedupe(p: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const q of p) { const last = out[out.length - 1]; if (last === undefined || Math.hypot(q[0] - last[0], q[1] - last[1]) > 1e-6) out.push(q); }
  if (out.length === 1) out.push([out[0]![0] + 1e-3, out[0]![1]]);
  return out;
}

// ---- PDF assembly
export interface RawObj { readonly num: number; readonly body: string; readonly stream?: Uint8Array; readonly rawDict?: boolean }

/** Assembles objects into a PDF with a correct xref table. `trailer` is the dictionary text. */
export function assemblePdf(objects: readonly RawObj[], trailer: string, header = '%PDF-1.7\n%\xe2\xe3\xcf\xd3\n'): Buffer {
  const parts: Buffer[] = [Buffer.from(header, 'latin1')];
  let off = parts[0]!.length;
  const offsets = new Map<number, number>();
  for (const o of objects) {
    offsets.set(o.num, off);
    let chunk: Buffer;
    if (o.stream !== undefined) {
      const dict = o.rawDict ? o.body : o.body.replace(/>>\s*$/, `/Length ${o.stream.length}>>`);
      chunk = Buffer.concat([Buffer.from(`${o.num} 0 obj\n${dict}\nstream\n`, 'latin1'), Buffer.from(o.stream), Buffer.from('\nendstream\nendobj\n', 'latin1')]);
    } else chunk = Buffer.from(`${o.num} 0 obj\n${o.body}\nendobj\n`, 'latin1');
    parts.push(chunk);
    off += chunk.length;
  }
  const max = Math.max(0, ...objects.map((o) => o.num));
  let xref = `xref\n0 ${max + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= max; i++) {
    const o = offsets.get(i);
    xref += o === undefined ? '0000000000 65535 f \n' : `${String(o).padStart(10, '0')} 00000 n \n`;
  }
  parts.push(Buffer.from(`${xref}trailer\n${trailer}\nstartxref\n${off}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(parts);
}

export interface PdfPageSpec {
  readonly builder: PageBuilder;
  /** Strokes per fill group (tablet PDFs put several subpaths in one fill). */
  readonly strokesPerFill?: number;
  readonly rotate?: number;
  /** Extra content appended to the body (to inject unsupported operators). */
  readonly extraContent?: string;
  /** Use cubic curves ("c") for ring edges instead of straight segments. */
  readonly colour?: readonly [number, number, number];
}
export interface PdfOptions {
  readonly orphanPage?: boolean;
  readonly compress?: boolean;
  /** CTM scale (default 0.31696: tablet-like pixel space, y flipped). 0 = identity, page-space content. */
  readonly scale?: number;
  readonly nestedTree?: boolean;
}

const f = (n: number) => (Math.round(n * 1000) / 1000).toString();

/** Builds a PDF with the observed structure. Returns the PDF and the ground truth per page. */
export function buildHandwritingPdf(pages: readonly PdfPageSpec[], opts: PdfOptions = {}): { pdf: Buffer; truth: PageTruth[] } {
  const scale = Number(f(opts.scale ?? 0.31696));
  const compress = opts.compress ?? true;
  const objs: RawObj[] = [];
  const enc = (s: string) => (compress ? zlib.deflateSync(Buffer.from(s, 'latin1')) : Buffer.from(s, 'latin1'));
  const filter = compress ? '/Filter/FlateDecode' : '';
  let next = 1;
  const catalog = next++, rootPages = next++, info = next++;
  const orphan = opts.orphanPage === false ? 0 : next++;
  const pageNums: number[] = [];
  for (const spec of pages) {
    const pageNum = next++, contents = next++, pre = next++, body = next++, post = next++, gsObj = next++;
    pageNums.push(pageNum);
    const W = spec.builder.width, H = spec.builder.height;
    const toUser = (x: number, y: number): [number, number] => (scale === 0 ? [x, H - y] : [x / scale, y / scale]);
    const prefix = scale === 0 ? 'q /FXE1 gs /CSp cs /CSp CS q q q' : `q /FXE1 gs /CSp cs /CSp CS ${f(scale)} 0 0 ${f(-scale)} 0 ${f(H)} cm q q q`;
    // NB: with a rounded scale, page space differs slightly from W/scale; ground truth uses the exact scale written.
    let content = '';
    const strokes = spec.builder.truth.strokes;
    const per = Math.max(1, spec.strokesPerFill ?? 1);
    const [cr, cg, cb] = spec.colour ?? [0, 0, 0];
    for (let i = 0; i < strokes.length; i += per) {
      content += `q ${f(cr)} ${f(cg)} ${f(cb)} RG ${f(cr)} ${f(cg)} ${f(cb)} rg 1 w 1 J 1 j\n`;
      for (const s of strokes.slice(i, i + per)) {
        for (const ring of outlineRings(s)) {
          for (let k = 0; k < ring.length; k += 2) {
            const [ux, uy] = toUser(ring[k]!, ring[k + 1]!);
            content += `${f(ux)} ${f(uy)} ${k === 0 ? 'm' : 'l'}\n`;
          }
          content += 'h\n';
        }
      }
      content += 'f*\nQ\n';
    }
    content += spec.extraContent ?? '';
    objs.push({ num: pageNum, body: `<</Type/Page/Parent ${rootPages} 0 R/MediaBox[ 0 0 ${W} ${H}]/TrimBox[ 0 0 ${W} ${H}]/Contents ${contents} 0 R/Resources<</ColorSpace<</CSp/DeviceRGB/CSpg/DeviceGray>>/ExtGState<</FXE1 ${gsObj} 0 R>>/Font<<>>/XObject<<>>>>/Rotate ${spec.rotate ?? 0}>>` });
    objs.push({ num: contents, body: `[ ${pre} 0 R ${body} 0 R ${post} 0 R]` });
    objs.push({ num: pre, body: `<<${filter}>>`, stream: enc(prefix) });
    objs.push({ num: body, body: `<<${filter}>>`, stream: enc(content) });
    objs.push({ num: post, body: `<<${filter}>>`, stream: enc('Q Q Q Q') });
    objs.push({ num: gsObj, body: '<</BM/Normal/CA 1/ca 1>>' });
  }
  objs.push({ num: catalog, body: `<</Pages ${rootPages} 0 R /Type/Catalog>>` });
  objs.push({ num: info, body: '<</Creator(synthetic)/Producer(synthetic fixture)>>' });
  if (orphan) objs.push({ num: orphan, body: `<</MediaBox[ 0 0 100 100]/Parent ${rootPages} 0 R /Resources<<>>/Rotate 0/Type/Page>>` });
  if (opts.nestedTree && pageNums.length > 1) {
    const mid = next++;
    const [first, ...rest] = pageNums;
    objs.push({ num: rootPages, body: `<</Count ${pageNums.length}/Kids[ ${first} 0 R ${mid} 0 R ]/Type/Pages>>` });
    objs.push({ num: mid, body: `<</Count ${rest.length}/Kids[ ${rest.map((n) => `${n} 0 R`).join(' ')} ]/Parent ${rootPages} 0 R/Type/Pages>>` });
    for (const o of objs) if (rest.includes(o.num)) (o as { body: string }).body = o.body.replace(`/Parent ${rootPages} 0 R`, `/Parent ${mid} 0 R`);
  } else {
    objs.push({ num: rootPages, body: `<</Count ${pageNums.length}/Kids[ ${pageNums.map((n) => `${n} 0 R`).join(' ')} ]/Type/Pages>>` });
  }
  objs.sort((a, b) => a.num - b.num);
  return { pdf: assemblePdf(objs, `<</Info ${info} 0 R /Root ${catalog} 0 R /Size ${next}>>`), truth: pages.map((p) => p.builder.truth) };
}

/** Scale factor written into the CTM (page units per content unit), for exact ground-truth comparison. */
export const WRITTEN_SCALE = Number(f(0.31696));
