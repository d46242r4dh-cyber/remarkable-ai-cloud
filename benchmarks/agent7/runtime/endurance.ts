// Agent 7 lightweight runtime endurance (item E): repeated synthetic questions through the governed bridge
// (governedBridge.ts: the real modules of a COMBINED tree, the governed ports, Agent 3's real worker threads).
//   node --expose-gc benchmarks/agent7/runtime/endurance.ts --tree=<combined tree> [--cycles=24] [--cache] [--write] [--tag=]
// Each cycle writes ONE new question and polls once. Cycles rotate through three workloads:
//   room      enough memory for the optional explanation (model loads, explains, is unloaded: keep_alive 0)
//   no-room   no room for the model: Agent 2's engine-only answer (the deterministic fallback)
//   cancel    the student cancels while the model stage runs (abandoned; the model is unloaded)
// After every cycle: RSS, heap, active handles by type, Agent 3 live threads, resident models, governor state,
// store keys and bytes per namespace, uploads, poll time and recognition stages per poll.
// --cache passes Agent 2's optional recognition cache (createRecognitionCache), which Agent 5's root does not.
// Simulated: tablet, store, ink reader, model backend and memory readings (see governedBridge.ts). NO model runs.
// Bounded: at most 40 cycles (one synthetic page each, small allocations), sequential, one stage at a time.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { POLICY, envLabel, preflight, settleFromArgs } from '../lib/resourcePolicy.ts';
import { composeGovernedBridge } from './governedBridge.ts';

type M = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const MB = (b: number) => Math.round(b / 1048576 * 10) / 10;
const r1 = (x: number) => Math.round(x * 10) / 10;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const gc = () => { (globalThis as M).gc?.(); (globalThis as M).gc?.(); };
const NAMESPACES = ['recognition', 'activation', 'ledger', 'lock', 'subjects', 'study', 'learning-memory'] as const;
export const MAX_CYCLES = 40;
export const PAGES = 6;
const KINDS = ['room', 'no-room', 'cancel'] as const;

function handlesByType(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of process.getActiveResourcesInfo()) if (t !== 'TTYWrap') out[t] = (out[t] ?? 0) + 1;
  return out;
}
async function storeStats(store: M) {
  const out: Record<string, { keys: number; bytes: number }> = {};
  for (const ns of NAMESPACES) {
    const keys: string[] = await store.keys(ns);
    let bytes = 0;
    for (const k of keys) bytes += (await store.get(ns, k))?.byteLength ?? 0;
    if (keys.length > 0) out[ns] = { keys: keys.length, bytes };
  }
  return out;
}
/** Least-squares slope per cycle (units of y per cycle). */
export function slope(ys: readonly number[]): number {
  const n = ys.length; if (n < 2) return 0;
  const mx = (n - 1) / 2, my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  ys.forEach((y, i) => { num += (i - mx) * (y - my); den += (i - mx) ** 2; });
  return num / den;
}
/** A distinct, solvable synthetic question for cycle i (digits the fixture can draw). */
export function question(i: number): string { const a = 2 + (i % 7), x = 1 + (i % 9), b = 1 + (i % 5); return `${a}x + ${b} = ${a * x + b}`; }

