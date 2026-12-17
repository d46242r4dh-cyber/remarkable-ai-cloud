// Agent 7 production runtime integration: governor and governed ports, failure handling C-1..C-10.
// Synthetic readings, fake backends and an injected clock. The 30 s window and the 300 MB floor are the real ones:
// the clock is advanced, the rules are not shortened.
import { test, describe } from 'node:test';
import { EventEmitter } from 'node:events';
import assert from 'node:assert/strict';
import { BRIDGE_RESERVE_MB, MAX_CANCEL_GRACE_MS, createGovernor, memoryJournal, ResourceRefusal, ResourceStop, type Clock, type GovernorRecord, type StageRecord } from '../runtime/governor.ts';
import { DELIVERY_STOP_GRACE_MS, RECOGNITION_PEAKS, UPLOAD_NOT_SENT, spawnGate, ThreadStartError, governDelivery, governDeliveryPass, governLlm, governRecognition, governRender, governSolvers } from '../runtime/ports.ts';
import type { ModelBackend } from '../runtime/modelLifecycle.ts';
import type { Reading } from '../runtime/memoryMonitor.ts';

const flush = () => new Promise<void>((r) => setImmediate(r));
function fakeClock() {
  let now = 0, id = 0;
  const timers = new Map<number, { at: number; every: number | null; fn: () => void }>();
  const c: Clock & { advance(ms: number): Promise<void>; stall(ms: number): Promise<void>; readonly t: number } = {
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
        const [k, t] = due;
        now = t.at;
        if (t.every === null) timers.delete(k); else t.at += t.every;
        t.fn();
        await flush(); await flush();
      }
      now = end; await flush();
    },
    /** An event-loop stall: time moves on with no timer running, then each pending timer fires once, late (as a
     *  real setInterval does: no catch-up). */
    async stall(ms) {
      now += ms;
      for (const t of timers.values()) if (t.at < now) t.at = now;
    },
    get t() { return now; },
  };
  return c;
}
const mem = (o: { avail?: number; paging?: Reading['paging'] | 'none' } = {}) => {
  const s = { avail: o.avail ?? 2_000, pin: 0, measured: o.paging !== 'none', fail: false, onRead: undefined as (() => void) | undefined };
  const source = (): Reading => {
    s.onRead?.();
    if (s.fail) throw new Error('counter unavailable');
    return { availableMB: s.avail, paging: s.measured ? { in: s.pin, out: 0, kind: 'cumulative' } : null };
  };
  return { s, source };
};
async function setup(o: { avail?: number; paging?: 'none'; ack?: boolean; journal?: ReturnType<typeof memoryJournal>; recoveries?: Parameters<typeof createGovernor>[0]['recoveries']; floorMB?: number; windowMs?: number; bridgeReserveMB?: number } = {}) {
  const clock = fakeClock();
  const m = mem({ avail: o.avail, paging: o.paging });
  const records: GovernorRecord[] = [];
  const journal = o.journal ?? memoryJournal();
  const gov = createGovernor({ source: m.source, clock, journal, onRecord: (r) => records.push(r), releaseTimeoutMs: 2_000, pagingUnobservedAck: o.ack, recoveries: o.recoveries, floorMB: o.floorMB, windowMs: o.windowMs, bridgeReserveMB: o.bridgeReserveMB });
  await gov.start();
  return { gov, clock, m, records, journal, ready: async () => { await clock.advance(31_000); assert.equal(gov.state, 'ready', gov.status().reason); } };
}
const stages = (rs: GovernorRecord[]) => rs.filter((r): r is StageRecord => r.t === 'stage');
/** A promise driven by the test: the stage "works" until the test settles it. */
function gate<T = string>() { let resolve!: (v: T) => void, reject!: (e: unknown) => void; const p = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { p, resolve, reject }; }
const resource = (name: string, kind: 'thread' | 'process' | 'model' | 'other', ok: () => boolean | Promise<boolean> = () => true) => { const r = { released: 0, name, kind, release: async () => { r.released++; return ok(); } }; return r; };

