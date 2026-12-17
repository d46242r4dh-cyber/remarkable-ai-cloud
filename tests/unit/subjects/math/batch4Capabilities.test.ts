// Agent 3 Batch 4 (C): new mathematics capabilities. Every expected value is derived by hand in the
// comment beside it, never copied from the engine. Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';
import type { StudyMode } from '../../../../src/contracts/index.ts';

const m = createMathSolver();
const analyze = (lines: string[], mode: StudyMode = 'full-explanation') => m.analyze(request(lines, { mode, hintsFirst: false }), signal());

describe('absolute-value equations (abs() notation)', () => {
  test('abs(x − 2) = 5: x − 2 = ±5 → x = −3 or x = 7', async () => {
    const r = await analyze(['Solve abs(x - 2) = 5']);
    assert.equal(r.answer?.text, 'x = -3 or x = 7');
    assert.equal(r.verification?.passed, true);
  });
  test('abs(2x + 1) = x + 5: 2x+1 = x+5 → 4; 2x+1 = −x−5 → −2 (both have x+5 ≥ 0)', async () => {
    assert.equal((await analyze(['Solve abs(2x + 1) = x + 5'])).answer?.text, 'x = -2 or x = 4');
  });
  test('abs(x) = x − 4: candidates x = 2 (x = x−4 impossible; −x = x−4 → 2) is extraneous (|2| ≠ −2)', async () => {
    const r = await analyze(['Solve abs(x) = x - 4']);
    assert.equal(r.answer?.text, 'no solution');
    assert.match(r.notices.join(' '), /extraneous/i);
  });
  test('abs(x + 1) = −3: an absolute value is never negative → no solution', async () => {
    assert.equal((await analyze(['Solve abs(x + 1) = -3'])).answer?.text, 'no solution');
  });
  test('boundary: abs(x − 4) = 0 has the single solution x = 4', async () => {
    assert.equal((await analyze(['Solve abs(x - 4) = 0'])).answer?.text, 'x = 4');
  });
  test('2·abs(x) + 1 = 7: |x| = 3 → x = ±3', async () => {
    assert.equal((await analyze(['Solve 2abs(x) + 1 = 7'])).answer?.text, 'x = -3 or x = 3');
  });
  test('check-my-work: a missing negative case is reported', async () => {
    const r = await analyze(['Solve abs(x - 2) = 5', 'My answer: x = 7'], 'check-my-work');
    assert.equal(r.work?.status, 'incorrect');
  });
  test('bar notation stays refused pending Agent 9 coordination (handwritten bars are ambiguous)', async () => {
    const r = await analyze(['Solve |x - 2| = 5']);
    assert.ok(['unsupported', 'ambiguous'].includes(r.status)); assert.equal(r.answer, undefined);
    assert.match(r.reason ?? '', /abs\(/);
  });
});

describe('absolute-value inequalities', () => {
  test('abs(2x + 1) < 7: −7 < 2x+1 < 7 → −4 < x < 3', async () => {
    const r = await analyze(['Solve abs(2x + 1) < 7']);
    assert.match(r.answer?.text ?? '', /\(-4, 3\)/);
    assert.equal(r.verification?.passed, true);
  });
  test('abs(x − 1) ≥ 2: x ≤ −1 or x ≥ 3', async () => {
    assert.match((await analyze(['Solve abs(x - 1) >= 2'])).answer?.text ?? '', /\(-∞, -1\] ∪ \[3, ∞\)/);
  });
  test('abs(x) < 0 has no solution; abs(x) ≥ 0 holds for every x', async () => {
    assert.match((await analyze(['Solve abs(x) < 0'])).answer?.text ?? '', /no real solution/);
    assert.match((await analyze(['Solve abs(x) >= 0'])).answer?.text ?? '', /all real numbers/);
  });
});

describe('optimization of a polynomial in one variable', () => {
  test('maximize x(10 − x): vertex at x = 5, maximum 25 — never answered as a simplification', async () => {
    const r = await analyze(['Maximize x(10 - x)']);
    assert.equal(r.task, 'optimization');
    assert.match(r.answer?.text ?? '', /maximum.*25.*x = 5/);
  });
  test('minimize x^2 − 6x + 13: (x − 3)² + 4 → minimum 4 at x = 3', async () => {
    assert.match((await analyze(['Find the minimum value of x^2 - 6x + 13'])).answer?.text ?? '', /minimum.*4.*x = 3/);
  });
  test('maximize x^2 (no maximum: unbounded above) is reported, not invented', async () => {
    const r = await analyze(['Maximize x^2']);
    assert.match(`${r.answer?.text ?? ''} ${r.reason ?? ''}`, /no maximum|unbounded|not bounded/i);
  });
  test('on a closed interval: maximize x^3 − 3x on [0, 2]: f(0)=0, f(1)=−2, f(2)=2 → maximum 2 at x = 2', async () => {
    assert.match((await analyze(['Maximize x^3 - 3x on [0, 2]'])).answer?.text ?? '', /maximum.*2.*x = 2/);
  });
});

describe('domain and range of functions (not the statistics "range")', () => {
  test('range of x^2 + 1 is y ≥ 1 — not the data range of a list', async () => {
    const r = await analyze(['Find the range of f(x) = x^2 + 1']);
    assert.match(r.answer?.text ?? '', /≥ 1|\[1, ∞\)/);
  });
  test('"find the range of x^2 + 1" (no list) is the function range too', async () => {
    const r = await analyze(['find the range of x^2 + 1']);
    assert.notEqual(r.task, 'statistics');
    assert.match(r.answer?.text ?? '', /≥ 1|\[1, ∞\)/);
  });
  test('the data range of a list is unchanged: range of 3, 9, 4 = 6', async () => {
    assert.match((await analyze(['Find the range of 3, 9, 4'])).answer?.text ?? '', /6/);
  });
  test('domain of 1/(x − 3): all real x except 3', async () => {
    assert.match((await analyze(['Find the domain of 1/(x - 3)'])).answer?.text ?? '', /x ≠ 3|\(-∞, 3\) ∪ \(3, ∞\)/);
  });
  test('domain of sqrt(2x − 4): 2x − 4 ≥ 0 → x ≥ 2', async () => {
    assert.match((await analyze(['Find the domain of sqrt(2x - 4)'])).answer?.text ?? '', /x ≥ 2|\[2, ∞\)/);
  });
  test('range of −2x^2 + 8x: vertex (2, 8), opens down → y ≤ 8', async () => {
    assert.match((await analyze(['Find the range of f(x) = -2x^2 + 8x'])).answer?.text ?? '', /≤ 8|\(-∞, 8\]/);
  });
});

describe('asymptotes of rational functions', () => {
  test('(2x + 1)/(x − 3): vertical x = 3, horizontal y = 2 (ratio of leading coefficients)', async () => {
    const r = await analyze(['Find the asymptotes of (2x + 1)/(x - 3)']);
    assert.match(r.answer?.text ?? '', /x = 3/); assert.match(r.answer?.text ?? '', /y = 2/);
  });
  test('(x^2 − 1)/(x − 1) has a hole at x = 1, not a vertical asymptote', async () => {
    const r = await analyze(['Find the asymptotes of (x^2 - 1)/(x - 1)']);
    assert.doesNotMatch(r.answer?.text ?? '', /vertical asymptote x = 1/);
    assert.match(`${r.answer?.text} ${r.steps.map((s) => s.text).join(' ')}`, /hole|removable/i);
  });
  test('(x^2 + 1)/x: vertical x = 0, oblique y = x (x^2+1 = x·x + 1)', async () => {
    const r = await analyze(['Find the asymptotes of (x^2 + 1)/x']);
    assert.match(r.answer?.text ?? '', /x = 0/); assert.match(r.answer?.text ?? '', /y = x\b/);
  });
  test('3/(x^2 + 1): no vertical asymptote, horizontal y = 0', async () => {
    const r = await analyze(['Find the asymptotes of 3/(x^2 + 1)']);
    assert.match(r.answer?.text ?? '', /no vertical|vertical asymptotes: none/i); assert.match(r.answer?.text ?? '', /y = 0/);
  });
});
