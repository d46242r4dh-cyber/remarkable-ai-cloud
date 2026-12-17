// Agent 8 (R8.3 Part I): bounded, dependency-free PDF STRUCTURE inspector for export-format preparation.
//
// SYNTHETIC USE ONLY in this repository: tests build PDFs in memory (syntheticPdf.ts); no PDF is committed and no
// real export is read. Purpose: let Agent 1, after an authorized E2, report SANITIZED structural observations (page
// count, page classes, dimensions, rotation, operator COUNTS, problem codes) without sharing any content, so Agent 8
// can choose a recognition route without assuming the actual export format.
//
// It never renders, executes or decodes images. It inflates FlateDecode content streams only, with a hard output cap
// (node:zlib is a Node built-in, not a dependency). Every loop is bounded. Malformed input yields problem codes, never
// an exception, except for inputs above the byte cap, which are refused.

import { inflateSync } from 'node:zlib';

export const LIMITS = Object.freeze({ maxBytes: 50 * 1024 * 1024, maxObjects: 20_000, maxPages: 2_000, maxTreeDepth: 32, maxStreamOut: 16 * 1024 * 1024, maxOpsPerPage: 2_000_000 });

export type PageClass = 'vector-only' | 'raster-only' | 'text-only' | 'mixed' | 'empty' | 'unreadable';
export type Problem =
  | 'not-a-pdf' | 'too-large' | 'no-catalog' | 'no-page-tree' | 'page-tree-cycle' | 'page-tree-too-deep' | 'too-many-pages'
  | 'missing-object' | 'count-mismatch' | 'missing-mediabox' | 'invalid-mediabox' | 'invalid-rotate' | 'missing-contents'
  | 'unsupported-filter' | 'inflate-failed' | 'stream-truncated' | 'too-many-objects' | 'ops-truncated' | 'encrypted';

export interface PageObservation {
  readonly index: number;
  readonly pageClass: PageClass;
  /** MediaBox width and height in PDF points (rounded to 0.1), after CropBox is ignored. */
  readonly size: readonly [number, number] | null;
  /** Normalised /Rotate: 0, 90, 180 or 270; null if invalid. */
  readonly rotate: number | null;
  readonly ops: { readonly text: number; readonly path: number; readonly paint: number; readonly image: number; readonly inlineImage: number };
  /** R8.4: path-construction and painting detail (counts only), to compare with the E2 structural profile. */
  readonly shape: PathShape;
  readonly problems: readonly Problem[];
}

export interface PathShape {
  readonly subpaths: number;      // m
  readonly lineSegments: number;  // l
  readonly curves: number;        // c, v, y
  readonly rects: number;         // re
  readonly fills: number;         // f, F
  readonly evenOddFills: number;  // f*
  readonly strokes: number;       // S, s
  readonly fillStrokes: number;   // B, B*, b, b*
}

/** Sanitized: counts, sizes and fixed codes only. No strings taken from the document. */
export interface PdfObservation {
  readonly version: string | null;
  readonly bytes: number;
  readonly pageCount: number;
  readonly declaredCount: number | null;
  readonly pages: readonly PageObservation[];
  readonly classes: Readonly<Record<PageClass, number>>;
  /** R8.4: objects typed /Page that are NOT reachable from /Root -> /Pages -> /Kids (E2 had one). Never counted as pages. */
  readonly orphanPageObjects: number;
  /** R8.4: objects typed /Font and image XObjects anywhere in the file (counts only). */
  readonly fontObjects: number;
  readonly imageObjects: number;
  readonly problems: readonly Problem[];
}

// ---------- minimal object parser ----------
type V = number | boolean | null | { n: string } | { r: [number, number] } | { s: true } | V[] | { d: Map<string, V> };
const isName = (v: V | undefined): v is { n: string } => typeof v === 'object' && v !== null && 'n' in v;
const isRef = (v: V | undefined): v is { r: [number, number] } => typeof v === 'object' && v !== null && 'r' in v;
const isDict = (v: V | undefined): v is { d: Map<string, V> } => typeof v === 'object' && v !== null && 'd' in v;

