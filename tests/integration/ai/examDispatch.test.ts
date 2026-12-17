// #15 (P0, C3 queue; Codex 2 audit 0561978 §1 exit test and §2): the final lock, epoch, suspension and
// cancellation check is ONE step with the start of every external operation, so nothing STARTS after a lock
// commits. A lock is committed through the store, at each moment Codex 2 named: during the 'processing' journal
// write, the history read, a study call, rendering, the 'delivery-pending' journal write, a retry's journal
// write, a resource-admission wait inside the port, a reconciliation's preparation; and before a restart. Every
// row counts the model, study, device-upload and reconcile starts made AFTER the lock record landed: zero.
// Work already running when the lock commits is told to stop (its signal aborts with a lock-change reason) and a
// possibly sent upload is held for reconciliation, never retried. A durable cancellation written during a
// journal write also wins. With no study service, an exam-preparation request never falls through to chat.
// Positive controls show the same worlds answer and deliver when nothing changes. Synthetic data only;
// in-memory store; nothing is imported from another agent's area.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { IdentitySource } from '../../../src/activation/index.ts';
import { createActivationEngine, createLockController, createRequestMutex, isCancellation, isLockChange } from '../../../src/activation/index.ts';
import type { LlmProvider, NotebookHandle, NotebookPage, PracticeExam, PrivateStore, StudyMode, StudyService } from '../../../src/contracts/index.ts';
import type { ConversationMemory } from '../../../src/context/index.ts';
import type { CancelReason, Chatbot, DeliveryPort } from '../../../src/ai/index.ts';
import { UPLOAD_NOT_SENT, claimUploadGuaranteeIssuer, createAnswerFlow, createChatbot, createDeliveryCoordinator, createResponseStore } from '../../../src/ai/index.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { createSyntheticRecognizer } from '../../../src/recognition/index.ts';
import type { ComposedResponse } from '../../../src/output/compose/index.ts';
import { renderPlainText, renderResponsePdf } from '../../../src/output/compose/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { strokesFor } from '../../fixtures/ai/flowHarness.ts';

const NOW = new Date('2026-12-16T10:00:00Z');
const HOUR = 3_600_000;
const REPLY = JSON.stringify({ sections: [{ role: 'step', heading: 'Factor', text: '(x - 2)(x - 3) = 0' }] });
const NB = 'nb-exam-15' as NotebookHandle;
const ID: IdentitySource = { notebookKey: async (n) => `stable-key-${n}`, pageKey: async () => null };
const QUESTION: SyntheticLine = { text: 'Solve x^2 - 5x + 6 = 0', kind: 'math', line: 2 };
const PAPER: SyntheticLine = { text: 'Practice exam on: quadratics', line: 2 };
const ANSWER: SyntheticLine = { text: 'ANSWER', line: 3 };
const EXAM: PracticeExam = { title: 'Synthetic practice', questions: [{ prompt: 'Solve x^2 - 7x + 12 = 0.', answer: 'x = 3 or x = 4', explanation: 'Factor it.', topic: 'quadratics', difficulty: 2 }] };
const go = () => new AbortController().signal;
const dec = (b: Uint8Array) => new TextDecoder().decode(b);
/** Guarantees a transport may only receive from the issuer (one per process: this file's). */
const issueGuarantees = claimUploadGuaranteeIssuer();

/** Every way the AI stops answering: PC lock, exam lock, D5 suspension, handwritten lock, and a lock then unlock (new epoch). */
const KINDS = ['pcLock', 'pcExamLock', 'suspend', 'handwrittenLock', 'lock-unlock'] as const;
type LockKind = (typeof KINDS)[number];
/** Waits until `signal` aborts or `ms` pass (a call that is running). */
const running = (signal: AbortSignal, ms = 300) => new Promise<void>((resolve) => {
  const t = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
});

interface Start { readonly afterLock: boolean; readonly signal: AbortSignal | undefined }

/**
 * `llmAdmit` / `studyAdmit`: a resource admission wait in front of the model or study backend; the governor then
 * re-checks its caller's signal, so the backend is never reached once it aborted (Agent 7's re-check).
 * `rawChatbot`: a chatbot that reports a stop with its signal's own reason instead of ChatError 'cancelled'.
 * `deafChatbot`: a chatbot that runs this hook, then answers whatever its signal says (it never checks it).
 */
