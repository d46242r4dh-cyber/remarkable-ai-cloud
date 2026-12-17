// E3a: bounded PDF document reader for vector handwriting pages. Pure apart
// from node:zlib (built in). No rendering, no fonts, no scripts, no I/O.
//
// Reads indirect objects by a sequential scan (stream bodies are skipped by
// their /Length, so binary data is never parsed as syntax). The last
// definition of an object number wins (incremental updates). Pages are found
// ONLY by walking /Root -> /Pages -> /Kids; page objects outside the tree are
// counted as orphans and never treated as pages.
//
// Refused (unsupported): encryption, cross-reference streams, object streams,
// filters other than FlateDecode, predictors, page rotation that is not a
// multiple of 90. Refused (malformed): broken syntax, missing root, cycles,
// bad stream lengths, bad page boxes. Limits: see PDF_LIMITS; callers may only
// lower them.

import zlib from 'node:zlib';
import {
  Lexer, WorkBudget, isDict, isName, isNum, isOp, isRef, latin1, pdfInvalid, pdfLimit, pdfUnsupported,
  type PdfDict, type PdfRef, type PdfValue,
} from './pdfSyntax.ts';

export const PDF_LIMITS = Object.freeze({
  maxFileBytes: 16 * 1024 * 1024,
  maxObjects: 20_000,
  maxPages: 500,
  maxPageTreeDepth: 16,
  maxStreamDecodedBytes: 8 * 1024 * 1024,
  maxTotalDecodedBytes: 32 * 1024 * 1024,
  maxPageSidePt: 14_400,
  minPageSidePt: 1,
  maxContentStreamsPerPage: 64,
  /** Tokens across the whole document (objects and content streams). */
  maxWork: 20_000_000,
});
export type PdfLimits = typeof PDF_LIMITS;

/** Caller limits are clamped: they can only be lower than PDF_LIMITS. */
export function effectiveLimits(overrides: Partial<PdfLimits> = {}): PdfLimits {
  const out: Record<string, number> = { ...PDF_LIMITS };
  for (const [k, v] of Object.entries(overrides)) {
    if (!(k in PDF_LIMITS)) throw new TypeError(`unknown limit ${k}`);
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out[k] = Math.min(out[k]!, v);
  }
  return Object.freeze(out) as unknown as PdfLimits;
}

interface RawObject {
  readonly num: number;
  readonly gen: number;
  readonly value: PdfValue;
  /** Byte range of the stream data, if this object is a stream. */
  readonly stream: { readonly start: number; readonly length: number } | null;
}

/** Page box in PDF user space (bottom-left origin), normalized so x0 < x1 and y0 < y1. */
export interface Box { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }

export interface PdfPage {
  /** 0-based index in page-tree order. */
  readonly index: number;
  readonly mediaBox: Box;
  /** Visible area: CropBox (inherited) intersected with MediaBox, else MediaBox. */
  readonly cropBox: Box;
  readonly rotate: 0 | 90 | 180 | 270;
  readonly resources: PdfDict | null;
  /** Decoded content (all streams joined by a newline). */
  readonly content: Uint8Array;
}

export interface PdfDocument {
  readonly version: string;
  readonly pages: readonly PdfPage[];
  /** Objects of /Type /Page that the page tree does not reference (never rendered, never counted). */
  readonly orphanPageObjects: number;
  /** /Count of the root page node; may differ from pages.length (reported, not trusted). */
  readonly declaredPageCount: number | null;
  readonly warnings: readonly string[];
  readonly objectCount: number;
  readonly budget: WorkBudget;
  readonly limits: PdfLimits;
  resolve(v: PdfValue | undefined): PdfValue | undefined;
}

export interface OpenOptions {
  readonly limits?: Partial<PdfLimits>;
}

