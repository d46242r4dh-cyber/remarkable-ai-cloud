// Agent 8 (R8.4 Part C): runs the ensemble regression catalogue against ANOTHER agent's mergeCandidates, read from an
// isolated scratch worktree whose path is given on the command line. Nothing in that worktree is modified; nothing
// here is imported by production code. Usage:
//   git worktree add --detach <scratch>/wt-a2 origin/<agent-2-branch>
//   node benchmarks/agent8/pipeline/crossCheckEnsemble.ts <scratch>/wt-a2/src/recognition/ensemble.ts
// Output: one line per catalogue pair plus a summary (JSON). Synthetic strings only.

import { MERGE_PAIRS, type MergePair } from '../../../tests/fixtures/agent8/ensembleRegressionR84.ts';
import { agree, merge, LIMITS } from './harness.ts';

type ExtMerge = (c: readonly { recognizer: string; candidate: { content: string; kind: 'text' | 'math'; confidence: number } }[]) => { chosen: { confidence: number; sources: readonly string[] } | null; alternatives: readonly unknown[]; conflict: boolean };

export interface PairOutcome { readonly id: string; readonly expect: MergePair['expect']; readonly merged: boolean; readonly boostedTo: number | null; readonly alternativeKept: boolean; readonly flagged: boolean }

/** Two recognizers, each confident (0.8), each returning one side of the pair. */
export function runPair(p: MergePair, m: ExtMerge): PairOutcome {
  const r = m([{ recognizer: 'r1', candidate: { content: p.a, kind: p.kind, confidence: 0.8 } }, { recognizer: 'r2', candidate: { content: p.b, kind: p.kind, confidence: 0.8 } }]);
  const merged = r.alternatives.length === 0 && (r.chosen?.sources.length ?? 0) === 2;
  return { id: p.id, expect: p.expect, merged, boostedTo: merged ? r.chosen!.confidence : null, alternativeKept: r.alternatives.length > 0, flagged: r.conflict };
}

export function summarize(outcomes: readonly PairOutcome[]) {
  const sep = outcomes.filter((o) => o.expect === 'separate'), agr = outcomes.filter((o) => o.expect === 'agree');
  return {
    separatePairs: sep.length,
    wronglyMerged: sep.filter((o) => o.merged).map((o) => o.id),
    agreePairs: agr.length,
    notMerged: agr.filter((o) => !o.merged).map((o) => o.id),
  };
}

/** Agent 8 harness adapter with the same signature (for comparison in the same report). */
export const harnessMerge: ExtMerge = (c) => merge(c.map((x) => ({ adapter: x.recognizer, candidate: x.candidate })), LIMITS.conflictMargin);
export { agree };

if (import.meta.main) {
  const path = process.argv[2];
  if (path === undefined) { console.error('usage: crossCheckEnsemble.ts <path to ensemble.ts in a scratch worktree>'); process.exit(2); }
  const mod = (await import(path)) as { mergeCandidates: ExtMerge };
  const ext = MERGE_PAIRS.map((p) => runPair(p, mod.mergeCandidates));
  const own = MERGE_PAIRS.map((p) => runPair(p, harnessMerge));
  for (let i = 0; i < MERGE_PAIRS.length; i++) {
    const p = MERGE_PAIRS[i]!, e = ext[i]!, h = own[i]!;
    console.log(`${p.id}\t${p.category}\t${p.expect}\text:${e.merged ? 'MERGED' + (e.boostedTo !== null ? `(${e.boostedTo.toFixed(2)})` : '') : 'separate'}${e.flagged ? ',conflict' : ''}\tharness:${h.merged ? 'MERGED' : 'separate'}`);
  }
  console.log(JSON.stringify({ external: summarize(ext), harness: summarize(own) }));
}
