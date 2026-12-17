// Agent 7: the RESOURCE-GOVERNED wiring of the real modules, for integration tests and endurance runs. It follows
// Agent 5's reference composition root (tests/integration/agent5/compositionRoot.test.ts, cutoff R) stage for
// stage, and changes ONE thing: the ports the root hands to Agent 2's answer flow and delivery coordinator are the
// governed ports of ports.ts. It is a test harness over a combined tree, not an application and not a second
// composition root; Agent 1's production root is expected to make the same substitution.
//
// Real: Agent 1 extraction, planning, composition and PDF reader; Agent 2 reading provider, lock, ledger,
// activation engine, answer flow, chatbot, study policy, renderer and delivery coordinator; Agent 3 solvers in
// real worker threads (createIsolatedSolvers); Agent 4 study service.
// Simulated (stated in every result): the tablet (mock device), the store (memory store), the ink reader (Agent 1's
// truth engine), the model (a synthetic backend that "uses" host memory; NO model is launched) and the memory
// readings (a simulated laptop; the governor's rules are the real ones). Governor time runs on a scaled clock.
import { Worker } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { createGovernor, memoryJournal, type Clock, type Governor, type GovernorRecord, type Journal } from './governor.ts';
import { governDelivery, governLlm, governRecognition, governRender, governSolvers, modelRecovery, spawnGate, governDeliveryPass, SOLVER_RESOURCE_LIMITS } from './ports.ts';
import type { ModelBackend } from './modelLifecycle.ts';
import type { Reading } from './memoryMonitor.ts';

type M = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const PAGE = { width: 1404, height: 1872 };
const NOW = '2026-12-15T10:00:00Z';
export const MODEL_REPLY = JSON.stringify({ sections: [{ role: 'explanation', heading: 'Explanation', text: 'Add 5 to both sides, then divide by 3.' }] });
const live = () => new AbortController().signal;

const PATHS = {
  extract: 'src/extraction/pageExtraction.ts', pdf: 'src/extraction/pdfDocument.ts', fixture: 'tests/fixtures/syntheticHandwriting.ts',
  ink: 'src/recognition/inkRecognition.ts', truth: 'tests/helpers/truthEngine.ts',
  act: 'src/activation/index.ts', ai: 'src/ai/index.ts', rec: 'src/recognition/index.ts', compose: 'src/output/compose/index.ts',
  isolation: 'src/subjects/math/shared/isolation.ts', solverThread: 'tests/integration/subjects/solverThread.ts',
  study: 'src/study/service.ts', clock: 'src/study/clock.ts',
  store: 'tests/mocks/memoryStore.ts', device: 'tests/mocks/mockDevice.ts',
} as const;
export async function loadTree(tree: string): Promise<Record<keyof typeof PATHS, M>> {
  return Object.fromEntries(await Promise.all(Object.entries(PATHS).map(async ([k, p]) => [k, k === 'solverThread' ? pathToFileURL(join(tree, p)) : await import(pathToFileURL(join(tree, p)).href)]))) as Record<keyof typeof PATHS, M>;
}

/** Governor time = real time × scale. The rules (30 s, 1 s sampling, 10 s release) are unchanged in governor time. */
export function scaledClock(scale: number): Clock {
  return {
    now: () => performance.now() * scale,
    setInterval: (f, ms) => setInterval(f, Math.max(1, ms / scale)),
    clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>),
    setTimeout: (f, ms) => setTimeout(f, Math.max(1, ms / scale)),
    clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  };
}

/**
 * #17: governor time that advances only from one scheduled event to the next, driven by a real tick every
 * stepRealMs. A real stall (a busy host) delays the next event but cannot open a gap in governor time, so the
 * 30 s window, 1 s sampling and 10 s release rules apply unchanged and no test depends on host speed. The scaled
 * clock above turns a 34 ms stall at 30x into a 1 s sampling gap, and the governor then correctly fails closed.
 */
