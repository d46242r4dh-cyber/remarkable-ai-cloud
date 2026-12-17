// Agent 3 P5 (Agent 4's hint screening, c1059a2): three hints that Agent 4's study guard withholds in
// hint-style modes are worded without a bare number, so they can be shown. The guard withholds a
// "one …, one …" pair (it can list counts), "… is 0" when 0 is not in the question, and "p + q = 1" (it
// reads as an assignment). The meaning of each hint is kept. Nothing here weakens the guard: it still
// withholds any hint that states the answer. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../src/subjects/math/solver.ts';
import { createPhysicsSolver } from '../../../src/subjects/physics/solver.ts';
import { createBiologySolver } from '../../../src/subjects/biology/solver.ts';
import type { ScienceSolver } from '../../../src/subjects/math/solver.ts';
import { request, signal } from '../../fixtures/subjects/requests.ts';

async function hints(s: ScienceSolver, subject: 'mathematics' | 'physics' | 'biology', q: string): Promise<readonly string[]> {
  return (await s.analyze(request([q], { subject, mode: 'hint' }), signal())).hints;
}

describe('hints worded without a bare number (Agent 4 hint screening)', () => {
  test('a polynomial equation: bring every term to one side, with no "is 0"', async () => {
    const h = await hints(createMathSolver(), 'mathematics', 'Solve x^3 = 2x^2 + 5x - 6');
    assert.match(h[0]!, /every term to one side/);
    assert.doesNotMatch(h[0]!, /\d/);
  });

  test('an incline: turn the axes along and perpendicular to the slope, with no "one …, one …" pair', async () => {
    const h = await hints(createPhysicsSolver(), 'physics', 'A 10 kg box slides down a frictionless incline of 30 degrees. Find the acceleration.');
    assert.match(h[0]!, /along the slope/);
    assert.match(h[0]!, /perpendicular/);
    assert.doesNotMatch(h[0]!, /\bone\b.*\bone\b/);
  });

  test('Hardy–Weinberg: p and q make up all of the alleles, with no "p + q = 1"', async () => {
    const h = await hints(createBiologySolver(), 'biology', 'In a population, 9% of individuals show the recessive phenotype. Use Hardy-Weinberg to find the frequency of carriers.');
    assert.ok(h.some((x) => /\bp\b.*\bq\b.*all of the alleles/.test(x)), JSON.stringify(h));
    assert.ok(h.every((x) => !/=\s*1\b/.test(x)), JSON.stringify(h));
  });
});
