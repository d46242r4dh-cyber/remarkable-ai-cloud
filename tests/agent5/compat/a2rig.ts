// Agent 5 (I3/I5) shared rig for the Agent 2 compatibility runs (extracted from a2.compat.test.ts
// in I5 so the polling-path file can reuse it; behaviour unchanged). Original header:
// the K-7 activation and K-3..K-6 delivery reference scenarios
// (tests/agent5/activation.test.ts, tests/agent5/lifecycle.test.ts) executed against Agent 2's REAL
// implementation, imported read-only from the checkout named by A5_IMPL_A2. Nothing in that
// checkout is modified. Without A5_IMPL_A2 every case is skipped, so the default suite stays green.
//
// The cases go through the API an integrator would use: answerFlow.handle (with a synthetic
// recognizer that can be made to fail on one page) and the delivery coordinator (with a
// NON-idempotent synthetic transport defined below). Synthetic data only; no device, no network.
//
// A case that the production code violates FAILS when A5_IMPL_A2 is set (the 'production-fail'
// signal). Such cases are marked `// expected production-fail at 4cabfb6: <defect>`.
import { describe, test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { implRoot, importImpl, skipReason } from './harness.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Any = any;

// ---------------------------------------------------------------------------------------------
// Loading the implementation (read-only).

export interface Impl {
  activation: Any;
  ai: Any;
  recognition: Any;
  compose: Any;
  memoryStore: Any;
  stubLlm: Any;
}

let implPromise: Promise<Impl | null> | null = null;
export function loadImpl(): Promise<Impl | null> {
  implPromise ??= (async () => {
    if (implRoot('A2') === null) return null;
    const [activation, ai, recognition, compose, memoryStore, stubLlm] = await Promise.all([
      importImpl('A2', 'src/activation/index.ts'),
      importImpl('A2', 'src/ai/index.ts'),
      importImpl('A2', 'src/recognition/index.ts'),
      importImpl('A2', 'src/output/compose/index.ts'),
      importImpl('A2', 'tests/mocks/memoryStore.ts'),
      importImpl('A2', 'tests/mocks/stubLlm.ts'),
    ]);
    if ([activation, ai, recognition, compose, memoryStore, stubLlm].some((m) => m === null)) return null;
    return { activation, ai, recognition, compose, memoryStore, stubLlm } as Impl;
  })();
  return implPromise;
}

/** Runs a production case, or skips it with an explicit status when the checkout is absent. */
export function prodTest(name: string, fn: (impl: Impl, t: TestContext) => Promise<void>): void {
  test(name, async (t) => {
    const impl = await loadImpl();
    if (impl === null) {
      t.skip(skipReason('A2', 'missing-interface', 'Agent 2 activation/ai/recognition modules not available'));
      return;
    }
    await fn(impl, t);
  });
}

// ---------------------------------------------------------------------------------------------
// Synthetic fixtures (no real notebook content).

export interface Line { readonly text: string; readonly kind?: string; readonly line?: number }

export const QUESTION: readonly Line[] = [
  { text: 'Solve x^2 - 5x + 6 = 0', kind: 'math', line: 0 },
  { text: 'factor the quadratic equation', line: 1 },
  { text: 'ANSWER', line: 2 },
];
export const OTHER_QUESTION: readonly Line[] = [
  { text: 'What is a synthetic cell?', line: 0 },
  { text: 'ANSWER', line: 1 },
];
export const NOTES: readonly Line[] = [{ text: 'some synthetic notes', line: 0 }];
export const LOCK: readonly Line[] = [{ text: 'LOCK AI', line: 4 }];

export const JSON_REPLY = JSON.stringify({
  sections: [
    { role: 'hint', heading: 'Look for two numbers', text: 'Find two numbers whose product is 6 and whose sum is -5.' },
    { role: 'step', heading: 'Factor', text: '(x - 2)(x - 3) = 0', latex: ['(x-2)(x-3)=0'] },
    { role: 'answer', heading: 'Solutions', text: 'x = 2 or x = 3' },
  ],
});

export const go = () => new AbortController().signal;
export const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

// ---------------------------------------------------------------------------------------------
// Rig: store, lock, engine, answer flow over synthetic pages.

export interface RigOptions {
  /** Identity source; default: trusted notebook key, no page key. */
  readonly identity?: { notebookKey(n: string): Promise<string | null>; pageKey(n: string, s: string, i: number): Promise<string | null> };
  /** Whether exports carry vector strokes (the preferred identity). Default true. */
  readonly strokes?: boolean;
  readonly llmHook?: () => Promise<void>;
  /** I5: optional conversation memory and answer preferences passed to createAnswerFlow. */
  readonly memory?: Any;
  readonly preferences?: Any;
  /** I5: optional LLM reply (default JSON_REPLY). */
  readonly reply?: string;
  /**
   * I9: optional trusted page-count evidence for the activation engine (Agent 2 P1f, S6-D01d), the
   * stand-in for Agent 1's device metadata (W2; owner decision D8). Default: none, as before.
   */
  readonly pageCount?: { expectedPageCount(notebook: string, snapshot: string): Promise<{ count: number; source: string } | null> };
}

export async function rig(impl: Impl, opts: RigOptions = {}) {
  const { activation, ai, recognition, memoryStore, stubLlm } = impl;
  const NB = 'nb-synthetic-maths';
  const CONTROL = 'nb-ai-control';
  const text = new Map<string, Line[][]>([[NB, [[], []]], [CONTROL, [[]]]]);
  const failing = new Set<string>(); // `${notebook}#${pageIndex}`
  let recognized = 0;
  let snapshot = 0;
  const withStrokes = opts.strokes !== false;

  const recognizer = recognition.createSyntheticRecognizer(
    (page: Any) => { recognized++; return text.get(page.notebook)?.[page.pageIndex]; },
    (page: Any) => failing.has(`${page.notebook}#${page.pageIndex}`),
  );

  function strokesFor(lines: readonly Line[]) {
    return lines.map((l, i) => {
      const b = recognition.lineToBlock(l, i).bbox;
      const h: string = activation.sha256Hex(`${l.text}|${l.line ?? i}`);
      return { points: [0, 1, 2, 3, 4, 5].map((k) => ({ x: b.x + 4 + k * 6 + (parseInt(h[k]!, 16) % 5), y: b.y + 6 + parseInt(h[k + 6]!, 16) * 2 })) };
    });
  }
  function exportPages(nb: string) {
    const s = `snap-${++snapshot}`;
    return text.get(nb)!.map((lines, pageIndex) => ({
      snapshot: s, notebook: nb, pageIndex, width: 1404, height: 1872,
      ...(withStrokes ? { strokes: strokesFor(lines) } : {}),
    }));
  }

  const store = memoryStore.createMemoryStore();
  const lock = activation.createLockController(store);
  const identity = opts.identity ?? { notebookKey: async (n: string) => `stable-key-${n}`, pageKey: async () => null };
  const engine = activation.createActivationEngine(store, lock, { aiControlNotebook: CONTROL, identity, ...(opts.pageCount === undefined ? {} : { pageCount: opts.pageCount }) });
  const base = stubLlm.createStubLlm(() => opts.reply ?? JSON_REPLY);
  const llm = opts.llmHook === undefined ? base
    : { name: 'stub-hooked', local: true, complete: async (m: Any, o: Any, s: AbortSignal) => { await opts.llmHook!(); return base.complete(m, o, s); } };
  const responses = ai.createResponseStore(store);
  const flow = ai.createAnswerFlow({
    engine, recognizer, chatbot: ai.createChatbot({ llm, timeoutMs: 2_000 }), llmName: llm.name,
    mutex: activation.createRequestMutex(), responses, now: () => new Date('2026-12-14T10:00:00Z'),
    ...(opts.memory === undefined ? {} : { memory: opts.memory }), ...(opts.preferences === undefined ? {} : { preferences: opts.preferences }),
  });

  function setPage(nb: string, pageIndex: number, lines: readonly Line[]) {
    const pages = text.get(nb)!;
    while (pages.length <= pageIndex) pages.push([]);
    pages[pageIndex] = [...lines];
  }
  /** One look at the notebook through the real answer flow (full export). */
  async function look(nb = NB) {
    return flow.handle(nb, exportPages(nb), go());
  }
  /** PC unlock followed by a complete first look that establishes the epoch baseline. */
  async function unlockWithBaseline() {
    await lock.pcUnlock();
    const r = await look();
    assert.ok(r.notes.some((n: Any) => n.type === 'baseline-established'), 'first look after unlock establishes the baseline');
    assert.equal(r.responses.length, 0);
  }
  /** Composes exactly one answer and returns its request key. */
  async function composeOne(): Promise<string> {
    await unlockWithBaseline();
    setPage(NB, 0, QUESTION);
    const r = await look();
    assert.deepEqual(r.outcomes.map((o: Any) => o.status), ['composed']);
    return r.responses[0].requestKey as string;
  }
  /** Adds an (empty) synthetic notebook, e.g. a copy made on the tablet. (Added for ref #4..#36 adapters.) */
  function addNotebook(nb: string, pages: readonly (readonly Line[])[] = [[]]) {
    text.set(nb, pages.map((p) => [...p]));
  }
  /**
   * A restarted process over the SAME store: new lock controller, engine, response store, LLM stub
   * and flow (same identity source and recognizer). Used for crash-recovery scenarios (ref #23).
   */
  function restart() {
    const lock2 = activation.createLockController(store);
    const engine2 = activation.createActivationEngine(store, lock2, { aiControlNotebook: CONTROL, identity });
    const llm2 = stubLlm.createStubLlm(() => JSON_REPLY);
    const responses2 = ai.createResponseStore(store);
    const flow2 = ai.createAnswerFlow({
      engine: engine2, recognizer, chatbot: ai.createChatbot({ llm: llm2, timeoutMs: 2_000 }), llmName: llm2.name,
      mutex: activation.createRequestMutex(), responses: responses2, now: () => new Date('2026-12-14T10:00:00Z'),
    });
    return {
      lock: lock2, engine: engine2, responses: responses2, flow: flow2,
      look: (nb = NB) => flow2.handle(nb, exportPages(nb), go()),
      llmCalls: () => (llm2.calls as unknown[]).length,
    };
  }
  return {
    NB, CONTROL, store, lock, engine, flow, responses, llm: base, setPage, look, exportPages, unlockWithBaseline, composeOne,
    addNotebook, restart,
    failPage: (nb: string, i: number, v: boolean) => { if (v) failing.add(`${nb}#${i}`); else failing.delete(`${nb}#${i}`); },
    recognized: () => recognized,
    llmCalls: () => (base.calls as unknown[]).length,
  };
}

// ---------------------------------------------------------------------------------------------
// Non-idempotent synthetic tablet transport (stores duplicates; never deduplicates by key).

export type Mode = 'ok' | 'not-sent' | 'lost-confirmation' | 'ambiguous-not-stored';

export class SyntheticTablet {
  readonly documents: { title: string; requestKey: string; sha: string; visibleAfterList: number }[] = [];
  readonly sent: { requestKey: string; title: string; sha: string }[] = [];
  next: Mode[] = [];
  /** Number of listings after an upload before it shows in a listing (eventual consistency). */
  listingDelay = 0;
  private listings = 0;

  async uploadPdf(req: { pdf: Uint8Array; title: string; requestKey: string }): Promise<{ status: 'uploaded'; requestKey: string }> {
    const mode = this.next.shift() ?? 'ok';
    if (mode === 'not-sent') throw Object.assign(new Error('refused before sending'), { uploadOutcome: 'not-sent' });
    const digest = sha(req.pdf);
    this.sent.push({ requestKey: req.requestKey, title: req.title, sha: digest });
    if (mode === 'ambiguous-not-stored') throw new Error('connection reset');
    this.documents.push({ title: req.title, requestKey: req.requestKey, sha: digest, visibleAfterList: this.listings + this.listingDelay });
    if (mode === 'lost-confirmation') throw new Error('timeout after sending');
    return { status: 'uploaded', requestKey: req.requestKey };
  }
  /** A listing of document titles; recent uploads appear only after `listingDelay` listings. */
  list(): string[] {
    const n = this.listings++;
    return this.documents.filter((d) => n >= d.visibleAfterList).map((d) => d.title);
  }
  /** DeliveryPort without reconcile (nothing guaranteed). */
  port(): Any {
    return { uploadPdf: (r: Any) => this.uploadPdf(r) };
  }
  /** DeliveryPort whose reconcile() is a single listing lookup by title. */
  portWithListing(): Any {
    return {
      uploadPdf: (r: Any) => this.uploadPdf(r),
      reconcile: async (q: { title: string }) => (this.list().includes(q.title) ? 'present' : 'absent'),
    };
  }
}

export function coordinator(impl: Impl, r: Awaited<ReturnType<typeof rig>>, port: Any, render?: (x: Any) => Uint8Array) {
  return impl.ai.createDeliveryCoordinator({ engine: r.engine, responses: r.responses, port, render: render ?? impl.compose.renderResponsePdf });
}
export const statuses = (rs: readonly Any[]) => rs.map((x) => x.status as string);

