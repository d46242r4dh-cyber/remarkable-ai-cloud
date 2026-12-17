// Agent 3 P2: a value of a function written under its definition ("f(x) = 2x + 1" then "f(3) = 7") is
// checked with the function's rule. Before, the two lines were solved as a nonlinear system in "f" and
// "x" ("x = 3, f = 7/3", labelled verified-exact); "f(3) = 2(3) + 1 = 7" was marked wrong; and with
// "Find f(3)" then "8", the student's 8 was "evaluated" and shown as the answer. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';
import type { StudyMode } from '../../../../src/contracts/index.ts';

const m = createMathSolver();
const req = (lines: string[], mode: StudyMode) => request(lines, { subject: 'mathematics', mode, hintsFirst: false });
const analyze = (lines: string[], mode: StudyMode = 'check-my-work') => m.analyze(req(lines, mode), signal());
const verifiedOf = async (lines: string[], mode: StudyMode = 'check-my-work') => (await m.solve(req(lines, mode), signal())).verified;
const work = async (lines: string[], mode: StudyMode = 'check-my-work') => { const r = await analyze(lines, mode); return `${r.work?.status ?? `none (${r.task} ${r.status}: ${r.answer?.text ?? r.reason})`}`; };

describe('a value of a function under its definition', () => {
  test('is checked with the rule, never solved as an equation in f and x', async () => {
    for (const mode of ['check-my-work', 'full-explanation'] as const) {
      assert.equal(await work(['f(x) = 2x + 1', 'f(3) = 7'], mode), 'correct', mode);
      assert.equal(await work(['f(x) = 2x + 1', 'f(3) = 8'], mode), 'incorrect', mode);
      assert.equal(await verifiedOf(['f(x) = 2x + 1', 'f(3) = 8'], mode), false, mode);
      assert.notEqual((await analyze(['f(x) = 2x + 1', 'f(3) = 7'], mode)).task, 'nonlinear-system', mode);
    }
    assert.equal(await work(['f(x) = x^2', 'f(2) = 4']), 'correct');
    assert.equal(await work(['g(t) = 3t - 4', 'g(5) = 11']), 'correct');
    assert.equal(await work(['f(x) = x^2 - 3x', 'f(-2) = -2']), 'incorrect');
  });
  test('working through the rule is checked line by line, and says the rule was used', async () => {
    assert.equal(await work(['f(x) = 2x + 1', 'f(3) = 2(3) + 1 = 7']), 'correct');
    assert.equal(await work(['f(x) = 2x + 1', 'f(3) = 2(3) + 1 = 6']), 'incorrect');
    const r = await analyze(['f(x) = 2x + 1', 'f(3) = 2(3) + 1 = 7']);
    assert.ok(r.notices.some((n) => /f\(3\)/.test(n) && /rule/.test(n)), JSON.stringify(r.notices));
    assert.ok(r.work?.checkedSteps.some((s) => s.line === 'f(3) = 2(3) + 1 = 7'), JSON.stringify(r.work?.checkedSteps));
  });
  test('the question with the student\'s answer under it', async () => {
    assert.equal(await work(['f(x) = 2x + 1', 'Find f(3)', '7']), 'correct');
    assert.equal(await work(['f(x) = 2x + 1', 'Find f(3)', '8']), 'incorrect');
    assert.equal(await work(['f(x) = 2x + 1', 'Find f(3)', 'f(3) = 7']), 'correct');
    assert.equal(await verifiedOf(['f(x) = 2x + 1', 'Find f(3)', '8']), false);
    const full = await analyze(['f(x) = 2x + 1', 'Find f(3)', '8'], 'full-explanation');
    assert.equal(full.answer?.text, 'f(3) = 7', JSON.stringify(full.answer));
  });
});

describe('a function that is not defined on the page', () => {
  test('is asked about, never read as a product ("f(3)" as f × 3)', async () => {
    for (const q of ['Find f(3)', 'find f(g(2))', 'Find g(2) + 1', 'Evaluate h(4)']) {
      const r = await analyze([q], 'full-explanation');
      assert.notEqual(r.status, 'solved', `${q}: ${r.answer?.text}`);
      assert.match(r.reason ?? '', /not defined/, q);
    }
  });
});

