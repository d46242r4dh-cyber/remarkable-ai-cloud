// Agent 7 P7.2: minimal wiring of Agent 2's PUBLIC entry points (activation → recognition → answer flow →
// delivery → PDF) over Agent 7's accounting store, imported READ-ONLY from a checkout of Agent 2's branch.
// It is not an integration pipeline (Agent 5 owns that) and not a functional test (Agent 9 owns those):
// it exists so resource use can be observed across many events and after injected failures.
//
// Resource hygiene of the harness itself (so the harness does not create the growth it measures):
//   - the LLM stub keeps no call log; the upload port keeps only a counter; the device is a tiny
//     in-memory export of ONE notebook page that is overwritten per event (no snapshot history).

import { accountingStore, importFrom, type AccountingStore } from './lib.ts';

type M = Record<string, any>;

export interface Faults {
  recognitionFails: boolean;
  /** LLM behaviour: 'ok' | 'hang' (waits for abort) | 'garbage' | 'throw' | 'ignore' (ignores abort, answers after ignoreMs). */
  llm: 'ok' | 'hang' | 'garbage' | 'throw' | 'ignore';
  ignoreMs?: number;
  /** Called when an 'ignore' provider finally returns (a late result). */
  onLate?: (() => void) | null;
  renderFails: boolean;
  /** Called when the LLM is entered (lets a scenario abort mid-generation). */
  onLlm: (() => void) | null;
}

export interface Pipe {
  store: AccountingStore;
  faults: Faults;
  /** Writes a fresh synthetic question (salted so it is a NEW command) on page 0 and processes it. */
  ask(i: number, signal?: AbortSignal): Promise<{ flow: string; outcomes: string; delivery: string; pdfBytes: number }>;
  /** Builds new engine/flow/delivery objects over the same store (simulated application restart). */
  restart(): void;
  /** Re-handles the CURRENT pages unchanged (same snapshot, same strokes). */
  again(signal?: AbortSignal): Promise<{ flow: string; outcomes: string; responses: number }>;
  /** Number of times the synthetic recognizer read page lines. */
  recognitions(): number;
  uploads(): number;
  current(): object;
}

const REPLY = JSON.stringify({ sections: [{ role: 'answer', heading: 'Answer', text: 'A synthetic explanatory answer with a short derivation.' }] });

