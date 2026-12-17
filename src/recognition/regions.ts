// Region classification (Agent 2, P1c, section A). Pure, bounded, heuristic and provider-independent.
// Splits a page's vector strokes into regions that can be routed to the right recognizer:
//   writing | math | table | graph | diagram | struck
// with columns and reading order. It never reads text: it only looks at geometry (stroke length,
// straightness, orientation, layout). Classification confidence is a heuristic score, not a
// measured accuracy; it only steers routing, and every region is still recognized.
//
// P1d (section E) additions, all geometric and all flagged rather than resolved:
//   - crossings-out: horizontal (P1c), diagonal, crossed (X) and scribbled (zig-zag) strikes;
//   - overlapping writing (two lines written over each other) lowers confidence;
//   - raised or lowered small strokes (super/subscripts) are maths cues;
//   - consecutive maths lines in one column form an equation block (multi-line derivations);
//   - regions beside an ambiguous gutter are marked `orderUncertain` (reading order not certain).
//
// #6 I9-R1: regions come in reading order, but each region lists its strokes in the order the page gives
// them (for native strokes, the order they were written). Grouping strokes into lines looks at their
// positions; an online recognizer reads the pen's sequence, so the order is restored on output. The
// classification itself (kinds, boxes, confidence, segmentation) does not depend on it.
import type { BBox, Stroke } from '../contracts/index.ts';
import { segmentLines, strokeBounds } from './strokes.ts';

export type RegionKind = 'writing' | 'math' | 'table' | 'graph' | 'diagram' | 'struck';

export interface Region {
  readonly kind: RegionKind;
  readonly bbox: BBox;
  /** Indexes into the page's strokes, ascending: the page's order (for native strokes, writing order; I9-R1). */
  readonly strokes: readonly number[];
  /** 0-based column, left to right. */
  readonly column: number;
  /** Heuristic classification confidence (0..1). */
  readonly confidence: number;
  /** Structural detail for tables (rows, columns) and graphs (axes found), and P1d cues. */
  readonly detail?: {
    readonly rows?: number; readonly cols?: number; readonly axes?: boolean;
    /** How a struck region was crossed out. */
    readonly strike?: StrikeKind;
    /** Writing overlaps other writing (read with lower confidence). */
    readonly overlap?: boolean;
    /** Raised or lowered small strokes were found (super/subscript cue). */
    readonly scripts?: boolean;
    /** Equation block number: consecutive maths lines of one derivation share it. */
    readonly block?: number;
  };
  /** True when the region sits beside an ambiguous column gutter: its reading order is uncertain. */
  readonly orderUncertain?: boolean;
}

export type StrikeKind = 'horizontal' | 'diagonal' | 'cross' | 'scribble';

export interface RegionOptions {
  readonly maxStrokes?: number;
  readonly maxPoints?: number;
  readonly maxRegions?: number;
  /** Horizontal gap (px) that splits a line into separate segments. */
  readonly segmentGap?: number;
  /** Minimum empty width (px) between columns. */
  readonly gutter?: number;
}

export class RegionLimitError extends RangeError {
  constructor(what: string) { super(`region classification limit exceeded: ${what}`); this.name = 'RegionLimitError'; }
}

interface StrokeInfo { readonly i: number; readonly b: BBox; readonly length: number; readonly straight: number; readonly orient: 'h' | 'v' | 'o'; readonly reversals: number }

/** Horizontal direction reversals with at least `minStep` px of travel between them (zig-zag measure). */
function reversalsOf(pts: readonly { x: number; y: number }[], minStep = 4): number {
  let dir = 0, count = 0, anchor = pts[0]?.x ?? 0;
  for (const p of pts) {
    const d = p.x - anchor;
    if (Math.abs(d) < minStep) continue;
    const nd = Math.sign(d);
    if (dir !== 0 && nd !== dir) count++;
    dir = nd;
    anchor = p.x;
  }
  return count;
}

function info(s: Stroke, i: number): StrokeInfo | null {
  const pts = s.points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const b = strokeBounds([{ points: pts }]);
  if (b === null) return null;
  let length = 0;
  for (let k = 1; k < pts.length; k++) length += Math.hypot(pts[k]!.x - pts[k - 1]!.x, pts[k]!.y - pts[k - 1]!.y);
  const first = pts[0]!, last = pts[pts.length - 1]!;
  const dx = Math.abs(last.x - first.x), dy = Math.abs(last.y - first.y);
  const straight = length === 0 ? 1 : Math.hypot(dx, dy) / length;
  const orient = dy <= 0.15 * dx ? 'h' : dx <= 0.15 * dy ? 'v' : 'o';
  return { i, b, length, straight, orient, reversals: reversalsOf(pts) };
}

