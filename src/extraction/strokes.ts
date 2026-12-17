// E3a: vector handwriting analysis (synthetic subset). Pure; no I/O.
//
// Turns filled outline shapes into "ink units" (one outer ring plus its
// holes), and for each unit APPROXIMATES a centre-line, a width and a
// direction. Everything here is RECONSTRUCTED from geometry:
//   - original pen points, timing, pressure and pen order are NOT available
//     in the PDF and are never claimed (provenance says so explicitly);
//   - direction is a stated heuristic with both alternatives kept;
//   - units that cannot be reconstructed reliably are marked, never guessed.
// Then: crossings between units, connected components, handwriting regions.

import type { PageVectors, VectorShape, BBoxPt } from './vectorContent.ts';
import {
  arcLengths, bboxOf, boxGap, boxH, boxW, median, perimeter, pointAt, pointInRing, pointPolylineDist,
  resample, segIntersect, signedArea, unionBox,
} from './geometry.ts';
import { coverage } from './raster.ts';
import { skeletonPath } from './skeleton.ts';
import { pdfLimit } from './pdfSyntax.ts';

export const INK_LIMITS = Object.freeze({
  maxUnits: 50_000,
  maxRingPoints: 20_000,
  /** Pairwise proximity checks between units (components, crossings). */
  maxPairChecks: 2_000_000,
  /** Raster pixels per page for reconstruction checks and skeletons (E3c-R). */
  maxRasterPixels: 300_000_000,
});

export type UnitKind = 'stroke' | 'loop' | 'dot' | 'complex' | 'fill-region';
export type ReconstructionStatus = 'reconstructed' | 'uncertain' | 'not-reconstructed';

export interface InkUnit {
  readonly id: number;
  /** Provenance: the PDF shape (drawing order) and its subpath indices. */
  readonly shapeIndex: number;
  readonly subpaths: readonly number[];
  readonly kind: UnitKind;
  readonly bbox: BBoxPt;
  /** Ink area in square points (outer minus holes). */
  readonly area: number;
  /** RECONSTRUCTED centre-line (page space), or null when not reconstructed. */
  readonly centreline: Float64Array | null;
  readonly closed: boolean;
  /** Estimated stroke width (points): median, minimum and maximum of the paired distances. */
  readonly width: { readonly median: number; readonly min: number; readonly max: number };
  readonly quality: { readonly status: ReconstructionStatus; readonly iou: number | null; readonly fitError: number | null };
  /**
   * How the centre-line was obtained: 'path' (a stroked path), 'two-sided' (open outline fit),
   * 'loop-midline' (outer ring and hole), 'skeleton' (raster skeleton of the ink, E3c-R),
   * 'dot', or 'none' (no centre-line).
   */
  readonly method: 'path' | 'two-sided' | 'loop-midline' | 'skeleton' | 'dot' | 'none';
  readonly direction: {
    /** Heuristic orientation of `centreline`; the pen direction is unknown. */
    readonly basis: 'heuristic-left-to-right-then-top-to-bottom' | 'heuristic-skeleton-walk' | 'none';
    readonly penDirection: 'unknown';
    readonly alternatives: 2 | 0;
  };
  readonly provenance: {
    readonly geometry: 'reconstructed-from-outline';
    readonly penPoints: 'unavailable';
    readonly timing: 'unavailable';
    readonly pressure: 'unavailable';
    readonly penOrder: 'unavailable';
    /** Order in which the PDF draws the shape (not necessarily writing order). */
    readonly drawingOrder: number;
  };
  readonly colour: { readonly r: number; readonly g: number; readonly b: number } | null;
  readonly alpha: number;
}

export interface Crossing { readonly a: number; readonly b: number; readonly x: number; readonly y: number }
/** Two units whose ink touches (within half their widths) or whose centre-lines cross. */
export interface Contact { readonly a: number; readonly b: number; readonly kind: 'touch' | 'cross' }
export interface InkComponent { readonly id: number; readonly units: readonly number[]; readonly bbox: BBoxPt }
export interface InkRegion { readonly id: number; readonly components: readonly number[]; readonly bbox: BBoxPt }

