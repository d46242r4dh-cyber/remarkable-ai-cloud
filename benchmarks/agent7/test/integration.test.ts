// Agent 7 production runtime integration over a COMBINED tree (all agents' heads merged locally, never pushed):
// the real modules wired as in Agent 5's reference composition root, with the governed ports (ports.ts).
//   AGENT7_TREE=<combined tree> node --test benchmarks/agent7/test/integration.test.ts
// Skipped without AGENT7_TREE. Simulated: tablet, store, ink reader (truth engine), model backend, memory readings.
import { SOLVER_RESOURCE_LIMITS } from '../runtime/ports.ts';
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { composeGovernedBridge, loadTree, steppedClock, simulatedLaptop } from '../runtime/governedBridge.ts';
import { createGovernor } from '../runtime/governor.ts';
import { governSolvers, spawnGate, ThreadStartError } from '../runtime/ports.ts';
import { memoryJournal, ResourceRefusal } from '../runtime/governor.ts';

const TREE = process.env.AGENT7_TREE;
const skip = TREE === undefined ? 'needs AGENT7_TREE=<combined tree>' : undefined;
type M = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const Q = [{ text: '3x - 5 = 7', kind: 'math' as const }, { text: 'ANSWER', kind: 'text' as const }];
const REVEAL = /x\s*=\s*4\b/;
const stagesOf = (b: M) => b.records.filter((r: M) => r.t === 'stage').map((r: M) => `${r.stage}:${r.outcome}${r.refusal ? '/' + r.refusal : ''}`);
const statuses = (xs: M[]) => xs.map((x) => x.status);
const open: M[] = []; // closed after every test, so a failed assertion cannot leave the sampling timer or threads alive
async function compose(o: M = {}) { const b = await composeGovernedBridge({ tree: TREE!, scale: 10, ...o }); open.push(b); return b; }
async function bridge(o: M = {}, before?: (b: M) => void) { const b = await compose(o); before?.(b); await b.start(); return b; }
async function closeAll() { while (open.length > 0) await open.pop()!.close(); }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** #17: wait for an observable condition, not for elapsed time. The bound only ends a broken run. */
async function until(cond: () => boolean, what: string, boundMs = 30_000) {
  const end = performance.now() + boundMs;
  while (!cond()) { if (performance.now() > end) throw new Error(`timed out waiting for ${what}`); await sleep(5); }
}
/** Wait until the governor has taken n more readings of the simulated laptop. */
const readings = (b: M, n: number) => { const from = b.laptop.s.readings as number; return until(() => b.laptop.s.readings >= from + n, `${n} readings`); };

