// Agent 7 runtime: memory monitor (PIR-2), Windows paging parser (PIR-1), sequencer, model lifecycle.
// Synthetic readings and fake backends only.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { judge, parseTypeperf, startMonitor, type Reading } from '../runtime/memoryMonitor.ts';
import { runSequence, type Stage } from '../runtime/sequencer.ts';
import { ModelLifecycle, chatBody, unloadBody, type ModelBackend } from '../runtime/modelLifecycle.ts';

const R = (availableMB: number, pin = 0, kind: 'cumulative' | 'rate' = 'cumulative'): Reading => ({ availableMB, paging: { in: pin, out: 0, kind } });
const rules = { floorMB: 300, pagingUnobservedAck: false, maxPagesPerSecond: 0 };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Resolves when the signal aborts, including when it already has (a failing first reading stops synchronously). */
const aborted = (s: AbortSignal) => new Promise<void>((res) => { if (s.aborted) res(); else s.addEventListener('abort', () => res(), { once: true }); });

describe('memory monitor', () => {
  test('judge: floor, unmeasured paging, cumulative and rate paging', () => {
    assert.equal(judge(R(800), null, rules), null);
    assert.match(judge(R(299), null, rules)!, /floor/);
    assert.match(judge({ availableMB: 800, paging: null }, null, rules)!, /not measured/);
    assert.equal(judge({ availableMB: 800, paging: null }, null, { ...rules, pagingUnobservedAck: true }), null);
    assert.match(judge({ availableMB: 250, paging: null }, null, { ...rules, pagingUnobservedAck: true })!, /floor/, 'the acknowledgement never hides the floor');
    assert.match(judge(R(800, 5), R(800, 3), rules)!, /paging 2 in/);
    assert.match(judge(R(800, 12, 'rate'), null, rules)!, /pages\/s/);
    assert.match(judge({ availableMB: NaN, paging: null }, null, rules)!, /not measurable/);
  });

  test('aborts during a step when available falls below the floor', async () => {
    const seq = [900, 700, 500, 290, 900];
    let i = 0;
    const m = startMonitor({ source: () => R(seq[Math.min(i++, seq.length - 1)]!), intervalMs: 5 });
    await aborted(m.signal);
    assert.match(m.stopped!.reason, /290 MB < 300/);
    assert.equal(m.signal.reason.name, 'ResourceStopError');
    assert.equal(m.minAvailableMB, 290);
  });

  test('one isolated paging sample is tolerated; two in a row stop', async () => {
    let pin = 0, n = 0;
    const m = startMonitor({ source: () => { n++; if (n === 3 || n >= 6) pin += 4; return R(900, pin); }, intervalMs: 5 });
    await aborted(m.signal);
    assert.ok(n >= 7, `stopped after ${n} samples`);
    m.close();
  });

  test('a failing reading source stops the step (fail closed)', async () => {
    const m = startMonitor({ source: () => { throw new Error('counter unavailable'); }, intervalMs: 5 });
    await aborted(m.signal);
    assert.match(m.stopped!.reason, /not measurable/);
  });

  test('typeperf parser: one sample only, both counters, sane values', () => {
    const ok = '\r\n"(PDH-CSV 4.0)","\\\\PC\\Memory\\Available MBytes","\\\\PC\\Memory\\Pages Input/sec"\r\n"12/15/2026 10:00:00.000","812","0.000000"\r\n\r\nExiting, please wait...\r\n';
    assert.deepEqual(parseTypeperf(ok), { availableMB: 812, paging: { in: 0, out: 0, kind: 'rate' } });
    assert.equal(parseTypeperf(ok.replace('"812"', '"-1"')), null);
    assert.equal(parseTypeperf(ok.replace('Pages Input/sec', 'Pages/sec')), null);
    assert.equal(parseTypeperf('"a","b"\n'), null);
    assert.equal(parseTypeperf(ok + '"12/15/2026 10:00:01.000","800","0"\r\n'), null);
  });
});

