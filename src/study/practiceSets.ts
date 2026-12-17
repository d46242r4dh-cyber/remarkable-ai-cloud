// Targeted practice sets (Agent 4, batch 3 part G).
//
// Each set is a student paper plus a SEPARATE answer key (the paper never contains keys,
// explanations or marking criteria), with a purpose and reason for every question.
// Kinds: topic-focused, mixed, difficulty progression, prerequisite review,
// misconception-focused, correction (after mistakes), follow-up (after a graded set),
// cumulative review, and exam-style comparison (two parallel half-sets on the same topics).
//
// Grading is split: answers a key can check with certainty (choice, true/false, numeric,
// exact short answers) are graded deterministically; written answers that need judgement
// are queued for human review and NEVER marked certainly wrong. Numeric checking can be
// delegated to Agent 3's calculation checker through `gradeExam`'s `checker` option.
// Recently attempted questions are not repeated (fingerprints only, from learning memory).

import type { Curriculum } from './curriculum.ts';
import { DAY_MS, parseInstant } from './clock.ts';
import { invalid, tooMany } from './errors.ts';
import type { AnswerKeySheet, BankQuestion, CalculationChecker, ExamPaper, ExamResult, QuestionBank, QuestionType } from './exams.ts';
import { gradeExam, presentQuestions } from './exams.ts';
import { LIMITS } from './limits.ts';
import type { LearningEvent, MistakeKind } from './memory.ts';
import { questionKey } from './memory.ts';
import { cleanLabel, isId, seededRandom, shuffled } from './text.ts';

export type PracticeSetKind =
  | 'topic-focused' | 'mixed' | 'progression' | 'prerequisite-review' | 'misconception'
  | 'correction' | 'follow-up' | 'cumulative' | 'exam-comparison';

export type GradingMode = 'deterministic' | 'checker-or-deterministic' | 'human-review';

export interface PracticeSetItem {
  readonly number: number;
  readonly questionId: string;
  readonly topicId: string;
  readonly difficulty: number;
  readonly purpose: string;
  readonly reason: string;
  readonly grading: GradingMode;
  /** For exam-comparison sets: which parallel half ('A' or 'B'). */
  readonly half?: 'A' | 'B';
}

export interface PracticeSet {
  readonly kind: PracticeSetKind;
  readonly paper: ExamPaper;
  /** Kept apart from the paper; give it to the learner only after they answer. */
  readonly key: AnswerKeySheet;
  readonly items: readonly PracticeSetItem[];
  readonly warnings: readonly string[];
}

export interface PracticeSetRequest {
  readonly kind: PracticeSetKind;
  readonly count: number;
  readonly seed: string;
  /** Current UTC day (from the injected clock). */
  readonly today: number;
  readonly topics?: readonly string[];
  /** Learning events (empty when memory is off). */
  readonly events?: readonly LearningEvent[];
  readonly curriculum?: Curriculum;
  /** For follow-up sets: the previous result. */
  readonly previous?: ExamResult;
  /** Days within which an attempted question is not repeated (default 7). */
  readonly avoidRepeatDays?: number;
  /** Question ids to exclude in addition (for example the previous set's questions). */
  readonly exclude?: readonly string[];
}

export const PRACTICE_SET_LIMITS = { count: 30, topics: 20 } as const;
const KINDS: readonly PracticeSetKind[] = ['topic-focused', 'mixed', 'progression', 'prerequisite-review', 'misconception', 'correction', 'follow-up', 'cumulative', 'exam-comparison'];
const HUMAN: readonly QuestionType[] = ['extended-response', 'concept-explanation'];

export function gradingModeOf(q: BankQuestion): GradingMode {
  if (HUMAN.includes(q.type) || q.key.kind === 'rubric') return 'human-review';
  if (q.key.kind === 'numeric') return 'checker-or-deterministic';
  return 'deterministic';
}

const dayOf = (iso: string) => Math.floor(parseInstant(iso, 'event.at') / DAY_MS);

function recentMistakes(events: readonly LearningEvent[]): Map<string, { count: number; kinds: Map<MistakeKind, number>; lastIncorrect: boolean }> {
  const out = new Map<string, { count: number; kinds: Map<MistakeKind, number>; lastIncorrect: boolean }>();
  for (const e of events) {
    const r = out.get(e.topicId) ?? { count: 0, kinds: new Map(), lastIncorrect: false };
    r.lastIncorrect = e.outcome === 'incorrect';
    if (e.outcome === 'incorrect') {
      r.count++;
      if (e.mistake !== undefined) r.kinds.set(e.mistake, (r.kinds.get(e.mistake) ?? 0) + 1);
    }
    out.set(e.topicId, r);
  }
  return out;
}

