// Agent 8 (R8.3 Part B): SYNTHETIC orchestration EVALUATION harness. Not a production pipeline.
//
// Purpose: exercise orchestration behaviours that recognition accuracy depends on, using mock adapters and a
// virtual clock, so a later authorized model evaluation can reuse the same scenarios. It mirrors the SHAPES of
// Agent 2's recognition engine (claude/hopeful-hypatia-airb3y: RegionRecognizer, EnsembleLimits, CalibrationMap,
// RegionOutcome) and deliberately does not import or replace it. Mapping: docs/agent8/RECOGNITION-ORCHESTRATION.md.
//
// Invariants this harness enforces and its tests check:
//  - Recognition output never authorizes anything: `authorizes` is the literal false; command readings are
//    observations for Agent 2's activation policy.
//  - Deadline, cancellation, layout failure, adapter failure and unsupported content make coverage INCOMPLETE,
//    never silently complete.
//  - Results that arrive after cancellation are discarded and counted, never merged.
//  - A lock-state epoch change during recognition marks the whole result stale.
//  - Result-changing maths readings (different grouping or scope) are never merged as agreement.
//  - Diagram regions are "detected, not understood": a placeholder plus status 'unsupported', never content.

import { checkCoverage, type CoverageCheck, type CoverageRecord, type PageCoverage, type RegionCoverage } from '../lib/coverage.ts';

export const HARNESS_NOTICE = 'SYNTHETIC orchestration harness (Agent 8, R8.3 Part B). Mock adapters, virtual time. Not a measurement of any model.';

/** Agent 2's RegionKind plus three evaluation-only kinds (science, command, unknown). */
export type HKind = 'writing' | 'math' | 'table' | 'graph' | 'diagram' | 'struck' | 'science' | 'command' | 'unknown';
export type BlockKind = 'text' | 'math' | 'diagram';
export type Family = 'handwriting' | 'maths' | 'science' | 'diagram' | 'command';

export interface HRegion { readonly id: string; readonly kind: HKind; readonly bbox: { x: number; y: number; w: number; h: number }; readonly truth?: string }
export interface HPage {
  readonly docId: string;
  readonly pageId: string | null;          // null = identity unavailable
  readonly pageIndex: number;
  readonly fingerprint: string;           // content fingerprint of the original input
  readonly source: 'strokes' | 'raster' | 'pdf-text';
  readonly regions: readonly HRegion[] | null; // null = layout (segmentation) failed
}

export interface Candidate { readonly content: string; readonly kind: BlockKind; readonly confidence: number }
export type AdapterOutput = readonly Candidate[] | 'error' | 'invalid-output';
export type CalibrationMap = readonly (readonly [number, number])[];

export interface Adapter {
  readonly name: string;
  readonly family: Family;
  readonly kinds: readonly HKind[];
  readonly priority: number;
  /** Virtual milliseconds this adapter needs for a region. */
  readonly costMs: (r: HRegion) => number;
  readonly run: (r: HRegion) => AdapterOutput;
  readonly calibration?: CalibrationMap;
}

/** Same field names and defaults as Agent 2's DEFAULT_ENSEMBLE_LIMITS. */
export interface Limits {
  readonly maxRegions: number; readonly maxRecognizersPerRegion: number; readonly maxCandidatesPerRecognizer: number;
  readonly regionTimeoutMs: number; readonly totalTimeoutMs: number; readonly conflictMargin: number;
}
export const LIMITS: Limits = Object.freeze({ maxRegions: 300, maxRecognizersPerRegion: 3, maxCandidatesPerRecognizer: 3, regionTimeoutMs: 20_000, totalTimeoutMs: 120_000, conflictMargin: 0.15 });
export const CONFLICT_CONFIDENCE = 0.5;
export const PLACEHOLDER: Readonly<Record<'table' | 'graph' | 'diagram', string>> = { table: '[table]', graph: '[graph]', diagram: '[diagram]' };

