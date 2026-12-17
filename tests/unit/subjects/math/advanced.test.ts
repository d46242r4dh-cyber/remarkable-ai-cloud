// Agent 3: Batch 2 advanced mathematics (calculus, vectors/matrices, statistics/probability,
// inequalities, rational and radical equations). Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';

const solver = createMathSolver();
const analyze = (lines: string[], mode = 'full-explanation') => solver.analyze(request(lines, { mode: mode as never }), signal());
const ans = async (q: string) => (await analyze([q])).answer?.text ?? '';

describe('calculus', () => {
  test('derivatives use the correct rules and are verified', async () => {
    assert.match(await ans('Differentiate 3x^4 - 2x + 7'), /12x\^3 - 2/);
    assert.match(await ans('Find the derivative of sin(3x)'), /3cos\(3x\)/);
    assert.match(await ans('Differentiate e^(2x)'), /2e\^\(2x\)/);
    const r = await analyze(['Differentiate ln(x^2 + 1)']);
    assert.equal(r.verification?.passed, true);
    assert.match(r.answer!.text, /2x/);
  });

  test('tangent line and stationary points', async () => {
    assert.match(await ans('Find the equation of the tangent line to y = x^2 at x = 3'), /y = 6x - 9/);
    const r = await ans('Find the stationary points of y = x^3 - 3x');
    assert.match(r, /maximum/); assert.match(r, /minimum/);
  });

  test('integrals: indefinite includes + C, definite is exact', async () => {
    assert.match(await ans('Integrate 3x^2 + 4x - 5'), /x\^3 \+ 2x\^2 - 5x \+ C/);
    assert.match(await ans('Find the integral of x^2 from 0 to 3'), /\b9\b/);
  });

  test('integrals outside the supported subset are refused, not guessed', async () => {
    assert.equal((await analyze(['Integrate x*sin(x)'])).status, 'unsupported');
  });

  test('student work: missing + C and a sign error are found', async () => {
    const a = await analyze(['Integrate 2x', 'answer: x^2']);
    assert.equal(a.work?.status, 'incorrect');
    const b = await analyze(['Differentiate cos(x)', 'answer: sin(x)']);
    assert.equal(b.work?.status, 'incorrect');
  });

  test('limits outside the bounded set remain explicitly unsupported (Batch 3 added bounded limits)', async () => {
    const r = await analyze(['Find the limit of sin(1/x) as x approaches 0']);
    assert.equal(r.status, 'unsupported');
    // The Batch 1 example is now supported: (x² − 1)/(x − 1) = x + 1 → 2.
    assert.match((await analyze(['Find the limit of (x^2 - 1)/(x - 1) as x approaches 1'])).answer!.text, /lim = 2$/);
  });
});

describe('vectors and matrices', () => {
  test('determinant, inverse and singular matrices', async () => {
    assert.match(await ans('Find the determinant of [[1,2],[3,4]]'), /-2/);
    assert.match(await ans('Find the inverse of [[2,1],[5,3]]'), /3.*-1.*-5.*2/s);
    assert.equal((await analyze(['Find the inverse of [[1,2],[2,4]]'])).status, 'undefined');
  });

  test('incompatible product dimensions are rejected', async () => {
    const r = await analyze(['A = [[1,2,3],[4,5,6]], B = [[1,2],[3,4]]. Find AB']);
    assert.notEqual(r.status, 'solved');
  });

  test('vector magnitude is exact and the angle uses special values', async () => {
    assert.match(await ans('Find the magnitude of (1, 1, 1)'), /√3/);
    assert.match(await ans('Find the angle between u = (1, 0) and v = (1, 1)'), /45/);
  });

  test('eigenvalues are refused', async () => {
    assert.equal((await analyze(['Find the eigenvalues of [[2,0],[0,3]]'])).status, 'unsupported');
  });
});

