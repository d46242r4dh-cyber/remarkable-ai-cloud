// Practice examinations (F05, Agent 4).
//
// The paper (what the learner sees) and the answer key (marking information) are separate
// objects; the paper never contains keys, explanations or marking criteria. Choice order is
// shuffled deterministically from the seed and the key is remapped.
//
// Grading is deterministic where reliable (choices, true/false, numeric within tolerance,
// exact short answers). Written answers that cannot be marked reliably are returned as
// 'review-required' with a provisional score. Calculation answers that are not plain numbers
// can be checked by an injected CalculationChecker (Agent 3's engines later; a mock now);
// this module never solves anything itself.

import type { PracticeExam, Subject } from '../contracts/index.ts';
import type { Assessment } from './assess.ts';
import { assessNumeric, assessShortAnswer } from './assess.ts';
import type { Curriculum } from './curriculum.ts';
import type { DifficultyLevel } from './difficulty.ts';
import { levelOfDifficulty } from './difficulty.ts';
import { checkSignal, invalid, tooMany } from './errors.ts';
import { LIMITS } from './limits.ts';
import { cleanLabel, fingerprint, normalizeForCompare, requireId, requireText, seededRandom, shuffled, tokens } from './text.ts';
import { markBiology } from './subjectIntelligence.ts';

export type QuestionType = 'multiple-choice' | 'short-answer' | 'true-false' | 'calculation' | 'extended-response' | 'concept-explanation' | 'diagram-labelling';
export const QUESTION_TYPES: readonly QuestionType[] = ['multiple-choice', 'short-answer', 'true-false', 'calculation', 'extended-response', 'concept-explanation', 'diagram-labelling'];

/**
 * A figure the question refers to (diagram-based questions). Only a description and the label ids
 * printed on it: never the answers. Rendering the figure is a presentation concern (Agent 2/10).
 */
export interface QuestionFigure { readonly description: string; readonly labels?: readonly string[] }

export interface RubricCriterion { readonly description: string; readonly marks: number; readonly keywords: readonly string[] }

export type AnswerKey =
  | { readonly kind: 'choice'; readonly correctIndex: number }
  | { readonly kind: 'boolean'; readonly value: boolean }
  | { readonly kind: 'numeric'; readonly value: number; readonly relTolerance?: number; readonly unit?: string }
  | { readonly kind: 'text'; readonly accepted: readonly string[] }
  | { readonly kind: 'rubric'; readonly criteria: readonly RubricCriterion[]; readonly modelAnswer: string }
  /** Diagram labels: label id → accepted terms (one mark per label). */
  | { readonly kind: 'labels'; readonly labels: Readonly<Record<string, readonly string[]>> };

/** Deterministic partial-credit rules (kept in the answer key only). */
export type PartialRule =
  | { readonly kind: 'numeric-tolerance'; readonly relTolerance: number; readonly fraction: number }
  | { readonly kind: 'accepted'; readonly answers: readonly string[]; readonly fraction: number };

export interface BankQuestion {
  readonly id: string;
  readonly type: QuestionType;
  readonly prompt: string;
  readonly topicId: string;
  readonly subject: Subject;
  readonly difficulty: number;
  readonly marks: number;
  readonly choices?: readonly string[];
  readonly key: AnswerKey;
  readonly explanation: string;
  /** A concept-transfer question (same idea, new context). */
  readonly transfer?: boolean;
  readonly source: 'synthetic' | 'notes' | 'course-material';
  readonly partial?: readonly PartialRule[];
  readonly figure?: QuestionFigure;
}

export interface PresentedQuestion {
  readonly number: number;
  readonly id: string;
  readonly type: QuestionType;
  readonly prompt: string;
  readonly choices?: readonly string[];
  readonly marks: number;
  readonly topicId: string;
  readonly difficulty: number;
  readonly figure?: QuestionFigure;
}

export interface ExamPaper {
  readonly id: string;
  readonly title: string;
  readonly questions: readonly PresentedQuestion[];
  readonly totalMarks: number;
  /** Advisory metadata only: nothing in the study area times, enforces or changes any lock. */
  readonly timeLimitMinutes?: number;
  readonly instructions: string;
}

export interface KeyEntry { readonly number: number; readonly questionId: string; readonly key: AnswerKey; readonly explanation: string; readonly markingCriteria: readonly string[]; readonly partial?: readonly PartialRule[] }
export interface AnswerKeySheet { readonly examId: string; readonly entries: readonly KeyEntry[] }

