// Agent 9 R9.3 K: concurrency and endurance at 100, 500, 2,000 and 5,000 requests, in two separate
// workloads:
//   normal        - no injected fault: every upload succeeds, no restart, cancellation or lock;
//   failure       - seeded transport faults (as R9.2), 2% restarts, 1% cancelled generations and
//                   1% locks between composition and delivery (unlocked from the PC afterwards).
// Measured per run: successes, controlled refusals, duplicates, owner interventions, unresolved
// requests, heap and storage growth, cancellations, restarts (recovery) and reproducibility.
// Correctness is asserted; timings and heap figures are printed for context only (performance is
// Agent 7's). Everything runs over the IN-MEMORY mock store in ONE process: nothing here is
// evidence about cross-process persistence (see the A1 acceptance specifications at the end).
// Requires A2 @ 43cd500. Synthetic data only. Safety rules are not relaxed to reduce interventions.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { needs, prng } from './support.ts';
import { scriptedLlm, scriptedUploadPort } from './faults.ts';
import { A2_MODULES, JSON_REPLY, Q, harness } from './harness.ts';
import { isFact, tokenAccount } from './tokens.ts';

const NEEDS = [...A2_MODULES, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const live = () => new AbortController().signal;
type Fault = 'ok' | 'unavailable-not-sent' | 'disconnected-unknown' | 'stored-then-lost';
const FAULTS: readonly Fault[] = ['ok', 'ok', 'ok', 'ok', 'unavailable-not-sent', 'disconnected-unknown', 'stored-then-lost'];
const NS = ['activation', 'ledger', 'lock'];

// R9.6: transition tokens (`cas-…` in 'activation', one per recorded ledger transition since A2 P1e/P1f) are
// safety records (retention6.test.ts), retained at A2 a7070af; Agent 5 TR-1..TR-3 would retire them on a
// terminal write (tokens.ts accounts for either). They are counted separately so the
// original bounds keep their meaning: no left-over responses or PDFs, and one ledger entry per command.
async function storageBytes(store: any): Promise<{ keys: number; bytes: number; tokens: number; revisions: number }> {
  let keys = 0, bytes = 0, tokens = 0, revisions = 0;
  for (const ns of NS) for (const k of await store.keys(ns)) {
    if (ns === 'activation' && k.startsWith('cas-')) { tokens++; continue; }
    // R9.7: S9-RT2 terminal facts (one per finished request, by design) are counted separately like tokens and
    // accounted for exactly (tokens.ts: misplacedFacts 0, facts <= n), so the original bound keeps its meaning.
    if (ns === 'activation' && isFact(k)) continue;
    keys++; bytes += (await store.get(ns, k))?.length ?? 0;
  }
  for (const k of await store.keys('ledger')) {
    try { const e = JSON.parse(new TextDecoder().decode(await store.get('ledger', k))); if (Number.isSafeInteger(e?.rev)) revisions += e.rev; } catch { /* not an entry */ }
  }
  return { keys, bytes, tokens, revisions };
}

async function workload(n: number, seed: number, mode: 'normal' | 'failure') {
  const rnd = prng(seed);
  const port: any = scriptedUploadPort(['ok'], { reconcile: 'truth' });
  let next: Fault = 'ok';
  port.uploadPdf = async (r: any) => {
    port.attempts++;
    const b = next; next = 'ok';
    if (b === 'unavailable-not-sent') throw Object.assign(new Error('synthetic unplugged'), { uploadOutcome: 'not-sent' });
    if (b === 'disconnected-unknown') throw Object.assign(new Error('synthetic disconnect'), { code: 'DISCONNECTED' });
    port.onDevice.push(r);
    if (b === 'stored-then-lost') throw Object.assign(new Error('synthetic reply lost'), { code: 'TIMEOUT' });
    return { status: 'uploaded', requestKey: r.requestKey };
  };
  const llm = scriptedLlm([JSON_REPLY]);
  let tickMs = Date.parse('2026-12-15T10:00:00Z');
  const h = await harness({ port, llm, maxAttempts: 3, engineClock: () => new Date(tickMs++) });
  const heap0 = process.memoryUsage().heapUsed;
  const store0 = await storageBytes(h.store);
  const keys: string[] = [];
  const lockedKeys = new Set<string>();
  let cancelled = 0, restarts = 0, locks = 0;
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    h.setPage(h.nbA, i % 2, Q(`Synthetic endurance question ${i}?`), `#${mode}-${seed}-${i}`);
    const cancel = mode === 'failure' && rnd() < 0.01;
    const ac = new AbortController();
    if (cancel) { ac.abort(); cancelled++; }
    const r = await h.handle(h.nbA, ac.signal).catch(() => ({ responses: [] as any[] }));
    for (const x of r.responses) keys.push(x.requestKey);
    if (mode === 'failure') next = FAULTS[Math.floor(rnd() * FAULTS.length)]!;
    if (mode === 'failure' && r.responses.length > 0 && rnd() < 0.01) {
      await h.lock.pcLock(); locks++;
      for (const x of r.responses) lockedKeys.add(x.requestKey);
      await h.delivery.deliverPending(live());
      await h.unlockFromPc();
    }
    await h.delivery.deliverPending(live());
    if (mode === 'failure' && rnd() < 0.02) { h.restart(); restarts++; }
  }
  for (let k = 0; k < 5; k++) await h.delivery.deliverPending(live());
  // Owner interventions: the simulated owner answers from device truth, as a person checking the
  // tablet would. The coordinator's rule ("absent" listing is not proof) is not relaxed.
  const onDevice = (k: string) => port.onDevice.some((d: any) => d.requestKey === k);
  let owner = 0;
  for (let round = 0; round < 4; round++) {
    const held = await h.ledger(['needs-owner', 'delivery-unknown']);
    if (held.length === 0) break;
    for (const { key } of held) { owner++; await h.delivery.resolveUnknown(key, onDevice(key) ? 'present' : 'absent'); }
    for (let k = 0; k < 5; k++) await h.delivery.deliverPending(live());
  }
  const copies = new Map<string, number>();
  for (const d of port.onDevice) copies.set(d.requestKey, (copies.get(d.requestKey) ?? 0) + 1);
  const failed = (await h.ledger(['failed'])).map((e: any) => e.key);
  const abandoned = (await h.ledger(['abandoned'])).map((e: any) => e.key);
  const unresolved = (await h.ledger(['reserved', 'processing', 'composed', 'delivery-pending', 'delivery-unknown', 'needs-owner'])).length;
  const store1 = await storageBytes(h.store);
  return {
    n, mode, seed, answered: keys.length, keys, llmCalls: llm.calls.length, delivered: copies.size,
    duplicates: [...copies.values()].filter((c) => c > 1).length, failed, abandoned, lockedKeys, copies,
    cancelled, restarts, locks, owner, unresolved, uploads: port.attempts,
    storage: { keys: store1.keys - store0.keys, bytes: store1.bytes - store0.bytes, activationKeys: (await h.store.keys('activation')).filter((k: string) => !k.startsWith('cas-') && !isFact(k)).length, facts: (await tokenAccount(h.store)).facts, misplacedFacts: (await tokenAccount(h.store)).misplacedFacts, tokens: store1.tokens, revisions: store1.revisions, tokenPolicy: (await tokenAccount(h.store)).policy },
    heapDeltaMB: Math.round((process.memoryUsage().heapUsed - heap0) / 1e5) / 10,
    ms: Math.round(performance.now() - t0),
  };
}

