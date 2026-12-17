// Agent 3 P2: in check-my-work, the student's value on the last line is checked by the advanced
// modules, not only an "Answer: …" line. Before, "Evaluate 5C2" then "20" was shown "C(5, 2) = 10"
// with no word that the student's 20 is wrong; a logarithm was never checked at all; and "Convert 180
// degrees to radians" then "2π" was answered "≈ 6.283185307" (the student's line, evaluated).
// Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';
import type { StudyMode } from '../../../../src/contracts/index.ts';

const m = createMathSolver();
const req = (lines: string[], mode: StudyMode) => request(lines, { subject: 'mathematics', mode, hintsFirst: false });
const analyze = (lines: string[], mode: StudyMode = 'check-my-work') => m.analyze(req(lines, mode), signal());
const work = async (lines: string[]) => { const r = await analyze(lines); return `${r.work?.status ?? `none (${r.status}: ${r.answer?.text ?? r.reason})`}`; };

describe('the value on the last line is checked', () => {
  test('counting: combinations, permutations and factorials', async () => {
    assert.equal(await work(['Evaluate 5C2', '20']), 'incorrect');
    assert.equal(await work(['Evaluate 5C2', '10']), 'correct');
    assert.equal(await work(['Evaluate 5!', '100']), 'incorrect');
    assert.equal(await work(['Evaluate 5!', '5! = 120']), 'correct');
    assert.equal(await work(['Evaluate 7P3', '210']), 'correct');
    const r = await analyze(['Evaluate 5C2', '20']);
    assert.equal(r.work?.findings[0]?.correction, 'C(5, 2) = 10');
  });
  test('logarithms', async () => {
    assert.equal(await work(['Evaluate log_2(8)', '4']), 'incorrect');
    assert.equal(await work(['Evaluate log_2(8)', '3']), 'correct');
    assert.equal(await work(['Evaluate log_2(8)', 'Answer: 3']), 'correct');
    assert.equal(await work(['Evaluate log_3(1/81)', '-4']), 'correct');
  });
  test('statistics, determinants and limits', async () => {
    assert.equal(await work(['Find the mean of 2, 4, 6', '5']), 'incorrect');
    assert.equal(await work(['Find the mean of 2, 4, 6', '(2 + 4 + 6)/3 = 4']), 'correct');
    assert.equal(await work(['Find the median of 3, 1, 2', '3']), 'incorrect');
    assert.equal(await work(['Find the determinant of [[1,2],[3,4]]', '2']), 'incorrect');
    assert.equal(await work(['Find the determinant of [[1,2],[3,4]]', '-2']), 'correct');
    assert.equal(await work(['Find the limit of (x^2 - 4)/(x - 2) as x approaches 2', '5']), 'incorrect');
    assert.equal(await work(['Find the limit of (x^2 - 4)/(x - 2) as x approaches 2', '4']), 'correct');
  });
  test('a line of working is not taken as the answer, and full explanation is unchanged', async () => {
    assert.match(await work(['Evaluate 5C2', '5!/(2!3!)']), /^none \(solved: C\(5, 2\) = 10\)$/);
    const full = await analyze(['Evaluate 5C2', '20'], 'full-explanation');
    assert.equal(full.answer?.text, 'C(5, 2) = 10');
    assert.equal(full.work, undefined);
  });
});

describe('an exact answer written with e, π, roots or logarithms', () => {
  test('is compared with the solutions, not left unchecked', async () => {
    assert.equal(await work(['Solve ln(x) = 2', 'x = e^2']), 'correct');
    assert.equal(await work(['Solve ln(x) = 2', 'x = e^3']), 'incorrect');
    assert.equal(await work(['Solve e^x = 5', 'x = ln(5)']), 'correct');
    assert.equal(await work(['Solve e^x = 5', 'x = 5/e']), 'incorrect');
    assert.equal(await work(['Solve ln(x) = 2', 'x = e²']), 'correct');
    assert.equal(await work(['Solve log(x) = 3', 'x = 10^3']), 'correct');
  });
  test('a letter other than e or π in the answer is never given a value', async () => {
    assert.notEqual(await work(['Solve ln(x) = 2', 'x = a^2']), 'correct');
    assert.notEqual(await work(['Solve ln(x) = 2', 'x = a^2']), 'incorrect');
  });
});

