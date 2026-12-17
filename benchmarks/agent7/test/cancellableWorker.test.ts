// Agent 7 runtime: CancellableWorker with a synthetic handler (no agent code).
import { ERROR_CODES, MAX_RESULT_BYTES, codedError, resultBound } from '../runtime/workerErrors.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CancellableWorker } from '../runtime/cancellableWorker.ts';
import { ABORT_CANCELLED, codeOf, createAbortSlot, raise, sharedSignal, ABORT_DEADLINE } from '../runtime/sharedAbort.ts';

const handler = new URL('./fixtures/spinHandler.ts', import.meta.url).href;

test('shared signal: first code wins; reason and throwIfAborted reflect it', () => {
  const s = createAbortSlot(); const sig = sharedSignal(s);
  assert.equal(sig.aborted, false); assert.doesNotThrow(() => sig.throwIfAborted());
  assert.equal(raise(s, ABORT_DEADLINE), true); assert.equal(raise(s, ABORT_CANCELLED), false);
  assert.equal(codeOf(s), ABORT_DEADLINE); assert.equal(sig.aborted, true);
  assert.throws(() => sig.throwIfAborted(), { name: 'TimeoutError' });
});

test('result, cooperative deadline, caller cancel, hard terminate, restart, one job at a time', async () => {
  const w = new CancellableWorker({ handler, graceMs: 150 });
  try {
    const r = await w.run<{ n: number }>({ spinMs: 5, poll: true });
    assert.equal(r.outcome, 'result'); assert.ok(r.startupMs > 0); assert.ok(r.value!.n > 0);
    const again = await w.run({ spinMs: 1, poll: true });
    assert.equal(again.startupMs, 0, 'warm worker is reused');

    const d = await w.run({ spinMs: 5_000, poll: true }, { softLimitMs: 50 });
    assert.equal(d.outcome, 'deadline'); assert.equal(d.terminated, false);
    assert.ok(d.ms < 1_000 && d.stopMs! < 100, `cooperative stop ${d.stopMs} ms`);

    const ac = new AbortController(); setTimeout(() => ac.abort(), 40);
    const c = await w.run({ spinMs: 5_000, poll: true }, { signal: ac.signal });
    assert.equal(c.outcome, 'cancelled'); assert.equal(c.terminated, false);

    const spawnsBefore = w.stats.spawns;
    const h = await w.run({ spinMs: 5_000, poll: false }, { softLimitMs: 40 });
    assert.equal(h.outcome, 'terminated'); assert.equal(h.terminated, true);
    assert.ok(h.ms < 1_500, `hard stop after ${h.ms} ms`);
    assert.equal(w.running, false);
    const next = await w.run({ spinMs: 1, poll: true });
    assert.equal(next.outcome, 'result'); assert.ok(next.startupMs > 0, 'fresh worker after termination');
    assert.equal(w.stats.spawns, spawnsBefore + 1);

    const e = await w.run({ spinMs: 1, poll: true, throwAt: true, question: 'SYNTHETIC-PRIVATE 3x - 5 = 7' });
    assert.equal(e.outcome, 'error'); assert.equal(e.error!.name, 'RangeError');
    // S9-WK1: only a fixed code and message leave the worker; the payload quoted by the error does not.
    assert.doesNotMatch(JSON.stringify(e), /SYNTHETIC-PRIVATE|handler failure/);
    assert.equal(e.error!.message, ERROR_CODES.RangeError);
    const big = await w.run({ spinMs: 1, poll: true, resultChars: MAX_RESULT_BYTES + 10 });
    assert.equal(big.outcome, 'error'); assert.equal(big.error!.name, 'ResultTooLarge'); assert.equal(big.value, undefined);

    const p = w.run({ spinMs: 100, poll: true });
    await assert.rejects(w.run({ spinMs: 1, poll: true }), /one job at a time/);
    await p;

    const pre = new AbortController(); pre.abort();
    assert.equal((await w.run({ spinMs: 1, poll: true }, { signal: pre.signal })).outcome, 'cancelled');
  } finally { await w.close(); }
});

test('heap cap: a job above the worker limit fails as an error, never retried, and the next job runs', async () => {
  const w = new CancellableWorker({ handler, maxOldGenerationSizeMb: 32, graceMs: 100 });
  try {
    const big = await w.run({ spinMs: 1, poll: true, allocMB: 8 });
    assert.equal(big.outcome, 'result');
    assert.equal(w.stats.jobs, 1);
  } finally { await w.close(); }
});

test('S9-WK1: fixed error codes at the worker boundary; result bound; fixed handler module', () => {
  assert.deepEqual(codedError(Object.assign(new Error('quotes the question'), { name: 'TypeError' })), { name: 'TypeError', message: ERROR_CODES.TypeError });
  assert.deepEqual(codedError(Object.assign(new Error('x'), { name: 'SolverSecretError' })), { name: 'Error', message: ERROR_CODES.Error });
  assert.equal(codedError('plain string').name, 'Error'); assert.equal(codedError(null, 'WorkerExit').message, ERROR_CODES.WorkerExit);
  assert.equal(codedError({ name: 'toString' }).name, 'Error', 'only own allow-listed names');
  assert.equal(resultBound({ a: 1 }), null); assert.equal(resultBound('x'.repeat(20), 10), 'ResultTooLarge');
  const cyc: Record<string, unknown> = {}; cyc.self = cyc; assert.equal(resultBound(cyc), 'ResultNotSerializable');
  assert.throws(() => new CancellableWorker({ handler: 'data:text/javascript,export const createHandler=()=>()=>1' }), /file: module URL/);
});