describe('governor: owner rules', () => {
  test('no stage before 30 s of observed stability; the floor and the window cannot be lowered', async () => {
    const { gov, clock } = await setup({ floorMB: 100, windowMs: 1_000 });
    await assert.rejects(gov.stage('x', { peakMB: 10 }, async () => 1), (e: unknown) => e instanceof ResourceRefusal && e.kind === 'observing');
    await clock.advance(29_000);
    assert.equal(gov.state, 'observing');
    await clock.advance(2_000);
    assert.equal(gov.state, 'ready');
    assert.deepEqual(gov.admit(1_650), { ok: true });
    const r = gov.admit(1_651); // 2,000 available < 300 + 50 reserve + 1,651: the requested floor of 100 was ignored
    assert.equal(r.ok, false);
  });

  test('a gap in sampling (an event-loop stall) inside the 30 s window refuses stages until 30 s of contiguous samples (#17, A6 coverage note)', async () => {
    const { gov, clock, ready } = await setup();
    await ready();
    await clock.stall(5_000); // no sample for 5 s: more than 2.5 sampling intervals
    assert.equal(gov.state, 'observing'); assert.equal(gov.status().reason, 'sampling stalled');
    await clock.advance(10); // the late sample arrives: the window now holds the gap
    assert.equal(gov.state, 'observing'); assert.equal(gov.status().reason, 'stability window has a gap in sampling');
    await assert.rejects(gov.stage('x', { peakMB: 10 }, async () => 1), (e: unknown) => e instanceof ResourceRefusal && e.kind === 'observing');
    assert.equal(gov.admit(10).ok, false);
    await clock.advance(25_000); // the gap is still inside the window
    assert.equal(gov.state, 'observing'); assert.equal(gov.status().reason, 'stability window has a gap in sampling');
    await clock.advance(6_000); // 31 s of contiguous samples since the stall: the gap has left the window
    assert.equal(gov.state, 'ready', gov.status().reason);
    assert.equal(await gov.stage('x', { peakMB: 10 }, async () => 1), 1);
  });

  test('admission refuses without room: nothing starts, nothing latches, the governor stays ready', async () => {
    const { gov, ready, records } = await setup({ avail: 900 });
    await ready();
    let ran = false;
    await assert.rejects(gov.stage('model', { peakMB: 900, latch: 'model' }, async () => { ran = true; }), (e: unknown) => e instanceof ResourceRefusal && e.kind === 'no-room');
    assert.equal(ran, false); assert.equal(gov.latched('model'), false); assert.equal(gov.state, 'ready');
    assert.equal(stages(records)[0]!.outcome, 'refused');
  });

  test('one admission rule: 300 MB floor + 50 MB bridge reserve + declared peak; the reserve only rises', async () => {
    const { gov, ready } = await setup({ avail: 600, bridgeReserveMB: 10 });
    await ready();
    assert.deepEqual(gov.admit(250), { ok: true });                    // Windows ink: 300 + 50 + 250 = 600
    const r = gov.admit(251);
    assert.equal(r.ok, false); assert.match((r as { reason: string }).reason, /reserve 50/);
    assert.equal(BRIDGE_RESERVE_MB, 50);
    assert.deepEqual(RECOGNITION_PEAKS, { 'windows-ink': 250, myscript: 500, 'unimernet-t-int8': 450 });
  });

  test('one stage at a time', async () => {
    const { gov, ready } = await setup();
    await ready();
    const g = gate();
    const first = gov.stage('a', { peakMB: 10 }, () => g.p);
    await assert.rejects(gov.stage('b', { peakMB: 10 }, async () => 'b'), (e: unknown) => e instanceof ResourceRefusal && e.kind === 'busy');
    g.resolve('a'); assert.equal(await first, 'a');
  });

  test('strictness hook (acceptance X-7) only raises requirements', async () => {
    const { gov, ready, records } = await setup({ avail: 1_000 });
    await ready();
    assert.throws(() => gov.setStrictness({ extraFloorMB: -100 }), RangeError);
    gov.setStrictness({ peakOverrideMB: 2_000 });
    await assert.rejects(gov.stage('a', { peakMB: 10 }, async () => 1), (e: unknown) => e instanceof ResourceRefusal && e.kind === 'no-room');
    assert.deepEqual(stages(records)[0]!.strictness, { extraFloorMB: 0, peakOverrideMB: 2_000 });
    gov.setStrictness(null);
    assert.equal(await gov.stage('a', { peakMB: 10 }, async () => 1), 1);
  });
});

