// Agent 6 — shared synthetic harness for activation and delivery acceptance tests (not a test file).
// Wires Agent 2's REAL modules (lock controller, activation engine, synthetic recognizer, answer flow,
// response store, delivery coordinator) with the in-memory store, a stub model and recording uploads.
// No competing engine is implemented. Synthetic data only.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { loadOptional } from './support.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';

export const ACT = 'src/activation/index.ts';
export const AIX = 'src/ai/index.ts';
export const REC = 'src/recognition/index.ts';
export const CMP = 'src/output/compose/index.ts';
export const CTX = 'src/context/index.ts';
export const ALL = [ACT, AIX, REC, CMP];
export const A: any = await loadOptional(ACT);
export const AI: any = await loadOptional(AIX);
export const R: any = await loadOptional(REC);
export const C: any = await loadOptional(CMP);
export const X: any = await loadOptional(CTX);

/** Visible text lines of a generated PDF: decodes content streams and joins glyph runs drawn on one baseline. */
export function pdfLines(pdf: Uint8Array): string[] {
  const s = Buffer.from(pdf).toString('latin1');
  let ops = '';
  for (const m of s.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    const raw = Buffer.from(m[1]!, 'latin1');
    try { ops += inflateSync(raw).toString('latin1') + '\n'; } catch { ops += m[1] + '\n'; }
  }
  const lines: string[] = []; let cur = '';
  for (const x of ops.matchAll(/([\d.\-]+) ([\d.\-]+) Td|\(((?:\\.|[^\\)])*)\)\s*Tj/g)) {
    if (x[3] !== undefined) { cur += x[3].replace(/\\(.)/g, '$1'); continue; }
    if (Number(x[2]) !== 0) { if (cur.trim() !== '') lines.push(cur); cur = ''; }   // a new baseline
  }
  if (cur.trim() !== '') lines.push(cur);
  return lines;
}
/** A rendered line whose letters alone spell an activation command. */
export const looksLikeCommand = (line: string) => ['ANSWER', 'LOCKAI', 'UNLOCKAI'].includes(line.toUpperCase().replace(/[^A-Z]/g, ''));

export const REPLY = JSON.stringify({ sections: [{ role: 'step', heading: 'Factor', text: '(x - 2)(x - 3) = 0' }] });
export const sig = () => new AbortController().signal;

/** `confidence` is passed to Agent 2's synthetic recognizer (default 0.98 there); E3b reports every line at 0.5. */
export type Line = { text: string; line: number; kind?: string; confidence?: number };
/** Synthetic "handwriting": strokes laid out inside the synthetic recognizer's 60 px line grid. */
export function strokesFor(lines: readonly Line[], seed: number, dx = 0, dy = 0) {
  return lines.flatMap((l, i) => {
    const y = 100 + l.line * 60 + dy;
    const w = Math.max(20, Math.min(l.text.length * 22, 1300));
    return [0, 1, 2].map((s) => ({ points: [0, 1, 2, 3, 4, 5].map((k) => ({ x: 80 + dx + (k * w) / 6 + s, y: y + 8 + (((seed + i * 13 + s * 5) * (k + 3)) % 23) })) }));
  });
}

export type Hook = (() => Promise<void> | void) | null;
/** A hook inside the model call; it gets the signal the model was given. */
export type ModelHook = ((signal: AbortSignal) => Promise<void> | void) | null;
let snapshotCounter = 0;
export interface WorldOptions {
  mode?: string; memory?: boolean; reply?: string;
  /** The AI Control notebook (the only notebook read while locked, for UNLOCK AI); omitted = none. */
  control?: string;
  /** Shared records: a second world on the same base is a restart or another process. */
  base?: any;
  /** Shared notebook contents (the tablet), so a peer world sees the same pages. */
  pages?: Map<string, { lines: Line[]; seed: number; dx?: number; dy?: number }[]>;
  /** Page-count evidence handed to the engine (Agent 2 P1f `PageCountEvidence`); omitted = none. */
  pageCount?: { expectedPageCount(notebook: string, snapshot: string): Promise<unknown> };
  /** One clock for the lock, the engine, the answer flow and delivery (Agent 2 D4 takes it); omitted = the real clock. */
  now?: () => Date;
  /** The same snapshot id for unchanged notebook content (a document version); omitted = a new id on every read. */
  stableSnapshots?: boolean;
  /** A study service for exam-preparation requests (Agent 2's flow asks it for practice papers); omitted = none. */
  study?: any;
  /** Wraps the recording upload port (for example in Agent 7's governed upload port); omitted = the port itself. */
  port?: (port: any) => any;
}

