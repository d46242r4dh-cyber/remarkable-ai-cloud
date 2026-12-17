// Agent 3: restricted expression parser and LaTeX normalization (synthetic inputs).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseExpression, parseStatement, printNode } from '../../../../src/subjects/math/parser.ts';
import { normalizeMathText } from '../../../../src/subjects/math/latex.ts';
import { LimitError, UnsupportedError } from '../../../../src/subjects/math/shared/limits.ts';

const p = (s: string) => printNode(parseExpression(s));

describe('parser: precedence and structure', () => {
  test('order of operations and right-associative powers', () => {
    assert.equal(p('3 + 4 * 2'), '3 + 4 × 2');
    assert.equal(p('(3 + 4) * 2'), '(3 + 4) × 2');
    assert.equal(p('2^3^2'), '2^(3^2)');
    assert.equal(p('-x^2'), '-(x^2)');
  });

  test('implicit multiplication between numbers, variables and brackets', () => {
    assert.equal(p('2x'), '2x');
    assert.equal(p('3(x + 1)'), '3(x + 1)');
    assert.equal(p('(x + 1)(x - 1)'), '(x + 1)(x - 1)');
    assert.equal(p('xy'), 'x × y');
  });

  test('functions, constants, percent and degrees', () => {
    assert.equal(p('sqrt(16)'), '√(16)');
    assert.equal(p('sin(30°)'), 'sin(30°)');
    assert.equal(p('25%'), '25%');
    assert.equal(p('2pi'), '2π');
  });

  test('equations and equality chains', () => {
    const s = parseStatement('2x + 3 = 11');
    assert.equal(s.kind, 'equation');
    const c = parseStatement('3 + 4 × 2 = 3 + 8 = 11');
    assert.equal(c.kind, 'chain');
    if (c.kind === 'chain') assert.equal(c.parts.length, 3);
  });

  test('a/bx is ambiguous rather than guessed', () => {
    assert.throws(() => parseExpression('1/2x'), (e: unknown) => e instanceof UnsupportedError && e.kind === 'ambiguous');
  });

  test('user-defined function names are calls; others multiply', () => {
    const fn = parseExpression('f(2)', { functions: new Set(['f']) });
    assert.equal(fn.t, 'call');
    assert.equal(parseExpression('a(2)').t, 'bin');
  });
});

describe('LaTeX and handwriting symbol normalization', () => {
  test('fractions, roots, products and powers', () => {
    assert.equal(normalizeMathText('\\frac{1}{2} + \\frac{x}{3}'), '((1)/(2)) + ((x)/(3))');
    assert.equal(normalizeMathText('\\sqrt{x^{2}+1}'), 'sqrt(x^(2)+1)');
    assert.equal(normalizeMathText('3 \\cdot 4 \\times 2 \\div 6'), '3 * 4 * 2 / 6');
    assert.equal(normalizeMathText('\\left(x\\right)^{2}'), '(x)^(2)');
  });

  test('unicode symbols from handwriting recognition', () => {
    assert.equal(normalizeMathText('x² − 3·x ÷ 2'), 'x^2 - 3*x / 2');
    assert.equal(normalizeMathText('√9 + π'), 'sqrt 9 + pi');
    assert.equal(p(normalizeMathText('\\sin 30^\\circ')), 'sin(30°)');
  });

  test('unknown LaTeX commands are refused, not ignored', () => {
    assert.throws(() => normalizeMathText('\\int x dx'), UnsupportedError);
    assert.throws(() => normalizeMathText('\\sqrt[3]{8}'), UnsupportedError);
  });
});

describe('parser: malformed input and resource limits', () => {
  for (const bad of ['', '3 +', '(2 + 3', '2 + 3)', '* 4', '2 ** 3', '4 = = 4', 'x < 3', 'hello world', '3..4', '2 $ 3']) {
    test(`rejects ${JSON.stringify(bad)}`, () => {
      assert.throws(() => parseStatement(bad), (e: unknown) => e instanceof UnsupportedError || e instanceof LimitError);
    });
  }

  test('rejects over-long input', () => {
    assert.throws(() => parseExpression('1+'.repeat(200) + '1'), LimitError);
  });

  test('rejects excessive nesting depth', () => {
    assert.throws(() => parseExpression('('.repeat(40) + '1' + ')'.repeat(40)), LimitError);
  });

  test('never evaluates code-like input', () => {
    for (const s of ['process.exit(1)', 'constructor', 'globalThis', '__proto__', 'x => x']) {
      assert.throws(() => parseStatement(s), (e: unknown) => e instanceof UnsupportedError || e instanceof LimitError, s);
    }
  });
});
