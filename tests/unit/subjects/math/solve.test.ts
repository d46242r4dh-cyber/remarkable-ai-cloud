// Agent 3: equation and system solving with verification (synthetic inputs).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStatement } from '../../../../src/subjects/math/parser.ts';
import { solveEquation, solveSystem, formatRoots } from '../../../../src/subjects/math/solve.ts';
import { Budget, UnsupportedError, LimitError } from '../../../../src/subjects/math/shared/limits.ts';

function eqn(s: string) {
  const st = parseStatement(s);
  if (st.kind !== 'equation') throw new Error('not an equation');
  return st;
}
const solve = (s: string, target?: string) => { const e = eqn(s); return solveEquation(e.lhs, e.rhs, new Budget(), target); };

describe('linear equations', () => {
  test('solves with balanced steps and verifies by substitution', () => {
    const r = solve('2x + 3 = 11');
    assert.equal(r.kind, 'linear');
    assert.equal(formatRoots(r), 'x = 4');
    assert.equal(r.verified, true);
    const texts = r.steps.map((s) => s.text).join('\n');
    assert.match(texts, /Subtract 3 from both sides/);
    assert.match(texts, /Divide both sides by 2/);
  });

  test('variables on both sides, brackets and fractions', () => {
    assert.equal(formatRoots(solve('5x - 2 = 3x + 8')), 'x = 5');
    assert.equal(formatRoots(solve('3(x - 2) = 2(x + 1)')), 'x = 8');
    assert.equal(formatRoots(solve('x/2 + 1/3 = 5/6')), 'x = 1');
    assert.equal(formatRoots(solve('-4x = 10')), 'x = -5/2');
  });

  test('identities and contradictions', () => {
    assert.equal(solve('2(x + 1) = 2x + 2').kind, 'identity');
    assert.equal(solve('x + 1 = x + 2').kind, 'contradiction');
  });
});

describe('quadratic equations', () => {
  test('factorable: factoring method with the formula as an alternative', () => {
    const r = solve('x^2 - 5x + 6 = 0');
    assert.equal(r.kind, 'quadratic');
    assert.equal(formatRoots(r), 'x = 2 or x = 3');
    assert.equal(r.verified, true);
    assert.ok(r.alternatives.some((a) => /quadratic formula/i.test(a.method)));
  });

  test('irrational roots in exact simplified radical form with approximations', () => {
    const r = solve('x^2 - 2x - 1 = 0');
    assert.equal(formatRoots(r), 'x = 1 ± √2');
    assert.ok(r.notices.some((n) => /approximately/i.test(n)));
    assert.equal(r.verified, true);
    assert.equal(formatRoots(solve('2x^2 + 3x - 1 = 0')), 'x = (-3 ± √17)/4');
  });

  test('repeated root and no real roots', () => {
    assert.equal(formatRoots(solve('x^2 + 6x + 9 = 0')), 'x = -3 (repeated root)');
    const none = solve('x^2 + 4 = 0');
    assert.equal(none.kind, 'quadratic');
    assert.equal(formatRoots(none), 'no real solutions');
    assert.ok(none.notices.some((n) => /complex/i.test(n)));
  });

  test('non-standard form is rearranged first', () => {
    assert.equal(formatRoots(solve('x^2 = 3x + 10')), 'x = -2 or x = 5');
  });
});

describe('higher-degree, literal and unsupported equations', () => {
  test('cubic with rational roots', () => {
    assert.equal(formatRoots(solve('x^3 - 6x^2 + 11x - 6 = 0')), 'x = 1 or x = 2 or x = 3');
  });

  test('cubic with a remaining irreducible quadratic', () => {
    assert.equal(formatRoots(solve('x^3 - 2x = 0')), 'x = 0 or x = ± √2');
  });

  test('literal equations: rearranging a formula for a named variable', () => {
    assert.equal(formatRoots(solve('v = u + a t', 'a')), 'a = (v - u)/t');
    assert.equal(formatRoots(solve('2y + 4x = 6', 'y')), 'y = -2x + 3');
  });

  test('several variables without a target are ambiguous', () => {
    assert.throws(() => solve('x + y = 3'), (e: unknown) => e instanceof UnsupportedError && e.kind === 'ambiguous');
  });

  test('variables in denominators are unsupported for now', () => {
    assert.throws(() => solve('1/x = 2'), UnsupportedError);
  });
});

describe('systems of linear equations', () => {
  const sys = (lines: string[]) => solveSystem(lines.map(eqn), new Budget());

  test('2×2 by elimination, verified, with Cramer as an alternative', () => {
    const r = sys(['2x + y = 7', 'x - y = 2']);
    assert.equal(r.status, 'unique');
    assert.equal(r.text, 'x = 3, y = 1');
    assert.equal(r.verified, true);
    assert.ok(r.alternatives.some((a) => /Cramer/.test(a.method)));
  });

  test('3×3', () => {
    const r = sys(['x + y + z = 6', '2x - y + z = 3', 'x + 2y - z = 2']);
    assert.equal(r.text, 'x = 1, y = 2, z = 3');
  });

  test('inconsistent and dependent systems', () => {
    assert.equal(sys(['x + y = 2', 'x + y = 3']).status, 'none');
    assert.equal(sys(['x + y = 2', '2x + 2y = 4']).status, 'infinite');
  });

  test('non-linear systems are unsupported; size is limited', () => {
    assert.throws(() => sys(['x^2 + y = 2', 'x - y = 0']), UnsupportedError);
    assert.throws(() => sys(['a+b+c+d+f=1', 'a=1', 'b=1', 'c=1', 'd=1']), LimitError);
  });
});
