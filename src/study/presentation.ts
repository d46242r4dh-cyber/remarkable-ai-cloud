// Presentation data (Agent 4, batch 3 part I).
//
// Structured, renderer-neutral documents for Agent 2 (composition) and Agent 10 (output/PDF).
// This is NOT a renderer: no PDF, no layout engine, no fonts. It assumes no interactive
// controls (the tablet page is ink-on-paper): answer space is described as blank lines or a box
// to write in, never as inputs or buttons.
//
// Roles follow Agent 5's proposed section roles (answer | hint | step | explanation | check |
// finding | note | source). Two invariants are enforced by `validateDocument` and by every
// builder:
//   1. A learner document never contains answer-key material (key entries, correct options,
//      model answers or marking criteria). Keys are separate documents, paired by id.
//   2. When the solution authorization is not 'full', a learner document contains no block with
//      the role 'answer' or 'step', and the authorization is stated in the document.

import type { SolutionAuthorization } from './authorization.ts';
import { assignsAnswer } from './authorization.ts';
import type { CoverageReport, CurriculumRecommendation } from './curriculumTools.ts';
import { invalid } from './errors.ts';
import type { AnswerKeySheet, ExamPaper } from './exams.ts';
import { labelsKeyText } from './exams.ts';
import type { Card } from './flashcards.ts';
import type { SectionRole } from './guard.ts';
import { numbersIn, roleOf } from './guard.ts';
import type { TopicMastery } from './mastery.ts';
import type { NoteReview } from './noteIntelligence.ts';
import { cite } from './notes.ts';
import type { SchedulePlan } from './planner.ts';
import type { PracticeSet } from './practiceSets.ts';
import type { Dashboard } from './progress.ts';
import type { StudyGuide } from './studyGuide.ts';
import type { TutorResponse } from './tutor.ts';

/** Agent 5's proposed roles (SHARED-CONTRACT-PROPOSAL item 8). */
export type PresentationRole = 'answer' | 'hint' | 'step' | 'explanation' | 'check' | 'finding' | 'note' | 'source';
export const PRESENTATION_ROLES: readonly PresentationRole[] = ['answer', 'hint', 'step', 'explanation', 'check', 'finding', 'note', 'source'];

export type DocumentKind =
  | 'tutoring' | 'progress-report' | 'study-plan' | 'flashcard-sheet' | 'practice-exam' | 'answer-key'
  | 'study-guide' | 'gap-report' | 'coverage-report' | 'recommendations'
  // batch 4 part K
  | 'mastery-report' | 'learning-pathway' | 'misconception-report' | 'marking-guide' | 'flashcard-plan' | 'self-test-results'
  | 'deletion-scope' | 'note-insights' | 'exam-feedback'
  // batch 5 part L
  | 'learning-profile' | 'weekly-plan' | 'practice-session' | 'subject-skills' | 'notebook-review';

export type Block =
  | { readonly type: 'heading'; readonly text: string; readonly level: 1 | 2 | 3 }
  | { readonly type: 'paragraph'; readonly text: string; readonly role: PresentationRole; readonly latex?: string }
  | { readonly type: 'list'; readonly items: readonly string[]; readonly ordered: boolean; readonly role: PresentationRole }
  | { readonly type: 'table'; readonly columns: readonly string[]; readonly rows: readonly (readonly string[])[]; readonly caption?: string; readonly role: PresentationRole }
  | { readonly type: 'card'; readonly front: string; readonly back?: string; readonly citation?: string }
  | { readonly type: 'question'; readonly number: number; readonly prompt: string; readonly choices?: readonly string[]; readonly marks: number; readonly answerSpace: 'none' | 'lines' | 'box' | 'labels'; readonly lines?: number; readonly figure?: { readonly description: string; readonly labels?: readonly string[] } }
  | { readonly type: 'key-entry'; readonly number: number; readonly answer: string; readonly explanation: string; readonly criteria: readonly string[] };

export interface PresentationDocument {
  readonly id: string;
  readonly kind: DocumentKind;
  /** 'learner' documents never contain key material; 'answer-key' documents are delivered separately. */
  readonly audience: 'learner' | 'answer-key';
  readonly title: string;
  readonly blocks: readonly Block[];
  readonly notices: readonly string[];
  readonly authorization?: Pick<SolutionAuthorization, 'level' | 'reason'>;
  /** For an answer key: the id of the paper it belongs to (and vice versa). */
  readonly pairedWith?: string;
  /** Always false: nothing here assumes buttons, inputs or other interactive controls. */
  readonly interactive: false;
}

