// Agent 9 R9.2 K and L: bounded endurance (at most 2,000 requests, fixed seeds) and reproducibility
// (seeds, time zones, injected clocks). Correctness invariants only:
// - no duplicated document;
// - every request ends terminal;
// - bounded stores;
// - identical results for identical seeds.
//
// Timings are printed for context but are never asserted. Performance benchmarks belong to
// Agent 7. Nothing here says anything about Windows or the physical tablet.
// Requires A2 @ 6f586fc (and A4 @ 316bf41 for learning memory). Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { load, needs, prng } from './support.ts';
import { scriptedLlm, scriptedUploadPort } from './faults.ts';
import { A2_MODULES, JSON_REPLY, Q, harness } from './harness.ts';
import { tokenAccount } from './tokens.ts';

const NEEDS = [...A2_MODULES, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const STUDY = 'src/study/index.ts';
const live = () => new AbortController().signal;
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');

type Fault = 'ok' | 'unavailable-not-sent' | 'disconnected-unknown' | 'stored-then-lost';
const FAULTS: readonly Fault[] = ['ok', 'ok', 'ok', 'ok', 'unavailable-not-sent', 'disconnected-unknown', 'stored-then-lost'];

/**
 * R9.6: what the 'activation' namespace holds. Since A2 P1e/P1f it also keeps one compare-and-set
 * transition token per recorded ledger transition (`cas-<rev>-<hash>-<entry>`). Those are safety records
 * (stale writers, restored records: retention6.test.ts) retained for the first version (Agent 5 I8 §9.2).
 */
async function retention(store: any) {
  const a = await tokenAccount(store);
  return { tokens: a.tokens, revisions: a.revisions, otherActivationKeys: a.otherActivationKeys, facts: a.facts, misplacedFacts: a.misplacedFacts, tokenPolicy: a.policy };
}

/**
 * One seeded endurance run. Each request:
 * 1. writes a new synthetic question with distinct strokes;
 * 2. answers it;
 * 3. runs one delivery pass, whose first upload gets a seeded fault;
 * 4. restarts the application with probability 2%.
 *
 * Reconcile reports device truth. The transport declares no idempotency. The ledger uses a logical
 * clock: with the host clock, the same seed gave different fault assignments (see R92-FINDINGS CP5).
 */
async function run(n: number, seed: number) {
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
  // A logical clock (1 ms per reading) for the ledger: without it, "oldest first" depends on host timing.
  let tickMs = Date.parse('2026-12-14T10:00:00Z');
  const h = await harness({ port, llm, maxAttempts: 3, engineClock: () => new Date(tickMs++) });
  const statuses: Record<string, number> = {};
  const failed = new Set<string>();
  const keys: string[] = [];
  let answered = 0, restarts = 0;
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    h.setPage(h.nbA, i % 2, Q(`Synthetic endurance question ${i}?`), `#${seed}-${i}`);
    const r = await h.handle(h.nbA);
    answered += r.responses.length;
    for (const x of r.responses) keys.push(x.requestKey);
    next = FAULTS[Math.floor(rnd() * FAULTS.length)]!;
    for (const x of await h.delivery.deliverPending(live())) {
      statuses[x.status] = (statuses[x.status] ?? 0) + 1;
      if (x.status === 'failed') failed.add(x.requestKey);
    }
    if (rnd() < 0.02) { h.restart(); restarts++; }
  }
  for (let k = 0; k < 5; k++) for (const x of await h.delivery.deliverPending(live())) { if (x.status === 'failed') failed.add(x.requestKey); }
  // R9.2 CP6: A2 P1d (43cd500) hands ambiguous outcomes to the owner ('needs-owner') instead of
  // re-uploading after an "absent" listing. The simulated owner answers from device truth, as a
  // person checking the tablet would. Older heads never hold anything here.
  const onDevice = (k: string) => port.onDevice.some((d: any) => d.requestKey === k);
  let ownerDecisions = 0;
  for (let round = 0; round < 4; round++) {
    const held = await h.ledger(['needs-owner', 'delivery-unknown']);
    if (held.length === 0) break;
    for (const { key } of held) { ownerDecisions++; await h.delivery.resolveUnknown(key, onDevice(key) ? 'present' : 'absent'); }
    for (let k = 0; k < 5; k++) for (const x of await h.delivery.deliverPending(live())) { if (x.status === 'failed') failed.add(x.requestKey); }
  }
  for (const { key } of await h.ledger(['failed'])) failed.add(key);
  const copies = new Map<string, number>();
  for (const d of port.onDevice) copies.set(d.requestKey, (copies.get(d.requestKey) ?? 0) + 1);
  return {
    answered, llmCalls: llm.calls.length, restarts, statuses, keys, failed, copies, ownerDecisions,
    pending: (await h.ledger(['reserved', 'processing', 'composed', 'delivery-pending', 'delivery-unknown', 'needs-owner'])).length,
    activationKeys: (await h.store.keys('activation')).length, ledgerKeys: (await h.store.keys('ledger')).length,
    ...(await retention(h.store)),
    ms: Math.round(performance.now() - t0),
  };
}

