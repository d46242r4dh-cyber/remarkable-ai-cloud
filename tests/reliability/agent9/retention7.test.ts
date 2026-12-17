// R9.7 item 4: OD-R1 — evaluation of Agent 6's S9-RT2 retention variant (S9-SECURITY.md §7 at 91589dd; Agent 5
// OD-R1 recommendation since af4a23b): TR-1..TR-3 (retire a finished request's transition tokens) PLUS one
// compact terminal fact per finished request; every later advance of that key refuses, and a restored (marked)
// record goes to needs-owner. This file does NOT choose a policy (OD-R1 is the owner's). It states what any
// adopted retention must keep, and reports which policy is in force (tokens.ts):
//   - duplicate prevention: a delivered request whose OWN records (ledger entry + response bytes + markers) are
//     restored to ANY earlier open state is never uploaded a second time, also across a restart and startup
//     recovery (extends retention6 / Agent 6 RT2, which restore the 'composed' record only);
//   - safe recovery: a crash inside the terminal write leaves the request protected, and the next full scan
//     brings it to the policy's steady state;
//   - bounded storage: per finished request a constant number of keys (growth6 measures it at 36,500).
// Tests marked [terminal-fact] check the variant's own promises (needs-owner, fact repair) and are skipped
// under other policies. The fact's key names recognised are tokens.ts FACT_PREFIXES ('fin-', 'done-') until Agent 2
// picks one. REAL: A2 activation, flow, delivery. MOCK: recognizer, device, model, upload port, in-memory
// store. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { live, load, needs } from './support.ts';
import { scriptedUploadPort } from './faults.ts';
import { A2_MODULES, Q, harness } from './harness.ts';
import { isFact, ledgerPolicy, tokenAccount } from './tokens.ts';