export type AfterPut = ((ns: string, key: string, value: Uint8Array) => Promise<void> | void) | null;
/** A hook before a read (#15: a lock requested while a check-and-start reads the journal). */
export type OnGet = ((ns: string, key: string) => Promise<void> | void) | null;
type Hooks = { put: ((ns: string, key: string) => Promise<void> | void) | null; after: AfterPut; get: OnGet };
/**
 * A store view with a hook before each put and one after it (to inject a lock at a precise persistence step).
 * The after hook runs once the record is stored but before the write returns to its caller (#15: a lock that
 * commits at the end of a journal write). The read hook, when set, runs before the read; unset, a read is the
 * base store's own call, unchanged.
 */
function hookedStore(base: any, hooks: Hooks) {
  return {
    get: (ns: string, k: string) => {
      const h = hooks.get;
      return h === null ? base.get(ns, k) : (async () => { await h(ns, k); return base.get(ns, k); })();
    },
    keys: (ns: string) => base.keys(ns),
    delete: (ns: string, k: string) => base.delete(ns, k),
    async put(ns: string, k: string, v: Uint8Array) {
      if (hooks.put) await hooks.put(ns, k);
      const r = await base.put(ns, k, v);
      if (hooks.after) await hooks.after(ns, k, v);
      return r;
    },
    async putIfAbsent(ns: string, k: string, v: Uint8Array) {
      if (hooks.put) await hooks.put(ns, k);
      const r = await base.putIfAbsent(ns, k, v);
      if (hooks.after) await hooks.after(ns, k, v);
      return r;
    },
  };
}

/** One synthetic world: notebooks with pages of lines, a recognizer that can fail pages, a stub model. */
export function world(notebooks: string[], opts: WorldOptions = {}) {
  const base = opts.base ?? createMemoryStore();
  const hooks: Hooks = { put: null, after: null, get: null };
  const store = hookedStore(base, hooks);
  const lock = opts.now ? A.createLockController(store, opts.now) : A.createLockController(store);
  const keys = Object.fromEntries(notebooks.map((n) => [n, `stable-key-${n}`]));
  const engine = A.createActivationEngine(store, lock, { aiControlNotebook: opts.control ?? null, identity: { notebookKey: async (n: string) => keys[n] ?? null, pageKey: async () => null }, ...(opts.pageCount ? { pageCount: opts.pageCount } : {}) }, ...(opts.now ? [opts.now] : []));
  const pages = opts.pages ?? new Map<string, { lines: Line[]; seed: number; dx?: number; dy?: number }[]>();
  for (const n of notebooks) if (!pages.has(n)) pages.set(n, [{ lines: [{ text: 'Notes on quadratics', line: 0 }], seed: 1 }]);
  const failing = new Set<string>(); // `${nb}#${pageIndex}`
  let onRecognize: Hook = null;
  const rec0 = R.createSyntheticRecognizer((p: any) => pages.get(p.notebook)?.[p.pageIndex]?.lines, (p: any) => failing.has(`${p.notebook}#${p.pageIndex}`));
  const rec = { info: rec0.info, async recognize(p: any, s: AbortSignal) { if (onRecognize) await onRecognize(); return rec0.recognize(p, s); } };
  let onLlm: ModelHook = null;
  const llm = createStubLlm(() => opts.reply ?? REPLY);
  // Model calls are counted where they start (here), not where the stub records them: the stub records a call
  // only after checking its signal, so a call stopped by a lock change while it runs is not in llm.calls.
  let modelStarts = 0;
  const wrapped = { ...llm, name: 'stub', local: true, async complete(m: any, o: any, s: AbortSignal) { modelStarts++; if (onLlm) await onLlm(s); return llm.complete(m, o, s); } };
  const responses = AI.createResponseStore(store);
  const memory = opts.memory ? X.createConversationMemory(store, { enabled: true }) : undefined;
  const preferences = opts.mode ? { mode: opts.mode, detail: 'concise', hintsFirst: true } : undefined;
  const flow = AI.createAnswerFlow({ engine, recognizer: rec, chatbot: AI.createChatbot({ llm: wrapped, timeoutMs: 2000 }), llmName: 'stub', mutex: A.createRequestMutex(), responses, ...(memory ? { memory } : {}), ...(preferences ? { preferences } : {}), ...(opts.study ? { study: opts.study } : {}), ...(opts.now ? { now: opts.now } : {}) });
  const uploads: string[] = [];
  const uploadedPdfs: Uint8Array[] = [];
  let onUpload: Hook = null;
  const recordingPort = { async uploadPdf(r: any) { if (onUpload) await onUpload(); uploads.push(r.requestKey); uploadedPdfs.push(r.pdf); return { status: 'uploaded', requestKey: r.requestKey }; } };
  const delivery = AI.createDeliveryCoordinator({ engine, responses, render: C.renderResponsePdf, port: opts.port ? opts.port(recordingPort) : recordingPort, ...(opts.now ? { now: opts.now } : {}) });
  const notebookPages = (nb: string) => { const id = opts.stableSnapshots ? `snap-${nb}-${createHash('sha256').update(JSON.stringify(pages.get(nb) ?? [])).digest('hex').slice(0, 16)}` : `snap-${nb}-${++snapshotCounter}`; return (pages.get(nb) ?? []).map((p, i) => ({ snapshot: id, notebook: nb, pageIndex: i, width: 1404, height: 1872, strokes: strokesFor(p.lines, p.seed, p.dx, p.dy) })); };
  const look = (nb: string) => flow.handle(nb, notebookPages(nb), sig());
  const baseline = (nb: string) => flow.baseline(nb, notebookPages(nb), sig());
  // seedBump > 0 re-draws EVERY line on the page with new stroke shapes: it models the user rewriting the
  // page (a rewritten ANSWER is a new command by design). Pass 0 for an append-only edit that leaves the
  // existing strokes untouched (S3 lesson: a default re-draw made an "unrelated edit" look like a rewrite).
  const write = (nb: string, page: number, line: Line, seedBump = 17) => {
    const list = pages.get(nb)!; while (list.length <= page) list.push({ lines: [], seed: list.length * 7 + 3 });
    list[page] = { ...list[page]!, lines: [...list[page]!.lines, line], seed: list[page]!.seed + seedBump };
  };
  const answered = (r: any) => {
    // A rejected batch would make every "nothing was answered" assertion vacuous.
    assert.ok(!(r.notes ?? []).some((n: any) => n.type === 'invalid-batch'), `invalid batch: ${JSON.stringify(r.notes)}`);
    return (r.outcomes ?? []).filter((o: any) => o.status === 'composed').length;
  };
  return {
    base, store, lock, engine, flow, delivery, uploads, uploadedPdfs, llm, pages, failing, look, baseline, write, answered, notebookPages,
    setOnLlm: (f: ModelHook) => { onLlm = f; },
    /** Model calls started (entered), whether or not the stub recorded them. */
    modelStarts: () => modelStarts,
    setOnRecognize: (f: Hook) => { onRecognize = f; },
    setOnUpload: (f: Hook) => { onUpload = f; },
    setBeforePut: (f: ((ns: string, key: string) => Promise<void> | void) | null) => { hooks.put = f; },
    setAfterPut: (f: AfterPut) => { hooks.after = f; },
    setOnGet: (f: OnGet) => { hooks.get = f; },
    /** A restart, or another process, over the same records and the same tablet. */
    peer: (o: WorldOptions = {}) => world(notebooks, { ...opts, ...o, base, pages }),
  };
}

