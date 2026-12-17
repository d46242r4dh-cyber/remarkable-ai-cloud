// Agent 5 (continuous integration, cutoff R): a REFERENCE composition root, as a test. It wires every
// stage of the first application from the real modules of the COMBINED tree, in the order Agent 1's
// production composition root (src/pipeline/, src/cli/; AGENTS.md merge step 6) has to reproduce:
//
//   A1 synthetic tablet PDF -> A1 extractNotebook -> A1 planRecognition -> [T engine] -> A1 composeRecognition
//   -> [Agent 2's documented mapping] -> A2 createReadingProvider (recognition)
//   -> A2 lock, ledger and activation engine (command activation)
//   -> A2 answer flow and chatbot with A3 createScienceSolvers (reasoning)
//   -> A2 study policy, and A4 createStudyService for practice papers (study modes)
//   -> A2 renderResponsePdf (PDF rendering) -> A2 delivery coordinator -> device port (delivery).
//
// composeBridge() below is the wiring itself: one store, one lock controller, one engine, one request
// mutex, one response store, shared by the flow and the delivery coordinator; recovery and pending
// delivery first, then the unlock and a complete baseline sweep, then poll = look, then deliver.
// It is advisory for Agent 1 (docs/agent5/CONTINUOUS-INTEGRATION.md §5), not production code. Later
// cutoffs add Agent 3's isolated solving (§9.4), and the PC actions in the bridge process, a restart over the
// same store, Agent 10's companion over Agent 2's D5 and Agent 7's governed ports (§10.2, §10.3, §10.8).
// Cutoff U adds Agent 2's recognition cache (on by default, as Agent 7's I-1 asks of the production root) and
// binds Agent 10's own D5 adapter (§11). Cutoff V adds Agent 2's D4 confirmation at the PC over Agent 1's exports,
// and solver threads whose heap limit Agent 7's start-up check can confirm on Node 22 and 24 (§12). After V the
// root's solver start runs that check first and refuses solver threads when it fails (Agent 6 S9 §12.2), and the
// governed root adds Agent 7's spawnGate (§12.10) and runs the check with the ready governor (§12.12). From Agent 7
// cd3aefc the check refuses without a governor, so every start path in the root passes one (§12.13).
//
// Stand-ins: memory store (S5, CC-2 production store pending), stub LLM (S4: no model), mock device
// (S6: no tablet), fixed identity (S7, D8), Agent 1's truth engine (T: it reads no ink) and a
// calibrated score of 0.97 standing in for calibration (E3e; D4's owner confirmation is composed at V), synthetic
// memory readings and a driven clock for Agent 7's governor, and, only in a
// process with the heap flag (U-O1), an admitting start-up check for the functional solver tests. None of these
// is evidence of recognition quality or of physical delivery. Synthetic data only; no network,
// filesystem writes, model or device. Skips on any tree that lacks one of the modules.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const ROOT = new URL('../../../', import.meta.url);
const PATHS = {
  extract: 'src/extraction/pageExtraction.ts', pdf: 'src/extraction/pdfDocument.ts', fixture: 'tests/fixtures/syntheticHandwriting.ts', // A1
  ink: 'src/recognition/inkRecognition.ts', truth: 'tests/helpers/truthEngine.ts', // A1
  act: 'src/activation/index.ts', ai: 'src/ai/index.ts', rec: 'src/recognition/index.ts', compose: 'src/output/compose/index.ts', // A2
  solvers: 'src/subjects/math/shared/registry.ts', // A3
  study: 'src/study/service.ts', clock: 'src/study/clock.ts', // A4
  store: 'tests/mocks/memoryStore.ts', device: 'tests/mocks/mockDevice.ts', llm: 'tests/mocks/stubLlm.ts', // main
} as const;
const missing = Object.values(PATHS).filter((p) => !existsSync(new URL(p, ROOT)));
const skip = missing.length === 0 ? undefined : `combined tree only (missing ${missing.length} module(s), e.g. ${missing[0]})`;
const M: Record<keyof typeof PATHS, any> = skip !== undefined ? ({} as any) : Object.fromEntries(
  await Promise.all(Object.entries(PATHS).map(async ([k, p]) => [k, await import(new URL(p, ROOT).href)])),
);
// Post-cutoff R: Agent 3's isolated solving (9e1af94, CONTRACT_PROPOSALS.md §10). Its thread entry is
// test-only until a production host module is approved, so the root below starts threads through it.
const ISO = { iso: 'src/subjects/math/shared/isolation.ts', entry: 'tests/integration/subjects/solverThread.ts' } as const;
const isoSkip = skip ?? (Object.values(ISO).every((p) => existsSync(new URL(p, ROOT))) ? undefined : 'combined tree with Agent 3 isolated solving (9e1af94 or later) only');
const I: any = isoSkip !== undefined ? {} : await import(new URL(ISO.iso, ROOT).href);
const W: any = isoSkip !== undefined ? {} : await import('node:worker_threads');
/**
 * The host side of Agent 3's §10: one thread per spawn, through the thread entry, with the proposed heap limit.
 * Post-cutoff U (OD-T1-L, V-A7-1): the young generation and the stack are set as well, as Agent 6's OD-T1 condition 3
 * asks (S9 §10.5). Node's default young generation for a worker differs by version (the thread's heap_size_limit is
 * the old generation + 48 MB on Node 22.23.5 and + 192 MB on Node 24.22.3, measured), and Agent 7's start-up check
 * reads that limit; with 48 MB set it reads + 48 MB on both. 4 MB is Node's default stack.
 * After V (H1-V3, as Agent 7 e052bdf does): one source, Agent 3's SOLVER_THREAD_LIMITS where the tree has it
 * (9ebe007), else the same values.
 */
const SOLVER_LIMITS = Object.freeze({ ...(I.SOLVER_THREAD_LIMITS ?? { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 48, stackSizeMb: 4 }) });
const spawnSolverThread = () => new W.Worker(new URL(ISO.entry, ROOT), { resourceLimits: SOLVER_LIMITS });
/**
 * After cutoff V (Agent 6 S9 §12.2, OD-T1-L; Agent 7 X-5 and I-9 at 5c399ba): the root's solver start. Agent 7's
 * start-up check runs first, with the root's own limits, and requireSolverLimits() refuses solver threads, with no
 * override, when the per-thread limit is not in force in this process (the heap flag, or the probe), or when the
 * limits lack an explicit young generation or exceed the 256 MB reasoning peak. Only then is Agent 3's pool created.
 * The check runs once per process: the flags and V8's enforcement do not change while it runs. A tree without
 * Agent 7's check creates the pool as before. `spawn` is Agent 7's spawnGate around the root's spawn where the
 * governor is composed (OD-T1-R).
 */
const ACC = new URL('benchmarks/agent7/runtime/acceptance.ts', ROOT);
const PROBE = new URL('benchmarks/agent7/runtime/heapLimitProbe.ts', ROOT);
const A7: any = isoSkip === undefined && existsSync(ACC) ? await import(ACC.href) : {};
const P7: any = isoSkip === undefined && existsSync(PROBE) ? await import(PROBE.href) : {};
const ROOT_CHECK = Object.freeze({ solverLimits: SOLVER_LIMITS });
let processChecks: Promise<any> | undefined;
/**
 * After V (Agent 7 cd3aefc, for Agent 6): the check requires the governor. Without one it runs no probe and refuses
 * solver threads, so no root can reach an ungoverned probe by leaving the governor out. The root creates its
 * governor first and runs the check once it is ready (H1-V1), so its own start path passes it: here one ready
 * governor for the process (governor() below), created on first use and stopped after the last test. The governed
 * tests pass their own. A tree without Agent 7's governor runs the check without one, as before cd3aefc.
 */
let processGovernor: Promise<any> | undefined;
async function rootCheck() {
  const gov = typeof G.gov?.createGovernor === 'function' ? (await (processGovernor ??= governor())).gov : undefined;
  return A7.startupChecks({ ...ROOT_CHECK, ...(gov === undefined ? {} : { gov }) });
}
after(async () => { (await processGovernor)?.gov.stop(); });
async function startSolvers(o: { readonly check?: () => Promise<any>; readonly spawn?: () => any } = {}) {
  if (typeof A7.requireSolverLimits === 'function') {
    const check = o.check ?? (() => (processChecks ??= rootCheck()));
    A7.requireSolverLimits(await check());
  }
  // After V (Agent 3 32b8eb0, OD-T1-R): one thread start per call, the laptop setting of Agent 3's §10 step 3. An older
  // pool ignores the option.
  return I.createIsolatedSolvers({ spawn: o.spawn ?? spawnSolverThread, startAttempts: 1 });
}
/** Agent 3 32b8eb0 or later: the pool validates `startAttempts` (an older pool ignores it). */
const POOL_START_ATTEMPTS: boolean = isoSkip === undefined && (() => {
  try { void I.createIsolatedSolvers({ spawn: spawnSolverThread, startAttempts: 0 }).close(); return false; } catch { return true; }
})();
/**
 * U-O1: this cloud container's NODE_OPTIONS carries --max-old-space-size, under which no worker limit holds. There the
 * root's start path refuses solver threads, as it must (the OD-T1-L test "in this process" below shows it). The
 * functional tests then start their solvers through the same path with this labelled stand-in, which admits, so that
 * they still exercise Agent 3's pool; their threads are not limited in such a process. Without the flag (a laptop
 * started as handoff H1-V2 says, or this suite run with the flag removed from NODE_OPTIONS) they use the root's own
 * check, and a refusal there fails them.
 */
const HEAP_FLAG: boolean = typeof P7.processHasHeapFlag === 'function' && P7.processHasHeapFlag() === true;
const STAND_IN_CHECK = async () => ({ ok: true, findings: [], processHeapFlag: true, solverHeap: null, standIn: 'U-O1: this process carries the heap flag' });
const functionalSolvers = (o: { readonly spawn?: () => any } = {}) => startSolvers({ ...o, ...(HEAP_FLAG ? { check: STAND_IN_CHECK } : {}) });
// Post-cutoff S: Agent 10's PC companion (7e6a963) over Agent 2's real D5 (f6cd879), composed as Agent 1's bridge
// would compose it (D10: the PC actions run in the bridge process; the companion only calls them).
const PC = { model: 'prototypes/agent10/app/companion-model.mjs', a2: 'prototypes/agent10/app/adapters/a2.mjs', port: 'prototypes/agent10/app/port.mjs', states: 'prototypes/agent10/interface/states.mjs' } as const;
const pcSkip = skip ?? (Object.values(PC).every((p) => existsSync(new URL(p, ROOT))) && typeof M.act.claimOwnerActionIssuer === 'function'
  ? undefined : 'combined tree with Agent 10 7e6a963 and Agent 2 f6cd879 (D5) or later only');
const C: Record<keyof typeof PC, any> = pcSkip !== undefined ? ({} as any) : Object.fromEntries(
  await Promise.all(Object.entries(PC).map(async ([k, p]) => [k, await import(new URL(p, ROOT).href)])),
);
/** Post-cutoff T: Agent 10's adapter binds D5 itself (4ba9621) when the root passes its lift action. */
const pcD5 = pcSkip === undefined && C.a2.createA2Bridge({ lock: { read: async () => null, pcLiftSuspension: async () => 'not-suspended' }, ledger: {}, delivery: {},
  actions: { pcLock: async () => undefined, pcUnlock: async () => 'unlocked', pcLiftSuspension: async () => 'not-suspended' } }).capabilities.d5 === 'application';
/** After cutoff V: Agent 10's adapter binds D4 (602ff4f) when the root passes Agent 2's holds and its confirm and decline actions. */
const CTX: any = pcSkip === undefined && existsSync(new URL('src/context/index.ts', ROOT)) ? await import(new URL('src/context/index.ts', ROOT).href) : {};
const pcD4 = pcSkip === undefined && typeof CTX.MIN_QUESTION_CONFIDENCE === 'number' && C.a2.createA2Bridge({ lock: { read: async () => null }, ledger: {}, delivery: {},
  actions: { pcLock: async () => undefined, pcUnlock: async () => 'unlocked', confirmHeld: async () => null, declineHeld: async () => null },
  holds: { list: async () => [] }, minQuestionConfidence: CTX.MIN_QUESTION_CONFIDENCE }).capabilities.d4 === 'application';
/** #22 (Agent 10 632ccbc): the adapter lists first, as needs-owner, the records Agent 2's ledger names unreadable (R9-F01). */
const pcR9 = pcSkip === undefined && (await C.a2.createA2Bridge({ lock: { read: async () => null }, ledger: { list: async () => [], unreadable: async () => ['k'] },
  delivery: {}, actions: { pcLock: async () => undefined, pcUnlock: async () => 'unlocked' } }).requests()).some((r: any) => r?.reason === 'unreadable-record');
// Post-cutoff S: Agent 7's resource governor and governed ports (ddf7768), which wrap the ports this root already
// passes (reading source, solvers, renderer, device). They live under benchmarks/ until Agent 1 places them.
const GOV = { gov: 'benchmarks/agent7/runtime/governor.ts', ports: 'benchmarks/agent7/runtime/ports.ts' } as const;
const govSkip = isoSkip ?? (Object.values(GOV).every((p) => existsSync(new URL(p, ROOT))) ? undefined : 'combined tree with Agent 7 ddf7768 and Agent 3 isolated solving or later only');
const G: Record<keyof typeof GOV, any> = govSkip !== undefined ? ({} as any) : Object.fromEntries(
  await Promise.all(Object.entries(GOV).map(async ([k, p]) => [k, await import(new URL(p, ROOT).href)])),
);
/** A clock the test drives: the governor's 30 s window and its timers pass without waiting (self-contained, so a child process can take its source). */
function manualClock() {
  let now = 0, id = 0;
  const timers = new Map<number, { at: number; every: number | null; fn: () => void }>();
  const flush = () => new Promise<void>((r) => setImmediate(r));
  return {
    now: () => now,
    setInterval: (fn: () => void, ms: number) => { timers.set(++id, { at: now + ms, every: ms, fn }); return id; },
    clearInterval: (h: unknown) => { timers.delete(h as number); },
    setTimeout: (fn: () => void, ms: number) => { timers.set(++id, { at: now + ms, every: null, fn }); return id; },
    clearTimeout: (h: unknown) => { timers.delete(h as number); },
    async advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (due === undefined) break;
        const [k, x] = due;
        now = x.at;
        if (x.every === null) timers.delete(k); else x.at += x.every;
        x.fn(); await flush(); await flush();
      }
      now = end; await flush();
    },
  };
}
/** The governor's synthetic readings: 2,000 MB available, no paging. The owner's 30 s window and 300 MB floor are the real ones. */
const READINGS = Object.freeze({ availableMB: 2_000, releaseTimeoutMs: 2_000 });
/** One governor for the bridge process, started and given the owner's 30 s of observed stability. */
async function governor(o: { readonly ready?: boolean } = {}) {
  const clock = manualClock();
  const memory = { availableMB: READINGS.availableMB };
  const records: any[] = [];
  const reading = () => ({ availableMB: memory.availableMB, paging: { in: 0, out: 0, kind: 'cumulative' } });
  /** A test can hold the governor's next reading (an admission wait) until it releases it. */
  let gate: { hit: () => void; opened: Promise<void> } | null = null;
  const gov = G.gov.createGovernor({ source: () => { const g = gate; if (g === null) return reading(); gate = null; g.hit(); return g.opened.then(reading); },
    clock, journal: G.gov.memoryJournal(), onRecord: (r: any) => records.push(r), releaseTimeoutMs: READINGS.releaseTimeoutMs });
  await gov.start();
  if (o.ready !== false) {
    await clock.advance(31_000);
    assert.equal(gov.state, 'ready', gov.status().reason);
  }
  const holdNextReading = () => {
    let hit!: () => void, release!: () => void;
    const reached = new Promise<void>((r) => { hit = r; });
    gate = { hit, opened: new Promise<void>((r) => { release = r; }) };
    return { reached, release };
  };
  return { gov, clock, memory, holdNextReading, stages: () => records.filter((r) => r.t === 'stage') };
}
/** D10: the owner-action issuer is claimed once per process by the bridge (here once per test file, when first needed). */
let issuer: any = null;
const ownerActions = () => (issuer ??= M.act.claimOwnerActionIssuer());

