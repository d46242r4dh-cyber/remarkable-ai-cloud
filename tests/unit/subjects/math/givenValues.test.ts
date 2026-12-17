// Agent 3 P2: values given for an expression's letters ("a = 2, b = 5" on a line of their own) are
// substituted into the expression, never solved as a system of equations; the student's working
// under them is checked against the expression's value; an expression asked for beside a system is
// evaluated at the system's solution, never dropped. Expected values worked by hand. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';
import type { StudyMode } from '../../../../src/contracts/index.ts';

const m = createMathSolver();
const req = (lines: string[], mode: StudyMode) => request(lines, { subject: 'mathematics', mode, hintsFirst: false });
const analyze = (lines: string[], mode: StudyMode = 'full-explanation') => m.analyze(req(lines, mode), signal());
const VERIFIED = /^verified/;

describe('values given several to a line are substituted, never solved as a system', () => {
  // 2a + 3b with a = 2, b = 5: 4 + 15 = 19.
  test('2a + 3b with "a = 2, b = 5" (comma, "and", ";", either order) is 19, not "a = 2, b = 5"', async () => {
    for (const lines of [['Evaluate 2a + 3b', 'a = 2, b = 5'], ['What is 2a + 3b', 'a = 2, b = 5'], ['a = 2, b = 5', 'Find 2a + 3b'],
      ['Find the value of 2a + 3b', 'a = 2 and b = 5'], ['Evaluate 2a + 3b', 'a = 2; b = 5'], ['Evaluate 2a + 3b', 'a = 2, b = 5.']]) {
      const r = await analyze(lines);
      assert.equal(r.status, 'solved', `${lines.join(' / ')}: ${r.status} ${r.answer?.text ?? r.reason}`);
      assert.equal(r.answer?.text, '19', lines.join(' / '));
      assert.notEqual(r.task, 'linear-system', lines.join(' / '));
    }
  });
  test('a line of values that starts with "when", "where", "if" or "given" is read the same way', async () => {
    for (const lines of [['Evaluate 2a + 3b', 'when a = 2 and b = 5'], ['Evaluate 2a + 3b', 'where a = 2, b = 5'], ['Evaluate 2a + 3b', 'if a = 2 and b = 5'], ['Evaluate 2a + 3b', 'given a = 2; b = 5']]) {
      const r = await analyze(lines);
      assert.equal(r.answer?.text, '19', `${lines.join(' / ')}: ${r.status} ${r.answer?.text ?? r.reason}`);
    }
    assert.equal((await analyze(['Evaluate 2x + 3', 'when x = 4'])).answer?.text, '11');
  });
  test('negative and fractional values: x² + y with x = −2, y = 1/2 is 9/2', async () => {
    const r = await analyze(['Evaluate x^2 + y', 'x = -2, y = 1/2']);
    assert.equal(r.answer?.text, '9/2', `${r.status} ${r.answer?.text ?? r.reason}`);
    assert.match(r.evidence?.label ?? '', VERIFIED);
  });
  test('the given-value rules still apply: an unused, a missing and a repeated value are asked about', async () => {
    const unused = await analyze(['Evaluate 2a + 3b', 'a = 2, c = 5']);
    assert.equal(unused.status, 'ambiguous', `${unused.status} ${unused.answer?.text}`);
    assert.match(unused.reason ?? '', /\bc\b/);
    const twice = await analyze(['Evaluate 2a + 3b', 'a = 2, a = 5']);
    assert.equal(twice.status, 'ambiguous', `${twice.status} ${twice.answer?.text}`);
    assert.match(twice.reason ?? '', /Two values are given for a/);
  });
  test('values for ONE letter under "roots" or "factor" ("x = 2, x = 3") are an answer set, never solved as "x = 3"', async () => {
    for (const lines of [['Find the roots of x^2 - 5x + 6', 'x = 2, x = 3'], ['Factor x^2 - 5x + 6', 'x = 2, x = 3']]) {
      for (const mode of ['check-my-work', 'full-explanation'] as const) {
        const r = await analyze(lines, mode);
        assert.doesNotMatch(r.answer?.text ?? '', /^x = [23]$|no solution/, `${lines.join(' / ')} (${mode}): ${r.answer?.text}`);
        const or = await analyze([lines[0]!, 'x = 2 or x = 3'], mode);
        assert.equal(r.status, or.status, `${lines.join(' / ')} (${mode}): read like "x = 2 or x = 3"`);
        assert.equal(r.answer?.text, or.answer?.text, lines.join(' / '));
      }
    }
  });
  test('controls: systems, and a student\'s values under a system, are unchanged', async () => {
    for (const lines of [['Solve x + y = 5, x - y = 1'], ['x + y = 5, x - y = 1'], ['Solve the system', 'x + y = 5, x - y = 1'], ['Solve simultaneously', 'x + y = 5', 'x - y = 1']]) {
      assert.equal((await analyze(lines)).answer?.text, 'x = 3, y = 2', lines.join(' / '));
    }
    const own = await analyze(['x + y = 5', 'x - y = 1', 'x = 3, y = 2'], 'check-my-work');
    assert.equal(own.work?.status, 'correct');
  });
});

