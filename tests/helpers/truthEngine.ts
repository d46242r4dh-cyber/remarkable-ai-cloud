// E3b: a ground-truth "engine" for synthetic pages. It answers each job with the
// characters that were actually written (from the fixture's truth), one word per
// truth word. It isolates segmentation/planning/composition from recognition.
import type { EngineOutput, InkJob } from '../../src/recognition/inkRecognition.ts';
import type { PageExtraction } from '../../src/extraction/pageExtraction.ts';
import type { PageTruth } from '../fixtures/syntheticHandwriting.ts';

export function truthEngineOutput(page: PageExtraction, truth: PageTruth, jobs: readonly InkJob[]): EngineOutput {
  const unitById = new Map(page.units.map((u) => [u.id, u]));
  const out = new Map<string, Array<{ candidates: string[]; strokes: number[] }>>();
  for (const job of jobs) {
    const words = new Map<number, { glyphs: Map<number, string>; strokes: number[] }>();
    job.units.forEach((u, k) => {
      const t = truth.strokes[unitById.get(u)!.source.shape]!;
      if (t.char === null) return;
      const w = words.get(t.word) ?? words.set(t.word, { glyphs: new Map(), strokes: [] }).get(t.word)!;
      w.glyphs.set(t.glyph, t.char);
      w.strokes.push(k);
    });
    out.set(job.id, [...words.entries()].sort((a, b) => a[0] - b[0]).map(([, w]) => ({
      candidates: [[...w.glyphs.entries()].sort((a, b) => a[0] - b[0]).map(([, c]) => c).join('')],
      strokes: w.strokes,
    })));
  }
  return out;
}
