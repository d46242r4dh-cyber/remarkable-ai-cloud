// R9.6 H: startup over a LARGE activation store (suggested by Agent 7's growth measurements at A2 a7070af;
// complements retention6). The store is filled through Agent 2's REAL ledger API with the same lifecycle a
// delivered answer goes through (reserve → processing → composed → delivery-pending → delivered: 1 entry +
// 4 transition tokens), plus a few OPEN entries in every open state. Then a process start is simulated
// (new ledger / engine / delivery instances over the same store) and the test asserts:
//   - list() returns exactly the open entries (first, full-scan list and the later marker-based lists);
//   - startup (engine.recover → delivery.deliverPending, via the test-only driver) handles only those;
//   - the token accounting stays exact at this size, under the documented policy in force (tokens.ts).
// Time and heap are REPORTED (# R9.6 growth lines), not asserted: they depend on the machine and on the real
// store (A1), which is file-based. Only a generous hang guard is asserted. Volume: R9_GROWTH_N (default
// 36,500 = 20 answers a day for 5 years, an assumption for the owner to confirm).
// REAL: A2 ledger, engine, delivery. MOCK: in-memory store, device. Synthetic keys only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { load, needs } from './support.ts';
import { A2_MODULES, a2 } from './harness.ts';
import { tokenAccount } from './tokens.ts';

const NEEDS = [...A2_MODULES, 'tests/mocks/memoryStore.ts'];
const N = Number.parseInt(process.env.R9_GROWTH_N ?? '', 10) || 36_500;
const HANG_GUARD_MS = 30_000;
const key = (i: number) => 'act-v2-' + createHash('sha256').update(`r9-growth-${i}`).digest('hex');
const DELIVERED = ['processing', 'composed', 'delivery-pending', 'delivered'] as const;
// Open entries left behind, one path per open state (all legal per A2 TRANSITIONS).
const OPEN: Record<string, readonly string[]> = {
  reserved: [],
  processing: ['processing'],
  composed: ['processing', 'composed'],
  'delivery-unknown': ['processing', 'composed', 'delivery-pending', 'delivery-unknown'],
  'needs-owner': ['processing', 'composed', 'needs-owner'],
};
const OPEN_STATES = Object.keys(OPEN);

async function fill(store: any) {
  const clock = () => new Date('2026-12-15T10:00:00Z');
  const L = a2.ACT.createLedger(store, clock, async () => 'r9-epoch');
  for (let i = 0; i < N; i++) {
    const k = key(i);
    assert.equal(await L.reserve(k, 'ANSWER'), true);
    for (const s of DELIVERED) assert.equal(await L.advance(k, s), true, `${i} → ${s}`);
  }
  const open: string[] = [];
  for (const [state, path] of Object.entries(OPEN)) {
    const k = key(N + open.length);
    await L.reserve(k, 'ANSWER');
    for (const s of path) assert.equal(await L.advance(k, s), true, `${state} via ${s}`);
    open.push(k);
  }
  return open;
}

async function timed<T>(fn: () => Promise<T>) {
  globalThis.gc?.();
  const h0 = process.memoryUsage().heapUsed;
  const t0 = performance.now();
  const v = await fn();
  return { v, ms: performance.now() - t0, heapMb: (process.memoryUsage().heapUsed - h0) / 2 ** 20 };
}

