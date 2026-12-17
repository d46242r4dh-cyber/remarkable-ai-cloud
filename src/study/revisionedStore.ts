// Compare-and-set over TODAY's store contract (Agent 4, production readiness batch).
//
// Agent 5's CC-2 proposal says the store's create-if-absent is "the only operation that decides
// between concurrent writers", and that "a record that more than one process writes needs a
// compare-and-set protocol built on" it. This module is that protocol, written as an implementation
// of the proposed K-1 interface (`ProposedVersionedStore`). The integrator binds the store's creation
// primitive and passes it in as `create`; study code never names it (study boundary test).
// Nothing here is enabled by default: the engine uses it only with `storeLayout: { kind: 'production' }`.
//
// Layout. Every key it writes meets the CC-2 caller rule ^[a-z0-9][a-z0-9_-]{0,127}$.
// - A record is a chain of immutable revision slots `<key>_<epoch>-<n>`. `key` is an encoded store
//   key (it never contains '_'), `epoch` the deletion epoch and `n` the revision within it. The
//   current revision is the highest slot of the current epoch. A slot is only ever created with
//   `create`, so exactly one writer wins each revision (R-K1-1).
// - A slot starts with one header line: its kind (data, deletion or epoch marker) and the lineage of
//   the last 16 revisions (tokens derived from the parent's token and the slot's content). After
//   creating a slot the writer checks the chain: its slot must be the newest, or the newest slot's
//   lineage must contain it (another process has already built on it). Otherwise the create landed
//   on a slot that had already been pruned (a late writer); the write is refused and removed.
// - After a successful write the record's older slots are deleted, so a rewrite or a deletion
//   removes the older content from this layer (R-K1-2; the store's own backups are Agent 1's).
// - A deletion is a content-free deletion slot: the record then reads as deleted.
// - Delete-all (`purge`) creates the marker `epoch_<E+1>` in 'learning-memory'. From that moment
//   every slot of an older epoch is invisible, so deletion is atomic, and a writer that read the old
//   epoch is refused (its expected revision names the old epoch). Older slots, and records of the
//   plain layout, are then removed physically. Slots newer than the newest marker mean a marker
//   was lost: reported as STORAGE_CORRUPT, never silent (R-K1-6 for the marker).
//
// Known limits (HANDOFF_K1_STORAGE.md §7):
// - A process that dies between creating a slot and checking it can leave content that is never
//   visible; the next purge removes it (R-K1-3: only a guarded write closes this).
// - Lineage covers 16 revisions. If more than 15 writes by other processes land on the same record
//   between a writer's create and its check, a write that was kept is reported as not written.
// - Today's contract has no prefix listing, so each operation lists the namespace; a deleted record
//   keeps one content-free slot (its key name) until the next purge.
// - Revisions: epoch below 2^21, n below 2^32. Keys at most 109 characters before the suffix.

import type { ProposedReadResult, ProposedVersionedStore } from './contractAdapters.ts';
import { StudyError, invalid } from './errors.ts';
import type { StudyStore } from './storage.ts';
import { decodeStoreKey } from './storeKeys.ts';

type Ns = 'study' | 'learning-memory';
const LM: Ns = 'learning-memory';

/** Create-if-absent bound by the integrator: true only for the one caller that created the key. */
export type CreateIfAbsent = (ns: Ns, key: string, value: Uint8Array) => Promise<boolean>;

/** Revision numbers are `epoch * REVISION_EPOCH_SPAN + n`. */
export const REVISION_EPOCH_SPAN = 2 ** 32;
const MAX_EPOCH = 2 ** 21 - 1;
const MAX_BASE = 109;
const LINEAGE = 16;
const RETRIES = 8;
const HEADER_LIMIT = 1024;
/** Largest value this layer accepts: the proposed 4 MiB store limit minus room for the header. */
export const REVISIONED_MAX_VALUE_BYTES = 4 * 1024 * 1024 - HEADER_LIMIT;

const BASE_RE = /^[a-z0-9][a-z0-9-]*$/;
const SLOT_RE = /^([a-z0-9][a-z0-9-]*)_(0|[1-9][0-9]{0,6})-([1-9][0-9]{0,9})$/;
const MARKER_RE = /^epoch_([1-9][0-9]{0,6})$/;
const TOKEN_RE = /^[1-9][0-9]{0,9}\.[0-9a-f]{16}$/;

