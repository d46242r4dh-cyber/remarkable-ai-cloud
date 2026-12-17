// Agent 5 (I6) REFERENCE MODEL, test-only. Not production code, not a shared contract and not a
// competing store. It extends the I2 versioned-store model (versionedStore.ts, kept unchanged) with
// the I6 storage-contract proposals (I6-CONTRACT-STORAGE.md), so they are executable:
//   - opaque revision ids: generation, revision number, content digest and writer
//   - compare-and-set on a revision id, and put-if-absent bound to an observed generation
//   - durable deletion generations: a stale writer that observed an older generation is rejected,
//     even after every revision record of the key has been purged
//   - content-removing rewrites (purge and redact) that also remove backups holding old content
//   - per-class revision retention (C-S3-3) and per-class backup retention
//   - corruption is reported, never skipped; repair is an explicit owner-authorized action
//   - crash recovery that completes interrupted deletions and never publishes temporary files
//   - durable lock high-water marks: an epoch below the mark (a rollback) fails closed
// Agent 1 (storage) and Agent 4 (learning storage) own production behaviour. Agent 6 verifies it.
import { createHash } from 'node:crypto';
import { SimFs, CrashError, StoreError, isWindowsSafeKey, MAX_VALUE_BYTES } from './versionedStore.ts';

export { SimFs, CrashError, StoreError, isWindowsSafeKey };

const enc = new TextEncoder();
const dec = new TextDecoder();
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');

/** Data classes with their proposed backup retention (number of backup copies; 0 = never backed up). */
export const RETENTION = {
  'ledger': 8,           // response ledger and delivery journal: audit trail, no content beyond ids and digests
  'lock': 4,             // lock state and epochs
  'learning': 4,         // Agent 4 learning records (owner-approved content)
  'preferences': 2,
  'memory': 0,           // conversation memory: never backed up, so deletion is complete
  'transient': 0,        // recognition caches, rendered previews
} as const;
export type DataClass = keyof typeof RETENTION;
/**
 * Revisions kept in the store per class (C-S3-3, H-31): non-learning classes keep the current revision
 * plus 3; learning, memory and transient data keep only the current revision. Publication itself is
 * non-destructive in every class: the new revision is created exclusively BEFORE an older one is removed.
 */
export const REVISIONS: Readonly<Record<DataClass, number>> = { ledger: 4, lock: 4, preferences: 4, learning: 1, memory: 1, transient: 1 };

/** Opaque to callers: they compare revision ids for equality only, never parse them. */
export type RevisionId = string;
const revId = (gen: number, rev: number, digest: string, writer: string) => `g${gen}.r${rev}.${digest.slice(0, 16)}.${writer}`;

type Kind = 'value' | 'tombstone' | 'redaction';
interface Header { key: string; cls: DataClass; gen: number; rev: number; prev: string | null; kind: Kind; writer: string; length: number; sha256: string }

export type Read =
  | { status: 'absent'; generation: number }
  | { status: 'deleted'; generation: number; id: RevisionId }
  | { status: 'ok'; generation: number; id: RevisionId; value: Uint8Array }
  | { status: 'corrupt'; generation: number; revision: number };

export type WriteResult =
  | { ok: true; id: RevisionId }
  | { ok: false; reason: 'conflict' | 'stale-generation' | 'lost-race' };

export type StoreFault = 'crash-after-temp-write' | 'torn-publish' | 'crash-after-tombstone' | 'crash-after-generation';

export class ContractStoreModel {
  readonly fs: SimFs;
  readonly writer: string;
  private temps = 0;
  /** Interleaving point for race tests: runs after validation, before the exclusive publish. */
  beforePublish: (() => void) | null = null;

