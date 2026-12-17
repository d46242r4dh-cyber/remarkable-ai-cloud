// STATUS (production integration sprint): REFERENCE AND CROSS-CHECK ONLY. The production solver worker is Agent 3's
// createIsolatedSolvers (src/subjects/math/shared/isolation.ts, 9e1af94), verified independently by
// a3IsolationVerify.ts. Two production worker mechanisms must not exist. Note: resourceLimits below are ignored when
// the process runs with --max-old-space-size (see heapLimitProbe.ts).
//
// Agent 7 runtime: run one synchronous, CPU-bound job at a time in a worker thread, with
// cooperative cancellation first and termination as the backstop.
//
//   cooperative: the caller's abort, or the soft deadline, sets a shared flag (sharedAbort.ts); a job that
//                polls its signal (Agent 3's Budget.spend reads it on every spend) stops at the next poll.
//   hard:        if no answer arrives within `graceMs` after the flag, the worker is terminated. The next
//                job starts a fresh worker (startup cost is reported, never hidden).
// Rules: one job at a time (a second concurrent call is refused, not queued); no automatic retry;
// a terminated or failed job is reported as such, never as a partial answer.
// Independently testable with any handler module (see worker-entry.ts).
import { codedError } from './workerErrors.ts';
import { Worker } from 'node:worker_threads';
import { ABORT_CANCELLED, ABORT_DEADLINE, createAbortSlot, raise, type AbortCode } from './sharedAbort.ts';

export interface WorkerOptions {
  /** Module URL exporting createHandler(options). */
  readonly handler: string;
  readonly handlerOptions?: unknown;
  /** Worker heap cap (MB). Declared peak of the job = this + the worker's own baseline. */
  readonly maxOldGenerationSizeMb?: number;
  /** Time after the flag before terminate() (default 250 ms). */
  readonly graceMs?: number;
}

export type Outcome = 'result' | 'error' | 'cancelled' | 'deadline' | 'terminated';
export interface JobReport<T = unknown> {
  readonly outcome: Outcome;
  readonly value?: T;
  readonly error?: { name: string; message: string };
  /** Wall time from run() to settle. */
  readonly ms: number;
  /** Time from the abort flag to the job's answer (cooperative) or to the end of terminate() (hard). */
  readonly stopMs?: number;
  readonly terminated: boolean;
  /** Worker startup paid by this job (0 when the worker was already running). */
  readonly startupMs: number;
  readonly polls?: number;
}

export class CancellableWorker {
  readonly #o: Required<Omit<WorkerOptions, 'handlerOptions'>> & { handlerOptions: unknown };
  #w: Worker | null = null;
  #ready: Promise<number> | null = null;
  #busy = false;
  #seq = 0;
  readonly stats = { spawns: 0, terminations: 0, jobs: 0 };

