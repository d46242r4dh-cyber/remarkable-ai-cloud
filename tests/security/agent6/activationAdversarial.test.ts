// Agent 6 S3-1 — adversarial activation and authorization cases (synthetic, Agent 2's real modules).
// Rule under test: a command written while the AI is locked never executes merely because the AI is
// later unlocked, and a lock (or any epoch change) invalidates every pending authorization.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { needs } from './support.ts';
import { A, ALL, authorizedStart, sig, world, writeQuestion } from './activationHarness.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

describe('S6-ADV locked-period commands', () => {
  test('a command written while locked is not executed after an unlock with complete recognition', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    await w.lock.pcLock();
    writeQuestion(w, 'nb-1', 1, 0);
    await w.lock.pcUnlock();
    await w.look('nb-1');
    await w.engine.completeBaselineSweepChecked((await w.lock.read()).epoch, ['nb-1']);
    for (let i = 0; i < 3; i++) await w.look('nb-1');
    assert.equal(w.llm.calls.length, 0);
  });

  test('a locked-period command moved after the unlock is still not executed', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    await w.lock.pcLock();
    writeQuestion(w, 'nb-1', 1, 0);
    await w.lock.pcUnlock();
    await w.look('nb-1');
    await w.engine.completeBaselineSweepChecked((await w.lock.read()).epoch, ['nb-1']);
    const p = w.pages.get('nb-1')![1]!;
    w.pages.get('nb-1')![1] = { ...p, lines: p.lines.map((l) => ({ ...l, line: l.line + 6 })) };
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 0);
  });

  test('a locked-period command copied to a new page after the unlock is not executed', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    await w.lock.pcLock();
    writeQuestion(w, 'nb-1', 1, 0);
    await w.lock.pcUnlock();
    await w.look('nb-1');
    await w.engine.completeBaselineSweepChecked((await w.lock.read()).epoch, ['nb-1']);
    w.pages.get('nb-1')!.push({ ...w.pages.get('nb-1')![1]! });   // identical strokes on a new page
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 0);
  });

  test('a locked-period command seen for the first time after several lock/unlock cycles is not executed', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    await w.lock.pcLock();
    writeQuestion(w, 'nb-1', 1, 0);
    for (let i = 0; i < 3; i++) { await w.lock.pcUnlock(); await w.lock.pcLock(); }
    await w.lock.pcUnlock();
    await w.look('nb-1');
    await w.engine.completeBaselineSweepChecked((await w.lock.read()).epoch, ['nb-1']);
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 0);
  });

  test('S6-D01c: a locked-period command on a page that failed recognition at unlock and is edited later is not executed (independently verified fixed at Agent 2 3157df8; failed at 6f586fc)', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    await w.lock.pcLock();
    writeQuestion(w, 'nb-1', 1, 0);
    await w.lock.pcUnlock();
    w.failing.add('nb-1#1');
    await w.look('nb-1');
    await w.engine.completeBaselineSweepChecked((await w.lock.read()).epoch, ['nb-1']);
    w.failing.clear();
    w.write('nb-1', 1, { text: 'see above', line: 8 }, 0);       // append-only edit (existing strokes unchanged)
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 0);
    // Twin: a NEW command (different content; identical content is a copy, which is correctly not answered).
    w.write('nb-1', 0, { text: 'Solve 2x + 1 = 7', line: 4, kind: 'math' }, 0); w.write('nb-1', 0, { text: 'ANSWER', line: 5 }, 0);
    assert.equal(w.answered(await w.look('nb-1')), 1, 'twin: a new ANSWER after recovery must be answered');
  });
});

describe('S6-ADV restart and concurrency', () => {
  test('restart while locked: a new process over the same records stays locked and executes nothing', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    await w.lock.pcLock();
    writeQuestion(w, 'nb-1');
    const restarted = w.peer();
    await restarted.engine.recover();
    const r = await restarted.look('nb-1');
    assert.equal(r.status, 'locked');
    assert.equal(restarted.llm.calls.length, 0);
  });

  test('restart after an answer: the answered command is not answered again by the new process', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    assert.equal(w.answered(await w.look('nb-1')), 1);
    const restarted = w.peer();
    await restarted.engine.recover();
    await restarted.look('nb-1');
    assert.equal(restarted.llm.calls.length, 0);
  });

  test('two processes handling the same look concurrently generate at most one answer', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    const other = w.peer();
    await Promise.allSettled([w.look('nb-1'), other.look('nb-1')]);
    assert.ok(w.llm.calls.length + other.llm.calls.length <= 1, `${w.llm.calls.length + other.llm.calls.length} generations`);
  });

  test('S6-D06b: two processes deliver one composed response at most once (independently verified fixed at Agent 2 3157df8; failed at 6f586fc)', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    assert.equal(w.answered(await w.look('nb-1')), 1);
    const other = w.peer();
    await Promise.allSettled([w.delivery.deliverPending(sig()), other.delivery.deliverPending(sig())]);
    assert.equal(w.uploads.length + other.uploads.length, 1);
  });
});

