// Multi-dimensional mastery evidence (Agent 4, batch 4 part B). Pure, deterministic and explainable.
//
// A topic is not one number. This module separates:
//   conceptual   understanding the idea (conceptual, formula-selection, terminology, diagram errors)
//   procedural   carrying out the method (procedural, missing-step, sequencing, notation errors)
//   calculation  arithmetic and unit accuracy (calculation, unit errors)
//   retention    success after a gap of `retentionGapDays` or more since the topic was last seen,
//                and recall errors
//   transfer     hint-free success on a harder item than any earlier success, in an exam, or in mixed
//                practice
//   calibration  self-reported confidence (when supplied) against results
// It also tracks misconceptions (repeated, corrected, single), subtopic estimates and recent versus
// historical results.
//
// Evidence rules (documented so every recommendation can be checked by hand):
//   - A hint-free correct answer is a success for conceptual, procedural and calculation.
//   - A hint-assisted correct answer is half a success for those dimensions and never counts for transfer.
//   - An incorrect or partially correct answer with classified errors is a failure ONLY in the
//     dimensions of those errors; the other dimensions are not counted (no evidence either way).
//   - An incorrect answer with no classified error counts in no dimension ('unclassified').
//   - Fewer than MASTERY_PROFILE_RULES.minEvidence observations: 'insufficient-evidence'. Nothing
//     is concluded from one answer, right or wrong.
//   - Speed is never used. Any duration fields on input are ignored; nothing here reads time taken.
// Every recommendation carries its evidence (counts with denominators) and plain reasoning.

import { DAY_MS, dateToDay, parseInstant } from './clock.ts';
import { invalid, tooMany } from './errors.ts';
import type { ActivityKind, LearningEvent, MistakeKind, Outcome } from './memory.ts';

export type ErrorCategory =
  | 'conceptual' | 'formula-selection' | 'terminology' | 'diagram'
  | 'procedural' | 'missing-step' | 'sequencing' | 'notation'
  | 'calculation' | 'unit'
  | 'recall'
  | 'unknown';

export const ERROR_CATEGORIES: readonly ErrorCategory[] = [
  'conceptual', 'formula-selection', 'terminology', 'diagram', 'procedural', 'missing-step', 'sequencing', 'notation', 'calculation', 'unit', 'recall', 'unknown',
];

export type MasteryDimension = 'conceptual' | 'procedural' | 'calculation' | 'retention' | 'transfer';
export const MASTERY_DIMENSIONS: readonly MasteryDimension[] = ['conceptual', 'procedural', 'calculation', 'retention', 'transfer'];

/** Which dimension an error category is evidence against (unknown: none). */
export const CATEGORY_DIMENSION: Readonly<Record<ErrorCategory, MasteryDimension | null>> = {
  conceptual: 'conceptual', 'formula-selection': 'conceptual', terminology: 'conceptual', diagram: 'conceptual',
  procedural: 'procedural', 'missing-step': 'procedural', sequencing: 'procedural', notation: 'procedural',
  calculation: 'calculation', unit: 'calculation',
  recall: 'retention',
  unknown: null,
};

/** One scored attempt, as the analysis sees it. Text is never included; only opaque ids. */
export interface EvidenceItem {
  readonly topicId: string;
  readonly subtopic?: string;
  readonly at: string;
  readonly outcome: Outcome;
  readonly hintsUsed: number;
  readonly difficulty: number;
  readonly activity: ActivityKind | 'mixed-practice';
  readonly errors?: readonly ErrorCategory[];
  /** Opaque misconception id from an authoritative classifier (never free text from a model). */
  readonly misconception?: string;
  /** Learner's confidence before seeing the result (0..1), when they chose to give one. */
  readonly confidence?: number;
  /** Where the evidence came from (batch 5 provenance). */
  readonly source?: EvidenceSource;
  /**
   * 'uncertain' when the attempt rests on something not confirmed, for example handwriting that was
   * recognised with low confidence or an unverified solver result. Uncertain items are never counted
   * as evidence of a mistake (or of success); they are reported for review instead.
   */
  readonly certainty?: 'confirmed' | 'uncertain';
}

export type EvidenceSource = 'practice' | 'exam' | 'flashcard' | 'tutor' | 'solver-signal' | 'handwriting' | 'self-report';
export const EVIDENCE_SOURCES: readonly EvidenceSource[] = ['practice', 'exam', 'flashcard', 'tutor', 'solver-signal', 'handwriting', 'self-report'];

