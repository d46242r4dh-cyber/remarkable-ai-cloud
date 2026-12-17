// Agent 7 P7.3 Part D: activation-ledger growth (S-1, S-5) and compaction safety, against Agent 2's real ledger.
//
//   node --expose-gc benchmarks/agent7/a2/ledger.ts --a2=<checkout> [--write] [--tag=x] [--steps=4000]
//
// Three ledgers over the same synthetic in-memory PrivateStore semantics:
//   A2       Agent 2's ledger as it is (no compaction);
//   A2+naive Agent 2's ledger plus a naive token collector (deletes cas- tokens of terminal entries);
//   variant  ledgerVariant.ts (pending index V-1, floor-guarded token compaction V-2).
// Checks: duplicate prevention, stale-writer overwrite, restart recovery (crash injection), lock epochs, moved and
// copied pages (distinct identities), cancelled responses (other namespace untouched), ambiguous delivery.
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildLedgerVariant } from './ledgerVariant.ts';
import { envLabel } from '../lib/resourcePolicy.ts';

type M = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Bytes = Uint8Array;
const HERE = dirname(fileURLToPath(import.meta.url));
const r3 = (x: number) => Math.round(x * 1000) / 1000;

// ---------------------------------------------------------------- store with accounting, gates and crashes
class Crash extends Error { constructor() { super('injected crash'); } }
interface Shared { data: Map<string, Bytes>; ops: number; gets: number; bytesRead: number }
function sharedStore(): Shared { return { data: new Map(), ops: 0, gets: 0, bytesRead: 0 }; }
/** A view of the shared store for one "process": optional stale-read gate and crash after N writes. */
function view(sh: Shared, opts: { crashAfterWrites?: number; gate?: { key: string; reached: () => void; wait: Promise<void> } } = {}): M {
  let writes = 0;
  const k = (ns: string, key: string) => `${ns}\u0000${key}`;
  const w = () => { sh.ops++; if (opts.crashAfterWrites !== undefined && ++writes > opts.crashAfterWrites) throw new Crash(); };
  return {
    async get(ns: string, key: string) {
      sh.ops++; sh.gets++;
      const v = sh.data.get(k(ns, key)) ?? null;
      if (v) sh.bytesRead += v.length;
      const g = opts.gate;
      if (g && ns === 'ledger' && key === g.key) { opts.gate = undefined; g.reached(); await g.wait; } // the read happened earlier
      return v === null ? null : new Uint8Array(v);
    },
    async put(ns: string, key: string, v: Bytes) { w(); sh.data.set(k(ns, key), new Uint8Array(v)); },
    async putIfAbsent(ns: string, key: string, v: Bytes) { w(); if (sh.data.has(k(ns, key))) return false; sh.data.set(k(ns, key), new Uint8Array(v)); return true; },
    async delete(ns: string, key: string) { w(); sh.data.delete(k(ns, key)); },
    async keys(ns: string) { sh.ops++; const p = `${ns}\u0000`; return [...sh.data.keys()].filter((x) => x.startsWith(p)).map((x) => x.slice(p.length)); },
  };
}
const nsKeys = (sh: Shared, ns: string) => [...sh.data.keys()].filter((x) => x.startsWith(`${ns}\u0000`)).map((x) => x.slice(ns.length + 1));
const nsBytes = (sh: Shared, ns: string) => [...sh.data.entries()].filter(([x]) => x.startsWith(`${ns}\u0000`)).reduce((s, [x, v]) => s + x.length + v.length, 0);
/** Ledger footprint: the 'ledger' namespace plus ledger-owned keys Agent 2 later moved to 'activation' (open markers, CAS tokens). */
const ledgerKeysOf = (sh: Shared) => [...nsKeys(sh, 'ledger').map((k) => `ledger\u0000${k}`), ...nsKeys(sh, 'activation').filter((k) => k.startsWith('open-') || k.startsWith('cas-')).map((k) => `activation\u0000${k}`)];
const ledgerBytesOf = (sh: Shared) => ledgerKeysOf(sh).reduce((a, k) => a + k.length + sh.data.get(k)!.length, 0);
const entryOf = (sh: Shared, key: string): M | null => { const v = sh.data.get(`ledger\u0000${key}`); return v ? JSON.parse(new TextDecoder().decode(v)) : null; };
function naiveCollect(sh: Shared): number { // deletes tokens of terminal entries, without any floor
  let n = 0;
  for (const key of nsKeys(sh, 'ledger').filter((x) => x.startsWith('act-v2-'))) {
    const e = entryOf(sh, key);
    if (!e || !['delivered', 'completed', 'failed', 'abandoned', 'suppressed-by-lock', 'no-op', 'pre-existing'].includes(e.state)) continue;
    for (let t = 0; t < (e.rev ?? 0); t++) if (sh.data.delete(`ledger\u0000cas-${t}-${key}`)) n++;
  }
  return n;
}
const idKey = (i: number) => `act-v2-${i.toString(16).padStart(64, '0')}`;
const LIFE = ['processing', 'composed', 'delivery-pending', 'delivered'] as const;
const PENDING = ['composed', 'delivery-pending', 'delivery-unknown', 'needs-owner'] as const;

