// Agent 3: the question on the first line and the student's lines under it. A student's line is
// checked against the question, never solved as a new question and labelled verified. Expected
// values worked by hand. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';
import type { StudyMode } from '../../../../src/contracts/index.ts';

const m = createMathSolver();
const req = (lines: string[], mode: StudyMode = 'check-my-work') => request(lines, { subject: 'mathematics', mode, hintsFirst: false });
const analyze = (lines: string[], mode?: StudyMode) => m.analyze(req(lines, mode), signal());
const verifiedOf = async (lines: string[], mode?: StudyMode) => (await m.solve(req(lines, mode), signal())).verified;

describe('the student\'s line under a question is checked, never solved as a new equation', () => {
  for (const mode of ['check-my-work', 'full-explanation'] as const) {
    test(`3/4 + 1/6 = 4/10 under "Evaluate 3/4 + 1/6" is an arithmetic error (${mode})`, async () => {
      // 3/4 + 1/6 = 9/12 + 2/12 = 11/12, not 4/10.
      const lines = ['Evaluate 3/4 + 1/6', '3/4 + 1/6 = 4/10'];
      const r = await analyze(lines, mode);
      assert.equal(r.status, 'checked', `${r.status}: ${r.answer?.text}`);
      assert.equal(r.work?.status, 'incorrect');
      assert.equal(r.work?.findings[0]?.kind, 'arithmetic');
      assert.notEqual(r.answer?.text, 'no solution');
      assert.equal(await verifiedOf(lines, mode), false);
    });
    test(`(x + 3)^2 = x^2 + 9 under "Expand (x + 3)^2" is a wrong expansion, not the equation x = 0 (${mode})`, async () => {
      const lines = ['Expand (x + 3)^2', '(x + 3)^2 = x^2 + 9'];
      const r = await analyze(lines, mode);
      assert.equal(r.status, 'checked', `${r.status}: ${r.answer?.text}`);
      assert.equal(r.work?.status, 'incorrect');
      assert.equal(r.work?.findings[0]?.kind, 'algebraic-transformation');
      assert.doesNotMatch(r.answer?.text ?? '', /x = 0/);
      assert.equal(await verifiedOf(lines, mode), false);
    });
  }
  test('correct lines under the question are confirmed', async () => {
    for (const lines of [['Evaluate 3/4 + 1/6', '3/4 + 1/6 = 11/12'], ['Expand (x + 3)^2', '(x + 3)^2 = x^2 + 6x + 9'], ['Evaluate 3/4 + 1/6', '9/12 + 2/12 = 11/12']]) {
      const r = await analyze(lines);
      assert.equal(r.status, 'checked', lines.join(' / '));
      assert.equal(r.work?.status, 'correct', `${lines.join(' / ')}: ${r.work?.findings.map((f) => f.issue).join('; ')}`);
    }
  });
  test('a line that restates the question with a different first step is checked from the question', async () => {
    // 3/4 + 1/6 = 9/12 + 2/12 is right, then 9/12 + 2/12 = 11/24 is wrong.
    const r = await analyze(['Evaluate 3/4 + 1/6', '9/12 + 2/12 = 11/24']);
    assert.equal(r.work?.status, 'incorrect');
  });
});

describe('a working line that starts with "=" continues the line above', () => {
  test('= 4/10 under "Evaluate 3/4 + 1/6" is an arithmetic error', async () => {
    const r = await analyze(['Evaluate 3/4 + 1/6', '= 4/10']);
    assert.equal(r.work?.status, 'incorrect');
    assert.equal(r.work?.findings[0]?.kind, 'arithmetic');
  });
  test('a chain of "=" lines is checked step by step', async () => {
    const bad = await analyze(['Evaluate 3/4 + 1/6', '= 9/12 + 2/12', '= 11/24']);
    assert.equal(bad.work?.status, 'incorrect');
    const good = await analyze(['Evaluate 3/4 + 1/6', '= 9/12 + 2/12', '= 11/12']);
    assert.equal(good.work?.status, 'correct', good.work?.findings.map((f) => f.issue).join('; '));
  });
  test('= x^2 + 9 under "Expand (x + 3)^2" is a wrong expansion', async () => {
    const r = await analyze(['Expand (x + 3)^2', '= x^2 + 9']);
    assert.equal(r.status, 'checked');
    assert.equal(r.work?.status, 'incorrect');
  });
});

