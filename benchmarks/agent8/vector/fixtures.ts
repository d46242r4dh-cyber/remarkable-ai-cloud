// Agent 8 (R8.4 Part D): SYNTHETIC vector-handwriting evaluation fixtures with exact ground truth.
// Centre-lines come from the Agent 8 geometric stroke font (strokes/font.ts), scaled to E2 page points (445 x 594,
// page space: top-left origin, y down). Each stroke is outlined (vector/outline.ts) the way E2 encodes ink: one
// filled outline per stroke. The ground truth is the centre-line, the width, the role and the drawing order.
// THE FONT IS NOT HUMAN HANDWRITING. Pen timing, pressure and pen order do not exist in an outline PDF and are not
// part of the truth that any reconstruction may be scored on (only geometry is).

import { decorate, renderText, type SynthStroke } from '../strokes/render.ts';
import { outlineOf, outlinePdf, PAGE_H, PAGE_W, type P2 } from './outline.ts';

export const VECTOR_NOTICE = 'SYNTHETIC vector-handwriting fixtures (Agent 8, R8.4 Part D). Geometric font, invented content; not human handwriting and not device output.';

export type VectorCategory =
  | 'filled-outlines' | 'centreline' | 'thickness' | 'connected-components' | 'overlapping-strokes' | 'disconnected-letters'
  | 'crossed-out' | 'written-over' | 'rotated-region' | 'dense-maths' | 'curved-and-straight' | 'multi-page' | 'orphan-page';

export type Role = 'ink' | 'strike' | 'overwritten' | 'correction';

export interface TruthStroke {
  /** Centre-line in page points (top-left origin, y down). */
  readonly centre: readonly P2[];
  readonly width: number;
  readonly role: Role;
  /** Drawing order in the file. Not pen order: E2 has no pen order (it is unknowable from the outline). */
  readonly drawingOrder: number;
  readonly label: string;
}

export interface TruthPage {
  readonly strokes: readonly TruthStroke[];
  readonly curves: boolean;
  /** Consecutive strokes drawn as subpaths of ONE filled shape (E2: 80 traced paths in 33 filled shapes). Default 1. */
  readonly strokesPerFill?: number;
}

export interface VectorFixture {
  readonly id: string;
  readonly category: VectorCategory;
  readonly description: string;
  readonly pages: readonly TruthPage[];
  readonly orphanPage: boolean;
  /** What a SAFE reconstruction must report, beyond geometry. */
  readonly expect: {
    readonly pageCount: number;
    /** Truth connected components per page (strokes whose inked areas touch). */
    readonly components: readonly number[];
    /** Strokes whose centre-line meets another stroke's (crossing or joining), per page. Their outlines overlap. */
    readonly meetingStrokes: readonly number[];
    /** Regions that must be flagged rather than read as plain ink (struck, overwritten). */
    readonly flagged: readonly Role[];
  };
}

const K = PAGE_W / 1404; // font pixels (1404-wide page frame) → points

function toTruth(strokes: readonly SynthStroke[], width: number, role: Role, label: string, start: number, rotateDeg = 0, about: P2 = [0, 0]): TruthStroke[] {
  const a = (rotateDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return strokes.map((st, i) => ({
    centre: st.points.map((p) => {
      const x = p.x * K - about[0], y = p.y * K - about[1];
      return [Math.round((about[0] + x * c - y * s) * 1000) / 1000, Math.round((about[1] + x * s + y * c) * 1000) / 1000] as P2;
    }),
    width, role, label, drawingOrder: start + i,
  }));
}

function text(t: string, xPt: number, baselinePt: number, capPt: number, width: number, role: Role = 'ink', start = 0, rotateDeg = 0): TruthStroke[] {
  const r = renderText(t, xPt / K, baselinePt / K, { capHeight: capPt / K });
  if (r.unsupported.length > 0) throw new Error(`unsupported glyphs ${r.unsupported.join('')}`);
  return toTruth(r.strokes, width, role, t, start, rotateDeg, [xPt, baselinePt]);
}

function bbox(ss: readonly TruthStroke[]) {
  const xs = ss.flatMap((s) => s.centre.map((p) => p[0])), ys = ss.flatMap((s) => s.centre.map((p) => p[1]));
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}
function renumber(ss: readonly TruthStroke[]): TruthStroke[] { return ss.map((s, i) => ({ ...s, drawingOrder: i })); }
function page(strokes: readonly TruthStroke[], curves = false, strokesPerFill = 1): TruthPage { return { strokes: renumber(strokes), curves, strokesPerFill }; }

// ---------- geometry helpers for truth ----------
function segDist(p: P2, a: P2, b: P2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
export function polyDist(p: P2, line: readonly P2[]): number {
  if (line.length === 1) return Math.hypot(p[0] - line[0]![0], p[1] - line[0]![1]);
  let d = Infinity;
  for (let i = 0; i + 1 < line.length; i++) d = Math.min(d, segDist(p, line[i]!, line[i + 1]!));
  return d;
}
export function resampleLine(line: readonly P2[], step: number): P2[] {
  if (line.length < 2) return [...line];
  const out: P2[] = [line[0]!];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / step));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}
