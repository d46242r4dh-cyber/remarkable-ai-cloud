// E3a: structural segmentation of vector handwriting (synthetic development).
//
// Works on GEOMETRY ONLY. Nothing here recognizes characters: "math-likely"
// means a mathematical STRUCTURE was detected (fraction, equals sign, plus
// sign, raised or lowered script); "text-likely" means written symbols with
// no such structure (digits included); "unknown" means too little evidence.
// Every element keeps the ink units it came from (provenance) and a
// confidence; ambiguous cases are flagged, never resolved by invention. Every
// unit ends up in exactly one place (groups, strikes, graphs, diagrams or
// highlights): nothing is dropped and nothing is added.

import type { InkAnalysis, InkUnit } from './strokes.ts';
import type { BBoxPt } from './vectorContent.ts';
import { arcLengths, boxGap, boxH, boxW, median, unionBox } from './geometry.ts';
import { pdfLimit } from './pdfSyntax.ts';

export const SEGMENTATION_LIMITS = Object.freeze({ maxGroups: 20_000, maxPairChecks: 4_000_000 });

export type Structure = 'fraction' | 'fraction-bar' | 'equals' | 'plus' | 'minus' | null;
export type Role = 'base' | 'superscript' | 'subscript' | 'numerator' | 'denominator';

export interface Group {
  readonly id: number;
  /** Ink units (provenance). For composites: all units of all children. */
  readonly units: readonly number[];
  readonly bbox: BBoxPt;
  readonly structure: Structure;
  readonly role: Role;
  /** For scripts: the base group they attach to (or null if none was found). */
  readonly attachedTo: number | null;
  /** For composites (fractions, equals signs): the leaf groups inside. */
  readonly children: readonly number[];
  /** True for leaf groups (the partition level). */
  readonly leaf: boolean;
}
export interface Strike { readonly unit: number; readonly kind: 'line' | 'scribble'; readonly covers: readonly number[]; readonly confidence: number }
export interface Correction { readonly group: number; readonly earlier: readonly number[]; readonly later: readonly number[]; readonly basis: 'drawing-order-gap-with-overlap'; readonly confidence: number }
export interface Word {
  readonly id: number;
  readonly line: number;
  readonly bbox: BBoxPt;
  readonly groups: readonly number[];
  readonly kind: 'math-likely' | 'text-likely' | 'unknown';
  readonly cues: readonly string[];
  readonly confidence: number;
  readonly crossedOut: boolean;
  readonly overwritten: boolean;
}
export interface Line { readonly id: number; readonly region: number; readonly column: number; readonly bbox: BBoxPt; readonly baseline: number; readonly words: readonly number[]; readonly kind: 'math' | 'text' | 'mixed' | 'unknown' }
export interface Region {
  readonly id: number;
  readonly kind: 'text' | 'math' | 'mixed' | 'unknown' | 'diagram' | 'graph' | 'highlight';
  readonly bbox: BBoxPt;
  readonly column: number | null;
  readonly lines: readonly number[];
  /** Units belonging directly to the region (graphs, diagrams, highlights). */
  readonly units: readonly number[];
  readonly confidence: number;
}
export interface Segmentation {
  readonly pageIndex: number;
  /** Median height of ordinary symbol groups (points): the scale for all thresholds. */
  readonly symbolHeight: number;
  readonly columns: readonly { readonly id: number; readonly x0: number; readonly x1: number }[];
  readonly groups: readonly Group[];
  readonly strikes: readonly Strike[];
  readonly corrections: readonly Correction[];
  readonly words: readonly Word[];
  readonly lines: readonly Line[];
  readonly regions: readonly Region[];
  readonly notes: readonly string[];
}