const MAX_BLOCKS = 2_000;

/** Maps Agent 4's internal guard roles onto the proposed presentation roles. */
export function presentationRole(role: SectionRole | undefined): PresentationRole {
  switch (role) {
    case 'hint': return 'hint';
    case 'step': return 'step';
    case 'check': return 'check';
    case 'explanation': return 'explanation';
    default: return 'answer'; // a missing role is treated as answer-bearing (fail closed)
  }
}

/** Throws INVALID_INPUT when a document breaks the role or key-separation invariants. */
export function validateDocument(doc: PresentationDocument): PresentationDocument {
  if (typeof doc !== 'object' || doc === null || doc.interactive !== false) throw invalid('document');
  if (doc.blocks.length > MAX_BLOCKS) throw invalid('document (too many blocks)');
  for (const b of doc.blocks) {
    if ('role' in b && !PRESENTATION_ROLES.includes(b.role)) throw invalid('document (unknown role)');
    if (doc.audience === 'learner' && b.type === 'key-entry') throw invalid('document (answer key material in a learner document)');
    if (doc.audience === 'learner' && b.type === 'card' && doc.kind === 'practice-exam') throw invalid('document (card in an exam paper)');
    if (doc.audience === 'learner' && doc.authorization !== undefined && doc.authorization.level !== 'full' && 'role' in b && (b.role === 'answer' || b.role === 'step')) {
      throw invalid('document (solution content without full authorization)');
    }
  }
  if (doc.audience === 'answer-key' && doc.pairedWith === undefined) throw invalid('document (answer key without its paper)');
  return doc;
}

const doc = (d: Omit<PresentationDocument, 'interactive'>): PresentationDocument => validateDocument({ ...d, interactive: false });

export function tutoringDocument(r: TutorResponse, id: string): PresentationDocument {
  const blocks: Block[] = [];
  for (const s of r.sections) {
    const role = presentationRole(roleOf(s));
    blocks.push({ type: 'heading', text: s.heading, level: 2 });
    blocks.push({ type: 'paragraph', text: s.text, role, ...(s.latex === undefined ? {} : { latex: s.latex }) });
  }
  const notices = [...r.warnings];
  if (r.authorization.level !== 'full') notices.push('Hints only: the full solution is not shown.');
  return doc({ id, kind: 'tutoring', audience: 'learner', title: 'Study help', blocks, notices, authorization: { level: r.authorization.level, reason: r.authorization.reason } });
}

export function progressDocument(d: Dashboard, id: string): PresentationDocument {
  const blocks: Block[] = [{ type: 'heading', text: 'Your progress', level: 1 }];
  if (!d.memoryEnabled) blocks.push({ type: 'paragraph', text: 'Learning memory is off, so no history is shown.', role: 'note' });
  if (d.topicMastery.length > 0) {
    blocks.push({ type: 'table', caption: 'Estimates from your recorded work (not grades)', columns: ['Topic', 'Estimate', 'Evidence'], rows: d.topicMastery.map((t) => [t.title, `${Math.round(t.mastery * 100)}%`, t.evidence]), role: 'finding' });
  }
  if (d.needsAttention.length > 0) blocks.push({ type: 'list', ordered: false, items: d.needsAttention.map((n) => `${n.title}: ${n.reason}`), role: 'finding' });
  if (d.recommendedNext.length > 0) blocks.push({ type: 'list', ordered: true, items: d.recommendedNext.map((n) => `${n.title} (${n.activity})`), role: 'note' });
  return doc({ id, kind: 'progress-report', audience: 'learner', title: 'Progress report', blocks, notices: [] });
}

export function planDocument(p: SchedulePlan, id: string): PresentationDocument {
  const blocks: Block[] = [{ type: 'heading', text: 'Study plan', level: 1 }];
  for (const d of p.days) {
    if (d.blocks.length === 0) continue;
    blocks.push({ type: 'heading', text: `${d.date} (${d.planned} of ${d.capacity} min)`, level: 2 });
    blocks.push({ type: 'table', columns: ['Done', 'Minutes', 'Activity', 'Why'], rows: d.blocks.map((b) => ['[ ]', String(b.minutes), `${b.title} (${b.activity})`, b.reason]), role: 'note' });
  }
  if (p.unscheduled.length > 0) blocks.push({ type: 'list', ordered: false, items: p.unscheduled.map((u) => `${u.topicId}: ${u.reason}`), role: 'finding' });
  return doc({ id, kind: 'study-plan', audience: 'learner', title: 'Study plan', blocks, notices: [p.notice, ...p.warnings] });
}

