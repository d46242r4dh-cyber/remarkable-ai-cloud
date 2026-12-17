// Context assembly (Agent 2, F17, ARCHITECTURE §4.10). Pure.
// The question is the region directly above the ANSWER command, back to the previous
// separator: an earlier command line, a synthetic 'separator' diagram block, or a large
// vertical gap. Everything else on the page and on earlier pages of the SAME notebook export
// is optional context. Recognized content is untrusted data throughout.
import type { ActivationEvent, AnswerRequest, BBox, RecognitionResult, RecognizedBlock } from '../contracts/index.ts';

export interface ContextOptions {
  /** A vertical gap larger than this (px) separates the question from earlier work. */
  readonly separatorGap?: number;
  /** Question blocks below this confidence make the question uncertain. */
  readonly minQuestionConfidence?: number;
  readonly maxContextBlocks?: number;
  readonly maxContextChars?: number;
  readonly maxEarlierPages?: number;
}

export type QuestionStatus = 'ok' | 'empty' | 'uncertain';

/** Default question threshold: a question block read below it makes the question uncertain. */
export const MIN_QUESTION_CONFIDENCE = 0.6;

export interface ExtractedContext {
  readonly status: QuestionStatus;
  readonly question: readonly RecognizedBlock[];
  readonly context: AnswerRequest['context'];
  /** Mean confidence of the question blocks (0 when empty). */
  readonly questionConfidence: number;
  /** What ended the question region (P1c): used to flag ambiguous question boundaries. */
  readonly boundary?: { readonly by: 'separator' | 'gap' | 'page-top'; readonly gap: number };
}

export class ContextIsolationError extends Error {
  constructor() { super('context isolation violated: results from another export or notebook'); this.name = 'ContextIsolationError'; }
}

const COMMAND_TEXT = /^(ANSWER|LOCK AI|UNLOCK AI)$/;

function isSeparator(b: RecognizedBlock): boolean {
  return (b.kind === 'text' && COMMAND_TEXT.test(b.content.trim())) || (b.kind === 'diagram' && /^separator$/i.test(b.content.trim()));
}
const bottom = (b: BBox) => b.y + b.height;

/**
 * Extracts the question for an ANSWER event.
 * `pages` must all come from the event's export (same snapshot): notebook isolation is enforced
 * here, so content from another notebook can never leak into a request.
 */
export function extractContext(event: ActivationEvent, pages: readonly RecognitionResult[], options: ContextOptions = {}): ExtractedContext {
  if (pages.some((p) => p.snapshot !== event.snapshot)) throw new ContextIsolationError();
  const current = pages.find((p) => p.pageIndex === event.pageIndex);
  if (current === undefined) return { status: 'empty', question: [], context: [], questionConfidence: 0 };

  const gap = options.separatorGap ?? 180;
  const minConf = options.minQuestionConfidence ?? MIN_QUESTION_CONFIDENCE;
  const tol = event.bbox.height / 2;

  // Blocks above the command, nearest first.
  const above = current.blocks
    .filter((b) => bottom(b.bbox) <= event.bbox.y + tol && !(b.bbox.y === event.bbox.y && b.bbox.x === event.bbox.x))
    .sort((a, b) => bottom(b.bbox) - bottom(a.bbox));

  const question: RecognizedBlock[] = [];
  let edge = event.bbox.y;
  let stopAt = above.length;
  let boundary: { by: 'separator' | 'gap' | 'page-top'; gap: number } = { by: 'page-top', gap: 0 };
  for (let i = 0; i < above.length; i++) {
    const b = above[i]!;
    if (isSeparator(b)) { stopAt = i; boundary = { by: 'separator', gap: edge - bottom(b.bbox) }; break; }
    if (edge - bottom(b.bbox) > gap) { stopAt = i; boundary = { by: 'gap', gap: edge - bottom(b.bbox) }; break; }
    question.push(b);
    edge = Math.min(edge, b.bbox.y);
  }
  question.reverse();

  // Context: the rest of the page above the separator (excluding commands), then earlier pages.
  const maxBlocks = options.maxContextBlocks ?? 60;
  const maxChars = options.maxContextChars ?? 6_000;
  const context: { source: 'page' | 'earlier-page'; block: RecognizedBlock }[] = [];
  let chars = 0;
  const add = (source: 'page' | 'earlier-page', block: RecognizedBlock) => {
    if (isSeparator(block) || context.length >= maxBlocks || chars + block.content.length > maxChars) return;
    context.push({ source, block });
    chars += block.content.length;
  };
  for (const b of above.slice(stopAt).reverse()) add('page', b);
  const earlier = pages.filter((p) => p.pageIndex < event.pageIndex).sort((a, b) => b.pageIndex - a.pageIndex).slice(0, options.maxEarlierPages ?? 2);
  for (const p of earlier) for (const b of p.blocks) add('earlier-page', b);

  const questionConfidence = question.length === 0 ? 0 : question.reduce((s, b) => s + b.confidence, 0) / question.length;
  const status: QuestionStatus = question.length === 0 ? 'empty' : question.some((b) => b.confidence < minConf) ? 'uncertain' : 'ok';
  return { status, question, context, questionConfidence, boundary };
}
