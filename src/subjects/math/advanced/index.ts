// Agent 3: dispatcher for the advanced mathematics capabilities (Batch 2). Each capability is
// a bounded, verified subset; the first whose pattern matches handles the question.
import type { Budget } from '../shared/limits.ts';
import type { ScientificResult } from '../shared/result.ts';
import type { AdvancedCapability, AdvancedInput } from './common.ts';
import { CALCULUS } from './calculus.ts';
import { LIMITS_CAPABILITY } from './limits.ts';
import { LINALG } from './linalg.ts';
import { STATISTICS } from './stats.ts';
import { ALGEBRA, SYSTEMS } from './algebra.ts';
import { EXPONENTIAL } from './expo.ts';
import { TRIGONOMETRY } from './trig.ts';
import { SEQUENCES } from './sequences.ts';
import { FUNCTIONS } from './functions.ts';
import { ABSOLUTE } from './absolute.ts';
import { OPTIMIZATION } from './optimize.ts';
import { ANGLE_CONVERSION } from './angles.ts';

export const CAPABILITIES: readonly AdvancedCapability[] = Object.freeze([ANGLE_CONVERSION, LIMITS_CAPABILITY, CALCULUS, OPTIMIZATION, LINALG, FUNCTIONS, STATISTICS, SEQUENCES, EXPONENTIAL, TRIGONOMETRY, ABSOLUTE, SYSTEMS, ALGEBRA]);

/** Run the first matching advanced capability; null when none applies or it declines. */
export function analyzeAdvanced(input: AdvancedInput, budget: Budget): ScientificResult | null {
  for (const c of CAPABILITIES) {
    if (!c.matches(input.lower)) continue;
    const r = c.analyze(input, budget);
    if (r !== null) return r;
  }
  return null;
}
