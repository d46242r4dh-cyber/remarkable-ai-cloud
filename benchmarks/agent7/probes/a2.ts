// Agent 7 probe: Agent 2 code (recognition helpers, activation engine, sha256, PDF renderer), READ-ONLY.
// Synthetic inputs only (Agent 7 fixtures + Agent 2's own synthetic fixtures from the same checkout).

import type { Scenario } from '../scenarios/model.ts';
import { importFrom } from './index.ts';
import * as F from '../lib/fixtures.ts';

// deno-lint-ignore no-explicit-any
type M = Record<string, any>;

export async function a2Probes(root: string): Promise<Scenario[]> {
  const rec = await importFrom<M>(root, 'src/recognition/index.ts');
  const act = await importFrom<M>(root, 'src/activation/index.ts');
  const comp = await importFrom<M>(root, 'src/output/compose/index.ts');
  const fx = await importFrom<M>(root, 'tests/fixtures/recognition/synthetic.ts');
  const mem = await importFrom<M>(root, 'tests/mocks/memoryStore.ts');
  for (const [m, n] of [[rec, 'rasterize'], [rec, 'segmentLines'], [act, 'sha256'], [act, 'createActivationEngine'], [comp, 'renderResponsePdf']] as const) {
    if (typeof m[n] !== 'function') throw new Error(`a2 export missing: ${n}`);
  }
  const response = (paragraphs: number): M => ({
    v: 1, requestKey: 'act-v2-bench', title: 'AI response · p1 · 2026-12-15 1000', style: 'detailed', warnings: [],
    provenance: { recognizer: 'synthetic-fixture', recognition: 'mock', llm: 'stub', verified: false },
    blocks: [
      { type: 'notice', text: 'Interim response document.' },
      { type: 'heading', text: 'Synthetic heading' },
      ...Array.from({ length: paragraphs }, (_, i) => ({ type: 'paragraph', text: `Step ${i}: synthetic explanation sentence with several words to wrap across the line width of the page. `.repeat(3) })),
    ],
  });
  return [
    {
      id: 'p-a2-sha256', title: 'A2 pure-JS sha256 throughput (boundary forbids node:crypto in agent areas)', kind: 'probe',
      sizes: [0.0625, 1, 4], sizeUnit: 'MB hashed', iterations: 5,
      setup(mb) { const buf = new Uint8Array(Math.round(mb * 1048576)).map((_, i) => i & 255); return () => act.sha256(buf).length; },
    },
    {
      id: 'p-a2-segment-lines', title: 'A2 segmentLines on a synthetic page', kind: 'probe',
      sizes: [40, 250, 700], sizeUnit: 'strokes', iterations: 10,
      setup(n) { const p = F.syntheticPage(21, 0, n <= 40 ? 'question' : n <= 250 ? 'typical' : 'dense'); return () => rec.segmentLines(p.strokes).length; },
    },
    {
      id: 'p-a2-rasterize', title: 'A2 rasterize full dense page region', kind: 'probe',
      sizes: [0.5, 1], sizeUnit: 'scale', iterations: 5,
      setup(scale) {
        const p = F.syntheticPage(22, 0, 'dense');
        return () => { const b = rec.rasterize(p.strokes, { x: 0, y: 0, width: p.width, height: p.height }, { scale }); return { bytes: (b.data ?? b.pixels ?? new Uint8Array(0)).byteLength ?? 0 }; };
      },
    },
    {
      id: 'p-a2-activation-batch', title: 'A2 activation: baseline + processBatch of a full synthetic notebook (memory store)', kind: 'probe',
      sizes: [5, 20, 60], sizeUnit: 'pages (typical density)', iterations: 3,
      async setup(n) {
        const nb = F.syntheticNotebook(23, n, 'typical');
        return async () => {
          const store = mem.createMemoryStore();
          const lock = act.createLockController(store);
          await lock.pcUnlock();
          const engine = act.createActivationEngine(store, lock, { aiControlNotebook: fx.CONTROL, identity: { notebookKey: async (h: string) => `stable-key-${h}`, pageKey: async (h: string, _s: unknown, i: number) => `page-key-${h}-${i}` } });
          await engine.completeBaselineSweep((await lock.read()).epoch);
          const pages = nb.map((p, i) => ({ result: fx.result(i === n - 1 ? fx.QUADRATIC : [{ text: 'synthetic notes line', line: 0 }], i), strokes: p.strokes }));
          await engine.processBatch({ notebook: fx.NB, pages });
          const second = await engine.processBatch({ notebook: fx.NB, pages });
          const keys = await store.keys('activation');
          return { bytes: keys.length + (second === undefined ? 0 : 0) };
        };
      },
    },
    {
      id: 'p-a2-helper-bitmap', title: 'A2 recognizer helper protocol: base64 + encodeRequest of a square gray8 bitmap (P7.2 Part H)', kind: 'probe',
      sizes: [256, 1024, 2048], sizeUnit: 'px side (2048 = HELPER_LIMITS max)', iterations: 5,
      setup(side) {
        if (typeof rec.encodeRequest !== 'function' || typeof rec.base64 !== 'function') throw new Error('a2 export missing: encodeRequest/base64');
        const px = new Uint8Array(side * side).map((_, i) => (i * 31) & 255);
        return () => (rec.encodeRequest({ v: 1, id: 'r7-bench', task: 'recognize', model: 'trocr-handwritten', regionKind: 'writing', language: 'en', input: { kind: 'bitmap', width: side, height: side, encoding: 'gray8-base64', data: rec.base64(px) }, limits: { timeoutMs: 10_000, maxCandidates: 3, maxContentChars: 2_000 } }) as string).length;
      },
    },
    {
      id: 'p-a2-helper-strokes', title: 'A2 recognizer helper protocol: encodeRequest of stroke input (P7.2 Part H)', kind: 'probe',
      sizes: [10_000, 63_000, 200_000], sizeUnit: 'points (200k = HELPER_LIMITS max)', iterations: 5,
      setup(n) {
        const per = Math.ceil(n / 5_000);
        const strokes = Array.from({ length: Math.ceil(n / per) }, (_, s) => Array.from({ length: per }, (_, k) => [Math.round((100 + s * 0.2 + k) * 100) / 100, Math.round((200 + k * 0.7) * 100) / 100] as [number, number]));
        return () => (rec.encodeRequest({ v: 1, id: 'r7-bench', task: 'recognize', model: 'stroke-native', regionKind: 'math', language: 'en', input: { kind: 'strokes', strokes }, limits: { timeoutMs: 10_000, maxCandidates: 3, maxContentChars: 2_000 } }) as string).length;
      },
    },
    {
      id: 'p-a2-helper-parse', title: 'A2 recognizer helper protocol: parseResponse of a maximal valid response (P7.2 Part H)', kind: 'probe',
      sizes: [5], sizeUnit: 'candidates of 2,000 chars', iterations: 10,
      setup(n) {
        const line = JSON.stringify({ v: 1, id: 'r7-bench', status: 'ok', candidates: Array.from({ length: n }, (_, k) => ({ kind: 'text', content: 'x'.repeat(1990) + String(k).padStart(10, '0'), confidence: 0.5 })), usage: { ms: 10, device: 'cpu' } });
        return () => JSON.stringify(rec.parseResponse(line, 'r7-bench')).length;
      },
    },
    {
      id: 'p-a2-render-pdf', title: 'A2 renderResponsePdf', kind: 'probe',
      sizes: [5, 50, 400], sizeUnit: 'paragraphs', iterations: 5,
      setup(n) { const r = response(n); return () => comp.renderResponsePdf(r) as Uint8Array; },
    },
  ];
}
