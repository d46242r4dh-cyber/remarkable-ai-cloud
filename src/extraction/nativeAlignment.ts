// E3e: places native strokes (nativeNotebook.ts) on the PDF page of the same notebook, then
// measures how well they fit.
//
// The placement is chosen by evidence, never assumed. Each candidate is scored by the share of
// sampled native points that fall inside the PDF's own ink outlines, and the best score is
// reported with the choice. The format's units and origin are not documented: the reference
// reader states neither.
//
// With a placement, each native stroke is matched to the PDF ink unit that holds most of its
// points. That link is what lets native strokes be scored against a transcription keyed by the
// PDF segmentation's lines.
import type { PageExtraction } from './pageExtraction.ts';
import type { PageVectors } from './vectorContent.ts';
import type { NativeStroke } from './nativeNotebook.ts';

/** reMarkable 2 screen in device pixels. Used only to propose placements, which are then tested. */
export const RM2_SCREEN = Object.freeze({ width: 1404, height: 1872 });

export interface Placement {
  readonly method: 'device-centred-x' | 'device-left-x' | 'ink-bounds';
  /** Page point = native * scale + offset. */
  readonly scale: number;
  readonly dx: number;
  readonly dy: number;
}

export const toPage = (p: Placement, x: number, y: number): [number, number] => [x * p.scale + p.dx, y * p.scale + p.dy];

type Page = PageExtraction;
type Unit = Page['units'][number];

function inside(rings: readonly Float64Array[], rule: 'nonzero' | 'evenodd', x: number, y: number): boolean {
  let winding = 0, crossings = 0;
  for (const r of rings) {
    const n = r.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const yi = r[2 * i + 1]!, yj = r[2 * j + 1]!;
      if ((yi > y) === (yj > y)) continue;
      const xi = r[2 * i]!, xj = r[2 * j]!;
      if (x < xj + ((y - yj) * (xi - xj)) / (yi - yj)) { crossings++; winding += yi > yj ? 1 : -1; }
    }
  }
  return rule === 'evenodd' ? (crossings & 1) === 1 : winding !== 0;
}

/** Ink units of the page with their outline rings and fill rule. */
function unitShapes(page: Page, vectors: PageVectors): Array<{ unit: Unit; rings: Float64Array[]; rule: 'nonzero' | 'evenodd' }> {
  return page.units.map((unit) => {
    const shape = vectors.shapes[unit.source.shape]!;
    return { unit, rings: unit.source.subpaths.map((k) => shape.subpaths[k]!).filter((r) => r.length >= 6), rule: shape.fillRule };
  });
}

const inkStrokes = (strokes: readonly NativeStroke[]) => strokes.filter((s) => s.kind === 'ink' && s.xy.length >= 2);

/** Candidate placements: the two device conventions, and a fit of the ink bounds (inset by half a stroke width). */
export function candidatePlacements(page: Page, vectors: PageVectors, strokes: readonly NativeStroke[]): Placement[] {
  const s = vectors.width / RM2_SCREEN.width;
  const out: Placement[] = [
    { method: 'device-centred-x', scale: s, dx: (RM2_SCREEN.width / 2) * s, dy: 0 },
    { method: 'device-left-x', scale: s, dx: 0, dy: 0 },
  ];
  const ink = inkStrokes(strokes);
  if (ink.length > 0 && page.units.length > 0) {
    let nx0 = Infinity, ny0 = Infinity, nx1 = -Infinity, ny1 = -Infinity;
    for (const st of ink) for (let i = 0; i < st.xy.length; i += 2) { nx0 = Math.min(nx0, st.xy[i]!); nx1 = Math.max(nx1, st.xy[i]!); ny0 = Math.min(ny0, st.xy[i + 1]!); ny1 = Math.max(ny1, st.xy[i + 1]!); }
    const widths = page.units.map((u) => u.width).filter((w) => w > 0).sort((a, b) => a - b);
    const half = widths.length > 0 ? widths[widths.length >> 1]! / 2 : 0;
    const px0 = Math.min(...page.units.map((u) => u.bbox[0])) + half, py0 = Math.min(...page.units.map((u) => u.bbox[1])) + half;
    const px1 = Math.max(...page.units.map((u) => u.bbox[2])) - half, py1 = Math.max(...page.units.map((u) => u.bbox[3])) - half;
    const sx = nx1 > nx0 ? (px1 - px0) / (nx1 - nx0) : NaN, sy = ny1 > ny0 ? (py1 - py0) / (ny1 - ny0) : NaN;
    const fit = Number.isFinite(sx) && Number.isFinite(sy) ? (sx + sy) / 2 : Number.isFinite(sx) ? sx : sy;
    if (Number.isFinite(fit) && fit > 0) out.push({ method: 'ink-bounds', scale: fit, dx: px0 - nx0 * fit, dy: py0 - ny0 * fit });
  }
  return out;
}

