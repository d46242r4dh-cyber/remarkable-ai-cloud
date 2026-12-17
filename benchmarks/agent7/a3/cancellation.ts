// Agent 7 P7.2 Part F: does Agent 3's work ACTUALLY stop, or stay inside a hard budget?
// Distinguishes (1) cooperative cancellation (the engine polls a signal and unwinds) from (2) execution
// termination (the computation is killed). A Promise.race timeout proves neither, so none is used here.
//
//   node --max-old-space-size=512 benchmarks/agent7/a3/cancellation.ts --a3=<checkout> [--write] [--quick]
//
// Per hostile case it measures:
//   base     no abort: wall ms, CPU ms, longest event-loop block, number of signal polls, longest gap between polls
//   timer    AbortSignal.timeout(100): time until the call settles, and how it settled (threw / returned)
//   poll     a deadline signal (aborted = now > start + 100 ms, read at every poll): settle time; was the abort
//            honoured (threw) or swallowed (returned a result)?
//   worker   the same solve in a worker thread, terminate() at 100 ms: time until the thread is gone
//   after    CPU consumed in the 200 ms after the call settled (work continuing in the background)
// Synthetic inputs only. Bounded: each case ≤ A3's own budget (≈ 2.5 s), worker killed at 100 ms.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';

type M = Record<string, any>;
const HERE = dirname(fileURLToPath(import.meta.url));
const r1 = (x: number): number => Math.round(x * 10) / 10;

export const CASES: { name: string; subject: string; lines: string[]; class: string }[] = [
  { name: 'sqrt-graph-19-terms', subject: 'mathematics', class: 'graph sampling (exact sqrt)', lines: [`Graph y = ${Array.from({ length: 19 }, (_, i) => `sqrt(1+x/7^${40 + i})`).join('+')}`] },
  { name: 'sqrt-graph-6-terms', subject: 'mathematics', class: 'graph sampling (exact sqrt)', lines: [`Graph y = ${Array.from({ length: 6 }, (_, i) => `sqrt(1+x/7^${40 + i})`).join('+')}`] },
  { name: 'graph-high-degree', subject: 'mathematics', class: 'graph sampling', lines: ['Graph y = x^60 - 3x^59 + 2'] },
  { name: 'graph-rational-pole', subject: 'mathematics', class: 'graph sampling', lines: ['Graph y = (x^3 + 1)/(x - 1/3)'] },
  { name: 'factor-composite-constant', subject: 'mathematics', class: 'factorization limits', lines: ['Factor 735134400x^3 + x + 735134400'] },
  { name: 'factor-large-coefficients', subject: 'mathematics', class: 'factorization limits', lines: ['Factor 963761198400x^4 + 7x^2 + 963761198400'] },
  { name: 'expand-400', subject: 'mathematics', class: 'operation budget', lines: ['Expand (x + 1)^400'] },
  { name: 'power-tower', subject: 'mathematics', class: 'operation budget', lines: ['Evaluate 9^9^9^9'] },
  { name: 'long-sum-3000', subject: 'mathematics', class: 'input limit', lines: [`Evaluate ${Array.from({ length: 3000 }, (_, k) => String(k)).join(' + ')}`] },
  { name: 'check-work-left-to-right', subject: 'mathematics', class: 'uncharged evaluation (leftToRightValue)', lines: ['Check my work', `${Array.from({ length: 30 }, (_, k) => `${k + 2}/${k + 3}`).join(' + ')} * 7`, '= 12'] },
  { name: 'biology-1920-chars', subject: 'biology', class: 'biology lookup scaling', lines: Array.from({ length: 12 }, (_, k) => (`Explain ${['mitochondria', 'ribosome', 'enzyme', 'osmosis', 'photosynthesis', 'diffusion'][k % 6]} and membranes in cell biology ${'with detail '.repeat(20)}`).slice(0, 160)) },
  // P7.3 Part E additions (Agent 3 db1d9ab): rational-root candidates, integration, symbolic, mistake models, systems, Batch 4 physics.
  { name: 'rational-roots-d8-composite', subject: 'mathematics', class: 'rational-root candidates', lines: ['Solve 735134400x^8 + 3x^5 - 2x + 735134400 = 0'] },
  { name: 'rational-roots-d3', subject: 'mathematics', class: 'rational-root candidates', lines: ['Solve 720720x^3 - 1x^2 + 3x - 720720 = 0'] },
  { name: 'integrate-polynomial', subject: 'mathematics', class: 'integration', lines: ['Integrate x^8 + 3x^7 - 2x^5 + x^3 - 7 dx'] },
  { name: 'expand-multivariate-8', subject: 'mathematics', class: 'symbolic (large expression)', lines: ['Expand (x + 2y - 3)^8'] },
  { name: 'domain-asymptotes', subject: 'mathematics', class: 'graph analysis', lines: ['Find the domain and asymptotes of y = (x^4 - 1)/(x^3 - 2x^2 - 5x + 6)'] },
  { name: 'check-work-mistake-model', subject: 'mathematics', class: 'uncharged evaluation (mistake models)', lines: ['Check my work', '2x + 3 = 11', '2x = 14', 'x = 7'] },
  { name: 'linear-system-4', subject: 'mathematics', class: 'operation budget', lines: ['Solve 2a+3b-c+d=7, a-b+2c-3d=1, 3a+2b+c+d=12, a+b+c+d=6'] },
  { name: 'physics-collision', subject: 'physics', class: 'physics (Batch 4)', lines: ['A 2 kg cart moving at 3 m/s collides elastically with a 1 kg cart at rest. Find the final velocities.'] },
  { name: 'quadratic (control)', subject: 'mathematics', class: 'control', lines: ['Solve x^2 - 5x + 6 = 0'] },
];