describe('a final value under an arithmetic question is checked', () => {
  test('a wrong value is an arithmetic error; a right one is confirmed', async () => {
    for (const [lines, want] of [[['Evaluate 3/4 + 1/6', '4/10'], 'incorrect'], [['Evaluate 3/4 + 1/6', 'Answer: 4/10'], 'incorrect'], [['Evaluate 3/4 + 1/6', '11/12'], 'correct'], [['Evaluate 3/4 + 1/6', 'Answer: 11/12'], 'correct']] as const) {
      const r = await analyze([...lines]);
      assert.equal(r.work?.status, want, lines.join(' / '));
    }
  });
  test('control: two separate questions are not read as a claim that they are equal', async () => {
    const r = await analyze(['Evaluate 2 + 3', 'Evaluate 4 × 5'], 'full-explanation');
    assert.notEqual(r.work?.status, 'incorrect');
  });
});

describe('values given on their own lines are substituted, never solved as the question', () => {
  test('Evaluate 2x + 3 with x = 4 is 11', async () => {
    for (const lines of [['Evaluate 2x + 3', 'x = 4'], ['x = 4', 'Evaluate 2x + 3'], ['Let x = 4', 'Evaluate 2x + 3']]) {
      const r = await analyze(lines, 'full-explanation');
      assert.equal(r.status, 'solved', `${lines.join(' / ')}: ${r.reason}`);
      assert.equal(r.answer?.text, '11', lines.join(' / '));
    }
  });
  test('Evaluate 2x + 3y with x = 4 and y = 1 is 11', async () => {
    const r = await analyze(['Evaluate 2x + 3y', 'x = 4', 'y = 1'], 'full-explanation');
    assert.equal(r.answer?.text, '11', r.reason);
  });
  test('a value given for only some variables is asked about, not answered as the given value', async () => {
    const r = await analyze(['Evaluate 2x + 3y', 'x = 4'], 'full-explanation');
    assert.equal(r.status, 'ambiguous', `${r.status}: ${r.answer?.text}`);
    assert.match(r.reason ?? '', /\by\b/);
  });
  test('Simplify 3(x + 2) with x = 1 is evaluated at x = 1, not answered "x = 1"', async () => {
    const r = await analyze(['Simplify 3(x + 2)', 'x = 1'], 'full-explanation');
    assert.equal(r.answer?.text, '9', `${r.status}: ${r.answer?.text ?? r.reason}`);
  });
  test('controls: an equation to solve and a system are unchanged', async () => {
    const a = await analyze(['Find x', '2x + 3 = 7'], 'full-explanation');
    assert.equal(a.answer?.text, 'x = 2');
    const b = await analyze(['Solve x + y = 5, x - y = 1'], 'full-explanation');
    assert.equal(b.answer?.text, 'x = 3, y = 2');
    const c = await analyze(['Solve 3x - 5 = 7', '3x = 12', 'x = 4']);
    assert.equal(c.work?.status, 'correct');
  });
});

describe('extraneous and missing roots in the student\'s answer to a radical or rational equation', () => {
  // √(x + 2) = x: squaring gives x² − x − 2 = 0, so x = 2 or x = −1; x = −1 gives √1 = 1 ≠ −1 (extraneous).
  test('a kept extraneous root is never marked correct, whatever the answer line looks like', async () => {
    for (const lines of [['Solve sqrt(x + 2) = x', 'x = 2 or x = -1'], ['Solve sqrt(x + 2) = x', 'x + 2 = x^2', 'x^2 - x - 2 = 0', 'x = 2 or x = -1'],
      ['Solve sqrt(x + 2) = x', 'Answer: x = 2 or -1'], ['Solve sqrt(x + 2) = x', 'Answer: 2, -1']]) {
      const r = await analyze(lines);
      assert.equal(r.status, 'checked', lines.join(' / '));
      assert.equal(r.work?.status, 'incorrect', `${lines.join(' / ')}: ${r.work?.status}`);
      assert.equal(r.work?.findings[0]?.kind, 'invalid-operation', lines.join(' / '));
      assert.equal(await verifiedOf(lines), false, lines.join(' / '));
    }
  });
  test('the right root alone is confirmed; a missing root is reported', async () => {
    const ok = await analyze(['Solve sqrt(x + 2) = x', 'x = 2']);
    assert.equal(ok.work?.status, 'correct');
    // x − 1 = √(x + 5): x² − 3x − 4 = 0, x = 4 or x = −1; x = −1 gives −2 ≠ 2 (extraneous).
    const kept = await analyze(['Solve x - 1 = sqrt(x + 5)', 'x = 4 or x = -1']);
    assert.equal(kept.work?.status, 'incorrect');
    const wrongOne = await analyze(['Solve x - 1 = sqrt(x + 5)', 'x = -1']);
    assert.equal(wrongOne.work?.status, 'incorrect');
  });
  test('a root that makes a denominator zero is reported in a rational equation', async () => {
    // x/(x − 3) = 3/(x − 3) + 2 → x = 3 + 2(x − 3) → x = 3, which makes the denominators 0: no solution.
    const r = await analyze(['Solve x/(x - 3) = 3/(x - 3) + 2', 'x = 3']);
    assert.equal(r.status, 'checked', `${r.status}: ${r.answer?.text}`);
    assert.equal(r.work?.status, 'incorrect');
    const none = await analyze(['Solve x/(x - 3) = 3/(x - 3) + 2', 'no solution']);
    assert.equal(none.work?.status, 'correct', `${none.status}: ${none.work?.status}`);
  });
});

