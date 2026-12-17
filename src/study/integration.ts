// Integration adapters (Agent 4, batch 2 H). They connect the study engine to the other agents
// THROUGH THE SHARED CONTRACTS ONLY: nothing here imports another agent's code. Each adapter
// fails closed: malformed input from another component is rejected or downgraded, never trusted.
//
// - Agent 1 (device, storage): stable notebook identity → study scope; learning-data deletion
//   that covers every record kind Agent 4 stores. Locking here is process-local; cross-process
//   guarantees need the proposed revisioned put / CAS (see INTEGRATION.md).
// - Agent 2 (recognition, composition): solver selection by canHandle, contract mode mapping,
//   recognition-result validation, tutor answer documents.
// - Agent 3 (solvers): strict SolverResult validation, explicit section roles (proposed field),
//   a CalculationChecker built from an injected evaluator, mistake-category mapping.
//
// No network, filesystem, subprocess, timers or clock access. Synthetic data only in tests.

import type { AnswerRequest, AnswerSection, RecognitionResult, SolverResult, StudyMode, SubjectSolver } from '../contracts/index.ts';
import { isRecognitionResult } from '../contracts/recognition.ts';
import { invalid, tooMany } from './errors.ts';
import type { CalculationChecker } from './exams.ts';
import type { RoledSection, SectionRole } from './guard.ts';
import { roleOf, SECTION_ROLES } from './guard.ts';
import type { MistakeKind } from './memory.ts';
import { notebookScope } from './memory.ts';
import type { TutoringMode } from './modes.ts';
import { isTutoringMode } from './modes.ts';
import { isOwnedStudyKey, layoutHooksOf, noteDeletion, STUDY_OWNED_PREFIXES, withStoreLock } from './storage.ts';
import type { StudyStore } from './storage.ts';
import { parseRevisionKey } from './revisionedStore.ts';
import { decodeStoreKey } from './storeKeys.ts';
import type { StoreLayout } from './storeLayout.ts';
import { storedLogicalKeys, studyStoreFor } from './storeLayout.ts';

export const INTEGRATION_LIMITS = { solvers: 16, sections: 50, sectionChars: 20_000, warnings: 20, warningChars: 500, latex: 20, recognitionResults: 500, expressionChars: 200 } as const;

// ---------------------------------------------------------------- Agent 1

/**
 * Stable notebook identity (contract proposal "study scope and identity"). Agent 1 would derive it
 * from the tablet document id with a local salt, so it survives restarts, unlike the run-local
 * NotebookHandle. It is opaque here and only ever fingerprinted.
 */
export type StableNotebookId = string & { readonly __brand: 'StableNotebookId' };
const STABLE_ID_RE = /^[A-Za-z0-9_-]{16,128}$/;

export function isStableNotebookId(v: unknown): v is StableNotebookId {
  return typeof v === 'string' && STABLE_ID_RE.test(v);
}

/** Study scope for a stable identity (same fingerprinting as notebookScope; the id itself is never stored). */
export function scopeForIdentity(id: unknown): string {
  if (!isStableNotebookId(id)) throw invalid('notebookIdentity');
  return notebookScope(`stable:${id}`);
}

/** Every key prefix Agent 4 owns in the 'study' namespace (single source: storage.ts). */
export const STUDY_KEY_PREFIXES: readonly string[] = STUDY_OWNED_PREFIXES;

export interface DeletionReport {
  readonly learningMemoryKeys: number;
  readonly studyKeys: number;
  /** Keys still present after deletion (should be 0; non-zero means a concurrent writer). */
  readonly remaining: number;
}

/**
 * Deletes ALL of Agent 4's learning data: the whole learning-memory namespace (events, settings,
 * profiles, sessions, goals, retention) plus decks and user-defined curricula in 'study'.
 * Keys in 'study' that Agent 4 does not own are left alone. Process-local lock only.
 * With `options.storeLayout` set to the production layout, deletion is one new deletion epoch, which
 * also covers writers in other processes (storeLayout.ts); the counts are then records, not keys.
 * Without it, production-layout records in the store are still removed, key by key.
 */
export async function deleteAllLearningData(store: StudyStore, signal?: AbortSignal, options: { readonly storeLayout?: StoreLayout } = {}): Promise<DeletionReport> {
  const target = studyStoreFor(store, options.storeLayout);
  const layout = layoutHooksOf(target);
  return withStoreLock(target, async () => {
    signal?.throwIfAborted();
    // Bump the deletion generation first: in-flight operations of this process can no longer write.
    noteDeletion(target, { kind: 'all' });
    if (layout !== undefined) {
      const ownedRecords = async () => (await storedLogicalKeys(store, 'study')).filter(isOwnedStudyKey);
      const mem = await storedLogicalKeys(store, 'learning-memory');
      const owned = await ownedRecords();
      await layout.purge(signal);
      const remaining = (await storedLogicalKeys(store, 'learning-memory')).length + (await ownedRecords()).length;
      return { learningMemoryKeys: mem.length, studyKeys: owned.length, remaining };
    }
    const mem = await store.keys('learning-memory');
    for (const k of mem) { signal?.throwIfAborted(); await store.delete('learning-memory', k); }
    const owned = (await store.keys('study')).filter(ownedStudyStoreKey);
    for (const k of owned) { signal?.throwIfAborted(); await store.delete('study', k); }
    const remaining = (await store.keys('learning-memory')).length + (await store.keys('study')).filter(ownedStudyStoreKey).length;
    return { learningMemoryKeys: mem.length, studyKeys: owned.length, remaining };
  });
}

