// Agent 7 Windows integration readiness: the acceptance adapters (runtime/acceptance.ts) with synthetic input.
// No Windows tool runs: typeperf output is synthetic text; the governor runs on an injected clock (the 30 s window
// and the 300 MB floor are the real ones). W-A1 and W-A3 are rehearsed end to end through the real governor.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createGovernor, ResourceRefusal, type Clock, type Governor } from '../runtime/governor.ts';
import { SOLVER_RESOURCE_LIMITS } from '../runtime/ports.ts';
import { PROBE_PEAK_MB, processHasHeapFlag } from '../runtime/heapLimitProbe.ts';
import {
  acceptanceArgs, clean, createRunRecorder, createTypeperfStream, gateWA1a, gateWA1b, gateWA2, gateWA3, gateWA4Startup, gateWA9,
  runRecordLine, requireSolverLimits, solverLimitFindings, startupChecks, StartupRefusal, stopTrigger, typeperfSource, TYPEPERF_STREAM_ARGS, type RunRecord, type StreamProcess,
} from '../runtime/acceptance.ts';

const flush = () => new Promise<void>((r) => setImmediate(r));
/** A pass-through governor for startupChecks tests that do not test admission (the real one is tested in OD-T1-P). */
const passGov = { stage: (_n: string, _o: unknown, fn: (c: never) => Promise<unknown>) => fn({} as never) } as unknown as Governor;
function fakeClock() {
  let now = 0, id = 0;
  const timers = new Map<number, { at: number; every: number | null; fn: () => void }>();
  const c: Clock & { advance(ms: number): Promise<void> } = {
    now: () => now,
    setInterval: (fn, ms) => { timers.set(++id, { at: now + ms, every: ms, fn }); return id; },
    clearInterval: (h) => { timers.delete(h as number); },
    setTimeout: (fn, ms) => { timers.set(++id, { at: now + ms, every: null, fn }); return id; },
    clearTimeout: (h) => { timers.delete(h as number); },
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (due === undefined) break;
        const [k, t] = due; now = t.at;
        if (t.every === null) timers.delete(k); else t.at += t.every;
        t.fn(); await flush(); await flush();
      }
      now = end; await flush();
    },
  };
  return c;
}
const HEADER = '"(PDH-CSV 4.0) (W. Europe Standard Time)(-60)","\\\\HOST\\Memory\\Available MBytes","\\\\HOST\\Memory\\Pages Input/sec"\r\n';
const row = (a: number | string, p: number | string) => `"12/15/2026 10:00:00.000","${a}","${p}"\r\n`;

/** A synthetic Windows laptop feeding a typeperf stream once per (fake) second. */
function windowsLaptop(clock: ReturnType<typeof fakeClock>) {
  const s = { avail: 900, pin: 0 };
  const stream = createTypeperfStream({ now: clock.now });
  stream.push(HEADER);
  const h = clock.setInterval(() => stream.push(row(s.avail, s.pin)), 1_000);
  return { s, stream, stop: () => clock.clearInterval(h) };
}
async function rehearse(o: { args?: string[]; stageMs?: number; trigger?: number } = {}) {
  const clock = fakeClock();
  const lap = windowsLaptop(clock);
  const a = acceptanceArgs(o.args ?? []);
  const rec = createRunRecorder({ job: 'wa-rehearsal', now: clock.now, evidence: 'synthetic rehearsal' });
  const gov = createGovernor({ source: rec.wrap(lap.stream.source), clock, windowMs: a.windowMs, maxPagesPerSecond: 0, onRecord: rec.onRecord });
  if (a.strictness !== null) gov.setStrictness(a.strictness);
  await gov.start();
  await clock.advance(31_000);
  let cleaned = 0, triggerAt = -1;
  const t0 = clock.now();
  const stages: Promise<unknown>[] = [];
  // a first stage that runs 20 s and never polls its signal (the worst case of W-A3); later stages behind it
  const first = gov.stage('recognition', { peakMB: 190 }, async ({ own }) => {
    own({ name: 'synthetic-stage', kind: 'memory', release: async () => { cleaned++; return true; } });
    await new Promise<void>((r) => clock.setTimeout(r, o.stageMs ?? 20_000));
  }).catch((e) => e);
  stages.push(first);
  await flush();
  if (o.trigger !== undefined) { await clock.advance(o.trigger); triggerAt = clock.now() - t0; stopTrigger(gov, lap.s.avail); }
  await clock.advance(25_000);
  const firstResult = await first;
  // later stages are issued one after another, as the answer flow does (concurrent calls would be refused 'busy')
  for (const name of ['reasoning', 'render'] as const) await gov.stage(name, { peakMB: 100 }, async () => 1).catch((e) => e);
  await Promise.all(stages); await flush();
  gov.stop(); lap.stop();
  const r = rec.finish();
  return { r, cleaned, triggerAtMs: triggerAt + 31_000, firstResult, gov };
}