export function openPdf(data: Uint8Array, options: OpenOptions = {}): PdfDocument {
  const limits = effectiveLimits(options.limits);
  if (!(data instanceof Uint8Array)) throw new TypeError('data');
  if (data.length > limits.maxFileBytes) throw pdfLimit('file-size');
  const head = latin1(data, 0, 16);
  const vm = /^%PDF-(\d\.\d)/.exec(head);
  if (vm === null) throw pdfInvalid('header');
  const budget = new WorkBudget(limits.maxWork);
  const { objects, gaps } = scanObjects(data, budget, limits);
  const trailer = findTrailer(data, gaps, budget);
  const warnings: string[] = [];

  for (const o of objects.values()) {
    if (isDict(o.value)) {
      const t = o.value.map.get('Type');
      if (isName(t, 'XRef')) throw pdfUnsupported('xref-stream');
      if (isName(t, 'ObjStm')) throw pdfUnsupported('object-stream');
    }
  }
  if (trailer === null) throw pdfInvalid('no-trailer');
  if (trailer.map.has('Encrypt')) throw pdfUnsupported('encryption');

  const resolve = (v: PdfValue | undefined): PdfValue | undefined => {
    let cur = v;
    for (let hops = 0; isRef(cur); hops++) {
      if (hops > 8) throw pdfInvalid('reference-chain');
      const o: RawObject | undefined = objects.get((cur as PdfRef).num);
      cur = o === undefined ? null : o.value; // missing objects are null (PDF rule)
    }
    return cur;
  };

  let totalDecoded = 0;
  const decodeStream = (ref: PdfValue | undefined): Uint8Array => {
    if (!isRef(ref)) throw pdfInvalid('content-not-reference');
    const o = objects.get(ref.num);
    if (o === undefined || o.stream === null || !isDict(o.value)) throw pdfInvalid('content-not-stream');
    const raw = data.subarray(o.stream.start, o.stream.start + o.stream.length);
    const filter = resolve(o.value.map.get('Filter'));
    const filters = filter === undefined || filter === null ? [] : Array.isArray(filter) ? filter.map((f) => resolve(f)) : [filter];
    if (filters.length > 1) throw pdfUnsupported('filter-chain');
    if (o.value.map.has('DecodeParms') && resolve(o.value.map.get('DecodeParms')) !== null) throw pdfUnsupported('decode-parameters');
    let out: Uint8Array;
    if (filters.length === 0) out = raw;
    else if (isName(filters[0], 'FlateDecode')) {
      const max = Math.min(limits.maxStreamDecodedBytes, limits.maxTotalDecodedBytes - totalDecoded);
      try {
        out = zlib.inflateSync(raw, { maxOutputLength: Math.max(1, max) });
      } catch (err) {
        if (err instanceof RangeError || (err as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') throw pdfLimit('stream-decoded-size');
        throw pdfInvalid('stream-corrupt');
      }
    } else throw pdfUnsupported('filter');
    totalDecoded += out.length;
    if (out.length > limits.maxStreamDecodedBytes || totalDecoded > limits.maxTotalDecodedBytes) throw pdfLimit('stream-decoded-size');
    return out;
  };

  const catalog = resolve(trailer.map.get('Root'));
  if (!isDict(catalog)) throw pdfInvalid('no-root');
  const rootPages = resolve(catalog.map.get('Pages'));
  if (!isDict(rootPages) || !isName(rootPages.map.get('Type'), 'Pages')) throw pdfInvalid('no-page-tree');
  const declared = resolve(rootPages.map.get('Count'));

  const pages: PdfPage[] = [];
  const pageNodes: PdfDict[] = [];
  const reached = new Set<number>();
  const visiting = new Set<number>();
  interface Inherited { mediaBox?: PdfValue; cropBox?: PdfValue; rotate?: PdfValue; resources?: PdfValue }
  const walk = (nodeRef: PdfValue | undefined, node: PdfDict, inh: Inherited, depth: number) => {
    if (depth > limits.maxPageTreeDepth) throw pdfLimit('page-tree-depth');
    budget.spend();
    const next: Inherited = {
      mediaBox: node.map.get('MediaBox') ?? inh.mediaBox,
      cropBox: node.map.get('CropBox') ?? inh.cropBox,
      rotate: node.map.get('Rotate') ?? inh.rotate,
      resources: node.map.get('Resources') ?? inh.resources,
    };
    const type = node.map.get('Type');
    if (isName(type, 'Page')) {
      if (pages.length >= limits.maxPages) throw pdfLimit('pages');
      pages.push(makePage(pages.length, next));
      pageNodes.push(node);
      return;
    }
    if (!isName(type, 'Pages')) throw pdfInvalid('page-tree-node');
    const kids = resolve(node.map.get('Kids'));
    if (!Array.isArray(kids)) throw pdfInvalid('page-tree-kids');
    for (const kid of kids) {
      if (!isRef(kid)) throw pdfInvalid('page-tree-kid-not-reference');
      if (visiting.has(kid.num) || reached.has(kid.num)) throw pdfInvalid('page-tree-cycle');
      const kidNode = resolve(kid);
      if (!isDict(kidNode)) throw pdfInvalid('page-tree-node');
      const parent = kidNode.map.get('Parent');
      if (isRef(nodeRef) && isRef(parent) && parent.num !== nodeRef.num) warnings.push('page-parent-mismatch');
      visiting.add(kid.num);
      walk(kid, kidNode, next, depth + 1);
      visiting.delete(kid.num);
      reached.add(kid.num);
    }
  };

  const makePage = (index: number, inh: Inherited): PdfPage => {
    const media = box(resolve(inh.mediaBox), resolve, limits);
    if (media === null) throw pdfInvalid('media-box');
    const cropRaw = inh.cropBox === undefined ? null : box(resolve(inh.cropBox), resolve, limits);
    const crop = cropRaw === null ? media : intersect(media, cropRaw);
    if (crop === null) throw pdfInvalid('crop-box');
    const rot = resolve(inh.rotate) ?? 0;
    if (!isNum(rot) || !Number.isInteger(rot) || rot % 90 !== 0) throw pdfUnsupported('rotation');
    const rotate = (((rot % 360) + 360) % 360) as 0 | 90 | 180 | 270;
    const res = resolve(inh.resources);
    return { index, mediaBox: media, cropBox: crop, rotate, resources: isDict(res) ? res : null, content: new Uint8Array(0) };
  };

  const rootRef = catalog.map.get('Pages');
  if (isRef(rootRef)) visiting.add(rootRef.num);
  walk(rootRef, rootPages, {}, 0);

  // Content is decoded after the tree is known (bounded by the page limit).
  const finalPages = pages.map((p, i) => {
    const contents = resolve(pageNodes[i]!.map.get('Contents'));
    const refs = contents === undefined || contents === null ? [] : Array.isArray(contents) ? contents : [pageNodes[i]!.map.get('Contents')];
    if (refs.length > limits.maxContentStreamsPerPage) throw pdfLimit('content-streams');
    const parts = refs.map((r) => decodeStream(r));
    const joined = new Uint8Array(parts.reduce((n, x) => n + x.length + 1, 0));
    let off = 0;
    for (const part of parts) { joined.set(part, off); off += part.length; joined[off++] = 0x0a; }
    return Object.freeze({ ...p, content: joined });
  });

  if (isNum(declared) && declared !== finalPages.length) warnings.push('page-count-mismatch');
  let orphans = 0;
  for (const [num, o] of objects) {
    if (isDict(o.value) && isName(o.value.map.get('Type'), 'Page') && !reached.has(num)) orphans++;
  }
  return Object.freeze({
    version: vm[1]!,
    pages: Object.freeze(finalPages),
    orphanPageObjects: orphans,
    declaredPageCount: isNum(declared) ? declared : null,
    warnings: Object.freeze([...new Set(warnings)]),
    objectCount: objects.size,
    budget,
    limits,
    resolve,
  });
}

function box(v: PdfValue | undefined, resolve: (v: PdfValue | undefined) => PdfValue | undefined, limits: PdfLimits): Box | null {
  if (!Array.isArray(v) || v.length !== 4) return null;
  const n = v.map((x) => resolve(x));
  if (!n.every(isNum)) return null;
  const [a, b, c, d] = n as number[];
  const b0: Box = { x0: Math.min(a!, c!), y0: Math.min(b!, d!), x1: Math.max(a!, c!), y1: Math.max(b!, d!) };
  const w = b0.x1 - b0.x0;
  const h = b0.y1 - b0.y0;
  if (w > limits.maxPageSidePt || h > limits.maxPageSidePt) throw pdfLimit('page-size');
  if (w < limits.minPageSidePt || h < limits.minPageSidePt) return null;
  return Object.freeze(b0);
}

function intersect(a: Box, b: Box): Box | null {
  const r = { x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) };
  return r.x1 - r.x0 >= 1 && r.y1 - r.y0 >= 1 ? Object.freeze(r) : null;
}

const OBJ_HEADER = /(\d{1,10})\s+(\d{1,5})\s+obj(?=[\s<\[/(%]|$)/g;

function scanObjects(data: Uint8Array, budget: WorkBudget, limits: PdfLimits) {
  const objects = new Map<number, RawObject>();
  const gaps: Array<[number, number]> = [];
  // latin1 view for header search only; object syntax is parsed from bytes.
  const text = Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('latin1');
  let pos = 0;
  let count = 0;
  for (;;) {
    OBJ_HEADER.lastIndex = pos;
    const m = OBJ_HEADER.exec(text);
    if (m === null) { gaps.push([pos, data.length]); break; }
    gaps.push([pos, m.index]);
    if (++count > limits.maxObjects) throw pdfLimit('objects');
    const num = Number(m[1]);
    const gen = Number(m[2]);
    const lx = new Lexer(data, m.index + m[0].length, data.length, budget);
    const value = lx.readValue(0, false);
    if (isOp(value)) throw pdfInvalid('object-body');
    lx.skipSpace();
    let stream: RawObject['stream'] = null;
    const after = latin1(data, lx.pos, lx.pos + 9);
    if (after.startsWith('stream')) {
      if (!isDict(value)) throw pdfInvalid('stream-without-dict');
      let start = lx.pos + 6;
      if (data[start] === 0x0d && data[start + 1] === 0x0a) start += 2;
      else if (data[start] === 0x0a) start += 1;
      else throw pdfInvalid('stream-keyword');
      const len = value.map.get('Length');
      if (!Number.isSafeInteger(len) || (len as number) < 0) {
        // Indirect lengths are resolved only if the object already appeared (no forward search).
        const target = isRef(len) ? objects.get(len.num)?.value : undefined;
        if (!Number.isSafeInteger(target) || (target as number) < 0) throw pdfUnsupported('stream-length');
        stream = { start, length: target as number };
      } else stream = { start, length: len as number };
      const end = stream.start + stream.length;
      if (end > data.length) throw pdfInvalid('stream-length');
      const tail = latin1(data, end, end + 12).replace(/^[\r\n ]*/, '');
      if (!tail.startsWith('endstream')) throw pdfInvalid('stream-length');
      lx.pos = end + latin1(data, end, end + 12).indexOf('endstream') + 9;
      lx.skipSpace();
    }
    if (latin1(data, lx.pos, lx.pos + 6) !== 'endobj') throw pdfInvalid('missing-endobj');
    pos = lx.pos + 6;
    objects.set(num, Object.freeze({ num, gen, value, stream }));
  }
  return { objects, gaps };
}

function findTrailer(data: Uint8Array, gaps: ReadonlyArray<[number, number]>, budget: WorkBudget): PdfDict | null {
  let found: PdfDict | null = null;
  for (const [a, b] of gaps) {
    const text = latin1(data, a, b);
    let i = text.indexOf('trailer');
    while (i >= 0) {
      const lx = new Lexer(data, a + i + 7, b, budget);
      const v = lx.readValue(0, false);
      if (isDict(v)) found = v; // the last trailer wins (incremental updates)
      i = text.indexOf('trailer', i + 7);
    }
  }
  return found;
}
