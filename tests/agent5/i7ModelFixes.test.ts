// Agent 5 I7: fixes to the I6 reference models after Agent 6's S5 review (S6-D08e, S6-I04c).
// The I6 functions are kept unchanged; these tests pin the strict replacements proposed for the contract.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SimFs, LockHighWater, effectiveLock, effectiveLockStrict } from './models/storeContract.ts';
import { compose, render, storeRendered, storeRenderedVerified, sha } from './models/deliveryJournal.ts';

test('[I7 S6-D08e] an absent lock record reads locked even with no high-water marker (fresh store or total rollback)', () => {
  const hw = new LockHighWater(new SimFs(), 'lock');
  assert.deepEqual(effectiveLockStrict('absent', hw), { locked: true, reason: 'no-baseline-record' });
  assert.deepEqual(effectiveLock('absent', hw), { locked: false, reason: 'never-locked' }, 'I6 behaviour kept for reproducibility');
});

test('[I7 S6-D08e] strict rules keep every other I6 decision', () => {
  const fs = new SimFs();
  const hw = new LockHighWater(fs, 'lock');
  hw.advance(1);
  assert.deepEqual(effectiveLockStrict('absent', hw), { locked: true, reason: 'lock-record-missing' });
  assert.deepEqual(effectiveLockStrict('corrupt', hw), { locked: true, reason: 'lock-record-corrupt' });
  assert.deepEqual(effectiveLockStrict({ locked: false, epoch: 1 }, hw), { locked: false, reason: 'current' }, 'explicit unlocked baseline record unlocks');
  assert.deepEqual(effectiveLockStrict({ locked: true, epoch: 1 }, hw), { locked: true, reason: 'current' });
  hw.advance(2);
  assert.deepEqual(effectiveLockStrict({ locked: false, epoch: 1 }, hw), { locked: true, reason: 'rollback-detected' });
  assert.deepEqual(effectiveLockStrict({ locked: false, epoch: 3 }, hw), { locked: true, reason: 'ahead-of-mark' });
});

test('[I7 S6-I04c] first bytes bind only when they equal a deterministic re-render of the composition', () => {
  const ok = compose('req-v', 'canonical response v');
  assert.equal(storeRenderedVerified(ok, render(ok), render), 'bound');
  assert.equal(ok.state, 'rendered');
  assert.equal(ok.pdfSha, sha(render(ok)));
  assert.equal(storeRenderedVerified(ok, render(ok), render), 'already-bound');
  assert.throws(() => storeRenderedVerified(ok, render(ok, 'x'), render), /immutable/);
});

test('[I7 S6-I04c] substituted first bytes never become the bound document', () => {
  const r = compose('req-s', 'canonical response s');
  assert.equal(storeRenderedVerified(r, render(r, '-substituted'), render), 'not-derived');
  assert.equal(r.state, 'needs-owner');
  assert.equal(r.reason, 'pdf-not-derived');
  assert.equal(r.pdfSha, null);
  assert.equal(r.bytes, null);
  const old = compose('req-s2', 'canonical response s');
  storeRendered(old, render(old, '-substituted'));
  assert.equal(old.state, 'rendered', 'I6 behaviour kept for reproducibility: binds unverified first bytes');
});

// I8 (Agent 6 S7 info): a record of the wrong shape passed through with `locked` undefined, which a caller
// testing `if (d.locked)` reads as unlocked. The strict rule now reads any such record as corrupt (locked).
// The I6 effectiveLock is kept unchanged, as above.
test('[I8 lock shape] a lock record of the wrong shape reads as corrupt and locked, never with an undefined lock state', () => {
  const fs = new SimFs();
  const hw = new LockHighWater(fs, 'lock');
  hw.advance(1);
  hw.advance(2);
  const malformed: unknown[] = [{ epoch: 2 }, { locked: 'false', epoch: 2 }, { locked: 0, epoch: 2 }, { locked: false, epoch: '2' }, { locked: false, epoch: 2.5 }, null, []];
  for (const m of malformed) {
    assert.deepEqual(effectiveLockStrict(m as { locked: boolean; epoch: number }, hw), { locked: true, reason: 'lock-record-corrupt' }, JSON.stringify(m));
  }
  assert.deepEqual(effectiveLockStrict({ locked: false, epoch: 2 }, hw), { locked: false, reason: 'current' }, 'a well-formed current record still unlocks');
});
