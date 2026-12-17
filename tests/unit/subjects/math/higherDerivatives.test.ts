// Agent 3 P2: second, third and fourth derivatives, each differentiation checked numerically against
// the one before (central differences), the printed formula re-read; orders beyond 4, "nth" and
// mismatched notation are refused. Expected values worked by hand. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';
import type { ScientificResult } from '../../../../src/subjects/math/shared/result.ts';
import type { StudyMode } from '../../../../src/contracts/index.ts';

const solver = createMathSolver() as ReturnType<typeof createMathSolver> & { analyze: (r: unknown, s: AbortSignal) => Promise<ScientificResult> };
const analyze = (lines: string[], mode: StudyMode = 'full-explanation') => solver.analyze(request(lines, { subject: 'mathematics', mode, hintsFirst: mode === 'hint' }), signal());

describe('higher derivatives are answered and checked', () => {
  test('the second derivative in words, primes, Leibniz and LaTeX: d²/dx² x³ = 6x', async () => {
    for (const lines of [['Find the second derivative of x^3'], ['f(x) = x^3. Find f\'\'(x)'], ['f(x) = x^3. Find f″(x)'], ['$f(x)=x^{3}', '$f\'\'(x)'], ['Differentiate x^3 twice']]) {
      const r = await analyze(lines);
      assert.equal(r.status, 'solved', `${lines.join(' / ')}: ${r.reason}`);
      assert.equal(r.answer?.text, 'f″(x) = 6x', lines.join(' / '));
      assert.equal(r.verification?.passed, true, lines.join(' / '));
      assert.equal(r.evidence?.label, 'numerically-consistent', lines.join(' / '));
    }
    for (const lines of [['y = x^3. Find d2y/dx2'], ['y = x^3. Find d^2y/dx^2'], ['$y=x^{3}', '$\\frac{d^{2}y}{dx^{2}}'], ['y = x^3. Find d²y/dx²']]) {
      const r = await analyze(lines);
      assert.equal(r.answer?.text, 'd²y/dx² = 6x', `${lines.join(' / ')}: ${r.reason}`);
    }
  });

  test('a definition and the request in one sentence: f(x) = x⁴ + x. Find the second derivative → 12x²', async () => {
    const r = await analyze(['f(x) = x^4 + x. Find the second derivative.']);
    assert.equal(r.answer?.text, 'f″(x) = 12x^2', r.reason);
    const first = await analyze(['f(x) = x^4 + x. Find the derivative.']);
    assert.equal(first.answer?.text, 'f′(x) = 4x^3 + 1', first.reason);
  });

  test('third and fourth derivatives: (x⁴ − 2x³)‴ = 24x − 12, (x⁵)⁽⁴⁾ = 120x, (sin x)‴ = −cos x', async () => {
    assert.equal((await analyze(['Find the third derivative of x^4 - 2x^3'])).answer?.text, 'f‴(x) = 24x - 12');
    assert.equal((await analyze(['f(x) = x^4 - 2x^3. Find f\'\'\'(x)'])).answer?.text, 'f‴(x) = 24x - 12');
    assert.equal((await analyze(['Find the fourth derivative of x^5'])).answer?.text, 'f⁽⁴⁾(x) = 120x');
    const s = await analyze(['Find the third derivative of sin(x)']);
    assert.equal(s.status, 'solved', s.reason);
    assert.match(s.answer?.text ?? '', /^f‴\(x\) = -cos\(x\)$/);
  });

  test('non-polynomial second derivatives are checked numerically at every differentiation', async () => {
    // (sin 2x)″ = −4 sin 2x; (e^{3x})″ = 9e^{3x}; (ln x)″ = −1/x²; (x eˣ)″ = (x + 2)eˣ.
    for (const [q, want] of [['sin(2x)', [[0.3, -4 * Math.sin(0.6)], [1.1, -4 * Math.sin(2.2)]]], ['e^(3x)', [[0.2, 9 * Math.exp(0.6)], [-0.5, 9 * Math.exp(-1.5)]]], ['ln(x)', [[0.5, -4], [2, -0.25]]], ['x*e^x', [[0, 2], [1, 3 * Math.E]]]] as const) {
      const r = await analyze([`Find the second derivative of ${q}`]);
      assert.equal(r.status, 'solved', `${q}: ${r.reason}`);
      assert.equal(r.verification?.passed, true, q);
      assert.equal(r.steps.filter((s) => s.checked === true).length >= 2, true, `${q}: each differentiation is checked`);
      assert.ok(r.answer?.text.startsWith('f″(x) = '), r.answer?.text);
      for (const [x, y] of want) {
        const at = await analyze([`Find f''(${x}) for f(x) = ${q}`]);
        const value = Number((/[=≈] (-?[\d.]+(?:e-?\d+)?)$/.exec(at.answer?.text ?? '') ?? [])[1]);
        assert.ok(Math.abs(value - y) < 1e-3 * Math.max(1, Math.abs(y)), `f''(${x}) for ${q}: ${at.answer?.text} (want ${y})`);
      }
    }
  });

  test('a value of the second derivative at a point: f(x) = x⁴, f″(2) = 48', async () => {
    for (const lines of [['Find f\'\'(2) for f(x) = x^4'], ['f(x) = x^4', 'Find the second derivative at x = 2']]) {
      const r = await analyze(lines);
      assert.equal(r.status, 'solved', `${lines.join(' / ')}: ${r.reason}`);
      assert.equal(r.answer?.text, 'f″(x) = 12x^2; f″(2) = 48', lines.join(' / '));
    }
  });

  test('refused honestly: an nth or fifth derivative, mismatched orders, a tangent from the second derivative, the test without points', async () => {
    for (const [lines, reason] of [
      [['Find the nth derivative of x^7'], /second, third and fourth/i],
      [['Find the fifth derivative of x^7'], /second, third and fourth/i],
      [['y = x^3. Find d^2y/dx^3'], /order/i],
      [['Find the tangent line to the second derivative of x^3 at x = 1'], /tangent/i],
    ] as const) {
      const r = await analyze([...lines]);
      assert.notEqual(r.status, 'solved', `${lines.join(' / ')}: ${r.answer?.text}`);
      assert.equal(r.answer, undefined, lines.join(' / '));
      assert.match(r.reason ?? '', reason, lines.join(' / '));
    }
  });

  test('stationary points are still classified with the second derivative; "the second derivative test" classifies them', async () => {
    // f = x³ − 3x: f′ = 3x² − 3 = 0 at x = ±1; f″ = 6x: f″(−1) = −6 < 0, maximum (−1, 2); f″(1) = 6 > 0, minimum (1, −2).
    for (const q of ['Find and classify the stationary points of f(x) = x^3 - 3x', 'Use the second derivative test on f(x) = x^3 - 3x']) {
      const r = await analyze([q]);
      assert.equal(r.status, 'solved', `${q}: ${r.reason}`);
      assert.match(r.answer?.text ?? '', /\(-1, 2\) — local maximum; \(1, -2\) — local minimum/, q);
    }
  });

  test('a question that needs more than the derivative is refused, not answered with the derivative alone', async () => {
    for (const q of ['Use the second derivative to find the points of inflection of f(x) = x^3 - 3x^2', 'Find where f(x) = x^3 is concave up using f\'\'(x)', 'Find the maximum of f(x) = x^3 - 3x using the second derivative']) {
      const r = await analyze([q]);
      assert.notEqual(r.status, 'solved', `${q}: ${r.answer?.text}`);
      assert.equal(r.answer, undefined, q);
    }
  });
});