function report(r: Awaited<ReturnType<typeof workload>>) {
  const refusals = r.failed.length + r.abandoned.length;
  console.log(`# R9.3 K ${r.mode} n=${r.n} seed=${r.seed}: answered ${r.answered}, delivered ${r.delivered}, controlled refusals ${refusals} (failed ${r.failed.length}, abandoned ${r.abandoned.length}; cancelled ${r.cancelled}, locks ${r.locks}), duplicates ${r.duplicates}, owner interventions ${r.owner} (${(100 * r.owner / r.n).toFixed(2)}%), unresolved ${r.unresolved}, restarts ${r.restarts}, uploads ${r.uploads}, storage +${r.storage.keys} keys/+${r.storage.bytes} B (${(r.storage.bytes / r.n).toFixed(0)} B/request), activation keys ${r.storage.activationKeys}, heap ${r.heapDeltaMB} MB, ${r.ms} ms (heap and time informational)`);
  console.log(`# R9.6 retention ${r.mode} n=${r.n} (${r.storage.tokenPolicy}): ${r.storage.tokens} transition tokens (${(r.storage.tokens / Math.max(1, r.n)).toFixed(2)} per request)`);
}

function invariants(r: Awaited<ReturnType<typeof workload>>) {
  assert.equal(r.duplicates, 0, 'a request has more than one document on the device');
  assert.equal(r.unresolved, 0, 'non-terminal requests remain');
  assert.equal(new Set(r.keys).size, r.answered, 'a request key was reused');
  assert.equal(r.llmCalls, r.answered, 'one model call per composed answer');
  for (const k of r.failed) assert.ok(!r.copies.has(k), 'a request reported failed is on the device');
  for (const k of r.lockedKeys) assert.ok(!r.copies.has(k), 'a response composed before a lock was delivered');
  // Each answered request ends in exactly one settled state: on the device once, failed, or
  // abandoned (lock, stale epoch). A generation cancelled BEFORE reservation reserves nothing; its
  // command stays on the page and is answered at the next scan (deferred, not lost), so it is not a
  // separate term here (R9.3 CP5 diagnosis; the first version of this equation was wrong).
  const settled = [...r.copies.keys(), ...r.failed, ...r.abandoned];
  assert.equal(new Set(settled).size, settled.length, 'a request is in more than one settled state');
  assert.equal(settled.length, r.answered, 'every answered request is delivered once or ends in a reported refusal');
  for (const k of r.abandoned) assert.ok(!r.copies.has(k), 'a request reported abandoned is on the device');
  // R9.6: both bounds now exclude transition tokens (unchanged intent); the tokens are accounted for exactly
  // under the documented policy in force (tokens.ts).
  assert.equal(r.storage.misplacedFacts, 0, 'a terminal fact (S9-RT2) without exactly one terminal entry');
  assert.ok(r.storage.facts <= r.n, `more terminal facts than requests: ${r.storage.facts}`);
  assert.ok(r.storage.activationKeys <= 4, `stored responses and PDFs not cleaned up: ${r.storage.activationKeys} non-token keys`);
  assert.ok(r.storage.keys <= 2 * r.n + 8, `storage keys grow faster than one ledger entry per command: ${r.storage.keys}`);
  assert.notEqual(r.storage.tokenPolicy, 'inconsistent', `transition tokens match no documented policy: ${r.storage.tokens} tokens, ${r.storage.revisions} transitions`);
}