const live = () => new AbortController().signal;
const PAGE = { width: 1404, height: 1872 };
const NOW = '2026-12-15T10:00:00Z';
const MODEL_REPLY = JSON.stringify({ sections: [{ role: 'explanation', heading: 'Explanation', text: 'Add 5 to both sides, then divide by 3.' }] });
type Pt = { x: number; y: number };
type Line = { readonly text: string; readonly kind: 'math' | 'text' };

/**
 * A1: one synthetic page of handwritten lines, extracted, planned, read by the truth engine and composed.
 * `seed` adds the font's pen jitter, so the same words written again are not stroke-for-stroke identical.
 */
function a1Page(lines: readonly Line[], seed?: number) {
  const b = new M.fixture.PageBuilder();
  const hand = seed === undefined ? {} : { seed, jitter: 1 };
  lines.forEach((l, i) => b.text(l.text, 40, 80 + 40 * i, 24, b.region(l.kind), { line: b.newLine(), ...hand }));
  const { pdf } = M.fixture.buildHandwritingPdf([{ builder: b }]);
  const pages: any[] = [];
  M.extract.extractNotebook(pdf, (p: any) => pages.push(p));
  const page = pages[0];
  assert.equal(page.status, 'ok', 'A1 extraction did not accept the synthetic page');
  const plan = M.ink.planRecognition(page);
  const composed = M.ink.composeRecognition(page, plan, M.truth.truthEngineOutput(page, b.truth, plan.jobs), { snapshot: 'a5-synthetic' });
  return { page, plan, composed };
}

/**
 * Agent 2's documented mapping of Agent 1's ComposedPage (docs/agent2/RECOGNITION-INTEGRATION.md §1).
 * `readAs` (labelled stand-in) makes the recognizer report other text for a line than the synthetic font
 * could write; it is used only where a test needs a question the font has no glyphs for. Such a line has no
 * word readings (optional in Agent 2's reading): Agent 2 reads a command-like line strictly from its words.
 */
function toPageReading(a1: ReturnType<typeof a1Page>, score: number, readAs: Readonly<Record<number, string>> = {}, scores: Readonly<Record<number, number>> = {}) {
  const box = (b: readonly number[]) => ({ x: b[0]!, y: b[1]!, width: b[2]! - b[0]!, height: b[3]! - b[1]! });
  return {
    frame: { width: a1.page.size.width, height: a1.page.size.height },
    lines: [
      ...a1.composed.lines.map((c: any, i: number) => {
        const p = a1.plan.lines.find((l: any) => l.line === c.line);
        return {
          kind: c.mode, bbox: box(c.bbox), candidates: [{ content: readAs[i] ?? c.content, score: scores[i] ?? score }], ...(readAs[i] === undefined ? { words: c.candidates.flat() } : {}),
          excluded: { crossedOut: p.excluded.crossedOutWords.length, writtenOver: p.excluded.writtenOverUnits.length, unrecognized: p.excluded.unreconstructedUnits.length },
        };
      }),
      ...a1.plan.diagrams.map((d: any) => ({ kind: 'diagram', bbox: box(d.bbox), candidates: [] })),
    ],
  };
}

/** S2 (CC-1, D1): A1 centre-lines -> contract strokes in page units with one factor k. */
function toContractStrokes(p: any): { points: Pt[] }[] {
  const k = PAGE.width / p.size.width;
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  return p.units.filter((u: any) => u.centreline !== null).map((u: any) => {
    const points: Pt[] = [];
    for (let i = 0; i + 1 < u.centreline.length; i += 2) points.push({ x: clamp(u.centreline[i] * k, PAGE.width), y: clamp(u.centreline[i + 1] * k, PAGE.height) });
    return { points };
  });
}

interface BridgeOptions {
  readonly mode?: string;
  readonly study?: boolean;
  /** Reasoning engines; default Agent 3's in-process createScienceSolvers(). */
  readonly solvers?: readonly unknown[];
  /** A restart: the new bridge process opens the same private store and finds the same tablet. */
  readonly shared?: { readonly store: unknown; readonly device: any };
  /**
   * Wrappers the root applies where it hands each port over (Agent 7's governed ports). `pass` wraps the delivery
   * coordinator's pass (Agent 7 380963b, governDeliveryPass): it returns `{ reports, skipped }`.
   */
  readonly wrap?: { readonly source?: (s: any) => any; readonly render?: (r: any) => any; readonly device?: (d: any) => any; readonly pass?: (delivery: any) => any };
  /** Agent 2's recognition cache (Agent 7 I-1: the production root passes one). Default on where Agent 2 has it. */
  readonly cache?: boolean;
  /**
   * Snapshot references of the exports. 'content' (default): the mock tablet's, one per content version.
   * 'per-export': Agent 1's export (507b6ed, snapshotStore.ts), a new reference on every export.
   */
  readonly snapshots?: 'content' | 'per-export';
}

/** The reference composition root. Everything Agent 1 wires in production is created here, once. */
async function composeBridge(o: BridgeOptions = {}) {
  // Agent 1: device, store, LLM provider (production: USB web interface, CC-2 store, Ollama via the network guard).
  // Two pages, both present at the baseline (D8: a page added later is not answered without page-count evidence).
  const device = o.shared?.device ?? M.device.createMockDevice([{ name: 'Synthetic notebook', folder: null, pages: [[], []] }, { name: 'AI Control', folder: null, pages: [[]] }]);
  const entries = await device.listFolder(null, live());
  const nb = entries.find((e: any) => e.displayName === 'Synthetic notebook').handle;
  const control = entries.find((e: any) => e.displayName === 'AI Control').handle;
  const store = o.shared?.store ?? M.store.createMemoryStore();
  const llm = M.llm.createStubLlm(() => MODEL_REPLY);
  // Every export the bridge reads, by its snapshot reference (D4 R5: the PC re-runs the version the owner confirmed).
  const versions = new Map<string, readonly any[]>();
  let exported = 0;
  async function exportOf(n: string) {
    const pages = await device.exportPages(n, live());
    const id = o.snapshots === 'per-export' ? `a1-export-${++exported}` : pages[0]?.snapshot;
    const version = o.snapshots === 'per-export' ? pages.map((p: any) => ({ ...p, snapshot: id })) : pages;
    if (n === nb && id !== undefined) versions.set(id, version);
    return version;
  }

  // Recognition: Agent 2's reading provider over Agent 1's ink adapter (here: what was last written on each page).
  const readings = new Map<number, unknown>();
  const source = {
    info: Object.freeze({ name: 'a5-a1-ink-adapter-truth-engine', mock: true, input: 'strokes' as const, local: true, calibrated: true }),
    async read(page: any, signal: AbortSignal) {
      signal.throwIfAborted();
      const reading = page.notebook === nb && (page.strokes ?? []).length > 0 ? readings.get(page.pageIndex) : undefined;
      return reading ?? { frame: { ...PAGE }, lines: [] };
    },
  };
  const recognizer = M.rec.createReadingProvider(o.wrap?.source?.(source) ?? source);

  // Command activation (Agent 2): one lock controller and one engine over the same store.
  const lock = M.act.createLockController(store);
  const engine = M.act.createActivationEngine(store, lock, { aiControlNotebook: control, identity: { notebookKey: async (n: string) => `a5-root-${n}`, pageKey: async () => null } });
  // Reasoning (Agent 3) and study modes (Agent 2 policy; Agent 4 service for practice papers).
  const chatbot = M.ai.createChatbot({ llm, profile: M.ai.QWEN25_1_5B_PROFILE, solvers: o.solvers ?? M.solvers.createScienceSolvers() });
  /**
   * After V (Agent 4 b88e35e, Agent 6 S9-X4): the study service reads the exam state itself before any model use or
   * release, through a reader the root binds to Agent 2's lock reader. Agent 2 reports an exam lock, the AI lock (PC
   * or LOCK AI), a D5 suspension and fail-closed recovery all as `locked`, so only an unlocked reading is exactly
   * false; a read error throws, which Agent 4 counts as restricted. The root gives the study service no model (the
   * first application asks none for study material), so the reader is a guard for later wiring.
   */
  const examRestriction = async () => (await lock.read()).locked !== false;
  const study = o.study === true ? M.study.createStudyService({ store, clock: M.clock.fixedClock(NOW), examRestriction }) : undefined;
  const responses = M.ai.createResponseStore(store);
  const flow = M.ai.createAnswerFlow({
    engine, recognizer, chatbot, llmName: llm.name, mutex: M.act.createRequestMutex(), responses, now: () => new Date(NOW),
    ...(o.mode === undefined ? {} : { preferences: { mode: o.mode, detail: 'adaptive', hintsFirst: true } }),
    ...(study === undefined ? {} : { study }),
    ...(o.cache === false || typeof M.rec.createRecognitionCache !== 'function' ? {} : { recognitionCache: M.rec.createRecognitionCache() }),
  });
  // PDF rendering and delivery (Agent 2 composer and coordinator; Agent 1 upload port).
  const delivery = M.ai.createDeliveryCoordinator({ engine, responses, port: o.wrap?.device?.(device) ?? device, render: o.wrap?.render?.(M.compose.renderResponsePdf) ?? M.compose.renderResponsePdf });
  /** Every delivery pass of this process, through Agent 7's pass guard where the root has one. */
  const pass = o.wrap?.pass?.(delivery);
  const deliverAll = async (): Promise<readonly any[]> => pass === undefined ? delivery.deliverPending(live()) : (await pass.deliverPending(live())).reports;

  /** A new unlocked period starts with a baseline of every watched notebook, then the checked sweep. */
  async function baselineAll() {
    const l = await lock.read();
    for (const n of [nb, control]) assert.equal(await flow.baseline(n, await exportOf(n), live()), 'established');
    assert.equal(await engine.completeBaselineSweepChecked(l.epoch, [nb, control]), 'complete');
  }
  // D5: Agent 2 reports an unresolved LOCK AI once, in the batch's notes, and keeps only the suspension itself
  // across a restart. The bridge keeps the latest note while it runs, for Agent 10's adapter (lastUnresolved).
  let unresolved: { pageIndex: number; why: string; at: string } | null = null;
  /** The PC actions (D10: in the bridge process; a PC interface or CLI command only calls them). */
  const pc = {
    lock: () => lock.pcLock(),
    /** A plain PC unlock; Agent 2 refuses it during a D5 suspension ('refused-suspended'). */
    async unlock() { const r = await lock.pcUnlock(); if (r === 'unlocked') await baselineAll(); return r; },
    /** D5: the owner's lift, with an owner action from the bridge's issuer; answering resumes after a new baseline. */
    async lift() { const r = await lock.pcLiftSuspension(ownerActions().issue('lift-suspension')); if (r === 'lifted') await baselineAll(); return r; },
    /** D4 R4 (Agent 2 cbba702): the held possible ANSWERs the owner sees at the PC. */
    holds: () => engine.holds.list(),
    /**
     * D4 R5: the owner's confirmation, then at once, as one job, a pass over the confirmed version and delivery.
     * `carryOut: false` stands for a PC command that leaves it to the next poll (a fresh export).
     */
    async confirm(item: any, c: { readonly carryOut?: boolean } = {}) {
      const r = await engine.holds.confirm(item.id, item.binding, ownerActions().issue('confirm-answer'));
      if (r.status !== 'confirmed' || c.carryOut === false) return { status: r.status, result: null, reports: [] };
      const result = await flow.handle(item.notebook, versions.get(item.snapshot) ?? [], live());
      return { status: r.status, result, reports: await deliverAll() };
    },
    /** D4: the owner's "do not answer". */
    decline: (item: any) => engine.holds.decline(item.id, ownerActions().issue('decline-answer')),
    /** OD-1 (P1e): the owner's cancellation of one request, through Agent 2's coordinator; it is never resumed. */
    cancel: (key: string) => delivery.cancel(key),
    /** D4 R5 for a PC interface that keeps only the id and the binding it showed (Agent 10's adapter, 602ff4f). */
    async confirmHeld(id: string, binding: string) {
      const item = (await engine.holds.list()).find((h: any) => h.id === id);
      return pc.confirm({ ...(item ?? {}), id, binding });
    },
  };

  return {
    device, nb, llm, lock, pc, examRestriction, shared: { store, device },
    /** Start-up: recover the ledger, finish pending deliveries, then unlock (PC) and baseline every notebook. */
    async start() {
      await engine.recover();
      await deliverAll();
      // Since A2 f6cd879 (D5) pcUnlock reports its result: a suspension is refused here and needs the
      // owner's lift (pcLiftSuspension with an owner action), which the production PC command must offer.
      assert.notEqual(await lock.pcUnlock(), 'refused-suspended', 'answering is suspended (D5): the owner has to lift it at the PC');
      await baselineAll();
    },
    /** A restart of the bridge process: recovery and pending deliveries first (RR-3), then the PC unlock. */
    async restart() {
      await engine.recover();
      const reports = await deliverAll();
      return { reports, unlock: await pc.unlock() };
    },
    /**
     * The student writes a page (synthetic ink) on the tablet: page 0 unless told otherwise. Agent 2 identifies
     * a command by the shape of its ink (a copied ANSWER is not a new command), and the synthetic font draws
     * identical shapes for identical words, so a second ANSWER is written in another hand (`seed`). `score` is
     * the recognizer's score for every line (default 0.97); `scores` overrides it for single lines (by index).
     */
    write(lines: readonly Line[], o: { readonly readAs?: Readonly<Record<number, string>>; readonly page?: number; readonly seed?: number; readonly score?: number; readonly scores?: Readonly<Record<number, number>> } = {}) {
      const a1 = a1Page(lines, o.seed);
      readings.set(o.page ?? 0, toPageReading(a1, o.score ?? 0.97, o.readAs, o.scores));
      device.write('Synthetic notebook', o.page ?? 0, toContractStrokes(a1.page));
    },
    /**
     * One polling cycle: look at the notebook (under `signal`, which shutdown aborts), then deliver whatever was
     * composed. `deliver: false` stands for a process that stops after composing, before its delivery pass.
     */
    async poll(signal: AbortSignal = live(), o: { readonly deliver?: boolean } = {}) {
      const result = await flow.handle(nb, await exportOf(nb), signal);
      for (const n of result.notes ?? []) if (n.type === 'lock-unresolved') unresolved = { pageIndex: n.pageIndex, why: n.why, at: NOW };
      const reports = o.deliver === false ? [] : await deliverAll();
      return { result, reports };
    },
    /** One delivery pass on its own, as the process runs it between polls. */
    deliver: () => deliverAll(),
    /** Agent 10's BridgePort over these objects, as Agent 1 would build it: Agent 10's adapter, given the PC actions and the latest D5 note. */
    companionPort() {
      return C.a2.createA2Bridge({ lock, ledger: engine.ledger, delivery, lastUnresolved: () => unresolved,
        actions: { pcLock: pc.lock, pcUnlock: pc.unlock, pcLiftSuspension: pc.lift, confirmHeld: pc.confirmHeld, declineHeld: (id: string) => pc.decline({ id }) },
        holds: engine.holds, minQuestionConfidence: CTX.MIN_QUESTION_CONFIDENCE });
    },
  };
}