describe('R9.2 K: bounded endurance (fixed seeds; correctness only, no timing assertions)', needs(...NEEDS), () => {
  test('2,000 requests with seeded transport faults and restarts (seed 9201): one answer each, no duplicate, all terminal, bounded state', async () => {
    const N = 2_000;
    const r = await run(N, 9201);
    console.log(`# R9.2 K endurance seed 9201: ${N} requests, ${r.restarts} restarts, ${r.ownerDecisions} owner decisions, ${r.ms} ms (informational), statuses ${JSON.stringify(r.statuses)}`);
    assert.equal(r.answered, N);
    assert.equal(r.llmCalls, N, 'one model call per request');
    assert.equal(new Set(r.keys).size, N);
    assert.ok([...r.copies.values()].every((c) => c === 1), 'a request has more than one document on the device');
    for (const k of r.failed) assert.ok(!r.copies.has(k), 'a request reported failed is on the device');
    assert.equal(r.copies.size + r.failed.size, N, 'every request is either on the device exactly once or reported failed');
    assert.equal(r.pending, 0, 'non-terminal requests remain');
    // R9.6 reconciliation: the R9.2 bound (activation keys <= 4) predates A2's transition tokens. Its intent,
    // that no stored response, PDF or temporary record is left, is kept unchanged on the non-token keys;
    // the tokens are accounted for exactly under the documented policy in force (tokens.ts: 'retain-all' at
    // A2 a7070af, 9,755 here; 'retire-terminal' once Agent 5's TR-1..TR-3 land, 0 here once all settle).
    assert.equal(r.misplacedFacts, 0, 'a terminal fact (S9-RT2) without exactly one terminal entry');
    assert.ok(r.otherActivationKeys <= 4, `stored responses and PDFs not cleaned up: ${r.otherActivationKeys} non-token keys`);
    assert.notEqual(r.tokenPolicy, 'inconsistent', `transition tokens match no documented policy (a leak, or a lost token): ${r.tokens} tokens, ${r.revisions} transitions`);
    console.log(`# R9.6 retention (${r.tokenPolicy}): ${r.tokens} transition tokens for ${N} requests (${(r.tokens / N).toFixed(2)} per request)`);
    assert.ok(r.ledgerKeys <= 2 * N + 4, `ledger growth beyond one entry per command (and its baseline): ${r.ledgerKeys}`);
  });

  test('learning memory under 300 events with a 50-event retention: newest 50 kept, readable after a restart', { skip: needs(STUDY, 'tests/mocks/memoryStore.ts').skip }, async () => {
    const S = await load<any>(STUDY);
    const store = (await load<any>('tests/mocks/memoryStore.ts')).createMemoryStore();
    const clock = S.fixedClock('2026-12-14T10:00:00Z');
    const e = S.createStudyEngine({ store, clock });
    await e.memory.enable();
    await e.memory.setRetention('default', { maxEvents: 50 });
    const base = Date.parse('2026-12-01T00:00:00Z');
    for (let i = 0; i < 300; i++) await e.record({ topic: i % 2 ? 'Fractions' : 'Osmosis', subject: i % 2 ? 'mathematics' : 'biology', outcome: i % 3 ? 'understood' : 'mistake', at: new Date(base + i * 60_000).toISOString() });
    e.dispose();
    const ev = await S.createStudyEngine({ store, clock }).memory.events('default');
    assert.equal(ev.length, 50);
    assert.equal(ev[0].at, new Date(base + 250 * 60_000).toISOString());
  });
});

describe('R9.2 L: reproducibility (seeds, injected clocks, time zones)', needs(...NEEDS), () => {
  test('the same seed gives the same outcome; a different seed differs (300 requests)', async () => {
    const summary = (r: Awaited<ReturnType<typeof run>>) => JSON.stringify({ s: r.statuses, k: r.keys, f: [...r.failed], c: [...r.copies.entries()], x: r.restarts });
    const a = summary(await run(300, 77)), b = summary(await run(300, 77)), c = summary(await run(300, 78));
    assert.equal(a, b);
    assert.notEqual(a, c);
  });

  test('an activation engine given a clock records ledger times from it, not from the host clock', async () => {
    const ACT = await load<any>('src/activation/index.ts');
    const store = (await load<any>('tests/mocks/memoryStore.ts')).createMemoryStore();
    const fixed = new Date('2031-01-02T03:04:05.000Z');
    const lock = ACT.createLockController(store);
    const engine = ACT.createActivationEngine(store, lock, { aiControlNotebook: null }, () => fixed);
    assert.equal(await engine.ledger.reserve('act-v2-r9-synthetic', 'ANSWER'), true);
    assert.equal((await engine.ledger.get('act-v2-r9-synthetic')).at, fixed.toISOString());
  });

  test('rendered PDFs and practice papers are byte-identical across time zones (subprocesses with TZ set; host clock untouched)', async () => {
    const child = fileURLToPath(new URL('./tzchild.ts', import.meta.url));
    const out = (tz: string) => execFileSync(process.execPath, [child], { env: { ...process.env, TZ: tz }, encoding: 'utf8', timeout: 30_000 }).trim();
    const zones = ['UTC', 'Pacific/Kiritimati', 'America/Adak', 'Asia/Kathmandu'];
    const results = zones.map(out);
    for (const r of results) assert.match(r, /^[0-9a-f]{64} [0-9a-f]{64}|^[0-9a-f]{64} -$/);
    assert.equal(new Set(results).size, 1, `differs by time zone: ${zones.map((z, i) => `${z}=${results[i]}`).join(', ')}`);
  });
});
