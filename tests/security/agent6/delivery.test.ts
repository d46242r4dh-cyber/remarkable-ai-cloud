// Agent 6 S2-E — adversarial delivery and reconciliation scenarios.
// Part 1 runs against Agent 2's real delivery coordinator (src/ai/delivery.ts).
// Part 2 runs the same adversarial cases against Agent 5's lifecycle REFERENCE MODEL
// (tests/agent5/models/lifecycle.ts, K-3..K-6), to confirm the specification itself is conservative.
// The tablet is simulated as NON-idempotent: a repeated upload creates a duplicate document.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs } from './support.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const ACT = 'src/activation/index.ts';
const AIX = 'src/ai/index.ts';
const CMP = 'src/output/compose/index.ts';
const ALL = [ACT, AIX, CMP];
const MODEL = 'tests/agent5/models/lifecycle.ts';
const A: any = await loadOptional(ACT);
const AI: any = await loadOptional(AIX);
const C: any = await loadOptional(CMP);
const L: any = await loadOptional(MODEL);
const sig = () => new AbortController().signal;
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');

class TabletError extends Error { uploadOutcome?: string; constructor(m: string, outcome?: string) { super(m); if (outcome) this.uploadOutcome = outcome; } }

/** Simulated non-idempotent tablet: every accepted upload is a new document. */
function tablet() {
  const docs: { key: string; bytes: string }[] = [];
  const modes: ('ok' | 'not-sent' | 'lost-confirmation' | 'ambiguous-not-stored' | 'hang')[] = [];
  return {
    docs, modes,
    async uploadPdf(r: any, signal: AbortSignal) {
      const mode = modes.shift() ?? 'ok';
      if (mode === 'not-sent') throw new TabletError('synthetic refused before sending', 'not-sent');
      if (mode === 'hang') {
        docs.push({ key: r.requestKey, bytes: hex(r.pdf) });          // bytes reached the device...
        await new Promise((_, rej) => signal.addEventListener('abort', () => rej(signal.reason), { once: true }));
      }
      if (mode !== 'ambiguous-not-stored') docs.push({ key: r.requestKey, bytes: hex(r.pdf) });
      if (mode !== 'ok') throw new TabletError('synthetic connection lost');
      return { status: 'uploaded', requestKey: r.requestKey };
    },
  };
}

async function composedWorld(extraPort: Record<string, unknown> = {}) {
  const store = createMemoryStore();
  const lock = A.createLockController(store);
  const engine = A.createActivationEngine(store, lock, { aiControlNotebook: null, identity: A.NO_IDENTITY });
  await lock.pcUnlock();
  const responses = AI.createResponseStore(store);
  const key = 'act-v2-' + '7'.repeat(64);
  await engine.ledger.reserve(key, 'ANSWER'); await engine.ledger.advance(key, 'processing');
  await responses.save({ v: 1, requestKey: key, title: 'AI response · synthetic', style: 'concise', blocks: [{ type: 'paragraph', text: 'synthetic answer' }], warnings: [], provenance: { recognizer: 'r', recognition: 'mock', llm: null, verified: false } });
  await engine.ledger.advance(key, 'composed');
  const tab = tablet();
  const port = { uploadPdf: tab.uploadPdf, ...extraPort };
  const make = () => AI.createDeliveryCoordinator({ engine, responses, render: C.renderResponsePdf, port });
  return { store, lock, engine, responses, key, tab, port, d: make(), make };
}
const copiesOf = (w: any) => w.tab.docs.filter((d: any) => d.key === w.key).length;