const NEEDS = [...A2_MODULES, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const MEM: any = needs(...NEEDS).skip === undefined ? await load('tests/mocks/memoryStore.ts') : null;
const POLICY = MEM === null ? null : await ledgerPolicy(MEM.createMemoryStore);
const FACT_ONLY = POLICY === 'terminal-fact' ? {} : { skip: `[terminal-fact] only; ledger policy here: ${POLICY}` };
const enc = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
const dec = (b: Uint8Array | null) => { try { return b === null ? null : JSON.parse(new TextDecoder().decode(b)); } catch { return null; } };
const OWN = /^(resp|pdf|hash|open)-/;

/** Delivery clock (attempt leases), settable per test; host time by default. */
let deliveryOffsetMs = 0;
const deliveryClock = () => new Date(Date.now() + deliveryOffsetMs);
/** Delivers one answer; returns its key, its own records as composed (before delivery), and the rig. */
async function deliveredOnce() {
  deliveryOffsetMs = 0;
  const port = scriptedUploadPort(['ok'], { reconcile: 'truth' });
  const h = await harness({ port, deliveryClock });
  h.setPage(h.nbA, 0, Q('A synthetic retention question?'));
  const r = await h.handle(h.nbA);
  const key = r.responses[0].requestKey as string;
  const composed = dec(await h.store.get('ledger', key));
  assert.equal(composed.state, 'composed', 'precondition');
  const own: [string, Uint8Array][] = [];
  for (const k of await h.store.keys('activation')) if (OWN.test(k)) own.push([k, (await h.store.get('activation', k))!]);
  assert.ok(own.some(([k]) => k.startsWith('resp-')), 'precondition: response bytes captured');
  return { h, port, key, composed, own };
}
/** Restores the request's own records with the ledger entry in `state`; restart; production startup and passes. */
async function restoreAndRun(x: Awaited<ReturnType<typeof deliveredOnce>>, state: string) {
  const { h, port, key, composed, own } = x;
  const record = state === 'composed' ? composed : { ...composed, state, ...(state === 'delivery-pending' || state === 'delivery-unknown' ? { attempts: 1 } : {}) };
  await h.store.put('ledger', key, enc(record));
  for (const [k, v] of own) await h.store.put('activation', k, v);
  await h.store.put('activation', 'open-' + key, enc({ open: 1 }));
  h.restart();
  await h.engine.recover();
  for (let i = 0; i < 3; i++) { await h.handle(h.nbA); await h.delivery.deliverPending(live()); }
  return { uploads: port.onDevice.filter((d: any) => d.requestKey === key).length, state: dec(await h.store.get('ledger', key))?.state };
}

describe(`R9.7 OD-R1: retention must keep duplicate prevention and safe recovery (ledger policy: ${POLICY})`, needs(...NEEDS), () => {
  for (const state of ['reserved', 'processing', 'composed', 'delivery-pending', 'delivery-unknown', 'needs-owner']) {
    test(`a delivered request restored (entry + response bytes) to '${state}' is never uploaded again, across restart and startup recovery`, async () => {
      const x = await deliveredOnce();
      await x.h.delivery.deliverPending(live());
      assert.equal(x.port.onDevice.length, 1, 'precondition: delivered once');
      const r = await restoreAndRun(x, state);
      console.log(`# R9.7 OD-R1 restore '${state}' (${POLICY}): uploads ${r.uploads}, final state ${r.state}`);
      assert.equal(r.uploads, 1, `uploaded again (final state ${r.state})`);
    });
  }

  test('[terminal-fact] a restored record of a finished request goes to needs-owner (the owner is told), not silently pending or re-run', FACT_ONLY, async () => {
    const x = await deliveredOnce();
    await x.h.delivery.deliverPending(live());
    const r = await restoreAndRun(x, 'composed');
    assert.equal(r.state, 'needs-owner');
    assert.deepEqual((await x.h.ledger(['needs-owner'])).map((e: any) => e.key), [x.key]);
    // The owner can close it; automation can never re-open it.
    assert.equal(await x.h.engine.ledger.advance(x.key, 'composed'), false);
    assert.equal(await x.h.engine.ledger.advance(x.key, 'abandoned'), true);
    const acct = await tokenAccount(x.h.store);
    assert.deepEqual([acct.policy, acct.misplacedFacts], ['terminal-fact', 0]);
  });

  /** Delivers once with the fact's write refused once: the delivered entry is written; the fact and TR-1 are not. */
  async function torn() {
    const x = await deliveredOnce();
    // R9.7d (Agent 5): the fact may be written with put or putIfAbsent; refuse the FIRST fact write of either
    // primitive, once (a shared one-shot, so a leftover injection cannot fire later, e.g. in the repair scan).
    let used = false;
    const firstFact = (ns: string, k: string) => !used && ns === 'activation' && isFact(k) && (used = true);
    x.h.store.failNext('put', 1, firstFact as any);
    x.h.store.failNext('putIfAbsent', 1, firstFact as any);
    await x.h.delivery.deliverPending(live()).catch(() => undefined);
    assert.equal(dec(await x.h.store.get('ledger', x.key))?.state, 'delivered', 'precondition: the entry reached delivered');
    const a = await tokenAccount(x.h.store);
    // Whether the tokens survive the torn write depends on the variant's ordering (fact first: kept; Agent 6's
    // scratch, fact after TR-1: already retired). The requirement is the outcome, so only the fact's absence is a precondition.
    assert.equal(a.facts, 0, `precondition: no fact after the torn write: ${JSON.stringify(a)}`);
    console.log(`# R9.7 OD-R1 torn terminal write leaves ${a.tokens} tokens of ${a.revisions} transitions`);
    return x;
  }

  test('[terminal-fact] safe recovery, window: a crash inside the terminal write (entry written, fact not), then a restore before any repair: not uploaded again', FACT_ONLY, async () => {
    const x = await torn();
    const r = await restoreAndRun(x, 'composed');
    console.log(`# R9.7 OD-R1 torn terminal write + immediate restore: uploads ${r.uploads}, state ${r.state}`);
    assert.equal(r.uploads, 1, `uploaded again (state ${r.state})`);
  });

  test('[terminal-fact] safe recovery, window past the attempt lease: the torn request restored and seen again after 11 minutes is still not uploaded again', FACT_ONLY, async () => {
    const x = await torn();
    deliveryOffsetMs = 11 * 60_000; // the torn pass's attempt claim (10-minute lease) no longer protects it
    const r = await restoreAndRun(x, 'composed');
    console.log(`# R9.7 OD-R1 torn terminal write + restore after the lease: uploads ${r.uploads}, state ${r.state}`);
    assert.equal(r.uploads, 1, `uploaded again once the lease expired (state ${r.state})`);
  });

  test('[terminal-fact] safe recovery, repair: after a torn terminal write the next full scan adds the fact and retires the tokens; a later restore goes to the owner', FACT_ONLY, async () => {
    const x = await torn();
    x.h.restart();
    await x.h.engine.ledger.list(['delivered']); // the new instance's first list() is a full scan (TR-3)
    const a = await tokenAccount(x.h.store);
    assert.deepEqual([a.policy, a.misplacedFacts, a.terminalWithTokens, a.facts], ['terminal-fact', 0, 0, 1], JSON.stringify(a));
    const r = await restoreAndRun(x, 'composed');
    // The torn pass left its attempt claim (att-1, 10-minute lease), so the restored record waits as 'composed'
    // until the lease ends and then goes to the owner ('stale-attempt'); either way it is never uploaded again.
    console.log(`# R9.7 OD-R1 repaired, then restored: uploads ${r.uploads}, state ${r.state}`);
    assert.equal(r.uploads, 1);
    assert.ok(['needs-owner', 'composed'].includes(r.state), r.state);
  });

  test('residual (reported, not a requirement): losing BOTH the fact and the tokens, then restoring the request, is not detectable', FACT_ONLY, async () => {
    const x = await deliveredOnce();
    await x.h.delivery.deliverPending(live());
    for (const k of await x.h.store.keys('activation')) if ((isFact(k) || k.startsWith('cas-')) && k.endsWith(x.key)) await x.h.store.delete('activation', k);
    const r = await restoreAndRun(x, 'composed');
    console.log(`# R9.7 OD-R1 residual: fact and tokens lost, then restored: uploads ${r.uploads}, state ${r.state} (a partial store loss; Agent 6 S6-D08c scope)`);
    assert.ok(r.uploads >= 1);
  });

  test('bounded storage: keys per finished request are constant (no growth with history) under the policy in force', async () => {
    const port = scriptedUploadPort(['ok']);
    const h = await harness({ port });
    const sizes: number[] = [];
    for (let i = 0; i < 8; i++) {
      h.setPage(h.nbA, i % 2, Q(`Bounded question ${i}?`), `#b-${i}`);
      await h.handle(h.nbA);
      await h.delivery.deliverPending(live());
      await h.engine.ledger.list(['delivered']); // a full scan: TR-3 steady state
      sizes.push((await h.store.keys('activation')).length + (await h.store.keys('ledger')).length);
    }
    const steps = sizes.slice(1).map((s, i) => s - sizes[i]!);
    const acct = await tokenAccount(h.store);
    console.log(`# R9.7 OD-R1 bounded (${acct.policy}): keys after each delivered request ${JSON.stringify(sizes)}; per request ${JSON.stringify([...new Set(steps)])}; facts ${acct.facts}`);
    assert.equal(new Set(steps).size, 1, `per-request growth is not constant: ${JSON.stringify(steps)}`);
    assert.notEqual(acct.policy, 'inconsistent');
    assert.equal(acct.misplacedFacts, 0);
  });
});