describe('governor: failure handling', () => {
  test('C-1 memory below 300 MB during a stage: stopped, cleanup runs, halted, no automatic retry; resume needs a new 30 s window', async () => {
    const { gov, ready, clock, m, records } = await setup();
    await ready();
    const held = resource('buffer', 'other');
    const g = gate();
    const p = gov.stage('recognition', { peakMB: 190 }, async ({ own }) => { own(held); return g.p; }); // ignores its signal
    p.catch(() => undefined);
    await flush();
    m.s.avail = 280;
    await clock.advance(1_000);
    await assert.rejects(p, (e: unknown) => e instanceof ResourceStop && /280 MB < 300/.test(e.message));
    assert.equal(held.released, 1); assert.equal(gov.state, 'halted');
    m.s.avail = 2_000; await clock.advance(60_000);
    assert.equal(gov.state, 'halted', 'a halt never lifts by itself');
    await assert.rejects(gov.stage('recognition', { peakMB: 190 }, async () => 1), (e: unknown) => e instanceof ResourceRefusal && e.kind === 'halted');
    await gov.resume('operator checked the laptop');
    assert.equal(gov.state, 'observing');
    await clock.advance(31_000);
    assert.equal(gov.state, 'ready');
    const rec = stages(records).find((r) => r.outcome === 'resource-stop')!;
    assert.equal(rec.retries, 0); assert.equal(rec.minAvailableMB, 280); assert.deepEqual(rec.released.map((x) => x.ok), [true]);
  });

  test('C-2 unavailable or invalid measurements: refused before a stage, stopped during one', async () => {
    const { gov, ready, clock, m } = await setup();
    await ready();
    m.s.avail = NaN; await clock.advance(1_000);
    assert.equal(gov.state, 'observing');
    await assert.rejects(gov.stage('a', { peakMB: 10 }, async () => 1), (e: unknown) => e instanceof ResourceRefusal && e.kind === 'observing');
    m.s.avail = 2_000; await clock.advance(31_000); assert.equal(gov.state, 'ready');
    const g = gate(); const p = gov.stage('a', { peakMB: 10 }, () => g.p); p.catch(() => undefined); await flush();
    m.s.fail = true; await clock.advance(1_000);
    await assert.rejects(p, (e: unknown) => e instanceof ResourceStop && /not measurable/.test(e.message));
    assert.equal(gov.state, 'halted');
  });

  test('C-3 sustained paging stops a stage (one isolated sample tolerated); unmeasured paging is not settled without the owner acknowledgement', async () => {
    const { gov, ready, clock, m } = await setup();
    await ready();
    const g = gate(); const p = gov.stage('a', { peakMB: 10 }, () => g.p); p.catch(() => undefined); await flush();
    m.s.pin += 5; await clock.advance(1_000);            // one paging sample
    await clock.advance(1_000);                           // quiet again
    m.s.pin += 5; await clock.advance(1_000);            // isolated again
    await clock.advance(1_000);
    g.resolve('ok'); assert.equal(await p, 'ok', 'isolated samples are tolerated');
    const g2 = gate(); const p2 = gov.stage('b', { peakMB: 10 }, () => g2.p); p2.catch(() => undefined); await flush();
    m.s.pin += 5; await clock.advance(1_000); m.s.pin += 5; await clock.advance(1_000);
    await assert.rejects(p2, (e: unknown) => e instanceof ResourceStop && /sustained paging/.test(e.message));
    const u = await setup({ paging: 'none' });
    await u.clock.advance(31_000);
    assert.equal(u.gov.state, 'observing'); assert.match(u.gov.status().reason, /paging not measured/);
    const a = await setup({ paging: 'none', ack: true });
    await a.ready();
    await a.gov.stage('a', { peakMB: 10 }, async () => 1);
    assert.equal(stages(a.records)[0]!.pagingUnobservedAck, true, 'the acknowledgement is recorded');
  });

  test('C-4 recognition process failure: reported, the process is closed, the recognizer latches (no automatic retry)', async () => {
    const { gov, ready } = await setup();
    await ready();
    let alive = false, reads = 0;
    const proc = { close: async () => { alive = false; }, closed: () => !alive };
    const inner = { info: { name: 'synthetic' }, read: async () => { reads++; alive = true; throw new Error('helper exited 1'); } };
    const src = governRecognition(inner, gov, { process: proc });
    await assert.rejects(src.read({}, new AbortController().signal), /helper exited 1/);
    assert.equal(alive, false, 'the recognizer process was closed');
    await assert.rejects(src.read({}, new AbortController().signal), (e: unknown) => e instanceof ResourceRefusal && e.kind === 'latched');
    assert.equal(reads, 1);
    await gov.clearLatch('recognizer', 'helper reinstalled');
    await assert.rejects(src.read({}, new AbortController().signal), /helper exited 1/);
    assert.equal(reads, 2);
  });

  test('C-5 model load failure: the half-loaded model is still unloaded and confirmed; the model latches', async () => {
    const { gov, ready, m } = await setup();
    await ready();
    const b = backend(m);
    b.failLoad = true;
    const llm = governLlm(b.api, { name: 'qwen2.5:1.5b', declaredHostPeakMB: 900 }, gov, { sample: m.source, pollMs: 1 });
    await assert.rejects(llm.complete([{ role: 'user', content: 'q' }], { maxTokens: 64 }, new AbortController().signal), /load failed/);
    assert.equal(b.unloads, 1); assert.deepEqual(b.resident, []);
    b.failLoad = false;
    await assert.rejects(llm.complete([{ role: 'user', content: 'q' }], { maxTokens: 64 }, new AbortController().signal), (e: unknown) => e instanceof ResourceRefusal && e.kind === 'latched');
    assert.equal(b.loads, 1);
  });

  test('C-6 model unload failure: the governor is UNRELEASED and refuses every later stage until recover() confirms', async () => {
    const { gov, ready, m, clock } = await setup();
    await ready();
    const b = backend(m);
    b.failUnload = true;
    const llm = governLlm(b.api, { name: 'qwen2.5:1.5b', declaredHostPeakMB: 900 }, gov, { sample: m.source, pollMs: 1, releaseTimeoutMs: 50 });
    const text = await llm.complete([{ role: 'user', content: 'q' }], { maxTokens: 64 }, new AbortController().signal);
    assert.equal(text, 'reply', 'the answer itself is kept');
    assert.equal(gov.state, 'unreleased');
    const render = governRender(() => new Uint8Array(3), gov);
    assert.throws(() => render({}), (e: unknown) => e instanceof ResourceRefusal && e.kind === 'unreleased');
    assert.deepEqual(await gov.recover(), { released: 0, remaining: 1 }, 'no recovery registered: nothing is assumed');
    const { gov: g2, clock: c2 } = { gov, clock };
    void c2;
    b.failUnload = false;
    const withRecovery = await setup({ journal: memoryJournal({ v: 1, halted: null, unreleased: [{ name: 'model:qwen2.5:1.5b', kind: 'model', stage: 'model', at: 'x' }], latches: [] }), recoveries: { model: async () => { await b.api.unload('qwen2.5:1.5b'); return (await b.api.resident())!.length === 0; } } });
    assert.equal(withRecovery.gov.state, 'unreleased');
    assert.deepEqual(await withRecovery.gov.recover(), { released: 1, remaining: 0 });
    assert.equal(withRecovery.gov.state, 'observing');
    await withRecovery.clock.advance(31_000);
    assert.equal(withRecovery.gov.state, 'ready');
    void g2;
  });

  test('C-7 worker termination failure: solver threads not confirmed ended -> unreleased; nothing heavy starts afterwards', async () => {
    const { gov, ready, clock } = await setup();
    await ready();
    const iso = { solvers: [{ subject: 'mathematics', canHandle: () => 1, solve: async () => ({ verified: true }) }], close: () => new Promise<void>(() => {}), stats: () => ({ live: 1 }) };
    const [solver] = governSolvers(iso, gov);
    const p = solver!.solve({}, new AbortController().signal);
    await clock.advance(4_000); // the governor's release timeout (2 s here) bounds the never-settling close()
    assert.deepEqual(await p, { verified: true });
    assert.equal(gov.state, 'unreleased');
    assert.match(gov.status().unreleased[0]!.detail ?? '', /not confirmed within/);
    await assert.rejects(solver!.solve({}, new AbortController().signal), (e: unknown) => e instanceof ResourceRefusal && e.kind === 'unreleased');
  });

  test('C-8 user cancellation: the stage ends, cleanup runs, no halt and no latch', async () => {
    const { gov, ready } = await setup();
    await ready();
    const held = resource('solver-threads', 'thread');
    const ac = new AbortController();
    const running = gate<void>();
    const p = gov.stage('reasoning', { peakMB: 256, latch: 'x', signal: ac.signal }, async ({ own }) => { own(held); running.resolve(); return new Promise(() => {}); });
    await running.p; // cancelled while the stage runs (a cancellation during admission never starts it: see L11)
    ac.abort(new DOMException('student cancelled', 'AbortError'));
    await assert.rejects(p, (e: unknown) => (e as Error).name === 'AbortError');
    assert.equal(held.released, 1); assert.equal(gov.state, 'ready'); assert.equal(gov.latched('x'), false);
  });

  test('C-9 application restart: halt, latches and unreleased resources survive; threads clear; the window starts again', async () => {
    const journal = memoryJournal();
    const a = await setup({ journal });
    await a.ready();
    await a.gov.stage('model', { peakMB: 10, latch: 'model' }, async ({ own }) => { own(resource('model:m', 'model', () => false)); own(resource('solver-threads', 'thread', () => false)); });
    await assert.rejects(a.gov.stage('recognition', { peakMB: 10, latch: 'recognizer' }, async () => { throw new Error('x'); }), (e: unknown) => e instanceof ResourceRefusal);
    assert.equal(journal.saved!.unreleased.length, 2);
    a.gov.stop();
    const b = await setup({ journal }); // the restarted process
    await b.clock.advance(31_000);
    assert.equal(b.gov.state, 'unreleased');
    assert.deepEqual(b.gov.status().unreleased.map((u) => u.name), ['model:m'], 'threads ended with the old process; the model did not');
    const j2 = memoryJournal({ v: 1, halted: { reason: 'recognition: resource stop', at: 'x' }, unreleased: [], latches: [{ name: 'model', reason: 'load failed', at: 'x' }] });
    const c = await setup({ journal: j2 });
    await c.clock.advance(31_000);
    assert.equal(c.gov.state, 'halted', 'a restart is not a way around the halt');
    assert.equal(c.gov.latched('model'), true);
  });

  test('C-10 release not confirmed: the resource is recorded as unreleased and blocks every later stage', async () => {
    const { gov, ready, journal } = await setup();
    await ready();
    const r = await gov.stage('x', { peakMB: 10 }, async ({ own }) => { own(resource('helper', 'process', () => false)); return 7; });
    assert.equal(r, 7);
    assert.equal(gov.state, 'unreleased');
    assert.equal(journal.saved!.unreleased[0]!.name, 'helper');
    assert.equal(gov.admit(1).ok, false);
  });
});

