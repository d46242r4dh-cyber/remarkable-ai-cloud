// Agent 3 Batch 3: regression tests for independently reported mathematics defects (Agent 9 R9.1,
// Agent 5 D-06/D-07, Agent 6 S2). Each block keeps the reviewer's original acceptance assertion
// and adds adjacent edge cases. Expected values are worked by hand here, never taken from the
// engine. Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal, allText } from '../../../fixtures/subjects/requests.ts';
import type { StudyMode } from '../../../../src/contracts/index.ts';

const m = createMathSolver();
const analyze = (lines: string[], mode: StudyMode = 'adaptive', hintsFirst = true) => m.analyze(request(lines, { mode, hintsFirst }), signal());
const solve = (lines: string[], mode: StudyMode = 'adaptive', hintsFirst = true) => m.solve(request(lines, { mode, hintsFirst }), signal());
const text = (r: { sections: readonly { text: string }[] }) => r.sections.map((s) => s.text).join('\n');

describe('R9-M01: a wrong or unreadable final line is never marked correct', () => {
  test('original R9-M01: (x − 2)(x − 3) = 0 then "x = 2 or x = 4" is not correct', async () => {
    const r = await analyze(['Solve x^2 - 5x + 6 = 0', '(x - 2)(x - 3) = 0', 'x = 2 or x = 4'], 'check-my-work');
    assert.notEqual(r.work?.status, 'correct');
    const out = await solve(['Solve x^2 - 5x + 6 = 0', '(x - 2)(x - 3) = 0', 'x = 2 or x = 4'], 'check-my-work');
    assert.ok(!out.sections.some((s) => /Your work is correct/.test(s.text)));
    assert.equal(r.work?.status, 'incorrect');
    assert.match(r.work!.findings.map((f) => f.issue).join(' '), /x = 4/);
  });

  test('the same root set written correctly is accepted (in any order and format)', async () => {
    for (const last of ['x = 2 or x = 3', 'x = 3 or x = 2', 'x = 2, x = 3', 'x = 2, 3', 'x = 2 and x = 3']) {
      const r = await analyze(['Solve x^2 - 5x + 6 = 0', '(x - 2)(x - 3) = 0', last], 'check-my-work');
      assert.equal(r.work?.status, 'correct', `${last}: ${r.work?.findings.map((f) => f.issue).join(' ')}`);
    }
  });

  test('a missing root is reported, not accepted', async () => {
    const r = await analyze(['Solve x^2 - 5x + 6 = 0', '(x - 2)(x - 3) = 0', 'x = 2'], 'check-my-work');
    assert.equal(r.work?.status, 'incorrect');
  });

  test('an unreadable line in the work makes the check unverifiable, never correct', async () => {
    const r = await analyze(['Solve 2x + 3 = 11', '2x = 8', 'x = four-ish'], 'check-my-work');
    assert.notEqual(r.work?.status, 'correct');
  });
});

describe('R9-M02: a student answer line under a question is checked', () => {
  test('original R9-M02: "Solve x^2 − 5x + 6 = 0" then "x = 2 or x = 4" is incorrect', async () => {
    const r = await analyze(['Solve x^2 - 5x + 6 = 0', 'x = 2 or x = 4']);
    assert.equal(r.work?.status, 'incorrect');
  });

  test('a correct answer line is confirmed; one valid root of two is incomplete', async () => {
    assert.equal((await analyze(['Solve x^2 - 5x + 6 = 0', 'x = 3 or x = 2'])).work?.status, 'correct');
    assert.equal((await analyze(['Solve x^2 - 5x + 6 = 0', 'x = 3'])).work?.status, 'incorrect');
  });

  test('"Answer: x = 4" under a linear equation is checked (2x + 3 = 11 gives x = 4)', async () => {
    assert.equal((await analyze(['Solve 2x + 3 = 11', 'Answer: x = 4'])).work?.status, 'correct');
    assert.equal((await analyze(['Solve 2x + 3 = 11', 'Answer: x = 5'])).work?.status, 'incorrect');
  });

  test('in hints-first mode the correct roots are not revealed by the check', async () => {
    const out = await solve(['Solve x^2 - 5x + 6 = 0', 'x = 2 or x = 4'], 'tutor', true);
    assert.doesNotMatch(text(out), /x = 3\b/);
  });
});

describe('R9-M03: "Simplify A = B" checks the simplification', () => {
  test('original R9-M03: "Simplify 2x + 3x = 6x" is not answered x = 0', async () => {
    const r = await analyze(['Simplify 2x + 3x = 6x']);
    assert.notEqual(r.answer?.text, 'x = 0');
    assert.equal(r.work?.status, 'incorrect');
    assert.match(allText(await solve(['Simplify 2x + 3x = 6x'], 'full-explanation', false)), /5x/);
  });

  test('a correct simplification or expansion is confirmed', async () => {
    assert.equal((await analyze(['Simplify 2x + 3x = 5x'])).work?.status, 'correct');
    assert.equal((await analyze(['Expand 2(x + 3) = 2x + 6'])).work?.status, 'correct');
    assert.equal((await analyze(['Expand (x + 1)^2 = x^2 + 1'])).work?.status, 'incorrect');
  });

  test('"Solve" with the same equation still solves it', async () => {
    assert.equal((await analyze(['Solve 2x + 3x = 6x'])).answer?.text, 'x = 0');
  });
});

