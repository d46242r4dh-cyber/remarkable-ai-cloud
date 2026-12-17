// Agent 5 (I2) REFERENCE MODEL, test-only. Not production code and not a contract.
// Executable specification of the K-1 versioned private-storage protocol, run on a
// simulated filesystem with crash injection so interrupted writes, simultaneous
// writers and partially published records can be tested in the cloud. Agent 1 owns
// the real implementation; this model fixes the required observable behaviour.
//
// Protocol (per namespace/key):
//   1. write a private temp file  tmp/<writer>-<n>   (exclusive create, then flush)
//   2. publish by creating the final revision name EXCLUSIVELY: v/<key>/<rev>
//      (modelled on an atomic no-replace primitive such as a hard link; a plain
//      rename is NOT acceptable on Windows because a file renamed onto an
//      existing file replaces it)
//   3. remove the own temp file (best effort; leftovers are reported, never trusted)
// A revision record = header line + body: {key, rev, prev (digest of rev-1 or null),
// kind: 'value'|'tombstone', length, sha256}. The current value is the highest
// revision; a revision that fails validation is CORRUPT and is never skipped over
// (no silent fallback to an older revision, which could resurrect deleted data or an
// old unlocked state).
import { createHash } from 'node:crypto';

export type Fault =
  | 'crash-after-temp-write'      // temp written, never published
  | 'crash-mid-temp-write'        // temp truncated, never published
  | 'torn-publish';               // final name exists but content is truncated (no durable flush)

export class SimFs {
  readonly files = new Map<string, Uint8Array>();
  /** Exclusive create: false if the name exists (EEXIST). */
  createExclusive(path: string, data: Uint8Array): boolean {
    if (this.files.has(path)) return false;
    this.files.set(path, data.slice());
    return true;
  }
  read(path: string): Uint8Array | null { const v = this.files.get(path); return v === undefined ? null : v.slice(); }
  remove(path: string): void { this.files.delete(path); }
  list(prefix: string): string[] { return [...this.files.keys()].filter((p) => p.startsWith(prefix)).sort(); }
}

export class CrashError extends Error { constructor() { super('simulated crash'); } }

export const MAX_VALUE_BYTES = 64 * 1024;
// I5 (S6-C05, Windows key safety): lowercase letters, digits, '_' and '-', first character
// alphanumeric, at most 128. No dots (so no '.', '..', trailing dots or extensions), no case variants
// (NTFS is case-insensitive), and the Windows reserved device names are refused.
const KEY_RE = /^[a-z0-9][a-z0-9_-]{0,127}$/;
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/;
export const isWindowsSafeKey = (key: string) => KEY_RE.test(key) && !RESERVED.test(key);
const enc = new TextEncoder();
const dec = new TextDecoder();
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');

interface Header { key: string; rev: number; prev: string | null; kind: 'value' | 'tombstone'; length: number; sha256: string }

export type ReadResult =
  | { status: 'absent' }
  | { status: 'deleted'; revision: number }
  | { status: 'ok'; revision: number; value: Uint8Array }
  | { status: 'corrupt'; revision: number };

export class StoreError extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

export class VersionedStoreModel {
  private tempCounter = 0;
  readonly fs: SimFs;
  readonly writer: string;
  readonly retain: number;
  constructor(fs: SimFs, writer: string, retain = 4) { this.fs = fs; this.writer = writer; this.retain = retain; }

  private revisions(key: string): number[] {
    return this.fs.list(`v/${key}/`).map((p) => Number(p.slice(`v/${key}/`.length))).filter(Number.isSafeInteger).sort((a, b) => a - b);
  }