const union = (a: BBox, b: BBox): BBox => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
};
const near = (a: BBox, b: BBox, m: number) => a.x - m <= b.x + b.width && b.x - m <= a.x + a.width && a.y - m <= b.y + b.height && b.y - m <= a.y + a.height;
const inside = (inner: BBox, outer: BBox, m = 0) => inner.x >= outer.x - m && inner.y >= outer.y - m && inner.x + inner.width <= outer.x + outer.width + m && inner.y + inner.height <= outer.y + outer.height + m;

const isRule = (s: StrokeInfo) => s.straight > 0.95 && s.length > 80 && s.orient !== 'o';
const isCurve = (s: StrokeInfo) => !isRule(s) && s.length > 250 && Math.max(s.b.width, s.b.height) > 120;

/** Classifies a page's strokes into regions, in reading order (column, then top to bottom). */
export function classifyRegions(strokes: readonly Stroke[], options: RegionOptions = {}): Region[] {
  if (strokes.length > (options.maxStrokes ?? 20_000)) throw new RegionLimitError('strokes');
  let points = 0;
  for (const s of strokes) points += s.points.length;
  if (points > (options.maxPoints ?? 500_000)) throw new RegionLimitError('points');

  const all = strokes.map(info).filter((x): x is StrokeInfo => x !== null);
  const structural = all.filter((s) => isRule(s) || isCurve(s));
  const small = all.filter((s) => !isRule(s) && !isCurve(s));

  // Structures: cluster long strokes; absorb small strokes (labels) inside them.
  const clusters: { b: BBox; members: StrokeInfo[] }[] = [];
  for (const s of structural) {
    const hit = clusters.filter((c) => near(c.b, s.b, 30));
    if (hit.length === 0) { clusters.push({ b: s.b, members: [s] }); continue; }
    const merged = { b: hit.reduce((acc, c) => union(acc, c.b), s.b), members: [s, ...hit.flatMap((c) => c.members)] };
    for (const c of hit) clusters.splice(clusters.indexOf(c), 1);
    clusters.push(merged);
  }

  // Lines of small strokes (writing). A horizontal rule through the middle of a line strikes it.
  const used = new Set<number>();
  const regions: Omit<Region, 'column'>[] = [];
  const textStrokes = small.map((s) => strokes[s.i]!);
  const textIndex = small.map((s) => s.i);
  const segGap = options.segmentGap ?? 100;
  const segments: { b: BBox; members: number[] }[] = [];
  for (const l of segmentLines(textStrokes)) {
    const sorted = l.strokes.map((k) => ({ i: textIndex[k]!, b: strokeBounds([textStrokes[k]!])! })).sort((a, b) => a.b.x - b.b.x);
    let cur: { b: BBox; members: number[] } | null = null;
    for (const m of sorted) {
      if (cur !== null && m.b.x - (cur.b.x + cur.b.width) <= segGap) { cur.b = union(cur.b, m.b); cur.members.push(m.i); continue; }
      if (cur !== null) segments.push(cur);
      cur = { b: m.b, members: [m.i] };
    }
    if (cur !== null) segments.push(cur);
  }
  // A short horizontal bar with writing directly above and below joins those lines (stacked fraction).
  const byStroke = new Map<number, number>();
  segments.forEach((seg, k) => { for (const m of seg.members) byStroke.set(m, k); });
  const parent = segments.map((_, k) => k);
  const find = (k: number): number => (parent[k] === k ? k : (parent[k] = find(parent[k]!)));
  for (const bar of small.filter((x) => x.orient === 'h' && x.straight > 0.9 && x.b.width >= 12)) {
    const overlaps = (o: StrokeInfo) => o.i !== bar.i && o.b.x < bar.b.x + bar.b.width && o.b.x + o.b.width > bar.b.x;
    const above = small.find((o) => overlaps(o) && o.b.y + o.b.height <= bar.b.y + 2 && bar.b.y - (o.b.y + o.b.height) < 24);
    const below = small.find((o) => overlaps(o) && o.b.y >= bar.b.y - 2 && o.b.y - bar.b.y < 24);
    if (above === undefined || below === undefined) continue;
    const ks = [bar.i, above.i, below.i].map((i) => byStroke.get(i)).filter((k): k is number => k !== undefined);
    for (const k of ks.slice(1)) parent[find(k)] = find(ks[0]!);
  }
  const mergedSegs = new Map<number, { b: BBox; members: number[] }>();
  segments.forEach((seg, k) => {
    const root = find(k);
    const cur = mergedSegs.get(root);
    mergedSegs.set(root, cur === undefined ? { b: seg.b, members: [...seg.members] } : { b: union(cur.b, seg.b), members: [...cur.members, ...seg.members] });
  });
  segments.splice(0, segments.length, ...mergedSegs.values());

  // Strike-through: a horizontal rule inside the middle band of a segment, covering most of it.
  const xOverlap = (a: BBox, b: BBox) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const yOverlap = (a: BBox, b: BBox) => Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  for (const seg of segments) {
    const strike = structural.find((r) => isRule(r) && r.orient === 'h'
      && r.b.y >= seg.b.y + seg.b.height * 0.2 && r.b.y <= seg.b.y + seg.b.height * 0.8
      && xOverlap(r.b, seg.b) >= 0.6 * seg.b.width
      && r.b.width <= seg.b.width * 1.6);
    if (strike !== undefined) {
      used.add(strike.i);
      for (const m of seg.members) used.add(m);
      regions.push({ kind: 'struck', bbox: union(seg.b, strike.b), strokes: [...seg.members, strike.i], confidence: 0.7, detail: { strike: 'horizontal' } });
    }
  }
  // P1d: diagonal, crossed (X) and scribbled crossings-out. A diagonal must cross the line's height
  // and most of its width, with writing under it (a lone "/" or "x" is writing). A scribble is a
  // dense zig-zag over most of the segment; scribbled-out writing may be unrecognisable on its own.
  for (const seg of segments) {
    if (seg.members.some((m) => used.has(m))) continue;
    const covers = (s: StrokeInfo, w: number, h: number) => xOverlap(s.b, seg.b) >= w * seg.b.width && yOverlap(s.b, seg.b) >= h * seg.b.height;
    const diagonals = all.filter((s) => !used.has(s.i) && s.orient === 'o' && s.straight > 0.93 && s.length > 30 && covers(s, 0.6, 0.5) && s.b.height >= 0.5 * seg.b.height);
    const scribbles = all.filter((s) => !used.has(s.i) && s.reversals >= 6 && s.length > 3 * (s.b.width + s.b.height) && covers(s, 0.6, 0.3));
    const strikers = [...diagonals, ...scribbles];
    const under = seg.members.filter((m) => !strikers.some((s) => s.i === m));
    if (strikers.length === 0 || (scribbles.length === 0 && under.length === 0)) continue;
    const kind: StrikeKind = scribbles.length > 0 ? 'scribble' : diagonals.length >= 2 ? 'cross' : 'diagonal';
    const ids = [...new Set([...seg.members, ...strikers.map((s) => s.i)])];
    for (const i of ids) used.add(i);
    const b = strikers.reduce((acc, s) => union(acc, s.b), seg.b);
    regions.push({ kind: 'struck', bbox: b, strokes: ids, confidence: kind === 'scribble' ? 0.75 : 0.65, detail: { strike: kind } });
  }
  for (const c of clusters) {
    const members = c.members.filter((m) => !used.has(m.i));
    if (members.length === 0) continue;
    const b = members.reduce((acc, m) => union(acc, m.b), members[0]!.b);
    const labels = small.filter((s) => !used.has(s.i) && inside(s.b, b, 40));
    const h = members.filter((m) => isRule(m) && m.orient === 'h');
    const v = members.filter((m) => isRule(m) && m.orient === 'v');
    const curves = members.filter(isCurve);
    let kind: RegionKind = 'diagram';
    let confidence = 0.5;
    let detail: Region['detail'];
    const corner = h.some((x) => v.some((y) => Math.abs(y.b.x - x.b.x) < 25 && Math.abs(y.b.y + y.b.height - x.b.y) < 25));
    if (h.length >= 2 && v.length >= 2 && curves.length === 0) { kind = 'table'; confidence = 0.8; detail = { rows: h.length - 1, cols: v.length - 1 }; }
    else if (corner && (curves.length > 0 || labels.length > 0 || members.some((m) => m.orient === 'o'))) { kind = 'graph'; confidence = curves.length > 0 ? 0.75 : 0.55; detail = { axes: true }; }
    for (const m of [...members, ...labels]) used.add(m.i);
    regions.push({ kind, bbox: labels.reduce((acc, l) => union(acc, l.b), b), strokes: [...members, ...labels].map((m) => m.i), confidence, ...(detail === undefined ? {} : { detail }) });
  }
  // Remaining writing, grouped into blocks; maths cues: fraction bars and '=' pairs.
  for (const seg of segments) {
    const members = seg.members.filter((i) => !used.has(i));
    if (members.length === 0) continue;
    const infos = members.map((i) => all.find((s) => s.i === i)!).filter((x) => x !== undefined);
    const bars = infos.filter((s) => s.orient === 'h' && s.straight > 0.9 && s.b.width >= 12);
    const fraction = bars.some((bar) => infos.some((o) => o !== bar && o.b.y + o.b.height <= bar.b.y + 2 && o.b.x < bar.b.x + bar.b.width && o.b.x + o.b.width > bar.b.x)
      && infos.some((o) => o !== bar && o.b.y >= bar.b.y - 2 && o.b.x < bar.b.x + bar.b.width && o.b.x + o.b.width > bar.b.x));
    const equals = bars.some((a) => bars.some((b) => b !== a && Math.abs(a.b.x - b.b.x) < 6 && Math.abs(a.b.width - b.b.width) < 8 && b.b.y - a.b.y > 3 && b.b.y - a.b.y < 16));
    const scripts = hasScripts(infos);
    const kind: RegionKind = fraction || equals || scripts ? 'math' : 'writing';
    const over = writtenOver(infos);
    const detail = { ...(scripts ? { scripts: true } : {}), ...(over ? { overlap: true } : {}) };
    regions.push({ kind, bbox: infos.reduce((acc, s) => union(acc, s.b), infos[0]!.b), strokes: members, confidence: over ? 0.45 : fraction ? 0.7 : 0.6, ...(Object.keys(detail).length > 0 ? { detail } : {}) });
  }
  // P1d: writing over writing. Two text regions whose boxes overlap substantially are both flagged.
  const texts = regions.filter((r) => r.kind === 'writing' || r.kind === 'math');
  const overlapped = new Set<Omit<Region, 'column'>>();
  for (let a = 0; a < texts.length; a++) {
    for (let b = a + 1; b < texts.length; b++) {
      const A = texts[a]!.bbox, B = texts[b]!.bbox;
      const ix = xOverlap(A, B), iy = yOverlap(A, B);
      if (ix > 0 && iy > 0 && ix * iy > 0.3 * Math.min(A.width * A.height, B.width * B.height)) { overlapped.add(texts[a]!); overlapped.add(texts[b]!); }
    }
  }
  const flagged = regions.map((r) => (overlapped.has(r) ? { ...r, confidence: Math.min(r.confidence, 0.45), detail: { ...r.detail, overlap: true } } : r));
  if (flagged.length > (options.maxRegions ?? 400)) throw new RegionLimitError('regions');
  return equationBlocks(assignColumns(flagged, options.gutter ?? 64)).map(inPageOrder);
}

