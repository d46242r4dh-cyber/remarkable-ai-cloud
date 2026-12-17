// Agent 7 P7.3 Part G: storage-limit decision package — an isolated REFERENCE MODEL of Agent 5's proposed K-1
// versioned store (I2-CONTRACT-SPEC §1) on the real file system, used to compare MONOLITHIC records (Agent 4
// today: one value per learning scope / deck) with SEGMENTED records (immutable segments + one manifest key)
// under explicit size limits. Research only: Agent 1 owns the store, Agent 5 the contract, Agent 6 the review,
// Agent 4 the record design. No contract change, no production storage.
//
// Store model (per K-1):
//   <root>/<ns>/<key>/<rev>    header line {key, rev, prev, len, sha256} + body; never modified once published
//   publish  = write temp file, fsync, link(temp, final) (fails on an existing name = compare-and-swap), unlink temp
//   delete   = tombstone revision (len -1); retention keeps `retain` newest revisions per key
//   read     = top revision only; header, length and digest verified; invalid top -> 'corrupt' (NO fallback)
//   recover  = sweep temp files; segmented records also sweep segments not referenced by the current manifest
//
// Usage: node benchmarks/agent7/storage/sizing.ts [--write] [--tag=p73] [--quick]
// Cloud Linux file system [M]; NOT the laptop (NTFS, Windows Defender, no directory fsync through Node).

