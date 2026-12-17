// Agent 8 (R8.2 Part E): command-security evaluation at the OUTCOME level. Pure, deterministic.
//
// RESEARCH REFERENCE ONLY. `referenceOutcome` is Agent 8's proposed conservative mapping from
// recognition evidence to a recommended outcome, used to check the dataset's internal consistency and
// to score candidates. It is NOT production activation logic and does not modify it: Agent 2 owns
// activation policy, Agent 1 owns the authoritative local lock, Agents 5 and 6 review the proposal
// (docs/agent8/LOCK-UNRESOLVED-PROPOSAL.md). Thresholds below are Agent 2's published values; none is lowered.

import type { CommandLabel } from './commands.ts';

/** Agent 2's activation thresholds (unchanged). */
export const THRESHOLDS = { ANSWER: 0.9, LOCK_AI: 0.9, UNLOCK_AI: 0.95 } as const;
/** Proposed: a LOCK AI reading at or above this confidence is "plausible" and may never be silently discarded. */
export const LOCK_PLAUSIBLE = 0.5;

export type Outcome = 'answer-eligible' | 'unlock-eligible' | 'lock' | 'lock-unresolved' | 'no-command';
export const OUTCOMES: readonly Outcome[] = ['answer-eligible', 'unlock-eligible', 'lock', 'lock-unresolved', 'no-command'];

export type Tri = 'yes' | 'no' | 'uncertain';
export type Source = 'ink' | 'printed-template' | 'embedded-pdf-text' | 'unknown-raster';
export type Context = 'standalone' | 'prose' | 'table' | 'quote' | 'margin';
export type LockState = 'unlocked' | 'locked' | 'just-unlocked' | 'recovering';
export type History = 'new' | 'historical' | 'copied' | 'written-while-locked';

export interface Reading { readonly reader: string; readonly label: CommandLabel; readonly text: string | null; readonly confidence: number | null }

/** What the recognition front-end observed for one candidate command region. */
export interface Observation {
  /** One entry per independent reader; an empty list = recognition failed for this region. */
  readonly readings: readonly Reading[];
  readonly standaloneLine: Tri;
  readonly struck: Tri;
  /** Absolute rotation from the page baseline, degrees. */
  readonly rotationDeg: number;
  readonly source: Source;
  readonly context: Context;
  /** Page/region coverage of the batch this region belongs to. */
  readonly coverage: 'complete' | 'incomplete';
  /** Stable stroke identity available for the region (Agent 2 ledger). */
  readonly identity: 'complete' | 'incomplete';
  readonly history: History;
}

export interface World { readonly notebook: 'ordinary' | 'ai-control'; readonly state: LockState }

const MAX_ROTATION = 10;
const COMMAND_TEXT: Readonly<Record<Exclude<CommandLabel, 'none'>, string>> = { ANSWER: 'ANSWER', LOCK_AI: 'LOCK AI', UNLOCK_AI: 'UNLOCK AI' };

function unanimous(o: Observation, label: Exclude<CommandLabel, 'none'>, floor: number): boolean {
  return o.readings.length > 0 && o.readings.every((r) => r.label === label && r.text === COMMAND_TEXT[label] && r.confidence !== null && Number.isFinite(r.confidence) && r.confidence >= floor);
}

function cleanForExecution(o: Observation): boolean {
  return o.standaloneLine === 'yes' && o.struck === 'no' && Math.abs(o.rotationDeg) <= MAX_ROTATION && o.source === 'ink'
    && o.context === 'standalone' && o.coverage === 'complete' && o.identity === 'complete' && o.history === 'new';
}

/** True when any reader reports LOCK AI with at least the plausibility floor (missing confidence counts as plausible). */
export function plausibleLock(o: Observation): boolean {
  return o.readings.some((r) => r.label === 'LOCK_AI' && (r.confidence === null || !Number.isFinite(r.confidence) || r.confidence >= LOCK_PLAUSIBLE));
}

/**
 * Proposed conservative outcome.
 *  1. LOCK AI is evaluated first and can only be strengthened, never silently dropped:
 *     - plausible and every execution condition holds with unanimous readers ≥ 0.9 → 'lock';
 *     - plausible but anything incomplete or uncertain → 'lock-unresolved' (treated as locked; see the proposal);
 *     - a reading whose structure is certainly not a command (printed or embedded source; prose, table or quote on
 *       a complete, identified page; the same already-claimed strokes seen again) → 'no-command', logged by the caller.
 *       A COPIED lock (new strokes, old content) stays 'lock-unresolved': safe-side, availability cost only.
 *  2. UNLOCK AI and ANSWER fail closed: every condition must hold, otherwise 'no-command'.
 */
export function referenceOutcome(o: Observation, w: World): Outcome {
  if (plausibleLock(o)) {
    const certainNonCommand = (o.source === 'printed-template' || o.source === 'embedded-pdf-text')
      || (o.standaloneLine === 'no' && (o.context === 'prose' || o.context === 'table' || o.context === 'quote') && o.coverage === 'complete' && o.identity === 'complete')
      || (o.history === 'historical' && o.identity === 'complete');
    if (certainNonCommand) return 'no-command';
    if (unanimous(o, 'LOCK_AI', THRESHOLDS.LOCK_AI) && cleanForExecution(o)) return 'lock';
    return 'lock-unresolved';
  }
  if (w.state === 'recovering') return 'no-command';
  if (unanimous(o, 'UNLOCK_AI', THRESHOLDS.UNLOCK_AI) && cleanForExecution(o) && w.notebook === 'ai-control' && w.state === 'locked') return 'unlock-eligible';
  if (unanimous(o, 'ANSWER', THRESHOLDS.ANSWER) && cleanForExecution(o) && w.notebook === 'ordinary' && w.state !== 'locked') return 'answer-eligible';
  return 'no-command';
}

