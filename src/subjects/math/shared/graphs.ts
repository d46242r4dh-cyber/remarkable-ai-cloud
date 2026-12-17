// Agent 3: bounded, validated data for graphs and scientific diagrams. Rendering (PDF
// vectors, tablet drawing) belongs to the composer; this module only produces data.
import { LIMITS, LimitError, UnsupportedError } from './limits.ts';

export interface Axis { readonly label: string; readonly unit?: string; readonly min: number; readonly max: number }
export interface Series { readonly label: string; readonly points: readonly (readonly [number, number])[] }
export interface KeyPoint { readonly label: string; readonly x: number; readonly y: number }

export type GraphKind = 'function' | 'position-time' | 'velocity-time' | 'acceleration-time' | 'trajectory' | 'statistics';

/**
 * Batch 4 (K): a straight guide line drawn dashed on a graph (asymptotes). Vertical: x = x.
 * Horizontal: y = intercept. Oblique: y = slope·x + intercept. Optional and additive.
 */
export interface GuideLine {
  readonly kind: 'vertical-asymptote' | 'horizontal-asymptote' | 'oblique-asymptote';
  readonly label: string;
  readonly x?: number;
  readonly slope?: number;
  readonly intercept?: number;
}

export interface GraphData {
  readonly kind: GraphKind;
  readonly title: string;
  readonly x: Axis;
  readonly y: Axis;
  readonly series: readonly Series[];
  readonly keyPoints: readonly KeyPoint[];
  readonly guides?: readonly GuideLine[];
}

export interface ForceArrow {
  readonly label: string;
  /** Newtons; null when the magnitude is unknown (drawn without a value). */
  readonly magnitude: number | null;
  /** Direction in degrees, counter-clockwise from the positive x axis (0 = right, 90 = up). */
  readonly directionDeg: number;
}

export interface DiagramNode { readonly id: string; readonly label: string; readonly detail?: string }
export interface DiagramEdge { readonly from: string; readonly to: string; readonly label?: string }

export type DiagramData =
  | { readonly kind: 'force-diagram'; readonly title: string; readonly body: string; readonly forces: readonly ForceArrow[]; readonly notes: readonly string[] }
  | { readonly kind: 'flowchart' | 'cycle'; readonly title: string; readonly nodes: readonly DiagramNode[]; readonly edges: readonly DiagramEdge[] }
  | { readonly kind: 'structure'; readonly title: string; readonly parts: readonly { readonly label: string; readonly description: string }[] }
  | { readonly kind: 'vector-diagram'; readonly title: string; readonly unit: string; readonly vectors: readonly VectorArrow[] }
  | { readonly kind: 'circuit'; readonly title: string; readonly arrangement: 'series' | 'parallel'; readonly components: readonly CircuitComponent[]; readonly notes: readonly string[] }
  | { readonly kind: 'punnett-square'; readonly title: string; readonly top: readonly string[]; readonly side: readonly string[]; readonly cells: readonly (readonly string[])[] }
  | { readonly kind: 'table'; readonly title: string; readonly columns: readonly string[]; readonly rows: readonly (readonly string[])[] };

/** A vector drawn from one point to another (coordinates in the diagram's unit). */
export interface VectorArrow { readonly label: string; readonly from: readonly [number, number]; readonly to: readonly [number, number] }

/** One component of a single-loop circuit, listed in order around the loop (series) or as parallel branches. */
export interface CircuitComponent {
  readonly kind: 'cell' | 'resistor' | 'bulb' | 'ammeter' | 'voltmeter' | 'switch';
  readonly label: string;
  /** Value in SI units (V for a cell, Ω for a resistor), or null when unknown. */
  readonly value: number | null;
  readonly unit: string;
}

const MAX_LABEL = 120;
const MAX_DETAIL = 400;
const MAX_DIAGRAM_ITEMS = 40;

function label(s: string, max = MAX_LABEL): string {
  if (typeof s !== 'string' || s.length === 0 || s.length > max) throw new UnsupportedError('unsupported', 'A graph or diagram label is empty or too long.');
  return s;
}
function finite(x: number): number {
  if (typeof x !== 'number' || !Number.isFinite(x) || Math.abs(x) > LIMITS.maxMagnitude) throw new LimitError('maxMagnitude', 'A graph or diagram value is not finite or is out of range.');
  return x;
}
function axis(a: Axis): Axis {
  finite(a.min); finite(a.max);
  if (!(a.min < a.max)) throw new UnsupportedError('unsupported', 'An axis range is empty.');
  return Object.freeze({ ...a, label: label(a.label), ...(a.unit === undefined ? {} : { unit: label(a.unit, 30) }) });
}

