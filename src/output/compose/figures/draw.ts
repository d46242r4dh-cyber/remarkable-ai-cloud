// Figure drawing (Agent 2, P1c section D): turns a VALIDATED figure into vector primitives in
// figure-local coordinates (points; origin bottom-left, y up). Pure and deterministic.
// Monochrome by design (e-ink): series differ by dash pattern and marker, never by colour.
import { encodeText, runWidth } from '../pdf/fonts.ts';
import { layoutMath } from '../pdf/mathLayout.ts';
import type { CircuitComponent, CircuitFigure, Figure, FreeBodyFigure, GraphFigure, MotionGraphFigure, Point, ProcessFigure, PunnettFigure, TableFigure, VectorFigure } from './spec.ts';
import { NAMED_DIRECTIONS, combineGametes } from './spec.ts';

export type Dash = 'solid' | 'dashed' | 'dotted' | 'dash-dot';
export type TextFont = 'regular' | 'bold' | 'italic';
export type DrawItem =
  | { readonly k: 'path'; readonly pts: readonly Point[]; readonly width: number; readonly gray?: number; readonly dash?: Dash; readonly closed?: boolean; readonly fill?: number }
  | { readonly k: 'circle'; readonly cx: number; readonly cy: number; readonly r: number; readonly width: number; readonly fill?: number }
  /** Plain text; x is the left edge and y the baseline. */
  | { readonly k: 'text'; readonly x: number; readonly y: number; readonly text: string; readonly size: number; readonly font: TextFont; readonly gray?: number }
  /** A short LaTeX label typeset by the maths layout; x is the left edge and y the baseline. */
  | { readonly k: 'math'; readonly x: number; readonly y: number; readonly latex: string; readonly size: number };

export interface DrawnPart { readonly width: number; readonly height: number; readonly items: readonly DrawItem[] }
export interface DrawnFigure { readonly parts: readonly DrawnPart[]; readonly notes: readonly string[] }

export const DASHES: readonly Dash[] = ['solid', 'dashed', 'dotted', 'dash-dot'];
export const DASH_NAMES: Readonly<Record<Dash, string>> = { solid: 'solid', dashed: 'dashed', dotted: 'dotted', 'dash-dot': 'dash-dot' };
/** Tallest single part before tables split and other figures are scaled down by the renderer. */
export const MAX_PART_HEIGHT = 400;

// ---------------------------------------------------------------------------------------------
// Text helpers.

const isMath = (s: string) => s.length > 2 && s.startsWith('$') && s.endsWith('$');
export function measure(text: string, size: number, font: TextFont = 'regular'): number {
  if (isMath(text)) {
    const m = layoutMath(text.slice(1, -1), size, 10_000);
    return m.fallback ? measure(text.slice(1, -1), size, 'italic') : Math.max(0, ...m.lines.map((l) => l.width));
  }
  return encodeText(text, font).reduce((w, r) => w + runWidth(r, size), 0);
}

function wrap(text: string, size: number, font: TextFont, maxWidth: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const word of text.split(' ')) {
    const next = cur.length === 0 ? word : `${cur} ${word}`;
    if (cur.length > 0 && measure(next, size, font) > maxWidth) { out.push(cur); cur = word; } else cur = next;
  }
  if (cur.length > 0) out.push(cur);
  // A single over-long word is split by characters so nothing runs past the edge.
  return out.flatMap((l) => {
    if (measure(l, size, font) <= maxWidth) return [l];
    const parts: string[] = [];
    let p = '';
    for (const ch of l) { if (p.length > 0 && measure(p + ch, size, font) > maxWidth) { parts.push(p); p = ch; } else p += ch; }
    if (p.length > 0) parts.push(p);
    return parts;
  });
}