export function steppedClock(stepRealMs: number): Clock {
  let now = 0, id = 0, driver: ReturnType<typeof setInterval> | null = null;
  const timers = new Map<number, { at: number; every: number | null; fn: () => void }>();
  const tick = () => {
    let at = Infinity;
    for (const t of timers.values()) at = Math.min(at, t.at);
    if (at === Infinity) { clearInterval(driver!); driver = null; return; }
    now = Math.max(now, at);
    for (const [k, t] of [...timers.entries()].filter(([, t]) => t.at <= now).sort((a, b) => a[1].at - b[1].at)) {
      if (!timers.has(k)) continue; // cleared by an earlier callback in this step
      if (t.every === null) timers.delete(k); else t.at += t.every;
      t.fn();
    }
  };
  const add = (fn: () => void, ms: number, every: boolean) => {
    timers.set(++id, { at: now + ms, every: every ? ms : null, fn });
    if (driver === null) driver = setInterval(tick, stepRealMs);
    return id;
  };
  return {
    now: () => now,
    setInterval: (f, ms) => add(f, ms, true),
    clearInterval: (h) => { timers.delete(h as number); },
    setTimeout: (f, ms) => add(f, ms, false),
    clearTimeout: (h) => { timers.delete(h as number); },
  };
}

/** The simulated laptop: available memory, paging, and a synthetic model backend that takes memory while loaded. */
export function simulatedLaptop(o: { availableMB?: number; modelHostMB?: number } = {}) {
  // Test hooks (#17: stage signals instead of elapsed time): onChat fires on model entry, once the chat is
  // cancellable; pagesPerReading adds paging on every governor reading; readings counts readings (failed ones too).
  const s = { availableMB: o.availableMB ?? 1_100, modelHostMB: o.modelHostMB ?? 900, pagesIn: 0, readingFails: false, resident: [] as string[], loads: 0, unloads: 0, failLoad: false, failUnload: false, chats: 0, reply: MODEL_REPLY, bodies: [] as M[], chatDelayMs: 0, onChat: undefined as (() => void) | undefined, pagesPerReading: 0, readings: 0 };
  const sample = (): Reading => {
    s.readings++;
    if (s.readingFails) throw new Error('counter unavailable');
    s.pagesIn += s.pagesPerReading;
    return { availableMB: s.availableMB - s.resident.length * s.modelHostMB, paging: { in: s.pagesIn, out: 0, kind: 'cumulative' } };
  };
  const backend: ModelBackend = {
    async load(model, signal) { signal.throwIfAborted(); s.loads++; if (!s.resident.includes(model)) s.resident.push(model); if (s.failLoad) throw new Error('model load failed'); },
    async unload(model) { s.unloads++; if (s.failUnload) throw new Error('unload refused'); s.resident = s.resident.filter((m) => m !== model); },
    async chat(_model, body, signal) {
      s.chats++; s.bodies.push(body as M);
      signal.throwIfAborted();
      await new Promise<void>((res, rej) => {
        const t = s.chatDelayMs > 0 ? setTimeout(res, s.chatDelayMs) : undefined;
        signal.addEventListener('abort', () => { clearTimeout(t); rej(signal.reason); }, { once: true });
        s.onChat?.(); // model entry: the stage is running and the chat can be stopped
        if (t === undefined) res();
      });
      signal.throwIfAborted();
      return s.reply;
    },
    async resident() { return [...s.resident]; },
  };
  return { s, sample, backend };
}

export interface BridgeOptions {
  readonly tree: string;
  readonly mode?: string;
  readonly study?: boolean;
  readonly availableMB?: number;
  readonly journal?: Journal;
  readonly scale?: number;
  /** 'stepped' (default, #17): host-speed independent; 'scaled': real time x scale (the endurance runs). */
  readonly clock?: 'stepped' | 'scaled';
  readonly store?: M;
  readonly device?: M;
  readonly laptop?: ReturnType<typeof simulatedLaptop>;
  readonly onRecord?: (r: GovernorRecord) => void;
  /** Pass Agent 2's optional staged recognition cache (createRecognitionCache), which Agent 5's root does not pass. */
  readonly recognitionCache?: boolean;
  /** Test hook: called inside an admitted render, before Agent 2's renderer (T-G1 window tests). */
  readonly onRender?: (response: M) => void;
  /** Test hook: awaited inside an admitted upload, before the mock device's transport. */
  readonly onUpload?: (request: M) => Promise<void>;
}

