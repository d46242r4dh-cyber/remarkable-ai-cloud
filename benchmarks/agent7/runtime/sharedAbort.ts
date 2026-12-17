// Agent 7 runtime: an abort flag shared between threads through a SharedArrayBuffer.
//
// Why: Agent 3's engines are synchronous. While one runs inside a worker, the worker's event loop is
// blocked, so a message ("cancel") cannot be delivered until the solve ends. Agent 3's Budget.spend()
// reads `signal.aborted` on every spend, so a signal whose `aborted` reads shared memory stops the engine
// at its next spend, without killing the worker. terminate() stays the hard backstop.
//
// Independently testable; no dependency on any agent's code.

export const ABORT_NONE = 0;
export const ABORT_CANCELLED = 1;
export const ABORT_DEADLINE = 2;
export const ABORT_RESOURCES = 3;
export type AbortCode = typeof ABORT_CANCELLED | typeof ABORT_DEADLINE | typeof ABORT_RESOURCES;

const REASON: Record<AbortCode, { name: string; message: string }> = {
  [ABORT_CANCELLED]: { name: 'AbortError', message: 'The request was cancelled.' },
  [ABORT_DEADLINE]: { name: 'TimeoutError', message: 'The request did not finish within its time limit.' },
  [ABORT_RESOURCES]: { name: 'ResourceStopError', message: 'Stopped: available memory fell below the safety floor.' },
};

/** One Int32 slot per in-flight request. */
export function createAbortSlot(): SharedArrayBuffer { return new SharedArrayBuffer(4); }

/** Parent side: set once; the first code wins. Returns true if this call set it. */
export function raise(slot: SharedArrayBuffer, code: AbortCode): boolean {
  return Atomics.compareExchange(new Int32Array(slot), 0, ABORT_NONE, code) === ABORT_NONE;
}

export function codeOf(slot: SharedArrayBuffer): number { return Atomics.load(new Int32Array(slot), 0); }

/**
 * Worker side: an AbortSignal-compatible object whose `aborted` reads the shared slot on every access.
 * Implements what Agent 3's code uses (aborted, reason, throwIfAborted) and inert listener methods: no
 * event is dispatched, because the reading thread may be blocked anyway.
 */
export function sharedSignal(slot: SharedArrayBuffer): AbortSignal & { readonly polls: number } {
  const view = new Int32Array(slot);
  let polls = 0;
  const reasonOf = (c: number): Error | undefined => {
    const r = REASON[c as AbortCode];
    return r === undefined ? undefined : Object.assign(new Error(r.message), { name: r.name });
  };
  const sig = {
    get aborted() { polls++; return Atomics.load(view, 0) !== ABORT_NONE; },
    get reason() { return reasonOf(Atomics.load(view, 0)); },
    get polls() { return polls; },
    throwIfAborted() { polls++; const r = reasonOf(Atomics.load(view, 0)); if (r !== undefined) throw r; },
    onabort: null,
    addEventListener() { /* no events across threads */ },
    removeEventListener() { /* no events across threads */ },
    dispatchEvent() { return true; },
    any: undefined,
  };
  return sig as unknown as AbortSignal & { readonly polls: number };
}
