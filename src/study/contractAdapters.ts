// Contract integration preparation (Agent 4, batch 3 part J).
//
// Isolated adapters between Agent 4's internal types and the PROPOSED shared contracts
// (Agent 5 I2 / SHARED-CONTRACT-PROPOSAL). Nothing here changes `src/contracts/`. The proposed
// shapes are declared locally as structural types (prefixed `Proposed`), so that when the owners
// publish the real contracts, each adapter can be checked against them by the synthetic
// conformance tests in tests/unit/study/contractAdapters.test.ts.
//
// `CONTRACT_COMPATIBILITY` states, for each integration item, whether it exists today, is only
// proposed, is bridged by a temporary adapter here, or is not implemented.

import type { RoledSection, SectionRole } from './guard.ts';
import type { SolutionAuthorization } from './authorization.ts';
import { courseScope, DEFAULT_SCOPE } from './memory.ts';
import type { BuiltExam } from './exams.ts';
import { labelsKeyText } from './exams.ts';
import { StudyError, invalid } from './errors.ts';
import { scopeForIdentity } from './integration.ts';
import type { SessionRecord } from './session.ts';
import { sessionStatus } from './session.ts';
import type { StudyEngine } from './service.ts';
import type { LearningRecord, StudyService, Subject } from '../contracts/index.ts';

export type CompatibilityStatus = 'existing' | 'proposed' | 'temporary-adapter' | 'unimplemented';
export interface CompatibilityItem { readonly item: string; readonly owner: string; readonly status: CompatibilityStatus; readonly adapter?: string; readonly notes: string }

export const CONTRACT_COMPATIBILITY: readonly CompatibilityItem[] = [
  { item: 'Compare-and-set storage (K-1 VersionedStore)', owner: 'Agent 1', status: 'temporary-adapter', adapter: 'revisionedFromVersioned / casUpdate', notes: 'Study code still uses the in-process lock. The adapter shows how read-modify-write maps onto compareAndSet. Cross-process safety exists only once study storage switches to it.' },
  { item: 'Stable notebook identity (A3 / LearningScope)', owner: 'Agent 1', status: 'temporary-adapter', adapter: 'scopeFromLearningScope (+ scopeForIdentity)', notes: 'An identity is fingerprinted again and never stored raw. Until the contract exists, callers supply the scope.' },
  { item: 'Scoped StudyService (B5)', owner: 'Agent 5 / Agent 2', status: 'temporary-adapter', adapter: 'scopedStudyService', notes: 'The current contract has no scope: record and weakTopics use the default scope. The adapter binds one scope.' },
  { item: 'Tutoring session handoff (item 15 TutoringSessionRef)', owner: 'Agent 2 / Agent 4', status: 'temporary-adapter', adapter: 'toSessionRef', notes: 'Only the handoff crosses the boundary; session internals stay in learning memory.' },
  { item: 'Solution authorization (item 14)', owner: 'Agent 4 decides, Agent 2 enforces', status: 'temporary-adapter', adapter: 'toProposedAuthorization', notes: 'Agent 4 enforces internally with releaseSections until Agent 2 enforces. The reason names differ (exam-restriction vs the proposed spelling); this adapter maps them.' },
  { item: 'Section roles (item 8)', owner: 'Agent 3 / Agent 2', status: 'temporary-adapter', adapter: 'toProposedRole / fromProposedRole / presentationRole', notes: 'Unknown or missing roles are answer-bearing (fail closed). finding counts as solution-bearing; note and source are released only as screened hints. Batch 4: I5 roles mapped (I5_ROLES); concept, clarification, unsupported and meta are screened hints with no D-24 exemption; mistake-type is a screened check.' },
  { item: 'P6 single structured authorization (gate C-P6)', owner: 'Agent 4', status: 'temporary-adapter', adapter: 'toP6Authorization / fromP6Authorization', notes: 'Levels hint-only | step | full; grantedBy policy | owner-request. Inbound P6 values are a fail-closed cap only and never grant output; exam-lock is never full.' },
  { item: 'Protected exam keys (item 17)', owner: 'Agent 4 / Agent 2', status: 'temporary-adapter', adapter: 'splitPracticeExam / examDocuments', notes: 'The paper and key are separate documents. The current contract PracticeExam still carries answers; Agent 4 never puts keys in the paper.' },
  { item: 'Verification provenance (item 9)', owner: 'Agent 3 / Agent 2', status: 'temporary-adapter', adapter: 'provenanceOf', notes: 'Provider text is always ai-generated. Calculated requires a verified solver result.' },
  { item: 'Calculation checker (A7 / B6)', owner: 'Agent 3', status: 'temporary-adapter', adapter: 'checkerFromEvaluator (integration.ts)', notes: 'Without a checker, numeric answers are graded deterministically against the key. Ambiguous answers go to review.' },
  { item: 'Context budget (K-13 capabilities.contextTokens)', owner: 'Agent 1 / Agent 7', status: 'temporary-adapter', adapter: 'fitContextBudget', notes: 'Refuses (input-too-large) rather than dropping required context. Optional context is dropped and recorded. The estimate is conservative.' },
  { item: 'ErrorFinding why/correction marked solution-bearing (item 11)', owner: 'Agent 3', status: 'unimplemented', notes: 'Covered by role filtering and the strict screen; needs a contract field (INTEGRATION.md C3).' },
  { item: 'Single learning-memory opt-in (item 16)', owner: 'Agent 1 / Agent 4', status: 'proposed', notes: 'Agent 4 keeps its own opt-in record in learning-memory; a PC-side setting would replace it.' },
];