export interface QuestionBank {
  readonly questions: readonly BankQuestion[];
  get(id: string): BankQuestion | undefined;
}

const SUBJECTS: readonly Subject[] = ['mathematics', 'physics', 'biology', 'general'];
const KEY_FOR: { readonly [T in QuestionType]: AnswerKey['kind'] } = {
  'multiple-choice': 'choice', 'true-false': 'boolean', 'calculation': 'numeric', 'short-answer': 'text', 'extended-response': 'rubric', 'concept-explanation': 'rubric', 'diagram-labelling': 'labels',
};
const LABEL_ID = /^[A-Z0-9]{1,3}$/;

/** "A: nucleus; B: membrane" (or one label per line) → label id → answer. */
export function parseLabelResponse(response: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of response.slice(0, LIMITS.textChars).split(/[;\n]/)) {
    const m = /^\s*\(?([A-Za-z0-9]{1,3})\)?\s*[:=.)-]\s*(.+?)\s*$/.exec(part);
    if (m !== null && out[m[1]!.toUpperCase()] === undefined) out[m[1]!.toUpperCase()] = m[2]!;
  }
  return out;
}

/** Key text for a labels key: "A: nucleus; B: cell membrane". */
export function labelsKeyText(labels: Readonly<Record<string, readonly string[]>>, all = false): string {
  return Object.keys(labels).sort().map((l) => `${l}: ${all ? labels[l]!.join(' / ') : labels[l]![0]}`).join('; ');
}