async function world(o: { mode?: StudyMode; study?: 'spy' | 'none'; history?: boolean; llm?: (signal: AbortSignal) => Promise<void>; studyRun?: (signal: AbortSignal) => Promise<void>; llmAdmit?: (signal: AbortSignal) => Promise<void>; studyAdmit?: (signal: AbortSignal) => Promise<void>; rawChatbot?: boolean; deafChatbot?: (signal: AbortSignal) => Promise<void>; device?: (signal: AbortSignal | undefined) => Promise<'ok' | 'not-sent' | 'ambiguous'> } = {}) {
  const base = createMemoryStore();
  /** Set once a lock record written AFTER arming has landed: the lock is committed. */
  let armed = false;
  let committed = false;
  const putHooks: ((ns: string, key: string, value: Uint8Array) => Promise<void>)[] = [];
  const getHooks: ((ns: string, key: string) => Promise<void>)[] = [];
  const store: PrivateStore = {
    async get(ns, key) { for (const h of [...getHooks]) await h(ns, key); return base.get(ns, key); },
    keys: (ns) => base.keys(ns), delete: (ns, k) => base.delete(ns, k), putIfAbsent: (ns, k, v) => base.putIfAbsent(ns, k, v),
    async put(ns, key, value) {
      await base.put(ns, key, value);
      if (ns === 'lock' && armed) committed = true;
      for (const h of [...putHooks]) await h(ns, key, value);
    },
  };
  const lock = createLockController(store, () => NOW);
  const engine = createActivationEngine(store, lock, { aiControlNotebook: null, identity: ID });
  const starts = { llm: [] as Start[], study: [] as Start[], device: [] as Start[], reconcile: [] as Start[] };
  const llm: LlmProvider = {
    name: 'spy', local: true,
    async complete(_m, _o, signal) {
      if (o.llmAdmit !== undefined) { await o.llmAdmit(signal); signal.throwIfAborted(); }
      starts.llm.push({ afterLock: committed, signal }); await o.llm?.(signal); signal.throwIfAborted(); return REPLY;
    },
  };
  const study: StudyService = {
    summarize: async () => '', studyGuide: async () => '', flashcards: async () => [], weakTopics: async () => [],
    record: async () => { throw new Error('learning memory must not be used'); },
    async practiceExam(_topics, signal) {
      if (o.studyAdmit !== undefined) { await o.studyAdmit(signal); signal.throwIfAborted(); }
      starts.study.push({ afterLock: committed, signal }); await o.studyRun?.(signal); signal.throwIfAborted(); return EXAM;
    },
  };
  let appended = 0;
  const memory: ConversationMemory = { recent: async () => { await historyHook(); return []; }, append: async () => { appended++; }, forget: async () => undefined };
  let historyHook: () => Promise<void> = async () => undefined;
  const lines: SyntheticLine[] = [{ text: 'Notes', line: 0 }];
  const rec = createSyntheticRecognizer((p) => (p.notebook === NB && p.pageIndex === 0 ? lines : undefined));
  const responses = createResponseStore(store);
  const chat = createChatbot({ llm, timeoutMs: 2_000 });
  const deaf = o.deafChatbot;
  const chatbot: Chatbot = deaf !== undefined
    ? { async answer(request, signal, history, analysis) { await deaf(signal); return chat.answer(request, new AbortController().signal, history, analysis); } }
    : o.rawChatbot !== true ? chat : {
      async answer(request, signal, history, analysis) {
        try { return await chat.answer(request, signal, history, analysis); } catch (e) { if (signal.aborted) throw signal.reason; throw e; }
      },
    };
  const flow = createAnswerFlow({
    engine, recognizer: rec, chatbot, llmName: 'spy', mutex: createRequestMutex(), responses,
    preferences: { mode: o.mode ?? 'instant', detail: 'adaptive', hintsFirst: false },
    ...(o.study === 'spy' ? { study } : {}), ...(o.history === true ? { memory } : {}), now: () => NOW,
  });
  /** The tablet behind the port: what reached it. */
  const device: DeliveryPort = {
    async uploadPdf(r, signal) {
      starts.device.push({ afterLock: committed, signal });
      const outcome = (await o.device?.(signal)) ?? 'ok';
      if (outcome === 'not-sent') throw Object.assign(new Error('synthetic device refused before sending'), { uploadOutcome: UPLOAD_NOT_SENT });
      if (outcome === 'ambiguous') throw new Error('synthetic connection lost mid-upload');
      return { status: 'uploaded', requestKey: r.requestKey };
    },
    async reconcile(_req, signal) { starts.reconcile.push({ afterLock: committed, signal }); return 'unknown'; },
  };
  let renderHook: () => void = () => undefined;
  const render = (r: ComposedResponse) => { renderHook(); return renderResponsePdf(r); };
  const coordinator = (port: DeliveryPort = device) => createDeliveryCoordinator({ engine, responses, port, render });
  let snap = 0;
  const exportOf = (): NotebookPage[] => [{ snapshot: `snap-${++snap}`, notebook: NB, pageIndex: 0, width: 1404, height: 1872, strokes: strokesFor(lines) } as NotebookPage];
  assert.equal(await lock.pcUnlock(), 'unlocked');
  assert.equal(await flow.baseline(NB, exportOf(), go()), 'established');
  const l = await lock.read();
  assert.equal(l.locked, false);
  assert.equal(await engine.completeBaselineSweepChecked(l.locked ? '' : l.epoch, [NB]), 'complete');

  /** Commits a lock of this kind now (awaited: the lock record has landed when it returns). */
  async function lockNow(kind: LockKind): Promise<void> {
    armed = true;
    switch (kind) {
      case 'pcLock': await lock.pcLock(); break;
      case 'pcExamLock': await lock.pcExamLock(new Date(NOW.getTime() + HOUR)); break;
      case 'suspend': await lock.suspend(); break;
      case 'handwrittenLock': await lock.handwrittenLock(); break;
      case 'lock-unlock': await lock.pcLock(); assert.equal(await lock.pcUnlock(), 'unlocked'); break;
    }
    assert.equal(committed, true, `${kind} wrote nothing`);
  }
  /** Runs `fn` once, during the Nth write of a ledger entry into `state` (after it landed, before the writer goes on). */
  function duringJournalWrite(state: string, fn: () => Promise<void>, nth = 1) {
    let seen = 0;
    putHooks.push(async (ns, _key, value) => {
      if (ns !== 'ledger') return;
      let s: unknown;
      try { s = (JSON.parse(dec(value)) as { state?: unknown }).state; } catch { return; }
      if (s === state && ++seen === nth) await fn();
    });
  }
  /** Runs `fn` once, during the read of a stored record whose key starts with `prefix`. */
  function duringRead(prefix: string, fn: () => Promise<void>) {
    let done = false;
    getHooks.push(async (_ns, key) => { if (!done && key.startsWith(prefix)) { done = true; await fn(); } });
  }
  /** Writes the question and ANSWER and handles the page; returns the outcome and request key. */
  async function ask(question: SyntheticLine = QUESTION) {
    lines.push(question, ANSWER);
    const r = await flow.handle(NB, exportOf(), go());
    assert.equal(r.outcomes.length, 1, JSON.stringify(r.outcomes));
    return { outcome: r.outcomes[0]!, key: r.outcomes[0]!.ledgerKey, responses: r.responses };
  }
  const entry = async (key: string) => { const e = (await engine.ledger.get(key))!; return [e.state, e.attempts] as const; };
  /** Starts of each kind made after the lock committed. */
  const late = () => ({ llm: starts.llm.filter((s) => s.afterLock).length, study: starts.study.filter((s) => s.afterLock).length, device: starts.device.filter((s) => s.afterLock).length, reconcile: starts.reconcile.filter((s) => s.afterLock).length });
  const NONE = { llm: 0, study: 0, device: 0, reconcile: 0 };
  return {
    store, base, lock, engine, flow, responses, device, coordinator, starts, lockNow, duringJournalWrite, duringRead, ask, entry, late, NONE, exportOf, lines,
    setHistoryHook: (h: () => Promise<void>) => { historyHook = h; }, setRenderHook: (h: () => void) => { renderHook = h; },
    isCommitted: () => committed,
    /** Turns appended to the conversation memory (with `history`). */
    appended: () => appended,
  };
}