  constructor(o: WorkerOptions) {
    // S9 (Agent 6): the handler is a fixed module chosen by the caller at construction, never by job input.
    if (!/^file:\/\//.test(o.handler)) throw new TypeError('handler must be a file: module URL');
    this.#o = { handler: o.handler, handlerOptions: o.handlerOptions ?? null, maxOldGenerationSizeMb: o.maxOldGenerationSizeMb ?? 256, graceMs: o.graceMs ?? 250 };
  }

  get running(): boolean { return this.#w !== null; }

  /** Starts the worker if needed; resolves with the startup time paid now (0 if already running). */
  async start(): Promise<number> {
    if (this.#ready !== null) { await this.#ready; return 0; }
    const t0 = performance.now();
    const w = new Worker(new URL('./worker-entry.ts', import.meta.url), {
      workerData: { handler: this.#o.handler, options: this.#o.handlerOptions },
      resourceLimits: { maxOldGenerationSizeMb: this.#o.maxOldGenerationSizeMb },
    });
    this.#w = w; this.stats.spawns++;
    this.#ready = new Promise<number>((resolve, reject) => {
      const onMsg = (m: { ready?: boolean }) => { if (m?.ready) { w.off('message', onMsg); w.off('error', onErr); resolve(performance.now() - t0); } };
      const onErr = (e: Error) => { w.off('message', onMsg); this.#drop(); reject(e); };
      w.on('message', onMsg); w.once('error', onErr);
    });
    return this.#ready;
  }

  #drop(): void { this.#w = null; this.#ready = null; }

  async #terminate(): Promise<number> {
    const w = this.#w; if (w === null) return 0;
    this.#drop();
    const t = performance.now();
    await w.terminate();
    this.stats.terminations++;
    return performance.now() - t;
  }

  /**
   * Runs one job. softLimitMs: the flag is raised with code DEADLINE at this time; signal: the caller's
   * cancellation (flag CANCELLED). Never retries.
   */
  async run<T = unknown>(payload: unknown, opts: { readonly signal?: AbortSignal; readonly softLimitMs?: number } = {}): Promise<JobReport<T>> {
    if (this.#busy) throw new Error('CancellableWorker: one job at a time');
    this.#busy = true;
    const t0 = performance.now();
    try {
      if (opts.signal?.aborted) return { outcome: 'cancelled', ms: 0, terminated: false, startupMs: 0 };
      let startupMs = 0;
      try { startupMs = await this.start(); } catch { return { outcome: 'error', error: codedError(null, 'WorkerStartError'), ms: performance.now() - t0, terminated: false, startupMs: performance.now() - t0 }; }
      const w = this.#w!;
      const id = ++this.#seq; this.stats.jobs++;
      const slot = createAbortSlot();
      let flaggedAt = 0, flag: AbortCode | 0 = 0;
      let hard: ReturnType<typeof setTimeout> | undefined, soft: ReturnType<typeof setTimeout> | undefined;
      return await new Promise<JobReport<T>>((resolve) => {
        let settled = false;
        const finish = (r: JobReport<T>) => {
          if (settled) return; settled = true;
          clearTimeout(hard); clearTimeout(soft);
          w.off('message', onMsg); w.off('error', onErr); w.off('exit', onExit);
          opts.signal?.removeEventListener('abort', onAbort);
          resolve(r);
        };
        const flagNow = (code: AbortCode) => {
          if (!raise(slot, code)) return;
          flag = code; flaggedAt = performance.now();
          hard = setTimeout(() => { w.off('exit', onExit); w.off('error', onErr); void this.#terminate().then((termMs) => finish({ outcome: 'terminated', ms: performance.now() - t0, stopMs: performance.now() - flaggedAt, terminated: true, startupMs, error: { name: code === ABORT_DEADLINE ? 'TimeoutError' : 'AbortError', message: `no answer ${this.#o.graceMs} ms after the stop flag; worker terminated in ${termMs.toFixed(1)} ms` } })); }, this.#o.graceMs);
        };
        const onAbort = () => flagNow(ABORT_CANCELLED);
        const onMsg = (m: { id: number; ok: boolean; value?: T; error?: { name: string; message: string }; polls?: number }) => {
          if (m?.id !== id) return;
          const stopMs = flag !== 0 ? performance.now() - flaggedAt : undefined;
          const outcome: Outcome = m.ok ? 'result' : flag === ABORT_CANCELLED ? 'cancelled' : flag === ABORT_DEADLINE ? 'deadline' : 'error';
          finish({ outcome, value: m.value, error: m.error, ms: performance.now() - t0, stopMs, terminated: false, startupMs, polls: m.polls });
        };
        const onErr = () => { this.#drop(); finish({ outcome: 'error', error: codedError(null, 'WorkerError'), ms: performance.now() - t0, terminated: true, startupMs }); };
        const onExit = () => { this.#drop(); finish({ outcome: 'error', error: codedError(null, 'WorkerExit'), ms: performance.now() - t0, terminated: true, startupMs }); };
        w.on('message', onMsg); w.once('error', onErr); w.once('exit', onExit);
        opts.signal?.addEventListener('abort', onAbort, { once: true });
        if (opts.softLimitMs !== undefined) soft = setTimeout(() => flagNow(ABORT_DEADLINE), Math.max(0, opts.softLimitMs - (performance.now() - t0)));
        w.postMessage({ id, payload, slot });
      });
    } finally { this.#busy = false; }
  }

  /** Terminates the worker (idle or not). Returns the terminate() time. */
  close(): Promise<number> { return this.#terminate(); }
}
