// Vector-outline geometry: what is OBSERVED versus what is INFERRED (Agent 2, P1f section C).
//
// Agent 1's E2 export provides vector OUTLINES of ink (closed polygons around each mark), not
// timestamped pen strokes. This module keeps the two apart, by type and at run time:
//   - ObservedOutline: geometry exactly as exported. Nothing is added to it.
//   - InferredStroke: a centreline estimated from one outline, with a geometric uncertainty. It
//     NEVER carries timing, pressure, pen direction or writing order: the export does not contain
//     them, so any such value would be fabricated. An optional reading-order RANK may be attached,
//     and it is always labelled as a spatial heuristic (top-to-bottom, left-to-right), not as the
//     order in which the student wrote.
// Detection of a diagram region never establishes what the diagram means (`meaning: null`).
// No accuracy is claimed: thresholds are heuristics for routing and flagging only. Pure and
// bounded; synthetic geometry in tests.
import type { BBox, Stroke } from '../contracts/index.ts';

export interface ObservedOutline {
  readonly source: 'export-vector-outline';
  /** Closed polygon, page coordinates, as exported. */
  readonly points: readonly { readonly x: number; readonly y: number }[];
}

export interface InferredStroke {
  readonly inferred: true;
  readonly basis: 'outline-principal-axis';
  /** Estimated centreline: two or more points along the outline's main axis. */
  readonly centreline: readonly { readonly x: number; readonly y: number }[];
  /** Estimated ink width (minor extent of the outline). */
  readonly width: number;
  /** 0 (thin, elongated outline: a confident centreline) .. 1 (blob or complex shape: unreliable). */
  readonly uncertainty: number;
  /** Angle of the main axis in degrees, -90..90 (0 = horizontal). Geometry, not pen direction. */
  readonly axisDeg: number;
  readonly order: { readonly rank: number; readonly basis: 'spatial-heuristic' } | null;
}

export const OUTLINE_LIMITS = Object.freeze({ maxOutlines: 20_000, maxPointsPerOutline: 4_000 });
const FORBIDDEN_FIELDS = ['t', 'time', 'timestamp', 'timestamps', 'pressure', 'tilt', 'speed', 'velocity', 'direction', 'penDown', 'writtenAt'];

/** True when the value looks like timing, pressure or pen data that an outline cannot provide. */
export function hasFabricatedPenData(v: unknown): boolean {
  if (typeof v !== 'object' || v === null) return false;
  if (Array.isArray(v)) return v.some(hasFabricatedPenData);
  for (const [k, x] of Object.entries(v)) {
    if (FORBIDDEN_FIELDS.includes(k)) return true;
    if (k === 'order' && x !== null && (x as { basis?: unknown }).basis !== 'spatial-heuristic') return true;
    if (typeof x === 'object' && hasFabricatedPenData(x)) return true;
  }
  return false;
}

/** Principal-axis centreline of one observed outline. Never adds timing or pressure. */
export function inferStroke(o: ObservedOutline): InferredStroke | null {
  const pts = o.points;
  if (pts.length < 3 || pts.length > OUTLINE_LIMITS.maxPointsPerOutline) return null;
  if (!pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))) return null;
  let mx = 0, my = 0;
  for (const p of pts) { mx += p.x; my += p.y; }
  mx /= pts.length; my /= pts.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of pts) { const dx = p.x - mx, dy = p.y - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ux = Math.cos(theta), uy = Math.sin(theta);
  let lo = Infinity, hi = -Infinity, wlo = Infinity, whi = -Infinity;
  for (const p of pts) {
    const a = (p.x - mx) * ux + (p.y - my) * uy;
    const b = -(p.x - mx) * uy + (p.y - my) * ux;
    lo = Math.min(lo, a); hi = Math.max(hi, a); wlo = Math.min(wlo, b); whi = Math.max(whi, b);
  }
  const length = hi - lo, width = whi - wlo;
  if (length <= 0) return null;
  const elongation = width / length; // 0 = a thin line, 1 = as wide as long
  const uncertainty = Math.min(1, Math.max(0, (elongation - 0.15) / 0.6));
  let axisDeg = (theta * 180) / Math.PI;
  if (axisDeg > 90) axisDeg -= 180;
  if (axisDeg <= -90) axisDeg += 180;
  const r = (v: number) => Math.round(v * 100) / 100;
  return {
    inferred: true, basis: 'outline-principal-axis',
    centreline: [{ x: r(mx + lo * ux), y: r(my + lo * uy) }, { x: r(mx + hi * ux), y: r(my + hi * uy) }],
    width: r(width), uncertainty: r(uncertainty), axisDeg: r(axisDeg), order: null,
  };
}