/** #6 I9-R1: a region's strokes in the page's order, never by position (an online recognizer needs it). */
function inPageOrder(r: Region): Region {
  return { ...r, strokes: [...r.strokes].sort((a, b) => a - b) };
}

/**
 * Writing over writing inside one line: many letter boxes intersect each other substantially
 * (ordinary handwriting places letters side by side). Bounded to the first 200 strokes.
 */
function writtenOver(infos: readonly StrokeInfo[]): boolean {
  const xs = infos.slice(0, 200).filter((s) => s.orient !== 'h');
  if (xs.length < 4) return false;
  let hits = 0;
  for (let a = 0; a < xs.length; a++) {
    for (let b = a + 1; b < xs.length; b++) {
      const A = xs[a]!.b, B = xs[b]!.b;
      const ix = Math.min(A.x + A.width, B.x + B.width) - Math.max(A.x, B.x), iy = Math.min(A.y + A.height, B.y + B.height) - Math.max(A.y, B.y);
      if (ix > 0 && iy > 0 && ix * iy > 0.2 * Math.min(A.width * A.height, B.width * B.height)) hits++;
    }
  }
  return hits >= Math.max(3, Math.floor(xs.length * 0.3));
}

/** Super/subscript cue: a clearly smaller stroke whose box sits well above the line's top band or below its baseline. */
function hasScripts(infos: readonly StrokeInfo[]): boolean {
  if (infos.length < 2) return false;
  const heights = infos.map((s) => s.b.height).sort((a, b) => a - b);
  const h = heights[Math.floor(heights.length / 2)]!;
  if (!(h > 4)) return false;
  const tops = infos.filter((s) => s.b.height >= 0.8 * h).map((s) => s.b.y).sort((a, b) => a - b);
  const bottoms = infos.filter((s) => s.b.height >= 0.8 * h).map((s) => s.b.y + s.b.height).sort((a, b) => a - b);
  if (tops.length === 0) return false;
  const top = tops[Math.floor(tops.length / 2)]!, base = bottoms[Math.floor(bottoms.length / 2)]!;
  return infos.some((s) => s.b.height <= 0.65 * h && s.orient !== 'h'
    && (s.b.y + s.b.height <= top + 0.45 * h || s.b.y >= base - 0.2 * h));
}