const text = (r: any) => M.compose.renderPlainText(r) as string;

describe('Reference composition root: every stage from the real modules (combined tree, cutoff R)', { skip }, () => {
  test('[root] adaptive (default): handwritten question answered by the engine, rendered and delivered once', async () => {
    const b = await composeBridge();
    await b.start();
    b.write([{ text: '3x - 5 = 7', kind: 'math' }, { text: 'ANSWER', kind: 'text' }]);
    const { result, reports } = await b.poll();
    assert.deepEqual(result.outcomes.map((x: any) => x.status), ['composed']);
    assert.equal(result.responses[0].provenance.verified, true);
    assert.match(text(result.responses[0]), /x\s*=\s*4\b/);
    assert.deepEqual(reports.map((r: any) => r.status), ['delivered']);
    assert.equal(b.device.uploads.length, 1);
    assert.ok(M.pdf.openPdf(b.device.uploads[0].pdf).pages.length >= 1, 'A1 PDF reader cannot open the A2 response PDF');
    const again = await b.poll();
    assert.equal(again.result.responses.length + again.reports.length, 0, 'answered or delivered twice');
    assert.equal(b.device.uploads.length, 1);
  });

  test('[root, study mode: hint] the delivered document guides without stating the result', async () => {
    const b = await composeBridge({ mode: 'hint' });
    await b.start();
    b.write([{ text: '3x - 5 = 7', kind: 'math' }, { text: 'ANSWER', kind: 'text' }]);
    const { result, reports } = await b.poll();
    assert.deepEqual(result.outcomes.map((x: any) => x.status), ['composed']);
    assert.doesNotMatch(text(result.responses[0]), /x\s*=\s*4\b/, 'hint mode revealed the result');
    assert.deepEqual(reports.map((r: any) => r.status), ['delivered']);
    assert.equal(b.device.uploads.length, 1);
  });

  test('[root, study mode: exam preparation] Agent 4 builds the paper from its question bank; Agent 2 delivers it without answers', async () => {
    const b = await composeBridge({ mode: 'exam-preparation', study: true });
    await b.start();
    // The synthetic handwriting font writes only some lower-case letters, so the topic is a curriculum title it can write.
    b.write([{ text: 'evolution', kind: 'text' }, { text: 'ANSWER', kind: 'text' }]);
    const { result, reports } = await b.poll();
    assert.deepEqual(result.outcomes.map((x: any) => x.status), ['composed'], 'no practice paper was composed');
    assert.equal(b.llm.calls.length, 0, 'a practice paper needs no model call');
    assert.match(text(result.responses[0]), /Question 1\b/);
    assert.deepEqual(reports.map((r: any) => r.status), ['delivered']);
    assert.equal(b.device.uploads.length, 1);
  });

  /**
   * R-C1: a practice paper for a topic with no questions. After cutoff V Agent 4 refuses it (5bbe1e6: StudyError
   * NEEDS_CLARIFICATION, field 'topics'), so no empty paper is composed; the clarification is Agent 2's mapping.
   */
  async function noQuestionTopic(t: any) {
    const b = await composeBridge({ mode: 'exam-preparation', study: true });
    await b.start();
    b.write([{ text: 'vectors', kind: 'text' }, { text: 'ANSWER', kind: 'text' }]); // not in Agent 4's synthetic question bank
    const { result, reports } = await b.poll();
    const statuses: string[] = result.outcomes.map((x: any) => x.status);
    t.diagnostic(`outcomes: ${JSON.stringify(statuses)}; questions per response: ${JSON.stringify(result.responses.map((r: any) => (text(r).match(/## Question \d+/g) ?? []).length))}; delivery ${JSON.stringify(reports.map((r: any) => r.status))}; uploads ${b.device.uploads.length}`);
    return { b, statuses, result };
  }

  test('[root, R-C1] a topic with no practice questions never gets an empty paper', async (t) => {
    const { b, statuses } = await noQuestionTopic(t);
    assert.ok(!statuses.includes('composed'), 'an empty practice paper was composed for delivery');
    assert.ok(b.device.uploads.length <= statuses.filter((s) => s === 'clarification').length, 'a document other than a clarification reached the tablet');
  });

  test("[root, S9-X4] the study service's exam reader is Agent 2's lock: restricted under the AI lock and an exam lock, free only when unlocked", async () => {
    const b = await composeBridge({ mode: 'exam-preparation', study: true });
    await b.start();
    assert.equal(await b.examRestriction(), false, 'unlocked, yet the study service reads an exam restriction');
    await b.pc.lock();
    assert.equal(await b.examRestriction(), true, 'the AI lock (PC) does not restrict the study service');
    assert.equal(await b.pc.unlock(), 'unlocked');
    assert.equal(await b.examRestriction(), false);
    await b.lock.pcExamLock(new Date(Date.now() + 3_600_000));
    assert.equal(await b.examRestriction(), true, 'an exam lock does not restrict the study service');
  });

  // R-C1, formerly a failing todo: fixed at A2 7153a1f, checked through this root with a mutation (CONTINUOUS-INTEGRATION §12.16). A plain test from §12.19.
  test('[root, R-C1] a topic with no practice questions gets a clarification', async (t) => {
    const { b, statuses } = await noQuestionTopic(t);
    assert.deepEqual(statuses, ['clarification'], 'no clarification for a topic with no practice questions');
    assert.equal(b.device.uploads.length, 1, 'the clarification did not reach the tablet');
  });

  /**
   * I8-F2 class (#10, owner Agent 2, checker Agent 9; found by Codex 2 on #16 7761157590, confirmed by Agent 2 in
   * 7761689655): composeClarification composes each fixed reply as a general-knowledge section, so the composer adds
   * the local-AI notice although no model ran. firstWorkflow pins the "could not read" reply; these two pin the
   * R-C1 topic prompt and the reply when no practice paper service is wired. Failing todos until #10 lands: they
   * are its acceptance through this root. Each first checks that its path ran without a model call.
   */
  const AI_LABEL = /AI-generated|generated by a local AI model/;
  test('[root, I8-F2 / #10] the R-C1 topic prompt is not labelled as AI-generated', { todo: '#10: owner A2 (fixed clarification labelled as AI-generated)' }, async (t) => {
    const { b, statuses, result } = await noQuestionTopic(t);
    assert.deepEqual(statuses, ['clarification'], 'precondition: no R-C1 clarification');
    assert.equal(b.llm.calls.length, 0, 'precondition: a model was called');
    assert.doesNotMatch(text(result.responses[0]), AI_LABEL, 'the topic prompt is labelled as AI-generated');
  });

  test('[root, I8-F2 / #10] with no practice paper service, the reply is not labelled as AI-generated', { todo: '#10: owner A2 (fixed clarification labelled as AI-generated)' }, async (t) => {
    const b = await composeBridge({ mode: 'exam-preparation' });
    await b.start();
    b.write([{ text: 'evolution', kind: 'text' }, { text: 'ANSWER', kind: 'text' }]);
    const { result } = await b.poll();
    t.diagnostic(`outcomes ${JSON.stringify(result.outcomes.map((x: any) => x.status))}; model calls ${b.llm.calls.length}`);
    assert.equal(result.responses.length, 1, 'precondition: no reply');
    assert.equal(b.llm.calls.length, 0, 'precondition: a model was called');
    const reply = text(result.responses[0]);
    assert.match(reply, /practice papers are not available/i, 'precondition: not the "practice papers are not available" reply');
    assert.doesNotMatch(reply, AI_LABEL, 'the reply is labelled as AI-generated');
  });

  /**
   * Pilot #15 (Codex 2 0561978 §1, release blocker; owner Agent 2, independent check Agent 9 #16): a PC exam lock
   * that commits at the end of a ledger write, before that write returns. The root shares one store and one lock
   * between the flow and the delivery coordinator, so the fix has to hold through this wiring: no model call and
   * no upload may start after the lock has committed.
   */
  async function examRace(t: any, state: 'processing' | 'delivery-pending') {
    const store = M.store.createMemoryStore();
    const device = M.device.createMockDevice([{ name: 'Synthetic notebook', folder: null, pages: [[], []] }, { name: 'AI Control', folder: null, pages: [[]] }]);
    const b = await composeBridge({ shared: { store, device } });
    await b.start();
    const put = store.put;
    let calls: number | undefined;
    store.put = async (ns: string, key: string, value: Uint8Array) => {
      await put.call(store, ns, key, value);
      if (calls === undefined && ns === 'ledger' && JSON.parse(new TextDecoder().decode(value)).state === state) {
        calls = b.llm.calls.length;
        await b.lock.pcExamLock(new Date(Date.now() + 3_600_000));
      }
    };
    b.write([{ text: '3x - 5 = 7', kind: 'math' }, { text: 'ANSWER', kind: 'text' }]);
    const { result, reports } = await b.poll();
    t.diagnostic(`lock committed at the end of the '${state}' write: model calls before ${calls}, after ${b.llm.calls.length}; outcomes ${JSON.stringify(result.outcomes.map((x: any) => x.status))}; reports ${JSON.stringify(reports.map((r: any) => r.status))}; uploads ${b.device.uploads.length}`);
    assert.notEqual(calls, undefined, `no '${state}' ledger write: the race was not exercised`);
    return { b, calls: calls!, reports };
  }

  // #15, formerly a failing todo: fixed at A2 038d843 (code eb9b42d), with Agent 6's PASS on #15. A plain test from §12.21.
  test("[root, #15 exam race] a lock committed at the end of the 'processing' write: the model is not asked", async (t) => {
    const { b, calls } = await examRace(t, 'processing');
    assert.equal(b.llm.calls.length, calls, 'the model was asked after the exam lock had committed');
    assert.equal(b.device.uploads.length, 0, 'a document reached the tablet after the exam lock had committed');
  });

  // #15, formerly a failing todo: fixed at A2 038d843 (code eb9b42d), with Agent 6's PASS on #15. A plain test from §12.21.
  test("[root, #15 exam race] a lock committed at the end of the 'delivery-pending' write: nothing is uploaded", async (t) => {
    const { b, reports } = await examRace(t, 'delivery-pending');
    assert.equal(b.device.uploads.length, 0, 'the upload started after the exam lock had committed');
    assert.ok(!reports.some((r: any) => r.status === 'delivered'), 'reported delivered during an exam lock');
  });
});

// Agent 3 §10 step 3: "in the composition root, pass createIsolatedSolvers({ spawn }).solvers to createChatbot,
// and call close() at shutdown". These tests run that wiring through Agent 2's real flow and delivery.
describe('Reference composition root with Agent 3 isolated solving (post-cutoff R: A3 9e1af94)', { skip: isoSkip }, () => {
  // Agent 3's heavy expression (its own tests graph it: about 2 s of exact arithmetic without a limit). Agent 2
  // asks for a missing diagram whenever a question says "graph" (Agent 9 R9-X01), so this asks for the
  // derivative, which spends the same 2 s. The synthetic font cannot write it, so the recognizer stand-in
  // reports it for the first written line (readAs, labelled above).
  const HEAVY = `Differentiate ${Array.from({ length: 19 }, (_, i) => `sqrt(1+x/7^${40 + i})`).join('+')}`;
  const QUESTION: readonly Line[] = [{ text: '3x - 5 = 7', kind: 'math' }, { text: 'ANSWER', kind: 'text' }];

  test('[root, isolated] the delivered document is identical to in-process solving; close() leaves no thread running', async (t) => {
    const iso = await functionalSolvers();
    t.after(() => iso.close());
    const threaded = await composeBridge({ solvers: iso.solvers });
    const inProcess = await composeBridge();
    const docs: string[] = [];
    for (const b of [threaded, inProcess]) {
      await b.start();
      b.write(QUESTION);
      const { result, reports } = await b.poll();
      assert.deepEqual(result.outcomes.map((x: any) => x.status), ['composed']);
      assert.equal(result.responses[0].provenance.verified, true);
      assert.deepEqual(reports.map((r: any) => r.status), ['delivered']);
      docs.push(text(result.responses[0]));
    }
    assert.match(docs[0]!, /x\s*=\s*4\b/);
    assert.equal(docs[0], docs[1], 'the threaded answer differs from the in-process answer');
    assert.equal(iso.stats().started, 1);
    await iso.close();
    assert.equal(iso.stats().live, 0, 'a solver thread outlived close()');
  });

  test('[root, isolated] shutdown during a calculation ends it at once: abandoned, never delivered or answered later; a new thread answers the next command', async (t) => {
    const iso = await functionalSolvers();
    t.after(() => iso.close());
    assert.equal(await iso.warm(), true, 'no solver thread could start');
    const b = await composeBridge({ solvers: iso.solvers });
    await b.start();
    b.write(QUESTION, { readAs: { 0: HEAVY } });
    const shutdown = new AbortController();
    const polling = b.poll(shutdown.signal);
    const until = Date.now() + 5_000;
    while (iso.stats().busy === 0 && Date.now() < until) await new Promise((r) => setTimeout(r, 5));
    assert.equal(iso.stats().busy, 1, 'the calculation never reached the solver thread');
    const t0 = performance.now();
    shutdown.abort();
    const { result, reports } = await polling;
    const ms = Math.round(performance.now() - t0);
    t.diagnostic(`settled ${ms} ms after the abort (the in-process control below cannot even run its shutdown handler for about 2 s); stats ${JSON.stringify(iso.stats())}`);
    assert.deepEqual(result.outcomes.map((x: any) => [x.status, x.reason]), [['abandoned', 'cancelled']]);
    assert.ok(ms < 1_000, `the cancelled calculation kept running for ${ms} ms`);
    assert.equal(iso.stats().cancelled, 1);
    assert.equal(reports.length + b.device.uploads.length, 0, 'a cancelled request was delivered');
    const later = await b.poll();
    assert.equal(later.result.responses.length + later.reports.length + b.device.uploads.length, 0, 'the abandoned command was answered later');
    assert.equal(b.llm.calls.length, 0, 'the model was called for a cancelled request');
    // The thread that was calculating was ended; the next command (a new ANSWER on page 2) starts a new one.
    b.write([{ text: '2x + 1 = 7', kind: 'math' }, { text: 'ANSWER', kind: 'text' }], { page: 1, seed: 7 });
    const next = await b.poll();
    assert.deepEqual(next.result.outcomes.map((x: any) => x.status), ['composed']);
    assert.equal(next.result.responses[0].provenance.verified, true);
    assert.match(text(next.result.responses[0]), /x\s*=\s*3\b/);
    assert.deepEqual(next.reports.map((r: any) => r.status), ['delivered']);
    assert.equal(iso.stats().started, 2, 'the cancelled thread was reused instead of ended');
  });

  test('[root, control: in-process solving, today\'s wiring] a shutdown cannot take effect while the engine calculates (Agent 7 F-1)', async (t) => {
    const b = await composeBridge();
    await b.start();
    b.write(QUESTION, { readAs: { 0: HEAVY } });
    const shutdown = new AbortController();
    const t0 = performance.now();
    let handlerRanAt = -1;
    const timer = setTimeout(() => { handlerRanAt = performance.now() - t0; shutdown.abort(); }, 100);
    const { result } = await b.poll(shutdown.signal);
    const settled = Math.round(performance.now() - t0);
    clearTimeout(timer);
    t.diagnostic(`shutdown requested at 100 ms; its handler ran at ${Math.round(handlerRanAt)} ms; the look settled at ${settled} ms as ${JSON.stringify(result.outcomes.map((x: any) => x.status))}`);
    // The engine is synchronous: the event loop, and with it every timer and signal handler, waits for it.
    assert.ok(handlerRanAt < 0 || handlerRanAt >= 1_000, `the shutdown handler ran at ${handlerRanAt} ms, during the calculation`);
    assert.ok(settled >= 1_000, `the look settled at ${settled} ms: the calculation was not the slow one this control needs`);
  });
});

