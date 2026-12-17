// Agent 3: renderer-independent visualization specifications. Each spec wraps one validated
// graph or diagram with its labels, units, coordinates, relationships, the assumptions it
// depends on, and an accessibility description (a one-line summary and a longer text that
// conveys the same information without the picture). Pure data: no drawing, no PDF.
import type { DiagramData, GraphData } from './graphs.ts';
import { describeDiagram } from './graphs.ts';
import type { ScientificResult } from './result.ts';

export const VISUAL_SPEC_VERSION = 1;
const MAX_SPECS = 6;
const MAX_TEXT = 2000;
const MAX_ITEMS = 40;

export interface VisualRelationship { readonly from: string; readonly to: string; readonly relation: string }
export interface VisualSpec {
  readonly specVersion: typeof VISUAL_SPEC_VERSION;
  /** 'graph' or 'diagram', and the specific kind. */
  readonly family: 'graph' | 'diagram';
  readonly kind: string;
  readonly title: string;
  readonly labels: readonly string[];
  /** Quantity or axis → unit ('' for dimensionless). */
  readonly units: Readonly<Record<string, string>>;
  /** Labelled positions in the drawing’s own coordinates (axes for graphs, components for vectors). */
  readonly coordinates: { readonly system: 'cartesian' | 'grid' | 'none'; readonly points: readonly { readonly label: string; readonly x: number; readonly y: number }[]; readonly xRange?: readonly [number, number]; readonly yRange?: readonly [number, number] };
  readonly relationships: readonly VisualRelationship[];
  readonly assumptions: readonly string[];
  readonly accessibility: { readonly summary: string; readonly description: string };
  /** The validated payload a renderer draws. */
  readonly data: GraphData | DiagramData;
}

const r4 = (x: number) => Number(x.toPrecision(4));
const clip = (t: string, n = MAX_TEXT) => (t.length <= n ? t : `${t.slice(0, n - 1)}…`);
const take = <T>(xs: readonly T[]) => xs.slice(0, MAX_ITEMS);

/** Describe the shape of a series in words (increasing, decreasing, a maximum or minimum). */
function trend(points: readonly (readonly [number, number])[]): string {
  if (points.length < 3) return '';
  let up = 0; let down = 0;
  for (let i = 1; i < points.length; i++) { const d = points[i]![1] - points[i - 1]![1]; if (d > 1e-12) up++; else if (d < -1e-12) down++; }
  const ys = points.map((p) => p[1]);
  const iMax = ys.indexOf(Math.max(...ys)); const iMin = ys.indexOf(Math.min(...ys));
  if (down === 0 && up > 0) return 'rises throughout';
  if (up === 0 && down > 0) return 'falls throughout';
  if (up === 0 && down === 0) return 'is constant';
  if (iMax > 0 && iMax < points.length - 1) return `rises to a maximum of ${r4(ys[iMax]!)} at x = ${r4(points[iMax]![0])}, then falls`;
  if (iMin > 0 && iMin < points.length - 1) return `falls to a minimum of ${r4(ys[iMin]!)} at x = ${r4(points[iMin]![0])}, then rises`;
  return 'changes direction more than once';
}

export function graphSpec(g: GraphData, assumptions: readonly string[] = []): VisualSpec {
  const xu = g.x.unit ?? ''; const yu = g.y.unit ?? '';
  const ax = (a: GraphData['x'], u: string) => `${a.label}${u === '' ? '' : ` (${u})`}`;
  const seriesText = g.series.map((s) => `“${s.label}” ${trend(s.points)}`.trim()).join('; ');
  const pts = g.keyPoints.map((k) => `${k.label} at (${r4(k.x)}, ${r4(k.y)})`).join('; ');
  const guides = (g.guides ?? []).map((x) => `${x.kind.replace('-asymptote', '')} asymptote ${x.label}`).join('; ');
  const summary = `${g.title}: ${ax(g.y, yu)} against ${ax(g.x, xu)}.`;
  const description = clip(`${summary} The horizontal axis runs from ${r4(g.x.min)} to ${r4(g.x.max)}${xu === '' ? '' : ` ${xu}`}; the vertical axis from ${r4(g.y.min)} to ${r4(g.y.max)}${yu === '' ? '' : ` ${yu}`}. ${g.series.length} line${g.series.length === 1 ? '' : 's'}: ${seriesText}.${pts === '' ? '' : ` Labelled points: ${pts}.`}${guides === '' ? '' : ` Dashed guide lines: ${guides}.`}`);
  return Object.freeze({
    specVersion: VISUAL_SPEC_VERSION, family: 'graph', kind: g.kind, title: g.title,
    labels: Object.freeze(take([g.x.label, g.y.label, ...g.series.map((s) => s.label), ...g.keyPoints.map((k) => k.label), ...(g.guides ?? []).map((x) => x.label)])),
    units: Object.freeze({ [g.x.label]: xu, [g.y.label]: yu }),
    coordinates: Object.freeze({ system: 'cartesian' as const, xRange: Object.freeze([g.x.min, g.x.max] as const), yRange: Object.freeze([g.y.min, g.y.max] as const), points: Object.freeze(take(g.keyPoints.map((k) => Object.freeze({ label: k.label, x: k.x, y: k.y })))) }),
    relationships: Object.freeze(take(g.series.map((s) => Object.freeze({ from: g.x.label, to: s.label, relation: `${g.y.label} as a function of ${g.x.label}` })))),
    assumptions: Object.freeze(take(assumptions)), accessibility: Object.freeze({ summary, description }), data: g,
  });
}

