// Agent 5 (I8) two lock writers against Agent 2's real lock controller (A5_IMPL_A2), read-only.
// Skipped without the checkout. Synthetic clocks; no notebook content.
// Answers Agent 6 S7 point 2d: the sequence number and high-water mark detect a restored record, an
// absent mark and an unreadable mark, but they do not serialize writers. The first version therefore
// needs one lock operation at a time, in call order (I8-CORE-INTEGRATION.md §3 item 9; Agent 6 S7-D09).
// Agent 2 serializes lock operations within one process from 109d12a; a second writer process still
// needs compare-and-set (OD-P1f-7).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadImpl, prodTest, type Any, type Impl } from './a2rig.ts';
import { skipReason } from './harness.ts';

/** A view of the same store whose puts wait at a gate while it is held. */
function gated(store: Any) {
  let held = false;
  const waiting: (() => void)[] = [];
  const view = {
    get: (ns: Any, k: Any) => store.get(ns, k),
    putIfAbsent: (ns: Any, k: Any, v: Any) => store.putIfAbsent(ns, k, v),
    delete: (ns: Any, k: Any) => store.delete(ns, k),
    keys: (ns: Any) => store.keys(ns),
    async put(ns: Any, k: Any, v: Any) { if (held) await new Promise<void>((r) => waiting.push(r)); return store.put(ns, k, v); },
  };
  return { view, hold() { held = true; }, release() { held = false; waiting.splice(0).forEach((r) => r()); }, waiting: () => waiting.length };
}

/** A store whose lock record is a handwritten LOCK AI (seq 101, mark 101). */
async function handwrittenLocked(impl: Impl): Promise<Any> {
  const store = impl.memoryStore.createMemoryStore();
  const setup = impl.activation.createLockController(store, () => new Date(100));
  await setup.pcUnlock();
  await setup.handwrittenLock();
  return store;
}
const lockedNow = async (impl: Impl, store: Any) => (await impl.activation.createLockController(store, () => new Date(3_000)).read()).locked;

prodTest('[I8 lock race] control: a handwritten UNLOCK and a PC LOCK end locked in either serial order', async (impl) => {
  for (const order of ['unlock-first', 'lock-first'] as const) {
    const store = await handwrittenLocked(impl);
    const a = impl.activation.createLockController(store, () => new Date(1_000));
    const b = impl.activation.createLockController(store, () => new Date(2_000));
    if (order === 'unlock-first') { assert.equal(await a.handwrittenUnlock(), 'unlocked'); await b.pcLock(); }
    else { await b.pcLock(); assert.equal(await a.handwrittenUnlock(), 'refused-pc-lock'); }
    assert.equal(await lockedNow(impl, store), true, order);
  }
});

// expected production-fail before A2 109d12a (I8-L1 = Agent 6 S7-D09): the later, lower mark write wins.
// I8 CP7: B is started, not awaited, before the gate opens, so the test also finishes when lock
// operations are serialized (Agent 6's correction; the CP6 form could never finish at 109d12a).
test('[I8 lock race] two interleaved lock writers never end unlocked when every serial order ends locked', async (t) => {
    const impl = await loadImpl();
    if (impl === null) { t.skip(skipReason('A2', 'missing-interface', 'Agent 2 activation/ai/recognition modules not available')); return; }
    const store = await handwrittenLocked(impl);
    const g = gated(store);
    const a = impl.activation.createLockController(g.view, () => new Date(1_000));
    const b = impl.activation.createLockController(store, () => new Date(2_000));
    g.hold();
    const unlocking = a.handwrittenUnlock();                  // reads the handwriting lock, then waits at its first put
    let locking: Promise<void> = Promise.resolve();
    try {
      for (let i = 0; i < 20 && g.waiting() === 0; i++) await new Promise((r) => setTimeout(r, 0));
      assert.equal(g.waiting(), 1, 'writer A holds at its record write');
      locking = b.pcLock();                                    // PC lock: runs now unless lock operations are serialized
      for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
    } finally {
      g.release();                                             // A's record and mark land now; never left held (a shared chain would stall)
    }
    await Promise.all([unlocking, locking]);
    assert.equal(await lockedNow(impl, store), true, 'a PC lock is never lost to a concurrent handwritten unlock');
  });
