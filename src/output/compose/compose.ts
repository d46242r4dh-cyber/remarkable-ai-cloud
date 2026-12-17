// Response composition (Agent 2). Turns an AnswerDocument into a layout-neutral, structured
// response ready for PDF rendering (rendering itself is a later batch). INTERIM delivery:
// a separate new document; native inline answers remain the permanent goal (F15).
// The original handwriting is never modified: it is only quoted as a transcript.
import type { AnswerDocument, AnswerSection, RecognizedBlock } from '../../contracts/index.ts';
import { figuresFromSection } from './figures/adapter.ts';
import type { EvidenceContext } from './evidence.ts';
import { evidenceContext, sectionEvidence } from './evidence.ts';
import { describeFigure } from './figures/describe.ts';
import { defuseBlocks } from './commandSafety.ts';
import type { FigureCheck } from './figures/spec.ts';

export type ResponseStyle = 'concise' | 'detailed' | 'tutoring';

export type ComposedBlock =
  | { readonly type: 'heading'; readonly text: string }
  | { readonly type: 'paragraph'; readonly text: string }
  | { readonly type: 'latex'; readonly latex: string }
  | { readonly type: 'plot'; readonly plot: NonNullable<AnswerSection['plots']>[number] }
  /** A validated figure, or the reasons it was not drawn (never a guessed drawing). */
  | { readonly type: 'figure'; readonly figure: FigureCheck }
  | { readonly type: 'source'; readonly source: AnswerSection['source']; readonly label: string }
  | { readonly type: 'notice'; readonly text: string }
  | { readonly type: 'transcript'; readonly lines: readonly { readonly kind: RecognizedBlock['kind']; readonly text: string; readonly uncertain: boolean }[] };

export interface ComposedResponse {
  readonly v: 1;
  /** Upload idempotency key (equals the activation ledger key). */
  readonly requestKey: string;
  /** New document title. Never contains notebook names or handwriting. */
  readonly title: string;
  readonly style: ResponseStyle;
  readonly blocks: readonly ComposedBlock[];
  readonly warnings: readonly string[];
  readonly provenance: {
    readonly recognizer: string;
    /** 'mock' when recognition came from synthetic fixtures, never from real handwriting. */
    readonly recognition: 'mock' | 'real';
    readonly llm: string | null;
    readonly verified: boolean;
  };
}

export interface ComposeOptions {
  readonly requestKey: string;
  readonly recognizer: { readonly name: string; readonly mock: boolean };
  readonly llmName: string | null;
  readonly now: Date;
  readonly style?: ResponseStyle;
  /**
   * D4 (owner decision OD-I8-2): the ANSWER command was read below its threshold and was released by
   * the owner's confirmation at the PC. The document says so, with the reading's confidence exactly as
   * recognized: it is never presented as a confident reading.
   */
  readonly ownerConfirmed?: { readonly confidence: number };
}

/** D4: warning code of a response released by the owner's confirmation at the PC. */
export const OWNER_CONFIRMED_WARNING = 'answer-command-confirmed-by-owner';
/** D4: the visible notice of such a response (the confidence is shown unchanged). */
export function ownerConfirmedNotice(confidence: number): string {
  return `The ANSWER command was read with low confidence (${String(confidence)}) and was processed only because you confirmed it on the PC. Check that the question shown matches what you wrote.`;
}
const confirmedWarnings = (o: Pick<ComposeOptions, 'ownerConfirmed'>) => (o.ownerConfirmed === undefined ? [] : [OWNER_CONFIRMED_WARNING]);

export const INTERIM_NOTICE = 'Interim response document. Your original page is unchanged; native inline answers are a planned future feature.';
export const SOURCE_LABELS: Readonly<Record<AnswerSection['source'], string>> = {
  'engine': 'Verified by the calculation engine',
  'course-material': 'From your course material',
  'general-knowledge': 'General knowledge (AI-generated, not verified)',
};

