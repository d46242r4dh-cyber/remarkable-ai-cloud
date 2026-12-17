// R9-F01 (#9; Agent 9 failures6, Agent 6 R-DEL-6, Codex 2 §4, C3 7755555407): a ledger record whose bytes are
// present but cannot be read (malformed, truncated, or failing validation) is never skipped silently. The ledger
// names it in unreadable(), so delivery can quarantine it and report it to the owner. list() still skips it, so
// the others proceed (S6-I02). The record is never rewritten, moved or deleted, and its presence still blocks
// re-triggering. A reservation in flight (marker written, entry not yet) is not unreadable.
// Synthetic keys, no content; in-memory store.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PrivateStore } from '../../../src/contracts/index.ts';
import type { LedgerState } from '../../../src/activation/index.ts';
import { createLedger } from '../../../src/activation/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const OPEN: readonly LedgerState[] = ['composed', 'delivery-pending', 'delivery-unknown', 'needs-owner'];
const k = (i: number) => 'act-v2-' + i.toString(16).padStart(64, '0');
let tick = 0;
const clock = () => new Date(Date.UTC(2026, 11, 16, 0, 0, 0, tick++));
const enc = (s: string) => new TextEncoder().encode(s);
const keysOf = (r: readonly { key: string }[]) => r.map((x) => x.key);
const ledger = (store: PrivateStore, fullScanEvery = 64) => createLedger(store, clock, async () => 'e1', { fullScanEvery });

const DAMAGE: Readonly<Record<string, (b: Uint8Array) => Uint8Array>> = {
  malformed: () => enc('{"v":2,"state":"??'),
  truncated: (b) => b.slice(0, 10),
  'invalid fields': () => enc('{"v":2,"kind":"ANSWER","state":"composed","attempts":0}'), // no time: fails validation
};

/** k(0..n-1) composed; those in `delivered` go on to 'delivered' (terminal, so their markers are removed). */
async function populate(store: PrivateStore, n: number, delivered: readonly number[] = []) {
  const l = ledger(store);
  for (let i = 0; i < n; i++) {
    assert.equal(await l.reserve(k(i), 'ANSWER'), true);
    for (const s of ['processing', 'composed'] as const) assert.equal(await l.advance(k(i), s), true);
    if (delivered.includes(i)) for (const s of ['delivery-pending', 'delivered'] as const) assert.equal(await l.advance(k(i), s), true);
  }
}
async function damage(store: PrivateStore, key: string, how: (b: Uint8Array) => Uint8Array) {
  const original = (await store.get('ledger', key))!;
  const damaged = how(original);
  await store.put('ledger', key, damaged);
  return { original, damaged };
}

