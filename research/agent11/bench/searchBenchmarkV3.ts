// EXPERIMENTAL — Agent 11 search benchmark v3 (F11.3 PART B). Synthetic corpus only.
// Run one size per process for clean heap numbers:
//   node --expose-gc research/agent11/bench/searchBenchmarkV3.ts 1000 [budgetMiB]
// budgetMiB defaults to 50 (Agent 7 J-1). Prints markdown rows plus a determinism digest. No network, no files.
// Labels: [M-cloud] — Linux container, Node version as run; never a Windows or owner-laptop measurement.
import { createHash } from 'node:crypto';
import { SearchServiceV3, type SearchPermission } from '../../../prototypes/agent11/searchV3.ts';
import { syntheticCorpus } from '../../../tests/fixtures/agent11/syntheticCorpus.ts';

const pages = Number(process.argv[2] ?? '1000');
const budgetMiB = Number(process.argv[3] ?? '50');
if (!Number.isSafeInteger(pages) || pages < 1 || pages > 40_000) throw new Error('pages must be 1..40000');
if (!Number.isSafeInteger(budgetMiB) || budgetMiB < 1 || budgetMiB > 600) throw new Error('budgetMiB must be 1..600');
const notebooks = Math.max(4, Math.min(40, Math.round(pages / 100)));
const gc = (globalThis as { gc?: () => void }).gc;
if (gc === undefined) throw new Error('run with --expose-gc');

const corpus = syntheticCorpus({ pages, notebooks, seed: 11 });
const ids = Array.from({ length: notebooks }, (_, i) => `nb_syn_${i}`);
gc(); gc();
const heap0 = process.memoryUsage().heapUsed;
const svc = new SearchServiceV3({ memoryBudgetBytes: budgetMiB * 1048576 });
for (const n of ids) svc.optIn(n);
let t = performance.now();
let accepted = 0, refused = 0;
for (const r of corpus) { try { svc.upsert(r); accepted++; } catch { refused++; } }
const buildMs = performance.now() - t;
gc(); gc();
const heapMB = (process.memoryUsage().heapUsed - heap0) / 1048576;
const st = svc.stats();

const owner: SearchPermission = { principal: 'owner', notebooks: ids };
const limited: SearchPermission = { principal: 'session_b', notebooks: ids.slice(0, 2) };
const queries: [string, string, SearchPermission, 'keyword' | 'phrase' | 'formula-equivalent'][] = [
  ['keyword', 'force acceleration', owner, 'keyword'],
  ['phrase', 'kinetic energy', owner, 'phrase'],
  ['formula≡', 'F = a \\cdot m', owner, 'formula-equivalent'],
  ['permitted-2', 'force acceleration', limited, 'keyword'],
];
const digest = createHash('sha256');
const timing: Record<string, { med: number; p95: number; hits: number }> = {};
for (const [name, q, p, mode] of queries) {
  const xs: number[] = [];
  let hits = 0;
  for (let i = 0; i < 40; i++) {
    const noOp = { dateFrom: `${1910 + i}-01-01` };     // result-neutral filter → distinct cache key: uncached timing
    t = performance.now();
    const h = svc.search(q, noOp, p, mode);
    xs.push(performance.now() - t);
    if (i === 0) { hits = h.length; digest.update(JSON.stringify(h.map((x) => [x.provenance.notebook, x.provenance.pageKey, x.score]))); }
  }
  xs.sort((a, b) => a - b);
  timing[name] = { med: xs[20]!, p95: xs[38]!, hits };
}
t = performance.now();
for (let i = 0; i < 1000; i++) svc.search('force acceleration', {}, owner);
const cachedUs = ((performance.now() - t) / 1000) * 1000;

// Persistence: snapshot, journal of 100 edits, recovery.
t = performance.now();
const snap = svc.snapshot();
const snapMs = performance.now() - t;
for (let i = 0; i < 100; i++) {
  const r = corpus[(i * 37) % accepted]!;
  try { svc.upsert({ ...r, snapshot: `snap_syn_e${i}`, blocks: [{ kind: 'text', content: `edited synthetic line ${i} momentum`, confidence: 0.9 }] }); } catch { /* budget */ }
}
const journal = svc.journalEntries();
t = performance.now();
const rec = SearchServiceV3.recover(snap, journal, { memoryBudgetBytes: budgetMiB * 1048576 });
const recoverMs = performance.now() - t;
if (rec.report.rebuildRequired || rec.report.discarded !== 0) throw new Error('recovery failed');

// Interruptible rebuild (batches of 250).
t = performance.now();
svc.startRebuild(corpus.slice(0, accepted));
let steps = 0;
while (svc.stepRebuild(250).cursor < accepted) steps++;
const rebuilt = svc.commitRebuild().records;
const rebuildMs = performance.now() - t;

const f = (x: number): string => (x < 10 ? x.toFixed(2) : x.toFixed(0));
console.log(`| ${pages} | ${budgetMiB} | ${accepted} | ${refused} | ${f(buildMs)} | ${heapMB.toFixed(1)} | ${st.postings} | ${st.pressure} | ` +
  queries.map(([n]) => `${f(timing[n]!.med)} / ${f(timing[n]!.p95)}`).join(' | ') +
  ` | ${cachedUs.toFixed(1)} µs | ${f(snapMs)} (${(snap.length / 1048576).toFixed(1)} MB) | ${f(recoverMs)} | ${f(rebuildMs)} (${rebuilt}, ${steps + 1} steps) |`);
console.log(`digest ${pages}@${budgetMiB}: ${digest.digest('hex').slice(0, 16)}  hits: ${queries.map(([n]) => `${n}=${timing[n]!.hits}`).join(' ')}`);
