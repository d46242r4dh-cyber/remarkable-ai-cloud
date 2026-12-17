// Agent 7 probe: Agent 1 change-detection core (pure functions only), READ-ONLY. No device, no filesystem.

import type { Scenario } from '../scenarios/model.ts';
import { importFrom } from './index.ts';
import * as F from '../lib/fixtures.ts';

// deno-lint-ignore no-explicit-any
type M = Record<string, any>;

export async function a1Probes(root: string): Promise<Scenario[]> {
  const cd = await importFrom<M>(root, 'src/pipeline/changeDetection.ts');
  if (typeof cd.diffPages !== 'function' || typeof cd.diffListings !== 'function') throw new Error('a1 export missing: diffPages/diffListings');
  const asPages = (nb: F.Page[], snap: string): M[] => nb.map((p) => ({ snapshot: snap, notebook: 'nb-synthetic-1', pageIndex: p.pageIndex, width: p.width, height: p.height, strokes: p.strokes }));
  return [
    {
      id: 'p-a1-diff-pages', title: 'A1 diffPages (string fingerprints) between two exports, last page changed', kind: 'probe',
      sizes: [5, 20, 60], sizeUnit: 'dense pages', iterations: 5,
      setup(n) {
        const a = F.syntheticNotebook(31, n, 'dense');
        const b = a.map((p, i) => (i === n - 1 ? F.syntheticPage(32, i, 'dense') : p));
        const pa = asPages(a, 'snap-a'), pb = asPages(b, 'snap-b');
        return () => { const d = cd.diffPages(pa, pb); if (d.length !== 1) throw new Error(`expected 1 changed page, got ${d.length}`); return d.length; };
      },
    },
    {
      id: 'p-a1-diff-listings', title: 'A1 diffListings over notebook metadata', kind: 'probe',
      sizes: [100, 1000, 10000], sizeUnit: 'notebooks',
      setup(n) {
        const meta = (v: number): M[] => Array.from({ length: n }, (_, i) => ({ handle: `nb-${i}`, version: i === 0 ? v : 1, modified: '2026-12-15T10:00:00.000Z' }));
        const a = meta(1), b = meta(2);
        return () => { const d = cd.diffListings(a, b); return JSON.stringify(d).length; };
      },
    },
  ];
}
