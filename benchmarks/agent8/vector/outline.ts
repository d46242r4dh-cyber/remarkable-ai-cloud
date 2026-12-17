// Agent 8 (R8.4 Part D): turns SYNTHETIC ground-truth centre-lines into filled outline polygons in the style observed
// in E2 (one closed outline per stroke, even-odd fill, straight segments; optionally cubic curves), and writes them as
// in-memory PDFs with the Agent 8 test builder. Evaluation input only: this is not an extractor and is not proposed
// for production. No real handwriting, no device output.

import { buildPdf, E2_PAGE, type SynthPage, type SynthPdfOptions } from '../export/syntheticPdf.ts';

export type P2 = readonly [number, number];
export const PAGE_W = E2_PAGE[2]!; // 445 pt
export const PAGE_H = E2_PAGE[3]!; // 594 pt

/**
 * Closed outline around an open polyline (page space, y down): left offset forward, a round cap, right offset back,
 * a round cap. Joins use the averaged normal, limited to 2 × half-width (miter limit). `capSteps` points per cap.
 */
export function outlineOf(c: readonly P2[], width: number, capSteps = 6): P2[] {
  const h = width / 2;
  const pts = c.filter((p, i) => i === 0 || Math.hypot(p[0] - c[i - 1]![0], p[1] - c[i - 1]![1]) > 1e-6);
  if (pts.length === 1) {
    return Array.from({ length: 4 * capSteps }, (_, k) => { const a = (2 * Math.PI * k) / (4 * capSteps); return [pts[0]![0] + h * Math.cos(a), pts[0]![1] + h * Math.sin(a)] as P2; });
  }
  const seg = (i: number) => { const a = pts[i]!, b = pts[i + 1]!; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / L, (b[1] - a[1]) / L] as const; };
  const normalAt = (i: number): P2 => {
    const d0 = i > 0 ? seg(i - 1) : seg(0), d1 = i < pts.length - 1 ? seg(i) : seg(pts.length - 2);
    let nx = -(d0[1] + d1[1]), ny = d0[0] + d1[0];
    const L = Math.hypot(nx, ny);
    if (L < 1e-9) { nx = -d1[1]; ny = d1[0]; } else { nx /= L; ny /= L; }
    const cos = Math.max(0.5, nx * -d1[1] + ny * d1[0]); // miter length ≤ 2 h
    return [(nx * h) / cos, (ny * h) / cos];
  };
  const left: P2[] = [], right: P2[] = [];
  pts.forEach((p, i) => { const n = normalAt(i); left.push([p[0] + n[0], p[1] + n[1]]); right.push([p[0] - n[0], p[1] - n[1]]); });
  const cap = (p: P2, d: readonly [number, number]): P2[] => {
    // half circle from +normal to -normal through the direction d
    const a0 = Math.atan2(d[0], -d[1]);
    return Array.from({ length: capSteps - 1 }, (_, k) => { const a = a0 - (Math.PI * (k + 1)) / capSteps; return [p[0] + h * Math.cos(a), p[1] + h * Math.sin(a)] as P2; });
  };
  const end = seg(pts.length - 2), start = seg(0);
  return [...left, ...cap(pts[pts.length - 1]!, end), ...right.reverse(), ...cap(pts[0]!, [-start[0], -start[1]])];
}

const f = (v: number) => (Math.round(v * 1000) / 1000).toString();
const toUser = (p: P2): P2 => [p[0], PAGE_H - p[1]];

/** One filled shape per entry (each entry: its rings in page space). Straight segments, or cubic curves (Catmull-Rom). */
export function outlineContent(shapes: readonly (readonly (readonly P2[])[])[], curves = false, fill: 'f' | 'f*' = 'f*'): string {
  const ring = (r0: readonly P2[]): string => {
    const r = r0.map(toUser);
    if (!curves || r.length < 4) return `${r.map(([x, y], i) => `${f(x)} ${f(y)} ${i === 0 ? 'm' : 'l'}`).join(' ')} h`;
    const n = r.length, at = (i: number) => r[((i % n) + n) % n]!;
    let s = `${f(r[0]![0])} ${f(r[0]![1])} m`;
    for (let i = 0; i < n; i++) {
      const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
      const c1: P2 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2: P2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      s += ` ${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])} c`;
    }
    return `${s} h`;
  };
  return shapes.map((rings) => `q 0 0 0 RG 0 0 0 rg ${rings.map(ring).join(' ')} ${fill} Q`).join('\n');
}

/** `fill`: 'f*' (even-odd, the E2 style, default) or 'f' (nonzero; R8.5 renderer cross-check of exact ink). */
export interface OutlinePage { readonly shapes: readonly (readonly (readonly P2[])[])[]; readonly curves?: boolean; readonly fill?: 'f' | 'f*' }

/** In-memory PDF (E2 page size, Flate content, no fonts or images; optional orphan page object). */
export function outlinePdf(pages: readonly OutlinePage[], opt: SynthPdfOptions = {}): Uint8Array {
  const sp: SynthPage[] = pages.map((p) => ({ content: outlineContent(p.shapes, p.curves ?? false, p.fill ?? 'f*'), mediaBox: E2_PAGE, deflate: true }));
  return buildPdf(sp, { noFontOrImage: true, ...opt });
}
