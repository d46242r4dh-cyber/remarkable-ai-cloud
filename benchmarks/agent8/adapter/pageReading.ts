// Agent 8 (R8.7): a structural copy of Agent 2's PageReading types and input checks (src/recognition/reading.ts at
// a7070af), so the adapters on this branch can be tested without Agent 2's code. Agent 2's readingToBlocks stays the
// authority: pipeline/crossCheckAdapter.ts runs these adapters' output through it in a disposable worktree. Change
// nothing here without the same change in Agent 2's module.

export type LineKind = 'text' | 'math' | 'diagram';
export interface BBox { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
/** `score` is the recognizer's probability that the reading is exact. Absent when the engine has none: never invented. */
export interface ReadingCandidate { readonly content: string; readonly score?: number }
export interface ReadingExclusions { readonly crossedOut?: number; readonly writtenOver?: number; readonly unrecognized?: number }
export interface ReadingLine {
  readonly kind: LineKind;
  readonly bbox: BBox;
  /** Ranked readings of the whole line; [0] is delivered. Empty: nothing was read (see excluded.unrecognized). */
  readonly candidates: readonly ReadingCandidate[];
  /** Ranked alternatives per word, as the engine returned them. Commands are read from the first of each. */
  readonly words?: readonly (readonly string[])[];
  readonly struck?: boolean;
  readonly excluded?: ReadingExclusions;
}
export interface PageReading { readonly frame: { readonly width: number; readonly height: number }; readonly lines: readonly ReadingLine[] }

/** Agent 2's limits (reading.ts LIMITS and maxLines). */
export const READING_LIMITS = Object.freeze({ candidates: 16, words: 200, wordCandidates: 16, chars: 4_000, wordChars: 200, lines: 2_000 });

const plain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const count = (v: unknown) => v === undefined || (finite(v) && v >= 0 && Number.isInteger(v));
const unknownKeys = (o: Record<string, unknown>, keys: readonly string[]) => Object.keys(o).filter((k) => !keys.includes(k));

/** Problems Agent 2's readingToBlocks would refuse (ReadingFormatError), in the same order of checks. Empty when valid. */
export function readingProblems(reading: unknown): string[] {
  if (!plain(reading) || !plain(reading.frame) || !Array.isArray(reading.lines)) return ['shape'];
  const out: string[] = [];
  if (unknownKeys(reading, ['frame', 'lines']).length > 0) out.push('unknown field in reading');
  const { width, height } = reading.frame;
  if (!finite(width) || !finite(height) || width <= 0 || height <= 0) out.push('frame');
  if (reading.lines.length > READING_LIMITS.lines) out.push('too many lines');
  reading.lines.forEach((l: unknown, i: number) => {
    if (!plain(l)) { out.push(`line ${i}`); return; }
    if (unknownKeys(l, ['kind', 'bbox', 'candidates', 'words', 'struck', 'excluded']).length > 0) out.push(`unknown field in line ${i}`);
    if (!['text', 'math', 'diagram'].includes(l.kind as string)) out.push(`kind of line ${i}`);
    const b = l.bbox;
    if (!plain(b) || ![b.x, b.y, b.width, b.height].every(finite) || (b.width as number) < 0 || (b.height as number) < 0) out.push(`bbox of line ${i}`);
    if (!Array.isArray(l.candidates) || l.candidates.length > READING_LIMITS.candidates) out.push(`candidates of line ${i}`);
    else for (const c of l.candidates as unknown[]) {
      if (!plain(c) || unknownKeys(c, ['content', 'score']).length > 0 || typeof c.content !== 'string' || c.content.length > READING_LIMITS.chars) out.push(`candidate of line ${i}`);
      else if (c.score !== undefined && !(finite(c.score) && c.score >= 0 && c.score <= 1)) out.push(`score of line ${i}`);
    }
    if (l.words !== undefined && (!Array.isArray(l.words) || l.words.length > READING_LIMITS.words
      || !l.words.every((w: unknown) => Array.isArray(w) && w.length <= READING_LIMITS.wordCandidates && w.every((x: unknown) => typeof x === 'string' && x.length <= READING_LIMITS.wordChars)))) out.push(`words of line ${i}`);
    if (l.struck !== undefined && typeof l.struck !== 'boolean') out.push(`struck of line ${i}`);
    if (l.excluded !== undefined && (!plain(l.excluded) || unknownKeys(l.excluded, ['crossedOut', 'writtenOver', 'unrecognized']).length > 0
      || ![l.excluded.crossedOut, l.excluded.writtenOver, l.excluded.unrecognized].every(count))) out.push(`excluded of line ${i}`);
  });
  return out;
}
