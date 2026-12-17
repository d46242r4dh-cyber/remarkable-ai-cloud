// Agent 7 P7.2 (C-13 stability, C-14 recovery): resource measurement helpers.
// Runs inside a child process started with --expose-gc. Synthetic data only; no filesystem, no network.
//
// Memory vocabulary used in every result (see docs/agent7/P72-STABILITY-RECOVERY.md):
//   settled    heapUsed + external after forced full GCs until two readings agree (± 64 KB).
//              Garbage cannot hide in it, so it approximates live (retained) memory.
//   initial    settled value after warm-up (warm-up = one-time JIT, lazy tables, module caches).
//   peak       highest UNSETTLED heapUsed + external sampled after every event: includes garbage
//              not yet collected. peak − settled is ordinary GC headroom, not retention.
//   final      settled value after the last event.
//   retained   final − initial. A leak shows as retained > 0 AND a positive settled slope.
//   storeBytes bytes held by the synthetic in-memory PrivateStore. In production these live on
//              disk, so `retainedExclStore` = retained − Δ storeBytes is the process-memory figure.

import v8 from 'node:v8';

const MB = 1024 * 1024;
export const round = (x: number, d = 2): number => Math.round(x * 10 ** d) / 10 ** d;

type GcFn = (opts?: { type?: 'major' | 'minor'; execution?: 'sync' | 'async' }) => void;
const gcFn = (globalThis as { gc?: GcFn }).gc;
export const gcAvailable = (): boolean => typeof gcFn === 'function';

const tick = (): Promise<void> => new Promise((r) => setImmediate(r));

export function liveBytes(): number { const m = process.memoryUsage(); return m.heapUsed + m.external; }

/** Full GC until two consecutive readings agree within 64 KB (max 6 rounds). Flushes microtasks/finalizers between rounds. */
export async function settle(): Promise<number> {
  if (gcFn === undefined) throw new Error('settle() needs --expose-gc');
  let prev = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 6; i++) {
    gcFn({ type: 'major', execution: 'sync' });
    await tick();
    const now = liveBytes();
    if (Math.abs(now - prev) < 64 * 1024) return now;
    prev = now;
  }
  return prev;
}

/** Active libuv/JS resources, by type, excluding the process's own stdio (which always exists). */
export function handles(): Record<string, number> {
  const out: Record<string, number> = {};
  const info = (process as unknown as { getActiveResourcesInfo?: () => string[] }).getActiveResourcesInfo?.() ?? [];
  for (const t of info) { if (t === 'TTYWrap' || t === 'PipeWrap' || t === 'FSReqCallback') continue; out[t] = (out[t] ?? 0) + 1; }
  return out;
}
export const handleCount = (h: Record<string, number>): number => Object.values(h).reduce((a, b) => a + b, 0);

export function rssPeakMB(): number { return round(process.resourceUsage().maxRSS / 1024); }
export function heapLimitMB(): number { return round(v8.getHeapStatistics().heap_size_limit / MB, 0); }

/** Least-squares slope (y per x). */
export function slope(xs: readonly number[], ys: readonly number[]): number {
  const n = xs.length; if (n < 2) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i]! - mx) * (ys[i]! - my); den += (xs[i]! - mx) ** 2; }
  return den === 0 ? 0 : num / den;
}

export function median(xs: readonly number[]): number { if (xs.length === 0) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]!; }

// ───────────── synthetic PrivateStore with byte accounting and explicit fault injection ─────────────

export type Ns = string;
export interface AccountingStore {
  get(ns: Ns, key: string): Promise<Uint8Array | null>;
  put(ns: Ns, key: string, value: Uint8Array): Promise<void>;
  putIfAbsent(ns: Ns, key: string, value: Uint8Array): Promise<boolean>;
  delete(ns: Ns, key: string): Promise<void>;
  keys(ns: Ns): Promise<readonly string[]>;
  bytes(): number;
  count(): number;
  countByNs(): Record<string, number>;
  /** While set, every write whose namespace matches rejects with STORAGE_REJECTED (nothing written). */
  refuseWrites(pred: ((ns: Ns, key: string) => boolean) | null): void;
  /** Direct access for corruption scenarios (bypasses refusal). */
  raw: Map<string, Uint8Array>;
}

export function accountingStore(): AccountingStore {
  const raw = new Map<string, Uint8Array>();
  let total = 0;
  let refuse: ((ns: Ns, key: string) => boolean) | null = null;
  const id = (ns: Ns, key: string): string => { if (typeof key !== 'string' || key.length === 0 || key.length > 256) throw new Error('invalid key'); return `${ns}\u0000${key}`; };
  const gate = (ns: Ns, key: string): void => { if (refuse?.(ns, key) === true) throw Object.assign(new Error('synthetic storage refusal'), { code: 'STORAGE_REJECTED' }); };
  const set = (k: string, v: Uint8Array): void => { const old = raw.get(k); total += v.byteLength - (old?.byteLength ?? 0); raw.set(k, v.slice()); };
  return {
    raw,
    async get(ns, key) { const v = raw.get(id(ns, key)); return v === undefined ? null : v.slice(); },
    async put(ns, key, value) { gate(ns, key); set(id(ns, key), value); },
    async putIfAbsent(ns, key, value) { gate(ns, key); const k = id(ns, key); if (raw.has(k)) return false; set(k, value); return true; },
    async delete(ns, key) { gate(ns, key); const k = id(ns, key); const old = raw.get(k); if (old !== undefined) { total -= old.byteLength; raw.delete(k); } },
    async keys(ns) { return [...raw.keys()].filter((x) => x.startsWith(`${ns}\u0000`)).map((x) => x.slice(ns.length + 1)).sort(); },
    bytes: () => total,
    count: () => raw.size,
    countByNs() { const o: Record<string, number> = {}; for (const k of raw.keys()) { const ns = k.slice(0, k.indexOf('\u0000')); o[ns] = (o[ns] ?? 0) + 1; } return o; },
    refuseWrites(p) { refuse = p; },
  };
}

/** Import a module from a checkout root (absolute path). */
export async function importFrom<T = Record<string, any>>(root: string, rel: string): Promise<T> {
  const { pathToFileURL } = await import('node:url');
  const { join } = await import('node:path');
  return (await import(pathToFileURL(join(root, rel)).href)) as T;
}