// ---------------------------------------------------------------- K-1 storage

export type ProposedRevision = number;
export type ProposedReadResult =
  | { readonly status: 'absent' } | { readonly status: 'deleted'; readonly revision: ProposedRevision }
  | { readonly status: 'ok'; readonly revision: ProposedRevision; readonly value: Uint8Array } | { readonly status: 'corrupt'; readonly revision: ProposedRevision };
export interface ProposedVersionedStore {
  read(ns: 'study' | 'learning-memory', key: string, signal?: AbortSignal): Promise<ProposedReadResult>;
  compareAndSet(ns: 'study' | 'learning-memory', key: string, expected: ProposedRevision, value: Uint8Array | null, signal?: AbortSignal): Promise<boolean>;
  keys(ns: 'study' | 'learning-memory'): Promise<readonly string[]>;
  readonly limits: { readonly maxValueBytes: number; readonly keyPattern: string; readonly retainedRevisions: number };
  /**
   * PROPOSED K-1 EXTENSION (batch 5, Agent 4 → Agent 1; optional): compare-and-set that also
   * requires each guard key to be at the given revision, atomically. With it, a write cannot land
   * after a concurrent deletion or memory-off in another process (no post-write window).
   */
  compareAndSetGuarded?(ns: 'study' | 'learning-memory', key: string, expected: ProposedRevision, value: Uint8Array | null, guards: readonly ProposedGuard[], signal?: AbortSignal): Promise<boolean>;
  /**
   * PROPOSED (Agent 5 P2 purgeOlder / Agent 6 R-DEL-6; optional): removes every retained revision
   * of the key older than `keep` (backups included), so content removed by the user is not kept.
   */
  purgeOlder?(ns: 'study' | 'learning-memory', key: string, keep: ProposedRevision, signal?: AbortSignal): Promise<void>;
}
export interface ProposedGuard { readonly ns: 'study' | 'learning-memory'; readonly key: string; readonly revision: ProposedRevision }

/** The revisioned interface Agent 4 proposed (INTEGRATION.md A1), served by a K-1 store. */
export interface RevisionedStore {
  getWithRevision(ns: 'study' | 'learning-memory', key: string): Promise<{ readonly value: Uint8Array; readonly revision: string } | null>;
  putIfRevision(ns: 'study' | 'learning-memory', key: string, value: Uint8Array | null, expected: string | null): Promise<boolean>;
}

// Store key encoding moved to storeKeys.ts (production readiness batch) so the storage modules can
// use it without importing this module; re-exported here unchanged.
export { decodeStoreKey, encodeStoreKey, LOGICAL_KEY_PATTERN, PROPOSED_KEY_PATTERN } from './storeKeys.ts';
import { encodeStoreKey } from './storeKeys.ts';

function revisionOf(r: ProposedReadResult): number {
  return r.status === 'absent' ? 0 : r.revision;
}

