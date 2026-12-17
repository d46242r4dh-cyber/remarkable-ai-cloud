// Agent 3 Batch 4 (F): significant-figure policy. Precision classes are worked out by hand from the
// written digits. A whole number without a decimal point has unspecified precision: it is never
// claimed to have 2 significant figures, and any working precision used for it is labelled.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { sigFigInfo, parseQuantity } from '../../../../src/subjects/physics/quantities.ts';
import { analyzePhysics } from '../../../../src/subjects/physics/engine.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const solve = (q: string) => analyzePhysics([q], new Budget());

describe('precision classes from the written digits', () => {
  test('decimal point: explicit', () => {
    assert.deepEqual(sigFigInfo('2.0'), { min: 2, max: 2, precision: 'explicit' });
    assert.deepEqual(sigFigInfo('0.00450'), { min: 3, max: 3, precision: 'explicit' });
    assert.deepEqual(sigFigInfo('120.'), { min: 3, max: 3, precision: 'explicit' });
  });
  test('whole numbers: unspecified, trailing zeros ambiguous', () => {
    assert.deepEqual(sigFigInfo('2'), { min: 1, max: 1, precision: 'unspecified' });
    assert.deepEqual(sigFigInfo('120'), { min: 2, max: 3, precision: 'unspecified' });
    assert.deepEqual(sigFigInfo('150000'), { min: 2, max: 6, precision: 'unspecified' });
    assert.deepEqual(sigFigInfo('105'), { min: 3, max: 3, precision: 'unspecified' });
  });
  test('scientific notation mantissa: explicit', () => {
    const q = parseQuantity('1.50 × 10^3 m');
    assert.equal(q.precision, 'explicit'); assert.equal(q.sigFigs, 3);
    assert.equal(parseQuantity('3 kg').precision, 'unspecified');
  });
});

describe('answers limited by unspecified precision are labelled, not over-claimed', () => {
  test('1500 W for 2 min: 1.8 × 10^5 J with a note that "2 min" states no precision', () => {
    const r = solve('A 1500 W heater runs for 2 min. How much energy does it transfer?');
    assert.match(r.answer?.text ?? '', /1\.8 × 10\^5 J/);
    const n = r.notices.join(' ');
    assert.match(n, /no stated precision|precision is not stated/i);
    assert.ok(!/2 min[^.]*has 2 significant/.test(n));
  });
  test('all explicit data: the ordinary least-precise rule with no extra label', () => {
    const r = solve('A 2.0 kg mass accelerates at 3.00 m/s^2. What is the net force?');
    assert.match(r.answer?.text ?? '', /6\.0 N/);
    assert.ok(!/no stated precision|precision is not stated/i.test(r.notices.join(' ')));
  });
});

describe('student answers with trailing zeros are not judged over-precise', () => {
  test('ΔE_k = 150000 J (ambiguous: 2 to 6 s.f.) is accepted for a 2 s.f. answer', () => {
    const r = solve('A 1000 kg car slows from 20 m/s to 10 m/s. Find the kinetic energy lost. My answer: 150000 J');
    assert.equal(r.work?.status, 'correct', r.work?.findings.map((f) => f.issue).join(' '));
  });
  test('a certainly over-precise answer is still reported (150000.0 J has 7 s.f.)', () => {
    const r = solve('A 1000 kg car slows from 20 m/s to 10 m/s. Find the kinetic energy lost. My answer: 150000.0 J');
    assert.equal(r.work?.status, 'incorrect');
  });
});