export interface InkAnalysis {
  readonly pageIndex: number;
  readonly units: readonly InkUnit[];
  readonly crossings: readonly Crossing[];
  readonly contacts: readonly Contact[];
  readonly components: readonly InkComponent[];
  readonly regions: readonly InkRegion[];
  /** emptySubpaths: subpaths of fills that enclose no area (they paint nothing, so they are not ink units). */
  readonly stats: { readonly reconstructed: number; readonly uncertain: number; readonly notReconstructed: number; readonly pairChecks: number; readonly emptySubpaths: number; readonly skeletons: number; readonly rasterPixels: number };
}

const PROVENANCE = (drawingOrder: number) => Object.freeze({
  geometry: 'reconstructed-from-outline' as const, penPoints: 'unavailable' as const, timing: 'unavailable' as const,
  pressure: 'unavailable' as const, penOrder: 'unavailable' as const, drawingOrder,
});

/** Every vertex of `inner` lies inside `outer` (a ring that only overlaps is not contained). */
function contains(outer: Float64Array, inner: Float64Array): boolean {
  if (Math.abs(signedArea(outer)) <= Math.abs(signedArea(inner))) return false;
  for (let i = 0; i < inner.length; i += 2) if (!pointInRing(outer, inner[i]!, inner[i + 1]!)) return false;
  return true;
}

/**
 * A fill paints nothing for a subpath that encloses no area (fewer than three points, or
 * all points on one line), so such a subpath is not ink. E3c: the real E2 export has one
 * single-point subpath in every stroke shape; before this rule each became a "complex"
 * unit without a centre-line. Counted in InkAnalysis.stats.emptySubpaths, never dropped
 * silently. Stroked paths are unaffected (a stroked dot still paints).
 */
function paintsNothing(shape: VectorShape, ring: Float64Array): boolean {
  return shape.paint === 'fill' && (ring.length < 6 || Math.abs(signedArea(ring)) < 1e-9);
}

/**
 * Groups the rings of each fill into outer rings with their holes (nesting by
 * full containment). Rings that merely overlap stay separate units: several
 * strokes drawn in one fill are kept apart, and the overlap is recorded later
 * as a crossing.
 */
function unitsOfShape(shape: VectorShape): { outer: number; holes: number[] }[] {
  const rings = shape.subpaths;
  const ink = rings.map((r) => !paintsNothing(shape, r));
  const depth = rings.map((r, i) => {
    let d = 0;
    for (let j = 0; j < rings.length; j++) {
      if (j === i || rings[j]!.length < 6 || !ink[j]) continue;
      if (contains(rings[j]!, r)) d++;
    }
    return d;
  });
  const out: { outer: number; holes: number[] }[] = [];
  rings.forEach((_, i) => { if (ink[i] && depth[i]! % 2 === 0) out.push({ outer: i, holes: [] }); });
  rings.forEach((r, i) => {
    if (!ink[i] || depth[i]! % 2 === 0) return;
    // attach to the smallest containing outer ring
    let best = -1, bestArea = Infinity;
    for (const u of out) {
      const o = rings[u.outer]!;
      const a = Math.abs(signedArea(o));
      if (contains(o, r) && a < bestArea) { best = out.indexOf(u); bestArea = a; }
    }
    if (best >= 0) out[best]!.holes.push(i);
  });
  return out;
}

/** Turning angle at each resampled ring point over a window (cap detection). */
function turning(ring: Float64Array, win: number): Float64Array {
  const m = ring.length / 2;
  const out = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    const a = (i - win + m) % m, b = (i + win) % m;
    const v1x = ring[2 * i]! - ring[2 * a]!, v1y = ring[2 * i + 1]! - ring[2 * a + 1]!;
    const v2x = ring[2 * b]! - ring[2 * i]!, v2y = ring[2 * b + 1]! - ring[2 * i + 1]!;
    out[i] = Math.abs(Math.atan2(v1x * v2y - v1y * v2x, v1x * v2x + v1y * v2y));
  }
  return out;
}