// Agent 9 R9-X01 (open, owner Agent 2): "Graph …" and "Sketch …" questions are asked for a missing diagram,
// although Agent 3 answers them. The guard below must keep passing when R9-X01 is fixed: Agent 3 alone
// reads "Use the graph above to find x when y = 3" as "analyse y = 3" and marks it verified, so a question
// that points at a graph which is not on the page has to stay a clarification.
describe('Reference composition root: guard for the R9-X01 fix (post-cutoff R)', { skip }, () => {
  test('[root, R9-X01 guard] a question that refers to a graph that is not on the page is a clarification, never an engine answer', async () => {
    const b = await composeBridge();
    await b.start();
    b.write([{ text: '3x - 5 = 7', kind: 'math' }, { text: 'ANSWER', kind: 'text' }], { readAs: { 0: 'Use the graph above to find x when y = 3' } });
    const { result } = await b.poll();
    assert.deepEqual(result.outcomes.map((x: any) => x.status), ['clarification']);
    assert.notEqual(result.responses[0]?.provenance?.verified, true);
  });
});

// Post-cutoff S: the owner's side of D5 through Agent 10's PC companion (7e6a963), over Agent 2's real D5 (f6cd879).
// Agent 10's own Agent 2 adapter declares D5 'unavailable' and its tests never reach a suspension; here the bridge adds
// D5 to that adapter the way Agent 1 would. The synthetic font has no glyph for "L", so the recognizer stand-in
// reports "LOCK AI" for a line written as "lock ai" (readAs, labelled above): its ink is no ANSWER's ink.
describe('Reference composition root with Agent 10\'s PC companion over Agent 2\'s D5 (post-cutoff S; Agent 10\'s D5 binding post-cutoff T)', { skip: pcSkip ?? (pcD5 ? undefined : 'Agent 10 4ba9621 or later only (its adapter binds D5)') }, () => {
  const LOCK_AI: readonly Line[] = [{ text: 'lock ai', kind: 'text' }];
  const QUESTION: readonly Line[] = [{ text: '3x - 5 = 7', kind: 'math' }, { text: 'ANSWER', kind: 'text' }];
  /** A started bridge whose answering a LOCK AI read at 0.6 on page 2 (index 1) has suspended. */
  async function suspended() {
    const b = await composeBridge();
    await b.start();
    b.write(LOCK_AI, { page: 1, score: 0.6, readAs: { 0: 'LOCK AI' } });
    const { result } = await b.poll();
    return { b, notes: result.notes as any[] };
  }

  test('[root, PC companion, D5] the owner lifts a suspension in the companion: answering resumes, and nothing written meanwhile is answered', async () => {
    const { b, notes } = await suspended();
    assert.deepEqual(notes.filter((n) => n.type === 'lock-unresolved').map((n) => [n.pageIndex, n.why]), [[1, 'uncertain']], 'Agent 2 reports the unresolved LOCK AI once');
    assert.equal((await b.lock.read()).source, 'unresolved');
    b.write(QUESTION);
    assert.equal((await b.poll()).result.responses.length, 0, 'answered while suspended');
    const port = b.companionPort();
    assert.deepEqual(C.port.checkPort(port), [], 'the composed port does not satisfy Agent 10\'s port description');
    assert.equal(await b.pc.unlock(), 'refused-suspended', 'a plain PC unlock lifted a D5 suspension');
    const model = C.model.createCompanionModel({ port, clock: { now: () => Date.parse(NOW) } });
    assert.equal(await model.refresh(), 'ok');
    assert.equal(await model.perform('pc-unlock-authorized'), 'lifted', 'the companion\'s lift did not reach Agent 2');
    assert.equal((await b.lock.read()).locked, false);
    assert.equal((await b.poll()).result.responses.length + b.device.uploads.length, 0, 'a command written while suspended was answered after the lift');
    b.write([{ text: '2x + 1 = 7', kind: 'math' }, { text: 'ANSWER', kind: 'text' }], { page: 1, seed: 7 });
    const { result, reports } = await b.poll();
    assert.deepEqual(result.outcomes.map((x: any) => x.status), ['composed']);
    assert.match(text(result.responses[0]), /x\s*=\s*3\b/);
    assert.deepEqual(reports.map((r: any) => r.status), ['delivered']);
    assert.equal(b.device.uploads.length, 1);
  });

  // T-A10-1 and T-A10-3 (cutoff T) were fixed by Agent 10 at 4ba9621; they stay as regression tests.
  test('[root, PC companion, D5, T-A10-1] the companion shows the suspension and offers only the owner\'s lift', async () => {
    const { b } = await suspended();
    const model = C.model.createCompanionModel({ port: b.companionPort(), clock: { now: () => Date.parse(NOW) } });
    await model.refresh();
    const s = model.snapshot();
    assert.equal(s.suspension.status, 'suspended');
    assert.match(s.suspension.view.lines.join(' '), /page 2\b.*10:00/);
    const effects = [s.lock.view, s.suspension.view].flatMap((v: any) => v.actions.map((a: any) => a.effect));
    assert.ok(!effects.includes('pc-unlock'), 'the plain PC unlock is offered, and Agent 2 refuses it during a suspension');
    assert.ok(effects.includes('pc-unlock-authorized'), 'the owner\'s lift is not offered');
  });

  test('[root, PC companion, D5, T-A10-3] after a restart the suspension is still shown, without a page, reason or time the bridge no longer has', async () => {
    const { b } = await suspended();
    const after = await composeBridge({ shared: b.shared }); // the bridge process restarts over the same store and tablet
    assert.equal((await after.restart()).unlock, 'refused-suspended', 'D5: the suspension did not survive the restart');
    const sus = await after.companionPort().suspension();
    assert.notEqual(sus, null);
    assert.doesNotMatch(C.states.d5View({ ...sus, state: 'suspended' }).lines.join(' '), /\b(null|undefined)\b/);
  });

  // T-A10-2, formerly a failing todo: fixed at A10 602ff4f (CONTINUOUS-INTEGRATION §12.9). A plain test from §12.19.
  test('[root, PC companion, T-A10-2] every note this flow reports has a companion view (latent: notes are not on Agent 10\'s port yet)', async (t) => {
    const notes = [...(await suspended()).notes];
    const b = await composeBridge();
    await b.start();
    b.write(LOCK_AI, { page: 1, readAs: { 0: 'LOCK AI' } }); // a confident LOCK AI: an ordinary handwritten lock
    notes.push(...(await b.poll()).result.notes);
    t.diagnostic(`notes: ${JSON.stringify(notes.map((n) => n.type))}`);
    assert.ok(notes.some((n) => n.type === 'lock-applied') && notes.some((n) => n.type === 'lock-unresolved'));
    const failing = notes.flatMap((n) => { try { C.states.noteView(n); return []; } catch (e: any) { return [`${n.type}: ${e.message}`]; } });
    assert.deepEqual(failing, []);
  });
});

