// Agent 3: the mathematics SubjectSolver (shared contract src/contracts/answer.ts).
import type { AnswerRequest, SolverResult, SubjectSolver } from '../../contracts/index.ts';
import { Budget } from './shared/limits.ts';
import { analyzeMath } from './engine.ts';
import { normalizeMathText } from './latex.ts';
import { parseStatement } from './parser.ts';
import { runSolver, solverOptions } from './shared/run.ts';
import type { SolverOptions } from './shared/run.ts';
import type { ScientificResult } from './shared/result.ts';

/** Cheap, side-effect-free estimate of how mathematical the question is. */
function mathScore(request: AnswerRequest): number {
  let base = request.subject === 'mathematics' ? 0.7 : request.subject === 'general' ? 0.4 : 0.1;
  const lines = request.question.flatMap((b) => (typeof b?.content === 'string' ? b.content.split(/\r?\n/) : [])).slice(0, 8);
  let parsed = false;
  for (const l of lines) {
    if (l.length > 300) continue;
    try {
      const t = normalizeMathText(l.includes(':') ? l.slice(l.lastIndexOf(':') + 1) : l).replace(/^\s*[A-Za-z][A-Za-z\s]{3,}?\s(?=[-\d(a-z])/, '');
      parseStatement(t);
      parsed = true;
      break;
    } catch { /* not mathematics on this line */ }
  }
  if (parsed) base += request.subject === 'physics' ? 0.1 : 0.25;
  return Math.min(1, base);
}

export interface ScienceSolver extends SubjectSolver {
  /** The structured result before rendering (for future integration; see README §Integration). */
  analyze(request: AnswerRequest, signal: AbortSignal): Promise<ScientificResult>;
}

export function createMathSolver(options?: SolverOptions): ScienceSolver {
  const { timeLimitMs } = solverOptions(options);
  const analyze = (request: AnswerRequest, signal: AbortSignal) => runSolver('mathematics', request, signal, (q, budget) => analyzeMath({ lines: q.lines, context: q.context, mode: request.mode }, budget), timeLimitMs);
  return Object.freeze({
    subject: 'mathematics' as const,
    canHandle(request: AnswerRequest): number {
      try { return mathScore(request); } catch { return 0; }
    },
    async analyze(request: AnswerRequest, signal: AbortSignal): Promise<ScientificResult> { return (await analyze(request, signal)).result; },
    async solve(request: AnswerRequest, signal: AbortSignal): Promise<SolverResult> { return (await analyze(request, signal)).rendered; },
  });
}

export { Budget };
export type { SolverOptions };
