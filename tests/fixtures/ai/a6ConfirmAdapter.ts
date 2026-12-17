// Agent 2's adapter for Agent 6's S9 D4/D5 acceptance kit (tests/security/agent6/s9ConfirmKit.test.ts):
//   A6_CONFIRM_ADAPTER=<path of this file> node --test tests/security/agent6/s9ConfirmKit.test.ts
// It runs Agent 2's real application objects over one in-memory store and a mock tablet: the lock
// controller, the activation engine with its D4 holds, the answer flow and delivery. Only the tablet,
// the recognizer (synthetic lines) and the model (a stub) are stand-ins.
//   - A cycle is the polling loop's work for the notebook: export the current version, then recognize,
//     activate, answer and deliver (flow.handle, then delivery). A held command the owner confirmed is
//     answered here, never in confirm().
//   - confirm() is the PC command: holds.confirm with a fresh owner action. The reference the PC shows
//     names the held command and the exact reading it was shown with.
//   - pcUnlock() is the authorized PC action: pcLiftSuspension while answering is suspended (D5), else
//     pcUnlock. It is followed by the baseline sweep, as authorizedStart does.
//   - peer() is another process, or a restart, over the same store and tablet. It does not run crash
//     recovery, because the kit also runs peers concurrently and recovery assumes it is the only
//     process (D10).
//   - responses() lists what the flow composed. The confidence and provenance come from the owner's
//     confirmation record, and a response counts as owner-confirmed only when it says so itself.
// Synthetic data only: no device, network, files or model.
import type { OwnerAction } from '../../../src/activation/index.ts';
import {
  CONFIRMATION_TTL_MS, DEFAULT_THRESHOLDS, MIN_THRESHOLD, claimOwnerActionIssuer, createActivationEngine, createLockController, createRequestMutex, isSuspended,
} from '../../../src/activation/index.ts';
import type { IdentitySource } from '../../../src/activation/index.ts';
import type { NotebookHandle } from '../../../src/contracts/index.ts';
import { MIN_QUESTION_CONFIDENCE } from '../../../src/context/index.ts';
import { createAnswerFlow, createChatbot, createDeliveryCoordinator, createResponseStore } from '../../../src/ai/index.ts';
import type { ComposedResponse } from '../../../src/output/compose/index.ts';
import { OWNER_CONFIRMED_WARNING, renderResponsePdf } from '../../../src/output/compose/index.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { createSyntheticRecognizer } from '../../../src/recognition/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { createMockDevice } from '../../mocks/mockDevice.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { JSON_REPLY } from '../recognition/synthetic.ts';
import { strokesFor } from './flowHarness.ts';

/** The kit's interfaces (structurally the same as Agent 6's; nothing is imported from the kit). */
interface KitLine { text: string; line: number; confidence?: number; kind?: 'math' | 'text' }
interface KitClock { now(): number; set(ms: number): void }
interface KitSystem {
  write(page: number, l: KitLine): void;
  edit(page: number, line: number, text: string): void;
  move(page: number, line: number, to: number): void;
  cycle(): Promise<{ answered: number }>;
  held(): Promise<readonly { ref: string; question: string }[]>;
  confirm(ref: string): Promise<boolean>;
  pcUnlock(): Promise<void>;
  peer(): KitSystem;
  responses(): Promise<readonly { question: string; confidence: number; provenance: string }[]>;
}
interface ConfirmAdapter {
  start(clock: KitClock): Promise<KitSystem>;
  readonly ttlMs: number;
  thresholds(): { answer: number; lock: number; unlock: number; floor: number; question: number };
}

const NAME = 'Kit Notebook';
const IDENTITY: IdentitySource = { notebookKey: async (n) => `kit-key-${n}`, pageKey: async () => null };
const live = () => new AbortController().signal;

// One owner action issuer per process, as the PC command claims it. It reads the clock of the kit
// test that is running, so actions are issued at the kit's time.
let clock: KitClock | null = null;
const now = (): Date => new Date(clock === null ? Number.NaN : clock.now());
const issuer = claimOwnerActionIssuer(now);
const ownerAction = (kind: OwnerAction['kind']): OwnerAction => issuer.issue(kind);

/** The PC shows each held command with a reference naming it and the reading it was shown with. */
const refOf = (id: string, binding: string) => `${id}|${binding}`;
function parseRef(ref: string): [string, string] {
  const i = ref.lastIndexOf('|');
  return i < 0 ? [ref, ''] : [ref.slice(0, i), ref.slice(i + 1)];
}
const questionOf = (r: ComposedResponse) => r.blocks.flatMap((b) => (b.type === 'transcript' ? b.lines.map((l) => l.text) : [])).join('\n');

