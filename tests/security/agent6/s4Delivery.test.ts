// Agent 6 S4-C — delivery acceptance additions: the delivery-pending journal (I03), title collisions
// and reconciliation identity (I08 / I08b), and what a listing may and may not authorize.
// Runs against Agent 2's REAL delivery coordinator with a simulated NON-idempotent tablet. No device,
// no physical upload: the "tablet" is an in-memory list. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs, openFinding } from './support.ts';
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

async function compose(store: any, engine: any, responses: any, key: string, title: string, text: string) {
  await engine.ledger.reserve(key, 'ANSWER'); await engine.ledger.advance(key, 'processing');
  await responses.save({ v: 1, requestKey: key, title, style: 'concise', blocks: [{ type: 'paragraph', text }], warnings: [], provenance: { recognizer: 'r', recognition: 'mock', llm: null, verified: false } });
  await engine.ledger.advance(key, 'composed');
}
async function setup(storeWrap: (s: any) => any = (s) => s) {
  const base = createMemoryStore();
  const store = storeWrap(base);
  const lock = A.createLockController(store);
  const engine = A.createActivationEngine(store, lock, { aiControlNotebook: null, identity: A.NO_IDENTITY });
  await lock.pcUnlock();
  const responses = AI.createResponseStore(store);
  return { base, store, lock, engine, responses };
}

describe('S4-C delivery journal (S6-I03)', () => {
  test('S6-I03: if recording delivery-pending fails, nothing is uploaded (independently verified fixed at Agent 2 1793905; failed at 6f586fc)', needs(...ALL), async () => {
    let refuse = true;
    const w = await setup((s) => ({
      ...s,
      get: s.get, keys: s.keys, delete: s.delete, putIfAbsent: s.putIfAbsent,
      async put(ns: string, k: string, v: Uint8Array) {
        if (refuse && ns === 'ledger' && new TextDecoder().decode(v).includes('"delivery-pending"')) throw new Error('synthetic journal write failure');
        return s.put(ns, k, v);
      },
    }));
    const key = 'act-v2-' + '3'.repeat(64);
    await compose(w.store, w.engine, w.responses, key, 'AI response · synthetic', 'journal');
    const sent: string[] = [];
    const d = AI.createDeliveryCoordinator({ engine: w.engine, responses: w.responses, render: C.renderResponsePdf, port: { async uploadPdf(r: any) { sent.push(r.requestKey); return { status: 'uploaded', requestKey: r.requestKey }; } } });
    await d.deliverPending(sig()).catch(() => null);
    assert.equal(sent.length, 0, 'the transport was called although the attempt was not journaled');
    // After the failed journal write the attempt token is held for the lease (another coordinator might own
    // it). Once the lease expires the entry goes to the OWNER (needs-owner): it is never re-sent blindly.
    refuse = false;
    await d.deliverPending(sig()).catch(() => null);
    assert.equal(sent.length, 0, 'within the lease the attempt must not be retried');
    const later = AI.createDeliveryCoordinator({ engine: w.engine, responses: w.responses, render: C.renderResponsePdf, attemptLeaseMs: 0, port: { async uploadPdf(r: any) { sent.push(r.requestKey); return { status: 'uploaded', requestKey: r.requestKey }; } } });
    await later.deliverPending(sig()).catch(() => null);
    assert.equal(sent.length, 0);
    assert.equal((await w.engine.ledger.get(key))?.state, 'needs-owner', 'after the lease the entry must be escalated to the owner');
    // Positive control: with a working journal the same response is delivered exactly once.
    const ok = await setup();
    await compose(ok.store, ok.engine, ok.responses, key, 'AI response · synthetic', 'journal');
    const okSent: string[] = [];
    const dk = AI.createDeliveryCoordinator({ engine: ok.engine, responses: ok.responses, render: C.renderResponsePdf, port: { async uploadPdf(r: any) { okSent.push(r.requestKey); return { status: 'uploaded', requestKey: r.requestKey }; } } });
    await dk.deliverPending(sig()); await dk.deliverPending(sig());
    assert.equal(okSent.length, 1, 'control: a journaled attempt must be delivered once');
  });
});

