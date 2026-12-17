// Agent 3 (Agent 7 F-1): isolated solving with genuine mid-calculation cancellation.
//
// The engines are synchronous, so in-process an abort is not seen until the calculation reaches its
// time limit (2 s at most). Here each calculation runs in a separate thread that the supervisor can
// end at once: on abort, at the hard time limit, on a crash or on a malformed reply. The SubjectSolver
// contract is unchanged, and createScienceSolvers() (in-process) stays as it is.
//
// The engines never start threads themselves (agent-area capability rules: no Node built-ins here).
// The host passes `spawn`, which starts one thread whose entry calls threadMain(parentPort);
// tests/integration/subjects/solverThread.ts is that entry. A Node worker thread is a ThreadHandle.
//
// Guarantees (tests/integration/subjects/isolation.test.ts):
// - The same answers as in-process solving: the same engines render the same result in the thread.
// - An abort settles the call at once with the signal's reason (AbortError, as in-process) and ends
//   the thread, so no work continues.
// - Every call settles within timeLimitMs + HARD_GRACE_MS, waiting and thread start-up included.
//   The engine inside stops itself ENGINE_MARGIN_MS before the limit, so a thread is ended only when
//   it overruns; a thread still starting is kept, and serves the next call.
// - Anything but a well-formed answer from the thread (a crash, the memory limit, a malformed or
//   forged reply, a thread that cannot start or a request that cannot be sent) is an honest refusal
//   rendered like the engine's own, never verified.
import type { AnswerRequest, AnswerSection, SolverResult, Subject, SubjectSolver } from '../../../contracts/index.ts';
import { createScienceSolvers } from './registry.ts';
import { LIMITS, timeLimitOf } from './limits.ts';
import { refusalResult } from './run.ts';
import type { Refusal } from './run.ts';

/** The part of a thread the supervisor uses. */
export interface ThreadHandle {
  postMessage(message: unknown): void;
  on(event: 'message' | 'error' | 'exit', listener: (value: never) => void): unknown;
  terminate(): Promise<unknown>;
}

/** The thread's side of the channel (parentPort inside the thread). */
export interface ThreadPort {
  postMessage(message: unknown): void;
  on(event: 'message', listener: (value: never) => void): unknown;
}

export interface IsolationOptions {
  /** Starts one thread running threadMain. Called on demand; may throw (refused honestly). */
  readonly spawn: () => ThreadHandle;
  /** Bound for a whole call, from solve() to its answer (ms). Default and maximum LIMITS.maxMillis. */
  readonly timeLimitMs?: number;
  /** Threads kept at most (1 to 4, default 1). Calls beyond that wait their turn. */
  readonly maxThreads?: number;
  /** An idle thread is ended after this long (ms, default 30 000); 0 ends it as soon as it is idle. */
  readonly idleMs?: number;
  /**
   * Thread starts one call may try before it is refused (1 to 3, default 3; 1 on the laptop). A start
   * that fails for lack of memory (ERR_WORKER_OUT_OF_MEMORY, ERR_WORKER_INIT_FAILED) is never tried
   * again (Agent 6 OD-T1-R); later starts are the root's to allow, through `spawn`.
   */
  readonly startAttempts?: number;
}

export interface IsolationStats {
  /** Threads that have not exited yet, and how many are calculating. Calls waiting for a thread. */
  readonly live: number;
  readonly busy: number;
  readonly queued: number;
  /** Threads started; calls answered by a thread; calls cancelled; threads ended at the time limit. */
  readonly started: number;
  readonly answered: number;
  readonly cancelled: number;
  readonly timedOut: number;
  /** Calls refused because a thread crashed, answered wrongly, could not start or could not be sent the request. */
  readonly failed: number;
  /** Threads ended after idleMs without work. */
  readonly idleClosed: number;
  /** Milliseconds from spawn to ready for the most recent thread, or null before the first. */
  readonly lastStartupMs: number | null;
}

export interface IsolatedSolvers {
  /** Mathematics, physics and biology, with the in-process canHandle scores. */
  readonly solvers: readonly SubjectSolver[];
  /** Start a thread ahead of the first question: true once one is ready, false if none could start. */
  warm(): Promise<boolean>;
  stats(): IsolationStats;
  /** End every thread; running and waiting calls end as cancelled. Later calls start new threads. */
  close(): Promise<void>;
}

