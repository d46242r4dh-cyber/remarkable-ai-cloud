// Agent 3: Batch 2 advanced mathematics, part 2 — exponentials and logarithms, trigonometric
// equations and identities, sequences and series, and functions. Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';

const solver = createMathSolver();
const analyze = (lines: string[]) => solver.analyze(request(lines, { mode: 'full-explanation' }), signal());
const ans = async (q: string) => (await analyze([q])).answer?.text ?? '';

describe('logarithms and exponentials', () => {
  test('exact logarithms, including fractional and negative results', async () => {
    assert.equal(await ans('Evaluate log_2(8)'), 'log_2(8) = 3');
    assert.equal(await ans('Evaluate log_3(1/81)'), 'log_3(1/81) = -4');
    assert.equal(await ans('Find log base 4 of 8'), 'log_4(8) = 3/2');
    assert.match(await ans('Evaluate \\log_{5} 125'), /= 3$/);
  });

  test('non-exact logarithms are marked approximate', async () => {
    const r = await analyze(['Evaluate log_2(10)']);
    // Batch 3 (S6-F14): the approximation is a value, never a boolean; the evidence says approximate.
    assert.match(r.answer?.approximate ?? '', /^3\.32192809\d* \(decimal approximation\)$/);
    assert.equal(r.evidence?.category, 'approximate');
    assert.match(r.answer!.text, /≈ 3\.3219/);
  });

  test('log of a non-positive number is undefined', async () => {
    assert.equal((await analyze(['Evaluate log_2(-4)'])).status, 'undefined');
  });

  test('exponential equations: common base, logarithms, no solution', async () => {
    assert.equal(await ans('Solve 2^(x+1) = 32'), 'x = 4');
    assert.equal(await ans('Solve 4^x = 8^(x-1)'), 'x = 3');
    assert.equal(await ans('Solve 2^x + 3 = 11'), 'x = 3');
    assert.match(await ans('Solve 5^x = 12'), /log_5\(12\) ≈ 1\.54/);
    assert.match(await ans('Solve 2^x = -4'), /no real solution/);
  });

  test('log equations reject candidates outside the domain', async () => {
    const r = await analyze(['Solve log_2(x) + log_2(x - 2) = 3']);
    assert.equal(r.answer?.text, 'x = 4');
    assert.match(r.notices.join(' '), /x = -2/);
    assert.equal(await ans('Solve 2log_3(x) = 4'), 'x = 9');
    assert.equal(await ans('Solve log(x) + log(x - 3) = 1'), 'x = 5');
  });

  test('keeping a rejected root in student work is flagged', async () => {
    const r = await analyze(['Solve log_2(x) + log_2(x - 2) = 3', 'answer: x = 4 or x = -2']);
    assert.equal(r.work?.status, 'incorrect');
  });

  test('unsupported forms are refused, not guessed', async () => {
    assert.equal((await analyze(['Solve 4^x - 3*2^x - 4 = 0'])).status, 'unsupported');
    assert.equal((await analyze(['Solve log_2(x) + x = 3'])).status, 'unsupported');
    assert.equal((await analyze(['Solve log_2(x) + ln(x) = 3'])).status, 'unsupported');
  });
});

