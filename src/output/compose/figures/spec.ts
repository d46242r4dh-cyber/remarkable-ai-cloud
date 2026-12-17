// Structured figure specifications and their validation (Agent 2, P1c section D).
//
// A figure is DATA describing what to draw. The composer never invents scientific content: every
// label, value, unit, force, component and allele comes from the spec. The only derived content is
// arithmetic on given data (axis ticks, a vector sum, Punnett offspring combinations and counts),
// and each derived item is labelled as derived. A spec that fails validation is not drawn at all;
// the composer shows why instead. Input is UNTRUSTED (it may come from an LLM or another agent).
import { ACCELERATION, CAPACITANCE, CURRENT, FORCE, LENGTH, RESISTANCE, TIME, VELOCITY, VOLTAGE, parseUnit, unitHas } from './units.ts';
import type { Dimension } from './units.ts';

export interface Axis { readonly label: string; readonly unit?: string; readonly min?: number; readonly max?: number }
export type Point = readonly [number, number];

export interface GraphFigure {
  readonly kind: 'graph';
  readonly title: string;
  readonly x: Axis;
  readonly y: Axis;
  readonly series: readonly { readonly label: string; readonly points: readonly Point[]; readonly style?: 'line' | 'points' }[];
  readonly marks?: readonly { readonly x: number; readonly y: number; readonly label: string }[];
}
export type MotionQuantity = 'displacement' | 'distance' | 'velocity' | 'speed' | 'acceleration';
export interface MotionGraphFigure {
  readonly kind: 'motion-graph';
  readonly title: string;
  readonly quantity: MotionQuantity;
  readonly timeUnit: string;
  readonly valueUnit: string;
  readonly points: readonly Point[];
}
export interface Force { readonly label: string; readonly direction: number | 'up' | 'down' | 'left' | 'right'; readonly magnitude?: number; readonly unit?: string }
export interface FreeBodyFigure { readonly kind: 'free-body'; readonly title: string; readonly object?: string; readonly forces: readonly Force[] }
export interface VectorFigure {
  readonly kind: 'vectors';
  readonly title: string;
  readonly unit?: string;
  readonly vectors: readonly { readonly label: string; readonly x: number; readonly y: number; readonly from?: Point }[];
  /** Draw the vector sum of all listed vectors (computed, labelled as such). */
  readonly resultant?: { readonly label: string };
}
export const COMPONENT_TYPES = ['cell', 'battery', 'resistor', 'variable-resistor', 'lamp', 'switch-open', 'switch-closed', 'ammeter', 'voltmeter', 'capacitor', 'diode'] as const;
export type ComponentType = (typeof COMPONENT_TYPES)[number];
export interface CircuitComponent { readonly type: ComponentType; readonly label?: string; readonly value?: number; readonly unit?: string }
export type CircuitElement = CircuitComponent | { readonly parallel: readonly (readonly CircuitComponent[])[] };
export interface CircuitFigure { readonly kind: 'circuit'; readonly title: string; readonly elements: readonly CircuitElement[] }
export interface PunnettFigure {
  readonly kind: 'punnett';
  readonly title: string;
  readonly parent1: { readonly label?: string; readonly gametes: readonly string[] };
  readonly parent2: { readonly label?: string; readonly gametes: readonly string[] };
  /** Optional offspring grid (rows = parent1 gametes); checked against the combinations. */
  readonly offspring?: readonly (readonly string[])[];
}
export interface ProcessFigure { readonly kind: 'process'; readonly title: string; readonly steps: readonly { readonly label: string; readonly detail?: string }[]; readonly cycle?: boolean }
export interface TableFigure { readonly kind: 'table'; readonly title: string; readonly columns: readonly string[]; readonly rows: readonly (readonly string[])[] }

