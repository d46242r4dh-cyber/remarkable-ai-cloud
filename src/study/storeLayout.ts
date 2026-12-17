// Opt-in production store layout for the study engine (Agent 4, production readiness batch).
//
// `createStudyEngine({ store, storeLayout: { kind: 'production', create } })` runs the engine on
// compare-and-set over today's store contract (revisionedStore.ts). The integrator supplies
// `create`, bound to the store's create-if-absent primitive; study code never names it.
// - I8-K1: logical keys ('scope.<scope>', 'deck.<scope>', ...) are encoded with encodeStoreKey and
//   stored as revision slots, so every stored key meets the CC-2 caller rule.
// - Each write is a compare-and-set against the revision the locked section FIRST read for that
//   key (or the current revision for a write without a read). A write by another process in between
//   is refused with CONFLICT (field 'store'); operations that only add (cards, events, a new
//   session) then run again from fresh reads (withStoreRetry). Edits of a deck handle loaded earlier
//   are not retried: a stale handle stays a CONFLICT (S6-G05).
// - All reads of a section must come from one deletion epoch. When another process deletes
//   everything in between, the section's writes are refused, so nothing read before the deletion is
//   written after it (S6-G11).
// - Memory off in another process: a write of a section that read the memory switch is refused when
//   the switch changed, and undone when it changed just after the write (the casStorage protocol's
//   memory-off check). Deletions are never refused or undone by it.
// - Delete-all starts a new deletion epoch, which deletes everything at once, then removes the
//   content (revisionedStore.ts `purge`).
// The default stays the plain layout: other agents' tests read plain keys, and production storage is
// not enabled before its approvals and gates (OD-2, R-K1-8). Known limits: HANDOFF_K1_STORAGE.md §7.

import type { ProposedReadResult } from './contractAdapters.ts';
import { StudyError, invalid } from './errors.ts';
import type { CreateIfAbsent, PrivateRevisionedStore } from './revisionedStore.ts';
import { isEpochMarkerKey, parseRevisionKey, versionedFromPrivateStore } from './revisionedStore.ts';
import type { StudyStore } from './storage.ts';
import { isOwnedStudyKey, registerLayoutHooks, storeConflict } from './storage.ts';
import { decodeStoreKey, encodeStoreKey } from './storeKeys.ts';

type Ns = 'study' | 'learning-memory';

/** Production layout: compare-and-set with conforming keys. `create` is the integrator's binding. */
export interface ProductionStoreLayout { readonly kind: 'production'; readonly create: CreateIfAbsent }
export type StoreLayout = { readonly kind: 'plain' } | ProductionStoreLayout;

const wrappers = new WeakMap<object, StudyStore>();
const layoutStores = new WeakSet<object>();

/**
 * The store the engine uses for `layout`. Plain (the default) returns `store` itself. Production
 * returns one wrapper per store object, so engines sharing a store object also share its lock and
 * deletion generation, as with the plain layout; another store object is another process.
 */
export function studyStoreFor(store: StudyStore, layout?: StoreLayout): StudyStore {
  if (layout === undefined || layout.kind === 'plain') return store;
  if (typeof layout !== 'object' || layout.kind !== 'production' || typeof layout.create !== 'function') throw invalid('store layout');
  if (layoutStores.has(store)) return store;
  const existing = wrappers.get(store);
  if (existing !== undefined) return existing;
  const wrapper = productionStore(versionedFromPrivateStore(store, layout.create));
  wrappers.set(store, wrapper);
  layoutStores.add(wrapper);
  return wrapper;
}

/**
 * Logical keys of the stored records in `ns`, for either layout: plain keys as they are, and the
 * decoded keys of live production-layout records. Lets tests and tools check what is stored
 * without knowing the layout (a raw `startsWith('session.')` filter is vacuous on the production layout).
 */
export async function storedLogicalKeys(store: StudyStore, ns: Ns): Promise<string[]> {
  const raw = await store.keys(ns);
  const plain = raw.filter((k) => parseRevisionKey(k) === null && !(ns === 'learning-memory' && isEpochMarkerKey(k)));
  if (plain.length === raw.length) return [...plain].sort();
  const readOnly = versionedFromPrivateStore(store, async () => { throw new StudyError('INVALID_INPUT', 'read-only store view'); });
  const live = (await readOnly.keys(ns)).map((k) => decodeStoreKey(k)).filter((k): k is string => k !== null);
  return [...plain, ...live].sort();
}

/** What a section first read for a key: its revision and value (the value a compensation puts back). */
interface Observed { readonly rev: number; readonly value: Uint8Array | null }
interface Section { epoch: number | null; stale: boolean; readonly observed: Map<string, Observed> }
const revOf = (r: ProposedReadResult): number => (r.status === 'absent' ? 0 : r.revision);
const RETRIES = 4;
// The memory switch (memory.ts SETTINGS_KEY). A section that read it decided what to store from it.
const SWITCH_KEY = encodeStoreKey('settings');

