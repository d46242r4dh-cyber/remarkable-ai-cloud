// Agent 8 (R8.6, R8.7): real-handwriting acceptance CLI. Runs on the owner's PC over private local files.
// It prints aggregate numbers only: never a transcription, a reading or an id-to-text mapping.
//
//   node benchmarks/agent8/acceptance.ts checklist
//   node benchmarks/agent8/acceptance.ts seal  <items.json>
//   node benchmarks/agent8/acceptance.ts score <items.json> <outputs.json> --split dev|heldout
//        [--claim owner|cross-writer] [--seal <hex>] [--log <runs.json>] [--authorization <authorization.json>]
//
// Held-out scoring needs --seal (recorded before any recognizer ran on held-out ink) and --log; after a successful
// held-out score, the CLI appends { seal, configHash } to the log, so the same set cannot score another configuration.
// The claim (R8.7) is 'owner' by default: the owner's items only. 'cross-writer' scores only writers who wrote nothing
// used in development, and each gate shows the weakest of them.
// Held-out content must not repeat committed synthetic text: seal and score read every string of the committed
// fixtures (tests/fixtures/agent8) and refuse a held-out reference that repeats one.
//
// Every file (items, outputs, authorization, log) must lie in the private recognition folder,
// <LocalAppData>\reMarkableAIBridge\recognition, and outside any synced folder, also once links are resolved
// (Agent 6 S8 P-2; lib/privateFiles.ts). A refusal names the argument, never the path.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { COVERAGE, CRITERIA, CROSS_WRITER_MIN_WRITERS, claimItems, committedPromptKeys, committedRepeats, coverageShortfalls, groundTruthProblem, itemsProblems,
  scoreAcceptance, seal, separationProblems, writerOf, type AcceptanceFile, type Claim, type OutputsFile, type RunRecord } from './lib/acceptance.ts';
import type { Evidence } from './lib/evaluation.ts';
import { checkPrivateFile, writePrivateFile } from './lib/privateFiles.ts';

const fail = (msg: string): never => { console.log(`refused: ${msg}`); process.exit(1); };
// Node's own error text holds paths, which can name the user: an unexpected error prints a fixed line (Agent 6 S9-P2c).
process.on('uncaughtException', () => fail('an unexpected error occurred'));
process.on('unhandledRejection', () => fail('an unexpected error occurred'));
const privatePath = (p: string | undefined, what: string, forWrite = false): string => {
  if (p === undefined) return fail(`missing ${what}`);
  const abs = path.resolve(p);
  const problem = checkPrivateFile(abs, forWrite);
  return problem === null ? abs : fail(`${what} ${problem}`);
};
// JSON.parse messages can quote the input, so they are never printed.
const readJson = (p: string | undefined, what: string): unknown => {
  const abs = privatePath(p, what);
  try { return JSON.parse(fs.readFileSync(abs, 'utf8')); } catch { return fail(`${what} could not be read as JSON`); }
};
const flag = (name: string): string | undefined => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };

