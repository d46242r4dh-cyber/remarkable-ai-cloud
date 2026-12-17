// Provider-independent page readings (Agent 2). One integration path for every recognizer:
// native pen-stroke engines, image handwriting engines and dedicated maths engines deliver a
// PageReading (ranked line readings in their own coordinate frame); this module turns it into
// ProviderBlocks for recognizePage, so the activation engine, context and answer flow are reused
// unchanged. No shared contract changes: everything a block cannot carry (alternatives,
// exclusions, calibration state) is reduced conservatively to content and confidence.
//
// Rules (all fail closed):
//   - Coordinates: bboxes are scaled from the reading's frame to the NotebookPage frame (the
//     frame of page.width/height and Stroke points) by ONE factor for both axes, page width / frame
//     width (#6 I9-P1, owner decision D1); a frame with another aspect ratio is refused. Within
//     FRAME_TOLERANCE nothing is stretched to fit: an overhang of at most PAGE_EDGE_TOLERANCE is
//     clamped to the page edge, and a larger one is kept, so recognizePage refuses the page.
//   - Confidence is used only when it is CALIBRATED (the source says so, or a calibration map is
//     given). Unscored readings get UNSCORED_CONFIDENCE: below the uncertain threshold (0.6) and
//     below every command threshold, so they never activate anything.
//   - Close alternatives that differ materially, written-over or crossed-out words inside a line,
//     and unread ink cap the line at CONFLICT_CONFIDENCE. Unread ink is shown as [unreadable].
//   - A crossed-out line becomes ~~…~~ (removed from the question; a crossed-out command is refused).
//   - Commands come only from the STRICT top-1 reading: when either the delivered reading or the
//     strict top-1 looks like a command, the block carries the strict top-1 text, so a context
//     selection can never create a command, and the activation detector stays the single gate.
import type { BBox, BlockKind, NotebookPage } from '../contracts/index.ts';
import type { CalibrationMap } from './ensemble.ts';
import { CONFLICT_CONFIDENCE, STRUCTURE_PLACEHOLDER, UNREADABLE, calibrate, readingsAgree } from './ensemble.ts';
import type { ProviderBlock, RecognitionProvider, RecognitionProviderInfo } from './provider.ts';
import { PAGE_EDGE_TOLERANCE, cleanRecognizedText } from './recognize.ts';

/** One reading of a line. `score` is the recognizer's probability that this reading is exact. */
export interface ReadingCandidate {
  readonly content: string;
  readonly score?: number;
}

/** What the recognizer left out of a line (counts of words or ink units). */
export interface ReadingExclusions {
  readonly crossedOut?: number;
  readonly writtenOver?: number;
  /** Ink present but not recognized (not reconstructed, no candidate). */
  readonly unrecognized?: number;
}

/** One line (or region) as read by any recognizer. UNTRUSTED. */
export interface ReadingLine {
  readonly kind: BlockKind;
  /** In the reading's frame (PageReading.frame), origin top-left, y down. */
  readonly bbox: BBox;
  /** Ranked readings of the whole line, best first. [0] is the reading delivered as content (it may be LaTeX). */
  readonly candidates: readonly ReadingCandidate[];
  /**
   * Optional ranked alternatives per word, in reading order, as the engine returned them (before any
   * context selection). Used for the strict command reading; an empty list marks an unread word.
   */
  readonly words?: readonly (readonly string[])[];
  /** The whole line is crossed out. */
  readonly struck?: boolean;
  readonly excluded?: ReadingExclusions;
}

export interface PageReading {
  /** The coordinate frame of every bbox (e.g. PDF points or device pixels). */
  readonly frame: { readonly width: number; readonly height: number };
  readonly lines: readonly ReadingLine[];
}

export interface ReadingSourceInfo extends RecognitionProviderInfo {
  /** True only when `score` values are calibrated probabilities of an exact reading. */
  readonly calibrated: boolean;
}

