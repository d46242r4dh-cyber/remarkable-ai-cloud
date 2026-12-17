// Agent 8 (R8.4 Part E): SYNTHETIC rasterization comparison procedure for 96, 150, 200, 300 and 400 DPI.
// A small even-odd scanline filler is included ONLY as an evaluation reference, so the metrics can be checked here;
// Agent 1 owns the production rasterizer (src/extraction/raster.ts) and E3b's Windows.Data.Pdf comparison. Nothing
// runs on the owner's laptop. Rasterizes a WINDOW (crop) around each region, never needs a full page buffer.

import { outlineOf, PAGE_H, PAGE_W, type P2 } from '../vector/outline.ts';
import { polyDist, resampleLine, truthComponents, type TruthStroke } from '../vector/fixtures.ts';

export const DPIS = [96, 150, 200, 300, 400] as const;
export type Dpi = (typeof DPIS)[number];
export const PT_PER_INCH = 72;

/** Page bitmap geometry and memory for one DPI (E2 page 445 x 594 pt unless given). */
export function pageGeometry(dpi: number, wPt = PAGE_W, hPt = PAGE_H) {
  const s = dpi / PT_PER_INCH, w = Math.round(wPt * s), h = Math.round(hPt * s);
  return {
    dpi, scale: s, widthPx: w, heightPx: h, megapixels: (w * h) / 1e6,
    bytesGray8: w * h, bytesRgba: w * h * 4,
    /** 4 x 4 supersampled 8-bit accumulation buffer if a renderer keeps a full one (Agent 1's own rasterizer does not). */
    bytesGray8Super4: w * h * 16,
    aspectError: Math.abs(w / h - wPt / hPt) / (wPt / hPt),
  };
}

export interface Window { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number } // points
export interface Raster { readonly w: number; readonly h: number; readonly scale: number; readonly win: Window; readonly ink: Float32Array }

/** pt -> px within a window, and back (the coordinate mapping under test). */
export const toPx = (r: { scale: number; win: Window }, p: P2): P2 => [(p[0] - r.win.x0) * r.scale, (p[1] - r.win.y0) * r.scale];
export const toPt = (r: { scale: number; win: Window }, q: P2): P2 => [q[0] / r.scale + r.win.x0, q[1] / r.scale + r.win.y0];

/** Ink coverage (0..1) of even-odd filled rings in a window at a DPI, `sub` x `sub` samples per pixel. */
export function rasterize(rings: readonly (readonly P2[])[], dpi: number, win: Window, sub = 4): Raster {
  const scale = dpi / PT_PER_INCH, w = Math.max(1, Math.ceil((win.x1 - win.x0) * scale)), h = Math.max(1, Math.ceil((win.y1 - win.y0) * scale));
  if (w * h > 40_000_000) throw new RangeError('window too large');
  const ink = new Float32Array(w * h);
  const edges: [number, number, number, number][] = [];
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const a = toPx({ scale, win }, r[i]!), b = toPx({ scale, win }, r[(i + 1) % r.length]!);
    if (a[1] !== b[1]) edges.push([a[0], a[1], b[0], b[1]]);
  }
  const add = 1 / (sub * sub);
  for (let py = 0; py < h; py++) for (let sy = 0; sy < sub; sy++) {
    const y = py + (sy + 0.5) / sub;
    const xs: number[] = [];
    for (const [x0, y0, x1, y1] of edges) if ((y0 <= y && y < y1) || (y1 <= y && y < y0)) xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let sx = 0; sx < sub; sx++) {
        const off = (sx + 0.5) / sub;
        const from = Math.max(0, Math.ceil(xs[k]! - off)), to = Math.min(w - 1, Math.floor(xs[k + 1]! - off - 1e-9));
        for (let px = from; px <= to; px++) ink[py * w + px]! += add;
      }
    }
  }
  return { w, h, scale, win, ink };
}

/**
 * True ink of centre-line strokes: a sub-sample is ink if it lies within half the pen width of the centre-line (union of
 * capsules). Free of outline artefacts, so resolution effects can be separated from outline effects.
 */
export function rasterizeInk(strokes: readonly { centre: readonly P2[]; width: number }[], dpi: number, win: Window, sub = 4): Raster {
  const scale = dpi / PT_PER_INCH, w = Math.max(1, Math.ceil((win.x1 - win.x0) * scale)), h = Math.max(1, Math.ceil((win.y1 - win.y0) * scale));
  const W = w * sub, H = h * sub;
  if (W * H > 80_000_000) throw new RangeError('window too large');
  const hit = new Uint8Array(W * H);
  for (const s of strokes) {
    const r = (s.width / 2) * scale * sub;
    const pts = s.centre.map((p) => { const q = toPx({ scale, win }, p); return [q[0] * sub, q[1] * sub] as P2; });
    const segs = pts.length === 1 ? [[pts[0]!, pts[0]!]] : pts.slice(1).map((b, i) => [pts[i]!, b]);
    for (const [a, b] of segs as [P2, P2][]) {
      const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - r)), x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0]) + r));
      const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - r)), y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1]) + r));
      const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L2));
        if (Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy)) <= r) hit[y * W + x] = 1;
      }
    }
  }
  const ink = new Float32Array(w * h), add = 1 / (sub * sub);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (hit[y * W + x]) ink[Math.floor(y / sub) * w + Math.floor(x / sub)]! += add;
  return { w, h, scale, win, ink };
}

