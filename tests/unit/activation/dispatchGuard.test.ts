// #15 (Codex 2 audit §1, release blocker): the final authorization check and the START of external work
// (a model, solver or study call, an upload, a reconciliation) are one step with respect to lock changes.
//   - LockController.guard runs a check-and-start inside the process-wide lock order, with the lock as read
//     there: no lock change of this process commits until it returns. It is never held while work runs.
//   - LockController.track hands work a signal that every lock change aborts BEFORE it writes, so work
//     already running is cancelled before a lock, exam lock or suspension commits.
//   - ActivationEngine.dispatch combines both with the request's epoch and the caller's own check (a durable
//     cancellation); ActivationEngine.exclusive puts a cancellation in the same order.
// Synthetic keys only; in-memory store.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { IdentitySource } from '../../../src/activation/index.ts';
import { claimOwnerActionIssuer, createActivationEngine, createLockController, isLockChange } from '../../../src/activation/index.ts';
import type { PrivateStore } from '../../../src/contracts/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

let clock = new Date('2026-12-16T10:00:00Z');
const now = () => clock;
const owner = claimOwnerActionIssuer(now);
const ID: IdentitySource = { notebookKey: async (n) => `stable-key-${n}`, pageKey: async () => null };
const KEY = 'act-v2-' + 'e'.repeat(64);
const HOUR = 3_600_000;
const flush = () => new Promise<void>((r) => setImmediate(r));

/** A store that records the order of lock writes, and can run a hook after a put. */
function recording() {
  const base = createMemoryStore();
  const events: string[] = [];
  let afterPut: ((ns: string, key: string) => void | Promise<void>) | null = null;
  const store: PrivateStore = {
    get: (ns, k) => base.get(ns, k), keys: (ns) => base.keys(ns), delete: (ns, k) => base.delete(ns, k),
    putIfAbsent: (ns, k, v) => base.putIfAbsent(ns, k, v),
    async put(ns, k, v) {
      await base.put(ns, k, v);
      if (ns === 'lock') events.push(`lock-written:${JSON.parse(new TextDecoder().decode(v)).locked ? 'locked' : 'unlocked'}`);
      await afterPut?.(ns, k);
    },
  };
  return { store, events, setAfterPut: (h: typeof afterPut) => { afterPut = h; } };
}

async function unlocked() {
  const r = recording();
  const lock = createLockController(r.store, now);
  const engine = createActivationEngine(r.store, lock, { aiControlNotebook: null, identity: ID }, now);
  assert.equal(await lock.pcUnlock(), 'unlocked');
  assert.equal(await engine.ledger.reserve(KEY, 'ANSWER'), true);
  r.events.length = 0;
  return { ...r, lock, engine };
}

