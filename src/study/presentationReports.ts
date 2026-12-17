// Study report presentation (Agent 4, batch 4 part K). Renderer-neutral documents only: no PDF
// renderer, layout engine or production UI. Presentation is kept apart from reasoning and
// authorization: these builders only format results that other modules decided, and every learner
// document goes through validateDocument.
//
// Agent 10 handoffs answered here:
//   A4-1 mode display names            MODE_DISPLAY_NAMES
//   A4-2 five mastery words + flag     masteryWord (Not started, Learning, Practising, Secure, Mastered; uncertain)
//   A4-3 flashcard self-test results   selfTestDocument
//   A4-4 key-leak check on titles, captions and headers   assertNoKeyLeak (presentation.ts), used by examDocuments
//   A4-5 deletion-scope counts         deletionScopeDocument
// House rules (Agent 10 design): at most three recommendations, each with a reason; every number has
// a denominator; no gamification (no points, streaks or badges); review items say "Check this yourself".

import type { MarkingGuide, PostExamRecommendation } from './advancedExams.ts';
import { invalid } from './errors.ts';
import type { FlashcardPlan } from './flashcardIntelligence.ts';
import type { TopicMastery } from './mastery.ts';
import type { TopicProfile } from './masteryProfile.ts';
import type { TutoringMode } from './modes.ts';
import type { NoteInsights } from './noteInsights.ts';
import { cite } from './notes.ts';
import type { Pathway } from './pathways.ts';
import type { Block, PresentationDocument } from './presentation.ts';
import { validateDocument } from './presentation.ts';

const doc = (d: Omit<PresentationDocument, 'interactive'>): PresentationDocument => validateDocument({ ...d, interactive: false });
const MAX_RECS = 3;

/** A4-1: learner-facing names for tutoring modes. */
export const MODE_DISPLAY_NAMES: Readonly<Record<TutoringMode, string>> = {
  adaptive: 'Adaptive help', instant: 'Quick answer', 'full-explanation': 'Full explanation', 'step-by-step': 'Step by step',
  tutor: 'Tutor', hint: 'Hints only', 'check-my-work': 'Check my work', 'exam-preparation': 'Exam preparation',
};

export type MasteryWord = 'Not started' | 'Learning' | 'Practising' | 'Secure' | 'Mastered';
export const MASTERY_WORDS: readonly MasteryWord[] = ['Not started', 'Learning', 'Practising', 'Secure', 'Mastered'];

/** A4-2: one of five words plus an uncertainty flag. Never a grade. */
export function masteryWord(m: TopicMastery): { readonly word: MasteryWord; readonly uncertain: boolean } {
  switch (m.status) {
    case 'not-yet-studied': return { word: 'Not started', uncertain: false };
    case 'insufficient-evidence': return { word: 'Learning', uncertain: true };
    case 'estimated': return { word: (m.estimate ?? 0) >= 0.6 ? 'Practising' : 'Learning', uncertain: m.signals.inconsistent || (m.uncertainty ?? 1) > 0.15 };
    case 'demonstrated': return { word: m.signals.transfer ? 'Mastered' : 'Secure', uncertain: false };
  }
}

const recBlocks = (title: string, recs: readonly { readonly text: string; readonly reason: string }[]): Block[] => recs.length === 0 ? [] : [
  { type: 'heading', text: title, level: 2 },
  { type: 'list', ordered: true, items: recs.slice(0, MAX_RECS).map((r) => `${r.text}. Why: ${r.reason}`), role: 'note' },
];

/** Mastery report: five words, an uncertainty flag and the evidence with denominators. */
export function masteryReportDocument(mastery: readonly TopicMastery[], id: string, options: { readonly titles?: Readonly<Record<string, string>>; readonly profiles?: readonly TopicProfile[] } = {}): PresentationDocument {
  const title = (t: string) => options.titles?.[t] ?? t;
  const rows = mastery.slice(0, 200).map((m) => {
    const w = masteryWord(m);
    return [title(m.topicId), w.word, w.uncertain ? 'Not sure yet' : '', `${m.signals.independentCorrect} of ${m.signals.attempts} answered correctly without hints`];
  });
  const blocks: Block[] = [{ type: 'heading', text: 'Mastery report', level: 1 },
    { type: 'table', caption: 'From your recorded work; these are estimates, not grades', columns: ['Topic', 'Level', 'Certainty', 'Evidence'], rows, role: 'finding' }];
  for (const p of (options.profiles ?? []).slice(0, 50)) {
    blocks.push({ type: 'heading', text: title(p.topicId), level: 3 },
      { type: 'table', columns: ['Skill', 'Evidence'], rows: p.dimensions.map((d) => [d.dimension, d.observations === 0 ? 'no evidence yet' : `${d.successes} of ${d.observations} (${d.status.replace(/-/g, ' ')})`]), role: 'finding' });
  }
  const recs = mastery.filter((m) => m.status !== 'demonstrated' || m.action !== 'maintain').slice(0, MAX_RECS).map((m) => ({ text: `${title(m.topicId)}: ${m.action.replace(/-/g, ' ')}`, reason: m.reasons[0] ?? '' }));
  blocks.push(...recBlocks('Next steps', recs));
  return doc({ id, kind: 'mastery-report', audience: 'learner', title: 'Mastery report', blocks, notices: ['Levels: Not started, Learning, Practising, Secure, Mastered. "Not sure yet" means there is too little or mixed evidence.'] });
}

