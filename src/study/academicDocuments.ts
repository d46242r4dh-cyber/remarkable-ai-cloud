// Academic documents for batch 5 part L (Agent 4). Builders produce PresentationDocument blocks for
// Agent 2's renderer; nothing here lays out pages or renders PDF (no competing renderer).
//
// `documentAcceptance` is the acceptance check a document must pass before it is handed over:
//   - learner documents carry no answer-key material (and, when a key is given, no key text in any
//     string: headings, captions, cells, notices, figure labels, metadata);
//   - long documents: an estimate of pages against Agent 2's MAX_PAGES (40); over the limit the
//     document must carry a truncation notice, and over 4 pages a contents suggestion is reported;
//   - pagination requirements for Agent 2 (never split a table row, answer box or maths step; keep a
//     heading with at least two lines; repeat the question on a continuation page) are listed in
//     DOCUMENT_REQUIREMENTS.md and reported as `requirements` for the renderer to honour.

import type { PracticeSession } from './adaptivePractice.ts';
import type { AnswerKeySheet } from './exams.ts';
import { invalid } from './errors.ts';
import type { LearningProfile, ProfileNode } from './learningProfile.ts';
import type { NotebookReview } from './notebookReview.ts';
import type { WeeklySummary } from './planRecovery.ts';
import type { Block, PresentationDocument } from './presentation.ts';
import { assertNoKeyLeak, documentStrings, validateDocument } from './presentation.ts';
import type { SkillSummary } from './scienceLearning.ts';

const doc = (d: Omit<PresentationDocument, 'interactive'>): PresentationDocument => validateDocument({ ...d, interactive: false });
const STATUS_WORDS: Readonly<Record<ProfileNode['status'], string>> = {
  'no-evidence': 'No evidence yet', 'insufficient-evidence': 'Not enough evidence yet', 'needs-work': 'Needs work', developing: 'Developing', secure: 'Secure',
};
const MAX_ROWS = 400;

/** Learning profile: subject → unit → topic, with evidence counts; insufficient evidence is named as such. */
export function learningProfileDocument(p: LearningProfile, id: string): PresentationDocument {
  const blocks: Block[] = [{ type: 'heading', text: 'Learning profile', level: 1 }];
  for (const s of p.subjects) {
    blocks.push({ type: 'heading', text: s.title, level: 2 }, { type: 'paragraph', text: `${s.topicsAssessed} of ${s.topicsTotal} topics have enough evidence to judge.`, role: 'finding' });
    const rows: string[][] = [];
    const walk = (n: ProfileNode, unit: string) => {
      if (rows.length >= MAX_ROWS) return;
      if (n.level === 'topic') rows.push([unit, n.title, STATUS_WORDS[n.status], n.attempts === 0 ? 'none' : `${n.attempts} attempts${n.unconfirmed > 0 ? `, ${n.unconfirmed} not confirmed` : ''}`]);
      else n.children.forEach((c) => walk(c, n.level === 'unit' ? n.title : unit));
    };
    walk(s, '');
    if (rows.length > 0) blocks.push({ type: 'table', caption: 'From your recorded work; estimates, not grades', columns: ['Unit', 'Topic', 'Status', 'Evidence'], rows, role: 'finding' });
  }
  if (p.recommendations.length > 0) {
    blocks.push({ type: 'heading', text: 'Suggested next steps', level: 2 }, { type: 'list', ordered: true, items: p.recommendations.map((r) => `${r.topicId}: ${r.reasoning}`), role: 'note' });
  }
  return doc({ id, kind: 'learning-profile', audience: 'learner', title: 'Learning profile', blocks, notices: ['"Not enough evidence yet" is not the same as "needs work". Speed is never used as a measure of ability.', ...p.notices.slice(0, 3)] });
}

/** A week of the study plan. */
export function weeklyPlanDocument(w: WeeklySummary, id: string): PresentationDocument {
  const blocks: Block[] = [
    { type: 'heading', text: 'This week', level: 1 },
    { type: 'table', columns: ['Date', 'Planned (min)', 'Available (min)'], rows: w.days.map((d) => [d.date, String(d.planned), String(d.capacity)]), role: 'note' },
    { type: 'table', caption: 'Minutes by subject', columns: ['Subject', 'Minutes'], rows: Object.entries(w.bySubject).map(([k, v]) => [k, String(v)]), role: 'note' },
    { type: 'paragraph', text: `${w.totalMinutes} of ${w.availableMinutes} available minutes are planned.`, role: 'note' },
  ];
  return doc({ id, kind: 'weekly-plan', audience: 'learner', title: 'Weekly plan', blocks, notices: ['Advisory plan only: nothing is added to a calendar and no reminders are created.'] });
}

/** Today's practice session with the reason for each slot. */
export function practiceSessionDocument(s: PracticeSession, id: string): PresentationDocument {
  const blocks: Block[] = [{ type: 'heading', text: 'Practice session', level: 1 }];
  if (s.slots.length === 0) blocks.push({ type: 'paragraph', text: s.notices[0] ?? 'Nothing planned.', role: 'note' });
  else blocks.push({ type: 'list', ordered: true, items: s.slots.map((x) => `${x.topicIds.join(' and ')} (${x.purpose.replace(/-/g, ' ')}, difficulty ${x.difficulty[0]} to ${x.difficulty[1]} of 5): ${x.reason}`), role: 'note' });
  if (s.skipped.length > 0) blocks.push({ type: 'paragraph', text: `You skipped ${s.skipped.length}; you can restore them.`, role: 'note' });
  return doc({ id, kind: 'practice-session', audience: 'learner', title: 'Practice session', blocks, notices: ['A suggestion you can change: skip, restore, reorder or undo.'] });
}

