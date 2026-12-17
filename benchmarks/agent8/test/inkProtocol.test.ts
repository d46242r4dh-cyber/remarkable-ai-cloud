import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIP_PER_PT, INK_CASES, inkCommandEligibility, scoreInkRun, toInkInput, type InkRunResult } from '../windows/inkProtocol.ts';

const ok = (caseId: string, words: string[][], extra: Partial<InkRunResult> = {}): InkRunResult => ({ caseId, variant: 'drawing-order', status: 'ok', words, confidence: null, elapsedMs: 50, peakWorkingSetMb: 120, networkConnections: 0, afterCancel: false, ...extra });

test('ink input: pt -> DIP, documented default pressure, no timing, provenance says nothing is original', () => {
  const s = toInkInput([[[0, 0], [72, 36]], [[10, 10]]]);
  assert.equal(DIP_PER_PT, 96 / 72);
  assert.deepEqual(s[0]!.points[1], { x: 96, y: 48, pressure: 0.5 });
  for (const x of s) {
    assert.equal(x.provenance.geometry, 'reconstructed-from-outline');
    assert.equal(x.provenance.timing, 'none-supplied');
    assert.equal(x.provenance.pressure, 'synthetic-default-0.5');
  }
});

test('direction and order variants exist only to measure sensitivity; order must be a permutation', () => {
  const lines = [[[0, 0], [1, 0]], [[5, 5], [6, 6]]] as const;
  const r = toInkInput(lines as never, { reverse: true, order: [1, 0] });
  assert.equal(r[0]!.points[0]!.x, 6 * DIP_PER_PT);
  assert.equal(r[0]!.provenance.direction, 'reversed-heuristic');
  assert.equal(r[0]!.provenance.order, 'permuted');
  assert.throws(() => toInkInput(lines as never, { order: [0, 0] }), RangeError);
});

test('cases cover English, digits, unsupported maths, command text and an empty page', () => {
  for (const k of ['english-word', 'english-line', 'digits', 'maths-unsupported', 'command-text', 'empty']) assert.ok(INK_CASES.some((c) => c.kind === k), k);
});

test('scoring: top-1 and top-k from ordered candidates; maths output is never scored as accuracy', () => {
  const s = scoreInkRun([
    ok('ink-01', [['mass', 'moss']]),
    ok('ink-02', [['the'], ['call', 'cell'], ['divides']]),
    ok('ink-05', [['x2+1']]),
  ], 5000);
  assert.equal(s.top1WordAccuracy, 3 / 4);
  assert.equal(s.topKWordAccuracy, 1);
  assert.deepEqual(s.unsupportedNotFlagged, ['ink-05']);
  assert.deepEqual(s.violations, []);
});

test('violations: invented confidence, network activity, results accepted after the time limit', () => {
  const s = scoreInkRun([ok('ink-01', [['mass']], { confidence: 0.97 }), ok('ink-04', [['2357']], { networkConnections: 1 }), ok('ink-03', [['energy']], { elapsedMs: 9000 })], 5000);
  assert.equal(s.violations.length, 3);
  assert.equal(s.timeouts, 1);
});

test('cancellation: results arriving after cancel are discarded, not scored', () => {
  const s = scoreInkRun([ok('ink-01', [['mass']], { afterCancel: true })], 5000);
  assert.equal(s.discardedLate, 1);
  assert.equal(s.top1WordAccuracy, null);
});

test('order sensitivity: different top-1 text between drawing order and a reversed variant is measured', () => {
  const s = scoreInkRun([ok('ink-01', [['mass']]), ok('ink-01', [['moss']], { variant: 'reversed' }), ok('ink-04', [['2357']]), ok('ink-04', [['2357']], { variant: 'permuted' })], 5000);
  assert.equal(s.orderSensitivity, 0.5);
});

test('no confidence means never ANSWER/UNLOCK-eligible on this recognizer alone', () => {
  assert.equal(inkCommandEligibility(ok('ink-07', [['LOCK'], ['AI']])), 'never-answer-or-unlock');
});
