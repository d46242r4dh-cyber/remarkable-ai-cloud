// Agent 7 P7.3 Part H: Agent 11 search v3 (`SearchServiceV3`, F11.3) with DENSE class-note pages — capacity under
// the 50 MiB default budget, early refusal, churn (journal growth), deletion (does deleted text leave memory?),
// result limits and query latency. Read-only use of Agent 11's prototype; synthetic text only.
//
//   node --expose-gc benchmarks/agent7/advanced/a11dense.ts --a11=<checkout> [--write] [--tag=p73] [--settle=30]
// Cloud [M]; not laptop evidence. Runs in one process (peak declared below) after the owner-policy preflight.

import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { POLICY, checkBetweenSteps, preflight, settleFromArgs } from '../lib/resourcePolicy.ts';
import { importFrom, settle } from '../resilience/lib.ts';

type M = Record<string, any>;
const HERE = dirname(fileURLToPath(import.meta.url));
const MB = 1024 * 1024;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const PEAK_MB = 700;

// ---------------------------------------------------------------- dense synthetic class notes
function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const SYL = ['ka', 'lo', 'mi', 'ne', 'tor', 'qua', 'ris', 'vel', 'den', 'sa', 'pho', 'tri', 'ma', 'gen', 'cel', 'ion', 'dy', 'nam', 'ver', 'tex'];
function vocab(n: number, rnd: () => number): string[] { const out = new Set<string>(); while (out.size < n) { let w = ''; const k = 2 + Math.floor(rnd() * 3); for (let i = 0; i < k; i++) w += SYL[Math.floor(rnd() * SYL.length)]; out.add(w); } return [...out]; }
const MATH = (rnd: () => number) => { const a = 1 + Math.floor(rnd() * 9), b = 1 + Math.floor(rnd() * 9), v = 'xyztuv'[Math.floor(rnd() * 6)]!; return [
  `${v}^2 + ${a}${v} - ${b} = 0`, `\\int_0^{${a}} ${v}^${b} d${v}`, `F = m a + ${a}`, `E = m c^2`, `\\frac{d}{d${v}} \\sin(${a}${v}) = ${a}\\cos(${a}${v})`, `v = v_0 + ${a} t`, `P V = n R T`, `\\sum_{k=1}^{${a + 5}} k^${b}`][Math.floor(rnd() * 8)]!; };

