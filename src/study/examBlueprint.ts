// Advanced practice exams (F05, Agent 4, batch 2): configurable blueprints with sections, topic
// weighting, difficulty distributions and section weights; review-required grading overrides;
// performance comparison across attempts; mistake-correction worksheets; follow-up exams.
//
// Separation of paper and key is preserved everywhere: student-facing objects (SectionedPaper,
// worksheet retry questions) never contain keys, explanations or marking criteria, and every
// built paper is checked by `paperLeaksKey` before it is returned (fail closed: a question
// whose own prompt contains its answer text is dropped with a warning).
//
// Time limits are advisory metadata. Nothing here starts timers or enforces timing, and nothing
// reads or changes AI lock or exam-lock state. Calculations are not solved here: numeric keys
// come from the question bank and non-numeric responses go to an injected checker (Agent 3).

import type { Subject } from '../contracts/index.ts';
import type { Curriculum } from './curriculum.ts';
import type { DifficultyLevel } from './difficulty.ts';
import { levelOfDifficulty } from './difficulty.ts';
import { invalid, tooMany } from './errors.ts';
import type { AnswerKeySheet, BankQuestion, BuiltExam, ExamPaper, ExamResult, KeyEntry, PresentedQuestion, QuestionBank, QuestionResult, QuestionType } from './exams.ts';
import { buildExam, examInstructions, gradeExam, labelsKeyText, presentQuestions, QUESTION_TYPES } from './exams.ts';
import { LIMITS } from './limits.ts';
import { cleanLabel, fingerprint, normalizeForCompare, requireId, seededRandom, shuffled } from './text.ts';

const LEVELS: readonly DifficultyLevel[] = ['beginner', 'intermediate', 'advanced'];
export const BLUEPRINT_LIMITS = { sections: 6, questionsPerSection: 30, topics: 20, comparisons: 20, reviewNote: 200 } as const;

export type DifficultyMix = Partial<Readonly<Record<DifficultyLevel, number>>>;

export interface BlueprintSection {
  readonly id: string;
  readonly title: string;
  readonly count: number;
  readonly types?: readonly QuestionType[];
  /** Topic id → relative weight. Defaults to the blueprint's topicWeights. */
  readonly topicWeights?: Readonly<Record<string, number>>;
  readonly difficulty?: DifficultyMix;
  /** Share of the final percentage (all sections or none must set it; must sum to 100). */
  readonly weightPercent?: number;
  /** Only questions that refer to a figure (diagram-based sections). */
  readonly requireFigure?: boolean;
}

export interface ExamBlueprint {
  readonly title: string;
  readonly seed: string;
  readonly subject?: Subject;
  readonly topicWeights?: Readonly<Record<string, number>>;
  readonly difficulty?: DifficultyMix;
  readonly sections: readonly BlueprintSection[];
  readonly timeLimitMinutes?: number;
  readonly exclude?: readonly string[];
}

export interface PaperSection { readonly id: string; readonly title: string; readonly questions: readonly PresentedQuestion[]; readonly marks: number; readonly weightPercent?: number }
export interface SectionedPaper extends ExamPaper { readonly sections: readonly PaperSection[]; readonly timing: 'advisory' }

export interface BlueprintReport {
  readonly topics: readonly { readonly topicId: string; readonly target: number; readonly actual: number }[];
  readonly difficulty: readonly { readonly level: DifficultyLevel; readonly target: number; readonly actual: number }[];
}

export interface SectionedExam { readonly paper: SectionedPaper; readonly key: AnswerKeySheet; readonly warnings: readonly string[]; readonly report: BlueprintReport }

