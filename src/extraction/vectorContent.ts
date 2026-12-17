// E3a: bounded interpreter for the vector subset of PDF page content.
//
// Output coordinates ("page space"): points (1/72 in), origin at the TOP-LEFT
// of the visible page (crop box), x to the right, y DOWN, after /Rotate.
// Every shape keeps its drawing-order index (provenance) and how it was
// painted. Curves are flattened (recorded per shape). Nothing here recovers
// pen information: drawing order is the PDF's order, not necessarily the
// order in which strokes were written.
//
// Supported: q Q cm w J j M d ri i gs, colour operators (gray, RGB, CMYK,
// named device spaces and ICCBased by component count), m l c v y h re,
// f F f* S s B B* b b* n, W W* (clip is recorded and IGNORED), marked content.
// Recorded and skipped: text objects (BT..ET), XObjects (Do), shadings (sh),
// unknown operators. A page with an inline image (BI) is not interpreted.

import { Lexer, isDict, isName, isNum, isOp, pdfLimit, type PdfDict, type PdfValue } from './pdfSyntax.ts';
import type { PdfDocument, PdfPage } from './pdfDocument.ts';

export type Matrix = readonly [number, number, number, number, number, number];
export interface Rgb { readonly r: number; readonly g: number; readonly b: number }
export interface BBoxPt { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }

export interface VectorShape {
  /** Drawing-order index on the page (provenance). */
  readonly index: number;
  readonly paint: 'fill' | 'stroke' | 'fill-stroke';
  readonly fillRule: 'nonzero' | 'evenodd';
  /** Subpaths as flat [x0, y0, x1, y1, ...] arrays in page space. Fills are implicitly closed. */
  readonly subpaths: readonly Float64Array[];
  readonly closed: readonly boolean[];
  readonly fillColor: Rgb | null;
  readonly strokeColor: Rgb | null;
  readonly fillAlpha: number;
  readonly strokeAlpha: number;
  /** Line width in page units (strokes only; 0 for fills). */
  readonly lineWidth: number;
  readonly bbox: BBoxPt;
  readonly segments: number;
  /** Number of curve segments that were flattened into straight segments. */
  readonly flattenedCurves: number;
  /** A clip was active when this shape was painted (clip geometry is ignored). */
  readonly clipped: boolean;
}

export interface PageVectors {
  readonly pageIndex: number;
  /** Displayed size in points (after rotation). */
  readonly width: number;
  readonly height: number;
  readonly status: 'ok' | 'partial' | 'unsupported';
  readonly unsupported: readonly string[];
  readonly shapes: readonly VectorShape[];
  readonly stats: Readonly<Record<'operators' | 'shapes' | 'segments' | 'flattenedCurves' | 'textObjects' | 'xobjects' | 'shadings' | 'clips' | 'unknownOperators', number>>;
}

export const CONTENT_LIMITS = Object.freeze({
  maxOperators: 2_000_000,
  maxPoints: 2_000_000,
  maxShapes: 200_000,
  maxStateDepth: 64,
  maxOperands: 64,
  maxCurveSteps: 64,
});
export type ContentLimits = typeof CONTENT_LIMITS;

export function effectiveContentLimits(overrides: Partial<ContentLimits> = {}): ContentLimits {
  const out: Record<string, number> = { ...CONTENT_LIMITS };
  for (const [k, v] of Object.entries(overrides)) {
    if (!(k in CONTENT_LIMITS)) throw new TypeError(`unknown limit ${k}`);
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out[k] = Math.min(out[k]!, v);
  }
  return Object.freeze(out) as unknown as ContentLimits;
}

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
/** a then b: apply `a` first, then `b`. */
export function concat(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
    a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
    a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5],
  ];
}
export function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/** User space (bottom-left) to page space (top-left, y down, rotation applied), and the displayed size. */
export function pageMatrix(page: PdfPage): { matrix: Matrix; width: number; height: number } {
  const { x0, y0, x1, y1 } = page.cropBox;
  const w = x1 - x0;
  const h = y1 - y0;
  switch (page.rotate) {
    case 0: return { matrix: [1, 0, 0, -1, -x0, y1], width: w, height: h };
    case 90: return { matrix: [0, 1, 1, 0, -y0, -x0], width: h, height: w };
    case 180: return { matrix: [-1, 0, 0, 1, x1, -y0], width: w, height: h };
    case 270: return { matrix: [0, -1, -1, 0, y1, x1], width: h, height: w };
  }
}

