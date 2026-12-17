// Agent 3: the physics SubjectSolver (shared contract src/contracts/answer.ts).
import type { AnswerRequest, SolverResult } from '../../contracts/index.ts';
import { runSolver, solverOptions } from '../math/shared/run.ts';
import type { SolverOptions } from '../math/shared/run.ts';
import type { ScientificResult } from '../math/shared/result.ts';
import type { ScienceSolver } from '../math/solver.ts';
import { findQuantities } from './quantities.ts';
import { extractProblem } from './problem.ts';
import { analyzePhysics } from './engine.ts';
import { physicsPlainText } from './latex.ts';

const PHYSICS_WORDS = /\b(velocity|speed|accelerat\w*|force|newton|momentum|impulse|work done|energy|power|current|voltage|resistance|ohm|wave\w*|frequency|period|mass|weight|friction|gravity|displacement|distance)\b/i;

function physicsScore(request: AnswerRequest): number {
  const text = request.question.map((b) => (typeof b?.content === 'string' ? physicsPlainText(b.content.slice(0, 2000)) : '')).join('\n').slice(0, 2000);
  let score = request.subject === 'physics' ? 0.7 : request.subject === 'general' ? 0.3 : request.subject === 'mathematics' ? 0.15 : 0.05;
  let units = 0;
  try { units = findQuantities(text).length; } catch { units = 0; }
  if (units > 0) score += 0.2;
  if (PHYSICS_WORDS.test(text)) score += 0.1;
  // R9-P01: the givens of a physics problem and the quantity it asks for ("m = 2 kg, a = 3 m/s^2. Find F"),
  // read as the physics engine reads them, outrank a block labelled mathematics when none of its lines
  // reads as mathematics (0.7), never when one does (0.95).
  if (units >= 2 && givensAndTarget(text)) score += 0.4;
  return Math.min(1, Math.round(score * 100) / 100);
}

function givensAndTarget(text: string): boolean {
  try {
    const p = extractProblem(text.split('\n'));
    return p.target !== null && p.knowns.size >= 2 && p.ambiguities.length === 0 && p.unitErrors.length === 0;
  } catch { return false; }
}

export function createPhysicsSolver(options?: SolverOptions): ScienceSolver {
  const { timeLimitMs } = solverOptions(options);
  const run = (request: AnswerRequest, signal: AbortSignal) => runSolver('physics', request, signal, (q, budget) => analyzePhysics(q.lines.map((l) => l.text), budget), timeLimitMs);
  return Object.freeze({
    subject: 'physics' as const,
    canHandle(request: AnswerRequest): number { try { return physicsScore(request); } catch { return 0; } },
    async analyze(request: AnswerRequest, signal: AbortSignal): Promise<ScientificResult> { return (await run(request, signal)).result; },
    async solve(request: AnswerRequest, signal: AbortSignal): Promise<SolverResult> { return (await run(request, signal)).rendered; },
  });
}