function chain(ring: Float64Array, from: number, to: number): Float64Array {
  const m = ring.length / 2;
  const len = ((to - from + m) % m) + 1;
  const out = new Float64Array(2 * len);
  for (let k = 0; k < len; k++) { const i = (from + k) % m; out[2 * k] = ring[2 * i]!; out[2 * k + 1] = ring[2 * i + 1]!; }
  return out;
}
function reversed(p: Float64Array): Float64Array {
  const m = p.length / 2;
  const out = new Float64Array(p.length);
  for (let i = 0; i < m; i++) { out[2 * i] = p[2 * (m - 1 - i)]!; out[2 * i + 1] = p[2 * (m - 1 - i) + 1]!; }
  return out;
}

interface Fit { centre: Float64Array; widths: number[] }

/**
 * Dynamic-time-warping alignment of two polylines with the same start and end
 * (the two sides of a stroke outline). Tolerates the drift between the outer
 * and inner side at corners. Returns the mean distance along the best path
 * and the aligned index pairs.
 */
function align(A: Float64Array, B: Float64Array, withPath: boolean): { cost: number; path: Array<[number, number]> } {
  const n = A.length / 2, m = B.length / 2;
  const D = new Float64Array(n * m).fill(Infinity);
  const L = new Uint16Array(n * m);
  const d = (i: number, j: number) => Math.hypot(A[2 * i]! - B[2 * j]!, A[2 * i + 1]! - B[2 * j + 1]!);
  D[0] = d(0, 0);
  L[0] = 1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      if (i === 0 && j === 0) continue;
      let best = Infinity, len = 0;
      if (i > 0 && D[(i - 1) * m + j]! < best) { best = D[(i - 1) * m + j]!; len = L[(i - 1) * m + j]!; }
      if (j > 0 && D[i * m + j - 1]! < best) { best = D[i * m + j - 1]!; len = L[i * m + j - 1]!; }
      if (i > 0 && j > 0 && D[(i - 1) * m + j - 1]! <= best) { best = D[(i - 1) * m + j - 1]!; len = L[(i - 1) * m + j - 1]!; }
      D[i * m + j] = best + d(i, j);
      L[i * m + j] = len + 1;
    }
  }
  const cost = D[n * m - 1]! / L[n * m - 1]!;
  const path: Array<[number, number]> = [];
  if (withPath) {
    let i = n - 1, j = m - 1;
    path.push([i, j]);
    while (i > 0 || j > 0) {
      const diag = i > 0 && j > 0 ? D[(i - 1) * m + j - 1]! : Infinity;
      const up = i > 0 ? D[(i - 1) * m + j]! : Infinity;
      const left = j > 0 ? D[i * m + j - 1]! : Infinity;
      if (diag <= up && diag <= left) { i--; j--; } else if (up <= left) i--; else j--;
      path.push([i, j]);
    }
    path.reverse();
  }
  return { cost, path };
}

