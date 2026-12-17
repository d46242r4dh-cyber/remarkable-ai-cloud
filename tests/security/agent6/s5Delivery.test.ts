// Agent 6 S5-C — delivery: owner-controlled retries, cancellation before dispatch, bounded attempts.
// Agent 2's REAL delivery coordinator over a simulated NON-idempotent tablet (an in-memory list).
// No device, no physical upload. Synthetic only. Existing coverage is not repeated here:
// D06 (concurrent coordinators), I01b (lock during reconciliation), I05/I05b (absent/delayed
// listings), I06/I07 (missing bytes, invalid results), I03 (journal), I08/I08b (identity) are in
// delivery.test.ts and s4Delivery.test.ts.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs } from './support.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const ACT = 'src/activation/index.ts';
const AIX = 'src/ai/index.ts';
const CMP = 'src/output/compose/index.ts';
const ALL = [ACT, AIX, CMP];
const A: any = await loadOptional(ACT);
const AI: any = await loadOptional(AIX);
const C: any = await loadOptional(CMP);
const sig = () => new AbortController().signal;
class TabletError extends Error { uploadOutcome?: string; constructor(m: string, o?: string) { super(m); if (o) this.uploadOutcome = o; } }

async function composed() {
  const store = createMemoryStore();
  const lock = A.createLockController(store);
  const engine = A.createActivationEngine(store, lock, { aiControlNotebook: null, identity: A.NO_IDENTITY });
  await lock.pcUnlock();
  const responses = AI.createResponseStore(store);
  const key = 'act-v2-' + '5'.repeat(64);
  await engine.ledger.reserve(key, 'ANSWER'); await engine.ledger.advance(key, 'processing');
  await responses.save({ v: 1, requestKey: key, title: 'AI response · synthetic', style: 'concise', blocks: [{ type: 'paragraph', text: 'synthetic' }], warnings: [], provenance: { recognizer: 'r', recognition: 'mock', llm: null, verified: false } });
  await engine.ledger.advance(key, 'composed');
  const docs: string[] = []; const modes: string[] = [];
  const port = {
    async uploadPdf(r: any) {
      const m = modes.shift() ?? 'ok';
      if (m === 'not-sent') throw new TabletError('synthetic refused before sending', 'not-sent');
      docs.push(r.requestKey);
      if (m === 'lost') throw new TabletError('synthetic connection lost');
      return { status: 'uploaded', requestKey: r.requestKey };
    },
  };
  const d = AI.createDeliveryCoordinator({ engine, responses, render: C.renderResponsePdf, port });
  const state = async () => (await engine.ledger.get(key))?.state;
  return { lock, engine, key, docs, modes, d, state };
}

describe('S5-C owner-controlled retries — invariants', () => {
  test('an owner "absent" decision given twice still releases only ONE retry', needs(...ALL), async () => {
    const w = await composed();
    w.modes.push('lost', 'lost');
    await w.d.deliverPending(sig());                                   // copy 1 reaches the device, confirmation lost
    assert.equal(await w.state(), 'delivery-unknown');
    assert.equal(await w.d.resolveUnknown(w.key, 'absent'), true);
    assert.equal(await w.d.resolveUnknown(w.key, 'absent'), false, 'a second release was accepted');
    for (let i = 0; i < 3; i++) await w.d.deliverPending(sig());
    assert.equal(w.docs.length, 2, 'control and bound: exactly one owner-released retry');
  });

  test('an owner decision on an entry that is not ambiguous is refused and uploads nothing', needs(...ALL), async () => {
    const w = await composed();
    await w.d.deliverPending(sig());
    assert.equal(await w.state(), 'delivered');
    for (const r of ['absent', 'present', 'abandon']) assert.equal(await w.d.resolveUnknown(w.key, r), false, r);
    await w.d.deliverPending(sig());
    assert.equal(w.docs.length, 1);
  });

  test('"present" and "abandon" decisions never upload', needs(...ALL), async () => {
    for (const r of ['present', 'abandon']) {
      const w = await composed();
      w.modes.push('lost');
      await w.d.deliverPending(sig());
      await w.d.resolveUnknown(w.key, r);
      for (let i = 0; i < 3; i++) await w.d.deliverPending(sig());
      assert.equal(w.docs.length, 1, r);
    }
  });

  test('repeated owner releases stay bounded by the attempt limit', needs(...ALL), async () => {
    const w = await composed();
    for (let i = 0; i < 12; i++) {
      w.modes.push('lost');
      await w.d.deliverPending(sig());
      await w.d.resolveUnknown(w.key, 'absent');
    }
    assert.ok(w.docs.length >= 2, 'non-vacuity: owner releases must have produced retries');
    assert.ok(w.docs.length <= 5, `${w.docs.length} copies sent through owner releases`);
    assert.equal(await w.state(), 'failed');
  });
});

describe('S5-C cancellation before dispatch — invariants', () => {
  test('a pass cancelled before dispatch uploads nothing, and the next pass delivers exactly once', needs(...ALL), async () => {
    const w = await composed();
    const c = new AbortController(); c.abort(new Error('synthetic cancel'));
    await w.d.deliverPending(c.signal).catch(() => null);
    assert.equal(w.docs.length, 0);
    assert.notEqual(await w.state(), 'delivery-unknown', 'a pre-dispatch cancellation must not be recorded as ambiguous');
    await w.d.deliverPending(sig());
    await w.d.deliverPending(sig());
    assert.equal(w.docs.length, 1, 'control: the response is delivered once afterwards');
  });

  test('a lock applied between composition and the pass abandons the response; an owner "absent" cannot revive it', needs(...ALL), async () => {
    const w = await composed();
    await w.lock.pcLock();
    await w.d.deliverPending(sig());
    await w.lock.pcUnlock();
    await w.d.resolveUnknown(w.key, 'absent');
    await w.d.deliverPending(sig());
    assert.equal(w.docs.length, 0);
  });
});