export type Figure = GraphFigure | MotionGraphFigure | FreeBodyFigure | VectorFigure | CircuitFigure | PunnettFigure | ProcessFigure | TableFigure;
export type FigureKind = Figure['kind'];
export const FIGURE_KINDS: readonly FigureKind[] = ['graph', 'motion-graph', 'free-body', 'vectors', 'circuit', 'punnett', 'process', 'table'];

export const FIGURE_LIMITS = {
  title: 120, label: 48, text: 200, series: 4, points: 2_000, marks: 12, forces: 8, vectors: 6,
  circuitSlots: 9, branches: 3, branchComponents: 3, gametes: 4, alleles: 3, steps: 10, columns: 6, rows: 24, cell: 120,
} as const;

export type FigureCheck =
  | { readonly ok: true; readonly figure: Figure; readonly notes: readonly string[] }
  | { readonly ok: false; readonly kind: string; readonly title: string; readonly problems: readonly string[] };

// ---------------------------------------------------------------------------------------------

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Largest magnitude a figure value may have (S6-H01: larger values overflow axis arithmetic). */
export const MAX_FIGURE_MAGNITUDE = 1e15;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_FIGURE_MAGNITUDE;
/** Strips control characters and collapses whitespace. */
function clean(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length === 0 || s.length > max ? null : s;
}

class Checker {
  readonly problems: string[] = [];
  readonly notes: string[] = [];
  fail(msg: string): null { if (this.problems.length < 12) this.problems.push(msg); return null; }
  text(v: unknown, what: string, max: number = FIGURE_LIMITS.label): string | null {
    const s = clean(v, max);
    return s ?? this.fail(`${what} must be non-empty text of at most ${max} characters`);
  }
  optText(v: unknown, what: string, max: number = FIGURE_LIMITS.label): string | undefined {
    if (v === undefined) return undefined;
    return this.text(v, what, max) ?? undefined;
  }
  num(v: unknown, what: string): number | null { return finite(v) ? v : this.fail(`${what} must be a finite number no larger than 1e15 in size`); }
  list(v: unknown, what: string, min: number, max: number): unknown[] | null {
    if (!Array.isArray(v)) return this.fail(`${what} must be a list`);
    if (v.length < min || v.length > max) return this.fail(`${what} must have ${min}–${max} entries (has ${v.length})`);
    return v;
  }
  point(v: unknown, what: string): Point | null {
    if (!Array.isArray(v) || v.length !== 2 || !finite(v[0]) || !finite(v[1])) return this.fail(`${what} must be a pair of finite numbers no larger than 1e15 in size`);
    return [v[0], v[1]];
  }
  unit(v: unknown, what: string, dim?: Dimension, dimName?: string): string | undefined {
    if (v === undefined) return undefined;
    const u = clean(v, 24);
    if (u === null) { this.fail(`${what} must be short text`); return undefined; }
    if (dim !== undefined) {
      if (parseUnit(u) === null) { this.fail(`${what} "${u}" is not a recognized unit`); return undefined; }
      if (!unitHas(u, dim)) { this.fail(`${what} "${u}" is not a unit of ${dimName}`); return undefined; }
    } else if (parseUnit(u) === null) this.note(`Unit "${u}" was not checked.`);
    return u;
  }
  note(msg: string) { if (!this.notes.includes(msg)) this.notes.push(msg); }
}

function axis(c: Checker, v: unknown, what: string): Axis | null {
  if (!isRec(v)) return c.fail(`${what} must describe an axis`);
  const label = c.text(v.label, `${what} label`);
  const unit = c.unit(v.unit, `${what} unit`);
  let min: number | undefined, max: number | undefined;
  if (v.min !== undefined) min = c.num(v.min, `${what} min`) ?? undefined;
  if (v.max !== undefined) max = c.num(v.max, `${what} max`) ?? undefined;
  if (min !== undefined && max !== undefined && !(min < max)) c.fail(`${what} min must be less than max`);
  if (label === null) return null;
  return { label, ...(unit === undefined ? {} : { unit }), ...(min === undefined ? {} : { min }), ...(max === undefined ? {} : { max }) };
}