  constructor(fs: SimFs, writer: string) {
    if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(writer)) throw new StoreError('INVALID_WRITER', 'invalid writer id');
    this.fs = fs; this.writer = writer;
  }

  // ---- layout ---------------------------------------------------------------
  private revs(key: string): number[] {
    return this.fs.list(`v/${key}/`).map((p) => Number(p.slice(`v/${key}/`.length))).filter(Number.isSafeInteger).sort((a, b) => a - b);
  }
  /** Durable generation: the highest exclusive-created marker g/<key>/<n>. Markers are never removed. */
  generation(key: string): number {
    const gs = this.fs.list(`g/${key}/`).map((p) => Number(p.slice(`g/${key}/`.length))).filter(Number.isSafeInteger);
    return gs.length === 0 ? 0 : Math.max(...gs);
  }
  private parse(key: string, rev: number): Header & { body: Uint8Array } | null {
    const raw = this.fs.read(`v/${key}/${rev}`);
    if (raw === null) return null;
    const nl = raw.indexOf(10);
    if (nl < 0) return null;
    let h: Header;
    try { h = JSON.parse(dec.decode(raw.subarray(0, nl))) as Header; } catch { return null; }
    const body = raw.subarray(nl + 1);
    if (h.key !== key || h.rev !== rev || body.length !== h.length || sha(body) !== h.sha256) return null;
    if (h.kind !== 'value' && h.kind !== 'tombstone' && h.kind !== 'redaction') return null;
    if (!(h.cls in RETENTION)) return null;
    const before = rev > 1 ? this.fs.read(`v/${key}/${rev - 1}`) : null;
    if (before !== null && h.prev !== sha(before)) return null;
    return { ...h, body: body.slice() };
  }

  read(key: string): Read {
    if (!isWindowsSafeKey(key)) throw new StoreError('INVALID_KEY', 'invalid key');
    const generation = this.generation(key);
    const revs = this.revs(key);
    if (revs.length === 0) return { status: 'absent', generation };
    const top = revs[revs.length - 1]!;
    const h = this.parse(key, top);
    if (h === null) return { status: 'corrupt', generation, revision: top };
    const id = revId(h.gen, h.rev, h.sha256, h.writer);
    // A record from an older generation than the durable marker is a rollback or an interrupted
    // deletion: it is never served as current data.
    if (h.gen < generation) return { status: 'deleted', generation, id };
    if (h.kind === 'tombstone') return { status: 'deleted', generation, id };
    return { status: 'ok', generation, id, value: h.body };
  }

  // ---- writes -----------------------------------------------------------------
  private publish(key: string, cls: DataClass, gen: number, rev: number, kind: Kind, body: Uint8Array, fault?: StoreFault): WriteResult {
    const prevRaw = rev > 1 ? this.fs.read(`v/${key}/${rev - 1}`) : null;
    const h: Header = { key, cls, gen, rev, prev: prevRaw === null ? null : sha(prevRaw), kind, writer: this.writer, length: body.length, sha256: sha(body) };
    const record = new Uint8Array([...enc.encode(JSON.stringify(h) + '\n'), ...body]);
    const temp = `tmp/${this.writer}-${++this.temps}`;
    if (!this.fs.createExclusive(temp, record)) throw new StoreError('TEMP_EXISTS', 'temp collision');
    if (fault === 'crash-after-temp-write') throw new CrashError();
    this.beforePublish?.();
    const published = this.fs.createExclusive(`v/${key}/${rev}`, fault === 'torn-publish' ? record.subarray(0, record.length - 2) : record);
    if (fault === 'torn-publish') throw new CrashError();
    this.fs.remove(temp);
    if (!published) return { ok: false, reason: 'lost-race' };
    this.prune(key, rev, cls);
    return { ok: true, id: revId(gen, rev, h.sha256, this.writer) };
  }

  private topRev(key: string): number { const r = this.revs(key); return r.length === 0 ? 0 : r[r.length - 1]!; }

  /** CAS: expected is the revision id the caller read. Anything else changed since: conflict. */
  compareAndSet(key: string, cls: DataClass, expected: RevisionId, value: Uint8Array, fault?: StoreFault): WriteResult {
    this.checkWrite(key, value);
    const cur = this.read(key);
    if (cur.status === 'corrupt') throw new StoreError('CORRUPT', 'current revision is corrupt; explicit repair required');
    if (cur.status === 'absent') return { ok: false, reason: 'conflict' };
    if (!expected.startsWith(`g${cur.generation}.`)) return { ok: false, reason: 'stale-generation' };
    if (cur.id !== expected) return { ok: false, reason: 'conflict' };
    return this.publish(key, cls, cur.generation, this.topRev(key) + 1, 'value', value, fault);
  }

  /**
   * Put-if-absent, bound to the generation the caller observed while the key was absent or deleted.
   * A writer that observed generation n cannot create the key after a deletion moved it to n+1.
   */
  putIfAbsent(key: string, cls: DataClass, observedGeneration: number, value: Uint8Array, fault?: StoreFault): WriteResult {
    this.checkWrite(key, value);
    const cur = this.read(key);
    if (cur.status === 'corrupt') throw new StoreError('CORRUPT', 'current revision is corrupt; explicit repair required');
    if (cur.generation !== observedGeneration) return { ok: false, reason: 'stale-generation' };
    if (cur.status === 'ok') return { ok: false, reason: 'conflict' };
    return this.publish(key, cls, cur.generation, this.topRev(key) + 1, 'value', value, fault);
  }

  private checkWrite(key: string, value: Uint8Array): void {
    if (!isWindowsSafeKey(key)) throw new StoreError('INVALID_KEY', 'invalid key');
    if (value.length > MAX_VALUE_BYTES) throw new StoreError('LIMIT', 'value too large');
  }

  /**
   * Deletion: (1) tombstone revision, (2) generation marker n+1, (3) removal of every older revision
   * and of every backup of the key. A crash between steps is completed by recover().
   */
  delete(key: string, cls: DataClass, expected: RevisionId, fault?: StoreFault): WriteResult {
    const cur = this.read(key);
    if (cur.status === 'corrupt') throw new StoreError('CORRUPT', 'current revision is corrupt; explicit repair required');
    if (cur.status === 'absent' || cur.id !== expected) return { ok: false, reason: cur.status !== 'absent' && !expected.startsWith(`g${cur.generation}.`) ? 'stale-generation' : 'conflict' };
    const r = this.publish(key, cls, cur.generation, this.topRev(key) + 1, 'tombstone', new Uint8Array(0));
    if (!r.ok) return r;
    if (fault === 'crash-after-tombstone') throw new CrashError();
    this.fs.createExclusive(`g/${key}/${cur.generation + 1}`, new Uint8Array(0));
    if (fault === 'crash-after-generation') throw new CrashError();
    this.removeHistory(key, true);
    return r;
  }

  /** Content-removing rewrite: replaces the value and removes every older revision and backup. */
  redact(key: string, cls: DataClass, expected: RevisionId, replacement: Uint8Array): WriteResult {
    const cur = this.read(key);
    if (cur.status !== 'ok' || cur.id !== expected) return { ok: false, reason: 'conflict' };
    const r = this.publish(key, cls, cur.generation, this.topRev(key) + 1, 'redaction', replacement);
    if (r.ok) this.removeHistory(key, true);
    return r;
  }

  private removeHistory(key: string, backups: boolean): void {
    const revs = this.revs(key);
    for (const r of revs.slice(0, -1)) this.fs.remove(`v/${key}/${r}`);
    if (backups) for (const p of this.fs.list(`b/`)) if (p.split('/')[2] === key) this.fs.remove(p);
  }

  private prune(key: string, top: number, cls: DataClass): void {
    const keep = REVISIONS[cls];
    for (const r of this.revs(key)) if (r <= top - keep) this.fs.remove(`v/${key}/${r}`);
  }

  // ---- backups ----------------------------------------------------------------
  /** Copy the current record to b/<class>/<key>/<rev>. Classes with retention 0 are never backed up. */
  backup(key: string, cls: DataClass): boolean {
    if (RETENTION[cls] === 0) return false;
    const top = this.topRev(key);
    const raw = top === 0 ? null : this.fs.read(`v/${key}/${top}`);
    if (raw === null || this.parse(key, top) === null) return false;    // never back up corrupt data
    this.fs.files.set(`b/${cls}/${key}/${top}`, raw.slice());
    const all = this.fs.list(`b/${cls}/${key}/`).map((p) => Number(p.split('/')[3])).sort((a, b) => a - b);
    for (const r of all.slice(0, Math.max(0, all.length - RETENTION[cls]))) this.fs.remove(`b/${cls}/${key}/${r}`);
    return true;
  }
  backups(key: string): string[] { return this.fs.list('b/').filter((p) => p.split('/')[2] === key); }

  /**
   * Explicit repair of a corrupt top revision. Requires an owner authorization id. 'restore-backup'
   * republishes the newest valid backup of the CURRENT generation as a new revision (never an older
   * generation: that would resurrect deleted data); 'tombstone' marks the key deleted.
   */
  repair(key: string, cls: DataClass, action: 'restore-backup' | 'tombstone', ownerAuthorizationId: string): WriteResult {
    if (!/^[a-z0-9][a-z0-9_-]{7,63}$/.test(ownerAuthorizationId)) throw new StoreError('UNAUTHORIZED', 'owner authorization required');
    const cur = this.read(key);
    if (cur.status !== 'corrupt') return { ok: false, reason: 'conflict' };
    const gen = cur.generation;
    const corruptRev = cur.revision;
    this.fs.remove(`v/${key}/${corruptRev}`);                           // quarantine (modelled as removal)
    this.fs.files.set(`q/${key}/${corruptRev}`, new Uint8Array(0));     // keep evidence that a repair happened
    if (action === 'tombstone') return this.publish(key, cls, gen, corruptRev, 'tombstone', new Uint8Array(0));
    const candidates = this.fs.list(`b/${cls}/${key}/`).map((p) => Number(p.split('/')[3])).sort((a, b) => b - a);
    for (const r of candidates) {
      const raw = this.fs.read(`b/${cls}/${key}/${r}`)!;
      const nl = raw.indexOf(10);
      let h: Header;
      try { h = JSON.parse(dec.decode(raw.subarray(0, nl))) as Header; } catch { continue; }
      const body = raw.subarray(nl + 1);
      if (h.gen !== gen || h.kind !== 'value' || sha(body) !== h.sha256) continue;
      return this.publish(key, cls, gen, corruptRev, 'value', body.slice());
    }
    return this.publish(key, cls, gen, corruptRev, 'tombstone', new Uint8Array(0));
  }

  // ---- recovery ---------------------------------------------------------------
  /**
   * After a crash: leftover temps are reported and removed, never published; an interrupted deletion
   * (tombstone without its generation marker, or older revisions still present) is completed.
   */
  recover(): { leftovers: string[]; completedDeletions: string[] } {
    const leftovers = this.fs.list('tmp/');
    for (const t of leftovers) this.fs.remove(t);
    const completed: string[] = [];
    const keys = new Set(this.fs.list('v/').map((p) => p.split('/')[1]!));
    for (const key of keys) {
      const top = this.topRev(key);
      const h = this.parse(key, top);
      if (h === null || h.kind !== 'tombstone') continue;
      if (this.generation(key) <= h.gen) this.fs.createExclusive(`g/${key}/${h.gen + 1}`, new Uint8Array(0));
      if (this.revs(key).length > 1 || this.backups(key).length > 0) { this.removeHistory(key, true); completed.push(key); }
      else if (!completed.includes(key)) completed.push(key);
    }
    return { leftovers, completedDeletions: completed };
  }
}