describe('D: optional explanation and the deterministic fallback (real modules)', { skip }, () => {
  afterEach(closeAll);
  test('D-1 room for the model: engine-verified answer plus explanation; the model is unloaded (keep_alive 0) and the threads closed', async () => {
    const b = await bridge({ availableMB: 1_400 });
    b.write(0, Q);
    const { result, reports } = await b.poll();
    assert.deepEqual(statuses(result.outcomes), ['composed']);
    assert.equal(result.responses[0].provenance.verified, true);
    assert.match(b.text(result.responses[0]), REVEAL);
    assert.match(b.text(result.responses[0]), /divide by 3/);
    assert.deepEqual(statuses(reports), ['delivered']);
    assert.equal(b.laptop.s.bodies[0].keep_alive, 0);
    assert.deepEqual(b.laptop.s.resident, []); assert.equal(b.isolated.stats().live, 0); assert.equal(b.gov.state, 'ready');
    assert.deepEqual(stagesOf(b).slice(-5), ['recognition:done', 'reasoning:done', 'model:done', 'render:done', 'delivery:done'], 'sequential stages in order');
    await b.close();
  });

  test('D-2 no room for the model: the model never loads; Agent 2 returns the engine-only, still verified document', async () => {
    const b = await bridge({ availableMB: 1_000 });
    b.write(0, Q);
    const { result, reports } = await b.poll();
    assert.deepEqual(statuses(result.outcomes), ['composed']);
    const t = b.text(result.responses[0]);
    assert.match(t, REVEAL); assert.doesNotMatch(t, /divide by 3/);
    assert.ok(result.responses[0].warnings.some((w: string) => /only the engine result is shown/.test(w)), 'Agent 2 engine-only notice');
    assert.equal(result.responses[0].provenance.verified, true);
    assert.equal(b.laptop.s.loads, 0); assert.equal(b.gov.latched('model'), false); assert.equal(b.gov.state, 'ready');
    assert.deepEqual(statuses(reports), ['delivered']);
    assert.ok(stagesOf(b).includes('model:refused/no-room'));
    await b.close();
  });

  for (const avail of [1_400, 1_000]) {
    test(`D-3 hint mode (${avail === 1_000 ? 'no room: fallback' : 'room'}): the protected result is never revealed`, async () => {
      const b = await bridge({ availableMB: avail, mode: 'hint' });
      b.write(0, Q);
      const { result, reports } = await b.poll();
      assert.deepEqual(statuses(result.outcomes), ['composed']);
      assert.doesNotMatch(b.text(result.responses[0]), REVEAL, 'hint mode revealed the result');
      assert.deepEqual(statuses(reports), ['delivered']);
      assert.doesNotMatch(new TextDecoder('latin1').decode(b.device.uploads[0].pdf), /x\s*=\s*4\b/);
      await b.close();
    });
  }

  test('D-4 exam preparation without room: Agent 4 paper, no model call, no answers', async () => {
    const b = await bridge({ availableMB: 1_000, mode: 'exam-preparation', study: true });
    b.write(0, [{ text: 'evolution', kind: 'text' }, { text: 'ANSWER', kind: 'text' }]);
    const { result, reports } = await b.poll();
    assert.deepEqual(statuses(result.outcomes), ['composed']);
    assert.match(b.text(result.responses[0]), /Question 1\b/);
    assert.equal(b.laptop.s.chats, 0);
    assert.deepEqual(statuses(reports), ['delivered']);
    await b.close();
  });

  test('D-5 PC lock and exam lock: nothing is recognized, reasoned, explained or delivered', async () => {
    for (const how of ['pc', 'exam'] as const) {
      const b = await bridge({ availableMB: 1_400 });
      if (how === 'pc') await b.lock.pcLock(); else await b.lock.pcExamLock(new Date(Date.now() + 3_600_000));
      const before = stagesOf(b).length;
      b.write(0, Q);
      const { result, reports } = await b.poll();
      assert.equal(result.status, 'locked', how);
      assert.deepEqual(result.outcomes, []); assert.deepEqual(reports, []);
      assert.deepEqual(stagesOf(b).slice(before), [], `${how}: no stage ran while locked`);
      assert.equal(b.laptop.s.chats, 0);
      await b.close();
    }
  });

  test('D-6 recognition uncertainty: an uncertain question gets the approved clarification, never a guessed or explained answer', async () => {
    const b = await bridge({ availableMB: 1_400 });
    b.write(0, Q, 0.4);
    const { result } = await b.poll();
    const s = statuses(result.outcomes);
    assert.ok(s.length === 0 || s.every((x: string) => x === 'unreadable' || x === 'clarification'), JSON.stringify(s));
    assert.equal(b.laptop.s.chats, 0);
    for (const r of result.responses) assert.doesNotMatch(b.text(r), REVEAL);
    await b.close();
  });

  test('D-7 D5: a LOCK AI written with the question wins; no answer, no model', async () => {
    const b = await bridge({ availableMB: 1_400 });
    b.write(0, [{ text: '3x - 5 = 7', kind: 'math' }, { text: 'LOCK AI', kind: 'text' }, { text: 'ANSWER', kind: 'text' }]);
    const { result, reports } = await b.poll();
    assert.ok(!statuses(result.outcomes).includes('composed'), JSON.stringify(statuses(result.outcomes)));
    assert.deepEqual(statuses(reports), []);
    assert.equal(b.laptop.s.chats, 0);
    assert.equal((await b.lock.read()).locked, true);
    await b.close();
  });
});

describe('solver limits: one source', { skip }, () => {
  afterEach(closeAll);
  test("Agent 3's SOLVER_THREAD_LIMITS, where the tree has it, equals SOLVER_RESOURCE_LIMITS and is what the harness spawns with", async () => {
    const b = await bridge({ availableMB: 1_400 });
    if (b.T.isolation.SOLVER_THREAD_LIMITS !== undefined) assert.deepEqual({ ...b.T.isolation.SOLVER_THREAD_LIMITS }, { ...SOLVER_RESOURCE_LIMITS });
    assert.deepEqual({ ...b.solverLimits }, { ...SOLVER_RESOURCE_LIMITS });
    await b.close();
  });
});