/** The device's uploadPdf, preceded by a test hook; every other member through the prototype. */
function withUploadHook(device: M, hook: ((request: M) => Promise<void>) | undefined): M {
  if (hook === undefined) return device;
  const d = Object.create(device);
  d.uploadPdf = async (request: M, signal?: AbortSignal) => { await hook(request); return device.uploadPdf(request, signal); };
  return d;
}

export async function composeGovernedBridge(o: BridgeOptions) {
  const T = await loadTree(o.tree);
  const laptop = o.laptop ?? simulatedLaptop({ availableMB: o.availableMB });
  const records: GovernorRecord[] = [];
  const journal = o.journal ?? memoryJournal();
  const gov: Governor = createGovernor({
    source: laptop.sample, clock: o.clock === 'scaled' ? scaledClock(o.scale ?? 30) : steppedClock(1000 / (o.scale ?? 30)), journal, releaseTimeoutMs: 10_000,
    recoveries: { model: modelRecovery(laptop.backend, laptop.sample, { timeoutMs: 2_000, pollMs: 5 }) },
    onRecord: (r) => { records.push(r); o.onRecord?.(r); },
  });

  // Agent 1: device and store (stand-ins); one store for everything, as in Agent 5's root.
  const device = o.device ?? T.device.createMockDevice([{ name: 'Synthetic notebook', folder: null, pages: [[]] }, { name: 'AI Control', folder: null, pages: [[]] }]);
  const entries = await device.listFolder(null, live());
  const nb = entries.find((e: M) => e.displayName === 'Synthetic notebook').handle;
  const control = entries.find((e: M) => e.displayName === 'AI Control').handle;
  const store = o.store ?? T.store.createMemoryStore();

  // Recognition: Agent 2's reading provider over a governed source (Agent 1's ink adapter, truth engine), with a
  // stand-in recognizer process the governor owns and closes.
  const readings = new Map<number, unknown>();
  const proc = { alive: false, fail: false, closes: 0, close: async () => { proc.alive = false; proc.closes++; }, closed: () => !proc.alive };
  const inner = {
    info: Object.freeze({ name: 'a7-governed-a1-ink-truth-engine', mock: true, input: 'strokes' as const, local: true, calibrated: true }),
    async read(page: M, signal: AbortSignal) {
      signal.throwIfAborted();
      proc.alive = true;
      if (proc.fail) throw new Error('recognizer process exited 1');
      return page.notebook === nb && (page.strokes ?? []).length > 0 ? (readings.get(page.pageIndex) ?? { frame: { ...PAGE }, lines: [] }) : { frame: { ...PAGE }, lines: [] };
    },
  };
  const recognizer = T.rec.createReadingProvider(governRecognition(inner, gov, { process: proc }));

  // Reasoning: Agent 3's isolated solvers in real worker threads, governed (closed after every solve).
  // The spawn gate: a failed thread start is not retried by Agent 3's pool (OD-T1-R); 'solver' latches instead.
  // One source for the solver limits (Agent 5, Agent 1 handoff H1-V3): Agent 3's SOLVER_THREAD_LIMITS where the tree
  // has it (13d3108), else Agent 7's equal SOLVER_RESOURCE_LIMITS; the integration test asserts they are equal.
  const solverLimits = (T.isolation.SOLVER_THREAD_LIMITS ?? SOLVER_RESOURCE_LIMITS) as typeof SOLVER_RESOURCE_LIMITS;
  const gate = spawnGate(() => new Worker(T.solverThread as URL, { resourceLimits: { ...solverLimits } }));
  const isolated = T.isolation.createIsolatedSolvers({ spawn: gate.spawn });
  const solvers = governSolvers(isolated, gov, { gate });
  // Optional explanation: the governed model provider over the synthetic backend (keep_alive 0, confirmed unload).
  const llm = governLlm(laptop.backend, { name: 'qwen2.5:1.5b', declaredHostPeakMB: 900, numCtx: 4096 }, gov, { sample: laptop.sample, pollMs: 5, releaseTimeoutMs: 2_000 });

  const lock = T.act.createLockController(store);
  const engine = T.act.createActivationEngine(store, lock, { aiControlNotebook: control, identity: { notebookKey: async (n: string) => `a7-root-${n}`, pageKey: async () => null } });
  const chatbot = T.ai.createChatbot({ llm, profile: T.ai.QWEN25_1_5B_PROFILE, solvers });
  const study = o.study === true ? T.study.createStudyService({ store, clock: T.clock.fixedClock(NOW) }) : undefined;
  const responses = T.ai.createResponseStore(store);
  const flow = T.ai.createAnswerFlow({
    engine, recognizer, chatbot, llmName: llm.name, mutex: T.act.createRequestMutex(), responses, now: () => new Date(NOW),
    ...(o.recognitionCache === true ? { recognitionCache: T.rec.createRecognitionCache() } : {}),
    ...(o.mode === undefined ? {} : { preferences: { mode: o.mode, detail: 'adaptive', hintsFirst: true } }),
    ...(study === undefined ? {} : { study }),
  });
  const delivery = T.ai.createDeliveryCoordinator({ engine, responses, port: governDelivery(withUploadHook(device, o.onUpload), gov), render: governRender((r: M) => { o.onRender?.(r); return T.compose.renderResponsePdf(r); }, gov) });
  const pass = governDeliveryPass(delivery, gov);

  async function untilReady(timeoutMs = 10_000) {
    const t = performance.now();
    while (gov.state !== 'ready') { if (performance.now() - t > timeoutMs) throw new Error(`governor not ready: ${gov.status().reason}`); await new Promise((r) => setTimeout(r, 10)); }
  }

  let closed = false;
  return {
    T, gov, laptop, records, solverLimits, journal, device, store, nb, control, proc, isolated, lock, engine, flow, delivery, responses, untilReady,
    async start() {
      await gov.start();
      await untilReady();
      await engine.recover();
      await delivery.deliverPending(live());
      await lock.pcUnlock();
      const l = await lock.read();
      for (const n of [nb, control]) {
        const b = await flow.baseline(n, await device.exportPages(n, live()), live());
        if (b !== 'established') throw new Error(`baseline ${b}`);
      }
      const sweep = await engine.completeBaselineSweepChecked(l.epoch, [nb, control]);
      if (sweep !== 'complete') throw new Error(`sweep ${sweep}`);
    },
    /** The student writes a page of synthetic handwriting (score 0.97 stands in for owner confirmation, as in Agent 5's root). */
    write(pageIndex: number, lines: readonly { text: string; kind: 'math' | 'text' }[], score = 0.97, size = 24, variant = 0) {
      const a1 = a1Page(T, lines, size, variant);
      readings.set(pageIndex, toPageReading(a1, score));
      device.write('Synthetic notebook', pageIndex, toContractStrokes(a1.page));
    },
    async poll(signal = live()) {
      const result = await flow.handle(nb, await device.exportPages(nb, signal), signal);
      const { reports, skipped } = await pass.deliverPending(signal); // no pass while the governor is not ready
      return { result, reports, skipped };
    },
    text: (r: M) => T.compose.renderPlainText(r) as string,
    /** Idempotent: stops sampling and closes Agent 3's threads (awaited; see V5 for close() without a bound). */
    async close() { if (closed) return; closed = true; gov.stop(); await isolated.close(); },
  };
}

