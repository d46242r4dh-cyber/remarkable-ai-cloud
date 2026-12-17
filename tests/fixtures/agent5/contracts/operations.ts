// Agent 5 (I4) reference fixtures for P7 (context budget, Decision 7 / I3 D-7), operational
// retention and cleanup (D2, D7) and unidentified-LOCK recovery (D4). Test-only.

// ---------------------------------------------------------------- P7 context budget
export interface PromptPart { readonly kind: 'system' | 'question' | 'required-context' | 'history' | 'earlier-pages' | 'course-material'; readonly tokens: number; readonly id: string }
export type PromptPlan =
  | { readonly status: 'ok'; readonly kept: readonly string[]; readonly trimmed: readonly string[]; readonly used: number }
  | { readonly status: 'insufficient-context'; readonly need: number; readonly have: number };
const ESSENTIAL = new Set(['system', 'question', 'required-context']);
/** Trimming priority: drop oldest history first, then earlier pages, then course material. */
const TRIM_ORDER: readonly PromptPart['kind'][] = ['history', 'earlier-pages', 'course-material'];

export function planPrompt(parts: readonly PromptPart[], contextTokens: number, reservedOutput: number): PromptPlan {
  if (!Number.isInteger(contextTokens) || contextTokens <= 0 || reservedOutput < 0) return { status: 'insufficient-context', need: reservedOutput, have: Math.max(0, contextTokens) };
  const have = contextTokens - reservedOutput;
  const essential = parts.filter((p) => ESSENTIAL.has(p.kind));
  const need = essential.reduce((a, p) => a + p.tokens, 0);
  if (need > have) return { status: 'insufficient-context', need: need + reservedOutput, have: contextTokens };
  let used = need;
  const kept = essential.map((p) => p.id);
  const trimmed: string[] = [];
  // Keep optional parts in reverse trim order (most valuable first); within a kind, newest first
  // (parts are given oldest first).
  for (const kind of [...TRIM_ORDER].reverse()) {
    for (const p of parts.filter((x) => x.kind === kind).reverse()) {
      if (used + p.tokens <= have) { used += p.tokens; kept.push(p.id); } else trimmed.push(p.id);
    }
  }
  return { status: 'ok', kept, trimmed, used };
}

// ---------------------------------------------------------------- D2 / D7 retention
export type RecordClass =
  | 'original-notebook' | 'notebook-snapshot' | 'response-content' | 'response-metadata'
  | 'activation-identity' | 'unlock-baseline' | 'operational-security' | 'learning-data' | 'study-material'
  | 'delivery-evidence' | 'lock-state';
export interface RecordInfo {
  readonly cls: RecordClass; readonly ageDays: number;
  readonly active?: boolean;          // response not terminal, or current lock/authorization state
  readonly unresolved?: boolean;      // delivery outcome unknown or needs-owner
  readonly suppressesDuplicates?: boolean; // ledger/journal record that prevents re-execution
  readonly underInvestigation?: boolean;   // security record referenced by an open incident
}
export interface Policy { readonly responseContentDays: number; readonly operationalDays: number; readonly snapshotLimit: number }
export const PROVISIONAL: Policy = Object.freeze({ responseContentDays: 30, operationalDays: 90, snapshotLimit: 20 });

export type CleanupVerdict = 'never' | 'keep' | 'eligible-on-owner-request' | 'compact-only' | 'learning-delete-only';
/** No automatic deletion exists: 'eligible-on-owner-request' is the strongest verdict. */
export function cleanupVerdict(r: RecordInfo, p: Policy = PROVISIONAL): CleanupVerdict {
  if (r.cls === 'original-notebook' || r.cls === 'lock-state') return 'never';
  if (r.active === true || r.unresolved === true || r.cls === 'delivery-evidence' && r.unresolved !== false) return 'keep';
  if (r.cls === 'activation-identity' || r.suppressesDuplicates === true) return 'compact-only';
  if (r.cls === 'learning-data' || r.cls === 'study-material') return 'learning-delete-only';
  if (r.cls === 'operational-security') return r.underInvestigation === true || r.ageDays < p.operationalDays ? 'keep' : 'eligible-on-owner-request';
  if (r.cls === 'response-content') return r.ageDays < p.responseContentDays ? 'keep' : 'eligible-on-owner-request';
  if (r.cls === 'unlock-baseline') return 'keep'; // replaced by the next complete baseline only
  if (r.cls === 'notebook-snapshot') return 'eligible-on-owner-request';
  return 'keep';
}