// T-G1 (#9): Agent 2's side is at 7153a1f. Trees without it keep this as a failing TODO (the answer is deleted).
const tg1Fixed = TREE !== undefined && existsSync(join(TREE, 'docs/agent2/TG1-R9E01-REMEDIATION.md'));
describe('T-G1: memory falls inside one admitted delivery pass', { skip }, () => {
  afterEach(closeAll);
  test('upload refused on a fresh reading, then the next render refused on it: both answers kept, each delivered exactly once later', { todo: tg1Fixed ? false : 'needs Agent 2 7153a1f (T-G1)' }, async () => {
    // Agent 5's sequence: the pass is admitted (1,400 MB); the first render drops memory to 360 MB; the upload
    // samples afresh and is refused (not-sent); the second render is refused on that reading.
    let renders = 0;
    const b: M = await bridge({ availableMB: 1_400, onRender: () => { if (++renders === 1) b.laptop.s.availableMB = 360; } },
      (x) => x.write(1, [{ text: 'notes', kind: 'text' }]));
    b.write(0, Q);
    b.write(1, [{ text: 'notes', kind: 'text' }, { text: '2x + 1 = 9', kind: 'math' }, { text: 'ANSWER', kind: 'text' }], 0.97, 28);
    const first = await b.poll();
    assert.deepEqual(statuses(first.result.outcomes), ['composed', 'composed']);
    const keys = first.result.responses.map((r: M) => r.requestKey);
    assert.equal(renders, 1, 'the second render was refused before it ran');
    assert.equal(b.device.uploads.length, 0);
    assert.ok(stagesOf(b).includes('delivery:refused/no-room'), stagesOf(b).join(' '));
    assert.ok(stagesOf(b).includes('render:refused/no-room'), stagesOf(b).join(' '));
    assert.deepEqual(statuses(first.reports), ['retry-later', 'retry-later'], JSON.stringify(first.reports));
    for (const k of keys) assert.notEqual(await b.responses.load(k), null, 'kept: ' + k);
    assert.equal(b.gov.state, 'ready', 'a refusal is not a stop: no halt');
    b.laptop.s.availableMB = 1_400;
    await readings(b, 2);
    const later = await b.poll();
    assert.deepEqual(statuses(later.reports), ['delivered', 'delivered']);
    assert.equal(b.device.uploads.length, 2);
    const again = await b.poll();
    assert.equal(b.device.uploads.length, 2, 'no duplicate upload');
    assert.deepEqual(statuses(again.reports).filter((x: string) => x === 'delivered'), []);
    await b.close();
  });

  test('memory falls during an admitted upload: the next render in the same pass is refused, its answer kept and delivered exactly once later', { todo: tg1Fixed ? false : 'needs Agent 2 7153a1f (T-G1)' }, async () => {
    // Memory falls while answer 1 is being sent (360 MB: above the 300 MB floor, no stop; below render admission,
    // 450 MB); the governor's next readings see it; answer 2's render is refused on them.
    let uploads = 0;
    const b: M = await bridge({ availableMB: 1_400, onUpload: async () => { if (++uploads === 1) { b.laptop.s.availableMB = 360; await readings(b, 2); } } },
      (x) => x.write(1, [{ text: 'notes', kind: 'text' }]));
    b.write(0, Q);
    b.write(1, [{ text: 'notes', kind: 'text' }, { text: '2x + 1 = 9', kind: 'math' }, { text: 'ANSWER', kind: 'text' }], 0.97, 28);
    const first = await b.poll();
    assert.deepEqual(statuses(first.result.outcomes), ['composed', 'composed']);
    const keys = first.result.responses.map((r: M) => r.requestKey);
    assert.equal(b.device.uploads.length, 1, 'answer 1 sent');
    assert.ok(stagesOf(b).some((x: string) => x === 'render:refused/no-room'), stagesOf(b).join(' '));
    assert.deepEqual(statuses(first.reports), ['delivered', 'retry-later'], JSON.stringify(first.reports));
    assert.notEqual(await b.responses.load(keys[1]), null, 'answer 2 kept');
    assert.equal(b.gov.state, 'ready', 'a refusal is not a stop: no halt');
    // Memory returns: one later pass delivers both, once each.
    b.laptop.s.availableMB = 1_400;
    await readings(b, 2);
    const later = await b.poll();
    assert.deepEqual(statuses(later.reports), ['delivered']);
    assert.equal(b.device.uploads.length, 2);
    const again = await b.poll();
    assert.deepEqual(statuses(again.reports).filter((x: string) => x === 'delivered'), []);
    assert.equal(b.device.uploads.length, 2, 'no duplicate upload');
    await b.close();
  });
});