const isHint = (s: AnswerSection) => /^Hint\b/.test(s.heading);
/** Heading prefix of standard (deterministic) study hints; labelled as such, not as AI output. */
export const STANDARD_HINT_HEADING = 'Hint (standard)';
export const STANDARD_HINT_LABEL = 'Standard study hint (the same for every question of this kind)';
/** Sections a hint-only or work-checking response may ever show (defence in depth; see ai/study.ts). */
const isGuidance = (s: AnswerSection, mode: AnswerDocument['request']['mode']) => s.source !== 'engine'
  && (mode === 'check-my-work' ? /^(Hint|Check|Clarification needed|Not supported)\b/ : /^(Hint|Clarification needed|Not supported)\b/).test(s.heading);
/** Modes in which the full solution is never part of the response. */
const GUIDED_MODES: ReadonlySet<string> = new Set(['hint', 'check-my-work', 'tutor']);
const isAnswer = (s: AnswerSection) => /^(Answer|Result)\b/.test(s.heading) || s.source === 'engine';

export function chooseStyle(doc: AnswerDocument): ResponseStyle {
  const { mode, detail, hintsFirst } = doc.request;
  if (mode === 'tutor' || mode === 'hint' || mode === 'check-my-work') return 'tutoring';
  if (hintsFirst && doc.sections.some(isHint) && mode === 'adaptive') return 'tutoring';
  if (mode === 'instant' || detail === 'concise') return 'concise';
  if (mode === 'full-explanation' || mode === 'exam-preparation' || detail === 'detailed') return 'detailed';
  const chars = doc.sections.reduce((n, s) => n + s.text.length, 0);
  return doc.sections.length <= 2 && chars <= 600 ? 'concise' : 'detailed';
}