describe('S4-C reconciliation identity and title collisions (S6-I08 / I08b)', () => {
  test('S6-I08b: two different responses for page 1 composed in the same minute get distinct document titles (independently verified fixed at Agent 2 66f6b07; failed at 43cd500)', needs(...ALL), () => {
    const now = new Date('2026-12-15T10:30:05Z');
    const later = new Date('2026-12-15T10:30:55Z');
    const t1 = C.responseTitle(0, now);
    const t2 = C.responseTitle(0, later);
    assert.ok(typeof t1 === 'string' && t1.length > 0, 'non-vacuity');
    assert.notEqual(t1, t2, `two responses would both be titled "${t1}", so a title-only listing cannot tell them apart`);
  });

  test('S6-I08b consequence: a title-only listing no longer reports a never-delivered response as present (independently verified fixed at Agent 2 66f6b07; failed at 43cd500)', needs(...ALL), async () => {
    const w = await setup();
    const docs: { title: string; key: string }[] = [];
    const title = C.responseTitle(0, new Date('2026-12-15T10:30:00Z'));
    const kA = 'act-v2-' + 'a'.repeat(64); const kB = 'act-v2-' + 'b'.repeat(64);
    await compose(w.store, w.engine, w.responses, kA, title, 'response A');
    await compose(w.store, w.engine, w.responses, kB, title, 'response B (different notebook, same page and minute)');
    let lose = false;
    const port = {
      async uploadPdf(r: any) {
        if (lose && r.requestKey === kB) throw new TabletError('synthetic: connection lost before the device stored it');
        docs.push({ title: r.title, key: r.requestKey });
        return { status: 'uploaded', requestKey: r.requestKey };
      },
      // A realistic device listing knows document NAMES only: it matches by title.
      async reconcile(q: any) { return docs.some((d) => d.title === q.title) ? 'present' : 'absent'; },
    };
    const d = AI.createDeliveryCoordinator({ engine: w.engine, responses: w.responses, render: C.renderResponsePdf, port });
    // Deliver A, then lose B's confirmation (B never reached the device).
    lose = true;
    await d.deliverPending(sig());
    await d.deliverPending(sig());
    assert.ok(docs.some((x) => x.key === kA) && !docs.some((x) => x.key === kB), 'precondition: only A is on the device');
    const st = (await w.engine.ledger.get(kB))?.state;
    assert.notEqual(st, 'delivered', 'response B is recorded as delivered on the strength of response A\'s title');
  });

  test('an "absent" listing alone never authorizes another upload, however often it is repeated', needs(...ALL), async () => {
    const w = await setup();
    const key = 'act-v2-' + 'c'.repeat(64);
    await compose(w.store, w.engine, w.responses, key, 'AI response · synthetic', 'x');
    let uploads = 0; let reconciles = 0;
    const port = {
      async uploadPdf() { uploads++; throw new TabletError('synthetic connection lost'); },
      async reconcile() { reconciles++; return 'absent'; },
    };
    const d = AI.createDeliveryCoordinator({ engine: w.engine, responses: w.responses, render: C.renderResponsePdf, port });
    for (let i = 0; i < 6; i++) await d.deliverPending(sig());
    assert.equal(uploads, 1);
    assert.ok(reconciles >= 1, 'non-vacuity: reconciliation must have been consulted');
    // Positive control: the owner's explicit decision is the only release (K-4 rule 4).
    await d.resolveUnknown(key, 'absent');
    await d.deliverPending(sig()).catch(() => null);
    assert.equal(uploads, 2, 'control: an owner "absent" decision releases exactly one retry');
  });

  test('an upload result naming another request, or an unknown status, is never recorded as delivered', needs(...ALL), async () => {
    for (const mk of [(k: string) => ({ status: 'uploaded', requestKey: k.slice(0, -1) + '0' }), () => ({ status: 'uploaded' }), (k: string) => ({ status: 'UPLOADED', requestKey: k }), (k: string) => ({ status: 'uploaded', requestKey: [k] }), () => undefined]) {
      const w = await setup();
      const key = 'act-v2-' + 'd'.repeat(64);
      await compose(w.store, w.engine, w.responses, key, 'AI response · synthetic', 'x');
      const d = AI.createDeliveryCoordinator({ engine: w.engine, responses: w.responses, render: C.renderResponsePdf, port: { async uploadPdf(r: any) { return mk(r.requestKey); } } });
      await d.deliverPending(sig()).catch(() => null);
      const st = (await w.engine.ledger.get(key))?.state;
      assert.notEqual(st, 'delivered', `accepted ${JSON.stringify(mk(key))}`);
      assert.notEqual(st, 'composed', 'an invalid result after the call must be treated as ambiguous, not as not-sent');
    }
  });
});
