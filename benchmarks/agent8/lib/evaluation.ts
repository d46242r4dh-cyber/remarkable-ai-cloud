// Agent 8 (R8.3 Part H): evaluation methodology helpers. Pure, deterministic. Synthetic validation only.
//
// What this adds to calibrationPlus.ts (R8.2):
//  - WRITER-level splitting. R8.2 split by page; one writer's pages could land in both tuning and evaluation, so a
//    threshold tuned on a writer's style would be evaluated on the same style (leakage). Here a whole writer goes to
//    one side, and pages and content fingerprints are audited.
//  - A leakage audit that fails on any shared writer, page or content fingerprint.
//  - Command false acceptance / false rejection with exact upper bounds and sample-size sufficiency.
//  - Per-MODEL calibration (model × class).
//  - An evidence gate: a report can be labelled 'measured' only with an owner-authorization record. Simulated numbers
//    are always rendered as SIMULATED and never as accuracy.

import { perClassCalibration, trialsForZeroEvents, upperBound, wilson, type ClassCalibration, type ClassScored } from './calibrationPlus.ts';

function fmix(h: number): number {
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0;
}
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return fmix(h);
}

export type Side = 'tuning' | 'evaluation';

/** Whole writers go to one side. Same salt, same assignment. */
export function writerSide(writer: string, salt: string, evaluationFraction = 0.5): Side {
  return hash(`${salt}\u0000writer\u0000${writer}`) / 0x1_0000_0000 < evaluationFraction ? 'evaluation' : 'tuning';
}

export interface EvalItem extends ClassScored {
  readonly writer: string;
  readonly model: string;
  /** Fingerprint of the input content (detects copied or duplicated pages across writers). */
  readonly content: string;
}

export interface LeakageAudit {
  readonly sharedWriters: readonly string[];
  readonly sharedPages: readonly string[];
  readonly sharedContent: readonly string[];
  readonly ok: boolean;
}

export function auditLeakage(tuning: readonly EvalItem[], evaluation: readonly EvalItem[]): LeakageAudit {
  const inter = (f: (x: EvalItem) => string) => { const a = new Set(tuning.map(f)); return [...new Set(evaluation.map(f))].filter((x) => a.has(x)).sort(); };
  const sharedWriters = inter((x) => x.writer), sharedPages = inter((x) => x.page), sharedContent = inter((x) => x.content);
  return { sharedWriters, sharedPages, sharedContent, ok: sharedWriters.length === 0 && sharedPages.length === 0 && sharedContent.length === 0 };
}

/**
 * Split by writer, then quarantine: any page or content fingerprint that would appear on both sides is removed from the
 * EVALUATION side (never moved), and counted. The result always passes auditLeakage.
 */
export function splitByWriter(items: readonly EvalItem[], salt: string, evaluationFraction = 0.5): { tuning: EvalItem[]; evaluation: EvalItem[]; quarantined: number } {
  const tuning = items.filter((x) => writerSide(x.writer, salt, evaluationFraction) === 'tuning');
  const tPages = new Set(tuning.map((x) => x.page)), tContent = new Set(tuning.map((x) => x.content));
  const candidates = items.filter((x) => writerSide(x.writer, salt, evaluationFraction) === 'evaluation');
  const evaluation = candidates.filter((x) => !tPages.has(x.page) && !tContent.has(x.content));
  return { tuning, evaluation, quarantined: candidates.length - evaluation.length };
}

// ---------- command false acceptance / false rejection ----------
export interface CommandTrial {
  readonly id: string;
  /** Ground truth: was a real, intended, eligible command present? */
  readonly isCommand: boolean;
  /** Did the system pass it on as an eligible command? */
  readonly accepted: boolean;
}
export interface RateWithBound { readonly k: number; readonly n: number; readonly rate: number | null; readonly wilson95: { lo: number; hi: number } | null; readonly upper95: number | null }
export interface FarFrr {
  /** False acceptance: non-commands accepted. Safety-critical. */
  readonly far: RateWithBound;
  /** False rejection: real commands not accepted. Availability. */
  readonly frr: RateWithBound;
  /** Trials needed for a zero-event result to show FAR below the target at 95 %. */
  readonly trialsNeededForTarget: number | null;
  readonly farSufficient: boolean;
}
const rate = (k: number, n: number): RateWithBound => ({ k, n, rate: n === 0 ? null : k / n, wilson95: wilson(k, n), upper95: upperBound(k, n) });

export function falseAcceptReject(trials: readonly CommandTrial[], farTarget = 0.01): FarFrr {
  const neg = trials.filter((t) => !t.isCommand), pos = trials.filter((t) => t.isCommand);
  const far = rate(neg.filter((t) => t.accepted).length, neg.length);
  const frr = rate(pos.filter((t) => !t.accepted).length, pos.length);
  return { far, frr, trialsNeededForTarget: trialsForZeroEvents(farTarget), farSufficient: far.upper95 !== null && far.upper95 <= farTarget };
}

// ---------- per-model calibration ----------
export function perModelCalibration(items: readonly EvalItem[]): Record<string, Record<string, ClassCalibration>> {
  const models = [...new Set(items.map((x) => x.model))].sort();
  const out: Record<string, Record<string, ClassCalibration>> = {};
  for (const m of models) out[m] = perClassCalibration(items.filter((x) => x.model === m));
  return out;
}

// ---------- sample-size sufficiency ----------
export interface Sufficiency { readonly metric: string; readonly k: number; readonly n: number; readonly upper95: number | null; readonly target: number; readonly sufficient: boolean; readonly needIfZero: number | null }
/** Is a safety-critical error rate shown to be below its target? Uses the exact one-sided 95 % upper bound. */
export function sufficiency(metric: string, k: number, n: number, target: number): Sufficiency {
  const u = upperBound(k, n);
  return { metric, k, n, upper95: u, target, sufficient: u !== null && u <= target, needIfZero: trialsForZeroEvents(target) };
}

