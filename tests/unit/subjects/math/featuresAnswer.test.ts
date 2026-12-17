// Agent 3 P2: the student's answer to a features question ("Find the vertex and intercepts of
// y = x^2 + 1", then "vertex (0, 1); axis of symmetry x = 0; …") is compared feature by feature with
// the features worked out from the question alone. Before, the points in the answer were read as a new
// question: "the slope of the line through (0, 1) and (0, 2)" was answered and labelled verified-exact,
// and a right answer was refused ("The two points are the same").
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

const PARABOLA = 'Find the vertex and intercepts of y = x^2 + 1';
const LINE = 'Find the slope and intercepts of 2x + 3y = 6';

describe('a features answer under a features question', () => {
  test('a right answer is correct, and the question is the one answered', async () => {
    const r = await analyze([PARABOLA, 'vertex (0, 1); axis of symmetry x = 0; opens upward; y-intercept (0, 1); x-intercepts none']);
    assert.equal(r.status, 'checked');
    assert.equal(r.task, 'quadratic-features');
    assert.equal(r.work?.status, 'correct');
    assert.match(r.answer?.text ?? '', /^vertex \(0, 1\)/);
    assert.equal(await work([LINE, 'slope -2/3; y-intercept (0, 2); x-intercept (3, 0); equation y = -(2/3)x + 2']), 'correct');
  });
  test('a wrong feature is marked, never read as a new question', async () => {
    const r = await analyze([PARABOLA, 'vertex (0, 1); axis of symmetry x = 0; opens upward; y-intercept (0, 2); x-intercepts none']);
    assert.equal(r.status, 'checked');
    assert.equal(r.task, 'quadratic-features');
    assert.equal(r.work?.status, 'incorrect');
    assert.equal(r.work?.findings.length, 1);
    assert.match(r.work?.findings[0]?.issue ?? '', /y-intercept/);
    assert.equal(r.work?.checkedSteps.find((c) => /^y-intercept/.test(c.line))?.ok, false);
    assert.equal(r.work?.checkedSteps.find((c) => /^vertex/.test(c.line))?.ok, true);
    const line = await analyze([LINE, 'slope -2/3; y-intercept (0, 2); x-intercept (3, 0); equation y = -(2/3)x + 3']);
    assert.equal(line.task, 'line-features');
    assert.equal(line.work?.status, 'incorrect');
    assert.match(line.work?.findings[0]?.issue ?? '', /equation/);
  });
  test('other ways of writing the features are read', async () => {
    assert.equal(await work([PARABOLA, 'Vertex: (0, 1)', 'AOS: x = 0', 'opens up', 'y-int = 1', 'x-int: none']), 'correct');
    assert.equal(await work(['Find the vertex and x-intercepts of y = x^2 - 2', 'vertex (0, -2); x-intercepts (-1.41, 0) and (1.41, 0)']), 'correct');
    assert.equal(await work(['Find the vertex and x-intercepts of y = x^2 - 2', 'vertex (0, -2); x-intercepts (-1.4, 0) and (1.5, 0)']), 'incorrect');
    assert.equal(await work([LINE, 'slope = -2/3, y-intercept = 2, x-intercept = 3']), 'correct');
    assert.equal(await work([LINE, 'slope -2/3; equation 2x + 3y = 6; y-intercept (0, 2); x-intercept (3, 0)']), 'correct');
  });
  test('a feature the question asks for and the answer leaves out is pointed out', async () => {
    const r = await analyze([PARABOLA, 'vertex (0, 1); y-intercept (0, 1)']);
    assert.equal(r.work?.status, 'incorrect');
    assert.match(r.work?.findings[0]?.issue ?? '', /x-intercepts/);
  });
  test('a slope question with the student\'s slope and equation', async () => {
    assert.equal(await work(['Find the slope of the line through (1, 2) and (3, 6)', 'slope 2; y = 2x']), 'correct');
    assert.equal(await work(['Find the slope of the line through (1, 2) and (3, 6)', 'slope 2; y = 2x + 1']), 'incorrect');
    assert.equal(await work(['Find the slope of the line through (1, 2) and (3, 6)', 'slope = 3']), 'incorrect');
  });
  test('the opening direction of a parabola', async () => {
    assert.equal(await work(['Find the vertex of y = -x^2 + 4x', 'vertex (2, 4); opens downward']), 'correct');
    assert.equal(await work(['Find the vertex of y = -x^2 + 4x', 'vertex (2, 4); opens upward']), 'incorrect');
  });
  test('intercepts written with roots or ± are read', async () => {
    const r = await analyze(['Find the x-intercepts of y = x^2 - 2'], 'full-explanation');
    assert.match(r.answer?.text ?? '', /x-intercepts \(-√2, 0\) and \(√2, 0\)/);
    assert.equal(await work(['Find the x-intercepts of y = x^2 - 2', 'x-intercepts ±√2']), 'correct');
    assert.equal(await work(['Find the x-intercepts of y = x^2 - 2', 'x-intercepts (-√2, 0) and (√2, 0)']), 'correct');
    assert.equal(await work(['Find the x-intercepts of y = x^2 - 2', 'x-intercepts ±2']), 'incorrect');
    assert.equal(await work(['Find the x- and y-intercepts of 2x + 3y = 6', 'x-intercept (3, 0); y-intercept (0, 2)']), 'correct');
  });
  test('a rounded value is right at the precision written, never a guess beyond it', async () => {
    assert.equal(await work([LINE, 'slope -0.67; y-intercept (0, 2); x-intercept (3, 0)']), 'correct');
    assert.equal(await work([LINE, 'slope -0.6; y-intercept (0, 2); x-intercept (3, 0)']), 'incorrect');
  });
});

describe('what is not a features answer is left as it was', () => {
  test('a features question alone is still solved', async () => {
    const r = await analyze([PARABOLA], 'full-explanation');
    assert.equal(r.status, 'solved');
    assert.equal(r.task, 'quadratic-features');
  });
  test('a second line that continues the question is not taken as an answer', async () => {
    const r = await analyze(['Find the slope of the line through', '(1, 2) and (3, 6)'], 'full-explanation');
    assert.equal(r.status, 'solved');
    assert.equal(r.task, 'two-point-slope');
  });
  test('a parabola\'s features written alone are never answered as the slope through two of its points', async () => {
    for (const line of ['vertex (0, 1); axis of symmetry x = 0; opens upward; y-intercept (0, 2); x-intercepts none', 'vertex (0, 1); y-intercept (0, 1)']) {
      const r = await analyze([line], 'full-explanation');
      assert.notEqual(r.task, 'two-point-slope', line);
      assert.notEqual(r.status, 'solved', line);
    }
    // A slope question that names intercepts still works.
    const s = await analyze(['Find the slope and y-intercept of the line through (1, 2) and (3, 6)'], 'full-explanation');
    assert.equal(s.task, 'two-point-slope');
  });
  test('a solve question with a "roots" line is not judged as features', async () => {
    const r = await analyze(['Solve x^2 - 5x + 6 = 0', 'roots x = 2 and x = 3']);
    assert.notEqual(r.task, 'quadratic-features');
  });
});