/** Flashcard sheet. With `showBacks: false` the backs are omitted (fold-and-test sheets print them separately). */
export function flashcardSheet(cards: readonly Card[], id: string, options: { readonly showBacks?: boolean } = {}): PresentationDocument {
  const show = options.showBacks !== false;
  const blocks: Block[] = [{ type: 'heading', text: 'Flashcards', level: 1 }, ...cards.filter((c) => !c.suspended).slice(0, MAX_BLOCKS - 1).map((c): Block => ({
    type: 'card', front: c.front, ...(show ? { back: c.back } : {}), ...(c.refs[0] === undefined ? {} : { citation: cite(c.refs[0]) }),
  }))];
  return doc({ id, kind: 'flashcard-sheet', audience: 'learner', title: 'Flashcards', blocks, notices: show ? [] : ['Answers are on a separate sheet.'] });
}

/** A practice exam paper (learner) and its answer key (separate document), paired by id. */
export function examDocuments(paper: ExamPaper, key: AnswerKeySheet, options: { readonly lines?: number } = {}): { readonly paper: PresentationDocument; readonly key: PresentationDocument } {
  if (key.examId !== paper.id) throw invalid('answer key does not belong to this paper');
  const lines = Math.max(1, Math.min(options.lines ?? 4, 30));
  const paperDoc = doc({
    id: `${paper.id}-paper`, kind: 'practice-exam', audience: 'learner', title: paper.title, pairedWith: `${paper.id}-key`,
    blocks: [{ type: 'heading', text: paper.title, level: 1 }, { type: 'paragraph', text: paper.instructions, role: 'note' }, ...paper.questions.map((q): Block => ({
      type: 'question', number: q.number, prompt: q.prompt, ...(q.choices === undefined ? {} : { choices: q.choices }), marks: q.marks,
      answerSpace: q.type === 'diagram-labelling' ? 'labels' : q.choices !== undefined || q.type === 'true-false' ? 'none' : q.type === 'calculation' ? 'box' : 'lines', ...(q.choices === undefined && q.type !== 'true-false' && q.type !== 'diagram-labelling' ? { lines: q.type === 'extended-response' ? lines * 2 : lines } : {}),
      ...(q.figure === undefined ? {} : { figure: q.figure }),
    }))],
    notices: paper.timeLimitMinutes === undefined ? [] : [`Suggested time: ${paper.timeLimitMinutes} minutes (advisory; nothing is timed or locked).`],
  });
  const keyDoc = doc({
    id: `${paper.id}-key`, kind: 'answer-key', audience: 'answer-key', title: `${paper.title}: answer key`, pairedWith: `${paper.id}-paper`,
    blocks: key.entries.map((e): Block => ({ type: 'key-entry', number: e.number, answer: keyText(e.key, paper.questions.find((q) => q.number === e.number)?.choices), explanation: e.explanation, criteria: e.markingCriteria })),
    notices: ['Keep this separate from the paper until the attempt is finished.'],
  });
  assertNoKeyLeak(paperDoc, key);
  return { paper: paperDoc, key: keyDoc };
}

const words = (x: string) => x.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Every learner-visible string of a document with where it is (title, headings, captions, cells, notices...). */
export function documentStrings(d: PresentationDocument): { readonly where: string; readonly text: string }[] {
  // Batch 5 H: metadata (id, paired id) is learner-visible too (file names, document properties).
  const out: { where: string; text: string }[] = [
    { where: 'title', text: d.title }, { where: 'metadata id', text: d.id }, ...(d.pairedWith === undefined ? [] : [{ where: 'metadata pairedWith', text: d.pairedWith }]),
    ...d.notices.map((n, i) => ({ where: `notice ${i}`, text: n })),
  ];
  d.blocks.forEach((b, i) => {
    const w = `block ${i} (${b.type})`;
    switch (b.type) {
      case 'heading': out.push({ where: `${w} heading`, text: b.text }); break;
      case 'paragraph': out.push({ where: w, text: b.text }, ...(b.latex === undefined ? [] : [{ where: `${w} latex`, text: b.latex }])); break;
      case 'list': b.items.forEach((t) => out.push({ where: w, text: t })); break;
      case 'table': out.push(...(b.caption === undefined ? [] : [{ where: `${w} caption`, text: b.caption }]), ...b.columns.map((c) => ({ where: `${w} column header`, text: c })), ...b.rows.flat().map((c) => ({ where: `${w} cell`, text: c }))); break;
      case 'card': out.push({ where: `${w} front`, text: b.front }, ...(b.back === undefined ? [] : [{ where: `${w} back`, text: b.back }]), ...(b.citation === undefined ? [] : [{ where: `${w} citation`, text: b.citation }])); break;
      case 'question': out.push({ where: `${w} prompt`, text: b.prompt }, ...(b.choices ?? []).map((c) => ({ where: `${w} choice`, text: c })), ...(b.figure === undefined ? [] : [{ where: `${w} figure caption`, text: b.figure.description }, ...(b.figure.labels ?? []).map((l) => ({ where: `${w} figure label`, text: l }))])); break;
      case 'key-entry': out.push({ where: w, text: `${b.answer} ${b.explanation} ${b.criteria.join(' ')}` }); break;
    }
  });
  return out;
}