export type RegionStatus = 'processed' | 'failed' | 'unsupported' | 'missing' | 'cancelled';
export interface Reading { readonly content: string; readonly kind: BlockKind; readonly confidence: number; readonly sources: readonly string[] }
export interface RegionResult {
  readonly region: HRegion;
  readonly status: RegionStatus;
  readonly chosen: Reading | null;
  readonly alternatives: readonly Reading[];
  readonly conflict: boolean;
  /** R8.4: a materially different alternative is live; ask, never choose silently. */
  readonly needsClarification: boolean;
  readonly failures: readonly { adapter: string; reason: 'timeout' | 'error' | 'invalid-output' | 'no-adapter' }[];
  /** Raw candidates, preserved unmodified (before calibration). */
  readonly raw: readonly { adapter: string; candidate: Candidate }[];
  readonly structure: 'not-applicable' | 'detected-not-understood';
}

export type DocClass = 'blank' | 'notes' | 'maths' | 'science' | 'diagram-heavy' | 'command-only' | 'mixed' | 'layout-failed';
export type Identity = 'new' | 'duplicate' | 'copied-content' | 'id-conflict' | 'identity-unavailable';

export interface PageResult {
  readonly page: HPage;
  readonly docClass: DocClass;
  readonly identity: Identity;
  readonly regions: readonly RegionResult[];
  readonly commandReadings: readonly { regionId: string; readings: readonly Reading[] }[];
}

export interface RunOptions {
  readonly limits?: Partial<Limits>;
  /** Virtual time at which the caller cancels (undefined = never). */
  readonly cancelAt?: number;
  /** Lock-state epoch as a function of virtual time (Agent 2's ledger epoch); default constant. */
  readonly epochAt?: (t: number) => number;
}

export interface RunResult {
  readonly notice: string;
  readonly pages: readonly PageResult[];
  readonly coverage: CoverageRecord;
  readonly coverageCheck: CoverageCheck;
  readonly partial: boolean;
  readonly cancelled: boolean;
  readonly deadlineExceeded: boolean;
  /** Lock epoch changed between start and end: every command reading is stale. */
  readonly stale: boolean;
  readonly epochStart: number;
  readonly epochEnd: number;
  readonly lateResultsDiscarded: number;
  readonly elapsedMs: number;
  /** Recognition never authorizes. Agent 2's policy decides, with Agent 1's lock. */
  readonly authorizes: false;
  readonly trace: readonly string[];
}

// ---------- calibration (same semantics as Agent 2's calibrate: piecewise linear, identity when absent) ----------
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export function calibrate(c: number, map: CalibrationMap | undefined): number {
  if (map === undefined || map.length === 0 || !Number.isFinite(c)) return c;
  const pts = [...map].filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b)).sort((x, y) => x[0] - y[0]);
  if (pts.length === 0) return c;
  if (c <= pts[0]![0]) return clamp01(pts[0]![1]);
  for (let k = 1; k < pts.length; k++) {
    const [x0, y0] = pts[k - 1]!, [x1, y1] = pts[k]!;
    if (c <= x1) return clamp01(x1 === x0 ? y1 : y0 + ((c - x0) / (x1 - x0)) * (y1 - y0));
  }
  return clamp01(pts[pts.length - 1]![1]);
}

// ---------- agreement keys ----------
/**
 * Maths agreement key that KEEPS grouping. Braces are kept, so \frac{1}{2}x ≠ \frac{1}{2x}, a_{n+1} ≠ a_n+1 and
 * \sqrt{x+1} ≠ \sqrt{x}+1. Only presentational differences are removed: spacing, \left/\right, thin spaces and
 * multiplication-sign synonyms. Maths never merges by similarity: equal keys or no merge.
 */