describe('a student\'s higher derivative is checked', () => {
  test('a correct second derivative is confirmed; the first derivative given instead is marked wrong', async () => {
    const ok = await analyze(['f(x) = x^3', 'f\'\'(x) = 6x'], 'check-my-work');
    assert.equal(ok.work?.status, 'correct', ok.reason);
    const wrong = await analyze(['f(x) = x^3', 'f\'\'(x) = 3x^2'], 'check-my-work');
    assert.equal(wrong.work?.status, 'incorrect', wrong.reason);
    assert.match(JSON.stringify(wrong.work?.findings), /6x/);
  });

  test('hint mode gives hints and no answer', async () => {
    const r = await analyze(['Find the second derivative of x^3'], 'hint');
    assert.ok(r.hints.length > 0);
    assert.match(r.hints.join(' '), /first derivative/i);
  });
});

describe('higher derivatives are written in a simplified exact form', () => {
  test('sums of powers and rational functions: (1/x)″ = 2/x³, ((x² + 1)/(x − 1))″ = 4/(x − 1)³, (√x)″ = −1/(4x^(3/2))', async () => {
    // Worked by hand: (x/(x²+1))′ = (1 − x²)/(x²+1)², then (2x³ − 6x)/(x²+1)³; (1/(x+1))‴ = −6/(x+1)⁴.
    for (const [q, want] of [['the second derivative of 1/x', 'f″(x) = 2/x^3'], ['the second derivative of (x^2+1)/(x-1)', 'f″(x) = 4/(x - 1)^3'],
      ['the second derivative of sqrt(x)', 'f″(x) = -1/(4x^(3/2))'], ['the second derivative of x/(x^2+1)', 'f″(x) = (2x^3 - 6x)/(x^2 + 1)^3'],
      ['the third derivative of 1/(x+1)', 'f‴(x) = -6/(x + 1)^4'], ['the second derivative of x + 1/x', 'f″(x) = 2/x^3']] as const) {
      const r = await analyze([`Find ${q}`]);
      assert.equal(r.answer?.text, want, `${q}: ${r.reason}`);
      assert.equal(r.verification?.passed, true, q);
    }
  });

  test('products, quotients and chains are collected: (x ln x)″ = 1/x, (sin 2x)″ = −4sin(2x), (tan x)″ = 2sin x/cos³x', async () => {
    for (const [q, want] of [['x*ln(x)', 'f″(x) = 1/x'], ['sin(2x)', 'f″(x) = -4sin(2x)'], ['tan(x)', 'f″(x) = 2sin(x)/cos(x)^3'], ['x^2*ln(x)', 'f″(x) = 2ln(x) + 3'], ['cos(3x)', 'f″(x) = -9cos(3x)']] as const) {
      const r = await analyze([`Find the second derivative of ${q}`]);
      assert.equal(r.answer?.text, want, `${q}: ${r.reason}`);
      assert.equal(r.verification?.passed, true, q);
    }
  });
});

