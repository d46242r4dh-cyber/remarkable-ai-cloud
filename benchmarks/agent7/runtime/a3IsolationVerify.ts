// Agent 7: independent verification of Agent 3's isolated solving (src/subjects/math/shared/isolation.ts, 9e1af94),
// the PRODUCTION worker mechanism. Agent 7's own CancellableWorker (cancellableWorker.ts) stays a reference and a
// cross-check only: there must not be two production worker mechanisms.
//
//   node --expose-gc benchmarks/agent7/runtime/a3IsolationVerify.ts --a3=<checkout> [--cycles=50] [--write] [--tag=x] [--settle=30]
//
// Checks, each with a pass condition (exit 1 on any failure):
//   V0 heap limit   is the per-thread heap cap in force in THIS process? (it is not when --max-old-space-size is set)
//   V1 equivalence   the same SolverResult (digest) as in-process solving, for ordinary questions in every mode
//   V2 cancellation  abort mid-calculation: the call settles at once with the abort reason, the thread EXITS, live -> 0
//   V3 deadline      a hostile question under timeLimitMs settles within timeLimitMs + HARD_GRACE_MS (+ scheduling slack)
//   V4 memory limit  a thread that exceeds its heap limit gives an honest refusal, never a verified answer
//   V5 termination failure  a handle whose terminate() never settles: does close() return? is the thread still live?
//   V6 repeated execution   N cycles of solve / abort / close: RSS drift, live threads, active handles
//   V7 idle retention       idleMs default (30 s) vs 0: what stays resident between requests
// Synthetic questions only; cloud measurements [M].
import { Worker } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { POLICY, envLabel, preflight, settleFromArgs } from '../lib/resourcePolicy.ts';
import { heapLimitProbe } from './heapLimitProbe.ts';

type M = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const MB = (b: number) => Math.round(b / 1048576 * 10) / 10;
const r1 = (x: number) => Math.round(x * 10) / 10;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const gc = () => { (globalThis as M).gc?.(); (globalThis as M).gc?.(); };
const handles = () => process.getActiveResourcesInfo().filter((t) => t !== 'TTYWrap').length;
const digest = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const HEAVY = `Graph y = ${Array.from({ length: 19 }, (_, i) => `sqrt(1+x/7^${40 + i})`).join('+')}`;
const ORDINARY: [string, string][] = [['mathematics', '$3x - 5 = 7'], ['mathematics', 'Factor x^2 - 5x + 6'], ['mathematics', 'Differentiate x^3 + 2x'],
  ['mathematics', 'Integrate x^2 dx'], ['physics', 'A car accelerates from 0 to 20 m/s in 4 s. What is its acceleration?'], ['biology', 'What is osmosis?']];
const MODES = ['adaptive', 'full-explanation', 'hint', 'exam-preparation'];