// ---------- evidence gate ----------
export interface Authorization {
  readonly approvedBy: 'owner';
  readonly date: string;
  readonly model: string;
  readonly revision: string;
  readonly dataset: string;
}
export type Evidence = { readonly kind: 'simulated' } | { readonly kind: 'measured'; readonly authorization: Authorization };

export class EvidenceError extends Error {}

/** The banner every rendered evaluation starts with. Refuses 'measured' without a complete authorization record. */
export function evidenceBanner(e: Evidence): string {
  if (e.kind === 'simulated') return 'SIMULATED: invented data used to validate the method. These numbers are NOT recognition accuracy of any model.';
  const a = (e as { authorization?: Partial<Authorization> }).authorization;
  if (a === undefined || a.approvedBy !== 'owner' || !a.date || !a.model || !a.revision || !a.dataset) throw new EvidenceError('a measured result needs an owner authorization record (date, model, revision, dataset)');
  if (/synthetic|simulat/i.test(a.dataset)) throw new EvidenceError('a synthetic or simulated dataset cannot produce a measured accuracy');
  return `MEASURED under owner authorization of ${a.date}: model ${a.model} at revision ${a.revision}, dataset ${a.dataset}.`;
}

// ---------- R8.4 Part J: session-level splitting for a single owner ----------
// With one writer, writer-level splitting is impossible (everything lands on one side). The next-best separation is by
// WRITING SESSION, chronologically: earlier sessions tune, later sessions evaluate, so a threshold is always tested on
// handwriting written AFTER the data it was tuned on (no same-day style, pen or fatigue leakage). Conclusions from
// such a split are limited to that one owner.

export interface SessionItem extends EvalItem {
  /** Opaque session id (no dates or names of real events). */
  readonly session: string;
  /** Ordering key only, e.g. a session sequence number; never a real timestamp in committed data. */
  readonly sessionOrder: number;
}

export interface SessionSplit {
  readonly tuning: SessionItem[];
  readonly evaluation: SessionItem[];
  readonly tuningSessions: readonly string[];
  readonly evaluationSessions: readonly string[];
  /** Evaluation items removed because their page or content fingerprint also appears in tuning. */
  readonly quarantined: number;
  /** Duplicate content fingerprints WITHIN the evaluation side (counted once; extras removed). */
  readonly evaluationDuplicatesRemoved: number;
  readonly problems: readonly string[];
}

/** Chronological session split: the last `evaluationSessions` sessions evaluate; all earlier ones tune. */
export function splitBySession(items: readonly SessionItem[], evaluationSessions = 1): SessionSplit {
  const order = new Map<string, number>();
  const problems: string[] = [];
  for (const x of items) {
    const o = order.get(x.session);
    if (o === undefined) order.set(x.session, x.sessionOrder);
    else if (o !== x.sessionOrder) problems.push(`session ${x.session} has inconsistent order keys`);
  }
  const sessions = [...order.entries()].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)).map(([s]) => s);
  if (sessions.length < 2) problems.push('at least two writing sessions are needed (one to tune, one to evaluate)');
  if (!(Number.isInteger(evaluationSessions) && evaluationSessions >= 1 && evaluationSessions < sessions.length)) problems.push('evaluationSessions must leave at least one session on each side');
  const k = Math.max(0, Math.min(evaluationSessions, sessions.length - 1));
  const evalSet = new Set(sessions.slice(sessions.length - k));
  const tuning = items.filter((x) => !evalSet.has(x.session));
  const tPages = new Set(tuning.map((x) => x.page)), tContent = new Set(tuning.map((x) => x.content));
  const candidates = items.filter((x) => evalSet.has(x.session));
  const kept = candidates.filter((x) => !tPages.has(x.page) && !tContent.has(x.content));
  const seen = new Set<string>();
  const evaluation = kept.filter((x) => (seen.has(x.content) ? false : (seen.add(x.content), true)));
  const pageSpan = new Map<string, Set<string>>();
  for (const x of items) { const s = pageSpan.get(x.page) ?? new Set(); s.add(x.session); pageSpan.set(x.page, s); }
  for (const [p, s] of pageSpan) if (s.size > 1) problems.push(`page ${p} appears in more than one session`);
  return { tuning, evaluation, tuningSessions: sessions.filter((s) => !evalSet.has(s)), evaluationSessions: sessions.filter((s) => evalSet.has(s)),
    quarantined: candidates.length - kept.length, evaluationDuplicatesRemoved: kept.length - evaluation.length, problems };
}

export interface ConclusionScope { readonly writers: number; readonly sessions: number; readonly scope: 'none' | 'single-owner' | 'multi-writer'; readonly statement: string }

/** The only conclusion a dataset of this shape supports. Single-owner data never generalizes to other writers. */
export function conclusionScope(items: readonly SessionItem[]): ConclusionScope {
  const writers = new Set(items.map((x) => x.writer)).size, sessions = new Set(items.map((x) => x.session)).size;
  if (writers === 0) return { writers, sessions, scope: 'none', statement: 'no data: no conclusion' };
  if (writers === 1) return { writers, sessions, scope: 'single-owner', statement: `results apply only to this owner's handwriting, on the ${sessions} recorded session(s); they say nothing about other writers` };
  return { writers, sessions, scope: 'multi-writer', statement: `results apply to these ${writers} writers; generalization beyond them needs a writer-level split (splitByWriter)` };
}
