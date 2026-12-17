// Agent 3 P4: in check-my-work, lines written under the question that could not be judged are said to be
// unchecked. Before, "Solve 2x + 3 = 11" then "x = four" (or a trig answer with an interval of its own, or
// "F = six newtons" under a physics question) gave the question's hints exactly as if nothing had been
// written under it, so a student could not tell that their line was never read. The notice names no
// value, so it cannot give the answer away; nothing else in the reply changes. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../src/subjects/math/solver.ts';
import { createPhysicsSolver } from '../../../src/subjects/physics/solver.ts';
import type { ScienceSolver } from '../../../src/subjects/math/solver.ts';
import { request, signal } from '../../fixtures/subjects/requests.ts';

const UNCHECKED = /Nothing written under the question was checked/;
const math = createMathSolver();
const physics = createPhysicsSolver();

async function reply(s: ScienceSolver, subject: 'mathematics' | 'physics', mode: 'check-my-work' | 'adaptive', lines: string[]) {
  const req = request(lines, { subject, mode, hintsFirst: false });
  const result = await s.analyze(req, signal());
  const rendered = await s.solve(req, signal());
  return { result, text: rendered.sections.map((x) => `${x.heading}: ${x.text}`).join('\n') };
}

describe('check-my-work: a line under the question that could not be judged is said to be unchecked', () => {
  test('maths: "x = four" under a linear equation', async () => {
    const { result, text } = await reply(math, 'mathematics', 'check-my-work', ['Solve 2x + 3 = 11', 'x = four']);
    assert.equal(result.status, 'solved');
    assert.equal(result.work, undefined);
    assert.match(text, UNCHECKED);
    assert.doesNotMatch(text, /x = 4\b/, 'the answer is still not shown');
  });

  test('maths: a trig answer written with an interval of its own', async () => {
    const { result, text } = await reply(math, 'mathematics', 'check-my-work', ['Solve sin x = 1/2 for 0 ≤ x < 360°', 'x = 30° (0 ≤ x ≤ 90°)']);
    assert.equal(result.work, undefined);
    assert.match(text, UNCHECKED);
    assert.doesNotMatch(text, /150/, 'the second solution is still not shown');
  });

  test('physics: "F = six newtons" under a force question', async () => {
    const { result, text } = await reply(physics, 'physics', 'check-my-work', ['A 2 kg mass accelerates at 3 m/s^2. Find the net force.', 'F = six newtons']);
    assert.equal(result.work, undefined);
    assert.match(text, UNCHECKED);
    assert.doesNotMatch(text, /\b6(\.0)? N\b/, 'the answer is still not shown');
  });
});

describe('unchanged: nothing written under the question, judged work, and other modes', () => {
  test('a question alone in check-my-work has no such notice', async () => {
    const { text } = await reply(math, 'mathematics', 'check-my-work', ['Solve 2x + 3 = 11']);
    assert.doesNotMatch(text, UNCHECKED);
  });

  test('a readable answer is judged, right or wrong, with no such notice', async () => {
    for (const [line, verdict] of [['x = 4', 'correct'], ['x = 5', 'incorrect']] as const) {
      const { result, text } = await reply(math, 'mathematics', 'check-my-work', ['Solve 2x + 3 = 11', line]);
      assert.equal(result.status, 'checked', line);
      assert.equal(result.work?.status, verdict, line);
      assert.doesNotMatch(text, UNCHECKED, line);
    }
  });

  test('in adaptive mode the question is answered as before, with no such notice', async () => {
    const { result, text } = await reply(math, 'mathematics', 'adaptive', ['Solve 2x + 3 = 11', 'x = four']);
    assert.equal(result.answer?.text, 'x = 4');
    assert.doesNotMatch(text, UNCHECKED);
  });
});