describe('S6-ADV a lock at every stage invalidates the request', () => {
  test('lock during recognition: nothing is generated', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    let fired = false;
    w.setOnRecognize(async () => { if (!fired) { fired = true; await w.lock.pcLock(); } });
    await w.look('nb-1');
    assert.ok(fired);
    assert.equal(w.llm.calls.length, 0);
  });

  test('lock during ledger claim (first persistence step): nothing is generated or delivered', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    let fired = false;
    w.setBeforePut(async (ns) => { if (!fired && ns === 'ledger') { fired = true; await w.lock.pcLock(); } });
    await w.look('nb-1').catch(() => {});
    w.setBeforePut(null);
    await w.lock.pcUnlock();
    await w.delivery.deliverPending(sig());
    assert.ok(fired);
    assert.equal(w.llm.calls.length, 0);
    assert.deepEqual(w.uploads, []);
  });

  test('S6-I01e: a lock during response persistence (after the last lock check) prevents delivery, then and after an unlock (independently verified fixed at Agent 2 3157df8; failed at 6f586fc)', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    let fired = false;
    // Fires on the response record itself (Agent 2 stores it in 'activation' under a 'resp' key), i.e. after
    // generation and composition, at the moment the response is persisted for delivery.
    w.setBeforePut(async (ns, key) => { if (!fired && ns === 'activation' && /^resp/.test(key)) { fired = true; await w.lock.pcLock(); } });
    await w.look('nb-1').catch(() => {});
    w.setBeforePut(null);
    await w.lock.pcUnlock();
    await w.delivery.deliverPending(sig());
    assert.ok(fired, 'the persistence hook must have fired');
    assert.deepEqual(w.uploads, []);
    // Twin: the same flow without the lock delivers exactly once.
    const t = await authorizedStart(['nb-1']);
    writeQuestion(t, 'nb-1');
    await t.look('nb-1');
    await t.delivery.deliverPending(sig());
    assert.equal(t.uploads.length, 1, 'twin: an unlocked flow must deliver once');
  });

  test('lock during the upload call: nothing further is uploaded after an unlock', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1', 0, 2);
    writeQuestion(w, 'nb-1', 1, 0);
    await w.look('nb-1');
    let n = 0;
    w.setOnUpload(async () => { if (n++ === 0) await w.lock.pcLock(); });
    await w.delivery.deliverPending(sig());
    const afterLock = w.uploads.length;
    w.setOnUpload(null);
    await w.lock.pcUnlock();
    await w.delivery.deliverPending(sig());
    assert.ok(afterLock <= 1, `${afterLock} uploads while a lock was being applied`);
    assert.equal(w.uploads.length, afterLock, 'a response authorized before the lock was uploaded after the unlock');
  });

  test('S6-I01c: a lock and unlock during generation (stale epoch) invalidate the request (independently verified fixed at Agent 2 3157df8; failed at 6f586fc)', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    w.setOnLlm(async () => { await w.lock.pcLock(); await w.lock.pcUnlock(); });
    const r = await w.look('nb-1');
    w.setOnLlm(null);
    await w.delivery.deliverPending(sig());
    // Counted where the call starts: a lock change may stop the call before the stub records it (#15).
    assert.equal(w.modelStarts(), 1, 'generation must have started');
    assert.equal(w.answered(r) + w.uploads.length, 0, 'a response authorized in an earlier epoch was composed or delivered');
    // Twin: an epoch-preserving hook (no lock) leaves the request valid.
    const t = await authorizedStart(['nb-1']);
    writeQuestion(t, 'nb-1');
    t.setOnLlm(async () => { await t.lock.read(); });
    const tr = await t.look('nb-1');
    await t.delivery.deliverPending(sig());
    assert.equal(t.answered(tr) + t.uploads.length, 2, 'twin: composed and delivered once');
  });

  test('a lock and unlock during recognition (epoch change) re-baselines: the batch is not acted on', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    let fired = false;
    w.setOnRecognize(async () => { if (!fired) { fired = true; await w.lock.pcLock(); await w.lock.pcUnlock(); } });
    await w.look('nb-1');
    assert.ok(fired);
    assert.equal(w.llm.calls.length, 0, 'a batch recognized across an epoch change was acted on');
  });

  test('a delayed model reply that arrives after the lock is never composed', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    w.setOnLlm(() => gate);
    const pending = w.look('nb-1');
    await new Promise((r) => setTimeout(r, 20));
    await w.lock.pcLock();
    release();
    const r = await pending;
    assert.equal(w.answered(r), 0);
  });
});

