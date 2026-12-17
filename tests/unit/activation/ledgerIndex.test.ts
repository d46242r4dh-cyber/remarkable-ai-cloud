// P1f section J (Agent 7 S-1): bounded pending-entry selection for the activation ledger.
// The scaling assertions count store reads (deterministic) instead of timing them; timings are in
// tests/fixtures/activation/perfLedger.ts (cloud only). Synthetic keys, no content.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PrivateStore } from '../../../src/contracts/index.ts';
import type { LedgerState } from '../../../src/activation/index.ts';
import { TERMINAL_STATES, createLedger } from '../../../src/activation/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const OPEN: readonly LedgerState[] = ['composed', 'delivery-pending', 'delivery-unknown', 'needs-owner'];
const STALE: readonly LedgerState[] = ['reserved', 'processing'];
const k = (i: number) => 'act-v2-' + i.toString(16).padStart(64, '0');

function counting(base: PrivateStore = createMemoryStore()) {
  const n = { ledgerGets: 0 };
  const store: PrivateStore = { ...base, async get(ns, key) { if (ns === 'ledger') n.ledgerGets++; return base.get(ns, key); } };
  return { store, base, n };
}
let tick = 0;
const clock = () => new Date(Date.UTC(2026, 11, 15, 0, 0, 0, tick++));

/** `total` entries: `open` of them left in 'composed', the rest delivered (history). */
async function populate(store: PrivateStore, total: number, open: number) {
  const l = createLedger(store, clock, async () => 'e1');
  for (let i = 0; i < total; i++) {
    assert.equal(await l.reserve(k(i), 'ANSWER'), true);
    for (const s of ['processing', 'composed'] as const) assert.equal(await l.advance(k(i), s), true);
    if (i >= open) for (const s of ['delivery-pending', 'delivered'] as const) assert.equal(await l.advance(k(i), s), true);
  }
}
const keysOf = (r: readonly { key: string }[]) => r.map((x) => x.key);

describe('J: open-entry markers keep list() proportional to open entries, not history', () => {
  for (const total of [100, 1_000, 5_000, 10_000]) {
    test(`${total} records, 10 open: same result as a full scan; steady-state reads stay at the open count`, async () => {
      const { store, n } = counting();
      await populate(store, total, 10);
      const l = createLedger(store, clock, async () => 'e1');
      n.ledgerGets = 0;
      const first = await l.list(OPEN); // process start: full, marker-repairing scan
      assert.equal(n.ledgerGets, total, 'the first list after start reads everything (reconciliation)');
      n.ledgerGets = 0;
      const second = await l.list(OPEN);
      assert.deepEqual(keysOf(second), keysOf(first));
      assert.deepEqual(keysOf(first), Array.from({ length: 10 }, (_, i) => k(i)), 'oldest first, nothing dropped');
      assert.ok(n.ledgerGets <= 10, `indexed list read ${n.ledgerGets} entries for 10 open of ${total}`);
      assert.equal((await store.keys('ledger')).length, total, 'all history is kept');
    });
  }

  test('randomized lifecycles: every indexed list equals a fresh full scan, for every state set', async () => {
    const { store } = counting();
    const l = createLedger(store, clock, async () => 'e1', { fullScanEvery: 1_000 });
    let seed = 7;
    const rnd = (m: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % m; };
    const paths: LedgerState[][] = [['processing', 'composed'], ['processing', 'composed', 'delivery-pending', 'delivery-unknown'], ['processing', 'composed', 'delivery-pending', 'delivered'],
      ['processing', 'failed'], ['abandoned'], ['processing', 'composed', 'needs-owner'], ['completed'], []];
    await l.list(OPEN);
    for (let i = 0; i < 300; i++) {
      const kind = i % 7 === 0 ? 'LOCK_AI' : 'ANSWER';
      const st = i % 11 === 0 ? 'suppressed-by-lock' : i % 13 === 0 ? 'no-op' : 'reserved';
      await l.reserve(k(i), kind, st);
      if (st === 'reserved') for (const s of paths[rnd(paths.length)]!) await l.advance(k(i), s);
      if (i % 25 === 0) {
        for (const states of [OPEN, STALE, ['composed'] as LedgerState[], ['needs-owner'] as LedgerState[]]) {
          const reference = await createLedger(store, clock).list(states);
          assert.deepEqual(await l.list(states), reference, `after ${i + 1} records, ${states.join(',')}`);
        }
      }
    }
    // Lists that include terminal states are always complete scans.
    assert.deepEqual(await l.list(['delivered', 'failed']), await createLedger(store, clock).list(['delivered', 'failed']));
  });
});

