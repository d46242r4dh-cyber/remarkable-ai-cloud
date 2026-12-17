// Agent 3: the common solve pipeline for all three subject solvers: validate the request,
// fail closed on uncertain recognition, run the engine under a cancellable budget, map
// every error to a safe result, and render for the requested study mode.
import type { AnswerRequest, SolverResult, Subject } from '../../../contracts/index.ts';
import { Budget, LimitError, ScienceDomainError, TIME_LIMIT_MESSAGE, timeLimitOf, UnsupportedError } from './limits.ts';
import { extractQuestion, MIN_CONFIDENCE } from './request.ts';
import type { ExtractedQuestion } from './request.ts';
import { unsupportedResult } from './result.ts';
import type { ScientificResult } from './result.ts';
import { renderResult } from './render.ts';
import { evidenceOf } from './evidence.ts';

export type Engine = (q: ExtractedQuestion, budget: Budget) => ScientificResult;

/** Caller settings fixed when a solver is created (no shared-contract change). */
export interface SolverOptions {
  /**
   * Agent 7 F-1: the time one solve may take, measured from the solve() call (ms). The engines
   * are synchronous, so a timer-based AbortSignal cannot stop them; this limit is read from the
   * clock inside the run. Past it, the result is an honest "Not supported" (time limit), never a
   * partial answer. Capped at LIMITS.maxMillis; a malformed value throws a TypeError at creation.
   */
  readonly timeLimitMs?: number;
}

/** Validated solver options: throws a TypeError for a malformed value. */
export function solverOptions(o: SolverOptions | undefined): { readonly timeLimitMs: number | undefined } {
  if (o !== undefined && (typeof o !== 'object' || o === null)) throw new TypeError('Solver options must be an object.');
  return Object.freeze({ timeLimitMs: timeLimitOf(o?.timeLimitMs) });
}

const MODES = new Set(['adaptive', 'instant', 'full-explanation', 'tutor', 'hint', 'check-my-work', 'exam-preparation']);
const DETAILS = new Set(['adaptive', 'concise', 'detailed']);

/** How a request asks for its answer to be rendered; malformed values fall back to the defaults. */
function renderOptions(request: AnswerRequest) {
  return {
    mode: MODES.has(request?.mode) ? request.mode : 'adaptive',
    detail: DETAILS.has(request?.detail) ? request.detail : 'adaptive',
    hintsFirst: request?.hintsFirst !== false,
  } as const;
}

/** Why a calculation produced no answer outside the engine's own run (isolation.ts). */
export type Refusal = 'time-limit' | 'memory-limit' | 'internal';
const REFUSALS: Record<Refusal, readonly [reason: string, task: string]> = {
  'time-limit': [`${TIME_LIMIT_MESSAGE} (safety limit)`, 'limit'],
  'memory-limit': ['The calculation needed more memory than allowed, so no answer was produced. (safety limit)', 'limit'],
  internal: ['The question could not be processed safely, so no answer was produced.', 'internal'],
};

/**
 * An honest refusal, rendered exactly as runSolver renders the same refusal from the engine (same
 * wording, evidence and study-mode layout). Never verified. Used when a thread that runs the engine
 * is ended, crashes or cannot be used (isolation.ts).
 */
export function refusalResult(subject: Subject, request: AnswerRequest, why: Refusal): SolverResult {
  let warnings: readonly string[] = [];
  try { warnings = extractQuestion(request).warnings; } catch { /* the refusal stands without warnings */ }
  const [reason, task] = REFUSALS[why];
  const base = unsupportedResult(subject, 'unsupported', reason, task);
  return renderResult(Object.freeze({ ...base, evidence: evidenceOf(base) }), renderOptions(request), warnings);
}

/**
 * P4: said in check-my-work when lines were written under the question but none was judged as working
 * or as a final answer. Before, "Solve 2x + 3 = 11" then "x = four" (or a trig answer with an interval of
 * its own, or "F = six newtons") gave the question's hints exactly as if nothing were written under it,
 * so a student could not tell that their line was never read. It says only what is true whatever the
 * lines were (a given value such as "x = 4" under "Evaluate 2x + 3" is read, but not as working), and it
 * names no value, so it cannot give the answer away.
 */
const UNCHECKED_WORK = 'Nothing written under the question was checked: no line there was read as a step or as a final answer. Write each step, and your final answer, on a line of its own, and write ANSWER again.';

export async function runSolver(subject: Subject, request: AnswerRequest, signal: AbortSignal, engine: Engine, timeLimitMs?: number): Promise<{ result: ScientificResult; rendered: SolverResult }> {
  const deadline = timeLimitMs === undefined ? undefined : performance.now() + timeLimitMs;
  signal.throwIfAborted();
  // S6-F12: the engine itself is synchronous, so yield once to the event loop before it starts.
  // An abort issued after solve() was called (by the caller, or by a timer that has already fired)
  // is then observed here instead of being ignored until the run completes.
  await new Promise<void>((resolve) => setImmediate(resolve));
  signal.throwIfAborted();
  const options = renderOptions(request);
  let warnings: readonly string[] = [];
  let result: ScientificResult;
  let linesRead = 0;
  try {
    const q = extractQuestion(request);
    warnings = q.warnings;
    linesRead = q.lines.length;
    if (q.minConfidence < MIN_CONFIDENCE) {
      result = unsupportedResult(subject, 'ambiguous', 'The handwriting was recognized with too little confidence to answer reliably. Please rewrite the question more clearly and write ANSWER again.', 'recognition');
    } else {
      result = engine(q, new Budget(undefined, signal, deadline));
    }
  } catch (e) {
    if (signal.aborted) throw signal.reason;
    if (e instanceof ScienceDomainError) result = unsupportedResult(subject, 'undefined', e.message, 'domain');
    else if (e instanceof UnsupportedError) result = unsupportedResult(subject, e.kind, e.message, 'parse');
    else if (e instanceof LimitError) result = unsupportedResult(subject, 'unsupported', `${e.message} (safety limit)`, 'limit');
    else result = unsupportedResult(subject, 'unsupported', 'The question could not be processed safely, so no answer was produced.', 'internal');
  }
  signal.throwIfAborted();
  if (options.mode === 'check-my-work' && result.status === 'solved' && result.work === undefined && linesRead >= 2) {
    result = { ...result, notices: [...result.notices, UNCHECKED_WORK] };
  }
  result = Object.freeze({ ...result, evidence: evidenceOf(result) });
  return { result, rendered: renderResult(result, options, warnings) };
}