// ---- durable lock high-water mark ------------------------------------------------

/**
 * Lock epochs only increase. The high-water mark is kept in exclusive-created markers that are never
 * removed, separately from the lock record, so restoring an old lock record (backup restore, rollback,
 * copied state) is detected: an observed epoch below the mark fails closed (treated as locked).
 */
export class LockHighWater {
  readonly fs: SimFs;
  readonly name: string;
  constructor(fs: SimFs, name: string) { this.fs = fs; this.name = name; }
  mark(): number {
    const ns = this.fs.list(`hw/${this.name}/`).map((p) => Number(p.slice(`hw/${this.name}/`.length))).filter(Number.isSafeInteger);
    return ns.length === 0 ? 0 : Math.max(...ns);
  }
  /** Record a new epoch BEFORE the lock record that uses it is written. Must be strictly increasing. */
  advance(epoch: number): void {
    if (!Number.isSafeInteger(epoch) || epoch <= this.mark()) throw new StoreError('EPOCH_REGRESSION', 'lock epochs must strictly increase');
    if (!this.fs.createExclusive(`hw/${this.name}/${epoch}`, new Uint8Array(0))) throw new StoreError('EPOCH_TAKEN', 'epoch already used');
  }
  /** Classify a lock record read from storage. */
  check(recordEpoch: number): 'current' | 'rollback-detected' | 'ahead-of-mark' {
    const m = this.mark();
    if (recordEpoch === m) return 'current';
    return recordEpoch < m ? 'rollback-detected' : 'ahead-of-mark';
  }
}