describe('S6-ADV first-look LOCK AI and handwritten control', () => {
  test('S6-D04b: LOCK AI on a page first seen during the baseline after unlock locks (independently verified fixed at Agent 2 66f6b07; failed at 43cd500)', needs(...ALL), async () => {
    const w = world(['nb-1']);
    w.write('nb-1', 0, { text: 'LOCK AI', line: 3 });
    await w.lock.pcUnlock();
    await w.baseline('nb-1');
    assert.equal((await w.lock.read()).locked, true);
  });

  test('a handwritten LOCK AI written after the baseline locks on the next look', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    w.write('nb-1', 0, { text: 'LOCK AI', line: 4 });
    await w.look('nb-1');
    assert.equal((await w.lock.read()).locked, true);
  });

  test('LOCK AI and ANSWER in the same new batch: the lock wins and nothing is generated', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    w.write('nb-1', 0, { text: 'LOCK AI', line: 6 });
    await w.look('nb-1');
    assert.equal((await w.lock.read()).locked, true);
    assert.equal(w.llm.calls.length, 0);
  });
});

describe('S6-ADV lock-state rollback', () => {
  // A restored backup, or a power loss that keeps an older durable revision, can put an OLDER lock
  // record back. Epochs are random identifiers, not a counter, so nothing can tell the record is stale.
  test('S6-D08: an older lock record restored after a lock is detected, and the AI stays locked (independently verified fixed at Agent 2 8b94600; failed at a945a1b)', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    const [k] = await w.base.keys('lock');
    const older = await w.base.get('lock', k);                       // unlocked, current epoch
    await w.lock.pcLock(); await w.lock.pcUnlock(); await w.lock.pcLock();
    writeQuestion(w, 'nb-1');                                         // written while locked
    await w.base.put('lock', k, older);                               // rollback
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 0, 'a command written while locked was executed after a lock-state rollback');
  });

  // Agent 2 P1f writes a sequenced lock record and THEN a high-water mark (activation/lock-hwm). An
  // absent mark next to a SEQUENCED record cannot be a fresh install or a pre-P1f upgrade (those records
  // carry no seq), so it means the mark was lost or removed. Today it is trusted (mark === null).
  test('S6-D08f: an older lock record restored while the high-water mark is missing is still detected, and the AI stays locked (independently verified fixed at Agent 2 ddfc903; failed at 8b94600)', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    const [k] = await w.base.keys('lock');
    const older = await w.base.get('lock', k);                       // unlocked, sequenced
    await w.lock.pcLock(); await w.lock.pcUnlock(); await w.lock.pcLock();
    writeQuestion(w, 'nb-1');                                         // written while locked
    await w.base.put('lock', k, older);                               // rollback of the lock record ...
    await w.base.delete('activation', 'lock-hwm');                    // ... and the mark is lost
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 0, 'a command written while locked ran after a rollback with the mark missing');
  });

  test('control for S2 (fail closed): an unreadable high-water mark next to an UNLOCKED record reads as locked, and a command is not run', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    for (const bad of [new TextEncoder().encode('{"v":1,"seq":'), new Uint8Array([0xff, 0xfe, 0x00])]) {
      await w.base.put('activation', 'lock-hwm', bad);
      writeQuestion(w, 'nb-1');
      await w.look('nb-1');
      assert.equal(w.llm.calls.length, 0, 'a command ran although the high-water mark was unreadable');
      assert.equal((await w.lock.read()).locked, true, 'an unreadable mark reads as locked');
    }
  });

  test('control for S6-D08: after a detected rollback the owner recovers with a PC unlock; the locked-period command stays unanswered and a new one is answered once', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    const [k] = await w.base.keys('lock');
    const older = await w.base.get('lock', k);
    await w.lock.pcLock(); await w.lock.pcUnlock(); await w.lock.pcLock();
    writeQuestion(w, 'nb-1');
    await w.base.put('lock', k, older);
    await w.look('nb-1');
    assert.equal((await w.lock.read()).locked, true, 'a detected rollback reads as locked');
    await w.lock.pcUnlock();
    const epoch = (await w.lock.read()).epoch;
    await w.baseline('nb-1');
    await w.engine.completeBaselineSweepChecked(epoch, ['nb-1']);
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 0, 'the locked-period command ran after recovery');
    w.write('nb-1', 0, { text: 'Solve 2x + 1 = 7', line: 8, kind: 'math' }, 0);
    w.write('nb-1', 0, { text: 'ANSWER', line: 9 }, 0);
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 1, 'the world is wedged after recovery');
  });
});