describe('X-2 typeperf stream source', () => {
  test('parses the header and samples across chunk boundaries; values are a measured rate', () => {
    let t = 0;
    const s = createTypeperfStream({ now: () => t });
    assert.deepEqual(TYPEPERF_STREAM_ARGS.slice(-2), ['-si', '1']);
    s.push(HEADER.slice(0, 30)); s.push(HEADER.slice(30)); s.push('"12/15/2026 10:00:00.000","8');
    assert.ok(!Number.isFinite(s.source().availableMB), 'a partial line is not a reading');
    s.push('42.5","3.00"\r\n');
    assert.deepEqual(s.source(), { availableMB: 843, paging: { in: 3, out: 0, kind: 'rate' } });
    t = 2_400; assert.equal(s.source().availableMB, 843);
    t = 2_600; assert.ok(!Number.isFinite(s.source().availableMB), 'stale after 2.5 s: not settled');
    assert.equal(s.stats().headerOk, true);
  });
  test('fails closed: localized or wrong header, blank or negative values, oversize lines, process exit', () => {
    const t = 0;
    const loc = createTypeperfStream({ now: () => t });
    loc.push('"(PDH-CSV 4.0)","\\\\HOST\\Speicher\\Verfügbare MB","\\\\HOST\\Speicher\\Seiteneingabe/s"\n' + row(900, 0));
    assert.ok(!Number.isFinite(loc.source().availableMB)); assert.equal(loc.stats().headerOk, false);
    const s = createTypeperfStream({ now: () => t });
    s.push(HEADER + row(900, 0)); assert.equal(s.source().availableMB, 900);
    s.push(row(' ', 0)); assert.equal(s.source().paging, null, 'a blank value withdraws the last reading');
    s.push(row(900, -1)); assert.equal(s.source().paging, null);
    s.push(row(900, 0)); assert.equal(s.source().availableMB, 900);
    s.push('x'.repeat(600)); assert.ok(s.stats().rejected >= 3);
    s.push('\nExiting, please wait...\r\n'); assert.equal(s.source().availableMB, 900);
    s.end(); s.push(row(950, 0));
    assert.ok(!Number.isFinite(s.source().availableMB), 'after exit nothing is measured');
  });
  test('the process boundary is injected; nothing here spawns', () => {
    const calls: (readonly string[])[] = [];
    let out: (t: string) => void = () => {}, exit: () => void = () => {}, killed = 0;
    const start = (args: readonly string[]): StreamProcess => { calls.push(args); return { onStdout: (f) => { out = f; }, onExit: (f) => { exit = f; }, kill: () => { killed++; } }; };
    const src = typeperfSource(start, { now: () => 0 });
    assert.deepEqual(calls, [TYPEPERF_STREAM_ARGS]);
    out(HEADER + row(1_000, 0)); assert.equal((src.source() as { availableMB: number }).availableMB, 1_000);
    exit(); assert.ok(!Number.isFinite((src.source() as { availableMB: number }).availableMB));
    src.close(); assert.equal(killed, 1);
  });
});

