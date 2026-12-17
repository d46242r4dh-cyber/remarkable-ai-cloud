// Agent 7 production runtime integration: RESOURCE-GOVERNED PORTS. Each function wraps a port that Agent 1's
// composition root already passes to Agent 2's answer flow or delivery coordinator, and returns a port of the
// same shape (structural types; no import from another agent's area, no shared-contract change):
//
//   recognition   ReadingSource.read             -> stage 'recognition'  (latch 'recognizer'; recognizer process owned)
//   reasoning     SubjectSolver.solve            -> stage 'reasoning'    (Agent 3's isolated threads owned; closed after)
//   explanation   LlmProvider.complete           -> stage 'model'        (latch 'model'; the model owned; keep_alive 0;
//                                                                           unload confirmed before the next stage)
//   rendering     render(response) (synchronous) -> stageSync 'render'
//   delivery      DeliveryPort.uploadPdf         -> stage 'delivery'
//
// A refused stage throws ResourceRefusal; a stopped stage throws ResourceStop. Agent 2's code then does what it
// already does on any port failure: an unreadable page is a recognition failure (no baseline, no activation from
// it); a solver failure is "not engine-verified"; a model failure gives the engine-only document when the engine
// has sections (otherwise the request fails and is reported, never retried); a render failure is a failed
// delivery. This adapter never composes an answer and never decides what may be shown: study mode, hint
// withholding, uncertainty, lock and exam rules (D4/D5) stay entirely in Agent 2's flow.
import { chatBody, unloadBody, type ModelBackend } from './modelLifecycle.ts';
import { ResourceRefusal, type Governor, type OwnedResource } from './governor.ts';
import type { ReadingSource as Sample } from './memoryMonitor.ts';

// ---- structural shapes of the existing ports (Agent 2's contracts, read at a7070af / f6cd879) ----
export interface ReadingSourceLike<P, R> { readonly info: unknown; read(page: P, signal: AbortSignal): Promise<R> }
export interface SolverLike<Q, A> { readonly subject: string; canHandle(request: Q): number; solve(request: Q, signal: AbortSignal): Promise<A> }
export interface IsolatedSolversLike<Q, A> { readonly solvers: readonly SolverLike<Q, A>[]; close(): Promise<void>; stats(): { readonly live: number } }
export interface LlmMessageLike { readonly role: 'system' | 'user' | 'assistant'; readonly content: string }
export interface LlmProviderLike { readonly name: string; readonly local: boolean; complete(messages: readonly LlmMessageLike[], options: { readonly maxTokens: number; readonly temperature?: number }, signal: AbortSignal): Promise<string> }
export interface DeliveryPortLike<U, R> { uploadPdf(request: U, signal?: AbortSignal): Promise<R> }

const sleep = (ms: number) => new Promise<boolean>((r) => setTimeout(() => r(false), ms));

/** Declared peaks (MB above the bridge's own use). Estimates [E] until the Windows acceptance run (W-A4..W-A6). */
/** Declared stage peaks (MB). Recognition depends on the engine: the root passes RECOGNITION_PEAKS[engine]. */
export const DEFAULT_PEAKS = Object.freeze({ recognition: 250, reasoning: 256, render: 100, delivery: 50 });
/** Agent 8's declared recognition peaks (R8.7): Windows ink measured 182-187 MB; the others are unmeasured
 *  declarations and stay so until measured on the laptop. An engine not listed here must declare its own peak. */
/**
 * Solver thread limits for the root's spawn (Agent 5 V-A7-1, Agent 6 OD-T1 condition 3). The young generation is
 * set explicitly: by default a worker gets 48 MB on Node 22 and 192 MB on Node 24, so a 64 MB thread could reach
 * 256 MB of heap on Node 24 (the whole reasoning peak). With these limits the heap limit reads 64 + 48 MB on both
 * versions [M]. 64 + 48 + 4 stays within DEFAULT_PEAKS.reasoning per thread.
 */
export const SOLVER_RESOURCE_LIMITS = Object.freeze({ maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 48, stackSizeMb: 4 });
export const RECOGNITION_PEAKS = Object.freeze({ 'windows-ink': 250, myscript: 500, 'unimernet-t-int8': 450 });

