// P1f section D (S6-D08, D08b, D08d): lock-record rollback detection and ordered epochs. Synthetic.
// LIMIT (Agent 6 S6-D08c): restoring the lock record AND the high-water mark together (for example
// the whole store) cannot be detected from inside the store; a mark held outside it would be needed.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createLockController } from '../../../src/activation/index.ts';
import type { PrivateStore } from '../../../src/contracts/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const epochOf = async (lock: ReturnType<typeof createLockController>) => { const l = await lock.read(); return l.locked ? null : l.epoch; };

describe('ordered, durable epochs (C-S3-1 acceptance, D08d)', () => {
  test('every lock → unlock yields a strictly greater integer epoch, also across restarts', async () => {
    const store = createMemoryStore();
    const seen: bigint[] = [];
    for (let i = 0; i < 8; i++) {
      const lock = createLockController(store, () => new Date('2026-12-15T10:00:00Z')); // a frozen clock: the counter still advances
      await lock.pcLock(); await lock.pcUnlock();
      const e = await epochOf(lock);
      assert.match(e!, /^\d+$/);
      seen.push(BigInt(e!));
    }
    for (let i = 1; i < seen.length; i++) assert.ok(seen[i]! > seen[i - 1]!);
  });
  test('a handwritten unlock also starts a new, greater epoch; unlocking an unlocked AI keeps it', async () => {
    const lock = createLockController(createMemoryStore());
    await lock.pcUnlock();
    const a = await epochOf(lock);
    await lock.pcUnlock();
    assert.equal(await epochOf(lock), a);
    await lock.handwrittenLock();
    assert.equal(await lock.handwrittenUnlock(), 'unlocked');
    assert.ok(BigInt((await epochOf(lock))!) > BigInt(a!));
  });
  test('after the lock record AND the mark are lost, a new epoch still exceeds the old ones (time floor), and the AI starts locked', async () => {
    let t = Date.parse('2026-12-15T10:00:00Z');
    const store = createMemoryStore();
    const lock = createLockController(store, () => new Date(t));
    await lock.pcUnlock();
    const old = BigInt((await epochOf(lock))!);
    await store.delete('lock', 'state'); await store.delete('activation', 'lock-hwm');
    assert.equal((await lock.read()).locked, true, 'fail closed (S6-D08e)');
    t += 60_000;
    await lock.pcUnlock();
    assert.ok(BigInt((await epochOf(lock))!) > old);
  });
});

describe('single-record rollback (D08, D08b)', () => {
  test('an older UNLOCKED lock record restored after a lock reads as locked (fail closed)', async () => {
    const store = createMemoryStore();
    const lock = createLockController(store);
    await lock.pcUnlock();
    const older = await store.get('lock', 'state');
    await lock.pcLock();
    await store.put('lock', 'state', older!);
    const r = await lock.read();
    assert.equal(r.locked, true);
    assert.equal(r.locked && r.source, 'fail-closed');
    assert.equal(await lock.handwrittenUnlock(), 'refused-fail-closed', 'handwriting cannot lift a detected rollback');
  });
  test('the PC unlock after a detected rollback starts a NEW epoch (never the restored one)', async () => {
    const store = createMemoryStore();
    const lock = createLockController(store);
    await lock.pcUnlock();
    const older = await store.get('lock', 'state');
    const restoredEpoch = await epochOf(lock);
    await lock.pcLock(); await lock.pcUnlock(); await lock.pcLock();
    await store.put('lock', 'state', older!);
    await lock.pcUnlock();
    const e = await epochOf(lock);
    assert.ok(e !== null && BigInt(e) > BigInt(restoredEpoch!));
  });
  test('a corrupt high-water mark reads as locked; the intact pair reads as before (control)', async () => {
    const store = createMemoryStore();
    const lock = createLockController(store);
    await lock.pcUnlock();
    const mark = await store.get('activation', 'lock-hwm');
    await store.put('activation', 'lock-hwm', new TextEncoder().encode('{"v":1,"seq":'));
    assert.equal((await lock.read()).locked, true);
    await store.put('activation', 'lock-hwm', mark!);
    assert.equal((await lock.read()).locked, false);
  });
  test('a lock-record write that fails changes nothing (no partial state); a failed mark write is not a rollback', async () => {
    const base = createMemoryStore();
    let failNs: string | null = null;
    const store: PrivateStore = { ...base, put: async (ns, k, v) => { if (ns === failNs) throw new Error('synthetic write failure'); return base.put(ns, k, v); } };
    const lock = createLockController(store);
    await lock.pcUnlock();
    failNs = 'lock';
    await assert.rejects(lock.handwrittenLock());
    assert.equal((await lock.read()).locked, false, 'the failed lock wrote nothing');
    failNs = 'activation';
    await assert.rejects(lock.handwrittenLock());
    failNs = null;
    assert.equal((await lock.read()).locked, true, 'the record was written; a stale mark below it is not a rollback');
  });
  test('legacy records (no seq, written before P1f) are still read; the next write sequences them', async () => {
    const store = createMemoryStore();
    await store.put('lock', 'state', new TextEncoder().encode(JSON.stringify({ v: 2, locked: false, source: 'pc', examUntil: null, epoch: 'ep-legacy', updatedAt: '' })));
    const lock = createLockController(store);
    assert.deepEqual(await lock.read(), { locked: false, source: 'pc', epoch: 'ep-legacy' });
    await lock.pcLock(); await lock.pcUnlock();
    assert.match((await epochOf(lock))!, /^\d+$/);
  });
  test('S6-D08f: a sequenced UNLOCKED record whose mark was deleted reads as locked; the PC unlock recovers', async () => {
    const store = createMemoryStore();
    const lock = createLockController(store);
    await lock.pcUnlock();
    const older = await store.get('lock', 'state');
    await lock.pcLock();
    await store.put('lock', 'state', older!);
    await store.delete('activation', 'lock-hwm');
    const r = await lock.read();
    assert.equal(r.locked, true, 'a missing mark cannot vouch for a sequenced record');
    assert.equal(r.locked && r.source, 'fail-closed');
    assert.equal(await lock.handwrittenUnlock(), 'refused-fail-closed');
    await lock.pcUnlock();
    assert.equal((await lock.read()).locked, false);
  });
  test('restoring an older LOCKED record is harmless (rollback toward safety)', async () => {
    const store = createMemoryStore();
    const lock = createLockController(store);
    await lock.pcLock();
    const lockedRec = await store.get('lock', 'state');
    await lock.pcUnlock();
    await store.put('lock', 'state', lockedRec!);
    assert.equal((await lock.read()).locked, true);
  });
});