describe('X-7 strictness and the window argument', () => {
  test('W-A1(c): a window below 30 s is refused; strictness can only raise', () => {
    assert.equal(acceptanceArgs([]).windowMs, 30_000); assert.equal(acceptanceArgs([]).strictness, null);
    assert.equal(acceptanceArgs(['--window-s=45']).windowMs, 45_000);
    for (const bad of ['--window-s=10', '--window-s=29', '--window-s=x', '--accept-extra-floor-mb=-1', '--accept-peak-mb=-5', '--accept-peak-mb=1.5']) assert.throws(() => acceptanceArgs([bad]), RangeError, bad);
    assert.deepEqual(acceptanceArgs(['--accept-peak-mb=1900']).strictness, { extraFloorMB: 0, peakOverrideMB: 1_900 });
  });
});

describe('X-1 run record and the W-A gates, rehearsed through the real governor', () => {
  test('W-A1(a): 30+ measured readings at 1 Hz, rate paging, admitted', async () => {
    const { r } = await rehearse({ stageMs: 2_000 });
    assert.ok(r.readings.rate >= 30, String(r.readings.rate));
    assert.equal(r.readings.unmeasured, 1, 'the governor\'s reading at start precedes the first typeperf row (recorded, not hidden)');
    assert.deepEqual(r.stages.map((s) => s.outcome), ['done', 'done', 'done']);
    assert.deepEqual(gateWA1a(r), { step: 'W-A1(a)', pass: true, failures: [] });
    assert.equal(gateWA1b(r).pass, false, 'a normal run is not a W-A1(b) pass');
  });

  test('W-A1(b): a declared peak of available + 1,000 MB is refused before any stage starts; no retry', async () => {
    const { r, cleaned } = await rehearse({ args: ['--accept-peak-mb=1900'] });
    assert.ok(r.stages.every((s) => s.outcome === 'refused' && s.refusal === 'no-room'), JSON.stringify(r.stages.map((s) => s.outcome)));
    assert.equal(cleaned, 0);
    assert.deepEqual(r.strictness, { extraFloorMB: 0, peakOverrideMB: 1_900 });
    assert.equal(gateWA1b(r).pass, true, gateWA1b(r).failures.join('; '));
  });

  test('W-A3: the operator trigger stops a non-cooperating 20 s stage within 2 intervals + 250 ms; cleanup ran; later stages refused', async () => {
    const { r, cleaned, triggerAtMs, gov, firstResult } = await rehearse({ trigger: 5_000 });
    assert.ok(firstResult instanceof Error && firstResult.name === 'ResourceStopError', String(firstResult));
    assert.equal(cleaned, 1);
    assert.equal(gov.state, 'halted');
    assert.equal(r.stages[0]!.outcome, 'resource-stop');
    assert.deepEqual(r.stages.slice(1).map((s) => s.refusal), ['halted', 'halted']);
    const g = gateWA3(r, triggerAtMs);
    assert.equal(g.pass, true, g.failures.join('; '));
    assert.equal(gateWA3(r, triggerAtMs + 0).step, 'W-A3');
    assert.equal(gateWA3(r, triggerAtMs - 3_000).pass, false, 'a late stop fails the gate');
    void ResourceRefusal;
  });

  test('the run record line is whitelisted and holds no paths or content', async () => {
    const { r } = await rehearse({ stageMs: 1_000 });
    const extra = { ...r, notebook: 'SECRET page text', path: 'D:\\school\\notes' } as unknown as RunRecord;
    const line = runRecordLine(extra);
    assert.ok(line.endsWith('\n')); assert.doesNotMatch(line, /SECRET|school|notebook/);
    assert.equal(JSON.parse(line).retries, 0);
    assert.equal(clean('failed at D:\\x\\a.json and /srv/u/data/file'), 'failed at <path> and <path>');
    assert.throws(() => createRunRecorder({ job: 'Bad Job/..' }));
  });
});