/** Biology skills, one row each; answers awaiting review are counted, not scored. */
export function subjectSkillsDocument(summary: readonly SkillSummary[], id: string): PresentationDocument {
  const rows = summary.map((s) => [s.skill.replace(/-/g, ' '), s.status === 'no-evidence' ? 'no evidence yet' : s.finalMax === 0 ? 'awaiting review' : `${s.finalMarks} of ${s.finalMax}`, String(s.pendingReview)]);
  return doc({ id, kind: 'subject-skills', audience: 'learner', title: 'Skills', blocks: [{ type: 'heading', text: 'Skills', level: 1 }, { type: 'table', columns: ['Skill', 'Marked', 'Awaiting review'], rows, role: 'finding' }], notices: ['Skills are reported separately and never combined into one score.'] });
}

/** Notebook review: quotes from the notes and labelled suggestions, kept apart. */
export function notebookReviewDocument(r: NotebookReview, id: string): PresentationDocument {
  const rows = r.insights.slice(0, MAX_ROWS).map((i) => [i.kind.replace(/-/g, ' '), i.refs[0] === undefined ? '' : `page ${i.refs[0].pageIndex + 1}`, i.found?.quote ?? '', `Suggestion: ${i.suggestion.text}`]);
  return doc({ id, kind: 'notebook-review', audience: 'learner', title: 'Notebook review', blocks: [{ type: 'heading', text: 'Notebook review', level: 1 }, { type: 'table', columns: ['Kind', 'Where', 'From your notes', 'Suggestion'], rows, role: 'finding' }], notices: [r.notice] });
}

// ---------------------------------------------------------------- acceptance

export const DOCUMENT_ACCEPTANCE = { maxPages: 40, contentsAbovePages: 4, linesPerPage: 40 } as const;
export const PAGINATION_REQUIREMENTS: readonly string[] = [
  'Never split a table row, an answer box or a single maths step across pages.',
  'Keep a heading with at least two lines of what follows it.',
  'On a continuation page, repeat the question number and prompt (marked "continued").',
  `Above ${DOCUMENT_ACCEPTANCE.maxPages} pages, truncate with a visible notice saying what was left out.`,
  `Above ${DOCUMENT_ACCEPTANCE.contentsAbovePages} pages, offer a contents list.`,
  'Keep answer-key documents physically separate from papers; never in the same file.',
];

export interface DocumentAcceptance {
  readonly ok: boolean;
  readonly estimatedPages: number;
  readonly problems: readonly string[];
  readonly suggestions: readonly string[];
  readonly requirements: readonly string[];
}

/** Rough line count per block (for page estimates only; the renderer decides real layout). */
function lines(b: Block): number {
  switch (b.type) {
    case 'heading': return 2;
    case 'paragraph': return Math.ceil(b.text.length / 90) + 1;
    case 'list': return b.items.reduce((a, t) => a + Math.ceil(t.length / 90), 1);
    case 'table': return b.rows.length + 3;
    case 'card': return 4;
    case 'question': return 3 + (b.choices?.length ?? 0) + (b.answerSpace === 'lines' ? (b.lines ?? 4) : b.answerSpace === 'box' ? 6 : 1);
    case 'key-entry': return 3 + b.criteria.length;
  }
}

/**
 * Acceptance check before handing a document to the renderer. Fails (ok = false) on answer-key
 * material in a learner document, on key text anywhere in it (when `key` is given), and on an
 * over-long document without a truncation notice.
 */
export function documentAcceptance(d: PresentationDocument, options: { readonly key?: AnswerKeySheet } = {}): DocumentAcceptance {
  if (typeof d !== 'object' || d === null || !Array.isArray(d.blocks)) throw invalid('document');
  const problems: string[] = [];
  try { validateDocument(d); } catch (e) { problems.push(e instanceof Error ? e.message : 'invalid document'); }
  if (d.audience === 'learner' && options.key !== undefined) {
    try { assertNoKeyLeak(d, options.key); } catch (e) { problems.push(e instanceof Error ? e.message : 'answer key leak'); }
  }
  const estimatedPages = Math.max(1, Math.ceil(d.blocks.reduce((a, b) => a + lines(b), 2) / DOCUMENT_ACCEPTANCE.linesPerPage));
  const suggestions: string[] = [];
  if (estimatedPages > DOCUMENT_ACCEPTANCE.maxPages && !d.notices.some((n) => /truncat|left out|shortened/i.test(n))) {
    problems.push(`About ${estimatedPages} pages, above the ${DOCUMENT_ACCEPTANCE.maxPages}-page limit, without a truncation notice.`);
  }
  if (estimatedPages > DOCUMENT_ACCEPTANCE.contentsAbovePages) suggestions.push('Long document: offer a contents list.');
  if (documentStrings(d).some((s) => s.text.length > 5_000)) problems.push('A single string is longer than 5,000 characters; split it.');
  return { ok: problems.length === 0, estimatedPages, problems, suggestions, requirements: PAGINATION_REQUIREMENTS };
}
