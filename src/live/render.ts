// Live bridge: turns a reply into a PDF with Agent 2's renderer, after its command-safety pass,
// so a printed reply can never carry a line that reads as ANSWER, LOCK AI or UNLOCK AI.
import { renderResponsePdf } from '../output/compose/pdf/render.ts';
import { defuseBlocks, defuseCommandText } from '../output/compose/commandSafety.ts';
import type { ComposedBlock, ComposedResponse } from '../output/compose/compose.ts';
import type { AnswerBlock, FoundCommand } from './reader.ts';
import { graphFigure, specFigure } from './graph.ts';

const pad = (n: number) => String(n).padStart(2, '0');

/** The document name's first words, by command and mode. */
export function replyLabel(cmd: Pick<FoundCommand, 'kind' | 'mode'>, keyDoc = false): string {
  if (keyDoc) return 'AI exam key';
  switch (cmd.kind) {
    case 'SEARCH': return 'AI search';
    case 'SUMMARIZE': return 'AI summary';
    case 'STUDY_GUIDE': return 'AI study guide';
    case 'FLASHCARDS': return 'AI flashcards';
    case 'PRACTICE_EXAM': return 'AI practice exam';
    case 'PRACTICE': return 'AI practice';
    case 'ANSWER_KEY': return 'AI exam key';
    default: break;
  }
  switch (cmd.mode) {
    case 'hint': return 'AI hint';
    case 'check': return 'AI check';
    case 'explain': return 'AI explanation';
    case 'tutor': return 'AI tutor';
    default: return 'AI reply';
  }
}

function cleanTopic(title: string): string {
  return defuseCommandText(title.replace(/\b(answer|lock|unlock)\b/gi, '').replace(/\s+/g, ' ').trim()).text.slice(0, 50);
}

/** Document title on the tablet, e.g. "AI reply - p3 - Solving a linear equation - 14.05". */
export function replyTitle(cmd: Pick<FoundCommand, 'kind' | 'mode' | 'page' | 'title'>, now: Date, keyDoc = false): string {
  const topic = cleanTopic(cmd.title);
  return [replyLabel(cmd, keyDoc), `p${cmd.page}`, ...(topic ? [topic] : []), `${pad(now.getHours())}.${pad(now.getMinutes())}`].join(' - ');
}

export interface ReplyDocument {
  readonly title: string;
  /** The handwritten question or request as read, shown first so the student can check it. */
  readonly question: string;
  readonly questionLabel: string;
  readonly blocks: readonly AnswerBlock[];
}

export function renderDocument(doc: ReplyDocument, requestKey: string, modelName: string): Uint8Array {
  const blocks: ComposedBlock[] = [];
  if (doc.question.trim() !== '') {
    blocks.push({ type: 'heading', text: doc.questionLabel });
    blocks.push({ type: 'paragraph', text: doc.question });
  }
  for (const b of doc.blocks) {
    if (b.type === 'math') blocks.push({ type: 'latex', latex: b.text });
    else if (b.type === 'graph') blocks.push({ type: 'figure', figure: graphFigure(`Graph: ${b.text.split(/[;\n]/).filter((p) => !/^\s*x\s/i.test(p)).join(', ').trim()}`.slice(0, 120), b.text) });
    else if (b.type === 'figure') blocks.push({ type: 'figure', figure: specFigure(b.text) });
    else blocks.push({ type: b.type, text: b.text });
  }
  blocks.push({ type: 'notice', text: `Written by AI (${modelName}). Check important steps yourself.` });
  const response: ComposedResponse = {
    v: 1,
    requestKey,
    title: doc.title,
    style: 'detailed',
    blocks: defuseBlocks(blocks).blocks,
    warnings: [],
    provenance: { recognizer: modelName, recognition: 'real', llm: modelName, verified: false },
  };
  return renderResponsePdf(response);
}

export function renderReply(cmd: FoundCommand, requestKey: string, now: Date, modelName: string): Uint8Array {
  return renderDocument({
    title: replyTitle(cmd, now),
    question: cmd.question,
    questionLabel: cmd.kind === 'ANSWER' ? 'Your question (as read)' : 'Your request (as read)',
    blocks: cmd.blocks,
  }, requestKey, modelName);
}
