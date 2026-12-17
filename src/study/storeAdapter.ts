// K-1 integration adapter PROPOSAL (Agent 4, batch 5 part B). Not production storage.
//
// Agent 5's I6 storage proposal (docs/agent5/I6-CONTRACT-STORAGE.md at e56ebfd) describes the store
// Agent 1 is asked to build: opaque revision ids, a deletion generation per key, putIfAbsent with
// the observed generation, delete, redact (content-removing rewrite that purges older revisions and
// backups), typed write failures and per-class retention. Agent 1 has not shipped it (8ba73ce has
// only get/put/putIfAbsent/delete/keys). The shapes below are LOCAL structural mirrors of that
// proposal (prefixed `ProposedI6`), so nothing in src/contracts changes. `versionedFromI6` maps it
// onto the interface the study protocol uses (`ProposedVersionedStore`), so casStorage.ts can run
// on Agent 1's store unchanged once it exists. See K1_ADAPTER_PROPOSAL.md for the requirements.
//
// Binding: the integrator passes the store's operations under study-side names (`replace` =
// compareAndSet, `create` = the store's create-if-absent with observed generation, `remove` =
// delete, `redact`, `keys`). The study area never calls store creation primitives by name and only
// ever names the four data classes it owns (it can never write ledger, lock or activation data).
//
// Mapping:
//   read           → status and an INTERNED number per opaque revision id (never parsed; numbers are
//                    meaningful only inside this adapter instance, which is all the protocol needs
//                    because it always reads before it writes).
//   compareAndSet  → expected 0 or a tombstone: create(observed generation);
//                    a live revision: replace(expected id); value null: remove(expected id).
//                    Any typed failure ('conflict' | 'stale-generation' | 'lost-race') → false.
//   purgeOlder     → redact(current id, same bytes): removes older revisions and backups (R-DEL-6).
//   keys           → the store's key listing (required: R-K1-4). The I6 sketch has keys(ns) as an
//                    async iterable; the integrator collects it into a bounded list.
//   compareAndSetGuarded is NOT offered: the I6 sketch has no multi-key guard (R-K1-3 asks for one).
// Data classes by logical key: deck → learning; profile, retention → memory; session → transient;
// meta → preferences.

import type { ProposedReadResult, ProposedVersionedStore } from './contractAdapters.ts';
import { decodeStoreKey } from './contractAdapters.ts';
import { StudyError, invalid } from './errors.ts';

export type ProposedRevisionId = string;
/** The I6 data classes the study area uses (the others belong to other agents and are never named here). */
export type ProposedDataClass = 'learning' | 'preferences' | 'memory' | 'transient';
export type ProposedI6Read =
  | { readonly status: 'absent'; readonly generation: number }
  | { readonly status: 'deleted'; readonly generation: number; readonly id: ProposedRevisionId }
  | { readonly status: 'ok'; readonly generation: number; readonly id: ProposedRevisionId; readonly value: Uint8Array }
  | { readonly status: 'corrupt'; readonly generation: number; readonly revision: number };
export type ProposedI6Write = { readonly ok: true; readonly id: ProposedRevisionId } | { readonly ok: false; readonly reason: 'conflict' | 'stale-generation' | 'lost-race' };
type Ns = 'study' | 'learning-memory';

/** The I6 store's operations, bound by the integrator under study-side names. */
export interface ProposedI6Store {
  read(ns: Ns, key: string, signal: AbortSignal): Promise<ProposedI6Read>;
  /** I6 compareAndSet. */
  replace(ns: Ns, key: string, cls: ProposedDataClass, expected: ProposedRevisionId, value: Uint8Array, signal: AbortSignal): Promise<ProposedI6Write>;
  /** I6 create-if-absent with the observed generation (ST-2). */
  create(ns: Ns, key: string, cls: ProposedDataClass, observedGeneration: number, value: Uint8Array, signal: AbortSignal): Promise<ProposedI6Write>;
  /** I6 delete (ST-4). */
  remove(ns: Ns, key: string, cls: ProposedDataClass, expected: ProposedRevisionId, signal: AbortSignal): Promise<ProposedI6Write>;
  redact(ns: Ns, key: string, cls: ProposedDataClass, expected: ProposedRevisionId, replacement: Uint8Array, signal: AbortSignal): Promise<ProposedI6Write>;
  /** R-K1-4: I6 keys(ns), collected into a bounded list; the study protocol needs it for deletion and listing. */
  keys?(ns: Ns, signal: AbortSignal): Promise<readonly string[]>;
  readonly limits: { readonly maxValueBytes: number; readonly keyPattern: string; readonly retention?: Readonly<Partial<Record<ProposedDataClass, number>>> };
}