describe('S6-E delivery invariants (Agent 2 coordinator, non-idempotent tablet)', () => {
  test('lost confirmation: the document is never uploaded a second time automatically', needs(...ALL), async () => {
    const w = await composedWorld();
    w.tab.modes.push('lost-confirmation');
    for (let i = 0; i < 4; i++) await w.d.deliverPending(sig());
    await w.engine.recover();
    await w.make().deliverPending(sig());
    assert.equal(copiesOf(w), 1);
    assert.equal((await w.engine.ledger.get(w.key)).state, 'delivery-unknown');
  });

  test('ambiguous-but-not-stored is still treated as unknown (no blind retry)', needs(...ALL), async () => {
    const w = await composedWorld();
    w.tab.modes.push('ambiguous-not-stored');
    for (let i = 0; i < 3; i++) await w.d.deliverPending(sig());
    assert.equal(w.tab.docs.length, 0);
    assert.equal((await w.engine.ledger.get(w.key)).state, 'delivery-unknown');
  });

  test('a crash during upload (entry left delivery-pending) becomes unknown and is not re-sent', needs(...ALL), async () => {
    const w = await composedWorld();
    await w.engine.ledger.advance(w.key, 'delivery-pending');   // process died inside the transport call
    await w.make().deliverPending(sig());
    assert.equal(w.tab.docs.length, 0);
    assert.equal((await w.engine.ledger.get(w.key)).state, 'delivery-unknown');
  });

  test('cancellation during an upload is unknown, not "not sent"', needs(...ALL), async () => {
    const w = await composedWorld();
    w.tab.modes.push('hang');
    const c = new AbortController();
    const p = w.d.deliverPending(c.signal);
    setTimeout(() => c.abort(new Error('synthetic cancel')), 20);
    await p;
    await w.d.deliverPending(sig());
    assert.equal(copiesOf(w), 1);
    assert.equal((await w.engine.ledger.get(w.key)).state, 'delivery-unknown');
  });

  test('definite not-sent retries reuse the identical stored bytes and are bounded', needs(...ALL), async () => {
    const w = await composedWorld();
    const seen: string[] = [];
    const orig = w.port.uploadPdf;
    w.port.uploadPdf = async (r: any, s: AbortSignal) => { seen.push(hex(r.pdf)); return orig(r, s); };
    const d = w.make();
    w.tab.modes.push('not-sent', 'not-sent', 'not-sent', 'not-sent');
    for (let i = 0; i < 6; i++) await d.deliverPending(sig());
    assert.ok(seen.length >= 2 && seen.length <= 3, `attempts: ${seen.length}`);
    assert.equal(new Set(seen).size, 1, 'retry bytes differ from the first attempt');
    assert.equal(w.tab.docs.length, 0);
  });

  test('while locked, an unknown entry is neither reconciled nor uploaded', needs(...ALL), async () => {
    let reconciles = 0;
    const w = await composedWorld({ async reconcile() { reconciles++; return 'absent'; } });
    w.tab.modes.push('lost-confirmation');
    await w.d.deliverPending(sig());
    await w.lock.pcLock();
    await w.d.deliverPending(sig());
    assert.equal(reconciles, 0);
    assert.equal(copiesOf(w), 1);
  });

  test('an owner "abandon" decision is final', needs(...ALL), async () => {
    const w = await composedWorld();
    w.tab.modes.push('lost-confirmation');
    await w.d.deliverPending(sig());
    assert.equal(await w.d.resolveUnknown(w.key, 'abandon'), true);
    await w.d.deliverPending(sig());
    assert.equal(await w.d.resolveUnknown(w.key, 'absent'), false);
    assert.equal(copiesOf(w), 1);
  });
});

