// Agent 5 (I7) REFERENCE MODEL, test-only. Power-loss semantics for the storage publish protocol and the
// lock high-water mark (I7-STORAGE-DELIVERY-MODELS.md). Not production code and not a contract. Agent 1
// owns the Windows primitives; this model fixes the observable properties the primitives must give.
//
// File-system model (conservative, as for NTFS and ext4 without data journaling):
//   - a file's CONTENT is durable only after fsync(file);
//   - a NAME (creation, link or removal) is durable only after fsyncDir(dir);
//   - after a power loss, every non-durable name may or may not exist, and every non-durable content
//     may be complete, truncated or empty. powerLossOutcomes() enumerates EVERY such combination, so a
//     property checked over all outcomes holds for any crash point.
import { createHash } from 'node:crypto';

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const enc = new TextEncoder();
const dec = new TextDecoder();

interface Entry { data: Uint8Array; contentDurable: boolean; nameDurable: boolean }
type ContentFate = 'full' | 'truncated' | 'empty';

export class DurableFs {
  /** Current view (what a running process sees). */
  readonly view = new Map<string, Entry>();
  /** Names removed since the last directory sync: they may come back after a power loss. */
  readonly pendingRemovals = new Map<string, Entry>();

  createExclusive(path: string, data: Uint8Array): boolean {
    if (this.view.has(path)) return false;
    this.view.set(path, { data: data.slice(), contentDurable: false, nameDurable: false });
    return true;
  }
  /** Hard link (exclusive): the new name shares durability of content with the source. */
  linkExclusive(from: string, to: string): boolean {
    const e = this.view.get(from);
    if (e === undefined || this.view.has(to)) return false;
    this.view.set(to, { data: e.data, contentDurable: e.contentDurable, nameDurable: false });
    return true;
  }
  fsync(path: string): void {
    const e = this.view.get(path);
    if (e === undefined) return;
    e.contentDurable = true;
    for (const [p, o] of this.view) if (o.data === e.data && p !== path) o.contentDurable = true;
  }
  fsyncDir(prefix: string): void {
    for (const [p, e] of this.view) if (p.startsWith(prefix)) e.nameDurable = true;
    for (const p of [...this.pendingRemovals.keys()]) if (p.startsWith(prefix)) this.pendingRemovals.delete(p);
  }
  remove(path: string): void {
    const e = this.view.get(path);
    if (e === undefined) return;
    this.view.delete(path);
    if (e.nameDurable) this.pendingRemovals.set(path, e);
  }
  read(path: string): Uint8Array | null { const e = this.view.get(path); return e === undefined ? null : e.data.slice(); }
  list(prefix: string): string[] { return [...this.view.keys()].filter((p) => p.startsWith(prefix)).sort(); }

  /** Every possible state after a power loss, as fresh DurableFs instances (all durable). */
  powerLossOutcomes(limit = 4096): DurableFs[] {
    type Choice = { path: string; entry: Entry; options: (ContentFate | 'lost')[] };
    const choices: Choice[] = [];
    const fixed = new Map<string, Uint8Array>();
    const fateOptions = (e: Entry): ContentFate[] => (e.contentDurable || e.data.length === 0 ? ['full'] : ['full', 'truncated', 'empty']);
    for (const [path, e] of this.view) {
      const fates = fateOptions(e);
      if (e.nameDurable && fates.length === 1) fixed.set(path, e.data);
      else choices.push({ path, entry: e, options: e.nameDurable ? fates : ['lost', ...fates] });
    }
    for (const [path, e] of this.pendingRemovals) choices.push({ path, entry: e, options: ['lost', ...fateOptions(e)] });
    const out: DurableFs[] = [];
    const rec = (i: number, acc: Map<string, Uint8Array>) => {
      if (out.length >= limit) return;
      if (i === choices.length) {
        const fs = new DurableFs();
        for (const [p, d] of acc) fs.view.set(p, { data: d.slice(), contentDurable: true, nameDurable: true });
        out.push(fs);
        return;
      }
      const c = choices[i]!;
      for (const o of c.options) {
        const next = new Map(acc);
        if (o === 'full') next.set(c.path, c.entry.data);
        else if (o === 'truncated') next.set(c.path, c.entry.data.subarray(0, Math.floor(c.entry.data.length / 2)));
        else if (o === 'empty') next.set(c.path, new Uint8Array(0));
        rec(i + 1, next);
      }
    };
    rec(0, new Map(fixed));
    return out;
  }
}

// ---- record format ---------------------------------------------------------------------------

