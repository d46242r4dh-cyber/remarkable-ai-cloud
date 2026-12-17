// Synthetic harness for the D4/D5 flow tests (Agent 2): a mock tablet with a maths notebook and the
// AI Control notebook, one shared in-memory store, and application objects (lock, engine, flow,
// delivery) that can be rebuilt over the same store, which is what a restart looks like to persisted
// state. The mock tablet keeps a document version (snapshot) while a notebook is unchanged and gives
// a new one when it is written to. Synthetic data only; no device, network or files.
// The owner action issuer is claimed here, once per test process, as the PC command would claim it.
import type { OwnerAction } from '../../../src/activation/index.ts';
import { claimOwnerActionIssuer, createActivationEngine, createLockController, createRequestMutex } from '../../../src/activation/index.ts';
import type { IdentitySource } from '../../../src/activation/index.ts';
import type { NotebookHandle, PrivateStore } from '../../../src/contracts/index.ts';
import type { FlowResult } from '../../../src/ai/index.ts';
import { createAnswerFlow, createChatbot, createDeliveryCoordinator, createResponseStore } from '../../../src/ai/index.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { createSyntheticRecognizer } from '../../../src/recognition/index.ts';
import { renderResponsePdf } from '../../../src/output/compose/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { createMockDevice } from '../../mocks/mockDevice.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { JSON_REPLY } from '../recognition/synthetic.ts';
import { strokesFor } from './flowHarness.ts';

let clock = new Date('2026-12-15T10:00:00Z');
/** The one clock of the harness (lock, engine, flow, owner actions). */
export const now = (): Date => clock;
export function advance(ms: number): void { clock = new Date(clock.getTime() + ms); }

const issuer = claimOwnerActionIssuer(now);
/** The owner's explicit step at the PC (what Agent 1's PC command mints after asking the owner). */
export const ownerAction = (kind: OwnerAction['kind']): OwnerAction => issuer.issue(kind);

const IDENTITY: IdentitySource = { notebookKey: async (n) => `stable-key-${n}`, pageKey: async () => null };
const live = () => new AbortController().signal;

export async function controlHarness(opts: { readonly store?: PrivateStore; readonly reply?: string } = {}) {
  const device = createMockDevice([{ name: 'Synthetic Maths', folder: null, pages: [[]] }, { name: 'AI Control', folder: null, pages: [[]] }]);
  const entries = await device.listFolder(null);
  const maths = entries.find((e) => e.displayName === 'Synthetic Maths')!.handle;
  const control = entries.find((e) => e.displayName === 'AI Control')!.handle;
  const names = new Map<NotebookHandle, string>([[maths, 'Synthetic Maths'], [control, 'AI Control']]);
  const text = new Map<NotebookHandle, SyntheticLine[][]>([[maths, [[]]], [control, [[]]]]);
  const recognizer = createSyntheticRecognizer((page) => text.get(page.notebook)?.[page.pageIndex]);
  const store = opts.store ?? createMemoryStore();
  const llm = createStubLlm(() => opts.reply ?? JSON_REPLY);

  function build() {
    const lock = createLockController(store, now);
    const engine = createActivationEngine(store, lock, { aiControlNotebook: control, identity: IDENTITY }, now);
    const responses = createResponseStore(store);
    const flow = createAnswerFlow({
      engine, recognizer, chatbot: createChatbot({ llm, timeoutMs: 2_000 }), llmName: llm.name, mutex: createRequestMutex(), responses,
      preferences: { mode: 'instant', detail: 'adaptive', hintsFirst: false }, now,
    });
    const delivery = createDeliveryCoordinator({ engine, responses, port: device, render: renderResponsePdf });
    return { lock, engine, responses, flow, delivery };
  }
  let app = build();

  /** Writes lines on a page (the tablet gets a new document version). */
  function write(nb: NotebookHandle, pageIndex: number, lines: readonly SyntheticLine[]): void {
    const pages = text.get(nb)!;
    while (pages.length <= pageIndex) pages.push([]);
    pages[pageIndex] = [...lines];
    device.write(names.get(nb)!, pageIndex, strokesFor(lines));
  }
  /** One look at a notebook: export (same version while unchanged), handle, deliver. */
  async function look(nb: NotebookHandle = maths): Promise<FlowResult> {
    const r = await app.flow.handle(nb, await device.exportPages(nb), live());
    await app.delivery.deliverPending(live());
    return r;
  }
  /** Every notebook the tablet reports as changed, as the polling loop would. */
  async function poll(): Promise<FlowResult[]> {
    const out: FlowResult[] = [];
    for (const change of await device.pollChanges(live())) out.push(await look(change.notebook));
    return out;
  }
  async function baselineAll(): Promise<void> {
    const l = await app.lock.read();
    if (l.locked) return;
    for (const nb of names.keys()) await app.flow.baseline(nb, await device.exportPages(nb), live());
    await app.engine.completeBaselineSweep(l.epoch, [...names.keys()]);
  }
  /** The PC unlock at start-up, followed by the baseline sweep. */
  async function start() {
    const r = await app.lock.pcUnlock();
    await baselineAll();
    return r;
  }
  /** D5: the owner's explicit lift at the PC, followed by the baseline sweep. */
  async function lift(action: OwnerAction = ownerAction('lift-suspension')) {
    const r = await app.lock.pcLiftSuspension(action);
    if (r === 'lifted') await baselineAll();
    return r;
  }
  return {
    device, store, llm, maths, control,
    get app() { return app; },
    /** A restart: new lock, engine, flow and delivery over the same store and tablet. */
    restart() { app = build(); },
    write, look, poll, start, lift, baselineAll,
  };
}

/** Number of ANSWER events that produced a composed (answered) response. */
export const answered = (results: readonly FlowResult[]): number => results.flatMap((r) => r.outcomes).filter((o) => o.status === 'composed').length;
