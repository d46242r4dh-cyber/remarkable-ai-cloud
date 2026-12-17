// EXPERIMENTAL — Agent 11 integration glue: search v3 persistence on Agent 1's PrivateStore (shared contract
// src/contracts/store.ts) within Agent 5's limits (values ≤ 64 KiB, keys ^[a-z0-9][a-z0-9_-]{0,127}$).
// NOT production code. Pure: only `./` imports; the store is passed in.
//
// The index is DERIVED data: losing it is never harmful (it is rebuilt from stored recognition results).
// Commit point = the manifest put (atomic replace). Parts are written first under a new generation, so a crash
// before the manifest leaves the previous generation intact; leftover parts are removed on the next save.
// The namespace 'search' is PROPOSED (OD-12) and is not in the shared StoreNamespace until Agent 5 adds it.

import { fnv1a } from './common.ts';
import { SearchServiceV3, type RecoveryReport } from './searchV3.ts';

export interface KvStore {
  get(ns: string, key: string): Promise<Uint8Array | null>;
  put(ns: string, key: string, value: Uint8Array): Promise<void>;
  delete(ns: string, key: string): Promise<void>;
  keys(ns: string): Promise<readonly string[]>;
}

export const SEARCH_NAMESPACE = 'search';
export const SEARCH_PART_BYTES = 60_000;            // below Agent 5's 65,536-byte value limit
const MANIFEST = 'search-manifest';
const PART = (gen: string, i: number) => `search-part-${gen}-${i}`;

export async function saveSearch(store: KvStore, svc: SearchServiceV3, ns: string = SEARCH_NAMESPACE): Promise<{ readonly generation: string; readonly parts: number; readonly bytes: number }> {
  const snap = svc.snapshot();                       // compacts the journal
  const bytes = new TextEncoder().encode(snap);
  const generation = fnv1a(snap);
  const parts = Math.max(1, Math.ceil(bytes.length / SEARCH_PART_BYTES));
  for (let i = 0; i < parts; i++) await store.put(ns, PART(generation, i), bytes.slice(i * SEARCH_PART_BYTES, (i + 1) * SEARCH_PART_BYTES));
  await store.put(ns, MANIFEST, new TextEncoder().encode(JSON.stringify({ v: 1, generation, parts, bytes: bytes.length })));
  for (const k of await store.keys(ns)) if (k.startsWith('search-part-') && !k.startsWith(`search-part-${generation}-`)) await store.delete(ns, k);
  return { generation, parts, bytes: bytes.length };
}

/**
 * Loads the saved index. No manifest → empty index with `rebuildRequired` (rebuild from recognition results).
 * Any missing, extra-length or altered part, or a store error → fail closed: empty index, `rebuildRequired`
 * (never a partial index).
 */
export async function loadSearch(store: KvStore, ns: string = SEARCH_NAMESPACE, opts: { readonly memoryBudgetBytes?: number } = {}): Promise<{ readonly service: SearchServiceV3; readonly report: RecoveryReport; readonly saved: boolean }> {
  // A store error (for example a corrupt revision) is treated like damage: the index is derived, so rebuild it.
  try { return await load(store, ns, opts); } catch { return { ...SearchServiceV3.recover('0 corrupt', [], opts), saved: true }; }
}

async function load(store: KvStore, ns: string, opts: { readonly memoryBudgetBytes?: number }): Promise<{ readonly service: SearchServiceV3; readonly report: RecoveryReport; readonly saved: boolean }> {
  const corrupt = () => ({ ...SearchServiceV3.recover('0 corrupt', [], opts), saved: true });
  const raw = await store.get(ns, MANIFEST);
  if (raw === null) { const r = SearchServiceV3.recover(null, [], opts); return { service: r.service, report: { ...r.report, rebuildRequired: true }, saved: false }; }
  let m: { v: number; generation: string; parts: number; bytes: number };
  try { m = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); } catch { return corrupt(); }
  if (m?.v !== 1 || typeof m.generation !== 'string' || !Number.isSafeInteger(m.parts) || m.parts < 1 || m.parts > 10_000 || !Number.isSafeInteger(m.bytes)) return corrupt();
  const all = new Uint8Array(m.bytes);
  let off = 0;
  for (let i = 0; i < m.parts; i++) {
    const p = await store.get(ns, PART(m.generation, i));
    if (p === null || off + p.length > m.bytes) return corrupt();
    all.set(p, off); off += p.length;
  }
  if (off !== m.bytes) return corrupt();
  let snap: string;
  try { snap = new TextDecoder('utf-8', { fatal: true }).decode(all); } catch { return corrupt(); }
  if (fnv1a(snap) !== m.generation) return corrupt();
  return { ...SearchServiceV3.recover(snap, [], opts), saved: true };
}