/** A recognizer adapter (Agent 1, Agent 8 or a mock). */
export interface ReadingSource {
  readonly info: ReadingSourceInfo;
  read(page: NotebookPage, signal: AbortSignal): Promise<PageReading>;
}

export interface ReadingOptions {
  /** Maps raw scores of an uncalibrated source to calibrated probabilities (fitCalibration). */
  readonly calibration?: CalibrationMap;
  /** Two disagreeing readings closer than this are a conflict (default 0.15). */
  readonly conflictMargin?: number;
  readonly maxLines?: number;
}

/** Confidence of a reading without a calibrated score. Below 0.6 (uncertain) and every command threshold. */
export const UNSCORED_CONFIDENCE = 0.5;
/** Largest relative difference between the reading frame's and the page's aspect ratios. */
export const FRAME_TOLERANCE = 0.02;

export type ReadingNote =
  | { readonly line: number; readonly note: 'unscored' | 'conflict' | 'excluded' | 'unreadable' | 'struck' }
  /** The delivered reading or the strict top-1 looked like a command; the strict top-1 was kept. */
  | { readonly line: number; readonly note: 'strict-command-reading'; readonly changed: boolean };

export class ReadingFormatError extends Error {
  constructor(what: string) { super(`invalid page reading: ${what}`); this.name = 'ReadingFormatError'; }
}

const LINE_KEYS = new Set(['kind', 'bbox', 'candidates', 'words', 'struck', 'excluded']);
const CANDIDATE_KEYS = new Set(['content', 'score']);
const EXCLUSION_KEYS = new Set(['crossedOut', 'writtenOver', 'unrecognized']);
const KINDS: readonly BlockKind[] = ['text', 'math', 'diagram'];
const LIMITS = { candidates: 16, words: 200, wordCandidates: 16, chars: 4_000, wordChars: 200 } as const;
// Commands, compared like the activation detector does (letters only, case ignored).
const COMMAND_LETTERS = new Set(['ANSWER', 'LOCKAI', 'UNLOCKAI']);
const commandLike = (text: string) => COMMAND_LETTERS.has(text.toUpperCase().replace(/[^A-Z]/g, ''));
const EXACT_COMMAND = /^(ANSWER|LOCK AI|UNLOCK AI)$/;
// Placeholders some engines use for a symbol they could not read.
const UNKNOWN_SYMBOL = /[\uFFFD\u25A1]/;
const UNKNOWN_SYMBOLS = /[\uFFFD\u25A1]/g;

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const plain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
function onlyKeys(v: Record<string, unknown>, allowed: ReadonlySet<string>, what: string) {
  for (const k of Object.keys(v)) if (!allowed.has(k)) throw new ReadingFormatError(`unknown field "${k.slice(0, 24)}" in ${what}`);
}
const count = (v: unknown) => (v === undefined ? 0 : finite(v) && v >= 0 && Number.isInteger(v) ? v : NaN);