function inRange(a: Axis, v: number): boolean { return (a.min === undefined || v >= a.min) && (a.max === undefined || v <= a.max); }

function graph(c: Checker, v: Rec): GraphFigure | null {
  const title = c.text(v.title, 'title', FIGURE_LIMITS.title);
  const x = axis(c, v.x, 'x axis'), y = axis(c, v.y, 'y axis');
  const raw = c.list(v.series, 'series', 1, FIGURE_LIMITS.series);
  const series: GraphFigure['series'][number][] = [];
  for (const [i, s] of (raw ?? []).entries()) {
    if (!isRec(s)) { c.fail(`series ${i + 1} must be an object`); continue; }
    const label = c.text(s.label, `series ${i + 1} label`);
    const pts = c.list(s.points, `series ${i + 1} points`, 1, FIGURE_LIMITS.points);
    const style = s.style === undefined || s.style === 'line' || s.style === 'points' ? s.style : c.fail(`series ${i + 1} style must be "line" or "points"`);
    const points: Point[] = [];
    for (const [j, p] of (pts ?? []).entries()) {
      const q = c.point(p, `series ${i + 1} point ${j + 1}`);
      if (q === null) break;
      if (x !== null && y !== null && (!inRange(x, q[0]) || !inRange(y, q[1]))) { c.fail(`series ${i + 1} point ${j + 1} (${q[0]}, ${q[1]}) lies outside the stated axis range`); break; }
      points.push(q);
    }
    if (label !== null) series.push({ label, points, ...(style === undefined || style === null ? {} : { style }) });
  }
  const marks: { x: number; y: number; label: string }[] = [];
  if (v.marks !== undefined) {
    for (const [i, m] of (c.list(v.marks, 'marks', 0, FIGURE_LIMITS.marks) ?? []).entries()) {
      if (!isRec(m)) { c.fail(`mark ${i + 1} must be an object`); continue; }
      const mx = c.num(m.x, `mark ${i + 1} x`), my = c.num(m.y, `mark ${i + 1} y`), label = c.text(m.label, `mark ${i + 1} label`);
      if (mx === null || my === null || label === null) continue;
      if (x !== null && y !== null && (!inRange(x, mx) || !inRange(y, my))) { c.fail(`mark "${label}" lies outside the stated axis range`); continue; }
      marks.push({ x: mx, y: my, label });
    }
  }
  if (title === null || x === null || y === null) return null;
  return { kind: 'graph', title, x, y, series, ...(marks.length > 0 ? { marks } : {}) };
}

const MOTION: Readonly<Record<MotionQuantity, { dim: Dimension; name: string; symbol: string; nonNegative: boolean }>> = {
  displacement: { dim: LENGTH, name: 'length', symbol: 's', nonNegative: false },
  distance: { dim: LENGTH, name: 'length', symbol: 'd', nonNegative: true },
  velocity: { dim: VELOCITY, name: 'velocity', symbol: 'v', nonNegative: false },
  speed: { dim: VELOCITY, name: 'velocity', symbol: 'v', nonNegative: true },
  acceleration: { dim: ACCELERATION, name: 'acceleration', symbol: 'a', nonNegative: false },
};

