// Agent 3: mathematical error detection on synthetic student work.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { checkWork, verifyAnswer } from '../../../../src/subjects/math/check.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const check = (lines: string[], intent?: 'simplify' | 'solve') => checkWork(lines, new Budget(), intent);

describe('arithmetic checking', () => {
  test('correct arithmetic is confirmed', () => {
    const r = check(['3 + 4 * 2 = 3 + 8 = 11']);
    assert.equal(r.status, 'correct');
    assert.equal(r.findings.length, 0);
  });

  test('order-of-operations mistake is identified with all five parts', () => {
    const r = check(['3 + 4 * 2 = 7 * 2 = 14']);
    assert.equal(r.status, 'incorrect');
    const f = r.findings[0]!;
    assert.equal(f.kind, 'order-of-operations');
    assert.equal(f.step, 1);
    for (const k of ['issue', 'why', 'correction', 'hint'] as const) assert.ok(f[k].length > 10, k);
    assert.equal(f.confidence, 'likely');
  });

  test('plain arithmetic slip', () => {
    const r = check(['12 * 3 = 38']);
    assert.equal(r.findings[0]!.kind, 'arithmetic');
    assert.match(r.findings[0]!.correction, /36/);
  });

  test('fraction and negative-number slips', () => {
    assert.equal(check(['1/2 + 1/3 = 2/5']).status, 'incorrect');
    assert.equal(check(['-3 * -4 = -12']).findings[0]!.kind, 'sign');
  });

  test('invalid operations are reported', () => {
    const r = check(['6 / 0 = 0']);
    assert.equal(r.findings[0]!.kind, 'invalid-operation');
  });
});

describe('algebraic simplification chains', () => {
  test('a distribution mistake is found with a counterexample', () => {
    const r = check(['2(x + 3) = 2x + 3'], 'simplify');
    assert.equal(r.status, 'incorrect');
    assert.match(r.findings[0]!.why, /x = /);
  });

  test('correct expansion over several lines', () => {
    const r = check(['(x + 2)(x + 3)', '= x^2 + 3x + 2x + 6', '= x^2 + 5x + 6']);
    assert.equal(r.status, 'correct');
  });

  test('sign error in a term', () => {
    const r = check(['(x - 2)(x + 5) = x^2 + 3x + 10'], 'simplify');
    assert.equal(r.findings[0]!.kind, 'sign');
  });
});

describe('equation-solving steps', () => {
  test('a correct solution', () => {
    const r = check(['2x + 3 = 11', '2x = 8', 'x = 4']);
    assert.equal(r.status, 'correct');
    assert.deepEqual(r.checkedSteps.map((s) => s.ok), [true, true, true]);
  });

  test('a sign error when moving a term', () => {
    const r = check(['2x + 3 = 11', '2x = 11 + 3', 'x = 7']);
    assert.equal(r.status, 'incorrect');
    const f = r.findings[0]!;
    assert.equal(f.kind, 'sign');
    assert.equal(f.step, 2);
    assert.match(f.hint, /opposite/i);
  });

  test('an operation applied to one side only', () => {
    const r = check(['3x + 5 = 20', '3x = 20', 'x = 20/3']);
    assert.equal(r.findings[0]!.kind, 'one-sided-operation');
    assert.equal(r.findings[0]!.step, 2);
  });

  test('a division slip', () => {
    const r = check(['2x + 3 = 11', '2x = 8', 'x = 6']);
    const f = r.findings[0]!;
    assert.equal(f.step, 3);
    assert.equal(f.kind, 'arithmetic');
    assert.match(f.correction, /x = 4/);
  });

  test('dividing by the variable loses a solution', () => {
    const r = check(['x^2 = 3x', 'x = 3']);
    assert.equal(r.findings[0]!.kind, 'invalid-operation');
    assert.match(r.findings[0]!.why, /x = 0/);
  });

  test('a valid but different route is accepted', () => {
    const r = check(['x^2 - 5x + 6 = 0', '(x - 2)(x - 3) = 0', 'x = 2']);
    // x = 2 alone is incomplete: the final answer misses a root.
    assert.equal(r.status, 'incorrect');
    assert.equal(r.findings[0]!.kind, 'final-answer');
  });
});

describe('ambiguity and unreadable work', () => {
  test('an unreadable step stops checking without claiming an error', () => {
    const r = check(['2x + 3 = 11', '2x = 8 ????', 'x = 4']);
    assert.equal(r.status, 'unverifiable');
    assert.equal(r.findings.length, 0);
    assert.equal(r.checkedSteps[1]!.ok, null);
  });

  test('a single equation with variables is not judged without an intent', () => {
    assert.equal(check(['2(x + 3) = 2x + 3']).status, 'unverifiable');
  });
});

describe('answer verification', () => {
  test('substitutes a student answer into the original equation', () => {
    assert.equal(verifyAnswer('2x + 3 = 11', 'x = 4', new Budget()).correct, true);
    const wrong = verifyAnswer('2x + 3 = 11', 'x = 5', new Budget());
    assert.equal(wrong.correct, false);
    assert.match(wrong.detail, /13/);
  });
});