class Canvas {
  readonly items: DrawItem[] = [];
  readonly width: number;
  constructor(width: number) { this.width = width; }
  path(pts: readonly Point[], width = 0.8, opts: { gray?: number; dash?: Dash; closed?: boolean; fill?: number } = {}) {
    this.items.push({ k: 'path', pts, width, ...opts });
  }
  line(x1: number, y1: number, x2: number, y2: number, width = 0.8, opts: { gray?: number; dash?: Dash } = {}) { this.path([[x1, y1], [x2, y2]], width, opts); }
  circle(cx: number, cy: number, r: number, width = 0.8, fill?: number) { this.items.push({ k: 'circle', cx, cy, r, width, ...(fill === undefined ? {} : { fill }) }); }
  arrow(x1: number, y1: number, x2: number, y2: number, width = 1.1, dash: Dash = 'solid', head = 6) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 1e-6) { this.circle(x1, y1, 1.6, width, 0); return; }
    const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    const h = Math.min(head, len * 0.6);
    const bx = x2 - ux * h, by = y2 - uy * h;
    this.path([[x1, y1], [bx, by]], width, { dash });
    this.path([[x2, y2], [bx - uy * h * 0.38, by + ux * h * 0.38], [bx + uy * h * 0.38, by - ux * h * 0.38]], 0.5, { closed: true, fill: 0 });
  }
  /** Places a label anchored at (x, y); clamps it inside the figure width. Returns its box. */
  text(text: string, x: number, y: number, size = 7.5, anchor: 'start' | 'middle' | 'end' = 'start', font: TextFont = 'regular', gray?: number) {
    const w = measure(text, size, font);
    let left = anchor === 'start' ? x : anchor === 'middle' ? x - w / 2 : x - w;
    left = Math.max(0, Math.min(this.width - w, left));
    if (isMath(text)) {
      const m = layoutMath(text.slice(1, -1), size, 10_000);
      if (!m.fallback) { this.items.push({ k: 'math', x: left, y, latex: text.slice(1, -1), size }); return { x: left, y, w, h: size }; }
      this.items.push({ k: 'text', x: left, y, text: text.slice(1, -1), size, font: 'italic', ...(gray === undefined ? {} : { gray }) });
      return { x: left, y, w, h: size };
    }
    this.items.push({ k: 'text', x: left, y, text, size, font, ...(gray === undefined ? {} : { gray }) });
    return { x: left, y, w, h: size };
  }
}

// ---------------------------------------------------------------------------------------------
// Axes.

export function niceStep(range: number, target = 5): number {
  if (!(range > 0) || !Number.isFinite(range)) return 1;
  const raw = range / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

export interface Scale { readonly min: number; readonly max: number; readonly ticks: readonly number[]; readonly step: number }

export function axisScale(dataMin: number, dataMax: number, fixedMin?: number, fixedMax?: number): Scale {
  let lo = fixedMin ?? dataMin, hi = fixedMax ?? dataMax;
  if (!(hi > lo)) { const pad = Math.abs(lo) > 0 ? Math.abs(lo) * 0.5 : 1; lo -= fixedMin === undefined ? pad : 0; hi += fixedMax === undefined ? pad : 0; if (!(hi > lo)) hi = lo + 1; }
  const step = niceStep(hi - lo);
  if (fixedMin === undefined) lo = Math.floor(lo / step + 1e-9) * step;
  if (fixedMax === undefined) hi = Math.ceil(hi / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6 && ticks.length < 50; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return { min: lo, max: hi, ticks, step };
}

export function formatTick(v: number, step: number): string {
  if (v === 0) return '0';
  if (Math.abs(v) >= 1e6 || Math.abs(step) < 1e-4) return v.toExponential(1).replace('e+', 'e');
  const decimals = Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9) + (step / 10 ** Math.floor(Math.log10(step) + 1e-9) === 2.5 ? 1 : 0)));
  return v.toFixed(decimals).replace('-', '−');
}

const axisTitle = (label: string, unit?: string) => (unit === undefined || unit === '' ? label : `${label} (${unit})`);

// ---------------------------------------------------------------------------------------------
// Graphs.

