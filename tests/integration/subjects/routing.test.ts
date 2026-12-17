// Agent 3: the three science solvers registered together and routed by canHandle().
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createScienceSolvers, pickSolver } from '../../../src/subjects/math/shared/registry.ts';
import { request, signal } from '../../fixtures/subjects/requests.ts';

const solvers = createScienceSolvers();

describe('science solver routing', () => {
  test('each question reaches the matching subject', () => {
    const cases: [string, Parameters<typeof request>[1], string][] = [
      ['Solve 2x + 3 = 11', { subject: 'mathematics' }, 'mathematics'],
      ['A 5.0 kg cart accelerates at 2.0 m/s^2. Find the net force.', { subject: 'physics' }, 'physics'],
      ['Compare mitosis and meiosis.', { subject: 'biology' }, 'biology'],
      ['A 5.0 kg cart accelerates at 2.0 m/s^2. Find the net force.', { subject: 'general' }, 'physics'],
      ['What does the mitochondrion do?', { subject: 'general' }, 'biology'],
      ['Solve x^2 - 5x + 6 = 0', { subject: 'general' }, 'mathematics'],
    ];
    for (const [q, o, want] of cases) assert.equal(pickSolver(solvers, request([q], o))?.subject, want, q);
  });

  test('every solver returns a valid SolverResult for every other subject’s question', async () => {
    for (const s of solvers) for (const q of ['Solve 2x + 3 = 11', 'F = 10 N, m = 2 kg, a = ?', 'What is DNA?']) {
      const r = await s.solve(request([q], { subject: s.subject }), signal());
      assert.ok(Array.isArray(r.sections) && r.sections.length > 0);
      assert.equal(typeof r.verified, 'boolean');
      for (const sec of r.sections) {
        assert.equal(typeof sec.heading, 'string');
        assert.ok(['engine', 'course-material', 'general-knowledge'].includes(sec.source));
        assert.ok(sec.text.length <= 6000);
      }
    }
  });

  test('R9-P01: givens with units and an unknown, written in a maths block, reach physics and are answered', async () => {
    // Agent 9 R9-P01 (owner Agent 2's subject routing; Agent 3 to confirm): the block is labelled mathematics,
    // but no line of it reads as mathematics, and it states the givens of a physics problem and asks for one.
    for (const q of ['m = 2 kg, a = 3 m/s^{2}. Find F', 'm = 2 kg, a = 3 m/s^2, F = ?', 'V = 12 V, R = 4 Ω. Find I.', 'm = 0.50 kg, v = 3.0 m/s. Find the momentum.']) {
      const req = request([`$${q}`], { subject: 'mathematics' });
      const s = pickSolver(solvers, req);
      assert.equal(s?.subject, 'physics', q);
      assert.equal((await s!.solve(req, signal())).verified, true, q);
    }
  });

  test('a maths block that reads as mathematics, or gives only one quantity, stays with mathematics', () => {
    for (const q of ['Solve 2x + 3 = 11', 'x = 2 m, y = 3 m. Find x + y', 'Convert 5 km to m', 'Convert 180° to radians', 'A rectangle is 3 m by 4 m. Find its area']) {
      assert.equal(pickSolver(solvers, request([`$${q}`], { subject: 'mathematics' }))?.subject, 'mathematics', q);
    }
  });
});