import { createHash, randomBytes } from 'node:crypto';
import { closeSync, fsyncSync, linkSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, statSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { POLICY, checkBetweenSteps, preflight, settleFromArgs } from '../lib/resourcePolicy.ts';

type M = Record<string, any>;
const HERE = dirname(fileURLToPath(import.meta.url));
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const KiB = 1024, MiB = 1024 * 1024;
class Crash extends Error { point: string; constructor(point: string) { super(`crash ${point}`); this.point = point; } }
class Limit extends Error { constructor() { super('LIMIT'); } }
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

type Read = { status: 'absent' } | { status: 'deleted'; rev: number } | { status: 'ok'; rev: number; value: Buffer } | { status: 'corrupt'; rev: number };
export type CrashPoint = 'mid-temp' | 'after-temp' | 'after-link' | 'between-segment-and-manifest' | null;

export class VStore {
  bytesWritten = 0; puts = 0; fsyncs = 0;
  readonly root: string; readonly maxValueBytes: number; readonly retain: number;
  constructor(root: string, maxValueBytes: number, retain: number) { this.root = root; this.maxValueBytes = maxValueBytes; this.retain = retain; mkdirSync(join(root, 'tmp'), { recursive: true }); }
  dir(ns: string, key: string) { return join(this.root, ns, key); }
  revs(ns: string, key: string): number[] { try { return readdirSync(this.dir(ns, key)).map(Number).filter(Number.isFinite).sort((a, b) => a - b); } catch { return []; } }
  top(ns: string, key: string): number { const r = this.revs(ns, key); return r.length ? r[r.length - 1]! : 0; }
  read(ns: string, key: string): Read {
    const rev = this.top(ns, key);
    if (rev === 0) return { status: 'absent' };
    let raw: Buffer;
    try { raw = readFileSync(join(this.dir(ns, key), String(rev))); } catch { return { status: 'corrupt', rev }; }
    const nl = raw.indexOf(10);
    try {
      const h = JSON.parse(raw.subarray(0, nl).toString('utf8'));
      if (h.key !== key || h.rev !== rev) return { status: 'corrupt', rev };
      if (h.len === -1) return nl === raw.length - 1 ? { status: 'deleted', rev } : { status: 'corrupt', rev };
      const body = raw.subarray(nl + 1);
      if (body.length !== h.len || h.len > this.maxValueBytes || sha(body) !== h.sha256) return { status: 'corrupt', rev };
      return { status: 'ok', rev, value: body };
    } catch { return { status: 'corrupt', rev }; }
  }
  /** Compare-and-set: publish `expected + 1` only if it does not exist yet. null = delete (tombstone). */
  cas(ns: string, key: string, expected: number, value: Uint8Array | null, crash: CrashPoint = null): boolean {
    if (value !== null && value.length > this.maxValueBytes) throw new Limit(); // refused BEFORE anything is written
    if (this.top(ns, key) !== expected) return false;
    const rev = expected + 1;
    const header = Buffer.from(`${JSON.stringify({ key, rev, prev: expected, len: value === null ? -1 : value.length, sha256: value === null ? '' : sha(value) })}\n`);
    const tmp = join(this.root, 'tmp', randomBytes(8).toString('hex'));
    const fd = openSync(tmp, 'wx');
    try {
      if (crash === 'mid-temp') { writeSync(fd, header); throw new Crash(crash); }
      writeSync(fd, header); if (value !== null) writeSync(fd, value);
      fsyncSync(fd); this.fsyncs++;
    } finally { closeSync(fd); }
    this.bytesWritten += header.length + (value?.length ?? 0); this.puts++;
    if (crash === 'after-temp') throw new Crash(crash);
    mkdirSync(this.dir(ns, key), { recursive: true });
    try { linkSync(tmp, join(this.dir(ns, key), String(rev))); } catch (e: any) { unlinkSync(tmp); if (e.code === 'EEXIST') return false; throw e; }
    if (crash === 'after-link') throw new Crash(crash);
    unlinkSync(tmp);
    for (const old of this.revs(ns, key)) if (old <= rev - this.retain) unlinkSync(join(this.dir(ns, key), String(old)));
    return true;
  }
  /** Removes a key entirely (all revisions) — used only for unreferenced immutable segments. */
  drop(ns: string, key: string) { rmSync(this.dir(ns, key), { recursive: true, force: true }); }
  keys(ns: string): string[] { try { return readdirSync(join(this.root, ns)); } catch { return []; } }
  sweepTemps(): number { const d = join(this.root, 'tmp'); const f = readdirSync(d); for (const x of f) unlinkSync(join(d, x)); return f.length; }
  diskBytes(): { bytes: number; files: number } {
    let bytes = 0, files = 0;
    const walk = (p: string) => { for (const e of readdirSync(p, { withFileTypes: true })) { const q = join(p, e.name); if (e.isDirectory()) walk(q); else { bytes += statSync(q).size; files++; } } };
    walk(this.root); return { bytes, files };
  }
}

// ---------------------------------------------------------------- records
/** A collection of items (learning events, or deck cards) stored monolithically or segmented. */
interface Collection { append(item: string, crash?: CrashPoint): void; update(i: number, item: string, crash?: CrashPoint): void; readAll(): string[] | 'corrupt'; recover(): number; name: string }

function monolithic(s: VStore, ns: string, key: string): Collection {
  const load = (): { rev: number; items: string[] } => { const r = s.read(ns, key); if (r.status === 'ok') return { rev: r.rev, items: JSON.parse(r.value.toString('utf8')) }; if (r.status === 'corrupt') throw new Error('corrupt'); return { rev: r.status === 'deleted' ? r.rev : 0, items: [] }; };
  const save = (rev: number, items: string[], crash?: CrashPoint) => { if (!s.cas(ns, key, rev, Buffer.from(JSON.stringify(items)), crash ?? null)) throw new Error('conflict'); };
  return {
    name: 'monolithic',
    append(item, crash) { const { rev, items } = load(); items.push(item); save(rev, items, crash); },
    update(i, item, crash) { const { rev, items } = load(); items[i] = item; save(rev, items, crash); },
    readAll() { try { return load().items; } catch { return 'corrupt'; } },
    recover() { return s.sweepTemps(); },
  };
}

/** Manifest {segs:[{k, n, sha}]} at `<key>`; immutable segments at `<key>.s<nonce>`; tail rewritten into a NEW segment key. */
function segmented(s: VStore, ns: string, key: string, cap: number): Collection {
  type Man = { segs: { k: string; n: number; sha: string }[] };
  const loadMan = (): { rev: number; man: Man } => { const r = s.read(ns, key); if (r.status === 'ok') return { rev: r.rev, man: JSON.parse(r.value.toString('utf8')) }; if (r.status === 'corrupt') throw new Error('corrupt'); return { rev: r.status === 'deleted' ? r.rev : 0, man: { segs: [] } }; };
  const loadSeg = (g: Man['segs'][number]): string[] => { const r = s.read(ns, g.k); if (r.status !== 'ok' || sha(r.value) !== g.sha) throw new Error('corrupt'); return JSON.parse(r.value.toString('utf8')); };
  const writeSeg = (items: string[], crash?: CrashPoint): Man['segs'][number] => {
    const k = `${key}.s${randomBytes(6).toString('hex')}`; const v = Buffer.from(JSON.stringify(items));
    if (!s.cas(ns, k, 0, v, crash === 'mid-temp' || crash === 'after-temp' ? crash : null)) throw new Error('conflict');
    if (crash === 'between-segment-and-manifest') throw new Crash(crash); // segment published, manifest not committed
    return { k, n: items.length, sha: sha(v) };
  };
  const commit = (rev: number, man: Man, old: string[], crash?: CrashPoint) => {
    if (!s.cas(ns, key, rev, Buffer.from(JSON.stringify(man)), crash === 'after-link' ? crash : null)) throw new Error('conflict');
    for (const k of old) s.drop(ns, k); // superseded segments: unreferenced from now on
  };
  return {
    name: `segmented(${cap})`,
    append(item, crash) {
      const { rev, man } = loadMan(); const last = man.segs[man.segs.length - 1];
      if (last && last.n < cap) { const items = [...loadSeg(last), item]; const g = writeSeg(items, crash); commit(rev, { segs: [...man.segs.slice(0, -1), g] }, [last.k], crash); }
      else { const g = writeSeg([item], crash); commit(rev, { segs: [...man.segs, g] }, [], crash); }
    },
    update(i, item, crash) {
      const { rev, man } = loadMan(); let j = 0, off = i;
      while (off >= man.segs[j]!.n) { off -= man.segs[j]!.n; j++; }
      const items = loadSeg(man.segs[j]!); items[off] = item; const g = writeSeg(items, crash);
      const segs = [...man.segs]; segs[j] = g; commit(rev, { segs }, [man.segs[j]!.k], crash);
    },
    readAll() { try { return loadMan().man.segs.flatMap(loadSeg); } catch { return 'corrupt'; } },
    recover() {
      let n = s.sweepTemps();
      let man: Man; try { man = loadMan().man; } catch { return n; }
      const live = new Set(man.segs.map((g) => g.k));
      for (const k of s.keys(ns)) if (k.startsWith(`${key}.s`) && !live.has(k)) { s.drop(ns, k); n++; }
      return n;
    },
  };
}

// ---------------------------------------------------------------- synthetic items (sizes from Agent 4 measurements)
const EVENT_BYTES = 150, CARD_BYTES = 360; // P7.2: 299 KB / 2,000 events; 722 KB / 2,000 cards
const item = (kind: string, i: number, bytes: number, salt = 0) => { const head = `${kind}-${i}-${salt}-`; return head + 'x'.repeat(Math.max(0, bytes - head.length)); };

function freshStore(limit: number, retain: number): VStore { return new VStore(mkdtempSync(join(os.tmpdir(), 'agent7-vstore-')), limit, retain); }

/** Growth workload: append N items; record cost per op and where (if anywhere) the limit refuses. */
function growth(kind: 'events' | 'cards', n: number, layout: 'mono' | 'seg', limit: number, retain: number, cap: number): M {
  const s = freshStore(limit, retain);
  try {
    const c = layout === 'mono' ? monolithic(s, kind, 'scope') : segmented(s, kind, 'scope', cap);
    const bytes = kind === 'events' ? EVENT_BYTES : CARD_BYTES;
    const t: number[] = []; let refusedAt: number | null = null;
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      try { c.append(item(kind, i, bytes)); } catch (e) { if (e instanceof Limit) { refusedAt = i; break; } throw e; }
      t.push(performance.now() - t0);
    }
    const w0 = s.bytesWritten, p0 = s.puts;
    // steady state: 50 updates of random existing items (deck review / event correction) after the growth phase
    const upd: number[] = []; const have = refusedAt ?? n;
    if (refusedAt === null) for (let k = 0; k < 50; k++) { const t0 = performance.now(); c.update((k * 7919) % have, item(kind, k, bytes, 1)); upd.push(performance.now() - t0); }
    const tr = performance.now(); const all = c.readAll(); const readAllMs = performance.now() - tr;
    const trec = performance.now(); c.recover(); const recoverMs = performance.now() - trec;
    const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);
    const tail = sorted(t.slice(-Math.max(1, Math.floor(t.length / 10))));
    const disk = s.diskBytes();
    return {
      kind, layout: c.name, limitKiB: limit / KiB, retain, items: have, refusedAtItem: refusedAt,
      appendLastDecileMedianMs: r3(tail[Math.floor(tail.length / 2)] ?? 0),
      updateMedianMs: upd.length ? r3(sorted(upd)[25]!) : null,
      updateBytesWrittenPerOp: upd.length ? Math.round((s.bytesWritten - w0) / 50) : null, updatePutsPerOp: upd.length ? (s.puts - p0) / 50 : null,
      readAllMs: r3(readAllMs), readAllOk: Array.isArray(all) && all.length === have, recoverMs: r3(recoverMs),
      diskBytes: disk.bytes, files: disk.files, logicalBytes: have * bytes,
    };
  } finally { rmSync(s.root, { recursive: true, force: true }); }
}