/**
 * The resourceLimits the host passes when it starts a solver thread (CONTRACT_PROPOSALS.md §10): Agent 6's
 * OD-T1 condition 3, as Agent 5's decision register records it. The young generation is set so that the
 * heap limit is the same on every Node version; 4 MB is Node's default stack. Measured with Agent 7's
 * hostile inputs: at most 22 MB of heap used (tests/integration/subjects/isolationLimits.test.ts).
 */
export const SOLVER_THREAD_LIMITS = Object.freeze({ maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 48, stackSizeMb: 4 });

/** The engine inside the thread stops this long before the call's deadline, so the thread is kept. */
export const ENGINE_MARGIN_MS = 50;
/** A thread still calculating this long after the deadline is ended. */
export const HARD_GRACE_MS = 50;
const START_ATTEMPTS = 3;
const MAX_THREADS = 4;
const DEFAULT_IDLE_MS = 30_000;

// ---- Protocol (supervisor <-> thread). Plain data only: structured clone, no functions. ----

interface SolveMessage { readonly t: 'solve'; readonly id: number; readonly subject: Subject; readonly request: AnswerRequest; readonly deadline: number }
type ThreadReply =
  | { readonly t: 'ready' }
  | { readonly t: 'result'; readonly id: number; readonly result: SolverResult }
  | { readonly t: 'error'; readonly id: number; readonly message: string };

const SUBJECTS: ReadonlySet<string> = new Set(['mathematics', 'physics', 'biology']);
const NEVER_ABORTED = new AbortController().signal;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/**
 * The thread side: answers each solve message with the in-process engines, under the call's deadline
 * (Date.now() milliseconds, shared by all threads of the process). Posts 'ready' once loaded.
 */
export function threadMain(port: ThreadPort): void {
  port.on('message', (message: never) => {
    void threadAnswer(message as unknown).then((reply) => port.postMessage(reply));
  });
  port.postMessage({ t: 'ready' } satisfies ThreadReply);
}

async function threadAnswer(m: unknown): Promise<ThreadReply> {
  if (!isRecord(m) || m.t !== 'solve' || typeof m.id !== 'number' || typeof m.subject !== 'string' || !SUBJECTS.has(m.subject) || typeof m.deadline !== 'number') {
    return { t: 'error', id: isRecord(m) && typeof m.id === 'number' ? m.id : -1, message: 'malformed solve message' };
  }
  const job = m as unknown as SolveMessage;
  const left = job.deadline - Date.now() - ENGINE_MARGIN_MS;
  if (!(left >= 1)) return { t: 'result', id: job.id, result: refusalResult(job.subject, job.request, 'time-limit') };
  const solver = createScienceSolvers({ timeLimitMs: left }).find((s) => s.subject === job.subject)!;
  try {
    return { t: 'result', id: job.id, result: await solver.solve(job.request, NEVER_ABORTED) };
  } catch {
    // A fixed message: error text can quote the question, and none crosses the thread boundary
    // (Agent 6 S9-WK1). The supervisor refuses the call as 'internal' whatever the message says.
    return { t: 'error', id: job.id, message: 'solve failed' };
  }
}

// ---- Validation of a thread's answer: never trusted unchecked, never verified by default. ----

const SOURCES: ReadonlySet<string> = new Set(['engine', 'course-material', 'general-knowledge']);
const MAX_SECTIONS = 64;
const MAX_TEXT = 2 * LIMITS.maxSectionChars;

function validPlots(plots: unknown): boolean {
  if (!Array.isArray(plots) || plots.length > 16) return false;
  return plots.every((p) => isRecord(p) && typeof p.title === 'string' && Array.isArray(p.series) && p.series.length <= 2 * LIMITS.maxGraphSeries
    && p.series.every((s) => isRecord(s) && typeof s.label === 'string' && Array.isArray(s.points) && s.points.length <= 2 * LIMITS.maxGraphPoints
      && s.points.every((pt) => Array.isArray(pt) && pt.length === 2 && typeof pt[0] === 'number' && typeof pt[1] === 'number')));
}

