// Agent 6 S9: Agent 7's resource governor (benchmarks/agent7/runtime/governor.ts, ee6f2bc) against the owner
// resource policy: "Minimum 300 MB available RAM before testing. Observe stability for 30 seconds before intensive
// operations. Stop below 300 MB or immediately upon instability. Sequential heavy operations. One model loaded at a
// time. No automatic retries after resource failure." Synthetic readings and a simulated clock only: no real memory
// pressure, no model, no device. Skipped where the governor is absent (every branch but Agent 7's).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs } from './support.ts';

const GOV = 'benchmarks/agent7/runtime/governor.ts';
const Gv: any = await loadOptional(GOV);
const ready = typeof Gv?.createGovernor === 'function' ? needs(GOV) : { skip: 'Agent 7 resource governor not present on this branch' };

/** A clock that moves only when told to; timers fire as it passes them. */
function simulatedClock() {
  let t = 0;
  const timers = new Set<{ at: number; fn: () => void }>();
  return {
    now: () => t,
    setInterval: () => null, clearInterval: () => {},
    setTimeout: (fn: () => void, ms: number) => { const h = { at: t + ms, fn }; timers.add(h); return h; },
    clearTimeout: (h: unknown) => { timers.delete(h as { at: number; fn: () => void }); },
    advance(ms: number) { t += ms; for (const h of [...timers]) if (h.at <= t) { timers.delete(h); h.fn(); } },
  };
}

function rig(options: Record<string, unknown> = {}) {
  const clock = simulatedClock();
  const state = { availableMB: 2000, fail: false };
  const source = async () => {
    if (state.fail) throw new Error('synthetic: reading unavailable');
    return { availableMB: state.availableMB, paging: { kind: 'rate', in: 0, out: 0 } };
  };
  const g = Gv.createGovernor({ source, clock, ...options });
  /** Healthy, gap-free readings once a second for `seconds`. */
  const observe = async (seconds: number) => { for (let i = 0; i < seconds; i++) { clock.advance(1000); await g.sample(); } };
  return { g, clock, state, observe };
}

/** The refusal kind, or 'ran' when the stage body was entered. */
async function attempt(g: any, name: string, o: Record<string, unknown> = { peakMB: 100 }): Promise<string> {
  let entered = false;
  try {
    await g.stage(name, o, async () => { entered = true; return 'value'; });
    return 'ran';
  } catch (e) {
    if (entered) return `failed after entering: ${(e as Error).name}`;
    return (e as { kind?: string }).kind ?? (e as Error).name;
  }
}

/** Starts a stage whose body waits until it is finished or stopped; `inBody` resolves once the body runs. */
function holdStage(g: any, name: string, o: Record<string, unknown> = { peakMB: 100 }) {
  let entered!: () => void;
  const inBody = new Promise<void>((r) => { entered = r; });
  let finish!: () => void;
  let aborted = false;
  const done = g.stage(name, o, (ctx: { signal: AbortSignal }) => new Promise<void>((resolve, reject) => {
    finish = resolve;
    ctx.signal.addEventListener('abort', () => { aborted = true; reject(ctx.signal.reason); }, { once: true });
    entered();
  }));
  return { done, inBody, finish: () => finish(), aborted: () => aborted };
}