function productionStore(vs: PrivateRevisionedStore): StudyStore {
  // At most one locked section runs at a time per store object (withStoreLock). Operations outside
  // a section are single compare-and-set steps. A read from outside a section that lands in one can
  // only make the section's expected revision older (first read wins): a spurious CONFLICT at worst.
  let section: Section | null = null;
  const id = (ns: string, key: string) => `${ns}/${key}`;
  const SWITCH = id('learning-memory', SWITCH_KEY);

  // Memory-off guard, as in the casStorage protocol: a write of a section that read the memory switch
  // lands only while the switch is still at the revision the section read. Checked before writing
  // (refused, nothing written) and after (the write is undone if nobody built on it). Deletions are
  // never checked or undone. A process that dies between its write and the second check leaves the
  // write after memory-off: only a guarded write closes that (R-K1-3).
  async function switchUnchanged(s: Section | null, target: string): Promise<boolean> {
    const seen = s?.observed.get(SWITCH);
    if (seen === undefined || target === SWITCH) return true;
    return revOf(await vs.read('learning-memory', SWITCH_KEY)) === seen.rev;
  }

  function noteEpoch(rev: number): void {
    if (section === null) return;
    const e = vs.epochOf(rev);
    if (section.epoch === null) section.epoch = e;
    else if (section.epoch !== e) section.stale = true; // deleted in another process since this section began reading
  }
  function refuseIfStale(): void {
    if (section?.stale === true) throw storeConflict();
  }
  async function currentRevision(ns: Ns, key: string): Promise<ProposedReadResult> {
    const r = await vs.read(ns, key);
    noteEpoch(revOf(r));
    refuseIfStale();
    return r;
  }

  const store: StudyStore = {
    async get(ns, logical) {
      const key = encodeStoreKey(logical);
      const r = await vs.read(ns as Ns, key);
      noteEpoch(revOf(r));
      if (section !== null && !section.observed.has(id(ns, key))) section.observed.set(id(ns, key), { rev: revOf(r), value: r.status === 'ok' ? r.value : null });
      if (r.status === 'corrupt') throw new StudyError('STORAGE_CORRUPT', 'stored study record is unreadable');
      return r.status === 'ok' ? r.value : null;
    },
    async put(ns, logical, value) {
      const key = encodeStoreKey(logical);
      const target = id(ns, key);
      refuseIfStale();
      const s = section;
      if (!(await switchUnchanged(s, target))) throw storeConflict();
      let before = s?.observed.get(target);
      if (before !== undefined) {
        if (!(await vs.compareAndSet(ns as Ns, key, before.rev, value))) throw storeConflict();
      } else {
        // Written without being read in this section: the current revision, retried (last writer wins).
        for (let i = 0; i < RETRIES && before === undefined; i++) {
          const r = await currentRevision(ns as Ns, key);
          if (await vs.compareAndSet(ns as Ns, key, revOf(r), value)) before = { rev: revOf(r), value: r.status === 'ok' ? r.value : null };
        }
        if (before === undefined) throw storeConflict();
      }
      const ours = before.rev + 1;
      s?.observed.set(target, { rev: ours, value });
      if (!(await switchUnchanged(s, target).catch(() => false))) {
        // Put back what was there, unless another process has already replaced our write.
        await vs.compareAndSet(ns as Ns, key, ours, before.value).catch(() => false);
        throw storeConflict();
      }
    },
    async delete(ns, logical) {
      const key = encodeStoreKey(logical);
      refuseIfStale();
      for (let i = 0; i < RETRIES; i++) {
        const r = await currentRevision(ns as Ns, key);
        if (r.status === 'absent' || r.status === 'deleted') return;
        if (await vs.compareAndSet(ns as Ns, key, r.revision, null)) { section?.observed.set(id(ns, key), { rev: r.revision + 1, value: null }); return; }
      }
      throw storeConflict();
    },
    async keys(ns) {
      return (await vs.keys(ns as Ns)).map((k) => decodeStoreKey(k)).filter((k): k is string => k !== null).sort();
    },
  };
  registerLayoutHooks(store, {
    begin() { section = { epoch: null, stale: false, observed: new Map() }; },
    end() { section = null; },
    async purge(signal) {
      const r = await vs.purge(isOwnedStudyKey, signal);
      // The section that deleted continues in the new epoch (disable writes the off setting next).
      if (section !== null) { section.epoch = r.epoch; section.stale = false; section.observed.clear(); }
      return r;
    },
  });
  return store;
}
