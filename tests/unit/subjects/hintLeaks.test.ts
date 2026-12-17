// Agent 3 Batch 4 (J): early hints never expose the answer, also in an equivalent form
// (fraction/decimal/percentage, unit conversion, number words, rounded values, indirect
// statements). Results are built synthetically so each case isolates one leak path.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { baseResult } from '../../../src/subjects/math/shared/result.ts';
import type { ScientificResult } from '../../../src/subjects/math/shared/result.ts';
import { hintLadder, learningSignal } from '../../../src/subjects/math/shared/learning.ts';

function result(answer: string, hints: string[], subject: 'mathematics' | 'physics' = 'mathematics', interpretation = ''): ScientificResult {
  const r = baseResult(subject, subject === 'physics' ? 'kinematics' : 'linear-equation');
  r.status = 'solved'; r.answer = { text: answer }; r.hints = hints; r.interpretation = interpretation;
  return Object.freeze(r);
}
const kept = (r: ScientificResult) => hintLadder(r).map((h) => h.text);

describe('equivalent numeric forms are leaks', () => {
  test('fraction answer 1/2 leaked as 0.5, ½, 50 % or "one half"', () => {
    for (const h of ['So x is 0.5.', 'You should get ½.', 'That is 50 % of it, so x = 50%.', 'The value is one half.', 'x = 0.50']) {
      assert.deepEqual(kept(result('x = 1/2', [h])), [], h);
    }
  });
  test('decimal answer 0.75 leaked as 3/4 or "three quarters"', () => {
    assert.deepEqual(kept(result('x = 0.75', ['It works out to 3/4.'])), []);
    assert.deepEqual(kept(result('x = 0.75', ['Three quarters is the result.'])), []);
  });
  test('scientific notation: 3.0 × 10^8 leaked as 300000000 or 3e8', () => {
    assert.deepEqual(kept(result('v = 3.0 × 10^8 m/s', ['It is 300000000 m/s.'], 'physics')), []);
    assert.deepEqual(kept(result('v = 3.0 × 10^8 m/s', ['Expect 3e8 m/s.'], 'physics')), []);
  });
  test('a rounded version of the answer is a leak: 12.47 leaked as 12.5', () => {
    assert.deepEqual(kept(result('t = 12.47 s', ['It takes about 12.5 s.'], 'physics')), []);
  });
});

describe('unit conversions are leaks', () => {
  test('1500 m leaked as 1.5 km; 2.5 s leaked as 2500 ms', () => {
    assert.deepEqual(kept(result('d = 1500 m', ['That is 1.5 km.'], 'physics')), []);
    assert.deepEqual(kept(result('t = 2.5 s', ['Roughly 2500 ms.'], 'physics')), []);
  });
  test('the same number in an unrelated unit is not treated as the answer', () => {
    assert.deepEqual(kept(result('d = 1500 m', ['Use g = 9.81 m/s² and 1.5 kg.'], 'physics')).length, 1);
  });
});

describe('small numbers and indirect statements', () => {
  test('an answer of 2 is protected when the hint states it (x = 2, "the answer is 2", "x equals two")', () => {
    for (const h of ['Check that x = 2.', 'The answer is 2.', 'x equals two.', 'You should get 2 as the solution.']) assert.deepEqual(kept(result('x = 2', [h])), [], h);
  });
  test('a 2 that is part of the method is kept ("divide both sides by 2")', () => {
    assert.equal(kept(result('x = 2', ['Divide both sides by 2.'])).length, 1);
  });
  test('a coefficient is not a stated value: "T = 2π√(L/g)" does not leak an answer of 2.0 s', () => {
    assert.equal(kept(result('T = 2.0 s', ['Use T = 2π√(L/g).'], 'physics')).length, 1);
  });
  test('negative answers: -3 leaked as "minus three" or "negative 3"', () => {
    assert.deepEqual(kept(result('x = -3', ['x is minus three.'])), []);
    assert.deepEqual(kept(result('x = -3', ['It is negative 3.'])), []);
  });
  test('numbers already in the question are not leaks', () => {
    assert.equal(kept(result('x = 7', ['Add 4 to both sides; 7 is not the answer here.'], 'mathematics', 'x - 4 = 3, find x; note 7')).length, 1);
  });
  test('general method hints survive, in their original order', () => {
    const r = result('x = 4', ['Isolate the variable.', 'x = 4', 'Do the same to both sides.']);
    assert.deepEqual(kept(r), ['Isolate the variable.', 'Do the same to both sides.']);
    assert.deepEqual(learningSignal(r).hintLadder.map((h) => h.level), [1, 2]);
  });
});

describe('S6-G15/G15b (Agent 6 S7): digits in other scripts and radicals are the same value', () => {
  test('full-width and other-script digits are leaks ("x = ４", "ｘ＝４", "x = ٤", "F = １０ N")', () => {
    for (const h of ['x = ４', 'ｘ＝４', 'x = ٤', 'So x is ４.']) assert.deepEqual(kept(result('x = 4', [h])), [], h);
    assert.deepEqual(kept(result('F = 10 N', ['F = １０ N'], 'physics')), []);
  });
  test('control: a full-width number used in the method is kept ("Divide both sides by ２.")', () => {
    assert.equal(kept(result('x = 4', ['Divide both sides by ２.'])).length, 1);
  });
  test('a radical answer stated in words or another notation is a leak (x = √2)', () => {
    for (const h of ['x is the square root of two', 'x = root two', 'x = sqrt 2', 'x = sqrt(2)', 'x = √(2)', 'x = \\sqrt{2}', 'x = 2^(1/2)', 'x = 2^0.5', 'x ≈ 1.41', 'The answer is √2.']) {
      assert.deepEqual(kept(result('x = √2', [h])), [], h);
    }
  });
  test('an equivalent radical with a coefficient is a leak (x = 3√2 stated as √18 or 4.24)', () => {
    for (const h of ['x = √18', 'x = 3 √2', 'x ≈ 4.24']) assert.deepEqual(kept(result('x = 3√2', [h])), [], h);
  });
  test('S6-G15c: a coefficient in words, before "root" or with "times" is part of the radical (x = 3√2)', () => {
    for (const h of ['x = 3 times the square root of two', 'x = three root two', 'x = 3 root 2', 'x = three times root 2', 'x = 3 times root two', 'x = 3 × √2']) {
      assert.deepEqual(kept(result('x = 3√2', [h])), [], h);
    }
  });
  test('S6-G15c controls: a number in the method before a radical phrase is kept', () => {
    for (const h of ['Take the square root of both sides.', 'Multiply both sides by 3.', 'Write 18 as 9 times 2, then take the square root of 9.']) {
      assert.equal(kept(result('x = 3√2', [h])).length, 1, h);
    }
  });
  test('controls: the radicand is not the answer, and a cube root is not a square root', () => {
    assert.equal(kept(result('x = √2', ['Take the square root of both sides of x^2 = 2.'])).length, 1);
    assert.equal(kept(result('x = √2', ['Square both sides: you get x^2 = 2.'])).length, 1);
    assert.equal(kept(result('x = √8', ['The cube root of 8 is a different operation.'])).length, 1);
  });
});