/** Data class of a study record by its logical key. Unknown prefixes fail closed (most protective class). */
export function dataClassOf(storeKey: string): ProposedDataClass {
  const k = decodeStoreKey(storeKey);
  if (k === null) throw invalid('store key');
  if (k.startsWith('deck.')) return 'learning';
  if (k.startsWith('profile.') || k.startsWith('retention.')) return 'memory';
  if (k.startsWith('session.')) return 'transient';
  if (k.startsWith('meta.')) return 'preferences';
  return 'memory';
}

export function versionedFromI6(store: ProposedI6Store, options: { readonly signal?: AbortSignal } = {}): ProposedVersionedStore {
  const signal = options.signal ?? new AbortController().signal;
  // Opaque id ↔ local number, per key. Ids are compared for equality only, never parsed.
  const ids = new Map<string, { readonly byId: Map<string, number>; readonly byNum: Map<number, ProposedI6Read>; generation: number }>();
  let next = 1;
  const slot = (ns: Ns, key: string) => {
    const k = `${ns}/${key}`;
    let s = ids.get(k);
    if (s === undefined) { s = { byId: new Map(), byNum: new Map(), generation: 0 }; ids.set(k, s); }
    return s;
  };
  const intern = (ns: Ns, key: string, r: ProposedI6Read): number => {
    const s = slot(ns, key);
    s.generation = r.generation;
    const id = r.status === 'corrupt' ? `corrupt:${r.revision}` : r.status === 'absent' ? '' : r.id;
    let n = s.byId.get(id);
    if (n === undefined) { n = next++; s.byId.set(id, n); }
    s.byNum.set(n, r);
    return n;
  };
  const failed = (w: ProposedI6Write) => !w.ok;
  return {
    limits: { maxValueBytes: store.limits.maxValueBytes, keyPattern: store.limits.keyPattern, retainedRevisions: 1 },
    async read(ns, key) {
      const r = await store.read(ns, key, signal);
      if (r.status === 'absent') { slot(ns, key).generation = r.generation; return { status: 'absent' }; }
      const revision = intern(ns, key, r);
      if (r.status === 'ok') return { status: 'ok', revision, value: r.value };
      return r.status === 'deleted' ? { status: 'deleted', revision } : { status: 'corrupt', revision };
    },
    async compareAndSet(ns, key, expected, value) {
      const cls = dataClassOf(key);
      const s = slot(ns, key);
      if (value !== null && value.byteLength > store.limits.maxValueBytes) throw new StudyError('LIMIT_EXCEEDED', 'study limit exceeded: record size', { limit: store.limits.maxValueBytes });
      const seen: ProposedI6Read | undefined = expected === 0 ? undefined : s.byNum.get(expected);
      if (expected !== 0 && seen === undefined) return false; // a revision this adapter never read: refuse
      if (seen === undefined || seen.status === 'deleted') {
        if (value === null) return seen !== undefined; // deleting what is already deleted/absent
        return !failed(await store.create(ns, key, cls, seen?.generation ?? s.generation, value, signal));
      }
      if (seen.status !== 'ok') return false; // corrupt records are never overwritten by an update
      if (value === null) return !failed(await store.remove(ns, key, cls, seen.id, signal));
      return !failed(await store.replace(ns, key, cls, seen.id, value, signal));
    },
    async keys(ns) {
      if (store.keys === undefined) throw new StudyError('UNSUPPORTED', 'the store cannot list keys (K-1 requirement R-K1-4)');
      return store.keys(ns, signal);
    },
    async purgeOlder(ns, key, keep) {
      const r = await store.read(ns, key, signal);
      if (r.status !== 'ok') return; // deletion already removes older revisions and backups (ST-4)
      if (intern(ns, key, r) !== keep) return; // someone wrote since: their write is current, leave it
      await store.redact(ns, key, dataClassOf(key), r.id, r.value, signal);
    },
  };
}