function drawGraph(g: GraphFigure, W: number): DrawnPart {
  const c = new Canvas(W);
  const xs = g.series.flatMap((s) => s.points.map((p) => p[0])).concat((g.marks ?? []).map((m) => m.x));
  const ys = g.series.flatMap((s) => s.points.map((p) => p[1])).concat((g.marks ?? []).map((m) => m.y));
  const sx = axisScale(Math.min(...xs), Math.max(...xs), g.x.min, g.x.max);
  const sy = axisScale(Math.min(...ys), Math.max(...ys), g.y.min, g.y.max);
  const yTickLabels = sy.ticks.map((t) => formatTick(t, sy.step));
  const left = Math.max(...yTickLabels.map((t) => measure(t, 7))) + 8;
  const legend = g.series.length > 1 || (g.series[0] !== undefined && g.series[0].label !== g.y.label);
  const legendH = legend ? g.series.length * 10 + 2 : 0;
  const x0 = left, x1 = W - 10;
  const plotBottom = legendH + 26, plotTop = plotBottom + 160;
  const H = plotTop + 16;
  const X = (v: number) => x0 + ((v - sx.min) / (sx.max - sx.min)) * (x1 - x0);
  const Y = (v: number) => plotBottom + ((v - sy.min) / (sy.max - sy.min)) * (plotTop - plotBottom);
  // Grid, zero axes, frame, ticks.
  for (const t of sx.ticks) c.line(X(t), plotBottom, X(t), plotTop, 0.3, { gray: 0.7, dash: 'dotted' });
  for (const t of sy.ticks) c.line(x0, Y(t), x1, Y(t), 0.3, { gray: 0.7, dash: 'dotted' });
  if (sy.min < 0 && sy.max > 0) c.line(x0, Y(0), x1, Y(0), 0.7, { gray: 0.35 });
  if (sx.min < 0 && sx.max > 0) c.line(X(0), plotBottom, X(0), plotTop, 0.7, { gray: 0.35 });
  c.path([[x0, plotBottom], [x1, plotBottom], [x1, plotTop], [x0, plotTop]], 0.6, { closed: true });
  for (const t of sx.ticks) { c.line(X(t), plotBottom, X(t), plotBottom - 3, 0.6); c.text(formatTick(t, sx.step), X(t), plotBottom - 11, 7, 'middle'); }
  for (const [i, t] of sy.ticks.entries()) { c.line(x0, Y(t), x0 - 3, Y(t), 0.6); c.text(yTickLabels[i]!, x0 - 5, Y(t) - 2.5, 7, 'end'); }
  c.text(axisTitle(g.y.label, g.y.unit), x0, plotTop + 6, 8, 'start', 'italic');
  c.text(axisTitle(g.x.label, g.x.unit), x1, plotBottom - 22, 8, 'end', 'italic');
  // Series.
  g.series.forEach((s, k) => {
    const pts = s.points.map(([x, y]) => [X(x), Y(y)] as Point);
    if (s.style === 'points' || pts.length === 1) pts.forEach(([px, py]) => marker(c, k, px, py));
    else c.path(pts, 1.2, { dash: DASHES[k]! });
  });
  for (const m of g.marks ?? []) {
    c.circle(X(m.x), Y(m.y), 2, 0.6, 0);
    const right = X(m.x) + 4 + measure(m.label, 7) > x1;
    c.text(m.label, right ? X(m.x) - 4 : X(m.x) + 4, Math.min(Y(m.y) + 4, plotTop - 8), 7, right ? 'end' : 'start');
  }
  if (legend) g.series.forEach((s, k) => {
    const y = legendH - 8 - k * 10;
    if (s.style === 'points') marker(c, k, x0 + 9, y + 2.5); else c.line(x0, y + 2.5, x0 + 18, y + 2.5, 1.2, { dash: DASHES[k]! });
    c.text(s.label, x0 + 24, y, 7.5);
  });
  return { width: W, height: H, items: c.items };
}

function marker(c: Canvas, k: number, x: number, y: number) {
  switch (k % 4) {
    case 0: c.circle(x, y, 1.8, 0.6, 0); return;
    case 1: c.circle(x, y, 2, 0.7); return;
    case 2: c.path([[x - 2, y - 2], [x + 2, y - 2], [x + 2, y + 2], [x - 2, y + 2]], 0.7, { closed: true }); return;
    default: c.line(x - 2, y - 2, x + 2, y + 2, 0.7); c.line(x - 2, y + 2, x + 2, y - 2, 0.7);
  }
}

const MOTION_SYMBOL: Readonly<Record<MotionGraphFigure['quantity'], string>> = { displacement: 's', distance: 'd', velocity: 'v', speed: 'v', acceleration: 'a' };

export function motionAsGraph(m: MotionGraphFigure): GraphFigure {
  const label = `${m.quantity} ${MOTION_SYMBOL[m.quantity]}`;
  return { kind: 'graph', title: m.title, x: { label: 'time t', unit: m.timeUnit }, y: { label, unit: m.valueUnit }, series: [{ label, points: m.points }] };
}

// ---------------------------------------------------------------------------------------------
// Free-body diagrams.