describe('governed ports', () => {
  test('model stage: keep_alive 0 in the request, unload confirmed before the stage ends; no room -> refusal Agent 2 turns into the engine-only document', async () => {
    const { gov, ready, m } = await setup({ avail: 1_250 });
    await ready();
    const b = backend(m);
    const llm = governLlm(b.api, { name: 'qwen2.5:1.5b', declaredHostPeakMB: 900, numCtx: 4096 }, gov, { sample: m.source, pollMs: 1 });
    assert.equal(await llm.complete([{ role: 'user', content: 'q' }], { maxTokens: 64 }, new AbortController().signal), 'reply');
    assert.equal((b.bodies[0] as { keep_alive: number }).keep_alive, 0);
    assert.deepEqual(b.resident, []); assert.equal(gov.state, 'ready');
    m.s.avail = 1_150;
    await assert.rejects(llm.complete([{ role: 'user', content: 'q' }], { maxTokens: 64 }, new AbortController().signal), (e: unknown) => e instanceof ResourceRefusal && e.kind === 'no-room');
    assert.equal(b.loads, 1, 'nothing loaded without room');
    assert.equal(gov.latched('model'), false, 'lack of room is not a failure');
  });

  test('reasoning stage closes Agent 3 threads after every solve (nothing resident for the model stage)', async () => {
    const { gov, ready } = await setup();
    await ready();
    let live = 0, closes = 0;
    const iso = { solvers: [{ subject: 'mathematics', canHandle: () => 0.9, solve: async () => { live = 1; return 'answer'; } }], close: async () => { closes++; live = 0; }, stats: () => ({ live }) };
    const [s] = governSolvers(iso, gov);
    assert.equal(s!.canHandle({}), 0.9);
    assert.equal(await s!.solve({}, new AbortController().signal), 'answer');
    assert.equal(closes, 1); assert.equal(live, 0); assert.equal(gov.state, 'ready');
  });

  test('delivery wrapper keeps the identity of every other member (issued guarantees)', async () => {
    const { gov, ready } = await setup();
    await ready();
    const guarantees = Object.freeze({ idempotentUploads: true });
    const port = { guarantees, uploads: 0, async uploadPdf(r: { requestKey: string }) { this.uploads++; return { status: 'uploaded', requestKey: r.requestKey }; }, async reconcile() { return 'absent'; } };
    const g = governDelivery(port, gov);
    assert.equal(g.guarantees, guarantees);
    assert.deepEqual(await g.uploadPdf({ requestKey: 'k' }), { status: 'uploaded', requestKey: 'k' });
    assert.equal(await g.reconcile(), 'absent');
    assert.equal(port.uploads, 1);
  });

  test('T-G2: a refusal before sending is marked not-sent (Agent 2: retry-later); a stop mid-upload is not marked', async () => {
    const { gov, ready, m, clock } = await setup();
    await ready();
    const port = { uploads: 0, async uploadPdf(r: { requestKey: string }) { this.uploads++; m.s.avail = 250; await new Promise((x) => setTimeout(x, 1_500)); return { status: 'uploaded', requestKey: r.requestKey }; } };
    const g = governDelivery(port, gov);
    const render = governRender(() => new Uint8Array(3), gov);
    m.s.avail = 200; // below the admission rule: nothing is attempted
    await clock.advance(1_100); // the upload admits on the sampler's last reading (A9 L11)
    await assert.rejects(g.uploadPdf({ requestKey: 'k' }), (e: unknown) => e instanceof ResourceRefusal && (e as { uploadOutcome?: string }).uploadOutcome === UPLOAD_NOT_SENT);
    assert.throws(() => render({}), (e: unknown) => e instanceof ResourceRefusal && (e as { uploadOutcome?: string }).uploadOutcome === UPLOAD_NOT_SENT);
    assert.equal(port.uploads, 0);
  });

  test('A9 L11 (#15): a lock committed while the upload waits for its admission reading: the transport never starts; marked not-sent', async () => {
    const { gov, ready, m } = await setup();
    await ready();
    const port = { started: 0, async uploadPdf(r: { requestKey: string }) { this.started++; return { status: 'uploaded', requestKey: r.requestKey }; } };
    const g = governDelivery(port, gov);
    const ac = new AbortController();
    // Agent 2 aborts the port's signal on every lock change, before the lock is written: here, during the reading.
    const reason = new DOMException('exam lock', 'AbortError'); // Agent 2 shares one reason across all work the lock stops
    m.s.onRead = () => { m.s.onRead = undefined; ac.abort(reason); };
    await assert.rejects(g.uploadPdf({ requestKey: 'k' }, ac.signal), (e: unknown) => (e as { uploadOutcome?: string }).uploadOutcome === UPLOAD_NOT_SENT
      && (e as Error).name === 'AbortError' && (e as Error).message === 'exam lock' && e !== reason && (e as Error).cause === reason);
    // A6 S9-L11b: the caller's reason is never marked, so another upload stopped mid-transport by it stays delivery-unknown.
    assert.equal((reason as unknown as { uploadOutcome?: string }).uploadOutcome, undefined, "the caller's reason is left unmarked");
    assert.equal(port.started, 0, 'the transport never started');
    assert.equal(gov.state, 'ready', 'not a resource stop'); assert.deepEqual(gov.status().latches, []);
    // Control: the same wait with no lock delivers once.
    m.s.onRead = () => { m.s.onRead = undefined; };
    assert.deepEqual(await g.uploadPdf({ requestKey: 'k' }, new AbortController().signal), { status: 'uploaded', requestKey: 'k' });
    assert.equal(port.started, 1);
  });

  test('a stage whose caller signal fires during the admission reading never starts fn and holds nothing', async () => {
    const { gov, ready, m, records } = await setup();
    await ready();
    const ac = new AbortController();
    let ran = false;
    m.s.onRead = () => { m.s.onRead = undefined; ac.abort(); };
    await assert.rejects(gov.stage('x', { peakMB: 10, signal: ac.signal }, async () => { ran = true; }));
    assert.equal(ran, false);
    // The slot is free again: the next stage starts.
    assert.equal(await gov.stage('y', { peakMB: 10 }, async () => 2), 2);
    assert.equal(stages(records).filter((r) => r.stage === 'x').length, 0, 'never started: no stage record');
  });

  describe('A5 #15 precision: a caller stop during the transport settles with the transport\'s own answer (bounded, slot held)', () => {
    type Up = { status: string; requestKey: string };
    async function running(o: { stopGraceMs?: number } = {}) {
      const t = await setup(); await t.ready();
      const started = gate<void>(), answer = gate<Up>();
      const port = { started: 0, sawAbort: false, async uploadPdf(_r: { requestKey: string }, s?: AbortSignal) { this.started++; s?.addEventListener('abort', () => { port.sawAbort = true; }); started.resolve(); return answer.p; } };
      const g = governDelivery(port, t.gov, o);
      const ac = new AbortController();
      const reason = new DOMException('exam lock', 'AbortError');
      let settled = false;
      const p = g.uploadPdf({ requestKey: 'k' }, ac.signal); p.then(() => { settled = true; }, () => { settled = true; });
      await started.p;
      ac.abort(reason); await flush();
      return { ...t, port, answer, reason, p, isSettled: () => settled };
    }
    const busy = (e: unknown) => e instanceof ResourceRefusal && e.kind === 'busy';

    test('the transport stops and says not-sent: that marker reaches the caller; no other stage starts meanwhile', async () => {
      const r = await running();
      assert.equal(r.port.sawAbort, true, 'the transport was told to stop');
      await assert.rejects(r.gov.stage('x', { peakMB: 10 }, async () => 1), busy, 'the delivery slot is held while the transport answers');
      r.answer.reject(Object.assign(new Error('stopped before sending'), { uploadOutcome: UPLOAD_NOT_SENT }));
      await assert.rejects(r.p, (e: unknown) => (e as { uploadOutcome?: string }).uploadOutcome === UPLOAD_NOT_SENT && (e as Error).message === 'stopped before sending');
      assert.equal(await r.gov.stage('x', { peakMB: 10 }, async () => 1), 1, 'slot free afterwards');
      assert.equal(r.gov.state, 'ready'); assert.deepEqual(r.gov.status().latches, []);
    });

    test('the transport finishes despite the stop: the caller sees it delivered', async () => {
      const r = await running();
      await r.clock.advance(500);
      r.answer.resolve({ status: 'uploaded', requestKey: 'k' });
      assert.deepEqual(await r.p, { status: 'uploaded', requestKey: 'k' });
      assert.equal(stages(r.records).at(-1)?.outcome, 'done');
    });

    test('the transport never answers: at the bound the stop\'s reason, unmarked (S9-L11b); the slot is then free', async () => {
      const r = await running();
      await r.clock.advance(DELIVERY_STOP_GRACE_MS - 1);
      assert.equal(r.isSettled(), false, 'still waiting inside the bound');
      await assert.rejects(r.gov.stage('x', { peakMB: 10 }, async () => 1), busy);
      await r.clock.advance(1);
      await assert.rejects(r.p, (e: unknown) => e === r.reason);
      assert.equal((r.reason as unknown as { uploadOutcome?: string }).uploadOutcome, undefined);
      assert.equal(await r.gov.stage('x', { peakMB: 10 }, async () => 1), 1);
    });

    test('a resource stop during the wait ends it at once: ResourceStop and a halt, not a wait for the transport', async () => {
      const r = await running();
      r.m.s.avail = 250; // below the 300 MB floor while the transport still runs
      await r.clock.advance(1_000);
      assert.equal(r.isSettled(), true, 'the wait ended on the resource stop, inside the bound');
      await assert.rejects(r.p, (e: unknown) => e instanceof ResourceStop);
      assert.equal(r.gov.state, 'halted');
    });

    test('the bound is opt-in and capped: other stages settle at once on a caller stop; a large grace is capped at MAX_CANCEL_GRACE_MS', async () => {
      const { gov, ready } = await setup(); await ready();
      const ac = new AbortController(), go = gate<void>();
      const p = gov.stage('model', { peakMB: 10, signal: ac.signal }, async () => { go.resolve(); return new Promise<number>(() => {}); });
      await go.p; ac.abort(); await assert.rejects(p);
      const r = await running({ stopGraceMs: 60_000 });
      await r.clock.advance(MAX_CANCEL_GRACE_MS);
      await assert.rejects(r.p, (e: unknown) => e === r.reason);
      // non-finite values (A6 nit): Infinity is capped; NaN means no wait
      const inf = await running({ stopGraceMs: Infinity });
      await inf.clock.advance(MAX_CANCEL_GRACE_MS - 1); assert.equal(inf.isSettled(), false);
      await inf.clock.advance(1); await assert.rejects(inf.p, (e: unknown) => e === inf.reason);
      const nan = await running({ stopGraceMs: Number.NaN });
      assert.equal(nan.isSettled(), true, 'NaN: settled at once with the stop reason');
      await assert.rejects(nan.p, (e: unknown) => e === nan.reason);
    });
  });

  test('U-A7a: the delivery pass does not run while the governor is not ready, so nothing reaches the render or upload', async () => {
    const { gov, ready, m, clock } = await setup();
    let passes = 0;
    const pass = governDeliveryPass({ async deliverPending() { passes++; return ['delivered']; } }, gov);
    const observing = await pass.deliverPending(null);
    assert.deepEqual(observing.reports, []);
    assert.match(observing.skipped ?? '', /^observing/);
    await ready();
    m.s.avail = 400; // above the 300 MB floor, below 300 + 50 + 100 for the pass: no room, no state change
    await clock.advance(1_100);
    const low = await pass.deliverPending(null);
    assert.deepEqual(low.reports, []);
    assert.match(low.skipped ?? '', /^no-room/);
    m.s.avail = 2_000;
    await clock.advance(1_100);
    assert.deepEqual(await pass.deliverPending(null), { reports: ['delivered'], skipped: null });
    assert.equal(passes, 1);
  });
});

