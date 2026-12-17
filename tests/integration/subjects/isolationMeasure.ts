// Agent 3: measurements of isolated solving in worker threads (for Agent 7). Not a test; run with
//   node tests/integration/subjects/isolationMeasure.ts [--quick]
// Startup, per-call overhead against in-process solving, abort-to-settle and abort-to-exit times,
// the time limit, thread heap and process memory, and cleanup over repeated cancellations.
// Synthetic questions only (the hostile inputs mirror Agent 7's benchmarks/agent7/a3/cancellation.ts).
import { Worker } from 'node:worker_threads';
import { SOLVER_THREAD_LIMITS, createIsolatedSolvers } from '../../../src/subjects/math/shared/isolation.ts';
import type { ThreadHandle } from '../../../src/subjects/math/shared/isolation.ts';
import { createScienceSolvers } from '../../../src/subjects/math/shared/registry.ts';
import { request } from '../../fixtures/subjects/requests.ts';
import type { StudyMode, Subject } from '../../../src/contracts/index.ts';

const ENTRY = new URL('./solverThread.ts', import.meta.url);
const QUICK = process.argv.includes('--quick');
const MB = (b: number) => (b / 1048576).toFixed(1);
const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const live = () => new AbortController().signal;
const ask = (line: string, subject: Subject = 'mathematics', mode: StudyMode = 'full-explanation') => request([line], { subject, mode, hintsFirst: false });
const stat = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))]!; return `median ${q(0.5).toFixed(1)}, p95 ${q(0.95).toFixed(1)}, max ${s[s.length - 1]!.toFixed(1)}`; };
const HEAVY = `Graph y = ${Array.from({ length: 19 }, (_, i) => `sqrt(1+x/7^${40 + i})`).join('+')}`;
const HOSTILE: [string, string][] = [
  ['sqrt-graph-19-terms', HEAVY],
  ['graph-high-degree', 'Graph y = x^60 - 3x^59 + 2'],
  ['factor-composite-constant', 'Factor 735134400x^3 + x + 735134400'],
  ['expand-400', 'Expand (x + 1)^400'],
  ['power-tower', 'Evaluate 9^9^9^9'],
  ['rational-roots-d8-composite', 'Solve 735134400x^8 + 3x^5 - 2x + 735134400 = 0'],
  ['integrate-polynomial', 'Integrate x^8 + 3x^7 - 2x^5 + x^3 - 7 dx'],
];

/** A spawn that keeps the Worker objects, to read their heap and to time their exits. Threads get the proposed limits (§10). */
function tracked() {
  const workers: { w: Worker; exitAt: number | null }[] = [];
  const spawn = (): ThreadHandle => {
    const w = new Worker(ENTRY, { resourceLimits: SOLVER_THREAD_LIMITS });
    const rec = { w, exitAt: null as number | null };
    w.on('exit', () => { rec.exitAt = performance.now(); });
    workers.push(rec);
    return w;
  };
  return { spawn, workers };
}