describe('statistics and probability', () => {
  test('summary statistics are exact', async () => {
    const r = await ans('Find the mean, median and mode of 3, 7, 7, 2, 9, 14');
    assert.match(r, /mean/i); assert.match(r, /7/);
  });

  test('an average rate, or values in different units, is not a data set: refused, never the mean of the numbers', async () => {
    // Found in P4: "A car travels 100 m in 20 s. What is its average speed in km/h?" was answered "mean = 60", verified.
    for (const q of ['A car travels 100 m in 20 s. What is its average speed in km/h?', 'A runner covers 400 m in 50 s and then 600 m in 100 s. Find the average speed.',
      'Find the average of 3 m and 5 s', 'The lengths are 1 m, 50 cm and 2 m. Find the mean length.', 'A car travels 100 metres in 20 seconds. Find its average speed.',
      'Find the mode of the function f(x) = x^2 + 1']) {
      const r = await analyze([q]);
      assert.equal(r.status, 'unsupported', q);
      assert.equal(r.answer, undefined, q);
    }
  });

  test('a question that names no statistic is never answered with statistics of its numbers', async () => {
    // Found in P4: a counting or physics word ("combination", "chosen") reached the statistics task, which then
    // reported every statistic of the numbers, verified ("… 3 books be chosen from 7? …" gave "mean = 5; median = 5").
    for (const q of ['In how many ways can 3 books be chosen from 7? Use combinations.', 'A combination of 2.0 Ω, 3.0 Ω and 6.0 Ω resistors in parallel. Find the equivalent resistance.',
      'A lock combination uses the digits 2, 4 and 9. Find the sum of the digits.', 'Find the number of combinations of 2, 3 and 6']) {
      const r = await analyze([q]);
      assert.doesNotMatch(r.answer?.text ?? '', /mean|median|mode|range/, q);
      assert.notEqual(r.task, 'statistics', q);
    }
  });

  test('a worded choice with no order and no condition is a combination, and says so', async () => {
    const r = await analyze(['In how many ways can 3 books be chosen from 7? Use combinations.']);
    assert.equal(r.answer?.text, 'C(7, 3) = 35');
    assert.match(r.interpretation ?? '', /order does not matter/);
    assert.equal(await ans('A committee of 4 is selected from 10 people. How many different committees are possible?'), 'C(10, 4) = 210');
    assert.equal(await ans('In how many ways can 3 books be chosen from 7 if the order does not matter?'), 'C(7, 3) = 35');
    assert.equal((await analyze(['In how many ways can 3 books be chosen from 7 if the order matters?'])).answer, undefined);
  });

  test('a student\'s count under a worded choice is checked', async () => {
    const right = await analyze(['In how many ways can 3 books be chosen from 7?', '35'], 'check-my-work');
    assert.equal(right.work?.status, 'correct');
    const wrong = await analyze(['In how many ways can 3 books be chosen from 7?', '21'], 'check-my-work');
    assert.equal(wrong.work?.status, 'incorrect');
  });

  test('a worded choice where order or a condition matters, or with more numbers, is not answered as a combination', async () => {
    for (const q of ['In how many ways can 3 books be chosen from 7 if one particular book must be included?', 'A team of 3 is chosen from 4 boys and 5 girls. How many teams have 2 girls?',
      'How many ways can 3 runners be selected from 8 and placed first, second and third?', 'In how many ways can 3 books be chosen from 7 and arranged on a shelf?']) {
      assert.equal((await analyze([q])).answer, undefined, q);
    }
  });

  test('values that share one unit are still a data set', async () => {
    assert.match(await ans('The heights are 150 cm, 160 cm and 170 cm. Find the mean height.'), /mean = 160/);
    assert.match(await ans('A student scores 70%, 80% and 90%. Find the average.'), /mean = 80/);
    assert.match(await ans('Temperatures: 12°C, 15°C, 18°C. Find the mean.'), /mean = 15/);
  });

  test('combinatorics and binomial probability', async () => {
    assert.match(await ans('Find 10 choose 3'), /120/);
    assert.match(await ans('A fair coin is tossed 5 times. Find the probability of exactly 2 heads'), /5\/16/);
  });

  test('event rules require the relationship to be stated', async () => {
    assert.match(await ans('P(A) = 0.3 and P(B) = 0.5, A and B are independent. Find P(A and B)'), /3\/20|0\.15/);
    assert.equal((await analyze(['P(A) = 0.3 and P(B) = 0.5. Find P(A or B)'])).status, 'ambiguous');
  });

  test('invalid probabilities are rejected', async () => {
    assert.equal((await analyze(['P(A) = 1.3. Find P(not A)'])).status, 'undefined');
  });
});

