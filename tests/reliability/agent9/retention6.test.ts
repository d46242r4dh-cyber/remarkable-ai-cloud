// R9.6 A: activation-store retention. Why the R9.2 endurance bound (<= 4 'activation' keys) failed, and
// what any bounded-retention rule must preserve.
//
// Finding (reproduced at A2 a7070af and back to e4d0044): after 2,000 requests the 'activation'
// namespace holds 9,759 keys = 4 fixed records + 9,755 compare-and-set transition tokens. The tokens are
// exactly one per recorded ledger transition (sum of entry revisions = 9,755). No stored response or PDF
// is left behind, which is what the R9.2 bound was written to check. The tokens are not garbage:
//   - a writer in another process that read an older entry and paused loses its compare-and-set only
//     because the token for that state still exists (the entry write itself is an unconditional put);
//   - a restored older record replays forward through the tokens (A2 restore resistance, D08 related).
// Agent 5 (I8 §9.2) retains tokens for the first version and asks Agent 2 for a pruning rule "that can
// never re-enable a transition, for example deleting only tokens whose entry has moved past them". The
// tests below show that this example rule DOES re-enable transitions (stale writer, restored record),
// so it must not be adopted as stated. They are the acceptance tests for whatever rule is chosen.
//
// REAL: A2 ledger, activation engine, answer flow and delivery coordinator. MOCK: in-memory store (its
// putIfAbsent is atomic by construction; the production store's is Agent 1's C-S3-5), device, model.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { live, load, needs } from './support.ts';
import { scriptedUploadPort } from './faults.ts';
import { A2_MODULES, Q, a2, harness } from './harness.ts';
import { isFact, ledgerPolicy, tokenAccount } from './tokens.ts';