interface Metrics { len: number; straight: number; angle: number; reversals: number }
function metrics(u: InkUnit): Metrics {
  const c = u.centreline;
  if (c === null || c.length < 4) return { len: Math.hypot(boxW(u.bbox), boxH(u.bbox)), straight: 0, angle: 0, reversals: 0 };
  const cum = arcLengths(c, u.closed);
  const len = cum[cum.length - 1]!;
  const m = c.length / 2;
  const chord = Math.hypot(c[2 * (m - 1)]! - c[0]!, c[2 * (m - 1) + 1]! - c[1]!);
  let angle = (Math.atan2(c[2 * (m - 1) + 1]! - c[1]!, c[2 * (m - 1)]! - c[0]!) * 180) / Math.PI;
  angle = ((angle % 180) + 180) % 180;
  // sharp turns (> 100 degrees) between directions sampled about every 1/16 of the length
  let reversals = 0;
  const step = Math.max(1, Math.round(m / 16));
  let prevDir: number | null = null;
  for (let i = step; i < m; i += step) {
    const dir = Math.atan2(c[2 * i + 1]! - c[2 * (i - step) + 1]!, c[2 * i]! - c[2 * (i - step)]!);
    if (prevDir !== null) {
      let d = Math.abs(dir - prevDir);
      if (d > Math.PI) d = 2 * Math.PI - d;
      if (d > (100 * Math.PI) / 180) reversals++;
    }
    prevDir = dir;
  }
  return { len, straight: u.closed || len === 0 ? 0 : chord / len, angle, reversals };
}
const isHorizontal = (m: Metrics, tol = 12) => m.angle < tol || m.angle > 180 - tol;
const isVertical = (m: Metrics, tol = 12) => Math.abs(m.angle - 90) < tol;
const xOverlap = (a: BBoxPt, b: BBoxPt) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
const yOverlap = (a: BBoxPt, b: BBoxPt) => Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const cx = (b: BBoxPt) => (b.x0 + b.x1) / 2;
const cy = (b: BBoxPt) => (b.y0 + b.y1) / 2;

class UF {
  p: number[];
  constructor(n: number) { this.p = Array.from({ length: n }, (_, i) => i); }
  find(i: number): number { while (this.p[i] !== i) { this.p[i] = this.p[this.p[i]!]!; i = this.p[i]!; } return i; }
  union(a: number, b: number) { this.p[this.find(a)] = this.find(b); }
  sets(members: Iterable<number>): number[][] {
    const m = new Map<number, number[]>();
    for (const i of members) { const r = this.find(i); const l = m.get(r); if (l === undefined) m.set(r, [i]); else l.push(i); }
    return [...m.values()].map((l) => l.sort((a, b) => a - b)).sort((a, b) => a[0]! - b[0]!);
  }
}

export interface SegmentOptions { readonly limits?: Partial<typeof SEGMENTATION_LIMITS> }