function validSection(s: unknown): AnswerSection | null {
  if (!isRecord(s) || typeof s.heading !== 'string' || s.heading.length > 300 || typeof s.text !== 'string' || s.text.length > MAX_TEXT) return null;
  if (typeof s.source !== 'string' || !SOURCES.has(s.source)) return null;
  if (s.latex !== undefined && !(Array.isArray(s.latex) && s.latex.length <= MAX_SECTIONS && s.latex.every((l) => typeof l === 'string' && l.length <= MAX_TEXT))) return null;
  if (s.plots !== undefined && !validPlots(s.plots)) return null;
  return Object.freeze({ ...s }) as unknown as AnswerSection;
}

/** A frozen copy of a well-formed SolverResult, or null. A verified result must have an engine section. */
export function validSolverResult(x: unknown): SolverResult | null {
  if (!isRecord(x) || typeof x.verified !== 'boolean' || !Array.isArray(x.sections) || !Array.isArray(x.warnings)) return null;
  if (x.sections.length > MAX_SECTIONS || x.warnings.length > MAX_SECTIONS || !x.warnings.every((w) => typeof w === 'string' && w.length <= MAX_TEXT)) return null;
  const sections: AnswerSection[] = [];
  for (const s of x.sections) {
    const v = validSection(s);
    if (v === null) return null;
    sections.push(v);
  }
  if (x.verified && !sections.some((s) => s.source === 'engine')) return null;
  return Object.freeze({ ...x, sections: Object.freeze(sections), warnings: Object.freeze([...(x.warnings as string[])]) }) as SolverResult;
}

// ---- Supervisor ----

interface Job {
  readonly id: number;
  readonly subject: Subject;
  readonly request: AnswerRequest;
  readonly deadline: number;
  readonly signal: AbortSignal;
  readonly resolve: (r: SolverResult) => void;
  readonly reject: (e: unknown) => void;
  readonly onAbort: () => void;
  timer: ReturnType<typeof setTimeout> | undefined;
  thread: Thread | undefined;
  done: boolean;
}

interface Thread {
  readonly handle: ThreadHandle;
  readonly startedAt: number;
  state: 'starting' | 'idle' | 'busy' | 'ended';
  job: Job | undefined;
  idleTimer: ReturnType<typeof setTimeout> | undefined;
  readonly ready: Promise<boolean>;
  markReady: (ok: boolean) => void;
}

function isolationOptions(o: IsolationOptions): { spawn: () => ThreadHandle; timeLimitMs: number; maxThreads: number; idleMs: number; startAttempts: number } {
  if (!isRecord(o) || typeof o.spawn !== 'function') throw new TypeError('Isolation options need a spawn function.');
  const maxThreads = o.maxThreads ?? 1;
  if (!Number.isInteger(maxThreads) || maxThreads < 1 || maxThreads > MAX_THREADS) throw new TypeError(`maxThreads must be an integer from 1 to ${MAX_THREADS}.`);
  const idleMs = o.idleMs ?? DEFAULT_IDLE_MS;
  if (typeof idleMs !== 'number' || !Number.isFinite(idleMs) || idleMs < 0) throw new TypeError('idleMs must be a finite number of milliseconds, 0 or more.');
  const startAttempts = o.startAttempts ?? START_ATTEMPTS;
  if (!Number.isInteger(startAttempts) || startAttempts < 1 || startAttempts > START_ATTEMPTS) throw new TypeError(`startAttempts must be an integer from 1 to ${START_ATTEMPTS}.`);
  return { spawn: o.spawn, timeLimitMs: timeLimitOf(o.timeLimitMs) ?? LIMITS.maxMillis, maxThreads, idleMs, startAttempts };
}

/** Node's codes for a thread that could not start for lack of memory: never retried (OD-T1-R). */
const RESOURCE_START_FAILURES = new Set(['ERR_WORKER_OUT_OF_MEMORY', 'ERR_WORKER_INIT_FAILED']);

const closedError = () => new DOMException('The solver was closed.', 'AbortError');

/**
 * Solvers with the SubjectSolver contract whose calculations run in threads made by `spawn`.
 * In-process canHandle (cheap and bounded); solve() in a thread, ended on abort or overrun.
 */