export function validateQuestion(q: BankQuestion): BankQuestion {
  if (typeof q !== 'object' || q === null) throw invalid('question');
  if (!QUESTION_TYPES.includes(q.type)) throw invalid('question.type');
  if (!SUBJECTS.includes(q.subject)) throw invalid('question.subject');
  if (!Number.isSafeInteger(q.difficulty) || q.difficulty < 1 || q.difficulty > 5) throw invalid('question.difficulty');
  if (!Number.isSafeInteger(q.marks) || q.marks < 1 || q.marks > 20) throw invalid('question.marks');
  if (q.key?.kind !== KEY_FOR[q.type]) throw invalid('question.key');
  if (!['synthetic', 'notes', 'course-material'].includes(q.source)) throw invalid('question.source');
  const choices = q.choices === undefined ? undefined : q.choices.map((c) => requireText(c, 'question.choices', 300));
  const key = q.key;
  switch (key.kind) {
    case 'choice':
      if (choices === undefined || choices.length < 2 || choices.length > LIMITS.choices) throw invalid('question.choices');
      if (new Set(choices.map(normalizeForCompare)).size !== choices.length) throw invalid('question.choices (duplicate)');
      if (!Number.isSafeInteger(key.correctIndex) || key.correctIndex < 0 || key.correctIndex >= choices.length) throw invalid('question.key');
      break;
    case 'boolean':
      if (typeof key.value !== 'boolean') throw invalid('question.key');
      break;
    case 'numeric':
      if (typeof key.value !== 'number' || !Number.isFinite(key.value)) throw invalid('question.key');
      if (key.relTolerance !== undefined && (typeof key.relTolerance !== 'number' || key.relTolerance < 0 || key.relTolerance > 0.5)) throw invalid('question.key');
      break;
    case 'text':
      if (!Array.isArray(key.accepted) || key.accepted.length === 0 || key.accepted.length > 20) throw invalid('question.key');
      key.accepted.forEach((a) => requireText(a, 'question.key', 300));
      break;
    case 'rubric': {
      if (!Array.isArray(key.criteria) || key.criteria.length === 0) throw invalid('question.key');
      if (key.criteria.length > LIMITS.rubricCriteria) throw tooMany('question.key.criteria', LIMITS.rubricCriteria);
      const sum = key.criteria.reduce((a, c) => a + (Number.isSafeInteger(c.marks) && c.marks > 0 ? c.marks : Number.NaN), 0);
      if (sum !== q.marks) throw invalid('question.key (criteria marks must sum to question marks)');
      key.criteria.forEach((c) => { requireText(c.description, 'question.key', 300); if (!Array.isArray(c.keywords) || c.keywords.length > 20) throw invalid('question.key'); });
      requireText(key.modelAnswer, 'question.key', 2_000);
      break;
    }
    case 'labels': {
      const ids = typeof key.labels === 'object' && key.labels !== null ? Object.keys(key.labels) : [];
      if (ids.length === 0 || ids.length > 12 || !ids.every((l) => LABEL_ID.test(l))) throw invalid('question.key');
      for (const l of ids) { const acc = key.labels[l]; if (!Array.isArray(acc) || acc.length === 0 || acc.length > 10) throw invalid('question.key'); acc.forEach((a) => requireText(a, 'question.key', 100)); }
      if (ids.length !== q.marks) throw invalid('question.key (one mark per label)');
      const shown = q.figure?.labels ?? [];
      if (shown.length !== ids.length || !ids.every((l) => shown.includes(l))) throw invalid('question.figure (labels must match the key)');
      break;
    }
  }
  let figure: QuestionFigure | undefined;
  if (q.figure !== undefined) {
    if (typeof q.figure !== 'object' || q.figure === null) throw invalid('question.figure');
    const labels = q.figure.labels;
    if (labels !== undefined && (!Array.isArray(labels) || labels.length > 12 || !labels.every((l) => typeof l === 'string' && LABEL_ID.test(l)) || new Set(labels).size !== labels.length)) throw invalid('question.figure.labels');
    figure = { description: requireText(q.figure.description, 'question.figure.description', 300), ...(labels === undefined ? {} : { labels: [...labels] }) };
  } else if (q.type === 'diagram-labelling') throw invalid('question.figure');
  if (q.type !== 'multiple-choice' && choices !== undefined) throw invalid('question.choices');
  if (q.partial !== undefined) {
    if (!Array.isArray(q.partial) || q.partial.length > 5) throw invalid('question.partial');
    for (const r of q.partial) {
      if (typeof r !== 'object' || r === null || typeof r.fraction !== 'number' || !(r.fraction > 0 && r.fraction < 1)) throw invalid('question.partial');
      if (r.kind === 'numeric-tolerance') {
        if (key.kind !== 'numeric' || typeof r.relTolerance !== 'number' || !(r.relTolerance > (key.relTolerance ?? 0.01) && r.relTolerance <= 0.5)) throw invalid('question.partial');
      } else if (r.kind === 'accepted') {
        if (key.kind !== 'text' || !Array.isArray(r.answers) || r.answers.length === 0 || r.answers.length > 10) throw invalid('question.partial');
        r.answers.forEach((a) => requireText(a, 'question.partial', 300));
      } else throw invalid('question.partial');
    }
  }
  return {
    ...q,
    id: requireId(q.id, 'question.id'),
    prompt: requireText(q.prompt, 'question.prompt', 2_000),
    topicId: requireId(q.topicId, 'question.topicId'),
    explanation: requireText(q.explanation, 'question.explanation', 2_000),
    ...(choices === undefined ? {} : { choices }),
    ...(figure === undefined ? {} : { figure }),
  };
}

export function createQuestionBank(questions: readonly BankQuestion[]): QuestionBank {
  if (!Array.isArray(questions)) throw invalid('bank');
  if (questions.length > LIMITS.bankQuestions) throw tooMany('bank', LIMITS.bankQuestions);
  const list = questions.map(validateQuestion);
  const map = new Map<string, BankQuestion>();
  for (const q of list) { if (map.has(q.id)) throw invalid('question.id (duplicate)'); map.set(q.id, q); }
  return { questions: list, get: (id) => map.get(id) };
}

export interface ExamOptions {
  readonly title?: string;
  readonly topics?: readonly string[];
  readonly subject?: Subject;
  readonly level?: DifficultyLevel;
  readonly types?: readonly QuestionType[];
  readonly count: number;
  readonly seed: string;
  readonly timeLimitMinutes?: number;
  /** Questions to avoid (recently seen). */
  readonly exclude?: readonly string[];
}

export interface BuiltExam { readonly paper: ExamPaper; readonly key: AnswerKeySheet; readonly warnings: readonly string[] }