describe('R9-F01: the ledger names unreadable records instead of skipping them silently', () => {
  for (const [how, fn] of Object.entries(DAMAGE)) {
    test(`a ${how} record behind its marker is named by a full scan and by every marker scan; list() still skips it; nothing is rewritten`, async () => {
      const store = createMemoryStore();
      await populate(store, 3);
      const { damaged } = await damage(store, k(1), fn);
      const l = ledger(store); // a restart: the first list() is a full scan
      for (let pass = 0; pass < 3; pass++) {
        assert.deepEqual(keysOf(await l.list(OPEN)), [k(0), k(2)], `pass ${pass}: the others proceed`);
        assert.deepEqual(await l.unreadable(), [k(1)], `pass ${pass}`);
      }
      assert.deepEqual(await store.get('ledger', k(1)), damaged, 'the record was rewritten');
      assert.ok(await store.get('activation', 'open-' + k(1)), 'its marker was removed');
      assert.equal(await l.reserve(k(1), 'ANSWER'), false, 'an unreadable record must still block re-triggering');
      assert.equal(await l.advance(k(1), 'delivery-pending'), false);
      assert.deepEqual(await store.get('ledger', k(1)), damaged);
    });
  }

  test('a record damaged after the full scan is named by the next marker scan', async () => {
    const store = createMemoryStore();
    await populate(store, 3);
    const l = ledger(store);
    await l.list(OPEN); // full
    assert.deepEqual(await l.unreadable(), []);
    await damage(store, k(2), DAMAGE['malformed']!);
    assert.deepEqual(keysOf(await l.list(OPEN)), [k(0), k(1)]); // marker scan
    assert.deepEqual(await l.unreadable(), [k(2)]);
  });

  test('a reservation in flight (its marker is written, its entry not yet) is not unreadable', async () => {
    const store = createMemoryStore();
    await populate(store, 2);
    await store.put('activation', 'open-' + k(7), enc('{"open":1}'));
    const l = ledger(store);
    for (let pass = 0; pass < 3; pass++) {
      assert.deepEqual(keysOf(await l.list(OPEN)), [k(0), k(1)]);
      assert.deepEqual(await l.unreadable(), [], `pass ${pass}`);
    }
  });

  test('a record restored from a backup leaves the set at the next scan and is listed again', async () => {
    const store = createMemoryStore();
    await populate(store, 3);
    const { original } = await damage(store, k(1), DAMAGE['truncated']!);
    const l = ledger(store);
    await l.list(OPEN);
    assert.deepEqual(await l.unreadable(), [k(1)]);
    await store.put('ledger', k(1), original);
    assert.deepEqual(keysOf(await l.list(OPEN)), [k(0), k(1), k(2)]); // marker scan
    assert.deepEqual(await l.unreadable(), []);
  });

  test('a delivered (terminal) record that becomes unreadable has no marker: a full scan names it, and keeps naming it until a full scan reads it again', async () => {
    const store = createMemoryStore();
    await populate(store, 3, [0]);
    const { original, damaged } = await damage(store, k(0), DAMAGE['malformed']!);
    const l = ledger(store, 3); // list() 1 and 4 are full scans, 2 and 3 marker scans
    assert.deepEqual(keysOf(await l.list(OPEN)), [k(1), k(2)]); // 1: full
    assert.deepEqual(await l.unreadable(), [k(0)]);
    assert.deepEqual(keysOf(await l.list(OPEN)), [k(1), k(2)]); // 2: marker scan, which never sees k(0)
    assert.deepEqual(await l.unreadable(), [k(0)], 'a marker scan dropped it');
    await store.put('ledger', k(0), original);
    await l.list(OPEN); // 3: marker scan
    assert.deepEqual(await l.unreadable(), [k(0)], 'reported until a scan reads it');
    await l.list(OPEN); // 4: full
    assert.deepEqual(await l.unreadable(), []);
    assert.equal(await store.get('activation', 'open-' + k(0)), null, 'a readable terminal record gets no marker');
    await store.put('ledger', k(0), damaged);
    await l.list(['delivered']); // a list that asks for terminal states is always a full scan
    assert.deepEqual(await l.unreadable(), [k(0)]);
  });

  test('unreadable() before any list() runs the first full scan itself', async () => {
    const store = createMemoryStore();
    await populate(store, 3);
    await damage(store, k(2), DAMAGE['invalid fields']!);
    const l = ledger(store);
    assert.deepEqual(await l.unreadable(), [k(2)]);
    assert.deepEqual(keysOf(await l.list(OPEN)), [k(0), k(1)]);
  });

  // C3's claim (#9, 7789827077): never treat an I/O failure as absence; fail closed when the store cannot
  // establish scope. A read or a listing that fails rejects the scan: nothing is skipped, named or repaired.
  test('a ledger read that fails is never taken for an absent or an unreadable record: the scan rejects', async () => {
    const base = createMemoryStore();
    await populate(base, 3);
    let failing: string | null = k(1);
    const store: PrivateStore = { ...base, async get(ns, key) { if (ns === 'ledger' && key === failing) throw new Error('synthetic I/O failure'); return base.get(ns, key); } };
    const l = ledger(store);
    await assert.rejects(l.list(OPEN), /synthetic I\/O failure/); // the first, full scan
    await assert.rejects(l.unreadable(), /synthetic I\/O failure/); // no scan has finished: it scans again
    failing = null;
    assert.deepEqual(keysOf(await l.list(OPEN)), [k(0), k(1), k(2)]);
    failing = k(2);
    await assert.rejects(l.list(OPEN), /synthetic I\/O failure/); // a marker scan
    assert.deepEqual(await l.unreadable(), [], 'a failed read was named unreadable');
    assert.ok(await base.get('activation', 'open-' + k(2)), 'its marker was removed');
  });

  test('a full scan that cannot list the ledger rejects instead of seeing an empty ledger', async () => {
    const base = createMemoryStore();
    await populate(base, 2);
    let fail = true;
    const store: PrivateStore = { ...base, async keys(ns) { if (ns === 'ledger' && fail) throw new Error('synthetic I/O failure'); return base.keys(ns); } };
    const l = ledger(store);
    await assert.rejects(l.list(OPEN), /synthetic I\/O failure/);
    await assert.rejects(l.unreadable(), /synthetic I\/O failure/);
    fail = false;
    assert.deepEqual(keysOf(await l.list(OPEN)), [k(0), k(1)]);
    assert.deepEqual(await l.unreadable(), []);
  });

  test('keys outside the entry prefix are not ledger entries and are not named', async () => {
    const store = createMemoryStore();
    await populate(store, 1);
    await store.put('ledger', 'other-1', enc('{not json'));
    const l = ledger(store);
    assert.deepEqual(keysOf(await l.list(OPEN)), [k(0)]);
    assert.deepEqual(await l.unreadable(), []);
  });
});