/** Largest-remainder apportionment of `n` items by weights (deterministic, ties by key). */
export function apportion(n: number, weights: Readonly<Record<string, number>>): Record<string, number> {
  const keys = Object.keys(weights).sort();
  const total = keys.reduce((a, k) => a + weights[k]!, 0);
  const out: Record<string, number> = {};
  if (keys.length === 0 || total <= 0) return out;
  const raw = keys.map((k) => ({ k, exact: (weights[k]! / total) * n }));
  let used = 0;
  for (const r of raw) { out[r.k] = Math.floor(r.exact); used += out[r.k]!; }
  raw.sort((a, b) => (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact)) || (a.k < b.k ? -1 : 1));
  for (let i = 0; used < n; i++, used++) out[raw[i % raw.length]!.k]!++;
  return out;
}

function validateWeights(w: unknown, field: string): Record<string, number> {
  if (typeof w !== 'object' || w === null || Array.isArray(w)) throw invalid(field);
  const entries = Object.entries(w as Record<string, unknown>);
  if (entries.length > BLUEPRINT_LIMITS.topics) throw tooMany(field, BLUEPRINT_LIMITS.topics);
  const out: Record<string, number> = {};
  for (const [k, v] of entries) {
    requireId(k, field);
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1_000) throw invalid(field);
    if (v > 0) out[k] = v;
  }
  return out;
}

function validateMix(m: unknown, field: string): Record<string, number> {
  if (typeof m !== 'object' || m === null) throw invalid(field);
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
    if (!LEVELS.includes(k as DifficultyLevel) || typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1_000) throw invalid(field);
    if (v > 0) out[k] = v;
  }
  return out;
}

/** True when any student-facing text of the paper contains answer-key material. */
export function paperLeaksKey(paper: ExamPaper | SectionedPaper, key: AnswerKeySheet): readonly string[] {
  const leaks: string[] = [];
  // Word-level comparison: punctuation and spacing differences must not hide a leak.
  const words = (x: string) => normalizeForCompare(x).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const text = (q: PresentedQuestion) => words(`${q.prompt} ${(q.choices ?? []).join(' ')} ${q.figure?.description ?? ''}`);
  const raw = JSON.stringify(paper);
  if (/"(key|correctIndex|accepted|modelAnswer|explanation|markingCriteria|criteria|partial)"\s*:/.test(raw)) leaks.push('paper contains key fields');
  for (const q of paper.questions) {
    const e = key.entries.find((x) => x.questionId === q.id);
    if (e === undefined) continue;
    const t = ` ${text(q)} `;
    const secrets: string[] = [e.explanation];
    if (e.key.kind === 'text') secrets.push(...e.key.accepted);
    if (e.key.kind === 'rubric') secrets.push(e.key.modelAnswer);
    if (e.key.kind === 'labels') secrets.push(...Object.values(e.key.labels).flat());
    for (const sct of secrets) {
      const n = words(sct);
      if (n.length >= 4 && t.includes(` ${n} `)) { leaks.push(q.id); break; }
    }
  }
  return leaks;
}