function backend(m: ReturnType<typeof mem>) {
  const st = { resident: [] as string[], loads: 0, unloads: 0, failLoad: false, failUnload: false, bodies: [] as unknown[] };
  const api: ModelBackend = {
    async load(model) { st.loads++; st.resident = [model]; m.s.avail -= 700; if (st.failLoad) throw new Error('load failed'); },
    async unload(model) { st.unloads++; if (st.failUnload) throw new Error('unload refused'); if (st.resident.includes(model)) { st.resident = []; m.s.avail += 700; } },
    async chat(_m, body) { st.bodies.push(body); return 'reply'; },
    async resident() { return [...st.resident]; },
  };
  return Object.assign(st, { api });
}

describe('OD-T1-R: no automatic retry of a solver thread start (spawn gate)', () => {
  test('after one failed start every further start is refused; a ready thread that fails later is not a start failure', async () => {
    const handles: InstanceType<typeof EventEmitter>[] = [];
    const gate = spawnGate(() => { const h = new EventEmitter(); handles.push(h); return h; });
    const h1 = gate.spawn() as InstanceType<typeof EventEmitter>;
    h1.emit('message', { t: 'ready' }); h1.emit('error', new Error('later'));
    assert.equal(gate.closed, false, 'a failure after ready is not a start failure');
    const h2 = gate.spawn() as InstanceType<typeof EventEmitter>;
    h2.emit('error', Object.assign(new Error('oom'), { code: 'ERR_WORKER_OUT_OF_MEMORY' }));
    await assert.rejects(gate.failed, (e: unknown) => e instanceof ThreadStartError && e.code === 'ERR_WORKER_OUT_OF_MEMORY');
    assert.equal(gate.closed, true);
    assert.throws(() => gate.spawn(), ThreadStartError); assert.throws(() => gate.spawn(), ThreadStartError);
    assert.equal(gate.starts, 2); assert.equal(gate.refused, 2); assert.equal(handles.length, 2, 'no thread was created after the failure');
    gate.open(); assert.equal(gate.closed, false); gate.spawn(); assert.equal(handles.length, 3);
  });

  test('governed: a failed start fails the stage and latches solver; later solves are refused without a start; clearLatch reopens', async () => {
    const { gov, ready } = await setup();
    await ready();
    let mode: 'fail' | 'ok' = 'fail';
    const gate = spawnGate(() => { const h = new EventEmitter(); queueMicrotask(() => mode === 'fail' ? h.emit('exit', 1) : h.emit('message', { t: 'ready' })); return h; });
    let live = 0;
    const iso = { // a pool shaped like Agent 3's: it would start up to three threads after failed starts
      stats: () => ({ live }), close: async () => { live = 0; },
      solvers: [{ subject: 'm', canHandle: () => true, solve: async () => {
        for (let i = 0; i < 3; i++) { try { gate.spawn(); live++; await flush(); await flush(); if (mode === 'ok') return 'answer'; } catch { /* refused */ } }
        throw new Error('internal');
      } }],
    };
    const [s] = governSolvers(iso, gov, { gate });
    await assert.rejects(s!.solve('q', new AbortController().signal), ThreadStartError);
    for (let i = 0; i < 8; i++) await flush(); // the pool's own retry attempts run after the stage has failed
    assert.equal(gate.starts, 1, 'exactly one real start'); assert.equal(gate.refused, 2, 'the pool\'s two retries were refused');
    assert.equal(gov.latched('solver'), true);
    await assert.rejects(s!.solve('q', new AbortController().signal), (e: unknown) => e instanceof ResourceRefusal && e.kind === 'latched');
    assert.equal(gate.starts, 1);
    mode = 'ok';
    await gov.clearLatch('solver', 'operator');
    assert.equal(await s!.solve('q', new AbortController().signal), 'answer');
    // an ordinary engine failure does NOT latch the solver
    const [s2] = governSolvers({ ...iso, solvers: [{ ...iso.solvers[0]!, solve: async () => { throw new Error('engine'); } }] }, gov, { gate });
    await assert.rejects(s2!.solve('q', new AbortController().signal), /engine/);
    assert.equal(gov.latched('solver'), false);
  });
});