describe('trigonometric equations', () => {
  test('special angles are exact in degrees and radians', async () => {
    assert.equal(await ans('Solve sin(x) = 1/2 for 0 ≤ x < 360°'), 'x = 30°, x = 150°');
    assert.equal(await ans('Solve 2cos(x) + 1 = 0 for 0° ≤ x ≤ 360°'), 'x = 120°, x = 240°');
    assert.equal(await ans('Solve tan(x) = 1 for 0 ≤ x < 2π'), 'x = π/4, x = 5π/4');
    assert.equal(await ans('Solve sin(x + π/6) = 1 for [0, 2π)'), 'x = π/3');
  });

  test('multiple angles widen the interval', async () => {
    assert.equal(await ans('Solve sin(2x) = sqrt(3)/2 for 0 ≤ x < 360°'), 'x = 30°, x = 60°, x = 210°, x = 240°');
  });

  test('quadratics in a trig function and the Pythagorean substitution', async () => {
    assert.equal(await ans('Solve 2sin^2 x - sin x - 1 = 0 for 0 ≤ x < 360°'), 'x = 90°, x = 210°, x = 330°');
    assert.equal(await ans('Solve 2sin^2(x) + 3cos(x) = 0 for 0 ≤ x < 360°'), 'x = 120°, x = 240°');
    assert.equal(await ans('Solve sin(x) = cos(x) for 0 ≤ x < 2π'), 'x = π/4, x = 5π/4');
  });

  test('non-special values are approximate and verified by an interval scan', async () => {
    const r = await analyze(['Solve sin(x) = 0.3 for 0 ≤ x < 360°']);
    assert.equal(r.answer?.approximate, true);
    assert.equal(r.verification?.passed, true);
    assert.match(r.answer!.text, /17\.4/);
  });

  test('out-of-range values have no solution; a missing interval is a stated assumption', async () => {
    assert.match(await ans('Solve sin(x) = 2'), /no solutions/);
    const r = await analyze(['Solve sin(x) = 1/2']);
    assert.match(r.notices.join(' '), /No interval was given/);
  });

  test('a missing solution in student work is identified', async () => {
    const r = await analyze(['Solve sin(x) = 1/2 for 0 ≤ x < 360°', 'answer: x = 30°']);
    assert.equal(r.work?.status, 'incorrect');
    assert.match(r.work!.findings[0]!.issue, /missing/);
  });

  test('mixed arguments and transcendental equations are refused', async () => {
    assert.equal((await analyze(['Solve sin(2x) = sin(x) for 0 ≤ x < 360°'])).status, 'unsupported');
    assert.equal((await analyze(['Solve sin(x) = x'])).status, 'unsupported');
  });
});

describe('trigonometric identities', () => {
  test('a true identity is reported as numerical evidence, not as a proof', async () => {
    const r = await analyze(['Prove that sin^2 x + cos^2 x = 1']);
    assert.equal(r.status, 'checked');
    assert.match(r.answer!.text, /not a proof/);
  });

  test('a false identity gets a counterexample', async () => {
    const r = await analyze(['Prove that sin(2x) = 2sin(x)']);
    assert.match(r.answer!.text, /Not an identity/);
  });
});

describe('sequences and series', () => {
  test('arithmetic terms, sums and general term', async () => {
    assert.equal(await ans('Find the 20th term of 3, 7, 11, 15, ...'), 'a_20 = 79');
    assert.equal(await ans('Find the sum of the first 20 terms of 3, 7, 11, 15, ...'), 'S_20 = 820');
    assert.equal(await ans('Find the nth term of 3, 7, 11, 15, ...'), 'aₙ = 4n - 1');
    assert.equal(await ans('Which term is 99 in 3, 7, 11, 15, ...'), '99 is term number 25');
  });

  test('geometric sequences and sums to infinity', async () => {
    assert.equal(await ans('Find the 8th term of 2, 6, 18, ...'), 'a_8 = 4374');
    assert.equal(await ans('Find the sum to infinity of 8, 4, 2, 1, ...'), 'S∞ = 16');
    assert.equal((await analyze(['Find the sum to infinity of 1, 2, 4, ...'])).status, 'undefined');
    assert.match(await ans('A geometric sequence has first term 3 and common ratio 1/2. Find the sum of the first 6 terms.'), /189\/32/);
  });

  test('a pattern that is neither arithmetic nor geometric is ambiguous', async () => {
    assert.equal((await analyze(['Find the next term of 1, 2, 4, 7, ...'])).status, 'ambiguous');
  });

  test('an off-by-one term is identified', async () => {
    const r = await analyze(['Find the 20th term of 3, 7, 11, 15, ...', 'answer: 83']);
    assert.equal(r.work?.findings[0]?.kind, 'formula');
  });

  test('limits on n and unsupported recursion', async () => {
    assert.equal((await analyze(['Find the 1000000000th term of 3, 7, 11, ...'])).status, 'unsupported');
    assert.equal((await analyze(['The sequence is defined recursively by u_{n+1} = 2u_n + 1'])).status, 'unsupported');
  });
});