export type DimensionStatus = 'insufficient-evidence' | 'secure' | 'developing' | 'needs-work';

export interface DimensionEvidence {
  readonly dimension: MasteryDimension;
  /** Weighted successes and the number of observations (the denominator). */
  readonly successes: number;
  readonly observations: number;
  readonly rate: number | null;
  readonly status: DimensionStatus;
}

export type MisconceptionState = 'repeated-active' | 'single-occurrence' | 'improving' | 'corrected';

export interface MisconceptionEvidence {
  readonly id: string;
  readonly occurrences: number;
  readonly lastSeen: string;
  /** Hint-free correct attempts on the same topic (and subtopic when known) after the last occurrence. */
  readonly correctSince: number;
  readonly state: MisconceptionState;
}

export type CalibrationState = 'insufficient-evidence' | 'well-calibrated' | 'over-confident' | 'under-confident';
export interface CalibrationEvidence {
  readonly rated: number;
  /** Mean of (confidence − score); positive means more confident than results. null if unrated. */
  readonly bias: number | null;
  /** Mean squared gap between confidence and score (lower is better). */
  readonly brier: number | null;
  readonly state: CalibrationState;
}

export type Trend = 'insufficient-evidence' | 'improving' | 'declining' | 'stable';
export interface PeriodSplit {
  readonly recent: { readonly attempts: number; readonly accuracy: number | null };
  readonly historical: { readonly attempts: number; readonly accuracy: number | null };
  readonly trend: Trend;
}

export interface SubtopicEstimate {
  readonly subtopic: string;
  readonly attempts: number;
  readonly score: number;
  /** Beta(1,1) posterior mean and standard deviation: an estimate with its uncertainty, not a grade. */
  readonly estimate: number;
  readonly uncertainty: number;
  readonly status: 'insufficient-evidence' | 'estimated';
}

export type ProfileAction =
  | 'correct-misconception' | 'rebuild-concept' | 'practise-method' | 'practise-accuracy' | 'check-units'
  | 'review-after-gap' | 'try-harder-or-mixed' | 'check-confidence' | 'gather-evidence' | 'maintain';

export interface ProfileRecommendation {
  readonly action: ProfileAction;
  /** What it is about: a dimension, subtopic or misconception id. */
  readonly target: string;
  /** Facts behind it, each with a denominator. */
  readonly evidence: readonly string[];
  readonly reasoning: string;
}

export interface TopicProfile {
  readonly topicId: string;
  readonly attempts: number;
  readonly unclassifiedErrors: number;
  readonly dimensions: readonly DimensionEvidence[];
  readonly errorCounts: Readonly<Partial<Record<ErrorCategory, number>>>;
  readonly misconceptions: readonly MisconceptionEvidence[];
  readonly calibration: CalibrationEvidence;
  readonly period: PeriodSplit;
  readonly subtopics: readonly SubtopicEstimate[];
  /** At most MASTERY_PROFILE_RULES.maxRecommendations, deterministic order. */
  readonly recommendations: readonly ProfileRecommendation[];
  /** Attempts left out because they were not confirmed (certainty 'uncertain'); they need review, not counting. */
  readonly unconfirmed: number;
}

export const MASTERY_PROFILE_RULES = {
  minEvidence: 3,
  secureRate: 0.8,
  needsWorkRate: 0.5,
  retentionGapDays: 7,
  recentDays: 14,
  trendDelta: 0.2,
  minPeriod: 3,
  minRated: 4,
  calibrationBias: 0.25,
  correctedAfter: 2,
  maxEvidence: 5_000,
  maxRecommendations: 3,
  maxTopics: 400,
} as const;

const ID = /^[A-Za-z0-9_.:-]{1,80}$/;
const OUTCOMES: readonly Outcome[] = ['correct', 'partially-correct', 'incorrect', 'skipped'];
const ACTIVITIES: readonly string[] = ['tutor', 'practice', 'flashcard', 'exam', 'check-my-work', 'mixed-practice'];
const round = (n: number) => Math.round(n * 1000) / 1000;
const pct = (n: number) => `${Math.round(n * 100)}%`;
const scoreOf = (o: Outcome) => (o === 'correct' ? 1 : o === 'partially-correct' ? 0.5 : 0);

