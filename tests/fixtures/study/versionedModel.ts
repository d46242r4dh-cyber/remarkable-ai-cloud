// SYNTHETIC test-only model of Agent 1's proposed K-1 VersionedStore (Agent 5 I2 §1).
// Not a production storage implementation: an in-memory map with per-key revisions,
// compare-and-set, tombstones, corruption injection, size limits and a pause hook that lets
// tests interleave simulated processes deterministically. Batch 5 adds, all optional:
// the proposed guarded compare-and-set, retained revisions with purgeOlder, key loss and
// rollback faults, crash-after-N-writes, and seeded jitter between store calls.
import type { ProposedGuard, ProposedReadResult, ProposedVersionedStore } from '../../../src/study/index.ts';
import { decodeStoreKey, encodeStoreKey } from '../../../src/study/index.ts';

/** Tests name records by their LOGICAL (dotted) key; the model stores encoded keys (S6-C05d). */
const logical = (k: string) => decodeStoreKey(k) ?? k;
const stored = (k: string) => { try { return encodeStoreKey(k); } catch { return k; } };

type Ns = 'study' | 'learning-memory';
export interface VersionedModel extends ProposedVersionedStore {
  corrupt(ns: Ns, key: string): void;
  /** Number of successful compare-and-set calls (for bounded-retry assertions). */
  readonly writes: number;
  /** Runs `hook` before the next compareAndSet whose LOGICAL key matches; the hook may await (pause). */
  beforeNextWrite(match: (ns: Ns, key: string) => boolean, hook: () => Promise<void>): void;
  /** Simulates a crash: every pending/next call fails until `restart()`. */
  crash(): void;
  /** The process dies right after `n` more successful writes (before it can do anything else). */
  crashAfterWrites(n: number): void;
  restart(): void;
  /** Fault injection: the key is physically lost (reads "absent"). */
  drop(ns: Ns, key: string): void;
  /** Fault injection: an older revision is put back (rollback). */
  restore(ns: Ns, key: string, r: ProposedReadResult): void;
  get(ns: Ns, key: string): ProposedReadResult;
  /** Every byte sequence the store still holds for a key, current and retained revisions, as text. */
  retainedText(ns: Ns, key: string): string;
  /** All live and retained bytes of the whole store, as text (what a disk reader could find). */
  everything(): string;
}

export interface ModelOptions {
  readonly maxValueBytes?: number;
  /** Offer the proposed atomic guarded compare-and-set. */
  readonly guarded?: boolean;
  /** Offer the proposed purgeOlder (retained revisions are otherwise kept, up to retainedRevisions). */
  readonly purge?: boolean;
  /** Seeded jitter: number of macrotask yields before each store call (simulated processes interleave). */
  readonly jitter?: () => number;
}