export interface PrivateRevisionedStore extends ProposedVersionedStore {
  /** The deletion epoch a revision belongs to. */
  epochOf(revision: number): number;
  /** The current deletion epoch (0 before the first purge). */
  currentEpoch(): Promise<number>;
  /**
   * Delete-all: starts a new deletion epoch, then removes older slots, plain-layout records of
   * 'learning-memory', and the 'study' records `ownsStudyKey` accepts (it receives logical keys).
   * Rejects (for example when cancelled) before reporting removal; logical deletion has then
   * already happened and a repeated purge finishes the removal.
   */
  purge(ownsStudyKey: (logicalKey: string) => boolean, signal?: AbortSignal): Promise<{ readonly epoch: number; readonly removed: number }>;
}

/** True for the deletion-epoch marker keys this layout writes in 'learning-memory'. */
export function isEpochMarkerKey(key: string): boolean {
  return typeof key === 'string' && MARKER_RE.test(key);
}

/** A revision slot's parts, or null for any other key. */
export function parseRevisionKey(key: string): { readonly base: string; readonly epoch: number; readonly n: number } | null {
  if (typeof key !== 'string' || key.length > 128) return null;
  const m = SLOT_RE.exec(key);
  if (m === null) return null;
  const epoch = Number(m[2]), n = Number(m[3]);
  return epoch <= MAX_EPOCH && n < REVISION_EPOCH_SPAN ? { base: m[1]!, epoch, n } : null;
}

const te = new TextEncoder();
const td = new TextDecoder('utf-8', { fatal: true });
type Kind = 'd' | 't' | 'e';
interface Slot { readonly kind: Kind; readonly lineage: readonly string[]; readonly payload: Uint8Array }

function encodeSlot(kind: Kind, lineage: readonly string[], payload: Uint8Array | null): Uint8Array {
  const head = te.encode(`sr1 ${kind} ${lineage.join(' ')}\n`);
  const out = new Uint8Array(head.length + (payload?.length ?? 0));
  out.set(head, 0);
  if (payload !== null) out.set(payload, head.length);
  return out;
}

function decodeSlot(bytes: Uint8Array): Slot | null {
  const nl = bytes.indexOf(10);
  if (nl < 0 || nl > HEADER_LIMIT) return null;
  let line: string;
  try { line = td.decode(bytes.subarray(0, nl)); } catch { return null; }
  const parts = line.split(' ');
  const kind = parts[1];
  if (parts[0] !== 'sr1' || (kind !== 'd' && kind !== 't' && kind !== 'e') || parts.length < 3 || parts.length > 2 + LINEAGE) return null;
  const lineage = parts.slice(2);
  if (!lineage.every((t) => TOKEN_RE.test(t))) return null;
  if (kind !== 'd' && nl + 1 !== bytes.length) return null; // deletion and marker slots carry no content
  return { kind, lineage, payload: bytes.slice(nl + 1) };
}

/** 64-bit FNV-1a (two lanes) over a text prefix and bytes: lineage tokens, not security. */
function digest(prefix: string, payload: Uint8Array | null): string {
  let a = 0x811c9dc5, b = 0x050c5d1f;
  const step = (c: number) => { a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x01000193) >>> 0; };
  for (let i = 0; i < prefix.length; i++) { const c = prefix.charCodeAt(i); step(c & 0xff); step(c >>> 8); }
  if (payload !== null) for (let i = 0; i < payload.length; i++) step(payload[i]!);
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

const slotKey = (base: string, epoch: number, n: number): string => `${base}_${epoch}-${n}`;
function checkKey(key: string): void {
  if (typeof key !== 'string' || key.length > MAX_BASE || !BASE_RE.test(key)) throw invalid('store key');
}
function lostMarker(): StudyError {
  return new StudyError('STORAGE_CORRUPT', 'stored study data is inconsistent: a deletion record is missing');
}
function busy(): StudyError {
  return new StudyError('CONFLICT', 'learning data kept changing in another process (retry)', { field: 'store' });
}