// ---- recognition ----
export interface RecognizerProcess {
  /** Ends the recognizer process(es) started for this read; resolves when they have exited. */
  close(): Promise<void>;
  /** True when no process of this recognizer is alive. */
  closed(): boolean;
}
export function governRecognition<P, R>(inner: ReadingSourceLike<P, R>, gov: Governor, o: { peakMB?: number; process?: RecognizerProcess } = {}): ReadingSourceLike<P, R> {
  const peakMB = o.peakMB ?? DEFAULT_PEAKS.recognition;
  return Object.freeze({
    info: inner.info,
    read: (page: P, signal: AbortSignal) => gov.stage('recognition', { peakMB, latch: 'recognizer', signal }, async ({ signal: s, own }) => {
      if (o.process !== undefined) {
        const p = o.process;
        own({ name: 'recognizer-process', kind: 'process', release: async () => { await p.close(); return p.closed(); } });
      }
      return inner.read(page, s);
    }),
  });
}

// ---- reasoning (Agent 3's isolated solvers) ----
/**
 * Every solve runs as one stage that OWNS Agent 3's threads: they are closed after the answer, whatever the
 * outcome, so nothing stays resident for the model stage (an idle thread keeps ~23 MB for 30 s by default).
 * close() has no bound of its own (a thread whose terminate() never settles keeps it pending): the governor's
 * release timeout bounds it, and live > 0 means NOT released.
 */
export function governSolvers<Q, A>(iso: IsolatedSolversLike<Q, A>, gov: Governor, o: { peakMB?: number; gate?: SpawnGate } = {}): readonly SolverLike<Q, A>[] {
  const peakMB = o.peakMB ?? DEFAULT_PEAKS.reasoning;
  const gate = o.gate;
  const threads: OwnedResource = { name: 'solver-threads', kind: 'thread', release: async () => { await iso.close(); return iso.stats().live === 0; } };
  return Object.freeze(iso.solvers.map((s) => Object.freeze({
    subject: s.subject,
    canHandle: (q: Q) => s.canHandle(q), // in-process, cheap and bounded (Agent 3)
    solve: (q: Q, signal: AbortSignal) => gov.stage('reasoning', { peakMB, signal, ...(gate === undefined ? {} : { latch: SOLVER_LATCH, latchIf: (e: unknown) => e instanceof ThreadStartError }) }, async ({ signal: st, own }) => {
      own(threads);
      if (gate === undefined) return s.solve(q, st);
      gate.open(); // admission passed, so 'solver' is not latched: an operator cleared it (or nothing failed yet)
      const solving = s.solve(q, st);
      solving.catch(() => {}); // if the start fails first, this settles later (cancelled by close()); it is not lost
      return await Promise.race([solving, gate.failed]);
    }),
  })));
}

// ---- no automatic retry of a thread start (Agent 6 OD-T1-R) ----
export const SOLVER_LATCH = 'solver';
export class ThreadStartError extends Error {
  override readonly name = 'ThreadStartError';
  readonly code: string | null;
  constructor(code: string | null) { super('a solver thread failed to start; further starts refused until the latch is cleared'); this.code = code; }
}
interface ThreadHandleLike { on(event: string, fn: (...a: never[]) => void): unknown }
export interface SpawnGate {
  /** Pass to createIsolatedSolvers({ spawn }) instead of the root's own spawn. */
  readonly spawn: () => unknown;
  /** Rejects when a thread fails before its 'ready' message (error, memory limit or exit). Re-armed by open(). */
  readonly failed: Promise<never>;
  open(): void;
  readonly closed: boolean;
  readonly starts: number;
  readonly refused: number;
}
/**
 * Agent 3's pool starts another thread after a failed start (START_ATTEMPTS = 3), so a start that fails on the
 * memory limit would be retried automatically. The gate wraps the root's spawn: after ONE failed start it refuses
 * every further start (the pool's spawnThread then returns false and creates no thread), the reasoning stage
 * fails, and the governor latches 'solver' until an operator clears it. Agent 3's code is unchanged.
 */