interface Slot { readonly q: BankQuestion; readonly purpose: string; readonly reason: string; readonly half?: 'A' | 'B' }

/** Builds a targeted practice set with a separate key. Deterministic for a given seed and history. */
export function buildPracticeSet(bank: QuestionBank, req: PracticeSetRequest): PracticeSet {
  if (typeof req !== 'object' || req === null || !KINDS.includes(req.kind)) throw invalid('kind');
  if (!Number.isSafeInteger(req.count) || req.count < 1) throw invalid('count');
  if (req.count > PRACTICE_SET_LIMITS.count) throw tooMany('count', PRACTICE_SET_LIMITS.count);
  if (typeof req.seed !== 'string' || req.seed.length === 0 || req.seed.length > 128) throw invalid('seed');
  if (!Number.isSafeInteger(req.today) || req.today < 0) throw invalid('today');
  const topicsIn = req.topics ?? [];
  if (!Array.isArray(topicsIn) || topicsIn.some((t) => !isId(t))) throw invalid('topics');
  if (topicsIn.length > PRACTICE_SET_LIMITS.topics) throw tooMany('topics', PRACTICE_SET_LIMITS.topics);
  const events = [...(req.events ?? [])].sort((a, b) => dayOf(a.at) - dayOf(b.at) || a.at.localeCompare(b.at));
  if (events.length > LIMITS.memoryEventsPerScope) throw tooMany('events', LIMITS.memoryEventsPerScope);
  const cur = req.curriculum;
  const random = seededRandom(`practice-set:${req.kind}:${req.seed}`);
  const warnings: string[] = [];
  const title = (t: string) => cur?.topic(t)?.topic.title ?? t;

  const avoid = Math.max(0, Math.min(60, req.avoidRepeatDays ?? 7));
  const recent = new Set(events.filter((e) => e.questionKey !== undefined && req.today - dayOf(e.at) < avoid).map((e) => e.questionKey!));
  const excluded = new Set(req.exclude ?? []);
  const used = new Set<string>();
  let skippedRecent = 0;
  const available = (q: BankQuestion) => !used.has(q.id) && !excluded.has(q.id);
  const fresh = (list: readonly BankQuestion[]) => {
    const ok = list.filter((q) => !recent.has(questionKey(q.id)) && !recent.has(questionKey(q.prompt)));
    skippedRecent += list.length - ok.length;
    return ok;
  };
  const poolFor = (topicId: string) => shuffled(fresh(bank.questions.filter((q) => q.topicId === topicId && available(q))), random);
  const slots: Slot[] = [];
  const take = (q: BankQuestion | undefined, purpose: string, reason: string, half?: 'A' | 'B'): boolean => {
    if (q === undefined || slots.length >= req.count) return false;
    used.add(q.id);
    slots.push({ q, purpose, reason, ...(half === undefined ? {} : { half }) });
    return true;
  };
  const mistakes = recentMistakes(events);
  const practised = [...new Set(events.map((e) => e.topicId))].sort();
  const topics = topicsIn.length > 0 ? [...topicsIn] : practised;
  const fillRoundRobin = (ts: readonly string[], purpose: string, reason: (t: string) => string, order?: (a: BankQuestion, b: BankQuestion) => number) => {
    const pools = new Map(ts.map((t) => [t, order === undefined ? poolFor(t) : poolFor(t).sort(order)]));
    let progress = true;
    while (slots.length < req.count && progress) {
      progress = false;
      for (const t of ts) {
        const q = pools.get(t)!.find(available);
        if (q !== undefined && take(q, purpose, reason(t))) progress = true;
      }
    }
  };

  switch (req.kind) {
    case 'topic-focused': {
      if (topics.length === 0) throw invalid('topics (required for a topic-focused set)');
      fillRoundRobin(topics, 'topic-focused', (t) => `Focused practice on ${title(t)}.`, (a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id));
      break;
    }
    case 'progression': {
      if (topics.length === 0) throw invalid('topics (required for a progression set)');
      // Easiest first, then step up; the item list is ordered by difficulty across topics.
      fillRoundRobin(topics, 'difficulty-progression', (t) => `Builds up difficulty step by step on ${title(t)}.`);
      slots.sort((a, b) => a.q.difficulty - b.q.difficulty || a.q.id.localeCompare(b.q.id));
      break;
    }
    case 'mixed':
    case 'cumulative': {
      const ts = req.kind === 'cumulative' ? (practised.length > 0 ? practised : topics) : (topics.length > 0 ? topics : [...new Set(bank.questions.map((q) => q.topicId))].sort());
      if (req.kind === 'cumulative' && practised.length === 0) warnings.push('No learning history is available (memory may be off), so cumulative review uses the topics you listed.');
      fillRoundRobin(shuffled(ts, random), req.kind, () => req.kind === 'mixed' ? 'Mixed practice: telling problem types apart is part of the skill.' : 'Cumulative review of topics you have studied so far.');
      // Interleave: no two consecutive questions on the same topic where avoidable.
      for (let i = 1; i < slots.length; i++) {
        if (slots[i]!.q.topicId !== slots[i - 1]!.q.topicId) continue;
        const j = slots.findIndex((s, k) => k > i && s.q.topicId !== slots[i - 1]!.q.topicId);
        if (j > i) { const tmp = slots[i]!; slots[i] = slots[j]!; slots[j] = tmp; }
      }
      break;
    }
    case 'prerequisite-review': {
      if (cur === undefined) throw invalid('curriculum (required for prerequisite review)');
      if (topics.length === 0) throw invalid('topics (required for prerequisite review)');
      const prereqs = [...new Set(topics.flatMap((t) => cur.allPrerequisites(t)))];
      if (prereqs.length === 0) warnings.push('These topics have no prerequisites in the curriculum.');
      fillRoundRobin(prereqs, 'prerequisite-review', (p) => `${title(p)} supports ${topics.filter((t) => cur.allPrerequisites(t).includes(p)).map(title).join(', ')}.`, (a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id));
      break;
    }
    case 'misconception':
    case 'correction': {
      const weak = [...mistakes].filter(([t, r]) => (topicsIn.length === 0 || topicsIn.includes(t)) && (req.kind === 'correction' ? r.count >= 1 : [...r.kinds.values()].some((n) => n >= 2)))
        .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0])).map(([t]) => t);
      if (weak.length === 0) warnings.push(req.kind === 'misconception' ? 'No repeated mistake pattern was found (memory may be off); nothing misconception-specific to practise.' : 'No recent mistakes were found (memory may be off).');
      const conceptual = (q: BankQuestion) => (q.type === 'concept-explanation' || q.type === 'true-false' || q.type === 'multiple-choice' ? 0 : 1);
      fillRoundRobin(weak, req.kind === 'misconception' ? 'misconception-focused' : 'correction', (t) => {
        const known = cur?.topic(t)?.topic.misconceptions?.[0];
        const kinds = [...(mistakes.get(t)?.kinds.keys() ?? [])].join(', ');
        return req.kind === 'misconception'
          ? `Targets a recurring ${kinds || 'conceptual'} mistake on ${title(t)}${known === undefined ? '' : ` (a common one: ${known.toLowerCase()})`}.`
          : `A fresh question on ${title(t)}, where a recent answer went wrong; check each step against your notes.`;
      }, req.kind === 'misconception' ? (a, b) => conceptual(a) - conceptual(b) || a.difficulty - b.difficulty || a.id.localeCompare(b.id) : (a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id));
      break;
    }
    case 'follow-up': {
      const prev = req.previous;
      if (prev === undefined) throw invalid('previous (required for a follow-up set)');
      for (const id of prev.results.map((r) => r.questionId)) excluded.add(id);
      // Only CERTAIN errors drive follow-up; answers awaiting review are not treated as wrong.
      const wrong = [...new Set(prev.results.filter((r) => r.certain && (r.status === 'incorrect' || r.status === 'partially-correct')).map((r) => r.topicId))].sort();
      const pending = prev.results.filter((r) => !r.certain).length;
      if (pending > 0) warnings.push(`${pending} answer(s) from the previous set still need review; they are not counted as mistakes here.`);
      if (wrong.length === 0) warnings.push('No certain mistakes in the previous set; the follow-up is a short mixed check instead.');
      const ts = wrong.length > 0 ? wrong : [...new Set(prev.results.map((r) => r.topicId))].sort();
      fillRoundRobin(ts, 'follow-up', (t) => wrong.includes(t) ? `Follow-up on ${title(t)} after a mistake in the previous set.` : `A quick check on ${title(t)}.`);
      break;
    }
    case 'exam-comparison': {
      if (topics.length === 0) throw invalid('topics (required for an exam-comparison set)');
      // Two parallel halves: for each topic, two questions of similar difficulty, one per half.
      for (const t of topics) {
        const pool = poolFor(t).sort((a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id));
        for (let i = 0; i + 1 < pool.length && slots.length + 1 < req.count; i += 2) {
          take(pool[i], 'exam-comparison', `Half A on ${title(t)}; compare with the matching half-B question.`, 'A');
          take(pool[i + 1], 'exam-comparison', `Half B on ${title(t)}, of similar difficulty to its half-A partner.`, 'B');
          if (slots.length >= req.count) break;
        }
      }
      slots.sort((a, b) => (a.half ?? 'A').localeCompare(b.half ?? 'A'));
      break;
    }
  }

  if (slots.length < req.count) warnings.push(`Only ${slots.length} suitable question(s) were available${skippedRecent > 0 ? ' without repeating recent work' : ''}.`);
  if (skippedRecent > 0) warnings.push('Recently attempted questions were skipped to avoid repetition.');
  const picked = slots.map((s) => s.q);
  const presented = presentQuestions(picked, `${req.kind}:${req.seed}`, random);
  const paper: ExamPaper = {
    id: presented.examId, title: cleanLabel(`Practice: ${req.kind.replace('-', ' ')}`, 'title'), questions: presented.questions,
    totalMarks: picked.reduce((n, q) => n + q.marks, 0),
    instructions: 'Answer each question. Written answers that need judgement are checked by a person, not marked automatically.',
  };
  const items = slots.map((s, i): PracticeSetItem => ({ number: i + 1, questionId: s.q.id, topicId: s.q.topicId, difficulty: s.q.difficulty, purpose: s.purpose, reason: s.reason, grading: gradingModeOf(s.q), ...(s.half === undefined ? {} : { half: s.half }) }));
  return { kind: req.kind, paper, key: { examId: paper.id, entries: presented.entries }, items, warnings: [...new Set(warnings)] };
}