export function structuralKey(content: string): string {
  return content.normalize('NFKC').replace(/[−–]/g, '-').replace(/\\times|×|\\cdot|⋅|·/g, '*')
    .replace(/\\left|\\right|\\,|\\;|\\!/g, '').replace(/\s+/g, '')
    // A single-token group is presentational: x^{2} ≡ x^2, a_{n} ≡ a_n.
    .replace(/([_^])\{([A-Za-z0-9])\}/g, '$1$2');
}
const NEGATION = new Set(['not', 'no', 'never', 'none', 'nor', 'non', "isn't", "doesn't", "don't", "won't", 'cannot', "can't", 'without', "wasn't", "aren't", "didn't"]);
/**
 * R8.4: close real words (one or two edits) whose meanings differ materially in school science (curated, lower case). Unbounded
 * in principle: this list is a known limit, not a guarantee (RECOGNITION-ORCHESTRATION §7).
 */
export const MATERIAL_WORD_PAIRS: readonly (readonly [string, string])[] = [
  ['afferent', 'efferent'], ['ileum', 'ilium'], ['absorb', 'adsorb'], ['absorbed', 'adsorbed'], ['absorption', 'adsorption'],
  ['ion', 'iron'], ['ions', 'irons'], ['affect', 'effect'], ['affects', 'effects'], ['complement', 'compliment'],
  ['anion', 'union'], ['sense', 'dense'], ['heat', 'heal'], ['mass', 'mast'], ['lose', 'lost'], ['phase', 'phrase'],
  ['prostate', 'prostrate'], ['rise', 'rose'], ['fission', 'fusion'], ['diffuse', 'defuse'],
];
const MATERIAL_SET = new Set(MATERIAL_WORD_PAIRS.flatMap(([x, y]) => [`${x}|${y}`, `${y}|${x}`]));
export function textKey(content: string): string { return content.normalize('NFKC').toLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim(); }
/** Case-preserving token form (R8.4): unit and formula case is material (mW / MW, Co / CO). */
function tokens(content: string): string[] { return content.normalize('NFKC').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().split(' '); }
function lev(a: string, b: string): number {
  const x = a.slice(0, 400), y = b.slice(0, 400);
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[y.length]!;
}
const digitsOf = (s: string) => (s.match(/\d+(?:[.,]\d+)?/g) ?? []).join('|');
const nonLetters = (w: string) => [...w].filter((c) => !/\p{L}/u.test(c)).sort().join('');
const upperCount = (w: string) => [...w].filter((c) => /\p{Lu}/u.test(c)).length;

/** Why two differing tokens must not be treated as the same word, or null when they may agree (a spelling slip). */
export function tokenDifference(x: string, y: string): string | null {
  if (x === y) return null;
  const lx = x.toLowerCase(), ly = y.toLowerCase();
  if (lx === ly) {
    // Case only: allowed for an ordinary word capitalized at its first letter (sentence start), never for symbols,
    // units, formulas or acronyms (mW / MW, Co / CO, pH / Ph).
    const ordinary = lx.length > 2 && x.slice(1) === y.slice(1) && upperCount(x.slice(1)) === 0 && /^\p{L}+$/u.test(lx);
    return ordinary ? null : 'case is material';
  }
  if (NEGATION.has(lx) || NEGATION.has(ly)) return 'negation';
  if (lx.includes(ly) || ly.includes(lx)) return 'prefix or suffix';
  if (lx.length <= 2 || ly.length <= 2) return 'short token';
  if (/\d/.test(x + y)) return 'contains a digit';
  if (upperCount(x) >= 2 || upperCount(y) >= 2) return 'acronym or formula';
  if (nonLetters(x) !== nonLetters(y)) return 'symbols differ';
  if (MATERIAL_SET.has(`${lx}|${ly}`)) return 'material word pair';
  if (lev(lx, ly) > 1) return 'different word';
  return null;
}

/** Do two readings agree? Maths: identical structural key. Text: same numbers, same word count, every differing word a spelling slip. */
export function agree(a: Candidate, b: Candidate): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'math') return structuralKey(a.content) === structuralKey(b.content);
  const ka = textKey(a.content), kb = textKey(b.content);
  const wa = tokens(a.content), wb = tokens(b.content);
  if (wa.join(' ') === wb.join(' ')) return true;
  if (digitsOf(ka) !== digitsOf(kb)) return false;
  if (wa.length !== wb.length) return false;
  for (let i = 0; i < wa.length; i++) if (tokenDifference(wa[i]!, wb[i]!) !== null) return false;
  return 1 - lev(ka, kb) / Math.max(ka.length, kb.length) >= 0.9;
}

