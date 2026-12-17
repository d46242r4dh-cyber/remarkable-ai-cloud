// Agent 5 (I7) power-loss tests over EVERY post-crash outcome (tests/agent5/models/durableFs.ts).
// The faulty protocol variants are negative controls: they must violate the property, which shows that
// the enumeration can detect a lost acknowledged write or a torn record.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DurableFs, publish, readKey, lockDecision, unlockNewEpoch, lockInEpoch, type Protocol } from './models/durableFs.ts';

function scenario(protocol: Protocol, stopAfter: number) {
  const fs = new DurableFs();
  assert.equal(publish(fs, 'deck', 1, 'first'), true);            // revision 1 acknowledged durably
  const acked = publish(fs, 'deck', 2, 'second', protocol, stopAfter);
  return { acked, outcomes: fs.powerLossOutcomes() };
}

test('[I7 durability] durable protocol: at every interruption point and every power-loss outcome the key reads rev 1 or rev 2, never corrupt', () => {
  let checked = 0;
  for (let stop = 0; stop <= 4; stop++) {
    const { acked, outcomes } = scenario('durable', stop);
    assert.ok(outcomes.length >= 1);
    for (const fs of outcomes) {
      const r = readKey(fs, 'deck');
      checked++;
      assert.equal(r.status, 'ok', `stop=${stop}`);
      if (r.status !== 'ok') continue;
      assert.ok((r.rev === 1 && r.body === 'first') || (r.rev === 2 && r.body === 'second'), `stop=${stop} rev=${r.rev}`);
      if (acked) assert.equal(r.rev, 2, 'an acknowledged write is never lost');
    }
  }
  assert.ok(checked > 10, `outcomes enumerated: ${checked}`);
});

test('[I7 durability] negative control: without fsync of the content, an acknowledged write can read CORRUPT after power loss', () => {
  const { acked, outcomes } = scenario('no-file-sync', 4);
  assert.equal(acked, true);
  const states = outcomes.map((fs) => readKey(fs, 'deck').status);
  assert.ok(states.includes('corrupt'), 'the model detects the torn record');
  // even then the reader never serves wrong content as valid
  for (const fs of outcomes) { const r = readKey(fs, 'deck'); if (r.status === 'ok') assert.ok(['first', 'second'].includes(r.body)); }
});

test('[I7 durability] negative control: without the directory fsync, an acknowledged write can be lost', () => {
  const { acked, outcomes } = scenario('no-dir-sync', 4);
  assert.equal(acked, true);
  assert.ok(outcomes.some((fs) => { const r = readKey(fs, 'deck'); return r.status === 'ok' && r.rev === 1; }), 'the model detects the lost acknowledgement');
});

test('[I7 durability] leftover temporary files after a crash are never read as data', () => {
  const fs = new DurableFs();
  publish(fs, 'deck', 1, 'first');
  publish(fs, 'deck', 2, 'second', 'durable', 2);                // temp written and synced, never linked
  for (const out of fs.powerLossOutcomes()) {
    const r = readKey(out, 'deck');
    assert.ok(r.status === 'ok' && r.rev === 1, 'the unpublished temp is ignored');
  }
});

test('[I7 lock durability] after an acknowledged LOCK, no interruption of the next unlock and no power loss reads unlocked in the old epoch', () => {
  for (const order of ['mark-first', 'record-first'] as const) {
    for (let stop = 0; stop <= 2; stop++) {
      const fs = new DurableFs();
      unlockNewEpoch(fs, 1, 1);                                    // epoch 1, unlocked
      lockInEpoch(fs, 2, 1);                                       // acknowledged lock
      unlockNewEpoch(fs, 3, 2, order, stop);                       // interrupted unlock into epoch 2
      for (const out of fs.powerLossOutcomes()) {
        const d = lockDecision(out);
        if (!d.locked) {
          const r = readKey(out, 'lock');
          assert.ok(r.status === 'ok' && JSON.parse(r.body).epoch === 2, `${order} stop=${stop}: unlocked only in the NEW epoch (${d.reason})`);
        }
      }
    }
  }
});