async function world() {
  const device = createMockDevice([{ name: NAME, folder: null, pages: [[], []] }]);
  const nb: NotebookHandle = (await device.listFolder(null)).find((e) => e.displayName === NAME)!.handle;
  /** What is written on each page, as the synthetic recognizer reads it. */
  const pages: KitLine[][] = [[], []];
  const toSynthetic = (l: KitLine): SyntheticLine => ({ text: l.text, line: l.line, ...(l.kind === undefined ? {} : { kind: l.kind }), ...(l.confidence === undefined ? {} : { confidence: l.confidence }) });
  const recognizer = createSyntheticRecognizer((page) => (page.notebook === nb ? pages[page.pageIndex]?.map(toSynthetic) : undefined));
  /** Every change on the tablet gives the notebook a new document version. */
  function changed(page: number): void {
    device.write(NAME, page, strokesFor(pages[page]!.map(toSynthetic)));
  }
  const pageOf = (page: number) => { while (pages.length <= page) pages.push([]); return pages[page]!; };
  return {
    device, nb, recognizer, store: createMemoryStore(), llm: createStubLlm(() => JSON_REPLY), composed: [] as ComposedResponse[],
    write(page: number, l: KitLine) { pageOf(page).push({ ...l }); changed(page); },
    edit(page: number, line: number, text: string) {
      const p = pageOf(page);
      const i = p.findIndex((l) => l.line === line);
      if (i >= 0) { p[i] = { ...p[i]!, text }; changed(page); }
    },
    move(page: number, line: number, to: number) {
      const p = pageOf(page);
      const i = p.findIndex((l) => l.line === line);
      if (i >= 0) { p[i] = { ...p[i]!, line: to }; changed(page); }
    },
  };
}
type World = Awaited<ReturnType<typeof world>>;

function system(w: World): KitSystem {
  const lock = createLockController(w.store, now);
  const engine = createActivationEngine(w.store, lock, { aiControlNotebook: null, identity: IDENTITY }, now);
  const responses = createResponseStore(w.store);
  const flow = createAnswerFlow({
    engine, recognizer: w.recognizer, chatbot: createChatbot({ llm: w.llm, timeoutMs: 2_000 }), llmName: w.llm.name, mutex: createRequestMutex(), responses,
    preferences: { mode: 'instant', detail: 'adaptive', hintsFirst: false }, now,
  });
  const delivery = createDeliveryCoordinator({ engine, responses, port: w.device, render: renderResponsePdf });
  return {
    write: (page, l) => w.write(page, l),
    edit: (page, line, text) => w.edit(page, line, text),
    move: (page, line, to) => w.move(page, line, to),
    async cycle() {
      const r = await flow.handle(w.nb, await w.device.exportPages(w.nb), live());
      w.composed.push(...r.responses);
      await delivery.deliverPending(live());
      return { answered: r.responses.length };
    },
    async held() {
      return (await engine.holds.list()).map((h) => ({ ref: refOf(h.id, h.binding), question: h.question.map((q) => q.text).join('\n') }));
    },
    async confirm(ref) {
      const [id, binding] = parseRef(ref);
      return (await engine.holds.confirm(id, binding, ownerAction('confirm-answer'))).status === 'confirmed';
    },
    async pcUnlock() {
      if (isSuspended(await lock.read())) await lock.pcLiftSuspension(ownerAction('lift-suspension'));
      else await lock.pcUnlock();
      const l = await lock.read();
      if (l.locked) return;
      await flow.baseline(w.nb, await w.device.exportPages(w.nb), live());
      await engine.completeBaselineSweep(l.epoch, [w.nb]);
    },
    peer: () => system(w),
    async responses() {
      const out: { question: string; confidence: number; provenance: string }[] = [];
      for (const r of w.composed) {
        const owner = await engine.holds.provenance(r.requestKey);
        const confirmed = owner !== null && r.warnings.includes(OWNER_CONFIRMED_WARNING);
        out.push({ question: questionOf(r), confidence: owner?.confidence ?? Number.NaN, provenance: confirmed ? 'owner-confirmed' : 'recognized' });
      }
      return out;
    },
  };
}

export const confirmAdapter: ConfirmAdapter = {
  async start(c) {
    clock = c;
    const s = system(await world());
    await s.pcUnlock();
    return s;
  },
  ttlMs: CONFIRMATION_TTL_MS,
  thresholds: () => ({ answer: DEFAULT_THRESHOLDS.ANSWER, lock: DEFAULT_THRESHOLDS.LOCK_AI, unlock: DEFAULT_THRESHOLDS.UNLOCK_AI, floor: MIN_THRESHOLD, question: MIN_QUESTION_CONFIDENCE }),
};
