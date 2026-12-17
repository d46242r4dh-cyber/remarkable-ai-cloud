// Agent 3 P2: a question line that could not be read, with only the student's value under it, is
// refused; the value is never "evaluated" and shown as the answer. Before, "How many ways can 5 people
// be arranged in a line?" then "25" was answered "25", labelled verified-exact (the count is 5! = 120).
// Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';
import type { StudyMode } from '../../../../src/contracts/index.ts';

const m = createMathSolver();
const req = (lines: string[], mode: StudyMode) => request(lines, { subject: 'mathematics', mode, hintsFirst: false });
const analyze = (lines: string[], mode: StudyMode = 'check-my-work') => m.analyze(req(lines, mode), signal());
const verifiedOf = async (lines: string[], mode: StudyMode = 'check-my-work') => (await m.solve(req(lines, mode), signal())).verified;

describe('a value under a question that could not be read', () => {
  test('is never answered as itself and labelled verified', async () => {
    for (const lines of [['How many ways can 5 people be arranged in a line?', '25'], ['How many ways can 5 people be arranged in a line?', 'Answer: 25'],
      // P4: "In how many ways can 3 books be chosen from 7?" is now read (C(7, 3), advanced.test.ts); a choice
      // with a condition is still not read, so it stands in for it here.
      ['In how many ways can 3 books be chosen from 7 if one particular book must be included?', '21'], ['What is the total cost of 3 pens at 4.50 each?', '13.50']]) {
      for (const mode of ['check-my-work', 'full-explanation'] as const) {
        const r = await analyze(lines, mode);
        assert.equal(r.status, 'unsupported', `${lines.join(' / ')} (${mode}): ${r.status} ${r.answer?.text}`);
        assert.match(r.reason ?? '', /line 1/i, lines.join(' / '));
        assert.equal(await verifiedOf(lines, mode), false, lines.join(' / '));
      }
    }
  });
  test('an answer "x = 8" under an equation that could not be read is never solved as the question', async () => {
    // Before, "Solve |x - 3| = 5" (bars are not read from handwriting) then "x = 8" was answered "x = 8",
    // labelled verified-exact: the student's line was solved as if it were the question (x = -2 or 8).
    for (const lines of [['Solve |x - 3| = 5', 'x = 8'], ['Solve |x - 3| = 5', 'Answer: x = 8'], ['Solve |x - 3| = 5', 'x = 8', 'x = -2']]) {
      for (const mode of ['check-my-work', 'full-explanation'] as const) {
        const r = await analyze(lines, mode);
        assert.notEqual(r.status, 'solved', `${lines.join(' / ')} (${mode}): ${r.answer?.text}`);
        assert.match(r.reason ?? '', /line 1/i, lines.join(' / '));
        assert.equal(await verifiedOf(lines, mode), false, lines.join(' / '));
      }
    }
    const abs = await analyze(['Solve abs(x - 3) = 5', 'x = 8']);
    assert.equal(abs.answer?.text, 'x = -2 or x = 8');
  });
  test('a calculation under an unreadable question is evaluated as written, and says the question was not read', async () => {
    const r = await analyze(['What is the total cost of 3 pens at 4.50 each?', '3 × 4.50'], 'full-explanation');
    assert.equal(r.answer?.text, '27/2', `${r.status} ${r.answer?.text ?? r.reason}`);
    assert.ok(r.notices.some((n) => /Line 1 could not be read/.test(n)), JSON.stringify(r.notices));
  });
  test('controls: a readable question with the student\'s value, and a value alone, are unchanged', async () => {
    const ok = await analyze(['Evaluate 3/4 + 1/6', '11/12']);
    assert.equal(ok.work?.status, 'correct');
    assert.equal((await analyze(['25'], 'full-explanation')).answer?.text, '25');
    assert.equal((await analyze(['Work this out:', '3 + 4'], 'full-explanation')).answer?.text, '7');
  });
});
