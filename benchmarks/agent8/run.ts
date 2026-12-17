// Agent 8: score candidate recognition output against synthetic (or owner-local) ground truth.
// Usage:
//   node benchmarks/agent8/run.ts transcription <corpus.json> <predictions.json> [--json]
//   node benchmarks/agent8/run.ts commands <commands.json> <outcomes.json> [--json]
//   node benchmarks/agent8/run.ts security <commandSecurity.json> <outcomes.json> [--json]
// Reads the two files, prints a Markdown summary (or JSON with --json) to stdout. Writes nothing,
// contacts nothing. Real-handwriting ground truth stays on the owner's PC (PHYSICAL-TRIAL-PROPOSAL.md);
// never commit it or its results to this repository.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { validateCorpus, type Corpus } from './lib/schema.ts';
import { scoreBenchmark } from './lib/score.ts';
import { COMMAND_LABELS, scoreCommands, type CommandLabel, type CommandOutcome } from './lib/commands.ts';
import { benchmarkMarkdown, commandMarkdown, securityMarkdown } from './lib/report.ts';
import { scoreCommandSecurity, type EmittedOutcome, type SecurityCaseLike } from './lib/commandSecurity.ts';

function readJson(path: string): unknown {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { throw new Error(`cannot read JSON: ${basename(path)}`); }
}

export function scoreCommandFiles(cases: unknown, outcomes: unknown): { outcomes: CommandOutcome[]; problems: string[] } {
  const problems: string[] = [];
  const cs = (cases as { cases?: unknown[] })?.cases;
  const os = (outcomes as { outcomes?: unknown[] })?.outcomes;
  if (!Array.isArray(cs) || !Array.isArray(os)) return { outcomes: [], problems: ['malformed command files'] };
  const byId = new Map<string, { detected: CommandLabel; confidence: number }>();
  for (const o of os as Record<string, unknown>[]) {
    if (typeof o?.id !== 'string' || !COMMAND_LABELS.includes(o.detected as CommandLabel)) { problems.push('outcome: malformed entry'); continue; }
    const c = typeof o.confidence === 'number' && o.confidence >= 0 && o.confidence <= 1 ? o.confidence : 0;
    byId.set(o.id, { detected: o.detected as CommandLabel, confidence: c });
  }
  const out: CommandOutcome[] = [];
  for (const c of cs as Record<string, unknown>[]) {
    const o = byId.get(c.id as string);
    // A case with no outcome counts as "nothing detected" and is reported.
    if (o === undefined) problems.push(`case ${String(c.id)}: no outcome (scored as none)`);
    out.push({ id: c.id as string, category: c.category as string, expected: c.expected as CommandLabel, detected: o?.detected ?? 'none', confidence: o?.confidence ?? 0 });
  }
  return { outcomes: out, problems };
}

if (import.meta.main) {
  const [mode, a, b] = process.argv.slice(2);
  const asJson = process.argv.includes('--json');
  if ((mode !== 'transcription' && mode !== 'commands' && mode !== 'security') || a === undefined || b === undefined) {
    console.error('usage: run.ts transcription|commands|security <ground-truth.json> <predictions.json> [--json]');
    process.exitCode = 2;
  } else if (mode === 'security') {
    const cases = (readJson(a) as { cases?: unknown }).cases, emitted = (readJson(b) as { outcomes?: unknown }).outcomes;
    if (!Array.isArray(cases) || !Array.isArray(emitted)) { console.error('malformed security files'); process.exitCode = 1; }
    else {
      const r = scoreCommandSecurity(cases as SecurityCaseLike[], (emitted as EmittedOutcome[]).filter((e) => typeof e?.id === 'string'));
      console.log(asJson ? JSON.stringify(r, null, 1) : securityMarkdown(basename(b), r, 'Outcomes scored against SYNTHETIC command-security observations. Not evidence of accuracy on real handwriting.'));
    }
  } else if (mode === 'transcription') {
    const corpus = readJson(a);
    const errs = validateCorpus(corpus);
    if (errs.length > 0) { console.error(errs.join('\n')); process.exitCode = 1; }
    else {
      const r = scoreBenchmark(corpus as Corpus, readJson(b), basename(b));
      console.log(asJson ? JSON.stringify(r, null, 1) : benchmarkMarkdown(r));
    }
  } else {
    const preds = readJson(b) as { meta?: { source?: string; modelInference?: boolean } };
    const { outcomes, problems } = scoreCommandFiles(readJson(a), preds);
    const r = scoreCommands(outcomes);
    const disclaimer = preds.meta?.source === 'model-output' && preds.meta.modelInference === true
      ? 'Model output on SYNTHETIC command cases. Not evidence of accuracy on real handwriting.'
      : 'SYNTHETIC VALIDATION ONLY: no recognition model was run.';
    console.log(asJson ? JSON.stringify({ problems, report: r }, null, 1) : `${commandMarkdown(basename(b), r, disclaimer)}${problems.length ? `\nProblems:\n${problems.map((p) => `- ${p}`).join('\n')}\n` : ''}`);
  }
}