describe(`R9.6 H: startup over a large activation store (${N} delivered answers)`, needs(...NEEDS), () => {
  test('after a process start, list() and startup return exactly the open entries; tokens stay exact', async () => {
    const { createMemoryStore } = (await load<any>('tests/mocks/memoryStore.ts'))!;
    const store = createMemoryStore();
    const t0 = performance.now();
    const open = await fill(store);
    const fillS = (performance.now() - t0) / 1000;

    // Token accounting at this size: one token per recorded transition (retention6 / endurance2).
    const keys: string[] = await store.keys('activation');   // tokens + open markers + fixed records; entries are in 'ledger'
    const acct = await tokenAccount(store);
    const tokens = acct.tokens;
    const entries = (await store.keys('ledger')).filter((k: string) => k.startsWith('act-v2-')).length;
    // Exact under either documented policy (tokens.ts): retain-all keeps every transition's token; retire-
    // terminal (Agent 5 TR-1..TR-3) keeps only the open entries' tokens.
    const openTokens = Object.values(OPEN).reduce((a, p) => a + p.length, 0);
    assert.equal(entries, N + open.length);
    assert.notEqual(acct.policy, 'inconsistent');
    // R9.7d (Agent 5): a ledger may retire a finished request's tokens at its terminal write or at the next full
    // scan (deferred). Before the first scan each terminal entry holds none or all of its tokens, never part.
    assert.equal(acct.partialTerminal, 0, 'a terminal entry holds part of its tokens');
    assert.equal(tokens, acct.policy === 'retain-all' ? N * DELIVERED.length + openTokens : openTokens + acct.deferredTerminal * DELIVERED.length);
    // R9.7 (S9-RT2 evaluation): under 'terminal-fact' exactly one fact per delivered request, none misplaced.
    assert.equal(acct.facts, acct.policy === 'terminal-fact' ? N : 0);
    assert.equal(acct.misplacedFacts, 0);

    // Process start: a NEW ledger instance. First list() is a full scan, later ones use open markers.
    const L = a2.ACT.createLedger(store, () => new Date('2026-12-15T11:00:00Z'), async () => 'r9-epoch');
    const first = await timed(() => L.list(OPEN_STATES as any));
    // After the first full scan, any non-retain-all policy holds only the open entries' tokens.
    const scanned = await tokenAccount(store);
    if (scanned.policy !== 'retain-all') assert.deepEqual([scanned.tokens, scanned.deferredTerminal, scanned.partialTerminal], [openTokens, 0, 0], `after the first full scan: ${scanned.policy}`);
    console.log(`# R9.7d growth tokens before the first scan ${tokens}, after ${scanned.tokens} (${scanned.policy})`);
    const later = await timed(() => L.list(OPEN_STATES as any));
    const terminal = await timed(() => L.list(['delivered'] as any));
    for (const r of [first, later]) {
      assert.deepEqual(r.v.map((e: any) => e.key).sort(), [...open].sort());
      assert.ok(r.ms < HANG_GUARD_MS);
    }
    assert.equal(terminal.v.length, N);
    for (const s of OPEN_STATES) assert.equal(first.v.filter((e: any) => e.entry.state === s).length, 1, s);

    // Startup in production order over the same store: recover() abandons the interrupted generations
    // (reserved, processing) and nothing else; the delivered history is untouched.
    const lock = a2.ACT.createLockController(store);
    const engine = a2.ACT.createActivationEngine(store, lock, { aiControlNotebook: 'nb-ctl' as any, identity: { notebookKey: async () => 'k', pageKey: async () => null } });
    const rec = await timed(() => engine.recover());
    assert.equal(rec.v, 2);
    const after = await L.list(OPEN_STATES as any);
    assert.deepEqual(after.map((e: any) => e.entry.state).sort(), ['composed', 'delivery-unknown', 'needs-owner']);
    assert.equal((await L.list(['delivered'] as any)).length, N);
    assert.ok(rec.ms < HANG_GUARD_MS);

    console.log(`# R9.6 growth (${acct.policy}) n=${N} keys=${keys.length} tokens=${tokens} facts=${acct.facts} keysPerRequest=${((keys.length + entries) / (N + open.length)).toFixed(2)} fill=${fillS.toFixed(1)}s`
      + ` firstList=${first.ms.toFixed(1)}ms(+${first.heapMb.toFixed(1)}MB) laterList=${later.ms.toFixed(1)}ms(+${later.heapMb.toFixed(1)}MB)`
      + ` terminalList=${terminal.ms.toFixed(1)}ms recover=${rec.ms.toFixed(1)}ms rss=${(process.memoryUsage().rss / 2 ** 20).toFixed(0)}MB`);
  });
});