/**
 * Inferred strokes for every outline, with a SPATIAL reading-order rank (line band, then x).
 * The rank is labelled as a heuristic; it is not the writing order.
 */
export function inferStrokes(outlines: readonly ObservedOutline[], lineBand = 40): InferredStroke[] {
  if (outlines.length > OUTLINE_LIMITS.maxOutlines) throw new RangeError('too many outlines');
  const s = outlines.map(inferStroke).filter((x): x is InferredStroke => x !== null);
  const key = (x: InferredStroke) => ({ y: Math.min(x.centreline[0]!.y, x.centreline[1]!.y), x: Math.min(x.centreline[0]!.x, x.centreline[1]!.x) });
  const ranked = [...s].sort((a, b) => { const ka = key(a), kb = key(b); return Math.abs(ka.y - kb.y) > lineBand ? ka.y - kb.y : ka.x - kb.x; });
  return ranked.map((x, rank) => ({ ...x, order: { rank, basis: 'spatial-heuristic' as const } }));
}

/**
 * Converts inferred strokes to the shared Stroke shape for geometry-only consumers (region
 * classification, rasterization). Points carry x and y only: no pressure is invented.
 */
export function toContractStrokes(s: readonly InferredStroke[]): Stroke[] {
  return s.map((x) => ({ points: x.centreline.map((p) => ({ x: p.x, y: p.y })) }));
}

export interface MarginNote {
  readonly bbox: BBox;
  readonly side: 'left' | 'right' | 'top' | 'bottom';
  /** Dominant axis of the writing in this region: rotated notes run along ±90°. */
  readonly rotationDeg: 0 | 90 | -90 | null;
  readonly confidence: number;
}

/** Margin regions (outer 8% of the page) and whether their writing runs rotated. Flag only. */
export function marginNotes(strokes: readonly InferredStroke[], page: { readonly width: number; readonly height: number }, band = 0.08): MarginNote[] {
  const sides: MarginNote['side'][] = ['left', 'right', 'top', 'bottom'];
  const out: MarginNote[] = [];
  for (const side of sides) {
    const inSide = strokes.filter((s) => s.centreline.every((p) =>
      side === 'left' ? p.x < page.width * band : side === 'right' ? p.x > page.width * (1 - band) : side === 'top' ? p.y < page.height * band : p.y > page.height * (1 - band)));
    if (inSide.length < 3) continue;
    const xs = inSide.flatMap((s) => s.centreline.map((p) => p.x)), ys = inSide.flatMap((s) => s.centreline.map((p) => p.y));
    const bbox = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
    // Writing runs along the long side of its bounding box.
    const vertical = bbox.height > bbox.width * 2, horizontal = bbox.width > bbox.height * 2;
    const rotationDeg = vertical ? (side === 'right' ? 90 : -90) : horizontal ? 0 : null;
    const confidence = Math.round(Math.min(0.9, 0.3 + inSide.length * 0.05) * 100) / 100;
    out.push({ bbox, side, rotationDeg, confidence });
  }
  return out;
}

/**
 * Possible partial erasure in an OBSERVED polyline: a gap much larger than the median spacing.
 * The missing part is never reconstructed; the stroke is only flagged.
 */
export function erasureGaps(points: readonly { readonly x: number; readonly y: number }[], factor = 6): number[] {
  if (points.length < 4) return [];
  const d = points.slice(1).map((p, i) => Math.hypot(p.x - points[i]!.x, p.y - points[i]!.y));
  const med = [...d].sort((a, b) => a - b)[Math.floor(d.length / 2)]!;
  if (med <= 0) return [];
  return d.flatMap((x, i) => (x > med * factor ? [i + 1] : []));
}

export interface DiagramRegion {
  readonly kind: 'diagram';
  readonly bbox: BBox;
  /** Always null: detecting a diagram region never establishes what it shows. */
  readonly meaning: null;
  readonly label: 'Diagram region detected — its meaning is not interpreted.';
}
export function diagramRegion(bbox: BBox): DiagramRegion {
  return { kind: 'diagram', bbox, meaning: null, label: 'Diagram region detected — its meaning is not interpreted.' };
}
