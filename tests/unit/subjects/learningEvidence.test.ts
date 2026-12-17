// Agent 3 P3: structured learning evidence for Agent 4, inside the existing signal (signalVersion 2,
// no field removed or retyped), and a defence-in-depth screen on the hints a hint section shows.
// - evidenceLabel: the evidence label beside the category (Agent 4 asked for it: category 'checked'
//   alone does not say whether the result was verified).
// - workSteps: how many of the student's lines were judged right, wrong, or not judged.
// - errors and misconceptions are capped at the documented 12; a limitation says when some were left out.
// - A hint shown while the answer is withheld never states a value of the answer that the question does
//   not give (small whole numbers such as "set x = 0" are method words; the learning ladder stays stricter).
// Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../src/subjects/math/solver.ts';
import { learningSignal } from '../../../src/subjects/math/shared/learning.ts';
import { renderResult } from '../../../src/subjects/math/shared/render.ts';
import { baseResult } from '../../../src/subjects/math/shared/result.ts';
import type { ErrorFinding } from '../../../src/subjects/math/shared/result.ts';
import { request, signal } from '../../fixtures/subjects/requests.ts';
import type { StudyMode } from '../../../src/contracts/index.ts';

const m = createMathSolver();
const analyze = (lines: string[], mode: StudyMode = 'check-my-work') => m.analyze(request(lines, { subject: 'mathematics', mode, hintsFirst: false }), signal());

describe('learning signal: evidence label and work steps', () => {
  test('the label is given beside the category', async () => {
    const solved = learningSignal(await analyze(['Solve 2x + 3 = 7'], 'full-explanation'));
    assert.equal(solved.evidenceLabel, 'verified-exact');
    assert.equal(solved.evidenceCategory, 'exact');
    // A proven mistake ('certain' finding) fails the check; a mistake whose cause is only 'likely' is 'unverified'.
    const wrong = learningSignal(await analyze(['Simplify (x^2 - 9)/(x - 3) = x + 4']));
    assert.equal(wrong.evidenceLabel, 'failed');
    assert.equal(learningSignal(await analyze(['Solve 2x + 3 = 7', '2x = 10', 'x = 5'])).evidenceLabel, 'unverified');
  });
  test('the student\'s lines are counted as judged right, wrong or not judged', async () => {
    const s = learningSignal(await analyze(['Solve 2x + 3 = 7', '2x = 10', 'x = 5']));
    assert.ok(s.workSteps !== undefined);
    assert.equal(s.workSteps!.wrong >= 1, true);
    assert.equal(s.workSteps!.right + s.workSteps!.wrong + s.workSteps!.unjudged > 1, true);
    const right = learningSignal(await analyze(['Solve 2x + 3 = 7', '2x = 4', 'x = 2']));
    assert.deepEqual({ wrong: right.workSteps!.wrong, unjudged: right.workSteps!.unjudged }, { wrong: 0, unjudged: 0 });
    // No student work: no work steps.
    assert.equal(learningSignal(await analyze(['Solve 2x + 3 = 7'], 'full-explanation')).workSteps, undefined);
  });
  test('errors are capped at the documented 12, and the cap is stated', () => {
    const r = baseResult('mathematics', 'linear-equation');
    r.status = 'checked';
    const f = (i: number): ErrorFinding => ({ kind: 'arithmetic', step: i + 1, stepText: `line ${i + 1}`, confidence: 'certain', issue: 'An arithmetic slip.', why: 'Recalculate.', correction: 'x = 1', hint: 'Check the arithmetic.' });
    r.work = { status: 'incorrect', findings: Array.from({ length: 20 }, (_, i) => f(i)), checkedSteps: [] };
    const s = learningSignal(r);
    assert.equal(s.reasoningErrors.length, 12);
    assert.ok(s.limitations.some((l) => /12/.test(l)));
    // The counts by class still cover every finding.
    assert.equal(s.errorClasses.calculation, 20);
  });
});

describe('hints shown while the answer is withheld', () => {
  const synthetic = (hints: string[]) => {
    const r = baseResult('mathematics', 'linear-equation');
    r.status = 'solved';
    r.interpretation = 'Solve 3x = 21';
    r.answer = { text: 'x = 7' };
    r.verification = { method: 'Exact substitution into the original equation', passed: true, detail: '3 × 7 = 21 ✓' };
    r.hints = hints;
    return r;
  };
  const hintsOf = (out: ReturnType<typeof renderResult>) => out.sections.find((s) => s.heading === 'Hints')?.text ?? '';
  test('a hint that states the answer is not shown', () => {
    const out = renderResult(synthetic(['Divide both sides by 3.', 'So x = 7.']), { mode: 'hint', detail: 'detailed', hintsFirst: true });
    assert.match(hintsOf(out), /Divide both sides by 3/);
    assert.doesNotMatch(hintsOf(out), /7/);
    assert.match(hintsOf(out), /^Hint 1: /);
  });
  test('small whole numbers used as method words stay', () => {
    const r = synthetic(['Set the right-hand side to 0 first.', 'Divide both sides by 3.']);
    const out = renderResult(r, { mode: 'tutor', detail: 'detailed', hintsFirst: true });
    assert.match(hintsOf(out), /to 0 first/);
  });
  test('when every hint would state the answer, a general hint with no values is shown instead', async () => {
    const r = await analyze(['Convert 1 radian to degrees'], 'hint');
    const out = renderResult(r, { mode: 'hint', detail: 'detailed', hintsFirst: true });
    assert.match(hintsOf(out), /^Hint 1: \D+$/);
  });
  test('engine hints for intercepts are still shown', async () => {
    const r = await analyze(['Find the vertex and intercepts of y = x^2 + 1'], 'hint');
    const out = renderResult(r, { mode: 'hint', detail: 'detailed', hintsFirst: true });
    assert.match(hintsOf(out), /Set x = 0 for the y-intercept/);
  });
});
