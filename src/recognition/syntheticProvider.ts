// MOCK recognition provider: returns scripted synthetic text for a page. It does not look
// at images or strokes. It exists so the activation, context and chatbot pipeline can be
// developed and tested before a real recognizer is approved. Its info.mock is always true.
import type { NotebookHandle, NotebookPage } from '../contracts/index.ts';
import type { ProviderBlock, RecognitionProvider } from './provider.ts';

/** A synthetic line of "handwriting": text placed on a line of the page. */
export interface SyntheticLine {
  readonly text: string;
  readonly kind?: ProviderBlock['kind'];
  readonly confidence?: number;
  /** Line number (0-based) on a 60 px grid starting at y = 100, unless bbox is given. */
  readonly line?: number;
  readonly x?: number;
  readonly bbox?: ProviderBlock['bbox'];
}

export type SyntheticFixtures = (page: NotebookPage) => readonly SyntheticLine[] | undefined;

export const LINE_HEIGHT = 60;
export const TOP_MARGIN = 100;

export function lineToBlock(l: SyntheticLine, index: number): ProviderBlock {
  const line = l.line ?? index;
  const x = l.x ?? 80;
  return {
    kind: l.kind ?? 'text',
    content: l.text,
    confidence: l.confidence ?? 0.98,
    bbox: l.bbox ?? { x, y: TOP_MARGIN + line * LINE_HEIGHT, width: Math.max(20, Math.min(l.text.length * 22, 1404 - x - 20)), height: 44 },
  };
}

/**
 * Creates the mock provider. Pages without a fixture recognize as empty (never guessed).
 * `fail` optionally injects a provider error for a page, for failure tests.
 */
export function createSyntheticRecognizer(fixtures: SyntheticFixtures, fail?: (page: NotebookPage) => boolean): RecognitionProvider {
  return {
    info: Object.freeze({ name: 'synthetic-fixture', mock: true, input: 'fixture', local: true }),
    async recognize(page, signal) {
      signal.throwIfAborted();
      if (fail?.(page) === true) throw new Error('synthetic recognizer failure');
      const lines = fixtures(page);
      return lines === undefined ? [] : lines.map(lineToBlock);
    },
  };
}

/** Convenience: fixtures keyed by notebook handle and page index. */
export function fixturesByPage(table: ReadonlyMap<NotebookHandle, readonly (readonly SyntheticLine[])[]>): SyntheticFixtures {
  return (page) => table.get(page.notebook)?.[page.pageIndex];
}
