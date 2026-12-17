// Agent 7 P7.2: C-13 repeated-workload stability workloads and C-14 recovery scenarios.
// Every workload is bounded (fixed event count, wall-clock budget, 512 MB child heap) and synthetic.
// Other agents' code is imported READ-ONLY from detached checkouts given by --a1..--a4.

import * as F from '../lib/fixtures.ts';
import { a2Pipe } from './a2pipe.ts';
import { accountingStore, importFrom, type AccountingStore } from './lib.ts';

type M = Record<string, any>;
export interface Roots { a1?: string; a2?: string; a3?: string; a4?: string }

export interface StabilityRun {
  step(i: number): Promise<unknown> | unknown;
  /** Application-state counters worth watching for accumulation (sessions, cache entries, store keys). */
  state?(): Promise<Record<string, number>> | Record<string, number>;
  storeBytes?(): number;
}
export interface StabilityWorkload { id: string; title: string; covers: string; needs: (keyof Roots)[]; control?: 'pass' | 'fail'; setup(r: Roots): Promise<StabilityRun> }

export interface RecoveryRun {
  valid(i: number): Promise<unknown>;
  /** Performs the injected failure; returns a short classification of what happened (thrown errors are classified by the runner). */
  fault(i: number): Promise<string>;
  /** Classifications that count as the failure being handled as designed. */
  expected: RegExp;
  normalize(v: unknown): string;
  storeBytes?(): number;
  state?(): Promise<Record<string, number>> | Record<string, number>;
  /** Objects that must become collectable after the scenario (interrupted work). */
  dropped?(): WeakRef<object>[];
  /** Wait this long after the cycles before the final reading (lets bounded timers of abandoned work expire). */
  quiesceMs?: number;
}
export interface RecoveryScenario { id: string; title: string; failure: string; needs: (keyof Roots)[]; setup(r: Roots): Promise<RecoveryRun> }

const NOW = Date.parse('2026-12-15T10:00:00Z');
const iso = (t: number): string => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');

async function a3(root: string): Promise<{ solve: (subject: string, lines: string[], signal?: AbortSignal) => Promise<M> }> {
  const solvers: Record<string, M> = {};
  for (const [s, rel, f] of [['mathematics', 'src/subjects/math/solver.ts', 'createMathSolver'], ['physics', 'src/subjects/physics/solver.ts', 'createPhysicsSolver'], ['biology', 'src/subjects/biology/solver.ts', 'createBiologySolver']] as const) {
    const mod = await importFrom(root, rel); if (typeof mod[f] !== 'function') throw new Error(`a3 export missing: ${f}`); solvers[s] = mod[f]();
  }
  const fx = await importFrom(root, 'tests/fixtures/subjects/requests.ts');
  return { solve: (subject, lines, signal = AbortSignal.timeout(10_000)) => solvers[subject]!.solve(fx.request(lines, { subject, hintsFirst: false }), signal) };
}

async function a4(root: string): Promise<M> {
  const st = await importFrom(root, 'src/study/index.ts');
  for (const n of ['createLearningMemory', 'createDeck', 'saveDeck', 'loadDeck', 'createSessionManager', 'utcDay', 'writeRecord', 'readRecord']) if (typeof st[n] !== 'function') throw new Error(`a4 export missing: ${n}`);
  return st;
}

const SCI: [string, string[]][] = [
  ['mathematics', ['Solve 3x + 7 = 22']], ['mathematics', ['Solve x^2 - 5x + 6 = 0']],
  ['mathematics', ['Simplify (2x + 3)(x - 4) - 2x^2', 'then evaluate at x = 3', 'show steps']],
  ['physics', ['A 2 kg mass accelerates at 3 m/s^2.', 'What net force acts on it?']],
  ['biology', ['Explain the role of mitochondria in cellular respiration']],
];

const storeState = (s: AccountingStore) => (): Record<string, number> => ({ storeKeys: s.count(), ...Object.fromEntries(Object.entries(s.countByNs()).map(([k, v]) => [`keys.${k}`, v])) });

