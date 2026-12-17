// Agent 8 (R8.2 Part F): interval estimates, per-class calibration, two-reader analysis, held-out selection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  agreementAnalysis, binomCdf, perClassCalibration, selectThreshold, splitOf, trialsForZeroEvents, upperBound, wilson,
  type ClassScored, type PairItem,
} from '../lib/calibrationPlus.ts';
import { simulatedReaderPairs } from '../lib/synthetic.ts';

const close = (a: number | null, b: number, eps = 1e-3) => assert.ok(a !== null && Math.abs(a - b) < eps, `${a} vs ${b}`);

test('intervals: Wilson and exact upper bounds match reference values; invalid input gives null', () => {
  close(wilson(0, 10)!.hi, 0.2775);
  close(wilson(5, 10)!.lo, 0.2366); close(wilson(5, 10)!.hi, 0.7634);
  close(upperBound(0, 100), 0.0295);           // ≈ rule of three: 3/100
  close(upperBound(1, 100), 0.0466);
  close(upperBound(0, 300), 0.00994, 1e-4);
  assert.equal(upperBound(5, 5), 1);
  assert.equal(trialsForZeroEvents(0.01), 299);
  assert.equal(trialsForZeroEvents(0.001), 2995);
  for (const bad of [[-1, 10], [11, 10], [1, 0], [0.5, 10]] as const) { assert.equal(wilson(bad[0], bad[1]), null); assert.equal(upperBound(bad[0], bad[1]), null); }
  assert.equal(trialsForZeroEvents(0), null);
  close(binomCdf(10, 10, 0.3), 1);
  close(binomCdf(0, 10, 0.5), 1 / 1024, 1e-9);
});

test('zero observed events never yield a zero upper bound', () => {
  for (const n of [1, 10, 100, 1000, 10000]) { const ub = upperBound(0, n)!; assert.ok(ub > 0, `n=${n}`); }
});

test('per-class calibration: missing confidence is counted and never accepted; over- and under-confidence are counted', () => {
  const items: ClassScored[] = [
    { id: '1', page: 'p1', cls: 'math', confidence: 0.95, correct: false },
    { id: '2', page: 'p1', cls: 'math', confidence: 0.3, correct: true },
    { id: '3', page: 'p2', cls: 'math', confidence: null, correct: true },
    { id: '4', page: 'p2', cls: 'text', confidence: Number.NaN, correct: false },
    { id: '5', page: 'p3', cls: 'text', confidence: 0.99, correct: true },
  ];
  const r = perClassCalibration(items);
  assert.deepEqual(Object.keys(r), ['math', 'text']);
  assert.equal(r['math']!.overconfidentWrong, 1);
  assert.equal(r['math']!.underconfidentCorrect, 2);
  assert.equal(r['math']!.missingConfidence, 1);
  assert.equal(r['text']!.missingConfidence, 1);
  assert.equal(r['text']!.report.items, 2);
});

test('two readers: independent errors give lift ≈ 1; identical errors are invisible to agreement', () => {
  // 100 items: A wrong on 0–9, B wrong on 0,10..18 (one shared error): independent-ish.
  const indep: PairItem[] = Array.from({ length: 100 }, (_, i) => {
    const aW = i < 10, bW = i === 0 || (i >= 10 && i < 19);
    return { id: String(i), aCorrect: !aW, bCorrect: !bW, agree: !aW && !bW };
  });
  const ri = agreementAnalysis(indep);
  close(ri.errorCorrelationLift, 1, 1e-9);
  assert.equal(ri.agreedErrors, 0);
  // Fully correlated: B makes exactly A's mistakes and agrees with them.
  const corr: PairItem[] = Array.from({ length: 100 }, (_, i) => ({ id: String(i), aCorrect: i >= 10, bCorrect: i >= 10, agree: true }));
  const rc = agreementAnalysis(corr);
  assert.equal(rc.agreementRate, 1);
  assert.equal(rc.agreedErrors, 10);
  close(rc.errorGivenAgreement, 0.1, 1e-9);
  assert.ok(rc.errorCorrelationLift! > 9);
  close(rc.phi, 1, 1e-9);
});

test('held-out split is deterministic, keeps pages together, is roughly balanced and depends on the salt', () => {
  const pages = Array.from({ length: 200 }, (_, i) => `page-${i}`);
  const a = pages.map((p) => splitOf(p, 's1')), b = pages.map((p) => splitOf(p, 's1')), c = pages.map((p) => splitOf(p, 's2'));
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  const ev = a.filter((x) => x === 'evaluation').length;
  assert.ok(ev > 70 && ev < 130, `evaluation pages ${ev}`);
});

test('threshold selection: never below the floor, ignores evaluation labels, and reports "always clarify" when impossible', () => {
  const sim = simulatedReaderPairs().map((x) => ({ id: x.id, page: x.page, cls: x.cls, confidence: x.aConfidence, correct: x.aCorrect }));
  const cmd = sim.filter((x) => x.cls === 'command');
  const r = selectThreshold(cmd, 'salt', 0.1, 0.9);
  assert.ok(r.threshold === null || r.threshold >= 0.9);
  // Flipping every EVALUATION label must not change the chosen threshold.
  const flipped = cmd.map((x) => (splitOf(x.page, 'salt') === 'evaluation' ? { ...x, correct: !x.correct } : x));
  assert.equal(selectThreshold(flipped, 'salt', 0.1, 0.9).threshold, r.threshold);
  // An impossible target gives no threshold.
  const none = selectThreshold(cmd, 'salt', 0.0001, 0.9);
  assert.equal(none.threshold, null);
  assert.match(none.note, /always clarify/);
});

test('simulated reader data is deterministic and labelled by construction', () => {
  assert.deepEqual(simulatedReaderPairs(), simulatedReaderPairs());
  const s = simulatedReaderPairs();
  assert.equal(s.length, 480);
  assert.ok(s.some((x) => x.aConfidence === null));
  assert.ok(s.every((x) => x.page.startsWith('sim-page-')));
});
