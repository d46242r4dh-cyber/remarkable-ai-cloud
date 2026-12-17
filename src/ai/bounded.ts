// Bounding calls to collaborators that may ignore their AbortSignal (Agent 2, P1d, S6-E01).
// A provider, solver or transport that never settles must not hold a request, the flow's mutex or
// a delivery pass past its timeout or cancellation. The call is raced against the signal: whichever
// settles first wins, and a value arriving after the signal fired is discarded.

/** Resolves with `work` only if it settles before `signal` aborts; otherwise rejects with the abort reason. */
export function boundedBy<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason ?? new Error('aborted'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? new Error('aborted'));
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(
      (v) => { signal.removeEventListener('abort', onAbort); if (signal.aborted) reject(signal.reason ?? new Error('aborted')); else resolve(v); },
      (e) => { signal.removeEventListener('abort', onAbort); reject(e); },
    );
  });
}

/**
 * Calls `fn` (which may throw synchronously) and bounds the result by `signal`. `fn` is never started
 * once `signal` has fired (#15): an abort that lands before the call, or between the call and the
 * microtask that would start `fn`, refuses with the abort reason and nothing is invoked.
 */
export function callBounded<T>(fn: () => T | Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason ?? new Error('aborted'));
  return boundedBy(Promise.resolve().then(() => {
    if (signal.aborted) throw signal.reason ?? new Error('aborted');
    return fn();
  }), signal);
}