export async function a2Pipe(root: string, opts: { timeoutMs?: number } = {}): Promise<Pipe> {
  const [ACT, AI, REC, COMPOSE] = await Promise.all(['src/activation/index.ts', 'src/ai/index.ts', 'src/recognition/index.ts', 'src/output/compose/index.ts'].map((p) => importFrom<M>(root, p)));
  for (const [m, n] of [[ACT, 'createActivationEngine'], [ACT, 'createLockController'], [ACT, 'createRequestMutex'], [AI, 'createAnswerFlow'], [AI, 'createChatbot'], [AI, 'createDeliveryCoordinator'], [AI, 'createResponseStore'], [REC, 'createSyntheticRecognizer'], [REC, 'lineToBlock'], [COMPOSE, 'renderResponsePdf']] as const) {
    if (typeof m[n] !== 'function') throw new Error(`a2 export missing: ${n}`);
  }
  const store = accountingStore();
  const faults: Faults = { recognitionFails: false, llm: 'ok', renderFails: false, onLlm: null };
  const NB = 'nb-r7-1', CTRL = 'nb-r7-control';
  let lines: { text: string; line: number }[] = [];
  let strokes: M[] = [];
  let version = 0;
  const pages = (nb: string): M[] => [{ snapshot: `snap-${nb}-${nb === NB ? version : 0}`, notebook: nb, pageIndex: 0, width: 1404, height: 1872, strokes: nb === NB ? strokes : [] }];
  let recognitions = 0;
  const recognizer = REC.createSyntheticRecognizer((p: M) => { recognitions++; return p.notebook === NB ? lines : []; }, () => faults.recognitionFails);
  const llm = {
    name: 'r7-stub', local: true,
    async complete(_m: unknown, _o: unknown, signal: AbortSignal): Promise<string> {
      signal.throwIfAborted();
      faults.onLlm?.();
      if (faults.llm === 'hang') return new Promise((_, rej) => { const f = (): void => rej(signal.reason); if (signal.aborted) f(); else signal.addEventListener('abort', f, { once: true }); });
      if (faults.llm === 'ignore') { await new Promise((r) => setTimeout(r, faults.ignoreMs ?? 1_000)); faults.onLate?.(); return REPLY; }
      if (faults.llm === 'throw') throw Object.assign(new Error('synthetic provider failure'), { code: 'UNAVAILABLE' });
      if (faults.llm === 'garbage') return 'not json at all {{{';
      return REPLY;
    },
  };
  let uploaded = 0;
  const port = { async uploadPdf(r: M, signal?: AbortSignal) { signal?.throwIfAborted(); uploaded++; return { status: 'uploaded', requestKey: r.requestKey }; } };
  const render = (r: M): Uint8Array => { if (faults.renderFails) throw new Error('synthetic render failure'); return COMPOSE.renderResponsePdf(r) as Uint8Array; };
  const identity = { notebookKey: async (n: string) => `r7-stable-${n}`, pageKey: async () => null };
  const strokesFor = (ls: readonly { text: string; line: number }[], salt: string): M[] => ls.map((l, i) => {
    const b = REC.lineToBlock(l, i).bbox;
    const h: string = ACT.sha256Hex(`${l.text}|${l.line}|${salt}`);
    return { points: [0, 1, 2, 3, 4, 5].map((k) => ({ x: b.x + 4 + k * 6 + (parseInt(h[k]!, 16) % 5), y: b.y + 6 + parseInt(h[k + 6]!, 16) * 2 })) };
  });

  function build(): M {
    const lock = ACT.createLockController(store);
    const engine = ACT.createActivationEngine(store, lock, { aiControlNotebook: CTRL, identity });
    const responses = AI.createResponseStore(store);
    const flow = AI.createAnswerFlow({ engine, recognizer, chatbot: AI.createChatbot({ llm, timeoutMs: opts.timeoutMs ?? 2_000 }), llmName: llm.name, mutex: ACT.createRequestMutex(), responses, now: () => new Date('2026-12-15T10:00:00Z') });
    const delivery = AI.createDeliveryCoordinator({ engine, responses, port, render, maxAttempts: 1 });
    return { lock, engine, flow, delivery };
  }
  let inst = build();
  // Unlock from the PC and establish complete baselines (both notebooks) — the documented unlock path.
  await inst.lock.pcUnlock();
  const epoch = (await inst.lock.read()).epoch;
  for (const nb of [NB, CTRL]) { const r = await inst.flow.baseline(nb, pages(nb), new AbortController().signal); if (r !== 'established') throw new Error(`baseline ${String(r)}`); }
  if (!(await inst.engine.completeBaselineSweep(epoch, [NB, CTRL]))) throw new Error('baseline sweep incomplete');

  return {
    store, faults,
    async ask(i, signal = new AbortController().signal) {
      lines = [{ text: `What is synthetic vector quantity number ${i % 7}?`, line: 0 }, { text: 'ANSWER', line: 1 }];
      strokes = strokesFor(lines, `q${i}`);
      version++;
      const r = await inst.flow.handle(NB, pages(NB), signal);
      const outcomes = (r.outcomes as M[]).map((o) => o.status + (o.code !== undefined ? `:${o.code}` : '') + (o.reason !== undefined ? `:${o.reason}` : '')).join(',');
      let delivery = '';
      let pdfBytes = 0;
      if ((r.responses as M[]).length > 0 && !signal.aborted) {
        const before = uploaded;
        const reps = (await inst.delivery.deliverPending(new AbortController().signal)) as M[];
        delivery = reps.map((x) => x.status).join(',');
        if (uploaded > before) pdfBytes = 1;
      }
      return { flow: `${r.status}${(r.recognitionFailures as M[]).length > 0 ? '+recfail' : ''}`, outcomes, delivery, pdfBytes };
    },
    restart() { inst = build(); },
    async again(signal = new AbortController().signal) {
      const r = await inst.flow.handle(NB, pages(NB), signal);
      return { flow: String(r.status), outcomes: (r.outcomes as M[]).map((o) => o.status + (o.code !== undefined ? `:${o.code}` : '')).join(','), responses: (r.responses as M[]).length };
    },
    recognitions: () => recognitions,
    uploads: () => uploaded,
    current: () => inst,
  };
}
