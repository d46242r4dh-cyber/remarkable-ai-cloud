// Agent 5 I7 reference model (test-only, synthetic): recognition coverage and provenance (Part F).
//
// Abstract model of the facts Agent 1 established in E2 and of the I7 proposal RC-1..RC-9:
//  - pages are counted by walking the page tree from the catalog; page objects outside the tree
//    (the E2 orphan) are never counted;
//  - an expected page count from a source independent of the PDF decides completeness (R-PG-1);
//  - every recognized element says whether its geometry and dynamics are ORIGINAL, RECONSTRUCTED or
//    UNAVAILABLE. A PDF export carries no original stroke order, timing or pressure, so a claim of
//    'original' for those from a PDF source is refused;
//  - incomplete coverage blocks ANSWER and UNLOCK, never LOCK (Agent 8 routing).
// It parses no PDF. Agent 1 owns extraction (src/extraction/*); this only fixes the decisions.

export interface TreeNode { readonly kind: 'pages' | 'page'; readonly obj: number; readonly kids?: readonly TreeNode[] }
export interface PdfShape { readonly root: TreeNode; readonly pageObjects: readonly number[] }   // all objects typed /Page

export class CoverageError extends Error {}

export const MAX_DEPTH = 16;   // Agent 1 PDF_LIMITS.maxPageTreeDepth
export const MAX_PAGES = 500;  // Agent 1 PDF_LIMITS.maxPages

/** Walk the page tree in order. Refuses cycles, excessive depth and too many pages (fail closed). */
export function pageTreeOrder(doc: PdfShape): number[] {
  const out: number[] = [];
  const onPath = new Set<number>();
  const seen = new Set<number>();
  const walk = (n: TreeNode, depth: number): void => {
    if (depth > MAX_DEPTH) throw new CoverageError('page tree too deep');
    if (onPath.has(n.obj) || seen.has(n.obj)) throw new CoverageError('page tree cycle or shared node');
    seen.add(n.obj);
    if (n.kind === 'page') { out.push(n.obj); if (out.length > MAX_PAGES) throw new CoverageError('too many pages'); return; }
    onPath.add(n.obj);
    for (const k of n.kids ?? []) walk(k, depth + 1);
    onPath.delete(n.obj);
  };
  walk(doc.root, 0);
  return out;
}

/** Page objects not reachable from the tree: reported, never counted (E2 found one). */
export function orphanPages(doc: PdfShape): number[] {
  const inTree = new Set(pageTreeOrder(doc));
  return doc.pageObjects.filter((o) => !inTree.has(o));
}

/** The naive count that E2 shows to be wrong. Kept only as a negative control. */
export const naivePageCount = (doc: PdfShape) => doc.pageObjects.length;

// ---- per-snapshot page identity (RC-1) ------------------------------------------------------

/** A page is identified only within one snapshot. No cross-snapshot identity is claimed (E2 gives none). */
export const pageRef = (snapshotSha256: string, pageTreeIndex: number) => {
  if (!/^[0-9a-f]{64}$/.test(snapshotSha256)) throw new CoverageError('snapshot hash required');
  if (!Number.isSafeInteger(pageTreeIndex) || pageTreeIndex < 0) throw new CoverageError('page index');
  return `${snapshotSha256.slice(0, 16)}:${pageTreeIndex}`;
};

// ---- completeness (RC-2, RC-3) --------------------------------------------------------------

export type PageStatus = 'recognized' | 'partial' | 'failed' | 'unsupported' | 'skipped-resource-limit';
export interface PageRecord { readonly pageTreeIndex: number; readonly status: PageStatus }
export interface Coverage {
  readonly complete: boolean;
  readonly expected: number | null;
  readonly observed: number;
  readonly missing: number[];        // expected indices with no record
  readonly duplicated: number[];
  readonly outOfOrder: boolean;
  readonly notRecognized: number[];  // records present but not fully recognized
  readonly reasons: string[];
}

/**
 * Completeness of a recognition batch. Complete only when:
 *  - an expected count from an independent source is known and equals the page-tree count;
 *  - every page-tree index 0..n-1 has exactly one record, in order;
 *  - every record is 'recognized'.
 * An unknown expected count is never complete (S6-D01d: a missing last page is invisible otherwise).
 */