interface Item extends EvidenceItem { readonly ms: number; readonly day: number; readonly errs: readonly ErrorCategory[] }

/** Strict validation. Returns a new object holding only the documented fields (duration and any other extra field is dropped). */
function validate(e: unknown, i: number): Item {
  if (typeof e !== 'object' || e === null) throw invalid(`evidence[${i}]`);
  const r = e as Record<string, unknown>;
  if (typeof r.topicId !== 'string' || !ID.test(r.topicId)) throw invalid(`evidence[${i}].topicId`);
  if (r.subtopic !== undefined && (typeof r.subtopic !== 'string' || !ID.test(r.subtopic))) throw invalid(`evidence[${i}].subtopic`);
  if (!OUTCOMES.includes(r.outcome as Outcome)) throw invalid(`evidence[${i}].outcome`);
  if (!Number.isInteger(r.hintsUsed) || (r.hintsUsed as number) < 0 || (r.hintsUsed as number) > 10) throw invalid(`evidence[${i}].hintsUsed`);
  if (!Number.isInteger(r.difficulty) || (r.difficulty as number) < 1 || (r.difficulty as number) > 5) throw invalid(`evidence[${i}].difficulty`);
  if (!ACTIVITIES.includes(r.activity as string)) throw invalid(`evidence[${i}].activity`);
  if (r.errors !== undefined && (!Array.isArray(r.errors) || r.errors.length > 12 || !r.errors.every((c) => ERROR_CATEGORIES.includes(c)))) throw invalid(`evidence[${i}].errors`);
  if (r.misconception !== undefined && (typeof r.misconception !== 'string' || !ID.test(r.misconception))) throw invalid(`evidence[${i}].misconception`);
  if (r.confidence !== undefined && (typeof r.confidence !== 'number' || !Number.isFinite(r.confidence) || r.confidence < 0 || r.confidence > 1)) throw invalid(`evidence[${i}].confidence`);
  if (r.source !== undefined && !EVIDENCE_SOURCES.includes(r.source as EvidenceSource)) throw invalid(`evidence[${i}].source`);
  if (r.certainty !== undefined && r.certainty !== 'confirmed' && r.certainty !== 'uncertain') throw invalid(`evidence[${i}].certainty`);
  const ms = parseInstant(r.at, `evidence[${i}].at`);
  const errs = [...new Set((r.errors as ErrorCategory[] | undefined) ?? [])].sort();
  return {
    topicId: r.topicId, ...(r.subtopic === undefined ? {} : { subtopic: r.subtopic as string }), at: r.at as string, outcome: r.outcome as Outcome,
    hintsUsed: r.hintsUsed as number, difficulty: r.difficulty as number, activity: r.activity as EvidenceItem['activity'],
    ...(errs.length === 0 ? {} : { errors: errs }), ...(r.misconception === undefined ? {} : { misconception: r.misconception as string }),
    ...(r.confidence === undefined ? {} : { confidence: r.confidence as number }),
    ...(r.source === undefined ? {} : { source: r.source as EvidenceSource }), ...(r.certainty === undefined ? {} : { certainty: r.certainty as 'confirmed' | 'uncertain' }),
    ms, day: Math.floor(ms / DAY_MS), errs,
  };
}

const MISTAKE_CATEGORY: Readonly<Record<MistakeKind, ErrorCategory>> = { conceptual: 'conceptual', calculation: 'calculation', procedural: 'procedural', notation: 'notation', unknown: 'unknown' };

/** Stored learning events → evidence items (the stored mistake kind becomes one error category). */
export function evidenceFromEvents(events: readonly LearningEvent[]): EvidenceItem[] {
  return events.filter((e) => e.outcome !== 'skipped').map((e) => ({
    topicId: e.topicId, at: e.at, outcome: e.outcome, hintsUsed: e.hintsUsed, difficulty: e.difficulty, activity: e.activity,
    ...(e.mistake === undefined || e.outcome === 'correct' ? {} : { errors: [MISTAKE_CATEGORY[e.mistake]] }),
  }));
}

function dimensionStatus(observations: number, rate: number | null): DimensionStatus {
  const R = MASTERY_PROFILE_RULES;
  if (observations < R.minEvidence || rate === null) return 'insufficient-evidence';
  return rate >= R.secureRate ? 'secure' : rate < R.needsWorkRate ? 'needs-work' : 'developing';
}