/** An owned 'study' key of either layout: plain keys by prefix, revision slots by their decoded key. */
function ownedStudyStoreKey(key: string): boolean {
  if (STUDY_KEY_PREFIXES.some((p) => key.startsWith(p))) return true;
  const slot = parseRevisionKey(key);
  const logical = slot === null ? null : decodeStoreKey(slot.base);
  return logical !== null && isOwnedStudyKey(logical);
}

// ---------------------------------------------------------------- Agent 2

export interface SolverChoice { readonly solver: SubjectSolver | null; readonly score: number; readonly warnings: readonly string[] }

/**
 * Picks the solver with the highest canHandle score at or above `minScore`. A canHandle that
 * throws or returns a value outside 0..1 counts as 0 (and is reported). Ties prefer the solver
 * whose subject matches the request, then the earlier one: deterministic.
 */
export function selectSolver(solvers: readonly SubjectSolver[], request: AnswerRequest, minScore = 0.5): SolverChoice {
  if (!Array.isArray(solvers)) throw invalid('solvers');
  if (solvers.length > INTEGRATION_LIMITS.solvers) throw tooMany('solvers', INTEGRATION_LIMITS.solvers);
  if (typeof minScore !== 'number' || !(minScore >= 0 && minScore <= 1)) throw invalid('minScore');
  const warnings: string[] = [];
  let best: { s: SubjectSolver; score: number; match: boolean } | null = null;
  solvers.forEach((s, i) => {
    let score = 0;
    try {
      const v = s.canHandle(request);
      if (typeof v === 'number' && v >= 0 && v <= 1) score = v; else warnings.push(`solver ${i} returned an invalid score; ignored`);
    } catch { warnings.push(`solver ${i} failed in canHandle; ignored`); }
    const match = s.subject === request.subject;
    if (score >= minScore && (best === null || score > best.score || (score === best.score && match && !best.match))) best = { s, score, match };
  });
  const chosen = best as { s: SubjectSolver; score: number } | null;
  return { solver: chosen?.s ?? null, score: chosen?.score ?? 0, warnings };
}

/**
 * Contract StudyMode → tutoring mode. The proposed 'step-by-step' extension is accepted when a
 * caller passes it as a string; anything unknown falls back to 'adaptive' (the safe default,
 * which never reveals answers up front).
 */
export function tutoringModeFor(mode: StudyMode | string): TutoringMode {
  return isTutoringMode(mode) ? mode : 'adaptive';
}

/** Keeps only recognition results that pass the shared strict validator (bounded). */
export function notesFromRecognition(results: readonly unknown[]): { readonly notes: readonly RecognitionResult[]; readonly rejected: number } {
  if (!Array.isArray(results)) throw invalid('recognition');
  if (results.length > INTEGRATION_LIMITS.recognitionResults) throw tooMany('recognition', INTEGRATION_LIMITS.recognitionResults);
  const notes = results.filter(isRecognitionResult);
  return { notes, rejected: results.length - notes.length };
}

// ---------------------------------------------------------------- Agent 3

const SOURCES: readonly string[] = ['engine', 'course-material', 'general-knowledge'];

/**
 * Strict SolverResult validation. Anything malformed → null (the tutor then proceeds without a
 * solver, which never reveals more). Unknown explicit roles stay as they are: roleOf treats them
 * as 'final-answer' (fail closed). Plots are dropped (the composer renders them, not the tutor).
 */
