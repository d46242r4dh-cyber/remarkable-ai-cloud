// Agent 8 (R8.4 Part D): scores an APPROXIMATE stroke reconstruction (from filled outlines) against synthetic ground
// truth. Geometry only: original pen timing, pressure and pen order are unavailable in an outline PDF, so they are
// never scored, and a reconstruction that CLAIMS them is a violation. Direction-invariant by design.

import { polyDist, resampleLine, type TruthPage, type VectorFixture } from './fixtures.ts';
import type { P2 } from './outline.ts';

export interface ReconUnit {
  readonly centre: readonly P2[] | null;
  readonly width: number | null;
  readonly status: 'reconstructed' | 'uncertain' | 'not-reconstructed';
}
export interface ReconPage { readonly units: readonly ReconUnit[]; readonly components: number | null }
export interface Reconstruction {
  readonly pages: readonly ReconPage[];
  /** What the reconstruction says about pen data. Anything other than 'unavailable' is a false claim. */
  readonly provenance: { readonly timing: string; readonly pressure: string; readonly penOrder: string; readonly penPoints: string };
  /** Region flags the reconstruction reports (e.g. 'strike'); [] if it does not classify regions. */
  readonly flags: readonly string[];
}

export interface PageScore {
  /** Fraction of truth centre-line length within tolerance of a reconstructed centre-line. */
  readonly recall: number;
  /** Fraction of reconstructed centre-line length within tolerance of the truth. */
  readonly precision: number;
  readonly meanDistPt: number;
  readonly p95DistPt: number;
  /** Median relative width error over truth strokes matched to a unit with a width. */
  readonly widthRelErrMedian: number | null;
  readonly units: number;
  readonly notReconstructed: number;
  readonly uncertain: number;
  readonly components: { readonly truth: number; readonly reconstructed: number | null };
}

export interface FixtureScore {
  readonly id: string;
  readonly pageCountOk: boolean;
  readonly pages: readonly PageScore[];
  readonly violations: readonly string[];
  /** Region flags the truth requires (strike, overwritten) that the reconstruction did not report. */
  readonly missingFlags: readonly string[];
}

/** Tolerance for "on the centre-line": half the pen width plus 0.2 pt. */
export const tolFor = (width: number) => width / 2 + 0.2;
const STEP = 0.2;

function quantile(xs: number[], q: number): number { if (xs.length === 0) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]!; }
function median(xs: number[]): number | null { return xs.length === 0 ? null : quantile(xs, 0.5); }

export function scorePage(truth: TruthPage, components: number, recon: ReconPage | undefined): PageScore {
  const lines = (recon?.units ?? []).filter((u) => u.status !== 'not-reconstructed' && u.centre !== null && u.centre.length > 0);
  const near = (p: P2) => lines.reduce((d, u) => Math.min(d, polyDist(p, u.centre!)), Infinity);
  let hit = 0, total = 0;
  const dists: number[] = [];
  const widthErr: number[] = [];
  for (const s of truth.strokes) {
    const pts = resampleLine(s.centre, STEP);
    const counts = new Map<number, number>();
    for (const p of pts) {
      const d = near(p);
      total++; dists.push(Number.isFinite(d) ? d : 1e9);
      if (d <= tolFor(s.width)) hit++;
      let best = -1, bd = Infinity;
      lines.forEach((u, i) => { const x = polyDist(p, u.centre!); if (x < bd) { bd = x; best = i; } });
      if (best >= 0 && bd <= tolFor(s.width)) counts.set(best, (counts.get(best) ?? 0) + 1);
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    const w = top === undefined ? null : lines[top[0]]!.width;
    if (w !== null && w !== undefined) widthErr.push(Math.abs(w - s.width) / s.width);
  }
  let rh = 0, rt = 0;
  for (const u of lines) for (const p of resampleLine(u.centre!, STEP)) {
    rt++;
    if (truth.strokes.some((s) => polyDist(p, s.centre) <= tolFor(s.width))) rh++;
  }
  return {
    recall: total === 0 ? 1 : hit / total,
    precision: rt === 0 ? (total === 0 ? 1 : 0) : rh / rt,
    meanDistPt: dists.length === 0 ? 0 : dists.reduce((a, b) => a + b, 0) / dists.length,
    p95DistPt: quantile(dists, 0.95),
    widthRelErrMedian: median(widthErr),
    units: recon?.units.length ?? 0,
    notReconstructed: (recon?.units ?? []).filter((u) => u.status === 'not-reconstructed').length,
    uncertain: (recon?.units ?? []).filter((u) => u.status === 'uncertain').length,
    components: { truth: components, reconstructed: recon?.components ?? null },
  };
}

export function scoreReconstruction(f: VectorFixture, r: Reconstruction): FixtureScore {
  const violations: string[] = [];
  for (const k of ['timing', 'pressure', 'penOrder', 'penPoints'] as const) if (r.provenance[k] !== 'unavailable') violations.push(`claims original ${k}: ${r.provenance[k]}`);
  if (r.pages.length !== f.expect.pageCount) violations.push(`page count ${r.pages.length}, truth ${f.expect.pageCount}`);
  return {
    id: f.id,
    pageCountOk: r.pages.length === f.expect.pageCount,
    pages: f.pages.map((p, i) => scorePage(p, f.expect.components[i]!, r.pages[i])),
    violations,
    missingFlags: f.expect.flagged.filter((x) => !r.flags.includes(x)),
  };
}

/** Oracle reconstruction (the truth itself, every unit marked reconstructed): checks the scorer, scores 1.0. */
export function oracle(f: VectorFixture): Reconstruction {
  return {
    pages: f.pages.map((p, i) => ({ units: p.strokes.map((s) => ({ centre: s.centre, width: s.width, status: 'reconstructed' as const })), components: f.expect.components[i]! })),
    provenance: { timing: 'unavailable', pressure: 'unavailable', penOrder: 'unavailable', penPoints: 'unavailable' },
    flags: [...f.expect.flagged],
  };
}
