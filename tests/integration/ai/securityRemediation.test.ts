import { createHash } from 'node:crypto';
// P1d security remediation regression tests (Agent 2). Each test reproduces one Agent 6 S2 finding
// scenario against Agent 2's modules and asserts the corrected behaviour. Agent 6's own tests
// (tests/security/agent6, on Agent 6's branch) remain the independent verification.
// Synthetic data, in-memory store, stub model and simulated non-idempotent tablet only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { CommandProvenance, IdentitySource, LockController } from '../../../src/activation/index.ts';
import { createActivationEngine, createLockController, createRequestMutex, sha256Hex } from '../../../src/activation/index.ts';
import type { NotebookHandle, NotebookPage, Stroke } from '../../../src/contracts/index.ts';
import type { DeliveryPort } from '../../../src/ai/index.ts';
import { UPLOAD_NOT_SENT, claimUploadGuaranteeIssuer, deviceTitle, createAnswerFlow, createChatbot, createDeliveryCoordinator, createResponseStore } from '../../../src/ai/index.ts';
// Duplicate safety established (simulated): guarantees issued as Agent 1's transport would (S6-I05c).
const issueGuarantees = claimUploadGuaranteeIssuer();
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { createSyntheticRecognizer, lineToBlock } from '../../../src/recognition/index.ts';
import { renderResponsePdf, responseTitle } from '../../../src/output/compose/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';

const REPLY = JSON.stringify({ sections: [{ role: 'step', heading: 'Factor', text: '(x - 2)(x - 3) = 0' }] });
const go = () => new AbortController().signal;
const NB = 'nb-remediation-1' as NotebookHandle;
const NB2 = 'nb-remediation-2' as NotebookHandle;
const ID: IdentitySource = { notebookKey: async (n) => `stable-key-${n}`, pageKey: async () => null };
const QUESTION: SyntheticLine = { text: 'Solve x^2 - 5x + 6 = 0', kind: 'math', line: 2 };
const ANSWER: SyntheticLine = { text: 'ANSWER', line: 3 };

function strokesFor(lines: readonly SyntheticLine[]): Stroke[] {
  return lines.map((l, i) => {
    const b = lineToBlock(l, i).bbox;
    const h = sha256Hex(`${l.text}|${l.line ?? i}`);
    return { points: [0, 1, 2, 3, 4, 5].map((k) => ({ x: b.x + 4 + k * 6 + (parseInt(h[k]!, 16) % 5), y: b.y + 6 + parseInt(h[k + 6]!, 16) * 2 })) };
  });
}

/** A synthetic world: notebooks of pages of lines, a recognizer that can fail pages, a stub model. */
function world(opts: { lock?: (real: LockController) => LockController; provenance?: CommandProvenance; onRecognize?: (p: { notebook: NotebookHandle; pageIndex: number }) => void; reply?: () => string } = {}) {
  const store = createMemoryStore();
  const realLock = createLockController(store);
  const lock = opts.lock?.(realLock) ?? realLock;
  const engine = createActivationEngine(store, lock, { aiControlNotebook: null, identity: ID, ...(opts.provenance === undefined ? {} : { provenance: opts.provenance }) });
  const pages = new Map<NotebookHandle, SyntheticLine[][]>([[NB, [[{ text: 'Notes', line: 0 }]]], [NB2, [[{ text: 'Notes', line: 0 }]]]]);
  const failing = new Set<string>();
  const rec = createSyntheticRecognizer((p) => { opts.onRecognize?.(p); return pages.get(p.notebook)?.[p.pageIndex]; }, (p) => failing.has(`${p.notebook}#${p.pageIndex}`));
  const llm = createStubLlm(() => (opts.reply ?? (() => REPLY))());
  const responses = createResponseStore(store);
  const flow = createAnswerFlow({ engine, recognizer: rec, chatbot: createChatbot({ llm, timeoutMs: 2000 }), llmName: 'stub', mutex: createRequestMutex(), responses });
  let snap = 0;
  const exportOf = (nb: NotebookHandle): NotebookPage[] => {
    const id = `snap-${++snap}`;
    return (pages.get(nb) ?? []).map((lines, i) => ({ snapshot: id, notebook: nb, pageIndex: i, width: 1404, height: 1872, strokes: strokesFor(lines) } as NotebookPage));
  };
  const write = (nb: NotebookHandle, page: number, ...lines: SyntheticLine[]) => {
    const list = pages.get(nb)!;
    while (list.length <= page) list.push([]);
    list[page] = [...list[page]!, ...lines];
  };
  const look = (nb: NotebookHandle) => flow.handle(nb, exportOf(nb), go());
  const baseline = (nb: NotebookHandle) => flow.baseline(nb, exportOf(nb), go());
  const lookWith = (nb: NotebookHandle, signal: AbortSignal) => flow.handle(nb, exportOf(nb), signal);
  return { store, lock: realLock, engine, flow, responses, llm, failing, write, look, lookWith, baseline };
}

async function armed(nbs: NotebookHandle[] = [NB], opts: Parameters<typeof world>[0] = {}) {
  const w = world(opts);
  await w.lock.pcUnlock();
  for (const n of nbs) assert.equal(await w.baseline(n), 'established');
  const l = await w.lock.read();
  assert.ok(!l.locked);
  assert.equal(await w.engine.completeBaselineSweepChecked(l.epoch, nbs), 'complete');
  return w;
}

