// Agent 3: the biology SubjectSolver (shared contract src/contracts/answer.ts).
import type { AnswerRequest, SolverResult } from '../../contracts/index.ts';
import { runSolver, solverOptions } from '../math/shared/run.ts';
import type { SolverOptions } from '../math/shared/run.ts';
import type { ScientificResult } from '../math/shared/result.ts';
import type { ScienceSolver } from '../math/solver.ts';
import { analyzeBiology, findEntries } from './engine.ts';
import { findCross } from './genetics.ts';

const GENETICS = /\b(offspring|genotypes?|phenotypes?|alleles?|punnett|hardy|weinberg|heterozygous|homozygous|carriers?|x-linked|sex-linked)\b|X\s*\^?\s*[A-Za-z]\s*Y\b/i;

function biologyScore(request: AnswerRequest): number {
  const text = request.question.map((b) => (typeof b?.content === 'string' ? b.content : '')).join('\n').slice(0, 2000);
  let score = request.subject === 'biology' ? 0.7 : request.subject === 'general' ? 0.3 : 0.05;
  const hits = findEntries(text).length;
  if (hits > 0) score += 0.2;
  if (hits > 1) score += 0.1;
  if (findCross(text) !== null || GENETICS.test(text)) score += 0.3;
  return Math.min(1, Math.round(score * 100) / 100);
}

export function createBiologySolver(options?: SolverOptions): ScienceSolver {
  const { timeLimitMs } = solverOptions(options);
  const run = (request: AnswerRequest, signal: AbortSignal) => runSolver('biology', request, signal, (q, budget) => analyzeBiology(q.lines.map((l) => l.text), request.mode, budget), timeLimitMs);
  return Object.freeze({
    subject: 'biology' as const,
    canHandle(request: AnswerRequest): number { try { return biologyScore(request); } catch { return 0; } },
    async analyze(request: AnswerRequest, signal: AbortSignal): Promise<ScientificResult> { return (await run(request, signal)).result; },
    async solve(request: AnswerRequest, signal: AbortSignal): Promise<SolverResult> { return (await run(request, signal)).rendered; },
  });
}