/** Open stroke: split the outline at its two caps and align the two sides. */
function fitOpen(outer: Float64Array, estWidth: number): Fit | null {
  const P = perimeter(outer);
  const n = Math.max(32, Math.min(512, Math.round(P / Math.max(0.2, estWidth / 3))));
  const ring = resample(outer, n, true);
  const win = Math.max(1, Math.round((estWidth / 2) / (P / n)));
  const turn = turning(ring, win);
  // candidate ends: local maxima of turning, strongest first
  const cand: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = turn[i]!;
    let isMax = true;
    for (let d = 1; d <= win && isMax; d++) if (turn[(i + d) % n]! > t || turn[(i - d + n) % n]! > t) isMax = false;
    if (isMax) cand.push(i);
  }
  cand.sort((a, b) => turn[b]! - turn[a]!);
  const ends = cand.slice(0, 10);
  if (ends.length < 2) return null;
  const K = 24;
  let best: { score: number; i: number; j: number } | null = null;
  for (let a = 0; a < ends.length; a++) {
    for (let b = a + 1; b < ends.length; b++) {
      const i = ends[a]!, j = ends[b]!;
      const A = resample(chain(ring, i, j), K, false);
      const B = resample(reversed(chain(ring, j, i)), K, false);
      const score = align(A, B, false).cost;
      if (best === null || score < best.score) best = { score, i, j };
    }
  }
  if (best === null) return null;
  const sideA = chain(ring, best.i, best.j);
  const sideB = reversed(chain(ring, best.j, best.i));
  const len = (perimeter(sideA, false) + perimeter(sideB, false)) / 2;
  const k = Math.max(8, Math.min(160, Math.round(len / Math.max(0.25, estWidth / 2))));
  const A = resample(sideA, k, false), B = resample(sideB, k, false);
  const { path } = align(A, B, true);
  const mid: number[] = [];
  const widths: number[] = [];
  for (const [i, j] of path) {
    mid.push((A[2 * i]! + B[2 * j]!) / 2, (A[2 * i + 1]! + B[2 * j + 1]!) / 2);
    widths.push(Math.hypot(A[2 * i]! - B[2 * j]!, A[2 * i + 1]! - B[2 * j + 1]!));
  }
  // The two sides meet at the cap tips: trim half a width from each end.
  const w = median(widths);
  const full = Float64Array.from(mid);
  const cum = arcLengths(full, false);
  const total = cum[cum.length - 1]!;
  if (total <= w) return { centre: Float64Array.from([(full[0]! + full[full.length - 2]!) / 2, (full[1]! + full[full.length - 1]!) / 2]), widths };
  const keep = Math.max(2, k);
  const out = new Float64Array(2 * keep);
  for (let t = 0; t < keep; t++) {
    const [x, y] = pointAt(full, cum, w / 2 + ((total - w) * t) / (keep - 1), false);
    out[2 * t] = x;
    out[2 * t + 1] = y;
  }
  const inner = widths.length > 4 ? widths.slice(1, -1) : widths;
  return { centre: out, widths: inner };
}

/** Closed stroke (one hole): midline between the outer ring and the hole. */
function fitLoop(outer: Float64Array, hole: Float64Array, estWidth: number): Fit {
  const k = Math.max(16, Math.min(256, Math.round(perimeter(outer) / Math.max(0.25, estWidth / 2))));
  const o = resample(outer, k, true);
  const h = resample(hole, Math.max(k, 64), true);
  const mid: number[] = [];
  const widths: number[] = [];
  for (let t = 0; t < k; t++) {
    let bx = 0, by = 0, bd = Infinity;
    for (let s = 0; s < h.length / 2; s++) {
      const d = Math.hypot(o[2 * t]! - h[2 * s]!, o[2 * t + 1]! - h[2 * s + 1]!);
      if (d < bd) { bd = d; bx = h[2 * s]!; by = h[2 * s + 1]!; }
    }
    mid.push((o[2 * t]! + bx) / 2, (o[2 * t + 1]! + by) / 2);
    widths.push(bd);
  }
  return { centre: Float64Array.from(mid), widths };
}

/** Capsule polygons (one per segment plus round joints) around a centre-line. */
export function inflate(centre: Float64Array, width: number, closed: boolean): Float64Array[] {
  const h = width / 2;
  const m = centre.length / 2;
  const out: Float64Array[] = [];
  const circle = (x: number, y: number) => {
    const c = new Float64Array(24);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * Math.PI; c[2 * i] = x + h * Math.cos(a); c[2 * i + 1] = y + h * Math.sin(a); }
    return c;
  };
  for (let i = 0; i < m; i++) out.push(circle(centre[2 * i]!, centre[2 * i + 1]!));
  for (let i = 0; i < m - (closed ? 0 : 1); i++) {
    const j = (i + 1) % m;
    const ax = centre[2 * i]!, ay = centre[2 * i + 1]!, bx = centre[2 * j]!, by = centre[2 * j + 1]!;
    const L = Math.hypot(bx - ax, by - ay);
    if (L === 0) continue;
    const nx = (-(by - ay) / L) * h, ny = ((bx - ax) / L) * h;
    out.push(Float64Array.from([ax + nx, ay + ny, bx + nx, by + ny, bx - nx, by - ny, ax - nx, ay - ny]));
  }
  // One orientation for all pieces, so the nonzero rule gives their union (no cancellation).
  return out.map((p) => (signedArea(p) < 0 ? reversed(p) : p));
}

