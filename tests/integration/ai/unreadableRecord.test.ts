// R9-F01 (#9; Agent 9 failures6, Agent 6 R-DEL-6 "one unreadable ledger record quarantines only that request as
// failed-needs-owner; others proceed", Codex 2 §4 "never silently skip a corrupt ledger row; report it and
// quarantine before further dispatch", C3 7755555407 "refuse further dispatch on uncertainty"):
// a ledger record that is present but cannot be read is reported to the owner on every delivery pass, restarts
// included ('needs-owner', reason 'unreadable-record'). It is never rendered, uploaded or regenerated, its record
// and its composed answer are never rewritten or deleted, and every other request is delivered as before.
// Synthetic data only; in-memory store.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createActivationEngine, createLockController, createRequestMutex } from '../../../src/activation/index.ts';
import type { IdentitySource } from '../../../src/activation/index.ts';
import type { NotebookHandle, NotebookPage, PrivateStore, SnapshotRef } from '../../../src/contracts/index.ts';
import type { DeliveryPort, DeliveryReport } from '../../../src/ai/index.ts';
import { createAnswerFlow, createChatbot, createDeliveryCoordinator, createResponseStore } from '../../../src/ai/index.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { createSyntheticRecognizer } from '../../../src/recognition/index.ts';
import { renderResponsePdf } from '../../../src/output/compose/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { strokesFor } from '../../fixtures/ai/flowHarness.ts';

const REPLY = JSON.stringify({ sections: [{ role: 'step', heading: 'Factor', text: '(x - 2)(x - 3) = 0' }] });
const go = () => new AbortController().signal;
const NB = 'nb-r9f01-1' as NotebookHandle;
const ID: IdentitySource = { notebookKey: async (n) => `stable-key-${n}`, pageKey: async () => null };
const Q1: SyntheticLine = { text: 'Solve x^2 - 5x + 6 = 0', kind: 'math', line: 2 };
const A1: SyntheticLine = { text: 'ANSWER', line: 3 };
const Q2: SyntheticLine = { text: 'Solve x^2 - 7x + 12 = 0', kind: 'math', line: 5 };
const A2: SyntheticLine = { text: 'ANSWER', line: 6 };
const enc = (s: string) => new TextEncoder().encode(s);
const DAMAGE = { malformed: () => enc('{"v":2,"state":"??'), truncated: (b: Uint8Array) => b.slice(0, 10) } as const;
const QUARANTINED = { status: 'needs-owner', attempts: 0, reason: 'unreadable-record' } as const;
const about = (key: string, r: readonly DeliveryReport[]) => r.filter((x) => x.requestKey === key).map(({ status, attempts, reason }) => ({ status, attempts, reason }));
const others = (key: string, r: readonly DeliveryReport[]) => r.filter((x) => x.requestKey !== key).map((x) => x.status);

/**
 * One private store; start() is a process over it (a second start() is a restart). `faults` makes the store's
 * ledger reads or ledger listing fail (a synthetic I/O failure), for C3's fail-closed condition, or runs a step
 * right after a ledger read (to damage a record during a pass) or before a write or a delete (to stop a process
 * between two writes).
 */