/** Builds a reproducible exam: same bank, options and seed → same paper and key. */
export function buildExam(bank: QuestionBank, options: ExamOptions): BuiltExam {
  if (!Number.isSafeInteger(options.count) || options.count < 1) throw invalid('count');
  if (options.count > LIMITS.examQuestions) throw tooMany('count', LIMITS.examQuestions);
  if (options.timeLimitMinutes !== undefined && (!Number.isSafeInteger(options.timeLimitMinutes) || options.timeLimitMinutes < 1 || options.timeLimitMinutes > 600)) throw invalid('timeLimitMinutes');
  const topics = options.topics === undefined ? undefined : options.topics.map((t) => requireId(t, 'topics'));
  if (topics !== undefined && topics.length > LIMITS.topicsPerRequest) throw tooMany('topics', LIMITS.topicsPerRequest);
  const title = options.title === undefined ? 'Practice exam' : cleanLabel(options.title, 'title');
  const warnings: string[] = [];
  const exclude = new Set(options.exclude ?? []);
  const random = seededRandom(`exam:${options.seed}`);
  let pool = bank.questions.filter((q) => (topics === undefined || topics.includes(q.topicId)) &&
    (options.subject === undefined || q.subject === options.subject) &&
    (options.level === undefined || levelOfDifficulty(q.difficulty) === options.level) &&
    (options.types === undefined || options.types.includes(q.type)));
  const fresh = pool.filter((q) => !exclude.has(q.id));
  if (fresh.length >= options.count) pool = fresh;
  else if (fresh.length < pool.length) warnings.push('Not enough unseen questions; some recently seen questions are included.');

  // Round-robin across topics so a multi-topic exam is balanced.
  const byTopic = new Map<string, BankQuestion[]>();
  for (const q of shuffled(pool, random)) byTopic.set(q.topicId, [...(byTopic.get(q.topicId) ?? []), q]);
  const order = [...byTopic.keys()].sort();
  const picked: BankQuestion[] = [];
  while (picked.length < options.count && order.some((t) => byTopic.get(t)!.length > 0)) {
    for (const t of order) {
      const next = byTopic.get(t)!.shift();
      if (next !== undefined && picked.length < options.count) picked.push(next);
    }
  }
  if (picked.length < options.count) warnings.push(`Only ${picked.length} matching questions were available; the exam is shorter than requested.`);
  picked.sort((a, b) => a.difficulty - b.difficulty || (a.id < b.id ? -1 : 1));

  const { examId, questions, entries } = presentQuestions(picked, options.seed, random);
  return {
    paper: {
      id: examId, title, questions, totalMarks: questions.reduce((a, q) => a + q.marks, 0),
      ...(options.timeLimitMinutes === undefined ? {} : { timeLimitMinutes: options.timeLimitMinutes }),
      instructions: examInstructions(options.timeLimitMinutes),
    },
    key: { examId, entries },
    warnings,
  };
}

/** Student-facing instructions. A time limit is advisory metadata; nothing enforces it. */
export function examInstructions(timeLimitMinutes?: number): string {
  return 'Answer every question. Show your working for calculations. This is practice material; it does not change any AI lock or exam-lock setting.' +
    (timeLimitMinutes === undefined ? '' : ` Suggested time: ${timeLimitMinutes} minutes. The time is a guide only; nothing in this app times or enforces it.`);
}

/** Presents picked questions (choice order shuffled, key remapped). Paper and key stay separate. */
export function presentQuestions(picked: readonly BankQuestion[], seed: string, random: () => number, firstNumber = 1): { readonly examId: string; readonly questions: PresentedQuestion[]; readonly entries: KeyEntry[] } {
  const examId = `exam-${fingerprint(`${seed}\u0000${picked.map((q) => q.id).join(',')}`)}`;
  const questions: PresentedQuestion[] = [];
  const entries: KeyEntry[] = [];
  picked.forEach((q, i) => {
    let choices = q.choices;
    let key = q.key;
    if (q.choices !== undefined && key.kind === 'choice') {
      const order = shuffled(q.choices.map((_, idx) => idx), random);
      choices = order.map((idx) => q.choices![idx]!);
      key = { kind: 'choice', correctIndex: order.indexOf(key.correctIndex) };
    }
    const n = firstNumber + i;
    questions.push({ number: n, id: q.id, type: q.type, prompt: q.prompt, ...(choices === undefined ? {} : { choices }), marks: q.marks, topicId: q.topicId, difficulty: q.difficulty, ...(q.figure === undefined ? {} : { figure: q.figure }) });
    entries.push({ number: n, questionId: q.id, key, explanation: q.explanation, markingCriteria: [...markingCriteria(key, q.marks), ...partialCriteria(q.partial, q.marks)], ...(q.partial === undefined ? {} : { partial: q.partial }) });
  });
  return { examId, questions, entries };
}