class P {
  i = 0;
  readonly s: string;
  constructor(s: string) { this.s = s; }
  ws(): void {
    for (;;) {
      while (this.i < this.s.length && /[\s\0]/.test(this.s[this.i]!)) this.i++;
      if (this.s[this.i] === '%') { while (this.i < this.s.length && this.s[this.i] !== '\n' && this.s[this.i] !== '\r') this.i++; continue; }
      return;
    }
  }
  value(depth = 0): V {
    if (depth > 64) throw new Error('nesting');
    this.ws();
    const c = this.s[this.i];
    if (c === undefined) throw new Error('eof');
    if (c === '<' && this.s[this.i + 1] === '<') {
      this.i += 2;
      const d = new Map<string, V>();
      for (let n = 0; n < 10_000; n++) {
        this.ws();
        if (this.s.startsWith('>>', this.i)) { this.i += 2; return { d }; }
        const k = this.value(depth + 1);
        if (!isName(k)) throw new Error('key');
        d.set(k.n, this.value(depth + 1));
      }
      throw new Error('dict too large');
    }
    if (c === '[') {
      this.i++;
      const a: V[] = [];
      for (let n = 0; n < 100_000; n++) { this.ws(); if (this.s[this.i] === ']') { this.i++; return a; } a.push(this.value(depth + 1)); }
      throw new Error('array too large');
    }
    if (c === '/') { this.i++; const m = /^[^\s/<>[\]()%{}]*/.exec(this.s.slice(this.i, this.i + 256))![0]; this.i += m.length; return { n: m }; }
    if (c === '(') {
      let lvl = 0;
      for (; this.i < this.s.length; this.i++) {
        const ch = this.s[this.i];
        if (ch === '\\') { this.i++; continue; }
        if (ch === '(') lvl++;
        else if (ch === ')') { lvl--; if (lvl === 0) { this.i++; return { s: true }; } }
      }
      throw new Error('string');
    }
    if (c === '<') { const j = this.s.indexOf('>', this.i); if (j < 0) throw new Error('hex'); this.i = j + 1; return { s: true }; }
    const num = /^[+-]?(?:\d+\.?\d*|\.\d+)/.exec(this.s.slice(this.i, this.i + 32));
    if (num) {
      this.i += num[0].length;
      const save = this.i;
      const ref = /^\s+(\d+)\s+R(?![A-Za-z])/.exec(this.s.slice(this.i, this.i + 32));
      if (ref && /^\d+$/.test(num[0])) { this.i += ref[0].length; return { r: [Number(num[0]), Number(ref[1])] }; }
      this.i = save;
      return Number(num[0]);
    }
    const kw = /^[A-Za-z]+/.exec(this.s.slice(this.i, this.i + 16));
    if (kw) { this.i += kw[0].length; return kw[0] === 'true' ? true : kw[0] === 'false' ? false : null; }
    throw new Error('token');
  }
}

interface Obj { dict: V; stream: Uint8Array | null; truncated: boolean }

function indexObjects(bytes: Uint8Array, problems: Set<Problem>): Map<number, Obj> {
  const s = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('latin1');
  const objs = new Map<number, Obj>();
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    if (objs.size >= LIMITS.maxObjects) { problems.add('too-many-objects'); break; }
    const p = new P(s);
    p.i = m.index + m[0].length;
    let dict: V;
    try { dict = p.value(); } catch { continue; }
    let stream: Uint8Array | null = null, truncated = false;
    p.ws();
    if (s.startsWith('stream', p.i)) {
      let start = p.i + 6;
      if (s[start] === '\r') start++;
      if (s[start] === '\n') start++;
      const len = isDict(dict) ? dict.d.get('Length') : undefined;
      let end = typeof len === 'number' && Number.isInteger(len) && len >= 0 && start + len <= s.length && s.slice(start + len, start + len + 12).includes('endstream') ? start + len : s.indexOf('endstream', start);
      if (end < 0) { end = s.length; truncated = true; }
      stream = bytes.subarray(start, end);
      re.lastIndex = end;
    }
    objs.set(Number(m[1]), { dict, stream, truncated });
  }
  return objs;
}

function streamData(o: Obj, problems: Set<Problem>): Uint8Array | null {
  if (o.stream === null) return null;
  if (o.truncated) problems.add('stream-truncated');
  const f = isDict(o.dict) ? o.dict.d.get('Filter') : undefined;
  const filters = f === undefined ? [] : Array.isArray(f) ? f : [f];
  if (filters.length === 0) return o.stream;
  if (filters.length === 1 && isName(filters[0]) && filters[0].n === 'FlateDecode') {
    try { return inflateSync(o.stream, { maxOutputLength: LIMITS.maxStreamOut }); } catch { problems.add('inflate-failed'); return null; }
  }
  problems.add('unsupported-filter');
  return null;
}

const TEXT_SHOW = new Set(['Tj', 'TJ', "'", '"']);
const PATH = new Set(['m', 'l', 'c', 'v', 'y', 're', 'h']);
const PAINT = new Set(['S', 's', 'f', 'F', 'f*', 'B', 'B*', 'b', 'b*']);