describe('S6-E delivery open findings (TODO)', () => {
  test('S6-I05: an immediate listing that misses the document never triggers an automatic re-upload (K-4 rule 4) (independently verified fixed at Agent 2 3157df8; failed at 6f586fc)', needs(...ALL), async () => {
    const w = await composedWorld({ async reconcile() { return 'absent'; } }); // listing lags behind the device
    w.tab.modes.push('lost-confirmation');
    for (let i = 0; i < 3; i++) await w.d.deliverPending(sig());
    assert.equal(copiesOf(w), 1, 'duplicate document on a non-idempotent tablet');
  });

  test('S6-I04: stored response bytes that no longer match their hash are never uploaded (independently verified fixed at Agent 2 3157df8; failed at 6f586fc)', needs(...ALL), async () => {
    const w = await composedWorld();
    const seen: string[] = [];
    const orig = w.port.uploadPdf;
    w.port.uploadPdf = async (r: any, s: AbortSignal) => { seen.push(hex(r.pdf)); return orig(r, s); };
    const d = w.make();
    w.tab.modes.push('not-sent');
    await d.deliverPending(sig());                         // stores the bytes, attempt 1 refused before sending
    const k = (await w.store.keys('activation')).find((x: string) => x.startsWith('pdf-'))!;
    const b = (await w.store.get('activation', k))!;
    b[b.length - 10] ^= 0xff;                                // silent corruption after the %PDF- header
    await w.store.put('activation', k, b);
    await d.deliverPending(sig());
    assert.equal(new Set(seen).size, 1, 'corrupted bytes were uploaded');
  });

  test('S6-D06: two coordinators (two processes) over one store never upload the same response twice (independently verified fixed at Agent 2 3157df8; failed at 6f586fc)', needs(...ALL), async () => {
    const w = await composedWorld();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const orig = w.port.uploadPdf;
    w.port.uploadPdf = async (r: any, s: AbortSignal) => { await gate; return orig(r, s); };
    const p1 = w.make().deliverPending(sig());
    const p2 = w.make().deliverPending(sig());
    setTimeout(release, 20);
    await Promise.allSettled([p1, p2]);
    assert.equal(copiesOf(w), 1);
  });

  test('S6-I01b: a lock applied while reconciliation is running prevents the upload (independently verified fixed at Agent 2 3157df8; failed at 6f586fc)', needs(...ALL), async () => {
    let w: any;
    w = await composedWorld({ async reconcile() { await w.lock.pcLock(); return 'absent'; } });
    w.tab.modes.push('not-sent');
    await w.d.deliverPending(sig());          // definite not-sent → composed
    await w.engine.ledger.advance(w.key, 'delivery-pending');
    await w.engine.ledger.advance(w.key, 'delivery-unknown');
    await w.d.deliverPending(sig());
    assert.equal(w.tab.docs.length, 0, 'uploaded while locked');
    // Stronger form at 3157df8 (absent alone never re-uploads, so the above also follows from S6-I05):
    // an owner 'absent' decision after the lock and a later unlock still does not upload across epochs.
    await w.lock.pcUnlock();
    await w.d.resolveUnknown(w.key, 'absent').catch(() => false);
    await w.d.deliverPending(sig());
    assert.equal(w.tab.docs.length, 0, 'an owner-released retry crossed an epoch change');
    // Twin: the owner's 'absent' decision without an epoch change releases exactly one retry.
    const t = await composedWorld({ async reconcile() { return 'absent'; } });
    t.tab.modes.push('ambiguous-not-stored');
    await t.d.deliverPending(sig());
    assert.equal(await t.d.resolveUnknown(t.key, 'absent'), true);
    await t.d.deliverPending(sig());
    assert.equal(copiesOf(t), 1, 'twin: an owner-released retry in the same epoch uploads once');
  });
});