export function coverage(observedPages: number, expected: number | null, records: readonly PageRecord[]): Coverage {
  const reasons: string[] = [];
  if (expected === null) reasons.push('expected-page-count-unknown');
  else if (expected !== observedPages) reasons.push('page-count-mismatch');
  const idx = records.map((r) => r.pageTreeIndex);
  const counts = new Map<number, number>();
  for (const i of idx) counts.set(i, (counts.get(i) ?? 0) + 1);
  const duplicated = [...counts].filter(([, c]) => c > 1).map(([i]) => i);
  const want = Math.max(observedPages, expected ?? 0);
  const missing: number[] = [];
  for (let i = 0; i < want; i++) if (!counts.has(i)) missing.push(i);
  const outOfOrder = idx.some((v, i) => i > 0 && v <= idx[i - 1]);
  const notRecognized = records.filter((r) => r.status !== 'recognized').map((r) => r.pageTreeIndex);
  if (duplicated.length) reasons.push('duplicate-page-record');
  if (missing.length) reasons.push('missing-page');
  if (outOfOrder) reasons.push('page-order');
  if (notRecognized.length) reasons.push('page-not-fully-recognized');
  if (idx.some((i) => i >= observedPages)) reasons.push('record-outside-page-tree');
  return { complete: reasons.length === 0, expected, observed: observedPages, missing, duplicated, outOfOrder, notRecognized, reasons };
}

// ---- provenance (RC-5) ----------------------------------------------------------------------

export type SourceKind = 'pdf-export' | 'native-stroke-data';
export type Origin = 'original' | 'reconstructed' | 'unavailable';
export interface ElementProvenance {
  readonly geometry: 'vector-outline' | 'reconstructed-stroke' | 'raster-region';
  readonly strokeOrder: Origin;
  readonly timing: Origin;
  readonly pressure: Origin;
  readonly reconstructionConfidence: number | null;   // required when anything is reconstructed
}

/** Refuses any claim that the source cannot support. Returns the problems found (empty = valid). */
export function provenanceProblems(source: SourceKind, p: ElementProvenance): string[] {
  const out: string[] = [];
  if (source === 'pdf-export') {
    for (const k of ['strokeOrder', 'timing', 'pressure'] as const) if (p[k] === 'original') out.push(`${k}-not-original-in-pdf`);
  }
  const anyReconstructed = p.geometry === 'reconstructed-stroke' || p.strokeOrder === 'reconstructed' || p.timing === 'reconstructed' || p.pressure === 'reconstructed';
  if (anyReconstructed && (p.reconstructionConfidence === null || !(p.reconstructionConfidence >= 0 && p.reconstructionConfidence <= 1))) out.push('reconstruction-confidence-required');
  if (!anyReconstructed && p.reconstructionConfidence !== null) out.push('confidence-without-reconstruction');
  return out;
}

// ---- what a coverage result allows (RC-6) ---------------------------------------------------

export type Command = 'LOCK' | 'UNLOCK' | 'ANSWER';
export interface CommandSeen { readonly command: Command; readonly confidence: number; readonly calibrated: boolean }

/**
 * LOCK always applies when seen (any plausible confidence, any coverage). UNLOCK and ANSWER need
 * complete coverage and identity; UNLOCK additionally needs a calibrated confidence ≥ 0.95, because
 * confidence measured only on synthetic data is not calibration (Agent 8 correction to I6 §2).
 */
export function decide(c: Coverage, identityKnown: boolean, seen: CommandSeen): { act: boolean; locked?: boolean; reason: string } {
  if (seen.command === 'LOCK') return seen.confidence >= 0.5 ? { act: true, locked: true, reason: seen.confidence >= 0.9 ? 'lock' : 'unresolved-lock' } : { act: false, reason: 'below-plausible' };
  if (!c.complete) return { act: false, reason: `coverage-incomplete:${c.reasons.join(',')}` };
  if (!identityKnown) return { act: false, reason: 'identity-unknown' };
  if (seen.command === 'UNLOCK') {
    if (!seen.calibrated) return { act: false, reason: 'confidence-uncalibrated' };
    return seen.confidence >= 0.95 ? { act: true, locked: false, reason: 'unlock' } : { act: false, reason: 'below-unlock-threshold' };
  }
  return seen.confidence >= 0.9 ? { act: true, reason: 'answer' } : { act: false, reason: 'clarify' };
}
