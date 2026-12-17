// Agent 7 runtime: cancellable solver execution with Agent 3 (cloud measurement, synthetic questions).
//
//   node --expose-gc benchmarks/agent7/runtime/a3Measure.ts --a3=<checkout> [--write] [--tag=x] [--settle=30]
//
// Measures, for Agent 3's solvers inside CancellableWorker:
//   startup   - worker spawn + import of Agent 3's solvers, cold (first) and respawn;
//   memory    - process RSS and heap before start, after start, after a hostile solve, after close (gc'd);
//   in-process time limit (Agent 3 1d53908 F-1): solve with timeLimitMs=100 on the main thread;
//   cooperative cancel - caller abort at 100 ms through the shared flag: time to stop, worker kept;
//   termination - terminate() latency when a job ignores the flag (forced: grace 0 path), then respawn;
//   cleanup   - 20 spawn/terminate cycles: RSS drift and active handles.
// No agent code is modified. Cloud container: NOT a laptop measurement.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CancellableWorker } from './cancellableWorker.ts';
import { CASES } from '../a3/cancellation.ts';
import { execFileSync } from 'node:child_process';
import { POLICY, checkBetweenSteps, envLabel, preflight, settleFromArgs } from '../lib/resourcePolicy.ts';

type M = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const args = process.argv.slice(2);
/** The checkout's short commit (never a local path); 'unknown' when it is not a git checkout. */
const headOf = (root: string) => { try { return execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { return 'unknown'; } };
const arg = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const TAG = ((t) => { if (t !== undefined && !/^[a-z0-9-]{1,32}$/.test(t)) throw new Error('invalid --tag'); return t ? `-${t}` : ''; })(arg('tag'));
const r1 = (x: number) => Math.round(x * 10) / 10;
const gc = () => (globalThis as { gc?: () => void }).gc?.();
const mem = () => { gc(); gc(); const m = process.memoryUsage(); return { rssMB: r1(m.rss / 1_048_576), heapMB: r1(m.heapUsed / 1_048_576) }; };
const handles = () => (process as unknown as { _getActiveHandles(): unknown[] })._getActiveHandles().length;
const PEAK_MB = 256 + 150 + 150; // worker heap cap + worker baseline + main thread
const HOSTILE = ['sqrt-graph-19-terms', 'sqrt-graph-6-terms', 'factor-composite-constant', 'rational-roots-d8-composite', 'expand-multivariate-8'];

async function main(): Promise<number> {
  const root = arg('a3'); if (root === undefined) { console.error('--a3=<checkout> required'); return 2; }
  const pre = await preflight(PEAK_MB, settleFromArgs(args));
  if (!pre.ok) { console.error(`resource policy: ${pre.reason}`); return 3; }
  const handler = new URL('./a3Handler.ts', import.meta.url).href;
  const out: M = { generatedAt: new Date().toISOString(), a3: headOf(root), env: { ...envLabel(), note: 'Cloud container, synthetic questions. NOT a laptop measurement.' }, resourcePolicy: { ...POLICY, preflight: pre } };

  // 1. In-process time limit (production path without a worker).
  const imp = (p: string): Promise<M> => import(pathToFileURL(join(root, p)).href);
  const math = await imp('src/subjects/math/solver.ts'); const fx = await imp('tests/fixtures/subjects/requests.ts');
  const limited = math.createMathSolver({ timeLimitMs: 100 }); const plain = math.createMathSolver();
  out.inProcessTimeLimit = [];
  for (const name of HOSTILE) {
    const c = CASES.find((x) => x.name === name)!;
    const req = fx.request(c.lines, { subject: c.subject, hintsFirst: false });
    await plain.solve(req, new AbortController().signal).catch(() => null); // warm-up
    let t = performance.now(); await plain.solve(req, new AbortController().signal).catch(() => null); const baseMs = performance.now() - t;
    t = performance.now(); const r = await limited.solve(req, new AbortController().signal).catch((e: Error) => ({ error: e.name })); const limMs = performance.now() - t;
    out.inProcessTimeLimit.push({ case: name, noLimitMs: r1(baseMs), timeLimit100Ms: r1(limMs), timeLimited: /time allowed/.test(JSON.stringify(r)) });
  }

  // 2. Worker startup and memory.
  const m0 = mem(); const h0 = handles();
  const w = new CancellableWorker({ handler, handlerOptions: { root }, maxOldGenerationSizeMb: 256, graceMs: 250 });
  const coldMs = await w.start();
  const m1 = mem();
  const ctl = CASES.find((x) => x.name === 'quadratic (control)')!;
  const warm = [] as number[];
  for (let i = 0; i < 20; i++) { const r = await w.run({ subject: ctl.subject, lines: ctl.lines }); warm.push(r.ms); }
  const inProc = [] as number[];
  const creq = fx.request(ctl.lines, { subject: ctl.subject, hintsFirst: false });
  for (let i = 0; i < 20; i++) { const t = performance.now(); await plain.solve(creq, new AbortController().signal); inProc.push(performance.now() - t); }
  const med = (a: number[]) => r1([...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!);
  out.startup = { coldStartMs: r1(coldMs), controlSolveInWorkerMedianMs: med(warm), controlSolveInProcessMedianMs: med(inProc), messagingOverheadMs: r1(med(warm) - med(inProc)) };

  // 3. Cooperative cancel at 100 ms and the soft deadline, per hostile case (worker kept).
  out.cancel = [];
  for (const name of HOSTILE) {
    const step = checkBetweenSteps(PEAK_MB); if (!step.ok) { out.stopped = step.reason; break; }
    const c = CASES.find((x) => x.name === name)!;
    const ac = new AbortController(); setTimeout(() => ac.abort(), 100);
    const a = await w.run<M>({ subject: c.subject, lines: c.lines }, { signal: ac.signal });
    const d = await w.run<M>({ subject: c.subject, lines: c.lines }, { softLimitMs: 100 });
    const tl = await w.run<M>({ subject: c.subject, lines: c.lines, timeLimitMs: 100 });
    out.cancel.push({ case: name, callerAbort100: { outcome: a.outcome, settleMs: r1(a.ms), stopAfterFlagMs: a.stopMs === undefined ? null : r1(a.stopMs), terminated: a.terminated }, softDeadline100: { outcome: d.outcome, settleMs: r1(d.ms), terminated: d.terminated }, a3TimeLimit100InWorker: { outcome: tl.outcome, settleMs: r1(tl.ms), timeLimited: tl.value?.timeLimited ?? null } });
  }
  const m2 = mem();

  // 4. Termination latency when a job does not poll (forced): grace 0 on a non-polling path is simulated by
  //    terminating the worker while a hostile solve runs with polling disabled through a plain signal.
  const term: number[] = []; const respawn: number[] = [];
  for (let i = 0; i < 5; i++) {
    const c = CASES.find((x) => x.name === 'sqrt-graph-19-terms')!;
    const p = w.run({ subject: c.subject, lines: c.lines });
    await new Promise((r) => setTimeout(r, 100));
    term.push(await w.close());
    await p.catch(() => null);
    respawn.push(await w.start());
  }
  out.termination = { terminateMsMedian: med(term), terminateMsMax: r1(Math.max(...term)), respawnMsMedian: med(respawn) };

  // 5. Cleanup: 20 spawn/terminate cycles.
  await w.close();
  const m3 = mem(); const cyc = new CancellableWorker({ handler, handlerOptions: { root }, maxOldGenerationSizeMb: 256 });
  for (let i = 0; i < 20; i++) { await cyc.start(); await cyc.run({ subject: ctl.subject, lines: ctl.lines }); await cyc.close(); }
  await new Promise((r) => setTimeout(r, 200));
  const m4 = mem();
  out.memory = { beforeStart: m0, afterStart: m1, workerStartRssMB: r1(m1.rssMB - m0.rssMB), afterHostile: m2, afterClose: m3, after20Cycles: m4, rssDrift20CyclesMB: r1(m4.rssMB - m3.rssMB), activeHandlesBefore: h0, activeHandlesAfter: handles() };

  console.log(JSON.stringify(out, null, 1));
  if (args.includes('--write')) {
    const dir = join(import.meta.dirname, '..', 'results'); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `runtime-a3-worker${TAG}.json`), JSON.stringify(out, null, 1) + '\n');
  }
  return 0;
}
process.exitCode = await main();