export function spawnGate(spawn: () => ThreadHandleLike): SpawnGate {
  let closed = false, starts = 0, refused = 0;
  let reject: (e: Error) => void = () => {};
  let failed!: Promise<never>;
  const arm = () => { failed = new Promise<never>((_, r) => { reject = r; }); failed.catch(() => {}); };
  arm();
  const gate: SpawnGate = {
    spawn() {
      if (closed) { refused++; throw new ThreadStartError(null); }
      const h = spawn();
      starts++;
      let ready = false;
      const fail = (e?: unknown) => {
        if (ready || closed) return;
        closed = true;
        const code = (e as { code?: unknown } | undefined)?.code;
        reject(new ThreadStartError(typeof code === 'string' ? code : null));
      };
      h.on('message', ((m: { t?: unknown }) => { if (m?.t === 'ready') ready = true; }) as never);
      h.on('error', fail as never);
      h.on('exit', (() => fail()) as never);
      return h;
    },
    get failed() { return failed; },
    open() { if (closed) { closed = false; arm(); } },
    get closed() { return closed; },
    get starts() { return starts; },
    get refused() { return refused; },
  };
  return gate;
}

// ---- optional model explanation ----
export interface ModelSpecLike { readonly name: string; readonly declaredHostPeakMB: number; readonly numCtx?: number }
/**
 * Confirms that `model` is no longer resident: by the backend's residency list when observable, otherwise by an
 * acknowledged unload and available memory not falling over one poll (weaker; W-A5 measures the real release).
 */
export async function confirmUnload(backend: ModelBackend, model: string, sample: Sample, o: { timeoutMs?: number; pollMs?: number } = {}): Promise<boolean> {
  const until = performance.now() + (o.timeoutMs ?? 10_000), poll = o.pollMs ?? 250;
  let unloadOk = true;
  try { await backend.unload(model); } catch { unloadOk = false; }
  const start = (await sample()).availableMB;
  for (;;) {
    const res = await backend.resident().catch(() => null);
    if (res !== null) { if (!res.includes(model)) return true; }
    else if (unloadOk) {
      await sleep(poll);
      const now = (await sample()).availableMB;
      if (Number.isFinite(now) && now >= start) return true;
    }
    if (performance.now() > until) return false;
    await sleep(poll);
  }
}
/**
 * An LlmProvider whose every call is one 'model' stage: admission (floor + the model's declared host peak), the
 * request with keep_alive 0 (Ollama would otherwise keep the model 5 minutes), and a CONFIRMED unload before the
 * stage ends. Refused for lack of room: Agent 2's chatbot falls back to the engine-only document. A load or
 * request failure latches 'model' (no automatic retry, also on the next question) until clearLatch().
 */
export function governLlm(backend: ModelBackend, spec: ModelSpecLike, gov: Governor, o: { sample: Sample; name?: string; releaseTimeoutMs?: number; pollMs?: number }): LlmProviderLike {
  return Object.freeze({
    name: o.name ?? spec.name,
    local: true,
    complete: (messages: readonly LlmMessageLike[], options: { readonly maxTokens: number; readonly temperature?: number }, signal: AbortSignal) =>
      gov.stage('model', { peakMB: spec.declaredHostPeakMB, latch: 'model', signal }, async ({ signal: s, own }) => {
        // Owned BEFORE the load: a load that fails half-way is still unloaded and confirmed.
        own({ name: `model:${spec.name}`, kind: 'model', release: () => confirmUnload(backend, spec.name, o.sample, { timeoutMs: o.releaseTimeoutMs, pollMs: o.pollMs }) });
        await backend.load(spec.name, s);
        return backend.chat(spec.name, chatBody(spec.name, messages, { keepAlive: 0, numCtx: spec.numCtx, numPredict: options.maxTokens }), s);
      }),
  });
}
/** Recovery after a restart for an unreleased model entry ("model:<name>"): unload and confirm. */
export function modelRecovery(backend: ModelBackend, sample: Sample, o: { timeoutMs?: number; pollMs?: number } = {}) {
  return (entry: { name: string }) => confirmUnload(backend, entry.name.replace(/^model:/, ''), sample, o);
}
export { unloadBody };

// ---- rendering (synchronous in Agent 2's coordinator) ----
export function governRender<T>(render: (response: T) => Uint8Array, gov: Governor, o: { peakMB?: number } = {}): (response: T) => Uint8Array {
  const peakMB = o.peakMB ?? DEFAULT_PEAKS.render;
  return (response: T) => { try { return gov.stageSync('render', { peakMB }, () => render(response)); } catch (e) { throw notSent(e); } };
}

/**
 * Agent 2's marker for "provably not sent" (delivery.ts UPLOAD_NOT_SENT). A ResourceRefusal is thrown at admission,
 * before the port or renderer runs, so nothing was sent: Agent 2 then reports 'retry-later' and keeps the answer
 * (T-G2; found by Agent 5). A ResourceStop is NOT marked: an upload stopped part-way is ambiguous.
 */