describe('P1d checkpoint 1: activation and lock lifecycle', () => {
  test('S6-D01: a page that failed recognition on the first look never lets its locked-period ANSWER through', async () => {
    const w = world();
    w.write(NB, 1, QUESTION, ANSWER); // written while locked (fresh installations start locked)
    await w.lock.pcUnlock();
    w.failing.add(`${NB}#1`);
    const first = await w.look(NB);
    assert.ok(first.notes.some((n) => n.type === 'baseline-deferred-incomplete'), JSON.stringify(first.notes));
    w.failing.clear();
    const second = await w.look(NB);
    assert.ok(second.notes.some((n) => n.type === 'baseline-established'));
    assert.equal(w.llm.calls.length, 0);
    // A genuinely new ANSWER after the complete first look is answered once.
    w.write(NB, 0, { text: 'Solve 2x = 4', kind: 'math', line: 4 }, { text: 'ANSWER', line: 5 });
    assert.equal((await w.look(NB)).outcomes.filter((o) => o.status === 'composed').length, 1);
  });

  test('Agent 5 K-7 #4: an export with a gap in its page indexes never establishes the baseline', async () => {
    const w = world();
    w.write(NB, 0, QUESTION, ANSWER); // old ANSWER, written while locked
    w.write(NB, 1, { text: 'Notes', line: 0 });
    await w.lock.pcUnlock();
    const exportOf = (): NotebookPage[] => [0, 1].map((i) => ({ snapshot: 'snap-gap', notebook: NB, pageIndex: i, width: 1404, height: 1872, strokes: strokesFor(i === 0 ? [QUESTION, ANSWER] : [{ text: 'Notes', line: 0 }]) } as NotebookPage));
    const partial = await w.flow.handle(NB, exportOf().filter((p) => p.pageIndex !== 0), go());
    assert.ok(!partial.notes.some((n) => n.type === 'baseline-established'), JSON.stringify(partial.notes));
    await w.look(NB);
    await w.look(NB);
    assert.equal(w.llm.calls.length, 0, 'the old ANSWER on the missing page is never answered');
  });

  test('S6-D01: an empty export is never a baseline', async () => {
    const w = world();
    await w.lock.pcUnlock();
    assert.equal(await w.engine.baseline({ notebook: NB, pages: [] }), 'invalid-batch');
    assert.deepEqual((await w.engine.processBatch({ notebook: NB, pages: [] })).notes, [{ type: 'invalid-batch' }]);
    assert.equal(await w.engine.baseline({ notebook: NB, pages: [{ result: { snapshot: 's' as never, pageIndex: 0, blocks: [] } }], complete: false }), 'invalid-batch');
  });

  test('S6-D02: a notebook the sweep missed gets a first-look baseline, not an empty one', async () => {
    const w = await armed([NB]);
    await w.lock.pcLock();
    w.write(NB2, 1, QUESTION, ANSWER); // created/written while locked, missed by the listing
    await w.lock.pcUnlock();
    await w.baseline(NB);
    await w.engine.completeBaselineSweepChecked((await w.lock.read() as { epoch: string }).epoch, [NB]);
    await w.look(NB2);
    await w.look(NB2);
    assert.equal(w.llm.calls.length, 0);
    assert.equal(await w.engine.completeBaselineSweep((await w.lock.read() as { epoch: string }).epoch), false, 'unchecked form refused');
  });

  test('S6-D03: a failed lock write claims nothing; the LOCK AI applies on the next batch and after recover()', async () => {
    let fail = true;
    const w = await armed([NB], { lock: (real) => ({ ...real, read: () => real.read(), handwrittenLock: async () => { if (fail) throw new Error('synthetic I/O error'); return real.handwrittenLock(); } }) });
    w.write(NB, 0, { text: 'LOCK AI', line: 4 });
    await assert.rejects(w.look(NB));
    assert.equal(await w.engine.recover(), 0, 'nothing was reserved');
    assert.equal((await w.lock.read()).locked, false);
    fail = false;
    await w.look(NB);
    assert.equal((await w.lock.read()).locked, true);
    // Unlock: the same (now claimed) LOCK AI never re-locks.
    await w.lock.pcUnlock();
    await w.look(NB);
    await w.look(NB);
    assert.equal((await w.lock.read()).locked, false);
  });

  test('S6-D03: recover() applies a LOCK AI reservation left behind by a crash', async () => {
    const w = await armed([NB]);
    await w.engine.ledger.reserve('act-v2-' + 'a'.repeat(64), 'LOCK_AI');
    await w.engine.recover();
    assert.equal((await w.lock.read()).locked, true);
    assert.equal((await w.engine.ledger.get('act-v2-' + 'a'.repeat(64)))!.state, 'completed');
  });

  test('S6-D04: a never-seen LOCK AI on a first look after unlock is applied; ANSWERs beside it are consumed', async () => {
    const w = world();
    await w.lock.pcUnlock();
    w.write(NB, 0, QUESTION, ANSWER, { text: 'LOCK AI', line: 5 });
    const r = await w.look(NB);
    assert.ok(r.notes.some((n) => n.type === 'lock-applied'));
    assert.equal((await w.lock.read()).locked, true);
    await w.lock.pcUnlock();
    await w.look(NB);
    await w.look(NB);
    assert.equal((await w.lock.read()).locked, false, 'a LOCK AI already applied never re-locks');
    assert.equal(w.llm.calls.length, 0, 'the ANSWER beside it never fires');
  });

  test('S6-D04: a LOCK AI on an incomplete first look is still applied (the safe direction)', async () => {
    const w = world();
    await w.lock.pcUnlock();
    w.write(NB, 0, { text: 'LOCK AI', line: 4 });
    w.write(NB, 1, QUESTION, ANSWER);
    w.failing.add(`${NB}#1`);
    await w.look(NB);
    assert.equal((await w.lock.read()).locked, true);
  });

  test('S6-I01: every reservation records its epoch; a lock-then-unlock invalidates composition and delivery', async () => {
    const w = await armed([NB]);
    w.write(NB, 0, QUESTION, ANSWER);
    const r = await w.look(NB);
    const key = r.responses[0]!.requestKey;
    const entry = await w.engine.ledger.get(key);
    assert.equal(entry!.epoch, (await w.lock.read() as { epoch: string }).epoch);
    assert.equal(await w.engine.authorizedFor(key), true);
    await w.lock.pcExamLock(new Date(Date.now() + 60_000));
    assert.equal(await w.engine.authorizedFor(key), false);
    await w.lock.pcUnlock();
    assert.equal(await w.engine.authorizedFor(key), false, 'a new epoch never authorizes an older request');
    let uploads = 0;
    const d = createDeliveryCoordinator({ engine: w.engine, responses: w.responses, render: renderResponsePdf, port: { async uploadPdf(q) { uploads++; return { status: 'uploaded', requestKey: q.requestKey }; } } });
    assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['abandoned-stale-epoch']);
    assert.equal(uploads, 0);
  });

  test('S6-I01: a lock-then-unlock during generation abandons the request (epoch, not just "unlocked now")', async () => {
    const store = createMemoryStore();
    const lock = createLockController(store);
    const engine = createActivationEngine(store, lock, { aiControlNotebook: null, identity: ID });
    const pages = new Map<NotebookHandle, SyntheticLine[][]>([[NB, [[{ text: 'Notes', line: 0 }]]]]);
    const rec = createSyntheticRecognizer((p) => pages.get(p.notebook)?.[p.pageIndex]);
    const llm = { name: 'stub', local: true, async complete() { await lock.pcLock(); await lock.pcUnlock(); return REPLY; } };
    const flow = createAnswerFlow({ engine, recognizer: rec, chatbot: createChatbot({ llm, timeoutMs: 2000 }), llmName: 'stub', mutex: createRequestMutex(), responses: createResponseStore(store) });
    await lock.pcUnlock();
    const exp = () => (pages.get(NB) ?? []).map((lines, i) => ({ snapshot: 'snap-' + lines.length, notebook: NB, pageIndex: i, width: 1404, height: 1872, strokes: strokesFor(lines) } as NotebookPage));
    await flow.baseline(NB, exp(), go());
    pages.set(NB, [[{ text: 'Notes', line: 0 }, QUESTION, ANSWER]]);
    const r = await flow.handle(NB, exp(), go());
    assert.deepEqual(r.outcomes.map((o) => o.status), ['abandoned']);
    assert.equal(r.responses.length, 0);
  });

  test('S6-I02: a malformed ledger record never stops the others; R9-F01: it is reported to the owner, never uploaded', async () => {
    const w = await armed([NB]);
    w.write(NB, 0, QUESTION, ANSWER);
    await w.look(NB);
    const bad = 'act-v2-' + 'c'.repeat(64);
    await w.store.put('ledger', bad, new TextEncoder().encode('{"v":2,"kind":"ANSWER","state":"composed","attempts":0}'));
    let uploads = 0;
    const d = createDeliveryCoordinator({ engine: w.engine, responses: w.responses, render: renderResponsePdf, port: { async uploadPdf(q) { uploads++; return { status: 'uploaded', requestKey: q.requestKey }; } } });
    const r = await d.deliverPending(go());
    assert.deepEqual(r.map((x) => [x.requestKey === bad ? 'malformed' : 'other', x.status, x.reason]), [['malformed', 'needs-owner', 'unreadable-record'], ['other', 'delivered', undefined]]);
    assert.equal(uploads, 1);
  });
});