/**
 * Agent 10 A4-4: no answer-key text in ANY learner-visible string of a paper: title, headings, table
 * captions and column headers, figure captions, notices, prompts and choices. Throws (fails closed).
 */
export function assertNoKeyLeak(paperDoc: PresentationDocument, key: AnswerKeySheet): void {
  const secrets = key.entries.flatMap((e) => [e.explanation, ...(e.key.kind === 'text' ? e.key.accepted : []), ...(e.key.kind === 'rubric' ? [e.key.modelAnswer] : []), ...(e.key.kind === 'labels' ? Object.values(e.key.labels).flat() : [])])
    .map(words).filter((x) => x.length >= 4);
  const numeric = key.entries.flatMap((e) => (e.key.kind === 'numeric' ? [{ value: e.key.value, ...(e.key.unit === undefined ? {} : { unit: e.key.unit }) }] : []));
  for (const { where, text } of documentStrings(paperDoc)) {
    const t = ` ${words(text)} `;
    const hit = secrets.find((sct) => t.includes(` ${sct} `));
    if (hit !== undefined) throw invalid(`document (answer key text in ${where})`);
    // Batch 4 L: numeric answers in strings other than the question itself (headings, notices,
    // captions, cells, paragraphs). Prompts and choices legitimately carry given numbers.
    // Metadata ids are generated hashes (digits are not answers); they get the text check above only.
    if (/ (prompt|choice)$/.test(where) || where.startsWith('metadata') || numeric.length === 0) continue;
    if (numericLeak(text, numeric)) throw invalid(`document (numeric answer in ${where})`);
  }
}

const NUMERIC_CONTEXT = /\b(answers?|solutions?|results?|key|correct)\b/i;
/** Numbers that describe the paper, not an answer: times, marks, counts, numbering. */
const STRUCTURAL_NUMBER = /\b\d+\s*(?:minutes?|mins?|marks?|questions?|pages?|lines?)\b|\b(?:section|question|part|step|page|q)\s*\d+(?:\s*of\s*\d+)?\b|\(\d+\)/gi;

/**
 * A numeric answer in an answer-like position: assigned to a variable, "the answer", "it" or a
 * question number ("Q1 is 2"), written next to its unit ("2 A"), or in a string that mentions an
 * answer, solution, result or key. Structural numbers ("Section 2", "(4 marks)") are not flagged.
 * Not complete semantic leak detection: a value described only in words is not found here.
 */
