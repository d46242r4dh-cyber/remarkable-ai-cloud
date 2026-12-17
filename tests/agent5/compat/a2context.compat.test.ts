// Agent 5 (I9, after cutoff Q): Agent 2's incomplete-question check (A2 4fa4b2a) on complete and
// incomplete maths questions, through the public analyzeContext.
//
// Why it matters: a question flagged 'incomplete-question' is not answered; the student is asked to
// finish it (fail-safe). A complete everyday question flagged this way never gets an answer, so the
// first working version would refuse it. Agent 9's render2 test hit one case after the cutoff.
//
// Synthetic questions only. Runs against Agent 2's implementation named by A5_IMPL_A2 (a checkout
// or the combined tree); skipped otherwise, and where the check does not exist (before 4fa4b2a).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { importImpl, skipReason } from './harness.ts';

const A: any = await importImpl('A2', 'src/context/analysis.ts');
const skip = A === null ? skipReason('A2', 'missing-interface', 'src/context/analysis.ts')
  : typeof A.unclosedBracket !== 'function' ? 'missing-interface: the incomplete-question bracket check (added at A2 4fa4b2a)' : undefined;

const incomplete = (q: string) => A.analyzeContext({ question: [{ kind: 'math', content: q, confidence: 0.95, bbox: { x: 100, y: 200, width: 600, height: 80 } }], context: [] })
  .clarify.some((c: any) => c.type === 'incomplete-question');

// I9-P2 (A2 4fa4b2a): a closing bracket after a one- or two-digit number and before a space ("3) ")
// was taken for a part label like "1)" and removed, so the bracket looked unclosed. Fixed at A2
// a7070af (a part label counts only at the start of a line and before text); these cases fail on
// 4fa4b2a..a7070af^ and pass from a7070af (verified on the combined tree at cutoff R).

describe('A2 compat (I9, after cutoff Q): incomplete-question check on maths questions', { skip }, () => {
  test('[I9-P2 control] a bracket left open is incomplete', () => {
    assert.equal(incomplete('Simplify (2x + 1'), true);
  });
  test('[I9-P2 control] complete questions without a number before ")" are answered', () => {
    for (const q of ['Expand (x + 1)(x + 2)', 'a) Solve x + 1 = 2', 'Solve 3x - 5 = 7']) assert.equal(incomplete(q), false, q);
  });
  test('[I9-P2 control] a part label at the start is removed, and a bracket left open after it is still incomplete', () => {
    assert.equal(incomplete('(a) Simplify (2x + 1'), true);
  });
  for (const q of ['Solve 2(x + 3) = 10', 'Solve (x - 5) = 7', 'Solve sqrt(x + 7) = x + 1']) {
    test(`[I9-P2] "${q}" is complete and is answered`, () => {
      assert.equal(incomplete(q), false);
    });
  }
});
