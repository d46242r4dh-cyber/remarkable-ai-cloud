// E3a: bounded scanline rasterizer for polygons (the synthetic subset only).
// Experimental: it fills straight-edged rings with the even-odd or nonzero
// rule, with optional supersampling for anti-aliasing. It is not a PDF
// renderer; curves must already be flattened. Pure; no I/O.

import { pdfLimit } from './pdfSyntax.ts';

export const RASTER_LIMITS = Object.freeze({
  /** Pixels per output image (400 dpi on A4 is ~15.5 M). */
  maxPixels: 25_000_000,
  maxEdges: 4_000_000,
  maxSupersample: 4,
});

/** Maps page space (points) to pixels: px = (x - x0) * scale, py = (y - y0) * scale. */
export interface RasterView {
  readonly x0: number;
  readonly y0: number;
  /** Pixels per point. */
  readonly scale: number;
  readonly width: number;
  readonly height: number;
}

export type FillRule = 'nonzero' | 'evenodd';

export function checkView(view: RasterView, maxPixels: number = RASTER_LIMITS.maxPixels): void {
  if (!Number.isInteger(view.width) || !Number.isInteger(view.height) || view.width < 1 || view.height < 1) throw new RangeError('raster size');
  if (!(view.scale > 0) || !Number.isFinite(view.scale) || !Number.isFinite(view.x0) || !Number.isFinite(view.y0)) throw new RangeError('raster view');
  if (view.width * view.height > Math.min(maxPixels, RASTER_LIMITS.maxPixels)) throw pdfLimit('raster-pixels');
}

/**
 * Coverage (0..255) of the rings under `rule`, sampled at sub x sub points per
 * pixel. Returns a new array of width * height bytes.
 */
export function coverage(rings: readonly Float64Array[], rule: FillRule, view: RasterView, sub = 1): Uint8Array {
  checkView(view);
  if (!Number.isInteger(sub) || sub < 1 || sub > RASTER_LIMITS.maxSupersample) throw new RangeError('supersample');
  const { width, height } = view;
  // Edge list in pixel space: [xTop, yTop, yBottom, dxdy, dir]
  let count = 0;
  for (const r of rings) count += r.length / 2;
  if (count > RASTER_LIMITS.maxEdges) throw pdfLimit('raster-edges');
  const ex = new Float64Array(count), ey0 = new Float64Array(count), ey1 = new Float64Array(count), slope = new Float64Array(count);
  const dir = new Int8Array(count);
  let n = 0;
  for (const r of rings) {
    const m = r.length / 2;
    if (m < 2) continue;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      const xa = (r[2 * i]! - view.x0) * view.scale, ya = (r[2 * i + 1]! - view.y0) * view.scale;
      const xb = (r[2 * j]! - view.x0) * view.scale, yb = (r[2 * j + 1]! - view.y0) * view.scale;
      if (ya === yb) continue;
      const down = ya < yb;
      const yt = down ? ya : yb, yb2 = down ? yb : ya, xt = down ? xa : xb;
      if (yb2 <= 0 || yt >= height) continue;
      ex[n] = xt; ey0[n] = yt; ey1[n] = yb2; slope[n] = (down ? xb - xa : xa - xb) / (yb2 - yt); dir[n] = down ? 1 : -1;
      n++;
    }
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => ey0[a]! - ey0[b]!);
  const out = new Uint8Array(width * height);
  const acc = new Uint16Array(width);
  const xs: number[] = [];
  const ds: number[] = [];
  let active: number[] = [];
  let nextEdge = 0;
  const samples = sub * sub;
  for (let row = 0; row < height; row++) {
    acc.fill(0);
    let any = false;
    for (let k = 0; k < sub; k++) {
      const ys = row + (k + 0.5) / sub;
      while (nextEdge < n && ey0[order[nextEdge]!]! <= ys) active.push(order[nextEdge++]!);
      active = active.filter((e) => ey1[e]! > ys);
      if (active.length === 0) continue;
      xs.length = 0;
      ds.length = 0;
      for (const e of active) {
        if (ey0[e]! > ys) continue;
        xs.push(ex[e]! + (ys - ey0[e]!) * slope[e]!);
        ds.push(dir[e]!);
      }
      const idx = xs.map((_, i) => i).sort((a, b) => xs[a]! - xs[b]!);
      let wind = 0;
      for (let t = 0; t < idx.length; t++) {
        const before = wind;
        wind = rule === 'evenodd' ? wind ^ 1 : wind + ds[idx[t]!]!;
        const inside = rule === 'evenodd' ? before === 1 : before !== 0;
        if (!inside || t === 0) continue;
        span(xs[idx[t - 1]!]!, xs[idx[t]!]!);
      }
      function span(xa: number, xb: number) {
        let c0 = Math.ceil(xa * sub - 0.5);
        let c1 = Math.ceil(xb * sub - 0.5);
        if (c0 < 0) c0 = 0;
        if (c1 > width * sub) c1 = width * sub;
        for (let c = c0; c < c1; c++) acc[(c / sub) | 0]!++;
        if (c1 > c0) any = true;
      }
    }
    if (!any) continue;
    const base = row * width;
    for (let x = 0; x < width; x++) if (acc[x]! > 0) out[base + x] = Math.round((acc[x]! * 255) / samples);
  }
  return out;
}