/** A dense page: 32 text blocks of 22–30 words (≈ 800 words) + 12 maths blocks. */
function densePage(nb: string, i: number, rnd: () => number, words: string[], salt = 0): M {
  const zipf = () => words[Math.min(words.length - 1, Math.floor(words.length * rnd() ** 2.2))]!;
  const blocks: M[] = [];
  for (let b = 0; b < 32; b++) { const n = 22 + Math.floor(rnd() * 9); blocks.push({ kind: 'text', content: Array.from({ length: n }, zipf).join(' ') + (b === 0 ? ` uniq${i}x${salt}` : ''), confidence: 0.9 }); }
  for (let b = 0; b < 12; b++) blocks.push({ kind: 'math', content: MATH(rnd), confidence: 0.8 });
  return { notebook: nb, pageKey: `p${i}`, pageIndex: i % 200, snapshot: `s${i}-${salt}`, date: '2026-12-15', source: 'class-note', subject: (['mathematics', 'physics', 'biology', 'chemistry'] as const)[i % 4], topics: ['dense'], blocks };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const root = args.find((a) => a.startsWith('--a11='))?.slice(6);
  if (!root) throw new Error('--a11=<checkout> required');
  const pre = await preflight(PEAK_MB, settleFromArgs(args));
  if (!pre.ok) throw new Error(`resource policy: ${pre.reason}`);
  const V3 = await importFrom<M>(root, 'prototypes/agent11/searchV3.ts');
  const { SEARCH2_LIMITS } = await importFrom<M>(root, 'prototypes/agent11/searchV2.ts');
  const out: M = { a11: spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim(), limits: { search2: SEARCH2_LIMITS, search3: V3.SEARCH3_LIMITS, bytesPerPosting: V3.BYTES_PER_POSTING_MEASURED, defaultBudgetMiB: V3.DEFAULT_BUDGET_BYTES / MB } };
  const step = (name: string) => { const c = checkBetweenSteps(PEAK_MB); if (!c.ok) throw new Error(`resource policy stop before ${name}: ${c.reason}`); };
  const words = vocab(6000, rng(7));
  const NBS = Array.from({ length: 20 }, (_, i) => `nb_dense_${i}`);
  const perm = { principal: 'owner_1', notebooks: NBS };

  // 1. capacity under the default 50 MiB budget, early atomic refusal
  step('capacity');
  {
    const base = await settle();
    const svc = new V3.SearchServiceV3();
    for (const n of NBS) svc.optIn(n);
    const rnd = rng(11); let accepted = 0, refusedAt: number | null = null, refuseMs = 0; const t0 = performance.now();
    for (let i = 0; i < 20_000; i++) {
      const p = densePage(NBS[i % NBS.length]!, i, rnd, words);
      try { svc.upsert(p); accepted++; } catch (e: any) {
        if (e?.code !== 'INDEX_FULL' && !/INDEX_FULL/.test(String(e?.code ?? e?.message))) throw e;
        const t = performance.now(); try { svc.upsert(densePage(NBS[0]!, i + 1, rnd, words)); } catch { refuseMs = performance.now() - t; } refusedAt = i; break;
      }
    }
    const buildMs = performance.now() - t0;
    const st = svc.stats();
    const heapMB = (await settle() - base) / MB;
    const refusedVisible = refusedAt === null ? null : svc.search(`uniq${refusedAt}x0`, {}, perm, 'keyword').length;
    const q: M = {};
    for (const [name, query, mode] of [['common', words[3]!, 'keyword'], ['rare', words[5900]!, 'keyword'], ['phrase', `${words[1]} ${words[2]}`, 'phrase'], ['formula', 'E = m c^2', 'formula-equivalent']] as const) {
      const t: number[] = []; let hits = 0;
      for (let k = 0; k < 15; k++) { const f = { notebooks: NBS.slice(0, 1 + (k % NBS.length)) }; const s = performance.now(); hits = svc.search(query, f, perm, mode).length; t.push(performance.now() - s); }
      t.sort((a, b) => a - b); q[name] = { medianMs: r3(t[7]!), p95Ms: r3(t[14]!), hitsReturned: hits };
    }
    out.capacity = { pageWords: '≈ 800 words + 12 maths blocks', accepted, refusedAtPage: refusedAt, postingsPerPage: Math.round(st.postings / accepted), pressure: st.pressure,
      heapMB: r3(heapMB), budgetMiB: 50, heapWithinBudget: heapMB <= 50, buildMs: Math.round(buildMs), refusalMs: r3(refuseMs), refusedPageSearchable: refusedVisible, queries: q,
      journalEntries: st.journalEntries, journalBytes: svc.journalEntries().reduce((a: number, j: string) => a + j.length, 0) };
    out.capacity.indexHeapMBExcludingJournal = r3(heapMB - out.capacity.journalBytes / MB); out.capacity.bytesPerPostingExcludingJournal = Math.round((heapMB * MB - out.capacity.journalBytes) / st.postings);
    console.log('capacity', JSON.stringify(out.capacity));
  }

  // 2. churn: 300 dense pages edited 30 times (one block changed); journal growth vs heap; compaction
  step('churn');
  {
    const base = await settle();
    const svc = new V3.SearchServiceV3();
    for (const n of NBS) svc.optIn(n);
    const rnd = rng(21); const pages = Array.from({ length: 300 }, (_, i) => densePage(NBS[i % NBS.length]!, i, rnd, words));
    for (const p of pages) svc.upsert(p);
    const curve: M[] = [];
    for (let round = 1; round <= 30; round++) {
      for (const p of pages) { const b = [...p.blocks]; b[5] = { ...b[5], content: `${b[5].content} edit${round}` }; svc.upsert({ ...p, snapshot: `${p.snapshot}-${round}`, blocks: b }); }
      if (round % 10 === 0) curve.push({ round, journalEntries: svc.stats().journalEntries, journalMB: r3(svc.journalEntries().reduce((a: number, j: string) => a + j.length, 0) / MB), heapMB: r3((await settle() - base) / MB) });
    }
    const snap = svc.snapshot();
    const afterCompact = r3((await settle() - base) / MB);
    out.churn = { pages: 300, edits: 9000, curve, snapshotMB: r3(snap.length / MB), heapAfterSnapshotMB: afterCompact, editsUntilJournalFull: V3.SEARCH3_LIMITS.journalMax,
      projectedJournalMBAtLimit: r3((curve[curve.length - 1].journalMB / curve[curve.length - 1].journalEntries) * V3.SEARCH3_LIMITS.journalMax) };
    console.log('churn', JSON.stringify(out.churn));
  }

  // 3. deletion: results gone, but does the deleted text remain in the journal (memory, and storage if persisted)?
  step('deletion');
  {
    const svc = new V3.SearchServiceV3();
    for (const n of NBS.slice(0, 2)) svc.optIn(n);
    const rnd = rng(31);
    for (let i = 0; i < 40; i++) svc.upsert(densePage(NBS[i % 2]!, i, rnd, words));
    const target = NBS[0]!; const marker = 'uniq0x0'; // page 0 belongs to nb 0
    const before = svc.search(marker, {}, { principal: 'owner_1', notebooks: NBS.slice(0, 2) }, 'keyword').length;
    svc.deleteNotebook(target);
    const after = svc.search(marker, {}, { principal: 'owner_1', notebooks: NBS.slice(0, 2) }, 'keyword').length;
    const journalWithText = svc.journalEntries().filter((j: string) => j.includes(marker)).length;
    const rec = V3.SearchServiceV3.recover(null, svc.journalEntries());
    const afterReplay = rec.service.search(marker, {}, { principal: 'owner_1', notebooks: NBS.slice(0, 2) }, 'keyword').length;
    const snap = svc.snapshot();
    out.deletion = { hitsBefore: before, hitsAfterDelete: after, journalEntriesStillHoldingDeletedText: journalWithText, deletedTextInJournalUntilSnapshot: journalWithText > 0,
      hitsAfterRecoveryReplay: afterReplay, snapshotHoldsDeletedText: snap.includes(marker), journalAfterSnapshot: svc.journalEntries().length };
    console.log('deletion', JSON.stringify(out.deletion));
  }

  // 4. limits refused early: over-long query, too many terms, oversize record (10x), too many blocks
  step('limits');
  {
    const svc = new V3.SearchServiceV3(); svc.optIn(NBS[0]!);
    const rnd = rng(41); const rows: M[] = [];
    const tryIt = (name: string, fn: () => unknown) => { const t = performance.now(); let res = 'accepted'; try { fn(); } catch (e: any) { res = `refused:${e?.code ?? e?.name}`; } rows.push({ name, result: res, ms: r3(performance.now() - t) }); };
    tryIt('query 2,560 chars (10x)', () => svc.search('a'.repeat(2560), {}, perm, 'keyword'));
    tryIt('query of 52 terms within 256 chars (3.3x maxQueryTerms; truncated to 16 by design, not refused)', () => svc.search(Array.from({ length: 52 }, (_, i) => `t${i}`).join(' '), {}, perm, 'keyword'));
    tryIt('record 2,000,000 chars (10x)', () => { const p = densePage(NBS[0]!, 1, rnd, words); svc.upsert({ ...p, blocks: Array.from({ length: 400 }, () => ({ kind: 'text', content: 'x'.repeat(5000), confidence: 0.9 })) }); });
    tryIt('record 5,000 blocks (10x)', () => { const p = densePage(NBS[0]!, 2, rnd, words); svc.upsert({ ...p, blocks: Array.from({ length: 5000 }, () => ({ kind: 'text', content: 'w', confidence: 0.9 })) }); });
    tryIt('budget 6,000 MiB (10x max)', () => new V3.SearchServiceV3({ memoryBudgetBytes: 6000 * MB }));
    out.limits = rows;
    console.log('limits', JSON.stringify(rows));
  }

  if (args.includes('--write')) {
    const tag = args.find((a) => a.startsWith('--tag='))?.slice(6);
    if (tag !== undefined && !/^[a-z0-9-]{1,32}$/.test(tag)) throw new Error('invalid --tag');
    const dir = join(HERE, '..', 'results'); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `a11-dense${tag ? `-${tag}` : ''}.json`), `${JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, platform: process.platform, note: 'Cloud, synthetic dense class notes. NOT a laptop measurement.', resourcePolicy: { ...POLICY, preflight: pre }, ...out }, null, 1)}\n`);
  }
}
if (import.meta.main) await main();