function motion(c: Checker, v: Rec): MotionGraphFigure | null {
  const title = c.text(v.title, 'title', FIGURE_LIMITS.title);
  const quantity = typeof v.quantity === 'string' && v.quantity in MOTION ? (v.quantity as MotionQuantity) : c.fail('quantity must be displacement, distance, velocity, speed or acceleration');
  const timeUnit = v.timeUnit === undefined ? c.fail('timeUnit is required') : c.unit(v.timeUnit, 'time unit', TIME, 'time');
  const q = quantity === null ? null : MOTION[quantity];
  const valueUnit = v.valueUnit === undefined ? c.fail('valueUnit is required') : q === null ? undefined : c.unit(v.valueUnit, `${quantity} unit`, q.dim, q.name);
  const points: Point[] = [];
  for (const [i, p] of (c.list(v.points, 'points', 2, FIGURE_LIMITS.points) ?? []).entries()) {
    const pt = c.point(p, `point ${i + 1}`);
    if (pt === null) break;
    const prev = points[points.length - 1];
    if (prev !== undefined && !(pt[0] > prev[0])) { c.fail(`time must increase from point to point (point ${i + 1})`); break; }
    if (q?.nonNegative === true && pt[1] < 0) { c.fail(`${quantity} cannot be negative (point ${i + 1})`); break; }
    if (quantity === 'distance' && prev !== undefined && pt[1] < prev[1]) { c.fail(`distance travelled cannot decrease (point ${i + 1})`); break; }
    points.push(pt);
  }
  if (points.length > 0 && points[0]![0] < 0) c.fail('time must not be negative');
  if (title === null || quantity === null || timeUnit === undefined || timeUnit === null || valueUnit === undefined || valueUnit === null) return null;
  return { kind: 'motion-graph', title, quantity, timeUnit, valueUnit, points };
}

export const NAMED_DIRECTIONS: Readonly<Record<string, number>> = { right: 0, up: 90, left: 180, down: 270 };

function freeBody(c: Checker, v: Rec): FreeBodyFigure | null {
  const title = c.text(v.title, 'title', FIGURE_LIMITS.title);
  const object = c.optText(v.object, 'object');
  const forces: Force[] = [];
  for (const [i, f] of (c.list(v.forces, 'forces', 1, FIGURE_LIMITS.forces) ?? []).entries()) {
    if (!isRec(f)) { c.fail(`force ${i + 1} must be an object`); continue; }
    const label = c.text(f.label, `force ${i + 1} label`);
    const direction = typeof f.direction === 'string' && f.direction in NAMED_DIRECTIONS ? (f.direction as Force['direction']) : finite(f.direction) ? f.direction : c.fail(`force ${i + 1} direction must be degrees (anticlockwise from +x) or up/down/left/right`);
    let magnitude: number | undefined;
    if (f.magnitude !== undefined) {
      const m = c.num(f.magnitude, `force ${i + 1} magnitude`);
      if (m !== null && m < 0) c.fail(`force ${i + 1} magnitude must not be negative (reverse the direction instead)`);
      else if (m !== null) magnitude = m;
    }
    const unit = c.unit(f.unit, `force ${i + 1} unit`, FORCE, 'force');
    if (unit !== undefined && f.magnitude === undefined) c.fail(`force ${i + 1} has a unit but no magnitude`);
    if (label !== null && direction !== null) forces.push({ label, direction, ...(magnitude === undefined ? {} : { magnitude }), ...(unit === undefined ? {} : { unit }) });
  }
  const withMag = forces.filter((f) => f.magnitude !== undefined).length;
  if (withMag > 0 && withMag < forces.length) c.note('Arrows are not to scale: not every force has a magnitude.');
  else if (withMag === 0) c.note('Arrows are not to scale: no magnitudes were given.');
  else {
    const units = new Set(forces.map((f) => f.unit ?? ''));
    if (units.size > 1) c.fail('all force magnitudes must use the same unit to be drawn to scale');
  }
  if (title === null) return null;
  return { kind: 'free-body', title, ...(object === undefined ? {} : { object }), forces };
}