interface GState {
  ctm: Matrix;
  lineWidth: number;
  fill: Rgb | null;
  stroke: Rgb | null;
  fillSpace: number; // components expected by sc/scn; 0 = unsupported space
  strokeSpace: number;
  fillAlpha: number;
  strokeAlpha: number;
  clipped: boolean;
}

const BLACK: Rgb = Object.freeze({ r: 0, g: 0, b: 0 });
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
function color(ops: readonly number[]): Rgb | null {
  if (ops.length === 1) return Object.freeze({ r: clamp01(ops[0]!), g: clamp01(ops[0]!), b: clamp01(ops[0]!) });
  if (ops.length === 3) return Object.freeze({ r: clamp01(ops[0]!), g: clamp01(ops[1]!), b: clamp01(ops[2]!) });
  if (ops.length === 4) {
    const k = clamp01(ops[3]!);
    return Object.freeze({ r: (1 - clamp01(ops[0]!)) * (1 - k), g: (1 - clamp01(ops[1]!)) * (1 - k), b: (1 - clamp01(ops[2]!)) * (1 - k) });
  }
  return null;
}

const TEXT_OPS = new Set(['Tj', 'TJ', "'", '"', 'Tf', 'Td', 'TD', 'Tm', 'T*', 'Tc', 'Tw', 'Tz', 'TL', 'Tr', 'Ts', 'd0', 'd1']);
const IGNORED_OPS = new Set(['BMC', 'BDC', 'EMC', 'MP', 'DP', 'BX', 'EX', 'J', 'j', 'M', 'd', 'ri', 'i']);