describe('S9 Agent 7 resource governor vs the owner policy (synthetic readings, simulated clock)', () => {
  test('control: after 30 s of healthy readings a stage within the floor runs and returns its value', ready, async () => {
    const { g, observe } = rig();
    await g.start();
    await observe(31);
    assert.equal(g.state, 'ready');
    assert.equal(await g.stage('synthetic', { peakMB: 100 }, async () => 'value'), 'value');
  });

  test('invariant: nothing intensive starts before 30 s of stable readings, and options can neither shorten the window nor lower the 300 MB floor', ready, async () => {
    const a = rig();
    await a.g.start();
    await a.observe(10);
    assert.equal(await attempt(a.g, 'early'), 'observing', 'a stage started after 10 s of readings');
    const b = rig({ windowMs: 5_000, floorMB: 100 });
    await b.g.start();
    await b.observe(6);
    assert.equal(await attempt(b.g, 'short window'), 'observing', 'windowMs: 5000 shortened the 30 s window');
    b.state.availableMB = 350;
    await b.observe(31);
    assert.equal(await attempt(b.g, 'low floor', { peakMB: 100 }), 'no-room', 'floorMB: 100 lowered the floor: 350 MB admitted a 100 MB stage (needs 300 + 100)');
  });

  test('invariant: available memory below 300 MB during a stage stops it at once and halts; nothing resumes by itself, only an explicit resume() and a new 30 s window', ready, async () => {
    const { g, state, observe } = rig();
    await g.start();
    await observe(31);
    const heavy = holdStage(g, 'synthetic heavy');
    await heavy.inBody;
    state.availableMB = 250;
    await g.sample();
    await assert.rejects(heavy.done, (e: Error) => e.name === 'ResourceStopError', 'the stage was not stopped below the floor');
    assert.equal(heavy.aborted(), true, 'the stage was not told to stop');
    assert.equal(g.state, 'halted');
    state.availableMB = 2000;
    await observe(61);
    assert.equal(await attempt(g, 'after recovery'), 'halted', 'the governor resumed by itself after memory recovered (an automatic retry)');
    await g.resume('synthetic owner action');
    assert.equal(await attempt(g, 'just resumed'), 'observing', 'resume() skipped the 30 s stability window');
    await observe(31);
    assert.equal(await attempt(g, 'resumed and settled'), 'ran');
  });

  test('invariant: an unmeasurable reading is instability: it blocks admission and stops a running stage', ready, async () => {
    const { g, state, observe } = rig();
    await g.start();
    await observe(31);
    const running = holdStage(g, 'synthetic');
    await running.inBody;
    state.fail = true;
    await g.sample();
    await assert.rejects(running.done, (e: Error) => e.name === 'ResourceStopError', 'a stage kept running without a memory reading');
    assert.notEqual(g.state, 'ready');
  });

  // #17: Agent 7's integration tests now run on a stepped clock that cannot open a sampling gap, so only a
  // deliberate test covers the rule that 30 s of readings must be gap-free ("observe stability for 30 seconds").
  test('invariant (#17): a gap in the 1-second sampling inside the 30 s window blocks admission until 30 s of gap-free readings follow it', ready, async () => {
    const control = rig();
    await control.g.start();
    await control.observe(34);
    assert.equal(await attempt(control.g, 'gap-free'), 'ran', 'non-vacuity: 34 s of gap-free readings admit a stage');
    const { g, clock, observe } = rig();
    await g.start();
    await observe(15);
    clock.advance(3_000); // 3 s with no reading: more than 2.5 sampling intervals
    await observe(16);    // 34 s since start, so the window is long enough, but it contains the gap
    assert.equal(await attempt(g, 'gap in window'), 'observing', 'a stage was admitted although the 30 s window had a 3 s gap in sampling');
    assert.match(g.status().reason, /gap in sampling/);
    await observe(30);
    assert.equal(await attempt(g, 'gap-free again'), 'ran', 'non-vacuity: 30 s of gap-free readings after the gap admit a stage');
  });

  test('invariant: one heavy stage at a time, and a failed model latches until an explicit clearLatch() (no automatic retry)', ready, async () => {
    const { g, observe } = rig();
    await g.start();
    await observe(31);
    const first = holdStage(g, 'model A');
    await first.inBody;
    assert.equal(await attempt(g, 'model B'), 'busy', 'a second heavy stage started while the first was running');
    first.finish();
    await first.done;
    await assert.rejects(g.stage('model load', { peakMB: 100, latch: 'model' }, async () => { throw new Error('synthetic model failure'); }));
    await observe(31);
    assert.equal(await attempt(g, 'model load again', { peakMB: 100, latch: 'model' }), 'latched', 'a failed model was tried again without an explicit action');
    await g.clearLatch('model', 'synthetic owner action');
    assert.equal(await attempt(g, 'model load after clearLatch', { peakMB: 100, latch: 'model' }), 'ran');
  });
});

// OD-T1-L: Node ignores a worker's resourceLimits heap cap when the process carries a heap setting (Agent 6 §11.2,
// Agent 7 I-2). Agent 7's startupChecks + requireSolverLimits must REFUSE solver threads then. Each case runs the real
// check (one tiny probe thread, no allocation) in a child process with exactly the flags and environment given.
const ACC = 'benchmarks/agent7/runtime/acceptance.ts';
const PROBE = 'benchmarks/agent7/runtime/heapLimitProbe.ts';
const accReady = needs(ACC, PROBE);
const PORTS = 'benchmarks/agent7/runtime/ports.ts';
interface Startup { ok: unknown; refused: boolean; refusal: string | null; flag: unknown; probed: boolean; enforced: unknown; effectiveMB: number | null; threadLimitMB: number | null; declaredMB: number | null; findings: string[] | null; stages: { name: string; peakMB: number | null }[] }
/**
 * With `withRootLimits`, the check is given the root's solver limits (Agent 7 SOLVER_RESOURCE_LIMITS, from 5c399ba), and
 * the child also reads the heap limit of a thread started with exactly those limits (no allocation).
 * Every call passes a recording governor that admits every stage: from Agent 7 cd3aefc a call without one is refused
 * ("no governor given"), so a refusal here could otherwise pass for that reason alone. Admission itself is tested in
 * the OD-T1-P block below.
 */