  private parse(key: string, rev: number, raw: Uint8Array | null): { header: Header; body: Uint8Array } | null {
    if (raw === null) return null;
    const nl = raw.indexOf(10);
    if (nl < 0) return null;
    let header: Header;
    try { header = JSON.parse(dec.decode(raw.subarray(0, nl))) as Header; } catch { return null; }
    const body = raw.subarray(nl + 1);
    if (header.key !== key || header.rev !== rev || body.length !== header.length || sha(body) !== header.sha256) return null;
    if (header.kind !== 'value' && header.kind !== 'tombstone') return null;
    if (rev > 1) {
      // Chain check: prev must be the digest of the (valid) previous revision, if it is still retained.
      const before = this.fs.read(`v/${key}/${rev - 1}`);
      if (before !== null && header.prev !== sha(before)) return null;
    }
    return { header, body };
  }

  read(key: string): ReadResult {
    if (!isWindowsSafeKey(key)) throw new StoreError('INVALID_KEY', 'invalid key');
    const revs = this.revisions(key);
    if (revs.length === 0) return { status: 'absent' };
    const top = revs[revs.length - 1]!;
    const parsed = this.parse(key, top, this.fs.read(`v/${key}/${top}`));
    if (parsed === null) return { status: 'corrupt', revision: top };
    if (parsed.header.kind === 'tombstone') return { status: 'deleted', revision: top };
    return { status: 'ok', revision: top, value: parsed.body.slice() };
  }

  /** Compare-and-swap. expected = current revision number, or 0 when the key must be absent. */
  compareAndSet(key: string, expected: number, value: Uint8Array | null, opts: { fault?: Fault; beforePublish?: () => void } = {}): boolean {
    const fault = opts.fault;
    if (!isWindowsSafeKey(key)) throw new StoreError('INVALID_KEY', 'invalid key');
    if (value !== null && value.length > MAX_VALUE_BYTES) throw new StoreError('LIMIT', 'value too large');
    const current = this.read(key);
    if (current.status === 'corrupt') throw new StoreError('CORRUPT', 'current revision is corrupt; explicit repair required');
    const currentRev = current.status === 'absent' ? 0 : current.revision;
    if (currentRev !== expected) return false;
    const rev = expected + 1;
    const prevRaw = expected === 0 ? null : this.fs.read(`v/${key}/${expected}`);
    const body = value ?? new Uint8Array(0);
    const header: Header = { key, rev, prev: prevRaw === null ? null : sha(prevRaw), kind: value === null ? 'tombstone' : 'value', length: body.length, sha256: sha(body) };
    const record = new Uint8Array([...enc.encode(JSON.stringify(header) + '\n'), ...body]);

    const temp = `tmp/${this.writer}-${++this.tempCounter}`;
    if (fault === 'crash-mid-temp-write') { this.fs.createExclusive(temp, record.subarray(0, Math.floor(record.length / 2))); throw new CrashError(); }
    if (!this.fs.createExclusive(temp, record)) throw new StoreError('TEMP_EXISTS', 'temp name collision');
    if (fault === 'crash-after-temp-write') throw new CrashError();
    opts.beforePublish?.();                            // interleaving point for race tests
    const published = this.fs.createExclusive(`v/${key}/${rev}`, fault === 'torn-publish' ? record.subarray(0, record.length - 3) : record);
    if (fault === 'torn-publish') throw new CrashError();
    this.fs.remove(temp);
    if (!published) return false;                      // another writer won the race for this revision
    this.prune(key, rev);
    return true;
  }

  /** Deletion = tombstone revision, then removal of every older revision of that key. */
  delete(key: string, expected: number): boolean {
    if (!this.compareAndSet(key, expected, null)) return false;
    const revs = this.revisions(key);
    for (const r of revs.slice(0, -1)) this.fs.remove(`v/${key}/${r}`);
    return true;
  }

  private prune(key: string, top: number): void {
    for (const r of this.revisions(key)) if (r <= top - this.retain) this.fs.remove(`v/${key}/${r}`);
  }

  /** Recovery report: leftover temps are listed (never trusted, never published). */
  leftovers(): string[] { return this.fs.list('tmp/'); }
}