describe('sequencer', () => {
  const admitted = { ok: true, reason: 'stable', pagingUnobservedAck: false };
  const mk = (name: string, peak: number, body: (ctx: string[], s: AbortSignal) => Promise<string[]>, extra: Partial<Stage<string[]>> = {}): Stage<string[]> => ({ name, declaredPeakMB: peak, run: body, ...extra });

  test('runs stages in order, one at a time, cleanup always', async () => {
    const log: string[] = []; let active = 0, maxActive = 0;
    const body = (n: string) => async (ctx: string[]) => { active++; maxActive = Math.max(maxActive, active); await sleep(5); active--; return [...ctx, n]; };
    const r = await runSequence([mk('extract', 100, body('extract'), { cleanup: async () => { log.push('c1'); } }), mk('recognize', 190, body('recognize'), { cleanup: async () => { log.push('c2'); } }), mk('pdf', 50, body('pdf'))], [], { source: () => R(1_000), admitted, monitorIntervalMs: 2 });
    assert.equal(r.ok, true); assert.deepEqual(r.ctx, ['extract', 'recognize', 'pdf']); assert.equal(maxActive, 1); assert.deepEqual(log, ['c1', 'c2']); assert.equal(r.retries, 0);
  });

  test('not admitted: nothing starts', async () => {
    let ran = false;
    const r = await runSequence([mk('a', 0, async (c) => { ran = true; return c; })], [], { source: () => R(1_000), admitted: { ok: false, reason: 'paging not measured', pagingUnobservedAck: false } });
    assert.equal(ran, false); assert.equal(r.stages[0]!.outcome, 'not-started');
  });

  test('no room: refused and the run stops; optional stage is skipped instead; no retry', async () => {
    let calls = 0;
    const llm = mk('local-ai', 900, async (c) => { calls++; return [...c, 'ai']; }, { skipWhenNoRoom: true });
    const pdf = mk('pdf', 50, async (c) => [...c, 'pdf']);
    const r = await runSequence([llm, pdf], [], { source: () => R(800), admitted, monitorIntervalMs: 2 });
    assert.equal(r.ok, true); assert.equal(r.stages[0]!.outcome, 'skipped-no-room'); assert.deepEqual(r.ctx, ['pdf']); assert.equal(calls, 0);
    const r2 = await runSequence([mk('local-ai', 900, async (c) => c), pdf], [], { source: () => R(800), admitted, monitorIntervalMs: 2 });
    assert.equal(r2.ok, false); assert.equal(r2.stages[0]!.outcome, 'refused-no-room'); assert.equal(r2.stages[1]!.outcome, 'not-started');
  });

  test('resource stop during a stage: the stage is aborted even if it ignores its signal; cleanup runs; later stages do not start', async () => {
    let avail = 900, cleaned = false;
    const hog = mk('recognize', 190, async (c) => { avail = 250; await sleep(10_000); return c; }, { cleanup: async () => { cleaned = true; avail = 900; } });
    const t = performance.now();
    const r = await runSequence([hog, mk('pdf', 50, async (c) => c)], [], { source: () => R(avail), admitted, monitorIntervalMs: 5 });
    assert.ok(performance.now() - t < 1_000);
    assert.equal(r.stages[0]!.outcome, 'resource-stop'); assert.match(r.stages[0]!.detail!, /250 MB < 300/);
    assert.equal(cleaned, true); assert.equal(r.stages[1]!.outcome, 'not-started'); assert.equal(r.retries, 0);
  });

  test('caller cancellation and stage failure are reported, cleanup runs', async () => {
    const ac = new AbortController(); setTimeout(() => ac.abort(), 20);
    let cleaned = 0;
    const r = await runSequence([mk('s', 10, async (c, s) => { await new Promise((_, rej) => s.addEventListener('abort', () => rej(s.reason))); return c; }, { cleanup: async () => { cleaned++; } })], [], { source: () => R(900), admitted, signal: ac.signal, monitorIntervalMs: 5 });
    assert.equal(r.stages[0]!.outcome, 'cancelled');
    const f = await runSequence([mk('s', 10, async () => { throw new RangeError('x'); }, { cleanup: async () => { cleaned++; } })], [], { source: () => R(900), admitted, monitorIntervalMs: 5 });
    assert.equal(f.stages[0]!.outcome, 'failed'); assert.equal(cleaned, 2);
  });
});