describe('J: markers never become the source of truth', () => {
  test('entries written before P1f (no markers) are found by the first list and repaired for later lists', async () => {
    const { base } = counting();
    await populate(base, 50, 5);
    for (const m of await base.keys('activation')) if (m.startsWith('open-')) await base.delete('activation', m);
    const l = createLedger(base, clock);
    assert.equal((await l.list(OPEN)).length, 5);
    assert.equal((await l.list(OPEN)).length, 5, 'the indexed list sees them after repair');
    assert.equal((await base.keys('activation')).filter((m) => m.startsWith('open-')).length, 5);
  });

  test('a marker lost mid-process (partial restore) is recovered by the periodic full scan and at every restart', async () => {
    const { base } = counting();
    await populate(base, 20, 2);
    const l = createLedger(base, clock, undefined, { fullScanEvery: 4 });
    assert.equal((await l.list(OPEN)).length, 2);
    await base.delete('activation', 'open-' + k(0));
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) seen.push((await l.list(OPEN)).length);
    assert.deepEqual(seen, [1, 1, 1, 2], 'missed for at most fullScanEvery - 1 passes, then repaired');
    await base.delete('activation', 'open-' + k(1));
    assert.equal((await createLedger(base, clock).list(OPEN)).length, 2, 'a restart always reconciles');
  });

  test('crash windows: a marker without an entry is harmless; a stale marker of a terminal entry is removed', async () => {
    const { base } = counting();
    const l = createLedger(base, clock, async () => 'e1');
    await l.list(OPEN);
    await base.put('activation', 'open-' + k(1), new TextEncoder().encode('{"open":1}')); // crashed before putIfAbsent
    assert.deepEqual(await l.list(OPEN), []);
    assert.equal(await l.reserve(k(1), 'ANSWER'), true, 'the later reservation still works');
    for (const s of ['processing', 'composed'] as const) await l.advance(k(1), s);
    assert.deepEqual(keysOf(await l.list(OPEN)), [k(1)]);
    // Terminal write happened, marker removal did not (crash): restore the marker by hand.
    for (const s of ['delivery-pending', 'delivered'] as const) await l.advance(k(1), s);
    await base.put('activation', 'open-' + k(1), new TextEncoder().encode('{"open":1}'));
    assert.deepEqual(await l.list(OPEN), []);
    assert.equal(await base.get('activation', 'open-' + k(1)), null, 'removed lazily');
    assert.equal((await l.get(k(1)))?.state, 'delivered', 'the entry itself is untouched');
  });

  test('if the marker cannot be written, nothing is reserved (fail closed, the command stays untriggered)', async () => {
    const { base } = counting();
    const store: PrivateStore = { ...base, async put(ns, key, v) { if (ns === 'activation' && key.startsWith('open-')) throw new Error('disk full'); return base.put(ns, key, v); } };
    const l = createLedger(store, clock);
    await assert.rejects(l.reserve(k(2), 'ANSWER'), /disk full/);
    assert.equal(await l.get(k(2)), null);
    assert.equal(await l.reserve(k(3), 'ANSWER', 'pre-existing'), true, 'terminal reservations need no marker');
  });

  test('a corrupt entry behind a marker is ignored without stopping the others (S6-I02 preserved)', async () => {
    const { base } = counting();
    await populate(base, 6, 3);
    const l = createLedger(base, clock);
    await l.list(OPEN);
    await base.put('ledger', k(1), new TextEncoder().encode('{garbage'));
    assert.deepEqual(keysOf(await l.list(OPEN)), [k(0), k(2)]);
    assert.ok(await base.get('activation', 'open-' + k(1)), 'its marker is kept: the entry still blocks re-triggering');
  });

  test('terminal transitions remove the marker; no ledger entry is ever deleted', async () => {
    const { base } = counting();
    await populate(base, 30, 0);
    assert.equal((await base.keys('activation')).filter((m) => m.startsWith('open-')).length, 0);
    assert.equal((await base.keys('ledger')).length, 30);
    for (const s of TERMINAL_STATES) assert.ok(typeof s === 'string');
  });
});