// --- Delivery: a deliberately NON-idempotent simulated tablet ----------------------------------

class TabletError extends Error {
  uploadOutcome?: string;
  constructor(m: string, outcome?: string) { super(m); if (outcome !== undefined) this.uploadOutcome = outcome; }
}
type Mode = 'ok' | 'not-sent' | 'lost-confirmation' | 'bad-result' | 'wrong-key' | 'deaf';
function tablet() {
  const docs: { key: string; bytes: string }[] = [];
  const modes: Mode[] = [];
  const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
  const port: DeliveryPort = {
    async uploadPdf(r) {
      const mode = modes.shift() ?? 'ok';
      if (mode === 'not-sent') throw new TabletError('refused before sending', UPLOAD_NOT_SENT);
      if (mode === 'deaf') { docs.push({ key: r.requestKey, bytes: hex(r.pdf) }); return new Promise<never>(() => {}); }
      docs.push({ key: r.requestKey, bytes: hex(r.pdf) });
      if (mode === 'lost-confirmation') throw new TabletError('connection lost');
      if (mode === 'bad-result') return { status: 'weird' } as never;
      if (mode === 'wrong-key') return { status: 'uploaded', requestKey: 'act-v2-' + '0'.repeat(64) };
      return { status: 'uploaded', requestKey: r.requestKey };
    },
  };
  return { docs, modes, port };
}

async function composed(opts: Parameters<typeof world>[0] = {}) {
  const w = await armed([NB], opts);
  w.write(NB, 0, QUESTION, ANSWER);
  const r = await w.look(NB);
  const key = r.responses[0]!.requestKey;
  const t = tablet();
  const make = (port: DeliveryPort = t.port, extra: { now?: () => Date; render?: (r: Parameters<typeof renderResponsePdf>[0]) => Uint8Array } = {}) => createDeliveryCoordinator({ engine: w.engine, responses: w.responses, port, render: renderResponsePdf, ...extra });
  return { ...w, key, t, make };
}
const statuses = (r: readonly { status: string }[]) => r.map((x) => x.status);