function vectors(c: Checker, v: Rec): VectorFigure | null {
  const title = c.text(v.title, 'title', FIGURE_LIMITS.title);
  const unit = c.unit(v.unit, 'unit');
  const out: VectorFigure['vectors'][number][] = [];
  for (const [i, x] of (c.list(v.vectors, 'vectors', 1, FIGURE_LIMITS.vectors) ?? []).entries()) {
    if (!isRec(x)) { c.fail(`vector ${i + 1} must be an object`); continue; }
    const label = c.text(x.label, `vector ${i + 1} label`);
    const vx = c.num(x.x, `vector ${i + 1} x`), vy = c.num(x.y, `vector ${i + 1} y`);
    const from = x.from === undefined ? undefined : c.point(x.from, `vector ${i + 1} start`);
    if (vx !== null && vy !== null && vx === 0 && vy === 0) c.note(`Vector ${label ?? i + 1} is zero and is drawn as a point.`);
    if (label !== null && vx !== null && vy !== null && from !== null) out.push({ label, x: vx, y: vy, ...(from === undefined ? {} : { from }) });
  }
  let resultant: { label: string } | undefined;
  if (v.resultant !== undefined) {
    const label = isRec(v.resultant) ? c.text(v.resultant.label, 'resultant label') : c.fail('resultant must be an object with a label');
    if (label !== null) { resultant = { label }; c.note(`${label} is computed as the vector sum of the vectors shown.`); }
  }
  const all = [...out.map((o) => [Math.abs(o.x), Math.abs(o.y), ...(o.from ?? []).map(Math.abs)]).flat()];
  if (all.some((n) => n > 1e9)) c.fail('vector components are too large to draw');
  if (title === null) return null;
  return { kind: 'vectors', title, ...(unit === undefined ? {} : { unit }), vectors: out, ...(resultant === undefined ? {} : { resultant }) };
}

const COMPONENT_UNITS: Partial<Readonly<Record<ComponentType, { dim: Dimension; name: string }>>> = {
  cell: { dim: VOLTAGE, name: 'voltage' }, battery: { dim: VOLTAGE, name: 'voltage' },
  resistor: { dim: RESISTANCE, name: 'resistance' }, 'variable-resistor': { dim: RESISTANCE, name: 'resistance' }, lamp: { dim: RESISTANCE, name: 'resistance' },
  ammeter: { dim: CURRENT, name: 'current' }, voltmeter: { dim: VOLTAGE, name: 'voltage' }, capacitor: { dim: CAPACITANCE, name: 'capacitance' },
};

function component(c: Checker, v: unknown, where: string): CircuitComponent | null {
  if (!isRec(v)) return c.fail(`${where} must be a component`);
  const type = typeof v.type === 'string' && (COMPONENT_TYPES as readonly string[]).includes(v.type) ? (v.type as ComponentType) : c.fail(`${where} type must be one of ${COMPONENT_TYPES.join(', ')}`);
  const label = c.optText(v.label, `${where} label`, 24);
  let value: number | undefined;
  if (v.value !== undefined) { const n = c.num(v.value, `${where} value`); if (n !== null) value = n; }
  if (type === null) return null;
  const expect = COMPONENT_UNITS[type];
  let unit: string | undefined;
  if (v.unit !== undefined) {
    if (expect === undefined) c.fail(`${where} (${type}) takes no value or unit`);
    else unit = c.unit(v.unit, `${where} unit`, expect.dim, expect.name);
  }
  if (value !== undefined && v.unit === undefined) c.fail(`${where} value needs a unit`);
  if (value !== undefined && value < 0 && type !== 'ammeter' && type !== 'voltmeter') c.fail(`${where} value must not be negative`);
  return { type, ...(label === undefined ? {} : { label }), ...(value === undefined ? {} : { value }), ...(unit === undefined ? {} : { unit }) };
}