async function world() {
  const base = createMemoryStore();
  type Step = null | ((ns: string, key: string) => Promise<void>);
  const faults = { ledgerReads: false, ledgerListing: false, afterLedgerRead: null as null | ((key: string) => Promise<void>), beforePut: null as Step, beforeDelete: null as Step };
  const store: PrivateStore = {
    ...base,
    async get(ns, key) {
      if (ns === 'ledger' && faults.ledgerReads) throw new Error('synthetic I/O failure');
      const bytes = await base.get(ns, key);
      if (ns === 'ledger') await faults.afterLedgerRead?.(key);
      return bytes;
    },
    async keys(ns) { if (ns === 'ledger' && faults.ledgerListing) throw new Error('synthetic I/O failure'); return base.keys(ns); },
    async put(ns, key, bytes) { await faults.beforePut?.(ns, key); return base.put(ns, key, bytes); },
    async delete(ns, key) { await faults.beforeDelete?.(ns, key); return base.delete(ns, key); },
  };
  const lines: SyntheticLine[] = [{ text: 'Notes', line: 0 }];
  const uploads: string[] = [];
  const llm = createStubLlm(() => REPLY);
  const port: DeliveryPort = { async uploadPdf(r) { uploads.push(r.requestKey); return { status: 'uploaded', requestKey: r.requestKey }; } };
  let snap = 0;
  const exportOf = (): NotebookPage[] => [{ snapshot: `snap-${++snap}` as SnapshotRef, notebook: NB, pageIndex: 0, width: 1404, height: 1872, strokes: strokesFor(lines) }];
  function start() {
    const lock = createLockController(store);
    const engine = createActivationEngine(store, lock, { aiControlNotebook: null, identity: ID });
    const rec = createSyntheticRecognizer((p) => (p.notebook === NB && p.pageIndex === 0 ? lines : undefined));
    const responses = createResponseStore(store);
    const flow = createAnswerFlow({ engine, recognizer: rec, chatbot: createChatbot({ llm, timeoutMs: 2000 }), llmName: 'stub', mutex: createRequestMutex(), responses });
    const delivery = createDeliveryCoordinator({ engine, responses, port, render: renderResponsePdf });
    return { lock, engine, flow, responses, delivery, handle: () => flow.handle(NB, exportOf(), go()) };
  }
  const p = start();
  await p.lock.pcUnlock();
  assert.equal(await p.flow.baseline(NB, exportOf(), go()), 'established');
  const l = await p.lock.read();
  if (l.locked) throw new Error('the AI did not unlock');
  assert.equal(await p.engine.completeBaselineSweepChecked(l.epoch, [NB]), 'complete');
  /** Writes the lines and composes their answers (no delivery); returns the request keys. */
  async function compose(...more: SyntheticLine[]) {
    lines.push(...more);
    const r = await p.handle();
    assert.deepEqual(r.outcomes.map((o) => o.status), r.responses.map(() => 'composed'));
    return r.responses.map((x) => x.requestKey);
  }
  return { store, faults, uploads, llm, p, start, compose };
}

