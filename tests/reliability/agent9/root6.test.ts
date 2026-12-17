// R9.6 G: reliability tests through the TEST-ONLY root-ward driver (rootDriver.ts). The driver sequences
// the real components in the order Agent 2's integration guide prescribes for the composition root, with
// Agent 1's real backoff (nextPoll). No production root exists on any branch at the cutoff; this is not one.
// REAL: A2 activation/lock/flow/delivery, A1 nextPoll. MOCK: device (pollChanges/exportPages), synthetic
// recognizer, scripted model, upload port, in-memory store. UNTESTED-PHYSICAL: real polling, USB/Wi-Fi
// outages, timing. E2E-1..5 (e2e.test.ts) are unchanged.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { live, load, needs } from './support.ts';
import { scriptedLlm, scriptedUploadPort } from './faults.ts';
import { A2_MODULES, JSON_REPLY, Q, harness } from './harness.ts';
import { rootDriver } from './rootDriver.ts';

const CD_PATH = 'src/pipeline/changeDetection.ts';
const NEEDS = [...A2_MODULES, CD_PATH, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const CD = needs(...NEEDS).skip === undefined ? await load<any>(CD_PATH) : null;

async function rig(llmScript: any[] = [JSON_REPLY], driver: { carryOver?: boolean } = {}) {
  const port = scriptedUploadPort(['ok']);
  const llm = scriptedLlm(llmScript);
  const h = await harness({ port, llm });
  return { h, port, llm, d: rootDriver(h, CD, driver) };
}
const MIN = 15_000;

describe('R9.6 G: production-order driver (startup, polling, backoff, carry-over)', needs(...NEEDS), () => {
  test('a written command is answered and delivered exactly once; 20 idle ticks change nothing', async () => {
    const { h, port, llm, d } = await rig();
    h.setPage(h.nbA, 0, Q('Root driver question?'), 'r1');
    const first = await d.tick();
    assert.deepEqual([first.outcome, first.delayMs, port.onDevice.length, llm.calls.length], ['ok', MIN, 1, 1]);
    for (let i = 0; i < 20; i++) await d.tick();
    assert.deepEqual([port.onDevice.length, llm.calls.length], [1, 1]);
    assert.ok(d.ticks.slice(1).every((t) => t.outcome === 'ok' && t.delayMs === MIN && t.exported.length === 0));
  });

  test('startup after a restart delivers what was composed before it, once, without regenerating', async () => {
    const { h, port, llm, d } = await rig();
    h.setPage(h.nbA, 0, Q('Composed before the restart?'), 'r2');
    await h.handle(h.nbA);                         // composed and persisted, not yet delivered
    assert.equal(port.onDevice.length, 0);
    h.restart();
    const s = await d.startup();
    assert.deepEqual([port.onDevice.length, llm.calls.length], [1, 1]);
    h.restart();
    await d.startup();
    for (let i = 0; i < 3; i++) await d.tick();
    assert.deepEqual([port.onDevice.length, llm.calls.length], [1, 1]);
    assert.equal(s.recovered, 0);
  });

  test('cancellation at shutdown mid-generation: startup abandons it, it is never regenerated or delivered', async () => {
    const { h, port, llm, d } = await rig(['hang']);
    h.setPage(h.nbA, 0, Q('Cancelled at shutdown?'), 'r3');
    const ac = new AbortController();
    const running = d.tick(ac.signal);
    await new Promise((r) => setTimeout(r, 20));
    ac.abort(new Error('synthetic shutdown'));
    await running.catch(() => undefined);
    h.restart();
    await d.startup();
    for (let i = 0; i < 3; i++) await d.tick();
    assert.deepEqual([port.onDevice.length, llm.calls.length], [0, 1]);
    assert.equal((await h.ledger(['reserved', 'processing', 'composed'])).length, 0);
  });

  test('device outage: A1 backoff 30 s, 60 s, 120 s, then a command written during the outage is delivered once', async () => {
    const { h, port, d } = await rig();
    h.setPage(h.nbA, 0, Q('Written during the outage?'), 'r4');
    const delays: (number | null)[] = [];
    for (let i = 0; i < 3; i++) { h.device.failNext('pollChanges'); delays.push((await d.tick()).delayMs); }
    assert.deepEqual(delays, [2 * MIN, 4 * MIN, 8 * MIN]);
    assert.equal(port.onDevice.length, 0);
    const back = await d.tick();
    assert.deepEqual([back.outcome, back.delayMs, port.onDevice.length], ['ok', MIN, 1]);
    for (let i = 0; i < 3; i++) await d.tick();
    assert.equal(port.onDevice.length, 1);
  });

  test('five consecutive failures stop the watcher (no delay); the root must then tell the owner (§10)', async () => {
    const { h, d } = await rig();
    const delays: (number | null)[] = [];
    for (let i = 0; i < 5; i++) { h.device.failNext('pollChanges'); delays.push((await d.tick()).delayMs); }
    assert.deepEqual(delays, [2 * MIN, 4 * MIN, 8 * MIN, 16 * MIN, null]);
    assert.equal(d.pollState.stopped, true);
    assert.deepEqual((await d.tick()).errors, ['watcher-stopped']);
  });

  test('a change already reported by pollChanges survives a failed export (carry-over) and is delivered once', async () => {
    const { h, port, d } = await rig();
    h.setPage(h.nbA, 0, Q('Export failed once?'), 'r6');
    h.device.failNext('exportPages');
    const failed = await d.tick();
    assert.deepEqual([failed.outcome, failed.delayMs, port.onDevice.length, d.pending.has(h.nbA)], ['failed', 2 * MIN, 0, true]);
    await d.tick();
    assert.deepEqual([port.onDevice.length, d.pending.size], [1, 0]);
  });

  test('requirement demonstration: WITHOUT carry-over the same command is lost (pollChanges never reports it again)', async () => {
    const { h, port, llm, d } = await rig([JSON_REPLY], { carryOver: false });
    h.setPage(h.nbA, 0, Q('Export failed once, no carry-over?'), 'r7');
    h.device.failNext('exportPages');
    for (let i = 0; i < 6; i++) await d.tick();
    assert.deepEqual([port.onDevice.length, llm.calls.length], [0, 0]);
  });

  test('overlapping ticks (a timer firing while a slow generation runs): one model call, one document', async () => {
    const { h, port, llm, d } = await rig([{ slowMs: 40, reply: JSON_REPLY }]);
    h.setPage(h.nbA, 0, Q('Overlapping ticks?'), 'r9');
    const a = d.tick();
    await new Promise((r) => setTimeout(r, 5));
    h.setPage(h.nbA, 1, [{ text: 'synthetic working', line: 5 }] as any, 'w');   // a second change event meanwhile
    await Promise.all([a, d.tick(), d.tick()]);
    for (let i = 0; i < 3; i++) await d.tick();
    assert.deepEqual([port.onDevice.length, llm.calls.length, d.pending.size], [1, 1, 0]);
  });

  test('locked: the driver exports only the AI Control notebook; nothing is answered or sent to the model', async () => {
    const { h, port, llm, d } = await rig();
    h.setPage(h.nbA, 1, [{ text: 'LOCK AI', confidence: 0.98, line: 3 }] as any, 'lock');
    await d.tick();
    assert.equal((await h.lock.read()).locked, true);
    h.setPage(h.nbA, 0, Q('Asked while locked?'), 'r8');
    h.setPage(h.control, 0, [{ text: 'a synthetic note', line: 0 }] as any, 'c');
    const t = await d.tick();
    assert.deepEqual(t.exported, [h.control]);
    assert.deepEqual([port.onDevice.length, llm.calls.length], [0, 0]);
  });
});
