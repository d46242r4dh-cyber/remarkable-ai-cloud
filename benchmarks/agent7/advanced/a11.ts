// Agent 7 P7.2 Part J: resource checks of Agent 11's advanced-feature PROTOTYPES at their own declared limits.
// Complements (does not repeat) Agent 11's search benchmark: index memory at the posting cap, index churn
// (repeated update/delete/opt-out: does memory accumulate?), and the dependency graph, templates and context
// selection at their limits. Read-only use of Agent 11's code; synthetic data (Agent 11's own seeded corpus).
//
//   node benchmarks/agent7/advanced/a11.ts --a11=<checkout> [--write]
// One child process per experiment, sequential, with the owner's resource policy (lib/resourcePolicy.ts: 300 MB floor plus the declared peak, 30 s observation).

import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { POLICY, checkBetweenSteps, childPeakMB, preflight, settleFromArgs } from '../lib/resourcePolicy.ts';
import { importFrom, liveBytes, rssPeakMB, round, settle } from '../resilience/lib.ts';

type M = Record<string, any>;
const MB = 1024 * 1024;
const HERE = dirname(fileURLToPath(import.meta.url));
const EXPERIMENTS: { id: string; heapMB: number }[] = [
  { id: 'search-cap', heapMB: 1024 },
  { id: 'search-churn', heapMB: 512 },
  { id: 'graph-limits', heapMB: 512 },
  { id: 'templates-limits', heapMB: 512 },
  { id: 'context-limits', heapMB: 512 },
];