function numericLeak(text: string, numeric: readonly { readonly value: number; readonly unit?: string }[]): boolean {
  const near = (v: number, n: number) => Math.abs(v - n) <= Math.max(1e-9, Math.abs(v) * 1e-9);
  const values = numeric.map((k) => k.value);
  if (assignsAnswer(text, values)) return true;
  if (/\bq(?:uestion)?\s*\d+\s*(?:is|=|:|equals)/i.test(text) && numbersIn(text.replace(/\bq(?:uestion)?\s*\d+/gi, ' ')).some((n) => values.some((v) => near(v, n)))) return true;
  const ns = numbersIn(text.replace(STRUCTURAL_NUMBER, ' '));
  if (!ns.some((n) => values.some((v) => near(v, n)))) return false;
  if (NUMERIC_CONTEXT.test(text)) return true;
  return numeric.some((k) => k.unit !== undefined && k.unit.length > 0 && new RegExp(`(?:^|[^\\d.])${String(k.value).replace('.', '\\.')}\\s*${k.unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'u').test(text));
}

export function practiceSetDocuments(set: PracticeSet): { readonly paper: PresentationDocument; readonly key: PresentationDocument } {
  const out = examDocuments(set.paper, set.key);
  const review = set.items.filter((i) => i.grading === 'human-review').map((i) => i.number);
  return review.length === 0 ? out : { ...out, paper: { ...out.paper, notices: [...out.paper.notices, `Questions ${review.join(', ')} are checked by a person, not marked automatically.`] } };
}

function keyText(k: AnswerKeySheet['entries'][number]['key'], choices?: readonly string[]): string {
  switch (k.kind) {
    case 'choice': return `${String.fromCharCode(65 + k.correctIndex)}${choices?.[k.correctIndex] === undefined ? '' : ` (${choices[k.correctIndex]})`}`;
    case 'boolean': return k.value ? 'True' : 'False';
    case 'numeric': return `${k.value}${k.unit === undefined ? '' : ` ${k.unit}`}`;
    case 'text': return k.accepted.join(' / ');
    case 'rubric': return k.modelAnswer;
    case 'labels': return labelsKeyText(k.labels, true);
  }
}

export function guideDocument(g: StudyGuide, id: string): PresentationDocument {
  const blocks: Block[] = [{ type: 'heading', text: g.title, level: 1 }];
  for (const s of g.sections) {
    blocks.push({ type: 'heading', text: s.title, level: 2 });
    if (s.items.length === 0) { if (s.emptyNote !== undefined) blocks.push({ type: 'paragraph', text: s.emptyNote, role: 'note' }); continue; }
    blocks.push({ type: 'list', ordered: false, items: s.items.map((i) => `${i.term === undefined ? '' : `${i.term}: `}${i.text}${i.refs[0] === undefined ? '' : ` [${cite(i.refs[0])}]`}`), role: s.kind === 'worked-examples' ? 'explanation' : 'note' });
  }
  return doc({ id, kind: 'study-guide', audience: 'learner', title: g.title, blocks, notices: [...g.legend, ...g.warnings] });
}

export function gapDocument(r: NoteReview, id: string): PresentationDocument {
  const blocks: Block[] = [{ type: 'heading', text: 'What to check in your notes', level: 1 }];
  const section = (title: string, items: readonly string[]) => { if (items.length > 0) blocks.push({ type: 'heading', text: title, level: 2 }, { type: 'list', ordered: false, items, role: 'finding' }); };
  section('Possible contradictions', r.contradictions.map((c) => c.message));
  section('Unfinished notes', r.incomplete.map((i) => `${i.reason.replace(/-/g, ' ')}: ${i.text} [${cite(i.ref)}]`));
  section('Hard to read', r.uncertain.map((u) => `${u.text} [${cite(u.ref)}]`));
  section('Gaps', r.gaps.map((g) => g.text));
  section('References to other sections', r.crossReferences.map((c) => `${c.text}${c.resolved ? ` → ${c.toHeading ?? 'found'}` : ' (not found in these notes)'}`));
  return doc({ id, kind: 'gap-report', audience: 'learner', title: 'Notes review', blocks, notices: [r.notice] });
}

export function coverageDocument(c: CoverageReport, id: string): PresentationDocument {
  const blocks: Block[] = [{ type: 'heading', text: 'Curriculum coverage', level: 1 },
    { type: 'table', columns: ['Course', 'Alignment', 'Covered', 'Secure'], rows: c.courses.map((x) => [x.title, x.alignment, `${x.percentCovered}%`, `${x.percentSecure}%`]), role: 'finding' },
    { type: 'table', columns: ['Topic', 'Status', 'Note refs', 'Cards'], rows: c.topics.map((t) => [t.title, t.status, String(t.noteRefs), String(t.cards)]), role: 'finding' }];
  return doc({ id, kind: 'coverage-report', audience: 'learner', title: 'Curriculum coverage', blocks, notices: ['Alignment labels describe where a course came from; none is an official curriculum unless you verified it yourself.'] });
}

export function recommendationsDocument(items: readonly (TopicMastery | CurriculumRecommendation)[], id: string): PresentationDocument {
  const rows = items.slice(0, 200).map((m) => 'status' in m ? [m.topicId, m.status, m.action, m.reasons[0] ?? ''] : [m.title, '', m.action, m.reason]);
  return doc({ id, kind: 'recommendations', audience: 'learner', title: 'What to do next', blocks: [{ type: 'heading', text: 'What to do next', level: 1 }, { type: 'table', columns: ['Topic', 'Evidence', 'Suggested', 'Why'], rows, role: 'note' }], notices: ['Suggestions are based on your recorded work and can be wrong; you decide what to study.'] });
}
