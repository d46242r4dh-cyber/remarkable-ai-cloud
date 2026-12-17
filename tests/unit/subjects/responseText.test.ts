// Agent 3: the text sent to Agent 2's response pipeline (Agent 10 INT-03, INT-07 and INT-13). Exact
// mathematics in unambiguous notation, no rounding wording on an exact answer, no repeated phrases.
// Expected values worked by hand. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../src/subjects/math/solver.ts';
import { createPhysicsSolver } from '../../../src/subjects/physics/solver.ts';
import { request, signal } from '../../fixtures/subjects/requests.ts';
import type { SolverResult } from '../../../src/contracts/index.ts';

const solve = (subject: 'mathematics' | 'physics', lines: string[]): Promise<SolverResult> =>
  (subject === 'physics' ? createPhysicsSolver() : createMathSolver()).solve(request(lines, { subject, mode: 'full-explanation', hintsFirst: false }), signal());
const all = (r: SolverResult) => r.sections.map((s) => s.text).join('\n');
const section = (r: SolverResult, heading: RegExp) => r.sections.find((s) => heading.test(s.heading))?.text ?? '';
// The wording Agent 2's composer (src/output/compose/evidence.ts, APPROXIMATE) reads as "rounded or approximate".
const APPROXIMATE_WORDING = /≈|\bApproximately\b|\bapprox(?:imate(?:ly)?)?\b|\brounded\b|\b\d+ s\.?f\.?\b|significant figures/i;

describe('roots are written so that they cannot be misread (INT-07)', () => {
  test('completing the square for x² − 5x + 6 = 0: (x − 5/2)² = 1/4, so x = 2 or x = 3', async () => {
    const t = section(await solve('mathematics', ['x^2 - 5x + 6 = 0']), /Completing the square/);
    assert.match(t, /x² - 5x = -6/, t);
    assert.match(t, /\(x - 5\/2\)² = 1\/4/, t);
    assert.match(t, /±√\(1\/4\) = ±1\/2/, t);
    assert.match(t, /x = 2 or x = 3/, t);
    assert.doesNotMatch(t, /\+ -|\+ \(-|√1\/4/, t);
  });
  test('an irrational root: x² − 3x + 1 = 0 gives (x − 3/2)² = 5/4, so x = (3 ± √5)/2', async () => {
    const t = section(await solve('mathematics', ['x^2 - 3x + 1 = 0']), /Completing the square/);
    assert.match(t, /\(x - 3\/2\)² = 5\/4/, t);
    assert.match(t, /±√\(5\/4\)/, t);
    assert.match(t, /x = \(3 ± √5\)\/2/, t);
  });
  test('a leading coefficient: 2x² + 3x − 2 = 0 is divided by 2 with bracketed fractional coefficients', async () => {
    // x² + (3/2)x − 1 = 0; (x + 3/4)² = 25/16; x = −3/4 ± 5/4, so x = −2 or x = 1/2.
    const t = section(await solve('mathematics', ['2x^2 + 3x - 2 = 0']), /Completing the square/);
    assert.match(t, /x² \+ \(3\/2\)x - 1 = 0/, t);
    assert.match(t, /\(x \+ 3\/4\)² = 25\/16/, t);
    assert.match(t, /x = -2 or x = 1\/2/, t);
  });
});

describe('rounding is mentioned only when something is rounded (INT-03)', () => {
  test('an exact answer (2x + 3 = 11 gives x = 4) has no rounding wording in any section', async () => {
    const r = await solve('mathematics', ['2x + 3 = 11']);
    for (const s of r.sections) assert.doesNotMatch(s.text, APPROXIMATE_WORDING, `${s.heading}: ${s.text}`);
  });
  test('an approximate value still says it is rounded', async () => {
    // x² = 2: x = ±√2, approximately ±1.41421.
    const r = await solve('mathematics', ['x^2 = 2']);
    assert.match(all(r), APPROXIMATE_WORDING);
  });
  test('an exact decimal is not called approximate: 1/4 + 1/4 = 1/2 = 0.5 and 0.1 + 0.25 = 7/20 = 0.35', async () => {
    for (const [q, decimal] of [['Evaluate 1/4 + 1/4', '0.5'], ['Evaluate 0.1 + 0.25', '0.35']] as const) {
      const r = await solve('mathematics', [q]);
      assert.ok(section(r, /^Answer$/).includes(decimal), `${q}: ${section(r, /^Answer$/)}`);
      for (const s of r.sections) assert.doesNotMatch(s.text, APPROXIMATE_WORDING, `${q}: ${s.heading}: ${s.text}`);
    }
  });
  test('a recurring decimal is still marked: 3/4 + 1/6 = 11/12, approximately 0.916666…', async () => {
    assert.match(section(await solve('mathematics', ['Evaluate 3/4 + 1/6']), /^Answer$/), /Approximately: 0\.91666/);
  });
  test('a value rounded to significant figures says it is rounded from the unrounded value', async () => {
    // v = 2.5 × 3.3 = 8.25 m/s, given as 8.3 m/s to 2 significant figures.
    const t = section(await solve('physics', ['A car accelerates from rest at 2.5 m/s^2 for 3.3 s. Find its final speed.']), /^Answer$/);
    assert.match(t, /v = 8\.3 m\/s/, t);
    assert.match(t, /Rounded from: 8\.25 m\/s/, t);
    assert.match(t, APPROXIMATE_WORDING, t);
    assert.doesNotMatch(t, /Approximately: unrounded/, t);
  });
});

describe('no phrase is repeated (INT-13)', () => {
  test('the substitution check, the formula concept and the unsupported reason', async () => {
    assert.doesNotMatch(section(await solve('mathematics', ['2x + 3 = 11']), /Verification/), /Substitution into the original equation: Substitute/);
    assert.doesNotMatch(section(await solve('physics', ['A 2 kg mass accelerates at 3 m/s^2. What is the resultant force?']), /Key concepts/), /Newton's second law: Newton's second law/);
    assert.doesNotMatch(all(await solve('mathematics', ['Prove that there are infinitely many primes.'])), /\.\)/);
  });
});