describe('#15 positive controls: with no lock change the same worlds answer and deliver', () => {
  test('a question is answered once (one model call) and delivered once (one upload)', async () => {
    const w = await world({ history: true });
    const { outcome, key } = await w.ask();
    assert.equal(outcome.status, 'composed');
    assert.equal(w.starts.llm.length, 1);
    assert.deepEqual((await w.coordinator().deliverPending(go())).map((r) => r.status), ['delivered']);
    assert.equal(w.starts.device.length, 1);
    assert.deepEqual(await w.entry(key), ['delivered', 1]);
  });

  test('exam preparation with a study service: one practice-paper call, no model call, the paper is delivered', async () => {
    const w = await world({ mode: 'exam-preparation', study: 'spy' });
    const { outcome } = await w.ask(PAPER);
    assert.equal(outcome.status, 'composed');
    assert.deepEqual([w.starts.study.length, w.starts.llm.length], [1, 0]);
    assert.deepEqual((await w.coordinator().deliverPending(go())).map((r) => r.status), ['delivered']);
  });
});

describe('#15: no model or study call starts after a lock commits', () => {
  for (const kind of KINDS) {
    test(`${kind} committed during the 'processing' journal write: no model call, the request is abandoned`, async () => {
      const w = await world();
      w.duringJournalWrite('processing', () => w.lockNow(kind));
      const { outcome, key, responses } = await w.ask();
      assert.deepEqual(w.late(), w.NONE, 'a call started after the lock committed');
      assert.equal(w.starts.llm.length, 0);
      assert.deepEqual(outcome, { ledgerKey: key, status: 'abandoned', reason: 'locked' });
      assert.deepEqual(responses, []);
      assert.equal(await w.responses.load(key), null, 'stored for delivery');
    });
  }

  test('a lock committed during the history read: no model call', async () => {
    const w = await world({ history: true });
    w.setHistoryHook(() => w.lockNow('pcExamLock'));
    const { outcome } = await w.ask();
    assert.deepEqual(w.late(), w.NONE);
    assert.equal(outcome.status, 'abandoned');
  });

  test('a durable cancellation written during the processing journal write: no model call (cancellation is checked with the start)', async () => {
    const w = await world();
    const d = w.coordinator();
    let cancelled: boolean | null = null;
    let key = '';
    w.duringJournalWrite('processing', async () => { key = (await w.engine.ledger.list(['processing']))[0]!.key; cancelled = await d.cancel(key); });
    const { outcome } = await w.ask();
    assert.equal(cancelled, true);
    assert.equal(w.starts.llm.length, 0, 'the model ran for a cancelled request');
    assert.deepEqual(outcome, { ledgerKey: key, status: 'abandoned', reason: 'cancelled' });
  });

  test('exam preparation: a lock committed during the processing journal write starts no practice-paper call', async () => {
    for (const kind of KINDS) {
      const w = await world({ mode: 'exam-preparation', study: 'spy' });
      w.duringJournalWrite('processing', () => w.lockNow(kind));
      const { outcome } = await w.ask(PAPER);
      assert.deepEqual(w.late(), w.NONE, kind);
      assert.equal(w.starts.study.length, 0, kind);
      assert.equal(outcome.status, 'abandoned', kind);
    }
  });

  test('a model call RUNNING when the lock commits is told to stop before the lock lands (lock-change reason); nothing is composed', async () => {
    let w!: Awaited<ReturnType<typeof world>>;
    let lockedWhileRunning: Promise<void> | null = null;
    w = await world({ llm: async (signal) => { lockedWhileRunning = w.lockNow('pcExamLock'); await running(signal); } });
    const { outcome, key } = await w.ask();
    await lockedWhileRunning;
    assert.equal(w.starts.llm.length, 1);
    const s = w.starts.llm[0]!.signal!;
    assert.equal(s.aborted, true, 'the running model call was not stopped by the lock');
    assert.equal(isLockChange(s.reason), true, String(s.reason));
    assert.deepEqual(outcome, { ledgerKey: key, status: 'abandoned', reason: 'locked' });
    assert.equal(await w.responses.load(key), null);
  });

  test('a practice-paper call RUNNING when the lock commits is told to stop; nothing is composed', async () => {
    let w!: Awaited<ReturnType<typeof world>>;
    let lockedWhileRunning: Promise<void> | null = null;
    w = await world({ mode: 'exam-preparation', study: 'spy', studyRun: async (signal) => { lockedWhileRunning = w.lockNow('suspend'); await running(signal); } });
    const { outcome, key } = await w.ask(PAPER);
    await lockedWhileRunning;
    assert.equal(w.starts.study.length, 1);
    assert.equal(w.starts.study[0]!.signal!.aborted, true, 'the running study call was not stopped by the lock');
    assert.deepEqual(outcome, { ledgerKey: key, status: 'abandoned', reason: 'locked' });
    assert.equal(await w.responses.load(key), null);
  });

  test('Codex 2 §2: with no study service an exam-preparation request never falls through to chat; it gets a clarification', async () => {
    const w = await world({ mode: 'exam-preparation', study: 'none' });
    const { outcome, responses } = await w.ask(PAPER);
    assert.equal(w.starts.llm.length, 0, 'the chatbot answered an exam-preparation request');
    assert.equal(outcome.status, 'clarification');
    assert.equal(responses.length, 1);
    const text = renderPlainText(responses[0]!);
    assert.match(text, /practice paper/i);
    assert.doesNotMatch(text, /x\s*=\s*[23]/, 'an answer was given');
  });
});