/** Builds a sectioned exam from a blueprint. Same bank + blueprint → same paper and key. */
export function buildBlueprintExam(bank: QuestionBank, bp: ExamBlueprint, curriculum?: Curriculum): SectionedExam {
  if (typeof bp !== 'object' || bp === null) throw invalid('blueprint');
  const title = cleanLabel(bp.title, 'blueprint.title');
  if (typeof bp.seed !== 'string' || bp.seed.length === 0 || bp.seed.length > 200) throw invalid('blueprint.seed');
  if (!Array.isArray(bp.sections) || bp.sections.length === 0) throw invalid('blueprint.sections');
  if (bp.sections.length > BLUEPRINT_LIMITS.sections) throw tooMany('blueprint.sections', BLUEPRINT_LIMITS.sections);
  if (bp.timeLimitMinutes !== undefined && (!Number.isSafeInteger(bp.timeLimitMinutes) || bp.timeLimitMinutes < 1 || bp.timeLimitMinutes > 600)) throw invalid('timeLimitMinutes');
  const globalWeights = bp.topicWeights === undefined ? undefined : validateWeights(bp.topicWeights, 'blueprint.topicWeights');
  const globalMix = bp.difficulty === undefined ? undefined : validateMix(bp.difficulty, 'blueprint.difficulty');
  const weighted = bp.sections.filter((s) => s.weightPercent !== undefined);
  if (weighted.length > 0) {
    if (weighted.length !== bp.sections.length) throw invalid('blueprint.sections.weightPercent (set for all sections or none)');
    const sum = weighted.reduce((a, s) => a + (typeof s.weightPercent === 'number' && Number.isFinite(s.weightPercent) && s.weightPercent > 0 ? s.weightPercent : Number.NaN), 0);
    if (Math.abs(sum - 100) > 1e-6) throw invalid('blueprint.sections.weightPercent (must sum to 100)');
  }
  const ids = new Set<string>();
  let total = 0;
  for (const s of bp.sections) {
    requireId(s.id, 'section.id');
    if (ids.has(s.id)) throw invalid('section.id (duplicate)');
    ids.add(s.id);
    cleanLabel(s.title, 'section.title');
    if (!Number.isSafeInteger(s.count) || s.count < 1) throw invalid('section.count');
    if (s.count > BLUEPRINT_LIMITS.questionsPerSection) throw tooMany('section.count', BLUEPRINT_LIMITS.questionsPerSection);
    if (s.types !== undefined && (!Array.isArray(s.types) || s.types.some((t) => !QUESTION_TYPES.includes(t)))) throw invalid('section.types');
    total += s.count;
  }
  if (total > LIMITS.examQuestions) throw tooMany('blueprint question count', LIMITS.examQuestions);

  const random = seededRandom(`blueprint:${bp.seed}`);
  const exclude = new Set(bp.exclude ?? []);
  const used = new Set<string>();
  const warnings: string[] = [];
  const topicTarget: Record<string, number> = {};
  const topicActual: Record<string, number> = {};
  const levelTarget: Record<string, number> = {};
  const levelActual: Record<string, number> = {};
  const sections: { s: BlueprintSection; picked: BankQuestion[] }[] = [];

  for (const s of bp.sections) {
    const weights = s.topicWeights === undefined ? globalWeights : validateWeights(s.topicWeights, 'section.topicWeights');
    const mix = s.difficulty === undefined ? globalMix : validateMix(s.difficulty, 'section.difficulty');
    const base = shuffled(bank.questions.filter((q) => (bp.subject === undefined || q.subject === bp.subject) && (s.types === undefined || s.types.includes(q.type)) && (s.requireFigure !== true || q.figure !== undefined)), random)
      .sort((a, b) => Number(exclude.has(a.id)) - Number(exclude.has(b.id))); // unseen first, stable
    const topicQuota = weights === undefined || Object.keys(weights).length === 0 ? null : apportion(s.count, weights);
    const levelQuota = mix === undefined || Object.keys(mix).length === 0 ? null : apportion(s.count, mix);
    for (const [k, v] of Object.entries(topicQuota ?? {})) topicTarget[k] = (topicTarget[k] ?? 0) + v;
    for (const [k, v] of Object.entries(levelQuota ?? {})) levelTarget[k] = (levelTarget[k] ?? 0) + v;
    const picked: BankQuestion[] = [];
    const take = (pred: (q: BankQuestion) => boolean) => {
      const q = base.find((x) => !used.has(x.id) && pred(x));
      if (q !== undefined) { used.add(q.id); picked.push(q); }
      return q;
    };
    const levelLeft = { ...(levelQuota ?? {}) };
    const levelOk = (q: BankQuestion) => levelQuota === null || (levelLeft[levelOfDifficulty(q.difficulty)] ?? 0) > 0;
    const noteLevel = (q: BankQuestion | undefined) => { if (q !== undefined && levelQuota !== null) levelLeft[levelOfDifficulty(q.difficulty)] = (levelLeft[levelOfDifficulty(q.difficulty)] ?? 0) - 1; };
    if (topicQuota !== null) {
      // Round-robin over topics until each topic's quota is met.
      const left = { ...topicQuota };
      let progress = true;
      while (picked.length < s.count && progress) {
        progress = false;
        for (const t of Object.keys(left).sort()) {
          if (left[t]! <= 0 || picked.length >= s.count) continue;
          const q = take((x) => x.topicId === t && levelOk(x)) ?? take((x) => x.topicId === t);
          if (q !== undefined) { left[t]!--; noteLevel(q); progress = true; }
        }
      }
      for (const [t, n] of Object.entries(left)) if (n > 0) warnings.push(`Section ${s.id}: only ${topicQuota[t]! - n} of ${topicQuota[t]} question(s) available for ${curriculum?.topic(t)?.topic.title ?? t}.`);
    }
    while (picked.length < s.count) {
      const allowed = (x: BankQuestion) => topicQuota === null || topicQuota[x.topicId] !== undefined;
      const q = take((x) => allowed(x) && levelOk(x)) ?? take(allowed);
      if (q === undefined) break;
      noteLevel(q);
    }
    if (picked.length < s.count) warnings.push(`Section ${s.id}: only ${picked.length} of ${s.count} question(s) could be selected.`);
    if (levelQuota !== null && Object.values(levelLeft).some((n) => n > 0)) warnings.push(`Section ${s.id}: the difficulty mix could not be met exactly with the available questions.`);
    if (picked.some((q) => exclude.has(q.id))) warnings.push(`Section ${s.id}: some recently seen questions were needed.`);
    picked.sort((a, b) => a.difficulty - b.difficulty || (a.id < b.id ? -1 : 1));
    for (const q of picked) { topicActual[q.topicId] = (topicActual[q.topicId] ?? 0) + 1; levelActual[levelOfDifficulty(q.difficulty)] = (levelActual[levelOfDifficulty(q.difficulty)] ?? 0) + 1; }
    sections.push({ s, picked });
  }

  // Present all sections with continuous numbering and one exam id.
  const all = sections.flatMap((x) => x.picked);
  const { examId, questions, entries } = presentQuestions(all, `${bp.seed}\u0000${bp.sections.map((s) => s.id).join(',')}`, random);
  let offset = 0;
  const paperSections: PaperSection[] = sections.map(({ s, picked }) => {
    const qs = questions.slice(offset, offset + picked.length);
    offset += picked.length;
    return { id: s.id, title: cleanLabel(s.title, 'section.title'), questions: qs, marks: qs.reduce((a, q) => a + q.marks, 0), ...(s.weightPercent === undefined ? {} : { weightPercent: s.weightPercent }) };
  });
  let paper: SectionedPaper = {
    id: examId, title, questions, totalMarks: questions.reduce((a, q) => a + q.marks, 0), sections: paperSections, timing: 'advisory',
    ...(bp.timeLimitMinutes === undefined ? {} : { timeLimitMinutes: bp.timeLimitMinutes }),
    instructions: examInstructions(bp.timeLimitMinutes),
  };
  let key: AnswerKeySheet = { examId, entries };
  // Fail closed on key leakage (for example a bank prompt that contains its own answer).
  const leaks = paperLeaksKey(paper, key);
  if (leaks.length > 0) {
    if (leaks.includes('paper contains key fields')) throw invalid('exam paper (key material in paper)');
    warnings.push(`${leaks.length} question(s) were removed because their text revealed the answer.`);
    const drop = new Set(leaks);
    const keepQ = (q: PresentedQuestion) => !drop.has(q.id);
    const secs = paperSections.map((x) => ({ ...x, questions: x.questions.filter(keepQ), marks: x.questions.filter(keepQ).reduce((a, q) => a + q.marks, 0) }));
    const qs = questions.filter(keepQ);
    paper = { ...paper, questions: qs, sections: secs, totalMarks: qs.reduce((a, q) => a + q.marks, 0) };
    key = { examId, entries: entries.filter((e) => !drop.has(e.questionId)) };
  }
  return {
    paper, key, warnings,
    report: {
      topics: [...new Set([...Object.keys(topicTarget), ...Object.keys(topicActual)])].sort().map((t) => ({ topicId: t, target: topicTarget[t] ?? 0, actual: topicActual[t] ?? 0 })),
      difficulty: LEVELS.map((l) => ({ level: l, target: levelTarget[l] ?? 0, actual: levelActual[l] ?? 0 })),
    },
  };
}

