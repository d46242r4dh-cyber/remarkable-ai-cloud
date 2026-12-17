// E3a: small, bounded geometry helpers over flat [x0, y0, x1, y1, ...] arrays.
import type { BBoxPt } from './vectorContent.ts';

export function bboxOf(rings: readonly Float64Array[]): BBoxPt {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) {
    for (let i = 0; i < r.length; i += 2) {
      if (r[i]! < x0) x0 = r[i]!;
      if (r[i]! > x1) x1 = r[i]!;
      if (r[i + 1]! < y0) y0 = r[i + 1]!;
      if (r[i + 1]! > y1) y1 = r[i + 1]!;
    }
  }
  return { x0, y0, x1, y1 };
}
export const unionBox = (a: BBoxPt, b: BBoxPt): BBoxPt => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
export const boxGap = (a: BBoxPt, b: BBoxPt): number => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));
export const boxW = (b: BBoxPt) => b.x1 - b.x0;
export const boxH = (b: BBoxPt) => b.y1 - b.y0;

/** Signed area (shoelace); positive for counter-clockwise in a y-up frame. */
export function signedArea(r: Float64Array): number {
  let a = 0;
  const m = r.length / 2;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    a += r[2 * i]! * r[2 * j + 1]! - r[2 * j]! * r[2 * i + 1]!;
  }
  return a / 2;
}
export function perimeter(r: Float64Array, closed = true): number {
  let p = 0;
  const m = r.length / 2;
  for (let i = 0; i < m - (closed ? 0 : 1); i++) {
    const j = (i + 1) % m;
    p += Math.hypot(r[2 * j]! - r[2 * i]!, r[2 * j + 1]! - r[2 * i + 1]!);
  }
  return p;
}
/** Even-odd point-in-ring test. */
export function pointInRing(r: Float64Array, x: number, y: number): boolean {
  let inside = false;
  const m = r.length / 2;
  for (let i = 0, j = m - 1; i < m; j = i++) {
    const xi = r[2 * i]!, yi = r[2 * i + 1]!, xj = r[2 * j]!, yj = r[2 * j + 1]!;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function pointSegDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const L = dx * dx + dy * dy;
  const t = L === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
export function pointPolylineDist(px: number, py: number, p: Float64Array, closed = false): number {
  const m = p.length / 2;
  if (m === 1) return Math.hypot(px - p[0]!, py - p[1]!);
  let d = Infinity;
  for (let i = 0; i < m - (closed ? 0 : 1); i++) {
    const j = (i + 1) % m;
    d = Math.min(d, pointSegDist(px, py, p[2 * i]!, p[2 * i + 1]!, p[2 * j]!, p[2 * j + 1]!));
  }
  return d;
}
/** Cumulative arc length at each vertex (closed adds the return edge as the last entry). */
export function arcLengths(r: Float64Array, closed: boolean): Float64Array {
  const m = r.length / 2;
  const out = new Float64Array(m + (closed ? 1 : 0));
  for (let i = 1; i < out.length; i++) {
    const a = i - 1, b = i % m;
    out[i] = out[i - 1]! + Math.hypot(r[2 * b]! - r[2 * a]!, r[2 * b + 1]! - r[2 * a + 1]!);
  }
  return out;
}
/** Point at arc length s along the polyline (closed rings wrap). */
export function pointAt(r: Float64Array, cum: Float64Array, s: number, closed: boolean): [number, number] {
  const total = cum[cum.length - 1]!;
  const m = r.length / 2;
  if (total === 0) return [r[0]!, r[1]!];
  if (closed) s = ((s % total) + total) % total;
  else s = Math.max(0, Math.min(total, s));
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid]! <= s) lo = mid; else hi = mid; }
  const a = lo % m, b = hi % m;
  const seg = cum[hi]! - cum[lo]!;
  const t = seg === 0 ? 0 : (s - cum[lo]!) / seg;
  return [r[2 * a]! + t * (r[2 * b]! - r[2 * a]!), r[2 * a + 1]! + t * (r[2 * b + 1]! - r[2 * a + 1]!)];
}
/** n points evenly spaced by arc length (closed: n distinct points around the ring). */
export function resample(r: Float64Array, n: number, closed: boolean): Float64Array {
  const cum = arcLengths(r, closed);
  const total = cum[cum.length - 1]!;
  const out = new Float64Array(2 * n);
  for (let i = 0; i < n; i++) {
    const s = closed ? (total * i) / n : n === 1 ? 0 : (total * i) / (n - 1);
    const [x, y] = pointAt(r, cum, s, closed);
    out[2 * i] = x;
    out[2 * i + 1] = y;
  }
  return out;
}
/** Proper intersection point of segments ab and cd, or null. */
export function segIntersect(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): [number, number] | null {
  const r1 = bx - ax, r2 = by - ay, s1 = dx - cx, s2 = dy - cy;
  const den = r1 * s2 - r2 * s1;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((cx - ax) * s2 - (cy - ay) * s1) / den;
  const u = ((cx - ax) * r2 - (cy - ay) * r1) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [ax + t * r1, ay + t * r2] : null;
}
export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
