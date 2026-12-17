// Agent 7: the 13 representative workloads, as reference workload MODELS on synthetic fixtures.
// Each scenario: setup (not measured) → run (measured). Sizes give scaling behaviour.

import * as F from '../lib/fixtures.ts';
import * as W from '../lib/workloads.ts';
import { isRecognitionResult } from '../../../src/contracts/recognition.ts';
import { createMemoryStore } from '../../../tests/mocks/memoryStore.ts';

export interface Scenario {
  readonly id: string;
  readonly title: string;
  readonly kind: 'model' | 'probe';
  /** Scaling sizes; the unit is described by sizeUnit. */
  readonly sizes: readonly number[];
  readonly sizeUnit: string;
  readonly iterations?: number;
  setup(size: number): Promise<() => unknown> | (() => unknown);
}

const enc = new TextEncoder();

export const MODEL_SCENARIOS: readonly Scenario[] = [
  {
    id: 'm01-small-question', title: 'Small handwritten question (synthetic recognition → command → context → prompt)', kind: 'model',
    sizes: [1, 100], sizeUnit: 'events per iteration',
    setup(n) {
      const rec = F.syntheticRecognition(1, { textLines: 3, mathLines: 0, contextLines: 4 });
      return () => {
        let chars = 0;
        for (let i = 0; i < n; i++) {
          const parsed: unknown = JSON.parse(JSON.stringify(rec));
          if (!isRecognitionResult(parsed)) throw new Error('invalid');
          const cmds = W.detectCommands(parsed.blocks as F.Block[], 0.9);
          const ctx = W.assembleContext(parsed.blocks as F.Block[], cmds[0]!.index, 6000);
          chars += JSON.stringify(W.buildPrompt(ctx)).length;
        }
        return chars;
      };
    },
  },
  {
    id: 'm02-math-multiline', title: 'Multi-line mathematics: bounded parse/evaluate + exact-rational growth', kind: 'model',
    sizes: [100, 400, 1600], sizeUnit: 'harmonic terms (exact rational)',
    setup(n) {
      const lines = Array.from({ length: 12 }, (_, i) => `(${i + 3} * (2 + ${i}) - 4 / 2) ^ 2 + ${i}`);
      return () => {
        let acc = 0;
        for (const l of lines) acc += W.evalArithmetic(l);
        const h = W.harmonicExact(n);
        return { bytes: h.digits, acc };
      };
    },
  },
  {
    id: 'm03-physics-units', title: 'Physics problem with units: parse, convert, dimension check', kind: 'model',
    sizes: [10, 1000], sizeUnit: 'quantities',
    setup(n) {
      const q = ['12.5 m / s^2', '3 kg', '40 km / h', '2.5 N * m', '12 V / Ω', '500 g', '90 min', '1200 W * h'];
      const items = Array.from({ length: n }, (_, i) => q[i % q.length]!);
      return () => {
        let ok = 0;
        for (const s of items) { const a = W.parseQuantity(s); if (W.sameDim(a.dim, a.dim)) ok++; }
        const f = W.parseQuantity('3 kg'), a = W.parseQuantity('12.5 m / s^2'), N = W.parseQuantity('1 N');
        const prod = f.dim.map((d, i) => d + a.dim[i]!);
        if (!W.sameDim(prod, N.dim)) throw new Error('dimension model broken');
        return ok;
      };
    },
  },
  {
    id: 'm04-biology-retrieval', title: 'Biology explanation request: knowledge retrieval (linear regex scan)', kind: 'model',
    sizes: [300, 3000, 30000], sizeUnit: 'knowledge entries',
    iterations: 10,
    setup(n) {
      const kb = F.syntheticKnowledgeBase(4, n);
      const query = `please explain alias${n - 1}b and how it relates to the cell`;
      return () => { const e = W.kbLinear(kb, query); if (e === null) throw new Error('miss'); return e.text.length; };
    },
  },
  {
    id: 'm04b-biology-indexed', title: 'Biology retrieval with a prebuilt term index (build excluded; lookup only)', kind: 'model',
    sizes: [300, 3000, 30000], sizeUnit: 'knowledge entries',
    setup(n) {
      const idx = W.kbIndex(F.syntheticKnowledgeBase(4, n));
      const query = `please explain alias${n - 1}b and how it relates to the cell`;
      return () => { const e = W.kbLookup(idx, query); if (e === null) throw new Error('miss'); return e.text.length; };
    },
  },
  {
    id: 'm05-notebook-fingerprint-string', title: 'Multi-page notebook: page fingerprints as concatenated point strings', kind: 'model',
    sizes: [5, 20, 60], sizeUnit: 'dense pages', iterations: 5,
    setup(n) {
      const nb = F.syntheticNotebook(5, n, 'dense');
      return () => { let bytes = 0; for (const p of nb) bytes += W.fingerprintByString(p).length; return { bytes }; };
    },
  },
  {
    id: 'm05b-notebook-fingerprint-digest', title: 'Multi-page notebook: streaming SHA-256 fingerprints (reused buffer)', kind: 'model',
    sizes: [5, 20, 60], sizeUnit: 'dense pages', iterations: 5,
    setup(n) {
      const nb = F.syntheticNotebook(5, n, 'dense');
      const scratch = new Float32Array(16384);
      return () => { const fps = nb.map((p) => W.fingerprintByDigest(p, scratch)); return W.changedPages(fps, fps).length; };
    },
  },
  {
    id: 'm05c-raster-page', title: 'Stroke rasterization of a dense page (8-bit gray) at scale; fresh buffer per page', kind: 'model',
    sizes: [0.25, 0.5, 1, 2], sizeUnit: 'scale (1 = 1404x1872)', iterations: 5,
    setup(scale) {
      const p = F.syntheticPage(6, 0, 'dense');
      return () => ({ bytes: W.rasterize(p.strokes, p.width, p.height, scale).byteLength });
    },
  },
  {
    id: 'm05d-raster-region-reuse', title: 'Rasterize only the question region (crop) at scale 1 with a reused buffer', kind: 'model',
    sizes: [1], sizeUnit: 'scale', iterations: 20,
    setup(scale) {
      const p = F.syntheticPage(6, 0, 'question');
      const bb = W.strokesBBox(p.strokes);
      const shifted = p.strokes.map((s) => ({ points: s.points.map((q) => ({ x: q.x - bb.x, y: q.y - bb.y })) }));
      const buf = new Uint8Array(1404 * 1872);
      return () => ({ bytes: W.rasterize(shifted, bb.w, bb.h, scale, buf).byteLength });
    },
  },
  {
    id: 'm06-graph-spec', title: 'Mathematical graph specification: sampling, clipping, decimation, PDF path ops', kind: 'model',
    sizes: [200, 2000, 20000], sizeUnit: 'samples',
    setup(n) {
      const f = (x: number): number => Math.tan(x) + x * x / 10;
      return () => {
        const series = W.sampleFunction(f, -6, 6, n, 50).map((s) => W.decimate(s, 2000));
        return W.pathOps(series, 30, 6, 300, 420);
      };
    },
  },
  {
    id: 'm07-diagram-spec', title: 'Scientific diagram specification (free-body diagram vectors + labels)', kind: 'model',
    sizes: [4, 32], sizeUnit: 'forces',
    setup(n) { return () => W.freeBodyDiagram(n); },
  },
  {
    id: 'm08-pdf-generate', title: 'PDF generation (reference writer, standard font, text + one plot per page)', kind: 'model',
    sizes: [1, 5, 20], sizeUnit: 'pages',
    setup(n) {
      const text = Array.from({ length: 50 }, (_, i) => `Step ${i}: synthetic explanation line with values and reasoning`).join(' ');
      const lines = W.wrap(text, 90).slice(0, 48);
      const plot = W.pathOps(W.sampleFunction(Math.sin, -6, 6, 400, 5), 30, 30, 300, 200);
      const pages = Array.from({ length: n }, () => ({ lines, extraOps: plot }));
      return () => W.buildPdf(pages);
    },
  },
  {
    id: 'm09-flashcard-schedule', title: 'Flashcard scheduling: SM-2 review of 200 cards + due queue (full sort)', kind: 'model',
    sizes: [500, 5000, 50000], sizeUnit: 'cards',
    setup(n) {
      const deck = F.syntheticDeck(9, n);
      return () => { for (let i = 0; i < Math.min(200, n); i++) W.sm2(deck[i]!, 3 + (i % 3), 10); return W.dueBySort(deck, 10, 200).length; };
    },
  },
  {
    id: 'm09b-flashcard-heap', title: 'Flashcard due queue with bounded heap selection (top 200)', kind: 'model',
    sizes: [500, 5000, 50000], sizeUnit: 'cards',
    setup(n) { const deck = F.syntheticDeck(9, n); return () => W.dueByHeap(deck, 10, 200).length; },
  },
  {
    id: 'm10-revision-plan', title: 'Revision planning (greedy daily allocation)', kind: 'model',
    sizes: [20, 200], sizeUnit: 'topics (60 days)',
    setup(n) { const topics = F.syntheticTopics(10, n); return () => W.planRevision(topics, 60, 120).length; },
  },
  {
    id: 'm11-history-whole-blob', title: 'Large bounded learning history: 50 updates, whole-blob JSON read-modify-write', kind: 'model',
    sizes: [1000, 10000, 50000], sizeUnit: 'records already stored (cap = size)', iterations: 5,
    setup(n) {
      const hist = F.syntheticHistory(11, n);
      const extra = F.syntheticHistory(12, 50);
      return () => {
        const kv = W.createKV();
        kv.put('history', enc.encode(JSON.stringify(hist)));
        for (const r of extra) W.appendWholeBlob(kv, r, n);
        return { bytes: kv.bytes() };
      };
    },
  },
  {
    id: 'm11b-history-segmented', title: 'Large bounded learning history: 50 updates, segmented append (200/segment)', kind: 'model',
    sizes: [1000, 10000, 50000], sizeUnit: 'records already stored', iterations: 5,
    setup(n) {
      const hist = F.syntheticHistory(11, n);
      const extra = F.syntheticHistory(12, 50);
      return () => {
        const kv = W.createKV();
        const state = { seg: 0, count: 0 };
        for (let s = 0; s * 200 < n; s++) kv.put(`seg-${s}`, enc.encode(JSON.stringify(hist.slice(s * 200, s * 200 + 200))));
        state.seg = Math.ceil(n / 200);
        for (const r of extra) W.appendSegmented(kv, r, 200, 250, state);
        const agg = W.masteryAggregate(extra);
        return { bytes: kv.bytes() + agg.size * 0 };
      };
    },
  },
  {
    id: 'm12-repeated-activation', title: 'Repeated activation events: ledger putIfAbsent on the in-memory PrivateStore mock (50% duplicates)', kind: 'model',
    sizes: [100, 1000, 5000], sizeUnit: 'events (prefilled ledger of same size)', iterations: 5,
    async setup(n) {
      return async () => {
        const store = createMemoryStore();
        for (let i = 0; i < n; i++) await store.putIfAbsent('ledger', `led-${i}`, enc.encode('{"s":"completed"}'));
        let fresh = 0;
        for (let i = 0; i < n; i++) if (await store.putIfAbsent('ledger', `led-${i % 2 === 0 ? i : n + i}`, enc.encode('{"s":"claimed"}'))) fresh++;
        const keys = await store.keys('ledger');
        return { bytes: keys.length + fresh * 0 };
      };
    },
  },
  {
    id: 'm13-e2e-synthetic', title: 'Synthetic end-to-end CPU path (inference excluded): detect → fingerprint → crop raster → activation → context → math → prompt → PDF → upload request', kind: 'model',
    sizes: [10, 40], sizeUnit: 'notebook pages (typical density)', iterations: 5,
    setup(n) {
      const before = F.syntheticNotebook(13, n, 'typical');
      const after = before.map((p, i) => (i === n - 1 ? F.syntheticPage(14, i, 'question') : p));
      const scratch = new Float32Array(16384);
      const prevFps = before.map((p) => W.fingerprintByDigest(p, scratch));
      const rec = F.syntheticRecognition(13, { textLines: 2, mathLines: 2, contextLines: 6 });
      const ledger = new Set<string>();
      const buf = new Uint8Array(1404 * 1872);
      let k = 0;
      return () => {
        const fps = after.map((p) => W.fingerprintByDigest(p, scratch));
        const changed = W.changedPages(prevFps, fps);
        const page = after[changed[0]!]!;
        const bb = W.strokesBBox(page.strokes);
        W.rasterize(page.strokes.map((s) => ({ points: s.points.map((q) => ({ x: q.x - bb.x, y: q.y - bb.y })) })), bb.w, bb.h, 1, buf);
        // recognition model inference: NOT measured here (external, see LATENCY-BUDGET.md)
        const cmds = W.detectCommands(rec.blocks, 0.9);
        const key = `led-${k++}`;
        if (ledger.has(key)) throw new Error('duplicate');
        ledger.add(key);
        const ctx = W.assembleContext(rec.blocks, cmds[0]!.index, 6000);
        const value = W.evalArithmetic('(3 * 4 - 2) ^ 2 / 5');
        const prompt = W.buildPrompt(ctx);
        // LLM inference: NOT measured here (external)
        const answer = `Result ${value}. ${prompt[1]!.content.slice(0, 200)}`;
        const pdf = W.buildPdf([{ lines: W.wrap(answer.repeat(6), 90), extraOps: W.pathOps(W.sampleFunction((x) => x * x, -5, 5, 400, 50), 20, 4, 300, 300) }]);
        return { bytes: pdf.byteLength };
      };
    },
  },
];