describe('#15: LockController.guard and track', () => {
  test('guard runs with the lock as read inside the order; a lock change requested meanwhile commits only after it returns', async () => {
    const { lock, events } = await unlocked();
    let changing: Promise<void> | null = null;
    const seen = await lock.guard(async (l) => {
      changing = lock.pcExamLock(new Date(clock.getTime() + HOUR));
      await flush(); await flush();
      events.push('started');
      return l;
    });
    assert.equal(seen.locked, false);
    await changing;
    assert.deepEqual(events, ['started', 'lock-written:locked']);
    assert.deepEqual(await lock.read(), { locked: true, source: 'exam', examActive: true });
    // The guard sees a committed lock.
    assert.deepEqual(await lock.guard((l) => l), { locked: true, source: 'exam', examActive: true });
  });

  test('every lock change that writes aborts tracked work BEFORE the record is written, with a lock-change reason', async () => {
    const lift = () => owner.issue('lift-suspension');
    const changes: [string, (l: ReturnType<typeof createLockController>) => Promise<unknown>][] = [
      ['pcLock', (l) => l.pcLock()],
      ['pcExamLock', (l) => l.pcExamLock(new Date(clock.getTime() + HOUR))],
      ['handwrittenLock', (l) => l.handwrittenLock()],
      ['suspend', (l) => l.suspend()],
    ];
    for (const [name, change] of changes) {
      const { lock, store, setAfterPut } = await unlocked();
      const t = lock.track(new AbortController().signal);
      let abortedAtWrite: boolean | null = null;
      setAfterPut((ns) => { if (ns === 'lock' && abortedAtWrite === null) abortedAtWrite = t.signal.aborted; });
      await change(lock);
      assert.equal(abortedAtWrite, true, `${name}: the lock was written while tracked work could still start`);
      assert.equal(isLockChange(t.signal.reason), true, name);
      t.done();
      void store;
    }
    // A transition that starts a new epoch also cancels work of the old one.
    for (const [name, change] of [['pcUnlock', (l: ReturnType<typeof createLockController>) => l.pcUnlock()], ['pcLiftSuspension', (l: ReturnType<typeof createLockController>) => l.pcLiftSuspension(lift())]] as const) {
      const { lock } = await unlocked();
      if (name === 'pcUnlock') await lock.pcLock(); else await lock.suspend();
      const t = lock.track(new AbortController().signal);
      await change(lock);
      assert.equal(t.signal.aborted, true, name);
      t.done();
    }
  });

  test('a lock request that writes nothing cancels nothing (already unlocked; already locked)', async () => {
    const { lock } = await unlocked();
    const t = lock.track(new AbortController().signal);
    assert.equal(await lock.pcUnlock(), 'already-unlocked');
    assert.equal(t.signal.aborted, false);
    t.done();
    await lock.pcLock();
    const t2 = lock.track(new AbortController().signal);
    await lock.handwrittenLock(); // already locked: nothing written
    assert.equal(t2.signal.aborted, false);
    t2.done();
  });

  test('tracked work also stops with its own signal; done() releases it, and a later lock no longer touches it', async () => {
    const { lock } = await unlocked();
    const pass = new AbortController();
    const t = lock.track(pass.signal);
    pass.abort(new Error('synthetic cancel'));
    assert.equal(t.signal.aborted, true);
    assert.equal(isLockChange(t.signal.reason), false);
    t.done();
    const u = lock.track(new AbortController().signal);
    u.done();
    await lock.pcLock();
    assert.equal(u.signal.aborted, false, 'released work was aborted');
    const already = new AbortController();
    already.abort(new Error('before'));
    assert.equal(lock.track(already.signal).signal.aborted, true);
  });

  test('isLockChange recognizes only the lock-change reason', () => {
    for (const v of [null, undefined, 'LockChanged', new Error('x'), Object.assign(new Error('x'), { name: 'LockChanged' }), {}]) assert.equal(isLockChange(v), false);
  });
});