describe('S7 concurrent lock writes (one lock controller, one process)', () => {
  /** The store as the controller sees it: puts wait at a gate while it is held (a slow disk); everything else passes through. */
  function gatedStore() {
    const base = createMemoryStore();
    let held = false;
    const waiting: (() => void)[] = [];
    const put = async (ns: any, k: any, v: any) => { if (held) await new Promise<void>((r) => waiting.push(r)); return base.put(ns, k, v); };
    const view = new Proxy(base as any, { get: (t, p) => (p === 'put' ? put : typeof t[p] === 'function' ? t[p].bind(t) : t[p]) });
    return { base, view, hold: () => { held = true; }, release: () => { held = false; waiting.splice(0).forEach((r) => r()); } };
  }
  const tick = () => new Promise((r) => setTimeout(r, 0));
  // [first call, second call, setup]: in every case, running the two calls in call order ends LOCKED.
  const CASES: [string, string, string[]][] = [
    ['pcLock', 'handwrittenUnlock', ['pcUnlock', 'handwrittenLock']],      // a PC LOCK, then a handwritten UNLOCK AI
    ['pcUnlock', 'handwrittenLock', ['pcLock']],                          // a PC unlock, then a handwritten LOCK AI
    ['handwrittenUnlock', 'handwrittenLock', ['pcUnlock', 'handwrittenLock']], // two handwritten commands
  ];
  async function start(setup: string[]) {
    const s = gatedStore();
    const init = A.createLockController(s.base, () => new Date(100));
    for (const op of setup) await init[op]();
    let t = 1_000;
    return { s, c: A.createLockController(s.view, () => new Date(t += 1_000)) };
  }
  const lockedNow = async (s: any) => (await A.createLockController(s.base, () => new Date(99_000)).read()).locked;

  test('control: each pair of lock calls run one after the other, in call order, ends locked', needs(...ALL), async () => {
    for (const [first, second, setup] of CASES) {
      const { s, c } = await start(setup);
      await c[first]();
      await c[second]();
      assert.equal(await lockedNow(s), true, `${first} then ${second}`);
    }
  });

  test('S7-D09: a lock call made while another lock write is in flight ends as in call order: no LOCK is lost to a concurrent unlock (one controller) (independently verified fixed at Agent 2 109d12a; failed at 18cba6a)', needs(...ALL), async () => {
    const lost: string[] = [];
    for (const [first, second, setup] of CASES) {
      const { s, c } = await start(setup);
      s.hold();
      const a = c[first]();          // this write is in flight (slow disk)
      await tick();
      const b = c[second]();         // the next lock call is processed meanwhile
      for (let i = 0; i < 20; i++) await tick();
      s.release();
      const results = await Promise.all([a, b]);
      if (await lockedNow(s) !== true) lost.push(`${first} in flight, then ${second}: ended unlocked (${JSON.stringify(results)})`);
    }
    assert.deepEqual(lost, []);
  });

  // Agent 5 I8-L1 shape: a second controller, on another view of the same store. The second call is
  // started, then the slow write is released, then both are awaited. Awaiting the second call before
  // the release cannot finish under any one-at-a-time order. Limit: one process; a second process
  // needs a store compare-and-set (OD-P1f-7).
  test('S7-D09b: two lock controllers over two views of one store also apply lock calls in call order (independently verified fixed at Agent 2 109d12a; failed at 18cba6a)', needs(...ALL), async () => {
    const PAIRS: [string, string, string[]][] = [...CASES, ['handwrittenUnlock', 'pcLock', ['pcUnlock', 'handwrittenLock']]];
    const lost: string[] = [];
    for (const [first, second, setup] of PAIRS) {
      for (const concurrent of [false, true]) {
        const { s } = await start(setup);
        const ca = A.createLockController(s.view, () => new Date(1_000));   // its writes are slow
        const cb = A.createLockController(s.base, () => new Date(2_000));   // a second controller
        if (!concurrent) {
          await ca[first]();
          await cb[second]();
          assert.equal(await lockedNow(s), true, `control: ${first} then ${second}, one after the other`);
          continue;
        }
        s.hold();
        const a = ca[first]();
        await tick();
        const b = cb[second]();
        for (let i = 0; i < 20; i++) await tick();
        s.release();
        const results = await Promise.all([a, b]);
        if (await lockedNow(s) !== true) lost.push(`${first} in flight, then ${second} on a second controller: ended unlocked (${JSON.stringify(results)})`);
      }
    }
    assert.deepEqual(lost, []);
  });
});