describe('#15: no upload or reconciliation starts after a lock commits', () => {
  for (const kind of KINDS) {
    test(`${kind} committed during the 'delivery-pending' journal write: nothing is uploaded, nothing was sent, the answer is abandoned`, async () => {
      const w = await world();
      const { key } = await w.ask();
      w.duringJournalWrite('delivery-pending', () => w.lockNow(kind));
      const r = await w.coordinator().deliverPending(go());
      assert.deepEqual(w.late(), w.NONE, 'uploaded after the lock committed');
      assert.equal(w.starts.device.length, 0);
      assert.deepEqual(r.map((x) => x.status), [kind === 'lock-unlock' ? 'abandoned-stale-epoch' : 'abandoned-locked']);
      assert.equal((await w.entry(key))[0], 'abandoned');
      assert.equal(await w.responses.load(key), null);
    });
  }

  test('a lock committed during rendering: nothing is uploaded', async () => {
    const w = await world();
    await w.ask();
    let locking: Promise<void> | null = null;
    w.setRenderHook(() => { locking ??= w.lockNow('pcExamLock'); });
    const r = await w.coordinator().deliverPending(go());
    await locking;
    assert.deepEqual(w.late(), w.NONE);
    assert.deepEqual(r.map((x) => x.status), ['abandoned-locked']);
  });

  test('a retry: a lock committed during the SECOND attempt\'s journal write uploads nothing more', async () => {
    let n = 0;
    const w = await world({ device: async () => (++n === 1 ? 'not-sent' : 'ok') });
    const { key } = await w.ask();
    const d = w.coordinator();
    assert.deepEqual((await d.deliverPending(go())).map((x) => [x.status, x.attempts]), [['retry-later', 1]]);
    w.duringJournalWrite('delivery-pending', () => w.lockNow('pcExamLock'));
    const r = await d.deliverPending(go());
    assert.deepEqual(w.late(), w.NONE, 'the retry uploaded after the lock committed');
    assert.equal(w.starts.device.length, 1);
    assert.deepEqual(r.map((x) => x.status), ['abandoned-locked']);
    assert.equal((await w.entry(key))[0], 'abandoned');
  });

  test('a lock committed while the upload waits for resource admission: the device is never reached (a port that re-checks its signal after admission)', async () => {
    const w = await world();
    await w.ask();
    const governed: DeliveryPort = {
      async uploadPdf(r, signal) {
        await w.lockNow('pcExamLock'); // the admission wait: the lock commits meanwhile
        signal?.throwIfAborted(); // a governor re-checks its caller's signal before it starts the stage
        return w.device.uploadPdf(r, signal);
      },
    };
    const r = await w.coordinator(governed).deliverPending(go());
    assert.deepEqual(w.late(), w.NONE, 'the device was reached after the lock committed');
    // Possibly sent, from the coordinator's view (the port was called): held, never retried.
    assert.deepEqual(r.map((x) => x.status), ['held-locked']);
  });

  test('LIMIT (the port\'s fix, not the coordinator\'s): a port that starts the device after its admission wait without re-checking its signal reaches the device once; the outcome is reported as it happened and never repeated', async () => {
    const w = await world();
    const { key } = await w.ask();
    const unchecked: DeliveryPort = { async uploadPdf(r, signal) { await w.lockNow('pcExamLock'); return w.device.uploadPdf(r, signal); } };
    const d = w.coordinator(unchecked);
    assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['delivered']);
    assert.equal(w.starts.device.length, 1);
    assert.equal(w.starts.device[0]!.afterLock, true, 'this row documents the limit: the device is reached after the lock');
    assert.equal(w.starts.device[0]!.signal!.aborted, true, 'the device was not told to stop');
    assert.deepEqual(await w.entry(key), ['delivered', 1]);
    for (let i = 0; i < 2; i++) assert.deepEqual(await d.deliverPending(go()), []);
    assert.equal(await w.lock.pcUnlock(), 'unlocked');
    assert.deepEqual(await d.deliverPending(go()), []);
    assert.deepEqual([w.starts.device.length, w.starts.reconcile.length], [1, 0], 'repeated');
  });

  test('an upload that STARTED before the lock and completes after it (the port ignores its signal) is reported as it happened: delivered once, never repeated; the pass waits for it', async () => {
    let w!: Awaited<ReturnType<typeof world>>;
    w = await world({ device: async () => { await w.lockNow('pcLock'); return 'ok'; } });
    const { key } = await w.ask();
    const d = w.coordinator();
    const r = await d.deliverPending(go());
    assert.equal(w.starts.device.length, 1);
    assert.equal(w.starts.device[0]!.afterLock, false, 'started before the lock');
    assert.equal(w.starts.device[0]!.signal!.aborted, true, 'the running upload was not told to stop');
    assert.deepEqual(r.map((x) => [x.status, x.attempts]), [['delivered', 1]]);
    assert.deepEqual(await w.entry(key), ['delivered', 1]);
    assert.equal(await w.lock.pcUnlock(), 'unlocked');
    assert.deepEqual(await d.deliverPending(go()), []);
    assert.equal(w.starts.device.length, 1, 'uploaded again after the unlock');
  });

  test('an upload stopped by the lock that the port reports as not sent: nothing was sent, the answer is abandoned, never held or retried', async () => {
    for (const kind of ['pcExamLock', 'lock-unlock'] as const) {
      let w!: Awaited<ReturnType<typeof world>>;
      let lockedWhileRunning: Promise<void> | null = null;
      w = await world({ device: async (signal) => { lockedWhileRunning = w.lockNow(kind); await running(signal!); return signal!.aborted ? 'not-sent' : 'ok'; } });
      const { key } = await w.ask();
      const r = await w.coordinator().deliverPending(go());
      await lockedWhileRunning;
      // The status is the state the coordinator read once the port stopped: locked, or already in a new epoch.
      assert.deepEqual(r.map((x) => x.status), kind === 'lock-unlock' && r[0]?.status === 'abandoned-stale-epoch' ? ['abandoned-stale-epoch'] : ['abandoned-locked'], kind);
      assert.equal((await w.entry(key))[0], 'abandoned', kind);
      assert.equal(await w.responses.load(key), null, kind);
      assert.equal(w.starts.device.length, 1, kind);
    }
  });

  test('an upload RUNNING when the lock commits is told to stop; the outcome is ambiguous and held for reconciliation, never retried', async () => {
    let w!: Awaited<ReturnType<typeof world>>;
    let lockedWhileRunning: Promise<void> | null = null;
    w = await world({ device: async (signal) => { lockedWhileRunning = w.lockNow('pcLock'); await running(signal!); return signal!.aborted ? 'ambiguous' : 'ok'; } });
    const { key } = await w.ask();
    const d = w.coordinator();
    const r = await d.deliverPending(go());
    await lockedWhileRunning;
    assert.equal(w.starts.device[0]!.signal!.aborted, true, 'the running upload was not stopped by the lock');
    assert.equal(isLockChange(w.starts.device[0]!.signal!.reason), true);
    assert.deepEqual(r.map((x) => x.status), ['held-locked']);
    assert.equal((await w.entry(key))[0], 'delivery-unknown');
    assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['held-locked']);
    assert.equal(w.starts.device.length, 1, 'retried');
  });

  test('a lock committed while a reconciliation is being prepared: the device is not queried', async () => {
    const w = await world({ device: async () => 'ambiguous' });
    const { key } = await w.ask();
    const d = w.coordinator();
    assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['needs-reconciliation']);
    assert.equal(w.starts.reconcile.length, 0);
    w.duringRead('resp-', () => w.lockNow('suspend'));
    const r = await d.deliverPending(go());
    assert.deepEqual(w.late(), w.NONE, 'the device was queried after the lock committed');
    assert.deepEqual(r.map((x) => x.status), ['held-locked']);
    assert.equal((await w.entry(key))[0], 'delivery-unknown');
  });

  test('positive control: an ambiguous upload is reconciled while unlocked (one query)', async () => {
    const w = await world({ device: async () => 'ambiguous' });
    await w.ask();
    const d = w.coordinator();
    await d.deliverPending(go());
    assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['needs-reconciliation']);
    assert.equal(w.starts.reconcile.length, 1);
  });

  test('a durable cancellation written during the delivery-pending journal write: nothing is uploaded, never resumed', async () => {
    const w = await world();
    const { key } = await w.ask();
    const d = w.coordinator();
    let cancelled: boolean | null = null;
    w.duringJournalWrite('delivery-pending', async () => { cancelled = await d.cancel(key); });
    const r = await d.deliverPending(go());
    assert.equal(cancelled, true);
    assert.equal(w.starts.device.length, 0, 'uploaded after a durable cancellation');
    assert.deepEqual(r.map((x) => x.status), ['abandoned-cancelled']);
    assert.deepEqual(await d.deliverPending(go()), []);
    assert.equal(w.starts.device.length, 0);
  });
});

