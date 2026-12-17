// P1f follow-up (Agent 6 S7-D09; Agent 5 I8-L1): lock operations in flight together run one at a
// time, in call order, so the last CALL wins, never the last write to land. Synthetic store only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createLockController } from '../../../src/activation/index.ts';
import type { PrivateStore } from '../../../src/contracts/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

/** A store whose writes wait at a gate while `slow` is set (a slow disk). */
function gatedStore() {
  const base = createMemoryStore();
  let slow = false;
  const waiting: (() => void)[] = [];
  const store: PrivateStore = {
    ...base,
    put: async (ns, k, v) => { if (slow) await new Promise<void>((r) => waiting.push(r)); return base.put(ns, k, v); },
  };
  return {
    store,
    slowWrites(on: boolean) { slow = on; },
    /** Lets every waiting write through, repeatedly, until the operations settle. */
    async drain(until: Promise<unknown>) {
      let done = false;
      void until.finally(() => { done = true; });
      for (let i = 0; i < 1_000 && !done; i++) { while (waiting.length > 0) waiting.shift()!(); await new Promise((r) => setImmediate(r)); }
      slow = false;
      while (waiting.length > 0) waiting.shift()!();
      await until;
    },
  };
}

type Ctl = ReturnType<typeof createLockController>;
const CASES: readonly [string, (c: Ctl) => Promise<void>, (c: Ctl) => Promise<unknown>, string | undefined][] = [
  ['PC lock in flight, then handwritten unlock', async (c) => { await c.pcUnlock(); }, async (c) => { const a = c.pcLock(); const b = c.handwrittenUnlock(); await a; return b; }, 'refused-pc-lock'],
  ['PC unlock in flight, then handwritten LOCK AI', async (c) => { await c.pcLock(); }, async (c) => { const a = c.pcUnlock(); const b = c.handwrittenLock(); await a; return b; }, undefined],
  ['handwritten unlock in flight, then handwritten LOCK AI', async (c) => { await c.pcUnlock(); await c.handwrittenLock(); }, async (c) => { const a = c.handwrittenUnlock(); const b = c.handwrittenLock(); await a; return b; }, undefined],
];

describe('S7-D09: concurrent lock operations follow call order', () => {
  for (const [label, setup, race, expected] of CASES) {
    test(`${label}: ends locked, as when the calls run one after the other`, async () => {
      const g = gatedStore();
      const lock = createLockController(g.store);
      await setup(lock);
      g.slowWrites(true);
      const result = race(lock);
      await g.drain(result);
      if (expected !== undefined) assert.equal(await result, expected, 'the second call sees the first call’s result');
      assert.equal((await lock.read()).locked, true);
    });
  }
  test('two controllers over the same store object are ordered too', async () => {
    const g = gatedStore();
    const a = createLockController(g.store), b = createLockController(g.store);
    await a.pcUnlock();
    g.slowWrites(true);
    const r = Promise.all([a.pcLock(), b.handwrittenUnlock()]);
    await g.drain(r);
    assert.equal((await r)[1], 'refused-pc-lock');
    assert.equal((await b.read()).locked, true);
  });
  test('two controllers over two VIEWS of one store (a wrapper and the original) are ordered too (Agent 5 I8-L1)', async () => {
    const g = gatedStore();
    // The gated store wraps its own memory store; give the second controller an independent wrapper of that same view.
    const view: PrivateStore = { ...g.store };
    const a = createLockController(g.store), b = createLockController(view);
    await b.pcUnlock(); await b.handwrittenLock();
    g.slowWrites(true);
    const unlocking = a.handwrittenUnlock();
    const locking = b.pcLock();
    await g.drain(Promise.all([unlocking, locking]));
    assert.equal(await unlocking, 'unlocked', 'called first, so it runs first');
    assert.equal((await a.read()).locked, true, 'the PC lock called later is never lost');
  });
  test('a failing operation does not block the ones after it', async () => {
    const base = createMemoryStore();
    let fail = true;
    const store: PrivateStore = { ...base, put: async (ns, k, v) => { if (fail && ns === 'lock') throw new Error('synthetic write failure'); return base.put(ns, k, v); } };
    const lock = createLockController(store);
    const first = lock.pcUnlock();
    const second = (async () => { await first.catch(() => {}); fail = false; return lock.pcUnlock(); })();
    await assert.rejects(first);
    await second;
    assert.equal((await lock.read()).locked, false);
  });
  test('control: serial calls behave as before', async () => {
    const lock = createLockController(createMemoryStore());
    await lock.pcUnlock();
    await lock.pcLock();
    assert.equal(await lock.handwrittenUnlock(), 'refused-pc-lock');
    assert.equal((await lock.read()).locked, true);
  });
});
