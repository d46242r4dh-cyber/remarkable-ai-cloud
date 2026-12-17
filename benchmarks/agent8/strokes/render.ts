// Agent 8: deterministic SYNTHETIC stroke rendering into reMarkable-2 page coordinates
// (1404 x 1872, the size documented in src/contracts/device.ts). Output points have the same
// shape as the shared `Stroke` contract ({ points: { x, y, pressure? }[] }) without importing it,
// so these fixtures stay independent of production modules.
// SYNTHETIC APPROXIMATION ONLY: not human handwriting, not evidence of recognition accuracy.
import { glyph, type Pt } from './font.ts';

export const PAGE_WIDTH = 1404;
export const PAGE_HEIGHT = 1872;

export interface SynthPoint { readonly x: number; readonly y: number; readonly pressure: number }
export interface SynthStroke { readonly points: readonly SynthPoint[] }

export interface Style {
  /** Cap height in page pixels (a reMarkable 2 page is about 226 DPI; 40 px is about 4.5 mm). */
  readonly capHeight: number;
  /** Italic slant in degrees (positive leans right). */
  readonly slant: number;
  /** Extra gap between letters as a fraction of cap height. */
  readonly letterSpacing: number;
  /** Uniform random displacement of every point, in pixels (seeded). */
  readonly jitter: number;
  /** Baseline rotation in degrees (positive rises to the right). */
  readonly baselineAngle: number;
  readonly pressure: number;
  readonly seed: number;
}

export const DEFAULT_STYLE: Style = { capHeight: 48, slant: 0, letterSpacing: 0.25, jitter: 0, baselineAngle: 0, pressure: 0.6, seed: 1 };

export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/** Resample a polyline so consecutive points are at most `step` px apart (like a pen digitizer). */
function resample(pts: readonly Pt[], step: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    if (i === 0) { out.push(p); continue; }
    const q = pts[i - 1]!;
    const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    const n = Math.max(1, Math.ceil(d / step));
    for (let k = 1; k <= n; k++) out.push([q[0] + ((p[0] - q[0]) * k) / n, q[1] + ((p[1] - q[1]) * k) / n]);
  }
  return out;
}

export interface RenderedText { readonly strokes: SynthStroke[]; readonly bbox: { x: number; y: number; width: number; height: number }; readonly unsupported: string[] }

/**
 * Render text with its baseline starting at (x, baseline). Characters without a glyph are
 * skipped and reported in `unsupported` (never silently substituted).
 */
export function renderText(text: string, x: number, baseline: number, style: Partial<Style> = {}): RenderedText {
  const s = { ...DEFAULT_STYLE, ...style };
  const rand = prng(s.seed);
  const unit = s.capHeight / 6;
  const shear = Math.tan((s.slant * Math.PI) / 180);
  const rot = (-s.baselineAngle * Math.PI) / 180;
  const strokes: SynthStroke[] = [];
  const unsupported: string[] = [];
  let pen = 0;
  for (const ch of text) {
    const g = glyph(ch);
    if (g === null) { unsupported.push(ch); pen += 3 * unit; continue; }
    for (const st of g.strokes) {
      const placed: Pt[] = st.map(([gx, gy]) => {
        const lx = pen + gx * unit + (6 - gy) * unit * shear;
        const ly = (gy - 6) * unit;
        return [x + lx * Math.cos(rot) - ly * Math.sin(rot), baseline + lx * Math.sin(rot) + ly * Math.cos(rot)];
      });
      const pts = resample(placed, 6).map(([px, py]) => ({
        x: round1(Math.min(PAGE_WIDTH, Math.max(0, px + (rand() * 2 - 1) * s.jitter))),
        y: round1(Math.min(PAGE_HEIGHT, Math.max(0, py + (rand() * 2 - 1) * s.jitter))),
        pressure: round1(Math.min(1, Math.max(0.05, s.pressure + (rand() - 0.5) * 0.1))),
      }));
      strokes.push({ points: pts });
    }
    pen += (g.width + s.letterSpacing * 6) * unit;
  }
  return { strokes, bbox: boundsOf(strokes), unsupported };
}

export function boundsOf(strokes: readonly SynthStroke[]): { x: number; y: number; width: number; height: number } {
  const pts = strokes.flatMap((s) => s.points);
  if (pts.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: round1(Math.max(...xs) - x), height: round1(Math.max(...ys) - y) };
}

export type Decoration = 'strike' | 'scribble' | 'x-over' | 'underline' | 'double-underline' | 'box';

/** Extra strokes drawn over or around a bounding box (crossed-out, underlined, boxed). */
export function decorate(b: { x: number; y: number; width: number; height: number }, kind: Decoration, pressure = 0.6): SynthStroke[] {
  const line = (pts: Pt[]): SynthStroke => ({ points: resample(pts, 6).map(([x, y]) => ({ x: round1(x), y: round1(y), pressure })) });
  const { x, y, width: w, height: h } = b;
  switch (kind) {
    case 'strike': return [line([[x - 6, y + h * 0.5], [x + w + 6, y + h * 0.45]])];
    case 'scribble': {
      const pts: Pt[] = [];
      for (let i = 0; i <= 16; i++) pts.push([x + (w * i) / 16, i % 2 === 0 ? y + h * 0.15 : y + h * 0.85]);
      return [line(pts)];
    }
    case 'x-over': return [line([[x, y], [x + w, y + h]]), line([[x + w, y], [x, y + h]])];
    case 'underline': return [line([[x - 4, y + h + 10], [x + w + 4, y + h + 10]])];
    case 'double-underline': return [line([[x - 4, y + h + 10], [x + w + 4, y + h + 10]]), line([[x - 4, y + h + 20], [x + w + 4, y + h + 20]])];
    case 'box': return [line([[x - 14, y - 14], [x + w + 14, y - 14], [x + w + 14, y + h + 14], [x - 14, y + h + 14], [x - 14, y - 14]])];
  }
}

/** Every point finite and inside the page; every stroke has at least one point. */
export function validStrokes(strokes: readonly SynthStroke[]): boolean {
  return strokes.every((s) => s.points.length > 0 && s.points.every((p) =>
    Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= PAGE_WIDTH && p.y >= 0 && p.y <= PAGE_HEIGHT && p.pressure > 0 && p.pressure <= 1));
}
