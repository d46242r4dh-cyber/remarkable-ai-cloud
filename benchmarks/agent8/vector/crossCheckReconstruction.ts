// Agent 8 (R8.4 Part D): runs the vector fixtures through ANOTHER agent's PDF parser and stroke reconstruction,
// imported from an isolated scratch worktree given on the command line. Nothing there is modified. Usage:
//   git worktree add --detach <scratch>/wt-a1 origin/agent1/b1-b2-preparation
//   node benchmarks/agent8/vector/crossCheckReconstruction.ts <scratch>/wt-a1/src/extraction
// Prints sanitized scores only (numbers), per fixture. Synthetic fixtures only.
// R8.5: when the extraction directory also has Agent 1's `pageExtraction.ts` (E3a checkpoint 5 and later), region
// flags (strike, overwritten, correction) are taken from `extractNotebook`, which is where E3a reports them.

import { VECTOR_FIXTURES, fixturePdf } from './fixtures.ts';
import { scoreReconstruction, type Reconstruction } from './metrics.ts';
import type { P2 } from './outline.ts';

interface ExtUnit { centreline: Float64Array | null; width: { median: number }; quality: { status: 'reconstructed' | 'uncertain' | 'not-reconstructed' }; provenance: Record<string, string> }
interface ExtAnalysis { units: readonly ExtUnit[]; components: readonly unknown[] }

export function toReconstruction(analyses: readonly ExtAnalysis[], orphanPageObjects: number): Reconstruction & { orphanPageObjects: number } {
  const first = analyses.flatMap((a) => a.units)[0]?.provenance ?? {};
  const prov = (k: string) => first[k] ?? 'unavailable';
  return {
    pages: analyses.map((a) => ({
      units: a.units.map((u) => {
        const c: P2[] = [];
        if (u.centreline !== null) for (let i = 0; i + 1 < u.centreline.length; i += 2) c.push([u.centreline[i]!, u.centreline[i + 1]!]);
        return { centre: u.centreline === null ? null : c, width: u.width.median, status: u.quality.status };
      }),
      components: a.components.length,
    })),
    provenance: { timing: prov('timing'), pressure: prov('pressure'), penOrder: prov('penOrder'), penPoints: prov('penPoints') },
    flags: [],
    orphanPageObjects,
  };
}

/** Region flags from A1-002 page extractions: strike, overwritten and correction, if any page reports them. */
export interface ExtPageFlags { readonly strikes: readonly unknown[]; readonly corrections: readonly unknown[]; readonly words: readonly { readonly crossedOut: boolean; readonly overwritten: boolean }[] }
export function flagsFromExtraction(pages: readonly ExtPageFlags[]): string[] {
  const f = new Set<string>();
  for (const p of pages) {
    if (p.strikes.length > 0 || p.words.some((w) => w.crossedOut)) f.add('strike');
    if (p.words.some((w) => w.overwritten)) f.add('overwritten');
    if (p.corrections.length > 0) f.add('correction');
  }
  return [...f].sort();
}

if (import.meta.main) {
  const dir = process.argv[2];
  if (dir === undefined) { console.error('usage: crossCheckReconstruction.ts <worktree>/src/extraction'); process.exit(2); }
  const { openPdf } = await import(`${dir}/pdfDocument.ts`);
  const { extractPageVectors } = await import(`${dir}/vectorContent.ts`);
  const { analyzeInk } = await import(`${dir}/strokes.ts`);
  const extraction = await import(`${dir}/pageExtraction.ts`).catch(() => null);
  const rows: unknown[] = [];
  for (const f of VECTOR_FIXTURES) {
    try {
      const d = openPdf(fixturePdf(f));
      const analyses = d.pages.map((p: unknown) => analyzeInk(extractPageVectors(d, p)));
      let r = toReconstruction(analyses, d.orphanPageObjects);
      if (extraction !== null) {
        const pages: ExtPageFlags[] = [];
        extraction.extractNotebook(fixturePdf(f), (p: ExtPageFlags) => pages.push(p));
        r = { ...r, flags: flagsFromExtraction(pages) };
      }
      const s = scoreReconstruction(f, r);
      rows.push({ id: f.id, category: f.category, orphanPageObjects: r.orphanPageObjects, pageCountOk: s.pageCountOk, violations: s.violations, missingFlags: s.missingFlags,
        pages: s.pages.map((p) => ({ recall: +p.recall.toFixed(3), precision: +p.precision.toFixed(3), meanDistPt: +p.meanDistPt.toFixed(3), p95DistPt: +p.p95DistPt.toFixed(3), widthRelErr: p.widthRelErrMedian === null ? null : +p.widthRelErrMedian.toFixed(3), units: p.units, uncertain: p.uncertain, notReconstructed: p.notReconstructed, components: p.components })) });
    } catch (e) {
      rows.push({ id: f.id, category: f.category, error: (e as Error).message.slice(0, 120) });
    }
  }
  console.log(JSON.stringify(rows, null, 1));
}
