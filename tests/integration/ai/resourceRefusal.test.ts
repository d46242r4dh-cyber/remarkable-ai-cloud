// T-G1 (owner-approved remediation; Agent 5 CONTINUOUS-INTEGRATION §10.3 and §11.2, Agent 7 RT-INTEGRATION):
// a resource refusal never deletes a composed answer. The governor admits a stage only with the owner's 300 MB
// floor + 50 MB bridge reserve + the stage's declared peak available, and only once it is ready; a refusal is
// thrown before the renderer or the port runs, so nothing ran and nothing was sent.
//   - A RENDER refused at admission is "not now": no attempt is used, the entry is left for a later pass, which
//     delivers it once, with the same key and the same bytes.
//   - An UPLOAD refused at admission is a not-sent attempt under the existing delivery policy (owner: three
//     attempts, same key and bytes; Agent 9 memory7 guards: at most maxAttempts port calls, never re-rendered).
//     If the last attempt is refused, the answer is kept for the owner (needs-owner, evidence
//     'resource-refused'), never deleted; a transport's own definite failure at the limit still fails it.
// Permanent failures are unchanged (a renderer that fails by itself). Cancellation, lock and epoch still win; an
// ambiguous upload stays ambiguous.
// The governor here is a SYNTHETIC stand-in with Agent 7's admission rule and refusal shape (a refusal is an
// error named 'ResourceRefusal', marked uploadOutcome 'not-sent' by Agent 7's port wrappers); nothing is
// imported from benchmarks/agent7. The real governor runs in Agent 5's and Agent 7's combined-tree suites.
// Synthetic data only; in-memory store.
import { createHash } from 'node:crypto';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createActivationEngine, createLockController, createRequestMutex } from '../../../src/activation/index.ts';
import type { IdentitySource } from '../../../src/activation/index.ts';
import type { NotebookHandle, NotebookPage } from '../../../src/contracts/index.ts';
import type { DeliveryPort } from '../../../src/ai/index.ts';
import { UPLOAD_NOT_SENT, createAnswerFlow, createChatbot, createDeliveryCoordinator, createResponseStore, isResourceRefusal } from '../../../src/ai/index.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { createSyntheticRecognizer } from '../../../src/recognition/index.ts';
import { renderResponsePdf } from '../../../src/output/compose/index.ts';
import type { ComposedResponse } from '../../../src/output/compose/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { strokesFor } from '../../fixtures/ai/flowHarness.ts';

const REPLY = JSON.stringify({ sections: [{ role: 'step', heading: 'Factor', text: '(x - 2)(x - 3) = 0' }] });
const go = () => new AbortController().signal;
const NB = 'nb-tg1-1' as NotebookHandle;
const ID: IdentitySource = { notebookKey: async (n) => `stable-key-${n}`, pageKey: async () => null };
const QUESTION: SyntheticLine = { text: 'Solve x^2 - 5x + 6 = 0', kind: 'math', line: 2 };
const QUESTION_2: SyntheticLine = { text: 'Solve x^2 - 7x + 12 = 0', kind: 'math', line: 5 };
const ANSWER: SyntheticLine = { text: 'ANSWER', line: 3 };
const ANSWER_2: SyntheticLine = { text: 'ANSWER', line: 6 };
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const statuses = (r: readonly { status: string }[]) => r.map((x) => x.status);

// ---- the synthetic governor: Agent 7's admission rule (owner floor 300 MB + reserve 50 MB + declared peak) ----
const FLOOR_MB = 300;
const RESERVE_MB = 50;
const PEAK_MB = { render: 100, delivery: 50 } as const;
/** Agent 7's refusal shape: thrown at admission, before the stage runs; the port wrappers mark it not-sent. */
class SyntheticRefusal extends Error {
  override readonly name = 'ResourceRefusal';
  readonly uploadOutcome = UPLOAD_NOT_SENT;
  readonly kind: string;
  constructor(stage: string, kind: string) { super(`${stage}: refused (${kind})`); this.kind = kind; }
}
/**
 * `lastReadingMB` is the governor's last 1 Hz sample: a synchronous stage (render) is admitted on it, an
 * asynchronous one (upload) samples afresh first (Agent 7: governor.ts stage/stageSync). So memory that falls
 * during an admitted pass refuses the upload, then every render after it.
 */