describe('#15: ActivationEngine.dispatch', () => {
  const work = () => {
    const starts: AbortSignal[] = [];
    return { starts, start: async (s: AbortSignal) => { starts.push(s); return 'done'; } };
  };

  test('positive control: an authorized request starts its work exactly once and gets its result', async () => {
    const { engine } = await unlocked();
    const w = work();
    const d = await engine.dispatch(KEY, new AbortController().signal, w.start);
    assert.equal(d.started, true);
    assert.equal(d.started && (await d.result), 'done');
    assert.equal(w.starts.length, 1);
  });

  test('nothing starts for a cancelled pass, a durable cancellation, a lock, an exam lock, a suspension, a new epoch or an unknown request', async () => {
    const cases: [string, (x: Awaited<ReturnType<typeof unlocked>>) => Promise<unknown>, string, string?][] = [
      ['pass cancelled', async () => undefined, 'cancelled', 'abort'],
      ['durably cancelled', async () => undefined, 'cancelled', 'still'],
      ['PC lock', (x) => x.lock.pcLock(), 'locked'],
      ['exam lock', (x) => x.lock.pcExamLock(new Date(clock.getTime() + HOUR)), 'locked'],
      ['suspension (D5)', (x) => x.lock.suspend(), 'locked'],
      ['handwritten lock', (x) => x.lock.handwrittenLock(), 'locked'],
      ['lock and unlock (new epoch)', async (x) => { await x.lock.pcLock(); clock = new Date(clock.getTime() + 1_000); await x.lock.pcUnlock(); }, 'stale-epoch'],
    ];
    for (const [name, setup, reason, how] of cases) {
      const x = await unlocked();
      await setup(x);
      const pass = new AbortController();
      if (how === 'abort') pass.abort(new Error('synthetic cancel'));
      const w = work();
      const d = await x.engine.dispatch(KEY, pass.signal, w.start, how === 'still' ? async () => false : undefined);
      assert.deepEqual(d, { started: false, reason }, name);
      assert.equal(w.starts.length, 0, name);
    }
    const x = await unlocked();
    const w = work();
    assert.deepEqual(await x.engine.dispatch('act-v2-' + 'f'.repeat(64), new AbortController().signal, w.start), { started: false, reason: 'stale-epoch' });
    assert.equal(w.starts.length, 0);
  });

  test('atomic: a lock requested during the final check commits only after the start, then cancels the started work', async () => {
    const x = await unlocked();
    let changing: Promise<void> | null = null;
    const starts: AbortSignal[] = [];
    // Work that keeps running until its signal fires (a model call, an upload in flight).
    const running = (s: AbortSignal) => new Promise<string>((_resolve, reject) => { starts.push(s); x.events.push('started'); s.addEventListener('abort', () => reject(s.reason), { once: true }); });
    const d = await x.engine.dispatch(KEY, new AbortController().signal, running, async () => {
      changing = x.lock.pcExamLock(new Date(clock.getTime() + HOUR));
      await flush(); await flush();
      return true;
    });
    assert.equal(d.started, true);
    await changing;
    assert.deepEqual(x.events, ['started', 'lock-written:locked'], 'the lock committed between the check and the start');
    assert.equal(starts.length, 1);
    assert.equal(starts[0]!.aborted, true, 'work running when the lock committed was not cancelled');
    assert.equal(isLockChange(starts[0]!.reason), true);
    await assert.rejects(d.started ? d.result : Promise.resolve(), (e) => isLockChange(e));
    assert.equal(d.started && isLockChange(d.signal.reason), true, 'the caller sees why its work stopped');
  });

  test('a throwing start is a started, rejected operation (never a refusal); a throwing check refuses', async () => {
    const x = await unlocked();
    const d = await x.engine.dispatch(KEY, new AbortController().signal, () => { throw new Error('synthetic transport bug'); });
    assert.equal(d.started, true);
    await assert.rejects(d.started ? d.result : Promise.resolve(), /synthetic transport bug/);
    const w = work();
    assert.deepEqual(await x.engine.dispatch(KEY, new AbortController().signal, w.start, async () => { throw new Error('synthetic store fault'); }), { started: false, reason: 'cancelled' });
    assert.equal(w.starts.length, 0);
  });

  test('studyLock (Codex 2 §2): the study policy gets the state read now, unlocked only while the request is authorized', async () => {
    const x = await unlocked();
    assert.deepEqual(await x.engine.studyLock(KEY), { locked: false, examActive: false });
    assert.deepEqual(await x.engine.studyLock('act-v2-' + 'f'.repeat(64)), { locked: true, examActive: false }, 'unknown request');
    await x.lock.pcExamLock(new Date(clock.getTime() + HOUR));
    assert.deepEqual(await x.engine.studyLock(KEY), { locked: true, examActive: true });
    const y = await unlocked();
    await y.lock.pcLock(); clock = new Date(clock.getTime() + 1_000); await y.lock.pcUnlock();
    assert.deepEqual(await y.engine.studyLock(KEY), { locked: true, examActive: false }, 'earlier epoch');
  });

  test('a lock controller without the guard (a partial fake) refuses every dispatch: nothing starts unordered', async () => {
    const x = await unlocked();
    const partial = { ...x.lock, guard: undefined, track: undefined } as unknown as ReturnType<typeof createLockController>;
    const engine = createActivationEngine(x.store, partial, { aiControlNotebook: null, identity: ID }, now);
    const w = work();
    assert.deepEqual(await engine.dispatch(KEY, new AbortController().signal, w.start), { started: false, reason: 'locked' });
    assert.equal(w.starts.length, 0);
  });

  test('exclusive: a cancellation written there never lands between a dispatch check and its start', async () => {
    const x = await unlocked();
    let cancelled = false;
    let cancelling: Promise<void> | null = null;
    const w = work();
    const d = await x.engine.dispatch(KEY, new AbortController().signal, async (s) => { x.events.push(`started:${cancelled}`); return w.start(s); }, async () => {
      cancelling = x.engine.exclusive(async () => { cancelled = true; x.events.push('cancel-written'); });
      await flush(); await flush();
      return !cancelled;
    });
    assert.equal(d.started, true);
    await cancelling;
    assert.deepEqual(x.events, ['started:false', 'cancel-written']);
  });
});