export function segment(ink: InkAnalysis, opts: SegmentOptions = {}): Segmentation {
  const lim: Record<string, number> = { ...SEGMENTATION_LIMITS };
  for (const [k, v] of Object.entries(opts.limits ?? {})) {
    if (!(k in SEGMENTATION_LIMITS)) throw new TypeError(`unknown limit ${k}`);
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) lim[k] = Math.min(lim[k]!, v);
  }
  let pairChecks = 0;
  const spend = (n = 1) => { pairChecks += n; if (pairChecks > lim.maxPairChecks!) throw pdfLimit('segmentation-pair-checks'); };
  const units = ink.units;
  const notes = new Set<string>();
  const M = units.map(metrics);
  const n = units.length;
  const empty = (): Segmentation => Object.freeze({ pageIndex: ink.pageIndex, symbolHeight: 0, columns: [], groups: [], strikes: [], corrections: [], words: [], lines: [], regions: [], notes: [] });
  if (n === 0) return empty();

  const neighbours = units.map(() => [] as Array<{ j: number; kind: 'touch' | 'cross' }>);
  for (const c of ink.contacts) { neighbours[c.a]!.push({ j: c.b, kind: c.kind }); neighbours[c.b]!.push({ j: c.a, kind: c.kind }); }
  const assigned = new Array<string | null>(n).fill(null); // where each unit ended up

  // Highlights (fill regions) are set aside first.
  const highlight = units.filter((u) => u.kind === 'fill-region').map((u) => u.id);
  for (const i of highlight) assigned[i] = 'highlight';

  // Reference scale from the initial connected components (all contacts).
  const uf0 = new UF(n);
  for (const c of ink.contacts) uf0.union(c.a, c.b);
  const comps0 = uf0.sets(units.map((u) => u.id).filter((i) => assigned[i] === null));
  const box = (ids: readonly number[]) => ids.map((i) => units[i]!.bbox).reduce(unionBox);
  // Writing scale: median height of writing-sized components (at most 25 pen widths); a page
  // with no writing-sized ink (only diagrams or graphs) falls back to 8 pen widths, which is
  // noted. Shapes must never set the scale, or every "symbol-sized" test breaks.
  const penWidth = median(units.map((u) => u.width.median).filter((w) => w > 0)) || 1;
  const writingSized = comps0.map((c) => box(c)).filter((b) => Math.max(boxW(b), boxH(b)) <= 25 * penWidth).map(boxH).filter((h) => h > 0);
  if (writingSized.length === 0) notes.add('scale-from-pen-width');
  const h0 = writingSized.length > 0 ? median(writingSized) : 8 * penWidth;

  // Graphs: two long straight perpendicular units meeting near an end of each (axes).
  const graphs: Array<{ axes: [number, number]; bbox: BBoxPt; units: number[] }> = [];
  for (let i = 0; i < n; i++) {
    if (assigned[i] !== null || M[i]!.straight < 0.97 || !isHorizontal(M[i]!) || M[i]!.len < 3 * h0) continue;
    for (const { j } of neighbours[i]!) {
      if (assigned[j] !== null || M[j]!.straight < 0.97 || !isVertical(M[j]!) || M[j]!.len < 3 * h0) continue;
      const a = units[i]!.bbox, b = units[j]!.bbox;
      const nearEnd = (v: number, lo: number, hi: number) => Math.min(Math.abs(v - lo), Math.abs(v - hi)) <= 0.25 * (hi - lo) + 1;
      if (!nearEnd(cx(b), a.x0, a.x1) || !nearEnd(cy(a), b.y0, b.y1)) continue;
      const axesBox = unionBox(a, b);
      const pad = 1.5 * h0;
      const area = { x0: axesBox.x0 - pad, y0: axesBox.y0 - pad, x1: axesBox.x1 + pad, y1: axesBox.y1 + pad };
      const members = units.filter((u) => assigned[u.id] === null && cx(u.bbox) >= area.x0 && cx(u.bbox) <= area.x1 && cy(u.bbox) >= area.y0 && cy(u.bbox) <= area.y1).map((u) => u.id);
      for (const m of members) assigned[m] = 'graph';
      graphs.push({ axes: [i, j], bbox: box(members), units: members });
      break;
    }
  }

  // Strikes: long straight-ish or zig-zag strokes crossing at least two other units.
  const strikes: Array<{ unit: number; kind: 'line' | 'scribble'; crossed: number[] }> = [];
  for (let i = 0; i < n; i++) {
    if (assigned[i] !== null || units[i]!.kind !== 'stroke' || M[i]!.len < 1.5 * h0) continue;
    const symbolSized = (j: number) => Math.max(boxW(units[j]!.bbox), boxH(units[j]!.bbox)) <= 2.5 * h0;
    const crossed = neighbours[i]!.filter((x) => x.kind === 'cross' && assigned[x.j] === null && symbolSized(x.j)).map((x) => x.j);
    if (crossed.length < 2) continue;
    const m = M[i]!;
    const line = m.straight >= 0.9 && (m.angle < 30 || m.angle > 150);
    const scribble = m.reversals >= 4;
    if (!line && !scribble) continue;
    strikes.push({ unit: i, kind: line ? 'line' : 'scribble', crossed });
  }
  for (const s of strikes) assigned[s.unit] = 'strike';

  // Leaf groups: connected through contacts that do not involve set-aside units.
  const free = units.map((u) => u.id).filter((i) => assigned[i] === null);
  const uf = new UF(n);
  for (const c of ink.contacts) if (assigned[c.a] === null && assigned[c.b] === null) uf.union(c.a, c.b);
  let leaves = uf.sets(free);

  // Diagrams: big components (a large loop, or three or more units spanning >= 3 symbol heights), plus what lies inside them.
  const seeds = leaves.filter((g) => {
    const b = box(g);
    const big = Math.max(boxW(b), boxH(b)) >= 3 * h0;
    return big && (g.length >= 3 || g.some((i) => units[i]!.kind === 'loop' && Math.max(boxW(units[i]!.bbox), boxH(units[i]!.bbox)) >= 2 * h0) || g.some((i) => M[i]!.straight < 0.9 && M[i]!.len >= 4 * h0));
  });
  const diagrams: Array<{ bbox: BBoxPt; units: number[] }> = [];
  if (seeds.length > 0) {
    // (connectors that touch shapes are already in the shapes' contact-connected group)
    const inDiagram = new Set(seeds.flat());
    const parts = leaves.filter((g) => g.some((i) => inDiagram.has(i)));
    const dUf = new UF(parts.length);
    for (let a = 0; a < parts.length; a++) {
      for (let b = a + 1; b < parts.length; b++) {
        spend();
        const touching = parts[a]!.some((i) => neighbours[i]!.some((x) => parts[b]!.includes(x.j)));
        if (touching || boxGap(box(parts[a]!), box(parts[b]!)) <= 1.5 * h0) dUf.union(a, b);
      }
    }
    for (const set of dUf.sets(parts.map((_, i) => i))) {
      const ids = set.flatMap((k) => parts[k]!);
      let bb = box(ids);
      // groups fully inside the diagram are its labels
      for (const g of leaves) {
        if (g.some((i) => ids.includes(i))) continue;
        const gb = box(g);
        if (gb.x0 >= bb.x0 && gb.x1 <= bb.x1 && gb.y0 >= bb.y0 && gb.y1 <= bb.y1) { ids.push(...g); bb = unionBox(bb, gb); }
      }
      for (const i of ids) assigned[i] = 'diagram';
      diagrams.push({ bbox: bb, units: ids.sort((x, y) => x - y) });
    }
    leaves = leaves.filter((g) => g.every((i) => assigned[i] === null));
  }
  if (leaves.length > lim.maxGroups!) throw pdfLimit('segmentation-groups');

  // Accents: a dot just above a group joins it.
  const dotIdx = leaves.map((g, k) => (g.length === 1 && units[g[0]!]!.kind === 'dot' ? k : -1)).filter((k) => k >= 0);
  const absorbed = new Set<number>();
  for (const k of dotIdx) {
    const d = box(leaves[k]!);
    let best = -1, bestGap = Infinity;
    leaves.forEach((g, t) => {
      if (t === k || dotIdx.includes(t)) return;
      const b = box(g);
      const gapY = b.y0 - d.y1;
      if (gapY < -0.2 * h0 || gapY > 1.2 * h0) return;
      if (cx(d) < b.x0 - 0.4 * h0 || cx(d) > b.x1 + 0.4 * h0) return;
      if (gapY < bestGap) { bestGap = gapY; best = t; }
    });
    if (best >= 0) { leaves[best] = [...leaves[best]!, ...leaves[k]!].sort((a, b) => a - b); absorbed.add(k); }
  }
  // A dot with nothing to join below it, clearly below a group and within its width, is that group's dot (? and !).
  for (const k of dotIdx) {
    if (absorbed.has(k)) continue;
    const d = box(leaves[k]!);
    let best = -1, bestGap = Infinity;
    leaves.forEach((g, t) => {
      if (t === k || dotIdx.includes(t) || absorbed.has(t)) return;
      const b = box(g);
      const gapY = d.y0 - b.y1;
      if (gapY < 0.05 * h0 || gapY > 0.6 * h0) return;
      if (cx(d) < b.x0 - 0.1 * h0 || cx(d) > b.x1 + 0.1 * h0) return;
      if (gapY < bestGap) { bestGap = gapY; best = t; }
    });
    if (best >= 0) { leaves[best] = [...leaves[best]!, ...leaves[k]!].sort((a, b) => a - b); absorbed.add(k); }
  }
  leaves = leaves.filter((_, k) => !absorbed.has(k));

  const groups: Group[] = [];
  const mk = (ids: number[], structure: Structure, children: number[] = [], leaf = true): number => {
    groups.push({ id: groups.length, units: Object.freeze([...ids].sort((a, b) => a - b)), bbox: box(ids), structure, role: 'base', attachedTo: null, children: Object.freeze(children), leaf });
    return groups.length - 1;
  };
  const single = (g: number[]) => (g.length === 1 ? M[g[0]!]! : null);
  const leafIds = leaves.map((g) => {
    const m = single(g);
    let s: Structure = null;
    if (g.length === 2) {
      const [a, b] = [M[g[0]!]!, M[g[1]!]!];
      const crossing = ink.contacts.some((c) => c.kind === 'cross' && ((c.a === g[0] && c.b === g[1]) || (c.a === g[1] && c.b === g[0])));
      const perp = (isHorizontal(a) && isVertical(b)) || (isVertical(a) && isHorizontal(b));
      const ratio = a.len / Math.max(b.len, 1e-9);
      if (crossing && perp && a.straight > 0.95 && b.straight > 0.95 && ratio > 0.6 && ratio < 1.6) {
        const ba = units[g[0]!]!.bbox, bb = units[g[1]!]!.bbox;
        const centred = Math.abs(cx(ba) - cx(bb)) <= 0.25 * Math.max(boxW(ba), boxW(bb)) && Math.abs(cy(ba) - cy(bb)) <= 0.25 * Math.max(boxH(ba), boxH(bb));
        if (centred) s = 'plus';
      }
    }
    if (m !== null && m.straight > 0.95 && isHorizontal(m) && m.len >= 0.3 * h0) s = 'minus'; // provisional: may become a fraction bar or part of "="
    return mk(g, s);
  });

  // Equals signs: two short parallel horizontal bars, stacked close, similar length.
  const used = new Set<number>();
  const top: number[] = [];
  for (const a of leafIds) {
    if (used.has(a) || groups[a]!.structure !== 'minus') continue;
    const A = groups[a]!.bbox;
    const partner = leafIds.find((b) => {
      if (b === a || used.has(b) || groups[b]!.structure !== 'minus') return false;
      const B = groups[b]!.bbox;
      const ratio = boxW(A) / Math.max(boxW(B), 1e-9);
      return B.y0 > A.y1 && B.y0 - A.y1 <= 0.6 * h0 && ratio > 0.6 && ratio < 1.6 && xOverlap(A, B) >= 0.6 * Math.min(boxW(A), boxW(B))
        && !leafIds.some((c) => c !== a && c !== b && xOverlap(groups[c]!.bbox, A) > 0 && groups[c]!.bbox.y0 >= A.y1 && groups[c]!.bbox.y1 <= B.y0);
    });
    if (partner !== undefined) {
      used.add(a); used.add(partner);
      top.push(mk([...groups[a]!.units, ...groups[partner]!.units], 'equals', [a, partner], false));
    }
  }

  // Fractions: a horizontal bar with groups directly above and below it.
  const isTop = (g: number) => !used.has(g);
  for (const bar of leafIds) {
    if (used.has(bar) || groups[bar]!.structure !== 'minus') continue;
    const B = groups[bar]!.bbox;
    const span = (g: number) => cx(groups[g]!.bbox) >= B.x0 - 0.2 * h0 && cx(groups[g]!.bbox) <= B.x1 + 0.2 * h0;
    const cand = [...leafIds.filter(isTop), ...top].filter((g) => g !== bar && span(g));
    const above = cand.filter((g) => { const b = groups[g]!.bbox; return b.y1 <= cy(B) && B.y0 - b.y1 <= 1.0 * h0; });
    const below = cand.filter((g) => { const b = groups[g]!.bbox; return b.y0 >= cy(B) && b.y0 - B.y1 <= 1.0 * h0; });
    if (above.length === 0 || below.length === 0) continue;
    const wa = boxW(above.map((g) => groups[g]!.bbox).reduce(unionBox));
    const wb = boxW(below.map((g) => groups[g]!.bbox).reduce(unionBox));
    if (Math.max(wa, wb) < 0.4 * boxW(B) || Math.min(wa, wb) < 0.15 * boxW(B) || wa > 1.6 * boxW(B) || wb > 1.6 * boxW(B)) continue;
    (groups[bar] as { structure: Structure }).structure = 'fraction-bar';
    for (const g of above) (groups[g] as { role: Role }).role = 'numerator';
    for (const g of below) (groups[g] as { role: Role }).role = 'denominator';
    const kids = [bar, ...above, ...below];
    for (const k of kids) used.add(k);
    for (const k of kids) { const t = top.indexOf(k); if (t >= 0) top.splice(t, 1); }
    top.push(mk(kids.flatMap((k) => [...groups[k]!.units]), 'fraction', kids, false));
  }
  const topLevel = [...leafIds.filter((g) => !used.has(g)), ...top];

  // Corrections: units of one group whose drawing order is interrupted by other ink AND that overlap (written over).
  const corrections: Correction[] = [];
  const order = (i: number) => units[i]!.provenance.drawingOrder;
  for (const g of leafIds) {
    const us = [...groups[g]!.units].sort((a, b) => order(a) - order(b));
    for (let k = 1; k < us.length; k++) {
      const between = units.some((u) => order(u.id) > order(us[k - 1]!) && order(u.id) < order(us[k]!) && !us.includes(u.id) && assigned[u.id] !== 'strike');
      if (!between) continue;
      const earlier = us.slice(0, k), later = us.slice(k);
      const be = box(earlier), bl = box(later);
      const inter = xOverlap(be, bl) * yOverlap(be, bl);
      const smaller = Math.min(boxW(be) * boxH(be), boxW(bl) * boxH(bl));
      if (smaller > 0 && inter / smaller >= 0.5 && boxH(bl) >= 0.5 * h0) {
        corrections.push(Object.freeze({ group: g, earlier: Object.freeze(earlier), later: Object.freeze(later), basis: 'drawing-order-gap-with-overlap' as const, confidence: 0.5 }));
        break;
      }
    }
  }

  // Symbol height from ordinary top-level groups.
  const ordinary = topLevel.filter((g) => groups[g]!.structure === null);
  const h = median(ordinary.map((g) => boxH(groups[g]!.bbox))) || h0;

  // Columns: vertical gutters in the x-projection of all top-level groups.
  const spans = topLevel.map((g) => [groups[g]!.bbox.x0, groups[g]!.bbox.x1] as [number, number]).sort((a, b) => a[0] - b[0]);
  const columns: Array<{ id: number; x0: number; x1: number }> = [];
  for (const [a, b] of spans) {
    const last = columns[columns.length - 1];
    if (last !== undefined && a - last.x1 <= 2.5 * h) last.x1 = Math.max(last.x1, b);
    else columns.push({ id: columns.length, x0: a, x1: b });
  }
  const columnOf = (g: number) => columns.findIndex((c) => cx(groups[g]!.bbox) >= c.x0 && cx(groups[g]!.bbox) <= c.x1);

  // Lines: groups in a column that overlap vertically (relative to the smaller height) form a row.
  const lineUf = new UF(groups.length);
  for (let a = 0; a < topLevel.length; a++) {
    for (let b = a + 1; b < topLevel.length; b++) {
      spend();
      const ga = groups[topLevel[a]!]!, gb = groups[topLevel[b]!]!;
      if (columnOf(ga.id) !== columnOf(gb.id)) continue;
      const ov = yOverlap(ga.bbox, gb.bbox);
      const smaller = Math.min(boxH(ga.bbox), boxH(gb.bbox));
      const centres = Math.abs(cy(ga.bbox) - cy(gb.bbox)) <= 0.75 * Math.max(boxH(ga.bbox), boxH(gb.bbox));
      if (smaller > 0 && ov >= 0.3 * smaller && centres) lineUf.union(ga.id, gb.id);
    }
  }
  // scripts raised or lowered clear of their base still belong to the base's line
  for (const g of topLevel) {
    const G = groups[g]!;
    if (G.structure !== null) continue;
    for (const o of topLevel) {
      if (o === g) continue;
      const B = groups[o]!;
      const gap = G.bbox.x0 - B.bbox.x1;
      if (gap < -0.3 * h || gap > 0.6 * h || boxH(G.bbox) > 1.2 * boxH(B.bbox) || columnOf(g) !== columnOf(o)) continue;
      const raised = G.bbox.y1 <= cy(B.bbox) + 0.1 * h && G.bbox.y1 >= B.bbox.y0 - 0.5 * h;
      const lowered = G.bbox.y0 >= cy(B.bbox) - 0.1 * h && G.bbox.y0 <= B.bbox.y1 + 0.5 * h;
      if (raised || lowered) { lineUf.union(g, o); break; }
    }
  }
  const rows = lineUf.sets(topLevel).map((r) => r.sort((a, b) => groups[a]!.bbox.x0 - groups[b]!.bbox.x0));
  rows.sort((a, b) => columnOf(a[0]!) - columnOf(b[0]!) || box(a.flatMap((g) => [...groups[g]!.units])).y0 - box(b.flatMap((g) => [...groups[g]!.units])).y0);

  const words: Word[] = [];
  const lines: Line[] = [];
  const strikeCovers = strikes.map((s) => new Set(s.crossed));
  for (const row of rows) {
    const bb = row.map((g) => groups[g]!.bbox).reduce(unionBox);
    const normal = row.filter((g) => groups[g]!.structure === null && boxH(groups[g]!.bbox) >= 0.5 * h && boxH(groups[g]!.bbox) <= 2.5 * h);
    const hMid = median(normal.map((g) => boxH(groups[g]!.bbox)));
    const body = normal.filter((g) => boxH(groups[g]!.bbox) >= hMid);
    const baseline = body.length > 0 ? median(body.map((g) => groups[g]!.bbox.y1)) : bb.y1;
    const topMed = body.length > 0 ? median(body.map((g) => groups[g]!.bbox.y0)) : bb.y0;
    // scripts
    for (const g of row) {
      const G = groups[g]!;
      if (G.structure !== null || normal.length < 1) continue;
      // position is the main evidence; size only excludes clearly full-height symbols
      const small = boxH(G.bbox) <= 1.1 * (baseline - topMed);
      let role: Role = 'base';
      if (small && G.bbox.y1 < baseline - 0.3 * h) role = 'superscript';
      else if (small && G.bbox.y1 > baseline + 0.25 * h && G.bbox.y0 > topMed + 0.25 * h) role = 'subscript';
      if (role === 'base') continue;
      const left = row.filter((o) => o !== g && groups[o]!.bbox.x1 <= G.bbox.x0 + 0.3 * h && G.bbox.x0 - groups[o]!.bbox.x1 <= 1.0 * h);
      const base = left.sort((a, b) => groups[b]!.bbox.x1 - groups[a]!.bbox.x1)[0];
      // no base on the left, or not clear of the base's middle (descenders, symbols): not a script
      if (base === undefined) { notes.add('raised-or-lowered-ink-without-base'); continue; }
      const mid = cy(groups[base]!.bbox);
      if (role === 'superscript' ? G.bbox.y1 > mid : G.bbox.y0 < mid) continue;
      (groups[g] as { role: Role }).role = role;
      (groups[g] as { attachedTo: number | null }).attachedTo = base;
    }
    // words: split at gaps clearly larger than the letter gaps (two-class split on gaps)
    const gaps: number[] = [];
    let reach = groups[row[0]!]!.bbox.x1;
    for (let k = 1; k < row.length; k++) {
      const G = groups[row[k]!]!;
      const attached = G.attachedTo !== null && (G.role === 'superscript' || G.role === 'subscript');
      gaps.push(attached ? -Infinity : G.bbox.x0 - reach);
      reach = Math.max(reach, G.bbox.x1);
    }
    const finite = gaps.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
    let threshold = Infinity;
    if (finite.length > 0) {
      let bestJump = 0;
      for (let k = 1; k < finite.length; k++) {
        const lo = Math.max(finite[k - 1]!, 0.02 * h), hi = finite[k]!;
        if (hi >= 0.4 * h && hi / lo >= 2.2 && hi - lo > bestJump) { bestJump = hi - lo; threshold = (lo + hi) / 2; }
      }
      if (threshold === Infinity) threshold = 0.55 * h;
    }
    const lineId = lines.length;
    const wordIds: number[] = [];
    let current: number[] = [row[0]!];
    const flush = () => {
      const gs = current;
      const wb = gs.map((g) => groups[g]!.bbox).reduce(unionBox);
      const cues: string[] = [];
      for (const g of gs) {
        const G = groups[g]!;
        if (G.structure === 'fraction' || G.structure === 'equals' || G.structure === 'plus') cues.push(G.structure);
        if (G.role === 'superscript' || G.role === 'subscript') cues.push(G.role);
        if (G.structure === 'minus' && gs.length === 1) cues.push('minus');
      }
      const strong = cues.some((c) => c !== 'minus');
      const kind: Word['kind'] = strong || cues.length > 0 ? 'math-likely' : gs.length >= 2 ? 'text-likely' : 'unknown';
      const confidence = cues.some((c) => c === 'fraction' || c === 'equals') ? 0.75 : strong ? 0.6 : cues.length > 0 ? 0.45 : kind === 'text-likely' ? 0.5 : 0.3;
      const wordUnits = new Set(gs.flatMap((g) => [...groups[g]!.units]));
      const crossedOut = strikes.some((s, k) => {
        const sb = units[s.unit]!.bbox;
        const covered = [...strikeCovers[k]!].filter((u) => wordUnits.has(u)).length;
        return covered >= 2 && xOverlap(sb, wb) >= 0.5 * boxW(wb);
      });
      const overwritten = corrections.some((c) => gs.some((g) => groups[g]!.children.includes(c.group) || g === c.group));
      words.push(Object.freeze({ id: words.length, line: lineId, bbox: wb, groups: Object.freeze([...gs]), kind, cues: Object.freeze([...new Set(cues)]), confidence, crossedOut, overwritten }));
      wordIds.push(words.length - 1);
    };
    for (let k = 1; k < row.length; k++) {
      if (gaps[k - 1]! > threshold) { flush(); current = [row[k]!]; } else current.push(row[k]!);
    }
    flush();
    const kinds = new Set(wordIds.map((w) => words[w]!.kind).filter((k) => k !== 'unknown'));
    const kind: Line['kind'] = kinds.size === 0 ? 'unknown' : kinds.size === 2 ? 'mixed' : kinds.has('math-likely') ? 'math' : 'text';
    lines.push({ id: lineId, region: -1, column: columnOf(row[0]!), bbox: bb, baseline, words: Object.freeze(wordIds), kind });
  }

  // Regions: consecutive lines in one column with small vertical gaps.
  const regions: Region[] = [];
  const lineH = median(lines.map((l) => boxH(l.bbox))) || h;
  let currentRegion: number[] = [];
  const flushRegion = () => {
    if (currentRegion.length === 0) return;
    const ls = currentRegion.map((i) => lines[i]!);
    const kinds = new Set(ls.map((l) => l.kind).filter((k) => k !== 'unknown'));
    const kind: Region['kind'] = kinds.size === 0 ? 'unknown' : kinds.size > 1 || kinds.has('mixed') ? 'mixed' : kinds.has('math') ? 'math' : 'text';
    const id = regions.length;
    for (const l of currentRegion) (lines[l] as { region: number }).region = id;
    regions.push(Object.freeze({ id, kind, bbox: ls.map((l) => l.bbox).reduce(unionBox), column: ls[0]!.column, lines: Object.freeze([...currentRegion]), units: Object.freeze([]), confidence: kind === 'unknown' ? 0.3 : 0.5 }));
    currentRegion = [];
  };
  lines.forEach((l, i) => {
    const prev = currentRegion.length > 0 ? lines[currentRegion[currentRegion.length - 1]!]! : null;
    if (prev !== null && (prev.column !== l.column || l.bbox.y0 - prev.bbox.y1 > 2.0 * lineH)) flushRegion();
    currentRegion.push(i);
  });
  flushRegion();
  for (const g of graphs) regions.push(Object.freeze({ id: regions.length, kind: 'graph' as const, bbox: g.bbox, column: null, lines: Object.freeze([]), units: Object.freeze([...g.units].sort((a, b) => a - b)), confidence: 0.6 }));
  for (const d of diagrams) regions.push(Object.freeze({ id: regions.length, kind: 'diagram' as const, bbox: d.bbox, column: null, lines: Object.freeze([]), units: Object.freeze(d.units), confidence: 0.5 }));
  if (highlight.length > 0) regions.push(Object.freeze({ id: regions.length, kind: 'highlight' as const, bbox: box(highlight), column: null, lines: Object.freeze([]), units: Object.freeze(highlight), confidence: 0.7 }));
  if (corrections.length > 0) notes.add('possible-corrections-flagged');
  if (strikes.length > 0) notes.add('crossed-out-ink-kept-separately');

  return Object.freeze({
    pageIndex: ink.pageIndex,
    symbolHeight: h,
    columns: Object.freeze(columns.map((c) => Object.freeze(c))),
    groups: Object.freeze(groups.map((g) => Object.freeze(g))),
    strikes: Object.freeze(strikes.map((s) => Object.freeze({ unit: s.unit, kind: s.kind, covers: Object.freeze(s.crossed), confidence: s.kind === 'line' ? 0.7 : 0.6 }))),
    corrections: Object.freeze(corrections),
    words: Object.freeze(words),
    lines: Object.freeze(lines.map((l) => Object.freeze(l))),
    regions: Object.freeze(regions),
    notes: Object.freeze([...notes].sort()),
  });
}
