// Agent 9: an INDEPENDENT test harness over Agent 2's public entry points and the shared mocks
// (tests/mocks). It is not an integration pipeline (Agent 5 owns that): it wires only what is needed
// to inject one failure at a time and observe bounded outcomes. Synthetic data only.
import type { LlmProvider, NotebookHandle, PrivateStore, Stroke } from '../../../src/contracts/index.ts';
import { faultyStore, type FaultyStore } from './faults.ts';
import { load } from './support.ts';

export const A2_MODULES = ['src/activation/index.ts', 'src/ai/index.ts', 'src/recognition/index.ts', 'src/output/compose/index.ts', 'src/context/index.ts'];
const [ACT, AI, REC, COMPOSE] = await Promise.all(A2_MODULES.slice(0, 4).map((m) => load<any>(m)));
const MOCKS = await Promise.all(['tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts', 'tests/mocks/stubLlm.ts'].map((m) => load<any>(m)));
export const a2 = { ACT, AI, REC, COMPOSE };

export type Line = { readonly text: string; readonly kind?: 'text' | 'math'; readonly line?: number };

export const JSON_REPLY = JSON.stringify({ sections: [{ role: 'answer', heading: 'Answer', text: 'A synthetic explanatory answer.' }] });

/**
 * Same text at the same place on the same page → same synthetic strokes (stable command identity).
 * `salt` (notebook and page) keeps two separately written commands from being byte-identical:
 * Agent 2 deliberately treats identical strokes on another page as a copied command.
 */
export function strokesFor(lines: readonly Line[], salt = ''): Stroke[] {
  return lines.map((l, i) => {
    const b = REC.lineToBlock(l, i).bbox;
    const h: string = ACT.sha256Hex(`${l.text}|${l.line ?? i}|${salt}`);
    return { points: [0, 1, 2, 3, 4, 5].map((k) => ({ x: b.x + 4 + k * 6 + (parseInt(h[k]!, 16) % 5), y: b.y + 6 + parseInt(h[k + 6]!, 16) * 2 })) };
  });
}

export interface HarnessOptions {
  readonly llm?: LlmProvider;
  readonly store?: PrivateStore;
  readonly port?: any;
  readonly render?: (r: any) => Uint8Array;
  readonly solvers?: readonly any[];
  readonly unlocked?: boolean;
  readonly maxAttempts?: number;
  readonly timeoutMs?: number;
  readonly preferences?: { readonly mode: string; readonly detail: string; readonly hintsFirst: boolean };
  /** R9.2: replace the synthetic recognizer (for example with Agent 2's ensemble over mock region recognizers). */
  readonly recognizer?: any;
  /** R9.2: Agent 4's StudyService, passed to Agent 2's answer flow (practice papers). */
  readonly study?: any;
  /** R9.2 L: clock for the activation engine's ledger (default: the engine's own, i.e. the host clock). */
  readonly engineClock?: () => Date;
  /** R9.7: clock for the delivery coordinator (attempt leases); default: its own (the host clock). */
  readonly deliveryClock?: () => Date;
  /** #16: conversation memory for the answer flow (the history read is one of the lock windows). */
  readonly memory?: { recent(notebook: string): Promise<readonly any[]>; append(notebook: string, e: any): Promise<void> };
}

/**
 * Builds engine + flow + delivery over one (fault-injectable) store. Calling `restart()` builds NEW
 * instances over the SAME store, which is how an application restart looks to persisted state.
 */
