// Agent 3 Batch 3: bounded limits. Expected values are worked by hand in the comments, never
// taken from the engine. Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { parseLimitRequest } from '../../../../src/subjects/math/advanced/limits.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';
import type { StudyMode } from '../../../../src/contracts/index.ts';

const m = createMathSolver();
const analyze = (lines: string[], mode: StudyMode = 'full-explanation') => m.analyze(request(lines, { mode }), signal());
const solve = (lines: string[], mode: StudyMode = 'full-explanation') => m.solve(request(lines, { mode }), signal());
const text = (r: { sections: readonly { text: string }[] }) => r.sections.map((s) => s.text).join('\n');

describe('limits: grammar', () => {
  test('word form, arrow form, subscript form and one-sided marks', () => {
    assert.deepEqual(parseLimitRequest('Find the limit of x^2 as x approaches 3').side, 'both');
    assert.equal(parseLimitRequest('lim x->3 x^2').v, 'x');
    assert.equal(parseLimitRequest('lim_{t→0} t^2').v, 't');
    assert.equal(parseLimitRequest('limit of 1/x as x approaches 0 from the left').side, 'left');
    assert.equal(parseLimitRequest('lim x->0^+ 1/x').side, 'right');
    assert.equal(parseLimitRequest('limit of 1/x as x tends to infinity').target.kind, 'inf');
  });
});

describe('limits: exact values (by hand)', () => {
  const cases: [string, RegExp][] = [
    // (x²−4)/(x−2) = x+2 → 4
    ['Find the limit of (x^2-4)/(x-2) as x approaches 2', /lim = 4$/],
    // (x²−9)/(x−3) = x+3 → 6
    ['lim x->3 (x^2 - 9)/(x - 3)', /lim = 6$/],
    // (x³−1)/(x−1) = x²+x+1 → 3
    ['limit of (x^3-1)/(x-1) as x->1', /lim = 3$/],
    // (x²−2x+1)/(x²−1) = (x−1)/(x+1) → 0
    ['limit of (x^2-2x+1)/(x^2-1) as x approaches 1', /lim = 0$/],
    // direct substitution: 2·5 − 1 = 9
    ['limit of 2x - 1 as x approaches 5', /lim = 9$/],
    // (3x²+1)/(2x²−5): equal degrees → 3/2
    ['limit of (3x^2+1)/(2x^2-5) as x approaches infinity', /lim = 3\/2$/],
    // (x+1)/(x²+1): denominator degree higher → 0
    ['limit of (x+1)/(x^2+1) as x approaches -infinity', /lim = 0$/],
    // standard limits
    ['limit of sin(x)/x as x approaches 0', /lim = 1$/],
    ['limit of (1-cos(x))/x^2 as x -> 0', /lim = 1\/2$/],
    ['limit of (e^x - 1)/x as x approaches 0', /lim = 1$/],
    // √(x+2) at 1 → √3 (exact surd)
    ['limit of sqrt(x+2) as x approaches 1', /lim = √3$/],
    // x² + 1/x at 2 → 4 + 1/2 = 9/2
    ['limit of x^2 + 1/x as x approaches 2', /lim = 9\/2$/],
  ];
  for (const [q, want] of cases) test(q, async () => {
    const r = await analyze([q]);
    assert.equal(r.status, 'solved', r.reason); assert.match(r.answer!.text, want); assert.equal(r.verification!.passed, true);
  });
});

describe('limits: infinite and non-existent limits', () => {
  test('1/(x − 1) at 1: left −∞, right +∞, so the two-sided limit does not exist and no number is given', async () => {
    const r = await analyze(['Find the limit of 1/(x-1) as x approaches 1']);
    assert.match(r.answer!.text, /does not exist/); assert.match(r.answer!.text, /−∞/); assert.match(r.answer!.text, /\+∞/);
    assert.doesNotMatch(r.answer!.text, /lim = -?\d/);
  });
  test('one-sided: 1/(x − 1) from the right is +∞, from the left is −∞', async () => {
    assert.match((await analyze(['limit of 1/(x-1) as x approaches 1 from the right'])).answer!.text, /\+∞/);
    assert.match((await analyze(['limit of 1/(x-1) as x approaches 1 from the left'])).answer!.text, /−∞/);
  });
  test('1/(x − 1)² at 1 is +∞ from both sides (even multiplicity)', async () => {
    assert.match((await analyze(['limit of 1/(x-1)^2 as x approaches 1'])).answer!.text, /lim = \+∞/);
  });
  test('x³ − 2x at −∞ is −∞ (odd degree, positive leading coefficient)', async () => {
    assert.match((await analyze(['limit of x^3 - 2x as x approaches -infinity'])).answer!.text, /−∞/);
  });
});

describe('limits: refusals (never guessed)', () => {
  for (const q of ['limit of sin(1/x) as x approaches 0', 'limit of sin(x) as x approaches infinity', 'limit of x as y approaches', 'lim of nothing']) {
    test(q, async () => { const r = await analyze([q]); assert.ok(['unsupported', 'ambiguous'].includes(r.status), `${r.status} ${r.answer?.text}`); assert.equal(r.answer, undefined); });
  }
  test('an over-long expression is refused', async () => {
    const r = await analyze([`limit of ${'x+'.repeat(150)}x as x approaches 1`]);
    assert.notEqual(r.status, 'solved');
  });
});

describe('limits: checking student answers', () => {
  test('a correct claim (4) is accepted and a wrong one (0, from 0/0 read as 0) is flagged', async () => {
    assert.equal((await analyze(['Find the limit of (x^2-4)/(x-2) as x approaches 2', 'answer: 4'], 'check-my-work')).work!.status, 'correct');
    const r = await analyze(['Find the limit of (x^2-4)/(x-2) as x approaches 2', 'answer: 0'], 'check-my-work');
    assert.equal(r.work!.status, 'incorrect');
  });
  test('claiming a number for a limit that does not exist is flagged; "does not exist" is accepted', async () => {
    assert.equal((await analyze(['limit of 1/(x-1) as x approaches 1', 'answer: 0'], 'check-my-work')).work!.status, 'incorrect');
    assert.equal((await analyze(['limit of 1/(x-1) as x approaches 1', 'answer: does not exist'], 'check-my-work')).work!.status, 'correct');
  });
  test('hint mode does not reveal the limit value', async () => {
    const out = await solve(['Find the limit of (x^2-9)/(x-3) as x approaches 3'], 'hint');
    assert.doesNotMatch(text(out), /\b6\b/);
  });
});

describe('limits: no interference with other topics', () => {
  test('a speed limit in physics wording is not treated as a limit', async () => {
    const r = await analyze(['The speed limit is 30 m/s. Solve 2x + 3 = 11']);
    assert.notEqual(r.task, 'limit');
  });
});