/** A signal whose `aborted` is computed at every read, so polls (and gaps between polls) are observable. */
function deadlineSignal(deadlineMs: number | null): { signal: AbortSignal; stats: { polls: number; maxGapMs: number; last: number } } {
  const stats = { polls: 0, maxGapMs: 0, last: performance.now() };
  const reason = Object.assign(new Error('agent7 deadline'), { name: 'TimeoutError' });
  const start = performance.now();
  const isAborted = (): boolean => deadlineMs !== null && performance.now() - start > deadlineMs;
  const sig = {
    get aborted() { const t = performance.now(); stats.polls++; stats.maxGapMs = Math.max(stats.maxGapMs, t - stats.last); stats.last = t; return isAborted(); },
    get reason() { return isAborted() ? reason : undefined; },
    throwIfAborted() { const t = performance.now(); stats.polls++; stats.maxGapMs = Math.max(stats.maxGapMs, t - stats.last); stats.last = t; if (isAborted()) throw reason; },
    addEventListener() {}, removeEventListener() {}, onabort: null, dispatchEvent() { return true; },
  };
  return { signal: sig as unknown as AbortSignal, stats };
}

async function blockProbe<T>(fn: () => Promise<T>): Promise<{ value: T | null; error: string | null; ms: number; cpuMs: number; maxBlockMs: number }> {
  let last = performance.now(), maxBlock = 0;
  const iv = setInterval(() => { const t = performance.now(); maxBlock = Math.max(maxBlock, t - last); last = t; }, 1);
  const c0 = process.cpuUsage(); const s = performance.now();
  let value: T | null = null, error: string | null = null;
  try { value = await fn(); } catch (e) { error = (e as M)?.name ?? 'error'; }
  const ms = performance.now() - s; const c = process.cpuUsage(c0);
  await new Promise((r) => setTimeout(r, 5));
  clearInterval(iv);
  maxBlock = Math.max(maxBlock, performance.now() - last - 5);
  return { value, error, ms, cpuMs: (c.user + c.system) / 1000, maxBlockMs: maxBlock };
}

async function cpuAfter(ms: number): Promise<number> { const c0 = process.cpuUsage(); await new Promise((r) => setTimeout(r, ms)); const c = process.cpuUsage(c0); return (c.user + c.system) / 1000; }

function workerKill(root: string, subject: string, lines: string[], killAtMs: number): Promise<{ killedAfterMs: number; finishedFirst: boolean; startupMs: number }> {
  return new Promise((resolve) => {
    const s0 = performance.now();
    const w = new Worker(pathToFileURL(join(HERE, 'worker-solve.ts')), { workerData: { root, subject, lines }, resourceLimits: { maxOldGenerationSizeMb: 256 } });
    let startupMs = 0, done = false;
    w.on('message', (m: M) => {
      if (m.ready === true) {
        startupMs = performance.now() - s0;
        setTimeout(() => { if (done) return; const k = performance.now(); void w.terminate().then(() => resolve({ killedAfterMs: performance.now() - k, finishedFirst: false, startupMs })); }, killAtMs);
      } else if (m.ok === true) { done = true; void w.terminate().then(() => resolve({ killedAfterMs: 0, finishedFirst: true, startupMs })); }
    });
    w.on('error', () => { if (!done) { done = true; resolve({ killedAfterMs: -1, finishedFirst: false, startupMs }); } });
  });
}