const NEEDS = [...A2_MODULES, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const MEM: any = needs(...NEEDS).skip === undefined ? await load('tests/mocks/memoryStore.ts') : null;
/** The ledger's own retention policy (tokens.ts): 'retain-all' at A2 a7070af; 'retire-terminal' with TR-1..TR-3. */
const POLICY = MEM === null ? null : await ledgerPolicy(MEM.createMemoryStore);
const KEY = 'act-v2-' + '9'.repeat(64);
const dec = (b: Uint8Array | null) => { try { return b === null ? null : JSON.parse(new TextDecoder().decode(b)); } catch { return null; } };

/** Candidate pruning rules, applied as a separate maintenance step over the whole store (test-only). */
type Pruner = (store: any) => Promise<number>;
const tokenRev = (k: string) => Number(/^cas-(\d+)-[0-9a-f]+-(act-v2-[0-9a-f]+)$/.exec(k)?.[1] ?? NaN);
const tokenEntry = (k: string) => /^cas-\d+-[0-9a-f]+-(act-v2-[0-9a-f]+)$/.exec(k)?.[1] ?? '';
const PRUNERS: Record<string, Pruner> = {
  /** Agent 5's example: delete tokens whose entry has moved past them (token revision < entry revision). */
  'moved-past': async (store) => {
    let n = 0;
    for (const k of await store.keys('activation')) {
      if (!k.startsWith('cas-')) continue;
      const e = dec(await store.get('ledger', tokenEntry(k)));
      if (e !== null && tokenRev(k) < (e.rev ?? 0)) { await store.delete('activation', k); n++; }
    }
    return n;
  },
  /** Another plausible rule: delete every token of a terminal entry. */
  'terminal-entry': async (store) => {
    let n = 0;
    for (const k of await store.keys('activation')) {
      if (!k.startsWith('cas-')) continue;
      const e = dec(await store.get('ledger', tokenEntry(k)));
      if (e !== null && a2.ACT.TERMINAL_STATES.includes(e.state)) { await store.delete('activation', k); n++; }
    }
    return n;
  },
};

/** A store whose putIfAbsent into 'activation' waits at a gate once (a writer paused in another process). */
function gated(base: any) {
  let open!: () => void;
  let armed = true;
  const gate = new Promise<void>((r) => { open = r; });
  let reached!: () => void;
  const atGate = new Promise<void>((r) => { reached = r; });
  return {
    store: { ...base, get: base.get.bind(base), keys: base.keys.bind(base), put: base.put.bind(base), delete: base.delete.bind(base),
      async putIfAbsent(ns: string, k: string, v: Uint8Array) { if (armed && ns === 'activation' && k.startsWith('cas-')) { armed = false; reached(); await gate; } return base.putIfAbsent(ns, k, v); } },
    atGate, release: () => open(),
  };
}

/**
 * Stale writer: the request is held for the owner ('needs-owner'). Process B applies the owner's late "absent"
 * answer (needs-owner → composed, which re-queues an upload) but pauses after reading; process A meanwhile
 * reconciles it as present ('delivered'); maintenance prunes; B resumes.
 */
async function staleWriter(prune: Pruner | null) {
  const M = await import('../../mocks/memoryStore.ts');
  const base = M.createMemoryStore();
  let t = 0;
  const clock = () => new Date(Date.UTC(2026, 11, 15, 10, 0, t++));
  const A = a2.ACT.createLedger(base, clock);
  await A.reserve(KEY, 'ANSWER');
  for (const s of ['processing', 'composed', 'delivery-pending', 'delivery-unknown', 'needs-owner']) assert.equal(await A.advance(KEY, s), true);
  const g = gated(base);
  const B = a2.ACT.createLedger(g.store, clock);
  const claim = B.advance(KEY, 'composed'); // process B: read 'needs-owner', then paused
  await g.atGate;
  assert.equal(await A.advance(KEY, 'delivered'), true);
  const pruned = prune === null ? 0 : await prune(base);
  g.release();
  const won = await claim;
  return { won, state: (await A.get(KEY))?.state, pruned };
}

/** Restore: a delivered request's ledger record is replaced by an older copy (backup restore, sync). */
/**
 * `withResponse`: also restore this request's own response records (resp-/pdf-/hash-/open- in 'activation') as they
 * were before delivery: Agent 6's S9-RT2 scenario. Without them (the R9.6 original) the record finds its response
 * bytes gone and goes to the owner, which hid the duplicate that TR-1 + TR-2 allows (R9.6d correction).
 */
async function restoredRecord(prune: Pruner | null, withResponse = false) {
  const port = scriptedUploadPort(['ok'], { reconcile: 'truth' });
  const h = await harness({ port });
  h.setPage(h.nbA, 0, Q('A synthetic restore question?'));
  const r = await h.handle(h.nbA);
  const key = r.responses[0].requestKey as string;
  const composed = await h.store.get('ledger', key);
  assert.equal(dec(composed).state, 'composed', 'precondition: captured the composed record');
  const own: [string, Uint8Array][] = [];
  if (withResponse) for (const k of await h.store.keys('activation')) if (/^(resp|pdf|hash|open)-/.test(k)) own.push([k, (await h.store.get('activation', k))!]);
  if (withResponse) assert.ok(own.some(([k]) => k.startsWith('resp-')), 'precondition: response bytes captured');
  await h.delivery.deliverPending(live());
  assert.equal(port.onDevice.length, 1, 'precondition: delivered once');
  const pruned = prune === null ? 0 : await prune(h.store);
  await h.store.put('ledger', key, composed);
  for (const [k, v] of own) await h.store.put('activation', k, v);
  h.restart();
  for (let i = 0; i < 4; i++) await h.delivery.deliverPending(live());
  return { uploads: port.onDevice.filter((d: any) => d.requestKey === key).length, state: dec(await h.store.get('ledger', key))?.state, pruned };
}

describe('R9.6 A: transition tokens are safety records; any pruning rule must keep these properties', needs(...NEEDS), () => {
  test('stale owner decision in another process loses; the delivered entry stays delivered (tokens retained, or retired with the TR-2 re-check)', async () => {
    const r = await staleWriter(null);
    assert.deepEqual([r.won, r.state], [false, 'delivered']);
  });

  test('restored older record of a delivered request: with tokens retained it replays forward; never uploaded again', async () => {
    const r = await restoredRecord(null);
    assert.equal(r.uploads, 1, 'the restored record caused a second upload');
    assert.notEqual(r.state, 'composed');
  });

  test('restored older record of a delivered request WITH its response bytes (Agent 6 S9-RT2): never uploaded again', async () => {
    // R9.6d: added after Agent 6 showed that TR-1 + TR-2 delivers this case twice (verified here on the scratch
    // TR-1..TR-3 ledger: fails; at A2 a7070af and cbba702, which retain tokens: passes). Any retention rule must pass it.
    const r = await restoredRecord(null, true);
    assert.equal(r.uploads, 1, `the restored request was uploaded again (state ${r.state})`);
  });

  for (const [name, prune] of Object.entries(PRUNERS)) {
    test(`pruning rule "${name}": unsafe on a ledger that retains tokens without a re-check; no regression in these two scenarios once the ledger re-checks (TR-2)`, async () => {
      // On a 'retain-all' ledger (A2 a7070af) these assertions document the UNSAFE outcome: the ledger
      // relies on the token alone, so deleting it re-enables a transition. A ledger that retires tokens
      // itself ('retire-terminal', Agent 5 TR-1..TR-3) must re-check the entry after claiming (TR-2), so in
      // THESE two scenarios (a stale writer and a restored record of a DELIVERED entry) the same external
      // pruning must then cause no regression. TR-1 without TR-2 fails this branch, as it must.
      // Not a licence for external pruning: deleting the tokens of OPEN entries, even with TR-2, lets a restored
      // record of an open entry replay forward (Agent 5, cutoff S: 2 of A2's restore-resistance and token unit
      // tests fail). OD-R1 therefore retires the tokens of terminal entries only.
      const s = await staleWriter(prune);
      const r = await restoredRecord(prune);
      const regressed = s.won === true && s.state === 'composed';
      const duplicated = r.uploads > 1;
      assert.notEqual(POLICY, 'inconsistent', 'the ledger matches no documented token policy');
      // Precondition: on a retain-all ledger the rule must actually delete something; on a retire-terminal
      // ledger the tokens are already gone (TR-1), so the stale writer meets exactly the state the rule creates.
      if (POLICY === 'retain-all') assert.ok(s.pruned > 0 && r.pruned > 0, 'precondition: the rule pruned something');
      if (POLICY === 'retain-all') assert.ok(regressed || duplicated, `rule "${name}" was safe here (stale: ${JSON.stringify(s)}, restore: ${JSON.stringify(r)}); re-read the ledger before concluding the rule is safe`);
      else assert.ok(!regressed && !duplicated, `ledger retires tokens but a stale writer or restored record still ${regressed ? 'regressed delivered → composed' : 'was uploaded again'} (TR-2 missing?)`);
      console.log(`# R9.6 A "${name}" (ledger ${POLICY}): stale writer ${regressed ? 'REGRESSED delivered → composed (re-queued for upload)' : 'lost'}; restore ${duplicated ? `uploaded ${r.uploads} times` : `not re-uploaded (state ${r.state})`}`);
    });
  }
});

describe('R9.6 A: retention accounting (one token per recorded transition, nothing else kept)', needs(...NEEDS), () => {
  test('after answered, delivered and failed requests: tokens = sum of entry revisions; no response, PDF or temporary record remains', async () => {
    const port = scriptedUploadPort(['ok', 'ok', 'unavailable-not-sent', 'unavailable-not-sent', 'unavailable-not-sent', 'ok']);
    const h = await harness({ port, maxAttempts: 2 });
    const fixed = new Set(await h.store.keys('activation'));
    for (let i = 0; i < 6; i++) {
      h.setPage(h.nbA, i % 2, Q(`Retention question ${i}?`), `#ret-${i}`);
      await h.handle(h.nbA);
      for (let k = 0; k < 3; k++) await h.delivery.deliverPending(live());
    }
    const acct = await tokenAccount(h.store);
    const now = await h.store.keys('activation');
    // R9.7: terminal facts (S9-RT2 variant) are accounted for exactly by tokenAccount (one per terminal entry).
    const others = now.filter((k: string) => !k.startsWith('cas-') && !fixed.has(k) && !k.startsWith('open-') && !isFact(k));
    // Exact under the documented policy in force (tokens.ts): tokens = all transitions (retain-all), or
    // tokens = transitions of open entries and none on a terminal entry (retire-terminal, Agent 5 TR-1..TR-3).
    assert.notEqual(acct.policy, 'inconsistent', `a token without a recorded transition, or a transition without its token: ${JSON.stringify(acct)}`);
    assert.equal(acct.policy, await ledgerPolicy(MEM.createMemoryStore), 'the store disagrees with the ledger\'s own policy');
    assert.deepEqual(others, [], 'records other than tokens and open markers were left behind');
    assert.equal(acct.misplacedFacts, 0);
    assert.equal(acct.facts, acct.policy === 'terminal-fact' ? acct.terminalEntries : 0);
    assert.equal((await h.store.keys('responses')).length, 0);
  });
});
