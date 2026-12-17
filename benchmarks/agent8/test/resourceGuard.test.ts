import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSwitchPlan, effectiveFloor, enqueue, guardRun, parallelHeavyOps, QUEUE_HARD_LIMIT, RAM, recoveryAfterFailure, STABILITY, stabilityProblem, SUPERSEDED_R83, type QueueState, type Sample } from '../lib/resourceGuard.ts';

/** Evenly spaced stable observation from t=0 to t=span at `mb`. */
const obs = (span: number, mb: number, step = 5): Sample[] => Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => ({ tSec: i * step, availableMb: mb, paging: false }));
const intensive = { kind: 'intensive', label: 'raster-400dpi' } as const;

test('R8.4 thresholds: general floor 300 MB only; 30 s stability window; R8.3 1000/500 kept as superseded record', () => {
  assert.deepEqual({ ...RAM }, { OWNER_FLOOR: 300 });
  assert.equal(STABILITY.WINDOW_SEC, 30);
  assert.deepEqual({ ...SUPERSEDED_R83 }, { AGENT7_STOP: 500, AGENT7_START: 1000 });
});

test('intensive operations need a 30 s stable observation at or above 300 MB', () => {
  assert.equal(guardRun(intensive, obs(30, 400), []).started, true);
  assert.match(guardRun(intensive, obs(25, 400), []).refusal!, /25 s < 30 s/);
  assert.match(guardRun(intensive, [...obs(30, 400), { tSec: 35, availableMb: 299 }], []).refusal!, /below-owner-floor/);
  assert.match(guardRun(intensive, [{ tSec: 0, availableMb: 900 }, { tSec: 30, availableMb: 900 }], []).refusal!, /gap/);
  assert.match(guardRun(intensive, [...obs(30, 900), { tSec: 32, availableMb: 900, instability: 'ui hang' }], []).refusal!, /instability/);
  assert.match(guardRun(intensive, [], []).refusal!, /no stability observation/);
  assert.match(stabilityProblem([{ tSec: 0, availableMb: 900 }, { tSec: 0, availableMb: 900 }], 300)!, /not increasing/);
});

test('300 MB is enough to START an intensive non-model operation: 1000 MB is no longer required', () => {
  const r = guardRun(intensive, obs(30, 320), [{ tSec: 31, availableMb: 310 }]);
  assert.equal(r.started, true); assert.equal(r.reason, null); assert.equal(r.floorMb, 300);
});

test('immediate stop below 300 MB at the first such sample; later samples are ignored', () => {
  const r = guardRun(intensive, obs(30, 2000), [{ tSec: 31, availableMb: 1500 }, { tSec: 32, availableMb: 299 }, { tSec: 33, availableMb: 1800 }]);
  assert.equal(r.reason, 'below-owner-floor'); assert.equal(r.stoppedAt, 32); assert.equal(r.evaluated, 2);
  assert.equal(guardRun(intensive, obs(30, 2000), [{ tSec: 31, availableMb: 450 }]).reason, null, 'the superseded 500 MB stop no longer applies');
});

test('instability stops immediately regardless of memory; so do paging, VRAM full, thermal, owner, invalid samples', () => {
  const go = (s: Sample) => guardRun(intensive, obs(30, 4000), [s]).reason;
  assert.equal(go({ tSec: 31, availableMb: 3000, instability: 'helper not responding' }), 'instability');
  assert.equal(go({ tSec: 31, availableMb: 3000, paging: true }), 'paging');
  assert.equal(go({ tSec: 31, availableMb: 3000, vramFull: true }), 'vram-full');
  assert.equal(go({ tSec: 31, availableMb: 3000, thermalWarning: true }), 'thermal');
  assert.equal(go({ tSec: 31, availableMb: 3000, ownerStop: true }), 'owner');
  assert.equal(go({ tSec: 31, availableMb: Number.NaN }), 'invalid-sample');
});