describe('gates on synthetic series', () => {
  const base = (stages: Partial<RunRecord['stages'][number]>[]): RunRecord => ({
    v: 1, job: 'j', evidence: 'synthetic', startedAt: '', endedAt: '', env: { node: '', platform: '', arch: '', logicalCpus: 0, totalMemGB: 0 },
    policy: { floorMB: 300, windowS: 30, sampleMs: 1000, automaticRetries: 0 }, readings: { n: 40, invalid: 0, minAvailableMB: 800, maxAvailableMB: 900, pagingKind: 'rate', pagingMax: 0, pagingNonZero: 0, rate: 40, cumulative: 0, unmeasured: 0 },
    pagingUnobservedAck: false, strictness: null, states: [], startup: null, process: { cpuUserMs: 0, cpuSystemMs: 0, rssMB: 0 }, retries: 0,
    stages: stages.map((s) => ({ stage: 'recognition', declaredPeakMB: 190, requiredMB: 490, outcome: 'done', refusal: null, reason: null, startMs: 0, ms: 10, availableAtStartMB: 900, minAvailableMB: 890, released: [], retries: 0, ...s })),
  });
  test('W-A9: ten jobs, or the first resource stop ends the series; memory returns within 50 MB', () => {
    const ok = Array.from({ length: 10 }, () => base([{}, { stage: 'reasoning' }]));
    assert.equal(gateWA9(ok, 900, 880).pass, true);
    assert.equal(gateWA9(ok, 900, 820).pass, false);
    const stopped = [base([{}]), base([{ outcome: 'resource-stop', reason: 'x' }]), base([{ outcome: 'refused', refusal: 'halted' }])];
    assert.equal(gateWA9(stopped, 900, 900).pass, true);
    const retried = [base([{ outcome: 'resource-stop', reason: 'x' }]), base([{}])];
    assert.match(gateWA9(retried, 900, 900).failures.join(), /after the resource stop/);
  });
  test('W-A2: agreement within 50 MB and on zero/non-zero paging; monitor cost limits', () => {
    const root = [{ availableMB: 900, paging: { in: 0, out: 0, kind: 'rate' as const } }, { availableMB: 880, paging: { in: 4, out: 0, kind: 'rate' as const } }];
    assert.equal(gateWA2(root, [{ availableMB: 905, pagesInPerSec: 0 }, { availableMB: 870, pagesInPerSec: 2 }], { cpuPercent: 0.3, workingSetMB: 6 }).pass, true);
    const bad = gateWA2(root, [{ availableMB: 980, pagesInPerSec: 1 }, { availableMB: 870, pagesInPerSec: 0 }], { cpuPercent: 2, workingSetMB: 6 });
    assert.equal(bad.failures.length, 4, bad.failures.join('; '));
    assert.equal(gateWA2([{ availableMB: NaN, paging: null }], [{ availableMB: 900, pagesInPerSec: 0 }], { cpuPercent: 0, workingSetMB: 0 }).pass, false);
  });
  test('U-H1 heap probe decides by allocation: real threads, this Node with and without --max-old-space-size', async () => {
    const run = (env: string) => new Promise<{ enforced: boolean; effectiveMB: number; reachedMB: number; requestedMB: number }>((resolve, reject) => {
      const code = `import { heapLimitProbe } from ${JSON.stringify(new URL('../runtime/heapLimitProbe.ts', import.meta.url).href)}; console.log(JSON.stringify(await heapLimitProbe(256)));`;
      execFile(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, NODE_OPTIONS: env }, timeout: 20_000 }, (e, out) => e ? reject(e) : resolve(JSON.parse(out)));
    });
    const plain = await run('');
    const flagged = await run('--max-old-space-size=2048');
    assert.equal(plain.requestedMB, 32);
    assert.equal(plain.enforced, true, JSON.stringify(plain));
    assert.ok(plain.reachedMB < 160, 'ran out of memory before the cap');
    assert.equal(flagged.enforced, false, JSON.stringify(flagged));
    assert.equal(flagged.reachedMB, 160, 'retained the whole cap: the limit is not in force');
  });

  test('V-A7-1 solver limits: an explicit young generation is required and bounds the thread heap (real thread, no heap flag)', async () => {
    assert.deepEqual(solverLimitFindings(SOLVER_RESOURCE_LIMITS), []);
    assert.match(solverLimitFindings({ maxOldGenerationSizeMb: 64 }).join(), /young-generation/);
    assert.match(solverLimitFindings(undefined).join(), /old-generation/);
    assert.match(solverLimitFindings({ maxOldGenerationSizeMb: 200, maxYoungGenerationSizeMb: 64 }).join(), /exceed the declared reasoning peak/);
    const probe = async (mb: number) => ({ requestedMB: mb, effectiveMB: 80, enforced: true, processFlag: false });
    assert.equal((await startupChecks({ gov: passGov, probe, solverLimits: { maxOldGenerationSizeMb: 64 } })).ok, false);
    const code = `import { limitsProbe } from ${JSON.stringify(new URL('../runtime/heapLimitProbe.ts', import.meta.url).href)};
      import { SOLVER_RESOURCE_LIMITS } from ${JSON.stringify(new URL('../runtime/ports.ts', import.meta.url).href)};
      console.log(JSON.stringify(await limitsProbe(SOLVER_RESOURCE_LIMITS, 320)));`;
    const r = await new Promise<{ effectiveMB: number; enforced: boolean; reachedMB: number }>((resolve, reject) =>
      execFile(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, NODE_OPTIONS: '' }, timeout: 20_000 }, (e, out) => e ? reject(e) : resolve(JSON.parse(out))));
    assert.equal(r.enforced, true, JSON.stringify(r));
    assert.equal(r.effectiveMB, 64 + 48, 'heap limit = old + explicit young on every Node version');
    assert.ok(r.reachedMB <= 64, JSON.stringify(r));
  });

  test('X-5 startup: solver threads are refused, and W-A4 cannot pass, while the per-thread heap limit is not enforced', async () => {
    const on = await startupChecks({ gov: passGov, heapFlag: false, probe: async (mb) => ({ requestedMB: mb, effectiveMB: mb + 16, enforced: true, processFlag: false }) });
    const off = await startupChecks({ gov: passGov, heapFlag: false, probe: async (mb) => ({ requestedMB: mb, effectiveMB: 8_240, enforced: false, processFlag: false }) });
    const broken = await startupChecks({ gov: passGov, heapFlag: false, probe: async () => { throw new Error('no thread'); } });
    assert.equal(gateWA4Startup(on).pass, true);
    assert.equal(gateWA4Startup(off).pass, false); assert.match(off.findings.join(), /not enforced/);
    assert.equal(gateWA4Startup(broken).pass, false);
    // OD-T1-L: refused, not only recorded
    assert.throws(() => requireSolverLimits(off), StartupRefusal); assert.throws(() => requireSolverLimits(broken), StartupRefusal);
    assert.doesNotThrow(() => requireSolverLimits(on));
  });

  test('OD-T1-Y: a process-wide young-generation setting that overrides the solver limits refuses solver threads', async () => {
    const probe = async (mb: number) => ({ requestedMB: mb, effectiveMB: 80, enforced: true, processFlag: false });
    const ok = await startupChecks({ gov: passGov, heapFlag: false, probe, solverLimits: SOLVER_RESOURCE_LIMITS, readout: async () => 112 });
    assert.equal(ok.ok, true, ok.findings.join());
    const over = await startupChecks({ gov: passGov, heapFlag: false, probe, solverLimits: SOLVER_RESOURCE_LIMITS, readout: async () => 448 });
    assert.equal(over.ok, false); assert.match(over.findings.join(), /reads a 448 MB heap limit/);
    assert.throws(() => requireSolverLimits(over), StartupRefusal);
    const unreadable = await startupChecks({ gov: passGov, heapFlag: false, probe, solverLimits: SOLVER_RESOURCE_LIMITS, readout: async () => { throw new Error('x'); } });
    assert.equal(unreadable.ok, false);
    // Real threads in a child process: no flag, the flag on the command line, the flag only in NODE_OPTIONS.
    const code = `import { startupChecks } from ${JSON.stringify(new URL('../runtime/acceptance.ts', import.meta.url).href)};
      import { SOLVER_RESOURCE_LIMITS } from ${JSON.stringify(new URL('../runtime/ports.ts', import.meta.url).href)};
      const gov = { stage: (_n, _o, fn) => fn({}) }; const c = await startupChecks({ gov, solverLimits: SOLVER_RESOURCE_LIMITS }); console.log(JSON.stringify({ ok: c.ok, findings: c.findings }));`;
    const run = (argv: string[], env: string) => new Promise<{ ok: boolean; findings: string[] }>((resolve, reject) =>
      execFile(process.execPath, [...argv, '--input-type=module', '-e', code], { env: { ...process.env, NODE_OPTIONS: env }, timeout: 20_000 }, (e, out) => e ? reject(e) : resolve(JSON.parse(out))));
    const control = await run([], '');
    assert.equal(control.ok, true, control.findings.join());
    for (const [argv, env] of [[['--max-semi-space-size=128'], ''], [[], '--max-semi-space-size=128']] as const) {
      const r = await run([...argv], env);
      assert.equal(r.ok, false, `${argv} ${env}`); assert.match(r.findings.join(), /reads a 448 MB heap limit/);
    }
  });

  test('OD-T1-P: no probe allocation when the flag already refuses; with the governor, the probe is an admitted stage', async () => {
    let probes = 0;
    const probe = async (mb: number) => { probes++; return { requestedMB: mb, effectiveMB: 80, enforced: true, processFlag: false }; };
    const noGov = await startupChecks({ heapFlag: false, probe });
    assert.equal(probes, 0, 'no governor: the probe is not run'); assert.equal(noGov.ok, false); assert.match(noGov.findings.join(), /no governor/);
    const flagged = await startupChecks({ heapFlag: true, probe });
    assert.equal(probes, 0, 'the flag alone refuses: nothing allocated');
    assert.equal(flagged.ok, false); assert.throws(() => requireSolverLimits(flagged), StartupRefusal);
    assert.equal(processHasHeapFlag([], '--max-heap-size=512'), true);
    assert.equal(processHasHeapFlag(['--max_old_space_size=512'], ''), true);
    assert.equal(processHasHeapFlag(['--max-semi-space-size=16'], '--use-openssl-ca'), false);
    const clock = fakeClock();
    const s = { avail: 2_000 };
    const gov = createGovernor({ source: () => ({ availableMB: s.avail, paging: { in: 0, out: 0, kind: 'cumulative' } }), clock });
    await gov.start();
    const observing = await startupChecks({ heapFlag: false, probe, gov });
    assert.equal(probes, 0, 'not admitted while observing'); assert.equal(observing.ok, false); assert.match(observing.findings.join(), /not admitted/);
    await clock.advance(31_000);
    s.avail = 300 + 50 + PROBE_PEAK_MB - 1;
    await clock.advance(1_100);
    const noRoom = await startupChecks({ heapFlag: false, probe, gov });
    assert.equal(probes, 0, 'not admitted without room for the cap'); assert.match(noRoom.findings.join(), /not admitted/);
    s.avail = 2_000;
    await clock.advance(1_100);
    const admitted = await startupChecks({ heapFlag: false, probe, gov, solverLimits: SOLVER_RESOURCE_LIMITS, readout: async () => 112 });
    assert.equal(probes, 1); assert.equal(admitted.ok, true, admitted.findings.join());
    gov.stop();
  });
});