export interface SectionScore { readonly id: string; readonly title: string; readonly securedMarks: number; readonly provisionalMarks: number; readonly maxMarks: number; readonly weightPercent?: number }
export interface SectionedResult extends ExamResult {
  readonly sections: readonly SectionScore[];
  /** Weighted percentage of secured marks (section weights when set, else marks). */
  readonly securedPercent: number;
}

/** Grades a sectioned exam (same deterministic grading as gradeExam) and adds section scores. */
export async function gradeSectionedExam(exam: SectionedExam, responses: Readonly<Record<string, string>>, options: Parameters<typeof gradeExam>[3] = {}): Promise<SectionedResult> {
  const r = await gradeExam(exam.paper, exam.key, responses, options);
  return withSections(exam.paper, r);
}

function withSections(paper: SectionedPaper, r: ExamResult): SectionedResult {
  const byId = new Map(r.results.map((x) => [x.questionId, x]));
  const sections = paper.sections.map((s) => {
    const rs = s.questions.map((q) => byId.get(q.id)!).filter((x) => x !== undefined);
    return { id: s.id, title: s.title, securedMarks: rs.reduce((a, x) => a + x.marks, 0), provisionalMarks: rs.reduce((a, x) => a + x.provisionalMarks, 0), maxMarks: s.marks, ...(s.weightPercent === undefined ? {} : { weightPercent: s.weightPercent }) };
  });
  const weighted = sections.every((s) => s.weightPercent !== undefined);
  const pct = weighted
    ? sections.reduce((a, s) => a + (s.maxMarks === 0 ? 0 : (s.securedMarks / s.maxMarks) * s.weightPercent!), 0)
    : r.totalMarks === 0 ? 0 : (r.securedMarks / r.totalMarks) * 100;
  return { ...r, sections, securedPercent: Math.round(pct * 10) / 10 };
}