export interface StrokeMatch {
  /** Index into the given strokes. */
  readonly stroke: number;
  /** The PDF ink unit holding at least half of the stroke's sampled points, or null. */
  readonly unit: number | null;
  readonly samples: number;
  /** Sampled points inside any PDF ink outline. */
  readonly inside: number;
}

export interface MatchResult {
  readonly placement: Placement;
  /** Share of sampled points (ink strokes only) inside any PDF ink outline. */
  readonly hitRate: number;
  readonly matches: readonly StrokeMatch[];
}

/** Matches every ink stroke to a PDF ink unit under one placement. Eraser and highlighter strokes are not matched. */
export function matchNativeStrokes(page: Page, vectors: PageVectors, strokes: readonly NativeStroke[], placement: Placement, maxSamples = 24): MatchResult {
  const shapes = unitShapes(page, vectors);
  const matches: StrokeMatch[] = [];
  let all = 0, hits = 0;
  strokes.forEach((st, index) => {
    if (st.kind !== 'ink' || st.xy.length < 2) return;
    const n = st.xy.length / 2;
    const k = Math.min(n, maxSamples);
    const count = new Map<number, number>();
    let ins = 0;
    for (let j = 0; j < k; j++) {
      const i = k === 1 ? 0 : Math.round((j * (n - 1)) / (k - 1));
      const [x, y] = toPage(placement, st.xy[2 * i]!, st.xy[2 * i + 1]!);
      let any = false;
      for (const s of shapes) {
        const b = s.unit.bbox;
        if (x < b[0] || x > b[2] || y < b[1] || y > b[3] || !inside(s.rings, s.rule, x, y)) continue;
        any = true;
        count.set(s.unit.id, (count.get(s.unit.id) ?? 0) + 1);
      }
      if (any) ins++;
    }
    let unit: number | null = null, best = 0;
    for (const [u, c] of count) if (c > best || (c === best && unit !== null && u < unit)) { unit = u; best = c; }
    matches.push(Object.freeze({ stroke: index, unit: best * 2 >= k ? unit : null, samples: k, inside: ins }));
    all += k;
    hits += ins;
  });
  return Object.freeze({ placement, hitRate: all === 0 ? 0 : hits / all, matches: Object.freeze(matches) });
}

/** Scores every candidate placement and returns all results, best first. */
export function placeNativeStrokes(page: Page, vectors: PageVectors, strokes: readonly NativeStroke[]): MatchResult[] {
  return candidatePlacements(page, vectors, strokes)
    .map((p) => matchNativeStrokes(page, vectors, strokes, p))
    .sort((a, b) => b.hitRate - a.hitRate);
}

/** The segmentation line of every ink unit on the page. */
export function lineOfUnits(page: Page): Map<number, number> {
  const out = new Map<number, number>();
  for (const r of page.regions) for (const l of r.lines) for (const w of l.words) for (const g of page.words[w]!.groups) for (const u of page.groups[g]!.units) out.set(u, l.id);
  return out;
}

/** Kendall's tau between two equally long sequences, or null with fewer than 2 comparable pairs. */
export function kendallTau(a: readonly number[], b: readonly number[]): number | null {
  let c = 0, d = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = i + 1; j < a.length; j++) {
      const s = Math.sign(a[i]! - a[j]!) * Math.sign(b[i]! - b[j]!);
      if (s > 0) c++; else if (s < 0) d++;
    }
  }
  return c + d < 2 ? null : (c - d) / (c + d);
}