const FIXTURES = path.join(import.meta.dirname, '..', '..', 'tests', 'fixtures', 'agent8');
/** Every string of the committed synthetic fixtures: JSON files at any depth, and the exports of the TypeScript ones. */
async function committedKeys(): Promise<Set<string>> {
  if (!fs.existsSync(FIXTURES)) return fail('the committed fixtures are missing, so held-out content cannot be checked against them');
  const strings: string[] = [], seen = new WeakSet<object>();
  const walk = (v: unknown): void => {
    if (typeof v === 'string') { strings.push(v); return; }
    if (v === null || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    for (const x of Array.isArray(v) ? v : Object.values(v)) walk(x);
  };
  try {
    for (const e of fs.readdirSync(FIXTURES, { withFileTypes: true, recursive: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(e.parentPath, e.name);
      if (e.isFile() && e.name.endsWith('.json')) walk(JSON.parse(fs.readFileSync(p, 'utf8')));
      else if (e.isFile() && e.name.endsWith('.ts') && e.parentPath === FIXTURES) walk(Object.values(await import(pathToFileURL(p).href) as object));
    }
  } catch { return fail('the committed fixtures could not be read'); }
  return committedPromptKeys(strings);
}
const [cmd, a, b] = process.argv.slice(2);

if (cmd === 'checklist') {
  console.log('Gate 1 (first workflow, behind PC confirmation): point estimate at target, minimum n met.');
  console.log('Gate 2 (daily use): the 95 % lower bound at target; false activation by the exact upper bound.');
  for (const c of CRITERIA) console.log(`${c.id.padEnd(4)} ${c.metric.padEnd(44)} gate 1: ${String(c.t1).padEnd(5)} n >= ${String(c.n1).padEnd(5)} gate 2: ${String(c.t2).padEnd(5)} n >= ${c.n2}`);
  console.log('Held-out coverage for gate 1 (lines, equations or command occurrences):');
  for (const [k, n] of Object.entries(COVERAGE)) console.log(`  ${k.padEnd(30)} >= ${n}`);
  console.log(`Claims: owner (default; the owner's items only) or cross-writer (at least ${CROSS_WRITER_MIN_WRITERS} writers who wrote nothing used in development; each gate shows the weakest).`);
  console.log('Held-out content must be your own wording: a reference that repeats committed synthetic text is refused.');
} else if (cmd === 'seal') {
  const f = readJson(a, 'the items file') as AcceptanceFile;
  const p = itemsProblems(f);
  if (p.length > 0) fail(`${p.length} item problem(s): ${p.slice(0, 5).join('; ')}`);
  const held = f.items.filter((x) => x.split === 'heldout');
  const gt = held.map((x) => groundTruthProblem(x)).filter((x) => x !== null);
  const sep = separationProblems(f.items);
  const repeats = committedRepeats(f.items, await committedKeys()).length;
  const writers = new Set(held.map(writerOf)).size, unseen = claimItems(f.items, 'heldout', 'cross-writer').writers.length;
  console.log(JSON.stringify({ seal: seal(f.items), heldOutItems: held.length, heldOutWriters: writers, writersUnseenInDev: unseen, groundTruthProblems: gt.length,
    committedRepeats: repeats, separationProblems: sep, coverageShortfalls: coverageShortfalls(f.items) }, null, 2));
  if (gt.length > 0 || sep.length > 0 || repeats > 0) process.exit(1);
} else if (cmd === 'score') {
  const f = readJson(a, 'the items file') as AcceptanceFile;
  const o = readJson(b, 'the outputs file') as OutputsFile;
  const split = flag('--split');
  if (split !== 'dev' && split !== 'heldout') fail('--split dev|heldout is required');
  const claim = flag('--claim') ?? 'owner';
  if (claim !== 'owner' && claim !== 'cross-writer') fail('--claim owner|cross-writer');
  const logArg = flag('--log');
  if (split === 'heldout' && logArg === undefined) fail('held-out scoring needs --log <runs.json> (it records that the set is spent)');
  const logPath = logArg === undefined ? undefined : privatePath(logArg, 'the run log', true);
  const log = logPath !== undefined && fs.existsSync(logPath) ? (readJson(logPath, 'the run log') as RunRecord[]) : [];
  if (!Array.isArray(log)) fail('the run log must be a JSON array');
  const authPath = flag('--authorization');
  const evidence: Evidence = authPath === undefined ? { kind: 'simulated' } : { kind: 'measured', authorization: readJson(authPath, 'the authorization record') as never };
  const committed = split === 'heldout' ? await committedKeys() : undefined;
  const r = scoreAcceptance(f, o, { split: split as 'dev' | 'heldout', claim: claim as Claim, sealHex: flag('--seal'), log, evidence, committed });
  if (r.refused.length === 0 && split === 'heldout' && r.seal !== null && !log.some((x) => x.seal === r.seal && x.configHash === o.configHash)) {
    // The look is recorded before any result is shown, so a failed write never leaves an unrecorded look at the held-out
    // set. Never through a link, never into a second name, and a failure prints no path (Agent 6 S9-P2a, P2b, P2c).
    const problem = writePrivateFile(logPath!, JSON.stringify([...log, { seal: r.seal, configHash: o.configHash }], null, 2));
    if (problem !== null) fail(`the run log ${problem}`);
  }
  console.log(JSON.stringify(r, null, 2));
  if (r.refused.length > 0) process.exit(1);
} else {
  fail('usage: checklist | seal <items.json> | score <items.json> <outputs.json> --split dev|heldout [--claim owner|cross-writer] [--seal <hex>] [--log <runs.json>] [--authorization <file>]');
}