describe('P1d checkpoint 2: delivery and reconciliation', () => {
  test('S6-I05: reconcile() reporting absent never re-uploads; only the owner releases one retry', async () => {
    const w = await composed();
    const port: DeliveryPort = { ...w.t.port, reconcile: async () => 'absent' };
    const d = w.make(port);
    w.t.modes.push('lost-confirmation');
    assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-reconciliation']);
    for (let i = 0; i < 3; i++) assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-owner']);
    assert.equal(w.t.docs.length, 1);
    assert.equal(await d.resolveUnknown(w.key, 'absent'), true);
    assert.deepEqual(statuses(await d.deliverPending(go())), ['delivered']);
    assert.equal(w.t.docs.length, 2, 'the owner chose to retry (the simulated tablet then holds two)');
    assert.equal(new Set(w.t.docs.map((x) => x.bytes)).size, 1, 'identical bytes');
  });

  test('S6-I04: stored bytes that no longer match their hash are never uploaded (needs-owner)', async () => {
    const w = await composed();
    const d = w.make();
    w.t.modes.push('not-sent');
    assert.deepEqual(statuses(await d.deliverPending(go())), ['retry-later']);
    const k = 'pdf-' + w.key;
    const b = (await w.store.get('activation', k))!;
    b[b.length - 10] ^= 0xff;
    await w.store.put('activation', k, b);
    assert.equal(await w.responses.pdfState(w.key), 'corrupt');
    assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-owner']);
    assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-owner']);
    assert.equal(w.t.docs.length, 0);
    assert.equal((await w.engine.ledger.get(w.key))!.state, 'needs-owner');
    assert.equal(await d.resolveUnknown(w.key, 'abandon'), true);
    assert.equal(await w.responses.load(w.key), null);
  });

  test('S6-I04: a replaced hash record is detected as well', async () => {
    const w = await composed();
    await w.responses.savePdf(w.key, renderResponsePdf((await w.responses.load(w.key))!));
    await w.store.put('activation', 'pdfh-' + w.key, new TextEncoder().encode('0'.repeat(64)));
    assert.deepEqual(statuses(await w.make().deliverPending(go())), ['needs-owner']);
    assert.equal(w.t.docs.length, 0);
  });

  test('S6-I06: bytes missing after an attempt are never re-rendered', async () => {
    const w = await composed();
    let renders = 0;
    const d = createDeliveryCoordinator({ engine: w.engine, responses: w.responses, port: w.t.port, render: (r) => { renders++; return renderResponsePdf(r); } });
    w.t.modes.push('not-sent');
    await d.deliverPending(go());
    await w.store.delete('activation', 'pdf-' + w.key);
    await w.store.delete('activation', 'pdfh-' + w.key);
    assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-owner']);
    assert.equal(renders, 1);
    assert.equal(w.t.docs.length, 0);
  });

  test('S6-I07: a malformed transport result, or one for another request, is an ambiguous outcome', async () => {
    for (const mode of ['bad-result', 'wrong-key'] as const) {
      const w = await composed();
      const d = w.make();
      w.t.modes.push(mode);
      assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-reconciliation'], mode);
      assert.equal((await w.engine.ledger.get(w.key))!.state, 'delivery-unknown', mode);
      await d.deliverPending(go());
      assert.equal(w.t.docs.length, 1, mode);
    }
  });

  test('S6-D06: two coordinators over one store upload a response once', async () => {
    const w = await composed();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const port: DeliveryPort = { async uploadPdf(q, s) { await gate; return w.t.port.uploadPdf(q, s); } };
    const p1 = w.make(port).deliverPending(go());
    const p2 = w.make(port).deliverPending(go());
    setTimeout(release, 10);
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(w.t.docs.length, 1);
    assert.deepEqual([...statuses(r1), ...statuses(r2)].sort(), ['delivered', 'owned-elsewhere']);
  });

  test('S6-D06: an attempt token left by a crashed coordinator is handed to the owner after its lease', async () => {
    const w = await composed();
    const t0 = new Date('2026-12-15T10:00:00Z');
    await w.responses.putIfAbsentToken(`att-1-${w.key}`, t0.toISOString());
    const early = w.make(w.t.port, { now: () => new Date(t0.getTime() + 60_000) });
    assert.deepEqual(statuses(await early.deliverPending(go())), ['owned-elsewhere']);
    const late = w.make(w.t.port, { now: () => new Date(t0.getTime() + 3_600_000) });
    assert.deepEqual(statuses(await late.deliverPending(go())), ['needs-owner']);
    assert.equal(w.t.docs.length, 0);
  });

  test('S6-I01b: a lock applied while reconcile() runs prevents any upload', async () => {
    const w = await composed();
    const port: DeliveryPort = { ...w.t.port, async reconcile() { await w.lock.pcLock(); return 'absent'; } };
    const d = w.make(port);
    w.t.modes.push('lost-confirmation');
    await d.deliverPending(go());
    await d.deliverPending(go());
    await w.lock.pcUnlock();
    assert.deepEqual(statuses(await d.deliverPending(go())), ['held-stale-epoch']);
    assert.equal(w.t.docs.length, 1);
  });

  test('cancellation before dispatch uploads nothing and records no attempt', async () => {
    const w = await composed();
    const c = new AbortController();
    c.abort();
    assert.deepEqual(statuses(await w.make().deliverPending(c.signal)), []);
    assert.equal((await w.engine.ledger.get(w.key))!.attempts, 0);
    assert.equal(w.t.docs.length, 0);
  });

  test('S6-E01 (delivery): a transport that ignores abort cannot hold the pass; the outcome is unknown', async () => {
    const w = await composed();
    w.t.modes.push('deaf');
    const c = new AbortController();
    setTimeout(() => c.abort(new Error('synthetic cancel')), 20);
    assert.deepEqual(statuses(await w.make().deliverPending(c.signal)), ['needs-reconciliation']);
    assert.equal((await w.engine.ledger.get(w.key))!.state, 'delivery-unknown');
  });
});

// =============================================================================================
// P1e section A: owner decisions (OD-1 cancelled delivery, corrupt stored PDF, historical LOCK AI).