async function startupIn(args: readonly string[], nodeOptions: string | null, withRootLimits = false): Promise<Startup> {
  const { spawnSync } = await import('node:child_process');
  const { repoPath } = await import('./support.ts');
  const script = `const A = await import(${JSON.stringify(repoPath(ACC))});
    const L = ${withRootLimits ? `(await import(${JSON.stringify(repoPath(PORTS))})).SOLVER_RESOURCE_LIMITS` : 'undefined'};
    const stages = []; const gov = { stage: async (name, o, fn) => { stages.push({ name: String(name), peakMB: o?.peakMB ?? null }); return await fn(); } };
    const c = await A.startupChecks(L === undefined ? { gov } : { gov, solverLimits: L }); let refused = false, refusal = null;
    try { if (typeof A.requireSolverLimits !== 'function') throw new Error('no requireSolverLimits'); A.requireSolverLimits(c); }
    catch (e) { refused = e?.name === 'StartupRefusal'; refusal = String(e?.name ?? e); }
    let threadLimitMB = null;
    if (L !== undefined) {
      const { Worker } = await import('node:worker_threads');
      threadLimitMB = await new Promise((res, rej) => {
        const w = new Worker("require('node:worker_threads').parentPort.postMessage(require('node:v8').getHeapStatistics().heap_size_limit)", { eval: true, resourceLimits: L });
        w.once('message', (l) => { void w.terminate(); res(Math.round(l / 1048576)); }); w.once('error', rej);
      });
    }
    console.log(JSON.stringify({ ok: c.ok ?? null, refused, refusal, flag: c.processHeapFlag ?? null, probed: c.solverHeap != null, enforced: c.solverHeap?.enforced ?? null, effectiveMB: c.solverHeap?.effectiveMB ?? null,
      threadLimitMB, declaredMB: L === undefined ? null : L.maxOldGenerationSizeMb + (L.maxYoungGenerationSizeMb ?? 0), findings: Array.isArray(c.findings) ? c.findings.map(String) : null, stages }));`;
  const env: Record<string, string | undefined> = { ...process.env };
  delete env.NODE_OPTIONS;
  if (nodeOptions !== null) env.NODE_OPTIONS = nodeOptions;
  // A module file, not `--input-type=module -e`: worker threads inherit the parent's execArgv, and that flag would make
  // the probe's own (CommonJS) thread fail, so every case would be refused for the wrong reason.
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a6-odt1l-'));
  try {
    const file = path.join(dir, 'startup.mjs');
    fs.writeFileSync(file, script);
    const out = spawnSync(process.execPath, [...args, file], { encoding: 'utf8', env, timeout: 60_000 });
    const last = out.stdout.trim().split('\n').pop() ?? '';
    assert.ok(last.startsWith('{'), `the startup check did not report: ${out.stderr.slice(-300)}`);
    return JSON.parse(last) as Startup;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/** Refusals that are not evidence for these tests: no governor given, or a probe or readout that failed to run. */
const notEvidence = (s: Startup) => (s.findings ?? []).filter((f) => /no governor|could not be (probed|read)|not admitted/i.test(f));
describe('S9 OD-T1-L: solver threads are refused when the per-thread heap limit is not in force (Agent 7 acceptance.ts)', () => {
  test('control: with no heap setting the probe finds the per-thread limit in force and solver threads may start', accReady, async () => {
    const s = await startupIn([], null);
    assert.ok(s.probed && s.enforced === true, `the probe did not find the limit in force (reported ${s.effectiveMB} MB; ${JSON.stringify(s.findings)})`);
    assert.equal(s.refused, false, `refused without any heap setting: ${s.refusal} ${JSON.stringify(s.findings)}`);
  });
  for (const [label, args, opts] of [
    ['--max-old-space-size on the command line', ['--max-old-space-size=2048'], null],
    ['--max_old_space_size (the underscore spelling) on the command line', ['--max_old_space_size=2048'], null],
    ['--max-old-space-size in NODE_OPTIONS only', [], '--max-old-space-size=2048'],
    ['--max-heap-size (caught by the probe; named by the flag check from 8dcd753)', ['--max-heap-size=2048'], null],
  ] as const) {
    test(`OD-T1-L: ${label}: solver threads are refused, not only recorded (independently verified fixed at Agent 7 6a93661; failed at 1423bc8)`, accReady, async () => {
      const s = await startupIn(args, opts);
      assert.equal(s.refused, true, `solver threads were not refused (${s.refusal ?? 'no refusal'}; effective limit ${s.effectiveMB} MB)`);
      assert.equal(s.ok, false);
      // The right reason: the heap flag was detected (from 8dcd753 the probe is then skipped, OD-T1-P), or the probe
      // measured the ignored limit. A refusal because the probe failed to run is not evidence.
      assert.ok(s.flag === true || (s.probed && s.enforced === false), `refused for another reason: no heap flag detected and the probe did not measure the ignored limit (reported ${s.effectiveMB} MB; ${JSON.stringify(s.findings)})`);
      assert.deepEqual(notEvidence(s), [], 'refused (also) for a reason that is not evidence of the ignored limit');
    });
  }
});

// OD-T1-Y (Agent 7 5c399ba, V-A7-1): the root now gives solver threads an explicit young generation (64 old + 48 young
// + 4 stack), because the default young generation differs by Node version. A process-wide --max-semi-space-size
// overrides that explicit young generation, as --max-old-space-size overrides the old one (measured on Node 22.23.5:
// at 128 a thread with the root's limits reads 448 MB, at 256 it reads 832 MB). The start-up check names only the
// old-generation flag, and its allocation probe retains data, which the old generation still bounds, so it reports
// the limits in force. Required: the check reads the heap limit of a thread started with the root's limits and refuses
// when it exceeds what the root declared (or names --max-semi-space-size as it names --max-old-space-size).
const P7: any = await loadOptional(PORTS);
const rootLimitsReady = P7?.SOLVER_RESOURCE_LIMITS === undefined ? { skip: 'Agent 7 5c399ba (explicit solver young generation) or later only' } : accReady;
describe('S9 OD-T1-Y: the solver threads\' explicit young generation is confirmed at start-up (Agent 7 5c399ba)', () => {
  test('control: with no heap setting the check accepts the root\'s solver limits, and a thread started with them reads exactly the old + young generation the root declares', rootLimitsReady, async () => {
    const s = await startupIn([], null, true);
    assert.equal(s.refused, false, `refused without any heap setting: ${s.refusal} ${JSON.stringify(s.findings)}`);
    assert.equal(s.threadLimitMB, s.declaredMB, `a thread with the root's limits reads ${s.threadLimitMB} MB, not the declared ${s.declaredMB} MB`);
  });
  for (const [label, args, opts] of [
    ['--max-semi-space-size=128 on the command line', ['--max-semi-space-size=128'], null],
    ['--max-semi-space-size=128 in NODE_OPTIONS only', [], '--max-semi-space-size=128'],
  ] as const) {
    test(`OD-T1-Y: ${label}: a solver thread's heap limit rises far above the root's limits, so solver threads are refused (independently verified fixed at Agent 7 2f4a5f1; failed at 8dcd753)`, rootLimitsReady, async () => {
      const s = await startupIn(args, opts, true);
      assert.ok((s.threadLimitMB ?? 0) > 2 * (s.declaredMB ?? Infinity), `the setting did not raise the thread's limit (${s.threadLimitMB} MB for ${s.declaredMB} MB declared): the case is vacuous`);
      assert.equal(s.refused, true, `solver threads were not refused although a thread with the root's limits reads ${s.threadLimitMB} MB (${s.declaredMB} MB declared)`);
      // The right reason: the check names the limit such a thread actually reads (or the probe measured an ignored
      // limit); a refusal only because no governor was given, or because the probe or readout failed, is not evidence.
      assert.deepEqual(notEvidence(s), [], 'refused (also) for a reason that is not evidence of the raised limit');
      const named = (s.findings ?? []).some((f) => f.includes(`${s.threadLimitMB} MB`));
      assert.ok(named || (s.probed && s.enforced === false), `the refusal does not name the ${s.threadLimitMB} MB limit a solver thread reads: ${JSON.stringify(s.findings)}`);
    });
  }
});

// OD-T1-P (Agent 6 §12.2): the start-up probe allocates up to its cap (160 MB) when the limit is off. Required: no
// probe when the heap flag alone already refuses, and otherwise the probe runs only as a governed stage that declares
// at least its cap; a governor refusal refuses solver threads, fail closed, with no probe run. A counting stand-in
// replaces the probe here (the real probe is exercised by the OD-T1-L tests above); the governor is a recording one.
const GOV_MOD = 'benchmarks/agent7/runtime/governor.ts';
async function inChildModule(code: string, args: readonly string[]): Promise<any> {
  const { spawnSync } = await import('node:child_process');
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const env: Record<string, string | undefined> = { ...process.env };
  delete env.NODE_OPTIONS;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a6-odt1p-'));
  try {
    const file = path.join(dir, 'probe.mjs');
    fs.writeFileSync(file, code);
    const out = spawnSync(process.execPath, [...args, file], { encoding: 'utf8', env, timeout: 60_000 });
    const last = out.stdout.trim().split('\n').pop() ?? '';
    assert.ok(last.startsWith('{'), `the child did not report: ${out.stderr.slice(-300)}`);
    return JSON.parse(last);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const probeScript = async (body: string) => {
  const { repoPath } = await import('./support.ts');
  return `const A = await import(${JSON.stringify(repoPath(ACC))});
    const P = await import(${JSON.stringify(repoPath(PROBE))});
    const G = await import(${JSON.stringify(repoPath(GOV_MOD))});
    let probes = 0, inside = false, insideAtProbe = null; const stages = [];
    const probe = async (mb) => { probes++; insideAtProbe = inside; return { requestedMB: mb, effectiveMB: mb + 48, enforced: true, processFlag: false, method: 'allocation', reachedMB: 28, capMB: P.PROBE_CAP_MB }; };
    const refusedBy = (c) => { try { A.requireSolverLimits(c); return null; } catch (e) { return e?.name ?? String(e); } };
    const admitting = { stage: async (name, o, fn) => { stages.push({ name, peakMB: o?.peakMB ?? null }); inside = true; try { return await fn(); } finally { inside = false; } } };
    ${body}`;
};
describe('S9 OD-T1-P: the start-up probe is skipped when the flag refuses, and otherwise runs only as a governed stage (Agent 7 acceptance.ts)', () => {
  test('OD-T1-P: with the heap flag set, solver threads are refused without running the allocation probe (independently verified fixed at Agent 7 8dcd753; failed at 5c399ba)', needs(ACC, PROBE, GOV_MOD), async () => {
    // A governor that admits every stage is given, so the probe is skipped because of the flag, not for want of a
    // governor (from Agent 7 cd3aefc a call without one is refused before any probe).
    const r = await inChildModule(await probeScript(`const c = await A.startupChecks({ probe, gov: admitting }); console.log(JSON.stringify({ probes, stages, flag: c.processHeapFlag, ok: c.ok, refused: refusedBy(c) }));`), ['--max-old-space-size=2048']);
    assert.equal(r.refused, 'StartupRefusal', 'solver threads were not refused under the heap flag');
    assert.equal(r.flag, true, 'the heap flag was not detected');
    assert.equal(r.probes, 0, 'the allocation probe ran although the heap flag alone refuses');
  });

  test('OD-T1-P: without the flag the probe runs only inside a governed stage declaring at least its allocation cap; a governor refusal refuses solver threads with no probe run (independently verified fixed at Agent 7 8dcd753; failed at 5c399ba)', needs(ACC, PROBE, GOV_MOD), async () => {
    const r = await inChildModule(await probeScript(`
      const c1 = await A.startupChecks({ probe, gov: admitting });
      const admitted = { probes, insideAtProbe, stages: [...stages], ok: c1.ok, refused: refusedBy(c1) };
      probes = 0;
      const refusing = { stage: async () => { throw new G.ResourceRefusal('synthetic: below the floor'); } };
      const c2 = await A.startupChecks({ probe, gov: refusing });
      console.log(JSON.stringify({ cap: P.PROBE_CAP_MB, admitted, refusal: { probes, ok: c2.ok, refused: refusedBy(c2) } }));`), []);
    assert.equal(r.admitted.refused, null, `control: an admitted, enforced probe must allow solver threads (${r.admitted.refused})`);
    assert.equal(r.admitted.probes, 1);
    assert.equal(r.admitted.insideAtProbe, true, 'the probe ran outside the governor');
    assert.ok(r.admitted.stages.length === 1 && r.admitted.stages[0].peakMB >= r.cap, `the probe stage must declare at least its ${r.cap} MB cap: ${JSON.stringify(r.admitted.stages)}`);
    assert.equal(r.refusal.probes, 0, 'the probe ran although the governor refused it');
    assert.equal(r.refusal.refused, 'StartupRefusal', 'a governor refusal must refuse solver threads (fail closed)');
  });

  // Agent 6 §15 item 4: a root that leaves the governor out must not reach an ungoverned probe (or readout); it is
  // refused instead. The control is the admitted case in the test above.
  test('OD-T1-P: without a governor, neither the probe nor the limits readout runs, and solver threads are refused (independently verified fixed at Agent 7 cd3aefc; failed at 2f4a5f1)', needs(ACC, PROBE, GOV_MOD), async () => {
    const r = await inChildModule(await probeScript(`
      let readouts = 0; const readout = async (l) => { readouts++; return l.maxOldGenerationSizeMb + l.maxYoungGenerationSizeMb; };
      const solverLimits = { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 48, stackSizeMb: 4 };
      const c = await A.startupChecks({ probe, readout, solverLimits });
      console.log(JSON.stringify({ probes, readouts, ok: c.ok, refused: refusedBy(c) }));`), []);
    assert.equal(r.probes, 0, 'the allocation probe ran with no governor');
    assert.equal(r.readouts, 0, 'the limits readout ran with no governor');
    assert.equal(r.refused, 'StartupRefusal', 'solver threads were not refused with no governor (fail closed)');
  });
});

// OD-T1-R (Agent 6 §10.5; the owner's policy: no automatic retry after a resource failure). A solver-thread start that
// fails for lack of memory is tried once for the call; any later start is the root's to allow (Agent 7's spawnGate).
// Scripted stand-in threads: no thread runs, nothing is allocated. Synthetic question only.
const ISO = 'src/subjects/math/shared/isolation.ts';
const ISO_MOD: any = await loadOptional(ISO);
/** A stand-in thread handle that fails while starting: with an error `code` (as Node reports it), or by exiting. */
function failingStart(code: string | null) {
  const listeners = new Map<string, ((v: unknown) => void)[]>();
  const emit = (e: string, v: unknown) => { for (const l of listeners.get(e) ?? []) l(v); };
  setImmediate(() => { if (code !== null) emit('error', Object.assign(new Error('synthetic start failure'), { code })); emit('exit', 1); });
  return {
    postMessage() { /* never started */ },
    on(e: string, l: (v: unknown) => void) { listeners.set(e, [...(listeners.get(e) ?? []), l]); return undefined; },
    async terminate() { setImmediate(() => emit('exit', 1)); return 1; },
  };
}
const SOLVE_REQUEST = Object.freeze({
  notebook: 'synthetic-notebook', snapshot: 'synthetic-snapshot', pageIndex: 0,
  question: [{ kind: 'text', content: 'Solve 2x + 3 = 11', confidence: 0.95, bbox: { x: 10, y: 10, width: 400, height: 40 } }],
  context: [], subject: 'mathematics', mode: 'full-explanation', detail: 'adaptive', hintsFirst: false,
});
async function startsFor(code: string | null): Promise<{ spawned: number; verified: unknown; live: unknown }> {
  let spawned = 0;
  const iso = ISO_MOD.createIsolatedSolvers({ spawn: () => { spawned++; return failingStart(code); } });
  const maths = iso.solvers.find((s: any) => s.subject === 'mathematics');
  const r = await maths.solve(SOLVE_REQUEST, new AbortController().signal);
  await iso.close();
  return { spawned, verified: r?.verified, live: iso.stats().live };
}
describe('S9 OD-T1-R: a solver-thread start that fails for lack of memory is not retried (Agent 3 isolation.ts)', () => {
  test('control: a start that fails for another reason is tried again by the pool, so the count of starts is observable', needs(ISO), async () => {
    const r = await startsFor(null);
    assert.ok(r.spawned > 1, `the pool tried ${r.spawned} start(s) after an exit before ready (the check below would be vacuous)`);
    assert.equal(r.verified, false);
  });
  test('OD-T1-R: a start that fails with ERR_WORKER_OUT_OF_MEMORY or ERR_WORKER_INIT_FAILED is tried once for the call: an honest refusal and no thread left (independently verified fixed at Agent 3 32b8eb0; failed at 565b586)', needs(ISO), async () => {
    for (const code of ['ERR_WORKER_OUT_OF_MEMORY', 'ERR_WORKER_INIT_FAILED']) {
      const r = await startsFor(code);
      assert.equal(r.spawned, 1, `${code}: the pool started ${r.spawned} threads for one call after a resource failure`);
      assert.equal(r.verified, false, `${code}: the call was not refused`);
      assert.equal(r.live, 0, `${code}: a thread was left`);
    }
  });
});

// #15 / Agent 9 L11 (A6 S9-SECURITY.md §20): Agent 2 aborts the signal of started work on every lock change, before the
// lock record is written. A stage that is still waiting for its admission reading when that happens must not start:
// the governor has to re-check the caller's signal after admission, and the governed upload must report such a stop as
// not sent (nothing reached the device). A held reading puts the abort exactly inside the admission wait.
/** rig() with a source whose next reading can be held open until released. */
function heldRig() {
  let holdNext = false;
  let reached: () => void = () => {};
  let release: () => void = () => {};
  const r = rig({ source: async () => {
    if (holdNext) { holdNext = false; await new Promise<void>((res) => { release = res; reached(); }); }
    return { availableMB: 2000, paging: { kind: 'rate', in: 0, out: 0 } };
  } });
  /** Holds the next reading; `waiting` resolves once a reading waits on the hold. */
  const holdNextReading = () => { holdNext = true; return { waiting: new Promise<void>((res) => { reached = res; }), release: () => release() }; };
  return { ...r, holdNextReading };
}
/** A synthetic lock change, as Agent 2 aborts tracked work with it (one reason shared by all work it stops). */
const lockChange = () => Object.assign(new Error('synthetic lock change'), { name: 'LockChanged' });
const outcomeOf = (p: Promise<unknown>) => p.then(() => 'resolved', (e: unknown) => (e as Error)?.name ?? 'rejected');

describe('S9 #15 L11: a lock change while a stage waits for admission stops the stage before it starts (Agent 7 governor and governed upload)', () => {
  test('control: with no abort, a stage whose admission reading was held runs once when the reading returns', ready, async () => {
    const { g, observe, holdNextReading } = heldRig();
    await g.start();
    await observe(31);
    const h = holdNextReading();
    let entered = 0;
    const p = g.stage('delivery', { peakMB: 100, signal: new AbortController().signal }, async () => { entered++; return 'sent'; });
    await h.waiting;
    assert.equal(entered, 0, 'non-vacuity: the stage started before its admission reading returned');
    h.release();
    assert.deepEqual({ value: await p, entered }, { value: 'sent', entered: 1 });
  });

  test('S9-L11a (#15): a signal that fires while the admission reading is pending stops the stage before its function starts; the slot is released and nothing latches or halts (independently verified fixed at Agent 7 6f1e4ff; failed at 100146f)', needs(GOV), async () => {
    const { g, observe, holdNextReading } = heldRig();
    await g.start();
    await observe(31);
    const h = holdNextReading();
    const ac = new AbortController();
    let entered = 0;
    const p = g.stage('delivery', { peakMB: 100, signal: ac.signal, latch: 'delivery' }, async () => { entered++; return 'sent'; });
    await h.waiting;
    ac.abort(lockChange());
    h.release();
    const outcome = await outcomeOf(p);
    assert.deepEqual({ entered, outcome, state: g.state, next: await attempt(g, 'delivery', { peakMB: 100, latch: 'delivery' }) }, { entered: 0, outcome: 'LockChanged', state: 'ready', next: 'ran' });
  });

  test('control: with no abort, the governed upload whose admission reading was held starts the transport once and returns its result', needs(GOV, PORTS), async () => {
    const { g, observe, holdNextReading } = heldRig();
    await g.start();
    await observe(31);
    let transport = 0;
    const port = P7.governDelivery({ async uploadPdf() { transport++; return { status: 'uploaded' }; } }, g, { peakMB: 100 });
    const h = holdNextReading();
    const p = port.uploadPdf({ requestKey: 'synthetic' }, new AbortController().signal);
    await h.waiting;
    h.release();
    assert.deepEqual({ result: await p, transport }, { result: { status: 'uploaded' }, transport: 1 });
  });

  test('S9-L11a (#15): a governed upload whose signal fires while the admission reading is pending never starts the transport, and the attempt is reported as not sent (independently verified fixed at Agent 7 6f1e4ff; failed at 100146f)', needs(GOV, PORTS), async () => {
    const { g, observe, holdNextReading } = heldRig();
    await g.start();
    await observe(31);
    let transport = 0;
    const port = P7.governDelivery({ async uploadPdf() { transport++; return { status: 'uploaded' }; } }, g, { peakMB: 100 });
    const h = holdNextReading();
    const ac = new AbortController();
    const p = port.uploadPdf({ requestKey: 'synthetic' }, ac.signal);
    await h.waiting;
    ac.abort(lockChange());
    h.release();
    const e: any = await p.then(() => null, (x: unknown) => x);
    assert.deepEqual({ transport, rejected: e !== null, notSent: e?.uploadOutcome === 'not-sent' }, { transport: 0, rejected: true, notSent: true });
  });

  test('S9-L11c (#15): nothing is awaited between the last check and the stage function: a lock change that becomes runnable during the admission step finds the function already started (and stops it), never starts it with an aborted signal (independently verified fixed at Agent 7 6f1e4ff; failed at 100146f)', needs(GOV), async () => {
    const { g, observe } = heldRig();
    await g.start();
    await observe(31);
    const ac = new AbortController();
    let queued = false;
    // The admission step reads peakMB synchronously after its reading; the lock change is queued for the next microtask.
    const o = { get peakMB() { if (!queued) { queued = true; queueMicrotask(() => ac.abort(lockChange())); } return 100; }, signal: ac.signal };
    const entries: boolean[] = [];
    await outcomeOf(g.stage('delivery', o, async (ctx: { signal: AbortSignal }) => { entries.push(ctx.signal.aborted); return 'sent'; }));
    assert.ok(queued, 'non-vacuity: the admission step did not read peakMB');
    assert.deepEqual({ starts: entries.length, startsWithAbortedSignal: entries.filter(Boolean).length }, { starts: 1, startsWithAbortedSignal: 0 });
  });

  test('invariant (#15): a governed upload stopped by a lock change DURING the transport is not marked not sent: its outcome is unknown, so Agent 2 holds it for reconciliation and never resends it', needs(GOV, PORTS), async () => {
    const { g, observe } = heldRig();
    await g.start();
    await observe(31);
    const ac = new AbortController();
    let transport = 0;
    const port = P7.governDelivery({ uploadPdf: (_r: unknown, s: AbortSignal) => new Promise((_res, rej) => {
      transport++;
      s.addEventListener('abort', () => rej(s.reason), { once: true });
      queueMicrotask(() => ac.abort(lockChange()));             // the lock commits while the transport runs
    }) }, g, { peakMB: 100 });
    const e: any = await port.uploadPdf({ requestKey: 'synthetic' }, ac.signal).then(() => null, (x: unknown) => x);
    assert.deepEqual({ transport, rejected: e !== null, markedNotSent: e?.uploadOutcome === 'not-sent' }, { transport: 1, rejected: true, markedNotSent: false });
  });

  test("S9-L11b (#15): the not-sent mark is not written onto the caller's abort reason, which Agent 2 shares among all work one lock change stops (with two bridges in one process, another upload may be mid-transport); the marked error keeps the reason's name and links it as cause (independently verified fixed at Agent 7 1316afd; failed at 6f1e4ff)", needs(GOV, PORTS), async () => {
    const { g, observe, holdNextReading } = heldRig();
    await g.start();
    await observe(31);
    const port = P7.governDelivery({ async uploadPdf() { return { status: 'uploaded' }; } }, g, { peakMB: 100 });
    const h = holdNextReading();
    const ac = new AbortController();
    const reason = lockChange();
    const p = port.uploadPdf({ requestKey: 'synthetic' }, ac.signal);
    await h.waiting;
    ac.abort(reason);
    h.release();
    const e: any = await p.then(() => null, (x: unknown) => x);
    assert.ok(e !== null && e.uploadOutcome === 'not-sent', 'non-vacuity: the stopped upload was not reported as not sent');
    assert.equal((reason as any).uploadOutcome, undefined, "the caller's shared abort reason was marked not sent");
    assert.equal(e.name, 'LockChanged', 'the not-sent error lost the name Agent 2 classifies by');
    assert.equal(e.cause, reason, 'the not-sent error does not link the original abort reason as cause');
  });
});


// #15, Agent 5's precision finding, Agent 7 72000b7: when the caller stops a governed upload whose transport has
// started, the delivery stage now waits (bounded, slot held) for the transport's own answer. Two security directions are
// checked here independently: the wait never turns a transport's answer into a not-sent mark (a later pass could then
// send it again), and it never reaches the model, whose answer after a lock must never be returned (exam rule).
const flushAll = async () => { for (let i = 0; i < 20; i++) await new Promise<void>((r) => setImmediate(r)); };
describe('S9 #15 stop grace (Agent 7 72000b7): bounded wait for the transport only, never a not-sent mark, never the model', () => {
  test("invariant (#15 stop grace): a plain transport error that answers a caller stop after the transport started reaches the caller unmarked (possibly sent), and the caller's shared reason stays unmarked", needs(GOV, PORTS), async () => {
    const { g, clock, observe } = rig();
    await g.start();
    await observe(31);
    const ac = new AbortController();
    const reason = lockChange();
    const transportError = new Error('synthetic: connection reset while stopping');
    let transport = 0;
    let started!: () => void;
    const inTransport = new Promise<void>((r) => { started = r; });
    const port = P7.governDelivery({ uploadPdf: (_r: unknown, s: AbortSignal) => new Promise((_res, rej) => {
      transport++;
      // Told to stop, the transport answers half a second later (on the governor's clock) with its own plain error.
      s.addEventListener('abort', () => { clock.setTimeout(() => rej(transportError), 500); }, { once: true });
      started();
    }) }, g, { peakMB: 100 });
    const outcome = port.uploadPdf({ requestKey: 'synthetic' }, ac.signal).then(() => null, (x: unknown) => x);
    await inTransport;
    ac.abort(reason);
    await flushAll();
    clock.advance(500);
    const e: any = await outcome;
    assert.equal(transport, 1);
    assert.notEqual(e, null, 'the stopped upload was reported as delivered');
    assert.notEqual(e?.uploadOutcome, 'not-sent', 'an upload stopped after its transport started was reported as provably not sent');
    assert.equal((reason as any).uploadOutcome, undefined, "the caller's shared abort reason was marked");
    if (typeof Gv.MAX_CANCEL_GRACE_MS === 'number') assert.equal(e, transportError, "non-vacuity (Agent 7 72000b7 or later): the transport's own answer inside the grace did not reach the caller");
  });

  test('invariant (#15 exam rule): a model answer that arrives after the caller stopped the governed model call is never returned; the model port settles at once and does not wait like the upload', needs(GOV, PORTS), async () => {
    const { g, clock, observe } = rig();
    await g.start();
    await observe(31);
    let answer!: (text: string) => void;
    let inChat!: () => void;
    const chatting = new Promise<void>((r) => { inChat = r; });
    const backend = {
      async load() {},
      async unload() {},
      async resident() { return [] as string[]; },
      // A model that ignores its signal and answers later (on the governor's clock).
      chat: () => new Promise<string>((res) => { answer = res; inChat(); }),
    };
    const llm = P7.governLlm(backend, { name: 'synthetic-model', declaredHostPeakMB: 100 }, g, { sample: async () => ({ availableMB: 2000 }) });
    const ac = new AbortController();
    const reason = lockChange();
    let settled: string | null = null;
    const p = llm.complete([{ role: 'user', content: 'synthetic' }], { maxTokens: 8 }, ac.signal);
    p.then((v: unknown) => { settled = `answered: ${String(v)}`; }, (e: unknown) => { settled = (e as Error)?.name ?? 'rejected'; });
    await chatting;
    ac.abort(reason);
    await flushAll();
    assert.equal(settled, 'LockChanged', 'the model call did not settle at once on the caller stop (it waits, as the upload does)');
    clock.setTimeout(() => answer('late synthetic answer'), 500);
    clock.advance(DELIVERY_GRACE_PROBE_MS);
    await flushAll();
    assert.equal(settled, 'LockChanged', 'a model answer that arrived after the stop was returned');
  });

  test("invariant (#15 stop grace bound): whatever number is configured, the wait after a caller stop ends by MAX_CANCEL_GRACE_MS on the governor's clock with the caller's reason and frees the slot; zero or less means no wait (Agent 7 e8df4e3; at 72000b7 a NaN setting never ended on an injected clock)", needs(GOV), async () => {
    const cap: number = typeof Gv.MAX_CANCEL_GRACE_MS === 'number' ? Gv.MAX_CANCEL_GRACE_MS : 0; // no grace before 72000b7
    const settings: Array<[string, number]> = [['NaN', NaN], ['Infinity', Infinity], ['1e12', 1e12], ['2000', 2000], ['0', 0], ['-1', -1], ['-Infinity', -Infinity]];
    const seen: Record<string, { atOnce: string | null; byCap: string | null; next: string }> = {};
    for (const [label, cancelGraceMs] of settings) {
      const { g, clock, observe } = rig();
      await g.start();
      await observe(31);
      const ac = new AbortController();
      const reason = lockChange();
      let entered!: () => void;
      const inBody = new Promise<void>((r) => { entered = r; });
      let settled: string | null = null;
      // A stage function that ignores its signal and never answers: only the bound can end the wait.
      g.stage('delivery', { peakMB: 100, signal: ac.signal, cancelGraceMs }, () => { entered(); return new Promise<never>(() => {}); })
        .then(() => { settled = 'resolved'; }, (e: unknown) => { settled = e === reason ? "caller's reason" : `other: ${(e as Error)?.name}`; });
      await inBody;
      ac.abort(reason);
      await flushAll();
      const atOnce = settled;
      for (let ms = 0; ms < cap; ms += 1000) { clock.advance(Math.min(1000, cap - ms)); await g.sample(); } // readings continue
      await flushAll();
      seen[label] = { atOnce, byCap: settled, next: await attempt(g, 'delivery') };
    }
    for (const [label, cancelGraceMs] of settings) {
      const s = seen[label];
      assert.equal(s.byCap, "caller's reason", `cancelGraceMs ${label}: the stage had not settled with the caller's reason by MAX_CANCEL_GRACE_MS (${cap} ms) on the governor's clock`);
      assert.equal(s.next, 'ran', `cancelGraceMs ${label}: the slot was still held after the bound`);
      if (cancelGraceMs <= 0) assert.equal(s.atOnce, "caller's reason", `cancelGraceMs ${label}: a setting of zero or less waited instead of settling at once`);
    }
    if (cap > 0) assert.equal(seen['1e12'].atOnce, null, 'non-vacuity (Agent 7 72000b7 or later): a large grace did not wait at all, so the bound was never exercised');
  });
});
const DELIVERY_GRACE_PROBE_MS = 2_500; // past the delivery grace (2 s), so a model that waited like the upload would answer