function drawFreeBody(f: FreeBodyFigure, W: number): { part: DrawnPart; notes: string[] } {
  const c = new Canvas(W);
  const notes: string[] = [];
  const H = 220, cx = W / 2, cy = H / 2, half = 18, maxL = 70;
  const label = f.object !== undefined && measure(f.object, 7) <= 2 * half - 4 ? f.object : undefined;
  c.path([[cx - half, cy - half], [cx + half, cy - half], [cx + half, cy + half], [cx - half, cy + half]], 0.9, { closed: true, fill: 0.92 });
  if (label !== undefined) c.text(label, cx, cy - 2.5, 7, 'middle');
  const scaled = f.forces.every((x) => x.magnitude !== undefined);
  const maxMag = Math.max(0, ...f.forces.map((x) => x.magnitude ?? 0));
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  let enlarged = false;
  for (const force of f.forces) {
    const deg = typeof force.direction === 'number' ? force.direction : NAMED_DIRECTIONS[force.direction]!;
    const rad = (deg * Math.PI) / 180, ux = Math.cos(rad), uy = Math.sin(rad);
    const exit = half / Math.max(Math.abs(ux), Math.abs(uy));
    let L = maxL;
    if (scaled) {
      if (force.magnitude === 0 || maxMag === 0) { notes.push(`${force.label} has zero magnitude and is not drawn.`); continue; }
      L = (maxL * force.magnitude!) / maxMag;
      if (L < 9) { L = 9; enlarged = true; }
    }
    const sx = cx + ux * exit, sy = cy + uy * exit, ex = sx + ux * L, ey = sy + uy * L;
    c.arrow(sx, sy, ex, ey, 1.3);
    const text = withValue(force.label, force.magnitude === undefined ? '' : `${fmtValue(force.magnitude)}${force.unit === undefined ? '' : ` ${force.unit}`}`);
    const anchor = ux > 0.3 ? 'start' : ux < -0.3 ? 'end' : 'middle';
    const lx = ex + ux * 5;
    let ly = ey + uy * 5 + (uy < -0.3 ? -8 : uy > 0.3 ? 2 : -3);
    const w = measure(text, 7.5);
    const box = () => { const left = anchor === 'start' ? lx : anchor === 'middle' ? lx - w / 2 : lx - w; return { x: left, y: ly, w, h: 9 }; };
    for (let tries = 0; tries < 6 && placed.some((p) => overlaps(p, box())); tries++) ly -= 10;
    placed.push(box());
    c.text(text, lx, ly, 7.5, anchor);
  }
  if (f.object !== undefined && label === undefined) c.text(`Object: ${f.object}`, 0, 4, 7.5, 'start', 'italic');
  if (scaled) notes.push('Arrow lengths are proportional to the stated magnitudes.');
  if (enlarged) notes.push('The smallest forces are drawn longer than scale so that they stay visible.');
  return { part: { width: W, height: H, items: c.items }, notes };
}

const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Up to 6 significant figures; plain decimals from 1e-6 to 1e9, otherwise exponent form. */
export const fmtValue = (n: number) => (n !== 0 && (Math.abs(n) >= 1e9 || Math.abs(n) < 1e-6) ? n.toExponential(3).replace(/\.?0+e/, 'e').replace('e+', 'e') : String(Number(n.toPrecision(6))));

/** "label = value": a maths label ($...$) keeps the value inside the maths as literal text. */
export function withValue(label: string, value: string): string {
  if (value === '') return label;
  return isMath(label) ? `$${label.slice(1, -1)}\\text{ = ${value.replace(/[{}\\$]/g, '')}}$` : `${label} = ${value}`;
}

// ---------------------------------------------------------------------------------------------
// Vector diagrams (equal scale on both axes).