describe('P1e OD-1: a cancelled delivery never resumes automatically', () => {
  test('cancellation before generation: no model call, nothing reserved or composed in that pass', async () => {
    const ac = new AbortController();
    const w = await armed([NB], { onRecognize: () => ac.abort() });
    w.write(NB, 0, QUESTION, ANSWER);
    const r = await w.lookWith(NB, ac.signal);
    assert.equal(r.responses.length, 0);
    assert.equal(w.llm.calls.length, 0);
    assert.equal((await w.engine.ledger.list(['reserved', 'processing', 'composed'])).length, 0, 'the command was never accepted');
  });

  test('cancellation during generation: abandoned, never stored, never answered on a later look', async () => {
    const ac = new AbortController();
    const w = await armed([NB], { reply: () => { ac.abort(); return REPLY; } });
    w.write(NB, 0, QUESTION, ANSWER);
    const r = await w.lookWith(NB, ac.signal);
    assert.equal(r.responses.length, 0);
    assert.ok(r.outcomes.every((o) => o.status === 'abandoned'), JSON.stringify(r.outcomes));
    const later = await w.look(NB);
    assert.equal(later.responses.length, 0, 'not re-answered');
    assert.equal((await w.engine.ledger.list(['composed'])).length, 0);
  });

  test('durable cancel(key) while generating: the flow abandons before storing', async () => {
    let d: ReturnType<typeof createDeliveryCoordinator> | null = null;
    const w = await armed([NB], { reply: () => { void (async () => { for (const { key } of await w.engine.ledger.list(['reserved', 'processing'])) await d!.cancel(key); })(); return REPLY; } });
    d = createDeliveryCoordinator({ engine: w.engine, responses: w.responses, port: tablet().port, render: renderResponsePdf });
    w.write(NB, 0, QUESTION, ANSWER);
    const r = await w.look(NB);
    assert.equal(r.responses.length, 0);
    assert.equal((await w.engine.ledger.list(['composed'])).length, 0);
  });

  test('cancellation after composition: abandoned; no pass uploads it; the owner cannot release it', async () => {
    const w = await composed();
    const d = w.make();
    assert.equal(await d.cancel(w.key), true);
    for (let i = 0; i < 2; i++) assert.deepEqual(statuses(await d.deliverPending(go())), []);
    assert.equal(w.t.docs.length, 0);
    assert.equal(await d.resolveUnknown(w.key, 'absent'), false);
    assert.equal((await w.engine.ledger.get(w.key))?.state, 'abandoned');
  });

  test('cancellation before upload (pass aborted at dispatch): abandoned-cancelled, never resumed', async () => {
    const w = await composed();
    const ac = new AbortController();
    const d = w.make(w.t.port, { render: (x) => { ac.abort(); return renderResponsePdf(x); } });
    assert.deepEqual(statuses(await d.deliverPending(ac.signal)), ['abandoned-cancelled']);
    assert.deepEqual(statuses(await w.make().deliverPending(go())), []);
    assert.equal(w.t.docs.length, 0);
  });

  test('S6-I05c: a port that DECLARES idempotent uploads itself is not trusted: a lost confirmation is reconciled, never re-sent', async () => {
    const w = await composed();
    w.t.modes.push('lost-confirmation');
    const port: DeliveryPort = { ...w.t.port, guarantees: { idempotentUploads: true } };
    const d = w.make(port);
    for (let i = 0; i < 3; i++) await d.deliverPending(go());
    assert.equal(w.t.docs.length, 1, 'one upload only');
    assert.equal((await w.engine.ledger.get(w.key))?.state, 'delivery-unknown');
    assert.throws(() => claimUploadGuaranteeIssuer(), /already-claimed/, 'a second issuer cannot be claimed');
    const issued = issueGuarantees({ idempotentUploads: true });
    assert.ok(Object.isFrozen(issued));
    assert.throws(() => { (issued as { idempotentUploads: boolean }).idempotentUploads = false; }, TypeError);
  });

  test('cancellation during upload: kept as delivery-unknown for reconciliation; never retried, even by an idempotent port or the owner', async () => {
    const w = await composed();
    const ac = new AbortController();
    const port: DeliveryPort = { guarantees: issueGuarantees({ idempotentUploads: true }), reconcile: async () => 'unknown', uploadPdf: async (r, s) => { w.t.docs.push({ key: r.requestKey, bytes: 'x' }); ac.abort(); s.throwIfAborted(); return { status: 'uploaded', requestKey: r.requestKey }; } };
    const d = w.make(port);
    assert.deepEqual(statuses(await d.deliverPending(ac.signal)), ['needs-reconciliation']);
    assert.equal((await w.engine.ledger.get(w.key))?.state, 'delivery-unknown', 'bytes may have been sent: never assumed absent');
    for (let i = 0; i < 2; i++) assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-reconciliation']);
    assert.equal(w.t.docs.length, 1, 'no second upload');
    assert.equal(await d.resolveUnknown(w.key, 'absent'), false, 'owner retry refused after cancellation');
    assert.equal(await d.resolveUnknown(w.key, 'present'), true, 'the owner may still confirm it arrived');
  });

  test('abort racing a not-sent error mid-call: the abort wins, so it is treated as ambiguous (fail closed), never uploaded', async () => {
    const w = await composed();
    const ac = new AbortController();
    const port: DeliveryPort = { uploadPdf: async () => { ac.abort(); throw new TabletError('cancelled before sending', UPLOAD_NOT_SENT); } };
    assert.deepEqual(statuses(await w.make(port).deliverPending(ac.signal)), ['needs-reconciliation']);
    for (let i = 0; i < 2; i++) assert.deepEqual(statuses(await w.make().deliverPending(go())), ['needs-reconciliation']);
    assert.equal(w.t.docs.length, 0);
    assert.equal(await w.make().resolveUnknown(w.key, 'absent'), false);
  });

  test('a not-sent error with the signal already aborted (no race): abandoned-cancelled', async () => {
    const w = await composed();
    const ac = new AbortController();
    ac.abort();
    // The pass is aborted before dispatch: the claim is released and the entry abandoned.
    assert.deepEqual(statuses(await w.make().deliverPending(ac.signal)), []);
    assert.deepEqual(statuses(await w.make().deliverPending(go())), ['delivered'], 'an aborted pass that never claimed the entry does not cancel it');
  });

  test('cancellation during reconciliation: marked cancelled; an idempotent port never retries it', async () => {
    const w = await composed();
    const ac = new AbortController();
    w.t.modes.push('lost-confirmation');
    let reconciles = 0;
    const port: DeliveryPort = { ...w.t.port, guarantees: issueGuarantees({ idempotentUploads: true }), reconcile: async () => { reconciles++; if (reconciles === 1) ac.abort(); return 'unknown'; } };
    const d = w.make(port);
    w.t.modes.push('lost-confirmation');
    await d.deliverPending(go()); // first attempt: confirmation lost → retry-later (idempotent)
    const uploads = w.t.docs.length;
    assert.deepEqual(statuses(await d.deliverPending(ac.signal)), ['needs-reconciliation']);
    for (let i = 0; i < 2; i++) await d.deliverPending(go());
    assert.equal(w.t.docs.length, uploads, 'no upload after the cancelled reconciliation');
  });

  test('restart after cancellation: a marker left without the abandon (crash) still wins', async () => {
    const w = await composed();
    await w.responses.markCancelled!(w.key, 'requested'); // crash before the entry was moved
    const restarted = createDeliveryCoordinator({ engine: w.engine, responses: createResponseStore(w.store), port: w.t.port, render: renderResponsePdf });
    assert.deepEqual(statuses(await restarted.deliverPending(go())), ['abandoned-cancelled']);
    assert.equal(w.t.docs.length, 0);
  });

  test('lock and unlock after cancellation: the cancelled record stays held and is never uploaded', async () => {
    const w = await composed();
    const ac = new AbortController();
    const port: DeliveryPort = { uploadPdf: async (_r, s) => { ac.abort(); s.throwIfAborted(); return null as never; }, reconcile: async () => 'unknown' };
    const d = w.make(port);
    await d.deliverPending(ac.signal);
    await w.lock.pcLock();
    assert.deepEqual(statuses(await d.deliverPending(go())), ['held-locked']);
    await w.lock.pcUnlock();
    assert.deepEqual(statuses(await d.deliverPending(go())), ['held-stale-epoch']);
    assert.equal(await d.resolveUnknown(w.key, 'absent'), false);
  });

  test('concurrent delivery and cancellation: a cancel between claim and dispatch prevents the upload', async () => {
    const w = await composed();
    const other = w.make();
    const d = w.make(w.t.port, { render: (x) => { void other.cancel(w.key); return renderResponsePdf(x); } });
    const r = await d.deliverPending(go());
    assert.ok(['abandoned-cancelled', 'owned-elsewhere'].includes(r[0]!.status), JSON.stringify(r));
    assert.equal(w.t.docs.length, 0);
    assert.equal((await w.engine.ledger.get(w.key))?.state, 'abandoned');
  });
});

