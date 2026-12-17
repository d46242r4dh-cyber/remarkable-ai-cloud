// Agent 3: polynomial algebra and factoring (synthetic inputs).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseExpression } from '../../../../src/subjects/math/parser.ts';
import { polyFromNode, printPoly, polyEquals, polyMul, polyDivide, polySub } from '../../../../src/subjects/math/polynomial.ts';
import { factorPolynomial } from '../../../../src/subjects/math/factor.ts';
import { Budget, LimitError, UnsupportedError } from '../../../../src/subjects/math/shared/limits.ts';

const P = (s: string) => polyFromNode(parseExpression(s), new Budget());
const simp = (s: string) => printPoly(P(s));

describe('polynomial simplification and operations', () => {
  test('collects like terms and orders by degree', () => {
    assert.equal(simp('3x + 2y - x + 4y'), '2x + 6y');
    assert.equal(simp('2(x + 3) - 4'), '2x + 2');
    assert.equal(simp('(x + 2)(x - 5)'), 'x^2 - 3x - 10');
    assert.equal(simp('(a + b)^2'), 'a^2 + 2ab + b^2');
    assert.equal(simp('x/2 + x/3'), '(5/6)x');
    assert.equal(simp('x - x'), '0');
  });

  test('multiplication, subtraction and long division', () => {
    assert.equal(printPoly(polyMul(P('x + 1'), P('x^2 - x + 1'), new Budget())), 'x^3 + 1');
    assert.equal(printPoly(polySub(P('3x^2 + 1'), P('x^2 - 4'))), '2x^2 + 5');
    const d = polyDivide(P('x^3 - 2x^2 + 4'), P('x - 3'), 'x', new Budget());
    assert.equal(printPoly(d.quotient), 'x^2 + x + 3');
    assert.equal(printPoly(d.remainder), '13');
  });

  test('equality is structural after expansion', () => {
    assert.equal(polyEquals(P('(x+1)^2'), P('x^2 + 2x + 1')), true);
    assert.equal(polyEquals(P('(x+1)^2'), P('x^2 + 1')), false);
  });

  test('non-polynomial input is unsupported, not guessed', () => {
    assert.throws(() => P('1/x'), UnsupportedError);
    assert.throws(() => P('sqrt(x)'), UnsupportedError);
    assert.throws(() => P('x^y'), UnsupportedError);
    assert.throws(() => P('x^(1/2)'), UnsupportedError);
  });

  test('degree and term limits', () => {
    assert.throws(() => P('(x+1)^20'), LimitError);
    assert.throws(() => P('(a+b+c+d+e1)^8'.replace('e1', 'f')), LimitError);
  });
});

describe('factoring', () => {
  const f = (s: string) => factorPolynomial(P(s), new Budget());

  test('greatest common factor', () => {
    const r = f('6x^3 + 9x^2');
    assert.equal(r.text, '3x^2(2x + 3)');
    assert.equal(r.verified, true);
  });

  test('trinomials and difference of squares', () => {
    assert.equal(f('x^2 + 5x + 6').text, '(x + 2)(x + 3)');
    assert.equal(f('2x^2 - x - 3').text, '(x + 1)(2x - 3)');
    assert.equal(f('x^2 - 9').text, '(x - 3)(x + 3)');
    assert.equal(f('x^2 - 6x + 9').text, '(x - 3)^2');
    assert.equal(f('4a^2 - 25b^2').text, '(2a - 5b)(2a + 5b)');
    assert.equal(f('x^2 + 5xy + 6y^2').text, '(x + 2y)(x + 3y)');
  });

  test('cubics by rational roots', () => {
    assert.equal(f('x^3 - 6x^2 + 11x - 6').text, '(x - 1)(x - 2)(x - 3)');
  });

  test('irreducible quadratics are reported honestly', () => {
    const r = f('x^2 + 1');
    assert.equal(r.text, 'x^2 + 1');
    assert.equal(r.complete, true);
    assert.match(r.steps.join(' '), /cannot be factored further over the rational numbers/);
  });

  test('every factorization is verified by expansion', () => {
    for (const s of ['x^2 - 4', '3x^2 + 6x', 'x^3 - x', 'x^4 - 1']) assert.equal(f(s).verified, true, s);
  });
});