export function pathwayDocument(p: Pathway, id: string, titles: Readonly<Record<string, string>> = {}): PresentationDocument {
  const t = (x: string) => titles[x] ?? x;
  const blocks: Block[] = [{ type: 'heading', text: 'Learning pathway', level: 1 },
    { type: 'list', ordered: true, items: p.steps.map((s) => `${s.topicIds.map(t).join(', ')} (${s.kind.replace(/-/g, ' ')}, difficulty ${s.difficulty[0]} to ${s.difficulty[1]} of 5): ${s.reasons[0] ?? ''}${s.warnings.length > 0 ? ` Note: ${s.warnings[0]}` : ''}`), role: 'note' }];
  if (p.alreadySecure.length > 0) blocks.push({ type: 'heading', text: 'Left out because already secure', level: 2 }, { type: 'list', ordered: false, items: p.alreadySecure.map((a) => `${t(a.topicId)}: ${a.reason}`), role: 'finding' });
  if (p.skipped.length > 0) blocks.push({ type: 'paragraph', text: `You skipped ${p.skipped.length} of ${p.base.length} steps; you can restore them at any time.`, role: 'note' });
  return doc({ id, kind: 'learning-pathway', audience: 'learner', title: 'Learning pathway', blocks, notices: ['A suggestion you can change: skip, restore or reorder steps.'] });
}

export function misconceptionReportDocument(profiles: readonly TopicProfile[], id: string, describe: (misconceptionId: string) => string | undefined = () => undefined): PresentationDocument {
  const rows = profiles.flatMap((p) => p.misconceptions.map((m) => [describe(m.id) ?? m.id, p.topicId, m.state.replace(/-/g, ' '), `seen in ${m.occurrences} of ${p.attempts} attempts`, `${m.correctSince} correct without hints since`]));
  const blocks: Block[] = [{ type: 'heading', text: 'Misconceptions', level: 1 }];
  if (rows.length === 0) blocks.push({ type: 'paragraph', text: 'No recurring misconceptions recorded.', role: 'note' });
  else blocks.push({ type: 'table', columns: ['Misconception', 'Topic', 'State', 'Seen', 'Since'], rows, role: 'finding' });
  return doc({ id, kind: 'misconception-report', audience: 'learner', title: 'Misconceptions', blocks, notices: ['Corrected means two correct answers without hints after it last appeared.'] });
}

/** Marking guide as an answer-key document, paired with its paper. */
export function markingGuideDocument(g: MarkingGuide, paperDocumentId: string): PresentationDocument {
  const blocks: Block[] = [];
  for (const e of g.entries) {
    blocks.push({ type: 'heading', text: `Question ${e.number} (${e.maxMarks} marks)${e.reviewRequired ? ': check this yourself' : ''}`, level: 2 },
      { type: 'table', columns: ['Mark point', 'Marks'], rows: e.markPoints.map((m) => [m.point, `${m.marks} of ${e.maxMarks}`]), role: 'note' });
    if (e.accept.length > 0) blocks.push({ type: 'list', ordered: false, items: e.accept.map((a) => `Accept: ${a}`), role: 'note' });
    blocks.push({ type: 'list', ordered: false, items: e.doNotAccept.map((a) => `Do not accept: ${a}`), role: 'note' });
    if (e.partialCredit.length > 0) blocks.push({ type: 'list', ordered: false, items: e.partialCredit, role: 'note' });
  }
  return doc({ id: `${g.examId}-guide`, kind: 'marking-guide', audience: 'answer-key', title: g.title, blocks, notices: [g.notice], pairedWith: paperDocumentId });
}

export function examFeedbackDocument(recs: readonly PostExamRecommendation[], scored: { readonly secured: number; readonly total: number; readonly pendingReview: number }, id: string): PresentationDocument {
  const blocks: Block[] = [{ type: 'heading', text: 'After the practice exam', level: 1 },
    { type: 'paragraph', text: `${scored.secured} of ${scored.total} marks secured${scored.pendingReview > 0 ? `; ${scored.pendingReview} answer(s) still need checking (check this yourself)` : ''}.`, role: 'finding' },
    ...recBlocks('What to revise next', recs.map((r) => ({ text: `${r.topicId}: ${r.action.replace(/-/g, ' ')} (${r.evidence[0] ?? ''})`, reason: r.reasoning })))];
  return doc({ id, kind: 'exam-feedback', audience: 'learner', title: 'Practice exam feedback', blocks, notices: [] });
}