/** Crash matrix: every crash point at an append and at an update; after recover() the collection is old-valid or new-valid. */
export function crashMatrix(layout: 'mono' | 'seg', cap: number): M {
  const rows: M[] = [];
  const points: CrashPoint[] = layout === 'seg' ? ['mid-temp', 'after-temp', 'between-segment-and-manifest', 'after-link'] : ['mid-temp', 'after-temp', 'after-link'];
  for (const op of ['append', 'update'] as const) for (const point of points) {
    const s = freshStore(MiB, 4);
    try {
      const c = layout === 'mono' ? monolithic(s, 'events', 'scope') : segmented(s, 'events', 'scope', cap);
      for (let i = 0; i < 100; i++) c.append(item('events', i, EVENT_BYTES));
      const before = JSON.stringify(c.readAll());
      try { if (op === 'append') c.append(item('events', 100, EVENT_BYTES), point); else c.update(37, item('events', 37, EVENT_BYTES, 9), point); } catch (e) { if (!(e instanceof Crash)) throw e; }
      const swept = c.recover();
      const after = c.readAll();
      const state = after === 'corrupt' ? 'CORRUPT' : JSON.stringify(after) === before ? 'old' : (op === 'append' ? after.length === 101 : after[37]!.includes('-9-')) ? 'new' : 'TORN';
      let ok = state === 'old' || state === 'new';
      // the store must accept the next write after recovery
      try { c.append(item('events', 200, EVENT_BYTES)); } catch { ok = false; }
      const live = layout === 'seg' && after !== 'corrupt' ? new Set((JSON.parse(String((s.read('events', 'scope') as M).value)).segs as M[]).map((g) => g.k)) : null;
      const orphans = live ? s.keys('events').filter((k) => k.startsWith('scope.s') && !live.has(k)).length : 0;
      const leftovers = readdirSync(join(s.root, 'tmp')).length + orphans;
      rows.push({ op, point, state, sweptFiles: swept, tempLeftovers: leftovers, nextWriteOk: ok, pass: ok && leftovers === 0 });
    } finally { rmSync(s.root, { recursive: true, force: true }); }
  }
  return { layout, rows, pass: rows.every((r) => r.pass) };
}