test('[I7 lock durability] positive control: a completed unlock reads unlocked in the new epoch after any power loss', () => {
  const fs = new DurableFs();
  unlockNewEpoch(fs, 1, 1);
  lockInEpoch(fs, 2, 1);
  unlockNewEpoch(fs, 3, 2);
  for (const out of fs.powerLossOutcomes()) assert.deepEqual(lockDecision(out), { locked: false, reason: 'current' });
});

test('[I7 lock durability] negative control: a lock written without the directory fsync can be lost, and the AI reads unlocked', () => {
  const fs = new DurableFs();
  unlockNewEpoch(fs, 1, 1);
  publish(fs, 'lock', 2, JSON.stringify({ locked: true, epoch: 1 }), 'no-dir-sync');
  assert.ok(fs.powerLossOutcomes().some((out) => !lockDecision(out).locked), 'the high-water mark alone cannot protect an undurable lock write');
});

test('[I7 lock durability] interrupted unlock fails closed with an explanatory reason (mark-first: rollback; record-first: ahead)', () => {
  const reasons = new Set<string>();
  for (const order of ['mark-first', 'record-first'] as const) {
    const fs = new DurableFs();
    unlockNewEpoch(fs, 1, 1);
    lockInEpoch(fs, 2, 1);
    unlockNewEpoch(fs, 3, 2, order, 1);                            // only the first step completed
    for (const out of fs.powerLossOutcomes()) { const d = lockDecision(out); assert.equal(d.locked, true); reasons.add(`${order}:${d.reason}`); }
  }
  assert.ok(reasons.has('mark-first:rollback'));
  assert.ok(reasons.has('record-first:ahead'));
});

test('[I7 durability] a removal is durable only after the directory fsync: an unsynced deletion can resurrect data', () => {
  const fs = new DurableFs();
  publish(fs, 'memo', 1, 'deleted-content');
  fs.remove('v/memo/1');
  assert.ok(fs.powerLossOutcomes().some((out) => readKey(out, 'memo').status === 'ok'), 'negative control: the old record comes back');
  fs.fsyncDir('v/memo/');
  for (const out of fs.powerLossOutcomes()) assert.equal(readKey(out, 'memo').status, 'absent', 'after the directory fsync the deletion holds');
});

test('[I7 lock durability] S6-D08e: an empty store reads locked until an explicit unlocked baseline is durably written', () => {
  const fs = new DurableFs();
  assert.deepEqual(lockDecision(fs), { locked: true, reason: 'no-baseline-record' });
  for (const out of fs.powerLossOutcomes()) assert.equal(lockDecision(out).locked, true);
  unlockNewEpoch(fs, 1, 1);
  assert.deepEqual(lockDecision(fs), { locked: false, reason: 'current' });
});

test('[I7 lock durability] a torn (corrupt) lock record reads locked, never unlocked', () => {
  const fs = new DurableFs();
  unlockNewEpoch(fs, 1, 1);
  publish(fs, 'lock', 2, JSON.stringify({ locked: false, epoch: 1 }), 'no-file-sync');
  const corrupt = fs.powerLossOutcomes().filter((out) => readKey(out, 'lock').status === 'corrupt');
  assert.ok(corrupt.length > 0, 'the unsynced write produces torn states');
  for (const out of corrupt) assert.deepEqual(lockDecision(out), { locked: true, reason: 'corrupt' });
});

// I8 (Agent 6 S7 info): a durably written lock body of the wrong shape must read as corrupt (locked),
// never as `locked: undefined` or a crash.
test('[I8 lock shape] a lock body of the wrong shape reads as corrupt and locked', () => {
  for (const body of ['{"epoch":1}', '{"locked":"false","epoch":1}', '{"locked":false,"epoch":"1"}', 'null', 'not json']) {
    const fs = new DurableFs();
    unlockNewEpoch(fs, 1, 1);
    publish(fs, 'lock', 2, body);
    assert.deepEqual(lockDecision(fs), { locked: true, reason: 'corrupt' }, body);
  }
  const ok = new DurableFs();
  unlockNewEpoch(ok, 1, 1);
  assert.deepEqual(lockDecision(ok), { locked: false, reason: 'current' }, 'a well-formed current record still unlocks');
});