const EMPTY_SHAPE: PathShape = { subpaths: 0, lineSegments: 0, curves: 0, rects: 0, fills: 0, evenOddFills: 0, strokes: 0, fillStrokes: 0 };

function countOps(content: string, imageNames: ReadonlySet<string>, problems: Set<Problem>): { ops: PageObservation['ops']; shape: PathShape } {
  let text = 0, path = 0, paint = 0, image = 0, inline = 0, n = 0, lastName: string | null = null;
  const sh = { ...EMPTY_SHAPE };
  // Inline images first: the bytes between ID and EI are data, not operators.
  const re = /\bBI\b[\s\S]*?\bEI\b|\/([^\s/<>[\]()%{}]+)|\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]*>|([A-Za-z'"*]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    if (++n > LIMITS.maxOpsPerPage) { problems.add('ops-truncated'); break; }
    if (m[1] === undefined && m[2] === undefined && m[0].startsWith('BI')) { inline++; continue; }
    if (m[1] !== undefined) { lastName = m[1]; continue; }
    const op = m[2];
    if (op === undefined) continue;
    if (TEXT_SHOW.has(op)) text++;
    else if (PATH.has(op)) {
      path++;
      if (op === 'm') sh.subpaths++; else if (op === 'l') sh.lineSegments++; else if (op === 're') sh.rects++; else if (op !== 'h') sh.curves++;
    } else if (PAINT.has(op)) {
      paint++;
      if (op === 'f' || op === 'F') sh.fills++; else if (op === 'f*') sh.evenOddFills++; else if (op === 'S' || op === 's') sh.strokes++; else sh.fillStrokes++;
    }
    else if (op === 'Do' && lastName !== null && imageNames.has(lastName)) image++;
  }
  return { ops: { text, path, paint, image, inlineImage: inline }, shape: sh };
}

function classify(o: PageObservation['ops']): PageClass {
  const vec = o.path > 0 && o.paint > 0, img = o.image + o.inlineImage > 0, txt = o.text > 0;
  const kinds = [vec, img, txt].filter(Boolean).length;
  if (kinds === 0) return 'empty';
  if (kinds > 1) return 'mixed';
  return vec ? 'vector-only' : img ? 'raster-only' : 'text-only';
}

export function inspectPdf(bytes: Uint8Array): PdfObservation {
  const problems = new Set<Problem>();
  const empty = (p: Problem): PdfObservation => ({ version: null, bytes: bytes.length, pageCount: 0, declaredCount: null, pages: [], classes: tally([]), orphanPageObjects: 0, fontObjects: 0, imageObjects: 0, problems: [p] });
  if (bytes.length > LIMITS.maxBytes) return empty('too-large');
  const head = Buffer.from(bytes.subarray(0, 16)).toString('latin1');
  const vm = /^%PDF-(\d\.\d)/.exec(head);
  if (vm === null) return empty('not-a-pdf');
  const objs = indexObjects(bytes, problems);
  const get = (v: V | undefined): V | undefined => (isRef(v) ? objs.get(v.r[0])?.dict : v);
  const tail = Buffer.from(bytes.subarray(Math.max(0, bytes.length - 4096))).toString('latin1');
  if (/\/Encrypt\s/.test(tail)) problems.add('encrypted');
  let catalog: V | undefined;
  for (const o of objs.values()) if (isDict(o.dict) && isName(o.dict.d.get('Type')) && (o.dict.d.get('Type') as { n: string }).n === 'Catalog') { catalog = o.dict; break; }
  if (!isDict(catalog)) return { ...empty('no-catalog'), version: vm[1]!, problems: [...problems, 'no-catalog'] };
  const root = get(catalog.d.get('Pages'));
  if (!isDict(root)) return { ...empty('no-page-tree'), version: vm[1]!, problems: [...problems, 'no-page-tree'] };
  const declared = root.d.get('Count');
  const pages: PageObservation[] = [];
  const visited = new Set<V>();
  const walk = (node: V, inherited: { mb?: V; rot?: V; res?: V }, depth: number): void => {
    if (!isDict(node)) { problems.add('missing-object'); return; }
    if (visited.has(node)) { problems.add('page-tree-cycle'); return; }
    visited.add(node);
    if (depth > LIMITS.maxTreeDepth) { problems.add('page-tree-too-deep'); return; }
    const inh = { mb: node.d.get('MediaBox') ?? inherited.mb, rot: node.d.get('Rotate') ?? inherited.rot, res: node.d.get('Resources') ?? inherited.res };
    const type = node.d.get('Type');
    const kids = get(node.d.get('Kids'));
    if (isName(type) && type.n === 'Pages' || (type === undefined && Array.isArray(kids))) {
      if (!Array.isArray(kids)) { problems.add('missing-object'); return; }
      for (const k of kids) {
        if (pages.length >= LIMITS.maxPages) { problems.add('too-many-pages'); return; }
        const kv = get(k);
        if (kv === undefined) { problems.add('missing-object'); continue; }
        walk(kv, inh, depth + 1);
      }
      return;
    }
    pages.push(observePage(pages.length, node, inh, get, objs, problems));
  };
  walk(root, {}, 0);
  const declaredCount = typeof declared === 'number' ? declared : null;
  if (declaredCount !== null && declaredCount !== pages.length) problems.add('count-mismatch');
  for (const p of pages) for (const q of p.problems) problems.add(q);
  let orphanPageObjects = 0, fontObjects = 0, imageObjects = 0;
  const typeOf = (d: V): string | null => (isDict(d) && isName(d.d.get('Type')) ? (d.d.get('Type') as { n: string }).n : null);
  for (const o of objs.values()) {
    const t = typeOf(o.dict);
    if (t === 'Page' && !visited.has(o.dict)) orphanPageObjects++;
    if (t === 'Font') fontObjects++;
    if (isDict(o.dict) && isName(o.dict.d.get('Subtype')) && (o.dict.d.get('Subtype') as { n: string }).n === 'Image') imageObjects++;
  }
  return { version: vm[1]!, bytes: bytes.length, pageCount: pages.length, declaredCount, pages, classes: tally(pages), orphanPageObjects, fontObjects, imageObjects, problems: [...problems].sort() };
}

