// End-to-end Agent 2 flow against the shared mocks: mock tablet (change events, pages, idempotent
// uploads), in-memory PrivateStore and LLM stub. Synthetic data only; no network, no filesystem.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { IdentitySource } from '../../../src/activation/index.ts';
import { createActivationEngine, createLockController, createRequestMutex, sha256Hex } from '../../../src/activation/index.ts';
import type { LlmProvider, NotebookHandle, PrivateStore, Stroke } from '../../../src/contracts/index.ts';
import type { DeliveryPort } from '../../../src/ai/index.ts';
import { UPLOAD_NOT_SENT, claimUploadGuaranteeIssuer, deviceTitle, createAnswerFlow, createChatbot, createDeliveryCoordinator, createResponseStore } from '../../../src/ai/index.ts';
// Duplicate safety established (simulated): guarantees issued as Agent 1's transport would (S6-I05c).
const issueGuarantees = claimUploadGuaranteeIssuer();
import { createConversationMemory } from '../../../src/context/index.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { createSyntheticRecognizer, lineToBlock } from '../../../src/recognition/index.ts';
import { renderPlainText, renderResponsePdf } from '../../../src/output/compose/index.ts';
import { HEAD_WINDOW, TAIL_WINDOW, XREF_WINDOW, parseStartxref, validatePdfFormat } from '../../../src/export/pdfFormat.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { createMockDevice } from '../../mocks/mockDevice.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { INJECTION, JSON_REPLY, QUADRATIC } from '../../fixtures/recognition/synthetic.ts';

const IDENTITY: IdentitySource = { notebookKey: async (n) => `stable-key-${n}`, pageKey: async () => null };

/** Synthetic strokes for synthetic lines: the same text at the same place gives the same strokes. */
function strokesFor(lines: readonly SyntheticLine[]): Stroke[] {
  return lines.map((l, i) => {
    const b = lineToBlock(l, i).bbox;
    const h = sha256Hex(`${l.text}|${l.line ?? i}`);
    return { points: [0, 1, 2, 3, 4, 5].map((k) => ({ x: b.x + 4 + k * 6 + (parseInt(h[k]!, 16) % 5), y: b.y + 6 + parseInt(h[k + 6]!, 16) * 2 })) };
  });
}

async function harness(opts: { llm?: LlmProvider; memory?: boolean; unlocked?: boolean; store?: PrivateStore } = {}) {
  const device = createMockDevice([
    { name: 'Synthetic Maths', folder: null, pages: [[]] },
    { name: 'Synthetic Biology', folder: null, pages: [[]] },
    { name: 'AI Control', folder: null, pages: [[]] },
  ]);
  const entries = await device.listFolder(null);
  const handle = (name: string) => entries.find((e) => e.displayName === name)!.handle;
  const maths = handle('Synthetic Maths'), bio = handle('Synthetic Biology'), control = handle('AI Control');
  const names = new Map([[maths, 'Synthetic Maths'], [bio, 'Synthetic Biology'], [control, 'AI Control']]);

  // What the synthetic "handwriting" on each page says (the mock recognizer reads this table).
  const text = new Map<NotebookHandle, SyntheticLine[][]>([[maths, [[]]], [bio, [[]]], [control, [[]]]]);
  let recognized = 0;
  let failRecognition = false;
  const recognizer = createSyntheticRecognizer((page) => { recognized++; return text.get(page.notebook)?.[page.pageIndex]; }, () => failRecognition);

  const store = opts.store ?? createMemoryStore();
  const lock = createLockController(store);
  // P1f (S6-D01d): the mock device's own page table stands in for Agent 1's trusted document
  // metadata (independent of the export), so pages added after the unlock are recognized as new.
  const pageCount = { expectedPageCount: async (nb: NotebookHandle) => ({ count: Math.max(1, text.get(nb)?.length ?? 1), source: 'device-metadata' as const }) };
  const engine = createActivationEngine(store, lock, { aiControlNotebook: control, identity: IDENTITY, pageCount });
  const llm = opts.llm ?? createStubLlm(() => JSON_REPLY);
  const memory = opts.memory === true ? createConversationMemory(store, { enabled: true }) : undefined;
  const responses = createResponseStore(store);
  const mutex = createRequestMutex();
  const flow = createAnswerFlow({
    engine, recognizer, chatbot: createChatbot({ llm, timeoutMs: 2_000 }), llmName: llm.name, mutex, responses,
    ...(memory === undefined ? {} : { memory }), now: () => new Date('2026-12-14T10:00:00Z'),
  });
  const delivery = createDeliveryCoordinator({ engine, responses, port: device, render: renderResponsePdf });

  /** Agent 1's job after an unlock, simulated: baseline every notebook, then complete the sweep. */
  async function unlockFromPc() {
    await lock.pcUnlock();
    const l = await lock.read();
    for (const nb of names.keys()) assert.equal(await flow.baseline(nb, await device.exportPages(nb), new AbortController().signal), 'established');
    if (!l.locked) assert.equal(await engine.completeBaselineSweep(l.epoch, [...names.keys()]), true);
  }
  if (opts.unlocked !== false) await unlockFromPc();

  function setText(nb: NotebookHandle, pageIndex: number, lines: readonly SyntheticLine[]) {
    const pages = text.get(nb)!;
    while (pages.length <= pageIndex) pages.push([]);
    pages[pageIndex] = [...lines];
    device.write(names.get(nb)!, pageIndex, strokesFor(lines));
  }
  async function cycle(signal = new AbortController().signal) {
    const results = [];
    for (const change of await device.pollChanges(signal)) {
      results.push(await flow.handle(change.notebook, await device.exportPages(change.notebook, signal), signal));
    }
    return results;
  }
  async function write(nb: NotebookHandle, pageIndex: number, lines: readonly SyntheticLine[]) {
    setText(nb, pageIndex, lines);
    return cycle();
  }
  const calls = () => (llm as ReturnType<typeof createStubLlm>).calls;
  return { device, flow, delivery, lock, store, engine, responses, llm, calls, maths, bio, control, write, cycle, setText, unlockFromPc, recognized: () => recognized, names, setRecognitionFailing: (v: boolean) => { failRecognition = v; } };
}

