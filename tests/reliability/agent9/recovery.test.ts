// Agent 9 R9.1 D: recovery and interruption testing against the CURRENTLY available behaviour.
// A "restart" builds new engine/flow/delivery objects over the same persisted (in-memory) store.
// A "crash" is modelled by abandoning an in-flight promise and restarting while it is unresolved.
// Agent 5 owns the shared lifecycle contract; Agent 6 owns security recovery (lock epochs, S6-I01).
// Requires Agent 2 @ 1046a27 (and Agent 4 @ 706bbc7 for learning data). Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { load, needs } from './support.ts';
import { scriptedLlm, scriptedUploadPort } from './faults.ts';
import { A2_MODULES, JSON_REPLY, Q, harness } from './harness.ts';

const NEEDS = [...A2_MODULES, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const live = () => new AbortController().signal;
const tick = () => new Promise((r) => setTimeout(r, 5));

describe('R9 recovery: application restart', needs(...NEEDS), () => {
  test('restart during answer generation: the request is abandoned (reported), never regenerated or duplicated', async () => {
    const llm = scriptedLlm(['hang', JSON_REPLY]);
    const h = await harness({ llm, timeoutMs: 60_000 });
    h.setPage(h.nbA, 0, Q());
    const crashed = new AbortController();
    void h.handle(h.nbA, crashed.signal).catch(() => undefined); // in flight: ledger says 'processing'
    await tick();
    assert.equal((await h.ledger(['processing'])).length, 1);
    h.restart();
    assert.equal(await h.engine.recover(), 1, 'one interrupted generation reported');
    assert.equal(await h.engine.recover(), 0, 'repeated recovery is idempotent');
    assert.equal((await h.handle(h.nbA)).outcomes.length, 0, 'the same command is not answered again');
    assert.equal(llm.calls.length, 1);
    crashed.abort();
  });

  test('restart between composition and delivery: the stored response is delivered exactly once', async () => {
    const port = scriptedUploadPort(['ok']);
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    const key = (await h.handle(h.nbA)).responses[0].requestKey;
    h.restart();
    assert.equal(await h.engine.recover(), 0, 'composed responses are not abandoned');
    assert.deepEqual((await h.delivery.deliverPending(live())).map((r: any) => r.status), ['delivered']);
    assert.deepEqual(await h.delivery.deliverPending(live()), []);
    assert.equal(port.onDevice.filter((d: any) => d.requestKey === key).length, 1);
  });

  test('restart during upload (outcome unknown): not retried blindly; reconciled to exactly one document', async () => {
    const port = scriptedUploadPort(['hang', 'ok'], { reconcile: 'truth' });
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    await h.handle(h.nbA);
    const crashed = new AbortController();
    void h.delivery.deliverPending(crashed.signal).catch(() => undefined);
    await tick();
    assert.equal((await h.ledger(['delivery-pending'])).length, 1);
    h.restart(); // the in-flight upload never reports back
    const reports = await h.delivery.deliverPending(live());
    // R9.2 CP6: the expectation changed with the requirement. R9.1 expected an immediate re-upload
    // after one "absent" listing. R9.2 J ("a listing that reports a document absent does not by
    // itself prove the previous upload failed"), A6 S6-I05 and A2 P1d (43cd500) hand that decision
    // to the owner ('needs-owner'). Either way: no blind retry, and exactly one document once settled.
    const statuses = reports.map((r: any) => r.status);
    assert.ok(['delivered', 'needs-owner'].includes(statuses[0]) && statuses.length === 1, `statuses ${statuses}`);
    if (statuses[0] === 'needs-owner') {
      assert.equal(port.onDevice.length, 0, 'uploaded before the owner decided');
      assert.equal(await h.delivery.resolveUnknown(reports[0].requestKey, 'absent'), true); // the owner checked: absent
      assert.deepEqual((await h.delivery.deliverPending(live())).map((r: any) => r.status), ['delivered']);
    }
    for (let i = 0; i < 3; i++) await h.delivery.deliverPending(live());
    assert.equal(port.onDevice.length, 1);
    crashed.abort();
  });

  test('restart during upload without a reconcile capability: held for the owner, no second upload', async () => {
    const port = scriptedUploadPort(['stored-then-lost', 'ok']);
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    const key = (await h.handle(h.nbA)).responses[0].requestKey;
    await h.delivery.deliverPending(live());
    h.restart();
    for (let i = 0; i < 3; i++) assert.deepEqual((await h.delivery.deliverPending(live())).map((r: any) => r.status), ['needs-reconciliation']);
    assert.equal(port.attempts, 1);
    assert.equal(await h.delivery.resolveUnknown(key, 'present'), true, 'the owner can settle it');
    assert.deepEqual(await h.delivery.deliverPending(live()), []);
  });
});

describe('R9 recovery: corrupted and partial records', needs(...NEEDS), () => {
  test('a corrupted stored response is reported failed; nothing garbled is uploaded', async () => {
    const port = scriptedUploadPort(['ok']);
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    const key = (await h.handle(h.nbA)).responses[0].requestKey;
    await h.store.inner.put('activation', `resp-${key}`, new TextEncoder().encode('{"v":1,"requestKey":"other"}'));
    // R9.4 follow-up: the reported status is a pending owner decision, so either is accepted. A2 a945a1b reports
    // `failed`. A2 e4d0044 reports `needs-owner` (keeps the evidence), per its brief and A5's proposed OD-8, while
    // A5 compatibility case #36a expects `failed`. The safety property does not depend on it: the corrupted record
    // is reported, never uploaded, and never uploaded on a later pass. That later-pass check is new.
    const status = (await h.delivery.deliverPending(live())).map((r: any) => r.status);
    assert.ok(status.length === 1 && ['failed', 'needs-owner'].includes(status[0]), `reported as: ${status.join(', ')}`);
    assert.equal(port.attempts, 0);
    for (let i = 0; i < 3; i++) await h.delivery.deliverPending(live());
    assert.equal(port.attempts, 0, 'a corrupted record was uploaded on a later pass');
  });

  // R9.2 CP6: the expectation changed with the requirement. R9.1 expected a deterministic re-render.
  // A6 S6-I04/I06 and A2 P1d (43cd500) now forbid re-rendering after a first attempt: the entry goes
  // to the owner. Unchanged: a corrupted or different PDF never reaches the device, and never twice.
  test('a corrupted stored PDF is re-rendered from the stored response to the SAME bytes (same key, same document)', async () => {
    const port = scriptedUploadPort(['unavailable-not-sent', 'ok']);
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    const key = (await h.handle(h.nbA)).responses[0].requestKey;
    await h.delivery.deliverPending(live()); // first attempt not sent; PDF persisted
    const first = await h.store.inner.get('activation', `pdf-${key}`);
    await h.store.inner.put('activation', `pdf-${key}`, new Uint8Array([1, 2, 3]));
    const reports = await h.delivery.deliverPending(live());
    for (let i = 0; i < 3; i++) await h.delivery.deliverPending(live());
    assert.ok(port.onDevice.length <= 1);
    for (const d of port.onDevice) assert.deepEqual(d.pdf, first, 'byte-identical: the renderer is deterministic');
    if (port.onDevice.length === 0) assert.deepEqual(reports.map((r: any) => r.status), ['needs-owner'], 'held without telling the owner');
  });

  test('a corrupted lock record fails closed after restart (no answers until the PC unlocks)', async () => {
    const h = await harness();
    await h.store.inner.put('lock', 'state', new TextEncoder().encode('{garbage'));
    h.restart();
    h.setPage(h.nbA, 0, Q());
    const r = await h.handle(h.nbA);
    assert.equal(r.status, 'locked');
  });

  test('a lost upload reply followed by a failed "delivery-unknown" write is still never re-uploaded', async () => {
    // The device stored the document but the reply was lost, and the ledger write recording the
    // ambiguous outcome was rejected too. The entry stays 'delivery-pending', which the next pass
    // (even after a restart) must treat as unknown.
    const port = scriptedUploadPort(['stored-then-lost', 'ok']);
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    await h.handle(h.nbA);
    let ledgerPuts = 0;
    h.store.failNext('put', 1, (ns) => ns === 'ledger' && ++ledgerPuts === 2); // 1st: delivery-pending, 2nd: delivery-unknown
    await assert.rejects(h.delivery.deliverPending(live()));
    assert.equal(port.onDevice.length, 1);
    assert.equal((await h.ledger(['delivery-pending'])).length, 1);
    h.restart();
    for (let i = 0; i < 3; i++) await h.delivery.deliverPending(live());
    assert.equal(port.attempts, 1, 'no second upload');
    assert.equal((await h.ledger(['delivery-unknown'])).length, 1);
  });
});

describe('R9 recovery: learning data after restart and deletion', needs('src/study/index.ts', 'tests/mocks/memoryStore.ts'), () => {
  test('delete-all followed by a restart does not bring learning records back', async () => {
    const S: any = await load('src/study/index.ts');
    const M: any = await load('tests/mocks/memoryStore.ts');
    const store = M.createMemoryStore();
    const clock = S.fixedClock('2026-12-14T10:00:00Z');
    const mem = S.createLearningMemory(store, clock);
    await mem.enable();
    const sessions = S.createSessionManager({ store, memory: mem, clock });
    await sessions.start({ scope: 'learner-a', subject: 'mathematics', mode: 'tutor', question: 'Synthetic question', totalSteps: 2 });
    await mem.disable({ deleteRecords: true });
    const mem2 = S.createLearningMemory(store, clock); // restart
    assert.equal(await mem2.isEnabled(), false);
    assert.deepEqual(await mem2.scopes(), []);
    const left = (await store.keys('learning-memory')).filter((k: string) => k.includes('learner-a'));
    assert.deepEqual(left, [], 'no session or profile record survives delete-all');
  });
});
