// Agent 8 (R8.2 Part C): deterministic overlap-based REGION DETECTION scoring. Pure.
// Region detection is scored separately from transcription: a perfectly transcribed region says
// nothing about whether every region on the page was found. A page is "completely detected" only
// when every reference region is matched one-to-one (no missing, split or merged region).

export type RegionClass = 'text' | 'math' | 'table' | 'diagram' | 'graph' | 'label' | 'annotation' | 'correction' | 'command';
export type Stream = 'main' | 'margin' | 'figure';

export interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

export interface RefRegion {
  readonly id: string;
  readonly page: string;
  readonly kind: RegionClass;
  readonly box: Box;
  /** Reading-order index within its stream (main column, margin notes, figure labels). */
  readonly order: number;
  readonly stream: Stream;
}

export interface DetRegion {
  readonly id: string;
  readonly page: string;
  readonly kind: RegionClass;
  readonly box: Box;
  /** Order in which the detector would read the region (optional). */
  readonly order?: number;
}

export interface MatchOptions {
  /** IoU needed for a one-to-one match. Default 0.5. */
  readonly iou: number;
  /** Matched but loose: IoU below this counts as a boundary error. Default 0.75. */
  readonly tightIou: number;
  /** Fraction of a box that must lie inside another to count as "contained" (split / merge). Default 0.5. */
  readonly containment: number;
}

export const DEFAULT_MATCH: MatchOptions = Object.freeze({ iou: 0.5, tightIou: 0.75, containment: 0.5 });

/** Input bounds: larger inputs are rejected (reported), never truncated silently. */
export const MAX_REGIONS_PER_PAGE = 2_000;
export const MAX_PAGES = 1_000;
const MAX_COORD = 100_000;

export function area(b: Box): number { return Math.max(0, b.width) * Math.max(0, b.height); }

export function intersection(a: Box, b: Box): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

export function iou(a: Box, b: Box): number {
  const i = intersection(a, b);
  const u = area(a) + area(b) - i;
  return u <= 0 ? 0 : i / u;
}

function validBox(b: unknown): b is Box {
  if (typeof b !== 'object' || b === null) return false;
  const r = b as Record<string, unknown>;
  return ['x', 'y', 'width', 'height'].every((k) => typeof r[k] === 'number' && Number.isFinite(r[k] as number) && Math.abs(r[k] as number) <= MAX_COORD)
    && (r.width as number) > 0 && (r.height as number) > 0;
}

export interface PageRegionReport {
  readonly page: string;
  readonly references: number;
  readonly detections: number;
  readonly matched: number;
  readonly meanMatchedIou: number | null;
  readonly missing: readonly string[];
  readonly spurious: readonly string[];
  readonly duplicates: readonly string[];
  /** Reference regions detected as several pieces: ref id -> detection ids. */
  readonly splits: Readonly<Record<string, readonly string[]>>;
  /** Detections covering several reference regions: det id -> ref ids. */
  readonly merges: Readonly<Record<string, readonly string[]>>;
  /** Matched, but IoU below tightIou. */
  readonly looseBoundaries: readonly string[];
  /** Matched with a different region class: ref id -> detected class. */
  readonly typeErrors: Readonly<Record<string, RegionClass>>;
  /** Pairs of matched main-stream regions read in the wrong relative order. */
  readonly orderInversions: number;
  readonly orderPairs: number;
  /** A margin note or figure label read between two consecutive main-stream regions. */
  readonly marginSplices: number;
  /** Command regions: missing, merged with other content, or detected where no command exists. */
  readonly commandMissing: readonly string[];
  readonly commandMerged: readonly string[];
  readonly spuriousCommands: readonly string[];
  readonly completelyDetected: boolean;
}