describe('R9.3 K: normal workload (no injected faults)', needs(...NEEDS), () => {
  for (const n of [100, 500, 2_000, 5_000]) {
    test(`${n} requests: every request delivered exactly once, no refusal and no owner intervention`, { timeout: 900_000 }, async () => {
      const r = await workload(n, 9300 + n, 'normal');
      report(r);
      invariants(r);
      assert.equal(r.delivered, n);
      assert.equal(r.owner, 0, 'the owner was asked to intervene with no fault injected');
      assert.equal(r.failed.length + r.abandoned.length, 0);
      assert.equal(r.uploads, n, 'an upload was repeated without a fault');
    });
  }
});

describe('R9.3 K: failure-injection workload (faults, restarts, cancellations, locks)', needs(...NEEDS), () => {
  for (const n of [100, 500, 2_000, 5_000]) {
    test(`${n} requests: no duplicate, nothing unresolved, nothing delivered after a lock or a definite failure`, { timeout: 900_000 }, async () => {
      const r = await workload(n, 9300 + n, 'failure');
      report(r);
      invariants(r);
    });
  }

  test('reproducibility: the same seed gives the same outcome at 500 requests; another seed differs', { timeout: 300_000 }, async () => {
    const sum = (r: Awaited<ReturnType<typeof workload>>) => JSON.stringify({ k: r.keys, f: r.failed, a: r.abandoned, c: [...r.copies.entries()], o: r.owner, x: [r.restarts, r.cancelled, r.locks, r.uploads] });
    const a = sum(await workload(500, 4242, 'failure')), b = sum(await workload(500, 4242, 'failure')), c = sum(await workload(500, 4243, 'failure'));
    assert.equal(a, b);
    assert.notEqual(a, c);
  });
});

// Acceptance specifications for Agent 1's future versioned PrivateStore. They are SKIPPED: no such
// store exists at A1 be2bd55, and the in-memory mock (one process, one Map) cannot demonstrate any
// of these properties. R9.2 concurrency2 R9-J01 and the runs above are mock-only evidence. Each spec
// names the procedure Agent 1 (or Agent 9, once authorized) would run with REAL separate processes.
describe('R9.3 K: cross-process store acceptance (A1 versioned store; PENDING, real processes required)', () => {
  const PENDING = 'PENDING A1 versioned store: needs real separate OS processes over the real store; the in-memory mock cannot show this';
  const specs = [
    'putIfAbsent is atomic across processes: 8 processes × 1,000 races on one key give exactly one winner per key, and the losers see the winner\'s value',
    'a versioned write with a stale version is refused (CONFLICT) in every process, and the newer value is kept',
    'a process killed mid-write (SIGKILL / TerminateProcess) leaves the old value or the new value, never a torn or empty record; a reader never sees a partial value',
    'a write acknowledged before a power-loss simulation (kill after fsync) is present after restart; an unacknowledged one may be absent but never corrupt',
    'two delivery coordinators in two processes over one store upload each request once (cross-process R9-J01, K-1)',
    'a lock record written by one process is honoured by another process before its next activation and before its next upload (epoch visible)',
    'deletion of learning data in one process is not undone by an in-flight write from another process',
    'Windows: file sharing and rename semantics (antivirus or indexer holding a handle) never produce a lost or duplicated record; run sequentially on the owner\'s laptop only when separately authorized',
  ];
  for (const s of specs) test(s, { skip: PENDING }, () => {});
});
