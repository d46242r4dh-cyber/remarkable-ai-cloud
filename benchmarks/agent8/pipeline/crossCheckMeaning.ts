// Agent 8 (R8.7): runs ANOTHER agent's agreement rule (Agent 2's `readingsAgree`, src/recognition/ensemble.ts) on
// the synthetic meaning pairs. The code is imported from an isolated scratch worktree whose path is given on the
// command line. Nothing there is modified.
//   git worktree add --detach <scratch>/wt-a2 origin/<agent-2-branch>
//   node benchmarks/agent8/pipeline/crossCheckMeaning.ts <scratch>/wt-a2/src
// MERGED: the meaning differs but the rule says the readings agree. From two recognizers the two readings would form
// one group with RAISED confidence (mergeCandidates); as a close alternative in a PageReading the line is not capped
// (readingToBlocks). MERGED NOTATION: equal values written differently, merged (informational). SEPARATED: the same
// expression treated as a conflict, which only costs a needless question.
import { MEANING_PAIRS, UNIT_CASE_TEXT } from '../../../tests/fixtures/agent8/meaningPairs.ts';
import { compareMeaning } from '../lib/mathMeaning.ts';

type Kind = 'math' | 'text';
type Reading = { kind: Kind; content: string; confidence: number };
export type Agree = (a: Reading, b: Reading) => boolean;
export interface MeaningCrossCheck {
  readonly checks: number;
  readonly merged: readonly string[];
  readonly mergedNotation: readonly string[];
  readonly separated: readonly string[];
}

/** LaTeX pairs are checked as maths; pairs without LaTeX markup also as text; UNIT_CASE_TEXT as text only. */
export function checkAgreement(agree: Agree): MeaningCrossCheck {
  const merged: string[] = [], mergedNotation: string[] = [], separated: string[] = [];
  let checks = 0;
  const same = (kind: Kind, a: string, b: string) => agree({ kind, content: a, confidence: 0.9 }, { kind, content: b, confidence: 0.9 });
  for (const x of MEANING_PAIRS) {
    const c = compareMeaning(x.a, x.b);
    const kinds: Kind[] = /[\\{}^_]/.test(x.a + x.b) ? ['math'] : ['math', 'text'];
    for (const kind of kinds) {
      checks++;
      const agrees = same(kind, x.a, x.b);
      const label = `${x.id} ${kind}: "${x.a}" and "${x.b}"`;
      if (agrees && (c.verdict === 'meaning-changed' || c.verdict === 'undetermined')) merged.push(`${label} agree (${c.categories[0] ?? '-'})`);
      if (agrees && c.verdict === 'notation-only') mergedNotation.push(label);
      if (!agrees && c.verdict === 'identical') separated.push(label);
    }
  }
  for (const x of UNIT_CASE_TEXT) {
    checks++;
    if (same('text', x.a, x.b)) merged.push(`${x.id} text: "${x.a}" and "${x.b}" agree (unit case)`);
  }
  return { checks, merged, mergedNotation, separated };
}

if (import.meta.main) {
  const dir = process.argv[2];
  if (dir === undefined) { console.error('usage: crossCheckMeaning.ts <worktree>/src'); process.exit(2); }
  const { readingsAgree } = await import(`${dir}/recognition/ensemble.ts`);
  const r = checkAgreement((a, b) => readingsAgree(a, b));
  console.log(JSON.stringify({ checks: r.checks, merged: r.merged.length, mergedNotation: r.mergedNotation.length, separated: r.separated.length }));
  for (const m of r.merged) console.log(`MERGED           ${m}`);
  for (const m of r.mergedNotation) console.log(`MERGED NOTATION  ${m}`);
  for (const s of r.separated) console.log(`SEPARATED        ${s}`);
}
