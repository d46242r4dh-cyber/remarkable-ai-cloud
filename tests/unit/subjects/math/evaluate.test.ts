// Agent 3: exact evaluation, domains and order-of-operations steps (synthetic inputs).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseExpression } from '../../../../src/subjects/math/parser.ts';
import { evaluate, formatValue, arithmeticSteps, simplifySqrt, leftToRightValue } from '../../../../src/subjects/math/evaluate.ts';
import { Q, formatRational } from '../../../../src/subjects/math/rational.ts';
import { Budget, LimitError, ScienceDomainError } from '../../../../src/subjects/math/shared/limits.ts';

const ev = (s: string) => formatValue(evaluate(parseExpression(s), { budget: new Budget() }));

describe('exact evaluation', () => {
  test('arithmetic, order of operations, fractions and decimals', () => {
    assert.equal(ev('3 + 4 * 2'), '11');
    assert.equal(ev('(3 + 4) * 2'), '14');
    assert.equal(ev('1/2 + 1/3'), '5/6');
    assert.equal(ev('0.1 + 0.2'), '3/10');
    assert.equal(ev('-3 - -4'), '1');
    assert.equal(ev('2^10'), '1024');
    assert.equal(ev('2^-2'), '1/4');
    assert.equal(ev('25% * 80'), '20');
  });

  test('square roots are exact when possible and simplified radicals otherwise', () => {
    assert.equal(ev('sqrt(49)'), '7');
    assert.equal(ev('sqrt(9/4)'), '3/2');
    assert.equal(ev('sqrt(12)'), '2√3');
    assert.equal(ev('sqrt(2) * sqrt(8)'), '4');
    assert.equal(ev('3sqrt(2) + sqrt(2)'), '4√2');
  });

  test('exact trigonometry for special angles in degrees and multiples of π', () => {
    assert.equal(ev('sin(30°)'), '1/2');
    assert.equal(ev('cos(60°)'), '1/2');
    assert.equal(ev('sin(45°)'), '√2/2');
    assert.equal(ev('tan(45°)'), '1');
    assert.equal(ev('cos(180°)'), '-1');
    assert.equal(ev('sin(pi/6)'), '1/2');
  });

  test('approximations are marked as approximate', () => {
    const v = evaluate(parseExpression('sin(20°)'), { budget: new Budget() });
    assert.equal(v.kind, 'approx');
    const p = evaluate(parseExpression('2pi'), { budget: new Budget() });
    assert.equal(p.kind, 'approx');
    assert.match(formatValue(p), /^≈ 6\.2831/);
  });

  test('undefined operations are reported as domain errors', () => {
    for (const s of ['1/0', 'sqrt(-4)', 'tan(90°)', 'ln(0)', 'log(-1)', '0^0', '(-8)^(1/3)', 'asin(2)', '5/(3-3)']) {
      assert.throws(() => evaluate(parseExpression(s), { budget: new Budget() }), ScienceDomainError, s);
    }
  });

  test('unknown variables are not guessed', () => {
    assert.throws(() => evaluate(parseExpression('x + 1'), { budget: new Budget() }), /value of x/);
  });

  test('variables from context are substituted (F14)', () => {
    const vars = new Map([['x', { kind: 'exact' as const, q: Q(3n) }]]);
    assert.equal(formatValue(evaluate(parseExpression('2x + 1'), { budget: new Budget(), vars })), '7');
  });

  test('huge results hit the magnitude limit', () => {
    assert.throws(() => evaluate(parseExpression('99^60 * 99^60'), { budget: new Budget() }), LimitError);
    assert.throws(() => evaluate(parseExpression('10^64 * 10^64'), { budget: new Budget() }), LimitError);
  });

  test('the operation budget stops runaway work', () => {
    assert.throws(() => evaluate(parseExpression('1+1+1+1+1+1+1+1+1+1'), { budget: new Budget(5) }), LimitError);
  });
});

describe('radicals', () => {
  test('simplifySqrt extracts square factors', () => {
    const r = simplifySqrt(Q(72n));
    assert.equal(formatRational(r.coef), '6');
    assert.equal(r.rad, 2n);
    const f = simplifySqrt(Q(1n, 2n));
    assert.equal(formatRational(f.coef), '1/2');
    assert.equal(f.rad, 2n);
  });
});

describe('order-of-operations steps', () => {
  test('reduces one operation at a time, brackets and powers first', () => {
    const steps = arithmeticSteps(parseExpression('2 + 3 * (4 - 1)^2'), new Budget());
    assert.deepEqual(steps.map((s) => s.result), ['2 + 3 × 3^2', '2 + 3 × 9', '2 + 27', '29']);
    assert.match(steps[0]!.text, /brackets/i);
    assert.match(steps[1]!.text, /exponent/i);
  });

  test('left-to-right misreading is computed for error diagnosis', () => {
    assert.equal(formatRational(leftToRightValue(parseExpression('3 + 4 * 2'))!), '14');
  });
});