export function encodeRecord(key: string, rev: number, body: string): Uint8Array {
  const b = enc.encode(body);
  return new Uint8Array([...enc.encode(JSON.stringify({ key, rev, length: b.length, sha256: sha(b) }) + '\n'), ...b]);
}
export function decodeRecord(key: string, rev: number, raw: Uint8Array | null): string | null {
  if (raw === null) return null;
  const nl = raw.indexOf(10);
  if (nl < 0) return null;
  try {
    const h = JSON.parse(dec.decode(raw.subarray(0, nl))) as { key: string; rev: number; length: number; sha256: string };
    const b = raw.subarray(nl + 1);
    if (h.key !== key || h.rev !== rev || b.length !== h.length || sha(b) !== h.sha256) return null;
    return dec.decode(b);
  } catch { return null; }
}

export type ReadState = { status: 'absent' } | { status: 'ok'; rev: number; body: string } | { status: 'corrupt'; rev: number };

/** Reader: the highest revision decides; an invalid top revision is CORRUPT (never skipped). */
export function readKey(fs: DurableFs, key: string): ReadState {
  const revs = fs.list(`v/${key}/`).map((p) => Number(p.slice(`v/${key}/`.length))).filter(Number.isSafeInteger).sort((a, b) => a - b);
  if (revs.length === 0) return { status: 'absent' };
  const top = revs[revs.length - 1]!;
  const body = decodeRecord(key, top, fs.read(`v/${key}/${top}`));
  return body === null ? { status: 'corrupt', rev: top } : { status: 'ok', rev: top, body };
}

export type Protocol = 'durable' | 'no-file-sync' | 'no-dir-sync';

/**
 * Publish revision `rev`. 'durable' = write temp, fsync temp, link exclusively, fsync dir, then
 * acknowledge. The two faulty variants exist only as negative controls for the tests.
 * `stopAfter` simulates the power loss at a step: 0 = before anything, 1 = after the temp write,
 * 2 = after the temp fsync, 3 = after the link, 4 = after the dir fsync (acknowledged).
 */
export function publish(fs: DurableFs, key: string, rev: number, body: string, protocol: Protocol = 'durable', stopAfter = 4): boolean {
  if (stopAfter <= 0) return false;
  const temp = `tmp/${key}-${rev}`;
  fs.createExclusive(temp, encodeRecord(key, rev, body));
  if (stopAfter <= 1) return false;
  if (protocol !== 'no-file-sync') fs.fsync(temp);
  if (stopAfter <= 2) return false;
  if (!fs.linkExclusive(temp, `v/${key}/${rev}`)) return false;
  if (stopAfter <= 3) return false;
  if (protocol !== 'no-dir-sync') fs.fsyncDir(`v/${key}/`);
  fs.remove(temp);
  return true;                                           // acknowledged to the caller
}

// ---- lock with high-water mark under power loss -----------------------------------------------

export function hwMark(fs: DurableFs): number {
  const ns = fs.list('hw/').map((p) => Number(p.slice(3))).filter(Number.isSafeInteger);
  return ns.length === 0 ? 0 : Math.max(...ns);
}
export function lockDecision(fs: DurableFs): { locked: boolean; reason: string } {
  const r = readKey(fs, 'lock');
  const mark = hwMark(fs);
  if (r.status === 'corrupt') return { locked: true, reason: 'corrupt' };
  // I7 strict rule (S6-D08e): absence never proves 'never locked'; a fresh store needs an explicit unlocked baseline.
  if (r.status === 'absent') return { locked: true, reason: mark === 0 ? 'no-baseline-record' : 'missing' };
  // I8 (Agent 6 S7): a body of any other shape is corrupt, so `locked` is never undefined.
  let rec: { locked: boolean; epoch: number };
  try { rec = JSON.parse(r.body) as { locked: boolean; epoch: number }; } catch { return { locked: true, reason: 'corrupt' }; }
  if (typeof rec !== 'object' || rec === null || typeof rec.locked !== 'boolean' || !Number.isSafeInteger(rec.epoch)) return { locked: true, reason: 'corrupt' };
  if (rec.epoch !== mark) return { locked: true, reason: rec.epoch < mark ? 'rollback' : 'ahead' };
  return { locked: rec.locked, reason: 'current' };
}

/** Unlock into a new epoch: (1) durable mark e+1, (2) durable lock record. `order` 'record-first' is a negative control. */
export function unlockNewEpoch(fs: DurableFs, rev: number, epoch: number, order: 'mark-first' | 'record-first' = 'mark-first', stopAfter = 99): void {
  const steps: (() => void)[] = [];
  const mark = () => { fs.createExclusive(`hw/${epoch}`, new Uint8Array(0)); fs.fsyncDir('hw/'); };
  const record = () => { publish(fs, 'lock', rev, JSON.stringify({ locked: false, epoch })); };
  if (order === 'mark-first') steps.push(mark, record); else steps.push(record, mark);
  steps.slice(0, stopAfter).forEach((s) => s());
}
export function lockInEpoch(fs: DurableFs, rev: number, epoch: number): void {
  publish(fs, 'lock', rev, JSON.stringify({ locked: true, epoch }));
}