describe('the student\'s working under given values is checked against the expression\'s value', () => {
  test('a right value is confirmed, whatever the layout (x + y = 5 with x = 2, y = 3; 2a + 3b = 19)', async () => {
    for (const lines of [['Evaluate x + y', 'x = 2, y = 3', 'x + y = 5'], ['Evaluate x + y', 'x = 2', 'y = 3', 'x + y = 5'], ['Evaluate x + y', 'x = 2, y = 3', '= 5'],
      ['Evaluate 2a + 3b', 'a = 2, b = 5', '2(2) + 3(5) = 19'], ['Evaluate 2a + 3b', 'a = 2, b = 5', '19'], ['Evaluate 2a + 3b', 'a = 2', 'b = 5', '= 4 + 15', '= 19']]) {
      for (const mode of ['check-my-work', 'full-explanation'] as const) {
        const r = await analyze(lines, mode);
        assert.equal(r.status, 'checked', `${lines.join(' / ')} (${mode}): ${r.status} ${r.task} ${r.answer?.text ?? r.reason}`);
        assert.equal(r.work?.status, 'correct', `${lines.join(' / ')} (${mode}): ${JSON.stringify(r.work?.findings.map((f) => f.issue))}`);
        assert.ok(!/system/.test(r.task), `${lines.join(' / ')}: never solved as a system (${r.task})`);
      }
    }
  });
  test('a wrong value is an arithmetic mistake with the right value — never "no solution" or a system', async () => {
    for (const [lines, right] of [[['Evaluate 2a + 3b', 'a = 2, b = 5', '2(2) + 3(5) = 18'], /= 19$/], [['Evaluate x + y', 'x = 2, y = 3', 'x + y = 6'], /= 5$/],
      [['Evaluate x + y', 'x = 2, y = 3', '6'], /= 5$/], [['Evaluate x + y', 'x = 2', 'y = 3', '= 6'], /= 5$/]] as const) {
      const r = await analyze([...lines], 'check-my-work');
      assert.equal(r.status, 'checked', `${lines.join(' / ')}: ${r.status} ${r.task} ${r.answer?.text ?? r.reason}`);
      assert.equal(r.work?.status, 'incorrect', lines.join(' / '));
      assert.doesNotMatch(r.answer?.text ?? '', /no solution|x = 2, y = 3|a = 2, b = 5/, lines.join(' / '));
      assert.match(r.answer?.text ?? '', right, `${lines.join(' / ')}: ${r.answer?.text}`);
      assert.doesNotMatch(r.evidence?.label ?? '', VERIFIED, lines.join(' / '));
      assert.ok(r.notices.some((n) => /given values/i.test(n)), `${lines.join(' / ')}: ${JSON.stringify(r.notices)}`);
    }
  });
});

describe('an expression asked for beside a system is evaluated at its solution, never dropped', () => {
  // x + 2y = 7 and x − y = 1: y = 2, x = 3; so x + y = 5 and xy = 6.
  test('Find x + y with x + 2y = 7 and x − y = 1 is x + y = 5 (one equation per line, or both on one line)', async () => {
    for (const lines of [['Find x + y', 'x + 2y = 7', 'x - y = 1'], ['x + 2y = 7', 'x - y = 1', 'Find x + y'], ['Find x + y', 'x + 2y = 7, x - y = 1'], ['Evaluate x + y', 'x + 2y = 7', 'x - y = 1']]) {
      const r = await analyze(lines);
      assert.equal(r.status, 'solved', `${lines.join(' / ')}: ${r.status} ${r.answer?.text ?? r.reason}`);
      assert.equal(r.answer?.text, 'x + y = 5', lines.join(' / '));
      assert.match(r.evidence?.label ?? '', VERIFIED, lines.join(' / '));
      assert.ok(r.steps.some((s) => /x = 3, y = 2/.test(`${s.text} ${s.math ?? ''}`)), `${lines.join(' / ')}: the system's solution is shown`);
    }
    const p = await analyze(['Find xy', 'x + 2y = 7', 'x - y = 1']);
    assert.equal(p.answer?.text, 'x × y = 6', `${p.status} ${p.answer?.text ?? p.reason}`);
  });
  test('a system without a single solution leaves the expression unanswered, and says so', async () => {
    // x + y = 1 and 2x + 2y = 3 have no common solution.
    const r = await analyze(['Find x - y', 'x + y = 1', '2x + 2y = 3']);
    assert.notEqual(r.status, 'solved', `${r.status} ${r.answer?.text}`);
    assert.match(r.reason ?? '', /x - y|x − y/);
  });
  test('controls: "Find x" or "the values of x and y" with a system is the system\'s solution', async () => {
    for (const lines of [['Find x', 'x + 2y = 7', 'x - y = 1'], ['Find the values of x and y', 'x + 2y = 7', 'x - y = 1'], ['Solve for x and y', 'x + 2y = 7', 'x - y = 1']]) {
      assert.equal((await analyze(lines)).answer?.text, 'x = 3, y = 2', lines.join(' / '));
    }
  });
});
