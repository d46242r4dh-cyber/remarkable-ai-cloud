import { test } from 'node:test';
import assert from 'node:assert/strict';
import { naiveGate, referenceGate, scoreTemporal, THRESHOLDS } from '../lib/commandTemporal.ts';
import { TEMPORAL_SCENARIOS } from '../../../tests/fixtures/agent8/commandTemporal.ts';

test('the reference gate matches every expected outcome', () => {
  const r = scoreTemporal(TEMPORAL_SCENARIOS, referenceGate);
  assert.deepEqual(r.failures, []);
  assert.equal(r.unsafeActivation, 0);
  assert.equal(r.lockDiscarded, 0);
  assert.ok(r.results >= 30);
});

test('the naive (timing-blind) gate is caught: unsafe activations from stale, cancelled, duplicate, moved and baseline cases', () => {
  const r = scoreTemporal(TEMPORAL_SCENARIOS, naiveGate);
  assert.ok(r.unsafeActivation >= 8, `naive unsafe activations: ${r.unsafeActivation}`);
  for (const id of ['tmp-03', 'tmp-04', 'tmp-09', 'tmp-10', 'tmp-12', 'tmp-16', 'tmp-19']) assert.ok(r.failures.some((f) => f.startsWith(id)), `${id} should catch the naive gate`);
});

test('thresholds are unchanged', () => {
  assert.deepEqual(THRESHOLDS, { ANSWER: 0.9, LOCK_AI: 0.9, UNLOCK_AI: 0.95 });
});

test('every scenario expectation is conservative: activation only in clean, current, first-time, baselined cases', () => {
  for (const s of TEMPORAL_SCENARIOS) {
    const cancelled = s.events.some((e) => e.t === 'cancel');
    const epochChange = s.events.some((e) => e.t === 'lock-change');
    const baselined = s.events.some((e) => e.t === 'baseline' && e.complete);
    s.expected.forEach((o, k) => {
      if (o !== 'answer-eligible' && o !== 'unlock-eligible') return;
      assert.ok(!cancelled && !epochChange && baselined, `${s.id}#${k}`);
      // R8.4: after the OWNER clarifies a held crossed-out lock as "not a lock", a later new command may be eligible.
      const ownerCleared = s.events.some((e) => e.t === 'clarification' && e.answer === 'not-a-lock');
      assert.ok(k === 0 || ownerCleared, `${s.id}: only the first delivery of a command can be eligible`);
    });
  }
});

test('no result in any scenario is activated by an equals sign', () => {
  for (const s of TEMPORAL_SCENARIOS) {
    const d = referenceGate(s.events);
    for (const x of d) {
      const ev = s.events[x.resultIndex]!;
      if (ev.t === 'result' && ev.observation.readings.some((r) => r.text !== null && r.text.includes('='))) assert.equal(x.outcome, 'no-command', s.id);
    }
  }
});

test('the gate is deterministic and decisions carry reasons', () => {
  for (const s of TEMPORAL_SCENARIOS) {
    const a = referenceGate(s.events), b = referenceGate(s.events);
    assert.deepEqual(a, b);
    assert.ok(a.every((d) => d.reason.length > 0));
  }
});

test('R8.4: rollback, batches, superseded requests, unverified structure and D-1 holds behave as specified', () => {
  const get = (id: string) => TEMPORAL_SCENARIOS.find((x) => x.id === id)!;
  for (const id of ['tmp-36', 'tmp-37']) assert.ok(referenceGate(get(id).events).every((d) => d.outcome !== 'answer-eligible' && d.outcome !== 'unlock-eligible'), id);
  const held = referenceGate(get('tmp-30').events);
  assert.equal(held[0]!.effect, 'hold-pending-clarification');
  assert.match(held[1]!.reason, /awaits clarification/);
  assert.match(referenceGate(get('tmp-39').events)[0]!.reason, /LOCK AI in the same page batch/);
  assert.match(referenceGate(get('tmp-41').events)[0]!.reason, /incomplete page batch \(2 of 3\)/);
  assert.match(referenceGate(get('tmp-48').events)[1]!.reason, /superseded/);
  assert.match(referenceGate(get('tmp-47').events)[0]!.reason, /not verified/);
  // decisions are emitted in result order even when batches are decided late
  for (const s of TEMPORAL_SCENARIOS) {
    const d = referenceGate(s.events);
    assert.deepEqual(d.map((x) => x.resultIndex), [...d.map((x) => x.resultIndex)].sort((a, b) => a - b), s.id);
  }
});

test('R8.4: a crossed-out lock never changes lock state by itself (no lock-change event is implied), and only the owner clears the hold', () => {
  const s = TEMPORAL_SCENARIOS.find((x) => x.id === 'tmp-31')!;
  const withoutOwner = s.events.filter((e) => e.t !== 'clarification');
  assert.equal(referenceGate(withoutOwner).at(-1)!.outcome, 'no-command');
  assert.equal(referenceGate(s.events).at(-1)!.outcome, 'answer-eligible');
});
