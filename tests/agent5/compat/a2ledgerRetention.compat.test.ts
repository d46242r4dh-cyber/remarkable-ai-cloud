// Agent 5 (cutoff R): retention of Agent 2's ledger transition tokens (I8-X1), against Agent 2's real
// ledger (A5_IMPL_A2: a checkout or the combined tree). Skipped otherwise. Synthetic keys only.
//
// Why: every ledger transition creates a compare-and-set token in the 'activation' namespace
// (ledger.ts, P1e/P1f) and none is removed after success, so a delivered request leaves four tokens.
// The namespace grows without bound (Agent 9's endurance tests: 20,004 keys after 5,000 requests,
// where at most 4 are expected), and every fast list() scans it.
//
// A fix has to keep the guarantee the tokens give. The obvious fix, deleting a token once its write
// has landed, lets a writer that read an older state claim that token again and overwrite a newer
// entry, for example a delivered one with delivery-pending. The second case below fails on that fix
// and passes on the rule recommended in CONTINUOUS-INTEGRATION.md §3.2 (TR-1..TR-3).
//
// After V (§12.17): a terminal entry's tokens may be retired at the terminal write (Agent 9's scratch)
// or at the next full scan (Agent 5's variant); Agent 9's R9.7b accepts both. The first case accepts
// either point. It refuses a partial set, and it requires none once a full scan has run.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { importImpl, skipReason } from './harness.ts';

const L: any = await importImpl('A2', 'src/activation/ledger.ts');
const mem: any = await importImpl('A2', 'tests/mocks/memoryStore.ts');
const skip = L === null || mem === null ? skipReason('A2', 'missing-interface', 'src/activation/ledger.ts')
  : typeof L.createLedger !== 'function' ? 'missing-interface: createLedger' : undefined;

const KEY = 'act-v2-' + 'a5'.repeat(32);
let tick = 0;
const clock = () => new Date(Date.UTC(2026, 11, 15, 12, 0, tick++));
const tokens = async (store: any) => (await store.keys('activation')).filter((k: string) => k.startsWith('cas-'));

/** A view of `base` whose token claims wait at a gate: a writer that has read an entry and stalls. */
function stalled(base: any) {
  let release!: () => void;
  let reached!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const atGate = new Promise<void>((r) => { reached = r; });
  const store = {
    get: (ns: string, k: string) => base.get(ns, k), keys: (ns: string) => base.keys(ns),
    put: (ns: string, k: string, v: Uint8Array) => base.put(ns, k, v), delete: (ns: string, k: string) => base.delete(ns, k),
    async putIfAbsent(ns: string, k: string, v: Uint8Array) {
      if (ns === 'activation' && k.startsWith('cas-')) { reached(); await gate; }
      return base.putIfAbsent(ns, k, v);
    },
  };
  return { store, release, atGate };
}

describe('A2 compat (cutoff R): ledger transition tokens (I8-X1)', { skip }, () => {
  test('[I8-X1] a delivered entry keeps no transition token once retired (at the terminal write or at the next full scan)', { todo: 'production-fail at A2 a7070af and still at 7153a1f (I8-X1): each transition leaves its token, four per delivered request, and no full scan retires them; owner Agent 2, after the owner decides OD-R1' }, async () => {
    const base = mem.createMemoryStore();
    const l = L.createLedger(base, clock);
    assert.equal(await l.reserve(KEY, 'ANSWER'), true);
    const path = ['processing', 'composed', 'delivery-pending', 'delivered'];
    for (const s of path) assert.equal(await l.advance(KEY, s), true, s);
    assert.equal((await l.get(KEY)).state, 'delivered');
    const atWrite = (await tokens(base)).length;
    assert.ok(atWrite === 0 || atWrite === path.length, `after the terminal write the entry holds ${atWrite} of its ${path.length} tokens: a partial set`);
    await l.list(['delivered']); // a list that includes a terminal state is a full scan
    assert.deepEqual(await tokens(base), [], 'the tokens outlive the next full scan');
  });

  test('[I8-X1 safety] a writer that read "composed" and claims only after delivery never overwrites the delivered entry', async () => {
    const base = mem.createMemoryStore();
    const l = L.createLedger(base, clock);
    await l.reserve(KEY, 'ANSWER');
    await l.advance(KEY, 'processing');
    await l.advance(KEY, 'composed');
    const s = stalled(base);
    const late = L.createLedger(s.store, clock).advance(KEY, 'delivery-pending'); // reads "composed", then stalls at its claim
    await s.atGate;
    assert.equal(await l.advance(KEY, 'delivery-pending'), true);
    assert.equal(await l.advance(KEY, 'delivered'), true);
    s.release();
    assert.equal(await late, false, 'the stale transition was applied');
    const e = await l.get(KEY);
    assert.equal(e.state, 'delivered', `the delivered entry was overwritten with ${e.state}`);
  });
});
