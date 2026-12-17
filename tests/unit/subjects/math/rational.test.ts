// Agent 3: exact rational arithmetic (synthetic values only).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Q, add, sub, mul, div, pow, cmp, isInteger, toDecimalString, fromDecimalString, toNumber, formatRational } from '../../../../src/subjects/math/rational.ts';
import { LimitError, ScienceDomainError } from '../../../../src/subjects/math/shared/limits.ts';

describe('rational arithmetic', () => {
  test('normalizes sign and lowest terms', () => {
    const r = Q(6n, -8n);
    assert.equal(r.n, -3n);
    assert.equal(r.d, 4n);
  });

  test('adds, subtracts, multiplies and divides exactly', () => {
    assert.equal(formatRational(add(Q(1n, 2n), Q(1n, 3n))), '5/6');
    assert.equal(formatRational(sub(Q(1n, 2n), Q(3n, 4n))), '-1/4');
    assert.equal(formatRational(mul(Q(2n, 3n), Q(9n, 4n))), '3/2');
    assert.equal(formatRational(div(Q(2n, 3n), Q(4n))), '1/6');
  });

  test('division by zero is a domain error, never Infinity', () => {
    assert.throws(() => div(Q(1n), Q(0n)), ScienceDomainError);
    assert.throws(() => Q(1n, 0n), ScienceDomainError);
  });

  test('integer powers, including negative exponents', () => {
    assert.equal(formatRational(pow(Q(2n, 3n), 3)), '8/27');
    assert.equal(formatRational(pow(Q(2n), -2)), '1/4');
    assert.equal(formatRational(pow(Q(5n), 0)), '1');
    assert.throws(() => pow(Q(0n), -1), ScienceDomainError);
  });

  test('refuses results beyond the magnitude limit', () => {
    assert.throws(() => pow(Q(10n), 400), LimitError);
  });

  test('parses and prints decimals exactly', () => {
    const r = fromDecimalString('0.125');
    assert.equal(formatRational(r), '1/8');
    assert.equal(toDecimalString(Q(1n, 8n)), '0.125');
    assert.equal(toDecimalString(Q(1n, 3n), 6), '0.333333…');
    assert.equal(toDecimalString(Q(-5n, 2n)), '-2.5');
  });

  test('comparison and helpers', () => {
    assert.equal(cmp(Q(1n, 3n), Q(1n, 2n)), -1);
    assert.equal(isInteger(Q(4n, 2n)), true);
    assert.equal(toNumber(Q(1n, 4n)), 0.25);
  });
});
