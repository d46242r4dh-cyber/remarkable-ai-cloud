// Agent 7 P7.2 Part D: dense-notebook change-detection alternatives (research models, synthetic data).
// Every scenario: previous state from the earlier poll, then a new export where ONLY THE LAST PAGE changed;
// the measured function must report exactly [n − 1]. Sizes: dense pages (700 strokes × 90 points ≈ 63,000 points/page).
// Run: node benchmarks/agent7/run.ts --suite=dense [--quick] [--write --tag=p72]

import * as F from '../lib/fixtures.ts';
import * as D from '../dense/alternatives.ts';
import type { Scenario } from './model.ts';

const SIZES = [5, 20, 60, 200] as const;
const SEED = 71;
const expectLast = (d: readonly number[], n: number): number => { if (d.length !== 1 || d[0] !== n - 1) throw new Error(`expected [${n - 1}], got ${JSON.stringify(d.slice(0, 5))}`); return d.length; };
const pageAt = (i: number, n: number, f32: boolean): F.Page => {
  const p = F.syntheticPage(i === n - 1 ? SEED + 1 : SEED, i, 'dense');
  if (!f32) return p;
  return { ...p, strokes: p.strokes.map((s) => ({ points: s.points.map((q) => ({ x: Math.fround(q.x), y: Math.fround(q.y), pressure: Math.fround(q.pressure ?? 0) })) })) };
};

export const DENSE_SCENARIOS: readonly Scenario[] = [
  {
    id: 'd01-string-objects', title: 'Model of the current design: both exports as stroke objects, string fingerprints (as A1 diffPages)', kind: 'model',
    sizes: SIZES, sizeUnit: 'dense pages', iterations: 3,
    setup(n) {
      const prev = F.syntheticNotebook(SEED, n, 'dense');
      const cur = prev.map((p, i) => (i === n - 1 ? pageAt(i, n, false) : p));
      return () => {
        const before = new Map(prev.map((p) => [p.pageIndex, D.stringFingerprintReference(p)]));
        const out: number[] = [];
        for (const p of cur) { const was = before.get(p.pageIndex); const now = D.stringFingerprintReference(p); if (was == null || now === null || was !== now) out.push(p.pageIndex); }
        return expectLast(out, n);
      };
    },
  },
  {
    id: 'd02-hash-objects', title: '(C) incremental 128-bit hashing over the object form; previous state = stored digests only', kind: 'model',
    sizes: SIZES, sizeUnit: 'dense pages', iterations: 3,
    setup(n) {
      const prev = new Map<number, string | null>();
      for (let i = 0; i < n; i++) prev.set(i, D.digestObjects(F.syntheticPage(SEED, i, 'dense')));
      const cur = Array.from({ length: n }, (_, i) => pageAt(i, n, false)); // the current export, held as objects (as exportPages returns it)
      return () => expectLast(D.diffDigests(prev, cur.map((p) => ({ pageIndex: p.pageIndex, digest: D.digestObjects(p) }))), n);
    },
  },
  {
    id: 'd03-packed-f64', title: '(D) compact points: export held as one Float64Array per page (exact), digests compared', kind: 'model',
    sizes: SIZES, sizeUnit: 'dense pages', iterations: 3,
    setup(n) {
      const prev = new Map<number, string | null>();
      const cur: D.PackedPage[] = [];
      for (let i = 0; i < n; i++) { prev.set(i, D.digestObjects(F.syntheticPage(SEED, i, 'dense'))); cur.push(D.packPage(pageAt(i, n, false))!); }
      if (!(cur[0]!.coords instanceof Float64Array)) throw new Error('expected float64 packing for 2-decimal coordinates');
      return () => expectLast(D.diffDigests(prev, cur.map((p) => ({ pageIndex: p.pageIndex, digest: D.digestPacked(p) }))), n);
    },
  },
  {
    id: 'd04-packed-f32', title: '(D) compact points, float32-exact source values (as a float32 digitizer format would give): Float32Array per page', kind: 'model',
    sizes: SIZES, sizeUnit: 'dense pages', iterations: 3,
    setup(n) {
      const prev = new Map<number, string | null>();
      const cur: D.PackedPage[] = [];
      for (let i = 0; i < n; i++) { const p = pageAt(i, n, true); prev.set(i, D.digestObjects(i === n - 1 ? pageAt(i, n + 1, true) : p)); cur.push(D.packPage(p)!); }
      if (!(cur[0]!.coords instanceof Float32Array)) throw new Error('expected float32 packing');
      return () => expectLast(D.diffDigests(prev, cur.map((p) => ({ pageIndex: p.pageIndex, digest: D.digestPacked(p) }))), n);
    },
  },
  {
    id: 'd05-stream-pages', title: '(B)+(E) page-at-a-time bounded streaming: each page parsed (synthetic stand-in), digested and dropped', kind: 'model',
    sizes: SIZES, sizeUnit: 'dense pages', iterations: 3,
    setup(n) {
      const prev = new Map<number, string | null>();
      for (let i = 0; i < n; i++) prev.set(i, D.digestObjects(F.syntheticPage(SEED, i, 'dense')));
      const source = Array.from({ length: n }, (_, i) => () => pageAt(i, n, false));
      return () => expectLast(D.diffDigests(prev, D.streamDigests(source)), n);
    },
  },
  {
    id: 'd06-parse-only', title: 'Reference for d05: the synthetic page "parse" alone (no fingerprinting)', kind: 'model',
    sizes: SIZES, sizeUnit: 'dense pages', iterations: 3,
    setup(n) { return () => { let pts = 0; for (let i = 0; i < n; i++) { const p = pageAt(i, n, false); pts += p.strokes.length; } return pts; }; },
  },
  {
    id: 'd07-metadata-first', title: '(F) metadata-first: per-page markers present; only pages with a changed or missing marker are loaded', kind: 'model',
    sizes: SIZES, sizeUnit: 'dense pages', iterations: 5,
    setup(n) {
      const prev = new Map<number, { marker: string | null; digest: string | null }>();
      for (let i = 0; i < n; i++) prev.set(i, { marker: `m-${i}-1`, digest: D.digestObjects(F.syntheticPage(SEED, i, 'dense')) });
      const cur: D.PageMeta[] = Array.from({ length: n }, (_, i) => ({ pageIndex: i, marker: `m-${i}-${i === n - 1 ? 2 : 1}`, load: () => pageAt(i, n, false) }));
      return () => { const r = D.diffMetadataFirst(prev, cur); if (r.loaded !== 1) throw new Error(`loaded ${r.loaded}`); return expectLast(r.changed, n); };
    },
  },
  {
    id: 'd08-metadata-25pct-missing', title: '(F) metadata-first with a quarter of the markers missing (missing = unknown → load and digest)', kind: 'model',
    sizes: SIZES, sizeUnit: 'dense pages', iterations: 3,
    setup(n) {
      const prev = new Map<number, { marker: string | null; digest: string | null }>();
      for (let i = 0; i < n; i++) prev.set(i, { marker: i % 4 === 0 ? null : `m-${i}-1`, digest: D.digestObjects(F.syntheticPage(SEED, i, 'dense')) });
      const cur: D.PageMeta[] = Array.from({ length: n }, (_, i) => ({ pageIndex: i, marker: i % 4 === 0 ? null : `m-${i}-${i === n - 1 ? 2 : 1}`, load: () => pageAt(i, n, false) }));
      return () => expectLast(D.diffMetadataFirst(prev, cur).changed, n);
    },
  },
];