// ---------------------------------------------------------------- experiments
async function raceScenario(L: M, variant: boolean, collector: 'none' | 'naive' | 'floor'): Promise<M> {
  const sh = sharedStore();
  const clock = () => new Date('2026-12-15T06:00:00Z');
  const epoch = async () => 'epoch-1';
  const P = L.createLedger(view(sh), clock, epoch);
  const key = idKey(1);
  await P.reserve(key, 'ANSWER');
  for (const s of ['processing', 'composed'] as const) await P.advance(key, s);
  // W (a second process) reads the entry at "composed" and is paused before it acts.
  let reached!: () => void; const isReached = new Promise<void>((r) => { reached = r; });
  let release!: () => void; const wait = new Promise<void>((r) => { release = r; });
  const W = L.createLedger(view(sh, { gate: { key, reached, wait } }), clock, epoch);
  const pending = W.advance(key, 'delivery-pending');
  await isReached;
  // Meanwhile P delivers, and a collector runs.
  await P.advance(key, 'delivery-pending');
  await P.advance(key, 'delivered');
  const before = entryOf(sh, key);
  let collected: M = null;
  if (collector === 'naive') collected = { tokensDeleted: naiveCollect(sh) };
  if (collector === 'floor') collected = await P.compact();
  release();
  const wResult = await pending;
  const after = entryOf(sh, key);
  return { implementation: variant ? 'variant' : 'A2', collector, staleWriterResult: wResult, stateBefore: before.state, stateAfter: after.state, revAfter: after.rev,
    terminalOverwritten: before.state === 'delivered' && after.state !== 'delivered', collected, ledgerKeys: nsKeys(sh, 'ledger').length };
}

/** Exhaustive crash points: every lifecycle operation x every write position; after the crash a fresh process must
 *  find every non-terminal entry in a recovery or delivery pass (restart recovery, ambiguous delivery). */
async function crashPoints(L: M, label: string): Promise<M> {
  const NONTERM = ['reserved', 'processing', 'composed', 'delivery-pending', 'delivery-unknown', 'needs-owner'];
  const clock = () => new Date('2026-12-15T06:00:00Z'); const epoch = async () => 'e1';
  const misses: string[] = []; let points = 0;
  for (let op = 0; op <= LIFE.length; op++) {
    for (let c = 0; c < 6; c++) {
      const sh = sharedStore(); const key = idKey(7);
      const P = L.createLedger(view(sh), clock, epoch);
      await P.list(['reserved']); // the index migration happens before any entry exists
      if (op > 0) { await P.reserve(key, 'ANSWER'); for (const st of LIFE.slice(0, op - 1)) await P.advance(key, st); }
      const C = L.createLedger(view(sh, { crashAfterWrites: c }), clock, epoch);
      try { if (op === 0) await C.reserve(key, 'ANSWER'); else await C.advance(key, LIFE[op - 1]); } catch (e) { if (!(e instanceof Crash)) throw e; }
      points++;
      const e = entryOf(sh, key);
      if (!e || !NONTERM.includes(e.state)) continue;
      const R = L.createLedger(view(sh), clock, epoch);
      const listed = new Set([...(await R.list(['reserved', 'processing'])), ...(await R.list([...PENDING]))].map((x: M) => x.key));
      if (!listed.has(key)) misses.push(`${op === 0 ? 'reserve' : `advance->${LIFE[op - 1]}`} crash after ${c} writes: ${e.state} entry not found`);
    }
  }
  return { implementation: label, crashPoints: points, missedEntries: misses.length, examples: misses.slice(0, 4) };
}