async function child(id: string, root: string): Promise<M> {
  const { SearchIndexV2, SEARCH2_LIMITS } = await importFrom(root, 'prototypes/agent11/searchV2.ts');
  const { syntheticCorpus } = await importFrom(root, 'tests/fixtures/agent11/syntheticCorpus.ts');
  const t0 = performance.now();
  if (id === 'search-cap') {
    // Denser records (480 words) so the 20,000-record limit can reach the 6,000,000-posting cap.
    const pages = 20_000, notebooks = 40;
    const base = await settle();
    const idx = new SearchIndexV2();
    for (let i = 0; i < notebooks; i++) idx.optIn(`nb_syn_${i}`);
    const curve: M[] = [];
    let stoppedAt: M | null = null;
    const batch = 2_000;
    for (let start = 0; start < pages && stoppedAt === null; start += batch) {
      const recs = syntheticCorpus({ pages: Math.min(pages, start + batch), notebooks, seed: 11, wordsPerPage: 480 }).slice(start);
      const tb = performance.now();
      for (const r of recs) { try { idx.upsert(r); } catch (e) { stoppedAt = { record: start, code: (e as M).code ?? String(e) }; break; } }
      const ms = performance.now() - tb;
      const s = idx.stats();
      const live = (await settle()) - base;
      curve.push({ records: s.records ?? s.docs ?? start + recs.length, postings: s.postings, settledMB: round(live / MB), estimatedMB: round(s.estimatedBytes / MB), bytesPerPosting: round(live / s.postings, 1), batchMs: round(ms) });
    }
    const q = performance.now(); idx.search('force acceleration', { notebooks: Array.from({ length: notebooks }, (_, i) => `nb_syn_${i}`) }, 'keyword'); const qms = performance.now() - q;
    return { curve, stoppedAt, limits: { maxRecords: SEARCH2_LIMITS.maxRecords, maxPostings: SEARCH2_LIMITS.maxPostings }, keywordQueryAtEndMs: round(qms), rssPeakMB: rssPeakMB(), wallMs: round(performance.now() - t0) };
  }
  if (id === 'search-churn') {
    // 1,000 pages indexed, then 10 rounds: every page edited (new snapshot, one block changed), 10 % removed
    // and re-added, one notebook opted out and back in with a rebuild of its pages. Memory must not grow.
    const pages = 1_000, notebooks = 10;
    const corpus: M[] = syntheticCorpus({ pages, notebooks, seed: 11 });
    const base = await settle();
    const idx = new SearchIndexV2();
    for (let i = 0; i < notebooks; i++) idx.optIn(`nb_syn_${i}`);
    for (const r of corpus) idx.upsert(r);
    const rounds: M[] = [{ round: 0, settledMB: round(((await settle()) - base) / MB), postings: idx.stats().postings, terms: idx.stats().terms }];
    for (let k = 1; k <= 10; k++) {
      const tb = performance.now();
      for (const r of corpus) idx.upsert({ ...r, snapshot: `snap_syn_r${k}`, blocks: [...r.blocks.slice(1), { kind: 'text', content: `edited synthetic line ${k} about momentum and pressure`, confidence: 0.9 }] });
      for (let i = 0; i < pages; i += 10) { idx.removePage(corpus[i].notebook, corpus[i].pageKey); idx.upsert({ ...corpus[i], snapshot: `snap_syn_back${k}` }); }
      idx.optOut('nb_syn_0'); idx.optIn('nb_syn_0'); for (const r of corpus) if (r.notebook === 'nb_syn_0') idx.upsert({ ...r, snapshot: `snap_syn_opt${k}` }); // rebuild(source) would replace the WHOLE index
      const ms = performance.now() - tb;
      const s = idx.stats();
      rounds.push({ round: k, settledMB: round(((await settle()) - base) / MB), postings: s.postings, terms: s.terms, roundMs: round(ms) });
    }
    const first = rounds[1]!, last = rounds[rounds.length - 1]!;
    return { rounds, growthRound1to10MB: round(last.settledMB - first.settledMB), postingsRound1to10: last.postings - first.postings, termsRound1to10: last.terms - first.terms, rssPeakMB: rssPeakMB(), wallMs: round(performance.now() - t0) };
  }
  if (id === 'graph-limits') {
    const { SymbolTable, VARIABLE_LIMITS } = await importFrom(root, 'prototypes/agent11/variables.ts');
    const G = await importFrom(root, 'prototypes/agent11/dependencyGraph.ts');
    const lines = (v0: number, n: number): M[] => Array.from({ length: n }, (_, i) => ({ id: `l${i}`, notebook: 'nb_syn_0', pageIndex: 0, line: i + 1, content: i === 0 ? `x_0 = ${v0}` : `x_${i} = x_${i - 1} + 1`, confidence: 0.9 }));
    const rows: M[] = [];
    for (const n of [50, 100, 200]) {
      const tb = performance.now(); const before = SymbolTable.build('nb_syn_0', lines(2, n)); const buildMs = performance.now() - tb;
      const after = SymbolTable.build('nb_syn_0', lines(3, n));
      const te = performance.now(); const g = G.buildGraph(before, 0); const res = G.evaluateAll(g, before); const evalMs = performance.now() - te;
      const tp = performance.now(); const p = G.proposeRecalculation(before, after, 0); const propMs = performance.now() - tp;
      rows.push({ symbols: n, tableBuildMs: round(buildMs), graphEvalMs: round(evalMs), results: res.size, proposeMs: round(propMs), budgetExhausted: p.budgetExhausted ?? null, recalculated: (p.results?.size ?? p.stale?.length ?? null) });
    }
    let overLimit: string;
    try { G.buildGraph(SymbolTable.build('nb_syn_0', lines(2, Math.min(VARIABLE_LIMITS.maxLines, 260))), 0); overLimit = 'accepted'; } catch (e) { overLimit = (e as M).code ?? String(e); }
    const base = await settle();
    for (let k = 0; k < 500; k++) G.proposeRecalculation(SymbolTable.build('nb_syn_0', lines(k, 200)), SymbolTable.build('nb_syn_0', lines(k + 1, 200)), 0);
    const retained = (await settle()) - base;
    return { rows, over200Symbols: overLimit, repeated500ProposalsRetainedMB: round(retained / MB), limits: G.GRAPH_LIMITS, rssPeakMB: rssPeakMB(), wallMs: round(performance.now() - t0) };
  }
  if (id === 'templates-limits') {
    const T = await importFrom(root, 'prototypes/agent11/templatesV2.ts');
    const rows: M[] = [];
    for (const kind of T.TEMPLATE2_KINDS as string[]) {
      for (const variant of (kind === 'graph-paper' ? ['dense', 'dense-lines', 'sparse'] : ['dense', 'sparse']) as ('dense' | 'dense-lines' | 'sparse')[]) {
        const dense = variant !== 'sparse';
        const params: M = {};
        for (const [k, s] of Object.entries(T.TEMPLATE2_SCHEMAS[kind] as M) as [string, M][]) {
          if (s.type === 'int') params[k] = dense ? s.max : s.min;
          else if (s.type === 'num') params[k] = /mm/i.test(k) ? (dense ? s.min : s.max) : (dense ? s.max : s.min);
          else if (s.type === 'bool') params[k] = dense;
          else params[k] = dense ? s.values[s.values.length - 1] : s.values[0];
        }
        if (variant === 'dense-lines') params.style = 'lines'; // densest VALID grid: dot grids below 5 mm are refused by design
        const tb = performance.now();
        try {
          const doc = T.buildTemplate2({ kind, title: 'Synthetic template', params });
          let pdfChars = 0; for (let p = 0; p < doc.pages.length; p++) pdfChars += T.toPdfContent(doc, p).length;
          const svg = T.toSvg(doc, 0).length;
          rows.push({ kind, variant, pages: doc.pages.length, maxPrimitivesPerPage: Math.max(...doc.pages.map((p: M) => p.prims.length)), contentBytes: T.contentBytes(doc), pdfContentChars: pdfChars, svgPage0Chars: svg, ms: round(performance.now() - tb) });
        } catch (e) { rows.push({ kind, variant, error: (e as M).code ?? String(e), ms: round(performance.now() - tb) }); }
      }
    }
    return { rows, limits: T.TEMPLATE2_LIMITS, worstContentBytes: Math.max(...rows.map((r) => r.contentBytes ?? 0)), worstMs: Math.max(...rows.map((r) => r.ms)), rssPeakMB: rssPeakMB(), wallMs: round(performance.now() - t0) };
  }
  if (id === 'context-limits') {
    const C = await importFrom(root, 'prototypes/agent11/contextSelection.ts');
    const words = 'force mass acceleration velocity energy momentum pressure cell enzyme photosynthesis equation root'.split(' ');
    const cand = (n: number): M[] => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, notebook: `nb_syn_${i % 3}`, pageIndex: i % 50, source: ['same-page', 'earlier-page', 'class-note', 'previous-ai-response'][i % 4], text: Array.from({ length: 200 }, (_, j) => words[(i * 7 + j) % words.length]).join(' ').slice(0, C.CONTEXT_LIMITS.maxItemChars), confidence: 0.6 + (i % 4) / 10, writtenAt: i }));
    const grant = { requestNotebook: 'nb_syn_0', extraNotebooks: ['nb_syn_1'], allowPreviousResponses: true, allowClassNotes: true, learningMemoryEnabled: false, examMode: false };
    const rows: M[] = [];
    for (const n of [50, 200, 500]) {
      const cs = cand(n); const xs: number[] = [];
      let sel: M = {};
      for (let r = 0; r < 25; r++) { const tb = performance.now(); sel = C.selectContext('What is the acceleration when the force doubles?', cs, grant); xs.push(performance.now() - tb); }
      xs.sort((a, b) => a - b);
      rows.push({ candidates: n, medianMs: round(xs[12]!, 3), p95Ms: round(xs[23]!, 3), selected: sel.items?.length ?? sel.selected?.length ?? null, chars: sel.totalChars ?? null });
    }
    let over: string; try { C.selectContext('q', cand(C.CONTEXT_LIMITS.maxCandidates + 1), grant); over = 'accepted'; } catch (e) { over = (e as M).code ?? String(e); }
    return { rows, overMaxCandidates: over, limits: C.CONTEXT_LIMITS, rssPeakMB: rssPeakMB(), wallMs: round(performance.now() - t0) };
  }
  throw new Error(`unknown experiment ${id}`);
}

