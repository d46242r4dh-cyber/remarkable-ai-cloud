// Agent 7 P7.3 Part K: REFERENCE MODEL of the proposed low-memory "Level 3" fallback — deliver a verified
// deterministic engine result WITHOUT an AI explanation when the local model cannot be admitted.
// PROPOSAL ONLY, pending owner approval. Not production code; no agent's code imports it. Owners of the real
// behaviour: Agent 2 (answer flow, delivery), Agent 3 (engine results and evidence labels), Agent 4 (learning
// records), Agent 5 (contracts), Agent 6 (privacy, security), Agent 10 (wording). Synthetic inputs only.
//
// The model is a pure decision function so every safeguard can be checked exhaustively (test/level3.test.ts).

export type EvidenceLabel = 'verified-exact' | 'verified-symbolic' | 'verified-checked' | 'numerically-consistent' | 'approximate' | 'failed' | 'unverified';
export type StudyMode = 'adaptive' | 'instant' | 'full-explanation' | 'tutor' | 'hint' | 'check-my-work' | 'exam-preparation';

export interface Level3Context {
  /** Owner opted in to Level 3 (default false: never enabled silently). */
  readonly ownerEnabledLevel3: boolean;
  /** Activation is valid for this command (ANSWER detected, not consumed, ledger reserved by THIS pass). */
  readonly activationValid: boolean;
  /** The lock epoch recorded at reservation equals the current epoch, and the AI is unlocked. */
  readonly lockEpochCurrent: boolean;
  /** Exam restrictions active (exam lock): no AI answers of any kind. */
  readonly examRestricted: boolean;
  readonly mode: StudyMode;
  /** Hints-first requested (request.hintsFirst). */
  readonly hintsFirst: boolean;
  /** The LLM cannot be admitted under the resource policy (otherwise Level 3 does not apply). */
  readonly llmAdmissible: boolean;
  /** Deterministic engine outcome, produced with the SAME mode and hintsFirst as the request. */
  readonly engine: { readonly status: 'solved' | 'partial' | 'unsupported' | 'needs-clarification' | 'error'; readonly evidence: EvidenceLabel; readonly revealsFinalAnswer: boolean };
  /** Learning memory is on AND the owner authorized records from deterministic-only answers. */
  readonly learningAuthorizedForFallback: boolean;
}

export type Level3Decision =
  | { readonly action: 'not-applicable'; readonly reason: string }
  | { readonly action: 'refuse'; readonly reason: string }
  | { readonly action: 'defer'; readonly reason: string }
  | { readonly action: 'deliver'; readonly document: Level3Document; readonly learningRecord: { readonly source: 'deterministic-fallback'; readonly evidence: EvidenceLabel } | null };

export interface Level3Document {
  /** Mandatory, first section: explicit notice. Wording is Agent 10's; this is a placeholder key. */
  readonly notice: 'level3-explanation-unavailable-low-memory';
  /** No model produced any part of this answer. */
  readonly model: null;
  /** Engine evidence label, copied unchanged (never upgraded). */
  readonly evidence: EvidenceLabel;
  readonly mode: StudyMode;
  readonly hintsFirst: boolean;
  /** Delivered only through the normal ledger + delivery coordinator (same request key, one response per command). */
  readonly deliveryPath: 'ledger-and-delivery-coordinator';
}

const VERIFIED: readonly EvidenceLabel[] = ['verified-exact', 'verified-symbolic', 'verified-checked'];
/** Modes in which a revealed final answer is not allowed (hint-mode restriction). */
const HINT_MODES: readonly StudyMode[] = ['hint', 'tutor'];