function circuit(c: Checker, v: Rec): CircuitFigure | null {
  const title = c.text(v.title, 'title', FIGURE_LIMITS.title);
  const elements: CircuitElement[] = [];
  let slots = 0;
  for (const [i, e] of (c.list(v.elements, 'elements', 1, FIGURE_LIMITS.circuitSlots) ?? []).entries()) {
    if (isRec(e) && 'parallel' in e) {
      const branches: CircuitComponent[][] = [];
      for (const [j, b] of (c.list(e.parallel, `element ${i + 1} branches`, 2, FIGURE_LIMITS.branches) ?? []).entries()) {
        const comps = (c.list(b, `element ${i + 1} branch ${j + 1}`, 1, FIGURE_LIMITS.branchComponents) ?? []).map((x, k) => component(c, x, `element ${i + 1} branch ${j + 1} component ${k + 1}`));
        if (comps.every((x) => x !== null)) branches.push(comps as CircuitComponent[]);
      }
      slots += Math.max(1, ...branches.map((b) => b.length));
      elements.push({ parallel: branches });
    } else {
      const comp = component(c, e, `element ${i + 1}`);
      slots += 1;
      if (comp !== null) {
        elements.push(comp);
        if (comp.type === 'voltmeter') c.note('A voltmeter is drawn in series, as specified; voltmeters are normally connected in parallel.');
      }
    }
  }
  if (slots > FIGURE_LIMITS.circuitSlots) c.fail(`circuit is too large to draw clearly (${slots} positions; at most ${FIGURE_LIMITS.circuitSlots})`);
  const flat = elements.flatMap((e) => ('parallel' in e ? e.parallel.flat() : [e]));
  if (!flat.some((x) => x.type === 'cell' || x.type === 'battery')) c.note('The circuit has no cell or battery.');
  if (title === null) return null;
  return { kind: 'circuit', title, elements };
}

/** Combines two gametes locus by locus, dominant (upper-case) allele first: "AB" × "ab" → "AaBb". */
export function combineGametes(g1: string, g2: string): string {
  let out = '';
  for (let i = 0; i < g1.length; i++) {
    const [a, b] = [g1[i]!, g2[i]!];
    out += a === a.toUpperCase() || b !== b.toUpperCase() ? a + b : b + a;
  }
  return out;
}

function punnett(c: Checker, v: Rec): PunnettFigure | null {
  const title = c.text(v.title, 'title', FIGURE_LIMITS.title);
  const parent = (p: unknown, what: string) => {
    if (!isRec(p)) return c.fail(`${what} must list gametes`);
    const label = c.optText(p.label, `${what} label`, 24);
    const gametes = (c.list(p.gametes, `${what} gametes`, 1, FIGURE_LIMITS.gametes) ?? []).map((g, i) => {
      const s = typeof g === 'string' ? g.trim() : '';
      return /^[A-Za-z]{1,3}$/.test(s) ? s : c.fail(`${what} gamete ${i + 1} must be 1–${FIGURE_LIMITS.alleles} allele letters`);
    });
    if (gametes.some((g) => g === null)) return null;
    return { ...(label === undefined ? {} : { label }), gametes: gametes as string[] };
  };
  const p1 = parent(v.parent1, 'parent 1'), p2 = parent(v.parent2, 'parent 2');
  if (p1 !== null && p2 !== null) {
    const all = [...p1.gametes, ...p2.gametes];
    const loci = all[0]!.length;
    if (all.some((g) => g.length !== loci)) c.fail('every gamete must carry one allele for each gene (same length)');
    else {
      for (let i = 0; i < loci; i++) {
        const genes = new Set(all.map((g) => g[i]!.toLowerCase()));
        if (genes.size !== 1) c.fail(`gene ${i + 1} uses different letters (${[...genes].join(', ')}); alleles of one gene share a letter`);
      }
    }
  }
  let offspring: string[][] | undefined;
  if (v.offspring !== undefined && p1 !== null && p2 !== null && c.problems.length === 0) {
    const rows = c.list(v.offspring, 'offspring', p1.gametes.length, p1.gametes.length);
    if (rows !== null) {
      offspring = [];
      for (const [i, r] of rows.entries()) {
        const row = c.list(r, `offspring row ${i + 1}`, p2.gametes.length, p2.gametes.length);
        if (row === null) break;
        const expected = p2.gametes.map((g) => combineGametes(p1.gametes[i]!, g));
        const norm = (s: unknown) => (typeof s === 'string' ? s.replace(/\s/g, '') : '');
        for (const [j, cell] of row.entries()) {
          if (norm(cell).length !== expected[j]!.length || [...norm(cell)].sort().join('') !== [...expected[j]!].sort().join('')) {
            c.fail(`offspring row ${i + 1} column ${j + 1} is "${norm(cell)}", but ${p1.gametes[i]} × ${p2.gametes[j]} gives ${expected[j]}`);
          }
        }
        offspring.push(expected);
      }
    }
  }
  if (title === null || p1 === null || p2 === null) return null;
  return { kind: 'punnett', title, parent1: p1, parent2: p2, ...(offspring === undefined ? {} : { offspring }) };
}