describe('#15: a restart after a lock starts nothing', () => {
  test('composed and pending work found at a restart under an exam lock: no upload, no reconciliation, no model call', async () => {
    const w = await world({ device: async () => 'ambiguous' });
    const { key: unknown } = await w.ask();
    await w.coordinator().deliverPending(go()); // ambiguous: delivery-unknown
    w.lines.push({ text: 'Solve x^2 - 9 = 0', kind: 'math', line: 5 }, { text: 'ANSWER', line: 6 });
    const second = await w.flow.handle(NB, w.exportOf(), go());
    assert.equal(second.outcomes[0]!.status, 'composed');
    await w.lockNow('pcExamLock');
    // A new process over the same store: a new lock controller, engine, flow and coordinator.
    const lock2 = createLockController(w.store, () => NOW);
    const engine2 = createActivationEngine(w.store, lock2, { aiControlNotebook: null, identity: ID });
    await engine2.recover();
    const d2 = createDeliveryCoordinator({ engine: engine2, responses: createResponseStore(w.store), port: w.device, render: renderResponsePdf });
    const r = await d2.deliverPending(go());
    assert.deepEqual(r.map((x) => x.status).sort(), ['abandoned-locked', 'held-locked']);
    assert.equal((await engine2.ledger.get(unknown))!.state, 'delivery-unknown');
    const flow2 = createAnswerFlow({ engine: engine2, recognizer: createSyntheticRecognizer((p) => (p.notebook === NB ? w.lines : undefined)), chatbot: createChatbot({ llm: { name: 'x', local: true, complete: async () => { throw new Error('model called under a lock'); } } }), llmName: 'x', mutex: createRequestMutex(), responses: createResponseStore(w.store) });
    assert.equal((await flow2.handle(NB, w.exportOf(), go())).status, 'locked');
    assert.deepEqual(w.late(), w.NONE);
  });
});