/** Compaction of activation identities into a digest set. It must keep every key. */
export function compactLedger(keys: readonly string[]): { readonly digestSet: ReadonlySet<string> } {
  return { digestSet: new Set(keys) };
}
export function suppressed(compacted: { readonly digestSet: ReadonlySet<string> }, key: string): boolean {
  return compacted.digestSet.has(key);
}

/** Delete-all-learning-data: classes removed and classes preserved (Decision 2). */
export function deleteAllLearningData(records: readonly RecordInfo[]): { readonly removed: readonly RecordInfo[]; readonly kept: readonly RecordInfo[] } {
  const removed = records.filter((r) => r.cls === 'learning-data');
  return { removed, kept: records.filter((r) => r.cls !== 'learning-data') };
}

// ---------------------------------------------------------------- D4 unidentified LOCK recovery
export type RecoveryState = 'unlocked' | 'locked-unidentified' | 'awaiting-resolution' | 'awaiting-baseline' | 'locked-other' | 'resumed';
export interface LockView { readonly pcLock: boolean; readonly examLock: boolean }
export type RecoveryEvent =
  | { readonly kind: 'unidentified-lock-seen' }
  | { readonly kind: 'owner-starts-recovery'; readonly atPc: boolean }
  | { readonly kind: 'command-removed-on-tablet' } // ambiguity resolved by removal, observed on a COMPLETE look
  | { readonly kind: 'owner-confirms-ignore'; readonly atPc: boolean; readonly strokeDigest: string | null }
  | { readonly kind: 'baseline'; readonly complete: boolean }
  | { readonly kind: 'answer-request' };

/** Returns the next state and whether an ANSWER may proceed. Never bypasses PC or exam locks. */
export function recoveryStep(state: RecoveryState, ev: RecoveryEvent, locks: LockView): { readonly state: RecoveryState; readonly answerAllowed: boolean; readonly note?: string } {
  if (ev.kind === 'unidentified-lock-seen') return { state: 'locked-unidentified', answerAllowed: false, note: 'report: unidentified LOCK AI' };
  if (ev.kind === 'answer-request') return { state, answerAllowed: state === 'resumed' && !locks.pcLock && !locks.examLock };
  switch (state) {
    case 'locked-unidentified':
      if (ev.kind === 'owner-starts-recovery' && ev.atPc) return { state: 'awaiting-resolution', answerAllowed: false };
      return { state, answerAllowed: false, note: 'recovery requires the owner at the PC' };
    case 'awaiting-resolution':
      if (ev.kind === 'command-removed-on-tablet') return { state: 'awaiting-baseline', answerAllowed: false };
      // A confirm-ignore must name the exact command (stroke digest) and is done at the PC; it is
      // NOT a generic bypass and cannot lift PC/exam locks or skip the baseline.
      if (ev.kind === 'owner-confirms-ignore' && ev.atPc && ev.strokeDigest !== null) return { state: 'awaiting-baseline', answerAllowed: false };
      return { state, answerAllowed: false, note: 'ambiguity not resolved' };
    case 'awaiting-baseline':
      if (ev.kind === 'baseline' && ev.complete) {
        if (locks.pcLock || locks.examLock) return { state: 'locked-other', answerAllowed: false, note: 'PC or exam lock remains' };
        return { state: 'resumed', answerAllowed: false };
      }
      return { state, answerAllowed: false, note: 'complete baseline required' };
    default:
      return { state, answerAllowed: false };
  }
}