/** Random interleavings of 3 processes, collector runs and injected crashes; checks every invariant. */
async function fuzz(L: M, variant: boolean, steps: number, seed: number, naive: boolean): Promise<M> {
  let s = seed >>> 0; const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const sh = sharedStore();
  const clockBase = Date.parse('2026-12-15T06:00:00Z'); let tick = 0;
  const clock = () => new Date(clockBase + 1000 * tick++);
  const epochs = new Map<string, string>();
  let epochNow = 'e1';
  const epochFn = async () => epochNow;
  const KEYS = 4;
  const violations: string[] = [];
  const deliveredWrites = new Map<string, number>(); // writes of state "delivered" per key
  const lastSeen = new Map<string, string>();
  sh.data.set('activation\u0000cxl-' + idKey(3), new TextEncoder().encode('{"reason":"requested"}')); // a cancellation marker
  const observe = () => {
    for (const k of nsKeys(sh, 'ledger').filter((x) => x.startsWith('act-v2-'))) {
      const e = entryOf(sh, k)!; const prev = lastSeen.get(k);
      if (prev !== undefined && prev !== e.state) {
        const terminal = ['delivered', 'completed', 'failed', 'abandoned', 'suppressed-by-lock', 'no-op', 'pre-existing'];
        if (terminal.includes(prev)) violations.push(`${k.slice(-4)}: terminal ${prev} -> ${e.state}`);
        if (e.state === 'delivered') deliveredWrites.set(k, (deliveredWrites.get(k) ?? 0) + 1);
      }
      if (prev === undefined && e.state === 'delivered') deliveredWrites.set(k, 1);
      lastSeen.set(k, e.state);
      if (epochs.has(k) && e.epoch !== epochs.get(k)) violations.push(`${k.slice(-4)}: epoch changed`);
      if (!epochs.has(k)) epochs.set(k, e.epoch);
    }
  };
  let crashes = 0, races = 0, compactions = 0, entriesMax = 0;
  const inflight: Promise<unknown>[] = [];
  for (let step = 0; step < steps; step++) {
    const key = idKey(Math.floor(rnd() * KEYS));
    const crashAfter = rnd() < 0.08 ? Math.floor(rnd() * 3) : undefined;
    const stale = rnd() < 0.15;
    let gateCtl: M = null;
    if (stale) { let reached!: () => void; const pr = new Promise<void>((r) => { reached = r; }); let rel!: () => void; const wait = new Promise<void>((r) => { rel = r; }); gateCtl = { key, reached, wait, pr, rel }; }
    const Lp = L.createLedger(view(sh, { crashAfterWrites: crashAfter, gate: gateCtl ?? undefined }), clock, epochFn);
    const op = rnd();
    let p: Promise<unknown>;
    if (op < 0.2) p = Lp.reserve(key, 'ANSWER');
    else if (op < 0.85) {
      const e = entryOf(sh, key);
      const choices = e === null ? ['processing'] : ({ reserved: ['processing', 'abandoned'], processing: ['composed', 'failed'], composed: ['delivery-pending', 'abandoned'], 'delivery-pending': ['delivered', 'delivery-unknown', 'composed', 'delivery-pending'], 'delivery-unknown': ['delivered', 'composed', 'needs-owner'], 'needs-owner': ['composed', 'failed'] } as M)[e.state] ?? ['delivered'];
      p = Lp.advance(key, choices[Math.floor(rnd() * choices.length)]);
    } else if (op < 0.93) { p = variant ? Lp.compact() : Promise.resolve(naive ? naiveCollect(sh) : 0); compactions++; }
    else { epochNow = epochNow === 'e1' ? 'e2' : 'e1'; p = Promise.resolve(); } // a lock/unlock cycle changes the epoch
    const wrapped = p.then(() => undefined, (e) => { if (e instanceof Crash) crashes++; else violations.push(`unexpected error ${String(e).slice(0, 80)}`); });
    if (gateCtl) { races++; await Promise.race([gateCtl.pr, wrapped]); inflight.push(wrapped.then(() => undefined)); (inflight as M).rel = [...((inflight as M).rel ?? []), gateCtl.rel]; }
    else await wrapped;
    observe();
    if (rnd() < 0.04 && (inflight as M).rel?.length) { const rel = (inflight as M).rel.shift(); rel(); await new Promise((r) => setImmediate(r)); observe(); }
    entriesMax = Math.max(entriesMax, nsKeys(sh, 'ledger').filter((x) => x.startsWith('act-v2-')).length);
    { // a delivery pass and a crash-recovery pass by a fresh process, after every step: nothing pending may be missed
      try {
        const D = L.createLedger(view(sh), clock, epochFn);
        for (const states of [[...PENDING], ['reserved', 'processing']]) {
          const got = new Set((await D.list(states)).map((x: M) => x.key));
          for (const k of nsKeys(sh, 'ledger').filter((x) => x.startsWith('act-v2-') && states.includes(entryOf(sh, x)!.state))) if (!got.has(k)) violations.push(`${k.slice(-4)}: ${entryOf(sh, k)!.state} entry missing from a ${states.length === 2 ? 'recovery' : 'delivery'} pass`);
        }
      } catch (e) { violations.push(`delivery pass error ${String(e).slice(0, 60)}`); }
    }
  }
  for (const rel of (inflight as M).rel ?? []) rel();
  await Promise.all(inflight); observe();
  // recovery: a fresh process lists pending entries; every non-terminal entry must be listed (index completeness)
  const R = L.createLedger(view(sh), clock, epochFn);
  const listed = new Set((await R.list([...PENDING])).map((x: M) => x.key));
  const pendingTruth = nsKeys(sh, 'ledger').filter((k) => k.startsWith('act-v2-') && (PENDING as readonly string[]).includes(entryOf(sh, k)!.state));
  for (const k of pendingTruth) if (!listed.has(k)) violations.push(`${k.slice(-4)}: pending entry not listed after recovery`);
  const reservedTruth = nsKeys(sh, 'ledger').filter((k) => k.startsWith('act-v2-') && ['reserved', 'processing'].includes(entryOf(sh, k)!.state));
  const listedR = new Set((await R.list(['reserved', 'processing'])).map((x: M) => x.key));
  for (const k of reservedTruth) if (!listedR.has(k)) violations.push(`${k.slice(-4)}: in-flight entry not listed for crash recovery`);
  // duplicate prevention: every existing entry still refuses a new reservation
  for (const k of nsKeys(sh, 'ledger').filter((x) => x.startsWith('act-v2-'))) if (await R.reserve(k, 'ANSWER')) violations.push(`${k.slice(-4)}: re-reserved`);
  for (const [k, n] of deliveredWrites) if (n > 1) violations.push(`${k.slice(-4)}: delivered ${n} times`);
  if (sh.data.get('activation\u0000cxl-' + idKey(3)) === undefined) violations.push('cancellation marker removed');
  const entries = nsKeys(sh, 'ledger').filter((x) => x.startsWith('act-v2-')).length;
  if (entries < entriesMax) violations.push(`entries decreased ${entriesMax} -> ${entries}`);
  return { implementation: variant ? 'variant' : naive ? 'A2+naive' : 'A2', steps, seed, races, crashes, compactions, entries, ledgerKeys: nsKeys(sh, 'ledger').length,
    violations: violations.length, examples: [...new Set(violations)].slice(0, 5) };
}