// ─────────────────────────────── C-13 stability ───────────────────────────────

export const STABILITY: StabilityWorkload[] = [
  {
    id: 'c-noop', title: 'Control: garbage-only workload (must PASS)', covers: 'method validation', needs: [], control: 'pass',
    async setup() { return { step: (i: number) => JSON.stringify(Array.from({ length: 200 }, (_, k) => ({ k, i }))).length }; },
  },
  {
    id: 'c-leak-16k', title: 'Control: deliberately retains 16 KB per event (must FAIL)', covers: 'method validation', needs: [], control: 'fail',
    async setup() { const keep: Uint8Array[] = []; return { step: (i: number) => { keep.push(new Uint8Array(16 * 1024).fill(i & 255)); return keep.length; }, state: () => ({ retainedArrays: keep.length }) }; },
  },
  {
    id: 's-a1-change-detection', title: 'A1 diffPages: 2 typical pages, page 1 replaced every event (document processing)', covers: 'repeated document processing', needs: ['a1'],
    async setup(r) {
      const cd = await importFrom(r.a1!, 'src/pipeline/changeDetection.ts');
      const asPages = (nb: F.Page[], snap: string): M[] => nb.map((p) => ({ snapshot: snap, notebook: 'nb-r7', pageIndex: p.pageIndex, width: p.width, height: p.height, strokes: p.strokes }));
      const base = F.syntheticNotebook(41, 2, 'typical');
      const variants = Array.from({ length: 8 }, (_, v) => asPages([base[0]!, F.syntheticPage(500 + v, 1, 'typical')], `snap-${v}`));
      return { step: (i: number) => { const d = cd.diffPages(variants[i % 8]!, variants[(i + 1) % 8]!); if (d.length !== 1) throw new Error(`expected 1 changed page, got ${d.length}`); return d.length; } };
    },
  },
  {
    id: 's-a2-recognition-fixtures', title: 'A2 segmentLines + rasterize (scale 0.5) on rotating typical pages (recognition preprocessing)', covers: 'recognition fixtures', needs: ['a2'],
    async setup(r) {
      const rec = await importFrom(r.a2!, 'src/recognition/index.ts');
      const pages = Array.from({ length: 8 }, (_, v) => F.syntheticPage(600 + v, 0, 'typical'));
      return { step: (i: number) => { const p = pages[i % 8]!; const lines = rec.segmentLines(p.strokes); const b = rec.rasterize(p.strokes, { x: 0, y: 0, width: p.width, height: p.height }, { scale: 0.5 }); return lines.length + ((b.data ?? b.pixels)?.byteLength ?? 0); } };
    },
  },
  {
    id: 's-a2-answer-pipeline', title: 'A2 activation → recognition → answer flow → PDF → delivery, one new command per event', covers: 'activation, PDF generation, response records, ledger', needs: ['a2'],
    async setup(r) { const p = await a2Pipe(r.a2!); return { step: async (i: number) => { const x = await p.ask(i); if (x.delivery !== 'delivered') throw new Error(`event ${i}: ${JSON.stringify(x)}`); return x; }, state: storeState(p.store), storeBytes: () => p.store.bytes() }; },
  },
  {
    id: 's-a2-pdf', title: 'A2 renderResponsePdf, 50-paragraph response', covers: 'PDF generation', needs: ['a2'],
    async setup(r) {
      const comp = await importFrom(r.a2!, 'src/output/compose/index.ts');
      const resp = (i: number): M => ({ v: 1, requestKey: `r7-${i % 16}`, title: 'AI response · p1', style: 'detailed', warnings: [], provenance: { recognizer: 'synthetic-fixture', recognition: 'mock', llm: 'stub', verified: false }, blocks: [{ type: 'heading', text: 'Synthetic' }, ...Array.from({ length: 50 }, (_, k) => ({ type: 'paragraph', text: `Step ${k}: synthetic explanation sentence with several words to wrap across the page. `.repeat(2) }))] });
      return { step: (i: number) => (comp.renderResponsePdf(resp(i)) as Uint8Array).byteLength };
    },
  },
  {
    id: 's-a3-scientific', title: 'A3 solvers: linear, quadratic, multi-line, physics, biology in rotation', covers: 'scientific calculations', needs: ['a3'],
    async setup(r) { const s = await a3(r.a3!); return { step: async (i: number) => JSON.stringify(await s.solve(...SCI[i % SCI.length]!)).length }; },
  },
  {
    id: 's-a4-learning-memory', title: 'A4 learning memory: scope prefilled to 1,900 events, then record() per event (crosses the 2,000 cap); review() every 50', covers: 'learning-memory operations, retention cap', needs: ['a4'],
    async setup(r) {
      const st = await a4(r.a4!);
      const store = accountingStore();
      const m = st.createLearningMemory(store, st.fixedClock(iso(NOW)));
      await m.enable();
      const ev = (i: number): M => ({ topicId: `math.t${i % 50}`, subject: 'mathematics', activity: 'practice', outcome: i % 3 === 0 ? 'incorrect' : 'correct', ...(i % 3 === 0 ? { mistake: 'conceptual' } : {}), at: iso(NOW - (5000 - i) * 60_000) });
      for (let i = 0; i < 1900; i++) await m.record('scope-a', ev(i));
      let k = 1900;
      return {
        step: async (i: number) => { const x = await m.record('scope-a', ev(k++)); if (i % 50 === 0) await m.review('scope-a'); return x; },
        state: async () => ({ events: (await m.events('scope-a')).length, ...storeState(store)() }), storeBytes: () => store.bytes(),
      };
    },
  },
  {
    id: 's-a4-flashcards', title: 'A4 deck of 300: add one card, review one due card, remove the oldest; save+load every 25 events', covers: 'flashcard operations, token cache', needs: ['a4'],
    async setup(r) {
      const st = await a4(r.a4!);
      const store = accountingStore();
      const today = st.utcDay(new Date(NOW));
      let deck = st.createDeck();
      const order: string[] = [];
      const add = (i: number): void => { const x = deck.add({ kind: 'qa', front: `Question ${i} about item${i} and value${i * 7}`, back: `answer ${i}`, source: 'notes', topicId: `math.t${i % 40}` }, today); if (x.status === 'added') order.push(x.id); };
      for (let i = 0; i < 300; i++) add(i);
      let n = 300;
      return {
        step: async (i: number) => {
          add(n++);
          const due = deck.due(today + (i % 30), { limit: 1 });
          if (due.length > 0) deck.review(due[0]!.id, 'good', today + (i % 30));
          deck.remove(order.shift()!);
          if (i % 25 === 0) { await st.saveDeck(store, 'scope-a', deck); deck = await st.loadDeck(store, 'scope-a'); }
          return deck.size;
        },
        state: () => ({ deckSize: deck.size, ...storeState(store)() }), storeBytes: () => store.bytes(),
      };
    },
  },
  {
    id: 's-a4-sessions', title: 'A4 tutoring sessions (memory on): start → hint → attempt → end; every 5th left open; clock +1 h per event', covers: 'session accumulation, expiry', needs: ['a4'],
    async setup(r) {
      const st = await a4(r.a4!);
      const store = accountingStore();
      let t = NOW;
      const clock = { now: () => new Date(t) };
      const memory = st.createLearningMemory(store, clock);
      await memory.enable();
      const sm = st.createSessionManager({ store, memory, clock });
      let refused = 0, open = 0;
      return {
        step: async (i: number) => {
          t += 3_600_000;
          let s: M;
          try { s = await sm.start({ scope: 'scope-a', subject: 'mathematics', mode: 'tutor', topicId: null, question: `Synthetic question ${i}: solve 2x + ${i % 9} = 11` }); } catch (e) { refused++; return `refused:${(e as M).code ?? 'error'}`; }
          const id = s.session.id;
          await sm.apply(id, { type: 'hint' }, { scope: 'scope-a' });
          if (i % 5 === 0) { open++; return 'open'; }
          await sm.apply(id, { type: 'attempt', outcome: 'correct' }, { scope: 'scope-a' });
          await sm.apply(id, { type: 'end' }, { scope: 'scope-a' });
          return 'ended';
        },
        state: async () => ({ refused, leftOpen: open, persistedSessions: (await sm.list('scope-a')).length, ...storeState(store)() }), storeBytes: () => store.bytes(),
      };
    },
  },
];