function checkLine(raw: unknown, i: number): ReadingLine {
  if (!plain(raw)) throw new ReadingFormatError(`line ${i}`);
  onlyKeys(raw, LINE_KEYS, `line ${i}`);
  const { kind, bbox, candidates, words, struck, excluded } = raw;
  if (!KINDS.includes(kind as BlockKind)) throw new ReadingFormatError(`kind of line ${i}`);
  if (!plain(bbox) || ![bbox.x, bbox.y, bbox.width, bbox.height].every(finite) || (bbox.width as number) < 0 || (bbox.height as number) < 0) throw new ReadingFormatError(`bbox of line ${i}`);
  if (!Array.isArray(candidates) || candidates.length > LIMITS.candidates) throw new ReadingFormatError(`candidates of line ${i}`);
  for (const c of candidates) {
    if (!plain(c)) throw new ReadingFormatError(`candidate of line ${i}`);
    onlyKeys(c, CANDIDATE_KEYS, `candidate of line ${i}`);
    if (typeof c.content !== 'string' || c.content.length > LIMITS.chars) throw new ReadingFormatError(`candidate of line ${i}`);
    if (c.score !== undefined && !(finite(c.score) && c.score >= 0 && c.score <= 1)) throw new ReadingFormatError(`score of line ${i}`);
  }
  if (words !== undefined) {
    if (!Array.isArray(words) || words.length > LIMITS.words) throw new ReadingFormatError(`words of line ${i}`);
    for (const w of words) {
      if (!Array.isArray(w) || w.length > LIMITS.wordCandidates || !w.every((x) => typeof x === 'string' && x.length <= LIMITS.wordChars)) throw new ReadingFormatError(`words of line ${i}`);
    }
  }
  if (struck !== undefined && typeof struck !== 'boolean') throw new ReadingFormatError(`struck of line ${i}`);
  if (excluded !== undefined) {
    if (!plain(excluded)) throw new ReadingFormatError(`excluded of line ${i}`);
    onlyKeys(excluded, EXCLUSION_KEYS, `excluded of line ${i}`);
    if (![excluded.crossedOut, excluded.writtenOver, excluded.unrecognized].every((v) => Number.isFinite(count(v)))) throw new ReadingFormatError(`excluded of line ${i}`);
  }
  return raw as unknown as ReadingLine;
}

/**
 * #6 I9-P1 (D1: "Clamping: kept only for overhangs within the documented tolerance"): an extent that reaches
 * past the page edge by at most PAGE_EDGE_TOLERANCE ends at the edge. A larger overhang is kept as it is, so
 * recognizePage refuses the page: nothing is squeezed onto it.
 */
function toEdge(start: number, extent: number, limit: number): number {
  const over = start + extent - limit;
  return over > 0 && over <= PAGE_EDGE_TOLERANCE && start <= limit ? limit - start : extent;
}

/**
 * Turns a page reading into provider blocks in the page's frame. Throws ReadingFormatError on a
 * malformed reading or a frame that does not match the page (recognizePage then fails closed).
 */