function governor() {
  const g = { availableMB: 2_000, lastReadingMB: 2_000, ready: true, refused: [] as string[], renders: 0, portCalls: 0 };
  function admit(stage: keyof typeof PEAK_MB, fresh: boolean) {
    if (fresh) g.lastReadingMB = g.availableMB;
    const kind = !g.ready ? 'observing' : g.lastReadingMB < FLOOR_MB + RESERVE_MB + PEAK_MB[stage] ? 'no-room' : null;
    if (kind !== null) { g.refused.push(stage); throw new SyntheticRefusal(stage, kind); }
  }
  /** The 1 Hz sampler sees the current memory. */
  const sample = () => { g.lastReadingMB = g.availableMB; };
  const render = (r: ComposedResponse) => { admit('render', false); g.renders++; return renderResponsePdf(r); };
  return { g, sample, render, admit };
}

type Mode = 'ok' | 'not-sent' | 'stopped-mid-upload';
/** The tablet behind the governed port: records what reached it. */
function tablet() {
  const docs: { key: string; sha: string }[] = [];
  const modes: Mode[] = [];
  const port: DeliveryPort = {
    async uploadPdf(r) {
      const mode = modes.shift() ?? 'ok';
      if (mode === 'not-sent') throw Object.assign(new Error('synthetic device refused before sending'), { uploadOutcome: UPLOAD_NOT_SENT });
      docs.push({ key: r.requestKey, sha: sha(r.pdf) });
      // A stop during a running upload (Agent 7's ResourceStop) is never marked not-sent: ambiguous.
      if (mode === 'stopped-mid-upload') throw Object.assign(new Error('synthetic stop'), { name: 'ResourceStopError' });
      return { status: 'uploaded', requestKey: r.requestKey };
    },
  };
  return { docs, modes, port };
}

async function world() {
  const store = createMemoryStore();
  const lock = createLockController(store);
  const engine = createActivationEngine(store, lock, { aiControlNotebook: null, identity: ID });
  const lines: SyntheticLine[] = [{ text: 'Notes', line: 0 }];
  const rec = createSyntheticRecognizer((p) => (p.notebook === NB && p.pageIndex === 0 ? lines : undefined));
  const responses = createResponseStore(store);
  const flow = createAnswerFlow({ engine, recognizer: rec, chatbot: createChatbot({ llm: createStubLlm(() => REPLY), timeoutMs: 2000 }), llmName: 'stub', mutex: createRequestMutex(), responses });
  let snap = 0;
  const exportOf = (): NotebookPage[] => [{ snapshot: `snap-${++snap}`, notebook: NB, pageIndex: 0, width: 1404, height: 1872, strokes: strokesFor(lines) } as NotebookPage];
  await lock.pcUnlock();
  assert.equal(await flow.baseline(NB, exportOf(), go()), 'established');
  const l = await lock.read();
  assert.equal(await engine.completeBaselineSweepChecked(l.epoch, [NB]), 'complete');
  const gov = governor();
  const t = tablet();
  const governedPort: DeliveryPort = { uploadPdf: async (r, signal) => { gov.admit('delivery', true); gov.g.portCalls++; return t.port.uploadPdf(r, signal); } };
  const make = (o: { render?: (r: ComposedResponse) => Uint8Array; port?: DeliveryPort } = {}) =>
    createDeliveryCoordinator({ engine, responses, port: o.port ?? governedPort, render: o.render ?? gov.render });
  /** Writes `more` lines and composes their answers (no delivery). Returns the new request keys. */
  async function compose(...more: SyntheticLine[]) {
    lines.push(...more);
    const r = await flow.handle(NB, exportOf(), go());
    assert.deepEqual(r.outcomes.map((o) => o.status), r.responses.map(() => 'composed'));
    return r.responses.map((x) => x.requestKey);
  }
  const entry = async (key: string) => { const e = (await engine.ledger.get(key))!; return [e.state, e.attempts] as const; };
  const tokens = async () => (await store.keys('activation')).filter((k) => k.startsWith('att-'));
  return { store, lock, engine, responses, gov, t, make, compose, entry, tokens };
}