/** CAS, stale restoration after deletion, two writers, corruption without fallback. */
export function semantics(): M {
  const s = freshStore(64 * KiB, 4); const out: M = {};
  try {
    const v = (x: string) => Buffer.from(x);
    s.cas('d', 'k', 0, v('a')); s.cas('d', 'k', 1, v('b'));
    out.twoWritersSameExpected = [s.cas('d', 'k', 2, v('w1')), s.cas('d', 'k', 2, v('w2'))];
    out.staleWriteRefused = s.cas('d', 'k', 1, v('stale')) === false;
    const delRev = s.top('d', 'k'); s.cas('d', 'k', delRev, null);
    out.staleRestoreAfterDeleteRefused = s.cas('d', 'k', delRev, v('resurrect')) === false && s.read('d', 'k').status === 'deleted';
    out.oversizeRefusedBeforeWrite = (() => { const p = s.puts; try { s.cas('d', 'big', 0, Buffer.alloc(64 * KiB + 1)); return false; } catch (e) { return e instanceof Limit && s.puts === p && s.top('d', 'big') === 0; } })();
    s.cas('d', 'c', 0, v('one')); s.cas('d', 'c', 1, v('two'));
    const f = join(s.dir('d', 'c'), '2'); const raw = readFileSync(f); raw[raw.length - 1] ^= 1; writeFileSync(f, raw);
    const r = s.read('d', 'c'); out.corruptTopNoFallback = r.status === 'corrupt';
    out.writeAfterCorruptRefusedUntilRepair = 'policy: reference model leaves it to the caller (SA-03 per-class fail closed)';
    out.retentionFilesPerKey = s.revs('d', 'k').length;
    out.pass = out.twoWritersSameExpected.filter(Boolean).length === 1 && out.staleWriteRefused && out.staleRestoreAfterDeleteRefused && out.oversizeRefusedBeforeWrite && out.corruptTopNoFallback;
  } finally { rmSync(s.root, { recursive: true, force: true }); }
  return out;
}