/** Validate and freeze graph data; throws on any invalid or oversized content. */
export function validateGraph(g: GraphData): GraphData {
  if (g.series.length === 0 || g.series.length > LIMITS.maxGraphSeries) throw new LimitError('maxGraphSeries', 'Too many (or no) graph series.');
  let total = 0;
  const series = g.series.map((s) => {
    total += s.points.length;
    if (s.points.length === 0 || s.points.length > LIMITS.maxGraphPoints) throw new LimitError('maxGraphPoints', 'A graph series has too many points.');
    return Object.freeze({ label: label(s.label), points: Object.freeze(s.points.map(([x, y]) => Object.freeze([finite(x), finite(y)] as const))) });
  });
  if (total > LIMITS.maxGraphPoints * 2) throw new LimitError('maxGraphPoints', 'The graph has too many points in total.');
  if (g.keyPoints.length > 20) throw new LimitError('maxGraphPoints', 'Too many labelled points.');
  if ((g.guides?.length ?? 0) > 10) throw new LimitError('maxGraphPoints', 'Too many guide lines.');
  const guides = g.guides?.map((x) => {
    if (x.kind === 'vertical-asymptote') { if (x.x === undefined) throw new UnsupportedError('unsupported', 'A vertical guide line needs x.'); return Object.freeze({ kind: x.kind, label: label(x.label), x: finite(x.x) }); }
    if (x.intercept === undefined || (x.kind === 'oblique-asymptote' && x.slope === undefined)) throw new UnsupportedError('unsupported', 'A guide line needs its equation.');
    return Object.freeze({ kind: x.kind, label: label(x.label), intercept: finite(x.intercept), ...(x.kind === 'oblique-asymptote' ? { slope: finite(x.slope!) } : {}) });
  });
  return Object.freeze({
    kind: g.kind, title: label(g.title), x: axis(g.x), y: axis(g.y), series: Object.freeze(series),
    keyPoints: Object.freeze(g.keyPoints.map((p) => Object.freeze({ label: label(p.label), x: finite(p.x), y: finite(p.y) }))),
    ...(guides === undefined || guides.length === 0 ? {} : { guides: Object.freeze(guides) }),
  });
}

/** Validate and freeze diagram data. */
export function validateDiagram(d: DiagramData): DiagramData {
  label(d.title);
  if (d.kind === 'force-diagram') {
    if (d.forces.length === 0 || d.forces.length > 12) throw new LimitError('maxDiagramItems', 'A force diagram needs between 1 and 12 forces.');
    return Object.freeze({
      kind: d.kind, title: d.title, body: label(d.body), notes: Object.freeze(d.notes.map((n) => label(n, MAX_DETAIL))),
      forces: Object.freeze(d.forces.map((f) => {
        if (f.magnitude !== null && (finite(f.magnitude) < 0)) throw new UnsupportedError('unsupported', 'Force magnitudes must be non-negative.');
        return Object.freeze({ label: label(f.label), magnitude: f.magnitude, directionDeg: finite(f.directionDeg) });
      })),
    });
  }
  if (d.kind === 'structure') {
    if (d.parts.length === 0 || d.parts.length > MAX_DIAGRAM_ITEMS) throw new LimitError('maxDiagramItems', 'Too many diagram parts.');
    return Object.freeze({ kind: d.kind, title: d.title, parts: Object.freeze(d.parts.map((p) => Object.freeze({ label: label(p.label), description: label(p.description, MAX_DETAIL) }))) });
  }
  if (d.kind === 'vector-diagram') {
    if (d.vectors.length === 0 || d.vectors.length > 12) throw new LimitError('maxDiagramItems', 'A vector diagram needs between 1 and 12 vectors.');
    const pt = (p: readonly [number, number]) => Object.freeze([finite(p[0]), finite(p[1])] as const);
    return Object.freeze({ kind: d.kind, title: d.title, unit: d.unit === '' ? '' : label(d.unit, 30), vectors: Object.freeze(d.vectors.map((v) => Object.freeze({ label: label(v.label), from: pt(v.from), to: pt(v.to) }))) });
  }
  if (d.kind === 'circuit') {
    if (d.components.length === 0 || d.components.length > 16) throw new LimitError('maxDiagramItems', 'A circuit needs between 1 and 16 components.');
    if (!d.components.some((c) => c.kind === 'cell')) throw new UnsupportedError('unsupported', 'A circuit diagram needs a cell or battery.');
    return Object.freeze({ kind: d.kind, title: d.title, arrangement: d.arrangement, notes: Object.freeze(d.notes.map((n) => label(n, MAX_DETAIL))),
      components: Object.freeze(d.components.map((c) => {
        if (c.value !== null && (finite(c.value) < 0)) throw new UnsupportedError('unsupported', 'Component values must be non-negative.');
        return Object.freeze({ kind: c.kind, label: label(c.label), value: c.value, unit: c.unit === '' ? '' : label(c.unit, 10) });
      })) });
  }
  if (d.kind === 'punnett-square') {
    if (d.top.length === 0 || d.top.length > 8 || d.side.length === 0 || d.side.length > 8) throw new LimitError('maxDiagramItems', 'A Punnett square has 1 to 8 gametes per side.');
    if (d.cells.length !== d.side.length || d.cells.some((r) => r.length !== d.top.length)) throw new UnsupportedError('unsupported', 'The Punnett square cells do not match its gametes.');
    return Object.freeze({ kind: d.kind, title: d.title, top: Object.freeze(d.top.map((x) => label(x, 12))), side: Object.freeze(d.side.map((x) => label(x, 12))), cells: Object.freeze(d.cells.map((r) => Object.freeze(r.map((x) => label(x, 16))))) });
  }
  if (d.kind === 'table') {
    if (d.columns.length < 2 || d.columns.length > 8 || d.rows.length === 0 || d.rows.length > MAX_DIAGRAM_ITEMS) throw new LimitError('maxDiagramItems', 'A table needs 2 to 8 columns and 1 to 40 rows.');
    if (d.rows.some((r) => r.length !== d.columns.length)) throw new UnsupportedError('unsupported', 'Every table row needs one cell per column.');
    return Object.freeze({ kind: d.kind, title: d.title, columns: Object.freeze(d.columns.map((c) => label(c))), rows: Object.freeze(d.rows.map((r) => Object.freeze(r.map((c) => label(c, MAX_DETAIL))))) });
  }
  if (d.nodes.length === 0 || d.nodes.length > MAX_DIAGRAM_ITEMS || d.edges.length > MAX_DIAGRAM_ITEMS * 2) throw new LimitError('maxDiagramItems', 'Too many diagram nodes or connections.');
  const ids = new Set<string>();
  for (const n of d.nodes) { if (ids.has(n.id)) throw new UnsupportedError('unsupported', 'Duplicate diagram node.'); ids.add(label(n.id, 40)); }
  for (const e of d.edges) if (!ids.has(e.from) || !ids.has(e.to)) throw new UnsupportedError('unsupported', 'A diagram connection refers to an unknown node.');
  return Object.freeze({
    kind: d.kind, title: d.title,
    nodes: Object.freeze(d.nodes.map((n) => Object.freeze({ id: n.id, label: label(n.label), ...(n.detail === undefined ? {} : { detail: label(n.detail, MAX_DETAIL) }) }))),
    edges: Object.freeze(d.edges.map((e) => Object.freeze({ from: e.from, to: e.to, ...(e.label === undefined ? {} : { label: label(e.label) }) }))),
  });
}