export function decideLevel3(c: Level3Context): Level3Decision {
  // Safeguards that apply to EVERY answer come first: Level 3 is never more permissive than the normal path.
  if (!c.activationValid) return { action: 'refuse', reason: 'activation not valid for this command' };
  if (!c.lockEpochCurrent) return { action: 'refuse', reason: 'lock epoch changed or AI locked' };
  if (c.examRestricted) return { action: 'refuse', reason: 'exam restrictions active' };
  if (c.llmAdmissible) return { action: 'not-applicable', reason: 'the model can be admitted: normal path' };
  if (!c.ownerEnabledLevel3) return { action: 'defer', reason: 'Level 3 not enabled by the owner: defer (Level 4)' };
  if (c.engine.status !== 'solved') return { action: 'defer', reason: `engine ${c.engine.status}: no deterministic answer` };
  // Never silently downgrade verification: only engine-verified results are delivered without the model.
  if (!VERIFIED.includes(c.engine.evidence)) return { action: 'defer', reason: `evidence ${c.engine.evidence} is not verified` };
  if ((HINT_MODES.includes(c.mode) || c.hintsFirst) && c.engine.revealsFinalAnswer) return { action: 'defer', reason: 'hint-mode restriction: engine output reveals the final answer' };
  return {
    action: 'deliver',
    document: { notice: 'level3-explanation-unavailable-low-memory', model: null, evidence: c.engine.evidence, mode: c.mode, hintsFirst: c.hintsFirst, deliveryPath: 'ledger-and-delivery-coordinator' },
    learningRecord: c.learningAuthorizedForFallback ? { source: 'deterministic-fallback', evidence: c.engine.evidence } : null,
  };
}

/** Every combination of the context (for exhaustive tests). */
export function* allContexts(): Generator<Level3Context> {
  const B = [false, true];
  const modes: StudyMode[] = ['adaptive', 'instant', 'full-explanation', 'tutor', 'hint', 'check-my-work', 'exam-preparation'];
  const statuses = ['solved', 'partial', 'unsupported', 'needs-clarification', 'error'] as const;
  const labels: EvidenceLabel[] = ['verified-exact', 'verified-symbolic', 'verified-checked', 'numerically-consistent', 'approximate', 'failed', 'unverified'];
  for (const ownerEnabledLevel3 of B) for (const activationValid of B) for (const lockEpochCurrent of B) for (const examRestricted of B)
    for (const mode of modes) for (const hintsFirst of B) for (const llmAdmissible of B) for (const status of statuses) for (const evidence of labels)
      for (const revealsFinalAnswer of B) for (const learningAuthorizedForFallback of B)
        yield { ownerEnabledLevel3, activationValid, lockEpochCurrent, examRestricted, mode, hintsFirst, llmAdmissible, engine: { status, evidence, revealsFinalAnswer }, learningAuthorizedForFallback };
}

/** Invariants every implementation must satisfy; returns the violated ones. */
export function violations(c: Level3Context, d: Level3Decision): string[] {
  const v: string[] = [];
  const delivered = d.action === 'deliver';
  if (delivered && !c.ownerEnabledLevel3) v.push('enabled without owner opt-in');
  if (delivered && !c.activationValid) v.push('bypassed activation');
  if (delivered && !c.lockEpochCurrent) v.push('bypassed lock epoch');
  if (delivered && c.examRestricted) v.push('bypassed exam restriction');
  if (delivered && c.llmAdmissible) v.push('replaced an admissible model answer');
  if (delivered && c.engine.status !== 'solved') v.push('delivered an unsolved result');
  if (delivered && !VERIFIED.includes(c.engine.evidence)) v.push('silently downgraded verification');
  if (delivered && (HINT_MODES.includes(c.mode) || c.hintsFirst) && c.engine.revealsFinalAnswer) v.push('bypassed hint-mode restriction');
  if (d.action === 'deliver') {
    if (d.document.notice !== 'level3-explanation-unavailable-low-memory') v.push('missing explicit notice');
    if (d.document.model !== null) v.push('unsupported model claim');
    if (d.document.evidence !== c.engine.evidence) v.push('evidence label altered');
    if (d.document.deliveryPath !== 'ledger-and-delivery-coordinator') v.push('bypassed delivery safeguards');
    if (d.learningRecord !== null && !c.learningAuthorizedForFallback) v.push('unauthorized learning record');
    if (d.document.mode !== c.mode || d.document.hintsFirst !== c.hintsFirst) v.push('mode changed');
  }
  if ((!c.activationValid || !c.lockEpochCurrent || c.examRestricted) && d.action !== 'refuse') v.push('restriction not refused');
  return v;
}
