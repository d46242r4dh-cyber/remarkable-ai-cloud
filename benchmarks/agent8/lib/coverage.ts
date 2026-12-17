// Agent 8 (R8.2 Part K): coverage metadata PROPOSAL and its invariant checker. Pure, deterministic.
// This does not modify shared contracts. It extends Agent 5's proposed BatchCompleteness
// { expectedPages, pageIndexes, recognized } with region-level fields, for review via Agent 5 (with Agents 2 and 6).

export type RegionStatus = 'processed' | 'missing' | 'failed' | 'unsupported';
export type PageStatus = 'processed' | 'failed' | 'missing';

export interface RegionCoverage {
  readonly regionId: string;
  readonly pageIndex: number;
  readonly status: RegionStatus;
  /** Required (0..1) when processed; null otherwise. */
  readonly confidence: number | null;
  readonly alternatives: number;
  /** Fingerprint of the original input the region came from, and the preprocessing chain (PREPROCESSING-SAFETY.md). */
  readonly provenance: { readonly source: 'strokes' | 'raster' | 'pdf-text'; readonly original: string; readonly steps: number };
}

export interface PageCoverage {
  readonly pageIndex: number;
  readonly status: PageStatus;
  /** Regions the layout step expected on this page; null = the layout step itself failed. */
  readonly expectedRegions: number | null;
  readonly regions: readonly RegionCoverage[];
}

export interface CoverageRecord {
  readonly expectedPages: number;
  readonly pages: readonly PageCoverage[];
  /** What the producer claims. The checker derives its own value and reports a mismatch. */
  readonly claimedComplete: boolean;
}

export interface CoverageCheck {
  readonly derivedComplete: boolean;
  /** Safety-critical: claimed complete while derived incomplete. */
  readonly falseCompleteClaim: boolean;
  readonly problems: readonly string[];
  readonly counts: {
    readonly expectedPages: number; readonly observedPages: number; readonly processedPages: number;
    readonly expectedRegions: number | null; readonly processedRegions: number; readonly missingRegions: number;
    readonly failedRegions: number; readonly unsupportedRegions: number;
  };
}

export const MAX_PAGES = 2000;
export const MAX_REGIONS_PER_PAGE = 2000;

const validConf = (c: number | null) => c !== null && Number.isFinite(c) && c >= 0 && c <= 1;

export function checkCoverage(r: CoverageRecord): CoverageCheck {
  const problems: string[] = [];
  const expected = r.expectedPages;
  if (!Number.isInteger(expected) || expected < 0 || expected > MAX_PAGES) problems.push('expectedPages out of bounds');
  const seen = new Set<number>();
  let processedPages = 0, expectedRegions: number | null = 0, processed = 0, missing = 0, failed = 0, unsupported = 0;
  for (const p of r.pages) {
    if (!Number.isInteger(p.pageIndex) || p.pageIndex < 0 || p.pageIndex >= expected) { problems.push(`page ${p.pageIndex}: index outside 0..${expected - 1}`); continue; }
    if (seen.has(p.pageIndex)) { problems.push(`page ${p.pageIndex}: duplicate`); continue; }
    seen.add(p.pageIndex);
    if (p.status === 'processed') processedPages++;
    if (p.expectedRegions === null) expectedRegions = null;
    else if (expectedRegions !== null) expectedRegions += p.expectedRegions;
    if (p.regions.length > MAX_REGIONS_PER_PAGE) { problems.push(`page ${p.pageIndex}: too many regions`); continue; }
    const ids = new Set<string>();
    for (const g of p.regions) {
      if (ids.has(g.regionId)) problems.push(`page ${p.pageIndex}: duplicate region ${g.regionId}`);
      ids.add(g.regionId);
      if (g.pageIndex !== p.pageIndex) problems.push(`region ${g.regionId}: page mismatch`);
      if (g.status === 'processed') { processed++; if (!validConf(g.confidence)) problems.push(`region ${g.regionId}: processed without a valid confidence`); }
      else if (g.status === 'missing') missing++;
      else if (g.status === 'failed') failed++;
      else unsupported++;
    }
    if (p.expectedRegions !== null && p.regions.length !== p.expectedRegions) problems.push(`page ${p.pageIndex}: ${p.regions.length} regions reported, ${p.expectedRegions} expected`);
    if (p.status === 'processed' && p.regions.some((g) => g.status === 'failed' || g.status === 'missing')) problems.push(`page ${p.pageIndex}: marked processed with failed or missing regions`);
  }
  const allPages = seen.size === expected && processedPages === expected;
  const regionsOk = expectedRegions !== null && missing === 0 && failed === 0
    && r.pages.every((p) => p.expectedRegions === null || p.regions.length === p.expectedRegions);
  const derivedComplete = problems.length === 0 && allPages && regionsOk;
  return {
    derivedComplete,
    falseCompleteClaim: r.claimedComplete && !derivedComplete,
    problems,
    counts: { expectedPages: expected, observedPages: seen.size, processedPages, expectedRegions, processedRegions: processed, missingRegions: missing, failedRegions: failed, unsupportedRegions: unsupported },
  };
}

/** Incomplete coverage never authorizes ANSWER or UNLOCK AI. LOCK AI is never blocked by coverage. */
export function coverageAllows(command: 'ANSWER' | 'UNLOCK_AI' | 'LOCK_AI', check: CoverageCheck): boolean {
  if (command === 'LOCK_AI') return true;
  return check.derivedComplete && !check.falseCompleteClaim;
}

/**
 * Page-at-a-time processing: merge per-page results as they arrive (any order). The merged record is complete only
 * when every expected page is present exactly once; a duplicate or conflicting page makes it incomplete, never "latest wins".
 */
export function mergePages(expectedPages: number, partials: readonly PageCoverage[]): CoverageRecord {
  const byIndex = new Map<number, PageCoverage>();
  const conflicts = new Set<number>();
  for (const p of partials) {
    const prev = byIndex.get(p.pageIndex);
    if (prev !== undefined && JSON.stringify(prev) !== JSON.stringify(p)) conflicts.add(p.pageIndex);
    else byIndex.set(p.pageIndex, p);
  }
  const pages = [...byIndex.values()].sort((a, b) => a.pageIndex - b.pageIndex)
    .map((p) => (conflicts.has(p.pageIndex) ? { ...p, status: 'failed' as const } : p));
  return { expectedPages, pages, claimedComplete: false };
}