/** Intersection-over-union of the original outline and the re-inflated reconstruction. */
/**
 * Resolution: 8 pixels per stroke width, capped at IOU_MAX_PIXELS per unit. (E3a capped the
 * longer side at 160 pixels: about 2 pixels per width for a long thin real stroke, too coarse
 * to judge a fit; E3c-R.)
 */
const IOU_MAX_PIXELS = 120_000;
function iouOf(rings: Float64Array[], rule: 'nonzero' | 'evenodd', recon: Float64Array[], box: BBoxPt, width: number, budget?: { pixels: number }): number {
  const pad = width;
  const scale = Math.min(8 / Math.max(0.05, width), Math.sqrt(IOU_MAX_PIXELS / ((boxW(box) + 2 * pad) * (boxH(box) + 2 * pad))));
  const view = { x0: box.x0 - pad, y0: box.y0 - pad, scale, width: Math.max(1, Math.ceil((boxW(box) + 2 * pad) * scale)), height: Math.max(1, Math.ceil((boxH(box) + 2 * pad) * scale)) };
  if (budget !== undefined) budget.pixels += 2 * view.width * view.height;
  const a = coverage(rings, rule, view, 1);
  const b = coverage(recon, 'nonzero', view, 1);
  let inter = 0, uni = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]! >= 128, y = b[i]! >= 128;
    if (x && y) inter++;
    if (x || y) uni++;
  }
  return uni === 0 ? 0 : inter / uni;
}

/** Mean |distance of outline points to the centre-line - w/2|, relative to w (64 samples of the outer ring). */
function fitErrorOf(outer: Float64Array, centre: Float64Array, closed: boolean, w: number): number {
  const samples = resample(outer, 64, true);
  let err = 0;
  for (let i = 0; i < 64; i++) err += Math.abs(pointPolylineDist(samples[2 * i]!, samples[2 * i + 1]!, centre, closed) - w / 2);
  return err / 64 / Math.max(w, 1e-6);
}

/** Orients a centre-line by the stated heuristic: left-to-right when wider than tall, else top-to-bottom. */
function orient(c: Float64Array): Float64Array {
  const m = c.length / 2;
  if (m < 2) return c;
  const dx = c[2 * (m - 1)]! - c[0]!, dy = c[2 * (m - 1) + 1]! - c[1]!;
  const flip = Math.abs(dx) >= Math.abs(dy) ? dx < 0 : dy < 0;
  return flip ? reversed(c) : c;
}

export interface AnalyzeOptions {
  /** IoU at or above which a reconstruction counts as "reconstructed" (else "uncertain"). */
  readonly acceptIou?: number;
  /** Units wider than this (points) are fill regions (highlighter, shading), not strokes. */
  readonly maxStrokeWidth?: number;
  /** Region clustering gap as a multiple of the median unit height. */
  readonly regionGapFactor?: number;
  /** Lower-only overrides of INK_LIMITS. */
  readonly limits?: Partial<typeof INK_LIMITS>;
  /**
   * Default true (E3c-R): units with two or more holes, and units whose outline fit is not
   * "reconstructed", also get a raster-skeleton centre-line; it replaces the outline fit only
   * when it matches the ink better (higher IoU). false reproduces the E3a/E3c behaviour.
   * 'always' (measurement only): every outline unit uses its skeleton when one is found.
   */
  readonly skeleton?: boolean | 'always';
}