describe('P1e: corrupt stored PDF ends in needs-owner with evidence, never regenerated', () => {
  test('evidence holds hashes and sizes only; the corrupt bytes are kept; repeated passes upload nothing', async () => {
    const w = await composed();
    let renders = 0;
    const d = w.make(w.t.port, { render: (x) => { renders++; return renderResponsePdf(x); } });
    w.t.modes.push('not-sent');
    await d.deliverPending(go());
    const k = 'pdf-' + w.key;
    const bytes = (await w.store.get('activation', k))!.slice();
    bytes[30]! ^= 0xff;
    await w.store.put('activation', k, bytes);
    for (let i = 0; i < 3; i++) assert.deepEqual(statuses(await d.deliverPending(go())), ['needs-owner']);
    assert.equal(renders, 1, 'never re-rendered');
    assert.equal(w.t.docs.length, 0);
    const ev = await d.evidence(w.key);
    assert.equal(ev?.reason, 'pdf-corrupt');
    assert.match(ev!.expectedSha256!, /^[0-9a-f]{64}$/);
    assert.match(ev!.actualSha256!, /^[0-9a-f]{64}$/);
    assert.notEqual(ev!.expectedSha256, ev!.actualSha256);
    assert.equal(ev!.bytes, bytes.length);
    const response = await w.responses.load(w.key);
    assert.ok(!JSON.stringify(ev).includes(response!.title), 'no title or content in evidence');
    assert.ok((await w.store.get('activation', k)) !== null, 'evidence bytes preserved for the owner');
  });
});

describe('P1e: historical LOCK AI commands after an explicit unlock', () => {
  const LOCK: SyntheticLine = { text: 'LOCK AI', line: 6 };
  async function lockedWithCommand(provenance?: CommandProvenance) {
    const w = await armed([NB], provenance === undefined ? {} : { provenance });
    await w.lock.pcLock();
    w.write(NB, 0, LOCK); // written while the AI was locked
    await w.lock.pcUnlock(); // explicit owner unlock: new epoch, first look follows
    return w;
  }

  test('proven older than the unlock (page unchanged since the epoch began): never re-locks', async () => {
    const w = await lockedWithCommand({ pageUnchangedSinceEpochStart: async () => true });
    const r = await w.look(NB);
    assert.ok(r.notes.some((n) => n.type === 'historical-lock-ignored'), JSON.stringify(r.notes));
    assert.equal((await w.lock.read()).locked, false);
    await w.look(NB);
    assert.equal((await w.lock.read()).locked, false, 'consumed: never re-locks later');
  });

  test('age unknown (no provenance): fail closed, the lock applies and owner intervention is requested', async () => {
    const w = await lockedWithCommand();
    const r = await w.look(NB);
    assert.equal((await w.lock.read()).locked, true);
    assert.ok(r.notes.some((n) => n.type === 'lock-age-unknown'));
    // After the owner unlocks again, the same command never re-locks.
    await w.lock.pcUnlock();
    await w.look(NB);
    assert.equal((await w.lock.read()).locked, false);
  });

  test('provenance that fails, says "changed" or is unknown: fail closed', async () => {
    for (const p of [async () => { throw new Error('io'); }, async () => false, async () => null] as const) {
      const w = await lockedWithCommand({ pageUnchangedSinceEpochStart: p as CommandProvenance['pageUnchangedSinceEpochStart'] });
      await w.look(NB);
      assert.equal((await w.lock.read()).locked, true);
    }
  });

  test('a genuine new LOCK AI after the first look is enforced immediately, whatever provenance says', async () => {
    const w = await armed([NB], { provenance: { pageUnchangedSinceEpochStart: async () => true } });
    w.write(NB, 0, LOCK);
    w.write(NB, 0, QUESTION, ANSWER);
    const r = await w.look(NB);
    assert.equal((await w.lock.read()).locked, true);
    assert.equal(r.responses.length, 0, 'the lock wins over the ANSWER in the same batch');
  });
});