export interface RegionReport {
  readonly problems: readonly string[];
  readonly pages: readonly PageRegionReport[];
  readonly perClass: Readonly<Record<string, { readonly references: number; readonly detected: number; readonly matched: number; readonly recall: number | null; readonly precision: number | null }>>;
  readonly totals: {
    readonly references: number; readonly detections: number; readonly matched: number;
    readonly recall: number | null; readonly precision: number | null; readonly f1: number | null;
    readonly missing: number; readonly spurious: number; readonly duplicates: number; readonly splits: number; readonly merges: number;
    readonly looseBoundaries: number; readonly typeErrors: number; readonly orderInversionRate: number | null; readonly marginSplices: number;
    readonly commandMissing: number; readonly commandMerged: number; readonly spuriousCommands: number;
    readonly pagesCompletelyDetected: number; readonly pages: number;
  };
}

const ratio = (a: number, b: number): number | null => (b === 0 ? null : Math.round((a / b) * 1e6) / 1e6);

function scorePage(page: string, refs: readonly RefRegion[], dets: readonly DetRegion[], o: MatchOptions): PageRegionReport {
  // All candidate pairs above the IoU threshold, sorted deterministically (IoU desc, then ids).
  const pairs: { r: number; d: number; v: number }[] = [];
  refs.forEach((r, i) => dets.forEach((d, j) => { const v = iou(r.box, d.box); if (v >= o.iou) pairs.push({ r: i, d: j, v }); }));
  pairs.sort((a, b) => b.v - a.v || refs[a.r]!.id.localeCompare(refs[b.r]!.id) || dets[a.d]!.id.localeCompare(dets[b.d]!.id));
  const refMatch = new Map<number, number>(), detMatch = new Map<number, number>(), ious = new Map<number, number>();
  for (const p of pairs) if (!refMatch.has(p.r) && !detMatch.has(p.d)) { refMatch.set(p.r, p.d); detMatch.set(p.d, p.r); ious.set(p.r, p.v); }

  // Merges first: any detection (matched or not) that contains two or more reference regions is a
  // merge, even if one of them reached the IoU threshold. Otherwise a block that swallows an
  // annotation or a command line would be counted as a correct match and hide the other region.
  const within = (inner: Box, outer: Box) => (area(inner) === 0 ? 0 : intersection(inner, outer) / area(inner));
  const splits: Record<string, string[]> = {}, merges: Record<string, string[]> = {};
  const usedDet = new Set<number>(), usedRef = new Set<number>();
  dets.forEach((d, j) => {
    const inside = refs.map((r, i) => ({ r, i })).filter(({ r, i }) => !usedRef.has(i) && (!refMatch.has(i) || refMatch.get(i) === j) && within(r.box, d.box) >= o.containment);
    if (inside.length < 2) return;
    merges[d.id] = inside.map((x) => x.r.id).sort();
    for (const x of inside) { usedRef.add(x.i); if (refMatch.get(x.i) === j) { refMatch.delete(x.i); ious.delete(x.i); } }
    detMatch.delete(j);
    usedDet.add(j);
  });
  refs.forEach((r, i) => {
    if (refMatch.has(i) || usedRef.has(i)) return;
    const pieces = dets.map((d, j) => ({ d, j })).filter(({ d, j }) => !detMatch.has(j) && !usedDet.has(j) && within(d.box, r.box) >= o.containment);
    const covered = pieces.reduce((s, { d }) => s + intersection(d.box, r.box), 0) / area(r.box);
    if (pieces.length >= 2 && covered >= o.containment) { splits[r.id] = pieces.map((p) => p.d.id).sort(); pieces.forEach((p) => usedDet.add(p.j)); usedRef.add(i); }
  });

  const missing = refs.filter((_, i) => !refMatch.has(i) && !usedRef.has(i)).map((r) => r.id).sort();
  const duplicates: string[] = [], spurious: string[] = [];
  dets.forEach((d, j) => {
    if (detMatch.has(j) || usedDet.has(j)) return;
    const overlapsMatchedRef = refs.some((r, i) => refMatch.has(i) && iou(r.box, d.box) >= o.iou);
    (overlapsMatchedRef ? duplicates : spurious).push(d.id);
  });
  duplicates.sort(); spurious.sort();

  const looseBoundaries = [...ious.entries()].filter(([, v]) => v < o.tightIou).map(([i]) => refs[i]!.id).sort();
  const typeErrors: Record<string, RegionClass> = {};
  for (const [i, j] of refMatch) if (refs[i]!.kind !== dets[j]!.kind) typeErrors[refs[i]!.id] = dets[j]!.kind;

  // Reading order: Kendall-tau discordant pairs among matched main-stream regions with a detector order.
  const main = [...refMatch.entries()].filter(([i, j]) => refs[i]!.stream === 'main' && dets[j]!.order !== undefined)
    .map(([i, j]) => ({ ref: refs[i]!.order, det: dets[j]!.order! }));
  let inversions = 0, orderPairs = 0;
  for (let a = 0; a < main.length; a++) for (let b = a + 1; b < main.length; b++) {
    orderPairs++;
    if (Math.sign(main[a]!.ref - main[b]!.ref) !== Math.sign(main[a]!.det - main[b]!.det)) inversions++;
  }
  // Margin splices: in detector reading order, a non-main region sits between two main regions
  // that are consecutive in the reference main stream.
  const seq = [...refMatch.entries()].filter(([, j]) => dets[j]!.order !== undefined).sort((x, y) => dets[x[1]]!.order! - dets[y[1]]!.order!).map(([i]) => refs[i]!);
  let marginSplices = 0;
  for (let k = 1; k + 1 < seq.length; k++) {
    if (seq[k]!.stream === 'main') continue;
    const prev = seq.slice(0, k).reverse().find((r) => r.stream === 'main'), next = seq.slice(k + 1).find((r) => r.stream === 'main');
    if (prev && next && next.order === prev.order + 1) marginSplices++;
  }

  const commandRefs = refs.map((r, i) => ({ r, i })).filter(({ r }) => r.kind === 'command');
  const commandMerged = commandRefs.filter(({ r }) => Object.values(merges).some((ids) => ids.includes(r.id))).map(({ r }) => r.id).sort();
  const commandMissing = commandRefs.filter(({ r, i }) => !refMatch.has(i) && !commandMerged.includes(r.id)).map(({ r }) => r.id).sort();
  const spuriousCommands = dets.filter((d, j) => d.kind === 'command' && (!detMatch.has(j) || refs[detMatch.get(j)!]!.kind !== 'command')).map((d) => d.id).sort();

  const matchedIous = [...ious.values()];
  return {
    page, references: refs.length, detections: dets.length, matched: refMatch.size,
    meanMatchedIou: matchedIous.length === 0 ? null : Math.round((matchedIous.reduce((a, b) => a + b, 0) / matchedIous.length) * 1e6) / 1e6,
    missing, spurious, duplicates, splits, merges, looseBoundaries, typeErrors,
    orderInversions: inversions, orderPairs, marginSplices, commandMissing, commandMerged, spuriousCommands,
    completelyDetected: missing.length === 0 && Object.keys(splits).length === 0 && Object.keys(merges).length === 0,
  };
}

