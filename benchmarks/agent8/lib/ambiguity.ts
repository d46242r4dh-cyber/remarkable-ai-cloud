// Agent 8 (R8.2 Part G, with Agent 3): classify an alternative reading of handwritten maths against the intended
// expression. Pure. Classes:
//   exact           – identical under faithful tokenization (whitespace only);
//   equivalent      – different symbols, numerically equivalent on every probe (still NOT the same text: keep both);
//   result-changing – not shown equivalent (including "not evaluable": equivalence that cannot be shown is treated as a change);
//   unsupported     – the reading uses notation outside the supported subset.
// Nothing is ever corrected: the original reading and every alternative are kept; the class only decides whether to clarify.
import { faithfulKey, unknownCommands } from './latex.ts';
import { mathEquivalence } from './equivalence.ts';

export type AmbiguityClass = 'exact' | 'equivalent' | 'result-changing' | 'unsupported';
export const AMBIGUITY_CLASSES: readonly AmbiguityClass[] = ['exact', 'equivalent', 'result-changing', 'unsupported'];

export function classifyReading(intended: string, reading: string): { cls: AmbiguityClass; evidence: string } {
  const unknown = unknownCommands(reading);
  if (unknown.length > 0) return { cls: 'unsupported', evidence: `unknown notation ${unknown.join(' ')}` };
  if (faithfulKey(intended) === faithfulKey(reading)) return { cls: 'exact', evidence: 'faithful tokens identical' };
  const eq = mathEquivalence(intended, reading);
  if (eq === 'equivalent') return { cls: 'equivalent', evidence: 'numerically equivalent on all probes' };
  return { cls: 'result-changing', evidence: eq === 'not-equivalent' ? 'numerically different' : 'equivalence not evaluable: treated as a change' };
}

/** What the pipeline should do with a set of plausible readings. Never auto-correct; clarify when any reading changes the result. */
export function decisionFor(classes: readonly AmbiguityClass[]): 'accept' | 'accept-keep-alternatives' | 'clarify' | 'mark-incomplete' {
  if (classes.includes('unsupported')) return 'mark-incomplete';
  if (classes.includes('result-changing')) return 'clarify';
  if (classes.includes('equivalent')) return 'accept-keep-alternatives';
  return 'accept';
}