describe('the student\'s solutions to a trigonometric equation', () => {
  // sin x = 1/2 on [0°, 360°]: x = 30° or 150°. On [0, 2π]: x = π/6 or 5π/6.
  test('a correct answer in radians is confirmed: 5π/6 is one value, not 5 and π/6', async () => {
    for (const claim of ['Answer: x = π/6, 5π/6', 'Answer: x = pi/6 or x = 5pi/6', 'x = π/6, x = 5π/6']) {
      const r = await analyze(['Solve sin(x) = 1/2 for 0 <= x <= 2π', claim]);
      assert.equal(r.status, 'checked', `${claim}: ${r.status}`);
      assert.equal(r.work?.status, 'correct', `${claim}: ${r.work?.findings[0]?.issue}`);
    }
  });
  test('a bare last line of solutions is checked: an extra value is reported, never ignored', async () => {
    for (const claim of ['x = 30 or 150 or 200', 'x = 30°, 150°, 200°']) {
      const lines = ['Solve sin(x) = 1/2 for 0 <= x <= 360', claim];
      const r = await analyze(lines);
      assert.equal(r.status, 'checked', `${claim}: ${r.status}`);
      assert.equal(r.work?.status, 'incorrect', claim);
      assert.equal(await verifiedOf(lines), false, claim);
    }
    const missing = await analyze(['Solve sin(x) = 1/2 for 0 <= x <= 360', 'x = 30']);
    assert.equal(missing.work?.status, 'incorrect');
    assert.equal(missing.work?.findings[0]?.kind, 'missing-step');
    const right = await analyze(['Solve sin(x) = 1/2 for 0 <= x <= 360', 'x = 30° or x = 150°']);
    assert.equal(right.work?.status, 'correct');
  });
  test('subscripted names are not read as values', async () => {
    const r = await analyze(['Solve sin(x) = 1/2 for 0 <= x <= 360', 'Answer: x_1 = 30, x_2 = 150']);
    assert.equal(r.work?.status, 'correct', r.work?.findings[0]?.issue);
  });
  test('a claim that cannot be read is not marked correct or incorrect', async () => {
    const r = await analyze(['Solve sin(x) = 1/2 for 0 <= x <= 360', 'Answer: x = arcsin(1/2)']);
    assert.notEqual(r.work?.status, 'correct');
    assert.notEqual(r.work?.status, 'incorrect');
  });
});