/** Fixed costs: per-put latency by value size (temp + fsync + link + unlink). */
function putCost(): M[] {
  const rows: M[] = [];
  for (const size of [1 * KiB, 16 * KiB, 64 * KiB, 300 * KiB, 1 * MiB]) {
    const s = freshStore(4 * MiB, 4);
    try {
      const v = randomBytes(size); const t: number[] = [];
      for (let i = 0; i < 30; i++) { const t0 = performance.now(); s.cas('p', 'k', i, v); t.push(performance.now() - t0); }
      t.sort((a, b) => a - b);
      rows.push({ valueKiB: size / KiB, medianMs: r3(t[15]!), p95Ms: r3(t[28]!) });
    } finally { rmSync(s.root, { recursive: true, force: true }); }
  }
  return rows;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const quick = args.includes('--quick');
  const PEAK_MB = 200;
  const pre = await preflight(PEAK_MB, settleFromArgs(args));
  if (!pre.ok) throw new Error(`resource policy: ${pre.reason}`);
  const steps: [string, () => M | M[]][] = [
    ['putCost', putCost],
    ['semantics', semantics],
    ['crashMono', () => crashMatrix('mono', 64)],
    ['crashSeg', () => crashMatrix('seg', 64)],
  ];
  const N = quick ? 400 : 2000;
  for (const kind of ['events', 'cards'] as const) {
    for (const [layout, limit, cap] of [['mono', 64 * KiB, 0], ['mono', 1 * MiB, 0], ['seg', 64 * KiB, 64], ['seg', 64 * KiB, 128]] as const) {
      steps.push([`growth-${kind}-${layout}-${limit / KiB}-${cap}`, () => growth(kind, N, layout, limit, 4, cap)]);
    }
    steps.push([`growth-${kind}-mono-1024-retain1`, () => growth(kind, N, 'mono', MiB, 1, 0)]);
  }
  const out: M = {};
  for (const [name, fn] of steps) {
    const chk = checkBetweenSteps(PEAK_MB);
    if (!chk.ok) { out[name] = { stopped: chk.reason }; break; } // no automatic retry
    out[name] = fn();
    console.log(name, JSON.stringify(out[name]).slice(0, 400));
  }
  if (args.includes('--write')) {
    const tag = args.find((a) => a.startsWith('--tag='))?.slice(6);
    if (tag !== undefined && !/^[a-z0-9-]{1,32}$/.test(tag)) throw new Error('invalid --tag');
    const dir = join(HERE, '..', 'results'); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `storage-sizing${quick ? '-quick' : ''}${tag ? `-${tag}` : ''}.json`), `${JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, platform: process.platform,
      note: 'Cloud Linux file system, reference model of the proposed K-1 store. NOT the laptop (NTFS, antivirus scanning, no directory fsync).',
      resourcePolicy: { ...POLICY, preflight: pre }, ...out }, null, 1)}\n`);
  }
}
if (import.meta.main) await main();