async function main(): Promise<void> {
  console.log(`Node ${process.version}, ${process.platform}/${process.arch}${QUICK ? ', quick' : ''}`);
  const rss0 = process.memoryUsage().rss;

  // 1. Cold start: spawn to ready, each in a new thread.
  const starts: number[] = [];
  for (let i = 0; i < (QUICK ? 3 : 10); i++) {
    const t = tracked();
    const iso = createIsolatedSolvers({ spawn: t.spawn });
    const s = performance.now();
    if (!(await iso.warm())) throw new Error('thread did not start');
    starts.push(performance.now() - s);
    await iso.close();
  }
  console.log(`1. cold start (spawn -> ready, engines loaded): ${stat(starts)} ms`);

  // 2. Per call, warm thread vs in-process.
  const t2 = tracked();
  const iso = createIsolatedSolvers({ spawn: t2.spawn });
  await iso.warm();
  const direct = createScienceSolvers()[0]!;
  const qs = ['Solve 2x + 3 = 11', 'x^{2}-5x+6=0', 'Evaluate 3/4 + 1/6', 'Differentiate x^3 + 2x'];
  const isolatedMs: number[] = []; const directMs: number[] = [];
  for (let i = 0; i < (QUICK ? 10 : 50); i++) {
    const q = ask(qs[i % qs.length]!);
    let s = performance.now(); await iso.solvers[0]!.solve(q, live()); isolatedMs.push(performance.now() - s);
    s = performance.now(); await direct.solve(q, live()); directMs.push(performance.now() - s);
  }
  console.log(`2. per call, warm thread: ${stat(isolatedMs)} ms | in-process: ${stat(directMs)} ms`);
  const heapWarm = await t2.workers[0]!.w.getHeapStatistics();
  const inForce = heapWarm.heap_size_limit / 1048576 <= SOLVER_THREAD_LIMITS.maxOldGenerationSizeMb + SOLVER_THREAD_LIMITS.maxYoungGenerationSizeMb + 8;
  console.log(`   thread limits ${JSON.stringify(SOLVER_THREAD_LIMITS)}: heap_size_limit ${MB(heapWarm.heap_size_limit)} MB${inForce ? '' : ' -- NOT in force: this process sets --max-old-space-size (run with NODE_OPTIONS= to measure the limit)'}`);
  const rssWarm = process.memoryUsage().rss;
  console.log(`   memory: thread heap used ${MB(heapWarm.used_heap_size)} MB (total ${MB(heapWarm.total_heap_size)} MB) after ${isolatedMs.length} calls; process RSS ${MB(rss0)} -> ${MB(rssWarm)} MB with one thread`);

  // 3. Hostile cases in the thread: time and heap after each (no abort).
  let peak = heapWarm.used_heap_size;
  for (const [name, line] of HOSTILE) {
    const s = performance.now();
    const r = await iso.solvers[0]!.solve(ask(line), live());
    const h = await t2.workers[0]!.w.getHeapStatistics();
    peak = Math.max(peak, h.used_heap_size);
    console.log(`3. ${name.padEnd(28)} ${(performance.now() - s).toFixed(0).padStart(5)} ms, thread heap used ${MB(h.used_heap_size)} MB, ${r.sections[0]?.heading}`);
  }
  console.log(`   peak thread heap used: ${MB(peak)} MB`);
  await iso.close();

  // 4. Abort mid-calculation: abort -> settled, abort -> thread exited.
  const settle: number[] = []; const gone: number[] = [];
  for (let i = 0; i < (QUICK ? 3 : 10); i++) {
    const t = tracked();
    const one = createIsolatedSolvers({ spawn: t.spawn });
    await one.warm();
    const c = new AbortController();
    const p = one.solvers[0]!.solve(ask(HEAVY), c.signal).catch(() => undefined);
    await delay(100);
    const a = performance.now();
    c.abort();
    await p;
    settle.push(performance.now() - a);
    while (t.workers[0]!.exitAt === null) await delay(1);
    gone.push(t.workers[0]!.exitAt! - a);
    await one.close();
  }
  console.log(`4. abort 100 ms into a 2 s calculation: settled after ${stat(settle)} ms; thread exited after ${stat(gone)} ms`);

  // 5. Time limit 300 ms on the same calculation (engine stops itself; the thread is kept).
  const t5 = tracked();
  const limited = createIsolatedSolvers({ spawn: t5.spawn, timeLimitMs: 300 });
  await limited.warm();
  const lim: number[] = [];
  for (let i = 0; i < (QUICK ? 3 : 10); i++) { const s = performance.now(); await limited.solvers[0]!.solve(ask(HEAVY), live()); lim.push(performance.now() - s); }
  console.log(`5. timeLimitMs 300: settled after ${stat(lim)} ms; threads started ${limited.stats().started}, ended at the limit ${limited.stats().timedOut}`);
  await limited.close();

  // 6. Cleanup over repeated cancellations: every thread exits, nothing is left running.
  const t6 = tracked();
  const cyc = createIsolatedSolvers({ spawn: t6.spawn });
  const rss6 = process.memoryUsage().rss;
  const cycles = QUICK ? 5 : 20;
  for (let i = 0; i < cycles; i++) {
    const c = new AbortController();
    const p = cyc.solvers[0]!.solve(ask(HEAVY), c.signal).catch(() => undefined);
    await delay(50);
    c.abort();
    await p;
  }
  await cyc.close();
  await delay(50);
  const s6 = cyc.stats();
  // An abort while the thread is still starting cancels the waiting call and keeps the thread.
  console.log(`6. ${cycles} cancel cycles (abort at 50 ms): threads started ${s6.started}, cancelled ${s6.cancelled}, live after close ${s6.live}, exited ${t6.workers.filter((x) => x.exitAt !== null).length}/${t6.workers.length}; RSS ${MB(rss6)} -> ${MB(process.memoryUsage().rss)} MB`);
}

await main();