function process_(c: Checker, v: Rec): ProcessFigure | null {
  const title = c.text(v.title, 'title', FIGURE_LIMITS.title);
  const steps: { label: string; detail?: string }[] = [];
  for (const [i, s] of (c.list(v.steps, 'steps', 2, FIGURE_LIMITS.steps) ?? []).entries()) {
    if (!isRec(s)) { c.fail(`step ${i + 1} must be an object`); continue; }
    const label = c.text(s.label, `step ${i + 1} label`, 60);
    const detail = c.optText(s.detail, `step ${i + 1} detail`, FIGURE_LIMITS.text);
    if (label !== null) steps.push({ label, ...(detail === undefined ? {} : { detail }) });
  }
  if (v.cycle !== undefined && typeof v.cycle !== 'boolean') c.fail('cycle must be true or false');
  if (title === null) return null;
  return { kind: 'process', title, steps, ...(v.cycle === true ? { cycle: true } : {}) };
}

function table(c: Checker, v: Rec): TableFigure | null {
  const title = c.text(v.title, 'title', FIGURE_LIMITS.title);
  const columns = (c.list(v.columns, 'columns', 2, FIGURE_LIMITS.columns) ?? []).map((x, i) => c.text(x, `column ${i + 1}`, 40));
  const rows: string[][] = [];
  for (const [i, r] of (c.list(v.rows, 'rows', 1, FIGURE_LIMITS.rows) ?? []).entries()) {
    const row = c.list(r, `row ${i + 1}`, columns.length, columns.length);
    if (row === null) continue;
    // Empty cells are allowed (shown as a dash); they are never filled in.
    rows.push(row.map((x, j) => (x === '' ? '—' : typeof x === 'number' && Number.isFinite(x) ? String(x) : c.text(x, `row ${i + 1} column ${j + 1}`, FIGURE_LIMITS.cell) ?? '')));
  }
  if (title === null || columns.some((x) => x === null)) return null;
  return { kind: 'table', title, columns: columns as string[], rows };
}

const VALIDATORS: Readonly<Record<FigureKind, (c: Checker, v: Rec) => Figure | null>> = {
  graph, 'motion-graph': motion, 'free-body': freeBody, vectors, circuit, punnett, process: process_, table,
};

/** Validates an untrusted figure spec. Never throws. */
export function validateFigure(input: unknown): FigureCheck {
  const c = new Checker();
  if (!isRec(input)) return { ok: false, kind: 'unknown', title: 'Figure', problems: ['figure must be an object'] };
  const title = clean(input.title, FIGURE_LIMITS.title) ?? 'Figure';
  const kind = typeof input.kind === 'string' && (FIGURE_KINDS as readonly string[]).includes(input.kind) ? (input.kind as FigureKind) : null;
  if (kind === null) return { ok: false, kind: 'unknown', title, problems: [`figure kind must be one of ${FIGURE_KINDS.join(', ')}`] };
  let figure: Figure | null = null;
  try { figure = VALIDATORS[kind](c, input); } catch { c.fail('figure could not be read'); }
  if (figure === null || c.problems.length > 0) return { ok: false, kind, title, problems: c.problems.length > 0 ? c.problems : ['figure is incomplete'] };
  return { ok: true, figure, notes: c.notes };
}