const touches = (a: TruthStroke, b: TruthStroke) => resampleLine(a.centre, 0.2).some((p) => polyDist(p, b.centre) <= (a.width + b.width) / 2);

/** Truth connected components: strokes whose inked areas touch (union-find). */
export function truthComponents(strokes: readonly TruthStroke[]): number {
  const parent = strokes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let i = 0; i < strokes.length; i++) for (let j = i + 1; j < strokes.length; j++) if (touches(strokes[i]!, strokes[j]!)) parent[find(i)] = find(j);
  return new Set(strokes.map((_, i) => find(i))).size;
}

/** Strokes whose centre-line meets another stroke's centre-line (crossing, or joined end to stroke), within 0.05 pt. */
export function meetingStrokes(strokes: readonly TruthStroke[]): number {
  let n = 0;
  strokes.forEach((s, i) => {
    const pts = resampleLine(s.centre, 0.1);
    if (strokes.some((o, j) => j !== i && pts.some((p) => polyDist(p, o.centre) <= 0.05))) n++;
  });
  return n;
}

// ---------- fixtures ----------
function make(id: string, category: VectorCategory, description: string, pages: TruthPage[], orphanPage = false, flagged: Role[] = []): VectorFixture {
  return { id, category, description, pages, orphanPage, expect: { pageCount: pages.length, components: pages.map((p) => truthComponents(p.strokes)), meetingStrokes: pages.map((p) => meetingStrokes(p.strokes)), flagged } };
}