function dimensions(items: readonly Item[]): { dims: DimensionEvidence[]; unclassified: number } {
  const acc = new Map<MasteryDimension, { s: number; n: number }>(MASTERY_DIMENSIONS.map((d) => [d, { s: 0, n: 0 }]));
  const add = (d: MasteryDimension, s: number) => { const a = acc.get(d)!; a.s += s; a.n += 1; };
  let unclassified = 0;
  let lastDay: number | null = null;
  let bestSuccess = 0;
  for (const it of items) {
    const independent = it.outcome === 'correct' && it.hintsUsed === 0;
    if (it.outcome === 'correct') for (const d of ['conceptual', 'procedural', 'calculation'] as const) add(d, independent ? 1 : 0.5);
    else {
      const ds = new Set(it.errs.map((c) => CATEGORY_DIMENSION[c]).filter((d): d is MasteryDimension => d !== null));
      if (ds.size === 0) unclassified++;
      for (const d of ds) if (d !== 'retention') add(d, 0);
    }
    // Retention: the first attempt after a gap, and recall errors.
    const afterGap = lastDay !== null && it.day - lastDay >= MASTERY_PROFILE_RULES.retentionGapDays;
    if (afterGap) add('retention', it.outcome === 'correct' && it.hintsUsed === 0 ? 1 : it.outcome === 'correct' ? 0.5 : 0);
    else if (it.outcome !== 'correct' && it.errs.includes('recall')) add('retention', 0);
    // Transfer: harder than any earlier independent success, or exam / mixed practice.
    const transferContext = it.activity === 'exam' || it.activity === 'mixed-practice' || (bestSuccess > 0 && it.difficulty > bestSuccess);
    if (transferContext) add('transfer', independent ? 1 : 0);
    if (independent) bestSuccess = Math.max(bestSuccess, it.difficulty);
    lastDay = it.day;
  }
  const dims = MASTERY_DIMENSIONS.map((d): DimensionEvidence => {
    const { s, n } = acc.get(d)!;
    const rate = n === 0 ? null : round(s / n);
    return { dimension: d, successes: round(s), observations: n, rate, status: dimensionStatus(n, rate) };
  });
  return { dims, unclassified };
}

function misconceptions(items: readonly Item[]): MisconceptionEvidence[] {
  const ids = [...new Set(items.flatMap((i) => (i.misconception === undefined ? [] : [i.misconception])))].sort();
  return ids.map((id) => {
    const hits = items.filter((i) => i.misconception === id);
    const last = hits[hits.length - 1]!;
    const lastIndex = items.lastIndexOf(last);
    const correctSince = items.slice(lastIndex + 1).filter((i) => i.outcome === 'correct' && i.hintsUsed === 0 && (last.subtopic === undefined || i.subtopic === undefined || i.subtopic === last.subtopic)).length;
    const state: MisconceptionState = correctSince >= MASTERY_PROFILE_RULES.correctedAfter ? 'corrected' : correctSince === 1 ? 'improving' : hits.length >= 2 ? 'repeated-active' : 'single-occurrence';
    return { id, occurrences: hits.length, lastSeen: last.at, correctSince, state };
  });
}

function calibration(items: readonly Item[]): CalibrationEvidence {
  const rated = items.filter((i) => i.confidence !== undefined);
  if (rated.length === 0) return { rated: 0, bias: null, brier: null, state: 'insufficient-evidence' };
  const bias = round(rated.reduce((s, i) => s + (i.confidence! - scoreOf(i.outcome)), 0) / rated.length);
  const brier = round(rated.reduce((s, i) => s + (i.confidence! - scoreOf(i.outcome)) ** 2, 0) / rated.length);
  const R = MASTERY_PROFILE_RULES;
  const state: CalibrationState = rated.length < R.minRated ? 'insufficient-evidence' : bias >= R.calibrationBias ? 'over-confident' : bias <= -R.calibrationBias ? 'under-confident' : 'well-calibrated';
  return { rated: rated.length, bias, brier, state };
}