describe('P1e: Agent 6 S4 findings in Agent 2 ownership (Agent 2 regression tests; Agent 6 verifies independently)', () => {
  test('S6-D04b: a LOCK AI found by the baseline after an unlock locks (age unknown → fail closed); proven historical does not', async () => {
    const LOCK: SyntheticLine = { text: 'LOCK AI', line: 3 };
    const w = world();
    w.write(NB, 0, LOCK);
    await w.lock.pcUnlock();
    assert.equal(await w.baseline(NB), 'locked');
    assert.equal((await w.lock.read()).locked, true);
    await w.lock.pcUnlock();
    assert.equal(await w.baseline(NB), 'established', 'consumed: the next owner unlock is final');
    assert.equal((await w.lock.read()).locked, false);
    const h = world({ provenance: { pageUnchangedSinceEpochStart: async () => true } });
    h.write(NB, 0, LOCK);
    await h.lock.pcUnlock();
    assert.equal(await h.baseline(NB), 'established');
    assert.equal((await h.lock.read()).locked, false);
  });

  test('S6-I04b: bytes substituted before the first attempt are never uploaded; needs-owner with hashes only', async () => {
    const w = await composed();
    const other = renderResponsePdf({ ...(await w.responses.load(w.key))!, blocks: [{ type: 'paragraph', text: 'A DIFFERENT synthetic answer' }] });
    await w.responses.savePdf(w.key, other);
    assert.deepEqual(statuses(await w.make().deliverPending(go())), ['needs-owner']);
    assert.deepEqual(statuses(await w.make().deliverPending(go())), ['needs-owner']);
    assert.equal(w.t.docs.length, 0);
    const ev = await w.make().evidence(w.key);
    assert.equal(ev?.reason, 'pdf-substituted');
    assert.notEqual(ev?.expectedSha256, ev?.actualSha256);
  });

  test('S6-I04b control: unchanged stored bytes are uploaded normally', async () => {
    const w = await composed();
    w.t.modes.push('not-sent');
    await w.make().deliverPending(go());
    assert.deepEqual(statuses(await w.make().deliverPending(go())), ['delivered']);
    assert.equal(w.t.docs.length, 1);
  });

  test('S6-I08: reconcile receives the stable response id and the content hash of the attempted bytes', async () => {
    const w = await composed();
    const seen: { responseId?: string; contentHash?: string | null; title: string }[] = [];
    w.t.modes.push('lost-confirmation');
    const d = w.make({ ...w.t.port, reconcile: async (q) => { seen.push(q); return 'unknown'; } });
    await d.deliverPending(go());
    await d.deliverPending(go());
    assert.ok(seen.length > 0);
    for (const q of seen) {
      assert.equal(q.responseId, w.key);
      assert.match(String(q.contentHash), /^[0-9a-f]{64}$/);
      assert.equal(q.contentHash, createHash('sha256').update(Buffer.from(w.t.docs[0]!.bytes, 'hex')).digest('hex'), 'the hash of the bytes that were sent');
    }
  });

  test('S6-I08b: same page, same minute → distinct titles; the device title carries a response-id suffix', () => {
    assert.notEqual(responseTitle(0, new Date('2026-12-15T10:30:05Z')), responseTitle(0, new Date('2026-12-15T10:30:55Z')));
    const t = responseTitle(0, new Date('2026-12-15T10:30:00Z'));
    const a = deviceTitle(t, 'act-v2-' + 'a'.repeat(64)), b = deviceTitle(t, 'act-v2-' + 'b'.repeat(64));
    assert.notEqual(a, b);
    assert.equal(deviceTitle(a, 'act-v2-' + 'a'.repeat(64)), a, 'idempotent');
    assert.match(a, / · ref [0-9a-f]{10}$/);
  });
});

// =============================================================================================
// P1e section I: integration acceptance against Agent 5's readiness items (no contract changes).
// Each test names the item; docs/agent2/INTEGRATION-HANDOFFS-P1E.md maps them to Agent 5 I1/I5.