export async function authorizedStart(nbs: string[], opts: WorldOptions = {}) {
  const w = world(nbs, opts);
  await w.lock.pcUnlock();
  for (const n of nbs) await w.baseline(n);
  await w.engine.completeBaselineSweepChecked((await w.lock.read()).epoch, nbs);
  return w;
}

/** Writes the standard synthetic question and command on page `page`. */
export function writeQuestion(w: ReturnType<typeof world>, nb: string, page = 0, line = 2) {
  w.write(nb, page, { text: 'Solve x^2 - 5x + 6 = 0', line, kind: 'math' });
  w.write(nb, page, { text: 'ANSWER', line: line + 1 });
}

/**
 * A synthetic study service that makes one practice paper (questions only) and counts the calls. Only
 * practiceExam is used by the answer flow; the others refuse so that an unexpected use shows. `during`, if
 * given, runs while the paper is being made (with the call's signal); the service then honours that signal.
 */
export function syntheticStudy(during: ((signal: AbortSignal) => Promise<void> | void) | null = null) {
  const calls: (readonly string[])[] = [];
  const refuse = async () => { throw new Error('synthetic study service: not used here'); };
  return {
    calls,
    async practiceExam(topics: readonly string[], signal: AbortSignal) {
      signal.throwIfAborted();
      calls.push(topics);
      if (during) { await during(signal); signal.throwIfAborted(); }
      return { title: 'Synthetic practice paper', questions: [{ prompt: 'Factor t^2 - 9t + 20.', answer: '(t - 4)(t - 5)', explanation: 'Two numbers with product 20 and sum 9.', topic: 'quadratics', difficulty: 2 as const }] };
    },
    summarize: refuse, studyGuide: refuse, flashcards: refuse, record: refuse, weakTopics: refuse,
  };
}