describe('fraction arithmetic steps show the method, with no empty or repeated steps', () => {
  test('3/4 + 1/6 = 9/12 + 2/12 = 11/12; 3/4 − 1/6 = 9/12 − 2/12 = 7/12; 2 + 1/3 = 6/3 + 1/3 = 7/3', async () => {
    for (const [q, want] of [['Evaluate 3/4 + 1/6', '3/4 + 1/6 = 9/12 + 2/12 = 11/12'], ['Evaluate 3/4 - 1/6', '3/4 - 1/6 = 9/12 - 2/12 = 7/12'], ['Evaluate 2 + 1/3', '2 + 1/3 = 6/3 + 1/3 = 7/3']] as const) {
      const t = section(await solve('mathematics', [q]), /Solution steps/);
      assert.ok(t.includes(want), `${q}: ${t}`);
      assert.doesNotMatch(t, /Substitute the known values \(\)/, t);
      assert.doesNotMatch(t, /\b(\d+\/\d+) = \1\./, t);
    }
  });
  test('a whole number is written over the denominator; decimals are not rewritten as fractions', async () => {
    const whole = section(await solve('mathematics', ['Evaluate 2 + 1/3']), /Solution steps/);
    assert.match(whole, /Write 2 as a fraction with denominator 3, then add the numerators\./, whole);
    assert.doesNotMatch(whole, /both fractions/, whole);
    const decimals = section(await solve('mathematics', ['Evaluate 0.1 + 0.25']), /Solution steps/);
    assert.doesNotMatch(decimals, /\/20 \+|both fractions/, decimals);
    assert.match(decimals, /0\.1 \+ 0\.25 = /, decimals);
  });
  test('controls: the same denominator, the order of operations, and substituted values', async () => {
    assert.match(section(await solve('mathematics', ['Evaluate 1/5 + 2/5']), /Solution steps/), /1\/5 \+ 2\/5 = 3\/5/);
    assert.match(section(await solve('mathematics', ['Evaluate 2 * 3 + 4']), /Solution steps/), /2 × 3 = 6/);
    assert.match(section(await solve('mathematics', ['Evaluate 2x + 3 when x = 4']), /Solution steps/), /Substitute the known values \(x = 4\)/);
  });
});