export interface PracticeSetGrade {
  readonly result: ExamResult;
  /** Certain results only (deterministic or checker-confirmed). */
  readonly graded: readonly { readonly questionId: string; readonly status: string; readonly marks: number }[];
  /** Answers that need a person; provisional marks are hints, never final. */
  readonly forReview: readonly { readonly questionId: string; readonly reason: string; readonly provisionalMarks: number }[];
  /** Exam-comparison sets: secured marks per half. */
  readonly halves?: { readonly A: number; readonly B: number; readonly note: string };
}

/** Grades a practice set with its separate key; uncertain written answers go to human review. */
export async function gradePracticeSet(set: PracticeSet, responses: Readonly<Record<string, string>>, options: { readonly checker?: CalculationChecker; readonly curriculum?: Curriculum; readonly signal?: AbortSignal } = {}): Promise<PracticeSetGrade> {
  const result = await gradeExam(set.paper, set.key, responses, options);
  const humanIds = new Set(set.items.filter((i) => i.grading === 'human-review').map((i) => i.questionId));
  const graded = result.results.filter((r) => r.certain && !humanIds.has(r.questionId)).map((r) => ({ questionId: r.questionId, status: r.status, marks: r.marks }));
  const forReview = result.results.filter((r) => !r.certain || (humanIds.has(r.questionId) && r.status !== 'unanswered')).map((r) => ({ questionId: r.questionId, reason: r.reason, provisionalMarks: r.provisionalMarks }));
  if (set.kind !== 'exam-comparison') return { result, graded, forReview };
  const half = new Map(set.items.map((i) => [i.questionId, i.half]));
  const sum = (h: 'A' | 'B') => result.results.filter((r) => half.get(r.questionId) === h).reduce((n, r) => n + r.marks, 0);
  return { result, graded, forReview, halves: { A: sum('A'), B: sum('B'), note: 'Secured marks only; answers awaiting review are not included in either half.' } };
}
