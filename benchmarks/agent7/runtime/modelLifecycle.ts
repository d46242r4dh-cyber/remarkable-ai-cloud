// Agent 7 runtime: lightweight model lifecycle controls (load, use, cancel, unload), one model at a time.
//
// Ollama keeps a model resident for 5 minutes after a request unless the request says otherwise, and may hold
// several models at once. On a laptop with 350-850 MB of headroom above the 300 MB floor (RH §2) that blocks
// the next stage. These controls make residency explicit:
//   - every request body carries keep_alive (default 0: unload as soon as the answer is complete);
//   - an explicit unload is a POST /api/generate {model, keep_alive: 0}. /api/generate is already on Agent 2's
//     allowed-path list (src/ai/localTransport.ts), so no transport or contract change is needed;
//   - before a different model is loaded, the current one is unloaded and the memory it held must come back;
//   - admission before load: available >= 300 MB floor + the model's declared host peak; no retry on refusal;
//   - cancellation aborts the request AND unloads (aborting alone leaves the model resident);
//   - a recognizer process (e.g. Agent 1's Windows ink PowerShell process) is the same kind of exclusive
//     resource: at most one heavy holder (process or model) at a time.
// Pure control logic: the backend (HTTP transport) and the memory source are injected. No model runs here.
import { POLICY } from '../lib/resourcePolicy.ts';
import type { ReadingSource } from './memoryMonitor.ts';

export interface ChatMessage { readonly role: 'system' | 'user' | 'assistant'; readonly content: string; readonly images?: readonly string[] }

/** Request body for POST /api/chat with explicit residency and context size. */
export function chatBody(model: string, messages: readonly ChatMessage[], o: { keepAlive?: number | string; numCtx?: number; numPredict?: number } = {}) {
  return { model, messages, stream: false, keep_alive: o.keepAlive ?? 0, options: { ...(o.numCtx ? { num_ctx: o.numCtx } : {}), ...(o.numPredict ? { num_predict: o.numPredict } : {}) } };
}
/** POST /api/generate with no prompt loads the model and keeps it for keepAlive (Ollama API). */
export function loadBody(model: string, keepAlive: number | string = '2m') { return { model, keep_alive: keepAlive, stream: false }; }
/** POST /api/generate with keep_alive 0 and no prompt unloads the model (Ollama API). */
export function unloadBody(model: string) { return { model, keep_alive: 0, stream: false }; }

export interface ModelBackend {
  load(model: string, signal: AbortSignal): Promise<void>;
  unload(model: string): Promise<void>;
  chat(model: string, body: ReturnType<typeof chatBody>, signal: AbortSignal): Promise<string>;
  /** Models currently resident, or null when it cannot be observed (e.g. /api/ps not permitted). */
  resident(): Promise<readonly string[] | null>;
}

export interface ModelSpec { readonly name: string; readonly declaredHostPeakMB: number; readonly numCtx?: number }

export type LifecycleOutcome = 'answered' | 'refused-no-room' | 'cancelled' | 'failed' | 'release-not-confirmed';
export interface LifecycleReport {
  readonly outcome: LifecycleOutcome; readonly text?: string; readonly detail?: string;
  readonly switchedFrom: string | null; readonly loadMs: number | null; readonly answerMs: number | null; readonly unloadMs: number | null;
  readonly availableBeforeMB: number; readonly availableAfterLoadMB: number | null; readonly availableAfterUnloadMB: number | null;
}

export interface LifecycleOptions {
  readonly backend: ModelBackend;
  readonly source: ReadingSource;
  readonly floorMB?: number;
  /** How long to wait for memory to come back after an unload (default 10 s; V-4 measures the real value). */
  readonly releaseTimeoutMs?: number;
  readonly pollMs?: number;
}