describe('model lifecycle', () => {
  /** A fake Ollama: loading takes host memory; unloading returns it; residency observable or not. */
  function fake(o: { observable?: boolean; ignoreAbort?: boolean; unloadFails?: boolean } = {}) {
    const st = { avail: 1_200, resident: new Set<string>(), loads: 0, unloads: 0, bodies: [] as unknown[] };
    const cost: Record<string, number> = { 'qwen2.5:1.5b': 700, 'vlm-2b': 800 };
    const backend: ModelBackend = {
      async load(m) { await sleep(2); if (!st.resident.has(m)) { st.resident.add(m); st.avail -= cost[m]!; st.loads++; } },
      async unload(m) { st.bodies.push(unloadBody(m)); if (o.unloadFails) throw new Error('refused'); if (st.resident.delete(m)) { st.avail += cost[m]!; st.unloads++; } },
      async chat(_m, body, signal) {
        st.bodies.push(body);
        await new Promise<void>((res, rej) => { const t = setTimeout(res, 30); if (!o.ignoreAbort) signal.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error('aborted'), { name: 'AbortError' })); }, { once: true }); });
        return 'answer';
      },
      async resident() { return o.observable === false ? null : [...st.resident]; },
    };
    return { st, backend, source: () => R(st.avail) };
  }
  const qwen = { name: 'qwen2.5:1.5b', declaredHostPeakMB: 800, numCtx: 4096 };
  const vlm = { name: 'vlm-2b', declaredHostPeakMB: 800 };

  test('request bodies: keep_alive 0 by default, num_ctx set; unload body', () => {
    const b = chatBody('qwen2.5:1.5b', [{ role: 'user', content: 'x' }], { numCtx: 4096 });
    assert.equal(b.keep_alive, 0); assert.equal(b.options.num_ctx, 4096); assert.equal(b.stream, false);
    assert.deepEqual(unloadBody('m'), { model: 'm', keep_alive: 0, stream: false });
  });

  test('ask: admit, load, answer, unload; memory returns', async () => {
    const f = fake(); const lc = new ModelLifecycle({ backend: f.backend, source: f.source, pollMs: 2 });
    const r = await lc.ask(qwen, [{ role: 'user', content: 'q' }]);
    assert.equal(r.outcome, 'answered'); assert.equal(r.availableAfterLoadMB, 500); assert.equal(r.availableAfterUnloadMB, 1_200);
    assert.equal(lc.current, null); assert.equal(f.st.resident.size, 0);
  });

  test('switching models unloads the first before loading the second; never two resident', async () => {
    const f = fake(); const lc = new ModelLifecycle({ backend: f.backend, source: f.source, pollMs: 2 });
    await lc.ask(vlm, [{ role: 'user', content: 'read' }], { keepResident: true });
    assert.deepEqual([...f.st.resident], ['vlm-2b']);
    const r = await lc.ask(qwen, [{ role: 'user', content: 'explain' }]);
    assert.equal(r.switchedFrom, 'vlm-2b'); assert.equal(r.outcome, 'answered'); assert.equal(f.st.resident.size, 0);
  });

  test('refused when floor + declared peak does not fit; nothing loaded; no retry', async () => {
    const f = fake(); f.st.avail = 1_000;
    const lc = new ModelLifecycle({ backend: f.backend, source: f.source, pollMs: 2 });
    const r = await lc.ask(qwen, [{ role: 'user', content: 'q' }]);
    assert.equal(r.outcome, 'refused-no-room'); assert.equal(f.st.loads, 0);
  });

  test('cancellation aborts the request AND unloads', async () => {
    const f = fake(); const lc = new ModelLifecycle({ backend: f.backend, source: f.source, pollMs: 2 });
    const ac = new AbortController(); setTimeout(() => ac.abort(), 10);
    const r = await lc.ask(qwen, [{ role: 'user', content: 'q' }], { signal: ac.signal, keepResident: true });
    assert.equal(r.outcome, 'cancelled'); assert.equal(f.st.resident.size, 0); assert.equal(f.st.avail, 1_200);
  });

  test('residency not observable: unload acknowledged and memory back => released; unload refused => not confirmed', async () => {
    const f = fake({ observable: false }); const lc = new ModelLifecycle({ backend: f.backend, source: f.source, pollMs: 2, releaseTimeoutMs: 200 });
    assert.equal((await lc.ask(qwen, [{ role: 'user', content: 'q' }])).outcome, 'answered');
    const g = fake({ observable: false, unloadFails: true }); const lc2 = new ModelLifecycle({ backend: g.backend, source: g.source, pollMs: 2, releaseTimeoutMs: 100 });
    const r = await lc2.ask(qwen, [{ role: 'user', content: 'q' }]);
    assert.equal(r.outcome, 'release-not-confirmed');
  });
});
