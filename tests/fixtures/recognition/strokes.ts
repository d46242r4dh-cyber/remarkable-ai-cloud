// SYNTHETIC vector "handwriting" for region tests. Invented geometry only; no real notebook data.
import type { Stroke } from '../../../src/contracts/index.ts';

/** One small zig-zag "letter" (not straight, not long), seeded for variety. */
export function letter(x: number, y: number, seed = 0): Stroke {
  const pts = [0, 1, 2, 3, 4, 5].map((k) => ({ x: x + k * 2.5 + ((seed + k) % 3), y: y + (k % 2 === 0 ? 2 : 16) + ((seed * 7 + k) % 4) }));
  return { points: pts };
}
/** A "word" of n letters starting at (x, y), letters 18 px apart. */
export function word(x: number, y: number, n: number, seed = 0): Stroke[] {
  return Array.from({ length: n }, (_, i) => letter(x + i * 18, y, seed + i));
}
/** A line of words (gaps of 30 px between words). */
export function textLine(x: number, y: number, words: readonly number[], seed = 0): Stroke[] {
  const out: Stroke[] = [];
  let cx = x;
  words.forEach((n, i) => { out.push(...word(cx, y, n, seed + i * 5)); cx += n * 18 + 30; });
  return out;
}
export function straight(x1: number, y1: number, x2: number, y2: number, steps = 24): Stroke {
  return { points: Array.from({ length: steps + 1 }, (_, i) => ({ x: x1 + ((x2 - x1) * i) / steps, y: y1 + ((y2 - y1) * i) / steps })) };
}
export function table(x: number, y: number, rows: number, cols: number, cw = 120, ch = 50): Stroke[] {
  const out: Stroke[] = [];
  for (let r = 0; r <= rows; r++) out.push(straight(x, y + r * ch, x + cols * cw, y + r * ch));
  for (let c = 0; c <= cols; c++) out.push(straight(x + c * cw, y, x + c * cw, y + rows * ch));
  return out;
}
/** Axes (meeting at the bottom-left corner) plus a parabola-like curve and an axis label. */
export function graph(x: number, y: number, w = 400, h = 300): Stroke[] {
  const curve: Stroke = { points: Array.from({ length: 41 }, (_, i) => { const t = i / 40; return { x: x + 20 + t * (w - 40), y: y + 20 + (h - 40) * (4 * (t - 0.5) ** 2) }; }) };
  return [straight(x, y, x, y + h), straight(x, y + h, x + w, y + h), curve, letter(x + w - 20, y + h + 10, 3)];
}
export function circle(cx: number, cy: number, r: number): Stroke {
  return { points: Array.from({ length: 49 }, (_, i) => ({ x: cx + r * Math.cos((i / 48) * 2 * Math.PI), y: cy + r * Math.sin((i / 48) * 2 * Math.PI) })) };
}
/** a/b written as a stacked fraction. */
export function fraction(x: number, y: number): Stroke[] {
  return [letter(x + 10, y, 1), straight(x, y + 26, x + 40, y + 26, 8), letter(x + 10, y + 32, 2)];
}
/** "x = 3": a letter, two short parallel bars, a letter. */
export function equation(x: number, y: number): Stroke[] {
  return [letter(x, y, 4), straight(x + 30, y + 6, x + 50, y + 6, 6), straight(x + 30, y + 14, x + 50, y + 14, 6), letter(x + 62, y, 5)];
}

// P1d synthetic shapes.
/** A dense horizontal zig-zag (a scribbled-out word) over [x, x + w] around y. */
export function scribble(x: number, y: number, w: number, h = 16, turns = 10): Stroke {
  return { points: Array.from({ length: turns * 2 + 1 }, (_, i) => ({ x: i % 2 === 0 ? x : x + w, y: y + (i / (turns * 2)) * h })) };
}
/** A small raised stroke (superscript) after (x, y): half a letter's height, above the line's top. */
export function superscript(x: number, y: number): Stroke {
  return { points: [0, 1, 2, 3].map((k) => ({ x: x + k * 2, y: y - 6 + (k % 2) * 6 })) };
}