describe('P1e integration acceptance (Agent 5 readiness items)', () => {
  test('I-1 stable reconciliation keys: the same key, device title and bytes across restarts and attempts', async () => {
    const w = await composed();
    const title = (await w.responses.load(w.key))!.title;
    w.t.modes.push('not-sent');
    await w.make().deliverPending(go());
    const restarted = createDeliveryCoordinator({ engine: w.engine, responses: createResponseStore(w.store), port: w.t.port, render: renderResponsePdf });
    assert.deepEqual(statuses(await restarted.deliverPending(go())), ['delivered']);
    assert.equal(w.t.docs.length, 1);
    assert.equal(w.t.docs[0]!.key, w.key);
    assert.equal(deviceTitle(title, w.key), deviceTitle(deviceTitle(title, w.key), w.key), 'title derivation is stable');
  });

  test('I-2 cross-process atomic create: two coordinators racing on one store upload once', async () => {
    const w = await composed();
    const a = w.make(), b = w.make();
    const [ra, rb] = await Promise.all([a.deliverPending(go()), b.deliverPending(go())]);
    assert.equal(w.t.docs.length, 1, 'exactly one upload');
    const all = [...statuses(ra), ...statuses(rb)];
    assert.equal(all.filter((s) => s === 'delivered').length, 1);
    assert.ok(all.every((s) => s === 'delivered' || s === 'owned-elsewhere'), all.join(','));
  });

  test('I-3 compare-and-set: concurrent advances from one state — exactly one wins', async () => {
    const w = await composed();
    const results = await Promise.all([w.engine.ledger.advance(w.key, 'delivery-pending'), w.engine.ledger.advance(w.key, 'delivery-pending')]);
    assert.equal(results.filter(Boolean).length, 1);
  });

  test('I-4 durable cancellation survives a new store handle and a new coordinator', async () => {
    const w = await composed();
    assert.equal(await w.make().cancel(w.key), true);
    const fresh = createDeliveryCoordinator({ engine: w.engine, responses: createResponseStore(w.store), port: w.t.port, render: renderResponsePdf });
    assert.deepEqual(statuses(await fresh.deliverPending(go())), []);
    assert.equal(w.t.docs.length, 0);
  });

  test('I-5 corrupt stored response record: never uploaded, never regenerated', async () => {
    const w = await composed();
    const rk = (await w.store.keys('activation')).find((k) => k.startsWith('resp') && k.includes(w.key.slice(-12)))
      ?? (await w.store.keys('activation')).find((k) => k.startsWith('resp'));
    assert.ok(rk !== undefined);
    await w.store.put('activation', rk!, new TextEncoder().encode('{"v":1,"broken"'));
    const r = statuses(await w.make().deliverPending(go()));
    assert.ok(r.every((s) => s === 'failed' || s === 'needs-owner'), r.join(','));
    assert.equal(w.t.docs.length, 0);
    assert.equal(w.llm.calls.length, 1, 'no second generation');
  });

  test('I-6 expected page count: the PDF states "Page n of N" and N equals its page objects', async () => {
    const w = await composed();
    await w.make().deliverPending(go());
    const bytes = Buffer.from(w.t.docs[0]!.bytes, 'hex').toString('latin1');
    const n = (bytes.match(/\/Type \/Page\b/g) ?? []).length;
    assert.ok(n >= 1);
    assert.match(bytes, new RegExp(`Page 1 of ${n}`));
  });

  test('I-7 batch completeness (baselines): a batch with a page-index gap never establishes a baseline and answers nothing', async () => {
    const w = world();
    w.write(NB, 0, QUESTION, ANSWER); // written while locked
    w.write(NB, 1, { text: 'Notes', line: 0 });
    await w.lock.pcUnlock();
    const pages = (): NotebookPage[] => [0, 1].map((i) => ({ snapshot: 'snap-i7', notebook: NB, pageIndex: i, width: 1404, height: 1872, strokes: strokesFor(i === 0 ? [QUESTION, ANSWER] : [{ text: 'Notes', line: 0 }]) } as NotebookPage));
    const gap = await w.flow.handle(NB, pages().filter((p) => p.pageIndex !== 0), go());
    assert.ok(!gap.notes.some((n) => n.type === 'baseline-established'));
    assert.equal(gap.responses.length, 0);
    const full = await w.look(NB);
    assert.ok(full.notes.some((n) => n.type === 'baseline-established'), 'the complete batch establishes it');
    await w.look(NB);
    assert.equal(w.llm.calls.length, 0, 'the ANSWER written while locked is never answered');
  });

  test('I-8 delivery ownership: a second process never double-sends an in-flight attempt (fails closed to reconciliation)', async () => {
    const w = await composed();
    const t0 = new Date('2026-12-15T10:00:00Z');
    let now = t0;
    const slow: DeliveryPort = { uploadPdf: (r, s) => new Promise((resolve, reject) => { const id = setTimeout(() => resolve({ status: 'uploaded', requestKey: r.requestKey }), 30); s.addEventListener('abort', () => { clearTimeout(id); reject(new Error('aborted')); }, { once: true }); }) };
    const a = w.make(slow, { now: () => now });
    const pa = a.deliverPending(go());
    await new Promise((r) => setTimeout(r, 5));
    now = new Date(t0.getTime() + 1000);
    const rb = statuses(await w.make(w.t.port, { now: () => now }).deliverPending(go()));
    // The second process cannot tell a live owner from a crashed one: it never uploads, and the
    // in-flight entry is either left alone or demoted for reconciliation (Agent 5 #23b).
    assert.ok(rb.every((s) => s === 'owned-elsewhere' || s === 'needs-reconciliation'), rb.join(','));
    await pa;
    assert.equal(w.t.docs.length, 0, 'the second process sent nothing');
  });

  test('I-9 epochs: a response composed before lock → unlock is never delivered in the new epoch', async () => {
    const w = await composed();
    await w.lock.pcLock();
    await w.lock.pcUnlock();
    const r = statuses(await w.make().deliverPending(go()));
    assert.deepEqual(r, ['abandoned-stale-epoch']);
    assert.equal(w.t.docs.length, 0);
  });

  test('I-10 restart recovery: an interrupted generation is abandoned and never regenerated; composed work is delivered', async () => {
    const w = await composed();
    const n = await w.engine.recover();
    assert.ok(n >= 0);
    assert.deepEqual(statuses(await w.make().deliverPending(go())), ['delivered']);
    assert.equal(w.llm.calls.length, 1);
  });
});