// Post-cutoff S: Agent 7's resource governor (ddf7768) in the root, as its ports.ts describes: one governor, and the
// root wraps the ports it already passes (reading source, Agent 3's isolated solvers, renderer, device). The model
// stage is not exercised (stub model; Agent 7's own tests cover governLlm). The owner's 30 s window and 300 MB floor
// are the real ones; only the clock is driven by the test.
describe('Reference composition root with Agent 7\'s resource governor (post-cutoff S: A7 ddf7768)', { skip: govSkip }, () => {
  const QUESTION: readonly Line[] = [{ text: '3x - 5 = 7', kind: 'math' }, { text: 'ANSWER', kind: 'text' }];
  /**
   * After cutoff V: the solvers as Agent 7's RT-INTEGRATION composes them (5c399ba; order from 8dcd753). Once the
   * governor is ready, the root's start path runs Agent 7's check with the governor, so its probe is an admitted
   * stage ('startup-probe', OD-T1-P). Then Agent 3's pool is created over Agent 7's spawnGate where it exists
   * (OD-T1-R: a failed thread start is never retried, and the reasoning stage latches 'solver'). The gate goes to
   * governSolvers with the pool. With the heap flag (U-O1) the labelled stand-in check is used, as above.
   */
  const gates = new WeakMap<object, any>();
  async function governedSolvers(gov: any) {
    const gate = typeof G.ports.spawnGate === 'function' ? G.ports.spawnGate(spawnSolverThread) : undefined;
    const check = HEAP_FLAG ? STAND_IN_CHECK : () => A7.startupChecks({ ...ROOT_CHECK, gov });
    const iso = await startSolvers({ check, ...(gate === undefined ? {} : { spawn: () => gate.spawn() }) });
    if (gate !== undefined) gates.set(iso, gate);
    return iso;
  }
  /** Post-cutoff V: with Agent 7's delivery-pass guard where it exists (380963b); `pass: false` leaves it out. */
  /** `transport` stands for the device's own transport, under Agent 7's governed port, where Agent 1's would be. */
  const governedBridge = (gov: any, iso: any, o: { readonly pass?: boolean; readonly transport?: (d: any) => any } = {}) => composeBridge({
    solvers: G.ports.governSolvers(iso, gov, gates.has(iso) ? { gate: gates.get(iso) } : {}),
    wrap: { source: (s) => G.ports.governRecognition(s, gov), render: (r) => G.ports.governRender(r, gov), device: (d) => G.ports.governDelivery(o.transport?.(d) ?? d, gov),
      ...(o.pass !== false && typeof G.ports.governDeliveryPass === 'function' ? { pass: (d: any) => G.ports.governDeliveryPass(d, gov) } : {}) },
  });
  const guardSkip = typeof G.ports?.governDeliveryPass === 'function' ? undefined : 'combined tree with Agent 7 380963b (delivery-pass guard) or later only';

  test('[root, governed] through Agent 2\'s flow: the same document, every stage admitted and released, no solver thread left resident', async (t) => {
    const g = await governor();
    const iso = await governedSolvers(g.gov);
    t.after(async () => { await iso.close(); g.gov.stop(); });
    // Agent 7 8dcd753 (OD-T1-P): without the heap flag, the solver start-up probe was admitted as a stage of the ready governor.
    const startup = g.stages().filter((r: any) => r.stage === 'startup-probe').map((r: any) => r.outcome);
    t.diagnostic(`start-up probe stages: ${JSON.stringify(startup)} (heap flag ${HEAP_FLAG})`);
    if (!HEAP_FLAG && typeof P7.PROBE_PEAK_MB === 'number') assert.deepEqual(startup, ['done'], 'the solver start-up probe was not admitted through the governor');
    const docs: string[] = [];
    for (const b of [await governedBridge(g.gov, iso), await composeBridge()]) {
      await b.start();
      const before = g.stages().length;
      b.write(QUESTION);
      const { result, reports } = await b.poll();
      assert.deepEqual(result.outcomes.map((x: any) => x.status), ['composed']);
      assert.equal(result.responses[0].provenance.verified, true);
      assert.deepEqual(reports.map((r: any) => r.status), ['delivered']);
      docs.push(text(result.responses[0]));
      if (docs.length === 1) {
        const run = g.stages().slice(before);
        t.diagnostic(`stages of the look and delivery: ${JSON.stringify(run.map((r: any) => [r.stage, r.outcome, r.released.map((x: any) => `${x.name}:${x.ok}`)]))}`);
        assert.deepEqual(run.filter((r: any) => r.outcome !== 'done').map((r: any) => [r.stage, r.outcome, r.reason]), []);
        const names = run.map((r: any) => r.stage);
        assert.ok(names.includes('recognition') && names.includes('reasoning'), `stages: ${names}`);
        assert.deepEqual(names.slice(-2), ['render', 'delivery']);
        assert.equal(iso.stats().live, 0, 'a solver thread stayed resident after the reasoning stage');
      }
    }
    assert.equal(docs[0], docs[1], 'the governed document differs from the ungoverned one');
  });

  test('[root, governed] below the owner\'s 300 MB floor nothing is read, answered or delivered; after 30 s of stability the command is answered exactly once', async (t) => {
    const g = await governor();
    const iso = await governedSolvers(g.gov);
    t.after(async () => { await iso.close(); g.gov.stop(); });
    const b = await governedBridge(g.gov, iso);
    await b.start();
    b.write(QUESTION);
    g.memory.availableMB = 250;
    await g.clock.advance(2_000);
    const refused = await b.poll();
    t.diagnostic(`under pressure: governor ${g.gov.state}; failures ${refused.result.recognitionFailures.length}; stages ${JSON.stringify(g.stages().slice(-3).map((r: any) => [r.stage, r.outcome, r.refusal ?? null]))}`);
    assert.equal(refused.result.responses.length + refused.reports.length + b.device.uploads.length, 0, 'something was answered or delivered below the floor');
    assert.ok(g.stages().some((r: any) => r.stage === 'recognition' && r.outcome === 'refused'), 'recognition was not refused');
    assert.equal(b.llm.calls.length, 0);
    g.memory.availableMB = 2_000;
    await g.clock.advance(31_000);
    assert.equal(g.gov.state, 'ready', g.gov.status().reason);
    const { result, reports } = await b.poll();
    assert.deepEqual(result.outcomes.map((x: any) => x.status), ['composed'], 'the command written under pressure was lost');
    assert.deepEqual(reports.map((r: any) => r.status), ['delivered']);
    assert.equal((await b.poll()).reports.length, 0);
    assert.equal(b.device.uploads.length, 1, 'answered or delivered twice');
  });

  /**
   * The bridge process stops after composing, before its delivery pass. The next process starts a new governor,
   * which observes its 30 s window, and runs RR-3 (recover, then pending deliveries) before its first poll.
   * `governed`: which of the new process's delivery ports the governor wraps.
   */
  async function pendingAtRestart(t: any, governed: { readonly render: boolean }) {
    const g = await governor();
    const iso = await governedSolvers(g.gov);
    t.after(async () => { await iso.close(); g.gov.stop(); });
    const a = await governedBridge(g.gov, iso);
    await a.start();
    a.write(QUESTION);
    assert.deepEqual((await a.poll(live(), { deliver: false })).result.outcomes.map((x: any) => x.status), ['composed']);
    const g2 = await governor({ ready: false });
    t.after(() => g2.gov.stop());
    const b = await composeBridge({ shared: a.shared, wrap: {
      ...(governed.render ? { render: (r: any) => G.ports.governRender(r, g2.gov) } : {}), device: (d: any) => G.ports.governDelivery(d, g2.gov) } });
    const early = (await b.restart()).reports;
    await g2.clock.advance(31_000);
    const later = (await b.poll()).reports;
    t.diagnostic(`governor ${g2.gov.state}; while observing: ${JSON.stringify(early.map((r: any) => r.status))}; once ready: ${JSON.stringify(later.map((r: any) => r.status))}; uploads ${b.device.uploads.length}`);
    return { early, later, uploads: b.device.uploads.length };
  }

  // T-G1, formerly a failing todo: fixed at A2 7153a1f, checked through this root with a mutation (§12.16). A plain test from §12.19.
  test('[root, governed, T-G1] a render refused at a restart (the 30 s window) does not fail the composed answer: it is delivered once when the governor is ready', async (t) => {
    const r = await pendingAtRestart(t, { render: true });
    assert.deepEqual(r.early.filter((x: any) => x.status === 'failed'), [], 'a resource refusal failed the answer for good');
    assert.equal(r.uploads, 1, 'the composed answer was never delivered');
  });

  // T-G2, formerly a failing todo: fixed at A7 380963b (§12.9). A plain test from §12.19.
  test('[root, governed, T-G2] an upload refused at a restart is "not sent": retried when the governor is ready, never left for reconciliation or the owner', async (t) => {
    const r = await pendingAtRestart(t, { render: false });
    assert.deepEqual(r.early.map((x: any) => x.status), ['retry-later'], 'a refused upload was treated as possibly sent');
    assert.deepEqual(r.later.map((x: any) => x.status), ['delivered']);
    assert.equal(r.uploads, 1);
  });

  // Post-cutoff T (A7 418c42d): the same refusal without a restart. The answer is composed; before a delivery pass
  // renders it, available memory falls below the floor and the governor's 1 Hz sampling sees it (Agent 7's C-1,
  // C-3b and C-6 refuse the render at the same point). A synchronous render is admitted on the last reading.
  // Without Agent 7's pass guard (post-cutoff V), which would not start this pass: the render reaches Agent 2.
  // T-G1, formerly a failing todo: fixed at A2 7153a1f (§12.16). A plain test from §12.19.
  test('[root, governed, T-G1] a render refused in a later delivery pass keeps the composed answer: delivered once when the governor is ready again', async (t) => {
    const g = await governor();
    const iso = await governedSolvers(g.gov);
    t.after(async () => { await iso.close(); g.gov.stop(); });
    const b = await governedBridge(g.gov, iso, { pass: false });
    await b.start();
    b.write(QUESTION);
    assert.deepEqual((await b.poll(live(), { deliver: false })).result.outcomes.map((x: any) => x.status), ['composed']);
    g.memory.availableMB = 250;
    await g.clock.advance(2_000);
    const first = await b.poll();
    t.diagnostic(`governor ${g.gov.state}; delivery ${JSON.stringify(first.reports.map((r: any) => [r.status, r.attempts]))}; render ${JSON.stringify(g.stages().filter((r: any) => r.stage === 'render').map((r: any) => [r.outcome, r.refusal ?? null]))}`);
    assert.equal(b.device.uploads.length, 0, 'delivered below the floor');
    assert.deepEqual(first.reports.filter((r: any) => r.status === 'failed'), [], 'a resource refusal failed the answer for good');
    g.memory.availableMB = 2_000;
    await g.clock.advance(31_000);
    assert.equal(g.gov.state, 'ready', g.gov.status().reason);
    const later = await b.poll();
    assert.deepEqual(later.reports.map((r: any) => r.status), ['delivered'], 'the composed answer was never delivered');
    assert.equal(b.device.uploads.length, 1);
  });

  // Post-cutoff V (A7 380963b): Agent 7's delivery-pass guard. A pass starts only while the governor admits
  // rendering and delivery, so the case above keeps its answer. Agent 2's render handling is unchanged.
  test('[root, governed, T-G1 guard] with Agent 7\'s pass guard no delivery pass starts below the floor: the composed answer is kept and delivered once when the governor is ready again', { skip: guardSkip }, async (t) => {
    const g = await governor();
    const iso = await governedSolvers(g.gov);
    t.after(async () => { await iso.close(); g.gov.stop(); });
    const b = await governedBridge(g.gov, iso);
    await b.start();
    b.write(QUESTION);
    assert.deepEqual((await b.poll(live(), { deliver: false })).result.outcomes.map((x: any) => x.status), ['composed']);
    g.memory.availableMB = 250;
    await g.clock.advance(2_000);
    const first = await b.poll();
    assert.deepEqual([first.reports.length, b.device.uploads.length], [0, 0], 'a pass ran below the floor');
    assert.equal(g.stages().filter((r: any) => r.stage === 'render').length, 0, 'the render was reached');
    g.memory.availableMB = 2_000;
    await g.clock.advance(31_000);
    assert.deepEqual((await b.poll()).reports.map((r: any) => r.status), ['delivered']);
    assert.equal(b.device.uploads.length, 1);
  });

  // The guard admits a pass on the last reading. An upload is admitted on a fresh one (Agent 7: async stages sample at
  // admission) and the next synchronous render uses that reading. So memory that falls during an admitted pass
  // refuses the next answer's render, and Agent 2 removes that answer.
  // T-G1 inside an admitted pass, formerly a failing todo: fixed at A2 7153a1f (§12.16). A plain test from §12.19.
  test('[root, governed, T-G1 guard] memory that falls inside an admitted pass does not cost the next answer: both are delivered once when the governor is ready again', { skip: guardSkip }, async (t) => {
    const g = await governor();
    const iso = await governedSolvers(g.gov);
    t.after(async () => { await iso.close(); g.gov.stop(); });
    const b = await governedBridge(g.gov, iso);
    await b.start();
    b.write(QUESTION);
    b.write(QUESTION, { page: 1, seed: 2 });
    assert.deepEqual((await b.poll(live(), { deliver: false })).result.outcomes.map((x: any) => x.status), ['composed', 'composed']);
    g.memory.availableMB = 250; // the sampler has not seen it: the last reading still admits the pass and the first render
    const first = await b.poll();
    t.diagnostic(`delivery ${JSON.stringify(first.reports.map((r: any) => [r.status, r.attempts]))}; stages ${JSON.stringify(g.stages().filter((r: any) => r.stage === 'render' || r.stage === 'delivery').map((r: any) => [r.stage, r.outcome, r.refusal ?? null]))}`);
    assert.equal(b.device.uploads.length, 0, 'delivered below the floor');
    assert.deepEqual(first.reports.filter((r: any) => r.status === 'failed'), [], 'a resource refusal failed an answer for good');
    g.memory.availableMB = 2_000;
    await g.clock.advance(31_000);
    const later = await b.poll();
    assert.deepEqual(later.reports.map((r: any) => r.status), ['delivered', 'delivered'], 'a composed answer was never delivered');
    assert.equal(b.device.uploads.length, 2);
  });

  // After A2 7153a1f (T-G1; Agent 9's memory7 T-G1f checks the coordinator with a synthetic refusal): a refused UPLOAD
  // is a not-sent attempt. Here the refusal is Agent 7's, through the root's ports. Each pass is admitted on a ready
  // reading, and its upload samples a fresh one: 360 MB, above the owner's floor and below Agent 7's upload admission.
  // At the coordinator's attempt limit the answer goes to the owner (needs-owner, evidence 'resource-refused'). It is
  // kept, rendered once, and no restart uploads it on its own.
  test('[root, governed, T-G1 limit] uploads refused by the governor up to the attempt limit keep the answer for the owner; a restart does not upload it again', { skip: guardSkip }, async (t) => {
    const g = await governor();
    const iso = await governedSolvers(g.gov);
    t.after(async () => { await iso.close(); g.gov.stop(); });
    const b = await governedBridge(g.gov, iso);
    await b.start();
    b.write(QUESTION);
    assert.deepEqual((await b.poll(live(), { deliver: false })).result.outcomes.map((x: any) => x.status), ['composed']);
    const passes: string[][] = [];
    for (let i = 0; i < 6 && !passes.flat().some((s) => s !== 'retry-later'); i++) {
      g.memory.availableMB = 2_000;
      await g.clock.advance(31_000);
      assert.equal(g.gov.state, 'ready', g.gov.status().reason);
      g.memory.availableMB = 360; // first seen by the upload's fresh reading
      passes.push((await b.poll()).reports.map((r: any) => r.status));
    }
    const entries = async () => {
      const out: { key: string; state: string; attempts: number }[] = [];
      for (const k of await b.shared.store.keys('ledger')) {
        if (!k.startsWith('act-v2-')) continue; // Agent 2's entry records (ledger.ts ENTRY_PREFIX); the namespace holds others
        const v = await b.shared.store.get('ledger', k);
        let e: any = null;
        try { e = v === null ? null : JSON.parse(new TextDecoder().decode(v)); } catch { e = null; }
        if (e?.kind === 'ANSWER') out.push({ key: k, state: e.state, attempts: e.attempts });
      }
      return out;
    };
    const responses = M.ai.createResponseStore(b.shared.store);
    const renders = () => g.stages().filter((r: any) => r.stage === 'render' && r.outcome === 'done').length;
    const [entry] = await entries();
    t.diagnostic(`passes ${JSON.stringify(passes)}; uploads ${b.device.uploads.length}; renders ${renders()}; ledger ${JSON.stringify([entry?.state, entry?.attempts])}; delivery stages ${JSON.stringify(g.stages().filter((r: any) => r.stage === 'delivery').map((r: any) => [r.outcome, r.refusal ?? null]))}`);
    assert.equal(b.device.uploads.length, 0, 'an upload went through below upload admission');
    assert.deepEqual(passes.flat().filter((s) => s === 'failed'), [], 'a resource refusal failed the answer for good');
    assert.deepEqual(passes, [['retry-later'], ['retry-later'], ['needs-owner']], 'not three refused attempts ending with the owner');
    assert.deepEqual([entry?.state, entry?.attempts], ['needs-owner', 3]);
    assert.equal((await responses.evidence(entry.key))?.reason, 'resource-refused');
    assert.notEqual(await responses.load(entry.key), null, 'the undelivered answer was deleted');
    assert.equal(renders(), 1, 'the stored bytes were rendered again');
    // Memory returns and the bridge restarts: recovery and later passes leave the answer to the owner.
    g.memory.availableMB = 2_000;
    await g.clock.advance(31_000);
    const again = [...(await b.restart()).reports, ...(await b.poll()).reports].map((r: any) => r.status);
    assert.equal(b.device.uploads.length, 0, `uploaded again without the owner: ${JSON.stringify(again)}`);
    assert.equal(renders(), 1, 'rendered again after the restart');
    assert.equal((await entries())[0]?.state, 'needs-owner');
    assert.notEqual(await responses.load(entry.key), null, 'deleted after the restart');
  });

  /** The ledger key of the one composed ANSWER (Agent 2's entry records, ledger.ts ENTRY_PREFIX 'act-v2-'). */
  const composedKey = async (b: any): Promise<string | undefined> => {
    let key: string | undefined;
    for (const k of await b.shared.store.keys('ledger')) {
      if (!k.startsWith('act-v2-')) continue;
      const v = await b.shared.store.get('ledger', k);
      let e: any = null;
      try { e = v === null ? null : JSON.parse(new TextDecoder().decode(v)); } catch { e = null; }
      if (e?.kind === 'ANSWER' && e.state === 'composed') key = k;
    }
    return key;
  };
  /** Composes one answer and leaves it undelivered: the start of every #15 cancellation case (governed unless told). */
  const composedBridge = async (t: any, transport?: (d: any) => any, governed = true) => {
    let g: any = null, b: any;
    if (governed) {
      g = await governor();
      const iso = await governedSolvers(g.gov);
      t.after(async () => { await iso.close(); g.gov.stop(); });
      b = await governedBridge(g.gov, iso, transport === undefined ? {} : { transport });
    } else b = await composeBridge(transport === undefined ? {} : { wrap: { device: transport } });
    await b.start();
    b.write(QUESTION);
    assert.deepEqual((await b.poll(live(), { deliver: false })).result.outcomes.map((x: any) => x.status), ['composed']);
    const key = await composedKey(b);
    assert.notEqual(key, undefined, 'precondition: one composed answer');
    return { g, b, key: key! };
  };
  /** Later delivery passes and a restart: an answer the owner cancelled is never uploaded or reported delivered. */
  const neverLater = async (b: any, uploads: number) => {
    const later = [...(await b.deliver()), ...(await b.restart()).reports].map((r: any) => r.status);
    assert.equal(b.device.uploads.length, uploads, `uploaded again after the owner's cancellation: ${JSON.stringify(later)}`);
    assert.ok(!later.includes('delivered'), `reported delivered later: ${JSON.stringify(later)}`);
    return later;
  };

  // #15 residual (Agent 5, #15 7757946386), formerly a failing todo: the owner cancels while the governed upload waits
  // for its admission reading. Fixed at A2 f381ad7 (#15 7758450898): cancel() stops the request's started work before
  // its marker, as a lock write does, and Agent 7 (6f1e4ff) re-checks the caller's signal after the reading.
  test('[root, governed, #15 cancel] the owner cancels while the upload waits for its admission reading: nothing is uploaded or reported delivered', { skip: guardSkip }, async (t) => {
    const { g, b, key } = await composedBridge(t);
    const hold = g.holdNextReading(); // the next reading is the upload's admission (the pass guard and the render use the last one)
    const pass = b.deliver();
    await hold.reached;
    assert.equal(await b.pc.cancel(key), true, 'precondition: the cancellation was accepted');
    hold.release();
    const reports = (await pass).map((r: any) => r.status);
    const later = await neverLater(b, 0);
    t.diagnostic(`reports ${JSON.stringify(reports)}; later ${JSON.stringify(later)}; uploads ${b.device.uploads.length}`);
    assert.equal(b.device.uploads.length, 0, `uploaded after the owner's cancellation was accepted: ${JSON.stringify(reports)}`);
    assert.deepEqual(reports, ['abandoned-cancelled'], 'not abandoned as cancelled');
  });

  /**
   * The device's transport, held inside its first upload (admitted: the transport has started), then acting as `mode`
   * says: 'not-sent' stops and says nothing was sent (H1-V18's marker), 'unknown' stops without knowing, 'ignores'
   * finishes the upload. `settled` resolves when that upload has ended, whatever the coordinator was told before.
   */
  const heldTransport = (mode: 'not-sent' | 'unknown' | 'ignores') => {
    let hit!: () => void, release!: () => void, done!: () => void, seen: AbortSignal | undefined;
    const reached = new Promise<void>((r) => { hit = r; });
    const opened = new Promise<void>((r) => { release = r; });
    const settled = new Promise<void>((r) => { done = r; });
    let first = true;
    const wrap = (d: any) => Object.assign(Object.create(d), {
      async uploadPdf(request: any, signal?: AbortSignal) {
        if (!first) return d.uploadPdf(request, signal);
        first = false; seen = signal; hit();
        try {
          await opened;
          if (mode !== 'ignores' && signal?.aborted) {
            throw Object.assign(new Error(mode === 'not-sent' ? 'stopped before sending' : 'stopped; the document may exist'),
              mode === 'not-sent' ? { uploadOutcome: M.ai.UPLOAD_NOT_SENT ?? 'not-sent' } : {});
          }
          return await d.uploadPdf(request, mode === 'ignores' ? undefined : signal);
        } finally { done(); }
      },
    });
    return { wrap, reached, release, settled, told: () => seen?.aborted === true };
  };
  const inTransport = async (t: any, mode: 'not-sent' | 'unknown' | 'ignores', stop: 'cancel' | 'lock' = 'cancel', governed = true) => {
    const tr = heldTransport(mode);
    const { b, key } = await composedBridge(t, tr.wrap, governed);
    const pass = b.deliver();
    await tr.reached;
    if (stop === 'cancel') assert.equal(await b.pc.cancel(key), true, 'precondition: the cancellation was accepted');
    else await b.pc.lock();
    const told = tr.told();
    tr.release();
    const reports = (await pass).map((r: any) => r.status);
    await tr.settled;
    const uploads = b.device.uploads.length;
    const later = stop === 'cancel' ? await neverLater(b, uploads) : [];
    t.diagnostic(`${stop}: transport told to stop: ${told}; reports ${JSON.stringify(reports)}; uploads ${uploads}; later ${JSON.stringify(later)}`);
    assert.ok(told, 'the running upload was not told to stop');
    return { reports, uploads };
  };

  // #15 (A2 f381ad7): the owner cancels while the upload is already in the transport. The transport is told to stop,
  // and nothing is ever uploaded a second time (OD-1). Since A7 72000b7, Agent 7's governed port waits (bounded, slot
  // held) for the transport's own answer, so Agent 2 reports what the transport did (the precision test below, §12.24);
  // before, it reported the stop at once and kept the request for reconciliation (§12.23). Safe either way.
  test('[root, governed, #15 cancel in transport] the running upload is told to stop; a transport that stops sends nothing, and nothing is uploaded later', { skip: guardSkip }, async (t) => {
    for (const mode of ['not-sent', 'unknown'] as const) {
      const { reports, uploads } = await inTransport(t, mode);
      assert.equal(uploads, 0, `${mode}: uploaded`);
      assert.ok(!reports.includes('delivered'), `${mode}: reported delivered: ${JSON.stringify(reports)}`);
    }
    // 'unknown' is exactly Agent 2's ambiguous case: kept for reconciliation, never retried (OD-1).
    assert.deepEqual((await inTransport(t, 'unknown')).reports, ['needs-reconciliation']);
  });
  test('[root, governed, #15 cancel in transport, control] a transport that ignores its signal finishes: one upload, never a second', { skip: guardSkip }, async (t) => {
    const { uploads } = await inTransport(t, 'ignores');
    assert.equal(uploads, 1, 'the control did not reach the transport, or uploaded twice');
  });
  // #15 precision (Agent 5, §12.23), formerly a failing todo: through Agent 7's governed port, a stop during the transport
  // reached Agent 2 before the transport answered. Fixed at A7 72000b7 (#15 7759025112): the delivery stage waits, bounded
  // and with its slot held, for the transport's own answer (StageOptions.cancelGraceMs; governDelivery uses 2 s).
  test('[root, governed, #15 stop in transport, precision] the coordinator reports what the transport did: not sent is abandoned, finished is delivered', { skip: guardSkip }, async (t) => {
    const got = {
      cancelNotSent: (await inTransport(t, 'not-sent')).reports,
      cancelFinished: (await inTransport(t, 'ignores')).reports,
      lockNotSent: (await inTransport(t, 'not-sent', 'lock')).reports,
    };
    t.diagnostic(JSON.stringify(got));
    assert.deepEqual(got, { cancelNotSent: ['abandoned-cancelled'], cancelFinished: ['delivered'], lockNotSent: ['abandoned-locked'] });
  });
  test('[root, #15 stop in transport, ungoverned control] with the transport as the port, Agent 2 reports what the transport did', async (t) => {
    const got = {
      cancelNotSent: (await inTransport(t, 'not-sent', 'cancel', false)).reports,
      cancelFinished: (await inTransport(t, 'ignores', 'cancel', false)).reports,
      lockNotSent: (await inTransport(t, 'not-sent', 'lock', false)).reports,
    };
    t.diagnostic(JSON.stringify(got));
    assert.deepEqual(got, { cancelNotSent: ['abandoned-cancelled'], cancelFinished: ['delivered'], lockNotSent: ['abandoned-locked'] });
  });
});