describe('T-G1: a resource refusal never deletes the composed answer', () => {
  test('the refusal shape: Agent 7\'s marked refusal is recognized; a plain not-sent failure or an unmarked error is not', () => {
    assert.equal(isResourceRefusal(new SyntheticRefusal('render', 'no-room')), true);
    assert.equal(isResourceRefusal(Object.assign(new Error('device refused'), { uploadOutcome: UPLOAD_NOT_SENT })), false, 'a transport failure');
    assert.equal(isResourceRefusal(Object.assign(new Error('x'), { name: 'ResourceStopError' })), false, 'a stop is not a refusal');
    assert.equal(isResourceRefusal(Object.assign(new Error('x'), { name: 'ResourceRefusal' })), false, 'unmarked: the governed ports mark every refusal');
    for (const v of [null, undefined, 'ResourceRefusal', 42, {}]) assert.equal(isResourceRefusal(v), false);
  });

  test('below the owner\'s 300 MB floor a render is refused: nothing renders or uploads, the answer is kept, no attempt is used; once admitted it is delivered once', async () => {
    const w = await world();
    const [key] = await w.compose(QUESTION, ANSWER);
    const d = w.make();
    w.gov.g.availableMB = 250; w.gov.sample();
    for (let pass = 0; pass < 4; pass++) {
      const r = await d.deliverPending(go());
      assert.deepEqual(r.map((x) => [x.status, x.attempts]), [['retry-later', 0]], `pass ${pass}`);
      assert.deepEqual(await w.entry(key!), ['composed', 0]);
      assert.notEqual(await w.responses.load(key!), null, 'the composed answer was deleted');
      assert.equal(await w.responses.pdfState(key!), 'missing', 'nothing was rendered');
      assert.deepEqual(await w.tokens(), [], 'the attempt claim was not released');
    }
    assert.deepEqual([w.gov.g.renders, w.gov.g.portCalls, w.t.docs.length], [0, 0, 0]);
    w.gov.g.availableMB = 2_000; w.gov.sample();
    const later = await d.deliverPending(go());
    assert.deepEqual(later.map((x) => [x.status, x.attempts]), [['delivered', 1]]);
    assert.deepEqual(w.t.docs.map((x) => x.key), [key]);
    assert.deepEqual(await w.entry(key!), ['delivered', 1]);
    assert.deepEqual(statuses(await d.deliverPending(go())), [], 'delivered twice');
    assert.equal(w.t.docs.length, 1);
  });

  test('at a restart, inside the new governor\'s stability window, the pending answer is kept and delivered once the governor is ready', async () => {
    const w = await world();
    const [key] = await w.compose(QUESTION, ANSWER);
    w.gov.g.ready = false; // a new process: the governor observes its 30 s window
    assert.deepEqual(statuses(await w.make().deliverPending(go())), ['retry-later']);
    assert.deepEqual(await w.entry(key!), ['composed', 0]);
    w.gov.g.ready = true;
    assert.deepEqual(statuses(await w.make().deliverPending(go())), ['delivered']);
    assert.equal(w.t.docs.length, 1);
  });

  test('an upload refused at admission is a not-sent attempt: at most maxAttempts port calls, never re-rendered; at the limit the answer is kept for the owner, never deleted', async () => {
    const w = await world();
    const [key] = await w.compose(QUESTION, ANSWER);
    const d = w.make();
    for (let pass = 1; pass <= 5; pass++) {
      w.gov.g.lastReadingMB = 2_000; w.gov.g.availableMB = 250; // memory falls after the last sample: render admitted, upload refused
      const r = await d.deliverPending(go());
      assert.deepEqual(r.map((x) => [x.status, x.attempts]), pass < 3 ? [['retry-later', pass]] : [['needs-owner', 3]], `pass ${pass}`);
      assert.notEqual(await w.responses.load(key!), null, `pass ${pass}: the composed answer was deleted`);
    }
    assert.deepEqual(await w.entry(key!), ['needs-owner', 3]);
    assert.deepEqual([w.gov.g.refused.filter((s) => s === 'delivery').length, w.gov.g.portCalls, w.t.docs.length, w.gov.g.renders], [3, 0, 0, 1]);
    assert.equal((await d.evidence(key!))?.reason, 'resource-refused');
    w.gov.g.availableMB = 2_000; w.gov.sample();
    assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-owner'], 'sent without the owner after the limit');
    assert.equal(w.t.docs.length, 0);
  });

  test('an upload refused once is delivered by the next pass with the same key and the stored bytes, never re-rendered (S6-I04)', async () => {
    const w = await world();
    const [key] = await w.compose(QUESTION, ANSWER);
    const d = w.make();
    w.gov.g.lastReadingMB = 2_000; w.gov.g.availableMB = 250;
    assert.deepEqual((await d.deliverPending(go())).map((x) => [x.status, x.attempts]), [['retry-later', 1]]);
    const stored = await w.responses.loadPdf(key!);
    assert.ok(stored !== null);
    w.gov.g.availableMB = 2_000; w.gov.sample();
    assert.deepEqual((await d.deliverPending(go())).map((x) => [x.status, x.attempts]), [['delivered', 2]]);
    assert.deepEqual([w.t.docs, w.gov.g.renders], [[{ key: key!, sha: sha(stored) }], 1], 'not the stored bytes, re-rendered, or more than one upload');
  });

  test('bytes stored before any attempt are checked against a fresh render (S6-I04b); a refused check render keeps the answer and the stored bytes', async () => {
    const w = await world();
    const [key] = await w.compose(QUESTION, ANSWER);
    // An earlier pass rendered and stored the bytes, then stopped before its attempt (claim released).
    const stored = renderResponsePdf((await w.responses.load(key!))!);
    await w.responses.savePdf(key!, stored);
    const d = w.make();
    w.gov.g.lastReadingMB = 250; // the check render is refused
    const r = await d.deliverPending(go());
    assert.deepEqual(r.map((x) => [x.status, x.attempts]), [['retry-later', 0]]);
    assert.deepEqual(w.gov.g.refused, ['render']);
    assert.deepEqual([w.gov.g.renders, await w.entry(key!), await w.responses.pdfState(key!)], [0, ['composed', 0], 'ok']);
    assert.equal(sha((await w.responses.loadPdf(key!))!), sha(stored), 'the stored bytes changed');
    assert.deepEqual(await w.tokens(), []);
    w.gov.g.availableMB = 2_000; w.gov.sample();
    assert.deepEqual(statuses(await d.deliverPending(go())), ['delivered']);
    assert.deepEqual(w.t.docs, [{ key: key!, sha: sha(stored) }]);
  });

  test('memory that falls inside an admitted pass costs no answer: the upload and the next render are refused, both answers are delivered once later', async () => {
    const w = await world();
    const keys = await w.compose(QUESTION, ANSWER, QUESTION_2, ANSWER_2);
    assert.equal(keys.length, 2);
    const d = w.make();
    w.gov.g.availableMB = 250; // the sampler has not seen it yet
    const first = await d.deliverPending(go());
    assert.deepEqual(first.map((x) => [x.status, x.attempts]), [['retry-later', 1], ['retry-later', 0]]);
    assert.deepEqual(w.gov.g.refused, ['delivery', 'render']);
    for (const k of keys) assert.notEqual(await w.responses.load(k), null, 'a composed answer was deleted');
    w.gov.g.availableMB = 2_000; w.gov.sample();
    assert.deepEqual(statuses(await d.deliverPending(go())), ['delivered', 'delivered']);
    assert.deepEqual(w.t.docs.map((x) => x.key).sort(), [...keys].sort());
  });

  test('at the limit the last attempt decides: a final refusal keeps the answer for the owner, a final transport failure fails it (existing policy)', async () => {
    const refused = async (w: Awaited<ReturnType<typeof world>>, d: ReturnType<Awaited<ReturnType<typeof world>>['make']>) => {
      w.gov.g.lastReadingMB = 2_000; w.gov.g.availableMB = 250;
      const r = await d.deliverPending(go());
      w.gov.g.availableMB = 2_000; w.gov.sample();
      return r.map((x) => [x.status, x.attempts]);
    };
    const failing = async (w: Awaited<ReturnType<typeof world>>, d: ReturnType<Awaited<ReturnType<typeof world>>['make']>) => {
      w.t.modes.push('not-sent');
      return (await d.deliverPending(go())).map((x) => [x.status, x.attempts]);
    };
    for (const [order, last] of [[['send', 'send', 'send'], ['failed', 3]], [['send', 'send', 'refuse'], ['needs-owner', 3]], [['refuse', 'refuse', 'send'], ['failed', 3]], [['refuse', 'send', 'refuse'], ['needs-owner', 3]]] as const) {
      const w = await world();
      const [key] = await w.compose(QUESTION, ANSWER);
      const d = w.make();
      const seen: unknown[] = [];
      for (const step of order) seen.push(...(step === 'refuse' ? await refused(w, d) : await failing(w, d)));
      assert.deepEqual(seen, [['retry-later', 1], ['retry-later', 2], [...last]], order.join(','));
      assert.equal(await w.responses.load(key!) !== null, last[0] === 'needs-owner', `${order.join(',')}: kept ${last[0] === 'needs-owner'}`);
      assert.equal(w.t.docs.length, 0);
    }
  });

  test('a renderer that fails by itself is still a permanent failure; an error marked not-sent that no governor refused is not a refusal', async () => {
    for (const thrown of [new Error('synthetic layout failure'), Object.assign(new Error('synthetic marked failure'), { uploadOutcome: UPLOAD_NOT_SENT })]) {
      const w = await world();
      const [key] = await w.compose(QUESTION, ANSWER);
      const r = await w.make({ render: () => { throw thrown; } }).deliverPending(go());
      assert.deepEqual(statuses(r), ['failed'], thrown.message);
      assert.deepEqual(await w.entry(key!), ['failed', 0]);
      assert.equal(w.t.docs.length, 0);
    }
  });

  test('cancellation still wins (OD-1): a pass cancelled at a refused render abandons the record; never resumed', async () => {
    const w = await world();
    const [key] = await w.compose(QUESTION, ANSWER);
    const c = new AbortController();
    const d = w.make({ render: () => { c.abort(new Error('synthetic cancel')); throw new SyntheticRefusal('render', 'no-room'); } });
    assert.deepEqual(statuses(await d.deliverPending(c.signal)), ['abandoned-cancelled']);
    assert.deepEqual(await w.entry(key!), ['abandoned', 0]);
    assert.equal(await w.responses.load(key!), null);
    assert.deepEqual(statuses(await w.make().deliverPending(go())), [], 'resumed after cancellation');
    assert.equal(w.t.docs.length, 0);
  });

  test('cancellation still wins (OD-1): cancel() during a refused upload, or after a refusal, abandons the record; never uploaded', async () => {
    const w = await world();
    const [key] = await w.compose(QUESTION, ANSWER);
    // The owner cancels at the PC while the upload waits for admission; the governor then refuses it. #15 (Agent 5,
    // 7757946386): the cancellation also stopped the upload, so the same pass abandons it (nothing was sent).
    const refusing = w.make({ port: { uploadPdf: async () => { assert.equal(await w.make().cancel(key!), true); throw new SyntheticRefusal('delivery', 'no-room'); } } });
    assert.deepEqual(statuses(await refusing.deliverPending(go())), ['abandoned-cancelled']);
    assert.deepEqual(statuses(await w.make().deliverPending(go())), [], 'resumed after cancellation');
    assert.deepEqual([await w.entry(key!), w.t.docs.length], [['abandoned', 1], 0]);

    const w2 = await world();
    const [key2] = await w2.compose(QUESTION, ANSWER);
    w2.gov.g.availableMB = 250; w2.gov.sample();
    const d2 = w2.make();
    assert.deepEqual(statuses(await d2.deliverPending(go())), ['retry-later']);
    assert.equal(await d2.cancel(key2!), true);
    w2.gov.g.availableMB = 2_000; w2.gov.sample();
    assert.deepEqual(statuses(await d2.deliverPending(go())), []);
    assert.deepEqual([await w2.entry(key2!), w2.t.docs.length], [['abandoned', 0], 0]);

    // A pass aborted during the upload is a cancellation even when the abort reason is itself a refusal.
    const w3 = await world();
    const [key3] = await w3.compose(QUESTION, ANSWER);
    const c3 = new AbortController();
    const aborting = w3.make({ port: { uploadPdf: () => { c3.abort(new SyntheticRefusal('delivery', 'no-room')); return new Promise<never>(() => {}); } } });
    assert.deepEqual(statuses(await aborting.deliverPending(c3.signal)), ['abandoned-cancelled']);
    assert.equal((await w3.entry(key3!))[0], 'abandoned');
    assert.deepEqual(statuses(await w3.make().deliverPending(go())), [], 'resumed after cancellation');
    assert.equal(w3.t.docs.length, 0);
  });

  test('lock and epoch still win: a refused answer is abandoned by the next pass after a lock, or after a lock and unlock; nothing is uploaded', async () => {
    for (const relock of ['locked', 'lock-unlock'] as const) {
      const w = await world();
      const [key] = await w.compose(QUESTION, ANSWER);
      const d = w.make();
      w.gov.g.lastReadingMB = 2_000; w.gov.g.availableMB = 250; // the upload is refused after the bytes were stored
      assert.deepEqual(statuses(await d.deliverPending(go())), ['retry-later']);
      await w.lock.pcLock();
      if (relock === 'lock-unlock') await w.lock.pcUnlock();
      w.gov.g.availableMB = 2_000; w.gov.sample();
      assert.deepEqual(statuses(await d.deliverPending(go())), [relock === 'locked' ? 'abandoned-locked' : 'abandoned-stale-epoch']);
      assert.deepEqual([await w.entry(key!), w.t.docs.length], [['abandoned', 1], 0]);
    }
  });

  test('an ambiguous upload stays ambiguous: a stop during the upload is held for reconciliation, never retried, never deleted', async () => {
    const w = await world();
    const [key] = await w.compose(QUESTION, ANSWER);
    const d = w.make();
    w.t.modes.push('stopped-mid-upload');
    assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-reconciliation']);
    assert.deepEqual(await w.entry(key!), ['delivery-unknown', 1]);
    assert.notEqual(await w.responses.load(key!), null);
    assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-reconciliation']);
    assert.equal(w.t.docs.length, 1);
  });

  test('no duplicate delivery: after a refusal another coordinator over the same store delivers it, and the first one then uploads nothing', async () => {
    const w = await world();
    const [key] = await w.compose(QUESTION, ANSWER);
    const a = w.make();
    w.gov.g.lastReadingMB = 2_000; w.gov.g.availableMB = 250;
    assert.deepEqual(statuses(await a.deliverPending(go())), ['retry-later']);
    w.gov.g.availableMB = 2_000; w.gov.sample();
    assert.deepEqual(statuses(await w.make().deliverPending(go())), ['delivered']);
    assert.deepEqual(statuses(await a.deliverPending(go())), []);
    assert.deepEqual(w.t.docs.map((x) => x.key), [key]);
  });
});
