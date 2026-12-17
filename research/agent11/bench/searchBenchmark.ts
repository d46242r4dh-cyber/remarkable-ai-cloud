// EXPERIMENTAL — Agent 11 search benchmark (F11.2 PART A). Synthetic corpus only.
// Run (one size per process for clean heap numbers):
//   node --expose-gc research/agent11/bench/searchBenchmark.ts 1000
// Prints one markdown table row plus a determinism digest. No network, no files written.
// Methodology (aligned with Agent 7 BENCHMARK-METHODOLOGY labels and Agent 9 seeded determinism):
//   fixed seed 11; 5 warm-up + 40 timed iterations per query type; median and p95; heap measured
//   after forced GC; results labelled [M-cloud] — never representative of the owner's laptop.
import { createHash } from 'node:crypto';
import { SearchIndexV2, type Filters } from '../../../prototypes/agent11/searchV2.ts';
import { syntheticCorpus } from '../../../tests/fixtures/agent11/syntheticCorpus.ts';

const pages = Number(process.argv[2] ?? '1000');
if (!Number.isSafeInteger(pages) || pages < 1 || pages > 20_000) throw new Error('pages must be 1..20000');
const notebooks = Math.max(4, Math.min(40, Math.round(pages / 100)));
const gc = (globalThis as { gc?: () => void }).gc;
if (gc === undefined) throw new Error('run with --expose-gc');

const corpus = syntheticCorpus({ pages, notebooks, seed: 11 });
gc(); gc();
const heap0 = process.memoryUsage().heapUsed;
const idx = new SearchIndexV2();
for (let i = 0; i < notebooks; i++) idx.optIn(`nb_syn_${i}`);
let t = performance.now();
for (const r of corpus) idx.upsert(r);
const buildMs = performance.now() - t;
gc(); gc();
const heapMB = (process.memoryUsage().heapUsed - heap0) / 1048576;

const all: Filters = { notebooks: Array.from({ length: notebooks }, (_, i) => `nb_syn_${i}`) };
const queries: [string, string, Filters, 'keyword' | 'phrase' | 'formula' | 'variable' | 'term'][] = [
  ['keyword', 'force acceleration', all, 'keyword'],
  ['phrase', 'kinetic energy', all, 'phrase'],
  ['formula', 'F = m a', all, 'formula'],
  ['variable', 'v_0', all, 'variable'],
  ['term', 'ATP', all, 'term'],
  ['filtered', 'equation root', { notebooks: all.notebooks.slice(2, 4), subjects: ['mathematics'], dateFrom: '2026-03-01', dateTo: '2026-06-30' }, 'keyword'],
];
const digest = createHash('sha256');
const timing: Record<string, { med: number; p95: number; hits: number }> = {};
for (const [name, q, f, mode] of queries) {
  for (let i = 0; i < 5; i++) idx.search(q, f, mode);
  const xs: number[] = [];
  let hits = 0;
  for (let i = 0; i < 40; i++) {
    t = performance.now();
    const h = idx.search(q, f, mode);
    xs.push(performance.now() - t);
    hits = h.length;
    if (i === 0) digest.update(JSON.stringify(h.map((x) => [x.provenance.notebook, x.provenance.pageKey, x.score])));
  }
  xs.sort((a, b) => a - b);
  timing[name] = { med: xs[Math.floor(xs.length / 2)]!, p95: xs[Math.floor(xs.length * 0.95)]!, hits };
}

// Incremental operations.
const sample = corpus[Math.floor(pages / 2)]!;
t = performance.now();
idx.upsert({ ...sample, snapshot: 'snap_syn_edit', blocks: [...sample.blocks.slice(1), { kind: 'text', content: 'edited synthetic line about momentum', confidence: 0.9 }] });
const updateMs = performance.now() - t;
t = performance.now();
idx.removePage(sample.notebook, sample.pageKey);
const deleteMs = performance.now() - t;
t = performance.now();
idx.optOut('nb_syn_0');
const optOutMs = performance.now() - t;
idx.optIn('nb_syn_0');
t = performance.now();
const rb = idx.rebuild(corpus);
const rebuildMs = performance.now() - t;
const stats = idx.stats();

const f = (x: number): string => (x < 10 ? x.toFixed(2) : x.toFixed(0));
console.log(`| ${pages} | ${notebooks} | ${f(buildMs)} | ${heapMB.toFixed(1)} | ${(stats.estimatedBytes / 1048576).toFixed(1)} | ${stats.terms} | ${stats.postings} | ` +
  queries.map(([n]) => `${f(timing[n]!.med)} / ${f(timing[n]!.p95)}`).join(' | ') +
  ` | ${f(updateMs)} | ${f(deleteMs)} | ${f(optOutMs)} | ${f(rebuildMs)} (${rb.indexed}) |`);
console.log(`digest ${pages}: ${digest.digest('hex').slice(0, 16)}  hits: ${queries.map(([n]) => `${n}=${timing[n]!.hits}`).join(' ')}`);