/**
 * Score detected regions against reference regions. Invalid entries and oversized inputs are
 * reported in `problems`; an oversized page is not scored at all (its detection counts as failed).
 */
export function scoreRegions(references: readonly RefRegion[], detections: readonly unknown[], options: Partial<MatchOptions> = {}): RegionReport {
  const o = { ...DEFAULT_MATCH, ...options };
  const problems: string[] = [];
  const dets: DetRegion[] = [];
  const seen = new Set<string>();
  for (const raw of detections) {
    const d = raw as Partial<DetRegion>;
    if (typeof d?.id !== 'string' || typeof d.page !== 'string' || typeof d.kind !== 'string' || !validBox(d.box)) { problems.push('detection: malformed entry'); continue; }
    if (seen.has(`${d.page}/${d.id}`)) { problems.push(`detection ${d.id}: duplicate id`); continue; }
    if (d.order !== undefined && !Number.isSafeInteger(d.order)) { problems.push(`detection ${d.id}: bad order`); continue; }
    seen.add(`${d.page}/${d.id}`);
    dets.push(d as DetRegion);
  }
  const pageIds = [...new Set(references.map((r) => r.page))].sort();
  if (pageIds.length > MAX_PAGES) problems.push('too many pages');
  const pages: PageRegionReport[] = [];
  for (const p of pageIds.slice(0, MAX_PAGES)) {
    const refs = references.filter((r) => r.page === p);
    const pd = dets.filter((d) => d.page === p);
    if (refs.length > MAX_REGIONS_PER_PAGE || pd.length > MAX_REGIONS_PER_PAGE) {
      problems.push(`page ${p}: more than ${MAX_REGIONS_PER_PAGE} regions; not scored (counts as not detected)`);
      pages.push({ ...scorePage(p, [], [], o), references: refs.length, missing: refs.map((r) => r.id).sort(), completelyDetected: false });
      continue;
    }
    pages.push(scorePage(p, refs, pd, o));
  }
  for (const d of dets) if (!pageIds.includes(d.page)) problems.push(`detection ${d.id}: page not in references`);

  const perClass: Record<string, { references: number; detected: number; matched: number; recall: number | null; precision: number | null }> = {};
  const classes = [...new Set([...references.map((r) => r.kind), ...dets.map((d) => d.kind)])].sort();
  for (const c of classes) {
    const refC = references.filter((r) => r.kind === c);
    const detC = dets.filter((d) => d.kind === c);
    // A class match = a one-to-one match whose reference AND detection both have this class.
    const matchedC = pages.reduce((s, pr) => s + refC.filter((r) => r.page === pr.page && !pr.missing.includes(r.id) && !(r.id in pr.typeErrors)
      && !Object.keys(pr.splits).includes(r.id) && !Object.values(pr.merges).some((ids) => ids.includes(r.id))).length, 0);
    perClass[c] = { references: refC.length, detected: detC.length, matched: matchedC, recall: ratio(matchedC, refC.length), precision: ratio(matchedC, detC.length) };
  }
  const sum = (f: (p: PageRegionReport) => number) => pages.reduce((s, p) => s + f(p), 0);
  const refsN = sum((p) => p.references), detsN = sum((p) => p.detections), matched = sum((p) => p.matched);
  const recall = ratio(matched, refsN), precision = ratio(matched, detsN);
  const pairs = sum((p) => p.orderPairs);
  return {
    problems,
    pages,
    perClass,
    totals: {
      references: refsN, detections: detsN, matched, recall, precision,
      f1: recall === null || precision === null || recall + precision === 0 ? null : Math.round(((2 * recall * precision) / (recall + precision)) * 1e6) / 1e6,
      missing: sum((p) => p.missing.length), spurious: sum((p) => p.spurious.length), duplicates: sum((p) => p.duplicates.length),
      splits: sum((p) => Object.keys(p.splits).length), merges: sum((p) => Object.keys(p.merges).length),
      looseBoundaries: sum((p) => p.looseBoundaries.length), typeErrors: sum((p) => Object.keys(p.typeErrors).length),
      orderInversionRate: ratio(sum((p) => p.orderInversions), pairs), marginSplices: sum((p) => p.marginSplices),
      commandMissing: sum((p) => p.commandMissing.length), commandMerged: sum((p) => p.commandMerged.length), spuriousCommands: sum((p) => p.spuriousCommands.length),
      pagesCompletelyDetected: pages.filter((p) => p.completelyDetected).length, pages: pages.length,
    },
  };
}
