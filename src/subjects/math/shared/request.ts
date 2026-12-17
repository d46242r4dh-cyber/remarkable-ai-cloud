// Agent 3: validated extraction of the recognized question from an AnswerRequest.
// Recognized content is UNTRUSTED data: it is only ever read by the restricted parsers
// and curated lookups in this directory, never executed or used as instructions.
import type { AnswerRequest, RecognizedBlock } from '../../../contracts/index.ts';
import { LIMITS, LimitError, UnsupportedError } from './limits.ts';
import { expandEnvironments, readLatexLine } from '../latex.ts';

/** Below this recognition confidence the engines refuse to answer (fail closed). */
export const MIN_CONFIDENCE = 0.5;
/** Below this confidence the answer carries a warning to check the transcript. */
export const WARN_CONFIDENCE = 0.8;
const MAX_BLOCKS = 64;
const COMMAND_LINE = /^\s*(ANSWER|LOCK AI|UNLOCK AI)\s*$/;

export interface QuestionLine { readonly text: string; readonly kind: 'text' | 'math' | 'diagram'; readonly confidence: number }

export interface ExtractedQuestion {
  readonly lines: readonly QuestionLine[];
  /** Lines from earlier context (same page, earlier pages, course material), lowest priority. */
  readonly context: readonly QuestionLine[];
  readonly minConfidence: number;
  readonly warnings: readonly string[];
}

function validBlock(b: unknown): b is RecognizedBlock {
  if (typeof b !== 'object' || b === null) return false;
  const r = b as Record<string, unknown>;
  return (r.kind === 'text' || r.kind === 'math' || r.kind === 'diagram') && typeof r.content === 'string' &&
    typeof r.confidence === 'number' && Number.isFinite(r.confidence) && r.confidence >= 0 && r.confidence <= 1;
}

// Placeholders a recognition path writes for what it could not transcribe (Agent 2's reading
// path; Agent 8's proposed [unclear: a | b] marker). They are never read as part of the question.
const FIGURE = /\[(table|graph|diagram)\]/gi;
const UNREADABLE = /\[unreadable\]/i;
const UNCLEAR = /\[unclear:\s*([^\]\n]{1,120})\]/i;

/** Remove figure placeholders (recording them); refuse a line with unread or unresolved handwriting. */
function withoutPlaceholders(text: string, figures: Set<string> | undefined): string {
  const unclear = UNCLEAR.exec(text);
  if (unclear !== null) {
    const readings = unclear[1]!.split('|').map((r) => r.trim()).filter((r) => r.length > 0).slice(0, 4);
    throw new UnsupportedError('ambiguous', readings.length >= 2
      ? `Part of the handwriting could be read as ${readings.map((r) => `"${r.slice(0, 30)}"`).join(' or ')}, which would change the question. Please rewrite it more clearly and write ANSWER again.`
      : 'Part of the handwriting is unclear. Please rewrite it more clearly and write ANSWER again.');
  }
  if (UNREADABLE.test(text)) throw new UnsupportedError('ambiguous', 'Part of the question could not be read (shown as [unreadable]). Please rewrite it more clearly and write ANSWER again.');
  return text.replace(FIGURE, (_m, k: string) => { figures?.add(k.toLowerCase()); return ' '; }).replace(/\s+/g, ' ').trim();
}

/**
 * The lines of one block. Placeholders are handled first (withoutPlaceholders). A 'math' block is
 * LaTeX: an exponent or subscript whose extent LaTeX and plain reading disagree on is asked about
 * (readLatexLine). In the question that refuses the request; a context line that cannot be read
 * safely is left out.
 */
function splitLines(b: RecognizedBlock, isContext = false, figures?: Set<string>): QuestionLine[] {
  const out: QuestionLine[] = [];
  for (const raw of (b.kind === 'math' ? expandEnvironments(b.content) : b.content).split(/\r?\n/)) {
    let text = raw.trim();
    if (text.length === 0 || COMMAND_LINE.test(text)) continue;
    try {
      text = withoutPlaceholders(text, figures);
      if (text.length === 0) continue;
      if (b.kind === 'math') text = readLatexLine(text);
    } catch (e) { if (isContext && e instanceof UnsupportedError) continue; throw e; }
    out.push({ text, kind: b.kind, confidence: b.confidence });
  }
  return out;
}

/** Validate and flatten the question. Throws LimitError / UnsupportedError on malformed input. */
export function extractQuestion(request: AnswerRequest): ExtractedQuestion {
  if (typeof request !== 'object' || request === null || !Array.isArray(request.question)) throw new UnsupportedError('unsupported', 'The request has no recognized question.');
  if (request.question.length > MAX_BLOCKS) throw new LimitError('maxLines', 'The question has more recognized blocks than the supported limit.');
  let chars = 0;
  const lines: QuestionLine[] = [];
  const figures = new Set<string>();
  for (const b of request.question) {
    if (!validBlock(b)) throw new UnsupportedError('unsupported', 'A recognized block is malformed.');
    chars += b.content.length;
    if (chars > LIMITS.maxInputChars) throw new LimitError('maxInputChars', 'The question is longer than the supported limit.');
    lines.push(...splitLines(b, false, figures));
  }
  if (lines.length === 0 && figures.size > 0) throw new UnsupportedError('unsupported', `Only a ${[...figures].join(' and a ')} was found, and it could not be read. Write the question in words or symbols and write ANSWER again.`);
  if (lines.length === 0) throw new UnsupportedError('unsupported', 'No question was found above the ANSWER command.');
  if (lines.length > LIMITS.maxLines) throw new LimitError('maxLines', 'The question has more lines than the supported limit.');
  const context: QuestionLine[] = [];
  let ctxChars = 0;
  for (const c of Array.isArray(request.context) ? request.context.slice(0, MAX_BLOCKS) : []) {
    if (typeof c !== 'object' || c === null || !validBlock(c.block)) continue;
    ctxChars += c.block.content.length;
    if (ctxChars > LIMITS.maxInputChars) break;
    context.push(...splitLines(c.block, true).slice(0, LIMITS.maxLines));
  }
  const minConfidence = Math.min(...lines.map((l) => l.confidence));
  const warnings: string[] = [];
  if (minConfidence < WARN_CONFIDENCE) warnings.push('Some handwriting was recognized with low confidence. Please check that the interpreted question matches what you wrote.');
  for (const f of figures) warnings.push(`The page also has a ${f} that could not be read; only the written question was used.`);
  return { lines, context, minConfidence, warnings };
}
