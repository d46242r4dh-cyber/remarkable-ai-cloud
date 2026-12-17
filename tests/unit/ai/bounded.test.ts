// #15 (Codex 2 audit §1): a bounded call never STARTS its collaborator once the signal has fired. A lock
// change aborts the signal of work it cancels; a model, solver or transport call queued behind it must not
// begin afterwards. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { boundedBy, callBounded } from '../../../src/ai/bounded.ts';

describe('#15: callBounded never starts work after its signal fired', () => {
  test('a signal that fired before the call: refused with its reason, the collaborator is never invoked', async () => {
    const c = new AbortController();
    const reason = new Error('synthetic lock change');
    c.abort(reason);
    let calls = 0;
    await assert.rejects(callBounded(() => { calls++; return 1; }, c.signal), (e) => e === reason);
    await new Promise((r) => setImmediate(r));
    assert.equal(calls, 0);
  });

  test('a signal that fires after the call but before the collaborator would start: never invoked', async () => {
    const c = new AbortController();
    let calls = 0;
    const p = callBounded(() => { calls++; return 1; }, c.signal);
    c.abort(new Error('synthetic lock change'));
    await assert.rejects(p, /synthetic lock change/);
    await new Promise((r) => setImmediate(r));
    assert.equal(calls, 0);
  });

  test('positive control: an unfired signal starts the collaborator once and returns its value', async () => {
    let calls = 0;
    assert.equal(await callBounded(() => { calls++; return 7; }, new AbortController().signal), 7);
    assert.equal(calls, 1);
  });

  test('a collaborator already running is still raced: the abort wins and a late value is discarded', async () => {
    const c = new AbortController();
    let release!: (v: number) => void;
    const p = callBounded(() => new Promise<number>((r) => { release = r; }), c.signal);
    await new Promise((r) => setImmediate(r));
    c.abort(new Error('synthetic stop'));
    release(5);
    await assert.rejects(p, /synthetic stop/);
    await assert.rejects(boundedBy(Promise.resolve(1), c.signal), /synthetic stop/);
  });
});