async function main(): Promise<number> {
  const root = arg('a3'); if (root === undefined) { console.error('--a3=<checkout> required'); return 2; }
  const cycles = Number(arg('cycles') ?? 50);
  const tag = arg('tag') ?? '';
  if (tag && !/^[a-z0-9-]{1,32}$/.test(tag)) throw new Error('tag must match ^[a-z0-9-]{1,32}$');
  const pre = await preflight(400, settleFromArgs(args));
  if (!pre.ok) { console.error(`preflight refused: ${pre.reason}`); return 3; }
  const I = await import(pathToFileURL(join(root, 'src/subjects/math/shared/isolation.ts')).href);
  const R = await import(pathToFileURL(join(root, 'src/subjects/math/shared/registry.ts')).href);
  const Q = await import(pathToFileURL(join(root, 'tests/fixtures/subjects/requests.ts')).href);
  const ENTRY = pathToFileURL(join(root, 'tests/integration/subjects/solverThread.ts'));
  const HOG = new URL('../test/fixtures/hogThread.ts', import.meta.url);
  const exits: number[] = [];
  const spawnOf = (entry: URL, heap = 256) => () => { const w = new Worker(entry, { resourceLimits: { maxOldGenerationSizeMb: heap } }); w.on('exit', () => exits.push(performance.now())); return w; };
  const ask = (line: string, subject = 'mathematics', mode = 'adaptive') => Q.request([line], { subject, mode, hintsFirst: false });
  const solverOf = (iso: M, subject = 'mathematics') => iso.solvers.find((s: M) => s.subject === subject);
  const checks: M[] = [];
  const check = (id: string, pass: boolean, detail: M) => { checks.push({ id, pass, ...detail }); console.log(pass ? 'PASS' : 'FAIL', id, JSON.stringify(detail)); };
  const waitLive0 = async (iso: M, ms = 2_000) => { const t = performance.now(); while (iso.stats().live > 0 && performance.now() - t < ms) await sleep(5); return { live: iso.stats().live, ms: r1(performance.now() - t) }; };

  // V0 is the thread heap cap in force?
  const probe = await heapLimitProbe(32);
  check('V0 thread heap limit in force', probe.enforced, { ...probe, note: probe.enforced ? 'resourceLimits honoured' : 'process runs with --max-old-space-size: resourceLimits ignored; V4 cannot pass' });

  // V1 equivalence
  {
    const iso = I.createIsolatedSolvers({ spawn: spawnOf(ENTRY), idleMs: 0 });
    const direct = R.createScienceSolvers();
    let same = 0, total = 0; const diffs: string[] = [];
    for (const [subject, line] of ORDINARY) for (const mode of MODES) {
      const req = ask(line, subject, mode);
      const a = await direct.find((s: M) => s.subject === subject).solve(req, new AbortController().signal);
      const b = await solverOf(iso, subject).solve(req, new AbortController().signal);
      total++; if (digest(a) === digest(b)) same++; else diffs.push(`${subject}/${mode}: ${line.slice(0, 30)}`);
    }
    await iso.close();
    check('V1 equivalence', same === total, { same, total, diffs: diffs.slice(0, 5) });
  }

  // V2 cancellation mid-calculation (the hostile graph runs ~2 s in-process)
  {
    const rows: M[] = [];
    for (let i = 0; i < 5; i++) {
      const iso = I.createIsolatedSolvers({ spawn: spawnOf(ENTRY), idleMs: 0, timeLimitMs: 2_000 });
      await iso.warm();
      const ac = new AbortController();
      const p = solverOf(iso).solve(ask(HEAVY), ac.signal);
      await sleep(150);
      const n0 = exits.length; const t0 = performance.now();
      ac.abort(new DOMException('cancelled by the student', 'AbortError'));
      let settled = 0, reason = '';
      try { await p; reason = 'resolved'; } catch (e) { reason = String((e as Error).name); }
      settled = performance.now() - t0;
      const w = await waitLive0(iso);
      rows.push({ settleMs: r1(settled), exitMs: exits.length > n0 ? r1(exits[exits.length - 1]! - t0) : null, reason, liveAfter: w.live, cancelled: iso.stats().cancelled });
      await iso.close();
    }
    check('V2 cancellation', rows.every((r) => r.reason === 'AbortError' && r.settleMs < 5 && r.exitMs !== null && r.exitMs < 200 && r.liveAfter === 0), { rows });
  }

  // V3 deadline
  {
    const rows: M[] = [];
    for (const limit of [100, 250, 1_000]) {
      const iso = I.createIsolatedSolvers({ spawn: spawnOf(ENTRY), idleMs: 0, timeLimitMs: limit });
      await iso.warm();
      const t0 = performance.now();
      const res = await solverOf(iso).solve(ask(HEAVY), new AbortController().signal);
      const ms = performance.now() - t0;
      rows.push({ limit, ms: r1(ms), verified: res.verified, timedOutThreads: iso.stats().timedOut, bound: limit + I.HARD_GRACE_MS });
      await iso.close();
    }
    check('V3 deadline', rows.every((r) => r.ms <= r.bound + 25 && r.verified === false), { rows, slackMs: 25 });
  }

  // V4 memory limit (Agent 7's own hog thread)
  {
    const iso = I.createIsolatedSolvers({ spawn: spawnOf(HOG, 32), idleMs: 0, timeLimitMs: 2_000 });
    const t0 = performance.now();
    const res = await solverOf(iso).solve(ask('$1 + 1'), new AbortController().signal);
    const ms = performance.now() - t0;
    const w = await waitLive0(iso);
    const text = JSON.stringify(res);
    check('V4 memory limit', res.verified === false && /more memory than allowed/.test(text) && w.live === 0, { ms: r1(ms), verified: res.verified, refusal: /more memory/.test(text) ? 'memory-limit' : 'other', liveAfter: w.live });
    await iso.close();
  }

  // V5 termination failure: terminate() never settles
  {
    const real: Worker[] = [];
    const spawn = () => {
      const w = new Worker(ENTRY, { resourceLimits: { maxOldGenerationSizeMb: 256 } }); real.push(w);
      return { postMessage: (m: unknown) => w.postMessage(m), on: (e: string, f: (v: never) => void) => w.on(e, f), terminate: () => new Promise<never>(() => {}) };
    };
    const iso = I.createIsolatedSolvers({ spawn, idleMs: 0 });
    await iso.warm();
    const ac = new AbortController();
    const p = solverOf(iso).solve(ask(HEAVY), ac.signal); p.catch(() => undefined);
    await sleep(100); ac.abort();
    const closeResult = await Promise.race([iso.close().then(() => 'returned'), sleep(1_000).then(() => 'did not return within 1 s')]);
    const live = iso.stats().live;
    for (const w of real) await w.terminate(); // the test's own cleanup of the real threads
    // A supervisor that cannot end a thread must not report it gone: live > 0 is the honest signal a governor needs.
    check('V5 termination failure', live > 0, { close: closeResult, liveReported: live, note: 'close() awaits every exit without a bound; the caller must bound it and treat live > 0 as not released' });
  }

  // V6 repeated execution
  {
    gc(); await sleep(50);
    const before = { rssMB: MB(process.memoryUsage().rss), heapMB: MB(process.memoryUsage().heapUsed), handles: handles() };
    const iso = I.createIsolatedSolvers({ spawn: spawnOf(ENTRY), idleMs: 0, timeLimitMs: 500 });
    const t0 = performance.now(); let answered = 0, cancelled = 0, refused = 0;
    for (let i = 0; i < cycles; i++) {
      const kind = i % 3;
      if (kind === 0) { const r = await solverOf(iso).solve(ask('$3x - 5 = 7'), new AbortController().signal); if (r.verified) answered++; }
      else if (kind === 1) { const ac = new AbortController(); const p = solverOf(iso).solve(ask(HEAVY), ac.signal); setTimeout(() => ac.abort(), 30); await p.catch(() => { cancelled++; }); }
      else { const r = await solverOf(iso).solve(ask(HEAVY), new AbortController().signal); if (!r.verified) refused++; }
    }
    await iso.close(); await waitLive0(iso);
    gc(); await sleep(100); gc();
    const after = { rssMB: MB(process.memoryUsage().rss), heapMB: MB(process.memoryUsage().heapUsed), handles: handles() };
    const st = iso.stats();
    check('V6 repeated execution', st.live === 0 && after.handles <= before.handles && after.rssMB - before.rssMB < 30 && answered + cancelled + refused === cycles,
      { cycles, ms: Math.round(performance.now() - t0), answered, cancelled, refused, started: st.started, before, after, rssDriftMB: r1(after.rssMB - before.rssMB) });
  }

  // V7 idle retention between requests
  {
    const rows: M[] = [];
    for (const idleMs of [undefined, 0]) {
      gc(); await sleep(50); const base = MB(process.memoryUsage().rss);
      const iso = I.createIsolatedSolvers({ spawn: spawnOf(ENTRY), ...(idleMs === undefined ? {} : { idleMs }) });
      await solverOf(iso).solve(ask('$3x - 5 = 7'), new AbortController().signal);
      await sleep(300);
      rows.push({ idleMs: idleMs ?? 'default (30 000)', liveAfterAnswer: iso.stats().live, rssAboveBaseMB: r1(MB(process.memoryUsage().rss) - base), lastStartupMs: r1(iso.stats().lastStartupMs ?? NaN) });
      await iso.close();
    }
    check('V7 idle retention (recorded)', true, { rows });
  }

  const head = execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  const out = { generatedAt: new Date().toISOString(), evidence: 'M (cloud container, synthetic questions)', a3: head, env: envLabel(), resourcePolicy: { ...POLICY, preflight: pre }, checks };
  if (args.includes('--write')) {
    const dir = join(HERE, '..', 'results'); mkdirSync(dir, { recursive: true });
    const f = join(dir, `a3-isolation-verify${tag ? '-' + tag : ''}.json`);
    writeFileSync(f, JSON.stringify(out, null, 2) + '\n'); console.log('wrote', f.slice(f.indexOf('benchmarks')));
  }
  return checks.every((c) => c.pass) ? 0 : 1;
}
process.exitCode = await main();
