// Agent 9 R9.1 C: functional failure injection over Agent 2's answer flow and delivery, using the
// shared mocks. One failure is injected at a time; each test asserts a PREDICTABLE, BOUNDED outcome:
// what is reported, how many model calls / uploads happened, and what the ledger records.
// Security-specific cases (lock bypass, injection, leakage) are Agent 6's and are not repeated.
// Requires Agent 2 (claude/hopeful-hypatia-airb3y @ 1046a27). Synthetic data only; no device.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { defect, needs } from './support.ts';
import { scriptedLlm, scriptedUploadPort, within } from './faults.ts';
import { A2_MODULES, JSON_REPLY, Q, a2, harness } from './harness.ts';

const NEEDS = [...A2_MODULES, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const live = () => new AbortController().signal;

describe('R9 faults: device and export', needs(...NEEDS), () => {
  test('device unavailable: pollChanges rejects with a coded error and nothing is reserved', async () => {
    const h = await harness();
    h.setPage(h.nbA, 0, Q());
    h.device.failNext('pollChanges');
    await assert.rejects(h.device.pollChanges(live()), (e: any) => e.code === 'UNAVAILABLE');
    assert.equal((await h.ledger(['reserved', 'processing', 'composed'])).length, 0);
  });

  test('export interrupted: no flow runs; the change must be retried by the caller (event already consumed)', async () => {
    const h = await harness();
    h.setPage(h.nbA, 0, Q());
    const events = await h.device.pollChanges(live());
    assert.equal(events.length, 1);
    h.device.failNext('exportPages');
    await assert.rejects(h.device.exportPages(h.nbA, live()));
    // The mock reports each change once. Unless the orchestrator keeps the event, the ANSWER is
    // never processed: documented as an ambiguous requirement (R9-A01, ChangeEvent delivery semantics).
    assert.equal((await h.device.pollChanges(live())).length, 0);
    const r = await h.handle(h.nbA); // a caller that retries the export recovers fully
    assert.equal(r.responses.length, 1);
  });

  test('partial document received (a page missing from the export): no answer for the missing page, exactly one once complete', async () => {
    const h = await harness();
    h.setPage(h.nbA, 1, Q('Second page question?'));
    const all = await h.device.exportPages(h.nbA);
    const partial = await h.handle(h.nbA, live(), all.slice(0, 1));
    assert.equal(partial.responses.length, 0);
    assert.equal((await h.handle(h.nbA)).responses.length, 1);
    assert.equal((await h.handle(h.nbA)).responses.length, 0, 'no duplicate on a repeated full export');
  });
});

describe('R9 faults: recognition', needs(...NEEDS), () => {
  test('recognition unavailable for every page: failures reported, no model call, no ledger entry; answered once when it recovers', async () => {
    const h = await harness({ llm: scriptedLlm([JSON_REPLY]) });
    h.setPage(h.nbA, 0, Q());
    h.failRecognition('*');
    const r = await h.handle(h.nbA);
    assert.equal(r.recognitionFailures.length, 2);
    assert.equal(r.responses.length, 0);
    assert.equal((h.llm as any).calls.length, 0);
    assert.equal((await h.ledger(['reserved', 'processing', 'composed', 'failed'])).length, 0);
    h.failRecognition('*', 0, false);
    assert.equal((await h.handle(h.nbA)).responses.length, 1);
    assert.equal((await h.handle(h.nbA)).responses.length, 0);
  });

  test('recognition incomplete (one page fails): the readable page is answered once; the other later, without duplicates', async () => {
    const h = await harness();
    h.setPage(h.nbA, 0, Q('Page one question?'));
    h.setPage(h.nbA, 1, Q('Page two question?'));
    h.failRecognition(h.nbA, 1);
    const first = await h.handle(h.nbA);
    assert.equal(first.responses.length, 1);
    assert.deepEqual(first.recognitionFailures.map((f: any) => f.pageIndex), [1]);
    h.failRecognition(h.nbA, 1, false);
    const second = await h.handle(h.nbA);
    assert.equal(second.responses.length, 1, 'page two answered after recovery');
    assert.equal((await h.handle(h.nbA)).responses.length, 0);
  });
});

describe('R9 faults: AI provider', needs(...NEEDS), () => {
  test('provider unavailable: outcome failed (provider-failed), ledger failed, nothing composed, no automatic retry', async () => {
    const llm = scriptedLlm([{ throw: 'ECONNREFUSED' }]);
    const h = await harness({ llm });
    h.setPage(h.nbA, 0, Q());
    const r = await h.handle(h.nbA);
    assert.deepEqual(r.outcomes.map((x: any) => [x.status, x.code]), [['failed', 'provider-failed']]);
    assert.equal(r.responses.length, 0);
    assert.equal((await h.ledger(['failed'])).length, 1);
    assert.equal((await h.handle(h.nbA)).outcomes.length, 0, 'the consumed command is not retried');
    assert.equal(llm.calls.length, 1);
  });

  test('malformed model output: bounded repair attempts, then failed (invalid-response); never an empty document', async () => {
    const llm = scriptedLlm(['{"sections": [ {"role": "answer", ']);
    const h = await harness({ llm });
    h.setPage(h.nbA, 0, Q());
    const r = await h.handle(h.nbA);
    assert.equal(r.outcomes[0].status, 'failed');
    assert.equal(r.outcomes[0].code, 'invalid-response');
    assert.ok(llm.calls.length >= 1 && llm.calls.length <= 3, `model calls: ${llm.calls.length}`);
  });

  test('provider that never answers: bounded by the chatbot timeout (failed timeout), mutex released afterwards', async () => {
    const h = await harness({ llm: scriptedLlm(['hang']), timeoutMs: 50 });
    h.setPage(h.nbA, 0, Q());
    const r = await within(2_000, () => h.handle(h.nbA));
    assert.deepEqual(r.outcomes.map((x: any) => x.code), ['timeout']);
    assert.notEqual((await h.handle(h.nbA)).status, 'busy', 'the request mutex was released');
  });

  test('engine result survives an unusable model reply (engine-only answer)', async () => {
    const solver = { subject: 'mathematics', canHandle: () => 1, async solve() { return { verified: true, warnings: [], sections: [{ heading: 'Answer', text: 'x = 4', source: 'engine' }] }; } };
    const h = await harness({ llm: scriptedLlm(['not json at all {{{', 'still not json']), solvers: [solver] });
    h.setPage(h.nbA, 0, Q('Solve 2x + 3 = 11'));
    const r = await h.handle(h.nbA);
    assert.equal(r.responses.length, 1);
    assert.match(a2.COMPOSE.renderPlainText(r.responses[0]), /x = 4/);
  });

  test('R9-C01 (end to end): "only the engine result is shown" reaches the student', defect('R9-C01', ...NEEDS), async () => {
    const solver = { subject: 'mathematics', canHandle: () => 1, async solve() { return { verified: true, warnings: [], sections: [{ heading: 'Answer', text: 'x = 4', source: 'engine' }] }; } };
    const h = await harness({ llm: scriptedLlm([{ throw: 'down' }]), solvers: [solver] });
    h.setPage(h.nbA, 0, Q('Solve 2x + 3 = 11'));
    const r = await h.handle(h.nbA);
    assert.match(a2.COMPOSE.renderPlainText(r.responses[0]), /only the engine result/);
  });

  test('a solver that throws does not block the model answer and is not labelled verified', async () => {
    const solver = { subject: 'mathematics', canHandle: () => 1, async solve() { throw new Error('synthetic unsupported'); } };
    const h = await harness({ solvers: [solver] });
    h.setPage(h.nbA, 0, Q('Solve a synthetic unsupported problem'));
    const r = await h.handle(h.nbA);
    assert.equal(r.responses.length, 1);
    assert.equal(r.responses[0].provenance.verified, false);
  });
});

describe('R9 faults: storage', needs(...NEEDS), () => {
  test('ledger reservation rejected: no model call, nothing composed; the next attempt answers exactly once', async () => {
    const h = await harness({ llm: scriptedLlm([JSON_REPLY]) });
    h.setPage(h.nbA, 0, Q());
    h.store.failNext('putIfAbsent', 1, (ns) => ns === 'ledger');
    await assert.rejects(h.handle(h.nbA));
    assert.equal((h.llm as any).calls.length, 0);
    assert.notEqual((await h.handle(h.nbA)).status, 'busy', 'mutex released after the failure');
    assert.equal((h.llm as any).calls.length, 1);
    assert.equal((await h.handle(h.nbA)).responses.length, 0);
  });

  test('response persistence rejected: outcome failed and reported; nothing left in composed', async () => {
    const h = await harness();
    h.setPage(h.nbA, 0, Q());
    h.store.failNext('put', 1, (ns, key) => ns === 'activation' && key.startsWith('resp-'));
    const r = await h.handle(h.nbA);
    assert.equal(r.outcomes[0].status, 'failed');
    assert.equal((await h.ledger(['composed', 'processing'])).length, 0);
  });

  test('read-only storage during delivery: no upload is reported delivered unless the ledger says so', async () => {
    const port = scriptedUploadPort(['ok'], { reconcile: 'truth' });
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    await h.handle(h.nbA);
    h.store.readOnly(true);
    await assert.rejects(h.delivery.deliverPending(live()));
    h.store.readOnly(false);
    const reports = await h.delivery.deliverPending(live());
    assert.equal(port.onDevice.length, 1, 'exactly one document exists on the device');
    assert.ok(reports.every((r: any) => r.status !== 'failed'));
  });

  // R9.4 follow-up: verified FIXED at A2 ddfc903 (it also passes with only A2 updated). Fails at A2 e4d0044 (negative control). Assertions unchanged.
  test('R9-D01: a store failure AFTER a successful upload is not reported as "needs reconciliation" while the ledger says delivered', needs(...NEEDS), async () => {
    const port = scriptedUploadPort(['ok']);
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    const key = (await h.handle(h.nbA)).responses[0].requestKey;
    h.store.failNext('delete', 1, (ns) => ns === 'activation'); // cleanup of the delivered response fails
    const [report] = await h.delivery.deliverPending(live());
    const entry = await h.engine.ledger.get(key);
    assert.equal(port.onDevice.length, 1);
    assert.equal(entry.state, 'delivered');
    assert.equal(report.status, 'delivered', `report says ${report.status} although the ledger says ${entry.state}`);
    assert.equal(await h.responses.load(key), null, 'the delivered response is not left behind in private storage');
  });
});

describe('R9 faults: PDF generation and upload outcomes', needs(...NEEDS), () => {
  test('PDF generation fails: reported failed, nothing uploaded, no retry loop', async () => {
    const port = scriptedUploadPort(['ok']);
    const h = await harness({ port, render: () => { throw new Error('synthetic render failure'); } });
    h.setPage(h.nbA, 0, Q());
    await h.handle(h.nbA);
    const reports = await h.delivery.deliverPending(live());
    assert.deepEqual(reports.map((r: any) => r.status), ['failed']);
    assert.equal(port.attempts, 0);
    assert.deepEqual(await h.delivery.deliverPending(live()), []);
  });

  test('definite failure (not sent): retried with the same key and bytes, bounded by maxAttempts', async () => {
    const port = scriptedUploadPort(['unavailable-not-sent', 'unavailable-not-sent', 'unavailable-not-sent', 'ok']);
    const h = await harness({ port, maxAttempts: 3 });
    h.setPage(h.nbA, 0, Q());
    await h.handle(h.nbA);
    const statuses: string[] = [];
    for (let i = 0; i < 5; i++) for (const r of await h.delivery.deliverPending(live())) statuses.push(r.status);
    assert.deepEqual(statuses, ['retry-later', 'retry-later', 'failed']);
    assert.equal(port.attempts, 3);
    assert.equal(port.onDevice.length, 0);
  });

  test('unknown outcome without reconciliation: held, never re-uploaded, however many passes run', async () => {
    const port = scriptedUploadPort(['stored-then-lost', 'ok']);
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    await h.handle(h.nbA);
    for (let i = 0; i < 5; i++) await h.delivery.deliverPending(live());
    assert.equal(port.attempts, 1);
    assert.equal(port.onDevice.length, 1);
    assert.equal((await h.ledger(['delivery-unknown'])).length, 1);
  });

  test('unknown outcome with an inconclusive reconcile stays held; a definitive "present" finishes without a second upload', async () => {
    const port = scriptedUploadPort(['stored-then-lost', 'ok'], { reconcile: 'unknown' });
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    await h.handle(h.nbA);
    await h.delivery.deliverPending(live());
    assert.deepEqual((await h.delivery.deliverPending(live())).map((r: any) => r.status), ['needs-reconciliation']);
    port.reconcile = async () => 'present';
    assert.deepEqual((await h.delivery.deliverPending(live())).map((r: any) => r.status), ['already-present']);
    assert.equal(port.onDevice.length, 1);
    assert.equal(port.attempts, 1);
  });

  test('cancellation during upload is treated as an unknown outcome, not as "not sent"', async () => {
    const port = scriptedUploadPort(['hang']);
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    await h.handle(h.nbA);
    const ac = new AbortController();
    const p = h.delivery.deliverPending(ac.signal);
    setTimeout(() => ac.abort(), 10);
    const reports = await within(2_000, () => p);
    assert.deepEqual(reports.map((r: any) => r.status), ['needs-reconciliation']);
    assert.equal((await h.ledger(['delivery-unknown'])).length, 1);
  });

  test('cancellation during answer generation abandons the request; it is not regenerated', async () => {
    const llm = scriptedLlm(['hang']);
    const h = await harness({ llm, timeoutMs: 5_000 });
    h.setPage(h.nbA, 0, Q());
    const ac = new AbortController();
    const p = h.handle(h.nbA, ac.signal);
    setTimeout(() => ac.abort(), 10);
    const r = await within(2_000, () => p);
    assert.deepEqual(r.outcomes.map((x: any) => [x.status, x.reason]), [['abandoned', 'cancelled']]);
    assert.equal((await h.handle(h.nbA)).outcomes.length, 0);
    assert.equal(llm.calls.length, 1);
  });
});