type World = Awaited<ReturnType<typeof world>>;
type Coordinator = ReturnType<World['coordinator']>;
/** The key of the request now in the 'processing' state (one request at a time here). */
const processingKey = async (w: World) => (await w.engine.ledger.list(['processing']))[0]!.key;
/**
 * A governed port: an admission wait (`wait`), then the governor re-checks its caller's signal before it starts
 * the transport. Refused there, it throws an error marked not sent (Agent 7 1316afd), or, with `mark` false, the
 * caller's abort reason itself.
 */
function governed(w: World, wait: () => Promise<void>, mark = true): DeliveryPort {
  return {
    async uploadPdf(r, signal) {
      await wait();
      if (signal?.aborted === true) {
        throw mark ? Object.assign(new Error('synthetic governor: stopped during admission'), { name: 'AbortError', uploadOutcome: UPLOAD_NOT_SENT, cause: signal.reason }) : signal.reason;
      }
      return w.device.uploadPdf(r, signal);
    },
  };
}

// Agent 5 (GitHub 7757946386): a cancellation accepted while a governed upload waited for its admission reading
// still let the transport run once ('delivered'). C3's #15 text: the cancellation check is atomic with starting
// work, "including after admission waits". The owner's durable cancellation now stops the work already started
// for THAT request before its marker is written, as a lock write stops all started work (isCancellation, never
// isLockChange); a start that re-checks its signal after the wait refuses.
describe('#15 (Agent 5): the owner\'s cancellation stops the work already started for its request', () => {
  test('control: the governed port with no cancellation delivers once', async () => {
    const w = await world();
    const { key } = await w.ask();
    const r = await w.coordinator(governed(w, async () => undefined)).deliverPending(go());
    assert.deepEqual(r.map((x) => x.status), ['delivered']);
    assert.equal(w.starts.device.length, 1);
    assert.deepEqual(await w.entry(key), ['delivered', 1]);
  });

  test('a cancellation accepted while the upload waits for resource admission: the device is never reached; nothing was sent, so the answer is abandoned as cancelled and never retried', async () => {
    const w = await world();
    const { key } = await w.ask();
    let accepted: boolean | null = null;
    let d!: Coordinator;
    d = w.coordinator(governed(w, async () => { accepted = await d.cancel(key); }));
    const r = await d.deliverPending(go());
    assert.equal(accepted, true);
    assert.equal(w.starts.device.length, 0, 'the device was reached after the owner\'s cancellation was accepted');
    assert.deepEqual(r.map((x) => [x.status, x.attempts]), [['abandoned-cancelled', 1]]);
    assert.deepEqual(await w.entry(key), ['abandoned', 1]);
    assert.equal(await w.responses.cancelled?.(key), true, 'the cancellation is not durable');
    for (const c of [d, w.coordinator()]) assert.deepEqual(await c.deliverPending(go()), []);
    assert.equal(w.starts.device.length, 0);
  });

  test('the same with a governor that rethrows its caller\'s abort reason unmarked: possibly sent from the coordinator\'s view, so it is kept for reconciliation; never delivered, never uploaded again', async () => {
    const w = await world();
    const { key } = await w.ask();
    let accepted: boolean | null = null;
    let d!: Coordinator;
    d = w.coordinator(governed(w, async () => { accepted = await d.cancel(key); }, false));
    assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['needs-reconciliation']);
    assert.equal(accepted, true);
    assert.equal(w.starts.device.length, 0);
    assert.equal((await w.entry(key))[0], 'delivery-unknown');
    for (let i = 0; i < 2; i++) assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['needs-reconciliation']);
    assert.equal(w.starts.device.length, 0, 'uploaded after the cancellation');
  });

  for (const outcome of ['not-sent', 'ambiguous'] as const) {
    test(`an upload RUNNING when the cancellation is accepted is told to stop (a cancellation reason, not a lock change); the port reports ${outcome}: ${outcome === 'not-sent' ? 'abandoned as cancelled' : 'held for reconciliation'}, never uploaded again`, async () => {
      let w!: World;
      let d!: Coordinator;
      let key = '';
      let accepted: Promise<boolean> | null = null;
      w = await world({ device: async (signal) => { accepted = d.cancel(key); await running(signal!); return signal!.aborted ? outcome : 'ok'; } });
      ({ key } = await w.ask());
      d = w.coordinator();
      const r = await d.deliverPending(go());
      assert.equal(await accepted, true);
      const s = w.starts.device[0]!.signal!;
      assert.equal(s.aborted, true, 'the running upload was not told to stop');
      assert.equal(isCancellation(s.reason), true);
      assert.equal(isLockChange(s.reason), false);
      assert.deepEqual(r.map((x) => x.status), [outcome === 'not-sent' ? 'abandoned-cancelled' : 'needs-reconciliation']);
      assert.equal((await w.entry(key))[0], outcome === 'not-sent' ? 'abandoned' : 'delivery-unknown');
      await d.deliverPending(go());
      assert.equal(w.starts.device.length, 1, 'uploaded again after the cancellation');
    });
  }

  test('a lock and a cancellation during the same admission wait: the first stop wins and nothing is sent, in either order', async () => {
    for (const first of ['lock', 'cancel'] as const) {
      const w = await world();
      const { key } = await w.ask();
      let d!: Coordinator;
      d = w.coordinator(governed(w, async () => {
        if (first === 'lock') { await w.lockNow('pcLock'); assert.equal(await d.cancel(key), true); } else { assert.equal(await d.cancel(key), true); await w.lockNow('pcLock'); }
      }));
      const r = await d.deliverPending(go());
      assert.equal(w.starts.device.length, 0, first);
      assert.deepEqual(r.map((x) => x.status), [first === 'lock' ? 'abandoned-locked' : 'abandoned-cancelled'], first);
      assert.equal((await w.entry(key))[0], 'abandoned', first);
    }
  });

  test('a cancellation accepted while the model call waits for resource admission: the model backend is never reached; abandoned as cancelled', async () => {
    let w!: World;
    let accepted: boolean | null = null;
    w = await world({ llmAdmit: async () => { accepted = await w.coordinator().cancel(await processingKey(w)); } });
    const { outcome, key } = await w.ask();
    assert.equal(accepted, true);
    assert.equal(w.starts.llm.length, 0, 'the model backend was reached after the cancellation was accepted');
    assert.deepEqual(outcome, { ledgerKey: key, status: 'abandoned', reason: 'cancelled' });
    assert.equal((await w.entry(key))[0], 'abandoned');
  });

  test('a model call RUNNING when the cancellation is accepted is told to stop; nothing is kept; abandoned as cancelled', async () => {
    let w!: World;
    let accepted: Promise<boolean> | null = null;
    w = await world({ llm: async (signal) => { accepted = w.coordinator().cancel(await processingKey(w)); await running(signal); } });
    const { outcome, key } = await w.ask();
    assert.equal(await accepted, true);
    assert.equal(w.starts.llm.length, 1);
    assert.equal(w.starts.llm[0]!.signal!.aborted, true, 'the running model call was not told to stop');
    assert.deepEqual(outcome, { ledgerKey: key, status: 'abandoned', reason: 'cancelled' });
    assert.equal(await w.responses.load(key), null, 'a response was kept for a cancelled request');
  });

  test('exam preparation: a cancellation accepted while the practice-paper call waits for admission makes no paper and is reported as cancelled, never as failed', async () => {
    let w!: World;
    let accepted: boolean | null = null;
    w = await world({ mode: 'exam-preparation', study: 'spy', studyAdmit: async () => { accepted = await w.coordinator().cancel(await processingKey(w)); } });
    const { outcome, key } = await w.ask(PAPER);
    assert.equal(accepted, true);
    assert.equal(w.starts.study.length, 0, 'the study backend was reached after the cancellation was accepted');
    assert.deepEqual(outcome, { ledgerKey: key, status: 'abandoned', reason: 'cancelled' });
  });

  test('exam preparation: a practice-paper call RUNNING when the cancellation is accepted is told to stop and reported as cancelled, never as failed', async () => {
    let w!: World;
    let accepted: Promise<boolean> | null = null;
    w = await world({ mode: 'exam-preparation', study: 'spy', studyRun: async (signal) => { accepted = w.coordinator().cancel(await processingKey(w)); await running(signal); } });
    const { outcome, key } = await w.ask(PAPER);
    assert.equal(await accepted, true);
    assert.equal(w.starts.study[0]!.signal!.aborted, true, 'the running practice-paper call was not told to stop');
    assert.deepEqual(outcome, { ledgerKey: key, status: 'abandoned', reason: 'cancelled' });
  });

  test('only the cancelled request stops: another request\'s upload waiting for admission at the same moment is delivered', async () => {
    let w!: World;
    let hold: ((signal: AbortSignal) => Promise<void>) | null = null;
    w = await world({ llm: async (signal) => { await hold?.(signal); } });
    const { key: delivered } = await w.ask(); // composed, waiting for delivery
    // A second request whose model call is running (it waits until told to stop).
    hold = (signal) => running(signal, 5_000);
    w.lines.push({ text: 'Solve x^2 - 9 = 0', kind: 'math', line: 5 }, { text: 'ANSWER', line: 6 });
    const second = w.flow.handle(NB, w.exportOf(), go());
    while (w.starts.llm.length < 2) await new Promise<void>((r) => setImmediate(r));
    const cancelledKey = await processingKey(w);
    let accepted: boolean | null = null;
    let d!: Coordinator;
    d = w.coordinator(governed(w, async () => { accepted = await d.cancel(cancelledKey); }));
    const r = await d.deliverPending(go());
    assert.equal(accepted, true);
    assert.deepEqual(r.map((x) => [x.requestKey, x.status]), [[delivered, 'delivered']], 'the other request\'s upload was stopped');
    assert.equal(w.starts.device.length, 1);
    assert.equal(w.starts.llm[1]!.signal!.aborted, true, 'the cancelled request\'s model call was not told to stop');
    const out = await second;
    assert.deepEqual(out.outcomes.map((x) => [x.ledgerKey, x.status]), [[cancelledKey, 'abandoned']]);
  });

  test('a chatbot that reports the stop with its signal\'s own reason (not ChatError \'cancelled\') is still reported as cancelled, never as failed', async () => {
    let w!: World;
    let accepted: Promise<boolean> | null = null;
    w = await world({ rawChatbot: true, llm: async (signal) => { accepted = w.coordinator().cancel(await processingKey(w)); await running(signal); } });
    const { outcome, key } = await w.ask();
    assert.equal(await accepted, true);
    assert.deepEqual(outcome, { ledgerKey: key, status: 'abandoned', reason: 'cancelled' });
  });

  test('never the unsafe direction: a chatbot that ignores its signal and answers after the cancellation stopped it is never stored or remembered, even when the cancellation\'s marker write failed', async () => {
    let w!: World;
    let accepted: Promise<boolean> | null = null;
    w = await world({
      history: true,
      deafChatbot: async () => {
        const faulty = { ...w.responses, async markCancelled() { throw new Error('synthetic store fault'); } };
        const d = createDeliveryCoordinator({ engine: w.engine, responses: faulty, port: w.device, render: renderResponsePdf });
        accepted = d.cancel(await processingKey(w));
        await accepted.catch(() => undefined); // the work was told to stop; the marker write failed
      },
    });
    const { outcome, key } = await w.ask();
    await assert.rejects(accepted!, /synthetic store fault/);
    assert.deepEqual(outcome, { ledgerKey: key, status: 'abandoned', reason: 'cancelled' });
    assert.equal(await w.responses.load(key), null, 'stored for delivery after the cancellation stopped it');
    assert.equal(w.appended(), 0, 'a never-shown answer was remembered');
  });

  test('OD-1 with a transport whose idempotency is established: an upload stopped by the cancellation that ends ambiguous is never retried', async () => {
    let w!: World;
    let d!: Coordinator;
    let key = '';
    let accepted: Promise<boolean> | null = null;
    w = await world({ device: async (signal) => { accepted = d.cancel(key); await running(signal!); return signal!.aborted ? 'ambiguous' : 'ok'; } });
    ({ key } = await w.ask());
    d = w.coordinator({ ...w.device, guarantees: issueGuarantees({ idempotentUploads: true }) });
    assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['needs-reconciliation']);
    assert.equal(await accepted, true);
    for (let i = 0; i < 2; i++) assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['needs-reconciliation']);
    assert.equal(w.starts.device.length, 1, 'retried after the cancellation');
  });

  test('OD-1 with a transport whose idempotency is established: a reconciliation stopped by the cancellation keeps the entry for reconciliation; never uploaded again, never abandoned as if nothing had been sent', async () => {
    const w = await world({ device: async () => 'ambiguous' });
    const { key } = await w.ask();
    let accepted: Promise<boolean> | null = null;
    let d!: Coordinator;
    d = w.coordinator({
      uploadPdf: (r, s) => w.device.uploadPdf(r, s),
      guarantees: issueGuarantees({ idempotentUploads: true }),
      async reconcile(_q, signal) { accepted ??= d.cancel(key); await running(signal); signal.throwIfAborted(); return 'unknown'; },
    });
    assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['retry-later']); // ambiguous, idempotent: delivery-unknown
    assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['needs-reconciliation']);
    assert.equal(await accepted, true);
    assert.deepEqual(await w.entry(key), ['delivery-unknown', 1]);
    assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['needs-reconciliation']);
    assert.equal(w.starts.device.length, 1, 'uploaded again after the cancellation');
  });

  test('never the unsafe direction: if the cancellation\'s own marker write fails after it stopped the upload, the stop is still recorded and the upload is never retried', async () => {
    let w!: World;
    let d!: Coordinator;
    let key = '';
    let accepted: Promise<boolean> | null = null;
    w = await world({ device: async (signal) => { accepted = d.cancel(key); await running(signal!); return signal!.aborted ? 'ambiguous' : 'ok'; } });
    ({ key } = await w.ask());
    let faults = 1;
    const responses = { ...w.responses, async markCancelled(k: string, reason: CancelReason) { if (faults-- > 0) throw new Error('synthetic store fault'); await w.responses.markCancelled!(k, reason); } };
    d = createDeliveryCoordinator({ engine: w.engine, responses, port: { ...w.device, guarantees: issueGuarantees({ idempotentUploads: true }) }, render: renderResponsePdf });
    assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['needs-reconciliation']);
    await assert.rejects(accepted!, /synthetic store fault/);
    assert.equal(await w.responses.cancelled?.(key), true, 'the stop was not recorded');
    for (let i = 0; i < 2; i++) assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['needs-reconciliation']);
    assert.equal(w.starts.device.length, 1, 'retried after the cancellation stopped it');
  });
});