export function createIsolatedSolvers(options: IsolationOptions): IsolatedSolvers {
  const o = isolationOptions(options);
  const inProcess = createScienceSolvers();
  const threads = new Set<Thread>();
  const queue: Job[] = [];
  const exits = new Set<Promise<unknown>>();
  const counts = { started: 0, answered: 0, cancelled: 0, timedOut: 0, failed: 0, idleClosed: 0 };
  let lastStartupMs: number | null = null;
  let nextId = 1;
  let startFailures = 0;
  let pumping = false;
  let again = false;

  function settle(job: Job, outcome: { readonly result: SolverResult } | { readonly error: unknown }): void {
    if (job.done) return;
    job.done = true;
    clearTimeout(job.timer);
    job.signal.removeEventListener('abort', job.onAbort);
    const i = queue.indexOf(job);
    if (i >= 0) queue.splice(i, 1);
    if ('result' in outcome) job.resolve(outcome.result);
    else job.reject(outcome.error);
  }

  const refuse = (job: Job, why: Refusal): void => settle(job, { result: refusalResult(job.subject, job.request, why) });

  /** End a thread (terminate); it stays counted as live until it has exited. */
  function end(thread: Thread): void {
    if (thread.state === 'ended') return;
    thread.state = 'ended';
    clearTimeout(thread.idleTimer);
    thread.markReady(false);
    let exit: Promise<unknown>;
    try { exit = Promise.resolve(thread.handle.terminate()); } catch { exit = Promise.resolve(); }
    const tracked = exit.then(() => threads.delete(thread), () => threads.delete(thread));
    exits.add(tracked);
    void tracked.then(() => exits.delete(tracked));
  }

  function spawnThread(): boolean {
    let handle: ThreadHandle;
    try { handle = o.spawn(); } catch { return false; }
    if (handle === null || typeof handle !== 'object' || typeof handle.postMessage !== 'function' || typeof handle.on !== 'function' || typeof handle.terminate !== 'function') return false;
    let markReady: (ok: boolean) => void = () => {};
    const ready = new Promise<boolean>((r) => { markReady = r; });
    const thread: Thread = { handle, startedAt: performance.now(), state: 'starting', job: undefined, idleTimer: undefined, ready, markReady };
    counts.started++;
    threads.add(thread);
    handle.on('message', (m: never) => onMessage(thread, m));
    handle.on('error', (e: never) => onFailure(thread, e));
    handle.on('exit', () => onExit(thread));
    return true;
  }

  function onMessage(thread: Thread, m: unknown): void {
    if (thread.state === 'ended' || !isRecord(m)) return;
    if (m.t === 'ready') {
      if (thread.state !== 'starting') return;
      thread.state = 'idle';
      startFailures = 0;
      lastStartupMs = performance.now() - thread.startedAt;
      thread.markReady(true);
      pump();
      return;
    }
    const job = thread.job;
    if (job === undefined || m.id !== job.id || (m.t !== 'result' && m.t !== 'error')) return; // stale or unexpected
    thread.job = undefined;
    const result = m.t === 'result' ? validSolverResult(m.result) : null;
    if (result === null) {
      counts.failed++;
      refuse(job, 'internal');
      end(thread);
    } else {
      counts.answered++;
      thread.state = 'idle';
      settle(job, { result });
    }
    pump();
  }

  /** A thread error: an uncaught exception or the memory limit. Node ends the thread after it. */
  function onFailure(thread: Thread, e: unknown): void {
    if (thread.state === 'ended') return;
    const job = thread.job;
    const starting = thread.state === 'starting';
    thread.job = undefined;
    end(thread);
    if (job !== undefined) {
      counts.failed++;
      refuse(job, isRecord(e) && e.code === 'ERR_WORKER_OUT_OF_MEMORY' ? 'memory-limit' : 'internal');
    }
    // A start that failed for lack of memory ends the attempts at once: the waiting calls are refused.
    if (starting) startFailures = isRecord(e) && typeof e.code === 'string' && RESOURCE_START_FAILURES.has(e.code) ? o.startAttempts : startFailures + 1;
    pump();
  }

  function onExit(thread: Thread): void {
    threads.delete(thread);
    if (thread.state === 'ended') return;
    onFailure(thread, undefined); // an exit nobody asked for
  }

  function dispatch(thread: Thread, job: Job): void {
    clearTimeout(thread.idleTimer);
    thread.idleTimer = undefined;
    thread.state = 'busy';
    thread.job = job;
    job.thread = thread;
    try {
      thread.handle.postMessage({ t: 'solve', id: job.id, subject: job.subject, request: job.request, deadline: job.deadline } satisfies SolveMessage);
    } catch {
      // The request could not be sent (for example, it cannot be cloned). The thread is unharmed.
      thread.job = undefined;
      job.thread = undefined;
      thread.state = 'idle';
      counts.failed++;
      refuse(job, 'internal');
    }
  }

  function armIdle(thread: Thread): void {
    if (o.idleMs === 0) { counts.idleClosed++; end(thread); return; }
    thread.idleTimer = setTimeout(() => {
      if (thread.state !== 'idle') return;
      counts.idleClosed++;
      end(thread);
    }, o.idleMs);
  }

  function pumpOnce(): void {
    for (const thread of threads) {
      if (queue.length === 0) break;
      if (thread.state === 'idle') dispatch(thread, queue.shift()!);
    }
    let starting = 0;
    let active = 0;
    for (const t of threads) {
      if (t.state === 'starting') starting++;
      if (t.state !== 'ended') active++;
    }
    while (queue.length > starting && active < o.maxThreads) {
      if (startFailures >= o.startAttempts) {
        startFailures = 0;
        for (const job of [...queue]) { counts.failed++; refuse(job, 'internal'); }
        break;
      }
      if (spawnThread()) { starting++; active++; } else startFailures++;
    }
    for (const t of threads) if (t.state === 'idle' && t.idleTimer === undefined && queue.length === 0) armIdle(t);
  }

  /** Give waiting calls to ready threads, start threads they need, and arm idle timers. Re-entrant safe. */
  function pump(): void {
    if (pumping) { again = true; return; }
    pumping = true;
    try {
      do { again = false; pumpOnce(); } while (again);
    } finally {
      pumping = false;
    }
  }

  function onDeadline(job: Job): void {
    if (job.done) return;
    const thread = job.thread;
    if (thread !== undefined && thread.job === job) {
      thread.job = undefined;
      counts.timedOut++;
      end(thread);
    }
    refuse(job, 'time-limit');
    pump();
  }

  function onAbort(job: Job): void {
    if (job.done) return;
    const thread = job.thread;
    if (thread !== undefined && thread.job === job) {
      thread.job = undefined;
      end(thread);
    }
    counts.cancelled++;
    settle(job, { error: job.signal.reason });
    pump();
  }

  function isolatedSolver(subject: Subject): SubjectSolver {
    const direct = inProcess.find((s) => s.subject === subject)!;
    return Object.freeze({
      subject,
      canHandle: (request: AnswerRequest): number => direct.canHandle(request),
      solve: (request: AnswerRequest, signal: AbortSignal): Promise<SolverResult> => new Promise<SolverResult>((resolve, reject) => {
        signal.throwIfAborted();
        const job: Job = {
          id: nextId++, subject, request, deadline: Date.now() + o.timeLimitMs, signal, resolve, reject,
          onAbort: () => onAbort(job), timer: undefined, thread: undefined, done: false,
        };
        job.timer = setTimeout(() => onDeadline(job), o.timeLimitMs + HARD_GRACE_MS);
        signal.addEventListener('abort', job.onAbort, { once: true });
        queue.push(job);
        pump();
      }),
    });
  }

  async function warm(): Promise<boolean> {
    for (const t of threads) {
      if (t.state === 'idle' || t.state === 'busy') return true;
      if (t.state === 'starting') return t.ready;
    }
    let active = 0;
    for (const t of threads) if (t.state !== 'ended') active++;
    if (active >= o.maxThreads || !spawnThread()) return false;
    let newest: Thread | undefined;
    for (const t of threads) newest = t;
    return newest!.ready;
  }

  async function close(): Promise<void> {
    for (const job of [...queue]) settle(job, { error: closedError() });
    for (const thread of [...threads]) {
      const job = thread.job;
      thread.job = undefined;
      if (job !== undefined) settle(job, { error: closedError() });
      end(thread);
    }
    await Promise.all([...exits]);
  }

  function stats(): IsolationStats {
    let busy = 0;
    for (const t of threads) if (t.state === 'busy') busy++;
    return Object.freeze({ live: threads.size, busy, queued: queue.length, ...counts, lastStartupMs });
  }

  return Object.freeze({
    solvers: Object.freeze([isolatedSolver('mathematics'), isolatedSolver('physics'), isolatedSolver('biology')]),
    warm, stats, close,
  });
}