// Post-cutoff T (A7 418c42d, finding I-1): without a recognition cache Agent 2's flow reads every page of the
// notebook on every poll; Agent 1's real recognizer takes seconds per page. The production root passes Agent 2's
// createRecognitionCache() (bounded, in memory). This measures what composeBridge now does by default.
const cacheSkip = skip ?? (typeof M.rec.createRecognitionCache === 'function' ? undefined : 'combined tree with Agent 2\'s recognition cache only');
describe('Reference composition root with Agent 2\'s recognition cache (post-cutoff T: A7 418c42d, I-1)', { skip: cacheSkip }, () => {
  /** Records the page of every read the reading source is asked for (production: Agent 1's ink adapter). */
  const counting = (reads: number[]) => (s: any) => ({ info: s.info, read: (p: any, signal: AbortSignal) => { reads.push(p.pageIndex); return s.read(p, signal); } });

  test('[root, I-1] with the cache a poll reads only the page that changed; the command is still answered once', async (t) => {
    const seen: Record<string, number[][]> = {};
    for (const cache of [true, false]) {
      const reads: number[] = [];
      const b = await composeBridge({ cache, wrap: { source: counting(reads) } });
      await b.start();
      const perPoll: number[][] = [];
      const poll = async () => { const from = reads.length; const r = await b.poll(); perPoll.push(reads.slice(from)); return r; };
      b.write([{ text: 'evolution', kind: 'text' }], { page: 1 }); // a note on page 2, no command
      await poll();
      b.write([{ text: '3x - 5 = 7', kind: 'math' }, { text: 'ANSWER', kind: 'text' }]); // the question on page 1
      const { result, reports } = await poll();
      assert.deepEqual(result.outcomes.map((x: any) => x.status), ['composed']);
      assert.match(text(result.responses[0]), /x\s*=\s*4\b/);
      assert.deepEqual(reports.map((r: any) => r.status), ['delivered']);
      const quiet = await poll(); // nothing written since
      assert.equal(quiet.result.responses.length + quiet.reports.length, 0, 'answered or delivered twice');
      assert.equal(b.device.uploads.length, 1);
      seen[cache ? 'cached' : 'uncached'] = perPoll;
    }
    t.diagnostic(`pages read per poll (0-based): ${JSON.stringify(seen)}`);
    assert.deepEqual(seen.uncached, [[0, 1], [0, 1], [0, 1]], 'without the cache every page is read on every poll');
    assert.deepEqual(seen.cached, [[0, 1], [0], []], 'with the cache only the changed page is read');
  });
});

// Post-cutoff U: Agent 2's D4 (cbba702, owner decision D4). A possible ANSWER (exact, read below 0.9 but at 0.3 or more)
// is held for the owner's confirmation at the PC. The root follows Agent 2's R4 and R5 (docs/agent2/D4-D5-IMPLEMENTATION.md
// §3): the PC lists the holds, confirms with an owner action minted on the owner's step, and at once runs a pass over the
// confirmed version, then delivery. The exports are Agent 1's: a new snapshot reference on every export.
const d4Skip = skip ?? (typeof M.act.POSSIBLE_ANSWER_FLOOR === 'number' ? undefined : 'combined tree with Agent 2 cbba702 (D4) or later only');
describe('Reference composition root with Agent 2\'s D4: the owner confirms a possible ANSWER at the PC (post-cutoff U: A2 cbba702)', { skip: d4Skip }, () => {
  const QUESTION: readonly Line[] = [{ text: '3x - 5 = 7', kind: 'math' }, { text: 'ANSWER', kind: 'text' }];
  /** A started bridge over Agent 1's exports, with the question read at 0.97 and the ANSWER under it at 0.6. */
  async function held() {
    const b = await composeBridge({ snapshots: 'per-export' });
    await b.start();
    b.write(QUESTION, { scores: { 1: 0.6 } });
    const { result, reports } = await b.poll();
    return { b, result, reports, list: await b.pc.holds() };
  }
  const notesOf = (r: any, type: string) => (r?.notes ?? []).filter((n: any) => n.type === type).map((n: any) => [n.pageIndex, n.reason ?? null]);

  test('[root, D4] a possible ANSWER is held; the owner confirms it at the PC; it is answered and delivered once, saying how it was read', async () => {
    const { b, result, reports, list } = await held();
    assert.deepEqual(notesOf(result, 'answer-held'), [[0, 'new']]);
    assert.equal(result.responses.length + reports.length + b.device.uploads.length + b.llm.calls.length, 0, 'something ran before the owner confirmed');
    assert.equal(list.length, 1);
    assert.deepEqual([list[0].pageIndex, list[0].confidence, list[0].state], [0, 0.6, 'held']);
    assert.deepEqual(list[0].question.map((l: any) => l.confidence), [0.97], 'the PC shows the question with its own confidence');
    const done = await b.pc.confirm(list[0]);
    assert.equal(done.status, 'confirmed');
    assert.deepEqual(notesOf(done.result, 'answer-confirmed'), [[0, null]]);
    assert.deepEqual(done.result.outcomes.map((x: any) => x.status), ['composed']);
    const doc = done.result.responses[0];
    assert.match(text(doc), /x\s*=\s*4\b/);
    assert.match(text(doc), /read with low confidence \(0\.6\)/);
    assert.ok(doc.warnings.includes('answer-command-confirmed-by-owner'));
    assert.deepEqual(done.reports.map((r: any) => r.status), ['delivered']);
    assert.equal(b.device.uploads.length, 1);
    assert.equal((await b.pc.confirm(list[0])).status, 'refused-duplicate', 'a confirmation was used twice');
    const later = await b.poll();
    assert.equal(later.result.responses.length + later.reports.length, 0, 'answered twice');
    assert.equal(b.device.uploads.length, 1);
  });

  test('[root, D4] the owner declines at the PC: the command is never answered', async () => {
    const { b, list } = await held();
    assert.equal(await b.pc.decline(list[0]), 'declined');
    const later = await b.poll();
    assert.equal(later.result.responses.length + b.device.uploads.length + b.llm.calls.length, 0);
    assert.deepEqual(await b.pc.holds(), []);
  });

  test('[root, D4, R5] with Agent 1\'s exports a confirmation left to the next poll is void; carried out at once on the confirmed version, it answers once', async () => {
    const { b, list } = await held();
    assert.equal((await b.pc.confirm(list[0], { carryOut: false })).status, 'confirmed');
    const next = await b.poll(); // a fresh export: the same ink under a new snapshot reference
    assert.deepEqual(notesOf(next.result, 'confirmation-void'), [[0, 'changed']]);
    assert.equal(next.result.responses.length + b.device.uploads.length + b.llm.calls.length, 0, 'a void confirmation was carried out');
    const [again] = await b.pc.holds();
    assert.equal(again.state, 'held', 'the owner can confirm the reading now shown');
    const done = await b.pc.confirm(again);
    assert.deepEqual(done.result.outcomes.map((x: any) => x.status), ['composed']);
    assert.deepEqual(done.reports.map((r: any) => r.status), ['delivered']);
    assert.equal(b.device.uploads.length, 1);
  });

  // After cutoff V: Agent 10's companion (602ff4f) over the root's PC actions. It shows opaque references and versions;
  // its confirm runs the root's R5 job.
  test('[root, PC companion, D4] the owner confirms through Agent 10\'s companion: answered and delivered once, and no hold id or binding reaches the interface', { skip: pcSkip ?? (pcD4 ? undefined : 'Agent 10 602ff4f (D4 binding) or later only') }, async () => {
    const { b, list } = await held();
    const port = b.companionPort();
    assert.equal(port.capabilities.d4, 'application');
    const shown = await port.held();
    assert.equal(shown.length, 1);
    assert.ok(![list[0].id, list[0].binding].some((x: string) => JSON.stringify(shown).includes(x)), 'a hold id or binding reached the interface');
    assert.deepEqual([shown[0].page, shown[0].questionUncertain, shown[0].confidence], [1, false, 0.6]);
    assert.equal((await port.confirm(shown[0].ref, shown[0].version)).outcome, 'confirmed');
    assert.equal(b.device.uploads.length, 1, 'not answered and delivered once');
    assert.equal((await port.confirm(shown[0].ref, shown[0].version)).outcome, 'used');
    assert.equal((await b.poll()).result.responses.length, 0);
    assert.equal(b.device.uploads.length, 1, 'answered twice');
  });

  // Post-cutoff U, found by a probe: Agent 10's companion has no wording for Agent 2's D4 notes (its port declares D4
  // unavailable, so this is latent until Agent 1 puts notes on the port).
  // V-A10-1, formerly a failing todo: fixed at A10 602ff4f (§12.9). A plain test from §12.19.
  test('[root, PC companion, D4 notes] every D4 note this flow reports has a companion view', { skip: pcSkip }, async (t) => {
    const { b, result, list } = await held();
    const notes = [...result.notes];
    await b.pc.confirm(list[0], { carryOut: false });
    notes.push(...(await b.poll()).result.notes);
    const [again] = await b.pc.holds();
    notes.push(...(await b.pc.confirm(again)).result.notes);
    t.diagnostic(`notes: ${JSON.stringify(notes.map((n: any) => n.type))}`);
    const failing = notes.filter((n: any) => /^(answer-|confirmation-|hold-)/.test(n.type))
      .flatMap((n: any) => { try { C.states.noteView(n); return []; } catch (e: any) { return [`${n.type}: ${e.message}`]; } });
    assert.deepEqual(failing, []);
  });
});