describe('R9-M04: verification text for a contradiction', () => {
  test('original R9-M04: "Solve 0x = 5" says the sides can never be equal', async () => {
    const r = await analyze(['Solve 0x = 5']);
    assert.match(r.answer?.text ?? '', /no solution/);
    assert.doesNotMatch(r.verification?.detail ?? '', /same polynomial/);
    assert.match(r.verification?.detail ?? '', /never equal|0 = 5|contradiction/i);
  });

  test('an identity still says every value works', async () => {
    const r = await analyze(['Solve 2(x + 1) = 2x + 2']);
    assert.match(r.answer?.text ?? '', /every|all real/i);
  });
});

describe('R9-M05: exact roots of perfect powers', () => {
  test('original R9-M05: 8^(1/3) = 2 exactly', async () => {
    assert.equal((await analyze(['8^(1/3)'])).answer?.text, '2');
  });

  test('other exact rational powers (worked by hand)', async () => {
    for (const [q, want] of [['27^(2/3)', '9'], ['16^(3/4)', '8'], ['(8/27)^(1/3)', '2/3'], ['32^(-1/5)', '1/2']] as const) {
      assert.equal((await analyze([q])).answer?.text, want, q);
    }
  });

  test('a fractional power of a negative number keeps the Batch 1 convention (not a real number here)', async () => {
    const r = await analyze(['(-8)^(1/3)']);
    assert.equal(r.answer, undefined);
    assert.equal(r.status, 'undefined');
  });

  test('a non-perfect power stays approximate and labelled', async () => {
    assert.match((await analyze(['2^(1/3)'])).answer?.text ?? '', /^≈ 1\.2599/);
  });
});

describe('R9-M06 / Agent 5 D-07: a trailing "=" is an evaluation request (it activates nothing)', () => {
  test('original: "1/2 + 1/3 =" is answered 5/6', async () => {
    assert.equal((await analyze(['1/2 + 1/3 ='])).answer?.text, '5/6');
  });

  test('Agent 5 acceptance: 3/4 + 1/6 = gives 11/12, verified', async () => {
    const r = await analyze(['3/4 + 1/6 =']);
    assert.equal(r.answer?.text, '11/12');
    assert.equal(r.verification?.passed, true);
  });

  test('variants: spaces, "= ?" and a final line of several', async () => {
    assert.equal((await analyze(['2 × 3 + 4  =  '])).answer?.text, '10');
    assert.equal((await analyze(['7 - 10 = ?'])).answer?.text, '-3');
  });

  test('an expression with a variable and a trailing "=" is not solved as an equation', async () => {
    const r = await analyze(['2x + 3x =']);
    assert.notEqual(r.status, 'unsupported');
    assert.match(r.answer?.text ?? '', /5x/);
  });

  test('a bare "=" or "= =" is refused', async () => {
    for (const q of ['=', '= =', '1 + = ']) assert.notEqual((await analyze([q])).status, 'solved', q);
  });
});

describe('Agent 5 D-06 / A5-HINTS-FIRST: withheld corrections are not leaked', () => {
  test('original: the "Why" line does not state the withheld value 4', async () => {
    const out = await solve(['2x+3=11', '2x=8', 'x=3'], 'tutor', true);
    const t = text(out);
    assert.match(t, /withheld/);
    assert.doesNotMatch(t, /should be 4\b|x\s*=\s*4\b/);
  });

  test('the issue and why still describe the mistake without the value', async () => {
    const t = text(await solve(['2x+3=11', '2x=8', 'x=3'], 'tutor', true));
    assert.match(t, /constant|right side|divide/i);
  });

  test('with the full solution allowed the correction is shown', async () => {
    const t = text(await solve(['2x+3=11', '2x=8', 'x=3'], 'full-explanation', false));
    assert.match(t, /x = 4/);
  });

  test('hints mode for several kinds of mistake never prints the corrected value', async () => {
    for (const [lines, hidden] of [
      [['3 + 4 × 2', '= 14'], /\b11\b/],
      [['5x - 2 = 13', '5x = 11', 'x = 11/5'], /\bx = 3\b|5x = 15\b/],
      [['(x + 2)^2', '= x^2 + 4'], /4x/],
    ] as const) {
      const t = text(await solve([...lines], 'hint', true));
      assert.doesNotMatch(t, hidden, `${lines.join(' / ')}\n${t}`);
    }
  });
});