function drawVectors(v: VectorFigure, W: number): { part: DrawnPart; notes: string[] } {
  const c = new Canvas(W);
  const segs = v.vectors.map((x) => { const [fx, fy] = x.from ?? [0, 0]; return { label: x.label, x1: fx, y1: fy, x2: fx + x.x, y2: fy + x.y, dash: 'solid' as Dash }; });
  if (v.resultant !== undefined) {
    const rx = v.vectors.reduce((s, x) => s + x.x, 0), ry = v.vectors.reduce((s, x) => s + x.y, 0);
    segs.push({ label: `${v.resultant.label} = (${fmtValue(rx)}, ${fmtValue(ry)})`, x1: 0, y1: 0, x2: rx, y2: ry, dash: 'dashed' });
  }
  const xs = [0, ...segs.flatMap((s) => [s.x1, s.x2])], ys = [0, ...segs.flatMap((s) => [s.y1, s.y2])];
  let sx = axisScale(Math.min(...xs), Math.max(...xs)), sy = axisScale(Math.min(...ys), Math.max(...ys));
  // One step for both axes so that angles and lengths are true.
  const step = Math.max(sx.step, sy.step);
  sx = axisScale(Math.floor(sx.min / step) * step, Math.ceil(sx.max / step) * step, Math.floor(sx.min / step) * step, Math.ceil(sx.max / step) * step);
  sy = axisScale(Math.floor(sy.min / step) * step, Math.ceil(sy.max / step) * step, Math.floor(sy.min / step) * step, Math.ceil(sy.max / step) * step);
  const yLabels = sy.ticks.map((t) => formatTick(t, step));
  const left = Math.max(...yLabels.map((t) => measure(t, 7))) + 8;
  const availW = W - left - 12, availH = 230;
  const k = Math.min(availW / (sx.max - sx.min), availH / (sy.max - sy.min));
  const pw = (sx.max - sx.min) * k, ph = (sy.max - sy.min) * k;
  const x0 = left + (availW - pw) / 2, y0 = 26;
  const X = (x: number) => x0 + (x - sx.min) * k, Y = (y: number) => y0 + (y - sy.min) * k;
  for (const t of sx.ticks) { c.line(X(t), y0, X(t), y0 + ph, 0.3, { gray: 0.75, dash: 'dotted' }); c.text(formatTick(t, step), X(t), y0 - 11, 7, 'middle'); }
  for (const [i, t] of sy.ticks.entries()) { c.line(x0, Y(t), x0 + pw, Y(t), 0.3, { gray: 0.75, dash: 'dotted' }); c.text(yLabels[i]!, x0 - 5, Y(t) - 2.5, 7, 'end'); }
  if (sx.min <= 0 && sx.max >= 0) c.line(X(0), y0, X(0), y0 + ph, 0.7, { gray: 0.35 });
  if (sy.min <= 0 && sy.max >= 0) c.line(x0, Y(0), x0 + pw, Y(0), 0.7, { gray: 0.35 });
  c.text(axisTitle('x', v.unit), x0 + pw, y0 - 21, 8, 'end', 'italic');
  c.text(axisTitle('y', v.unit), x0, y0 + ph + 6, 8, 'start', 'italic');
  for (const s of segs) {
    c.arrow(X(s.x1), Y(s.y1), X(s.x2), Y(s.y2), 1.3, s.dash);
    // Label beside the midpoint, on the left-hand normal.
    const mx = (X(s.x1) + X(s.x2)) / 2, my = (Y(s.y1) + Y(s.y2)) / 2;
    const len = Math.hypot(X(s.x2) - X(s.x1), Y(s.y2) - Y(s.y1)) || 1;
    const nx = -(Y(s.y2) - Y(s.y1)) / len, ny = (X(s.x2) - X(s.x1)) / len;
    c.text(s.label, mx + nx * 8, my + ny * 8 - 2.5, 7.5, nx > 0.3 ? 'start' : nx < -0.3 ? 'end' : 'middle');
  }
  return { part: { width: W, height: y0 + ph + 16, items: c.items }, notes: ['Both axes use the same scale.'] };
}

// ---------------------------------------------------------------------------------------------
// Circuits (single loop; parallel groups as stacked branches).

const HALF = 13;

function drawComponent(c: Canvas, comp: CircuitComponent, cx: number, cy: number) {
  const stub = (inner: number) => { c.line(cx - HALF, cy, cx - inner, cy); c.line(cx + inner, cy, cx + HALF, cy); };
  switch (comp.type) {
    case 'resistor': case 'variable-resistor':
      stub(11); c.path([[cx - 11, cy - 4], [cx + 11, cy - 4], [cx + 11, cy + 4], [cx - 11, cy + 4]], 0.9, { closed: true });
      if (comp.type === 'variable-resistor') c.arrow(cx - 10, cy - 8, cx + 11, cy + 9, 0.7, 'solid', 3.5);
      return;
    case 'lamp':
      stub(7); c.circle(cx, cy, 7, 0.9);
      c.line(cx - 4.9, cy - 4.9, cx + 4.9, cy + 4.9, 0.8); c.line(cx - 4.9, cy + 4.9, cx + 4.9, cy - 4.9, 0.8);
      return;
    case 'cell':
      c.line(cx - HALF, cy, cx - 2, cy); c.line(cx + 2, cy, cx + HALF, cy);
      c.line(cx - 2, cy - 9, cx - 2, cy + 9, 0.9); c.line(cx + 2, cy - 5, cx + 2, cy + 5, 2.2);
      return;
    case 'battery':
      c.line(cx - HALF, cy, cx - 7, cy); c.line(cx + 7, cy, cx + HALF, cy); c.line(cx - 3, cy, cx + 3, cy, 0.6, { dash: 'dotted' });
      c.line(cx - 7, cy - 9, cx - 7, cy + 9, 0.9); c.line(cx - 3, cy - 5, cx - 3, cy + 5, 2.2);
      c.line(cx + 3, cy - 9, cx + 3, cy + 9, 0.9); c.line(cx + 7, cy - 5, cx + 7, cy + 5, 2.2);
      return;
    case 'switch-open': case 'switch-closed':
      stub(9); c.circle(cx - 9, cy, 1.4, 0.7, 0); c.circle(cx + 9, cy, 1.4, 0.7, 0);
      if (comp.type === 'switch-open') c.line(cx - 9, cy, cx + 8, cy + 8, 0.9); else c.line(cx - 9, cy, cx + 9, cy, 0.9);
      return;
    case 'ammeter': case 'voltmeter':
      stub(8); c.circle(cx, cy, 8, 0.9); c.text(comp.type === 'ammeter' ? 'A' : 'V', cx, cy - 3, 8, 'middle', 'bold');
      return;
    case 'capacitor':
      c.line(cx - HALF, cy, cx - 2.5, cy); c.line(cx + 2.5, cy, cx + HALF, cy);
      c.line(cx - 2.5, cy - 8, cx - 2.5, cy + 8, 1.2); c.line(cx + 2.5, cy - 8, cx + 2.5, cy + 8, 1.2);
      return;
    case 'diode':
      stub(6); c.path([[cx - 6, cy - 6], [cx - 6, cy + 6], [cx + 5, cy]], 0.9, { closed: true }); c.line(cx + 5, cy - 6, cx + 5, cy + 6, 1.1);
      return;
  }
}