test('model runs: refused without owner authorization or without a stated model-specific requirement; that requirement is the floor', () => {
  const m = (requirementMb: number | null, authorizationId: string | null) => ({ kind: 'model', model: 'candidate-x', requirementMb, authorizationId }) as const;
  assert.match(guardRun(m(2500, null), obs(30, 4000), []).refusal!, /authorization/);
  assert.match(guardRun(m(null, 'OWNER-AUTH-1'), obs(30, 4000), []).refusal!, /no stated model-specific requirement/);
  assert.match(guardRun(m(2500, 'OWNER-AUTH-1'), obs(30, 2000), []).refusal!, /below-model-requirement/, '300 MB general floor does not make a 2.5 GB model fit');
  const r = guardRun(m(2500, 'OWNER-AUTH-1'), obs(30, 3000), [{ tSec: 31, availableMb: 2400 }]);
  assert.equal(r.floorMb, 2500); assert.equal(r.reason, 'below-model-requirement');
  assert.equal(effectiveFloor(null), 300);
  assert.equal(effectiveFloor({ model: 'x', requirementMb: null, basis: 'unknown' }), null);
  assert.equal(effectiveFloor({ model: 'x', requirementMb: 4000, basis: 'unknown' }), null, 'an unverified number is treated as unknown');
  assert.equal(effectiveFloor({ model: 'x', requirementMb: 120, basis: 'published-estimate' }), 300);
});

test('completing a run without a stop is not evidence of fit (no "fits" output exists)', () => {
  const r = guardRun(intensive, obs(30, 1200), [{ tSec: 31, availableMb: 520 }]);
  assert.equal(r.reason, null);
  assert.equal(Object.keys(r).includes('fits'), false);
});

test('no parallel heavy operations: overlaps are reported, back-to-back is allowed', () => {
  assert.deepEqual(parallelHeavyOps([{ label: 'a', startSec: 0, endSec: 10 }, { label: 'b', startSec: 10, endSec: 20 }]), []);
  assert.deepEqual(parallelHeavyOps([{ label: 'a', startSec: 0, endSec: 10 }, { label: 'b', startSec: 9, endSec: 20 }]), ['a overlaps b']);
});

test('bounded queue: priority eviction, rejection when nothing lower, lock candidates never dropped', () => {
  let q: QueueState = { jobs: [], rejected: [], evicted: [] };
  q = enqueue(q, { id: 'bg', kind: 'background-index' }, 2);
  q = enqueue(q, { id: 'ctx', kind: 'context' }, 2);
  q = enqueue(q, { id: 'cmd', kind: 'command-candidate' }, 2);
  assert.deepEqual(q.evicted, ['bg']);
  q = enqueue(q, { id: 'ctx2', kind: 'context' }, 2);
  assert.deepEqual(q.rejected, ['ctx2']);
  q = enqueue(q, { id: 'lock1', kind: 'command-candidate', lockCandidate: true }, 2);
  q = enqueue(q, { id: 'lock2', kind: 'command-candidate', lockCandidate: true }, 2);
  assert.ok(['lock1', 'lock2'].every((id) => q.jobs.some((j) => j.id === id)));
  assert.ok(!q.rejected.includes('lock1') && !q.evicted.includes('lock1'));
});

test('sequential switching: one model at a time, with no co-residency option; residual ≤ 50 MB; ends empty', () => {
  const good = checkSwitchPlan([{ op: 'load', model: 'rec', mb: 800 }, { op: 'infer', model: 'rec' }, { op: 'unload', model: 'rec', residualMb: 20 }, { op: 'load', model: 'llm', mb: 1300 }, { op: 'infer', model: 'llm' }, { op: 'unload', model: 'llm', residualMb: 10 }]);
  assert.deepEqual(good.problems, []);
  assert.equal(good.peakResidentMb, 1320);
  assert.equal(checkSwitchPlan([{ op: 'load', model: 'rec', mb: 800 }, { op: 'load', model: 'llm', mb: 1300 }, { op: 'unload', model: 'llm', residualMb: 0 }, { op: 'unload', model: 'rec', residualMb: 0 }]).ok, false);
  assert.equal(checkSwitchPlan.length, 1, 'no co-residency approval parameter');
  assert.equal(checkSwitchPlan([{ op: 'infer', model: 'rec' }]).ok, false);
  assert.equal(checkSwitchPlan([{ op: 'load', model: 'rec', mb: 1 }, { op: 'unload', model: 'rec', residualMb: 80 }]).ok, false);
  assert.equal(checkSwitchPlan([{ op: 'load', model: 'rec', mb: 1 }]).ok, false);
});

test('no automatic retries: resource failures stop and wait for the owner; a timeout only marks the region incomplete', () => {
  for (const k of ['oom', 'helper-crash', 'instability'] as const) assert.equal(recoveryAfterFailure(k), 'stop-run-await-owner');
  assert.equal(recoveryAfterFailure('timeout'), 'stop-run-await-owner', 'a timeout is a hang: instability (Agent 6 S6-H02)');
  for (const k of ['oom', 'helper-crash', 'instability', 'timeout'] as const) assert.doesNotMatch(recoveryAfterFailure(k), /retry/);
});

