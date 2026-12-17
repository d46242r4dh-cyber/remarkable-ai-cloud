// P1f section G measurement (CLOUD container, not a laptop): pre-P1f vs P1f SHA-256 on the claim
// texts of synthetic notebooks of increasing size, plus a full engine baseline establishment.
// Latency and memory are reported separately. Synthetic strokes only.
//   node --expose-gc tests/fixtures/activation/perfSha256.ts
import { sha256Hex as fastHex } from '../../../src/activation/sha256.ts';
import { sha256Hex as legacyHex } from './sha256Legacy.ts';
import { createActivationEngine, createLockController } from '../../../src/activation/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import type { NotebookHandle, SnapshotRef, Stroke } from '../../../src/contracts/index.ts';

const gc = (globalThis as { gc?: () => void }).gc ?? (() => undefined);
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 2 ** 32; };
function notebook(pages: number, strokesPerPage = 300, pointsPerStroke = 30): Stroke[][] {
  return Array.from({ length: pages }, () => Array.from({ length: strokesPerPage }, () => {
    let x = 100 + rnd() * 1200, y = 100 + rnd() * 1700;
    return { points: Array.from({ length: pointsPerStroke }, () => ({ x: (x += rnd() * 4 - 1), y: (y += rnd() * 4 - 2) })) };
  }));
}
const claimText = (s: Stroke) => { const x0 = s.points[0]!.x, y0 = s.points[0]!.y; return s.points.map((p) => `${Math.round(p.x - x0)},${Math.round(p.y - y0)}`).join(' '); };

function measure(fn: () => void): { ms: number; heapDeltaKB: number; arrayBuffersDeltaKB: number } {
  gc(); const m0 = process.memoryUsage();
  const t = performance.now(); fn(); const ms = performance.now() - t;
  const m1 = process.memoryUsage(); // before gc: what the run left allocated
  return { ms: Math.round(ms * 10) / 10, heapDeltaKB: Math.round((m1.heapUsed - m0.heapUsed) / 1024), arrayBuffersDeltaKB: Math.round((m1.arrayBuffers - m0.arrayBuffers) / 1024) };
}

const rows: unknown[] = [];
for (const pages of [1, 20, 60, 200]) {
  const texts = notebook(pages).flat().map(claimText);
  for (const t of texts.slice(0, 300)) { legacyHex(t); fastHex(t); } // warm-up
  const same = texts.every((t, i) => i % 97 !== 0 || legacyHex(t) === fastHex(t));
  const best = (f: (t: string) => string) => { let r = measure(() => { for (const t of texts) f(t); }); for (let k = 0; k < 2; k++) { const x = measure(() => { for (const t of texts) f(t); }); if (x.ms < r.ms) r = x; } return r; };
  rows.push({ pages, strokes: texts.length, identical: same, legacy: best(legacyHex), p1f: best(fastHex) });
}

// Full baseline establishment through the engine (P1f hash), sequential, one notebook at a time.
const engineRows: unknown[] = [];
for (const pages of [1, 20, 60]) {
  const store = createMemoryStore();
  const lock = createLockController(store);
  await lock.pcUnlock();
  const engine = createActivationEngine(store, lock, { aiControlNotebook: null, identity: { notebookKey: async () => 'stable-key-perf', pageKey: async (_n, _s, i) => `page-key-perf-${i}` } });
  const nb = notebook(pages);
  const input = { notebook: 'nb' as NotebookHandle, pages: nb.map((strokes, i) => ({ result: { snapshot: 's' as SnapshotRef, pageIndex: i, blocks: [] }, strokes })) };
  gc(); const m0 = process.memoryUsage().heapUsed; const t = performance.now();
  const r = await engine.baseline(input);
  engineRows.push({ pages, result: r, ms: Math.round((performance.now() - t) * 10) / 10, heapDeltaKB: Math.round((process.memoryUsage().heapUsed - m0) / 1024) });
}
console.log(JSON.stringify({ environment: 'cloud container (NOT a laptop measurement)', node: process.version, hashing: rows, engineBaseline: engineRows }, null, 1));