// Post-cutoff U: Agent 7's OD-T1-L (6a93661, for Agent 6's S9 §11.2). The root runs startupChecks() and then
// requireSolverLimits(), which refuses solver threads, with no override, when the per-thread heap limit is not in
// force. This container sets the heap flag in NODE_OPTIONS (U-O1), under which no worker limit holds, so the tests of
// the check's outcome run it in a child process without the flag. After cutoff V the root's own start path calls it
// (startSolvers above, Agent 6 S9 §12.2); the first three tests cover that path in this process.
/** Agent 7's probe at 6a93661 compares heap_size_limit with the request plus a fixed slack; from 380963b it allocates (U-H1). */
const slackProbe = typeof P7.HEAP_LIMIT_SLACK_MB === 'number';
const limitSkip = isoSkip ?? (typeof A7.requireSolverLimits === 'function' ? undefined : 'combined tree with Agent 7 6a93661 (OD-T1-L) or later only');
const NODE_MAJOR = Number(process.versions.node.split('.')[0]);
/**
 * Runs `code` (an async function body) in a new Node process without the heap flag and returns its last output line,
 * parsed. The script comes on stdin with no options: threads inherit the process's options, and `--input-type=module`
 * would make their eval code a module.
 */
function withoutHeapFlag(code: string): any {
  const env = { ...process.env };
  delete env.NODE_OPTIONS; delete env.NODE_TEST_CONTEXT;
  const input = `(async () => {\n${code}\n})().catch((e) => { console.error(e); process.exit(1); });`;
  const r = spawnSync(process.execPath, ['-'], { env, input, encoding: 'utf8', timeout: 60_000 });
  assert.equal(r.status, 0, `child process failed: ${String(r.stderr).slice(0, 600)}`);
  return JSON.parse(String(r.stdout).trim().split('\n').at(-1) as string);
}
/** Module text for the child: the effective heap_size_limit (MB) of a thread started with `limits`. */
const READ_LIMIT = `const readLimit = (limits) => new Promise((res, rej) => { const w = new Worker("require('node:worker_threads').parentPort.postMessage(require('node:v8').getHeapStatistics().heap_size_limit)", { eval: true, resourceLimits: limits }); w.once('message', (l) => { void w.terminate(); res(Math.round(l / 1048576)); }); w.once('error', rej); });`;
describe('Reference composition root: the solver-thread heap limit is confirmed at start-up (post-cutoff U: A7 6a93661, OD-T1-L)', { skip: limitSkip }, () => {
  test('[root, OD-T1-L] the root runs the start-up check before its first solver thread; a refused check starts none, with no override', async (t) => {
    const calls: string[] = [];
    const spawn = () => { calls.push('spawn'); return spawnSolverThread(); };
    const admitting = async () => { calls.push('check'); return { ok: true, findings: [], processHeapFlag: false }; };
    const iso = await startSolvers({ check: admitting, spawn });
    t.after(() => iso.close());
    assert.deepEqual(calls, ['check'], 'a solver thread started before it was needed');
    assert.equal(await iso.warm(), true, 'no solver thread could start');
    assert.deepEqual(calls, ['check', 'spawn']);
    calls.length = 0;
    const refusing = async () => { calls.push('check'); return { ok: false, findings: ['solver thread heap limit not enforced'], processHeapFlag: false }; };
    await assert.rejects(startSolvers({ check: refusing, spawn }), (e: any) => e?.name === 'StartupRefusal' && /not enforced/.test(e.message));
    assert.deepEqual(calls, ['check'], 'a solver thread started after a refused check');
  });

  test("[root, OD-T1-L] the root's own start path in this process: solver threads start only where Agent 7's check finds the limit in force", async (t) => {
    let iso: any = null, refusal: any = null, spawned = 0;
    try { iso = await startSolvers({ spawn: () => { spawned++; return spawnSolverThread(); } }); } catch (e) { refusal = e; }
    t.after(() => iso?.close());
    const c = await processChecks;
    // After V (A7 cd3aefc): the root created its governor before the check and ran the check with it; where the check
    // probes (no heap flag), the probe is one admitted stage of that governor.
    const probeStages = processGovernor === undefined ? null : (await processGovernor).stages().filter((r: any) => r.stage === 'startup-probe').map((r: any) => r.outcome);
    t.diagnostic(`heap flag in this process: ${HEAP_FLAG}; check ok ${c?.ok}; findings ${JSON.stringify(c?.findings)}; probe ${JSON.stringify(c?.solverHeap)}; probe stages ${JSON.stringify(probeStages)}`);
    assert.equal(c?.processHeapFlag, HEAP_FLAG, 'the functional tests and Agent 7\'s check disagree about the heap flag');
    if (typeof G.gov?.createGovernor === 'function') assert.notEqual(processGovernor, undefined, 'the root ran the start-up check without creating its governor');
    assert.ok(!(c?.findings ?? []).some((f: string) => /no governor/.test(f)), 'the root ran the start-up check without its governor');
    if (HEAP_FLAG) {
      assert.equal(refusal?.name, 'StartupRefusal', 'the root started solver threads in a process with the heap flag');
      assert.equal(iso, null);
    } else {
      assert.equal(refusal, null, `refused without the heap flag: ${refusal?.message}`);
      assert.equal(await iso.warm(), true, 'no solver thread could start');
      if (probeStages !== null && typeof P7.PROBE_PEAK_MB === 'number') assert.deepEqual(probeStages, ['done'], "the start-up probe was not an admitted stage of the root's governor");
    }
    assert.equal(spawned, HEAP_FLAG ? 0 : 1);
  });

  test("[root, OD-T1-R] the root's pool starts a failed solver thread once per call: no retry, and the answer is not verified", { skip: POOL_START_ATTEMPTS ? undefined : 'combined tree with Agent 3 32b8eb0 (startAttempts) or later only' }, async (t) => {
    let starts = 0;
    // A thread that ends before it is ready: a start failure that is not for lack of memory, which the pool's
    // default would try three times.
    const exitsBeforeReady = () => { starts++; return new W.Worker('process.exit(1)', { eval: true }); };
    const iso = await startSolvers({ check: async () => ({ ok: true, findings: [], processHeapFlag: false }), spawn: exitsBeforeReady });
    t.after(() => iso.close());
    const b = await composeBridge({ solvers: iso.solvers });
    await b.start();
    b.write([{ text: '3x - 5 = 7', kind: 'math' }, { text: 'ANSWER', kind: 'text' }]);
    const { result } = await b.poll();
    t.diagnostic(`thread starts ${starts}; outcomes ${JSON.stringify(result.outcomes.map((x: any) => x.status))}; verified ${result.responses[0]?.provenance?.verified}`);
    assert.equal(starts, 1, 'the root tried a failed solver thread start again');
    assert.notEqual(result.responses[0]?.provenance?.verified, true, 'an answer was verified without a solver thread');
    if (result.responses.length > 0) assert.doesNotMatch(text(result.responses[0]), /x\s*=\s*4\b/, 'a result was shown without a solver thread');
  });

  test("[root, OD-T1-L, I-9] the root's solver limits are Agent 7's SOLVER_RESOURCE_LIMITS (and Agent 3's SOLVER_THREAD_LIMITS), and its check finds nothing in them", { skip: typeof A7.solverLimitFindings === 'function' ? undefined : 'combined tree with Agent 7 5c399ba (I-9) or later only' }, () => {
    assert.deepEqual(A7.solverLimitFindings(ROOT_CHECK.solverLimits), []);
    assert.deepEqual({ ...SOLVER_LIMITS }, { ...G.ports?.SOLVER_RESOURCE_LIMITS }, 'the reference root and Agent 7 spawn solver threads with different limits');
    // After V: Agent 3 exports the limits for its §10 host snippet (9ebe007), and the root spawns with them (H1-V3, one
    // source), so the comparison above is Agent 3's export against Agent 7's copy. This guards the single source.
    if (I.SOLVER_THREAD_LIMITS !== undefined) assert.deepEqual({ ...SOLVER_LIMITS }, { ...I.SOLVER_THREAD_LIMITS }, "the root does not spawn with Agent 3's SOLVER_THREAD_LIMITS (H1-V3: one source)");
  });

  test("[root, OD-T1-L] Agent 7's start-up check accepts the root's solver-thread limit in a process without the heap flag", {
    todo: NODE_MAJOR >= 24 && slackProbe ? `production-fail on Node ${process.versions.node} at A7 6a93661 (V-A7-1): heapLimitProbe() sets only the old generation, Node 24's default young generation adds 192 MB, so a 64 MB limit that holds reads 256 MB (> 64 + HEAP_LIMIT_SLACK_MB) and requireSolverLimits() refuses every solver thread; owner Agent 7 (its allocation probe, 380963b after the cutoff, does not depend on the version)` : undefined,
  }, () => {
    // After V (A7 cd3aefc): the check requires the governor, so the child runs it as the root does, with Agent 7's
    // governor ready after the owner's 30 s (the driven clock and synthetic readings of governor() above).
    const withGov = typeof G.gov?.createGovernor === 'function';
    const r = withoutHeapFlag(`
      const A = await import(${JSON.stringify(ACC.href)});
      const stages = [];
      let gov;
      if (${withGov}) {
        const Gv = await import(${JSON.stringify(new URL(GOV.gov, ROOT).href)});
        const clock = (${manualClock.toString()})();
        gov = Gv.createGovernor({ source: () => ({ availableMB: ${READINGS.availableMB}, paging: { in: 0, out: 0, kind: 'cumulative' } }), clock,
          journal: Gv.memoryJournal(), onRecord: (x) => { if (x.t === 'stage') stages.push(x.stage + ':' + x.outcome); }, releaseTimeoutMs: ${READINGS.releaseTimeoutMs} });
        await gov.start(); await clock.advance(31000);
      }
      const c = await A.startupChecks({ solverHeapMB: ${SOLVER_LIMITS.maxOldGenerationSizeMb}, ...${JSON.stringify(ROOT_CHECK)}, gov });
      let refused = null; try { A.requireSolverLimits(c); } catch (e) { refused = e.name + ': ' + e.message; }
      console.log(JSON.stringify({ flag: c.processHeapFlag, solverHeap: c.solverHeap, findings: c.findings, refused, state: gov?.state ?? null, stages }));
      gov?.stop();`);
    assert.equal(r.flag, false, 'the child process still has the heap flag');
    assert.equal(r.refused, null, `${JSON.stringify(r.findings)} ${JSON.stringify(r.solverHeap)} governor ${r.state}`);
    if (withGov && typeof P7.PROBE_PEAK_MB === 'number') assert.deepEqual(r.stages, ['startup-probe:done'], `governor ${r.state}: the probe was not an admitted stage`);
  });

  test("[root, OD-T1-L] the root's solver-thread limits bound the whole heap: it reads as the old generation + 48 MB on this Node version, and a thread that allocates is ended below that", () => {
    const r = withoutHeapFlag(`
      const { Worker } = require('node:worker_threads');
      const limits = ${JSON.stringify(SOLVER_LIMITS)};
      ${READ_LIMIT}
      const hog = await new Promise((res) => {
        const w = new Worker("const a = []; let mb = 0; const t = setInterval(() => { for (let i = 0; i < 8; i++) a.push(new Array(131072).fill(mb + i + 0.5)); mb += 8; require('node:worker_threads').parentPort.postMessage(mb); if (mb >= 400) clearInterval(t); }, 1);", { eval: true, resourceLimits: limits });
        let mb = 0; w.on('message', (m) => { mb = m; if (m >= 400) { void w.terminate(); res({ mb, code: null }); } });
        w.once('error', (e) => res({ mb, code: e.code }));
      });
      console.log(JSON.stringify({ old: await readLimit({ maxOldGenerationSizeMb: limits.maxOldGenerationSizeMb }), effectiveMB: await readLimit(limits), hog }));`);
    assert.equal(r.effectiveMB, SOLVER_LIMITS.maxOldGenerationSizeMb + 48, `with the old generation alone it reads ${r.old} MB`);
    // At 6a93661 this is the minimal fix for V-A7-1 too: probing these limits passes Agent 7's fixed-slack rule.
    if (slackProbe) assert.ok(r.effectiveMB <= SOLVER_LIMITS.maxOldGenerationSizeMb + P7.HEAP_LIMIT_SLACK_MB);
    assert.equal(r.hog.code, 'ERR_WORKER_OUT_OF_MEMORY', `a thread allocated ${r.hog.mb} MB`);
    assert.ok(r.hog.mb < SOLVER_LIMITS.maxOldGenerationSizeMb + 48, `a thread allocated ${r.hog.mb} MB under a ${SOLVER_LIMITS.maxOldGenerationSizeMb} MB limit`);
  });
});

// #9 (C3's claim 7789827077; Agent 2 02e8896, R9-F01; Agent 9 failures6, Agent 6 R-DEL-6, Codex 2 §4): a ledger
// record whose bytes are present but cannot be read is reported to the owner and quarantined, through the root's own
// start, restart and delivery passes over one shared store. This adds three things to Agent 2's own tests. The restart
// runs recovery (engine.recover), then a pass, then the PC unlock and baseline. Every stage is the real one: Agent 1's
// device mock, Agent 3's engine, and Agent 2's composer and coordinator. And a third kind of damage is covered: a
// record that parses but fails Agent 2's validation.
const r9Skip = skip ?? (typeof M.act.createLedger === 'function' && typeof M.act.createLedger(M.store.createMemoryStore()).unreadable === 'function'
  ? undefined : 'combined tree with Agent 2 02e8896 (R9-F01) or later only');
