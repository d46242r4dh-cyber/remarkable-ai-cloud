import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auditLeakage, evidenceBanner, EvidenceError, falseAcceptReject, perModelCalibration, splitByWriter, sufficiency, writerSide, type EvalItem } from '../lib/evaluation.ts';
import { splitOf } from '../lib/calibrationPlus.ts';
import { simulatedWriterItems } from '../lib/synthetic.ts';

const items: EvalItem[] = simulatedWriterItems();

test('writer split is deterministic, salt-dependent and roughly balanced', () => {
  const writers = [...new Set(items.map((x) => x.writer))];
  assert.equal(writers.length, 12);
  const a = writers.map((w) => writerSide(w, 's1')), b = writers.map((w) => writerSide(w, 's1'));
  assert.deepEqual(a, b);
  const ev = a.filter((x) => x === 'evaluation').length;
  assert.ok(ev >= 3 && ev <= 9, `${ev} of 12 writers in evaluation`);
  assert.notDeepEqual(a, writers.map((w) => writerSide(w, 'another-salt')));
});

test('a PAGE-level split leaks writers (the R8.2 method alone is not enough)', () => {
  const t = items.filter((x) => splitOf(x.page, 's1') === 'selection'), e = items.filter((x) => splitOf(x.page, 's1') === 'evaluation');
  const audit = auditLeakage(t, e);
  assert.ok(audit.sharedWriters.length > 0, 'page split shares writers');
  assert.equal(audit.ok, false);
});

test('the writer split plus quarantine passes the leakage audit; copied content is quarantined, not moved', () => {
  for (const salt of ['s1', 's2', 's3', 's4', 's5']) {
    const s = splitByWriter(items, salt);
    assert.equal(auditLeakage(s.tuning, s.evaluation).ok, true, salt);
    assert.equal(s.tuning.length + s.evaluation.length + s.quarantined, items.length);
  }
  const quarantinedSomewhere = ['s1', 's2', 's3', 's4', 's5'].some((salt) => splitByWriter(items, salt).quarantined > 0);
  assert.ok(quarantinedSomewhere, 'copied pages must trigger quarantine for at least one salt');
});

test('audit detects each kind of leak', () => {
  const x = items[0]!;
  assert.deepEqual(auditLeakage([x], [{ ...x, page: 'other', content: 'other' }]).sharedWriters, [x.writer]);
  assert.deepEqual(auditLeakage([x], [{ ...x, writer: 'w', content: 'c' }]).sharedPages, [x.page]);
  assert.deepEqual(auditLeakage([x], [{ ...x, writer: 'w', page: 'p' }]).sharedContent, [x.content]);
});

test('false acceptance and rejection with exact bounds; zero events need enough trials', () => {
  const trials = [
    ...Array.from({ length: 299 }, (_, i) => ({ id: `n${i}`, isCommand: false, accepted: false })),
    ...Array.from({ length: 50 }, (_, i) => ({ id: `p${i}`, isCommand: true, accepted: i >= 5 })),
  ];
  const r = falseAcceptReject(trials, 0.01);
  assert.equal(r.far.k, 0); assert.equal(r.far.n, 299);
  assert.ok(r.far.upper95! <= 0.01 + 1e-12);
  assert.equal(r.farSufficient, true);
  assert.equal(r.trialsNeededForTarget, 299);
  assert.equal(r.frr.k, 5); assert.equal(r.frr.rate, 0.1);
  const small = falseAcceptReject(trials.slice(0, 100), 0.01);
  assert.equal(small.farSufficient, false, '0 of 100 does not show FAR ≤ 1 %');
});

test('sample-size sufficiency: 0/50 result-changing maths errors does NOT show < 2 %', () => {
  const s = sufficiency('result-changing maths', 0, 50, 0.02);
  assert.equal(s.sufficient, false);
  assert.equal(s.needIfZero, 149);
  assert.equal(sufficiency('result-changing maths', 0, 149, 0.02).sufficient, true);
});

test('per-model calibration keeps models apart', () => {
  const c = perModelCalibration(items);
  assert.deepEqual(Object.keys(c), ['sim-model-A', 'sim-model-B']);
  assert.deepEqual(Object.keys(c['sim-model-A']!).sort(), ['command', 'math', 'text']);
  assert.ok(c['sim-model-A']!.math!.missingConfidence >= 0);
});

test('evidence gate: simulated is always labelled; measured needs an owner record and a non-synthetic dataset', () => {
  assert.match(evidenceBanner({ kind: 'simulated' }), /SIMULATED.*NOT recognition accuracy/);
  assert.throws(() => evidenceBanner({ kind: 'measured' } as never), EvidenceError);
  const auth = { approvedBy: 'owner' as const, date: '2027-01-01', model: 'm', revision: 'r', dataset: 'owner-authorized-trial-1' };
  assert.match(evidenceBanner({ kind: 'measured', authorization: auth }), /^MEASURED/);
  assert.throws(() => evidenceBanner({ kind: 'measured', authorization: { ...auth, dataset: 'synthetic corpus' } }), EvidenceError);
  assert.throws(() => evidenceBanner({ kind: 'measured', authorization: { ...auth, revision: '' } }), EvidenceError);
});
