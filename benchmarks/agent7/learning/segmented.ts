// Agent 7 P7.2 Part G: an isolated MODEL of segmented learning-memory storage, compared against Agent 4's
// whole-scope record. Research only: Agent 4 owns the design and the code; Agents 1, 5 and 6 own the
// storage contract, its review and the privacy rules. Only learning EVENTS are modelled (preferences, goals,
// priorities and retention stay small and would ride in the manifest).
//
// Design under test (all over the EXISTING PrivateStore contract: get/put/putIfAbsent/delete/keys):
//   epoch.<n>                          global deletion epoch, created with putIfAbsent (deleteAll bumps it)
//   man.<epoch>.<rev>.<scope>          immutable manifest revision, created with putIfAbsent = compare-and-swap.
//                                      The current manifest is the highest rev of the current epoch.
//   seg.<epoch>.<rev>.<nonce>.<i>.<scope>  immutable segment of ≤ cap events, written BEFORE the manifest that
//                                      references it; unreferenced segments are garbage (swept, never read).
// Rules that give atomicity, revision checks, deletion and retention:
//   commit      = putIfAbsent(man.e.r+1) then re-list: committed only if r+1 is still the max of the current
//                 epoch (stops the ABA case where cleanup deleted r+1 after r+2 existed).
//   deleteScope = commit a TOMBSTONE manifest r+1 (retrying until it wins), then delete segments and older
//                 manifests. A stale writer that read r can never commit r+1 again, so it cannot restore events.
//   deleteAll   = create epoch.n+1 first (readers ignore older epochs at once), then delete every other key.
//   sweep       = delete segments of older epochs, or unreferenced with rev ≤ current rev (rev > current may be
//                 a writer in flight; it becomes ≤ current, and sweepable, as soon as anyone commits).
//   memory off  = no store call except reading the settings record (same as Agent 4).
//
//   node benchmarks/agent7/learning/segmented.ts --a4=<checkout> [--write]

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { accountingStore, importFrom, round } from '../resilience/lib.ts';
const TAG = ((t) => { if (t !== undefined && !/^[a-z0-9-]{1,32}$/.test(t)) throw new Error('invalid --tag'); return t ? `-${t}` : ''; })(process.argv.find((a) => a.startsWith('--tag='))?.slice(6));

type M = Record<string, any>;
type Ev = M & { topicId: string; at: string };
const NS = 'learning-memory';
const SETTINGS = 'settings';

export interface Policy { maxEvents: number; maxEventAgeDays: number }
interface SegMeta { k: string; n: number; first: string; last: string }
interface Manifest { segs: SegMeta[]; tomb?: true; retention?: Policy }
export class Conflict extends Error { code = 'CONFLICT'; }

export interface SegmentedDeps { encodeRecord(kind: string, rev: number, data: unknown): Uint8Array; decodeRecord(b: Uint8Array, kind: string): { rev: number; data: unknown } }