function period(items: readonly Item[], today: number): PeriodSplit {
  const R = MASTERY_PROFILE_RULES;
  const cut = today - R.recentDays;
  const part = (xs: readonly Item[]) => ({ attempts: xs.length, accuracy: xs.length === 0 ? null : round(xs.reduce((s, i) => s + scoreOf(i.outcome), 0) / xs.length) });
  const recent = part(items.filter((i) => i.day > cut));
  const historical = part(items.filter((i) => i.day <= cut));
  let trend: Trend = 'insufficient-evidence';
  if (recent.attempts >= R.minPeriod && historical.attempts >= R.minPeriod) {
    const d = recent.accuracy! - historical.accuracy!;
    trend = d >= R.trendDelta ? 'improving' : d <= -R.trendDelta ? 'declining' : 'stable';
  }
  return { recent, historical, trend };
}

function subtopics(items: readonly Item[]): SubtopicEstimate[] {
  const names = [...new Set(items.flatMap((i) => (i.subtopic === undefined ? [] : [i.subtopic])))].sort();
  return names.map((subtopic) => {
    const xs = items.filter((i) => i.subtopic === subtopic);
    const score = xs.reduce((s, i) => s + scoreOf(i.outcome) * (i.hintsUsed === 0 ? 1 : 0.5), 0);
    const a = score + 1;
    const b = xs.length - score + 1;
    const estimate = round(a / (a + b));
    const uncertainty = round(Math.sqrt((a * b) / ((a + b) ** 2 * (a + b + 1))));
    return { subtopic, attempts: xs.length, score: round(score), estimate, uncertainty, status: xs.length < MASTERY_PROFILE_RULES.minEvidence ? 'insufficient-evidence' : 'estimated' };
  });
}

function recommend(p: Omit<TopicProfile, 'recommendations'>, gapDays: number): ProfileRecommendation[] {
  const out: ProfileRecommendation[] = [];
  const dim = (d: MasteryDimension) => p.dimensions.find((x) => x.dimension === d)!;
  const frac = (x: DimensionEvidence) => `${x.dimension}: ${x.successes} of ${x.observations} observations successful`;
  for (const m of p.misconceptions.filter((x) => x.state === 'repeated-active')) {
    out.push({ action: 'correct-misconception', target: m.id, evidence: [`seen in ${m.occurrences} of ${p.attempts} attempts`, `${m.correctSince} hint-free correct answers since it last appeared`],
      reasoning: 'The same misconception has appeared more than once and has not been followed by correct, unassisted work yet; practice that targets it directly usually helps most.' });
  }
  const c = dim('conceptual');
  if (c.status === 'needs-work') out.push({ action: 'rebuild-concept', target: 'conceptual', evidence: [frac(c)], reasoning: 'Most recorded mistakes are about the idea itself, so revisiting the concept comes before more drill.' });
  const pr = dim('procedural');
  if (pr.status === 'needs-work') out.push({ action: 'practise-method', target: 'procedural', evidence: [frac(pr)], reasoning: 'The idea seems understood more often than the method is carried out; worked-step practice targets the method.' });
  const ca = dim('calculation');
  if (ca.status === 'needs-work') {
    const unit = p.errorCounts.unit ?? 0;
    const arith = p.errorCounts.calculation ?? 0;
    if (unit > arith) out.push({ action: 'check-units', target: 'calculation', evidence: [frac(ca), `${unit} unit errors and ${arith} arithmetic errors in ${p.attempts} attempts`], reasoning: 'Mistakes are mostly in units rather than arithmetic, so a units check at each step is the targeted fix.' });
    else out.push({ action: 'practise-accuracy', target: 'calculation', evidence: [frac(ca)], reasoning: 'The method is usually right but the arithmetic slips; checking each line before moving on targets accuracy, not understanding.' });
  }
  const r = dim('retention');
  if (r.status === 'needs-work' || r.status === 'developing' || (gapDays >= MASTERY_PROFILE_RULES.retentionGapDays && p.dimensions.some((x) => x.dimension !== 'transfer' && x.successes > 0))) {
    out.push({ action: 'review-after-gap', target: 'retention', evidence: [`retention: ${r.successes} of ${r.observations} returns after a gap successful`, `${gapDays} days since this topic was last practised`],
      reasoning: gapDays >= MASTERY_PROFILE_RULES.retentionGapDays ? 'It has been a while since this topic was practised; a short review checks whether it is still fresh.' : 'Results after a break are weaker than results during practice; spaced review builds retention.' });
  }
  for (const s of p.subtopics.filter((x) => x.status === 'estimated' && x.estimate < MASTERY_PROFILE_RULES.needsWorkRate)) {
    out.push({ action: 'practise-method', target: `subtopic:${s.subtopic}`, evidence: [`${s.subtopic}: score ${s.score} of ${s.attempts} attempts (estimate ${pct(s.estimate)} ± ${pct(s.uncertainty)})`],
      reasoning: 'This part of the topic is weaker than the rest, so practice is aimed at it rather than the whole topic.' });
  }
  if (p.calibration.state === 'over-confident' || p.calibration.state === 'under-confident') {
    out.push({ action: 'check-confidence', target: 'calibration', evidence: [`${p.calibration.rated} rated answers, average confidence gap ${p.calibration.bias! > 0 ? '+' : ''}${pct(p.calibration.bias!)}`],
      reasoning: p.calibration.state === 'over-confident' ? 'Confidence has been higher than results; a quick unassisted check before moving on is worthwhile.' : 'Results are stronger than your confidence suggests; you may be ready for harder questions.' });
  }
  const t = dim('transfer');
  const core = [c, pr, ca];
  if (core.every((x) => x.status === 'secure') && t.status !== 'secure') {
    out.push({ action: 'try-harder-or-mixed', target: 'transfer', evidence: [...core.map(frac), `transfer: ${t.successes} of ${t.observations} harder, exam or mixed questions`], reasoning: 'Familiar questions are secure; harder or mixed questions check that the skill transfers.' });
  }
  if (out.length === 0) {
    if (core.some((x) => x.status === 'insufficient-evidence')) out.push({ action: 'gather-evidence', target: 'topic', evidence: core.map((x) => `${x.dimension}: ${x.observations} observations (at least ${MASTERY_PROFILE_RULES.minEvidence} needed)`), reasoning: 'There is not enough evidence yet to say anything either way; a few more questions will tell.' });
    else out.push({ action: 'maintain', target: 'topic', evidence: core.map(frac), reasoning: 'No weakness stands out; occasional mixed review keeps it fresh.' });
  }
  return out.slice(0, MASTERY_PROFILE_RULES.maxRecommendations);
}