/** Consecutive maths lines of one column, close together and left-aligned, share a block number. */
function equationBlocks(regions: readonly Region[]): Region[] {
  let next = 0;
  const lastInColumn = new Map<number, { r: Region; block: number | null }>();
  const blockOf = new Map<Region, number>();
  for (const r of regions) {
    if (r.kind !== 'math') { if (r.kind !== 'struck') lastInColumn.delete(r.column); continue; }
    const prev = lastInColumn.get(r.column);
    const close = prev !== undefined && r.bbox.y - (prev.r.bbox.y + prev.r.bbox.height) < 1.5 * Math.max(prev.r.bbox.height, r.bbox.height)
      && Math.abs(r.bbox.x - prev.r.bbox.x) < 80;
    if (close) {
      const block = prev!.block ?? next++;
      blockOf.set(prev!.r, block);
      blockOf.set(r, block);
      lastInColumn.set(r.column, { r, block });
    } else {
      lastInColumn.set(r.column, { r, block: null });
    }
  }
  return regions.map((r) => (blockOf.has(r) ? { ...r, detail: { ...r.detail, block: blockOf.get(r)! } } : r));
}

/** Columns from empty vertical gutters (ignoring wide items such as titles), then reading order. */
function assignColumns(regions: readonly Omit<Region, 'column'>[], gutter: number): Region[] {
  if (regions.length === 0) return [];
  const minX = Math.min(...regions.map((r) => r.bbox.x)), maxX = Math.max(...regions.map((r) => r.bbox.x + r.bbox.width));
  const span = maxX - minX;
  const bin = 8;
  const n = Math.max(1, Math.ceil(span / bin));
  const cover = new Uint8Array(n);
  for (const r of regions) {
    if (r.bbox.width > span * 0.6) continue;
    for (let k = Math.floor((r.bbox.x - minX) / bin); k <= Math.min(n - 1, Math.floor((r.bbox.x + r.bbox.width - minX) / bin)); k++) cover[k] = 1;
  }
  const gutters: number[] = [];
  // P1d: an empty run narrower than a gutter but more than half of one makes the order uncertain.
  const nearGutters: number[] = [];
  let run = 0;
  for (let k = 0; k < n; k++) {
    if (cover[k] === 0) run++;
    else {
      if (run * bin >= gutter && k - run > 0) gutters.push(minX + (k - run / 2) * bin);
      else if (run * bin >= gutter * 0.5 && k - run > 0) nearGutters.push(minX + (k - run / 2) * bin);
      run = 0;
    }
  }
  const uncertain = (b: BBox) => nearGutters.some((g) => Math.abs(b.x - g) < gutter || Math.abs(b.x + b.width - g) < gutter);
  const wide = (b: BBox) => b.width > span * 0.6;
  const column = (b: BBox) => (wide(b) ? 0 : gutters.filter((g) => g < b.x + b.width / 2).length);
  // Full-width items (titles, wide diagrams) split the page into sections read in order; within a
  // section, columns are read left to right, each top to bottom.
  const wideTops = regions.filter((r) => wide(r.bbox)).map((r) => r.bbox.y).sort((a, b) => a - b);
  const section = (b: BBox) => wideTops.filter((y) => y < b.y || (wide(b) && y === b.y)).length * 2 - (wide(b) ? 1 : 0);
  return regions
    .map((r) => ({ ...r, column: column(r.bbox), s: section(r.bbox) }))
    .sort((a, b) => a.s - b.s || a.column - b.column || a.bbox.y - b.bbox.y || a.bbox.x - b.bbox.x)
    .map(({ s: _s, ...r }) => (!wide(r.bbox) && uncertain(r.bbox) ? { ...r, orderUncertain: true } : r));
}