function partialCriteria(rules: readonly PartialRule[] | undefined, marks: number): string[] {
  return (rules ?? []).map((r) => r.kind === 'numeric-tolerance'
    ? `${Math.round(r.fraction * marks * 2) / 2} mark(s) for a value within ±${Math.round(r.relTolerance * 100)}%.`
    : `${Math.round(r.fraction * marks * 2) / 2} mark(s) for: ${r.answers.join(' / ')}.`);
}

/** Applies partial-credit rules to a non-correct assessment. Deterministic and certain when a rule matches. */
export function applyPartialCredit(a: Assessment, response: string, key: AnswerKey, rules: readonly PartialRule[] | undefined): Assessment {
  if (rules === undefined || a.status === 'correct') return a;
  let best: Assessment | null = null;
  for (const r of rules) {
    let hit = false;
    if (r.kind === 'numeric-tolerance' && key.kind === 'numeric') {
      const n = assessNumeric(response, key.value, { relTolerance: r.relTolerance, ...(key.unit === undefined ? {} : { unit: key.unit }) });
      hit = n.status === 'correct';
    } else if (r.kind === 'accepted') {
      hit = r.answers.some((x) => normalizeForCompare(x) === normalizeForCompare(response));
    }
    if (hit && (best === null || r.fraction > best.score) && r.fraction > (a.certain ? a.score : 0)) {
      best = { status: 'partially-correct', score: r.fraction, certain: true, reason: r.kind === 'numeric-tolerance' ? 'Close to the expected value: partial credit.' : 'Matches a partially accepted answer.' };
    }
  }
  return best ?? a;
}

function markingCriteria(key: AnswerKey, marks: number): string[] {
  switch (key.kind) {
    case 'choice': return [`${marks} mark(s) for the correct option (${String.fromCharCode(65 + key.correctIndex)}).`];
    case 'boolean': return [`${marks} mark(s) for "${key.value ? 'True' : 'False'}".`];
    case 'numeric': return [`${marks} mark(s) for ${key.value}${key.unit === undefined ? '' : ` ${key.unit}`} (±${Math.round((key.relTolerance ?? 0.01) * 100)}%).`, ...(key.unit === undefined ? [] : ['Correct value without the unit: half marks.'])];
    case 'text': return [`${marks} mark(s) for an accepted answer: ${key.accepted.join(' / ')}.`];
    case 'rubric': return key.criteria.map((c) => `${c.marks} mark(s): ${c.description}`);
    case 'labels': return Object.keys(key.labels).sort().map((l) => `1 mark: ${l} = ${key.labels[l]!.join(' / ')}`);
  }
}

export interface CalculationChecker {
  /** Checks a non-numeric calculation response (for example "2√3"). Never throws for bad input. */
  check(expected: number, response: string, unit: string | undefined, signal: AbortSignal): Promise<'correct' | 'incorrect' | 'unknown'>;
}

export interface QuestionResult {
  readonly number: number;
  readonly questionId: string;
  readonly topicId: string;
  readonly status: Assessment['status'] | 'unanswered';
  readonly certain: boolean;
  /** Marks secured with certainty. */
  readonly marks: number;
  /** Provisional marks (equal to `marks` when certain). */
  readonly provisionalMarks: number;
  readonly maxMarks: number;
  readonly reason: string;
}

export interface TopicPerformance { readonly topicId: string; readonly questions: number; readonly securedMarks: number; readonly maxMarks: number; readonly pendingReview: number; readonly accuracy: number | null }

export interface ExamResult {
  readonly examId: string;
  readonly results: readonly QuestionResult[];
  readonly securedMarks: number;
  readonly provisionalMarks: number;
  readonly totalMarks: number;
  readonly pendingReview: number;
  readonly byTopic: readonly TopicPerformance[];
  readonly followUp: readonly { readonly topicId: string; readonly title: string; readonly level: DifficultyLevel; readonly reason: string }[];
}

