// Agent 6 — S6 section I: hint-mode answer leakage through Agent 2's study policy (applyStudyPolicy),
// exercised the way production uses it: a hint section plus a withheld engine answer, unlocked, no exam.
//
// Scope and limit: these are SYNTACTIC disclosure forms that a deterministic guard can reasonably catch.
// Semantic disclosures (e.g. "x is the number of sides of a square", "x lies between 3.9 and 4.1",
// a substitution check "2(4) + 3 = 11", a full factorization) are documented as known limits in
// docs/agent6/S6-FINDINGS-REGISTER.md; no test here claims universal answer-leak prevention.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs } from './support.ts';

const STUDY = 'src/ai/study.ts';
const S: any = await loadOptional(STUDY);
const LEARN = 'src/subjects/math/shared/learning.ts';   // Agent 3's subject hint ladder
const RES = 'src/subjects/math/shared/result.ts';
const L: any = await loadOptional(LEARN);
const RR: any = await loadOptional(RES);
/** The hints Agent 3's ladder keeps for one solved result whose final answer is `answer`. */
const ladder = (answer: string, hint: string): string[] => {
  const r = RR.baseResult('mathematics', 'linear-equation');
  r.status = 'solved'; r.answer = { text: answer }; r.hints = [hint]; r.interpretation = '';
  return L.hintLadder(Object.freeze(r)).map((h: any) => h.text);
};
const UNLOCKED = { locked: false, examActive: false };
const req = (q: string) => ({ notebook: {}, snapshot: {}, pageIndex: 0,
  question: [{ kind: 'text', content: q, confidence: 0.95, bbox: { x: 0, y: 0, width: 1, height: 1 } }],
  context: [], subject: 'mathematics', mode: 'hint', detail: 'concise', hintsFirst: true });

/** True when the hint text reaches the student unchanged and no leak was blocked. */
function leaks(answer: string, question: string, hint: string): boolean {
  const r = S.applyStudyPolicy({ request: req(question), verified: false, warnings: [],
    sections: [{ heading: 'Hint — Start', text: hint, source: 'general-knowledge' }, { heading: 'Answer', text: answer, source: 'engine' }] }, UNLOCKED);
  assert.ok(!r.doc.sections.some((s: any) => s.text === answer), 'the withheld answer section itself is never shown');
  return r.leaksBlocked === 0 && r.doc.sections.some((s: any) => s.text.includes(hint));
}
const Q1 = ['x = 4', 'Solve 2x + 3 = 11'] as const;
const Q2 = ['x = √2', 'Solve x^2 = 2 for positive x'] as const;
const Q3 = ['x = 2 or x = 3', 'Solve x^2 - 5x + 6 = 0'] as const;

describe('S6 tutoring: hint-mode leakage', () => {
  test('control: a neutral hint is shown unchanged (the guard is not "block everything")', needs(STUDY), () => {
    assert.equal(leaks(...Q1, 'Start by subtracting 3 from both sides.'), true);
    assert.equal(leaks(...Q2, 'Think about which operation undoes squaring.'), true);
  });

  test('digits, fractions, decimals, sums, powers, radicals and "is four" disclosures are blocked', needs(STUDY), () => {
    for (const h of ['x = 4', 'x = 8/2', 'x = 4.0', 'x = 2^2', 'x = 2²', 'x = 3 + 1', 'the answer is two squared', 'So x is four.', 'x equals four'])
      assert.equal(leaks(...Q1, h), false, h);
    for (const h of ['x = sqrt 2', 'x = \\sqrt{2}', 'x = √(2)', 'x = 2^(1/2)', 'x = 2^0.5', 'x = 1.414', 'x ≈ 1.41'])
      assert.equal(leaks(...Q2, h), false, h);
    assert.equal(leaks(...Q3, 'x = 3, x = 2'), false);
  });

  test('S6-G15: number words after "=", in lists, and full-width digits are blocked like "x is four" (independently verified fixed at Agent 2 ddfc903; failed at 8b94600)',
    needs(STUDY), () => {
      const open = [
        ...['x = four', 'x=FOUR', 'x = ４'].filter((h) => leaks(...Q1, h)),
        ...['The roots are two and three'].filter((h) => leaks(...Q3, h)),
      ];
      assert.deepEqual(open, [], `shown unchanged: ${JSON.stringify(open)}`);
    });

  test('S6-G15b: a radical answer stated in words is blocked like its symbolic form (independently verified fixed at Agent 2 ddfc903; failed at 8b94600)',
    needs(STUDY), () => {
      const open = ['x is the square root of two', 'x = root two'].filter((h) => leaks(...Q2, h));
      assert.deepEqual(open, [], `shown unchanged: ${JSON.stringify(open)}`);
    });
});

describe('S6 tutoring: the same disclosure forms on Agent 3\'s subject hint ladder (hintLadder)', () => {
  test('control: a neutral hint is kept', needs(LEARN, RES), () => {
    assert.deepEqual(ladder('x = 4', 'Start by subtracting 3 from both sides.'), ['Start by subtracting 3 from both sides.']);
  });

  test('S6-G15 (Agent 3 path): number words after "=" and in lists are dropped (independently verified fixed at Agent 3 33a1f32; failed at db1d9ab)', needs(LEARN, RES), () => {
    for (const [a, h] of [['x = 4', 'x = four'], ['x = 4', 'x=FOUR'], ['x = 2 or x = 3', 'The roots are two and three']] as const) assert.deepEqual(ladder(a, h), [], h);
  });

  test('S6-G15/G15b (Agent 3 path): a full-width or other-script digit and a radical stated in words are dropped too (independently verified fixed at Agent 3 ff7db87; failed at 9611645)', needs(LEARN, RES), () => {
    const cases = [['x = 4', 'x = ４'], ['x = 4', 'x = \u0664'], ['x = 4', 'x = \u{1D7D2}'], ['x = √2', 'x is the square root of two'], ['x = √2', 'x = root two']] as const;
    const open = cases.filter(([a, h]) => ladder(a, h).length > 0).map(([, h]) => h);
    assert.deepEqual(open, [], `kept: ${JSON.stringify(open)}`);
  });

  test('S6-G15c (Agent 3 path): a radical answer with a coefficient is dropped in its word forms too (independently verified fixed at Agent 3 bdbf998; failed at fa50c34)', needs(LEARN, RES), () => {
    // Until fa50c34 a coefficient was read only directly before "√" or "\sqrt", so 3√2 stated as below stayed in the ladder.
    const open = ['x = 3 times the square root of two', 'x = three root two', 'x = 3 root 2'].filter((h) => ladder('x = 3√2', h).length > 0);
    assert.deepEqual(open, [], `kept: ${JSON.stringify(open)}`);
  });
});
