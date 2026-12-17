// Agent 5 (I2): K-7 unlock baseline and handwritten locking, executable specification.
// Scenario S-01 (Agent 5) / S6-D01 (Agent 6) is reproduced here against the reference
// model; the same scenarios should be run against Agent 2's engine when integrated.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ActivationModel } from './models/activation.ts';
import type { Batch, Command, Page } from './models/activation.ts';

const NB = 'nb-synthetic-1';
const CONTROL = 'nb-ai-control';
const answer = (identity: string | null, confidence = 0.97): Command => ({ kind: 'ANSWER', confidence, identity });
const lockCmd = (identity: string | null): Command => ({ kind: 'LOCK_AI', confidence: 0.97, identity });
const unlockCmd = (identity: string | null): Command => ({ kind: 'UNLOCK_AI', confidence: 0.99, identity });
const page = (index: number, commands: Command[] = [], recognized = true): Page => ({ index, recognized, commands });
const batch = (pages: Page[], expectedPages = pages.length, notebook = NB): Batch => ({ notebook, expectedPages, pages });

function unlockedWithBaseline(m: ActivationModel, pages: Page[] = [page(0), page(1)]) {
  m.pcUnlock();
  assert.deepEqual(m.process(batch(pages)).notes, ['baseline-established']);
}

describe('K-7 fail-closed defaults', () => {
  test('a missing lock state means locked; nothing outside AI Control is read', () => {
    const m = new ActivationModel(CONTROL);
    const r = m.process(batch([page(0, [answer('a1')])]));
    assert.deepEqual(r.answers, []);
    assert.deepEqual(r.notes, ['locked-scope']);
  });
});

describe('K-7 unlock baseline completeness', () => {
  test('an ANSWER written while locked does not activate after unlock (complete baseline)', () => {
    const m = new ActivationModel(CONTROL);
    m.pcLock();
    m.process(batch([page(0, [answer('old')]), page(1)]));       // not even read
    unlockedWithBaseline(m, [page(0, [answer('old')]), page(1)]);
    const r = m.process(batch([page(0, [answer('old')]), page(1)]));
    assert.deepEqual(r.answers, []);
    assert.ok(r.notes.includes('pre-existing'));
  });

  test('S-01 / S6-D01: a page that failed recognition prevents the baseline; the old ANSWER never activates', () => {
    const m = new ActivationModel(CONTROL);
    m.pcLock();
    m.pcUnlock();
    // First look after unlock: page 0 (holding the old ANSWER) failed recognition.
    const first = m.process(batch([page(0, [], false), page(1)]));
    assert.deepEqual(first.notes, ['baseline-incomplete']);
    // Next look: everything recognized → baseline, still no answer.
    const second = m.process(batch([page(0, [answer('old')]), page(1)]));
    assert.deepEqual(second.answers, []);
    assert.deepEqual(second.notes, ['baseline-established']);
    const third = m.process(batch([page(0, [answer('old')]), page(1)]));
    assert.deepEqual(third.answers, []);
  });

  test('an export missing a page prevents the baseline', () => {
    const m = new ActivationModel(CONTROL);
    m.pcUnlock();
    assert.deepEqual(m.process(batch([page(1)], 2)).notes, ['baseline-incomplete']);
    assert.deepEqual(m.process(batch([page(1), page(1)], 2)).notes, ['baseline-incomplete'], 'duplicate page indexes do not count');
  });

  test('[I8 S6-D01e] page indexes outside the expected range never make a complete baseline', () => {
    const m = new ActivationModel(CONTROL);
    m.pcUnlock();
    for (const indexes of [[0, 5], [-1, 1], [0, 1.5], [2, 3]]) {
      assert.deepEqual(m.process(batch(indexes.map((i) => page(i)), 2)).notes, ['baseline-incomplete'], `indexes ${indexes.join(',')} of 2 pages`);
    }
    assert.deepEqual(m.process(batch([page(1), page(0)], 2)).notes, ['baseline-established'], 'order does not matter');
  });

  test('a new ANSWER after a complete baseline activates exactly once', () => {
    const m = new ActivationModel(CONTROL);
    unlockedWithBaseline(m);
    const r1 = m.process(batch([page(0, [answer('new')]), page(1)]));
    assert.equal(r1.answers.length, 1);
    const r2 = m.process(batch([page(0, [answer('new')]), page(1)]));
    assert.equal(r2.answers.length, 0);
  });

  test('missing identity never authorizes ANSWER', () => {
    const m = new ActivationModel(CONTROL);
    unlockedWithBaseline(m);
    const r = m.process(batch([page(0, [answer(null)]), page(1)]));
    assert.deepEqual(r.answers, []);
    assert.ok(r.notes.includes('identity-missing'));
  });
});