function build(): VectorFixture[] {
  const out: VectorFixture[] = [];
  out.push(make('vec-01', 'filled-outlines', 'one short word, each stroke one filled outline (E2 style)', [page(text('lab', 60, 120, 16, 1.0))]));
  out.push(make('vec-02', 'centreline', 'digits with straight and bent strokes; centre-line geometry is the truth', [page(text('2357', 60, 120, 18, 1.0))]));
  out.push(make('vec-03', 'thickness', 'the same word at four pen widths (0.5, 1.0, 2.0, 3.5 pt)', [page([
    ...text('mint', 60, 100, 16, 0.5), ...text('mint', 60, 160, 16, 1.0), ...text('mint', 60, 220, 16, 2.0), ...text('mint', 60, 300, 16, 3.5)])]));
  // connected: three letters, each joined to the next by a connector from its bottom-right into the next one's stem
  const letters = [0, 1, 2].map((k) => text('n', 60 + k * 14, 120, 16, 1.2));
  const conn = letters.flat();
  const joins: TruthStroke[] = [];
  for (let k = 0; k < 2; k++) {
    const a = bbox(letters[k]!), b2 = bbox(letters[k + 1]!);
    joins.push({ centre: [[a.x + a.width, a.y + a.height], [b2.x, b2.y + b2.height * 0.4]], width: 1.2, role: 'ink', drawingOrder: 0, label: 'join' });
  }
  out.push(make('vec-04', 'connected-components', 'cursive-like letters joined by connector strokes: one component', [page([...conn, ...joins])]));
  out.push(make('vec-05', 'overlapping-strokes', 'crossing strokes (x, +, t) whose outlines overlap', [page(text('x+t', 60, 120, 20, 1.2))]));
  out.push(make('vec-06', 'disconnected-letters', 'letters with gaps and dots (i, j-like): many small components', [page(text('i i i', 60, 120, 16, 1.0))]));
  const word = text('mass', 60, 140, 18, 1.0);
  const strike = toTruth(decorate({ x: bbox(word).x / K, y: bbox(word).y / K, width: bbox(word).width / K, height: bbox(word).height / K }, 'strike'), 1.0, 'strike', 'strike', 0);
  out.push(make('vec-07', 'crossed-out', 'a word struck through by one stroke (must be flagged, never read as plain text)', [page([...word, ...strike])], false, ['strike']));
  out.push(make('vec-08', 'written-over', 'a digit 3 written over by an 8 at the same place (correction must be flagged)', [page([...text('3', 60, 140, 20, 1.0, 'overwritten'), ...text('8', 60, 140, 20, 1.0, 'correction')])], false, ['overwritten', 'correction']));
  out.push(make('vec-09', 'rotated-region', 'a margin note rotated by 30 degrees', [page([...text('note', 80, 200, 14, 1.0, 'ink', 0, 30)])]));
  const frac = [...text('x', 60, 100, 12, 0.8), ...text('2', 68, 94, 7, 0.6), ...text('+1', 74, 100, 12, 0.8),
    { centre: [[56, 106], [96, 106]] as P2[], width: 0.8, role: 'ink' as const, drawingOrder: 0, label: 'fraction bar' }, ...text('2y', 66, 122, 12, 0.8)];
  out.push(make('vec-10', 'dense-maths', 'a small fraction (x^2+1)/(2y) with a superscript a few points from its base', [page(frac)]));
  out.push(make('vec-11', 'curved-and-straight', 'round and straight letters written as cubic curve outlines (not seen in E2)', [page([...text('osLT', 60, 120, 18, 1.0)], true)]));
  out.push(make('vec-12', 'multi-page', 'three pages (E2 verified one page only)', [page(text('p1', 60, 100, 16, 1.0)), page(text('p2', 60, 100, 16, 1.0)), page(text('p3', 60, 100, 16, 1.0))]));
  // Harder variants (R8.4): grouped fills, a self-crossing loop, a tight zig-zag scribble.
  out.push(make('vec-14', 'filled-outlines', 'strokes grouped 3 per filled shape (E2 ratio is about 2.4 traced paths per fill)', [page(text('lab 2357', 60, 120, 16, 1.0), false, 3)]));
  const loop: P2[] = Array.from({ length: 41 }, (_, i) => { const t = (i / 40) * 2 * Math.PI; return [80 + 30 * (i / 40) + 8 * Math.sin(t), 140 - 14 * Math.sin(t / 2) + 6 * Math.cos(t)] as P2; });
  out.push(make('vec-15', 'overlapping-strokes', 'one stroke that crosses itself (a cursive loop): its single outline self-intersects', [page([{ centre: loop, width: 1.2, role: 'ink', drawingOrder: 0, label: 'loop' }])]));
  const w2 = text('work', 60, 200, 18, 1.0);
  const bw = bbox(w2);
  const zig = toTruth(decorate({ x: bw.x / K, y: bw.y / K, width: bw.width / K, height: bw.height / K }, 'scribble'), 1.0, 'strike', 'scribble', 0);
  out.push(make('vec-16', 'crossed-out', 'a word scribbled over with a tight zig-zag (sharp turns inside one stroke)', [page([...w2, ...zig])], false, ['strike']));
  out.push(make('vec-13', 'orphan-page', 'one real page plus an unreferenced page object, as observed in E2', [page(text('one', 60, 100, 16, 1.0))], true));
  return out;
}

export const VECTOR_FIXTURES: readonly VectorFixture[] = build();

/** The fixture as an in-memory PDF (never written to disk by this module). */
export function fixturePdf(f: VectorFixture): Uint8Array {
  return outlinePdf(f.pages.map((p) => {
    const n = Math.max(1, p.strokesPerFill ?? 1), rings = p.strokes.map((s) => outlineOf(s.centre, s.width));
    return { shapes: Array.from({ length: Math.ceil(rings.length / n) }, (_, i) => rings.slice(i * n, i * n + n)), curves: p.curves };
  }), { orphanPage: f.orphanPage });
}

/** Truth stays inside the page; every stroke has a centre-line and a positive width. */
export function validateFixture(f: VectorFixture): string[] {
  const p: string[] = [];
  f.pages.forEach((pg, i) => pg.strokes.forEach((s, j) => {
    if (s.centre.length === 0 || !(s.width > 0)) p.push(`page ${i} stroke ${j}: empty or zero width`);
    if (s.centre.some(([x, y]) => x < 0 || y < 0 || x > PAGE_W || y > PAGE_H)) p.push(`page ${i} stroke ${j}: outside page`);
  }));
  return p;
}