describe('R9-F01: an unreadable ledger record is quarantined and reported to the owner, never skipped silently', () => {
  for (const how of ['malformed', 'truncated'] as const) {
    test(`a ${how} record: reported on every pass and after a restart, never uploaded or regenerated; the other answer is delivered once`, async () => {
      const w = await world();
      const [bad] = await w.compose(Q1, A1);
      const [good] = await w.compose(Q2, A2);
      const damaged = DAMAGE[how]((await w.store.get('ledger', bad!))!);
      await w.store.put('ledger', bad!, damaged);
      const reports: DeliveryReport[][] = [];
      for (let pass = 0; pass < 3; pass++) reports.push([...await w.p.delivery.deliverPending(go())]);
      const after = w.start(); // a restart over the same store
      const again = await after.handle();
      for (let pass = 0; pass < 2; pass++) reports.push([...await after.delivery.deliverPending(go())]);

      reports.forEach((r, pass) => assert.deepEqual(about(bad!, r), [QUARANTINED], `pass ${pass}: ${JSON.stringify(r)}`));
      assert.deepEqual(reports.map((r) => others(bad!, r)), [['delivered'], [], [], [], []], 'the others proceed');
      assert.deepEqual(w.uploads, [good], 'uploaded');
      assert.equal(again.responses.length, 0, 'regenerated after the restart');
      // Both commands are seen again; the unreadable record still blocks a new reservation, like the delivered one.
      assert.deepEqual(again.notes, [{ type: 'duplicate', kind: 'ANSWER' }, { type: 'duplicate', kind: 'ANSWER' }]);
      assert.equal(w.llm.calls.length, 2, 'a second model call');
      assert.deepEqual(await w.store.get('ledger', bad!), damaged, 'the record was rewritten');
      assert.notEqual(await after.responses.load(bad!), null, 'the composed answer was deleted');
      assert.equal(await after.responses.pdfState(bad!), 'missing', 'it was rendered');
      for (const r of reports.flat()) assert.ok(!JSON.stringify(r).includes('x^2'), 'a report carries notebook content');
    });
  }

  // C3's claim (#9, 7789827077): never treat an I/O failure as absence; fail closed when the store cannot
  // establish scope. A pass that cannot read or list the ledger sends nothing and reports nothing as unreadable.
  test('a store that cannot read or list the ledger fails the pass closed: nothing is sent, and a failed read is never taken for an absent or unreadable record', async () => {
    const w = await world();
    const [bad] = await w.compose(Q1, A1);
    const [good] = await w.compose(Q2, A2);
    await w.store.put('ledger', bad!, DAMAGE.malformed());
    const after = w.start(); // a restart: its first pass is a full scan
    w.faults.ledgerReads = true;
    await assert.rejects(after.delivery.deliverPending(go()), /synthetic I\/O failure/);
    w.faults.ledgerReads = false;
    w.faults.ledgerListing = true;
    await assert.rejects(after.delivery.deliverPending(go()), /synthetic I\/O failure/);
    assert.deepEqual(w.uploads, [], 'sent while the store could not establish scope');
    w.faults.ledgerListing = false;
    const r = await after.delivery.deliverPending(go());
    assert.deepEqual(r.map((x) => [x.requestKey === bad ? 'unreadable' : x.requestKey === good ? 'good' : 'other', x.status]), [['unreadable', 'needs-owner'], ['good', 'delivered']]);
    assert.deepEqual(w.uploads, [good]);
  });

  // C3's claim: keep the reservation and bytes intact; never send, rerender or delete an uncertain request. A record
  // damaged during a pass, after the scan read it, is caught by the next read of that pass. Nothing is sent, and
  // nothing is deleted: its record, its composed answer and its attempt tokens stay. The next pass reports it.
  test('a record damaged during a pass, after the scan read it, is neither sent nor deleted; the next pass reports it', async () => {
    const w = await world();
    const [key] = await w.compose(Q1, A1);
    const original = (await w.store.get('ledger', key!))!;
    const damaged = DAMAGE.malformed();
    w.faults.afterLedgerRead = async (k) => {
      if (k !== key) return;
      w.faults.afterLedgerRead = null;
      await w.store.put('ledger', key!, damaged); // the scan has its bytes; every later read sees the damage
    };
    const during = await w.p.delivery.deliverPending(go());
    assert.equal(w.faults.afterLedgerRead, null, 'the pass never read the record');
    assert.ok(!during.some((r) => r.status === 'delivered'), JSON.stringify(during));
    assert.deepEqual(w.uploads, [], 'sent');
    assert.deepEqual(await w.store.get('ledger', key!), damaged, 'the record was rewritten');
    assert.notEqual(await w.p.responses.load(key!), null, 'the composed answer was deleted');
    assert.deepEqual(about(key!, await w.p.delivery.deliverPending(go())), [QUARANTINED], 'the next pass');
    // Restored, it is delivered once: nothing it needed was deleted.
    await w.store.put('ledger', key!, original);
    assert.deepEqual((await w.p.delivery.deliverPending(go())).map((x) => [x.requestKey, x.status]), [[key, 'delivered']]);
    assert.deepEqual(w.uploads, [key]);
  });

  // The other side of the same change: a request whose end IS recorded is cleaned up as before, even when this call
  // did not record it. P1e roll-forward: a process stops after a transition token and before the entry write; the
  // next advance completes that transition and answers false. The request has ended, so its response goes.
  test('a request whose end a later pass rolled forward is cleaned up as before: its response is removed', async () => {
    const w = await world();
    const [key] = await w.compose(Q1, A1);
    await w.p.lock.pcLock(); // the next pass abandons the composed answer
    w.faults.beforePut = async (ns, k) => { if (ns === 'ledger' && k === key) { w.faults.beforePut = null; throw new Error('synthetic stop'); } };
    w.faults.beforeDelete = async (ns, k) => { if (ns === 'activation' && k.startsWith('cas-')) { w.faults.beforeDelete = null; throw new Error('synthetic stop'); } };
    await assert.rejects(w.p.delivery.deliverPending(go()), /synthetic stop/);
    assert.equal(w.faults.beforeDelete, null, 'the transition token was not left behind');
    const state = async () => (JSON.parse(new TextDecoder().decode((await w.store.get('ledger', key!))!)) as { state: string }).state;
    assert.equal(await state(), 'composed');
    const after = w.start(); // a restart over the same store
    assert.deepEqual((await after.delivery.deliverPending(go())).map((x) => [x.requestKey, x.status]), [[key, 'abandoned-locked']]);
    assert.equal(await state(), 'abandoned');
    assert.equal(await after.responses.load(key!), null, 'the response of an ended request was kept');
    assert.deepEqual(w.uploads, []);
  });

  // And a request that has NOT ended keeps them. A process stops inside the upload's journal write (composed to
  // delivery-pending: token written, entry not), before the transport. After a restart under a lock, the pass tries
  // to abandon the composed answer; its advance rolls the journal write forward instead and answers false. The
  // request is now delivery-pending, so its response, rendered bytes and attempt tokens stay for reconciliation.
  test('a request that a pass could not end, because an earlier step moved it on, keeps its response', async () => {
    const w = await world();
    const [key] = await w.compose(Q1, A1);
    w.faults.beforePut = async (ns, k) => { if (ns === 'ledger' && k === key) { w.faults.beforePut = null; throw new Error('synthetic stop'); } };
    w.faults.beforeDelete = async (ns, k) => { if (ns === 'activation' && k.startsWith('cas-')) { w.faults.beforeDelete = null; throw new Error('synthetic stop'); } };
    await assert.rejects(w.p.delivery.deliverPending(go()), /synthetic stop/);
    assert.equal(w.faults.beforeDelete, null, 'the transition token was not left behind');
    assert.deepEqual(w.uploads, [], 'sent before the journal write');
    const after = w.start(); // a restart over the same store
    await after.lock.pcLock();
    await after.delivery.deliverPending(go());
    const state = (JSON.parse(new TextDecoder().decode((await w.store.get('ledger', key!))!)) as { state: string }).state;
    assert.equal(state, 'delivery-pending', 'the journal write was not rolled forward');
    assert.notEqual(await after.responses.load(key!), null, 'the response of a request that has not ended was deleted');
    assert.equal(await after.responses.pdfState(key!), 'ok', 'its rendered bytes were deleted');
    assert.deepEqual(w.uploads, []);
  });

  // Outside #9's paths, for Codex 3 (src/activation/engine.ts): engine.authorizedFor answers false on any error, so
  // one transient ledger read failure there is taken for a stale epoch. Nothing is sent, but the good request is
  // abandoned and its answer deleted, and the command cannot be asked again ("duplicate"). The same at c1f86a6.
  // A failing todo until a claim covers it; the read order (scan, then authorizedFor) is today's.
  test('a transient ledger read failure is never taken for a stale epoch: the request is kept and delivered once', { todo: 'engine.authorizedFor takes a failed read for a stale epoch (outside #9; reported to Codex 3)' }, async () => {
    const w = await world();
    const [key] = await w.compose(Q1, A1);
    let reads = 0;
    w.faults.afterLedgerRead = async (k) => { if (k === key && ++reads === 2) throw new Error('synthetic I/O failure'); };
    await w.p.delivery.deliverPending(go()).catch(() => []); // failing closed is fine; abandoning is not
    w.faults.afterLedgerRead = null;
    await w.p.delivery.deliverPending(go());
    assert.deepEqual(w.uploads, [key], 'delivered once');
  });

  test('while the AI is locked it is still reported, and still nothing is uploaded', async () => {
    const w = await world();
    const [bad] = await w.compose(Q1, A1);
    await w.store.put('ledger', bad!, DAMAGE.malformed());
    await w.p.lock.pcLock();
    const r = await w.p.delivery.deliverPending(go());
    assert.deepEqual(about(bad!, r), [QUARANTINED]);
    assert.deepEqual(w.uploads, []);
  });

  test('an owner who restores the record from a backup gets the normal lifecycle back: it is delivered once', async () => {
    const w = await world();
    const [key] = await w.compose(Q1, A1);
    const original = (await w.store.get('ledger', key!))!;
    await w.store.put('ledger', key!, DAMAGE.truncated(original));
    assert.deepEqual(about(key!, await w.p.delivery.deliverPending(go())), [QUARANTINED]);
    await w.store.put('ledger', key!, original);
    assert.deepEqual((await w.p.delivery.deliverPending(go())).map((x) => [x.requestKey, x.status]), [[key, 'delivered']]);
    assert.deepEqual(await w.p.delivery.deliverPending(go()), []);
    assert.deepEqual(w.uploads, [key]);
  });
});