describe('a ± pair of solutions counts as two', () => {
  test('an answer with one of the pair left out is incomplete, never correct', async () => {
    assert.equal(await work(['Solve x^3 - x^2 - 2x + 2 = 0', 'x = 1 or x = sqrt(2)']), 'incorrect');
    assert.equal(await work(['Solve x^2 = 2', 'x = sqrt(2) or x = sqrt(2)']), 'incorrect');
    assert.equal(await work(['Solve x^2 - 2x - 1 = 0', 'x = 1 + sqrt(2) or x = 1 + sqrt(2)']), 'incorrect');
    assert.equal(await work(['Solve x^2 = 2', 'x = sqrt(2)']), 'incorrect');
    const r = await analyze(['Solve x^3 - x^2 - 2x + 2 = 0', 'x = 1 or x = sqrt(2)']);
    assert.match(r.work?.findings[0]?.issue ?? '', /incomplete: the equation has 3 solutions, but only 2 are given/);
  });
  test('the same root written twice, exactly and as a decimal, is one solution', async () => {
    assert.equal(await work(['Solve x^2 = 2', 'x = sqrt(2) or x = 1.414']), 'incorrect');
  });
  test('every solution given is still correct', async () => {
    assert.equal(await work(['Solve x^3 - x^2 - 2x + 2 = 0', 'x = 1 or x = sqrt(2) or x = -sqrt(2)']), 'correct');
    assert.equal(await work(['Solve x^2 = 2', 'x = ±√2']), 'correct');
    assert.equal(await work(['Solve x^2 - 2x - 1 = 0', 'x = 1 + sqrt(2) or x = 1 - sqrt(2)']), 'correct');
    assert.equal(await work(['Solve x^2 - 5x + 6 = 0', 'x = 2 or x = 3']), 'correct');
  });
});

describe('angle conversion with the student\'s answer under it', () => {
  test('the question is converted and the answer compared exactly', async () => {
    const wrong = await analyze(['Convert 180 degrees to radians', '2π']);
    assert.equal(wrong.answer?.text, '180° = π rad');
    assert.equal(wrong.work?.status, 'incorrect');
    assert.equal(await work(['Convert 180 degrees to radians', 'π']), 'correct');
    assert.equal(await work(['Convert 180 degrees to radians', 'π rad']), 'correct');
    assert.equal(await work(['Convert 180 degrees to radians', '180° = π rad']), 'correct');
    assert.equal(await work(['Convert 3π/4 radians to degrees', '135°']), 'correct');
    assert.equal(await work(['Convert 3π/4 radians to degrees', '145°']), 'incorrect');
    assert.equal(await work(['Convert 90° to radians', '90π/180']), 'correct');
  });
  test('a decimal is compared to the places written, and a wrong unit is not accepted', async () => {
    assert.equal(await work(['Convert 90° to radians', '1.57']), 'correct');
    assert.equal(await work(['Convert 90° to radians', '1.75']), 'incorrect');
    assert.equal(await work(['Convert 180 degrees to radians', 'π degrees']), 'incorrect');
    assert.equal(await work(['Convert 1 radian to degrees', '57.3°']), 'correct');
    assert.equal(await work(['Convert 1 radian to degrees', '60°']), 'incorrect');
    assert.equal(await work(['Convert 1 radian to degrees', '57°']), 'unverifiable');
  });
  test('a conversion written from a different angle than the one given is wrong', async () => {
    const r = await analyze(['Convert 180 degrees to radians', '181° = π rad']);
    assert.equal(r.work?.status, 'incorrect');
    assert.match(r.work?.findings[0]?.issue ?? '', /181°/);
    assert.equal(await work(['Convert 180 to radians', '181° = π rad']), 'incorrect');
    assert.equal(await work(['Convert 3π/4 radians to degrees', '3π/2 rad = 135°']), 'incorrect');
    assert.equal(await work(['Convert 3π/4 radians to degrees', '3π/4 rad = 135°']), 'correct');
    assert.equal(await work(['Convert 180 degrees to radians', '180 degrees = π rad']), 'correct');
    assert.equal(await work(['Convert 180 degrees to radians', '180 × π/180 = π rad']), 'correct');
  });
  test('the single-line question is unchanged', async () => {
    assert.equal((await analyze(['Convert 180 degrees to radians'], 'full-explanation')).answer?.text, '180° = π rad');
  });
});