describe('a function defined in the same sentence as the question', () => {
  const ans = async (q: string) => { const r = await analyze([q], 'full-explanation'); return r.answer?.text ?? `[${r.status}: ${r.reason}]`; };
  test('the rule is read before the question', async () => {
    assert.equal(await ans('If f(x) = 2x + 1, find f(3)'), '7');
    assert.equal(await ans('Given f(x) = 2x + 1, find f(3)'), '7');
    assert.equal(await ans('f(x) = 2x + 1, find f(3)'), '7');
    assert.equal(await ans('Let f(x) = x^2 - 3x. Find f(-2).'), '10');
    assert.equal(await ans('If g(x) = 3x - 4, evaluate g(5)'), '11');
    assert.equal(await ans('For f(x) = x^2 + 1, find f(2) + f(3)'), '15');
    assert.equal(await ans('If f(x) = 2x + 1 and g(x) = x^2, find f(g(2))'), 'f(g(2)) = 9');
    assert.equal(await ans('If f(x) = 2x + 1, find f^-1(x)'), 'f⁻¹(x) = (1/2)x - 1/2');
  });
  test('the rule written after the question', async () => {
    assert.equal(await ans('Find f(3) if f(x) = 2x + 1'), '7');
    assert.equal(await ans('Evaluate g(5) for g(x) = 3x - 4'), '11');
  });
  test('the student\'s answer under it is checked', async () => {
    assert.equal(await work(['If f(x) = 2x + 1, find f(3)', '8']), 'incorrect');
    assert.equal(await work(['If f(x) = 2x + 1, find f(3)', '7']), 'correct');
  });
  test('control: a value given in the sentence is unchanged', async () => {
    assert.equal(await ans('If x = 3, evaluate x^2 + 1'), '10');
  });
});

describe('"f(x) = 7" under the rule of f', () => {
  test('is an equation to solve with the rule, never a second rule to graph', async () => {
    const ans = async (lines: string[]) => { const r = await analyze(lines, 'full-explanation'); return r.answer?.text ?? `[${r.status}: ${r.reason}]`; };
    assert.equal(await ans(['f(x) = 2x + 1', 'solve f(x) = 7']), 'x = 3');
    assert.equal(await ans(['f(x) = 2x + 1', 'f(x) = 7']), 'x = 3');
    assert.equal(await ans(['f(x) = x^2 - 4', 'solve f(x) = 0']), 'x = -2 or x = 2');
    assert.equal(await ans(['If f(x) = 2x + 1, solve f(x) = 7']), 'x = 3');
    assert.equal(await work(['f(x) = 2x + 1', 'f(x) = 7', '2x + 1 = 7', 'x = 3']), 'correct');
  });
  test('a second rule for the same letter is asked about', async () => {
    const r = await analyze(['f(x) = 2x + 1', 'f(x) = x^2'], 'full-explanation');
    assert.equal(r.status, 'ambiguous', `${r.status}: ${r.answer?.text}`);
    assert.match(r.reason ?? '', /defined twice/);
    assert.equal((await analyze(['f(x) = 2x + 1', 'f(x) = 2x + 1', 'find f(3)'], 'full-explanation')).answer?.text, '7');
  });
  test('other asks about the rule are not answered with a graph', async () => {
    for (const q of ['For f(x) = x^2 - 4x + 3, find the vertex', 'If f(x) = 3x - 2, find x when f(x) = 10']) {
      const r = await analyze([q], 'full-explanation');
      assert.doesNotMatch(r.answer?.text ?? '', /^Graph data/, q);
    }
  });
});

describe('controls', () => {
  test('evaluation, composition, graphs and systems without a function are unchanged', async () => {
    const ev = await analyze(['f(x) = 2x + 1', 'find f(3)'], 'full-explanation');
    assert.equal(ev.task, 'function-evaluation');
    assert.equal(ev.answer?.text, '7');
    assert.equal((await analyze(['f(x) = 2x + 1', 'g(x) = x^2', 'find f(g(2))'], 'full-explanation')).answer?.text, 'f(g(2)) = 9');
    assert.match((await analyze(['f(x) = 2x + 1'], 'full-explanation')).answer?.text ?? '', /^Graph data for f\(x\)/);
    const sys = await analyze(['y = x^2 - 1', 'y = x + 1'], 'full-explanation');
    assert.equal(sys.task, 'nonlinear-system');
    assert.equal(await work(['Evaluate 3/4 + 1/6', '11/12']), 'correct');
  });
});