export const UPLOAD_NOT_SENT = 'not-sent';
function notSent(e: unknown): unknown {
  if (e instanceof ResourceRefusal) Object.assign(e, { uploadOutcome: UPLOAD_NOT_SENT });
  return e;
}
/**
 * Marks any error raised before the upload transport started as not sent. A governor ResourceRefusal is created
 * for this call alone, so it is marked in place (its class and name stay: Agent 2 matches name 'ResourceRefusal').
 * Anything else (the caller's abort reason, `busy`) is WRAPPED, never mutated (A6 S9-L11b): Agent 2 shares one
 * reason object across all work stopped by the same lock write, and marking it would make an upload stopped
 * mid-transport by that write read as provably not sent. The wrapper keeps the name and message; cause is the original.
 */
function markNotSent(e: unknown): unknown {
  if (e instanceof ResourceRefusal) return notSent(e);
  const o = (e !== null && typeof e === 'object') ? e as { name?: unknown; message?: unknown } : undefined;
  const w = new Error(typeof o?.message === 'string' ? o.message : String(e), { cause: e });
  return Object.assign(w, { name: typeof o?.name === 'string' ? o.name : 'Error', uploadOutcome: UPLOAD_NOT_SENT });
}

/**
 * A delivery PASS only while the governor admits rendering and delivery: otherwise the pass is not started and
 * the composed answers stay stored, untouched, until the governor is ready again (after resume() or recover()).
 * Agent 2's coordinator treats a render error as a definite failure and deletes the answer (delivery.ts finish;
 * T-G1, Agent 2's side pending), so a halted or unreleased governor must not reach render at all.
 */
export function governDeliveryPass<S, R>(delivery: { deliverPending(signal: S): Promise<readonly R[]> }, gov: Governor, o: { peakMB?: number } = {}) {
  const peakMB = o.peakMB ?? Math.max(DEFAULT_PEAKS.render, DEFAULT_PEAKS.delivery);
  return {
    /** Reports from Agent 2, or `{ skipped }` with the governor's reason when no pass was started. */
    async deliverPending(signal: S): Promise<{ readonly reports: readonly R[]; readonly skipped: string | null }> {
      const a = gov.admit(peakMB);
      if (!a.ok) return { reports: [], skipped: `${a.kind}: ${a.reason}` };
      return { reports: await delivery.deliverPending(signal), skipped: null };
    },
  };
}

// ---- delivery ----
/** How long a stopped upload may take to give its own answer (A5 #15 precision; capped by the governor at 5 s). */
export const DELIVERY_STOP_GRACE_MS = 2_000;
/**
 * Wraps uploadPdf only. Every other member (guarantees, reconcile, ...) is reached through the prototype, so the
 * IDENTITY of `guarantees` is kept: Agent 2 trusts only guarantees issued by the issuer (S6-I05c, WeakSet).
 */
export function governDelivery<P extends DeliveryPortLike<U, R>, U, R>(port: P, gov: Governor, o: { peakMB?: number; stopGraceMs?: number } = {}): P {
  const peakMB = o.peakMB ?? DEFAULT_PEAKS.delivery;
  // A5 #15 precision finding: a caller stop during the transport waits (bounded, slot held) for the transport's own
  // answer, so Agent 2 sees what it did: delivered, or its not-sent marker. Past the bound: the stop's reason, unmarked.
  const cancelGraceMs = o.stopGraceMs ?? DELIVERY_STOP_GRACE_MS;
  const wrapped = Object.create(port) as P & { uploadPdf: P['uploadPdf'] };
  Object.defineProperty(wrapped, 'uploadPdf', {
    // #15 / A9 L11: the stage re-checks the caller's signal after its admission reading, so a lock committed while
    // admission waited stops the transport from starting. Anything raised before the transport started (refusal,
    // that re-check, busy) is provably not sent and is marked so; a stop during the transport stays unmarked.
    value: (request: U, signal?: AbortSignal) => {
      let started = false;
      return gov.stage('delivery', { peakMB, cancelGraceMs, ...(signal === undefined ? {} : { signal }) }, ({ signal: s }) => { started = true; return port.uploadPdf(request, s); })
        .catch((e: unknown) => { throw started ? e : markNotSent(e); });
    },
    enumerable: true,
  });
  return wrapped;
}