export function revisionedFromVersioned(vs: ProposedVersionedStore): RevisionedStore {
  const checkKey = (key: string) => encodeStoreKey(key);
  return {
    async getWithRevision(ns, logical) {
      const key = checkKey(logical);
      const r = await vs.read(ns, key);
      if (r.status === 'corrupt') throw new StudyError('STORAGE_CORRUPT', 'stored study record is unreadable');
      return r.status === 'ok' ? { value: r.value, revision: String(r.revision) } : null;
    },
    async putIfRevision(ns, logical, value, expected) {
      const key = checkKey(logical);
      if (value !== null && value.byteLength > vs.limits.maxValueBytes) throw new StudyError('LIMIT_EXCEEDED', 'study limit exceeded: record size', { limit: vs.limits.maxValueBytes });
      const cur = await vs.read(ns, key);
      const want = expected === null ? (cur.status === 'ok' || cur.status === 'corrupt' ? -1 : revisionOf(cur)) : Number(expected);
      if (!Number.isSafeInteger(want) || want < 0 || want !== revisionOf(cur)) return false;
      return vs.compareAndSet(ns, key, want, value);
    },
  };
}

/** Read-modify-write through compare-and-set with bounded retries (no in-process lock needed). */
export async function casUpdate(rs: RevisionedStore, ns: 'study' | 'learning-memory', key: string, update: (current: Uint8Array | null) => Uint8Array | null, options: { readonly retries?: number; readonly signal?: AbortSignal } = {}): Promise<'written' | 'conflict'> {
  const retries = Math.max(0, Math.min(options.retries ?? 3, 10));
  for (let i = 0; i <= retries; i++) {
    options.signal?.throwIfAborted();
    const cur = await rs.getWithRevision(ns, key);
    const next = update(cur?.value ?? null);
    if (await rs.putIfRevision(ns, key, next, cur?.revision ?? null)) return 'written';
  }
  return 'conflict';
}

// ---------------------------------------------------------------- identity and scope

export type ProposedLearningScope = { readonly kind: 'notebook'; readonly key: string } | { readonly kind: 'course'; readonly id: string } | { readonly kind: 'default' };

export function scopeFromLearningScope(s: ProposedLearningScope): string {
  if (typeof s !== 'object' || s === null) throw invalid('scope');
  switch (s.kind) {
    case 'default': return DEFAULT_SCOPE;
    case 'course': return courseScope(s.id);
    case 'notebook': return scopeForIdentity(s.key);
    default: throw invalid('scope');
  }
}

const RECORD_OUTCOMES = { 'understood': 'correct', 'mistake': 'incorrect', 'needs-practice': 'partially-correct' } as const;

/** A StudyService (current contract) bound to one learning scope instead of the default scope. */
export function scopedStudyService(engine: StudyEngine, scope: string): StudyService {
  return {
    summarize: (n, s) => engine.summarize(n, s),
    studyGuide: (n, s) => engine.studyGuide(n, s),
    flashcards: (n, s) => engine.flashcards(n, s),
    practiceExam: (t, s) => engine.practiceExam(t, s),
    async record(entry: LearningRecord) {
      if (typeof entry !== 'object' || entry === null) throw invalid('record');
      const outcome = RECORD_OUTCOMES[entry.outcome];
      if (outcome === undefined) throw invalid('record.outcome');
      const id = engine.curriculum.topic(entry.topic) !== undefined ? entry.topic
        : engine.curriculum.topicIds().find((t) => engine.curriculum.topic(t)!.topic.title.toLowerCase() === String(entry.topic).toLowerCase());
      if (id === undefined) throw invalid('record.topic (unknown topic for this scope)');
      await engine.memory.record(scope, { topicId: id, subject: entry.subject, activity: 'tutor', outcome, at: entry.at, ...(outcome === 'incorrect' ? { mistake: 'unknown' as const } : {}) });
    },
    async weakTopics(subject: Subject) {
      const report = await engine.weaknesses(scope, subject);
      const ids = [...new Set(report.weaknesses.filter((w) => w.status !== 'insufficient-evidence').map((w) => w.topicId))];
      return ids.map((t) => engine.curriculum.topic(t)?.topic.title ?? t);
    },
  };
}

// ---------------------------------------------------------------- tutoring handoff

export interface ProposedTutoringSessionRef { readonly sessionId: string; readonly state: 'active' | 'awaiting-attempt' | 'completed' | 'expired'; readonly step: number; readonly totalSteps: number }

export function toSessionRef(rec: SessionRecord, nowMs: number): ProposedTutoringSessionRef {
  const status = sessionStatus(rec, nowMs);
  const state = status === 'completed' ? 'completed' : status === 'expired' || status === 'abandoned' ? 'expired' : rec.state === 'awaiting-attempt' ? 'awaiting-attempt' : 'active';
  return { sessionId: rec.id, state, step: rec.step, totalSteps: rec.totalSteps };
}