describe('S6-E Agent 5 lifecycle reference model: the same adversarial cases (specification check)', () => {
  const entry = () => { const e = L.reserve('ledger-key-synthetic', 'epoch-1'); L.move(e, 'processing'); L.storeComposed(e, new TextEncoder().encode('%PDF-1.4 synthetic')); return e; };
  const unlocked = { locked: false, epoch: 'epoch-1' };

  test('lost confirmation and immediate-absence evidence never lead to a second upload', needs(MODEL), () => {
    const e = entry(); const t = new L.NonIdempotentTablet(); t.next = ['lost-confirmation'];
    L.deliver(e, t, unlocked);
    L.reconcile(e, 'absent-immediate-listing');
    L.reconcile(e, 'absent-verified');
    assert.equal(e.state, 'delivery-unknown');
    assert.equal(t.sent.length, 1);
  });

  test('an epoch change abandons a composed response, even after the owner authorizes a retry', needs(MODEL), () => {
    const e = entry(); const t = new L.NonIdempotentTablet(); t.next = ['lost-confirmation'];
    L.deliver(e, t, unlocked);
    L.ownerDecision(e, 'retry-original-bytes');
    L.deliver(e, t, { locked: false, epoch: 'epoch-2' });
    assert.equal(e.state, 'abandoned');
    assert.equal(t.sent.length, 1);
  });

  test('corrupted stored bytes after an attempt go to the owner, never to an automatic re-render', needs(MODEL), () => {
    const e = entry(); const t = new L.NonIdempotentTablet(); t.next = ['not-sent'];
    L.deliver(e, t, unlocked);
    e.attempts = 1;                    // as if an earlier ambiguous attempt existed
    e.pdf![3] ^= 0xff;
    L.deliver(e, t, unlocked);
    assert.equal(e.state, 'needs-owner');
    assert.equal(t.sent.length, 0);
  });

  test('a crash in delivery-pending becomes delivery-unknown; nothing in flight is regenerated', needs(MODEL), () => {
    const e = entry(); L.move(e, 'delivery-pending');
    L.recover(e);
    assert.equal(e.state, 'delivery-unknown');
    const r = L.reserve('ledger-key-synthetic-2', 'epoch-1'); L.recover(r);
    assert.equal(r.state, 'abandoned');
  });

  test('cancellation before the transport call abandons; after the call it is unknown', needs(MODEL), () => {
    const c = new AbortController(); c.abort();
    const e = entry(); const t = new L.NonIdempotentTablet();
    L.deliver(e, t, unlocked, L.DEFAULT_POLICY, c.signal);
    assert.equal(e.state, 'abandoned');
    assert.equal(t.sent.length, 0);
  });

  test('responseId depends only on the ledger key; the content hash is separate', needs(MODEL), () => {
    const a = L.reserve('ledger-key-synthetic', 'e1'), b = L.reserve('ledger-key-synthetic', 'e2');
    assert.equal(a.responseId, b.responseId);
    L.move(a, 'processing'); L.storeComposed(a, new TextEncoder().encode('x'));
    assert.notEqual(a.contentHash, a.responseId);
    assert.throws(() => L.storeComposed(a, new TextEncoder().encode('y')));
  });
});