describe('a rounded decimal answer is right at the precision written, never a "wrong value"', () => {
  test('radical and rational equations with irrational roots', async () => {
    // √(x + 4) = x: x² − x − 4 = 0, x = (1 ± √17)/2 = 2.5616 or −1.5616 (extraneous: √ is never negative).
    const rad = await analyze(['Solve sqrt(x + 4) = x', 'x = 2.56']);
    assert.equal(rad.work?.status, 'correct', rad.work?.findings[0]?.issue);
    assert.ok(rad.notices.some((n) => /rounded/.test(n) && /√17/.test(n)), rad.notices.join(' | '));
    // 1/x = x/2: x² = 2, x = ±√2 = ±1.41421.
    const rat = await analyze(['Solve 1/x = x/2', 'x = 1.41 or x = -1.41']);
    assert.equal(rat.work?.status, 'correct', rat.work?.findings[0]?.issue);
    // Rounded wrongly (1.42) or kept the extraneous root: still incorrect.
    assert.equal((await analyze(['Solve 1/x = x/2', 'x = 1.42 or x = -1.42'])).work?.status, 'incorrect');
    assert.equal((await analyze(['Solve sqrt(x + 4) = x', 'x = 2.56 or x = -1.56'])).work?.status, 'incorrect');
    // An integer is exact: 3 is not √(x + 4) = x's root 2.56.
    assert.equal((await analyze(['Solve sqrt(x + 4) = x', 'x = 3'])).work?.status, 'incorrect');
  });
  test('trigonometric equations in radians and degrees', async () => {
    // π/6 = 0.5236, 5π/6 = 2.6180. sin x = 0.3: x = 17.458° or 162.54°.
    assert.equal((await analyze(['Solve sin(x) = 1/2 for 0 <= x <= 2π', 'x = 0.52 or 2.62'])).work?.status, 'correct');
    assert.equal((await analyze(['Solve sin(x) = 0.3 for 0 <= x <= 360', 'x = 17.5 or 162.5'])).work?.status, 'correct');
    assert.equal((await analyze(['Solve sin(x) = 1/2 for 0 <= x <= 2π', 'x = 0.5 or 2.7'])).work?.status, 'incorrect');
  });
});

describe('a rounded decimal final answer to a polynomial equation', () => {
  test('roots in surd form: 2.41 and -0.41 are 1 ± √2 rounded; 2.5 and -0.5 are wrong', async () => {
    // x² − 2x − 1 = 0: x = 1 ± √2 = 2.41421 or −0.41421.
    const ok = await analyze(['Solve x^2 - 2x - 1 = 0', 'x = 2.41 or x = -0.41']);
    assert.equal(ok.work?.status, 'correct', ok.work?.findings.map((f) => f.issue).join(' | '));
    assert.ok(ok.notices.some((n) => /rounded/.test(n) && /√2/.test(n)), ok.notices.join(' | '));
    const wrong = await analyze(['Solve x^2 - 2x - 1 = 0', 'x = 2.5 or x = -0.5']);
    assert.equal(wrong.work?.status, 'incorrect');
    const half = await analyze(['Solve x^2 - 2x - 1 = 0', 'x = 2.41 or x = 0.41']);
    assert.equal(half.work?.status, 'incorrect');
  });
  test('a single decimal answer is judged as rounded, not as a calculation error', async () => {
    // 3x = 1: x = 1/3 = 0.333…; 0.33 is right to 2 d.p., 0.34 is not.
    const ok = await analyze(['Solve 3x = 1', 'x = 0.33']);
    assert.equal(ok.work?.status, 'correct', ok.work?.findings.map((f) => f.issue).join(' | '));
    const wrong = await analyze(['Solve 3x = 1', 'x = 0.34']);
    assert.equal(wrong.work?.status, 'incorrect');
    assert.equal(await verifiedOf(['Solve 3x = 1', 'x = 0.34']), false);
    // An exact wrong value is still reported as before.
    assert.equal((await analyze(['Solve 3x = 12', 'x = 3'])).work?.status, 'incorrect');
  });
});