export function readingToBlocks(
  reading: unknown,
  page: Pick<NotebookPage, 'width' | 'height'>,
  calibrated: boolean,
  options: ReadingOptions = {},
): { readonly blocks: readonly ProviderBlock[]; readonly notes: readonly ReadingNote[] } {
  if (!plain(reading) || !plain(reading.frame) || !Array.isArray(reading.lines)) throw new ReadingFormatError('shape');
  onlyKeys(reading, new Set(['frame', 'lines']), 'reading');
  const { width: fw, height: fh } = reading.frame;
  if (!finite(fw) || !finite(fh) || fw <= 0 || fh <= 0) throw new ReadingFormatError('frame');
  if (reading.lines.length > (options.maxLines ?? 2_000)) throw new ReadingFormatError('too many lines');
  if (!(finite(page.width) && finite(page.height) && page.width > 0 && page.height > 0)) throw new ReadingFormatError('page size');
  // #6 I9-P1 (D1): one factor for both axes, k = page width / frame width, never one per axis.
  const k = page.width / fw;
  const sy = page.height / fh;
  // Different aspect ratios mean a different page geometry (crop, margin or rotation): refused.
  if (Math.abs(k - sy) / Math.max(k, sy) > FRAME_TOLERANCE) throw new ReadingFormatError('frame does not match the page');

  const scored = calibrated || (options.calibration !== undefined && options.calibration.length > 0);
  const toProbability = (s: number | undefined) => (s === undefined || !scored ? undefined : calibrate(s, calibrated ? undefined : options.calibration));
  const margin = options.conflictMargin ?? 0.15;
  const blocks: ProviderBlock[] = [];
  const notes: ReadingNote[] = [];

  reading.lines.forEach((raw: unknown, i: number) => {
    const line = checkLine(raw, i);
    const x = line.bbox.x * k, y = line.bbox.y * k;
    const bbox: BBox = { x, y, width: toEdge(x, line.bbox.width * k, page.width), height: toEdge(y, line.bbox.height * k, page.height) };
    const words = line.words;
    // The strict top-1: the engine's first word candidates, before any context selection.
    const fromWords = words === undefined ? undefined : cleanRecognizedText(words.map((w) => w[0] ?? UNREADABLE).join(' '));
    const delivered = line.candidates.length > 0 ? cleanRecognizedText(line.candidates[0]!.content) : fromWords ?? '';
    const strict = fromWords ?? delivered;
    const ex = line.excluded ?? {};
    const unreadWords = (words ?? []).filter((w) => w.length === 0 || cleanRecognizedText(w[0]!) === '').length;
    const unread = unreadWords + count(ex.unrecognized) > 0 || UNKNOWN_SYMBOL.test(delivered) || delivered.includes(UNREADABLE);

    let content = delivered.replace(UNKNOWN_SYMBOLS, UNREADABLE);
    let replaced = false;
    if (line.kind !== 'diagram' && (commandLike(delivered) || commandLike(strict))) {
      replaced = content !== strict;
      content = strict;
      notes.push({ line: i, note: 'strict-command-reading', changed: replaced });
    }

    const p0 = toProbability(line.candidates[0]?.score);
    let confidence = p0 ?? UNSCORED_CONFIDENCE;
    if (p0 === undefined) notes.push({ line: i, note: 'unscored' });
    // A close alternative that reads differently: for commands any other text, otherwise a material difference.
    if (p0 !== undefined) {
      const exactCommand = EXACT_COMMAND.test(content);
      const conflict = line.candidates.slice(1).some((c) => {
        const p = toProbability(c.score);
        if (p === undefined || p0 - p >= margin) return false;
        const alt = cleanRecognizedText(c.content);
        if (exactCommand) return alt !== content;
        return !readingsAgree({ kind: line.kind, content: delivered, confidence: p0 }, { kind: line.kind, content: alt, confidence: p });
      });
      if (conflict) { confidence = Math.min(confidence, CONFLICT_CONFIDENCE); notes.push({ line: i, note: 'conflict' }); }
    }
    if (replaced) confidence = Math.min(confidence, CONFLICT_CONFIDENCE);
    if (count(ex.crossedOut) + count(ex.writtenOver) > 0) { confidence = Math.min(confidence, CONFLICT_CONFIDENCE); notes.push({ line: i, note: 'excluded' }); }
    if (unread && line.kind !== 'diagram') {
      confidence = Math.min(confidence, CONFLICT_CONFIDENCE);
      if (!content.includes(UNREADABLE)) content = content.length === 0 ? UNREADABLE : `${content} ${UNREADABLE}`;
      notes.push({ line: i, note: 'unreadable' });
    }
    if (line.kind === 'diagram' && content.length === 0) content = STRUCTURE_PLACEHOLDER.diagram;
    if (content.length === 0) return; // no ink reported and nothing read: nothing to keep
    // Nothing but unread ink: one placeholder, never a guess.
    if (content.split(UNREADABLE).join('').trim() === '') { content = UNREADABLE; confidence = 0; }
    if (line.struck === true) { content = `~~${content}~~`; notes.push({ line: i, note: 'struck' }); }
    blocks.push({ kind: line.kind, content, confidence, bbox });
  });
  return { blocks, notes };
}

/** A RecognitionProvider over any reading source, for createAnswerFlow and recognizePage. */
export function createReadingProvider(source: ReadingSource, options: ReadingOptions = {}): RecognitionProvider {
  const info = Object.freeze({ ...source.info });
  return {
    info,
    async recognize(page, signal) {
      signal.throwIfAborted();
      const reading = await source.read(page, signal);
      signal.throwIfAborted();
      return readingToBlocks(reading, page, info.calibrated === true, options).blocks;
    },
  };
}