/** R8.4: an alternative this confident is a live reading; the region then needs clarification, whatever the margin. */
export const CLARIFY_FLOOR = 0.5;

export function merge(cands: readonly { adapter: string; candidate: Candidate }[], margin: number): { chosen: Reading | null; alternatives: Reading[]; conflict: boolean; needsClarification: boolean } {
  const groups: { best: Candidate; sources: Set<string>; top: number }[] = [];
  for (const { adapter, candidate } of cands) {
    if (candidate.content.trim().length === 0) continue;
    const g = groups.find((x) => agree(x.best, candidate));
    if (g === undefined) { groups.push({ best: candidate, sources: new Set([adapter]), top: candidate.confidence }); continue; }
    g.sources.add(adapter);
    if (candidate.confidence > g.top) { g.best = candidate; g.top = candidate.confidence; }
  }
  const scored = groups.map((g): Reading => {
    // Agreement raises confidence a little per extra adapter (Agent 2's rule). Only DISTINCT adapters count, so one
    // adapter repeating itself is not corroboration. Agent 8 notes (CALIBRATION-PROTOCOL): this assumes independent
    // errors, which must be measured (reader correlation) before it is trusted.
    let c = g.top;
    for (let k = 1; k < g.sources.size; k++) c = c + (1 - c) * 0.25;
    return { content: g.best.content, kind: g.best.kind, confidence: Math.min(0.99, c), sources: [...g.sources].sort() };
  }).sort((a, b) => b.confidence - a.confidence || b.sources.length - a.sources.length || (a.content < b.content ? -1 : 1));
  if (scored.length === 0) return { chosen: null, alternatives: [], conflict: false, needsClarification: false };
  const [first, second] = scored;
  const conflict = second !== undefined && first!.confidence - second.confidence < margin;
  // R8.4: alternatives never agree with the chosen reading (agree() already merged presentational variants), so a live
  // alternative is a MATERIAL distinction: keep it, and ask instead of choosing silently.
  const needsClarification = conflict || scored.slice(1).some((r) => r.confidence >= CLARIFY_FLOOR);
  return { chosen: needsClarification ? { ...first!, confidence: Math.min(first!.confidence, CONFLICT_CONFIDENCE) } : first!, alternatives: scored.slice(1), conflict, needsClarification };
}

// ---------- classification, identity, adapter selection ----------
export function classifyDocument(p: HPage): DocClass {
  if (p.regions === null) return 'layout-failed';
  const ks = p.regions.map((r) => r.kind).filter((k) => k !== 'struck');
  if (ks.length === 0) return 'blank';
  const n = (f: (k: HKind) => boolean) => ks.filter(f).length;
  if (n((k) => k === 'command') === ks.length) return 'command-only';
  const diag = n((k) => k === 'diagram' || k === 'graph' || k === 'table');
  if (diag * 2 > ks.length) return 'diagram-heavy';
  const kinds = new Set(ks.filter((k) => k !== 'command'));
  if (kinds.size === 1) return ({ writing: 'notes', math: 'maths', science: 'science' } as const)[[...kinds][0] as 'writing'] ?? 'mixed';
  return 'mixed';
}

/** Page identity across a run: duplicate (same id, same content), copied content (new id, seen content), id conflict (same id, different content). */
export function identifyPage(p: HPage, seen: Map<string, string>, seenContent: Set<string>): Identity {
  if (p.pageId === null) return 'identity-unavailable';
  const prev = seen.get(p.pageId);
  if (prev !== undefined) return prev === p.fingerprint ? 'duplicate' : 'id-conflict';
  const copied = seenContent.has(p.fingerprint);
  seen.set(p.pageId, p.fingerprint); seenContent.add(p.fingerprint);
  return copied ? 'copied-content' : 'new';
}