const componentValue = (comp: CircuitComponent) => (comp.value === undefined ? '' : `${fmtValue(comp.value)} ${comp.unit ?? ''}`.trim());
const COMPONENT_NAMES: Readonly<Record<CircuitComponent['type'], string>> = {
  cell: 'cell', battery: 'battery', resistor: 'resistor', 'variable-resistor': 'variable resistor', lamp: 'lamp', 'switch-open': 'open switch', 'switch-closed': 'closed switch', ammeter: 'ammeter', voltmeter: 'voltmeter', capacitor: 'capacitor', diode: 'diode',
};

function drawCircuit(f: CircuitFigure, W: number): { part: DrawnPart; notes: string[] } {
  const c = new Canvas(W);
  const weights = f.elements.map((e) => ('parallel' in e ? Math.max(1, ...e.parallel.map((b) => b.length)) : 1));
  const branches = Math.max(1, ...f.elements.map((e) => ('parallel' in e ? e.parallel.length : 1)));
  const L = 22, R = W - 22, LH = Math.max(80, branches * 40 + 30);
  const key: string[] = [];
  let index = 0;
  const caption = (comp: CircuitComponent, cx: number, cy: number, room: number) => {
    index += 1;
    const label = comp.label ?? '', value = componentValue(comp);
    const fits = (t: string) => t === '' || measure(t, 7) <= room;
    if (fits(label) && fits(value)) {
      if (label !== '') c.text(label, cx, cy + 11, 7, 'middle');
      if (value !== '') c.text(value, cx, cy - 17, 7, 'middle');
    } else {
      // Too long to sit beside the symbol: numbered on the diagram, written out in the key.
      c.text(`[${index}]`, cx, cy + 11, 7, 'middle');
      key.push(`[${index}] ${COMPONENT_NAMES[comp.type]}${label === '' ? '' : ` ${label}`}${value === '' ? '' : `, ${value}`}`);
    }
  };
  const keyLines = () => key.flatMap((k) => wrap(k, 7, 'regular', W - 4));
  // First pass to count key lines (layout is otherwise independent of them).
  const draw = (keyH: number) => {
    c.items.length = 0; key.length = 0; index = 0;
    const top = keyH + LH + 18, bottom = top - LH;
    c.line(L, bottom, R, bottom); c.line(L, bottom, L, top); c.line(R, bottom, R, top);
    const unit = (R - L) / weights.reduce((a, b) => a + b, 0);
    let x = L, sx = L;
    f.elements.forEach((e, i) => {
      const w = weights[i]! * unit;
      if (!('parallel' in e)) {
        const cx = sx + w / 2;
        c.line(x, top, cx - HALF, top); drawComponent(c, e, cx, top); caption(e, cx, top, w - 2); x = cx + HALF;
      } else {
        const n1 = sx + 5, n2 = sx + w - 5;
        c.line(x, top, n1, top);
        const lastY = top - (e.parallel.length - 1) * 40;
        c.line(n1, top, n1, lastY); c.line(n2, top, n2, lastY);
        c.circle(n1, top, 1.6, 0.5, 0); c.circle(n2, top, 1.6, 0.5, 0);
        e.parallel.forEach((b, j) => {
          const y = top - j * 40, seg = (n2 - n1) / b.length;
          let bx = n1;
          b.forEach((comp, k) => { const cx = n1 + (k + 0.5) * seg; c.line(bx, y, cx - HALF, y); drawComponent(c, comp, cx, y); caption(comp, cx, y, seg - 2); bx = cx + HALF; });
          c.line(bx, y, n2, y);
        });
        x = n2;
      }
      sx += w;
    });
    c.line(x, top, R, top);
    return top + 18;
  };
  draw(0);
  const lines = keyLines();
  const keyH = lines.length === 0 ? 0 : lines.length * 9 + 4;
  const H = draw(keyH);
  lines.forEach((l, i) => c.text(l, 2, keyH - 9 - i * 9, 7));
  return { part: { width: W, height: H, items: c.items }, notes: [] };
}

