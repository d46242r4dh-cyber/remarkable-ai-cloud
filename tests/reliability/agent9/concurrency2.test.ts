// Agent 9 R9.2 J: concurrency and recovery against Agent 2's activation and delivery
// (A2 @ 6f586fc) and Agent 4's learning memory (A4 @ 316bf41). Mock device, scripted ports,
// in-memory store. Synthetic data only.
//
// Rules under test (R9.2 J):
// - An ambiguous upload outcome is never blindly retried.
// - A listing that reports a document absent does not by itself prove the earlier upload failed.
// - Physical tablet idempotency is NOT assumed: every port here declares none.
//
// Builds on recovery.test.ts and faultInjection.test.ts from R9.1, which stay unchanged.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { defect, load, needs } from './support.ts';
import { scriptedLlm, scriptedUploadPort } from './faults.ts';
import { A2_MODULES, JSON_REPLY, Q, harness } from './harness.ts';

const NEEDS = [...A2_MODULES, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const STUDY = 'src/study/index.ts';
const live = () => new AbortController().signal;
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const copiesPerRequest = (port: any) => {
  const m = new Map<string, number>();
  for (const d of port.onDevice) m.set(d.requestKey, (m.get(d.requestKey) ?? 0) + 1);
  return m;
};
/** An upload port whose uploads take `ms` to complete (so two passes can overlap). */
function slowPort(ms: number, opts: Parameters<typeof scriptedUploadPort>[1] = {}) {
  const inner: any = scriptedUploadPort(['ok'], opts);
  const original = inner.uploadPdf;
  inner.uploadPdf = async (r: any, s: any) => { await tick(ms); return original(r, s); };
  return inner;
}

describe('R9.2 J: concurrent activations and answer generation', needs(...NEEDS), () => {
  test('three simultaneous attempts on one command (two flow instances over one store): one model call, one answer', async () => {
    const llm = scriptedLlm([{ slowMs: 20, reply: JSON_REPLY }]);
    const h = await harness({ llm });
    h.setPage(h.nbA, 0, Q());
    const f1 = h.flow; h.restart(); const f2 = h.flow;
    const pages = await h.device.exportPages(h.nbA);
    const rs = await Promise.all([f1.handle(h.nbA, pages, live()), f2.handle(h.nbA, pages, live()), f1.handle(h.nbA, pages, live())]);
    assert.equal(rs.reduce((n: number, r: any) => n + r.responses.length, 0), 1);
    assert.equal(llm.calls.length, 1);
  });
});

describe('R9.2 J: concurrent delivery coordinators', needs(...NEEDS), () => {
  test('one coordinator: an overlapping second pass does nothing (one document per request)', async () => {
    const port = slowPort(20);
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    await h.handle(h.nbA);
    const [a, b] = await Promise.all([h.delivery.deliverPending(live()), h.delivery.deliverPending(live())]);
    assert.deepEqual([a.length, b.length].sort(), [0, 1]);
    assert.equal(port.onDevice.length, 1);
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-J01: two coordinators over one store (for example after a restart while a pass is running) upload a request once', needs(...NEEDS), async () => {
    const port = slowPort(20);
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    await h.handle(h.nbA);
    const d1 = h.delivery; h.restart(); const d2 = h.delivery;
    await Promise.all([d1.deliverPending(live()), d2.deliverPending(live())]);
    assert.ok([...copiesPerRequest(port).values()].every((n) => n <= 1), `copies per request: ${[...copiesPerRequest(port).values()]}`);
  });
});

describe('R9.2 J: locks, reconciliation and listings', needs(...NEEDS), () => {
  test('a lock applied before a pass holds the ambiguous entry: no reconcile call and no upload', async () => {
    const port: any = scriptedUploadPort(['disconnected-unknown', 'ok'], { reconcile: 'truth' });
    let reconciles = 0;
    const r0 = port.reconcile; port.reconcile = (...a: any[]) => { reconciles++; return r0(...a); };
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    await h.handle(h.nbA);
    assert.deepEqual((await h.delivery.deliverPending(live())).map((r: any) => r.status), ['needs-reconciliation']);
    await h.lock.pcLock();
    assert.deepEqual((await h.delivery.deliverPending(live())).map((r: any) => r.status), ['held-locked']);
    assert.equal(reconciles, 0);
    assert.equal(port.attempts, 1);
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-J02: a lock applied while reconciliation is in progress stops the re-upload', needs(...NEEDS), async () => {
    let release: (v: string) => void = () => {};
    const port: any = scriptedUploadPort(['disconnected-unknown', 'ok']);
    port.reconcile = () => new Promise((r) => { release = r; });
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    await h.handle(h.nbA);
    await h.delivery.deliverPending(live()); // ambiguous: held
    const pass = h.delivery.deliverPending(live());
    await tick();
    await h.lock.pcLock();
    assert.equal((await h.lock.read()).locked, true);
    release('absent'); // the listing answers only after the lock
    await pass;
    assert.equal(port.attempts, 1, 'an upload was attempted after the AI was locked');
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-J03: a listing that reports "absent" is not proof that an ambiguous upload failed (late landing)', needs(...NEEDS), async () => {
    // The first upload's reply is lost; the document reaches the device only after the listing.
    let land = () => {};
    const port: any = scriptedUploadPort(['ok'], { reconcile: 'truth' });
    let first = true;
    port.uploadPdf = async (r: any) => {
      port.attempts++;
      if (first) { first = false; land = () => port.onDevice.push(r); throw Object.assign(new Error('synthetic reply lost'), { code: 'TIMEOUT' }); }
      port.onDevice.push(r);
      return { status: 'uploaded', requestKey: r.requestKey };
    };
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    await h.handle(h.nbA);
    await h.delivery.deliverPending(live()); // ambiguous
    await h.delivery.deliverPending(live()); // the listing says absent
    land();
    assert.equal(port.onDevice.length, 1, `copies on the device: ${port.onDevice.length}`);
  });

  test('an "absent" listing never causes more than maxAttempts uploads, and "unknown" never causes a second one', async () => {
    for (const [mode, max] of [['absent-always', 3], ['unknown', 1]] as const) {
      const port = scriptedUploadPort(['disconnected-unknown'], { reconcile: mode });
      const h = await harness({ port, maxAttempts: 3 });
      h.setPage(h.nbA, 0, Q());
      await h.handle(h.nbA);
      for (let i = 0; i < 8; i++) await h.delivery.deliverPending(live());
      assert.ok(port.attempts <= max, `${mode}: ${port.attempts} upload attempts`);
    }
  });
});

describe('R9.2 J: cleanup failure and corrupt state', needs(...NEEDS), () => {
  test('cleanup failure after a successful upload: never uploaded a second time, whatever is reported', async () => {
    const port = scriptedUploadPort(['ok']);
    const h = await harness({ port });
    h.setPage(h.nbA, 0, Q());
    await h.handle(h.nbA);
    h.store.failNext('delete', 2, (ns) => ns === 'activation');
    await h.delivery.deliverPending(live()).catch(() => undefined);
    for (let i = 0; i < 3; i++) await h.delivery.deliverPending(live());
    h.restart();
    await h.delivery.deliverPending(live());
    assert.equal(port.onDevice.length, 1);
  });

  test('an unreadable ledger entry fails closed: not delivered, not regenerated, and other requests are unaffected', async () => {
    const port = scriptedUploadPort(['ok']);
    const llm = scriptedLlm([JSON_REPLY]);
    const h = await harness({ port, llm });
    h.setPage(h.nbA, 0, Q('First synthetic question?'));
    await h.handle(h.nbA);
    h.setPage(h.nbA, 1, Q('Second synthetic question?'));
    await h.handle(h.nbA);
    const [bad] = await h.ledger(['composed']);
    await h.store.inner.put('ledger', bad.key, new TextEncoder().encode('{not json'));
    // R9-F01 (failures6) expects the unreadable entry to be reported to the owner, so it may appear here only as
    // 'needs-owner'; every other request is still delivered (A2's #9 note; passes before and after that fix).
    const r = await h.delivery.deliverPending(live());
    assert.ok(r.every((x: any) => typeof x.requestKey === 'string'), `precondition: every result names its request: ${JSON.stringify(r)}`);
    assert.deepEqual(r.filter((x: any) => x.requestKey !== bad.key).map((x: any) => x.status), ['delivered'], JSON.stringify(r));
    assert.ok(r.every((x: any) => x.requestKey !== bad.key || x.status === 'needs-owner'), `an unreadable entry may only be reported to the owner: ${JSON.stringify(r)}`);
    assert.ok(!port.onDevice.some((d: any) => d.requestKey === bad.key));
    h.setPage(h.nbA, 0, Q('First synthetic question?'));
    assert.equal((await h.handle(h.nbA)).responses.length, 0, 'regenerated');
    assert.equal(llm.calls.length, 2);
  });
});

describe('R9.2 J: concurrent learning-memory writes, deletion races and stale revisions', needs(STUDY, 'tests/mocks/memoryStore.ts'), () => {
  const St = () => load<any>(STUDY);
  const mem = async () => (await load<any>('tests/mocks/memoryStore.ts')).createMemoryStore();
  const CLOCK = '2026-12-14T10:00:00Z';

  test('40 concurrent records from two engines over one store: none lost', async () => {
    const S = await St(); const store = await mem();
    const a = S.createStudyEngine({ store, clock: S.fixedClock(CLOCK) }), b = S.createStudyEngine({ store, clock: S.fixedClock(CLOCK) });
    await a.memory.enable();
    await Promise.all(Array.from({ length: 40 }, (_, i) => (i % 2 ? a : b).record({ topic: 'Fractions', subject: 'mathematics', outcome: 'mistake', at: CLOCK })));
    assert.equal((await a.memory.events('default')).length, 40);
  });

  test('deletion racing 20 in-flight records: afterwards nothing is stored and memory is off', async () => {
    const S = await St(); const store = await mem();
    const e = S.createStudyEngine({ store, clock: S.fixedClock(CLOCK) });
    await e.memory.enable();
    const ops: Promise<unknown>[] = [];
    for (let i = 0; i < 20; i++) {
      ops.push(e.record({ topic: 'Fractions', subject: 'mathematics', outcome: 'mistake', at: CLOCK }).catch(() => undefined));
      if (i === 9) ops.push(S.deleteAllLearningData(store));
    }
    await Promise.all(ops);
    assert.deepEqual(await store.keys('learning-memory'), []);
    assert.equal(await e.memory.isEnabled(), false);
  });

  test('a write with a stale revision is refused (CONFLICT) and the newer record is kept', async () => {
    const S = await St(); const store = await mem();
    const r1 = await S.writeRecord(store, 'study', 'r9-synthetic', 'r9.kind', null, { n: 1 });
    await S.writeRecord(store, 'study', 'r9-synthetic', 'r9.kind', r1, { n: 2 });
    await assert.rejects(S.writeRecord(store, 'study', 'r9-synthetic', 'r9.kind', r1, { n: 3 }), (e: any) => e.code === 'CONFLICT');
    assert.deepEqual((await S.readRecord(store, 'study', 'r9-synthetic', 'r9.kind')).data, { n: 2 });
  });

  test('a corrupted learning record is reported, never silently overwritten, and deletion still removes it', async () => {
    const S = await St(); const store = await mem();
    const e = S.createStudyEngine({ store, clock: S.fixedClock(CLOCK) });
    await e.memory.enable();
    await e.record({ topic: 'Fractions', subject: 'mathematics', outcome: 'mistake', at: CLOCK });
    const key = (await store.keys('learning-memory')).find((k: string) => k.startsWith('scope.'));
    const garbage = new TextEncoder().encode('{"v":1,"kind":"x"}');
    await store.put('learning-memory', key, garbage);
    await assert.rejects(e.record({ topic: 'Fractions', subject: 'mathematics', outcome: 'mistake', at: CLOCK }));
    assert.deepEqual(await store.get('learning-memory', key), garbage, 'overwritten');
    await S.deleteAllLearningData(store);
    assert.deepEqual(await store.keys('learning-memory'), []);
  });
});