describe('C: resource failures through the real modules', { skip }, () => {
  afterEach(closeAll);
  test('C-1 memory falls below 300 MB during the model stage: stopped and unloaded; Agent 2 keeps the engine result; nothing later starts; halted', async () => {
    const b = await bridge({ availableMB: 1_400 });
    // #17: no elapsed-time trigger. The drop happens on model entry (the first chat), and the chat then runs until it
    // is stopped; the 60 s bound only ends a broken run, it is not a timing assumption.
    b.laptop.s.chatDelayMs = 60_000;
    b.laptop.s.onChat = () => { b.laptop.s.availableMB = 1_150; }; // with the model resident: 1,150 - 900 = 250 MB
    b.write(0, Q);
    const { result, reports, skipped } = await b.poll();
    assert.equal(b.laptop.s.chats, 1, 'the model stage was entered');
    assert.ok(!stagesOf(b).some((s: string) => s.startsWith('model:refused')), 'admitted, then stopped mid-stage: ' + stagesOf(b).join(' '));
    assert.deepEqual(statuses(result.outcomes), ['composed']);
    assert.ok(result.responses[0].warnings.some((w: string) => /only the engine result is shown/.test(w)));
    assert.ok(stagesOf(b).some((s: string) => s.startsWith('model:resource-stop')), stagesOf(b).join(' '));
    assert.deepEqual(b.laptop.s.resident, [], 'the model was unloaded by the stage cleanup');
    assert.equal(b.gov.state, 'halted');
    // No delivery pass while halted: nothing is rendered, sent or deleted (Agent 5 U-A7a: assert the real outcome).
    assert.deepEqual(statuses(reports), []);
    assert.match(skipped ?? '', /^halted/);
    assert.equal(b.device.uploads.length, 0);
    const key = result.responses[0].requestKey;
    assert.notEqual(await b.responses.load(key), null, 'the composed answer is still stored');
    // No automatic retry: the next question is not even read.
    b.laptop.s.availableMB = 1_400;
    b.write(1, Q);
    const again = await b.poll();
    assert.deepEqual(statuses(again.result.outcomes), []);
    assert.equal(b.device.uploads.length, 0);
    assert.ok(stagesOf(b).at(-1)!.endsWith('/halted'));
    // Only an explicit resume lets the stored answer go out, exactly once.
    await b.gov.resume('operator checked memory');
    await b.untilReady();
    const later = await b.poll();
    assert.ok(statuses(later.reports).includes('delivered'), JSON.stringify(statuses(later.reports)));
    assert.equal(b.device.uploads.length, 1, 'delivered exactly once');
    await b.close();
  });

  test('C-2 unavailable memory readings: no stage starts until 30 s of valid readings', async () => {
    const b = await bridge({ availableMB: 1_400 });
    b.laptop.s.readingFails = true;
    await readings(b, 2); // the governor has seen failing readings (#17: not 150 ms)
    b.write(0, Q);
    const { result } = await b.poll();
    assert.deepEqual(statuses(result.outcomes), []);
    assert.ok(stagesOf(b).at(-1)!.endsWith('/observing'));
    b.laptop.s.readingFails = false;
    await b.untilReady();
    const again = await b.poll();
    assert.deepEqual(statuses(again.result.outcomes), ['composed']);
    await b.close();
  });

  test('C-3 sustained paging during a stage halts the governor', async () => {
    const b = await bridge({ availableMB: 1_400 });
    b.laptop.s.chatDelayMs = 60_000;
    b.write(0, Q);
    // #17: paging begins on model entry (the first chat) and grows on every governor reading from then on: no
    // elapsed-time trigger. Paging seen between stages is not a stop: it makes the window unstable, so the next
    // stage is refused ('observing'), which C-3b checks.
    b.laptop.s.onChat = () => { b.laptop.s.pagesPerReading = 10; };
    await b.poll();
    b.laptop.s.pagesPerReading = 0;
    assert.equal(b.laptop.s.chats, 1, 'the model stage was entered');
    assert.ok(stagesOf(b).some((s: string) => s.startsWith('model:resource-stop')), stagesOf(b).join(' '));
    assert.ok(stagesOf(b).some((s: string) => s.endsWith('resource-stop')), stagesOf(b).join(' '));
    assert.equal(b.gov.state, 'halted');
    assert.match(b.gov.status().halted ?? '', /sustained paging/);
    await b.close();
  });

  test('C-3b paging between stages: the next stage is refused until 30 s without paging; nothing is stopped mid-stage', async () => {
    const b = await bridge({ availableMB: 1_400 });
    b.laptop.s.pagesPerReading = 10; // paging on every reading, before any stage (#17: not 400 ms of a timer)
    await readings(b, 3);
    b.write(0, Q);
    const { result } = await b.poll();
    b.laptop.s.pagesPerReading = 0;
    assert.deepEqual(statuses(result.outcomes), []);
    assert.ok(stagesOf(b).at(-1)!.endsWith('/observing'), stagesOf(b).join(' '));
    assert.notEqual(b.gov.state, 'halted');
    await b.untilReady();
    const again = await b.poll();
    assert.deepEqual(statuses(again.result.outcomes), ['composed']);
  });

  test('C-4 recognition process failure: the page fails, the process is closed, the recognizer latches', async () => {
    const b = await bridge({ availableMB: 1_400 });
    b.proc.fail = true;
    b.write(0, Q);
    const { result } = await b.poll();
    assert.deepEqual(statuses(result.outcomes), []);
    assert.ok(result.recognitionFailures.length > 0);
    assert.equal(b.proc.alive, false);
    assert.equal(b.gov.latched('recognizer'), true);
    b.proc.fail = false;
    const again = await b.poll();
    assert.deepEqual(statuses(again.result.outcomes), [], 'no automatic retry while latched');
    await b.gov.clearLatch('recognizer', 'operator');
    const third = await b.poll();
    assert.deepEqual(statuses(third.result.outcomes), ['composed']);
    await b.close();
  });

  test('C-5 model load failure: engine-only answer; the half-loaded model is unloaded; the model latches for later questions', async () => {
    // Page 1 exists (empty of commands) at baseline; a page first seen with a command on it is baselined late.
    const b = await bridge({ availableMB: 1_400 }, (x) => x.write(1, [{ text: 'notes', kind: 'text' }]));
    b.laptop.s.failLoad = true;
    b.write(0, Q);
    const first = await b.poll();
    assert.ok(first.result.responses[0].warnings.some((w: string) => /only the engine result is shown/.test(w)));
    assert.deepEqual(b.laptop.s.resident, []);
    assert.equal(b.gov.latched('model'), true);
    b.laptop.s.failLoad = false;
    b.write(1, [{ text: 'notes', kind: 'text' }, { text: '2x + 1 = 9', kind: 'math' }, { text: 'ANSWER', kind: 'text' }], 0.97, 28); // another size: a distinct command
    const second = await b.poll();
    assert.deepEqual(statuses(second.result.outcomes), ['composed']);
    assert.equal(b.laptop.s.loads, 1, 'no automatic retry of the model');
    assert.ok(stagesOf(b).includes('model:refused/latched'));
    await b.close();
  });

  test('C-6 model unload failure: the answer is kept but nothing renders until recover() confirms the release', async () => {
    const b = await bridge({ availableMB: 1_400 });
    b.laptop.s.failUnload = true;
    b.write(0, Q);
    const { result, reports, skipped } = await b.poll();
    assert.deepEqual(statuses(result.outcomes), ['composed']);
    assert.equal(b.gov.state, 'unreleased');
    // Agent 5 U-A7a: C-6 used to pass on an empty list. The real outcome is asserted now.
    assert.deepEqual(statuses(reports), [], 'no delivery pass while a release is unconfirmed');
    assert.match(skipped ?? '', /^unreleased/);
    assert.equal(b.device.uploads.length, 0);
    const key = result.responses[0].requestKey;
    assert.notEqual(await b.responses.load(key), null, 'the composed answer is kept');
    b.laptop.s.failUnload = false;
    assert.deepEqual(await b.gov.recover(), { released: 1, remaining: 0 });
    await b.untilReady();
    const later = await b.poll();
    assert.deepEqual(statuses(later.reports), ['delivered']);
    assert.equal(b.device.uploads.length, 1);
    await b.close();
  });

  test('C-8 user cancellation during the model stage: abandoned, unloaded, no halt, no latch', async () => {
    const b = await bridge({ availableMB: 1_400 });
    b.laptop.s.chatDelayMs = 60_000;
    b.write(0, Q);
    const ac = new AbortController();
    b.laptop.s.onChat = () => ac.abort(new DOMException('student cancelled', 'AbortError')); // #17: on model entry, not after 300 ms
    const { result } = await b.poll(ac.signal);
    assert.equal(b.laptop.s.chats, 1, 'cancelled inside the model stage');
    assert.ok(statuses(result.outcomes).every((s: string) => s === 'abandoned'), JSON.stringify(result.outcomes));
    assert.deepEqual(b.laptop.s.resident, []); assert.equal(b.gov.state, 'ready'); assert.equal(b.gov.latched('model'), false);
    assert.equal(b.device.uploads.length, 0);
    await b.close();
  });

  test('C-9 restart after an unreleased model: the new process refuses until the model is confirmed unloaded', async () => {
    const journal = memoryJournal();
    const laptop = simulatedLaptop({ availableMB: 1_400 });
    const a = await bridge({ journal, laptop });
    laptop.s.failUnload = true;
    a.write(0, Q);
    await a.poll();
    assert.equal(a.gov.state, 'unreleased');
    await a.close(); // the process ends; the model is still resident in the (simulated) model server
    laptop.s.failUnload = false;
    const b = await compose({ journal, laptop, store: a.store, device: a.device });
    await b.gov.start();
    await readings(b, 35); // more than a full 30 s window of good readings (#17: not 3.5 s): still refused
    assert.equal(b.gov.state, 'unreleased');
    await assert.rejects(b.untilReady(200));
    assert.deepEqual(await b.gov.recover(), { released: 1, remaining: 0 });
    assert.deepEqual(laptop.s.resident, []);
    await b.untilReady();
    await b.close();
    void ResourceRefusal;
  });
});

