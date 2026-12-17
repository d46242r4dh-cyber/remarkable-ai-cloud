// Agent 5 (I2): K-1 versioned private storage, executable specification (reference model).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CrashError, MAX_VALUE_BYTES, SimFs, VersionedStoreModel, isWindowsSafeKey } from './models/versionedStore.ts';

const b = (s: string) => new TextEncoder().encode(s);
const s = (u: Uint8Array) => new TextDecoder().decode(u);

describe('K-1 versioned store: publication and compare-and-swap', () => {
  test('create, update and read return the highest valid revision', () => {
    const st = new VersionedStoreModel(new SimFs(), 'w1');
    assert.equal(st.compareAndSet('lock-state', 0, b('locked')), true);
    assert.equal(st.compareAndSet('lock-state', 1, b('unlocked')), true);
    const r = st.read('lock-state');
    assert.equal(r.status, 'ok');
    assert.equal(r.status === 'ok' && s(r.value), 'unlocked');
    assert.equal(r.status === 'ok' && r.revision, 2);
  });

  test('a stale expected revision is rejected (conflict detection)', () => {
    const st = new VersionedStoreModel(new SimFs(), 'w1');
    st.compareAndSet('k', 0, b('a'));
    assert.equal(st.compareAndSet('k', 0, b('b')), false);
    assert.equal(st.compareAndSet('k', 5, b('b')), false);
    const r = st.read('k');
    assert.equal(r.status === 'ok' && s(r.value), 'a');
  });

  test('simultaneous writers racing for the same revision: exactly one wins', () => {
    const fs = new SimFs();
    const a = new VersionedStoreModel(fs, 'A');
    const c = new VersionedStoreModel(fs, 'B');
    let inner: boolean | undefined;
    // B passes its revision check, then A publishes revision 1 before B publishes.
    const outer = c.compareAndSet('ledger-x', 0, b('B'), { beforePublish: () => { inner = a.compareAndSet('ledger-x', 0, b('A')); } });
    assert.equal(inner, true);
    assert.equal(outer, false, 'the loser must observe the conflict, not overwrite');
    const r = a.read('ledger-x');
    assert.equal(r.status === 'ok' && s(r.value), 'A');
    assert.deepEqual(a.leftovers(), [], 'both writers removed their own temps');
  });

  test('records above the size bound are refused', () => {
    const st = new VersionedStoreModel(new SimFs(), 'w1');
    assert.throws(() => st.compareAndSet('k', 0, new Uint8Array(MAX_VALUE_BYTES + 1)), (e: Error & { code?: string }) => e.code === 'LIMIT');
  });

  test('invalid keys are refused (no path components)', () => {
    const st = new VersionedStoreModel(new SimFs(), 'w1');
    for (const k of ['', '../x', 'a/b', 'a\\b', 'x'.repeat(129)]) assert.throws(() => st.read(k));
  });
  test('I5 (S6-C05): Windows-unsafe keys are refused: dots, case variants, trailing dots, reserved device names', () => {
    const st = new VersionedStoreModel(new SimFs(), 'w1');
    const unsafe = ['.', '..', '...', 'a.', 'a..', 'aux.txt', 'Ledger', 'LEDGER', 'con', 'nul', 'prn', 'aux', 'com1', 'lpt9', '-x', '_x', 'a b', 'a:b'];
    for (const k of unsafe) {
      assert.equal(isWindowsSafeKey(k), false, k);
      assert.throws(() => st.read(k), k);
      assert.throws(() => st.compareAndSet(k, 0, b('v')), k);
    }
    for (const k of ['ledger', 'act-v2-0123abcd', 'rsp_0123abcd', 'console', 'com10', 'x'.repeat(128)]) assert.equal(isWindowsSafeKey(k), true, k);
  });
  test('I5: the default retention is the current revision plus 3 previous revisions', () => {
    const fs = new SimFs();
    const st = new VersionedStoreModel(fs, 'w1');
    for (let i = 0; i < 10; i++) st.compareAndSet('k', i, b(`v${i + 1}`));
    assert.equal(fs.list('v/k/').length, 4);
  });
});

