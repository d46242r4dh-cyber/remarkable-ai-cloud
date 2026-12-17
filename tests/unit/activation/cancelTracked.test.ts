// #15 residual (Agent 5, GitHub 7757946386): the owner's durable cancellation must stop the work already started
// for THAT request, as a lock change stops all started work, so a check made after an admission wait (Agent 7's
// governor re-checks its caller's signal) refuses the start.
//   - ActivationEngine.dispatch tracks its work under the request's ledger key.
//   - ActivationEngine.cancelStarted(key) aborts only that request's started work, with a cancellation reason
//     (isCancellation), never a lock-change reason; other requests' work runs on.
//   - A lock change still stops every started work, whatever its key.
// Synthetic keys only; in-memory store.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { IdentitySource } from '../../../src/activation/index.ts';
import { createActivationEngine, createLockController, isCancellation, isLockChange } from '../../../src/activation/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const now = () => new Date('2026-12-16T10:00:00Z');
const ID: IdentitySource = { notebookKey: async (n) => `stable-key-${n}`, pageKey: async () => null };
const A = 'act-v2-' + 'a'.repeat(64);
const B = 'act-v2-' + 'b'.repeat(64);

async function unlocked() {
  const store = createMemoryStore();
  const lock = createLockController(store, now);
  const engine = createActivationEngine(store, lock, { aiControlNotebook: null, identity: ID }, now);
  assert.equal(await lock.pcUnlock(), 'unlocked');
  for (const k of [A, B]) assert.equal(await engine.ledger.reserve(k, 'ANSWER'), true);
  return { lock, engine };
}

/** Work that runs until its signal aborts; records the signal it was given. */
function pending() {
  const seen: AbortSignal[] = [];
  return {
    seen,
    start: (s: AbortSignal) => new Promise<string>((_resolve, reject) => { seen.push(s); s.addEventListener('abort', () => reject(s.reason), { once: true }); }),
  };
}

describe('#15 residual: a durable cancellation stops the work started for its request', () => {
  test('cancelStarted(key) aborts that request\'s started work with a cancellation reason, and no other request\'s', async () => {
    const { engine } = await unlocked();
    const a = pending(), b = pending();
    const da = await engine.dispatch(A, new AbortController().signal, a.start);
    const db = await engine.dispatch(B, new AbortController().signal, b.start);
    assert.ok(da.started && db.started);
    engine.cancelStarted(A);
    assert.equal(da.signal.aborted, true, 'the cancelled request runs on');
    assert.equal(isCancellation(da.signal.reason), true);
    assert.equal(isLockChange(da.signal.reason), false, 'a cancellation is not a lock change');
    assert.equal(db.signal.aborted, false, 'another request was stopped');
    await assert.rejects(da.result);
    engine.cancelStarted(B);
    await assert.rejects(db.result);
  });

  test('a lock change still stops every started work, whatever its key, with a lock-change reason', async () => {
    const { lock, engine } = await unlocked();
    const a = pending(), b = pending();
    const da = await engine.dispatch(A, new AbortController().signal, a.start);
    const db = await engine.dispatch(B, new AbortController().signal, b.start);
    assert.ok(da.started && db.started);
    await lock.pcLock();
    for (const d of [da, db]) {
      assert.equal(d.signal.aborted, true);
      assert.equal(isLockChange(d.signal.reason), true);
      assert.equal(isCancellation(d.signal.reason), false);
    }
    await Promise.allSettled([da.result, db.result]);
  });

  test('finished work is released: a later cancellation of the same key touches nothing', async () => {
    const { engine } = await unlocked();
    const d = await engine.dispatch(A, new AbortController().signal, async () => 'done');
    assert.ok(d.started);
    assert.equal(await d.result, 'done');
    await new Promise<void>((r) => setImmediate(r));
    engine.cancelStarted(A);
    assert.equal(d.signal.aborted, false, 'a finished operation was aborted after the fact');
    // The next dispatch for the same key is unaffected by the earlier cancellation call (the durable marker,
    // checked by the caller's own check, is what refuses later starts).
    const again = pending();
    const d2 = await engine.dispatch(A, new AbortController().signal, again.start);
    assert.ok(d2.started);
    assert.equal(d2.signal.aborted, false);
    engine.cancelStarted(A);
    await assert.rejects(d2.result);
  });

  test('the pass still stops the started work with its own reason (neither a cancellation nor a lock change), and releases it', async () => {
    const { engine } = await unlocked();
    const pass = new AbortController();
    const a = pending();
    const d = await engine.dispatch(A, pass.signal, a.start);
    assert.ok(d.started);
    const why = new Error('synthetic pass timeout');
    pass.abort(why);
    assert.equal(d.signal.aborted, true, 'the pass did not stop the started work');
    assert.equal(d.signal.reason, why);
    assert.equal(isCancellation(d.signal.reason), false);
    assert.equal(isLockChange(d.signal.reason), false);
    await assert.rejects(d.result);
  });

  test('isCancellation recognizes only the cancellation reason', () => {
    for (const x of [undefined, null, 'cancelled', new Error('cancelled'), Object.assign(new Error('x'), { name: 'RequestCancelled' }), new DOMException('aborted', 'AbortError')]) {
      assert.equal(isCancellation(x), false, String(x));
    }
  });

  test('cancelStarted of a key with no started work is a no-op', async () => {
    const { engine } = await unlocked();
    engine.cancelStarted('act-v2-' + 'c'.repeat(64));
    const a = pending();
    const d = await engine.dispatch(A, new AbortController().signal, a.start);
    assert.ok(d.started);
    assert.equal(d.signal.aborted, false);
    engine.cancelStarted(A);
    await assert.rejects(d.result);
  });
});
