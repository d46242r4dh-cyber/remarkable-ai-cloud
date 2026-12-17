// Agent 3 Batch 4 (D): student-work verification. The verdict (correct / incorrect) always comes from
// exact equality with the previous line or the correct result; the named cause ("pattern") is a
// likely explanation reported only when one common mistake reproduces the student's line exactly.
// Each mistaken line below was constructed by hand from the named mistake. Synthetic work only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';

const m = createMathSolver();
const check = (...lines: string[]) => m.analyze(request(lines, { mode: 'check-my-work', hintsFirst: true }), signal());
const first = async (...lines: string[]) => { const r = await check(...lines); return { r, f: r.work?.findings[0] }; };

describe('a wrong final line is never presented as the answer (A3-B4-02)', () => {
  test('"Expand 3(x + 4)" then "3x + 4": the work is incorrect; "3x + 4" is not given as the answer', async () => {
    const { r, f } = await first('Expand 3(x + 4)', '3x + 4');
    assert.equal(r.work?.status, 'incorrect');
    assert.notEqual(r.answer?.text, '3x + 4');
    assert.equal(f?.pattern, 'distribution');
  });
  test('the correct expansion is accepted, in any equivalent order', async () => {
    assert.equal((await check('Expand 3(x + 4)', '3x + 12')).work?.status, 'correct');
    assert.equal((await check('Expand 3(x + 4)', '12 + 3x')).work?.status, 'correct');
  });
});

describe('algebra mistake patterns', () => {
  const cases: [string, string, string][] = [
    ['Expand -(x - 4)', '-x - 4', 'distribution'],          // −(x − 4) = −x + 4
    ['Simplify x^2 * x^3', 'x^6', 'exponent-rule'],          // exponents multiplied (should be x^5)
    ['Simplify (x^2)^3', 'x^5', 'exponent-rule'],            // exponents added (should be x^6)
    ['Expand (x + 3)^2', 'x^2 + 9', 'power-of-sum'],         // missing 6x
    ['Expand (x - 2)^2', 'x^2 - 4', 'power-of-sum'],         // missing −4x, wrong sign on 4
    ['Simplify (x + 2)/2', 'x + 1', 'invalid-cancellation'], // only 2 divided by 2
    ['Simplify (x^2 - 9)/(x - 3)', 'x - 3', 'invalid-cancellation'], // x²/x and 9/3 "cancelled"
  ];
  for (const [q, s, pat] of cases) {
    test(`${q} → ${s}: ${pat}`, async () => {
      const { r, f } = await first(q, s);
      assert.equal(r.work?.status, 'incorrect'); assert.equal(f?.pattern, pat); assert.equal(f?.confidence, 'likely');
    });
  }
  test('equivalent correct forms are accepted: (x^2 − 9)/(x − 3) = x + 3; (2x + 4)/2 = x + 2; x^2·x^3 = x^5', async () => {
    for (const [q, s] of [['Simplify (x^2 - 9)/(x - 3)', 'x + 3'], ['Simplify (2x + 4)/2', 'x + 2'], ['Simplify x^2 * x^3', 'x^5']]) {
      assert.equal((await check(q!, s!)).work?.status, 'correct', `${q} → ${s}`);
    }
  });
  test('the earliest error is reported, and later lines are not judged', async () => {
    const r = await check('Expand 2(x + 1)', '2x + 1', '2x + 1');
    assert.equal(r.work?.findings.length, 1); assert.equal(r.work?.findings[0]!.step, 2);
  });
  test('an unexplained wrong line is still incorrect, with no invented cause', async () => {
    const { r, f } = await first('Expand 2(x + 1)', '5x - 7');
    assert.equal(r.work?.status, 'incorrect'); assert.equal(f?.pattern, undefined);
  });
});

describe('equation steps: a term moved without changing sign', () => {
  test('3x + 5 = 20 → 3x = 25 (should be 15)', async () => {
    const { r, f } = await first('Solve 3x + 5 = 20', '3x = 25', 'x = 25/3');
    assert.equal(r.work?.status, 'incorrect'); assert.equal(f?.pattern, 'term-moved-without-sign-change'); assert.equal(f?.step, 2);
  });
  test('2x − 4 = 10 → 2x = 6 (should be 14)', async () => {
    assert.equal((await first('Solve 2x - 4 = 10', '2x = 6', 'x = 3')).f?.pattern, 'term-moved-without-sign-change');
  });
  test('a correct move is accepted', async () => {
    assert.equal((await check('Solve 2x - 4 = 10', '2x = 14', 'x = 7')).work?.status, 'correct');
  });
});

describe('calculus answers (the last line is the answer in check-my-work mode)', () => {
  const cases: [string, string, RegExp][] = [
    ['Differentiate x^3', '3x^3', /exponent was not reduced/],           // power not lowered
    ['Differentiate x^2 sin(x)', '2x cos(x)', /factors were multiplied/], // u′v′
    ['Differentiate (2x + 1)^3', '3(2x + 1)^2', /chain rule/],           // missing ×2
    ['Differentiate sin(3x)', 'cos(3x)', /chain rule/],                   // missing ×3
    ['Integrate 3x^2', '6x', /differentiated instead/],
    ['Integrate 3x^2', 'x^3/3 + C', /coefficient is wrong/],              // d/dx = x², a third of 3x²
    ['Integrate 2x', 'x^2', /constant of integration/],
  ];
  for (const [q, s, re] of cases) {
    test(`${q} → ${s}`, async () => {
      const { r, f } = await first(q, s);
      assert.equal(r.work?.status, 'incorrect'); assert.match(f?.issue ?? '', re);
    });
  }
  test('correct answers in equivalent forms are accepted', async () => {
    for (const [q, s] of [['Differentiate x^3', '3x^2'], ['Integrate 2x', 'x^2 + C'], ['Integrate 3x^2', 'x^3 + C'], ['Differentiate x^2 sin(x)', '2x sin(x) + x^2 cos(x)']]) {
      assert.equal((await check(q!, s!)).work?.status, 'correct', `${q} → ${s}`);
    }
  });
});