async function growth(L: M, variant: boolean, n: number, compactEvery: number): Promise<M> {
  const sh = sharedStore();
  let tick = 0; const clock = () => new Date(Date.parse('2026-12-15T06:00:00Z') + 1000 * tick++);
  const led = L.createLedger(view(sh), clock, async () => 'e1');
  for (let i = 0; i < n; i++) {
    const key = idKey(i);
    await led.reserve(key, 'ANSWER');
    for (const s of LIFE) await led.advance(key, s);
    if (variant && compactEvery > 0 && (i + 1) % compactEvery === 0) await led.compact();
  }
  // five still pending at the end, as in a real delivery pass
  for (let i = n; i < n + 5; i++) { const key = idKey(i); await led.reserve(key, 'ANSWER'); for (const s of LIFE.slice(0, 3)) await led.advance(key, s); }
  const t: number[] = []; let gets = 0;
  for (let rep = 0; rep < 15; rep++) { const g0 = sh.gets; const t0 = performance.now(); const l = await led.list([...PENDING]); t.push(performance.now() - t0); gets = sh.gets - g0; if (l.length !== 5) throw new Error(`listed ${l.length}`); }
  t.sort((a, b) => a - b);
  const lk = ledgerKeysOf(sh).length, lb = ledgerBytesOf(sh);
  return { implementation: variant ? (compactEvery > 0 ? 'variant (index + compaction)' : 'variant (index only)') : 'A2', answers: n, ledgerKeys: lk,
    keysPerAnswer: r3(lk / n), bytes: lb, bytesPerAnswer: r3(lb / n), listMedianMs: r3(t[7]!), entryReadsPerList: gets };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const root = args.find((a) => a.startsWith('--a2='))?.slice(5);
  if (!root) throw new Error('--a2=<checkout> required');
  const steps = Number(args.find((a) => a.startsWith('--steps='))?.slice(8) ?? 4000);
  const A2 = await import(pathToFileURL(join(root, 'src', 'activation', 'ledger.ts')).href);
  // The reference variant is a runtime patch of a specific ledger.ts; when Agent 2's source has moved on, its
  // anchors fail loudly and only Agent 2's own code is measured (recorded as variantUnavailable).
  let built: { url: string; sourceSha256: string } | null = null, variantUnavailable: string | null = null;
  try { built = buildLedgerVariant(root); } catch (e) { variantUnavailable = String((e as Error).message).slice(0, 200); }
  const V = built ? await import(built.url) : null;
  const naiveApplies = variantUnavailable === null; // the naive collector targets the a945a1b token layout (cas-<rev>-<key> in 'ledger')
  const race = [await raceScenario(A2, false, 'none'), ...(naiveApplies ? [await raceScenario(A2, false, 'naive')] : []), ...(V ? [await raceScenario(V, true, 'floor')] : [])];
  const fz: M[] = [];
  const mutPend = V ? await import(buildLedgerVariant(root, 'pend-order').url) : null;
  const mutFloor = V ? await import(buildLedgerVariant(root, 'no-floor-check').url) : null;
  for (const seed of [1, 2, 3]) {
    fz.push(await fuzz(A2, false, steps, seed, false));
    if (naiveApplies) fz.push(await fuzz(A2, false, steps, seed, true));
    if (V) {
      fz.push(await fuzz(V, true, steps, seed, false));
      fz.push({ ...(await fuzz(mutPend, true, steps, seed, false)), implementation: 'MUTANT variant: pending marker ordering reversed' });
      fz.push({ ...(await fuzz(mutFloor, true, steps, seed, false)), implementation: 'MUTANT variant: no floor re-read' });
    }
  }
  const cp = [await crashPoints(A2, 'A2'), ...(V ? [await crashPoints(V, 'variant'), await crashPoints(mutPend, 'MUTANT variant: pending marker ordering reversed'), await crashPoints(mutFloor, 'MUTANT variant: no floor re-read')] : [])];
  const gr: M[] = [];
  for (const n of [1000, 5000, 10000]) { gr.push(await growth(A2, false, n, 0)); if (V) { gr.push(await growth(V, true, n, 0)); gr.push(await growth(V, true, n, 100)); } }
  const out = { generatedAt: new Date().toISOString(), a2: spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim(), a2LedgerSha256: built?.sourceSha256 ?? null, variantUnavailable,
    env: { ...envLabel(), note: 'Cloud container, synthetic in-memory store. NOT a laptop measurement.' },
    race, fuzz: fz, crashPoints: cp, growth: gr };
  for (const r of race) console.log('race', JSON.stringify(r));
  for (const r of fz) console.log('fuzz', JSON.stringify(r));
  for (const r of cp) console.log('crash', JSON.stringify(r));
  for (const r of gr) console.log('growth', JSON.stringify(r));
  if (args.includes('--write')) {
    const tag = args.find((a) => a.startsWith('--tag='))?.slice(6);
    if (tag !== undefined && !/^[a-z0-9-]{1,32}$/.test(tag)) throw new Error('invalid --tag');
    const dir = join(HERE, '..', 'results'); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `a2-ledger${tag ? `-${tag}` : ''}.json`), `${JSON.stringify(out, null, 1)}\n`);
  }
}
if (import.meta.main) await main();