export interface MasteryProfileOptions {
  /** 'YYYY-MM-DD' from the injected clock. */
  readonly today: string;
}

/** Per-topic multi-dimensional profiles, sorted by topic id. */
export function analyzeMasteryProfile(evidence: readonly EvidenceItem[], options: MasteryProfileOptions): readonly TopicProfile[] {
  if (typeof options !== 'object' || options === null) throw invalid('options');
  const today = dateToDay(options.today, 'today');
  if (!Array.isArray(evidence)) throw invalid('evidence');
  if (evidence.length > MASTERY_PROFILE_RULES.maxEvidence) throw tooMany('evidence', MASTERY_PROFILE_RULES.maxEvidence);
  const all = evidence.map(validate).filter((i) => i.outcome !== 'skipped' && i.day <= today);
  const unconfirmedBy = new Map<string, number>();
  for (const i of all) if (i.certainty === 'uncertain') unconfirmedBy.set(i.topicId, (unconfirmedBy.get(i.topicId) ?? 0) + 1);
  const items = all.filter((i) => i.certainty !== 'uncertain')
    .sort((a, b) => a.ms - b.ms || a.topicId.localeCompare(b.topicId) || (a.subtopic ?? '').localeCompare(b.subtopic ?? ''));
  const topics = [...new Set(items.map((i) => i.topicId))].sort();
  if (topics.length > MASTERY_PROFILE_RULES.maxTopics) throw tooMany('topics', MASTERY_PROFILE_RULES.maxTopics);
  return topics.map((topicId): TopicProfile => {
    const xs = items.filter((i) => i.topicId === topicId);
    const { dims, unclassified } = dimensions(xs);
    const errorCounts: Partial<Record<ErrorCategory, number>> = {};
    for (const i of xs) if (i.outcome !== 'correct') for (const c of i.errs) errorCounts[c] = (errorCounts[c] ?? 0) + 1;
    const base = { topicId, attempts: xs.length, unclassifiedErrors: unclassified, dimensions: dims, errorCounts, misconceptions: misconceptions(xs), calibration: calibration(xs), period: period(xs, today), subtopics: subtopics(xs) };
    const gapDays = today - xs[xs.length - 1]!.day;
    return { ...base, recommendations: recommend(base, gapDays), unconfirmed: unconfirmedBy.get(topicId) ?? 0 };
  });
}
