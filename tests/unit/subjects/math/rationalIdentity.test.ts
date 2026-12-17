// Agent 3 P2: a rational equation whose sides are equal wherever both are defined ("(x^2 - 9)/(x - 3)
// = x + 3") is true for every allowed value. Before, the cleared numerator 0 had no roots, so the answer
// was "no solution", labelled verified-exact. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';
import type { StudyMode } from '../../../../src/contracts/index.ts';

const m = createMathSolver();
const analyze = (lines: string[], mode: StudyMode = 'full-explanation') => m.analyze(request(lines, { subject: 'mathematics', mode, hintsFirst: false }), signal());

describe('a rational equation that holds wherever it is defined', () => {
  test('every allowed value is a solution, never "no solution"', async () => {
    const r = await analyze(['Solve (x^2 - 9)/(x - 3) = x + 3']);
    assert.equal(r.status, 'solved');
    assert.equal(r.answer?.text, 'every real number except x = 3');
    assert.equal(r.verification?.passed, true);
    assert.match(r.verification?.method ?? '', /Exact/);
    const two = await analyze(['Solve 1/(x - 1) + 1/(x + 1) = 2x/(x^2 - 1)']);
    assert.equal(two.answer?.text, 'every real number except x = -1 and x = 1');
  });
  test('the student\'s "no solution" for it is wrong, and "all real x except 3" is right', async () => {
    const wrong = await analyze(['Solve (x^2 - 9)/(x - 3) = x + 3', 'answer: no solution'], 'check-my-work');
    assert.equal(wrong.work?.status, 'incorrect');
    const some = await analyze(['Solve (x^2 - 9)/(x - 3) = x + 3', 'answer: x = 2'], 'check-my-work');
    assert.equal(some.work?.status, 'incorrect');
    const right = await analyze(['Solve (x^2 - 9)/(x - 3) = x + 3', 'answer: all real numbers except 3'], 'check-my-work');
    assert.equal(right.work?.status, 'correct');
    const ne = await analyze(['Solve (x^2 - 9)/(x - 3) = x + 3', 'x ≠ 3'], 'check-my-work');
    assert.equal(ne.work?.status, 'correct');
    const all = await analyze(['Solve (x^2 - 9)/(x - 3) = x + 3', 'answer: all real numbers'], 'check-my-work');
    assert.equal(all.work?.status, 'incorrect');
  });
  test('"Simplify A = B" is a simplification to check, never an equation to solve', async () => {
    for (const mode of ['check-my-work', 'full-explanation'] as const) {
      const wrong = await analyze(['Simplify (x^2 - 9)/(x - 3) = x + 4'], mode);
      assert.notEqual(wrong.task, 'rational-equation');
      assert.equal(wrong.work?.status, 'incorrect');
      const right = await analyze(['Simplify (x^2 - 9)/(x - 3) = x + 3'], mode);
      assert.equal(right.work?.status, 'correct');
      assert.ok(right.notices.some((n) => /x ≠ 3/.test(n)));
    }
  });
  test('a contradiction is still "no solution" and an ordinary equation is unchanged', async () => {
    assert.equal((await analyze(['Solve (x^2 - 9)/(x - 3) = x + 4'])).answer?.text, 'no solution');
    assert.equal((await analyze(['Solve x/(x-2) = 2/(x-2) + 3'])).answer?.text, 'no solution');
    assert.equal((await analyze(['Solve 1/x = 2'])).answer?.text, 'x = 1/2');
  });
});