export interface ReviewDecision { readonly questionId: string; readonly marks: number; readonly note?: string }

/**
 * Applies a human reviewer's marks to review-required (uncertain) questions. Only uncertain
 * questions can be overridden; marks must be in half-mark steps within the question's maximum.
 */
export function applyReview(paper: ExamPaper | SectionedPaper, result: ExamResult, decisions: readonly ReviewDecision[]): ExamResult | SectionedResult {
  if (!Array.isArray(decisions)) throw invalid('decisions');
  if (decisions.length > paper.questions.length) throw tooMany('decisions', paper.questions.length);
  if (result.examId !== paper.id) throw invalid('result does not belong to this exam');
  const map = new Map<string, ReviewDecision>();
  for (const d of decisions) {
    if (typeof d !== 'object' || d === null || map.has(d.questionId)) throw invalid('decision');
    const r = result.results.find((x) => x.questionId === d.questionId);
    if (r === undefined) throw invalid('decision.questionId');
    if (r.certain) throw invalid('decision (question was already marked with certainty)');
    if (typeof d.marks !== 'number' || d.marks < 0 || d.marks > r.maxMarks || Math.round(d.marks * 2) !== d.marks * 2) throw invalid('decision.marks');
    if (d.note !== undefined && (typeof d.note !== 'string' || d.note.length > BLUEPRINT_LIMITS.reviewNote)) throw invalid('decision.note');
    map.set(d.questionId, d);
  }
  const results: QuestionResult[] = result.results.map((r) => {
    const d = map.get(r.questionId);
    if (d === undefined) return r;
    const status = d.marks === r.maxMarks ? 'correct' : d.marks === 0 ? 'incorrect' : 'partially-correct';
    return { ...r, status, certain: true, marks: d.marks, provisionalMarks: d.marks, reason: `Reviewed${d.note === undefined ? '' : `: ${d.note}`}` };
  });
  const byTopic = [...new Set(results.map((r) => r.topicId))].sort().map((topicId) => {
    const rs = results.filter((r) => r.topicId === topicId);
    const certainRs = rs.filter((r) => r.certain);
    const certainMax = certainRs.reduce((a, r) => a + r.maxMarks, 0);
    return { topicId, questions: rs.length, securedMarks: rs.reduce((a, r) => a + r.marks, 0), maxMarks: rs.reduce((a, r) => a + r.maxMarks, 0), pendingReview: rs.filter((r) => !r.certain).length, accuracy: certainMax === 0 ? null : Math.round((certainRs.reduce((a, r) => a + r.marks, 0) / certainMax) * 100) / 100 };
  });
  const next: ExamResult = {
    ...result, results, byTopic,
    securedMarks: results.reduce((a, r) => a + r.marks, 0), provisionalMarks: results.reduce((a, r) => a + r.provisionalMarks, 0),
    pendingReview: results.filter((r) => !r.certain).length,
  };
  return 'sections' in paper ? withSections(paper, next) : next;
}