async function main(): Promise<void> {
  const root = process.argv.find((a) => a.startsWith('--a3='))?.slice(5);
  if (root === undefined) throw new Error('--a3=<checkout> required');
  const imp = async (rel: string): Promise<M> => import(pathToFileURL(join(root, rel)).href);
  const solvers: Record<string, M> = { mathematics: (await imp('src/subjects/math/solver.ts')).createMathSolver(), physics: (await imp('src/subjects/physics/solver.ts')).createPhysicsSolver(), biology: (await imp('src/subjects/biology/solver.ts')).createBiologySolver() };
  const fx = await imp('tests/fixtures/subjects/requests.ts');
  const solve = (c: (typeof CASES)[number], signal: AbortSignal): Promise<M> => solvers[c.subject]!.solve(fx.request(c.lines, { subject: c.subject, hintsFirst: false }), signal);
  const quick = process.argv.includes('--quick');
  const rows: M[] = [];
  for (const c of quick ? CASES.filter((x) => /sqrt-graph-6|composite|control/.test(x.name)) : CASES) {
    await solve(c, new AbortController().signal).catch(() => null); // warm-up (JIT, lazy tables)
    const d0 = deadlineSignal(null);
    const base = await blockProbe(() => solve(c, d0.signal));
    const heading = (base.value as M | null)?.sections?.[0]?.heading ?? null;
    const timer = await blockProbe(() => solve(c, AbortSignal.timeout(100)));
    const timerAfter = await cpuAfter(200);
    // Promise.race at 100 ms: when does the race return, and when does the abandoned solve actually finish (late result)?
    const rs = performance.now(); let lateAt = -1;
    const underlying = solve(c, new AbortController().signal).then(() => { lateAt = performance.now(); }, () => { lateAt = performance.now(); });
    await Promise.race([underlying, new Promise((r) => setTimeout(r, 100))]);
    const raceReturnMs = performance.now() - rs;
    await underlying;
    const race = { returnedMs: r1(raceReturnMs), underlyingFinishedMs: r1(lateAt - rs) };
    const d1 = deadlineSignal(100);
    const poll = await blockProbe(() => solve(c, d1.signal));
    const pollAfter = await cpuAfter(200);
    const wk = await workerKill(root, c.subject, c.lines, 100);
    rows.push({
      case: c.name, class: c.class, firstHeading: heading,
      base: { ms: r1(base.ms), cpuMs: r1(base.cpuMs), maxEventLoopBlockMs: r1(base.maxBlockMs), signalPolls: d0.stats.polls, maxGapBetweenPollsMs: r1(d0.stats.maxGapMs) },
      timer100: { settledMs: r1(timer.ms), settled: timer.error ?? `returned: "${(timer.value as M | null)?.sections?.[0]?.heading ?? '?'}"`, cpuAfter200Ms: r1(timerAfter) },
      deadlinePoll100: { settledMs: r1(poll.ms), settled: poll.error ?? (poll.ms < 100 ? 'returned a result before the deadline' : 'returned a result after the deadline (abort not honoured)'), polls: d1.stats.polls, cpuAfter200Ms: r1(pollAfter) },
      race100: race,
      worker100: wk.finishedFirst ? { finishedBeforeKill: true, startupMs: r1(wk.startupMs) } : { terminatedWithinMs: r1(wk.killedAfterMs), startupMs: r1(wk.startupMs) },
    });
    console.log(`${c.name.padEnd(28)} base ${r1(base.ms)} ms (block ${r1(base.maxBlockMs)}, polls ${d0.stats.polls}, max gap ${r1(d0.stats.maxGapMs)}) | timer100 ${r1(timer.ms)} ${timer.error ?? 'result'} | poll100 ${r1(poll.ms)} ${poll.error ?? 'RESULT'} | worker ${wk.finishedFirst ? 'finished first' : `killed in ${r1(wk.killedAfterMs)} ms`}`);
  }
  if (process.argv.includes('--write')) {
    const dir = join(HERE, '..', 'results'); mkdirSync(dir, { recursive: true });
    const tag = process.argv.find((a) => a.startsWith('--tag='))?.slice(6);
    if (tag !== undefined && !/^[a-z0-9-]{1,32}$/.test(tag)) throw new Error('invalid --tag');
    const name = `a3-cancellation${quick ? '-quick' : ''}${tag ? `-${tag}` : ''}`;
    writeFileSync(join(dir, `${name}.json`), `${JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, platform: process.platform, rows }, null, 1)}\n`);
    writeFileSync(join(dir, `${name}.md`), [
      `# Agent 7 Agent 3 cancellation and hard-budget verification${tag ? ` (${tag})` : ''}`, '',
      `Generated ${new Date().toISOString()} by \`node benchmarks/agent7/a3/cancellation.ts --a3=<checkout> --write${tag ? ` --tag=${tag}` : ''}\` (Node ${process.version}, ${process.platform}; cloud, not the laptop).`, '',
      '| Case | Class | No abort: ms / CPU ms | Longest event-loop block ms | Signal polls / longest gap ms | `AbortSignal.timeout(100)`: settles after ms (how) | Deadline read at each poll (100 ms): settles after ms (how) | `Promise.race` 100 ms: returns / solve finishes ms | Worker terminate() at 100 ms |',
      '|---|---|---|---:|---|---|---|---|---|',
      ...rows.map((r) => `| ${r.case} | ${r.class} | ${r.base.ms} / ${r.base.cpuMs} | ${r.base.maxEventLoopBlockMs} | ${r.base.signalPolls} / ${r.base.maxGapBetweenPollsMs} | ${r.timer100.settledMs} (${r.timer100.settled}) | ${r.deadlinePoll100.settledMs} (${r.deadlinePoll100.settled}) | ${r.race100.returnedMs} / ${r.race100.underlyingFinishedMs} | ${r.worker100.finishedBeforeKill === true ? `finished first (startup ${r.worker100.startupMs} ms)` : `gone in ${r.worker100.terminatedWithinMs} ms (startup ${r.worker100.startupMs} ms)`} |`), '',
      'CPU in the 200 ms after each call settled was recorded in the JSON (`cpuAfter200Ms`); non-zero values beyond timer noise would mean work continued in the background.', '',
    ].join('\n'));
  }
}

await main();