/** The current epoch from listings: the newest marker; a newer slot means a lost marker. */
function epochFrom(lmKeys: readonly string[], otherKeys: readonly string[]): number {
  let epoch = 0;
  for (const k of lmKeys) { const m = MARKER_RE.exec(k); if (m !== null) epoch = Math.max(epoch, Number(m[1])); }
  for (const list of [lmKeys, otherKeys]) {
    for (const k of list) { const s = parseRevisionKey(k); if (s !== null && s.epoch > epoch) throw lostMarker(); }
  }
  return epoch;
}

function headOf(keys: readonly string[], base: string, epoch: number): number {
  let head = 0;
  for (const k of keys) { const s = parseRevisionKey(k); if (s !== null && s.base === base && s.epoch === epoch && s.n > head) head = s.n; }
  return head;
}

export function versionedFromPrivateStore(store: StudyStore, create: CreateIfAbsent, options: { readonly maxValueBytes?: number } = {}): PrivateRevisionedStore {
  if (typeof create !== 'function') throw invalid('store creation binding');
  const maxValueBytes = Math.min(options.maxValueBytes ?? REVISIONED_MAX_VALUE_BYTES, REVISIONED_MAX_VALUE_BYTES);

  async function listing(ns: Ns): Promise<{ readonly keys: readonly string[]; readonly epoch: number }> {
    const keys = await store.keys(ns);
    const epoch = ns === LM ? epochFrom(keys, []) : epochFrom(await store.keys(LM), keys);
    return { keys, epoch };
  }

  /** After creating slot n: is it part of the record's chain? Returns the listing it saw. */
  async function confirm(ns: Ns, key: string, epoch: number, n: number, token: string): Promise<{ readonly kept: boolean; readonly keys: readonly string[] }> {
    for (let i = 0; i < RETRIES; i++) {
      const now = await listing(ns);
      if (now.epoch !== epoch) return { kept: false, keys: now.keys };
      const head = headOf(now.keys, key, epoch);
      if (head < n) return { kept: false, keys: now.keys }; // removed by someone else
      const bytes = await store.get(ns, slotKey(key, epoch, head));
      if (bytes === null) continue; // pruned by an even newer write: look again
      const s = decodeSlot(bytes);
      const kept = s !== null && (head === n ? s.lineage[0] === token : s.lineage.includes(token));
      return { kept, keys: now.keys };
    }
    return { kept: false, keys: [] };
  }

  /** Removes the record's slots older than (epoch, n). A failure only delays removal to the next write. */
  async function prune(ns: Ns, key: string, epoch: number, n: number, keys: readonly string[]): Promise<void> {
    for (const k of keys) {
      const s = parseRevisionKey(k);
      if (s === null || s.base !== key || (s.epoch === epoch && s.n >= n) || s.epoch > epoch) continue;
      try { await store.delete(ns, k); } catch { /* the next successful write removes it */ }
    }
  }

  async function currentEpoch(): Promise<number> {
    return epochFrom(await store.keys(LM), []);
  }

  const vs: PrivateRevisionedStore = {
    limits: { maxValueBytes, keyPattern: '^[a-z0-9][a-z0-9-]{0,108}$', retainedRevisions: 0 },

    epochOf: (revision) => Math.floor(revision / REVISION_EPOCH_SPAN),
    currentEpoch,

    async read(ns, key, signal): Promise<ProposedReadResult> {
      checkKey(key);
      for (let i = 0; i < RETRIES; i++) {
        signal?.throwIfAborted();
        const { keys, epoch } = await listing(ns);
        const head = headOf(keys, key, epoch);
        if (head === 0) return epoch === 0 ? { status: 'absent' } : { status: 'deleted', revision: epoch * REVISION_EPOCH_SPAN };
        const bytes = await store.get(ns, slotKey(key, epoch, head));
        if (bytes === null) continue; // replaced or removed between listing and reading
        const s = decodeSlot(bytes);
        const revision = epoch * REVISION_EPOCH_SPAN + head;
        if (s === null || s.kind === 'e') return { status: 'corrupt', revision };
        return s.kind === 't' ? { status: 'deleted', revision } : { status: 'ok', revision, value: s.payload };
      }
      throw busy();
    },

    async compareAndSet(ns, key, expected, value, signal) {
      checkKey(key);
      if (!Number.isSafeInteger(expected) || expected < 0) throw invalid('revision');
      if (value !== null && value.byteLength > maxValueBytes) throw new StudyError('LIMIT_EXCEEDED', 'study limit exceeded: record size', { limit: maxValueBytes });
      const epoch = Math.floor(expected / REVISION_EPOCH_SPAN), n = expected % REVISION_EPOCH_SPAN;
      if (epoch > MAX_EPOCH || n + 1 >= REVISION_EPOCH_SPAN) throw invalid('revision');
      signal?.throwIfAborted();
      // 1. The record must be at `expected` now.
      const pre = await listing(ns);
      if (pre.epoch !== epoch || headOf(pre.keys, key, epoch) !== n) return false;
      let parent = `root.${epoch}`;
      let lineage: readonly string[] = [];
      if (n > 0) {
        const bytes = await store.get(ns, slotKey(key, epoch, n));
        if (bytes === null) return false; // replaced since the listing
        const p = decodeSlot(bytes);
        if (p === null || p.kind === 'e') parent = `corrupt.${epoch}.${n}`;
        else { parent = p.lineage[0]!; lineage = p.lineage; }
      }
      // 2. Create the next revision: exactly one writer can.
      const kind: Kind = value === null ? 't' : 'd';
      const token = `${n + 1}.${digest(`${parent}\u0000${kind}\u0000`, value)}`;
      const slot = slotKey(key, epoch, n + 1);
      signal?.throwIfAborted();
      if (!(await create(ns, slot, encodeSlot(kind, [token, ...lineage].slice(0, LINEAGE), value)))) return false;
      // 3. Check that the new slot is part of the chain (not a pruned slot re-created late).
      const check = await confirm(ns, key, epoch, n + 1, token);
      if (!check.kept) {
        try { await store.delete(ns, slot); } catch { /* removed by the next purge */ }
        return false;
      }
      // 4. Remove the older content.
      await prune(ns, key, epoch, n + 1, check.keys);
      return true;
    },

    async keys(ns) {
      for (let i = 0; i < RETRIES; i++) {
        const { keys, epoch } = await listing(ns);
        const heads = new Map<string, number>();
        for (const k of keys) { const s = parseRevisionKey(k); if (s !== null && s.epoch === epoch && s.n > (heads.get(s.base) ?? 0)) heads.set(s.base, s.n); }
        const live: string[] = [];
        let vanished = false;
        for (const [base, n] of heads) {
          const bytes = await store.get(ns, slotKey(base, epoch, n));
          if (bytes === null) { vanished = true; break; }
          if (decodeSlot(bytes)?.kind !== 't') live.push(base); // unreadable records are listed so they can be deleted
        }
        if (!vanished) return live.sort();
      }
      throw busy();
    },

    async purge(ownsStudyKey, signal) {
      signal?.throwIfAborted();
      const before = await currentEpoch();
      if (before >= MAX_EPOCH) throw new StudyError('LIMIT_EXCEEDED', 'study limit exceeded: deletion epochs', { limit: MAX_EPOCH });
      const next = before + 1;
      await create(LM, `epoch_${next}`, encodeSlot('e', [`${next}.${digest('epoch', null)}`], null));
      // Created here or by a concurrent purge: an epoch newer than `before` exists, so every older
      // slot is already invisible. What follows only removes content.
      const epoch = await currentEpoch();
      let removed = 0;
      for (const ns of [LM, 'study'] as const) {
        for (const k of await store.keys(ns)) {
          signal?.throwIfAborted();
          if (!removable(ns, k, epoch, ownsStudyKey)) continue;
          await store.delete(ns, k);
          removed++;
        }
      }
      return { epoch, removed };
    },
  };
  return vs;
}

function removable(ns: Ns, key: string, epoch: number, ownsStudyKey: (logicalKey: string) => boolean): boolean {
  if (ns === LM) {
    const m = MARKER_RE.exec(key);
    if (m !== null) return Number(m[1]) < epoch;
  }
  const s = parseRevisionKey(key);
  if (s !== null) {
    if (s.epoch >= epoch) return false; // written after the deletion record
    if (ns === LM) return true;
    const logical = decodeStoreKey(s.base);
    return logical !== null && ownsStudyKey(logical);
  }
  // Records of the plain layout: all of 'learning-memory' is Agent 4's; in 'study' only owned keys.
  return ns === LM ? true : ownsStudyKey(key);
}