export interface ExamComparison {
  readonly attempts: readonly { readonly examId: string; readonly percent: number; readonly pendingReview: number }[];
  readonly topics: readonly { readonly topicId: string; readonly accuracies: readonly (number | null)[]; readonly trend: 'improving' | 'declining' | 'steady' | 'insufficient-evidence' }[];
  readonly summary: string;
}

/** Compares results of several attempts (oldest first). Only reliably marked work counts. */
export function compareResults(results: readonly ExamResult[]): ExamComparison {
  if (!Array.isArray(results) || results.length < 2) throw invalid('results (at least two attempts)');
  if (results.length > BLUEPRINT_LIMITS.comparisons) throw tooMany('results', BLUEPRINT_LIMITS.comparisons);
  const attempts = results.map((r) => ({ examId: r.examId, percent: r.totalMarks === 0 ? 0 : Math.round((r.securedMarks / r.totalMarks) * 1000) / 10, pendingReview: r.pendingReview }));
  const topicIds = [...new Set(results.flatMap((r) => r.byTopic.map((t) => t.topicId)))].sort();
  const topics = topicIds.map((topicId) => {
    const accuracies = results.map((r) => r.byTopic.find((t) => t.topicId === topicId)?.accuracy ?? null);
    const known = accuracies.filter((a): a is number => a !== null);
    let trend: 'improving' | 'declining' | 'steady' | 'insufficient-evidence' = 'insufficient-evidence';
    if (known.length >= 2) {
      const delta = known.at(-1)! - known[0]!;
      trend = delta >= 0.15 ? 'improving' : delta <= -0.15 ? 'declining' : 'steady';
    }
    return { topicId, accuracies, trend };
  });
  const first = attempts[0]!.percent;
  const last = attempts.at(-1)!.percent;
  const summary = `${last >= first ? 'Up' : 'Down'} ${Math.abs(Math.round((last - first) * 10) / 10)} percentage points from the first to the latest attempt (secured marks only${attempts.some((a) => a.pendingReview > 0) ? '; some answers still need review' : ''}).`;
  return { attempts, topics, summary };
}

export interface WorksheetItem {
  readonly number: number;
  readonly prompt: string;
  readonly yourAnswer: string | null;
  readonly correction: string;
  readonly explanation: string;
  /** A similar question to retry (student-facing; its key is in `retryKey`). */
  readonly retry?: PresentedQuestion;
}
export interface CorrectionWorksheet { readonly title: string; readonly items: readonly WorksheetItem[]; readonly retryKey: AnswerKeySheet; readonly notice: string }