export function versionedModel(maxValueBytesOrOptions: number | ModelOptions = 262_144): VersionedModel {
  const o: ModelOptions = typeof maxValueBytesOrOptions === 'number' ? { maxValueBytes: maxValueBytesOrOptions } : maxValueBytesOrOptions;
  const maxValueBytes = o.maxValueBytes ?? 262_144;
  const retainedRevisions = 4;
  const data = new Map<string, ProposedReadResult>();
  const retained = new Map<string, Uint8Array[]>();
  const hooks: { match: (ns: Ns, key: string) => boolean; hook: () => Promise<void> }[] = [];
  const dec = new TextDecoder();
  let writes = 0;
  let down = false;
  let crashIn = -1;
  const yieldSome = async () => { const n = o.jitter?.() ?? 0; for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
  const revOf = (r: ProposedReadResult | undefined) => (r === undefined || r.status === 'absent' ? 0 : r.revision);
  function write(id: string, expected: number, value: Uint8Array | null): boolean {
    const cur = data.get(id);
    if (revOf(cur) !== expected) return false;
    if (cur !== undefined && cur.status === 'ok') retained.set(id, [...(retained.get(id) ?? []), cur.value].slice(-retainedRevisions));
    data.set(id, value === null ? { status: 'deleted', revision: expected + 1 } : { status: 'ok', revision: expected + 1, value: value.slice() });
    writes++;
    if (crashIn > 0 && --crashIn === 0) down = true; // the process stops right after this write
    return true;
  }
  const model = {
    limits: { maxValueBytes, keyPattern: '^[a-z0-9][a-z0-9_-]{0,127}$', retainedRevisions },
    get writes() { return writes; },
    async read(ns, key) { await yieldSome(); if (down) throw new Error('process stopped'); return data.get(`${ns}/${key}`) ?? { status: 'absent' }; },
    async compareAndSet(ns, key, expected, value) {
      const i = hooks.findIndex((h) => h.match(ns, logical(key)));
      if (i >= 0) { const [h] = hooks.splice(i, 1); await h!.hook(); }
      await yieldSome();
      if (down) throw new Error('process stopped');
      if (value !== null && value.byteLength > maxValueBytes) throw new Error('LIMIT');
      const ok = write(`${ns}/${key}`, expected, value);
      if (down) throw new Error('process stopped');
      return ok;
    },
    async keys(ns) { await yieldSome(); if (down) throw new Error('process stopped'); return [...data.entries()].filter(([k, v]) => k.startsWith(`${ns}/`) && v.status !== 'deleted').map(([k]) => k.slice(ns.length + 1)).sort(); },
    corrupt(ns, k) { const key = stored(k); const cur = data.get(`${ns}/${key}`); if (cur !== undefined && cur.status !== 'absent') data.set(`${ns}/${key}`, { status: 'corrupt', revision: cur.revision }); },
    beforeNextWrite(match, hook) { hooks.push({ match, hook }); },
    crash() { down = true; },
    crashAfterWrites(n) { crashIn = n; },
    restart() { down = false; crashIn = -1; },
    drop(ns, k) { data.delete(`${ns}/${stored(k)}`); },
    restore(ns, k, r) { data.set(`${ns}/${stored(k)}`, r); },
    get(ns, k) { return data.get(`${ns}/${stored(k)}`) ?? { status: 'absent' }; },
    retainedText(ns, k) {
      const id = `${ns}/${stored(k)}`;
      const cur = data.get(id);
      return [...(retained.get(id) ?? []), ...(cur !== undefined && cur.status === 'ok' ? [cur.value] : [])].map((b) => dec.decode(b)).join('\n');
    },
    everything() {
      return [...data.values()].filter((r) => r.status === 'ok').map((r) => dec.decode((r as { value: Uint8Array }).value)).join('\n') + '\n' +
        [...retained.values()].flat().map((b) => dec.decode(b)).join('\n');
    },
  } as VersionedModel;
  if (o.guarded === true) {
    model.compareAndSetGuarded = async (ns, key, expected, value, guards: readonly ProposedGuard[]) => {
      const i = hooks.findIndex((h) => h.match(ns, logical(key)));
      if (i >= 0) { const [h] = hooks.splice(i, 1); await h!.hook(); }
      await yieldSome();
      if (down) throw new Error('process stopped');
      if (value !== null && value.byteLength > maxValueBytes) throw new Error('LIMIT');
      // Atomic in this single-threaded model: no await between the guard check and the write.
      if (guards.some((g) => revOf(data.get(`${g.ns}/${g.key}`)) !== g.revision)) return false;
      const ok = write(`${ns}/${key}`, expected, value);
      if (down) throw new Error('process stopped');
      return ok;
    };
  }
  if (o.purge === true) {
    model.purgeOlder = async (ns, key, keep) => {
      await yieldSome();
      if (down) throw new Error('process stopped');
      if (revOf(data.get(`${ns}/${key}`)) >= keep) retained.delete(`${ns}/${key}`);
    };
  }
  return model;
}

/** A promise with an external resolver, for deterministic interleavings. */
export function gate(): { promise: Promise<void>; open(): void } {
  let open!: () => void;
  const promise = new Promise<void>((r) => { open = r; });
  return { promise, open };
}

/** Small seeded generator for jitter (tests only). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}