describe('K-7 handwritten locking', () => {
  test('a confident LOCK AI locks even without identity, and asks for user intervention', () => {
    const m = new ActivationModel(CONTROL);
    unlockedWithBaseline(m);
    const r = m.process(batch([page(0, [lockCmd(null)]), page(1)]));
    assert.equal(m.lock.locked, true);
    assert.ok(r.notes.includes('lock-unidentifiable-needs-user'));
  });

  test('LOCK AI wins over ANSWER in the same batch', () => {
    const m = new ActivationModel(CONTROL);
    unlockedWithBaseline(m);
    const r = m.process(batch([page(0, [answer('a'), lockCmd('l1')]), page(1)]));
    assert.deepEqual(r.answers, []);
    assert.equal(m.lock.locked, true);
  });

  test('a LOCK AI on the first look after unlock is applied, not consumed as baseline (cf. S6-D04)', () => {
    const m = new ActivationModel(CONTROL);
    m.pcUnlock();
    m.process(batch([page(0, [lockCmd('l-first')]), page(1)]));
    assert.equal(m.lock.locked, true);
  });

  test('an old, identified LOCK AI does not relock after a PC unlock', () => {
    const m = new ActivationModel(CONTROL);
    unlockedWithBaseline(m);
    m.process(batch([page(0, [lockCmd('l1')]), page(1)]));
    assert.equal(m.lock.locked, true);
    m.pcUnlock();
    const r = m.process(batch([page(0, [lockCmd('l1')]), page(1)]));
    assert.equal(m.lock.locked, false);
    assert.ok(r.notes.includes('lock-old'));
  });

  test('UNLOCK AI: only in AI Control, only with identity, never lifts a PC or exam lock', () => {
    const m = new ActivationModel(CONTROL);
    unlockedWithBaseline(m);
    m.process(batch([page(0, [lockCmd('l1')]), page(1)]));       // handwritten lock
    m.process(batch([page(0, [unlockCmd('u-elsewhere')])]));     // ordinary notebook: not read while locked
    assert.equal(m.lock.locked, true);
    m.process(batch([page(0, [unlockCmd(null)])], 1, CONTROL));
    assert.equal(m.lock.locked, true, 'missing identity never authorizes UNLOCK AI');
    m.process(batch([page(0, [unlockCmd('u1')])], 1, CONTROL));
    assert.equal(m.lock.locked, false);

    m.pcLock();
    m.process(batch([page(0, [unlockCmd('u2')])], 1, CONTROL));
    assert.equal(m.lock.locked, true, 'PC lock is authoritative');
    m.examLock();
    m.pcUnlock();
    assert.equal(m.lock.locked, true, 'exam lock blocks even PC unlock in the model');
  });
});

describe('K-7 epoch binding', () => {
  test('an answer reserved in one epoch is not authorized after lock and unlock', () => {
    const m = new ActivationModel(CONTROL);
    unlockedWithBaseline(m);
    const [a] = m.process(batch([page(0, [answer('n1')]), page(1)])).answers;
    assert.ok(a !== undefined && m.stillAuthorized(a.epoch));
    m.pcLock();
    m.pcUnlock();
    assert.equal(m.stillAuthorized(a!.epoch), false);
  });

  test('each unlock requires a new baseline (no carry-over across epochs)', () => {
    const m = new ActivationModel(CONTROL);
    unlockedWithBaseline(m);
    m.pcLock();
    m.pcUnlock();
    assert.deepEqual(m.process(batch([page(0, [answer('w')]), page(1)])).notes, ['baseline-established']);
  });
});