test('R8.4 (Agent 6 S6-H03): a monitoring gap or a non-increasing timestamp during the run stops it', () => {
  const obs: Sample[] = Array.from({ length: 31 }, (_, i) => ({ tSec: i, availableMb: 2000, paging: false }));
  const op = { kind: 'intensive', label: 'x' } as const;
  const gap = guardRun(op, obs, [{ tSec: 31, availableMb: 2000 }, { tSec: 631, availableMb: 2000 }]);
  assert.equal(gap.reason, 'monitoring-gap');
  assert.equal(gap.evaluated, 2);
  assert.equal(guardRun(op, obs, [{ tSec: 40, availableMb: 2000 }, { tSec: 39, availableMb: 2000 }]).reason, 'monitoring-gap');
  assert.equal(guardRun(op, obs, [{ tSec: 40, availableMb: 2000 }, { tSec: 40, availableMb: 2000 }]).reason, 'monitoring-gap');
  assert.equal(guardRun(op, obs, [{ tSec: 31, availableMb: 2000 }, { tSec: 36, availableMb: 2000 }]).reason, null, 'a 5 s step is allowed (control)');
});

test('R8.5 (Agent 6 S6-H07): a stability window in which paging was never measured is not settled', () => {
  const unmeasured = obs(30, 2000).map(({ tSec, availableMb }) => ({ tSec, availableMb }));
  assert.match(guardRun(intensive, unmeasured, []).refusal!, /paging not measured/);
  assert.match(guardRun(intensive, obs(30, 2000).map((s, i) => (i === 3 ? { tSec: s.tSec, availableMb: s.availableMb } : s)), []).refusal!, /sample 3: paging not measured/);
  assert.equal(guardRun(intensive, obs(30, 2000), []).started, true, 'control: measured, not paging');
  assert.match(guardRun(intensive, obs(30, 2000).map((s, i) => (i === 3 ? { ...s, paging: true } : s)), []).refusal!, /paging/);
  assert.equal(guardRun({ kind: 'light' }, [{ tSec: 0, availableMb: 400 }], []).started, true, 'light work needs no settled window');
});

test('R8.5 (Agent 6 S6-H05): lock candidates cannot grow the queue without bound; overflow fails closed, never drops the lock', () => {
  let q: QueueState = { jobs: [], rejected: [], evicted: [] };
  for (let i = 0; i < 10_000; i++) q = enqueue(q, { id: `l${i}`, kind: 'command-candidate', lockCandidate: true }, 8);
  assert.equal(q.jobs.length, QUEUE_HARD_LIMIT);
  assert.equal(q.failClosedLock, true);
  assert.deepEqual([q.rejected, q.evicted], [[], []]);
  q = enqueue(q, { id: 'bg', kind: 'background-index' }, 8);
  assert.equal(q.failClosedLock, true, 'the fail-closed state is kept');
  assert.ok(q.rejected.includes('bg'));
  let small: QueueState = { jobs: [], rejected: [], evicted: [] };
  for (let i = 0; i < 20; i++) small = enqueue(small, { id: `l${i}`, kind: 'command-candidate', lockCandidate: true }, 8);
  assert.equal(small.jobs.length, 20, 'below the hard limit, lock candidates still exceed capacity');
  assert.equal(small.failClosedLock, undefined);
});

test('R8.5 (Agent 6 S6-H03c): the run follows its 30 s window; a stale window or a run timestamped inside it does not run', () => {
  const window = obs(30, 2000, 1);
  assert.equal(guardRun(intensive, window, [{ tSec: 31, availableMb: 2000 }, { tSec: 32, availableMb: 2000 }]).reason, null, 'control');
  assert.equal(guardRun(intensive, window, [{ tSec: 35, availableMb: 2000 }]).started, true, 'control: 5 s after the window');
  for (const first of [600, 36, 10, 30]) {
    const r = guardRun(intensive, window, [{ tSec: first, availableMb: 2000 }, { tSec: first + 1, availableMb: 2000 }]);
    assert.equal(r.started, false, `first run reading at t=${first} s`);
    assert.equal(r.reason, 'monitoring-gap');
    assert.match(r.refusal!, /does not follow the observation/);
  }
  assert.equal(guardRun({ kind: 'light' }, [{ tSec: 0, availableMb: 400 }], [{ tSec: 900, availableMb: 400 }]).started, true, 'light work has no window to follow');
});