// ---------------------------------------------------------------------------------------------
// Punnett squares.

export function punnettGrid(p: PunnettFigure): string[][] { return p.parent1.gametes.map((g1) => p.parent2.gametes.map((g2) => combineGametes(g1, g2))); }

export function genotypeCounts(grid: readonly (readonly string[])[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const g of grid.flat()) counts.set(g, (counts.get(g) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

function drawPunnett(p: PunnettFigure, W: number): { part: DrawnPart; notes: string[] } {
  const c = new Canvas(W);
  const grid = punnettGrid(p);
  const cw = 46, ch = 26, cols = p.parent2.gametes.length + 1, rows = p.parent1.gametes.length + 1;
  const gw = cols * cw, gh = rows * ch;
  const counts = genotypeCounts(grid);
  const summary = wrap(`Genotype counts (from the grid): ${counts.map(([g, n]) => `${g} ${n}`).join(', ')} of ${grid.flat().length}`, 7.5, 'regular', W - 4);
  const sumH = summary.length * 10 + 6;
  const x0 = (W - gw) / 2, y0 = sumH;
  const top = y0 + gh;
  c.path([[x0 + cw, top - ch], [x0 + gw, top - ch], [x0 + gw, y0], [x0, y0], [x0, top - ch]], 0.4, { closed: true, fill: 1 });
  c.path([[x0 + cw, top], [x0 + gw, top], [x0 + gw, top - ch], [x0 + cw, top - ch]], 0.5, { closed: true, fill: 0.9 });
  c.path([[x0, top - ch], [x0 + cw, top - ch], [x0 + cw, y0], [x0, y0]], 0.5, { closed: true, fill: 0.9 });
  for (let i = 1; i < cols; i++) c.line(x0 + i * cw, y0, x0 + i * cw, top, 0.6);
  for (let j = 1; j < rows; j++) c.line(x0, top - j * ch, x0 + gw, top - j * ch, 0.6);
  c.path([[x0 + cw, top], [x0 + gw, top], [x0 + gw, y0], [x0, y0], [x0, top - ch], [x0 + cw, top - ch]], 1, { closed: true });
  p.parent2.gametes.forEach((g, i) => c.text(g, x0 + (i + 1.5) * cw, top - ch / 2 - 3.5, 10, 'middle', 'bold'));
  p.parent1.gametes.forEach((g, j) => c.text(g, x0 + cw / 2, top - (j + 1.5) * ch - 3.5, 10, 'middle', 'bold'));
  grid.forEach((row, j) => row.forEach((g, i) => c.text(g, x0 + (i + 1.5) * cw, top - (j + 1.5) * ch - 3.5, 10, 'middle')));
  const p1 = p.parent1.label ?? 'Parent 1', p2 = p.parent2.label ?? 'Parent 2';
  c.text(`Rows: ${p1} gametes. Columns: ${p2} gametes.`, W / 2, top + 6, 7.5, 'middle', 'italic');
  summary.forEach((l, i) => c.text(l, W / 2, sumH - 12 - i * 10, 7.5, 'middle'));
  return { part: { width: W, height: top + 18, items: c.items }, notes: ['Offspring genotypes are the gamete combinations; phenotypes are not inferred.'] };
}

// ---------------------------------------------------------------------------------------------
// Process diagrams.

function drawProcess(p: ProcessFigure, W: number): { part: DrawnPart; notes: string[] } {
  const c = new Canvas(W);
  const bw = Math.min(W - 70, 300), bx = (W - bw) / 2 - (p.cycle === true ? 12 : 0);
  const boxes = p.steps.map((s) => {
    const label = wrap(s.label, 8.5, 'bold', bw - 12);
    const detail = s.detail === undefined ? [] : wrap(s.detail, 7.5, 'regular', bw - 12);
    return { label, detail, h: 8 + label.length * 10.5 + detail.length * 9.5 + 4 };
  });
  const gap = 16;
  const H = boxes.reduce((s, b) => s + b.h, 0) + gap * (boxes.length - 1) + 8;
  let y = H - 4;
  const mids: number[] = [];
  boxes.forEach((b, i) => {
    const top = y, bottom = y - b.h;
    c.path([[bx, bottom], [bx + bw, bottom], [bx + bw, top], [bx, top]], 0.9, { closed: true, fill: 0.95 });
    c.text(`${i + 1}`, bx + 4, top - 11, 7, 'start', 'bold', 0.4);
    let ty = top - 12;
    for (const l of b.label) { c.text(l, bx + bw / 2, ty, 8.5, 'middle', 'bold'); ty -= 10.5; }
    for (const l of b.detail) { c.text(l, bx + bw / 2, ty + 1, 7.5, 'middle'); ty -= 9.5; }
    mids.push((top + bottom) / 2);
    if (i < boxes.length - 1) c.arrow(bx + bw / 2, bottom, bx + bw / 2, bottom - gap, 1);
    y = bottom - gap;
  });
  if (p.cycle === true && mids.length > 1) {
    const rx = bx + bw + 16;
    c.path([[bx + bw, mids[mids.length - 1]!], [rx, mids[mids.length - 1]!], [rx, mids[0]!]], 1);
    c.arrow(rx, mids[0]!, bx + bw, mids[0]!, 1);
  }
  return { part: { width: W, height: H, items: c.items }, notes: p.cycle === true ? ['The last stage leads back to the first.'] : [] };
}

// ---------------------------------------------------------------------------------------------
// Comparison tables (split across parts, header repeated).

function drawTable(t: TableFigure, W: number): { parts: DrawnPart[]; notes: string[] } {
  const pad = 4;
  const natural = t.columns.map((col, j) => Math.min(170, Math.max(measure(col, 8, 'bold'), ...t.rows.map((r) => measure(r[j] ?? '', 7.5))) + 2 * pad));
  const total = natural.reduce((a, b) => a + b, 0);
  let widths = natural;
  if (total > W) {
    const min = Math.min(48, W / t.columns.length);
    widths = natural.map((w) => Math.max(min, (w / total) * W));
    const sum = widths.reduce((a, b) => a + b, 0);
    widths = widths.map((w) => (w * W) / sum);
  } else widths = natural.map((w) => w + (W - total) / t.columns.length);
  const cellLines = (text: string, j: number, font: TextFont, size: number) => wrap(text, size, font, widths[j]! - 2 * pad);
  const header = t.columns.map((col, j) => cellLines(col, j, 'bold', 8));
  const headerH = Math.max(...header.map((l) => l.length)) * 10 + 6;
  const rows = t.rows.map((r) => r.map((cell, j) => cellLines(cell, j, 'regular', 7.5)));
  const rowH = rows.map((r) => Math.max(...r.map((l) => l.length)) * 9.5 + 6);
  const parts: DrawnPart[] = [];
  let start = 0;
  while (start < rows.length) {
    let end = start, h = headerH;
    while (end < rows.length && (end === start || h + rowH[end]! <= MAX_PART_HEIGHT)) { h += rowH[end]!; end += 1; }
    const c = new Canvas(W);
    let y = h;
    const drawRow = (cells: string[][], rh: number, font: TextFont, size: number, fill?: number) => {
      let x = 0;
      cells.forEach((lines, j) => {
        c.path([[x, y - rh], [x + widths[j]!, y - rh], [x + widths[j]!, y], [x, y]], 0.5, { closed: true, ...(fill === undefined ? {} : { fill }) });
        lines.forEach((l, k) => c.text(l, x + pad, y - 3 - (k + 1) * (size + 1.5) + 1.5, size, 'start', font));
        x += widths[j]!;
      });
      y -= rh;
    };
    drawRow(header, headerH, 'bold', 8, 0.88);
    for (let i = start; i < end; i++) drawRow(rows[i]!, rowH[i]!, 'regular', 7.5);
    c.path([[0, 0], [W, 0], [W, h], [0, h]], 1, { closed: true });
    parts.push({ width: W, height: h, items: c.items });
    start = end;
  }
  return { parts, notes: parts.length > 1 ? ['The table continues across pages; the header is repeated.'] : [] };
}

/** Draws a validated figure at `width` points. */
export function drawFigure(f: Figure, width: number): DrawnFigure {
  switch (f.kind) {
    case 'graph': return { parts: [drawGraph(f, width)], notes: [] };
    case 'motion-graph': return { parts: [drawGraph(motionAsGraph(f), width)], notes: [] };
    case 'free-body': { const r = drawFreeBody(f, width); return { parts: [r.part], notes: r.notes }; }
    case 'vectors': { const r = drawVectors(f, width); return { parts: [r.part], notes: r.notes }; }
    case 'circuit': { const r = drawCircuit(f, width); return { parts: [r.part], notes: r.notes }; }
    case 'punnett': { const r = drawPunnett(f, width); return { parts: [r.part], notes: r.notes }; }
    case 'process': { const r = drawProcess(f, width); return { parts: [r.part], notes: r.notes }; }
    case 'table': return drawTable(f, width);
  }
}
