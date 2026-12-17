// Agent 3: extension points for future advanced mathematics (calculus, matrices, vectors,
// statistics). Each area is registered with its status; until an engine is implemented and
// tested, requests in that area receive an explicit "not supported yet" result.
import type { Budget } from './shared/limits.ts';
import type { ScientificResult } from './shared/result.ts';
import type { QuestionLine } from './shared/request.ts';

export type FutureArea = 'limits' | 'advanced-linear-algebra' | 'inferential-statistics' | 'complex-numbers' | 'differential-equations';

/** A future engine plugs in here. It must be deterministic, bounded by Budget and never use eval. */
export interface MathCapability {
  readonly area: FutureArea;
  /** 0..1, pure. */
  canHandle(lines: readonly QuestionLine[]): number;
  analyze(lines: readonly QuestionLine[], budget: Budget): ScientificResult;
}

interface AreaInfo { readonly area: FutureArea; readonly label: string; readonly pattern: RegExp; readonly planned: string }

/** Areas still outside the supported subset (Batch 2 implemented calculus basics, vectors, matrices, statistics). */
export const FUTURE_AREAS: readonly AreaInfo[] = Object.freeze([
  { area: 'limits', label: 'Limits', pattern: /\b(limit\s+(of|as)|lim\b|approaches|tends to)\b/i, planned: 'limits of rational functions by factoring' },
  { area: 'advanced-linear-algebra', label: 'Advanced linear algebra', pattern: /\b(eigen\w*|rank of|null ?space|row echelon)\b/i, planned: 'row echelon form and rank' },
  { area: 'inferential-statistics', label: 'Inferential statistics', pattern: /\b(regression|z-score|hypothesis test|confidence interval|t-test|chi-squared|correlation coefficient)\b/i, planned: 'z-scores and linear regression' },
  { area: 'complex-numbers', label: 'Complex numbers', pattern: /\b(complex number|imaginary unit|argand)\b/i, planned: 'complex arithmetic' },
  { area: 'differential-equations', label: 'Differential equations', pattern: /\b(differential equation|dy\/dx\s*=)/i, planned: 'separable first-order equations' },
]);

const registered = new Map<FutureArea, MathCapability>();

/** Register an implemented capability (used by future batches and tests). */
export function registerCapability(c: MathCapability): void { registered.set(c.area, c); }
export function capabilityFor(area: FutureArea): MathCapability | undefined { return registered.get(area); }

/** If the text asks for a future area that has no engine yet, the explanation to show; otherwise null. */
export function futureCapabilityFor(text: string): string | null {
  for (const a of FUTURE_AREAS) {
    if (a.pattern.test(text) && !registered.has(a.area)) {
      return `${a.label} is not supported by the mathematics engine yet (a planned extension: ${a.planned}). No answer was invented. Supported now: see the mathematics README (arithmetic through introductory calculus, vectors, matrices, statistics and probability).`;
    }
  }
  return null;
}