describe('functions', () => {
  test('composition, numerically and symbolically', async () => {
    assert.equal(await ans('f(x) = 2x + 1, g(x) = x^2. Find f(g(2))'), 'f(g(2)) = 9');
    assert.equal(await ans('f(x) = 2x + 1, g(x) = x^2. Find (f∘g)(x)'), 'f(g(x)) = 2x^2 + 1');
  });

  test('inverses are verified, and non-one-to-one functions need a restriction', async () => {
    assert.equal(await ans('Find the inverse of f(x) = (2x + 3)/(x - 1)'), 'f⁻¹(x) = (x + 3)/(x - 2)');
    assert.equal(await ans('Find the inverse of f(x) = (x - 2)^2 + 1 for x ≥ 2'), 'f⁻¹(x) = √(x - 1) + 2');
    assert.equal(await ans('Find the inverse of f(x) = (x - 2)^3 + 1'), 'f⁻¹(x) = (x - 1)^(1/3) + 2');
    assert.equal((await analyze(['Find the inverse of f(x) = x^2 + 1'])).status, 'ambiguous');
    assert.equal((await analyze(['Find the inverse of f(x) = sqrt(x - 3)'])).verification?.passed, true);
  });

  test('domain and range', async () => {
    assert.match(await ans('Find the domain of f(x) = 1/(x^2 - 4)'), /except x = -2, x = 2/);
    assert.match(await ans('Find the domain and range of f(x) = sqrt(x - 2)/(x - 5)'), /\[2, 5\) ∪ \(5, ∞\)/);
    assert.match(await ans('Find the domain and range of f(x) = x^2 - 4x + 1'), /Range: \[-3, ∞\)/);
    assert.match(await ans('Find the domain of f(x) = ln(x^2 - 9)'), /\(-∞, -3\) ∪ \(3, ∞\)/);
  });

  test('statistical range is still handled by statistics', async () => {
    assert.match(await ans('Find the range of 3, 7, 9, 12'), /9/);
  });

  test('transformations and point mapping', async () => {
    assert.equal(await ans('Describe the transformations that map y = f(x) onto y = 2f(x - 3) + 1'), 'translation right by 3, then vertical stretch by scale factor 2 (parallel to the y-axis), then translation up by 1');
    assert.match(await ans('Describe the transformation from y = f(x) to y = -f(2x) - 4. The point (4, 6) lies on y = f(x).'), /\(2, -10\)/);
  });

  test('piecewise evaluation and continuity', async () => {
    assert.equal(await ans('f(x) = { x^2 if x < 1; 2x - 1 if x ≥ 1 }. Find f(3) and f(-2). Is f continuous at x = 1?'), 'f(3) = 5; f(-2) = 4; continuous at x = 1');
    assert.equal(await ans('f(x) = x + 1 for x < 0, x^2 for x ≥ 0. Is f continuous?'), 'not continuous at x = 0');
  });

  test('intersections and key features', async () => {
    assert.equal(await ans('Find the intersection of y = x^2 and y = 2x + 3'), '(-1, 1) and (3, 9)');
    assert.match(await ans('Where do y = x^2 + 1 and y = x meet?'), /do not intersect/);
    const k = await ans('Find the key features of y = x^3 - 3x');
    assert.match(k, /local maximum at \(-1, 2\)/); assert.match(k, /local minimum at \(1, -2\)/);
    assert.match(await ans('Find the asymptotes of y = (2x + 1)/(x - 3)'), /x = 3.*y = 2/);
    assert.match(await ans('Find the key features of y = (x^2 - 1)/(x - 1)'), /hole at \(1, 2\)/);
  });
});

describe('systems of equations', () => {
  test('one linear and one non-linear equation, by substitution', async () => {
    assert.match(await ans('Solve x + y = 5 and x^2 + y^2 = 13'), /\(2, 3\) and \(3, 2\)/);
    assert.match(await ans('Solve simultaneously: y = x^2, y = 2x + 3'), /\(-1, 1\) and \(3, 9\)/);
    assert.match(await ans('Solve y = x^2 + 1, y = x'), /no real solutions/);
  });

  test('linear systems written on one line', async () => {
    assert.equal(await ans('Solve the simultaneous equations x + 2y = 5 and 3x - y = 1'), 'x = 1, y = 2');
    assert.equal(await ans('Solve the system x + y + z = 6, x - y = 0, z = 2'), 'x = 2, y = 2, z = 2');
    assert.match(await ans('Solve 2x + y = 4, 4x + 2y = 8'), /infinitely many/);
  });

  test('two non-linear equations are refused', async () => {
    assert.equal((await analyze(['Solve x^2 + y = 5, x^2 - y = 3'])).status, 'unsupported');
  });
});