describe('OD-T1-R: Agent 3 thread starts are not retried (real pool, spawn gate)', { skip }, () => {
  test('without the gate the pool starts 3 threads after failed starts; with it, exactly 1, then latched until cleared', async () => {
    const T = await loadTree(TREE!);
    const Qf = await import(pathToFileURL(join(TREE!, 'tests/fixtures/subjects/requests.ts')).href);
    const ask = (line: string) => Qf.request([line], { subject: 'mathematics', mode: 'adaptive', hintsFirst: false });
    let bad = true, spawned = 0;
    const spawn = () => { spawned++; return bad ? new Worker('process.exit(1)', { eval: true }) : new Worker(T.solverThread as URL, { resourceLimits: { maxOldGenerationSizeMb: 256 } }); };
    // 1. Agent 3 as shipped: a failed start is followed by more starts (START_ATTEMPTS = 3).
    const raw = T.isolation.createIsolatedSolvers({ spawn, idleMs: 0 });
    await raw.solvers.find((x: M) => x.subject === 'mathematics').solve(ask('$3x - 5 = 7'), new AbortController().signal).then(() => 'ok', () => 'rejected');
    await raw.close();
    const ungated = spawned;
    assert.equal(ungated, 3, `Agent 3's pool started ${ungated} threads`);
    // 2. Governed with the gate: one start, the stage fails, 'solver' latches; nothing restarts by itself.
    spawned = 0;
    const laptop = simulatedLaptop({ availableMB: 1_400 });
    const gov = createGovernor({ source: laptop.sample, clock: steppedClock(100), releaseTimeoutMs: 10_000 });
    await gov.start();
    try {
      await until(() => gov.state === 'ready', 'governor ready');
      const gate = spawnGate(spawn);
      const iso = T.isolation.createIsolatedSolvers({ spawn: gate.spawn, idleMs: 0 });
      const solver = governSolvers(iso, gov, { gate }).find((x) => (x as M).subject === 'mathematics')!;
      await assert.rejects(solver.solve(ask('$3x - 5 = 7') as never, new AbortController().signal), ThreadStartError);
      await until(() => iso.stats().live === 0, 'the failed thread to end'); // #17: not 50 ms
      assert.equal(spawned, 1, 'exactly one real start'); assert.equal(gov.latched('solver'), true); assert.equal(iso.stats().live, 0);
      await assert.rejects(solver.solve(ask('$3x - 5 = 7') as never, new AbortController().signal), (e: unknown) => (e as M).kind === 'latched');
      assert.equal(spawned, 1, 'no start while latched');
      bad = false;
      await gov.clearLatch('solver', 'operator after checking memory');
      const r = await solver.solve(ask('$3x - 5 = 7') as never, new AbortController().signal) as M;
      assert.equal(r.verified, true); assert.equal(iso.stats().live, 0);
      await iso.close();
    } finally { gov.stop(); }
  });
});