describe('Reference composition root with Agent 2\'s R9-F01: an unreadable ledger record (#9, A2 02e8896)', { skip: r9Skip }, () => {
  const QUESTION: readonly Line[] = [{ text: '3x - 5 = 7', kind: 'math' }, { text: 'ANSWER', kind: 'text' }];
  const enc = (s: string) => new TextEncoder().encode(s);
  /** Not JSON, cut short, and JSON that fails Agent 2's validation (a state the ledger does not know). */
  const DAMAGE = {
    malformed: (_: Uint8Array) => enc('{"v":2,"state":"??'),
    truncated: (b: Uint8Array) => b.slice(0, 10),
    invalid: (b: Uint8Array) => enc(JSON.stringify({ ...JSON.parse(new TextDecoder().decode(b)), state: 'archived' })),
  } as const;
  const QUARANTINED = { status: 'needs-owner', attempts: 0, reason: 'unreadable-record' };
  const shape = ({ status, attempts, reason }: any) => ({ status, attempts, reason });
  /** Two ANSWERs, composed and not delivered, with their ledger keys. */
  async function twoComposed() {
    const b = await composeBridge();
    await b.start();
    b.write(QUESTION);
    b.write(QUESTION, { page: 1, seed: 2 });
    const { result } = await b.poll(live(), { deliver: false });
    assert.deepEqual(result.outcomes.map((x: any) => x.status), ['composed', 'composed']);
    const [bad, good] = result.responses.map((r: any) => r.requestKey as string);
    return { b, bad: bad as string, good: good as string };
  }

  for (const [how, a] of [['malformed', 'a'], ['truncated', 'a'], ['invalid', 'an']] as const) {
    test(`[root, R9-F01] ${a} ${how} record is reported to the owner first, on every pass and after a restart; never uploaded or regenerated; the other answer is delivered once, and the restored record once`, async () => {
      const { b, bad, good } = await twoComposed();
      const original = (await b.shared.store.get('ledger', bad))!;
      const damaged = DAMAGE[how](original);
      await b.shared.store.put('ledger', bad, damaged);
      const passes: any[][] = [];
      for (let i = 0; i < 3; i++) passes.push([...await b.deliver()]);
      // The bridge process restarts over the same store and tablet: recovery, a pass and the PC unlock, then a poll.
      const after = await composeBridge({ shared: b.shared });
      passes.push([...(await after.restart()).reports]);
      const again = await after.poll();
      passes.push([...again.reports], [...await after.deliver()]);

      passes.forEach((r, i) => assert.deepEqual(r.length > 0 ? { key: r[0].requestKey, ...shape(r[0]) } : null, { key: bad, ...QUARANTINED }, `pass ${i} did not report it first: ${JSON.stringify(r.map(shape))}`));
      passes.forEach((r, i) => assert.equal(r.filter((x) => x.requestKey === bad).length, 1, `pass ${i} reported it more than once`));
      assert.deepEqual(passes.map((r) => r.filter((x) => x.requestKey !== bad).map((x) => x.status)), [['delivered'], [], [], [], [], []], 'the other answer did not proceed exactly once');
      assert.deepEqual(b.device.uploads.map((u: any) => u.requestKey), [good], 'uploaded');
      assert.equal(again.result.responses.length, 0, 'answered again after the restart');
      assert.equal(after.llm.calls.length, 0, 'the model was asked again after the restart');
      assert.deepEqual(await b.shared.store.get('ledger', bad), damaged, 'the record was rewritten');
      const responses = M.ai.createResponseStore(b.shared.store);
      assert.notEqual(await responses.load(bad), null, 'the composed answer was deleted');
      assert.equal(await responses.pdfState(bad), 'missing', 'it was rendered');

      // The owner restores the record from a backup: the normal lifecycle resumes, and it is delivered once.
      await b.shared.store.put('ledger', bad, original);
      assert.deepEqual((await after.deliver()).map((x: any) => [x.requestKey, x.status]), [[bad, 'delivered']]);
      assert.deepEqual(await after.deliver(), []);
      assert.deepEqual((await (await composeBridge({ shared: b.shared })).restart()).reports, [], 'a restart sent something again');
      assert.deepEqual(b.device.uploads.map((u: any) => u.requestKey), [good, bad]);
    });
  }

  // C3's claim: never treat an I/O failure as absence; fail closed when the store cannot establish scope. A restart
  // over a store that cannot list or read the ledger sends nothing and names nothing unreadable.
  test('[root, R9-F01] a store that cannot list or read the ledger fails the restart closed: nothing is sent, and the good request is never called unreadable', async () => {
    const { b, bad, good } = await twoComposed();
    await b.shared.store.put('ledger', bad, DAMAGE.malformed(new Uint8Array()));
    const faults = { listing: false, reads: false };
    const base: any = b.shared.store;
    const store = {
      ...base,
      async keys(ns: string) { if (ns === 'ledger' && faults.listing) throw new Error('synthetic I/O failure'); return base.keys(ns); },
      async get(ns: string, key: string) { if (ns === 'ledger' && faults.reads) throw new Error('synthetic I/O failure'); return base.get(ns, key); },
    };
    const after = await composeBridge({ shared: { store, device: b.device } });
    faults.listing = true;
    await assert.rejects(after.restart(), /synthetic I\/O failure/, 'a failed listing was taken for an empty ledger');
    faults.listing = false;
    faults.reads = true;
    await assert.rejects(after.deliver(), /synthetic I\/O failure/, 'a failed read was taken for an absent or unreadable record');
    faults.reads = false;
    assert.deepEqual(b.device.uploads, [], 'sent while the store could not establish scope');
    const r = await after.restart();
    assert.deepEqual(r.reports.map((x: any) => [x.requestKey === bad ? 'unreadable' : x.requestKey === good ? 'good' : 'other', x.status]), [['unreadable', 'needs-owner'], ['good', 'delivered']]);
    assert.deepEqual(shape(r.reports[0]), QUARANTINED);
    assert.deepEqual(b.device.uploads.map((u: any) => u.requestKey), [good]);
  });

  // #22 (C3's claim 7796469139; Agent 10 632ccbc): where the owner sees it. Before #22, Agent 10's companion listed
  // requests through ledger.list(OPEN) alone, which leaves an unreadable record out, so only the pass's report named it.
  // On a tree without #22 this control stays a failing todo.
  test('[root, PC companion, R9-F01] the companion shows the owner the request whose record cannot be read', { skip: pcSkip, todo: pcR9 ? undefined : '#22: Agent 10\'s requests() reads ledger.list(OPEN) alone, which leaves it out' }, async () => {
    const { b, bad } = await twoComposed();
    await b.shared.store.put('ledger', bad, DAMAGE.malformed(new Uint8Array()));
    assert.deepEqual(shape((await b.deliver())[0]), QUARANTINED);
    const shown = await b.companionPort().requests();
    assert.equal(shown.length, 1, `the companion shows ${JSON.stringify(shown)}`);
  });

  // #22: what the owner sees and can do, through the composed port and Agent 10's own model. The record is never
  // changed, nothing is offered or sent for it, a store that cannot be read is never shown as a list, and a record
  // restored by the owner is delivered once. A cancel from a row listed before the damage also changes nothing:
  // Agent 2's cancel() reads the record as absent.
  const r22Skip = pcSkip ?? (pcR9 ? undefined : 'combined tree with Agent 10 632ccbc (#22) or later only');
  const companionModel = (port: any) => C.model.createCompanionModel({ port, clock: { now: () => Date.parse(NOW) } });
  for (const how of ['malformed', 'truncated', 'invalid'] as const) {
    test(`[root, PC companion, R9-F01, #22] ${how}: listed first as needs-owner, with no content and an opaque reference; the readable request keeps its row; no ledger key reaches the companion`, { skip: r22Skip }, async () => {
      const { b, bad, good } = await twoComposed();
      await b.shared.store.put('ledger', bad, DAMAGE[how]((await b.shared.store.get('ledger', bad))!));
      const port = b.companionPort();
      assert.deepEqual(C.port.checkPort(port), [], 'the composed port does not satisfy Agent 10\'s port description');
      const shown = await port.requests();
      assert.equal(shown.length, 2, JSON.stringify(shown));
      const [u, r] = shown;
      assert.deepEqual({ ...u, ref: typeof u.ref }, { ref: 'string', kind: null, state: 'needs-owner', reason: 'unreadable-record', at: null, page: null });
      assert.deepEqual([r.kind, r.state, r.reason], ['ANSWER', 'composed', undefined]);
      assert.notEqual(u.ref, r.ref);
      const json = JSON.stringify(shown);
      for (const k of [bad, good]) assert.ok(!json.includes(k), `a ledger key reached the companion: ${json}`);
      assert.deepEqual((await port.requests()).map((x: any) => x.ref), shown.map((x: any) => x.ref), 'the references changed between reads');
    });
  }

  test('[root, PC companion, R9-F01, #22] no action is offered or carried out on it, and the record is left as it is; restored, it is delivered once and leaves the list', { skip: r22Skip }, async () => {
    const { b, bad, good } = await twoComposed();
    const original = (await b.shared.store.get('ledger', bad))!;
    const damaged = DAMAGE.malformed(original);
    await b.shared.store.put('ledger', bad, damaged);
    const port = b.companionPort();
    const model = companionModel(port);
    assert.equal(await model.refresh(), 'ok');
    const rows = model.snapshot().requests;
    assert.deepEqual(rows.map((x: any) => [x.state, x.reason]), [['needs-owner', 'unreadable-record'], ['composed', null]]);
    assert.deepEqual(rows[0].view.actions, [], 'an action is offered on the request whose record cannot be read');
    assert.ok(rows[1].view.actions.some((a: any) => a.effect === 'cancel'), 'the readable request lost its cancel');
    assert.ok(!JSON.stringify(model.snapshot()).includes(bad), 'a ledger key reached the companion');
    assert.equal(await model.perform('cancel', { ref: rows[0].ref }), 'ignored');
    assert.deepEqual(await port.cancel(rows[0].ref), { cancelled: false, state: 'needs-owner', refused: 'unreadable-record' });
    assert.deepEqual(await b.shared.store.get('ledger', bad), damaged, 'the record was changed');
    assert.equal(await b.shared.store.get('activation', M.act.cancelMarkerKey(bad)), null, 'a cancellation was recorded');
    assert.deepEqual(shape((await b.deliver())[0]), QUARANTINED);
    assert.deepEqual((await port.requests()).map((x: any) => [x.state, x.reason ?? null]), [['needs-owner', 'unreadable-record']], 'after the pass');
    await b.shared.store.put('ledger', bad, original);
    assert.deepEqual((await b.deliver()).map((x: any) => [x.requestKey, x.status]), [[bad, 'delivered']]);
    assert.deepEqual(await port.requests(), [], 'the restored and delivered request is still listed');
    assert.equal(await model.refresh(), 'ok');
    assert.deepEqual(model.snapshot().requests, []);
    assert.deepEqual(b.device.uploads.map((x: any) => x.requestKey), [good, bad]);
  });

  test('[root, PC companion, R9-F01, #22] a store that cannot be read is never shown as a list: requests() rejects, and the companion says unreachable and keeps the last list', { skip: r22Skip }, async () => {
    const { b, bad } = await twoComposed();
    await b.shared.store.put('ledger', bad, DAMAGE.malformed(new Uint8Array()));
    const faults = { all: false, ledgerReads: false };
    const base: any = b.shared.store;
    const fail = () => { throw new Error('synthetic I/O failure'); };
    const store = { ...base,
      async keys(ns: string) { if (faults.all) fail(); return base.keys(ns); },
      async get(ns: string, key: string) { if (faults.all || (ns === 'ledger' && faults.ledgerReads)) fail(); return base.get(ns, key); } };
    const after = await composeBridge({ shared: { store, device: b.device } });
    const port = after.companionPort();
    const model = companionModel(port);
    assert.equal(await model.refresh(), 'ok');
    const listed = () => model.snapshot().requests.map((x: any) => [x.state, x.reason]);
    const before = listed();
    assert.deepEqual(before, [['needs-owner', 'unreadable-record'], ['composed', null]]);
    for (const k of ['all', 'ledgerReads'] as const) {
      faults[k] = true;
      await assert.rejects(port.requests(), /synthetic I\/O failure/, `${k}: a store that cannot be read was shown as a list`);
      assert.equal(await model.refresh(), 'unreachable');
      assert.deepEqual(listed(), before, `${k}: the list changed while the bridge could not be read`);
      faults[k] = false;
    }
    assert.equal(await model.refresh(), 'ok');
    assert.deepEqual(listed(), before);
    assert.deepEqual(b.device.uploads, [], 'sent');
  });

  test('[root, PC companion, R9-F01, #22] a record damaged after the last listing: a cancel from the old row changes nothing, because Agent 2\'s cancel() reads it as absent', { skip: r22Skip }, async () => {
    const b = await composeBridge();
    await b.start();
    b.write(QUESTION);
    const { result } = await b.poll(live(), { deliver: false });
    const key = result.responses[0].requestKey as string;
    const port = b.companionPort();
    const [row] = await port.requests();
    assert.equal(row.state, 'composed');
    const original = (await b.shared.store.get('ledger', key))!;
    const damaged = DAMAGE.truncated(original);
    await b.shared.store.put('ledger', key, damaged);
    assert.deepEqual(await port.cancel(row.ref), { cancelled: false, state: null });
    assert.deepEqual(await b.shared.store.get('ledger', key), damaged, 'the record was changed');
    assert.equal(await b.shared.store.get('activation', M.act.cancelMarkerKey(key)), null, 'a cancellation was recorded');
    assert.deepEqual((await port.requests()).map((x: any) => [x.ref === row.ref, x.state, x.reason]), [[true, 'needs-owner', 'unreadable-record']]);
    await b.shared.store.put('ledger', key, original);
    assert.deepEqual((await b.deliver()).map((x: any) => x.status), ['delivered'], 'the restored request was not delivered once');
    assert.equal(b.device.uploads.length, 1);
  });

  test('[root, PC companion, R9-F01, #22] after a restart, the companion of the new process lists it at once, and the restart\'s pass reports it first', { skip: r22Skip }, async () => {
    const { b, bad, good } = await twoComposed();
    await b.shared.store.put('ledger', bad, DAMAGE.invalid((await b.shared.store.get('ledger', bad))!));
    const after = await composeBridge({ shared: b.shared });
    const r = await after.restart();
    assert.deepEqual(r.reports.map((x: any) => [x.requestKey === bad ? 'bad' : x.requestKey === good ? 'good' : 'other', x.status]), [['bad', 'needs-owner'], ['good', 'delivered']]);
    assert.deepEqual((await after.companionPort().requests()).map((x: any) => [x.state, x.reason ?? null]), [['needs-owner', 'unreadable-record']]);
  });
});
