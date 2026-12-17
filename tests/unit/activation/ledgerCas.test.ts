// P1f section K: ledger compare-and-set (transition tokens) under concurrency, crashes, stale and
// corrupted tokens, record deletion and authorization changes. All on the in-memory store, whose
// putIfAbsent is atomic by construction: this SIMULATES atomic create. It proves the algorithm, not
// the production store (Agent 1, contract C-S3-5), which must be verified separately.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createLedger } from '../../../src/activation/ledger.ts';
import type { PrivateStore } from '../../../src/contracts/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const KEY = 'act-v2-' + 'c'.repeat(64);
const dec = (b: Uint8Array | null) => (b === null ? null : new TextDecoder().decode(b));
type Hook = (op: 'put' | 'putIfAbsent' | 'delete', ns: string, key: string) => void | Promise<void>;
function hooked(base: PrivateStore, hook: Hook): PrivateStore {
  return {
    get: (ns, k) => base.get(ns, k), keys: (ns) => base.keys(ns),
    async put(ns, k, v) { await hook('put', ns, k); return base.put(ns, k, v); },
    async putIfAbsent(ns, k, v) { await hook('putIfAbsent', ns, k); return base.putIfAbsent(ns, k, v); },
    async delete(ns, k) { await hook('delete', ns, k); return base.delete(ns, k); },
  };
}
const tick = () => new Promise((r) => setImmediate(r));

describe('compare-and-set: concurrency', () => {
  test('N concurrent advances from one state: exactly one wins, the entry reflects it', async () => {
    const base = createMemoryStore();
    await createLedger(base).reserve(KEY, 'ANSWER');
    const store = hooked(base, async () => { await tick(); }); // interleave every write
    const ledgers = Array.from({ length: 8 }, () => createLedger(store));
    const targets = ['processing', 'abandoned', 'failed', 'processing', 'abandoned', 'failed', 'processing', 'completed'] as const;
    const results = await Promise.all(ledgers.map((l, i) => l.advance(KEY, targets[i]!)));
    assert.equal(results.filter(Boolean).length, 1);
    const winner = targets[results.indexOf(true)];
    assert.equal((await createLedger(base).get(KEY))?.state, winner);
    assert.equal((await createLedger(base).get(KEY))?.rev, 1);
  });

  test('a chain of transitions by alternating processes keeps a strictly increasing revision', async () => {
    const base = createMemoryStore();
    const [a, b] = [createLedger(base), createLedger(base)];
    await a.reserve(KEY, 'ANSWER');
    for (const [l, to] of [[a, 'processing'], [b, 'composed'], [a, 'delivery-pending'], [b, 'delivery-pending'], [a, 'delivered']] as const) assert.equal(await l.advance(KEY, to), true, to);
    const e = await a.get(KEY);
    assert.equal(e?.state, 'delivered');
    assert.equal(e?.rev, 5);
    assert.equal(e?.attempts, 2);
  });

  test('concurrent cancellation (abandon) and delivery claim: one wins, never both', async () => {
    const base = createMemoryStore();
    const l0 = createLedger(base);
    await l0.reserve(KEY, 'ANSWER'); await l0.advance(KEY, 'processing'); await l0.advance(KEY, 'composed');
    const store = hooked(base, async () => { await tick(); });
    const [x, y] = await Promise.all([createLedger(store).advance(KEY, 'abandoned'), createLedger(store).advance(KEY, 'delivery-pending')]);
    assert.equal(Number(x) + Number(y), 1);
    const st = (await l0.get(KEY))?.state;
    assert.ok(x ? st === 'abandoned' : st === 'delivery-pending', String(st));
  });

  test('concurrent reconciliation outcomes (delivered vs needs-owner) from delivery-unknown: one wins', async () => {
    const base = createMemoryStore();
    const l0 = createLedger(base);
    await l0.reserve(KEY, 'ANSWER');
    for (const s of ['processing', 'composed', 'delivery-pending', 'delivery-unknown'] as const) await l0.advance(KEY, s);
    const store = hooked(base, async () => { await tick(); });
    const r = await Promise.all([createLedger(store).advance(KEY, 'delivered'), createLedger(store).advance(KEY, 'needs-owner')]);
    assert.equal(r.filter(Boolean).length, 1);
  });
});