async function main(): Promise<void> {
  const root = process.argv.find((a) => a.startsWith('--a11='))?.slice(6);
  if (root === undefined) throw new Error('--a11=<checkout> required');
  const only = process.argv.find((a) => a.startsWith('--child='))?.slice(8);
  if (only !== undefined) { process.stdout.write(`${JSON.stringify(await child(only, root))}\n`); return; }
  const out: M = {};
  const pre = await preflight(childPeakMB(Math.max(...EXPERIMENTS.map((e) => e.heapMB))), settleFromArgs(process.argv));
  if (!pre.ok) { console.error(`refusing to start: ${pre.reason}`); process.exitCode = 2; return; }
  for (const e of EXPERIMENTS) {
    const step = checkBetweenSteps(childPeakMB(e.heapMB));
    if (!step.ok) { out[e.id] = { skipped: step.reason }; break; } // no automatic retry, stop the sequence
    const r = spawnSync(process.execPath, ['--expose-gc', `--max-old-space-size=${e.heapMB}`, fileURLToPath(import.meta.url), `--a11=${root}`, `--child=${e.id}`], { encoding: 'utf8', timeout: 300_000, maxBuffer: 16 * MB });
    const line = r.stdout.trim().split('\n').pop() ?? '';
    try { out[e.id] = { heapLimitMB: e.heapMB, ...JSON.parse(line) }; } catch { out[e.id] = { heapLimitMB: e.heapMB, error: r.signal ?? `exit ${r.status}` }; }
    console.log(e.id, JSON.stringify(out[e.id]).slice(0, 400));
  }
  if (process.argv.includes('--write')) {
    const dir = join(HERE, '..', 'results'); mkdirSync(dir, { recursive: true });
    const tag = process.argv.find((a) => a.startsWith('--tag='))?.slice(6);
    if (tag !== undefined && !/^[a-z0-9-]{1,32}$/.test(tag)) throw new Error('invalid --tag');
    writeFileSync(join(dir, `a11-prototypes${tag ? `-${tag}` : ''}.json`), `${JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, platform: process.platform, resourcePolicy: { ...POLICY, preflight: pre }, ...out }, null, 1)}\n`);
  }
}

if (import.meta.main) await main();
void liveBytes;