// S3-2: further ambiguous-outcome, integrity and reconciliation cases (Agent 2 coordinator).
describe('S6-E S3 delivery cases', () => {
  test('a reconcile() that throws leaves the entry unknown and uploads nothing', needs(...ALL), async () => {
    const w = await composedWorld({ async reconcile() { throw new Error('synthetic listing failure'); } });
    w.tab.modes.push('lost-confirmation');
    for (let i = 0; i < 3; i++) await w.make().deliverPending(sig());
    assert.equal(copiesOf(w), 1);
    assert.equal((await w.engine.ledger.get(w.key)).state, 'delivery-unknown');
  });

  test('a reconcile() that returns an unexpected value is treated as unknown', needs(...ALL), async () => {
    const w = await composedWorld({ async reconcile() { return 'maybe'; } });
    w.tab.modes.push('lost-confirmation');
    for (let i = 0; i < 3; i++) await w.make().deliverPending(sig());
    assert.equal(copiesOf(w), 1);
  });

  test('S6-I05c: a port that declares idempotent uploads without evidence is not trusted for an ambiguous outcome (K-4) (independently verified fixed at Agent 2 18cba6a; failed at 79275a6)', needs(...ALL), async () => {
    const w = await composedWorld({ guarantees: { idempotentUploads: true } });
    w.tab.modes.push('lost-confirmation');
    for (let i = 0; i < 3; i++) await w.make().deliverPending(sig());
    assert.equal(copiesOf(w), 1, 'a self-declared idempotent port received a second copy on a non-idempotent tablet');
  });

  test('S6-I05b: a delayed listing (absent twice, then present) never causes a second upload (independently verified fixed at Agent 2 3157df8; failed at 6f586fc)', needs(...ALL), async () => {
    const answers = ['absent', 'absent', 'present'];
    const w = await composedWorld({ async reconcile() { return answers.shift() ?? 'present'; } });
    w.tab.modes.push('lost-confirmation');
    for (let i = 0; i < 4; i++) await w.make().deliverPending(sig());
    assert.equal(copiesOf(w), 1);
  });

  test('S6-I06: after an attempt, missing stored bytes go to the owner and are never re-rendered (independently verified fixed at Agent 2 3157df8; failed at 6f586fc)', needs(...ALL), async () => {
    const w = await composedWorld();
    let renders = 0;
    const d = AI.createDeliveryCoordinator({ engine: w.engine, responses: w.responses, port: w.port, render: (r: any) => { renders++; return C.renderResponsePdf(r); } });
    w.tab.modes.push('not-sent');
    await d.deliverPending(sig());                              // attempt 1: bytes stored, refused before sending
    for (const k of await w.store.keys('activation')) if (k.startsWith('pdf-')) await w.store.delete('activation', k);
    await d.deliverPending(sig());
    assert.equal(renders, 1, 'the response was rendered again after an attempt');
  });

  test('S6-I07: a malformed upload result is never recorded as delivered (independently verified fixed at Agent 2 3157df8; failed at 6f586fc)', needs(...ALL), async () => {
    for (const result of [{ status: 'weird', requestKey: 'x' }, { status: 'uploaded', requestKey: 'act-v2-' + '0'.repeat(64) }, null, 'ok']) {
      const w = await composedWorld();
      const d = AI.createDeliveryCoordinator({ engine: w.engine, responses: w.responses, render: C.renderResponsePdf, port: { async uploadPdf() { return result; } } });
      await d.deliverPending(sig()).catch(() => {});
      assert.notEqual((await w.engine.ledger.get(w.key))?.state, 'delivered', `result ${JSON.stringify(result)} accepted as delivered`);
    }
    const t = await composedWorld();   // twin: the exact contract result is accepted
    const dt = AI.createDeliveryCoordinator({ engine: t.engine, responses: t.responses, render: C.renderResponsePdf, port: { async uploadPdf(r: any) { return { status: 'uploaded', requestKey: r.requestKey }; } } });
    await dt.deliverPending(sig());
    assert.equal((await t.engine.ledger.get(t.key))?.state, 'delivered', 'twin: a valid result must be recorded as delivered');
  });

  test('S6-I08: reconciliation receives the stable response id, not only a human title (independently verified fixed at Agent 2 66f6b07; failed at 43cd500)', needs(...ALL), async () => {
    const seen: any[] = [];
    const w = await composedWorld({ async reconcile(q: any) { seen.push(q); return 'unknown'; } });
    w.tab.modes.push('lost-confirmation');
    await w.d.deliverPending(sig());
    await w.d.deliverPending(sig());
    assert.ok(seen.length > 0, 'reconcile must have been called');
    assert.ok(seen.every((q) => typeof q.responseId === 'string' || typeof q.contentHash === 'string'), `reconcile got ${JSON.stringify(Object.keys(seen[0]))}`);
  });

  test('S6-I04b: stored bytes replaced by a different valid PDF before the first attempt are not uploaded (independently verified fixed at Agent 2 66f6b07; failed at 43cd500)', needs(...ALL), async () => {
    const w = await composedWorld();
    const seen: string[] = [];
    const port = { async uploadPdf(r: any, s: AbortSignal) { seen.push(hex(r.pdf)); return w.tab.uploadPdf(r, s); } };
    const pdf = C.renderResponsePdf({ v: 1, requestKey: w.key, title: 'AI response · synthetic', style: 'concise', blocks: [{ type: 'paragraph', text: 'A DIFFERENT synthetic answer' }], warnings: [], provenance: { recognizer: 'r', recognition: 'mock', llm: null, verified: false } });
    await w.responses.savePdf(w.key, pdf);                      // substituted by another writer before delivery
    const expected = hex(C.renderResponsePdf(await w.responses.load(w.key)));
    await AI.createDeliveryCoordinator({ engine: w.engine, responses: w.responses, render: C.renderResponsePdf, port }).deliverPending(sig());
    assert.ok(seen.every((b) => b === expected), 'bytes that do not match the composed response were uploaded');
  });
});
