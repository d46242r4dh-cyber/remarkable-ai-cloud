// Agent 9 R9.1 C: synthetic failure-injection utilities. Pure in-memory wrappers around the shared
// contracts (PrivateStore, DeviceClient upload port, LlmProvider) and around Agent 2's recognizer
// and renderer. No device, no network, no filesystem. Every injected failure is explicit and
// counted, so a test can assert exactly what happened (no hidden retries).
import type { LlmMessage, LlmProvider, PrivateStore, StoreNamespace, UploadRequest, UploadResult } from '../../../src/contracts/index.ts';

type StoreMethod = 'get' | 'put' | 'putIfAbsent' | 'delete' | 'keys';

/** A store whose next call(s) of a method reject, or that accepts writes and then "crashes". */
export interface FaultyStore extends PrivateStore {
  /** The next `times` calls of `method` reject with STORAGE_REJECTED (nothing is written). */
  failNext(method: StoreMethod, times?: number, filter?: (ns: StoreNamespace, key: string) => boolean): void;
  /** From now on every write rejects (simulates a read-only or full disk). */
  readOnly(on: boolean): void;
  /** Raw values of a namespace (for corruption tests). */
  readonly inner: PrivateStore;
  readonly calls: { method: StoreMethod; ns: StoreNamespace; key?: string; failed: boolean }[];
}

export function storageRejected(): Error { return Object.assign(new Error('synthetic storage operation rejected'), { code: 'STORAGE_REJECTED' }); }

export function faultyStore(inner: PrivateStore): FaultyStore {
  const pending: { method: StoreMethod; left: number; filter?: (ns: StoreNamespace, key: string) => boolean }[] = [];
  let ro = false;
  const calls: FaultyStore['calls'] = [];
  const gate = (method: StoreMethod, ns: StoreNamespace, key?: string) => {
    const write = method === 'put' || method === 'putIfAbsent' || method === 'delete';
    const p = pending.find((x) => x.method === method && x.left > 0 && (x.filter === undefined || x.filter(ns, key ?? '')));
    const fail = (ro && write) || p !== undefined;
    if (p !== undefined) p.left--;
    calls.push({ method, ns, ...(key === undefined ? {} : { key }), failed: fail });
    if (fail) throw storageRejected();
  };
  return {
    inner, calls,
    failNext(method, times = 1, filter) { pending.push({ method, left: times, ...(filter === undefined ? {} : { filter }) }); },
    readOnly(on) { ro = on; },
    async get(ns, key) { gate('get', ns, key); return inner.get(ns, key); },
    async put(ns, key, value) { gate('put', ns, key); return inner.put(ns, key, value); },
    async putIfAbsent(ns, key, value) { gate('putIfAbsent', ns, key); return inner.putIfAbsent(ns, key, value); },
    async delete(ns, key) { gate('delete', ns, key); return inner.delete(ns, key); },
    async keys(ns) { gate('keys', ns); return inner.keys(ns); },
  };
}

export type UploadBehaviour =
  | 'ok'
  | 'unavailable-not-sent'   // device unplugged before anything was sent: definite failure
  | 'disconnected-unknown'   // connection lost after bytes left the PC: outcome unknown
  | 'stored-then-lost'       // the document WAS stored on the device, but the reply was lost
  | 'hang';                  // never answers until aborted

/**
 * An upload port with scripted per-call behaviour and a device-side truth table, so tests can tell
 * "how many documents really exist on the tablet" apart from what the caller was told.
 */
export function scriptedUploadPort(script: UploadBehaviour[], opts: { reconcile?: 'truth' | 'unknown' | 'absent-always' | 'none'; idempotent?: boolean } = {}) {
  const onDevice: UploadRequest[] = [];
  let call = 0;
  const port = {
    attempts: 0,
    onDevice,
    ...(opts.idempotent === undefined ? {} : { guarantees: { idempotentUploads: opts.idempotent } }),
    async uploadPdf(request: UploadRequest, signal?: AbortSignal): Promise<UploadResult> {
      port.attempts++;
      const b = script[Math.min(call++, script.length - 1)] ?? 'ok';
      signal?.throwIfAborted();
      if (b === 'unavailable-not-sent') throw Object.assign(new Error('synthetic device unavailable'), { code: 'UNAVAILABLE', uploadOutcome: 'not-sent' });
      if (b === 'disconnected-unknown') throw Object.assign(new Error('synthetic disconnect'), { code: 'DISCONNECTED' });
      if (b === 'stored-then-lost') { onDevice.push(request); throw Object.assign(new Error('synthetic reply lost'), { code: 'TIMEOUT' }); }
      if (b === 'hang') return new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason), { once: true }));
      onDevice.push(request);
      return { status: 'uploaded', requestKey: request.requestKey };
    },
  } as {
    attempts: number; onDevice: UploadRequest[]; guarantees?: { idempotentUploads: boolean };
    uploadPdf(r: UploadRequest, s?: AbortSignal): Promise<UploadResult>;
    reconcile?(r: Pick<UploadRequest, 'requestKey' | 'title'>, s: AbortSignal): Promise<'present' | 'absent' | 'unknown'>;
  };
  const mode = opts.reconcile ?? 'none';
  if (mode !== 'none') {
    port.reconcile = async (r) => mode === 'unknown' ? 'unknown' : mode === 'absent-always' ? 'absent' : onDevice.some((d) => d.requestKey === r.requestKey) ? 'present' : 'absent';
  }
  return port;
}

export type LlmBehaviour = string | { throw: string } | 'hang' | { slowMs: number; reply: string };

/** A local LLM stub with a per-call script (reply, throw, hang until aborted, or slow reply). */
export function scriptedLlm(script: LlmBehaviour[]): LlmProvider & { readonly calls: (readonly LlmMessage[])[] } {
  const calls: (readonly LlmMessage[])[] = [];
  return {
    name: 'r9-scripted', local: true, calls,
    async complete(messages, _o, signal) {
      signal.throwIfAborted();
      const b = script[Math.min(calls.length, script.length - 1)]!;
      calls.push(messages);
      if (typeof b === 'string' && b !== 'hang') return b;
      if (b === 'hang') return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
      if ('throw' in b) throw Object.assign(new Error(b.throw), { code: b.throw });
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => resolve(b.reply), b.slowMs);
        signal.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason); }, { once: true });
      });
    },
  };
}

/** Runs `fn` with a deadline; rejects with 'r9-timeout' if it does not settle (bounded tests). */
export async function within<T>(ms: number, fn: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([fn(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('r9-timeout')), ms); })]);
  } finally { if (timer !== undefined) clearTimeout(timer); }
}