function assessChoice(response: string, choices: readonly string[], correct: number): Assessment {
  const r = response.trim();
  let idx = -1;
  if (/^[a-h]$/i.test(r)) idx = r.toUpperCase().charCodeAt(0) - 65;
  else if (/^\(?[a-h]\)?[.)]?$/i.test(r)) idx = r.replace(/[^a-h]/gi, '').toUpperCase().charCodeAt(0) - 65;
  else idx = choices.findIndex((c) => normalizeForCompare(c) === normalizeForCompare(r));
  if (idx < 0 || idx >= choices.length) return { status: 'review-required', score: 0, certain: false, reason: 'The chosen option could not be identified.', provisional: 'unclear' };
  return idx === correct ? { status: 'correct', score: 1, certain: true, reason: 'Correct option.' } : { status: 'incorrect', score: 0, certain: true, reason: 'Incorrect option.' };
}

function assessBoolean(response: string, value: boolean): Assessment {
  const r = normalizeForCompare(response);
  const parsed = ['true', 't', 'yes'].includes(r) ? true : ['false', 'f', 'no'].includes(r) ? false : null;
  if (parsed === null) return { status: 'review-required', score: 0, certain: false, reason: 'The answer was not clearly true or false.', provisional: 'unclear' };
  return parsed === value ? { status: 'correct', score: 1, certain: true, reason: 'Correct.' } : { status: 'incorrect', score: 0, certain: true, reason: 'Incorrect.' };
}

function assessRubric(response: string, criteria: readonly RubricCriterion[], max: number): Assessment {
  const words = new Set(tokens(response));
  if (words.size === 0) return { status: 'incorrect', score: 0, certain: true, reason: 'No answer was given.' };
  let marks = 0;
  for (const c of criteria) {
    const kws = c.keywords.map((k) => tokens(k)).filter((k) => k.length > 0);
    if (kws.length > 0 && kws.some((k) => k.every((t) => words.has(t)))) marks += c.marks;
  }
  return { status: 'review-required', score: marks / max, certain: false, reason: 'Written answers need review; the provisional mark is based on key ideas found.', provisional: marks / max >= 0.75 ? 'likely-correct' : marks === 0 ? 'likely-incorrect' : 'unclear' };
}

