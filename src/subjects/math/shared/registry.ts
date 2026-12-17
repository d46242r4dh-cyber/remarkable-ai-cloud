// Agent 3: one entry point for the three science solvers, so the answer pipeline (Agent 2)
// can register them without knowing their internals. Each solver implements the unchanged
// SubjectSolver contract; selection is by the highest canHandle() score.
import type { AnswerRequest, SubjectSolver } from '../../../contracts/index.ts';
import { createMathSolver } from '../solver.ts';
import { createPhysicsSolver } from '../../physics/solver.ts';
import { createBiologySolver } from '../../biology/solver.ts';
import type { SolverOptions } from './run.ts';

/** `options.timeLimitMs` (Agent 7 F-1) bounds each solve of every solver; see SolverOptions. */
export function createScienceSolvers(options?: SolverOptions): readonly SubjectSolver[] {
  return Object.freeze([createMathSolver(options), createPhysicsSolver(options), createBiologySolver(options)]);
}

/** The solver with the highest score, or null when none scores at least `minimum`. */
export function pickSolver(solvers: readonly SubjectSolver[], request: AnswerRequest, minimum = 0.3): SubjectSolver | null {
  let best: SubjectSolver | null = null; let score = minimum;
  for (const s of solvers) {
    let v = 0;
    try { v = s.canHandle(request); } catch { v = 0; }
    if (Number.isFinite(v) && v >= score) { best = s; score = v; }
  }
  return best;
}