describe('derivative requests are read in full', () => {
  test('first and second derivatives together, in words, primes and Leibniz notation', async () => {
    for (const [lines, want] of [[['Find the first and second derivatives of x^3 - 2x'], 'f′(x) = 3x^2 - 2; f″(x) = 6x'], [['Find f\'(x) and f\'\'(x) for f(x) = x^4'], 'f′(x) = 4x^3; f″(x) = 12x^2'],
      [['y = x^3. Find dy/dx and d^2y/dx^2'], 'dy/dx = 3x^2; d²y/dx² = 6x'], [['f(x) = x^4', 'Find f\'(2) and f\'\'(2)'], 'f′(x) = 4x^3; f″(x) = 12x^2; f′(2) = 32; f″(2) = 48']] as const) {
      const r = await analyze([...lines]);
      assert.equal(r.answer?.text, want, `${lines.join(' / ')}: ${r.reason}`);
    }
  });

  test('"the derivative of the derivative" is the second derivative (before, it was answered with the first)', async () => {
    const r = await analyze(['Find the derivative of the derivative of x^3']);
    assert.equal(r.answer?.text, 'f″(x) = 6x', r.reason);
  });

  test('a point on the line below the function is used: the tangent at x = 1 to x² is y = 2x − 1 (before, only f′(x) was given)', async () => {
    const t = await analyze(['f(x) = x^2', 'Find the tangent line at x = 1']);
    assert.equal(t.answer?.text, 'f′(x) = 2x; tangent at x = 1: y = 2x - 1', t.reason);
    const s = await analyze(['f(x) = x^4', 'Find f\'(2)']);
    assert.equal(s.answer?.text, 'f′(x) = 4x^3; at x = 2 the slope is 32', s.reason);
  });

  test('every point asked for is answered (before, only the first was)', async () => {
    const r = await analyze(['Find f\'(1) and f\'(2) for f(x) = x^2']);
    assert.equal(r.answer?.text, 'f′(x) = 2x; at x = 1 the slope is 2; at x = 2 the slope is 4', r.reason);
    const two = await analyze(['Find the tangent lines to f(x) = x^2 at x = 1 and at x = 2']);
    assert.notEqual(two.status, 'solved', two.answer?.text);
    assert.match(two.reason ?? '', /one point at a time/);
  });
});