// P(X = 2) = C(5, 2)(1/2)⁵ = 10/32 = 5/16 = 0.3125; C(4, 1)(1/3)(2/3)³ = 32/81 ≈ 0.395062.
const COIN = 'A fair coin is tossed 5 times. Find the probability of exactly 2 heads';
const TRIALS = 'In 4 trials with p = 1/3, find the probability of exactly 1 success';
describe('a probability answer under a binomial question', () => {
  test('"P = …" is the student\'s answer, never the probability of success', async () => {
    for (const line of ['P = 5/16', 'P = 5/16 = 0.3125', 'P(X = 2) = 10/32']) {
      const r = await analyze([COIN, line]);
      assert.equal(r.work?.status, 'correct', `${line}: ${r.answer?.text} ${r.interpretation}`);
      assert.equal(r.answer?.text, 'P = 5/16 = 0.3125', line);
    }
    const full = await analyze([COIN, 'P = 5/16'], 'full-explanation');
    assert.equal(full.answer?.text, 'P = 5/16 = 0.3125');
    assert.equal(await work([COIN, 'P = 0.5']), 'incorrect');
  });
  test('a decimal rounded at its last place is right, and the exact value is given', async () => {
    const r = await analyze([TRIALS, 'P = 0.395']);
    assert.equal(r.work?.status, 'correct', `${r.answer?.text}`);
    assert.ok(r.notices.some((n) => /rounded/.test(n) && /32\/81/.test(n)), JSON.stringify(r.notices));
    assert.equal(await work([TRIALS, 'P = 32/81']), 'correct');
    assert.equal(await work([TRIALS, 'P = 0.42']), 'incorrect');
  });
  test('data written after the question is still read as data', async () => {
    const r = await analyze(['Find the probability of exactly 3 successes in 10 trials.', 'p = 0.4'], 'full-explanation');
    assert.match(r.interpretation ?? '', /p = 2\/5/);
    const e = await analyze(['Events A and B are independent. Find P(A and B).', 'P(A) = 0.3, P(B) = 0.5'], 'full-explanation');
    assert.equal(e.answer?.text, 'P(A and B) = 3/20 = 0.15');
  });
});

describe('a restriction written with a simplified answer', () => {
  test('a value where the original expression is defined is a wrong restriction', async () => {
    const r = await analyze(['Simplify (x^2 - 9)/(x - 3)', 'x + 3, x ≠ 4']);
    assert.equal(r.work?.status, 'incorrect');
    assert.equal(r.work?.findings[0]?.kind, 'domain');
    assert.match(r.work?.findings[0]?.issue ?? '', /x ≠ 4/);
    assert.equal(r.work?.checkedSteps.at(-1)?.ok, false);
    assert.equal(await work(['Simplify (2x + 4)/(x^2 - 4)', '2/(x - 2), x ≠ -2, x ≠ 3']), 'incorrect');
    assert.equal(await work(['Simplify (x^2 - 9)/(x - 3)', '(x - 3)(x + 3)/(x - 3)', 'x + 3, x ≠ 4']), 'incorrect');
  });
  test('also when no factor was cancelled', async () => {
    assert.equal(await work(['Check my work: simplify (2x)/(x - 1)', '2x/(x - 1), x ≠ 2']), 'incorrect');
    assert.equal(await work(['Simplify (x^2 - 1)/(x^2 + 2x + 1)', '(x - 1)/(x + 1), x ≠ -2']), 'incorrect');
    assert.equal(await work(['Check my work: simplify (2x)/(x - 1)', '2x/(x - 1), x ≠ 1']), 'correct');
    assert.equal(await work(['Simplify (x^2 - 1)/(x^2 + 2x + 1)', '(x - 1)/(x + 1), x ≠ -1']), 'correct');
  });
  test('a restriction given in the question is never the student\'s mistake', async () => {
    assert.equal(await work(['x + 1 for x != 1', 'x + 1']), 'correct');
    assert.equal(await work(['Simplify (x^2 - 9)/(x - 3) for x ≠ 4', 'x + 3']), 'correct');
    // On one line, the restriction is the student's own.
    assert.equal(await work(['Simplify (x^2 - 9)/(x - 3) = x + 3, x ≠ 4']), 'incorrect');
    assert.equal(await work(['Simplify (x^2 - 9)/(x - 3) = x + 3, x ≠ 3']), 'correct');
  });
  test('an expression with no denominator needs no restriction', async () => {
    const r = await analyze(['Simplify 2(x + 3) + 4', '2x + 10, x ≠ 0']);
    assert.equal(r.work?.status, 'incorrect');
    assert.match(r.work?.findings[0]?.why ?? '', /needs no restriction/);
    assert.equal(await work(['Simplify 2(x + 3) + 4', '2x + 10']), 'correct');
  });
  test('every restriction of the original, cancelled or not, is right', async () => {
    assert.equal(await work(['Simplify (x^2 - 9)/(x - 3)', 'x + 3, x ≠ 3']), 'correct');
    assert.equal(await work(['Simplify (2x + 4)/(x^2 - 4)', '2/(x - 2), x ≠ -2, x ≠ 2']), 'correct');
    const none = await analyze(['Simplify (x^2 - 9)/(x - 3)', 'x + 3']);
    assert.equal(none.work?.status, 'correct');
    assert.ok(none.notices.some((n) => /Write the restriction x ≠ 3/.test(n)));
  });
});
