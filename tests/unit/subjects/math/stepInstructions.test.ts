// Agent 3 P2: a line of the student's working that only describes the next step ("Subtract 3 from
// both sides", "Divide both sides by 2", "-3 both sides", "÷2", or "(subtract 3)" after an equation)
// is read as a description, never as mathematics to check, so the equations around it are checked
// as usual; a description that does not match the line under it is pointed out. Expected values
// worked by hand. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';
import type { StudyMode } from '../../../../src/contracts/index.ts';

const m = createMathSolver();
const req = (lines: string[], mode: StudyMode) => request(lines, { subject: 'mathematics', mode, hintsFirst: false });
const analyze = (lines: string[], mode: StudyMode = 'check-my-work') => m.analyze(req(lines, mode), signal());

describe('step descriptions in the student\'s working', () => {
  test('right working with step descriptions is confirmed, never "unverifiable" or refused', async () => {
    for (const lines of [
      ['Solve 2x + 3 = 7', 'Subtract 3 from both sides', '2x = 4', 'Divide both sides by 2', 'x = 2'],
      ['Solve 2x + 3 = 7', '2x = 4', 'Divide both sides by 2', 'x = 2'],
      ['Solve 2x + 3 = 7', '-3 both sides', '2x = 4', '÷2', 'x = 2'],
      ['Solve 2x + 3 = 7', '2x = 4 (subtract 3)', 'x = 2 (divide by 2)'],
      // 5x − 4 = 2x + 8 → 3x − 4 = 8 → 3x = 12 → x = 4.
      ['Solve 5x - 4 = 2x + 8', 'Subtract 2x from both sides', '3x - 4 = 8', 'Add 4 to both sides', '3x = 12', 'Divide by 3', 'x = 4'],
      // 3(x + 2) = 12 → 3x + 6 = 12 → 3x = 6 → x = 2.
      ['Solve 3(x + 2) = 12', 'Expand the brackets', '3x + 6 = 12', 'Subtract 6', '3x = 6', 'x = 2'],
    ]) {
      for (const mode of ['check-my-work', 'full-explanation'] as const) {
        const r = await analyze(lines, mode);
        assert.equal(r.status, 'checked', `${lines.join(' / ')} (${mode}): ${r.status} ${r.answer?.text ?? r.reason}`);
        assert.equal(r.work?.status, 'correct', `${lines.join(' / ')} (${mode}): ${JSON.stringify(r.notices)}`);
        assert.ok(!r.notices.some((n) => /could not be read/.test(n)), `${lines.join(' / ')}: ${JSON.stringify(r.notices)}`);
      }
    }
  });
  test('a wrong equation under a step description is still found', async () => {
    const r = await analyze(['Solve 2x + 3 = 7', 'Subtract 3 from both sides', '2x = 5', 'x = 2.5']);
    assert.equal(r.work?.status, 'incorrect');
    assert.ok(r.work!.checkedSteps.some((s) => s.line === '2x = 5' && s.ok === false), JSON.stringify(r.work!.checkedSteps));
  });
  test('a description that does not give the line under it is pointed out; the equations are still checked', async () => {
    // 2x = 4 divided by 3 is 2x/3 = 4/3, not x = 2 (that is division by 2).
    const r = await analyze(['Solve 2x + 3 = 7', '2x = 4', 'Divide both sides by 3', 'x = 2']);
    assert.equal(r.work?.status, 'correct');
    assert.ok(r.notices.some((n) => /divide both sides by 3/i.test(n) && /x = 2/.test(n)), JSON.stringify(r.notices));
    const ok = await analyze(['Solve 2x + 3 = 7', '2x = 4', 'Divide both sides by 2', 'x = 2']);
    assert.ok(!ok.notices.some((n) => /divide both sides/i.test(n)), JSON.stringify(ok.notices));
  });
  test('controls: questions that start with an operation word are still questions', async () => {
    assert.equal((await analyze(['Simplify 3(x + 2) + x'], 'full-explanation')).answer?.text, '4x + 6');
    assert.match((await analyze(['Divide x^2 + 3x + 2 by x + 1'], 'full-explanation')).answer?.text ?? '', /quotient x \+ 2/);
    const e = await analyze(['Expand (x + 1)^2', 'x^2 + 2x + 1']);
    assert.equal(e.work?.status, 'correct');
    // A bare signed number under a question is a value, not a step: 2 − 5 = −3.
    const v = await analyze(['Evaluate 2 - 5', '-3']);
    assert.equal(v.work?.status, 'correct', `${v.status} ${v.answer?.text}`);
  });
});