// ---- Agent 5's documented mappings (compositionRoot.test.ts), reproduced for the harness ----
// Synthetic capitals the shared fixture lacks (L, O, C, K, I), passed as PageBuilder glyph overrides so the
// harness can write 'LOCK AI' (D5) without changing the shared fixture. Unit em, y down, baseline 0.8.
const B_ = 0.8;
const COMMAND_GLYPHS = {
  L: { w: 0.45, strokes: [[[0.05, 0.02], [0.05, B_], [0.42, B_]]] },
  O: { w: 0.5, strokes: [[[0.25, 0.02], [0.46, 0.2], [0.46, 0.62], [0.25, B_], [0.04, 0.62], [0.04, 0.2]]], closed: [true] },
  C: { w: 0.48, strokes: [[[0.45, 0.12], [0.3, 0.02], [0.12, 0.08], [0.04, 0.4], [0.12, 0.72], [0.3, B_], [0.45, 0.7]]] },
  K: { w: 0.47, strokes: [[[0.05, 0.02], [0.05, B_]], [[0.42, 0.02], [0.06, 0.45], [0.42, B_]]] },
  I: { w: 0.2, strokes: [[[0.1, 0.02], [0.1, B_]]] },
};
function crossbarA(variant: number) {
  const y = 0.38 + 0.013 * (variant % 28), left = 0.03 + 0.22 * (B_ - y) / (B_ - 0.02);
  return { w: 0.5, strokes: [[[0.03, B_], [0.25, 0.02], [0.47, B_]], [[left, y], [0.5 - left, y]]] };
}
// `size` varies the synthetic glyphs: identical synthetic strokes share a shape hash, so a second
// 'ANSWER' of the same size is (correctly) a duplicate command to Agent 2's activation identity.
// `variant` > 0 moves the crossbar of 'A' (a distinct shape, so a distinct command for endurance runs).
function a1Page(T: M, lines: readonly { text: string; kind: 'math' | 'text' }[], size = 24, variant = 0) {
  const b = new T.fixture.PageBuilder(undefined, undefined, variant === 0 ? COMMAND_GLYPHS : { ...COMMAND_GLYPHS, A: crossbarA(variant) });
  const gap = Math.max(40, Math.ceil(size * 1.6)); // larger glyphs need wider line spacing, or lines merge
  lines.forEach((l, i) => b.text(l.text, 40, 80 + gap * i, size, b.region(l.kind), { line: b.newLine() }));
  const { pdf } = T.fixture.buildHandwritingPdf([{ builder: b }]);
  const pages: M[] = [];
  T.extract.extractNotebook(pdf, (p: M) => pages.push(p));
  const page = pages[0]!;
  if (page.status !== 'ok') throw new Error('A1 extraction did not accept the synthetic page');
  const plan = T.ink.planRecognition(page);
  const composed = T.ink.composeRecognition(page, plan, T.truth.truthEngineOutput(page, b.truth, plan.jobs), { snapshot: 'a7-synthetic' });
  return { page, plan, composed };
}
function toPageReading(a1: M, score: number) {
  const box = (b: readonly number[]) => ({ x: b[0]!, y: b[1]!, width: b[2]! - b[0]!, height: b[3]! - b[1]! });
  return {
    frame: { width: a1.page.size.width, height: a1.page.size.height },
    lines: [
      ...a1.composed.lines.map((c: M) => {
        const p = a1.plan.lines.find((l: M) => l.line === c.line);
        return { kind: c.mode, bbox: box(c.bbox), candidates: [{ content: c.content, score }], words: c.candidates.flat(),
          excluded: { crossedOut: p.excluded.crossedOutWords.length, writtenOver: p.excluded.writtenOverUnits.length, unrecognized: p.excluded.unreconstructedUnits.length } };
      }),
      ...a1.plan.diagrams.map((d: M) => ({ kind: 'diagram', bbox: box(d.bbox), candidates: [] })),
    ],
  };
}
function toContractStrokes(p: M): { points: { x: number; y: number }[] }[] {
  const k = PAGE.width / p.size.width;
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  return p.units.filter((u: M) => u.centreline !== null).map((u: M) => {
    const points: { x: number; y: number }[] = [];
    for (let i = 0; i + 1 < u.centreline.length; i += 2) points.push({ x: clamp(u.centreline[i] * k, PAGE.width), y: clamp(u.centreline[i + 1] * k, PAGE.height) });
    return { points };
  });
}
