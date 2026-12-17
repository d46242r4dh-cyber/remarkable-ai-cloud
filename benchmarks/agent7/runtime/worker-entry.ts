// Agent 7 runtime: generic worker entry for CancellableWorker.
// workerData: { handler: string (module URL), options: unknown }. The module exports
// createHandler(options) => (payload, signal) => Promise<unknown> | unknown. Loaded once per worker.
// The handler module is fixed when the CancellableWorker is constructed (a file: URL), never chosen by a job's input.
// Errors leave the worker as fixed codes only (S9-WK1); results are size-bounded.
import { parentPort, workerData } from 'node:worker_threads';
import { sharedSignal } from './sharedAbort.ts';
import { codedError, ERROR_CODES, resultBound } from './workerErrors.ts';

const { handler, options } = workerData as { handler: string; options: unknown };
const mod = await import(handler);
const handle = await mod.createHandler(options);
parentPort!.on('message', async (m: { id: number; payload: unknown; slot: SharedArrayBuffer }) => {
  const signal = sharedSignal(m.slot);
  const t0 = performance.now();
  try {
    const value = await handle(m.payload, signal);
    const tooBig = resultBound(value);
    if (tooBig !== null) parentPort!.postMessage({ id: m.id, ok: false, error: { name: tooBig, message: ERROR_CODES[tooBig] }, ms: performance.now() - t0, polls: signal.polls });
    else parentPort!.postMessage({ id: m.id, ok: true, value, ms: performance.now() - t0, polls: signal.polls });
  } catch (e) {
    parentPort!.postMessage({ id: m.id, ok: false, error: codedError(e), ms: performance.now() - t0, polls: signal.polls });
  }
});
parentPort!.postMessage({ ready: true });