describe('compare-and-set: crashes and recovery', () => {
  async function crashAfterToken(to: 'processing' | 'delivery-pending') {
    const base = createMemoryStore();
    const l0 = createLedger(base);
    await l0.reserve(KEY, 'ANSWER');
    if (to === 'delivery-pending') { await l0.advance(KEY, 'processing'); await l0.advance(KEY, 'composed'); }
    // The process dies after creating the token and before publishing the entry: neither the entry
    // write nor the token withdrawal happens.
    const dying = hooked(base, (op, ns) => { if ((op === 'put' && ns === 'ledger') || op === 'delete') throw new Error('synthetic process death'); });
    await assert.rejects(createLedger(dying).advance(KEY, to));
    return { base, before: (await l0.get(KEY))!.state };
  }

  test('termination after token creation, before record publication: the entry is unchanged', async () => {
    const { base, before } = await crashAfterToken('processing');
    assert.equal(before, 'reserved');
    assert.equal((await base.keys('activation')).filter((k) => k.startsWith('cas-')).length, 1, 'the orphaned token remains');
  });

  test('restart: the next advance from that state rolls the dead process’s transition forward and reports false', async () => {
    const { base } = await crashAfterToken('processing');
    const l = createLedger(base);
    assert.equal(await l.advance(KEY, 'abandoned'), false, 'the dead process won that revision');
    assert.equal((await l.get(KEY))?.state, 'processing', 'its intended transition is published, never lost');
    assert.equal(await l.advance(KEY, 'abandoned'), true, 'and the ledger is not stuck');
  });

  test('restart after a dead delivery-pending claim: rolled forward to delivery-pending (later demoted to unknown, never re-sent)', async () => {
    const { base } = await crashAfterToken('delivery-pending');
    const l = createLedger(base);
    assert.equal(await l.advance(KEY, 'abandoned'), false);
    assert.equal((await l.get(KEY))?.state, 'delivery-pending');
  });

  test('interrupted roll-forward: if the roll-forward write fails, the entry stays as it was and a later call completes it', async () => {
    const { base } = await crashAfterToken('processing');
    const flaky = hooked(base, (op, ns) => { if (op === 'put' && ns === 'ledger') throw new Error('synthetic write failure'); });
    assert.equal(await createLedger(flaky).advance(KEY, 'abandoned'), false);
    assert.equal((await createLedger(base).get(KEY))?.state, 'reserved', 'fail closed: unchanged');
    assert.equal(await createLedger(base).advance(KEY, 'abandoned'), false);
    assert.equal((await createLedger(base).get(KEY))?.state, 'processing');
  });

  test('an entry write refused while the process stays alive withdraws its token (S6-I03): nothing is rolled forward later', async () => {
    const base = createMemoryStore();
    await createLedger(base).reserve(KEY, 'ANSWER');
    const refusing = hooked(base, (op, ns) => { if (op === 'put' && ns === 'ledger') throw new Error('refused'); });
    await assert.rejects(createLedger(refusing).advance(KEY, 'processing'));
    assert.equal((await base.keys('activation')).filter((k) => k.startsWith('cas-')).length, 0);
    assert.equal(await createLedger(base).advance(KEY, 'abandoned'), true);
    assert.equal((await createLedger(base).get(KEY))?.state, 'abandoned');
  });
});