export function flashcardPlanDocument(plan: FlashcardPlan, dailyLimit: number, id: string): PresentationDocument {
  const blocks: Block[] = [{ type: 'heading', text: "Today's flashcards", level: 1 },
    { type: 'paragraph', text: `${plan.today.length} of ${dailyLimit} daily cards planned; ${plan.deferred} waiting for another day.`, role: 'finding' },
    ...recBlocks('Suggestions', plan.recommendations.map((r) => ({ text: `${r.action.replace(/-/g, ' ')} (${r.evidence[0] ?? ''})`, reason: r.reasoning })))];
  return doc({ id, kind: 'flashcard-plan', audience: 'learner', title: "Today's flashcards", blocks, notices: [] });
}

export interface SelfTestTopicResult { readonly topicId: string; readonly correct: number; readonly total: number }

/** A4-3: flashcard self-test results, every number with its denominator. */
export function selfTestDocument(results: readonly SelfTestTopicResult[], id: string, titles: Readonly<Record<string, string>> = {}): PresentationDocument {
  for (const r of results) if (!Number.isInteger(r.correct) || !Number.isInteger(r.total) || r.correct < 0 || r.total < 1 || r.correct > r.total) throw invalid('self-test result');
  const correct = results.reduce((a, r) => a + r.correct, 0);
  const total = results.reduce((a, r) => a + r.total, 0);
  const blocks: Block[] = [{ type: 'heading', text: 'Self-test results', level: 1 },
    { type: 'paragraph', text: `${correct} of ${total} cards recalled correctly.`, role: 'finding' },
    { type: 'table', columns: ['Topic', 'Recalled'], rows: results.map((r) => [titles[r.topicId] ?? r.topicId, `${r.correct} of ${r.total}`]), role: 'finding' }];
  const weakest = [...results].sort((a, b) => a.correct / a.total - b.correct / b.total || a.topicId.localeCompare(b.topicId)).filter((r) => r.correct / r.total < 0.7).slice(0, MAX_RECS);
  blocks.push(...recBlocks('Review next', weakest.map((r) => ({ text: titles[r.topicId] ?? r.topicId, reason: `${r.correct} of ${r.total} recalled; those cards come back sooner.` }))));
  return doc({ id, kind: 'self-test-results', audience: 'learner', title: 'Self-test results', blocks, notices: [] });
}

export interface DeletionScopeCounts { readonly learningEvents: number; readonly sessions: number; readonly flashcards: number; readonly profilePoints: number; readonly goals: number; readonly courses: number }

/** A4-5: what a deletion will remove, as counts, before the learner confirms. */
export function deletionScopeDocument(scopeLabel: string, counts: DeletionScopeCounts, id: string): PresentationDocument {
  const entries = Object.entries(counts) as [keyof DeletionScopeCounts, number][];
  for (const [, n] of entries) if (!Number.isInteger(n) || n < 0) throw invalid('deletion counts');
  const label: Record<keyof DeletionScopeCounts, string> = { learningEvents: 'Recorded answers', sessions: 'Tutoring sessions', flashcards: 'Flashcards', profilePoints: 'Progress history points', goals: 'Goals and priorities', courses: 'Your own courses' };
  const total = entries.reduce((a, [, n]) => a + n, 0);
  const blocks: Block[] = [{ type: 'heading', text: `Delete study data: ${scopeLabel}`, level: 1 },
    { type: 'table', columns: ['What', 'Records'], rows: entries.map(([k, n]) => [label[k], String(n)]), role: 'finding' },
    { type: 'paragraph', text: `${total} record(s) in total will be deleted. Your notes themselves are not touched.`, role: 'note' }];
  return doc({ id, kind: 'deletion-scope', audience: 'learner', title: 'Delete study data', blocks, notices: ['Deleted study data cannot be restored.'] });
}

export function noteInsightsDocument(r: NoteInsights, id: string): PresentationDocument {
  const blocks: Block[] = [{ type: 'heading', text: 'Notes check', level: 1 }];
  const groups = [...new Set(r.insights.map((i) => i.kind))];
  for (const k of groups) {
    const list = r.insights.filter((i) => i.kind === k);
    blocks.push({ type: 'heading', text: `${k.replace(/-/g, ' ')} (${list.length})`, level: 2 },
      { type: 'list', ordered: false, items: list.map((i) => `${i.found === null ? '' : `In your notes: "${i.found.quote}"${i.refs[0] === undefined ? '' : ` [${cite(i.refs[0])}]`}. `}Suggestion: ${i.suggestion.text}`), role: i0(list) });
  }
  return doc({ id, kind: 'note-insights', audience: 'learner', title: 'Notes check', blocks, notices: [r.notice] });
}
const i0 = (list: readonly { readonly found: unknown }[]) => (list.every((x) => x.found === null) ? 'note' : 'finding') as 'note' | 'finding';
