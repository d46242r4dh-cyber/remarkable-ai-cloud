// RECORDED Agent 3 output: NOT a mock, and not live when the tests run. Captured by Agent 4 in a disposable combined
// tree (main ed69d20 with Agent 1 507b6ed, Agent 2 f6cd879, Agent 3 23a125d, Agent 5 ee8d354, Agent 9 4897681 and
// Agent 4's branch), through Agent 2's answer flow with Agent 3's live solvers, using Agent 9's R9.6 harness.
// Agent 2 built the request in 'adaptive' mode, so Agent 3 withheld its correction ("hints first") and returned a
// check of the student's work with no Answer section. The non-contract `evidence` field was removed.
// Synthetic question only; no notebook content. Re-record when Agent 3 changes.
import type { SolverResult } from '../../../src/contracts/index.ts';

export const AGENT3_LIVE_COMMIT = '23a125d';

/** Agent 9 R9-S01: "Evaluate 3/4 + 1/6" with the student's wrong line "3/4 + 1/6 = 4/10". */
export const WRONG_FRACTION_WORK: { readonly lines: readonly string[]; readonly result: SolverResult } = {
  lines: ['Evaluate 3/4 + 1/6', '3/4 + 1/6 = 4/10'],
  result: {
    verified: false,
    warnings: [],
    sections: [
      { heading: 'Interpreted question', text: 'Your work:\n3/4 + 1/6 = 4/10', source: 'engine' },
      { heading: 'Check of your work', text: 'There is a mistake in your work.\nLine 1: ✗ 3/4 + 1/6 = 4/10\n\nStep 1: 4/10\nStatus: verified error — proven by exact calculation or checking.\nWhat looks wrong: 3/4 + 1/6 does not equal 2/5.\nWhy: Calculating exactly gives …, so the written value 2/5 is not equal to the previous expression.\nHint: Recalculate 3/4 + 1/6 carefully, one operation at a time.\nSuggested correction: withheld for now (hints first). Ask for the full solution to see it.', source: 'engine' },
      { heading: 'Hints', text: 'Hint 1: Recalculate 3/4 + 1/6 carefully, one operation at a time.', source: 'engine' },
      { heading: 'Key concepts', text: 'Solving equations: An equation is a balance: doing the same operation to both sides keeps it true. Undo operations in reverse order to isolate the variable, then check by substituting the answer into the original equation.\n\nOrder of operations: Brackets first, then exponents (powers and roots), then multiplication and division from left to right, then addition and subtraction from left to right (BEDMAS / PEMDAS).', source: 'engine' },
      { heading: 'About this answer', text: 'Calculated by the deterministic science engine (exact arithmetic, no AI-generated content).', source: 'engine' },
    ],
  },
};