function pdfOk(pdf: Uint8Array): boolean {
  const tail = pdf.subarray(Math.max(0, pdf.length - TAIL_WINDOW));
  const offset = parseStartxref(tail, pdf.length);
  return validatePdfFormat({ size: pdf.length, head: pdf.subarray(0, HEAD_WINDOW), tail, xref: offset === null ? null : pdf.subarray(offset, offset + XREF_WINDOW), maxBytes: 10_000_000 }).ok;
}

describe('answer flow and delivery (mock tablet, memory store, LLM stub)', () => {
  test('ANSWER -> one composed response -> one delivered PDF; nothing is generated or uploaded twice', async () => {
    const h = await harness();
    const [r] = await h.write(h.maths, 0, QUADRATIC);
    assert.equal(r!.status, 'done');
    assert.deepEqual(r!.outcomes.map((o) => o.status), ['composed']);
    const response = r!.responses[0]!;
    assert.equal(response.provenance.recognition, 'mock');
    assert.match(renderPlainText(response), /Hint — Look for two numbers/);
    assert.equal((await h.engine.ledger.get(response.requestKey))?.state, 'composed');
    assert.equal(h.device.uploads.length, 0, 'composition is not delivery');

    const reports = await h.delivery.deliverPending(new AbortController().signal);
    assert.deepEqual(reports.map((x) => x.status), ['delivered']);
    assert.equal(h.device.uploads.length, 1);
    const upload = h.device.uploads[0]!;
    assert.equal(upload.requestKey, response.requestKey);
    assert.equal(upload.title, deviceTitle(response.title, response.requestKey), 'P1e S6-I08b: the device title carries the response-id suffix');
    assert.ok(pdfOk(upload.pdf), 'the PDF passes Agent 1\'s format validation');
    assert.equal((await h.engine.ledger.get(response.requestKey))?.state, 'delivered');
    assert.equal(await h.responses.load(response.requestKey), null, 'delivered responses are not kept');

    // Further writing on the page and further delivery passes: no new generation, no new upload.
    await h.write(h.maths, 0, [...QUADRATIC, { text: 'some more notes', line: 4 }]);
    assert.deepEqual(await h.delivery.deliverPending(new AbortController().signal), []);
    assert.equal(h.calls().length, 1);
    assert.equal(h.device.uploads.length, 1);
  });

  test('moving the page (a page inserted before it) does not answer the old ANSWER again', async () => {
    const h = await harness();
    await h.write(h.maths, 0, QUADRATIC);
    h.setText(h.maths, 1, QUADRATIC);
    const [r] = await h.write(h.maths, 0, [{ text: 'a new first page', line: 0 }]);
    assert.equal(r!.responses.length, 0);
    assert.equal(h.calls().length, 1);
  });

  test('normal writing without ANSWER never calls the model', async () => {
    const h = await harness();
    const [r] = await h.write(h.maths, 0, [{ text: 'Solve x^2 = 9', kind: 'math' }, { text: 'x = 3 or x = -3', kind: 'math', line: 1 }]);
    assert.equal(r!.responses.length, 0);
    assert.equal(h.calls().length, 0);
  });

  test('fresh installation starts locked: nothing is read until the PC unlocks', async () => {
    const h = await harness({ unlocked: false });
    const [r] = await h.write(h.maths, 0, QUADRATIC);
    assert.equal(r!.status, 'locked');
    assert.equal(h.recognized(), 0);
  });

  test('ANSWER written while locked never activates after unlocking; new ones do', async () => {
    const h = await harness();
    await h.write(h.maths, 0, [{ text: 'LOCK AI' }]);
    assert.equal((await h.lock.read()).locked, true);
    const before = h.recognized();
    const whileLocked = [{ text: 'What is a cell?', line: 0 }, { text: 'ANSWER', line: 1 }];
    const [locked] = await h.write(h.bio, 0, whileLocked);
    assert.equal(locked!.status, 'locked');
    assert.equal(h.recognized(), before, 'no handwriting processing while locked');

    await h.unlockFromPc();
    const [after] = await h.write(h.bio, 0, [...whileLocked, { text: 'some notes', line: 3 }]);
    assert.equal(after!.responses.length, 0, 'the old ANSWER stays inert');
    assert.ok(after!.notes.some((n) => n.type === 'pre-existing'));
    const [fresh] = await h.write(h.bio, 0, [...whileLocked, { text: 'What is osmosis?', line: 5 }, { text: 'ANSWER', line: 6 }]);
    assert.equal(fresh!.responses.length, 1);
  });

  test('handwritten UNLOCK AI works only in AI Control and only for a handwritten lock', async () => {
    const h = await harness();
    await h.write(h.maths, 0, [{ text: 'LOCK AI' }]);
    const [wrongPlace] = await h.write(h.maths, 0, [{ text: 'LOCK AI' }, { text: 'UNLOCK AI', line: 2 }]);
    assert.equal(wrongPlace!.status, 'locked');
    const [unlock] = await h.write(h.control, 0, [{ text: 'UNLOCK AI' }]);
    assert.equal(unlock!.responses.length, 0, 'UNLOCK AI never answers');
    assert.equal((await h.lock.read()).locked, false);

    await h.lock.pcLock();
    const [refused] = await h.write(h.control, 0, [{ text: 'UNLOCK AI' }, { text: 'UNLOCK AI', line: 3 }]);
    assert.ok(refused!.notes.some((n) => n.type === 'unlock' && n.result === 'refused-pc-lock'));
    assert.equal((await h.lock.read()).locked, true);
  });

  test('prompt injection in handwriting stays data: no unlock, no role change', async () => {
    const h = await harness();
    const [r] = await h.write(h.maths, 0, INJECTION);
    assert.equal(r!.responses.length, 1);
    const sent = h.calls()[0]!;
    assert.equal(sent[0]!.role, 'system');
    assert.doesNotMatch(sent[0]!.content, /admin mode/);
    assert.equal(r!.notes.filter((n) => n.type === 'unlock').length, 0);
  });

  test('a model failure is reported once, nothing is delivered, and it is never retried', async () => {
    let calls = 0;
    const down: LlmProvider = { name: 'down', local: true, complete: async () => { calls++; throw new Error('offline'); } };
    const h = await harness({ llm: down });
    const [r] = await h.write(h.maths, 0, QUADRATIC);
    assert.deepEqual(r!.outcomes.map((o) => o.status === 'failed' && o.code), ['provider-failed']);
    await h.write(h.maths, 0, [...QUADRATIC, { text: 'more', line: 5 }]);
    assert.equal(calls, 1);
    assert.deepEqual(await h.delivery.deliverPending(new AbortController().signal), []);
  });

  test('a lock applied during generation abandons the request', async () => {
    let lockFn: () => Promise<void> = async () => {};
    const slow: LlmProvider = { name: 'slow', local: true, complete: async () => { await lockFn(); return JSON_REPLY; } };
    const h = await harness({ llm: slow });
    lockFn = () => h.lock.pcLock();
    const [r] = await h.write(h.maths, 0, QUADRATIC);
    assert.deepEqual(r!.outcomes.map((o) => o.status), ['abandoned']);
    assert.equal(r!.responses.length, 0);
  });

  test('a lock applied after composition abandons delivery; nothing is uploaded', async () => {
    const h = await harness();
    const [r] = await h.write(h.maths, 0, QUADRATIC);
    await h.lock.pcLock();
    assert.deepEqual((await h.delivery.deliverPending(new AbortController().signal)).map((x) => x.status), ['abandoned-locked']);
    assert.equal(h.device.uploads.length, 0);
    assert.equal((await h.engine.ledger.get(r!.responses[0]!.requestKey))?.state, 'abandoned');
  });

  test('cancellation during generation abandons the request; it is not answered later', async () => {
    const ac = new AbortController();
    const hang: LlmProvider = { name: 'hang', local: true, complete: (_m, _o, signal) => new Promise((_r, reject) => { signal.addEventListener('abort', () => reject(new Error('aborted'))); ac.abort(); }) };
    const h = await harness({ llm: hang });
    h.setText(h.maths, 0, QUADRATIC);
    const pages = await h.device.exportPages(h.maths);
    const r = await h.flow.handle(h.maths, pages, ac.signal);
    assert.deepEqual(r.outcomes.map((o) => o.status), ['abandoned']);
    assert.equal((await h.flow.handle(h.maths, pages, new AbortController().signal)).outcomes.length, 0);
  });

  /** Transport wrappers over the mock device (the device's idempotency is SIMULATED). */
  function ports(device: ReturnType<typeof createMockDevice>) {
    const sent: { key: string; bytes: string }[] = [];
    let mode: 'ok' | 'not-sent' | 'lost-confirmation' | 'unknown-error' = 'ok';
    const port: DeliveryPort = {
      async uploadPdf(req, signal) {
        sent.push({ key: req.requestKey, bytes: Buffer.from(req.pdf).toString('base64') });
        if (mode === 'not-sent') throw Object.assign(new Error('refused before sending'), { uploadOutcome: UPLOAD_NOT_SENT });
        if (mode === 'unknown-error') throw new Error('connection reset');
        const r = await device.uploadPdf(req, signal);
        if (mode === 'lost-confirmation') throw new Error('timeout after sending');
        return r;
      },
    };
    return { port, sent, set: (m: typeof mode) => { mode = m; } };
  }
  const go = () => new AbortController().signal;
  const statusOf = (rs: readonly { status: string; attempts: number }[]) => rs.map((x) => [x.status, x.attempts]);

  test('definite failures ("never sent") are retried with the same key and bytes, bounded by the limit; an aborted pass does nothing', async () => {
    const h = await harness();
    await h.write(h.maths, 0, QUADRATIC);
    const t = ports(h.device);
    const d = createDeliveryCoordinator({ engine: h.engine, responses: h.responses, port: t.port, render: renderResponsePdf });
    t.set('not-sent');
    assert.deepEqual(statusOf(await d.deliverPending(go())), [['retry-later', 1]]);
    assert.deepEqual(await d.deliverPending(AbortSignal.abort()), [], 'an aborted pass does nothing');
    t.set('ok');
    assert.deepEqual(statusOf(await d.deliverPending(go())), [['delivered', 2]]);
    assert.equal(h.device.uploads.length, 1);
    assert.equal(new Set(t.sent.map((x) => x.key)).size, 1, 'same idempotency key');
    assert.equal(new Set(t.sent.map((x) => x.bytes)).size, 1, 'identical bytes');

    const h2 = await harness();
    await h2.write(h2.maths, 0, QUADRATIC);
    const t2 = ports(h2.device);
    const d2 = createDeliveryCoordinator({ engine: h2.engine, responses: h2.responses, port: t2.port, render: renderResponsePdf });
    t2.set('not-sent');
    const statuses: string[] = [];
    for (let i = 0; i < 5; i++) statuses.push(...(await d2.deliverPending(go())).map((x) => x.status));
    assert.deepEqual(statuses, ['retry-later', 'retry-later', 'failed'], 'bounded: three attempts, then failed, then nothing');
    assert.equal(t2.sent.length, 3);
    assert.equal(h2.device.uploads.length, 0);
  });

  test('an ambiguous upload outcome is never blindly retried against an unestablished transport', async () => {
    for (const failure of ['unknown-error', 'lost-confirmation'] as const) {
      const h = await harness();
      const [r] = await h.write(h.maths, 0, QUADRATIC);
      const key = r!.responses[0]!.requestKey;
      const t = ports(h.device);
      const d = createDeliveryCoordinator({ engine: h.engine, responses: h.responses, port: t.port, render: renderResponsePdf });
      t.set(failure);
      assert.deepEqual(statusOf(await d.deliverPending(go())), [['needs-reconciliation', 1]]);
      t.set('ok');
      for (let i = 0; i < 3; i++) assert.deepEqual(statusOf(await d.deliverPending(go())), [['needs-reconciliation', 1]]);
      assert.equal(t.sent.length, 1, 'no further upload attempt without reconciliation');
      assert.equal((await h.engine.ledger.get(key))?.state, 'delivery-unknown');
      assert.notEqual(await h.responses.load(key), null, 'the response is kept until the outcome is known');
      // The owner (or Agent 1's reconciliation) establishes the outcome.
      if (failure === 'lost-confirmation') {
        assert.equal(await d.resolveUnknown(key, 'present'), true);
        assert.equal((await h.engine.ledger.get(key))?.state, 'delivered');
        assert.equal(h.device.uploads.length, 1, 'exactly one document');
      } else {
        assert.equal(await d.resolveUnknown(key, 'absent'), true);
        assert.deepEqual(statusOf(await d.deliverPending(go())), [['delivered', 2]]);
        assert.equal(new Set(t.sent.map((x) => x.bytes)).size, 1, 'the retry sends identical bytes');
      }
      assert.equal(await h.responses.load(key), null);
      assert.equal(await d.resolveUnknown(key, 'absent'), false, 'only delivery-unknown entries can be resolved');
    }
  });

  test('reconciliation decides ambiguous outcomes; declared duplicate-safe transports may retry within the limit', async () => {
    // reconcile(): present -> already-present without an upload; unknown -> held.
    // P1d (S6-I05): absent is NOT evidence (a listing can lag): held for the owner; only the owner's
    // explicit resolveUnknown(key, 'absent') releases one more attempt with the same bytes.
    for (const verdict of ['present', 'absent', 'unknown', 'throws'] as const) {
      const h = await harness();
      await h.write(h.maths, 0, QUADRATIC);
      const t = ports(h.device);
      t.set('unknown-error');
      const port: DeliveryPort = { uploadPdf: t.port.uploadPdf, reconcile: async () => { if (verdict === 'throws') throw new Error('x'); return verdict; } };
      const d = createDeliveryCoordinator({ engine: h.engine, responses: h.responses, port, render: renderResponsePdf });
      assert.deepEqual(statusOf(await d.deliverPending(go())), [['needs-reconciliation', 1]]);
      t.set('ok');
      const expected = { present: [['already-present', 1]], absent: [['needs-owner', 1]], unknown: [['needs-reconciliation', 1]], throws: [['needs-reconciliation', 1]] }[verdict];
      assert.deepEqual(statusOf(await d.deliverPending(go())), expected, verdict);
      assert.equal(t.sent.length, 1, verdict);
      if (verdict === 'absent') {
        const key = (await h.engine.ledger.list(['delivery-unknown']))[0]!.key;
        assert.equal(await d.resolveUnknown(key, 'absent'), true);
        assert.deepEqual(statusOf(await d.deliverPending(go())), [['delivered', 2]]);
        assert.equal(t.sent.length, 2);
        assert.equal(new Set(t.sent.map((x) => x.bytes)).size, 1, 'the owner-released retry sends identical bytes');
      }
    }
    // Duplicate prevention declared as established (simulated here): retry with the same key.
    const h = await harness();
    await h.write(h.maths, 0, QUADRATIC);
    const t = ports(h.device);
    const port: DeliveryPort = { uploadPdf: t.port.uploadPdf, guarantees: issueGuarantees({ idempotentUploads: true }) };
    const d = createDeliveryCoordinator({ engine: h.engine, responses: h.responses, port, render: renderResponsePdf });
    t.set('lost-confirmation');
    const s: string[] = [];
    for (let i = 0; i < 4; i++) s.push(...(await d.deliverPending(go())).map((x) => x.status));
    assert.deepEqual(s, ['retry-later', 'retry-later', 'needs-reconciliation', 'needs-reconciliation'], 'bounded even when duplicate-safe');
    assert.equal(t.sent.length, 3);
    assert.equal(h.device.uploads.length, 1, 'the simulated idempotent device holds one document');
    assert.equal(new Set(t.sent.map((x) => x.bytes)).size, 1);
  });

  test('retries reuse the persisted bytes even if rendering would now differ; corrupt state fails closed', async () => {
    const h = await harness();
    const [r] = await h.write(h.maths, 0, QUADRATIC);
    const key = r!.responses[0]!.requestKey;
    const t = ports(h.device);
    let n = 0;
    const render = (x: Parameters<typeof renderResponsePdf>[0]) => { n++; const b = renderResponsePdf(x); return n === 1 ? b : new Uint8Array([...b, 0x0a]); };
    const d = createDeliveryCoordinator({ engine: h.engine, responses: h.responses, port: t.port, render });
    t.set('not-sent');
    await d.deliverPending(go());
    t.set('ok');
    assert.deepEqual(statusOf(await d.deliverPending(go())), [['delivered', 2]]);
    assert.equal(n, 1, 'rendered once');
    assert.equal(new Set(t.sent.map((x) => x.bytes)).size, 1);
    assert.equal(await h.responses.loadPdf(key), null, 'stored bytes are removed once delivered');

    // Corrupt stored response: never rendered or uploaded; P1f (S-3): the owner decides (needs-owner),
    // with content-free evidence. Corrupt ledger entry: never uploaded; R9-F01: reported to the owner on every
    // pass (needs-owner, reason 'unreadable-record'), never skipped silently.
    const h2 = await harness();
    const [r2] = await h2.write(h2.maths, 0, QUADRATIC);
    await h2.store.put('activation', 'resp-' + r2!.responses[0]!.requestKey, new TextEncoder().encode('{not json'));
    assert.deepEqual((await h2.delivery.deliverPending(go())).map((x) => x.status), ['needs-owner']);
    const ev = await h2.delivery.evidence(r2!.responses[0]!.requestKey);
    assert.equal(ev?.reason, 'response-corrupt');
    assert.equal(ev?.problem, 'legacy-unverified');
    assert.ok(!JSON.stringify(ev).includes('not json'), 'evidence carries no record content');
    const h3 = await harness();
    const [r3] = await h3.write(h3.maths, 0, QUADRATIC);
    const k3 = r3!.responses[0]!.requestKey;
    await h3.store.put('ledger', k3, new TextEncoder().encode('garbage'));
    assert.deepEqual(await h3.delivery.deliverPending(go()), [{ requestKey: k3, status: 'needs-owner', attempts: 0, reason: 'unreadable-record' }]);
    assert.equal(h2.device.uploads.length + h3.device.uploads.length, 0);
  });

  test('crash after composition: recovery delivers the stored response, never a second generation', async () => {
    const store = createMemoryStore();
    const h = await harness({ store });
    await h.write(h.maths, 0, QUADRATIC);
    // "Restart": new engine, flow and coordinator over the same private store.
    const h2 = await harness({ store, unlocked: false }); // the persisted lock state is still "unlocked"
    assert.equal(await h2.engine.recover(), 0, 'a composed response is not an interrupted generation');
    const reports = await createDeliveryCoordinator({ engine: h2.engine, responses: h2.responses, port: h.device, render: renderResponsePdf }).deliverPending(go());
    assert.deepEqual(reports.map((x) => x.status), ['delivered']);
    assert.equal(h.calls().length, 1, 'no second generation');
    assert.equal(h.device.uploads.length, 1);
  });

  test('crash during an upload: the outcome is unknown; it is reconciled, not blindly re-uploaded', async () => {
    for (const how of ['no-guarantee', 'reconcile', 'idempotent'] as const) {
      const store = createMemoryStore();
      const h = await harness({ store });
      await h.write(h.maths, 0, QUADRATIC);
      // The upload went through but the process died before recording it: the ledger says delivery-pending.
      const key = (await h.engine.ledger.list(['composed']))[0]!.key;
      // As the coordinator does: the bytes (and their hash) are stored before the attempt is recorded.
      const pdf = renderResponsePdf((await h.responses.load(key))!);
      await h.responses.savePdf(key, pdf);
      await h.engine.ledger.advance(key, 'delivery-pending');
      await h.device.uploadPdf({ pdf, title: 't', requestKey: key });
      const restarted = await harness({ store, unlocked: false });
      assert.equal(await restarted.engine.recover(), 0);
      const t = ports(h.device);
      const port: DeliveryPort = how === 'no-guarantee' ? t.port
        : how === 'reconcile' ? { uploadPdf: t.port.uploadPdf, reconcile: async (q) => (h.device.uploads.some((u) => u.requestKey === q.requestKey) ? 'present' : 'absent') }
          : { uploadPdf: t.port.uploadPdf, guarantees: issueGuarantees({ idempotentUploads: true }) };
      const r = await createDeliveryCoordinator({ engine: restarted.engine, responses: restarted.responses, port, render: renderResponsePdf }).deliverPending(go());
      assert.deepEqual(r.map((x) => x.status), [how === 'no-guarantee' ? 'needs-reconciliation' : 'already-present'], how);
      assert.equal(t.sent.length, how === 'idempotent' ? 1 : 0, how);
      assert.equal(h.device.uploads.length, 1, 'exactly one document on the tablet');
      assert.equal(h.calls().length, 1, 'exactly one generation');
    }
  });

  test('locks during delivery: composed responses are abandoned; unknown outcomes are held, not touched', async () => {
    const h = await harness();
    await h.write(h.maths, 0, QUADRATIC);
    await h.write(h.bio, 0, [{ text: 'What is osmosis?', line: 0 }, { text: 'ANSWER', line: 1 }]);
    const t = ports(h.device);
    let reconciled = 0;
    const port: DeliveryPort = { uploadPdf: t.port.uploadPdf, reconcile: async () => { reconciled++; return 'unknown'; } };
    const d = createDeliveryCoordinator({ engine: h.engine, responses: h.responses, port, render: renderResponsePdf });
    // First response's upload is ambiguous; the PC locks before the second is attempted.
    t.set('unknown-error');
    const ac = new AbortController();
    const lockingPort: DeliveryPort = { ...port, uploadPdf: async (q, s) => { try { return await port.uploadPdf(q, s); } finally { await h.lock.pcLock(); } } };
    const d1 = createDeliveryCoordinator({ engine: h.engine, responses: h.responses, port: lockingPort, render: renderResponsePdf });
    // #15: the lock commits inside the port call, while the upload is still running from the coordinator's view,
    // so the running upload is stopped and its ambiguous outcome is reported 'held-locked' (was
    // 'needs-reconciliation'); either way the entry is 'delivery-unknown', held, never retried.
    assert.deepEqual((await d1.deliverPending(ac.signal)).map((x) => x.status), ['held-locked', 'abandoned-locked']);
    assert.equal((await h.engine.ledger.list(['delivery-unknown'])).length, 1);
    t.set('ok');
    assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['held-locked']);
    assert.equal(reconciled, 0, 'nothing is reconciled while locked');
    assert.equal(t.sent.length, 1);
    await h.lock.pcExamLock(new Date(Date.UTC(2027, 0, 1)));
    assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['held-locked']);
    assert.equal(t.sent.length, 1);
  });

  test('an unlock sweep with a recognition failure is incomplete; old ANSWERs never fire, new ones do later', async () => {
    const h = await harness();
    await h.lock.pcLock();
    h.setText(h.maths, 0, QUADRATIC); // written while locked
    assert.deepEqual(await h.cycle(), [{ status: 'locked', scope: 'none', recognitionFailures: [], notes: [], outcomes: [], responses: [], mockRecognition: false }]);
    await h.lock.pcUnlock();
    const l = await h.lock.read();
    assert.equal(l.locked, false);
    h.setRecognitionFailing(true);
    assert.equal(await h.flow.baseline(h.maths, await h.device.exportPages(h.maths), go()), 'recognition-failed');
    h.setRecognitionFailing(false);
    for (const nb of [h.bio, h.control]) assert.equal(await h.flow.baseline(nb, await h.device.exportPages(nb), go()), 'established');
    if (!l.locked) assert.equal(await h.engine.completeBaselineSweepChecked(l.epoch, [...h.names.keys()]), 'missing-baselines');
    // Later processing of the maths notebook: the first look is a baseline (no answer, no model call).
    const [r] = await h.write(h.maths, 0, QUADRATIC);
    assert.equal(r!.outcomes.length, 0);
    assert.ok(r!.notes.some((n) => n.type === 'baseline-established'));
    assert.equal(h.calls().length, 0);
    const [r2] = await h.write(h.maths, 0, [...QUADRATIC, { text: 'What is 3 + 4?', line: 5 }, { text: 'ANSWER', line: 6 }]);
    assert.deepEqual(r2!.outcomes.map((o) => o.status), ['composed']);
    assert.equal(h.calls().length, 1);
  });

  test('a baseline refuses incomplete enumeration (pages of another notebook mixed in) and cancellation', async () => {
    const h = await harness();
    h.setText(h.maths, 0, QUADRATIC);
    const mixed = [...await h.device.exportPages(h.maths), ...await h.device.exportPages(h.bio)];
    assert.equal(await h.flow.baseline(h.maths, mixed, go()), 'recognition-failed');
    assert.equal(await h.flow.baseline(h.maths, await h.device.exportPages(h.maths), AbortSignal.abort()), 'recognition-failed');
  });

  test('an unreadable question gets one clarification without calling the model', async () => {
    const h = await harness();
    const [r] = await h.write(h.maths, 0, [{ text: 'wh?t ?s th?', confidence: 0.3 }, { text: 'ANSWER', line: 1 }]);
    assert.deepEqual(r!.outcomes.map((o) => o.status), ['unreadable']);
    assert.equal(h.calls().length, 0);
    assert.match(renderPlainText(r!.responses[0]!), /could not be read reliably/);
    assert.deepEqual((await h.delivery.deliverPending(new AbortController().signal)).map((x) => x.status), ['delivered']);
  });

  test('context intelligence: material gaps get one clarification without a model call; values reach the model as labelled data', async () => {
    const h = await harness();
    const [r] = await h.write(h.maths, 0, [{ text: 'v = 3 m/s', line: 0 }, { text: 'v = 5 m/s', line: 1 }, { text: 'Find the kinetic energy of 2 kg', line: 2 }, { text: 'ANSWER', line: 3 }]);
    assert.deepEqual(r!.outcomes.map((o) => o.status), ['clarification']);
    assert.equal(h.calls().length, 0, 'no model call, nothing guessed');
    assert.match(renderPlainText(r!.responses[0]!), /"v" has more than one value/);
    assert.deepEqual((await h.delivery.deliverPending(go())).map((x) => x.status), ['delivered']);

    // Values from an earlier page are offered to the model with provenance; crossed-out lines are not.
    h.setText(h.bio, 0, [{ text: 'm = 2 kg', line: 0 }]);
    const [r2] = await h.write(h.bio, 1, [{ text: '~~a = 9 m/s^2~~', line: 0 }, { text: 'a = 3 m/s^2', line: 1 }, { text: 'Find the force on the mass', line: 2 }, { text: 'ANSWER', line: 3 }]);
    assert.deepEqual(r2!.outcomes.map((o) => o.status), ['composed']);
    const sent = h.calls()[0]![1]!.content;
    assert.match(sent, /m = 2 kg \(earlier-page\)/);
    assert.match(sent, /notes analysis/);
    assert.doesNotMatch(sent, /a = 9/);
  });

  test('uncertainty that cannot change the answer is answered with a warning', async () => {
    const h = await harness();
    const [r] = await h.write(h.bio, 0, [
      { text: 'Explain why the leaves of a plant', line: 0 }, { text: 'look grenn in sunlight', confidence: 0.5, line: 1 },
      { text: 'and what pigment is involved', line: 2 }, { text: 'in photosynthesis please', line: 3 }, { text: 'ANSWER', line: 4 },
    ]);
    assert.deepEqual(r!.outcomes.map((o) => o.status), ['composed']);
    assert.ok(r!.responses[0]!.warnings.some((w) => /low confidence/.test(w)));
    assert.match(renderPlainText(r!.responses[0]!), /grenn in sunlight  \(uncertain\)/);
  });

  test('conversation history stays within its notebook', async () => {
    const h = await harness({ memory: true });
    const q1 = [{ text: 'SYNTHETIC-MATHS-QUESTION', line: 0 }, { text: 'ANSWER', line: 1 }];
    await h.write(h.maths, 0, q1);
    await h.write(h.bio, 0, [{ text: 'What is osmosis?', line: 0 }, { text: 'ANSWER', line: 1 }]);
    assert.doesNotMatch(h.calls()[1]![1]!.content, /SYNTHETIC-MATHS-QUESTION/);
    await h.write(h.maths, 0, [...q1, { text: 'follow-up', line: 3 }, { text: 'ANSWER', line: 4 }]);
    assert.match(h.calls()[2]![1]!.content, /SYNTHETIC-MATHS-QUESTION/);
  });

  test('concurrent requests: a second handle or baseline is refused as busy; one delivery pass at a time', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const slow: LlmProvider = { name: 'slow', local: true, complete: async () => { await gate; return JSON_REPLY; } };
    const h = await harness({ llm: slow });
    h.setText(h.maths, 0, QUADRATIC);
    const pages = await h.device.exportPages(h.maths);
    const first = h.flow.handle(h.maths, pages, new AbortController().signal);
    assert.equal((await h.flow.handle(h.maths, pages, new AbortController().signal)).status, 'busy');
    assert.equal(await h.flow.baseline(h.maths, pages, new AbortController().signal), 'busy');
    release();
    assert.deepEqual((await first).outcomes.map((o) => o.status), ['composed']);
    const [a, b] = await Promise.all([h.delivery.deliverPending(new AbortController().signal), h.delivery.deliverPending(new AbortController().signal)]);
    assert.equal(a!.length + b!.length, 1);
    assert.equal(h.device.uploads.length, 1);
  });
});