describe('a polynomial equation that cannot be solved exactly', () => {
  test('with no exact root found, the question is unsupported, not "no solutions"', async () => {
    // x³ − 2x − 5 = 0 has no rational root (its one real root is 2.0946).
    const r = await analyze(['Solve x^3 - 2x - 5 = 0'], 'full-explanation');
    assert.equal(r.status, 'unsupported', `${r.status}: ${r.answer?.text}`);
    assert.equal(await verifiedOf(['Solve x^3 - 2x - 5 = 0'], 'full-explanation'), false);
  });
  test('a partial answer says that other solutions were not found', async () => {
    const r = await analyze(['Solve (x - 1)(x^3 - 2x - 5) = 0'], 'full-explanation');
    assert.match(r.answer?.text ?? '', /x = 1/);
    assert.match(r.answer?.text ?? '', /could not be found/);
    assert.equal(await verifiedOf(['Solve (x - 1)(x^3 - 2x - 5) = 0'], 'full-explanation'), false);
  });
  test('the student\'s values: a rounded root is never "not a solution"; completeness is never claimed', async () => {
    // x³ − 3x + 1 = 0 has three irrational roots: 1.5321, 0.3473, −1.8794.
    const one = await analyze(['Solve x^3 - 3x + 1 = 0', 'x = 1.53']);
    assert.notEqual(one.work?.status, 'correct');
    assert.ok(!(one.work?.findings ?? []).some((f) => /not a solution/.test(f.issue)), one.work?.findings.map((f) => f.issue).join(' | '));
    assert.equal(await verifiedOf(['Solve x^3 - 3x + 1 = 0', 'x = 1.53']), false);
    // 1.6 is not a root to 1 d.p. (f(1.55) > 0 and f(1.65) > 0): wrong, proven by substitution.
    assert.equal((await analyze(['Solve x^3 - 3x + 1 = 0', 'x = 1.6'])).work?.status, 'incorrect');
    const list = await analyze(['Solve (x - 1)(x^3 - 2x - 5) = 0', 'x = 1 or x = 2.09']);
    assert.notEqual(list.work?.status, 'incorrect', list.work?.findings.map((f) => f.issue).join(' | '));
    assert.notEqual(list.work?.status, 'correct');
  });
});

describe('values given in the same line ("when x = 4") are substituted with the same safeguards', () => {
  test('"Evaluate 2x + 3 when x = 4" is 11; "3a - b where a = 2 and b = 5" is 1; "If x = 3, evaluate x^2 + 1" is 10', async () => {
    for (const [q, want] of [['Evaluate 2x + 3 when x = 4', /\b11\b/], ['Find the value of 3a - b where a = 2 and b = 5', /\b1\b/], ['If x = 3, evaluate x^2 + 1', /\b10\b/], ['Work out 2x + 3y when x = 4, y = -1', /\b5\b/]] as const) {
      const r = await analyze([q], 'full-explanation');
      assert.equal(r.status, 'solved', `${q}: ${r.status} ${r.reason ?? ''}`);
      assert.match(r.answer?.text ?? '', want, `${q}: ${r.answer?.text}`);
    }
  });
  test('a value for only some of the variables is asked about, never guessed', async () => {
    const r = await analyze(['Evaluate 2x + 3y when x = 4'], 'full-explanation');
    assert.equal(r.status, 'ambiguous', `${r.status}: ${r.answer?.text}`);
    assert.match(r.reason ?? '', /\by\b/);
  });
  test('controls: an equation with "when", and "solve … for x", are unchanged', async () => {
    const sys = await analyze(['Solve x + y = 5 where y = 2'], 'full-explanation');
    assert.match(sys.answer?.text ?? '', /x = 3/, `${sys.status}: ${sys.answer?.text} ${sys.reason ?? ''}`);
    const lin = await analyze(['Solve 2x + 3 = 7 for x'], 'full-explanation');
    assert.match(lin.answer?.text ?? '', /x = 2/);
  });
});

describe('the letter the question asks for is the letter solved for, never silently another', () => {
  test('"Find x" with an equation in y is asked about, not answered "y = …" (verified)', async () => {
    for (const lines of [['Find x', '2y + 1 = 7'], ['Find x', 'y = 10'], ['Hence find x when y = 10.'], ['Find the value of x', '3y = 12']]) {
      const r = await analyze(lines, 'full-explanation');
      assert.notEqual(r.status, 'solved', `${lines.join(' / ')}: ${r.answer?.text}`);
      assert.equal(await verifiedOf(lines, 'full-explanation'), false, lines.join(' / '));
    }
  });
  test('controls: "Find x" with an equation in x, "Find a value of x", and a literal equation', async () => {
    assert.match((await analyze(['Find x', '2x + 1 = 7'], 'full-explanation')).answer?.text ?? '', /^x = 3$/);
    // "a" here is the article, not the letter asked for.
    const article = await analyze(['Find a value of x such that 2x + 1 = 7'], 'full-explanation');
    assert.doesNotMatch(article.reason ?? '', /\bfor a\b|contain a\b/);
    if (article.status === 'solved') assert.match(article.answer?.text ?? '', /x = 3/);
    assert.match((await analyze(['Find x', 'x + y = 5'], 'full-explanation')).answer?.text ?? '', /^x = /);
  });
});