function pad(n: number): string { return String(n).padStart(2, '0'); }
export function responseTitle(pageIndex: number, now: Date): string {
  // P1e (Agent 6 S6-I08b): seconds are included; the delivery title adds a response-id suffix.
  return `AI response · p${pageIndex + 1} · ${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())} ${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;
}

function sectionBlocks(s: AnswerSection, ctx: EvidenceContext): ComposedBlock[] {
  // P1d (G): the label states what the section's evidence actually is (evidence.ts).
  const label = sectionEvidence(s, ctx).label;
  const out: ComposedBlock[] = [{ type: 'heading', text: s.heading }, { type: 'source', source: s.source, label }];
  for (const p of s.text.split(/\n{2,}/)) if (p.trim().length > 0) out.push({ type: 'paragraph', text: p.trim() });
  for (const l of s.latex ?? []) out.push({ type: 'latex', latex: l });
  for (const f of figuresFromSection(s)) out.push({ type: 'figure', figure: f });
  return out;
}

function selectSections(doc: AnswerDocument, style: ResponseStyle): { sections: AnswerSection[]; withheld: number } {
  const all = [...doc.sections];
  // Hint-only and work-checking never show a solution section, whatever else is set.
  if (doc.request.mode === 'hint' || doc.request.mode === 'check-my-work') {
    const sections = all.filter((s) => isGuidance(s, doc.request.mode));
    return { sections, withheld: all.length - sections.length };
  }
  if (style === 'concise') {
    const picked = all.filter(isAnswer);
    const sections = picked.length > 0 ? picked : all.slice(0, 1);
    return { sections, withheld: all.length - sections.length };
  }
  if (style === 'tutoring' && doc.request.hintsFirst) {
    const hints = all.filter(isHint);
    if (hints.length > 0) return { sections: hints, withheld: all.length - hints.length };
  }
  return { sections: all, withheld: 0 };
}

export function composeResponse(doc: AnswerDocument, options: ComposeOptions): ComposedResponse {
  const style = options.style ?? chooseStyle(doc);
  const blocks: ComposedBlock[] = [{ type: 'notice', text: INTERIM_NOTICE }];
  if (options.recognizer.mock) {
    blocks.push({ type: 'notice', text: 'Recognition source: synthetic test fixture (MOCK). This is not real handwriting recognition.' });
  }
  if (options.ownerConfirmed !== undefined) blocks.push({ type: 'notice', text: ownerConfirmedNotice(options.ownerConfirmed.confidence) });
  blocks.push({ type: 'heading', text: 'Your question (as recognized)' });
  blocks.push({
    type: 'transcript',
    lines: doc.request.question.map((b) => ({ kind: b.kind, text: b.content, uncertain: b.confidence < 0.6 })),
  });

  const { sections, withheld } = selectSections(doc, style);
  const evidence = evidenceContext(doc);
  for (const s of sections) blocks.push(...sectionBlocks(s, evidence));
  if (evidence.failedCheck) {
    blocks.push({ type: 'notice', text: 'A check of the calculated result did not pass. The result is shown for reference only and is not confirmed.' });
  }
  // The study policy (ai/study.ts) removes withheld sections before composition, so guided modes
  // always say that the solution is held back.
  if (withheld > 0 || GUIDED_MODES.has(doc.request.mode)) {
    blocks.push({
      type: 'notice',
      text: doc.request.mode === 'check-my-work'
        ? 'Work-checking mode: the full solution is held back. Ask for the full solution and write ANSWER again to see it.'
        : style === 'tutoring'
        ? 'Hints first: the full solution is held back. Ask for the full solution and write ANSWER again to see it.'
        : 'Short answer shown. Ask for a detailed explanation and write ANSWER again for more.',
    });
  }
  if (!doc.verified && sections.some((s) => sectionEvidence(s, evidence).kind === 'general-knowledge')) {
    blocks.push({ type: 'notice', text: 'This answer was generated by a local AI model and has not been checked by a calculation engine.' });
  }
  // P1f (S6-E07b/c, defense in depth): no generated line, heading or quoted transcript line reads as
  // an activation command in the response document.
  const safe = defuseBlocks(blocks);
  return Object.freeze({
    v: 1,
    requestKey: options.requestKey,
    title: responseTitle(doc.request.pageIndex, options.now),
    style,
    blocks: safe.blocks,
    warnings: [...doc.warnings, ...confirmedWarnings(options), ...(safe.changed ? [COMMAND_WARNING] : [])],
    provenance: { recognizer: options.recognizer.name, recognition: options.recognizer.mock ? 'mock' : 'real', llm: options.llmName, verified: evidence.verified },
  });
}

/** A notice-only response when the question could not be read (no model is called). */
export function composeUnreadable(doc: Pick<AnswerDocument, 'request'>, options: ComposeOptions, reason: 'empty' | 'uncertain'): ComposedResponse {
  const text = reason === 'empty'
    ? 'No question was found above ANSWER. Write your question directly above the ANSWER line and write ANSWER again.'
    : 'Parts of the question could not be read reliably, so no answer was generated. Please rewrite it more clearly and write ANSWER again.';
  return composeClarification(doc, options, 'Could not read the question', text, [`question-${reason}`]);
}

/**
 * The single short clarification response (approved): no model is called and nothing is guessed.
 * `text` comes from fixed sentences (context/analysis.ts clarificationText).
 */
export function composeClarification(doc: Pick<AnswerDocument, 'request'>, options: ComposeOptions, heading: string, text: string, warnings: readonly string[]): ComposedResponse {
  return composeResponse({ request: doc.request, sections: [{ heading, text: `${text} Then write ANSWER again.`.replace('again. Then write ANSWER again.', 'again.'), source: 'general-knowledge' }], verified: false, warnings: [...warnings] },
    { ...options, llmName: null, style: 'detailed' });
}

// ---------------------------------------------------------------------------------------------
// Practice papers and answer keys: always two separate documents.

export interface PaperQuestion { readonly prompt: string; readonly topic: string; readonly difficulty: number }

/** P1f: every kind of document the bridge generates (titles start with one of these). */
export const GENERATED_KINDS: readonly string[] = ['AI response', 'Practice paper', 'Answer key', 'Study guide', 'Flashcards', 'Learning report', 'Annotated copy'];
export function stampTitle(kind: string, pageIndex: number, now: Date): string {
  return responseTitle(pageIndex, now).replace(/^AI response/, kind);
}
/** P1f (S6-E07b/c): every generated document, not only answers, is neutralized before storage. */
export const COMMAND_WARNING = 'A generated line that read as an activation command was shown as plain text.';
export function finishDocument(kind: string, blocks: readonly ComposedBlock[], options: ComposeOptions & { readonly pageIndex: number }, style: ResponseStyle = 'detailed', warnings: readonly string[] = []): ComposedResponse {
  // D4: the owner-confirmation notice follows the interim notice.
  const all = options.ownerConfirmed === undefined ? blocks : [...blocks.slice(0, 1), { type: 'notice' as const, text: ownerConfirmedNotice(options.ownerConfirmed.confidence) }, ...blocks.slice(1)];
  const safe = defuseBlocks(all);
  return Object.freeze({
    v: 1, requestKey: options.requestKey, title: stampTitle(kind, options.pageIndex, options.now), style, blocks: safe.blocks,
    warnings: [...warnings, ...confirmedWarnings(options), ...(safe.changed ? [COMMAND_WARNING] : [])],
    provenance: { recognizer: options.recognizer.name, recognition: options.recognizer.mock ? 'mock' : 'real', llm: options.llmName, verified: false },
  }) as ComposedResponse;
}

/** A practice paper: prompts only. It cannot carry answers: its input type has none. */
export function composePracticePaper(title: string, questions: readonly PaperQuestion[], options: ComposeOptions & { readonly pageIndex: number }): ComposedResponse {
  const blocks: ComposedBlock[] = [
    { type: 'notice', text: INTERIM_NOTICE },
    { type: 'notice', text: 'Practice paper. The answers are not in this document: the answer key is a separate document, available on request when no exam lock is active.' },
    { type: 'heading', text: title.slice(0, 120) || 'Practice paper' },
  ];
  questions.forEach((q, i) => {
    blocks.push({ type: 'heading', text: `Question ${i + 1}` });
    blocks.push({ type: 'paragraph', text: `Topic: ${q.topic.slice(0, 80)} · Difficulty ${Math.max(1, Math.min(5, Math.round(q.difficulty)))} of 5` });
    for (const p of q.prompt.split(/\n{2,}/)) if (p.trim().length > 0) blocks.push({ type: 'paragraph', text: p.trim() });
  });
  return finishDocument('Practice paper', blocks, options);
}

/** The answer key of a practice paper. Compose only after ai/study.ts authorizeAnswerKey allowed it. */
export function composeAnswerKey(title: string, questions: readonly { readonly answer: string; readonly explanation: string; readonly topic: string }[], options: ComposeOptions & { readonly pageIndex: number }): ComposedResponse {
  const blocks: ComposedBlock[] = [
    { type: 'notice', text: INTERIM_NOTICE },
    { type: 'notice', text: 'Answer key for a practice paper. Answers are AI-generated by the study service and are not engine-verified unless stated.' },
    { type: 'heading', text: `Answer key — ${title.slice(0, 100) || 'Practice paper'}` },
  ];
  questions.forEach((q, i) => {
    blocks.push({ type: 'heading', text: `Question ${i + 1}` });
    blocks.push({ type: 'paragraph', text: `Answer: ${q.answer}` });
    for (const p of q.explanation.split(/\n{2,}/)) if (p.trim().length > 0) blocks.push({ type: 'paragraph', text: p.trim() });
  });
  return finishDocument('Answer key', blocks, options);
}

/** Plain-text preview (tests and the PC console). */
export function renderPlainText(r: ComposedResponse): string {
  const lines: string[] = [r.title, ''];
  for (const b of r.blocks) {
    switch (b.type) {
      case 'heading': lines.push('', `## ${b.text}`); break;
      case 'paragraph': lines.push(b.text); break;
      case 'latex': lines.push(`  $${b.latex}$`); break;
      case 'plot': lines.push(`  [plot: ${b.plot.title}]`); break;
      case 'figure':
        if (b.figure.ok) { lines.push(`  [figure: ${b.figure.figure.title}]`); for (const l of describeFigure(b.figure.figure)) lines.push(`    ${l}`); for (const n of b.figure.notes) lines.push(`    (${n})`); }
        else lines.push(`  [figure not drawn: ${b.figure.title}: ${b.figure.problems.join('; ')}]`);
        break;
      case 'source': lines.push(`  (${b.label})`); break;
      case 'notice': lines.push(`> ${b.text}`); break;
      case 'transcript': for (const l of b.lines) lines.push(`  | ${l.text}${l.uncertain ? '  (uncertain)' : ''}`); break;
    }
  }
  return lines.join('\n');
}