export class ModelLifecycle {
  readonly #o: Required<LifecycleOptions>;
  #current: string | null = null;
  #busy = false;
  constructor(o: LifecycleOptions) { this.#o = { floorMB: POLICY.floorMB, releaseTimeoutMs: 10_000, pollMs: 250, ...o }; }
  get current(): string | null { return this.#current; }

  /** Unloads the resident model (if any) and waits until it is gone (resident()) or memory stops rising. */
  async release(): Promise<{ ok: boolean; ms: number; availableMB: number }> {
    const t0 = performance.now();
    const m = this.#current;
    if (m === null) return { ok: true, ms: 0, availableMB: (await this.#o.source()).availableMB };
    let unloadOk = true;
    try { await this.#o.backend.unload(m); } catch { unloadOk = false; }
    const start = (await this.#o.source()).availableMB;
    const until = t0 + this.#o.releaseTimeoutMs;
    for (;;) {
      const res = await this.#o.backend.resident().catch(() => null);
      if (res !== null && !res.includes(m)) { this.#current = null; return { ok: true, ms: performance.now() - t0, availableMB: (await this.#o.source()).availableMB }; }
      if (performance.now() > until) return { ok: false, ms: performance.now() - t0, availableMB: (await this.#o.source()).availableMB };
      await new Promise((r) => setTimeout(r, this.#o.pollMs));
      // Without /api/ps (residency not observable): an acknowledged unload whose memory did not fall over one
      // poll is accepted. Weaker than a residency check; the Windows test V-4 measures the real release.
      if (res === null && unloadOk && (await this.#o.source()).availableMB >= start) { this.#current = null; return { ok: true, ms: performance.now() - t0, availableMB: (await this.#o.source()).availableMB }; }
    }
  }

  /**
   * Loads `spec` (unloading any other model first), asks once, and unloads unless keepResident. One call at a
   * time. Never retries. Cancellation aborts the request and unloads.
   */
  async ask(spec: ModelSpec, messages: readonly ChatMessage[], o: { signal?: AbortSignal; keepResident?: boolean; numPredict?: number } = {}): Promise<LifecycleReport> {
    if (this.#busy) throw new Error('ModelLifecycle: one request at a time');
    this.#busy = true;
    const base = { switchedFrom: null as string | null, loadMs: null as number | null, answerMs: null as number | null, unloadMs: null as number | null, availableAfterLoadMB: null as number | null, availableAfterUnloadMB: null as number | null };
    try {
      if (this.#current !== null && this.#current !== spec.name) {
        base.switchedFrom = this.#current;
        const rel = await this.release();
        if (!rel.ok) return { ...base, outcome: 'release-not-confirmed', availableBeforeMB: rel.availableMB, detail: `${base.switchedFrom} not confirmed unloaded within ${this.#o.releaseTimeoutMs} ms` };
      }
      const before = (await this.#o.source()).availableMB;
      const need = this.#o.floorMB + spec.declaredHostPeakMB;
      if (this.#current !== spec.name && !(before >= need)) return { ...base, outcome: 'refused-no-room', availableBeforeMB: before, detail: `available ${before} MB < ${need} MB (floor ${this.#o.floorMB} + declared ${spec.declaredHostPeakMB})` };
      const signal = o.signal ?? new AbortController().signal;
      try {
        if (this.#current !== spec.name) {
          const t = performance.now();
          this.#current = spec.name; // from here on, cleanup must unload
          await this.#o.backend.load(spec.name, signal);
          base.loadMs = performance.now() - t;
          const after = (await this.#o.source()).availableMB;
          base.availableAfterLoadMB = after;
          if (after < this.#o.floorMB) throw Object.assign(new Error('below floor after load'), { name: 'ResourceStopError' });
        }
        const t = performance.now();
        const text = await this.#o.backend.chat(spec.name, chatBody(spec.name, messages, { keepAlive: o.keepResident ? '2m' : 0, numCtx: spec.numCtx, numPredict: o.numPredict }), signal);
        base.answerMs = performance.now() - t;
        if (!o.keepResident) { const r = await this.release(); base.unloadMs = r.ms; base.availableAfterUnloadMB = r.availableMB; if (!r.ok) return { ...base, outcome: 'release-not-confirmed', text, availableBeforeMB: before }; }
        return { ...base, outcome: 'answered', text, availableBeforeMB: before };
      } catch (e) {
        const r = await this.release();
        base.unloadMs = r.ms; base.availableAfterUnloadMB = r.availableMB;
        const name = String((e as Error)?.name ?? 'Error');
        const outcome: LifecycleOutcome = !r.ok ? 'release-not-confirmed' : signal.aborted ? 'cancelled' : 'failed';
        return { ...base, outcome, availableBeforeMB: before, detail: name === 'ResourceStopError' ? 'available memory fell below the floor after load' : name };
      }
    } finally { this.#busy = false; }
  }
}