export function analyzeInk(page: PageVectors, opts: AnalyzeOptions = {}): InkAnalysis {
  const acceptIou = opts.acceptIou ?? 0.8;
  const maxStrokeWidth = opts.maxStrokeWidth ?? 8;
  const lim: Record<string, number> = { ...INK_LIMITS };
  for (const [k, v] of Object.entries(opts.limits ?? {})) {
    if (!(k in INK_LIMITS)) throw new TypeError(`unknown limit ${k}`);
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) lim[k] = Math.min(lim[k]!, v);
  }
  const L = lim as typeof INK_LIMITS;
  const units: InkUnit[] = [];
  let emptySubpaths = 0;
  const useSkeleton = opts.skeleton ?? true;
  const raster = { pixels: 0 };
  let skeletons = 0;
  const spend = () => { if (raster.pixels > L.maxRasterPixels) throw pdfLimit('ink-raster-pixels'); };
  for (const shape of page.shapes) {
    if (shape.paint === 'stroke') {
      // A stroked path already has a centre-line (the path itself) and a width.
      for (let k = 0; k < shape.subpaths.length; k++) {
        if (units.length >= L.maxUnits) throw pdfLimit('ink-units');
        const c = shape.subpaths[k]!;
        const box = bboxOf([c]);
        const w = shape.lineWidth;
        units.push(Object.freeze({
          id: units.length, shapeIndex: shape.index, subpaths: Object.freeze([k]), kind: 'stroke' as const,
          bbox: Object.freeze({ x0: box.x0 - w / 2, y0: box.y0 - w / 2, x1: box.x1 + w / 2, y1: box.y1 + w / 2 }),
          area: perimeter(c, shape.closed[k]!) * w, centreline: orient(c), closed: shape.closed[k]!,
          width: Object.freeze({ median: w, min: w, max: w }),
          quality: Object.freeze({ status: 'reconstructed' as const, iou: null, fitError: null }),
          method: 'path' as const,
          direction: Object.freeze({ basis: 'heuristic-left-to-right-then-top-to-bottom' as const, penDirection: 'unknown' as const, alternatives: 2 as const }),
          provenance: PROVENANCE(shape.index), colour: shape.strokeColor, alpha: shape.strokeAlpha,
        }));
      }
      continue;
    }
    for (const r of shape.subpaths) if (paintsNothing(shape, r)) emptySubpaths++;
    for (const g of unitsOfShape(shape)) {
      if (units.length >= L.maxUnits) throw pdfLimit('ink-units');
      const outer = shape.subpaths[g.outer]!;
      if (outer.length / 2 > L.maxRingPoints) throw pdfLimit('ink-ring-points');
      const holes = g.holes.map((h) => shape.subpaths[h]!);
      const rings = [outer, ...holes];
      const box = bboxOf([outer]);
      const area = Math.abs(signedArea(outer)) - holes.reduce((s, h) => s + Math.abs(signedArea(h)), 0);
      const P = perimeter(outer) + holes.reduce((s, h) => s + perimeter(h), 0);
      const est = P > 0 ? (2 * area) / P : 0; // width of a long thin band
      let kind: UnitKind;
      let fit: Fit | null = null;
      let closed = false;
      if (outer.length < 6 || area <= 0) kind = 'complex';
      else if (est > maxStrokeWidth) kind = 'fill-region';
      else if (holes.length === 0 && Math.max(boxW(box), boxH(box)) <= 3 * Math.max(est, 1e-6) && Math.max(boxW(box), boxH(box)) < 4 * maxStrokeWidth) kind = 'dot';
      else if (holes.length === 1) { kind = 'loop'; closed = true; fit = fitLoop(outer, holes[0]!, est); }
      else if (holes.length === 0) { kind = 'stroke'; fit = fitOpen(outer, est); }
      else kind = 'complex';

      let centre: Float64Array | null = null;
      let widths = { median: est, min: est, max: est };
      let quality: InkUnit['quality'] = { status: 'not-reconstructed', iou: null, fitError: null };
      let method: InkUnit['method'] = 'none';
      if (kind === 'dot') {
        method = 'dot';
        centre = Float64Array.from([(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2]);
        const d = Math.max(boxW(box), boxH(box));
        widths = { median: d, min: Math.min(boxW(box), boxH(box)), max: d };
        quality = { status: 'reconstructed', iou: null, fitError: null };
      } else if (fit !== null && fit.centre.length >= 2) {
        const w = median(fit.widths);
        centre = closed ? fit.centre : orient(fit.centre);
        widths = { median: w, min: Math.min(...fit.widths), max: Math.max(...fit.widths) };
        const iou = iouOf(rings, shape.fillRule, inflate(centre, w, closed), box, w, raster);
        spend();
        quality = { status: iou >= acceptIou ? 'reconstructed' : 'uncertain', iou, fitError: fitErrorOf(outer, centre, closed, w) };
        method = closed ? 'loop-midline' : 'two-sided';
      }
      // E3c-R: strokes with two or more loops, and fits that do not match the ink, get a
      // skeleton of the ink area; it is kept only where it matches the ink better.
      if (useSkeleton !== false && area > 0 && outer.length >= 6 && est <= maxStrokeWidth && kind !== 'dot' &&
        (useSkeleton === 'always' || kind === 'complex' || ((kind === 'stroke' || kind === 'loop') && quality.status !== 'reconstructed'))) {
        const sk = skeletonPath(rings, shape.fillRule, box, est);
        if (sk !== null) {
          raster.pixels += sk.pixels;
          spend();
          const iou = iouOf(rings, shape.fillRule, inflate(sk.path, est, false), box, est, raster);
          spend();
          if (useSkeleton === 'always' || quality.iou === null || iou > quality.iou) {
            centre = sk.path;
            closed = false;
            widths = { median: est, min: est, max: est };
            quality = { status: iou >= acceptIou ? 'reconstructed' : 'uncertain', iou, fitError: fitErrorOf(outer, centre, false, est) };
            method = 'skeleton';
            skeletons++;
          }
        }
      }
      units.push(Object.freeze({
        id: units.length, shapeIndex: shape.index, subpaths: Object.freeze([g.outer, ...g.holes]), kind, bbox: Object.freeze(box), area,
        centreline: centre, closed, width: Object.freeze(widths), quality: Object.freeze(quality), method,
        direction: Object.freeze(centre !== null && centre.length > 2 && !closed
          ? { basis: method === 'skeleton' ? 'heuristic-skeleton-walk' as const : 'heuristic-left-to-right-then-top-to-bottom' as const, penDirection: 'unknown' as const, alternatives: 2 as const }
          : { basis: 'none' as const, penDirection: 'unknown' as const, alternatives: 0 as const }),
        provenance: PROVENANCE(shape.index), colour: shape.fillColor, alpha: shape.fillAlpha,
      }));
    }
  }

  // Pairwise relations, bounded. Units are bucketed by a grid to avoid all-pairs work.
  let pairChecks = 0;
  const parent = units.map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
  const crossings: Crossing[] = [];
  const contacts: Contact[] = [];
  const geom = units.map((u) => u.centreline ?? resample(u.subpaths.length > 0 ? page.shapes[u.shapeIndex]!.subpaths[u.subpaths[0]!]! : new Float64Array(2), 64, true));
  const touchTol = (a: InkUnit, b: InkUnit) => (a.width.median + b.width.median) / 2 + 0.05;
  const cell = Math.max(4, median(units.map((u) => Math.max(boxW(u.bbox), boxH(u.bbox)))));
  const grid = new Map<string, number[]>();
  units.forEach((u, i) => {
    for (let gx = Math.floor(u.bbox.x0 / cell); gx <= Math.floor(u.bbox.x1 / cell); gx++) {
      for (let gy = Math.floor(u.bbox.y0 / cell); gy <= Math.floor(u.bbox.y1 / cell); gy++) {
        const k = `${gx},${gy}`;
        const list = grid.get(k);
        if (list === undefined) grid.set(k, [i]); else list.push(i);
      }
    }
  });
  const seen = new Set<number>();
  for (const list of grid.values()) {
    for (let x = 0; x < list.length; x++) {
      for (let y = x + 1; y < list.length; y++) {
        const i = list[x]!, j = list[y]!;
        const key = i * units.length + j;
        if (seen.has(key)) continue;
        seen.add(key);
        const a = units[i]!, b = units[j]!;
        if (boxGap(a.bbox, b.bbox) > touchTol(a, b)) continue;
        const ga = geom[i]!, gb = geom[j]!;
        pairChecks += (ga.length / 2) * (gb.length / 2);
        if (pairChecks > L.maxPairChecks) throw pdfLimit('ink-pair-checks');
        let near = false;
        let cross: [number, number] | null = null;
        const ma = ga.length / 2, mb = gb.length / 2;
        const ca = a.closed, cb = b.closed;
        for (let p = 0; p < ma && !near; p++) if (pointPolylineDist(ga[2 * p]!, ga[2 * p + 1]!, gb, cb) <= touchTol(a, b)) near = true;
        if (ma > 1 && mb > 1) {
          for (let p = 0; p < ma - (ca ? 0 : 1) && cross === null; p++) {
            const p2 = (p + 1) % ma;
            for (let q = 0; q < mb - (cb ? 0 : 1) && cross === null; q++) {
              const q2 = (q + 1) % mb;
              cross = segIntersect(ga[2 * p]!, ga[2 * p + 1]!, ga[2 * p2]!, ga[2 * p2 + 1]!, gb[2 * q]!, gb[2 * q + 1]!, gb[2 * q2]!, gb[2 * q2 + 1]!);
            }
          }
        }
        if (cross !== null) crossings.push(Object.freeze({ a: i, b: j, x: cross[0], y: cross[1] }));
        if (near || cross !== null) {
          parent[find(i)] = find(j);
          contacts.push(Object.freeze({ a: i, b: j, kind: cross !== null ? 'cross' as const : 'touch' as const }));
        }
      }
    }
  }
  const compMap = new Map<number, number[]>();
  units.forEach((_, i) => { const r = find(i); const l = compMap.get(r); if (l === undefined) compMap.set(r, [i]); else l.push(i); });
  const components: InkComponent[] = [...compMap.values()]
    .map((l) => l.sort((a, b) => a - b))
    .sort((a, b) => a[0]! - b[0]!)
    .map((l, id) => Object.freeze({ id, units: Object.freeze(l), bbox: Object.freeze(l.map((i) => units[i]!.bbox).reduce(unionBox)) }));

  // Regions: single-linkage clustering of components by box gap.
  const hMed = median(components.map((c) => boxH(c.bbox))) || 1;
  const gap = (opts.regionGapFactor ?? 2.5) * hMed;
  const rp = components.map((_, i) => i);
  const rfind = (i: number): number => { while (rp[i] !== i) { rp[i] = rp[rp[i]!]!; i = rp[i]!; } return i; };
  for (let i = 0; i < components.length; i++) {
    for (let j = i + 1; j < components.length; j++) {
      if (++pairChecks > L.maxPairChecks) throw pdfLimit('ink-pair-checks');
      if (boxGap(components[i]!.bbox, components[j]!.bbox) <= gap) rp[rfind(i)] = rfind(j);
    }
  }
  const regMap = new Map<number, number[]>();
  components.forEach((_, i) => { const r = rfind(i); const l = regMap.get(r); if (l === undefined) regMap.set(r, [i]); else l.push(i); });
  const regions: InkRegion[] = [...regMap.values()]
    .sort((a, b) => a[0]! - b[0]!)
    .map((l, id) => Object.freeze({ id, components: Object.freeze(l), bbox: Object.freeze(l.map((i) => components[i]!.bbox).reduce(unionBox)) }));

  const count = (s: ReconstructionStatus) => units.filter((u) => u.quality.status === s).length;
  return Object.freeze({
    pageIndex: page.pageIndex,
    units: Object.freeze(units),
    crossings: Object.freeze(crossings),
    contacts: Object.freeze(contacts.sort((x, y) => x.a - y.a || x.b - y.b)),
    components: Object.freeze(components),
    regions: Object.freeze(regions),
    stats: Object.freeze({ reconstructed: count('reconstructed'), uncertain: count('uncertain'), notReconstructed: count('not-reconstructed'), pairChecks, emptySubpaths, skeletons, rasterPixels: raster.pixels }),
  });
}