export function extractPageVectors(doc: PdfDocument, page: PdfPage, overrides: Partial<ContentLimits> = {}): PageVectors {
  const limits = effectiveContentLimits(overrides);
  const { matrix: pageM, width, height } = pageMatrix(page);
  const resources = page.resources;
  const resDict = (key: string): PdfDict | null => {
    const v = resources === null ? undefined : doc.resolve(resources.map.get(key));
    return isDict(v) ? v : null;
  };
  const colorSpaces = resDict('ColorSpace');
  const extG = resDict('ExtGState');

  const stats = { operators: 0, shapes: 0, segments: 0, flattenedCurves: 0, textObjects: 0, xobjects: 0, shadings: 0, clips: 0, unknownOperators: 0 };
  const unsupported = new Set<string>();
  const shapes: VectorShape[] = [];
  let gs: GState = { ctm: IDENTITY, lineWidth: 1, fill: BLACK, stroke: BLACK, fillSpace: 1, strokeSpace: 1, fillAlpha: 1, strokeAlpha: 1, clipped: false };
  const stack: GState[] = [];
  let subpaths: { pts: number[]; closed: boolean; sx: number; sy: number }[] = [];
  let cur: { pts: number[]; closed: boolean; sx: number; sy: number } | null = null;
  let curves = 0;
  let points = 0;
  let pendingClip = false;
  let inText = false;
  let cx = 0;
  let cy = 0; // current point in user space

  const toPage = (x: number, y: number) => apply(concat(gs.ctm, pageM), x, y);
  const addPoint = (x: number, y: number) => {
    if (cur === null) throw new Error('no current subpath');
    if (++points > limits.maxPoints) throw pdfLimit('content-points');
    const [px, py] = toPage(x, y);
    cur.pts.push(px, py);
    cx = x;
    cy = y;
  };
  const moveTo = (x: number, y: number) => {
    cur = { pts: [], closed: false, sx: x, sy: y };
    subpaths.push(cur);
    addPoint(x, y);
  };
  const lineTo = (x: number, y: number) => {
    if (cur === null) { unsupported.add('path-without-moveto'); moveTo(x, y); return; }
    addPoint(x, y);
  };
  const curveTo = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
    if (cur === null) { unsupported.add('path-without-moveto'); moveTo(x1, y1); }
    const sx = cx;
    const sy = cy; // addPoint moves the current point: keep the curve's start
    const p0 = toPage(sx, sy);
    const p1 = toPage(x1, y1);
    const p2 = toPage(x2, y2);
    const p3 = toPage(x3, y3);
    const poly = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) + Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
    const steps = Math.max(2, Math.min(limits.maxCurveSteps, Math.ceil(poly / 0.5)));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      const ux = u * u * u * sx + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
      const uy = u * u * u * sy + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
      addPoint(ux, uy);
    }
    cx = x3;
    cy = y3;
    curves++;
  };
  const scale = () => {
    const m = concat(gs.ctm, pageM);
    return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  };
  const paint = (kind: VectorShape['paint'], rule: VectorShape['fillRule'], closeFirst: boolean) => {
    if (closeFirst && cur !== null) cur.closed = true;
    const subs = subpaths.filter((s) => s.pts.length >= 2);
    if (pendingClip) { stats.clips++; gs.clipped = true; pendingClip = false; }
    if (subs.length > 0 && kind !== null) {
      if (shapes.length >= limits.maxShapes) throw pdfLimit('content-shapes');
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, segs = 0;
      for (const s of subs) {
        for (let i = 0; i < s.pts.length; i += 2) {
          x0 = Math.min(x0, s.pts[i]!); x1 = Math.max(x1, s.pts[i]!);
          y0 = Math.min(y0, s.pts[i + 1]!); y1 = Math.max(y1, s.pts[i + 1]!);
        }
        segs += s.pts.length / 2 - 1 + (s.closed || kind !== 'stroke' ? 1 : 0);
      }
      const isFill = kind !== 'stroke';
      const isStroke = kind !== 'fill';
      if (isFill && gs.fill === null) unsupported.add('fill-colour');
      if (isStroke && gs.stroke === null) unsupported.add('stroke-colour');
      shapes.push(Object.freeze({
        index: shapes.length,
        paint: kind,
        fillRule: rule,
        subpaths: Object.freeze(subs.map((s) => Float64Array.from(s.pts))),
        closed: Object.freeze(subs.map((s) => s.closed)),
        fillColor: isFill ? gs.fill : null,
        strokeColor: isStroke ? gs.stroke : null,
        fillAlpha: gs.fillAlpha,
        strokeAlpha: gs.strokeAlpha,
        lineWidth: isStroke ? gs.lineWidth * scale() : 0,
        bbox: Object.freeze({ x0, y0, x1, y1 }),
        segments: segs,
        flattenedCurves: curves,
        clipped: gs.clipped,
      }));
      stats.shapes++;
      stats.segments += segs;
      stats.flattenedCurves += curves;
    }
    subpaths = [];
    cur = null;
    curves = 0;
  };
  const spaceComponents = (v: PdfValue | undefined): number => {
    let cs = doc.resolve(v);
    if (isName(cs) && colorSpaces !== null && colorSpaces.map.has(cs.name)) cs = doc.resolve(colorSpaces.map.get(cs.name));
    if (isName(cs, 'DeviceGray') || isName(cs, 'G') || isName(cs, 'CalGray')) return 1;
    if (isName(cs, 'DeviceRGB') || isName(cs, 'RGB') || isName(cs, 'CalRGB')) return 3;
    if (isName(cs, 'DeviceCMYK') || isName(cs, 'CMYK')) return 4;
    if (Array.isArray(cs) && cs.length >= 1) {
      const family = doc.resolve(cs[0]);
      if (isName(family, 'ICCBased')) {
        const stream = doc.resolve(cs[1]);
        const n = isDict(stream) ? doc.resolve(stream.map.get('N')) : undefined;
        return n === 1 || n === 3 || n === 4 ? n : 0;
      }
      if (isName(family, 'CalRGB') || isName(family, 'Lab')) return isName(family, 'Lab') ? 0 : 3;
      if (isName(family, 'CalGray')) return 1;
    }
    return 0;
  };

  const lx = new Lexer(page.content, 0, page.content.length, doc.budget);
  const operands: PdfValue[] = [];
  const nums = (n: number): number[] | null => {
    if (operands.length < n) return null;
    const out = operands.slice(operands.length - n);
    return out.every(isNum) ? (out as number[]) : null;
  };
  {
    while (!lx.atEnd()) {
      const tok = lx.readValue(0, true);
      if (!isOp(tok)) {
        operands.push(tok);
        if (operands.length > limits.maxOperands) throw pdfLimit('content-operands');
        continue;
      }
      if (++stats.operators > limits.maxOperators) throw pdfLimit('content-operators');
      const op = tok.op;
      if (inText) {
        if (op === 'ET') inText = false;
        else if (!TEXT_OPS.has(op) && !IGNORED_OPS.has(op) && !['g', 'G', 'rg', 'RG', 'k', 'K', 'cs', 'CS', 'sc', 'SC', 'scn', 'SCN', 'gs', 'w', 'q', 'Q', 'cm'].includes(op)) stats.unknownOperators++;
        operands.length = 0;
        continue;
      }
      const a = (n: number) => nums(n);
      switch (op) {
        case 'q':
          if (stack.length >= limits.maxStateDepth) throw pdfLimit('content-state-depth');
          stack.push({ ...gs });
          break;
        case 'Q':
          if (stack.length === 0) unsupported.add('unbalanced-restore');
          else gs = stack.pop()!;
          break;
        case 'cm': { const v = a(6); if (v) gs.ctm = concat(v as unknown as Matrix, gs.ctm); else unsupported.add('bad-operands'); break; }
        case 'w': { const v = a(1); if (v) gs.lineWidth = Math.abs(v[0]!); break; }
        case 'g': { const v = a(1); if (v) { gs.fill = color(v); gs.fillSpace = 1; } break; }
        case 'G': { const v = a(1); if (v) { gs.stroke = color(v); gs.strokeSpace = 1; } break; }
        case 'rg': { const v = a(3); if (v) { gs.fill = color(v); gs.fillSpace = 3; } break; }
        case 'RG': { const v = a(3); if (v) { gs.stroke = color(v); gs.strokeSpace = 3; } break; }
        case 'k': { const v = a(4); if (v) { gs.fill = color(v); gs.fillSpace = 4; } break; }
        case 'K': { const v = a(4); if (v) { gs.stroke = color(v); gs.strokeSpace = 4; } break; }
        case 'cs': case 'CS': {
          const n = spaceComponents(operands[operands.length - 1]);
          if (n === 0) unsupported.add('colour-space');
          const initial = n === 0 ? null : n === 4 ? color([0, 0, 0, 1]) : BLACK;
          if (op === 'cs') { gs.fillSpace = n; gs.fill = initial; } else { gs.strokeSpace = n; gs.stroke = initial; }
          break;
        }
        case 'sc': case 'scn': case 'SC': case 'SCN': {
          const fill = op === 'sc' || op === 'scn';
          const n = fill ? gs.fillSpace : gs.strokeSpace;
          const v = n > 0 ? a(n) : null;
          if (v === null) { unsupported.add(isName(operands[operands.length - 1]) ? 'pattern' : 'colour-operands'); if (fill) gs.fill = null; else gs.stroke = null; }
          else if (fill) gs.fill = color(v); else gs.stroke = color(v);
          break;
        }
        case 'gs': {
          const nm = operands[operands.length - 1];
          const d = isName(nm) && extG !== null ? doc.resolve(extG.map.get(nm.name)) : undefined;
          if (isDict(d)) {
            const ca = doc.resolve(d.map.get('ca'));
            const CA = doc.resolve(d.map.get('CA'));
            if (isNum(ca)) gs.fillAlpha = clamp01(ca);
            if (isNum(CA)) gs.strokeAlpha = clamp01(CA);
            const sm = doc.resolve(d.map.get('SMask'));
            if (sm !== undefined && !isName(sm, 'None')) unsupported.add('soft-mask');
          } else unsupported.add('graphics-state');
          break;
        }
        case 'm': { const v = a(2); if (v) moveTo(v[0]!, v[1]!); else unsupported.add('bad-operands'); break; }
        case 'l': { const v = a(2); if (v) lineTo(v[0]!, v[1]!); else unsupported.add('bad-operands'); break; }
        case 'c': { const v = a(6); if (v) curveTo(v[0]!, v[1]!, v[2]!, v[3]!, v[4]!, v[5]!); else unsupported.add('bad-operands'); break; }
        case 'v': { const v = a(4); if (v) curveTo(cx, cy, v[0]!, v[1]!, v[2]!, v[3]!); else unsupported.add('bad-operands'); break; }
        case 'y': { const v = a(4); if (v) curveTo(v[0]!, v[1]!, v[2]!, v[3]!, v[2]!, v[3]!); else unsupported.add('bad-operands'); break; }
        case 'h': if (cur !== null) { cur.closed = true; cx = cur.sx; cy = cur.sy; } break;
        case 're': {
          const v = a(4);
          if (!v) { unsupported.add('bad-operands'); break; }
          const [x, y, w, h] = v as [number, number, number, number];
          moveTo(x, y); lineTo(x + w, y); lineTo(x + w, y + h); lineTo(x, y + h);
          cur!.closed = true;
          break;
        }
        case 'f': case 'F': paint('fill', 'nonzero', false); break;
        case 'f*': paint('fill', 'evenodd', false); break;
        case 'S': paint('stroke', 'nonzero', false); break;
        case 's': paint('stroke', 'nonzero', true); break;
        case 'B': paint('fill-stroke', 'nonzero', false); break;
        case 'B*': paint('fill-stroke', 'evenodd', false); break;
        case 'b': paint('fill-stroke', 'nonzero', true); break;
        case 'b*': paint('fill-stroke', 'evenodd', true); break;
        case 'n': { const keep = pendingClip; subpaths = []; cur = null; curves = 0; if (keep) { stats.clips++; gs.clipped = true; pendingClip = false; } break; }
        case 'W': case 'W*': pendingClip = true; unsupported.add('clipping-ignored'); break;
        case 'BT': inText = true; stats.textObjects++; unsupported.add('text'); break;
        case 'Do': stats.xobjects++; unsupported.add('xobject'); break;
        case 'sh': stats.shadings++; unsupported.add('shading'); break;
        case 'BI': case 'ID': case 'EI':
          return Object.freeze({ pageIndex: page.index, width, height, status: 'unsupported' as const, unsupported: Object.freeze(['inline-image']), shapes: Object.freeze([]), stats: Object.freeze(stats) });
        default:
          if (TEXT_OPS.has(op)) { unsupported.add('text'); break; }
          if (!IGNORED_OPS.has(op)) { stats.unknownOperators++; unsupported.add('unknown-operator'); }
      }
      operands.length = 0;
    }
  }
  // Syntax errors inside content throw (never partial geometry from broken syntax).
  if (stack.length !== 0) unsupported.add('unbalanced-save');
  const status = unsupported.size === 0 ? 'ok' : 'partial';
  return Object.freeze({ pageIndex: page.index, width, height, status, unsupported: Object.freeze([...unsupported].sort()), shapes: Object.freeze(shapes), stats: Object.freeze(stats) });
}