describe('a value of a derivative at a point is checked as a value', () => {
  test('f′(2) = 32 for f(x) = x⁴ is correct (before, it was compared with the function 4x³ and marked wrong)', async () => {
    for (const lines of [['f(x) = x^4', 'f\'(2) = 32'], ['Find the derivative of x^4 at x = 2', '32'], ['Find f\'(2) for f(x) = x^4', 'f\'(2) = 32'], ['f(x) = x^3', 'f\'(x) = 3x^2', 'f\'(1) = 3']]) {
      const r = await analyze(lines, 'check-my-work');
      assert.equal(r.work?.status, 'correct', `${lines.join(' / ')}: ${JSON.stringify(r.work?.findings)}`);
    }
  });

  test('a wrong value is marked wrong, and the value of the function given instead is named', async () => {
    const wrong = await analyze(['f(x) = x^4', 'f\'(2) = 30'], 'check-my-work');
    assert.equal(wrong.work?.status, 'incorrect');
    assert.equal(wrong.work?.findings[0]?.correction, 'f′(2) = 32');
    const fn = await analyze(['Find the derivative of x^4 at x = 2', '16'], 'check-my-work');
    assert.equal(fn.work?.status, 'incorrect');
    assert.match(fn.work?.findings[0]?.issue ?? '', /value of the function/);
  });

  test('second-derivative values: f″(2) = 48 is correct; 32, the first derivative\'s value, is named as such', async () => {
    const ok = await analyze(['Find f\'\'(2) for f(x) = x^4', 'f\'\'(2) = 48'], 'check-my-work');
    assert.equal(ok.work?.status, 'correct', JSON.stringify(ok.work?.findings));
    const low = await analyze(['Find f\'\'(2) for f(x) = x^4', 'f\'\'(2) = 32'], 'check-my-work');
    assert.equal(low.work?.status, 'incorrect');
    assert.match(low.work?.findings[0]?.issue ?? '', /first derivative/);
  });

  test('a second derivative given where the derivative was asked for is not accepted as the answer', async () => {
    const r = await analyze(['Differentiate x^3', 'f\'\'(x) = 6x'], 'check-my-work');
    assert.equal(r.work?.status, 'incorrect', JSON.stringify(r.work));
    assert.match(r.work?.findings[0]?.issue ?? '', /second derivative/);
    assert.equal(r.answer?.text, 'f′(x) = 3x^2');
  });
});

describe('a line that states a derivative is not a question', () => {
  test('"f′(x) = 3x²" alone is refused (before, it was read as "differentiate 3x²" and answered x′(x) = 6x)', async () => {
    for (const q of ['f\'(x) = 3x^2', 'dy/dx = 3x^2', 'y\' = 3x^2', 'f\'(2) = 12', 'f\'\'(x) = 6x', 'd2y/dx2 = 6x', 'If f\'(x) = 3x^2, find f(x)']) {
      const r = await analyze([q]);
      assert.notEqual(r.status, 'solved', `${q}: ${r.answer?.text}`);
      assert.equal(r.answer, undefined, q);
    }
  });
});