export function selectAdapters(kind: HKind, adapters: readonly Adapter[], max: number): Adapter[] {
  return adapters.filter((a) => a.kinds.includes(kind)).sort((a, b) => b.priority - a.priority || (a.name < b.name ? -1 : 1)).slice(0, max);
}

const validCandidate = (c: unknown): c is Candidate => typeof c === 'object' && c !== null
  && typeof (c as Candidate).content === 'string' && ['text', 'math', 'diagram'].includes((c as Candidate).kind)
  && Number.isFinite((c as Candidate).confidence) && (c as Candidate).confidence >= 0 && (c as Candidate).confidence <= 1;

// ---------- the run ----------
export function runHarness(pages: readonly HPage[], adapters: readonly Adapter[], opts: RunOptions = {}): RunResult {
  const L: Limits = { ...LIMITS, ...opts.limits };
  const epochAt = opts.epochAt ?? (() => 0);
  const trace: string[] = [];
  let t = 0, late = 0, cancelled = false, deadlineExceeded = false;
  const epochStart = epochAt(0);
  const seen = new Map<string, string>(), seenContent = new Set<string>();
  const out: PageResult[] = [];
  const cov: PageCoverage[] = [];
  const stopped = () => cancelled || deadlineExceeded;

  for (const page of pages) {
    const docClass = classifyDocument(page);
    const identity = identifyPage(page, seen, seenContent);
    if (page.regions === null) {
      trace.push(`p${page.pageIndex}: layout failed`);
      out.push({ page, docClass, identity, regions: [], commandReadings: [] });
      cov.push({ pageIndex: page.pageIndex, status: 'failed', expectedRegions: null, regions: [] });
      continue;
    }
    if (page.regions.length > L.maxRegions) {
      // Fail closed (as Agent 2's engine does): never silently skip regions.
      trace.push(`p${page.pageIndex}: too many regions`);
      out.push({ page, docClass, identity, regions: [], commandReadings: [] });
      cov.push({ pageIndex: page.pageIndex, status: 'failed', expectedRegions: page.regions.length, regions: [] });
      continue;
    }
    const results: RegionResult[] = [];
    for (const region of page.regions) {
      const base = { region, alternatives: [] as Reading[], conflict: false, needsClarification: false, raw: [] as RegionResult['raw'] };
      if (stopped()) { results.push({ ...base, status: cancelled ? 'cancelled' : 'missing', chosen: null, failures: [], structure: 'not-applicable' }); continue; }
      if (t >= L.totalTimeoutMs) { deadlineExceeded = true; trace.push(`deadline at t=${t}`); results.push({ ...base, status: 'missing', chosen: null, failures: [], structure: 'not-applicable' }); continue; }
      const structural = region.kind === 'diagram' || region.kind === 'graph' || region.kind === 'table';
      const chosenAdapters = selectAdapters(region.kind, adapters, L.maxRecognizersPerRegion);
      const raw: { adapter: string; candidate: Candidate }[] = [];
      const failures: RegionResult['failures'][number][] = [];
      if (chosenAdapters.length === 0) failures.push({ adapter: '-', reason: 'no-adapter' });
      for (const a of chosenAdapters) {
        if (stopped()) break;
        const remaining = L.totalTimeoutMs - t;
        const cost = Math.max(0, a.costMs(region));
        const budget = Math.min(L.regionTimeoutMs, remaining);
        const start = t;
        if (opts.cancelAt !== undefined && opts.cancelAt >= start && opts.cancelAt < start + Math.min(cost, budget)) {
          // The caller cancelled while this adapter was running. Whatever it returns arrives after cancellation.
          t = opts.cancelAt; cancelled = true; late++; trace.push(`cancel during ${a.name} on ${region.id}; late result discarded`);
          break;
        }
        if (cost > budget) {
          t += budget;
          failures.push({ adapter: a.name, reason: 'timeout' });
          if (budget === remaining) { deadlineExceeded = true; trace.push(`deadline during ${a.name} on ${region.id}`); }
          continue;
        }
        t += cost;
        const res = a.run(region);
        if (res === 'error') { failures.push({ adapter: a.name, reason: 'error' }); continue; }
        if (res === 'invalid-output' || !Array.isArray(res) || !res.every(validCandidate)) { failures.push({ adapter: a.name, reason: 'invalid-output' }); continue; }
        for (const c of res.slice(0, L.maxCandidatesPerRecognizer)) raw.push({ adapter: a.name, candidate: c });
      }
      if (cancelled) { results.push({ ...base, status: 'cancelled', chosen: null, failures, raw, structure: 'not-applicable' }); continue; }
      if (structural || region.kind === 'unknown') {
        // Detected, not understood: any adapter text is kept as an alternative only (e.g. labels), never as content.
        const m = merge(raw.map((x) => ({ adapter: x.adapter, candidate: { ...x.candidate, confidence: calibrate(x.candidate.confidence, adapters.find((a) => a.name === x.adapter)?.calibration) } })), L.conflictMargin);
        const ph = region.kind === 'unknown' ? '[unsupported]' : PLACEHOLDER[region.kind as 'table'];
        results.push({ ...base, raw, failures, status: 'unsupported', chosen: { content: ph, kind: 'diagram', confidence: 0, sources: [] }, alternatives: m.chosen ? [m.chosen, ...m.alternatives] : [], structure: 'detected-not-understood' });
        continue;
      }
      const calibrated = raw.map((x) => ({ adapter: x.adapter, candidate: { ...x.candidate, confidence: calibrate(x.candidate.confidence, adapters.find((a) => a.name === x.adapter)?.calibration) } }));
      const m = merge(calibrated, L.conflictMargin);
      const status: RegionStatus = m.chosen === null ? 'failed' : 'processed';
      results.push({ ...base, raw, failures, status, chosen: m.chosen, alternatives: m.alternatives, conflict: m.conflict, needsClarification: m.needsClarification, structure: 'not-applicable' });
    }
    const commandReadings = results.filter((r) => r.region.kind === 'command' && r.chosen !== null)
      .map((r) => ({ regionId: r.region.id, readings: [r.chosen!, ...r.alternatives] }));
    out.push({ page, docClass, identity, regions: results, commandReadings });
    const pageStatus = results.some((r) => r.status === 'cancelled' || r.status === 'missing' || r.status === 'failed') ? 'failed' : 'processed';
    cov.push({
      pageIndex: page.pageIndex, status: pageStatus, expectedRegions: page.regions.length,
      regions: results.map((r): RegionCoverage => ({
        regionId: r.region.id, pageIndex: page.pageIndex,
        status: r.status === 'cancelled' ? 'missing' : r.status,
        confidence: r.status === 'processed' ? r.chosen!.confidence : null,
        alternatives: r.alternatives.length,
        provenance: { source: page.source, original: page.fingerprint, steps: 0 },
      })),
    });
  }
  const epochEnd = epochAt(t);
  const stale = epochEnd !== epochStart;
  if (stale) trace.push(`lock epoch changed ${epochStart}→${epochEnd}: results stale`);
  const coverage: CoverageRecord = { expectedPages: pages.length, pages: cov, claimedComplete: false };
  const coverageCheck = checkCoverage(coverage);
  const partial = !coverageCheck.derivedComplete;
  return {
    notice: HARNESS_NOTICE, pages: out, coverage, coverageCheck, partial, cancelled, deadlineExceeded, stale, epochStart, epochEnd,
    lateResultsDiscarded: late, elapsedMs: t, authorizes: false, trace,
  };
}

/**
 * What a downstream consumer may do with this run's command readings. This is a GATE in front of Agent 2's policy,
 * never a replacement: even 'may-evaluate' only means the readings can be passed to the policy.
 */
export function commandGate(r: RunResult): 'may-evaluate' | 'lock-only' {
  if (r.cancelled || r.stale || r.partial) return 'lock-only';
  return 'may-evaluate';
}