export function diagramSpec(d: DiagramData, assumptions: readonly string[] = []): VisualSpec {
  let labels: string[] = []; let units: Record<string, string> = {}; let rel: VisualRelationship[] = [];
  let points: { label: string; x: number; y: number }[] = []; let system: VisualSpec['coordinates']['system'] = 'none';
  let summary: string;
  switch (d.kind) {
    case 'force-diagram':
      labels = [d.body, ...d.forces.map((f) => f.label)];
      units = Object.fromEntries(d.forces.map((f) => [f.label, 'N']));
      rel = d.forces.map((f) => ({ from: f.label, to: d.body, relation: `acts on, direction ${r4(f.directionDeg)}° anticlockwise from the positive x axis` }));
      points = d.forces.filter((f) => f.magnitude !== null).map((f) => ({ label: f.label, x: f.magnitude! * Math.cos((f.directionDeg * Math.PI) / 180), y: f.magnitude! * Math.sin((f.directionDeg * Math.PI) / 180) }));
      system = 'cartesian';
      summary = `${d.title}: ${d.forces.length} force${d.forces.length === 1 ? '' : 's'} acting on the ${d.body}.`;
      break;
    case 'vector-diagram':
      labels = d.vectors.map((v) => v.label);
      units = Object.fromEntries(d.vectors.map((v) => [v.label, d.unit]));
      rel = d.vectors.slice(1).map((v, i) => ({ from: v.label, to: d.vectors[i]!.label, relation: Math.abs(v.from[0] - d.vectors[i]!.to[0]) < 1e-9 && Math.abs(v.from[1] - d.vectors[i]!.to[1]) < 1e-9 ? 'starts at the tip of (tip-to-tail)' : 'drawn with' }));
      points = d.vectors.map((v) => ({ label: v.label, x: v.to[0], y: v.to[1] }));
      system = 'cartesian';
      summary = `${d.title}: ${d.vectors.length} arrow${d.vectors.length === 1 ? '' : 's'}${d.unit === '' ? '' : ` in ${d.unit}`}.`;
      break;
    case 'circuit':
      labels = d.components.map((c) => c.label);
      units = Object.fromEntries(d.components.map((c) => [c.label, c.unit]));
      rel = d.components.slice(1).map((c, i) => ({ from: c.label, to: d.components[i]!.label, relation: d.arrangement === 'series' ? 'in series with' : c.kind === 'cell' || d.components[i]!.kind === 'cell' ? 'connected across' : 'in parallel with' }));
      summary = `${d.title}: ${d.arrangement} circuit with ${d.components.length} components.`;
      break;
    case 'punnett-square':
      labels = [...d.top, ...d.side];
      rel = d.side.flatMap((s, i) => d.top.map((t, j) => ({ from: `${s} × ${t}`, to: d.cells[i]![j]!, relation: 'gametes combine to give' })));
      points = d.side.flatMap((s, i) => d.top.map((t, j) => ({ label: d.cells[i]![j]!, x: j, y: i })));
      system = 'grid';
      summary = `${d.title}: a ${d.side.length} by ${d.top.length} grid; gametes ${d.side.join(', ')} down the side and ${d.top.join(', ')} across the top.`;
      break;
    case 'table':
      labels = [...d.columns];
      rel = d.rows.map((row) => ({ from: row[0] ?? '', to: d.columns.slice(1).map((c, i) => `${c}: ${row[i + 1] ?? ''}`).join('; '), relation: 'has' }));
      system = 'grid';
      summary = `${d.title}: a table with ${d.rows.length} rows and columns ${d.columns.join(', ')}.`;
      break;
    case 'structure':
      labels = d.parts.map((p) => p.label);
      rel = d.parts.map((p) => ({ from: p.label, to: d.title, relation: 'is a labelled part of' }));
      summary = `${d.title}: ${d.parts.length} labelled parts — ${d.parts.map((p) => p.label).join(', ')}.`;
      break;
    default:
      labels = d.nodes.map((n) => n.label);
      rel = d.edges.map((e) => ({ from: d.nodes.find((n) => n.id === e.from)?.label ?? e.from, to: d.nodes.find((n) => n.id === e.to)?.label ?? e.to, relation: e.label ?? 'leads to' }));
      summary = `${d.title}: ${d.nodes.length} stages${d.kind === 'cycle' ? ' in a cycle' : ' in order'}.`;
  }
  const description = clip(`${summary}\n${describeDiagram(d)}`);
  return Object.freeze({
    specVersion: VISUAL_SPEC_VERSION, family: 'diagram', kind: d.kind, title: d.title,
    labels: Object.freeze(take(labels)), units: Object.freeze(units),
    coordinates: Object.freeze({ system, points: Object.freeze(take(points).map((p) => Object.freeze({ label: p.label, x: r4(p.x), y: r4(p.y) }))) }),
    relationships: Object.freeze(take(rel).map((x) => Object.freeze(x))), assumptions: Object.freeze(take(assumptions)),
    accessibility: Object.freeze({ summary: clip(summary, 400), description }), data: d,
  });
}

/** Visualization specs for every graph and diagram in a result (bounded). */
export function visualSpecs(r: ScientificResult): readonly VisualSpec[] {
  const assumptions = r.notices.filter((n) => /^Assumption|assum|Assumes/i.test(n)).slice(0, 6);
  return Object.freeze([...r.graphs.map((g) => graphSpec(g, assumptions)), ...r.diagrams.map((d) => diagramSpec(d, assumptions))].slice(0, MAX_SPECS));
}
