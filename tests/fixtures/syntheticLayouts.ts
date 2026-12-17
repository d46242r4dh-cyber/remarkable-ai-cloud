// E3a synthetic page layouts for segmentation tests (SYNTHETIC ONLY).
import { PageBuilder, type Pt } from './syntheticHandwriting.ts';

export const SIZE = 24;
export const W = SIZE * 0.07;

export function paragraph(b: PageBuilder, x: number, y: number, lines: readonly string[], column = 0, size = SIZE): void {
  const r = b.region('text', column);
  lines.forEach((t, k) => { const line = b.newLine(); b.text(t, x, y + k * size * 2, size, r, { line, seed: k + 1 }); });
}
/** base glyphs, then a raised (superscript) or lowered (subscript) smaller script right after. */
export function script(b: PageBuilder, x: number, y: number, base: string, s: string, kind: 'superscript' | 'subscript', region: number, line: number): number {
  const end = b.text(base, x, y, SIZE, region, { line });
  const baseline = kind === 'superscript' ? y - SIZE * 0.45 : y + SIZE * 0.3;
  return b.text(s, end - SIZE * 0.05, baseline, SIZE * 0.55, region, { role: kind, line, width: W * 0.8 });
}
/** A stacked fraction: numerator over a bar over denominator; returns the end x. */
export function fraction(b: PageBuilder, x: number, y: number, num: string, den: string, region: number, line: number): number {
  const barY = y - SIZE * 0.4;
  const nEnd = b.text(num, x + SIZE * 0.15, barY - SIZE * 0.25, SIZE * 0.8, region, { role: 'numerator', line });
  const dEnd = b.text(den, x + SIZE * 0.15, barY + SIZE * 0.85, SIZE * 0.8, region, { role: 'denominator', line });
  const end = Math.max(nEnd, dEnd);
  b.free([[x, barY], [end, barY]], W, 'fraction-bar', region, line);
  return end + SIZE * 0.3;
}
export function strikeThrough(b: PageBuilder, x0: number, x1: number, y: number, region: number, line: number, zigzag = false): void {
  if (!zigzag) { b.free([[x0 - 3, y], [x1 + 3, y + 1]], W, 'strike', region, line); return; }
  const pts: Pt[] = [];
  for (let k = 0; k <= 8; k++) pts.push([x0 + ((x1 - x0) * k) / 8, y + (k % 2 === 0 ? -SIZE * 0.2 : SIZE * 0.2)]);
  b.free(pts, W, 'strike', region, line);
}
export function rectangle(b: PageBuilder, x: number, y: number, w: number, h: number, region: number): void {
  b.free([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], W, 'diagram', region, -1, true);
}
export function circle(b: PageBuilder, cx: number, cy: number, r: number, region: number): void {
  const pts: Pt[] = [];
  for (let k = 0; k < 32; k++) pts.push([cx + r * Math.cos((k / 32) * 2 * Math.PI), cy + r * Math.sin((k / 32) * 2 * Math.PI)]);
  b.free(pts, W, 'diagram', region, -1, true);
}
export function graph(b: PageBuilder, x: number, y: number, w: number, h: number, region: number): void {
  b.free([[x, y + h], [x + w, y + h]], W, 'graph', region); // x axis
  b.free([[x, y + h], [x, y]], W, 'graph', region); // y axis
  const curve: Pt[] = [];
  for (let k = 0; k <= 30; k++) { const t = k / 30; curve.push([x + 8 + t * (w - 16), y + h - 8 - (h - 20) * t * t]); }
  b.free(curve, W, 'graph', region);
  for (let k = 1; k <= 3; k++) b.free([[x + (w * k) / 4, y + h - 4], [x + (w * k) / 4, y + h + 4]], W, 'graph', region); // ticks cross the axis
}