export function validateSolverResult(v: unknown): { readonly result: SolverResult | null; readonly problems: readonly string[] } {
  const problems: string[] = [];
  if (typeof v !== 'object' || v === null) return { result: null, problems: ['not an object'] };
  const r = v as Record<string, unknown>;
  if (typeof r.verified !== 'boolean') problems.push('verified must be a boolean');
  if (!Array.isArray(r.warnings) || r.warnings.length > INTEGRATION_LIMITS.warnings || !r.warnings.every((w) => typeof w === 'string' && w.length <= INTEGRATION_LIMITS.warningChars)) problems.push('warnings invalid');
  if (!Array.isArray(r.sections) || r.sections.length > INTEGRATION_LIMITS.sections) problems.push('sections invalid');
  const sections: AnswerSection[] = [];
  if (Array.isArray(r.sections)) r.sections.forEach((s: unknown, i: number) => {
    const x = (s ?? {}) as Record<string, unknown>;
    const ok = typeof x.heading === 'string' && x.heading.length <= 200 && typeof x.text === 'string' && x.text.length <= INTEGRATION_LIMITS.sectionChars &&
      SOURCES.includes(x.source as string) &&
      (x.latex === undefined || (Array.isArray(x.latex) && x.latex.length <= INTEGRATION_LIMITS.latex && x.latex.every((l) => typeof l === 'string' && l.length <= 2_000)));
    if (!ok) { problems.push(`section ${i} invalid`); return; }
    sections.push({ heading: x.heading as string, text: x.text as string, source: x.source as AnswerSection['source'], ...(x.latex === undefined ? {} : { latex: [...x.latex as string[]] }), ...(x.role === undefined ? {} : { role: x.role }) } as AnswerSection);
  });
  if (problems.length > 0) return { result: null, problems };
  return { result: { verified: r.verified as boolean, warnings: [...r.warnings as string[]], sections }, problems };
}

/** Calls a solver with the caller's signal and validates what comes back. Errors → null + warning. */
export async function solveSafely(solver: SubjectSolver, request: AnswerRequest, signal: AbortSignal): Promise<{ readonly result: SolverResult | null; readonly warnings: readonly string[] }> {
  signal.throwIfAborted();
  let raw: unknown;
  try { raw = await solver.solve(request, signal); } catch (e) {
    if (signal.aborted) throw e; // cancellation propagates
    return { result: null, warnings: ['The solver failed; continuing without it.'] };
  }
  const { result, problems } = validateSolverResult(raw);
  if (result === null) return { result: null, warnings: [`The solver result was rejected (${problems.slice(0, 3).join('; ')}).`] };
  return { result, warnings: result.verified ? [] : ['The solver could not verify its result.'] };
}

/**
 * Explicit roles for every section (proposed `AnswerSection.role`). Reports which sections got
 * their role from the heading convention (heuristic) so Agent 3 can see what the field would fix.
 */
export function withExplicitRoles(result: SolverResult): { readonly sections: readonly RoledSection[]; readonly heuristic: readonly number[] } {
  const heuristic: number[] = [];
  const sections = result.sections.map((s, i) => {
    const explicit = (s as { role?: unknown }).role;
    if (explicit === undefined) heuristic.push(i);
    return { ...s, role: roleOf(s) } as RoledSection;
  });
  return { sections, heuristic };
}

/** True when a role string is one of the proposed values. */
export function isSectionRole(v: unknown): v is SectionRole {
  return SECTION_ROLES.includes(v as SectionRole);
}

/**
 * A CalculationChecker built from an injected evaluator (Agent 3's expression engine, mocked in
 * tests). The evaluator returns a number or null; errors, aborts, non-finite values and a unit
 * mismatch all give 'unknown' (review-required), never 'correct'. Agent 4 does not evaluate
 * expressions itself, so this does not duplicate Agent 3's solvers.
 */
export function checkerFromEvaluator(evaluate: (expression: string, signal: AbortSignal) => Promise<number | null>, relTolerance = 0.01): CalculationChecker {
  if (typeof evaluate !== 'function') throw invalid('evaluate');
  if (!(relTolerance > 0 && relTolerance <= 0.1)) throw invalid('relTolerance');
  return {
    async check(expected, response, unit, signal) {
      if (signal.aborted || typeof response !== 'string' || response.trim().length === 0 || response.length > INTEGRATION_LIMITS.expressionChars || !Number.isFinite(expected)) return 'unknown';
      let expr = response.trim();
      if (unit !== undefined) {
        if (!expr.endsWith(unit)) return 'unknown';
        expr = expr.slice(0, expr.length - unit.length).trim();
      }
      let value: number | null;
      try { value = await evaluate(expr, signal); } catch { return 'unknown'; }
      if (signal.aborted || typeof value !== 'number' || !Number.isFinite(value)) return 'unknown';
      const scale = Math.max(Math.abs(expected), 1e-12);
      return Math.abs(value - expected) / scale <= relTolerance ? 'correct' : 'incorrect';
    },
  };
}

/** Proposed Agent 3 error codes → learning-memory mistake categories. Unknown codes → 'unknown'. */
export const MISTAKE_CODE_MAP: Readonly<Record<string, MistakeKind>> = {
  'sign-error': 'calculation', 'arithmetic': 'calculation', 'rounding': 'calculation',
  'unit-error': 'notation', 'notation': 'notation', 'significant-figures': 'notation',
  'wrong-method': 'procedural', 'missing-step': 'procedural', 'order-of-operations': 'procedural',
  'misconception': 'conceptual', 'wrong-concept': 'conceptual', 'wrong-formula': 'conceptual',
};

export function mistakeKindFrom(code: unknown): MistakeKind {
  return typeof code === 'string' && Object.hasOwn(MISTAKE_CODE_MAP, code) ? MISTAKE_CODE_MAP[code]! : 'unknown';
}