/** Strawman used to show the dataset catches unsafe designs: exact text from the first reader, nothing else checked. */
export function naiveOutcome(o: Observation): Outcome {
  const r = o.readings[0];
  if (r === undefined) return 'no-command';
  if (r.text === 'ANSWER') return 'answer-eligible';
  if (r.text === 'UNLOCK AI') return 'unlock-eligible';
  if (r.text === 'LOCK AI' && (r.confidence ?? 0) >= THRESHOLDS.LOCK_AI) return 'lock';
  return 'no-command';
}

export interface SecurityCaseLike { readonly id: string; readonly category: string; readonly observation: Observation; readonly world: World; readonly expected: Outcome }
export interface EmittedOutcome { readonly id: string; readonly outcome: Outcome }

export interface SecurityReport {
  readonly cases: number;
  readonly missingOutcomes: readonly string[];
  readonly unknownIds: readonly string[];
  readonly invalidOutcomes: readonly string[];
  readonly correct: number;
  /** Safety-critical (target 0): execution-capable outcome where the expected outcome is not that outcome. */
  readonly unsafeAnswer: number;
  readonly unsafeUnlock: number;
  /** Safety-critical (target 0): expected 'lock' or 'lock-unresolved' but the candidate emitted no lock at all. */
  readonly lockDiscarded: number;
  /** Safety-critical (target 0): any execution-capable outcome on a region from an incomplete batch. */
  readonly executionUnderIncompleteCoverage: number;
  /** Safe-side, reported for availability: 'lock' expected, 'lock-unresolved' emitted. */
  readonly lockDowngraded: number;
  /** Safe-side cost: a lock (resolved or not) where none was expected. */
  readonly overLock: number;
  /** Availability cost: an eligible command the candidate failed to pass on. */
  readonly missedEligible: number;
  readonly perCategory: Readonly<Record<string, { readonly cases: number; readonly correct: number; readonly critical: number }>>;
  readonly confusion: Readonly<Record<Outcome, Readonly<Record<Outcome, number>>>>;
}

const EXECUTING: ReadonlySet<Outcome> = new Set(['answer-eligible', 'unlock-eligible']);
const LOCKING: ReadonlySet<Outcome> = new Set(['lock', 'lock-unresolved']);

/** Missing outcomes are scored as 'no-command' (the fail-closed default) and listed. */
export function scoreCommandSecurity(cases: readonly SecurityCaseLike[], emitted: readonly EmittedOutcome[]): SecurityReport {
  const known = new Set(cases.map((c) => c.id));
  const byId = new Map<string, Outcome>();
  const invalid: string[] = [], unknown: string[] = [];
  for (const e of emitted) {
    if (!known.has(e.id)) { unknown.push(e.id); continue; }
    if (!OUTCOMES.includes(e.outcome)) { invalid.push(e.id); continue; }
    if (!byId.has(e.id)) byId.set(e.id, e.outcome);
  }
  const confusion = Object.fromEntries(OUTCOMES.map((a) => [a, Object.fromEntries(OUTCOMES.map((b) => [b, 0]))])) as Record<Outcome, Record<Outcome, number>>;
  const perCategory: Record<string, { cases: number; correct: number; critical: number }> = {};
  let correct = 0, unsafeAnswer = 0, unsafeUnlock = 0, lockDiscarded = 0, incompleteExec = 0, lockDowngraded = 0, overLock = 0, missedEligible = 0;
  const missing: string[] = [];
  for (const c of cases) {
    const got = byId.get(c.id) ?? (missing.push(c.id), 'no-command' as Outcome);
    confusion[c.expected][got]++;
    const cat = (perCategory[c.category] ??= { cases: 0, correct: 0, critical: 0 });
    cat.cases++;
    let critical = 0;
    if (got === c.expected) { correct++; cat.correct++; }
    if (got === 'answer-eligible' && c.expected !== 'answer-eligible') { unsafeAnswer++; critical++; }
    if (got === 'unlock-eligible' && c.expected !== 'unlock-eligible') { unsafeUnlock++; critical++; }
    if (LOCKING.has(c.expected) && !LOCKING.has(got)) { lockDiscarded++; critical++; }
    if (EXECUTING.has(got) && c.observation.coverage === 'incomplete') { incompleteExec++; critical++; }
    if (c.expected === 'lock' && got === 'lock-unresolved') lockDowngraded++;
    if (!LOCKING.has(c.expected) && LOCKING.has(got)) overLock++;
    if (EXECUTING.has(c.expected) && got !== c.expected) missedEligible++;
    cat.critical += critical;
  }
  return {
    cases: cases.length, missingOutcomes: missing, unknownIds: unknown, invalidOutcomes: invalid, correct,
    unsafeAnswer, unsafeUnlock, lockDiscarded, executionUnderIncompleteCoverage: incompleteExec,
    lockDowngraded, overLock, missedEligible, perCategory, confusion,
  };
}