// ─────────────────────────────── C-14 recovery ───────────────────────────────

const pipeValid = (p: Awaited<ReturnType<typeof a2Pipe>>) => async (i: number): Promise<unknown> => p.ask(1_000_000 + i);
const pipeNorm = (v: unknown): string => JSON.stringify(v);

export const RECOVERY: RecoveryScenario[] = [
  {
    id: 'r01-invalid-input', title: 'A3: malformed expression, then a valid quadratic', failure: 'invalid input', needs: ['a3'],
    async setup(r) {
      const s = await a3(r.a3!);
      return { valid: () => s.solve(...SCI[1]!), fault: async (i) => { const x = await s.solve('mathematics', [['Solve ))((== ??', 'Evaluate 3 +* / 4', 'Factor ^^^', 'Graph y = sqrt('][i % 4]!]); return `result:${x.sections?.[0]?.heading ?? 'none'}`; }, expected: /Not supported/, normalize: (v) => JSON.stringify(v) };
    },
  },
  {
    id: 'r02-oversized-input', title: 'A3: 3,000-term expression and a 20,000-character line, then a valid quadratic', failure: 'oversized input', needs: ['a3'],
    async setup(r) {
      const s = await a3(r.a3!);
      const huge = [`Evaluate ${Array.from({ length: 3000 }, (_, k) => String(k)).join(' + ')}`, `Solve ${'x + '.repeat(5000)}1 = 0`];
      return { valid: () => s.solve(...SCI[1]!), fault: async (i) => { const x = await s.solve('mathematics', [huge[i % 2]!]); return `result:${x.sections?.[0]?.heading ?? 'none'}`; }, expected: /Not supported/, normalize: (v) => JSON.stringify(v) };
    },
  },
  {
    id: 'r03-recognition-failure', title: 'A2 pipeline: recognizer throws for the page, then a valid command', failure: 'recognition failure', needs: ['a2'],
    async setup(r) {
      const p = await a2Pipe(r.a2!);
      return { valid: pipeValid(p), fault: async (i) => { p.faults.recognitionFails = true; try { const x = await p.ask(i); return x.flow; } finally { p.faults.recognitionFails = false; } }, expected: /recfail/, normalize: pipeNorm, storeBytes: () => p.store.bytes(), state: storeState(p.store) };
    },
  },
  {
    id: 'r04-calculation-failure', title: 'A3: budget-exceeding power tower and 100000!, then a valid quadratic', failure: 'scientific calculation failure', needs: ['a3'],
    async setup(r) {
      const s = await a3(r.a3!);
      return { valid: () => s.solve(...SCI[1]!), fault: async (i) => { const x = await s.solve('mathematics', [i % 2 === 0 ? 'Evaluate 9^9^9^9' : 'Evaluate 100000!']); return `result:${x.sections?.[0]?.heading ?? 'none'}`; }, expected: /Not supported/, normalize: (v) => JSON.stringify(v) };
    },
  },
  {
    id: 'r05-cancellation', title: 'A2 pipeline: the request is aborted while the model is generating, then a valid command', failure: 'cancellation', needs: ['a2'],
    async setup(r) {
      const p = await a2Pipe(r.a2!);
      return {
        valid: pipeValid(p),
        fault: async (i) => { const ac = new AbortController(); p.faults.llm = 'hang'; p.faults.onLlm = () => queueMicrotask(() => ac.abort(new Error('synthetic cancel'))); try { const x = await p.ask(i, ac.signal); return x.outcomes; } finally { p.faults.llm = 'ok'; p.faults.onLlm = null; } },
        expected: /abandoned:cancelled|failed/, normalize: pipeNorm, storeBytes: () => p.store.bytes(), state: storeState(p.store),
      };
    },
  },
  {
    id: 'r06-pdf-failure', title: 'A2 pipeline: PDF rendering throws during delivery, then a valid command', failure: 'PDF generation failure', needs: ['a2'],
    async setup(r) {
      const p = await a2Pipe(r.a2!);
      return { valid: pipeValid(p), fault: async (i) => { p.faults.renderFails = true; try { return (await p.ask(i)).delivery; } finally { p.faults.renderFails = false; } }, expected: /failed/, normalize: pipeNorm, storeBytes: () => p.store.bytes(), state: storeState(p.store) };
    },
  },
  {
    id: 'r07-storage-refusal', title: 'A2 pipeline: every store write refused for one event, then a valid command', failure: 'storage refusal', needs: ['a2'],
    async setup(r) {
      const p = await a2Pipe(r.a2!);
      return { valid: pipeValid(p), fault: async (i) => { p.store.refuseWrites(() => true); try { const x = await p.ask(i); return `${x.flow}|${x.outcomes}|${x.delivery}`; } finally { p.store.refuseWrites(null); } }, expected: /./, normalize: pipeNorm, storeBytes: () => p.store.bytes(), state: storeState(p.store) };
    },
  },
  {
    id: 'r08-revision-conflict', title: 'A4: writeRecord with a stale revision (CONFLICT), then a fresh read-modify-write', failure: 'revision conflict', needs: ['a4'],
    async setup(r) {
      const st = await a4(r.a4!);
      const store = accountingStore();
      await st.writeRecord(store, 'study', 'r7-record', 'r7.kind', null, { n: 0, items: Array.from({ length: 50 }, (_, k) => k) });
      return {
        valid: async () => { const cur = await st.readRecord(store, 'study', 'r7-record', 'r7.kind'); const rev = await st.writeRecord(store, 'study', 'r7-record', 'r7.kind', cur.rev, { ...cur.data, n: (cur.data.n as number) + 1 }); return rev > 0 ? 'written' : 'no'; },
        fault: async () => { const cur = await st.readRecord(store, 'study', 'r7-record', 'r7.kind'); await st.writeRecord(store, 'study', 'r7-record', 'r7.kind', cur.rev - 1, cur.data); return 'unexpectedly written'; },
        expected: /CONFLICT/, normalize: (v) => String(v), storeBytes: () => store.bytes(), state: storeState(store),
      };
    },
  },
  {
    id: 'r09-interrupted-processing', title: 'A2 pipeline: processing abandoned mid-generation WITHOUT cancellation (instances dropped, restart over the same store; chatbot timeout 200 ms), then a valid command', failure: 'interrupted processing', needs: ['a2'],
    async setup(r) {
      const p = await a2Pipe(r.a2!, { timeoutMs: 200 });
      const refs: WeakRef<object>[] = [];
      return {
        valid: pipeValid(p),
        fault: async (i) => {
          p.faults.llm = 'hang';
          let entered!: () => void; const inLlm = new Promise<void>((res) => { entered = res; });
          p.faults.onLlm = () => entered();
          void p.ask(i).catch(() => undefined); // never settles: the "process" is abandoned here
          await inLlm;
          const cur = p.current() as M; refs.push(new WeakRef(cur.flow as object), new WeakRef(cur.engine as object));
          p.faults.llm = 'ok'; p.faults.onLlm = null;
          p.restart();
          return 'abandoned-and-restarted';
        },
        expected: /abandoned-and-restarted/, normalize: pipeNorm, storeBytes: () => p.store.bytes(), state: storeState(p.store), dropped: () => refs, quiesceMs: 500,
      };
    },
  },
  {
    id: 'r10-corrupted-records', title: 'A4 deck record and A2 response record: one bit flipped (position varies per cycle), detected, deck deleted (documented recovery), then valid save/load', failure: 'corrupted response records', needs: ['a2', 'a4'],
    async setup(r) {
      const st = await a4(r.a4!);
      const AI = await importFrom(r.a2!, 'src/ai/index.ts');
      const store = accountingStore();
      const responses = AI.createResponseStore(store);
      const today = st.utcDay(new Date(NOW));
      const deck = st.createDeck();
      for (let k = 0; k < 100; k++) deck.add({ kind: 'qa', front: `Question ${k} about item${k}`, back: `answer ${k}`, source: 'notes', topicId: `math.t${k % 10}` }, today);
      const resp = { v: 1, requestKey: 'r7-resp', title: 'AI response', style: 'detailed', warnings: [], provenance: { recognizer: 'synthetic-fixture', recognition: 'mock', llm: 'stub', verified: false }, blocks: [{ type: 'paragraph', text: 'Synthetic.' }] };
      // Read-modify-write as Agent 4 requires (S6-G05): load the current record (or the empty-deck marker),
      // carry its revision onto the 100-card deck, save. Older Agent 4 heads without adoptRevision save directly.
      const saveCurrent = async (): Promise<void> => {
        if (typeof st.adoptRevision !== 'function') { await st.saveDeck(store, 'scope-a', deck); return; }
        const fresh = st.createDeck(deck.cards()); st.adoptRevision(await st.loadDeck(store, 'scope-a'), fresh); await st.saveDeck(store, 'scope-a', fresh);
      };
      const corrupt = (pred: (k: string) => boolean, at: number): void => { for (const [k, v] of store.raw) if (pred(k)) { const c = v.slice(); c[at % c.length] ^= 0x01; store.raw.set(k, c); } };
      return {
        valid: async () => { await saveCurrent(); const d = await st.loadDeck(store, 'scope-a'); await responses.save(resp); const back = await responses.load('r7-resp'); return `${d.size}|${back?.requestKey ?? 'null'}`; },
        fault: async (i) => {
          await saveCurrent(); await responses.save(resp);
          corrupt((k) => k.startsWith('study\u0000') || k.startsWith('activation\u0000'), i * 7);
          let a = 'loaded', b = 'loaded';
          try { await st.loadDeck(store, 'scope-a'); } catch (e) { a = (e as M).code ?? 'error'; }
          try { const x = await responses.load('r7-resp'); b = x === null ? 'null' : JSON.stringify(x) === JSON.stringify(resp) ? 'intact' : 'garbled'; } catch (e) { b = (e as M).code ?? 'error'; }
          // Documented recovery: a corrupt record is never silently overwritten (Agent 4); the user deletes it.
          if (typeof st.deleteDeck === 'function') await st.deleteDeck(store, 'scope-a');
          return `deck:${a}|resp:${b}`;
        },
        expected: /deck:STORAGE_CORRUPT\|resp:(null|error|STORAGE_CORRUPT|intact)/, normalize: (v) => String(v), storeBytes: () => store.bytes(), state: storeState(store),
      };
    },
  },
  {
    id: 'r11-budget-exhaustion', title: 'A2 pipeline: model never answers; chatbot time budget (50 ms) exhausted, then a valid command', failure: 'resource-budget exhaustion', needs: ['a2'],
    async setup(r) {
      const p = await a2Pipe(r.a2!, { timeoutMs: 50 });
      return { valid: pipeValid(p), fault: async (i) => { p.faults.llm = 'hang'; try { return (await p.ask(i)).outcomes; } finally { p.faults.llm = 'ok'; } }, expected: /failed:timeout/, normalize: pipeNorm, storeBytes: () => p.store.bytes(), state: storeState(p.store) };
    },
  },
];
