// MOCK page reader (Agent 2): stands in for a real recognizer adapter (Agent 1's ink recognition,
// an image or maths engine) by returning scripted readings of synthetic lines. It reads no ink.
// Bboxes are given in PDF points (1/72 in, origin top-left) to exercise the frame conversion:
// reMarkable 2 pages are 1404 x 1872 device pixels at 226 dpi.
import type { NotebookPage } from '../../../src/contracts/index.ts';
import type { PageReading, ReadingExclusions, ReadingLine, ReadingSource, SyntheticFixtures, SyntheticLine } from '../../../src/recognition/index.ts';
import { lineToBlock } from '../../../src/recognition/index.ts';

export const PT_PER_PX = 72 / 226;

/** A synthetic line plus what a recognizer may report about it. */
export interface ReaderLine extends SyntheticLine {
  /** The recognizer's probability that `text` is exact (omitted: unscored). */
  readonly score?: number;
  readonly alternatives?: readonly { readonly content: string; readonly score?: number }[];
  readonly words?: readonly (readonly string[])[];
  readonly struck?: boolean;
  readonly excluded?: ReadingExclusions;
}

export function toReading(page: Pick<NotebookPage, 'width' | 'height'>, lines: readonly ReaderLine[], scale = PT_PER_PX): PageReading {
  return {
    frame: { width: page.width * scale, height: page.height * scale },
    lines: lines.map((l, i): ReadingLine => {
      const b = lineToBlock(l, i).bbox;
      return {
        kind: l.kind ?? 'text',
        bbox: { x: b.x * scale, y: b.y * scale, width: b.width * scale, height: b.height * scale },
        candidates: [{ content: l.text, ...(l.score === undefined ? {} : { score: l.score }) }, ...(l.alternatives ?? [])],
        ...(l.words === undefined ? {} : { words: l.words }),
        ...(l.struck === undefined ? {} : { struck: l.struck }),
        ...(l.excluded === undefined ? {} : { excluded: l.excluded }),
      };
    }),
  };
}

/** A mock reading source over synthetic lines. `calibrated` states whether its scores are calibrated. */
export function mockPageReader(lines: SyntheticFixtures, calibrated: boolean): ReadingSource & { reads: number } {
  const source = {
    reads: 0,
    info: Object.freeze({ name: 'mock-page-reader', mock: true, input: 'fixture' as const, local: true, calibrated }),
    async read(page: NotebookPage, signal: AbortSignal): Promise<PageReading> {
      signal.throwIfAborted();
      source.reads += 1;
      return toReading(page, (lines(page) ?? []) as readonly ReaderLine[]);
    },
  };
  return source;
}