describe('K-1 versioned store: crash recovery', () => {
  test('crash after the temp write: nothing published, previous value intact, leftover reported', () => {
    const st = new VersionedStoreModel(new SimFs(), 'w1');
    st.compareAndSet('k', 0, b('v1'));
    assert.throws(() => st.compareAndSet('k', 1, b('v2'), { fault: 'crash-after-temp-write' }), CrashError);
    const r = st.read('k');
    assert.equal(r.status === 'ok' && s(r.value), 'v1');
    assert.equal(st.leftovers().length, 1);
    assert.equal(st.compareAndSet('k', 1, b('v2')), true, 'a later writer can proceed');
  });

  test('crash mid temp write: a truncated temp is never trusted', () => {
    const st = new VersionedStoreModel(new SimFs(), 'w1');
    assert.throws(() => st.compareAndSet('k', 0, b('v1'), { fault: 'crash-mid-temp-write' }), CrashError);
    assert.equal(st.read('k').status, 'absent');
  });

  test('partially published (torn) revision is CORRUPT; no silent fallback to the older revision', () => {
    const st = new VersionedStoreModel(new SimFs(), 'w1');
    st.compareAndSet('lock-state', 0, b('locked'));
    assert.throws(() => st.compareAndSet('lock-state', 1, b('unlocked'), { fault: 'torn-publish' }), CrashError);
    assert.deepEqual(st.read('lock-state'), { status: 'corrupt', revision: 2 });
    assert.throws(() => st.compareAndSet('lock-state', 2, b('x')), (e: Error & { code?: string }) => e.code === 'CORRUPT');
  });

  test('a bit flip in a published revision is detected', () => {
    const fs = new SimFs();
    const st = new VersionedStoreModel(fs, 'w1');
    st.compareAndSet('k', 0, b('hello'));
    const raw = fs.read('v/k/1')!;
    raw[raw.length - 1] ^= 1;
    fs.files.set('v/k/1', raw);
    assert.equal(st.read('k').status, 'corrupt');
  });

  test('a revision spliced from another key is rejected', () => {
    const fs = new SimFs();
    const st = new VersionedStoreModel(fs, 'w1');
    st.compareAndSet('a', 0, b('A'));
    fs.files.set('v/b/1', fs.read('v/a/1')!);
    assert.equal(st.read('b').status, 'corrupt');
  });
});

describe('K-1/K-2 retention and deletion', () => {
  test('retention keeps a bounded number of revisions', () => {
    const fs = new SimFs();
    const st = new VersionedStoreModel(fs, 'w1', 3);
    for (let i = 0; i < 10; i++) st.compareAndSet('k', i, b(`v${i + 1}`));
    assert.deepEqual(fs.list('v/k/'), ['v/k/10', 'v/k/8', 'v/k/9']);
  });

  test('deleted data does not reappear through older revisions', () => {
    const fs = new SimFs();
    const st = new VersionedStoreModel(fs, 'w1');
    st.compareAndSet('memory-scope', 0, b('topic: quadratics'));
    st.compareAndSet('memory-scope', 1, b('topic: quadratics, vectors'));
    assert.equal(st.delete('memory-scope', 2), true);
    assert.equal(st.read('memory-scope').status, 'deleted');
    assert.deepEqual(fs.list('v/memory-scope/'), ['v/memory-scope/3'], 'only the tombstone remains');
    for (const raw of fs.files.values()) assert.ok(!new TextDecoder().decode(raw).includes('quadratics'));
  });

  test('deletion is a compare-and-swap too (no lost concurrent update)', () => {
    const st = new VersionedStoreModel(new SimFs(), 'w1');
    st.compareAndSet('k', 0, b('a'));
    st.compareAndSet('k', 1, b('b'));
    assert.equal(st.delete('k', 1), false);
    assert.equal(st.read('k').status, 'ok');
  });
});