export async function harness(o: HarnessOptions = {}) {
  const [{ createMemoryStore }, { createMockDevice }, { createStubLlm }] = MOCKS as any[];
  const device = createMockDevice([{ name: 'Synthetic A', folder: null, pages: [[], []] }, { name: 'AI Control', folder: null, pages: [[]] }]);
  const entries = await device.listFolder(null);
  const nbA: NotebookHandle = entries.find((e: any) => e.displayName === 'Synthetic A').handle;
  const control: NotebookHandle = entries.find((e: any) => e.displayName === 'AI Control').handle;
  const names = new Map([[nbA, 'Synthetic A'], [control, 'AI Control']]);
  const text = new Map<NotebookHandle, Line[][]>([[nbA, [[], []]], [control, [[]]]]);
  const failingPages = new Set<string>();
  let recognitions = 0;
  const recognizer = o.recognizer ?? REC.createSyntheticRecognizer(
    (page: any) => { recognitions++; return text.get(page.notebook)?.[page.pageIndex]; },
    (page: any) => failingPages.has(`${page.notebook}:${page.pageIndex}`) || failingPages.has('*'),
  );
  const store: FaultyStore = faultyStore(o.store ?? createMemoryStore());
  const llm = o.llm ?? createStubLlm(() => JSON_REPLY);
  const port = o.port ?? device;
  const identity = { notebookKey: async (n: string) => `r9-stable-${n}`, pageKey: async () => null };

  function build() {
    const lock = ACT.createLockController(store);
    const engine = ACT.createActivationEngine(store, lock, { aiControlNotebook: control, identity }, o.engineClock);
    const responses = AI.createResponseStore(store);
    const flow = AI.createAnswerFlow({
      engine, recognizer, chatbot: AI.createChatbot({ llm, timeoutMs: o.timeoutMs ?? 2_000, ...(o.solvers === undefined ? {} : { solvers: o.solvers }) }), llmName: llm.name,
      mutex: ACT.createRequestMutex(), responses, now: () => new Date('2026-12-14T10:00:00Z'), ...(o.preferences === undefined ? {} : { preferences: o.preferences }), ...(o.study === undefined ? {} : { study: o.study }),
      ...(o.memory === undefined ? {} : { memory: o.memory }),
    });
    const delivery = AI.createDeliveryCoordinator({ engine, responses, port, render: o.render ?? COMPOSE.renderResponsePdf, ...(o.maxAttempts === undefined ? {} : { maxAttempts: o.maxAttempts }), ...(o.deliveryClock === undefined ? {} : { now: o.deliveryClock }) });
    return { lock, engine, responses, flow, delivery };
  }
  let inst = build();

  async function sweepAfterUnlock() {
    const l = await inst.lock.read();
    for (const nb of names.keys()) {
      const r = await inst.flow.baseline(nb, await device.exportPages(nb), new AbortController().signal);
      if (r !== 'established') throw new Error(`baseline ${r}`);
    }
    if (!l.locked) await inst.engine.completeBaselineSweep(l.epoch, [...names.keys()]);
  }

  const h = {
    device, store, llm, port, nbA, control,
    get lock() { return inst.lock; }, get engine() { return inst.engine; }, get flow() { return inst.flow; }, get delivery() { return inst.delivery; }, get responses() { return inst.responses; },
    recognitions: () => recognitions,
    failRecognition(nb: NotebookHandle | '*', page = 0, on = true) { const k = nb === '*' ? '*' : `${nb}:${page}`; if (on) failingPages.add(k); else failingPages.delete(k); },
    /** Simulated restart: new engine, flow and delivery objects over the same persisted store. */
    restart() { inst = build(); },
    async unlockFromPc() {
      await inst.lock.pcUnlock();
      await sweepAfterUnlock();
    },
    /**
     * R9.6 (A2 f6cd879, D5): the owner lifts a suspension at the PC with an OwnerAction minted by the
     * claim-once issuer (the test plays the PC command), then the unlock sweep runs as after any unlock.
     */
    async liftSuspensionFromPc(action: unknown) {
      const r = await inst.lock.pcLiftSuspension(action);
      if (r === 'lifted') await sweepAfterUnlock();
      return r;
    },
    /** Writes synthetic "handwriting" on a page (text for the mock recognizer + matching strokes). */
    /** R9.2: optional `salt` makes a rewritten command a NEW command (distinct strokes), for endurance runs. */
    setPage(nb: NotebookHandle, page: number, lines: readonly Line[], salt = '') {
      const pages = text.get(nb)!;
      while (pages.length <= page) pages.push([]);
      pages[page] = [...lines];
      device.write(names.get(nb)!, page, strokesFor(lines, `${nb}:${page}${salt}`));
    },
    async handle(nb: NotebookHandle, signal = new AbortController().signal, pages?: readonly any[]) {
      return inst.flow.handle(nb, pages ?? await device.exportPages(nb), signal);
    },
    async ledger(states: readonly string[]) { return inst.engine.ledger.list(states); },
  };
  if (o.unlocked !== false) await h.unlockFromPc();
  return h;
}

export const Q = (text = 'What is a synthetic vector?'): Line[] => [{ text, line: 0 }, { text: 'ANSWER', line: 1 }];