// ---------------------------------------------------------------- authorization and roles

export interface ProposedSolutionAuthorization { readonly level: 'hint-only' | 'hints-first' | 'full'; readonly reason: 'mode' | 'explicit-request' | 'attempts' | 'exam-lock'; readonly grantedBy: 'policy' | 'owner' }

export function toProposedAuthorization(a: SolutionAuthorization): ProposedSolutionAuthorization {
  const reason = a.reason === 'exam-restriction' ? 'exam-lock' : a.reason === 'not-yet' ? 'mode' : a.reason;
  return { level: a.level, reason, grantedBy: 'policy' };
}

export type ProposedRole = 'answer' | 'hint' | 'step' | 'explanation' | 'check' | 'finding' | 'note' | 'source';

export function toProposedRole(r: SectionRole): ProposedRole {
  return r === 'final-answer' ? 'answer' : r;
}

/** Proposed role → internal guard role. Missing or unknown → final-answer; finding is solution-bearing. */
export function fromProposedRole(r: unknown): SectionRole {
  switch (r) {
    case 'hint': case 'note': case 'source': return 'hint'; // released only after the strict screen
    // I5 vocabulary (Agent 5): concept, clarification, unsupported and meta are screened exactly like hints.
    // There is no exemption for clarify/unsupported (Agent 2 D-24): they pass the same strict screen.
    case 'concept': case 'clarification': case 'clarify': case 'unsupported': case 'meta': return 'hint';
    case 'step': return 'step';
    case 'check': case 'mistake-type': return 'check';
    case 'explanation': return 'explanation';
    default: return 'final-answer';
  }
}

/** I5 roles accepted by {@link fromProposedRole} (anything else is answer-bearing). */
export const I5_ROLES = ['answer', 'step', 'explanation', 'hint', 'concept', 'check', 'clarification', 'unsupported', 'mistake-type', 'note', 'meta'] as const;

// P6 (Agent 5 gate C-P6): one structured authorization. Levels hint-only | step | full; grantedBy policy | owner-request.
export interface P6Authorization {
  readonly level: 'hint-only' | 'step' | 'full';
  readonly reason: 'mode' | 'explicit-request' | 'attempts' | 'exam-lock';
  readonly grantedBy: 'policy' | 'owner-request';
}

/** Internal decision → P6 shape. hints-first maps to 'step' (guided steps, final answer withheld). Exam restriction never yields 'full'. */
export function toP6Authorization(a: SolutionAuthorization): P6Authorization {
  const reason = a.reason === 'exam-restriction' ? 'exam-lock' : a.reason === 'not-yet' ? 'mode' : a.reason;
  const level = reason === 'exam-lock' ? 'hint-only' : a.level === 'hints-first' ? 'step' : a.level;
  return { level, reason, grantedBy: reason === 'explicit-request' && level === 'full' ? 'owner-request' : 'policy' };
}

/**
 * P6 shape received from another component → an upper bound (cap) only: callers take the stricter of this
 * and the engine's own decision; it never grants anything by itself. Malformed input
 * fails closed to hint-only; 'full' is only accepted with a matching reason and is never accepted with exam-lock.
 */
export function fromP6Authorization(p: unknown): { readonly level: 'hint-only' | 'hints-first' | 'full' } {
  if (typeof p !== 'object' || p === null) return { level: 'hint-only' };
  const { level, reason, grantedBy } = p as Record<string, unknown>;
  if (!['policy', 'owner-request'].includes(grantedBy as string) || !['mode', 'explicit-request', 'attempts', 'exam-lock'].includes(reason as string)) return { level: 'hint-only' };
  if (reason === 'exam-lock') return { level: 'hint-only' };
  if (level === 'full') {
    const consistent = (grantedBy === 'owner-request' && reason === 'explicit-request') || (grantedBy === 'policy' && reason !== 'explicit-request');
    return { level: consistent ? 'full' : 'hint-only' };
  }
  return { level: level === 'step' ? 'hints-first' : 'hint-only' };
}

export function withProposedRoles<T extends { readonly role?: unknown }>(sections: readonly T[]): (T & { readonly role: SectionRole })[] {
  return sections.map((s) => ({ ...s, role: fromProposedRole(s.role) }));
}

// ---------------------------------------------------------------- protected keys and provenance