/** Greyscale value (0 black .. 255 white) of a pixel for ink of grey level `inkGrey` on white paper. */
export const grey = (coverage: number, inkGrey = 0) => 255 - Math.min(1, coverage) * (255 - inkGrey);

/** Connected components (8-connected) of pixels darker than `threshold`. */
export function rasterComponents(r: Raster, inkGrey = 0, threshold = 128): number {
  const on = (i: number) => grey(r.ink[i]!, inkGrey) < threshold;
  const seen = new Uint8Array(r.w * r.h);
  let n = 0;
  const stack: number[] = [];
  for (let i = 0; i < r.w * r.h; i++) {
    if (seen[i] || !on(i)) continue;
    n++; seen[i] = 1; stack.push(i);
    while (stack.length > 0) {
      const j = stack.pop()!, x = j % r.w, y = (j - x) / r.w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= r.w || Y >= r.h) continue;
        const k = Y * r.w + X;
        if (!seen[k] && on(k)) { seen[k] = 1; stack.push(k); }
      }
    }
  }
  return n;
}

/** Fraction of centre-line samples whose pixel reads as ink (stroke continuity). */
export function centrelineContinuity(r: Raster, strokes: readonly TruthStroke[], inkGrey = 0, threshold = 128): number {
  let hit = 0, n = 0;
  for (const s of strokes) for (const p of resampleLine(s.centre, 0.25)) {
    const [x, y] = toPx(r, p), xi = Math.floor(x), yi = Math.floor(y);
    if (xi < 0 || yi < 0 || xi >= r.w || yi >= r.h) continue;
    n++;
    if (grey(r.ink[yi * r.w + xi]!, inkGrey) < threshold) hit++;
  }
  return n === 0 ? 0 : hit / n;
}

/** Ink-mask IoU between two rasters of the same window (renderer cross-check, Agent 1 E3 criterion 2). */
export function maskIoU(a: Raster, b: Raster, threshold = 0.5): number {
  if (a.w !== b.w || a.h !== b.h) throw new RangeError('different sizes');
  let i = 0, u = 0;
  for (let k = 0; k < a.ink.length; k++) { const x = a.ink[k]! >= threshold, y = b.ink[k]! >= threshold; if (x && y) i++; if (x || y) u++; }
  return u === 0 ? 1 : i / u;
}

export function windowOf(strokes: readonly TruthStroke[], marginPt = 2): Window {
  const xs = strokes.flatMap((s) => s.centre.map((p) => p[0])), ys = strokes.flatMap((s) => s.centre.map((p) => p[1]));
  return { x0: Math.max(0, Math.min(...xs) - marginPt), y0: Math.max(0, Math.min(...ys) - marginPt), x1: Math.min(PAGE_W, Math.max(...xs) + marginPt), y1: Math.min(PAGE_H, Math.max(...ys) + marginPt) };
}

export interface RegionRasterScore {
  readonly dpi: number;
  /** Continuity with the fixed threshold (grey < 128). */
  readonly continuity: number;
  /** Continuity with an ink-relative threshold (midway between paper and the ink's grey level). */
  readonly continuityAdaptive: number;
  /** Ink components: truth (outlines touching), at this DPI, and at the 600 DPI reference (ink-relative threshold). */
  readonly components: { readonly truth: number; readonly raster: number; readonly reference600: number };
  /** Height of the region's ink in pixels (small symbols, superscripts, labels). */
  readonly heightPx: number;
  /** IoU of the even-odd filled OUTLINE raster against the true ink at this DPI (outline self-overlap holes lower it). */
  readonly outlineVsInkIoU: number;
  /** Thinnest stroke width in pixels. */
  readonly minStrokePx: number;
  /** Max round-trip error of the pt -> px -> pt mapping over the region's points, in pt. */
  readonly mappingErrPt: number;
}

export const REFERENCE_DPI = 600;
export const adaptiveThreshold = (inkGrey: number) => (255 + inkGrey) / 2;

export function scoreRegion(strokes: readonly TruthStroke[], dpi: number, inkGrey = 0, win = windowOf(strokes)): RegionRasterScore {
  const rings = strokes.map((s) => outlineOf(s.centre, s.width));
  const r = rasterizeInk(strokes, dpi, win);
  const ref = rasterizeInk(strokes, REFERENCE_DPI, win);
  const outline = rasterize(rings, dpi, win);
  const t = adaptiveThreshold(inkGrey);
  let err = 0;
  for (const s of strokes) for (const p of s.centre) { const q = toPt(r, toPx(r, p)); err = Math.max(err, Math.hypot(q[0] - p[0], q[1] - p[1])); }
  const ys = strokes.flatMap((s) => s.centre.map((p) => p[1]));
  return {
    dpi, continuity: centrelineContinuity(r, strokes, inkGrey), continuityAdaptive: centrelineContinuity(r, strokes, inkGrey, t),
    components: { truth: truthComponents(strokes), raster: rasterComponents(r, inkGrey, t), reference600: rasterComponents(ref, inkGrey, t) },
    outlineVsInkIoU: maskIoU(outline, r),
    heightPx: (Math.max(...ys) - Math.min(...ys)) * r.scale,
    minStrokePx: Math.min(...strokes.map((s) => s.width)) * r.scale,
    mappingErrPt: err,
  };
}

export { polyDist };