function observePage(index: number, node: { d: Map<string, V> }, inh: { mb?: V; rot?: V; res?: V }, get: (v: V | undefined) => V | undefined, objs: Map<number, Obj>, global: Set<Problem>): PageObservation {
  const problems = new Set<Problem>();
  let size: [number, number] | null = null;
  const mb = get(inh.mb);
  if (mb === undefined) problems.add('missing-mediabox');
  else if (Array.isArray(mb) && mb.length === 4 && mb.every((x) => typeof x === 'number' && Number.isFinite(x))) {
    const [x0, y0, x1, y1] = mb as number[];
    const w = Math.abs(x1! - x0!), h = Math.abs(y1! - y0!);
    if (w > 0 && h > 0 && w <= 14_400 && h <= 14_400) size = [Math.round(w * 10) / 10, Math.round(h * 10) / 10];
    else problems.add('invalid-mediabox');
  } else problems.add('invalid-mediabox');
  let rotate: number | null = 0;
  const r = get(inh.rot);
  if (r !== undefined) rotate = typeof r === 'number' && Number.isInteger(r) && r % 90 === 0 ? ((r % 360) + 360) % 360 : null;
  if (rotate === null) problems.add('invalid-rotate');
  // Image XObject names from resources
  const imageNames = new Set<string>();
  const res = get(inh.res);
  if (isDict(res)) {
    const xo = get(res.d.get('XObject'));
    if (isDict(xo)) for (const [name, ref] of xo.d) { const x = get(ref); if (isDict(x) && isName(x.d.get('Subtype')) && (x.d.get('Subtype') as { n: string }).n === 'Image') imageNames.add(name); }
  }
  const c = node.d.get('Contents');
  const refs = c === undefined ? [] : Array.isArray(get(c)) ? (get(c) as V[]) : [c];
  let content = '';
  if (refs.length === 0) problems.add('missing-contents');
  for (const ref of refs) {
    if (!isRef(ref)) { problems.add('missing-object'); continue; }
    const o = objs.get(ref.r[0]);
    if (o === undefined) { problems.add('missing-object'); continue; }
    const d = streamData(o, problems);
    if (d !== null) content += Buffer.from(d).toString('latin1') + '\n';
  }
  const { ops, shape } = countOps(content, imageNames, problems);
  const unreadable = problems.has('missing-object') || problems.has('inflate-failed') || problems.has('unsupported-filter') || problems.has('stream-truncated');
  for (const p of problems) global.add(p);
  return { index, pageClass: unreadable ? 'unreadable' : classify(ops), size, rotate, ops, shape, problems: [...problems].sort() };
}

function tally(pages: readonly PageObservation[]): Record<PageClass, number> {
  const t: Record<PageClass, number> = { 'vector-only': 0, 'raster-only': 0, 'text-only': 0, mixed: 0, empty: 0, unreadable: 0 };
  for (const p of pages) t[p.pageClass]++;
  return t;
}