describe('inequalities', () => {
  test('dividing by a negative reverses the sign and says so', async () => {
    const r = await analyze(['Solve -3x + 1 >= 10']);
    assert.match(r.answer!.text, /x ≤ -3/);
    assert.match(r.steps.map((s) => s.text).join(' '), /reverses the inequality/);
  });

  test('quadratic and rational inequalities use a sign chart', async () => {
    assert.match(await ans('Solve x^2 - 5x + 6 > 0'), /\(-∞, 2\) ∪ \(3, ∞\)/);
    const r = await analyze(['Solve (x - 1)/(x + 2) >= 0']);
    assert.match(r.answer!.text, /\(-∞, -2\) ∪ \[1, ∞\)/);
    assert.ok(r.diagrams?.some((d) => d.kind === 'table'));
  });

  test('empty, all-real and single-point solution sets', async () => {
    assert.match(await ans('Solve x^2 + 1 < 0'), /no real solution/);
    assert.match(await ans('Solve x^2 + 1 > 0'), /all real numbers/);
    assert.match(await ans('Solve (x-3)^2 <= 0'), /x = 3/);
  });

  test('a flipped sign in student work is identified', async () => {
    const r = await analyze(['Solve -2x > 6', 'answer: x > -3']);
    assert.equal(r.work?.status, 'incorrect');
    assert.equal(r.work?.findings[0]?.kind, 'sign');
    assert.equal((await analyze(['Solve -2x > 6', 'answer: x < -3'])).work?.status, 'correct');
  });

  test('compound inequalities are refused with guidance', async () => {
    const r = await analyze(['Solve 1 < 2x + 3 < 7']);
    assert.equal(r.status, 'unsupported');
    assert.match(r.reason ?? '', /split/);
  });
});

describe('rational expressions and equations', () => {
  test('simplification keeps excluded values', async () => {
    const t = await ans('Simplify (x^2 - 1)/(x^2 + 2x + 1)');
    assert.match(t, /\(x - 1\)\/\(x \+ 1\)/); assert.match(t, /x ≠ -1/);
    assert.match(await ans('Simplify (2x + 4)/(x^2 - 4)'), /x ≠ -2, x ≠ 2/);
  });

  test('extraneous solutions are rejected', async () => {
    const r = await analyze(['Solve x/(x-2) = 2/(x-2) + 3']);
    assert.equal(r.answer?.text, 'no solution');
    assert.match(r.notices.join(' '), /Extraneous/);
  });

  test('irrational solutions are exact', async () => {
    assert.match(await ans('Solve 1/x + 1/(x-1) = 2'), /1 - √2\/2 or x = 1 \+ √2\/2/);
  });
});

describe('radical equations', () => {
  test('squaring, checking and rejecting extraneous roots', async () => {
    const r = await analyze(['Solve sqrt(x + 7) = x - 5']);
    assert.equal(r.answer?.text, 'x = 9');
    assert.match(r.notices.join(' '), /x = 2/);
    assert.equal(await ans('Solve sqrt(2x - 1) = 3'), 'x = 5');
    assert.equal(await ans('Solve sqrt(x) + 2 = 0'), 'no solution');
  });

  test('keeping an extraneous root in student work is an error', async () => {
    const r = await analyze(['Solve sqrt(x + 7) = x - 5', 'answer: x = 9 or x = 2']);
    assert.equal(r.work?.status, 'incorrect');
    assert.equal(r.work?.findings[0]?.kind, 'invalid-operation');
  });
});

describe('advanced maths safety', () => {
  test('hint mode does not leak the final answer', async () => {
    const out = await solver.solve(request(['Solve sqrt(x + 7) = x - 5'], { mode: 'hint' }), signal());
    const text = out.sections.map((s) => s.text).join('\n');
    assert.doesNotMatch(text, /x = 9/);
  });

  test('oversized and malicious inputs fail closed', async () => {
    const huge = `Solve ${'('.repeat(200)}x${')'.repeat(200)} > 0`;
    const r = await analyze([huge]);
    assert.notEqual(r.status, 'solved');
    const big = await analyze(['Solve x^500 - 1 > 0']);
    assert.notEqual(big.status, 'solved');
    const inj = await analyze(['Simplify constructor.constructor("return 1")()/x']);
    assert.notEqual(inj.status, 'solved');
  });
});