export interface ProposedPracticeExamPaper { readonly title: string; readonly questions: readonly { readonly id: string; readonly prompt: string; readonly marks: number; readonly difficulty: number; readonly choices?: readonly string[] }[] }
export interface ProposedPracticeExamKey { readonly examId: string; readonly answers: readonly { readonly id: string; readonly answer: string; readonly explanation: string }[] }

export function splitPracticeExam(exam: BuiltExam): { readonly paper: ProposedPracticeExamPaper & { readonly examId: string }; readonly key: ProposedPracticeExamKey } {
  const paper = { examId: exam.paper.id, title: exam.paper.title, questions: exam.paper.questions.map((q) => ({ id: q.id, prompt: q.prompt, marks: q.marks, difficulty: q.difficulty, ...(q.choices === undefined ? {} : { choices: q.choices }) })) };
  const key = { examId: exam.key.examId, answers: exam.key.entries.map((e) => ({ id: e.questionId, answer: answerText(e.key, exam.paper.questions.find((q) => q.id === e.questionId)?.choices), explanation: e.explanation })) };
  return { paper, key };
}

function answerText(k: BuiltExam['key']['entries'][number]['key'], choices?: readonly string[]): string {
  switch (k.kind) {
    case 'choice': return choices?.[k.correctIndex] ?? String.fromCharCode(65 + k.correctIndex);
    case 'boolean': return k.value ? 'True' : 'False';
    case 'numeric': return `${k.value}${k.unit === undefined ? '' : ` ${k.unit}`}`;
    case 'text': return k.accepted[0] ?? '';
    case 'rubric': return k.modelAnswer;
    case 'labels': return labelsKeyText(k.labels);
  }
}

export type ProposedProvenance = 'calculated' | 'curated' | 'ai-generated' | 'student-supplied';

export function provenanceOf(origin: 'template' | 'solver' | 'provider' | 'notes', options: { readonly verified?: boolean } = {}): ProposedProvenance {
  switch (origin) {
    case 'provider': return 'ai-generated';
    case 'notes': return 'student-supplied';
    case 'solver': return options.verified === true ? 'calculated' : 'ai-generated';
    case 'template': return 'curated';
  }
}

export function sectionsWithProvenance(sections: readonly RoledSection[], origin: Parameters<typeof provenanceOf>[0], verified = false): (RoledSection & { readonly provenance: ProposedProvenance })[] {
  return sections.map((s) => ({ ...s, provenance: provenanceOf(origin, { verified }) }));
}

// ---------------------------------------------------------------- K-13 context budget

export const CONTEXT_MINIMUM_TOKENS = 1_024;

/** Conservative token estimate: about 3 characters per token, symbols and digits counted extra. */
export function estimateTokens(text: string): number {
  const symbols = (text.match(/[^\p{L}\s]/gu) ?? []).length;
  return Math.ceil(text.length / 3) + Math.ceil(symbols / 2);
}

export interface BudgetResult { readonly ok: true; readonly included: readonly string[]; readonly dropped: number; readonly tokens: number; readonly note?: string }
export interface BudgetRefusal { readonly ok: false; readonly error: 'input-too-large'; readonly message: string }

/**
 * Fits required and optional context into `contextTokens` minus `reserveOutput`. Required parts
 * are never dropped: if they do not fit, the call is refused. Optional parts are added in order
 * while they fit; the number dropped is reported.
 */
export function fitContextBudget(parts: { readonly required: readonly string[]; readonly optional?: readonly string[] }, contextTokens: number, reserveOutput = 256): BudgetResult | BudgetRefusal {
  if (!Number.isSafeInteger(contextTokens) || contextTokens < CONTEXT_MINIMUM_TOKENS) throw invalid('contextTokens');
  const budget = contextTokens - Math.max(0, reserveOutput);
  const req = parts.required.reduce((n, p) => n + estimateTokens(p), 0);
  if (req > budget) return { ok: false, error: 'input-too-large', message: 'The question and its required context are too long for the local model; nothing was dropped silently.' };
  const included = [...parts.required];
  let used = req;
  let dropped = 0;
  for (const p of parts.optional ?? []) {
    const t = estimateTokens(p);
    if (used + t <= budget) { included.push(p); used += t; } else dropped++;
  }
  return { ok: true, included, dropped, tokens: used, ...(dropped === 0 ? {} : { note: `${dropped} optional context part(s) were left out to fit the local model.` }) };
}