/** Lock decision from a stored lock record and the high-water mark. Anything but 'current' fails closed. */
export function effectiveLock(record: { locked: boolean; epoch: number } | 'absent' | 'corrupt', hw: LockHighWater): { locked: boolean; reason: string } {
  if (record === 'corrupt') return { locked: true, reason: 'lock-record-corrupt' };
  if (record === 'absent') return hw.mark() === 0 ? { locked: false, reason: 'never-locked' } : { locked: true, reason: 'lock-record-missing' };
  const c = hw.check(record.epoch);
  if (c !== 'current') return { locked: true, reason: c };
  return { locked: record.locked, reason: 'current' };
}

/**
 * I7 (answers Agent 6 S6-D08e and the C-S3-1 S5 refinement): an absent lock record ALWAYS reads as
 * locked. 'Never locked' is not inferable from absence, because a rolled-back or lost store and a
 * lost high-water mark look identical to a fresh install. A fresh install must write an explicit
 * unlocked baseline record (epoch 0) before AI work is allowed. effectiveLock above is kept unchanged
 * so the I6 behaviour Agent 6 reviewed stays reproducible.
 */
export function effectiveLockStrict(record: { locked: boolean; epoch: number } | 'absent' | 'corrupt', hw: LockHighWater): { locked: boolean; reason: string } {
  if (record === 'corrupt') return { locked: true, reason: 'lock-record-corrupt' };
  if (record === 'absent') return { locked: true, reason: hw.mark() === 0 ? 'no-baseline-record' : 'lock-record-missing' };
  // I8 (Agent 6 S7): any other shape is corrupt, so `locked` is never undefined.
  if (typeof record !== 'object' || record === null || typeof record.locked !== 'boolean' || !Number.isSafeInteger(record.epoch)) return { locked: true, reason: 'lock-record-corrupt' };
  const c = hw.check(record.epoch);
  if (c !== 'current') return { locked: true, reason: c };
  return { locked: record.locked, reason: 'current' };
}