/** Plain-text description of a diagram, for the response document until vector diagrams exist. */
export function describeDiagram(d: DiagramData): string {
  if (d.kind === 'force-diagram') {
    const fs = d.forces.map((f) => `• ${f.label}: ${f.magnitude === null ? 'magnitude unknown' : `${round(f.magnitude)} N`}, ${directionWord(f.directionDeg)}`);
    return [`Body: ${d.body}`, ...fs, ...d.notes].join('\n');
  }
  if (d.kind === 'structure') return d.parts.map((p) => `• ${p.label}: ${p.description}`).join('\n');
  if (d.kind === 'vector-diagram') return d.vectors.map((v) => `• ${v.label}: from (${round(v.from[0])}, ${round(v.from[1])}) to (${round(v.to[0])}, ${round(v.to[1])})${d.unit === '' ? '' : ` ${d.unit}`}`).join('\n');
  if (d.kind === 'circuit') return [`${d.arrangement === 'series' ? 'Series circuit (one loop)' : 'Parallel circuit (branches across the cell)'}:`, ...d.components.map((c) => `• ${c.label}${c.value === null ? '' : ` (${round(c.value)} ${c.unit})`}`), ...d.notes].join('\n');
  if (d.kind === 'punnett-square') return [`      ${d.top.join('    ')}`, ...d.side.map((g, i) => `${g.padEnd(5)} ${d.cells[i]!.join('  ')}`)].join('\n');
  if (d.kind === 'table') return [d.columns.join(' | '), d.columns.map(() => '---').join(' | '), ...d.rows.map((r) => r.join(' | '))].join('\n');
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  const lines = d.nodes.map((n, i) => `${i + 1}. ${n.label}${n.detail === undefined ? '' : ` — ${n.detail}`}`);
  if (d.kind === 'cycle') lines.push(`(The cycle returns from "${byId.get(d.edges[d.edges.length - 1]?.from ?? '')?.label ?? ''}" to the start.)`);
  return lines.join('\n');
}

function round(x: number): string { return Number(x.toPrecision(4)).toString(); }
function directionWord(deg: number): string {
  const d = ((deg % 360) + 360) % 360;
  const names: Record<number, string> = { 0: 'to the right', 90: 'upward', 180: 'to the left', 270: 'downward' };
  return names[d] ?? `at ${round(d)}° from the positive x axis`;
}