export function createSegmentedMemory(store: M, deps: SegmentedDeps, clock: { now(): Date }, opts: { cap?: number; defaultRetention: Policy; onBeforeCommit?: () => Promise<void> }) {
  const cap = opts.cap ?? 64;
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => { const r = chain.then(fn, fn); chain = r.catch(() => undefined); return r; }; // per INSTANCE = per process
  let nonceSeq = 0;
  const nonce = (): string => `${process.pid.toString(36)}${(nonceSeq++).toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
  const dec = new TextDecoder();

  async function enabled(): Promise<boolean> {
    const b = await store.get(NS, SETTINGS);
    try { return b !== null && JSON.parse(dec.decode(b)).enabled === true; } catch { return false; }
  }
  const parse = (k: string, n: number): string[] | null => { const p = k.split('.'); return p.length < n + 1 ? null : [...p.slice(0, n), p.slice(n).join('.')]; };
  async function state(scope: string): Promise<{ keys: string[]; epoch: number; rev: number; man: Manifest | null }> {
    const keys = (await store.keys(NS)) as string[];
    let epoch = 0, rev = 0;
    for (const k of keys) if (k.startsWith('epoch.')) epoch = Math.max(epoch, Number(k.slice(6)));
    for (const k of keys) { const p = k.startsWith('man.') ? parse(k, 3) : null; if (p !== null && p[3] === scope && Number(p[1]) === epoch) rev = Math.max(rev, Number(p[2])); }
    if (rev === 0) return { keys, epoch, rev, man: null };
    const b = await store.get(NS, `man.${epoch}.${rev}.${scope}`);
    if (b === null) throw new Conflict('manifest vanished'); // a concurrent cleanup; caller retries
    return { keys, epoch, rev, man: deps.decodeRecord(b, 'lm-manifest').data as Manifest };
  }
  const readSeg = async (k: string): Promise<Ev[]> => { const b = await store.get(NS, k); if (b === null) throw Object.assign(new Error('segment missing'), { code: 'STORAGE_CORRUPT' }); return deps.decodeRecord(b, 'lm-seg').data as Ev[]; };

  /** Builds and commits the next manifest. `edit` returns new segment lists (events per new segment are written here). */
  async function commit(scope: string, edit: (cur: { man: Manifest | null; segs: SegMeta[] }) => Promise<{ segs: (SegMeta | Ev[])[]; tomb?: true; retention?: Policy }>): Promise<void> {
    const cur = await state(scope);
    const rev = cur.rev + 1, id = nonce();
    const live = cur.man === null || cur.man.tomb === true ? [] : cur.man.segs;
    const plan = await edit({ man: cur.man, segs: live });
    const written: string[] = [];
    const segs: SegMeta[] = [];
    try {
      for (const s of plan.segs) {
        if (!Array.isArray(s)) { segs.push(s); continue; }
        if (s.length === 0) continue;
        const k = `seg.${cur.epoch}.${rev}.${id}.${segs.length}.${scope}`;
        await store.put(NS, k, deps.encodeRecord('lm-seg', 0, s)); written.push(k);
        segs.push({ k, n: s.length, first: s[0]!.at, last: s[s.length - 1]!.at });
      }
      const man: Manifest = { segs, ...(plan.tomb ? { tomb: true as const } : {}), ...(plan.tomb !== true && (plan.retention ?? cur.man?.retention) !== undefined ? { retention: plan.retention ?? cur.man!.retention! } : {}) }; // deleteScope also drops the scope's retention policy, as Agent 4 does
      await opts.onBeforeCommit?.();
      const mk = `man.${cur.epoch}.${rev}.${scope}`;
      if (!(await store.putIfAbsent(NS, mk, deps.encodeRecord('lm-manifest', rev, man)))) throw new Conflict('revision taken');
      const after = await state(scope);
      if (after.epoch !== cur.epoch || after.rev !== rev) throw new Conflict('superseded'); // ABA guard
    } catch (e) {
      for (const k of written) await store.delete(NS, k).catch(() => undefined); // best effort; sweep covers crashes
      throw e;
    }
    await sweep(scope).catch(() => undefined); // best effort cleanup of replaced segments and old manifests
  }

  async function sweep(scope: string): Promise<number> {
    const cur = await state(scope);
    const ref = new Set((cur.man?.segs ?? []).map((s) => s.k));
    let n = 0;
    for (const k of cur.keys) {
      if (k.startsWith('epoch.')) { if (Number(k.slice(6)) < cur.epoch) { await store.delete(NS, k); n++; } continue; }
      const p = k.startsWith('man.') ? parse(k, 3) : k.startsWith('seg.') ? parse(k, 5) : null;
      if (p === null || p[p.length - 1] !== scope) continue;
      const e = Number(p[1]), r = Number(p[2]);
      const garbage = e < cur.epoch || (p[0] === 'man' ? r < cur.rev : !ref.has(k) && r <= cur.rev);
      if (garbage) { await store.delete(NS, k); n++; }
    }
    return n;
  }

  /** Exactly applyRetentionTo on the concatenation: events are sorted by `at`, so age removes a prefix and count
   *  keeps the last maxEvents. Only boundary segments are read and rewritten. `overlay`: segments not yet written. */
  async function retain(segs: (SegMeta | Ev[])[], policy: Policy, nowMs: number): Promise<(SegMeta | Ev[])[]> {
    const cutoffMs = nowMs - policy.maxEventAgeDays * 86_400_000;
    const meta = (s: SegMeta | Ev[]) => (Array.isArray(s) ? { n: s.length, first: s[0]!.at, last: s[s.length - 1]!.at } : s);
    const out: (SegMeta | Ev[])[] = [];
    let total = segs.reduce((a, s) => a + meta(s).n, 0);
    for (const s of segs) {
      const m = meta(s);
      if (m.n === 0 || Date.parse(m.last) < cutoffMs || total - m.n >= policy.maxEvents) { total -= m.n; continue; } // whole segment goes
      if (Date.parse(m.first) < cutoffMs || total > policy.maxEvents) {
        let ev = (Array.isArray(s) ? s : await readSeg(s.k)).filter((e) => Date.parse(e.at) >= cutoffMs);
        total -= m.n - ev.length;
        if (total > policy.maxEvents) { const drop = total - policy.maxEvents; ev = ev.slice(drop); total -= drop; }
        out.push(ev);
      } else out.push(s);
    }
    return out;
  }

  return {
    sweep: (scope: string) => serial(() => sweep(scope)),
    enable: () => serial(() => store.put(NS, SETTINGS, new TextEncoder().encode(JSON.stringify({ version: 1, enabled: true })))),
    disable: () => serial(() => store.put(NS, SETTINGS, new TextEncoder().encode(JSON.stringify({ version: 1, enabled: false })))),
    async events(scope: string): Promise<Ev[]> {
      const cur = await state(scope);
      if (cur.man === null || cur.man.tomb === true) return [];
      // Retention on read (Agent 4 S6-G02): expired events are never returned; the next commit drops them physically.
      const kept = await retain(cur.man.segs, cur.man.retention ?? opts.defaultRetention, clock.now().getTime());
      const out: Ev[] = [];
      for (const s of kept) out.push(...(Array.isArray(s) ? s : await readSeg(s.k)));
      return out;
    },
    /** `event` must already be validated (Agent 4's validateEvent); retention uses the clock, as Agent 4 does. */
    record: (scope: string, event: Ev) => serial(async () => {
      if (!(await enabled())) return 'disabled' as const;
      await commit(scope, async ({ man, segs }) => {
        // Stable insertion after every event with at ≤ event.at (Agent 4: push, then stable sort by at).
        let i = segs.length - 1;
        while (i > 0 && segs[i]!.first > event.at) i--;
        const next: (SegMeta | Ev[])[] = segs.slice();
        const head = segs[segs.length - 1];
        if (i < 0 || (i === segs.length - 1 && head!.n >= cap && event.at >= head!.last)) next.push([event]); // new head, nothing read
        else {
          const ev = await readSeg(segs[i]!.k);
          let p = ev.length; while (p > 0 && ev[p - 1]!.at > event.at) p--;
          ev.splice(p, 0, event);
          next.splice(i, 1, ...(ev.length > cap ? [ev.slice(0, ev.length >> 1), ev.slice(ev.length >> 1)] : [ev])); // split in halves
        }
        const kept = await retain(next, man?.retention ?? opts.defaultRetention, clock.now().getTime());
        return { segs: kept };
      });
      return 'recorded' as const;
    }),
    setRetention: (scope: string, policy: Policy) => serial(() => commit(scope, async ({ segs }) => ({ segs: await retain(segs, policy, clock.now().getTime()), retention: policy }))),
    deleteTopic: (scope: string, topicId: string) => serial(() => commit(scope, async ({ segs }) => {
      const out: (SegMeta | Ev[])[] = [];
      for (const s of segs) { const ev = await readSeg(s.k); const f = ev.filter((e) => e.topicId !== topicId); out.push(f.length === ev.length ? s : f); }
      return { segs: out };
    })),
    deleteScope: (scope: string) => serial(async () => {
      for (let attempt = 0; ; attempt++) {
        try { await commit(scope, async () => ({ segs: [], tomb: true })); return; } catch (e) { if (!(e instanceof Conflict) || attempt >= 20) throw e; }
      }
    }),
    deleteAll: () => serial(async () => {
      const keys = (await store.keys(NS)) as string[];
      let epoch = 0; for (const k of keys) if (k.startsWith('epoch.')) epoch = Math.max(epoch, Number(k.slice(6)));
      while (!(await store.putIfAbsent(NS, `epoch.${epoch + 1}`, new Uint8Array(0)))) epoch++;
      for (const k of keys) if (k !== `epoch.${epoch + 1}`) await store.delete(NS, k);
    }),
  };

}

// ---------------------------------------------------------------------------------------------------------------
// Driver: equivalence with Agent 4, write cost, and fault/race scenarios.

/** A store view with its own identity (so Agent 4's per-store lock treats it as another process) and a gate on puts. */
export const K1_KEY = /^[A-Za-z0-9_.-]{1,128}$/; // Agent 5 I2 §1 proposed key pattern
const keyOk = (k: string): string => { if (!K1_KEY.test(k)) throw new Error(`key outside the K-1 pattern: ${k}`); return k; };
export function view(base: M, gate?: (op: string, key: string) => Promise<void>): M {
  return {
    get: (ns: string, k: string) => base.get(ns, k),
    put: async (ns: string, k: string, v: Uint8Array) => { await gate?.('put', keyOk(k)); return base.put(ns, k, v); },
    putIfAbsent: async (ns: string, k: string, v: Uint8Array) => { await gate?.('putIfAbsent', keyOk(k)); return base.putIfAbsent(ns, k, v); },
    delete: (ns: string, k: string) => base.delete(ns, k),
    keys: (ns: string) => base.keys(ns),
  };
}
const deferred = () => { let open!: () => void; const p = new Promise<void>((r) => { open = r; }); return { p, open }; };

export async function experiments(root: string, opts: { fuzzSteps?: number; sizes?: number[] } = {}): Promise<M> {
  const st = await importFrom(root, 'src/study/index.ts');
  const sto = await importFrom(root, 'src/study/storage.ts');
  const deps: SegmentedDeps = { encodeRecord: sto.encodeRecord, decodeRecord: sto.decodeRecord };
  const defaultRetention = { maxEvents: st.DEFAULT_RETENTION.maxEvents, maxEventAgeDays: st.DEFAULT_RETENTION.maxEventAgeDays };
  const SCOPE = 'nb-synthetic';
  const mkEvent = (topic: string, ms: number, k: number): { input: M; event: Ev } => {
    const input = { topicId: topic, subject: 'mathematics', activity: 'practice', outcome: k % 3 === 0 ? 'incorrect' : 'correct', hintsUsed: k % 4, difficulty: 1 + (k % 5), at: new Date(ms).toISOString() };
    return { input, event: st.validateEvent(input) as Ev };
  };
  const out: M = {};

  // 1. Equivalence fuzz: identical seeded operation sequences on Agent 4's learning memory and the model.
  {
    const rnd = st.seededRandom('agent7-p72-segmented');
    const clock = st.fixedClock('2026-01-01T00:00:00Z');
    const a4 = st.createLearningMemory(accountingStore(), clock); await a4.enable();
    const sm = createSegmentedMemory(accountingStore(), deps, clock, { cap: 8, defaultRetention }); await sm.enable();
    const steps = opts.fuzzSteps ?? 1500;
    let mismatches = 0, first: M | null = null; const ops: Record<string, number> = {};
    for (let k = 0; k < steps; k++) {
      const r = rnd(); let op: string;
      if (r < 0.80) { op = 'record'; const back = rnd() < 0.2 ? Math.floor(rnd() * 20 * 86_400_000) : Math.floor(rnd() * 1000); const e = mkEvent(`math.t${Math.floor(rnd() * 5)}`, clock.now().getTime() - back, k); await a4.record(SCOPE, e.input); await sm.record(SCOPE, e.event); }
      else if (r < 0.86) { op = 'advance'; clock.advanceDays(1 + Math.floor(rnd() * 5)); }
      else if (r < 0.92) { op = 'setRetention'; const p = { maxEvents: 50 + Math.floor(rnd() * 100), maxEventAgeDays: 7 + Math.floor(rnd() * 30) }; await a4.setRetention(SCOPE, p); await sm.setRetention(SCOPE, p); }
      else if (r < 0.98) { op = 'deleteTopic'; const t = `math.t${Math.floor(rnd() * 5)}`; await a4.deleteTopic(SCOPE, t).catch(() => 0); await sm.deleteTopic(SCOPE, t); }
      else { op = 'deleteScope'; await a4.deleteScope(SCOPE); await sm.deleteScope(SCOPE); }
      ops[op] = (ops[op] ?? 0) + 1;
      const x = JSON.stringify(await a4.events(SCOPE)), y = JSON.stringify(await sm.events(SCOPE));
      if (x !== y) { mismatches++; first ??= { step: k, op, a4: JSON.parse(x).map((e: Ev) => e.at.slice(5, 19)), model: JSON.parse(y).map((e: Ev) => e.at.slice(5, 19)) }; }
    }
    out.equivalence = { steps, cap: 8, ops, mismatches, first, finalEvents: (await sm.events(SCOPE)).length };
  }

  // 2. Write cost per record at N existing events (Agent 4 whole-scope record vs model, cap 64).
  out.cost = [];
  for (const n of opts.sizes ?? [100, 500, 2000]) {
    const row: M = { existingEvents: n };
    for (const which of ['a4', 'model'] as const) {
      const base = accountingStore(); let bytes = 0, puts = 0, gets = 0;
      const counted = { ...view(base), get: (ns: string, k: string) => { gets++; return base.get(ns, k); }, put: async (ns: string, k: string, v: Uint8Array) => { bytes += v.byteLength; puts++; return base.put(ns, k, v); }, putIfAbsent: async (ns: string, k: string, v: Uint8Array) => { bytes += v.byteLength; puts++; return base.putIfAbsent(ns, k, v); } };
      const clock = st.fixedClock('2026-01-01T00:00:00Z');
      const mem: M = which === 'a4' ? st.createLearningMemory(counted, clock) : createSegmentedMemory(counted, deps, clock, { cap: 64, defaultRetention });
      await mem.enable();
      for (let k = 0; k < n; k++) { const e = mkEvent(`math.t${k % 7}`, clock.now().getTime() + k * 1000, k); await (which === 'a4' ? mem.record(SCOPE, e.input) : mem.record(SCOPE, e.event)); }
      bytes = 0; puts = 0; gets = 0;
      const M_ = 50, t0 = performance.now();
      for (let k = 0; k < M_; k++) { const e = mkEvent(`math.t${k % 7}`, clock.now().getTime() + (n + k) * 1000, k); await (which === 'a4' ? mem.record(SCOPE, e.input) : mem.record(SCOPE, e.event)); }
      const ms = (performance.now() - t0) / M_;
      const r0 = performance.now(); const evs = await mem.events(SCOPE); const readMs = performance.now() - r0;
      row[which] = { bytesWrittenPerRecord: Math.round(bytes / M_), putsPerRecord: round(puts / M_), getsPerRecord: round(gets / M_), msPerRecord: round(ms), readAllMs: round(readMs), events: evs.length, storedBytes: base.bytes(), keys: base.count() };
    }
    out.cost.push(row);
  }

  // 3. Fault and race scenarios.
  const sc: M = {};
  const setup = async (cap = 4) => {
    const base = accountingStore(); const clock = st.fixedClock('2026-01-01T00:00:00Z');
    const A = createSegmentedMemory(view(base), deps, clock, { cap, defaultRetention }); await A.enable();
    for (let k = 0; k < 10; k++) await A.record(SCOPE, mkEvent('math.t1', clock.now().getTime() + k, k).event);
    return { base, clock, A };
  };
  const scopeKeys = async (base: M) => ((await base.keys(NS)) as string[]).filter((k) => k.endsWith(`.${SCOPE}`));
  // 3a. Stale writer (another process) after deleteScope.
  {
    const { base, clock, A } = await setup(); const g = deferred(), reached = deferred();
    const B = createSegmentedMemory(view(base), deps, clock, { cap: 4, defaultRetention, onBeforeCommit: async () => { reached.open(); await g.p; } });
    const pending = B.record(SCOPE, mkEvent('math.t1', clock.now().getTime() + 99, 99).event).then(() => 'committed', (e) => e.code ?? String(e));
    await reached.p; await A.deleteScope(SCOPE); g.open();
    const result = await pending; await A.sweep(SCOPE);
    sc.staleWriterAfterDeleteScope = { writer: result, eventsAfter: (await A.events(SCOPE)).length, segmentKeysLeft: (await scopeKeys(base)).filter((k) => k.startsWith('seg.')).length, pass: result === 'CONFLICT' && (await A.events(SCOPE)).length === 0 };
  }
  // 3b. ABA: writer read rev r; others commit r+1, r+2 and cleanup deletes man r+1; the writer's putIfAbsent(r+1) then succeeds.
  {
    const { base, clock, A } = await setup(); const g = deferred(), reached = deferred();
    const B = createSegmentedMemory(view(base), deps, clock, { cap: 4, defaultRetention, onBeforeCommit: async () => { reached.open(); await g.p; } });
    const pending = B.record(SCOPE, mkEvent('math.t2', clock.now().getTime() + 99, 99).event).then(() => 'committed', (e) => e.code ?? String(e));
    await reached.p; await A.record(SCOPE, mkEvent('math.t1', clock.now().getTime() + 50, 50).event); await A.record(SCOPE, mkEvent('math.t1', clock.now().getTime() + 51, 51).event);
    g.open(); const result = await pending; await A.sweep(SCOPE);
    const ev = await A.events(SCOPE);
    sc.abaAfterCleanup = { writer: result, events: ev.length, staleEventVisible: ev.some((e) => e.topicId === 'math.t2'), pass: result === 'CONFLICT' && !ev.some((e) => e.topicId === 'math.t2') && ev.length === 12 };
  }
  // 3c. Stale writer after deleteAll (epoch bump).
  {
    const { base, clock, A } = await setup(); const g = deferred(), reached = deferred();
    const B = createSegmentedMemory(view(base), deps, clock, { cap: 4, defaultRetention, onBeforeCommit: async () => { reached.open(); await g.p; } });
    const pending = B.record(SCOPE, mkEvent('math.t1', clock.now().getTime() + 99, 99).event).then(() => 'committed', (e) => e.code ?? String(e));
    await reached.p; await A.deleteAll(); g.open(); const result = await pending; await A.sweep(SCOPE);
    sc.staleWriterAfterDeleteAll = { writer: result, events: (await A.events(SCOPE)).length, keysLeft: ((await base.keys(NS)) as string[]).length, pass: result === 'CONFLICT' && (await A.events(SCOPE)).length === 0 };
  }
  // 3d. Failed write at every put position of one record (crash-equivalent): state unchanged, retry works, sweep leaves no orphan.
  {
    const rows: M[] = [];
    for (let fail = 0; fail < 4; fail++) {
      const { base, clock, A } = await setup();
      const before = JSON.stringify(await A.events(SCOPE)); let n = 0;
      base.refuseWrites(() => n++ === fail);
      const r = await A.record(SCOPE, mkEvent('math.t3', clock.now().getTime() + 99, 99).event).then(() => 'ok', (e: M) => e.code ?? 'error');
      base.refuseWrites(null);
      const unchanged = r === 'ok' ? null : JSON.stringify(await A.events(SCOPE)) === before;
      const retry = r === 'ok' ? 'n/a' : await A.record(SCOPE, mkEvent('math.t3', clock.now().getTime() + 99, 99).event).then(() => 'ok', (e: M) => e.code ?? 'error');
      await A.sweep(SCOPE);
      const ks = await scopeKeys(base); const refs = (await A.events(SCOPE)).length;
      rows.push({ failAtWrite: fail, first: r, stateUnchanged: unchanged, retry, eventsAfter: refs, manifests: ks.filter((k) => k.startsWith('man.')).length, segments: ks.filter((k) => k.startsWith('seg.')).length });
    }
    sc.failedWrites = { rows, pass: rows.every((x) => x.first === 'ok' || (x.stateUnchanged === true && x.retry === 'ok' && x.eventsAfter === 11 && x.manifests === 1)) };
  }
  // 3e. Memory off: zero writes.
  {
    const base = accountingStore(); let writes = 0;
    const v = { ...view(base), put: async (...a: [string, string, Uint8Array]) => { writes++; return base.put(...a); }, putIfAbsent: async (...a: [string, string, Uint8Array]) => { writes++; return base.putIfAbsent(...a); }, delete: async (...a: [string, string]) => { writes++; return base.delete(...a); } };
    const sm = createSegmentedMemory(v, deps, st.fixedClock('2026-01-01T00:00:00Z'), { defaultRetention });
    const r = await sm.record(SCOPE, mkEvent('math.t1', Date.parse('2026-01-01T00:00:00Z'), 1).event);
    sc.memoryOff = { result: r, storeWrites: writes, keys: base.count(), pass: r === 'disabled' && writes === 0 && base.count() === 0 };
  }
  // 3f. Corruption: every single-bit flip of one segment and of the manifest is refused (checksummed envelope).
  {
    const { base, A } = await setup(); const ks = await scopeKeys(base);
    const rows: M[] = [];
    for (const kind of ['seg.', 'man.']) {
      const k = ks.find((x) => x.startsWith(kind))!; const id = `${NS}\u0000${k}`; const orig = base.raw.get(id)!;
      let accepted = 0, total = 0;
      for (let b = 0; b < orig.length; b++) for (let bit = 0; bit < 8; bit++) {
        const c = orig.slice(); c[b]! ^= 1 << bit; base.raw.set(id, c); total++;
        try { const ev = await A.events(SCOPE); if (ev.length === 10) accepted++; } catch { /* refused */ }
      }
      base.raw.set(id, orig); rows.push({ record: kind === 'seg.' ? 'segment' : 'manifest', flips: total, silentlyAccepted: accepted });
    }
    sc.corruption = { rows, note: 'Accepted = read returned 10 events; a flip that renames a field to an equal JSON value can still pass (same as Agent 4 envelope control).' };
  }
  // 3g. The same stale-writer race against AGENT 4's learning memory (two processes = two store views, separate locks).
  {
    const base = accountingStore(); const clock = st.fixedClock('2026-01-01T00:00:00Z');
    const g = deferred(), reached = deferred();
    const A = st.createLearningMemory(view(base), clock);
    const B = st.createLearningMemory(view(base, async (op: string, k: string) => { if (op === 'put' && k === `scope.${SCOPE}`) { reached.open(); await g.p; } }), clock);
    await A.enable();
    for (let k = 0; k < 10; k++) await A.record(SCOPE, mkEvent('math.t1', clock.now().getTime() + k, k).input);
    const pending = B.record(SCOPE, mkEvent('math.t1', clock.now().getTime() + 99, 99).input).then(() => 'committed', (e: M) => e.code ?? String(e));
    await reached.p; await A.deleteScope(SCOPE); const afterDelete = (await A.events(SCOPE)).length; g.open();
    const result = await pending; const after = (await A.events(SCOPE)).length;
    sc.agent4StaleWriterAfterDeleteScope = { writer: result, eventsAfterDelete: afterDelete, eventsAfterStaleWrite: after, deletedEventsRestored: after > 1, note: 'Agent 4 documents single-process use (storage.ts:13-14); this shows why the cross-process requirement matters before a second writer exists.' };
  }
  out.scenarios = sc;
  return out;
}

async function main(): Promise<void> {
  const root = process.argv.find((a) => a.startsWith('--a4='))?.slice(5);
  if (root === undefined) throw new Error('--a4=<checkout> required');
  const r = await experiments(root);
  console.log(JSON.stringify(r, null, 1));
  if (process.argv.includes('--write')) {
    const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'results'); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `a4-segmented${TAG}.json`), `${JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, ...r }, null, 1)}\n`);
    const s = r.scenarios;
    writeFileSync(join(dir, `a4-segmented${TAG}.md`), ['# Agent 7 P7.2 Part G: segmented learning-memory MODEL vs Agent 4 whole-scope record', '',
      `Generated ${new Date().toISOString()} by \`node benchmarks/agent7/learning/segmented.ts --a4=<checkout> --write\` (cloud, synthetic events). Model only: not a proposal to change Agent 4's code without Agents 1, 4, 5, 6.`, '',
      `## Equivalence with Agent 4 (seeded fuzz, segment cap ${r.equivalence.cap})`, '', `${r.equivalence.steps} steps (${JSON.stringify(r.equivalence.ops)}); event lists compared after every step: **${r.equivalence.mismatches} mismatches**.`, '',
      '## Write cost per record (50 records measured after N existing events)', '',
      '| Existing events | A4 bytes/record | Model bytes/record | A4 ms/record | Model ms/record | A4 puts | Model puts | A4 gets | Model gets | Read all: A4 ms / model ms | Model keys |', '|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|',
      ...r.cost.map((c: M) => `| ${c.existingEvents} | ${c.a4.bytesWrittenPerRecord} | ${c.model.bytesWrittenPerRecord} | ${c.a4.msPerRecord} | ${c.model.msPerRecord} | ${c.a4.putsPerRecord} | ${c.model.putsPerRecord} | ${c.a4.getsPerRecord} | ${c.model.getsPerRecord} | ${c.a4.readAllMs} / ${c.model.readAllMs} | ${c.model.keys} |`), '',
      '## Faults and races', '', '| Scenario | Result | Pass |', '|---|---|---|',
      `| Stale writer (other process) commits after deleteScope | writer ${s.staleWriterAfterDeleteScope.writer}; events after ${s.staleWriterAfterDeleteScope.eventsAfter}; segment keys left ${s.staleWriterAfterDeleteScope.segmentKeysLeft} | ${s.staleWriterAfterDeleteScope.pass} |`,
      `| ABA: cleanup deleted rev r+1, stale writer re-creates it | writer ${s.abaAfterCleanup.writer}; stale event visible ${s.abaAfterCleanup.staleEventVisible} | ${s.abaAfterCleanup.pass} |`,
      `| Stale writer after deleteAll | writer ${s.staleWriterAfterDeleteAll.writer}; events ${s.staleWriterAfterDeleteAll.events}; keys left ${s.staleWriterAfterDeleteAll.keysLeft} | ${s.staleWriterAfterDeleteAll.pass} |`,
      `| Refused write at each put position | ${s.failedWrites.rows.map((x: M) => `#${x.failAtWrite}: ${x.first}${x.first === 'ok' ? '' : `, unchanged ${x.stateUnchanged}, retry ${x.retry}`}, manifests ${x.manifests}, segments ${x.segments}`).join('; ')} | ${s.failedWrites.pass} |`,
      `| Memory off | ${s.memoryOff.result}; store writes ${s.memoryOff.storeWrites} | ${s.memoryOff.pass} |`,
      ...s.corruption.rows.map((x: M) => `| Single-bit flips, ${x.record} | ${x.silentlyAccepted}/${x.flips} silently accepted | ${x.silentlyAccepted === 0} |`),
      `| **Agent 4 today**: stale writer after deleteScope (two processes) | writer ${s.agent4StaleWriterAfterDeleteScope.writer}; events after delete ${s.agent4StaleWriterAfterDeleteScope.eventsAfterDelete}, after stale write ${s.agent4StaleWriterAfterDeleteScope.eventsAfterStaleWrite} | restored: ${s.agent4StaleWriterAfterDeleteScope.deletedEventsRestored} |`, ''].join('\n'));
  }
}

if (import.meta.main) await main();
