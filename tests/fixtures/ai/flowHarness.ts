// Shared synthetic end-to-end harness (Agent 2): mock tablet, memory store, LLM stub, optional
// stand-in solvers and study service. Synthetic data only; no device, network or files.
import assert from 'node:assert/strict';
import type { IdentitySource } from '../../../src/activation/index.ts';
import { createActivationEngine, createLockController, createRequestMutex, sha256Hex } from '../../../src/activation/index.ts';
import type { LlmProvider, NotebookHandle, StudyMode, StudyService, Stroke, SubjectSolver } from '../../../src/contracts/index.ts';
import type { RecognitionProvider, SyntheticFixtures } from '../../../src/recognition/index.ts';
import { createAnswerFlow, createChatbot, createDeliveryCoordinator, createResponseStore } from '../../../src/ai/index.ts';
import { createConversationMemory } from '../../../src/context/index.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { createSyntheticRecognizer, lineToBlock } from '../../../src/recognition/index.ts';
import { renderResponsePdf } from '../../../src/output/compose/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { createMockDevice } from '../../mocks/mockDevice.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { JSON_REPLY } from '../recognition/synthetic.ts';

const IDENTITY: IdentitySource = { notebookKey: async (n) => `stable-key-${n}`, pageKey: async () => null };
export const NOW = new Date('2026-12-14T10:00:00Z');
export const latin1 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return s; };

/** Synthetic strokes: the same text at the same place gives the same strokes. */
export function strokesFor(lines: readonly SyntheticLine[]): Stroke[] {
  return lines.map((l, i) => {
    const b = lineToBlock(l, i).bbox;
    const h = sha256Hex(`${l.text}|${l.line ?? i}`);
    return { points: [0, 1, 2, 3, 4, 5].map((k) => ({ x: b.x + 4 + k * 6 + (parseInt(h[k]!, 16) % 5), y: b.y + 6 + parseInt(h[k + 6]!, 16) * 2 })) };
  });
}

export interface FlowHarnessOptions {
  readonly llm?: LlmProvider;
  readonly study?: StudyService;
  readonly memory?: boolean;
  readonly solvers?: readonly SubjectSolver[];
  readonly hintsFirst?: boolean;
  /** Replaces the synthetic recognizer; it reads the same written lines (e.g. through a mock page reader). */
  readonly recognizer?: (lines: SyntheticFixtures) => RecognitionProvider;
}

export async function flowHarness(mode: StudyMode, opts: FlowHarnessOptions = {}) {
  const device = createMockDevice([{ name: 'Synthetic Maths', folder: null, pages: [[]] }, { name: 'AI Control', folder: null, pages: [[]] }]);
  const entries = await device.listFolder(null);
  const maths = entries.find((e) => e.displayName === 'Synthetic Maths')!.handle;
  const control = entries.find((e) => e.displayName === 'AI Control')!.handle;
  const names = new Map<NotebookHandle, string>([[maths, 'Synthetic Maths'], [control, 'AI Control']]);
  const text = new Map<NotebookHandle, SyntheticLine[][]>([[maths, [[]]], [control, [[]]]]);
  const lookup: SyntheticFixtures = (page) => text.get(page.notebook)?.[page.pageIndex];
  const recognizer = opts.recognizer?.(lookup) ?? createSyntheticRecognizer(lookup);
  const store = createMemoryStore();
  const lock = createLockController(store, () => NOW);
  const engine = createActivationEngine(store, lock, { aiControlNotebook: control, identity: IDENTITY });
  const llm = opts.llm ?? createStubLlm(() => JSON_REPLY);
  const memory = opts.memory === true ? createConversationMemory(store, { enabled: true }) : undefined;
  const responses = createResponseStore(store);
  const flow = createAnswerFlow({
    engine, recognizer, chatbot: createChatbot({ llm, timeoutMs: 2_000, ...(opts.solvers === undefined ? {} : { solvers: opts.solvers }) }), llmName: llm.name, mutex: createRequestMutex(), responses,
    preferences: { mode, detail: 'adaptive', hintsFirst: opts.hintsFirst ?? false },
    ...(opts.study === undefined ? {} : { study: opts.study }), ...(memory === undefined ? {} : { memory }),
    now: () => NOW,
  });
  const delivery = createDeliveryCoordinator({ engine, responses, port: device, render: renderResponsePdf });
  await lock.pcUnlock();
  const l = await lock.read();
  for (const nb of names.keys()) assert.equal(await flow.baseline(nb, await device.exportPages(nb), new AbortController().signal), 'established');
  if (!l.locked) assert.equal(await engine.completeBaselineSweep(l.epoch, [...names.keys()]), true);
  async function write(lines: readonly SyntheticLine[]) {
    text.get(maths)![0] = [...lines];
    device.write('Synthetic Maths', 0, strokesFor(lines));
    const out = [];
    for (const change of await device.pollChanges(new AbortController().signal)) out.push(await flow.handle(change.notebook, await device.exportPages(change.notebook), new AbortController().signal));
    return out;
  }
  return { device, delivery, lock, llm, memory, maths, write, engine };
}