describe('compare-and-set: stale, corrupted and misplaced tokens', () => {
  test('tokens never live in the ledger namespace and never parse as a ledger entry', async () => {
    const base = createMemoryStore();
    const l = createLedger(base);
    await l.reserve(KEY, 'ANSWER'); await l.advance(KEY, 'processing');
    assert.deepEqual([...(await base.keys('ledger'))], [KEY]);
    const tok = (await base.keys('activation')).find((k) => k.startsWith('cas-'))!;
    assert.equal(await l.get(tok), null);
    assert.equal(JSON.parse(dec(await base.get('activation', tok))!).cas, 1);
  });

  test('record deletion and fresh reservation: an old token at the same revision does not resurrect the old transition', async () => {
    const base = createMemoryStore();
    let t = 0;
    const l = createLedger(base, () => new Date(Date.UTC(2026, 11, 15, 10, 0, t++)));
    await l.reserve(KEY, 'ANSWER');
    const dying = hooked(base, (op, ns) => { if ((op === 'put' && ns === 'ledger') || op === 'delete') throw new Error('death'); });
    await assert.rejects(createLedger(dying, () => new Date(Date.UTC(2026, 11, 15, 10, 0, t++))).advance(KEY, 'abandoned'));
    await base.delete('ledger', KEY); // record deleted (e.g. a reset) and reserved again: same revision 0
    assert.equal(await l.reserve(KEY, 'ANSWER'), true);
    assert.equal(await l.advance(KEY, 'processing'), true, 'the stale token does not block or override the new lifecycle');
    assert.equal((await l.get(KEY))?.state, 'processing');
  });

  test('a restored older record cannot roll the lifecycle back: the tokens replay the recorded transitions (restore resistance, D08 related)', async () => {
    const base = createMemoryStore();
    const l = createLedger(base, () => new Date('2026-12-15T10:00:00Z'));
    await l.reserve(KEY, 'ANSWER');
    const old = await base.get('ledger', KEY);
    await createLedger(base, () => new Date('2026-12-15T10:00:01Z')).advance(KEY, 'processing');
    const dying = hooked(base, (op, ns) => { if ((op === 'put' && ns === 'ledger') || op === 'delete') throw new Error('death'); });
    await assert.rejects(createLedger(dying).advance(KEY, 'composed'));
    await base.put('ledger', KEY, old!); // an older copy of the record is restored (revision 0, 'reserved')
    assert.equal(await l.advance(KEY, 'abandoned'), false, 'reserved → processing was already recorded');
    assert.equal((await l.get(KEY))?.state, 'processing');
    assert.equal(await l.advance(KEY, 'abandoned'), false, 'processing → composed was claimed by the dead process');
    assert.equal((await l.get(KEY))?.state, 'composed');
    assert.equal(await l.advance(KEY, 'abandoned'), true);
    // Limit (Agent 6 S6-D08c): a restore of the WHOLE store, tokens included, cannot be detected from inside it.
  });

  test('a corrupted token fails closed: the transition is refused and the entry is untouched', async () => {
    const base = createMemoryStore();
    const l = createLedger(base);
    await l.reserve(KEY, 'ANSWER');
    const dying = hooked(base, (op, ns) => { if ((op === 'put' && ns === 'ledger') || op === 'delete') throw new Error('death'); });
    await assert.rejects(createLedger(dying).advance(KEY, 'processing'));
    for (const k of await base.keys('activation')) if (k.startsWith('cas-')) await base.put('activation', k, new TextEncoder().encode('{"cas":1,"entry":{"v":2,"state":"delivered"'));
    assert.equal(await l.advance(KEY, 'abandoned'), false);
    assert.equal((await l.get(KEY))?.state, 'reserved');
  });

  test('a forged token that skips the lifecycle (reserved → delivered) is never rolled forward', async () => {
    const base = createMemoryStore();
    const l = createLedger(base);
    await l.reserve(KEY, 'ANSWER');
    const dying = hooked(base, (op, ns) => { if ((op === 'put' && ns === 'ledger') || op === 'delete') throw new Error('death'); });
    await assert.rejects(createLedger(dying).advance(KEY, 'processing'));
    for (const k of await base.keys('activation')) if (k.startsWith('cas-')) {
      const t = JSON.parse(dec(await base.get('activation', k))!);
      await base.put('activation', k, new TextEncoder().encode(JSON.stringify({ cas: 1, entry: { ...t.entry, state: 'delivered' } })));
    }
    assert.equal(await l.advance(KEY, 'abandoned'), false);
    assert.equal((await l.get(KEY))?.state, 'reserved');
  });

  test('authorization change: a transition never changes the entry’s reservation epoch', async () => {
    const base = createMemoryStore();
    let epoch: string | null = 'e1';
    const l = createLedger(base, () => new Date(), async () => epoch);
    await l.reserve(KEY, 'ANSWER');
    epoch = 'e2';
    await l.advance(KEY, 'processing'); await l.advance(KEY, 'composed');
    assert.equal((await l.get(KEY))?.epoch, 'e1', 'delivery still compares against the reservation epoch (S6-I01)');
  });
});