async function main(): Promise<number> {
  const tree = arg('tree'); if (tree === undefined) { console.error('--tree=<combined tree> required'); return 2; }
  const cycles = Math.min(MAX_CYCLES, Math.max(3, Number(arg('cycles') ?? 24)));
  const tag = arg('tag') ?? '';
  if (tag && !/^[a-z0-9-]{1,32}$/.test(tag)) throw new Error('tag must match ^[a-z0-9-]{1,32}$');
  const cache = args.includes('--cache');
  const pre = await preflight(400, settleFromArgs(args));
  if (!pre.ok) { console.error(`preflight refused: ${pre.reason}`); return 3; }

  const b = await composeGovernedBridge({ tree, scale: 10, clock: 'scaled', availableMB: 1_400, recognitionCache: cache });
  for (let p = 1; p < PAGES; p++) b.write(p, [{ text: 'notes', kind: 'text' }]); // pages exist at baseline
  await b.start();
  gc(); await sleep(50);
  const m0 = process.memoryUsage();
  const base = { rssMB: MB(m0.rss), heapMB: MB(m0.heapUsed), handles: handlesByType(), store: await storeStats(b.store) };

  const rows: M[] = [];
  for (let i = 0; i < cycles; i++) {
    const kind = KINDS[i % KINDS.length]!;
    b.laptop.s.availableMB = kind === 'no-room' ? 1_000 : 1_400;
    b.laptop.s.chatDelayMs = kind === 'cancel' ? 1_500 : 0;
    await b.untilReady(15_000);
    const page = i % PAGES;
    // A new size and 'A' shape per cycle: identical synthetic 'ANSWER' strokes are ONE command to Agent 2's identity
    // (its shape hash ignores size), so a repeat would correctly be a 'duplicate'. Misses are counted below.
    b.write(page, [{ text: 'notes', kind: 'text' }, { text: question(i), kind: 'math' }, { text: 'ANSWER', kind: 'text' }], 0.97, 20 + i, 1 + i);
    const before = b.records.length, loads0 = b.laptop.s.loads, chats0 = b.laptop.s.chats;
    const ac = new AbortController();
    const timer = kind === 'cancel' ? setTimeout(() => ac.abort(new DOMException('student cancelled', 'AbortError')), 300) : undefined;
    const t0 = performance.now();
    const { result, reports } = await b.poll(ac.signal);
    const pollMs = performance.now() - t0;
    clearTimeout(timer);
    const stages = b.records.slice(before).filter((r: M) => r.t === 'stage');
    await sleep(30); gc(); await sleep(20);
    const m = process.memoryUsage();
    const iso = b.isolated.stats();
    rows.push({
      cycle: i, kind, page, pollMs: r1(pollMs),
      outcomes: result.outcomes.map((o: M) => o.status), delivered: reports.filter((r: M) => r.status === 'delivered').length,
      notes: result.notes.map((n: M) => n.type),
      recognitionStages: stages.filter((s: M) => s.stage === 'recognition').length,
      stages: stages.map((s: M) => `${s.stage}:${s.outcome}${s.refusal ? '/' + s.refusal : ''}`),
      modelLoads: b.laptop.s.loads - loads0, modelChats: b.laptop.s.chats - chats0, residentModels: b.laptop.s.resident.length,
      threads: { live: iso.live, busy: iso.busy, queued: iso.queued, started: iso.started },
      governor: b.gov.state, latches: b.gov.status().latches.length, unreleased: b.gov.status().unreleased.length,
      rssMB: MB(m.rss), heapMB: MB(m.heapUsed), externalMB: MB(m.external), arrayBuffersMB: MB(m.arrayBuffers),
      handles: handlesByType(), store: await storeStats(b.store),
      uploads: b.device.uploads.length, uploadedMB: MB(b.device.uploads.reduce((n: number, u: M) => n + (u.pdf?.byteLength ?? 0), 0)),
    });
    const r = rows.at(-1)!;
    console.log(`#${i} ${kind.padEnd(7)} ${String(r.outcomes).padEnd(10)} poll ${r.pollMs} ms  recog ${r.recognitionStages}  threads ${iso.live}  models ${r.residentModels}  ${r.governor}  rss ${r.rssMB}  heap ${r.heapMB}`);
  }
  await b.close();
  await sleep(50); gc();
  const end = { handles: handlesByType(), threadsLive: b.isolated.stats().live, residentModels: b.laptop.s.resident.length, governorTimerStopped: true };

  const warm = rows.slice(3);
  const byKind = Object.fromEntries(KINDS.map((k) => {
    const rs = rows.filter((r) => r.kind === k);
    const ms = rs.map((r) => r.pollMs).sort((a, b) => a - b);
    return [k, { n: rs.length, outcomes: [...new Set(rs.map((r) => String(r.outcomes)))], pollMsMedian: ms[Math.floor(ms.length / 2)], pollMsMax: ms.at(-1) }];
  }));
  const storeGrowth = (ns: string) => slope(warm.map((r) => r.store[ns]?.bytes ?? 0));
  const summary = {
    cycles, cache, byKind,
    heapSlopeMBPerCycle: Math.round(slope(warm.map((r) => r.heapMB)) * 1000) / 1000,
    rssSlopeMBPerCycle: Math.round(slope(warm.map((r) => r.rssMB)) * 1000) / 1000,
    storeBytesSlopePerCycle: Object.fromEntries(NAMESPACES.map((ns) => [ns, Math.round(storeGrowth(ns))]).filter(([, v]) => v !== 0)),
    harnessCommandMisses: rows.filter((r) => r.outcomes.length === 0).map((r) => r.cycle), // a synthetic command read as a duplicate
    recognitionStagesPerPoll: { first: rows[0]!.recognitionStages, last: rows.at(-1)!.recognitionStages, max: Math.max(...rows.map((r) => r.recognitionStages)) },
    afterEveryCycle: {
      threadsLive: [...new Set(rows.map((r) => r.threads.live))], residentModels: [...new Set(rows.map((r) => r.residentModels))],
      governor: [...new Set(rows.map((r) => r.governor))], latches: Math.max(...rows.map((r) => r.latches)), unreleased: Math.max(...rows.map((r) => r.unreleased)),
      handleTypes: [...new Set(rows.flatMap((r) => Object.keys(r.handles)))],
    },
    afterClose: end,
  };
  console.log(JSON.stringify(summary, null, 2));

  let parents: string[] = [];
  try { parents = execFileSync('git', ['-C', tree, 'log', '-1', '--format=%p'], { encoding: 'utf8' }).trim().split(/\s+/); } catch { /* not a git tree */ }
  const out = {
    generatedAt: new Date().toISOString(), evidence: 'M (cloud container; simulated tablet, store, ink reader, model backend and memory readings; NO model executed)',
    tree: { combinedOf: parents, note: 'local octopus merge of the current agent heads; never pushed' }, env: envLabel(), resourcePolicy: { ...POLICY, preflight: pre },
    baseline: base, summary, rows,
  };
  if (args.includes('--write')) {
    const dir = join(HERE, '..', 'results'); mkdirSync(dir, { recursive: true });
    const f = join(dir, `endurance${cache ? '-cache' : ''}${tag ? '-' + tag : ''}.json`);
    writeFileSync(f, JSON.stringify(out, null, 2) + '\n'); console.log('wrote', f.slice(f.indexOf('benchmarks')));
  }
  return 0;
}
if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = await main();