/** Grades responses (questionId → answer). Unknown question ids are rejected. */
export async function gradeExam(paper: ExamPaper, key: AnswerKeySheet, responses: Readonly<Record<string, string>>, options: { readonly checker?: CalculationChecker; readonly curriculum?: Curriculum; readonly signal?: AbortSignal } = {}): Promise<ExamResult> {
  if (key.examId !== paper.id) throw invalid('answer key does not belong to this exam');
  if (typeof responses !== 'object' || responses === null) throw invalid('responses');
  const ids = new Set(paper.questions.map((q) => q.id));
  if (Object.keys(responses).some((k) => !ids.has(k))) throw invalid('responses (unknown question)');
  const signal = options.signal ?? new AbortController().signal;
  const results: QuestionResult[] = [];
  for (const q of paper.questions) {
    checkSignal(signal);
    const entry = key.entries.find((e) => e.questionId === q.id);
    if (entry === undefined) throw invalid('answer key (missing entry)');
    const raw = responses[q.id];
    if (raw !== undefined && typeof raw !== 'string') throw invalid('responses');
    if (raw === undefined || raw.trim().length === 0) {
      results.push({ number: q.number, questionId: q.id, topicId: q.topicId, status: 'unanswered', certain: true, marks: 0, provisionalMarks: 0, maxMarks: q.marks, reason: 'Not answered.' });
      continue;
    }
    const response = raw.slice(0, LIMITS.textChars);
    let a: Assessment;
    switch (entry.key.kind) {
      case 'choice': a = assessChoice(response, q.choices ?? [], entry.key.correctIndex); break;
      case 'boolean': a = assessBoolean(response, entry.key.value); break;
      case 'text': a = assessShortAnswer(response, entry.key.accepted); break;
      case 'rubric': a = assessRubric(response, entry.key.criteria, q.marks); break;
      case 'labels': {
        const m = markBiology({ kind: 'diagram', id: q.id, labels: entry.key.labels }, parseLabelResponse(response));
        a = { status: m.status, score: m.proposedMarks / m.maxMarks, certain: m.final, reason: m.notes[0] ?? 'Labels marked against the key.', ...(m.final ? {} : { provisional: 'unclear' as const }) };
        break;
      }
      case 'numeric': {
        a = assessNumeric(response, entry.key.value, { ...(entry.key.relTolerance === undefined ? {} : { relTolerance: entry.key.relTolerance }), ...(entry.key.unit === undefined ? {} : { unit: entry.key.unit }) });
        if (a.status === 'review-required' && options.checker !== undefined) {
          let verdict: 'correct' | 'incorrect' | 'unknown' = 'unknown';
          try { verdict = await options.checker.check(entry.key.value, response, entry.key.unit, signal); } catch { checkSignal(signal); verdict = 'unknown'; }
          if (verdict === 'correct') a = { status: 'correct', score: 1, certain: true, reason: 'Verified by the calculation engine.' };
          else if (verdict === 'incorrect') a = { status: 'incorrect', score: 0, certain: true, reason: 'The calculation engine found the answer incorrect.' };
        }
        break;
      }
    }
    a = applyPartialCredit(a, response, entry.key, entry.partial);
    const provisional = Math.round(a.score * q.marks * 2) / 2;
    results.push({ number: q.number, questionId: q.id, topicId: q.topicId, status: a.status, certain: a.certain, marks: a.certain ? provisional : 0, provisionalMarks: provisional, maxMarks: q.marks, reason: a.reason });
  }

  const topics = new Map<string, QuestionResult[]>();
  for (const r of results) topics.set(r.topicId, [...(topics.get(r.topicId) ?? []), r]);
  const byTopic: TopicPerformance[] = [...topics.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([topicId, rs]) => {
    const certainRs = rs.filter((r) => r.certain);
    const certainMax = certainRs.reduce((a, r) => a + r.maxMarks, 0);
    return {
      topicId, questions: rs.length,
      securedMarks: rs.reduce((a, r) => a + r.marks, 0), maxMarks: rs.reduce((a, r) => a + r.maxMarks, 0),
      pendingReview: rs.filter((r) => !r.certain).length,
      accuracy: certainMax === 0 ? null : Math.round((certainRs.reduce((a, r) => a + r.marks, 0) / certainMax) * 100) / 100,
    };
  });
  const followUp = byTopic.filter((t) => t.accuracy !== null && t.accuracy < 0.7).map((t) => {
    const qs = paper.questions.filter((q) => q.topicId === t.topicId);
    const avg = Math.round(qs.reduce((a, q) => a + q.difficulty, 0) / qs.length);
    const level = levelOfDifficulty(Math.max(1, t.accuracy! < 0.4 ? avg - 1 : avg));
    return { topicId: t.topicId, title: options.curriculum?.topic(t.topicId)?.topic.title ?? t.topicId, level, reason: `${Math.round(t.accuracy! * 100)}% of reliably marked work on this topic was correct.` };
  });
  return {
    examId: paper.id, results,
    securedMarks: results.reduce((a, r) => a + r.marks, 0),
    provisionalMarks: results.reduce((a, r) => a + r.provisionalMarks, 0),
    totalMarks: paper.totalMarks,
    pendingReview: results.filter((r) => !r.certain).length,
    byTopic, followUp,
  };
}

function keyText(k: AnswerKey, choices: readonly string[] | undefined): string {
  switch (k.kind) {
    case 'choice': return `${String.fromCharCode(65 + k.correctIndex)}. ${choices?.[k.correctIndex] ?? ''}`.trim();
    case 'boolean': return k.value ? 'True' : 'False';
    case 'numeric': return `${k.value}${k.unit === undefined ? '' : ` ${k.unit}`}`;
    case 'text': return k.accepted[0]!;
    case 'rubric': return k.modelAnswer;
    case 'labels': return labelsKeyText(k.labels);
  }
}

/**
 * Maps to the contract PracticeExam (which carries answers inline). Agent 2 should render the
 * paper and the key as two documents (F05); prefer passing `paper` and `key` separately.
 */
export function toContractExam(exam: BuiltExam, curriculum?: Curriculum): PracticeExam {
  return {
    title: exam.paper.title,
    questions: exam.paper.questions.map((q) => {
      const e = exam.key.entries.find((x) => x.questionId === q.id)!;
      const prompt = q.choices === undefined ? q.prompt : `${q.prompt}\n${q.choices.map((c, i) => `${String.fromCharCode(65 + i)}. ${c}`).join('\n')}`;
      return { prompt, answer: keyText(e.key, q.choices), explanation: e.explanation, topic: curriculum?.topic(q.topicId)?.topic.title ?? q.topicId, difficulty: q.difficulty as 1 | 2 | 3 | 4 | 5 };
    }),
  };
}