function answerText(e: KeyEntry, q: PresentedQuestion): string {
  switch (e.key.kind) {
    case 'choice': return `${String.fromCharCode(65 + e.key.correctIndex)}. ${q.choices?.[e.key.correctIndex] ?? ''}`.trim();
    case 'boolean': return e.key.value ? 'True' : 'False';
    case 'numeric': return `${e.key.value}${e.key.unit === undefined ? '' : ` ${e.key.unit}`}`;
    case 'text': return e.key.accepted[0]!;
    case 'rubric': return e.key.modelAnswer;
    case 'labels': return labelsKeyText(e.key.labels);
  }
}

/**
 * After grading: a worksheet of the questions that were wrong, partly right or unanswered, with
 * the correction and explanation (the exam is over, so these are shown), plus one similar
 * unseen question per item to retry. Retry answers are only in `retryKey`.
 */
export function correctionWorksheet(bank: QuestionBank, exam: BuiltExam | SectionedExam, result: ExamResult, responses: Readonly<Record<string, string>>, seed: string): CorrectionWorksheet {
  if (result.examId !== exam.paper.id) throw invalid('result does not belong to this exam');
  const random = seededRandom(`worksheet:${seed}`);
  const seen = new Set(exam.paper.questions.map((q) => q.id));
  const items: { item: WorksheetItem; retryIndex: number | null }[] = [];
  const retries: BankQuestion[] = [];
  for (const r of result.results) {
    if (r.status === 'correct' || (r.certain && r.marks === r.maxMarks)) continue;
    const q = exam.paper.questions.find((x) => x.id === r.questionId)!;
    const e = exam.key.entries.find((x) => x.questionId === r.questionId)!;
    const similar = shuffled(bank.questions.filter((b) => b.topicId === q.topicId && !seen.has(b.id) && Math.abs(b.difficulty - q.difficulty) <= 1), random)[0];
    let retryIndex: number | null = null;
    if (similar !== undefined) { seen.add(similar.id); retryIndex = retries.push(similar) - 1; }
    const given = responses[q.id];
    items.push({
      item: { number: q.number, prompt: q.prompt, yourAnswer: typeof given === 'string' && given.trim().length > 0 ? given.slice(0, 300) : null, correction: answerText(e, q), explanation: e.explanation },
      retryIndex,
    });
  }
  const presented = presentQuestions(retries, `worksheet\u0000${seed}`, random);
  const withRetry = items.map(({ item, retryIndex }) => (retryIndex === null ? item : { ...item, retry: presented.questions[retryIndex]! }));
  return {
    title: 'Mistake correction worksheet', items: withRetry, retryKey: { examId: presented.examId, entries: presented.entries },
    notice: 'Corrections are shown because this exam has been marked. Retry questions are new; their answers are kept separately.',
  };
}

/** A follow-up exam on the weak topics of a result, excluding questions already seen. */
export function followUpExam(bank: QuestionBank, previous: ExamPaper | SectionedPaper, result: ExamResult, options: { readonly seed: string; readonly count?: number; readonly exclude?: readonly string[] }): BuiltExam {
  if (result.examId !== previous.id) throw invalid('result does not belong to this exam');
  const weak = result.followUp.map((f) => f.topicId);
  const topics = weak.length > 0 ? weak : result.byTopic.filter((t) => t.pendingReview > 0).map((t) => t.topicId);
  const exam = buildExam(bank, {
    title: 'Follow-up practice', count: Math.min(options.count ?? 8, LIMITS.examQuestions), seed: options.seed,
    exclude: [...previous.questions.map((q) => q.id), ...(options.exclude ?? [])],
    ...(topics.length === 0 ? {} : { topics: topics.slice(0, LIMITS.topicsPerRequest) }),
  });
  return topics.length === 0 ? { ...exam, warnings: [...exam.warnings, 'No weak topics were found; this is a mixed follow-up.'] } : exam;
}

/** Stable id for a blueprint (for comparing attempts of the same design). */
export function blueprintId(bp: ExamBlueprint): string {
  return `bp-${fingerprint(JSON.stringify({ t: bp.title, s: bp.subject, w: bp.topicWeights, d: bp.difficulty, x: bp.sections }))}`;
}
