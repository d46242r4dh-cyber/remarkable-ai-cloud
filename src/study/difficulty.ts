// Adaptive difficulty engine (F21, Agent 4). Deterministic and explainable.
//
// Proficiency per topic is a Beta posterior over recency-weighted attempt credit:
//   credit: correct = 1 (reduced by the hint penalty), partially-correct = 0.5, incorrect = 0;
//   skipped attempts carry no evidence.
// The posterior mean is the mastery estimate; its standard deviation is the uncertainty.
//
// Rules (all thresholds configurable within SAFE_BOUNDS):
// - Never change difficulty on a single answer: promotion needs at least `minEvidence`
//   attempts, demotion needs `repeatedMistakes` (≥ 2) consecutive mistakes or sufficient
//   evidence of low mastery.
// - Promotion also needs low uncertainty, enough recent successes at the current level, low
//   hint dependence and no mistake on the latest attempt.
// - Completion time is never used as evidence of understanding.
// Every recommendation carries plain-language reasons.

import type { Curriculum } from './curriculum.ts';
import { invalid } from './errors.ts';
import type { LearningEvent } from './memory.ts';

export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';
export const LEVELS: readonly DifficultyLevel[] = ['beginner', 'intermediate', 'advanced'];

export interface DifficultyConfig {
  /** Pseudo-observations of the prior (how much evidence it takes to move the estimate). */
  readonly priorStrength: number;
  /** Prior mastery before any evidence. */
  readonly priorMastery: number;
  /** Attempts required before difficulty may increase or low mastery may be concluded. */
  readonly minEvidence: number;
  readonly promoteMastery: number;
  readonly demoteMastery: number;
  /** Maximum posterior standard deviation allowed for a promotion. */
  readonly maxUncertaintyToPromote: number;
  /** Consecutive mistakes that reduce difficulty. */
  readonly repeatedMistakes: number;
  /** Most recent attempts considered for streaks and hint dependence. */
  readonly recentWindow: number;
  /** Weight multiplier per older attempt (1 = no recency weighting). */
  readonly decay: number;
  /** Credit removed from a correct answer that needed hints (scaled by hints, capped at 2). */
  readonly hintPenalty: number;
}

export const DEFAULT_DIFFICULTY_CONFIG: DifficultyConfig = {
  priorStrength: 2, priorMastery: 0.5, minEvidence: 4, promoteMastery: 0.75, demoteMastery: 0.45,
  maxUncertaintyToPromote: 0.2, repeatedMistakes: 2, recentWindow: 6, decay: 0.9, hintPenalty: 0.3,
};

export const SAFE_BOUNDS: { readonly [K in keyof DifficultyConfig]: readonly [number, number] } = {
  priorStrength: [1, 10], priorMastery: [0.2, 0.8], minEvidence: [3, 20], promoteMastery: [0.6, 0.95],
  demoteMastery: [0.2, 0.6], maxUncertaintyToPromote: [0.05, 0.3], repeatedMistakes: [2, 6],
  recentWindow: [3, 20], decay: [0.5, 1], hintPenalty: [0, 0.6],
};

/** Merges overrides into the defaults; rejects values outside SAFE_BOUNDS or inconsistent ones. */
export function difficultyConfig(overrides: Partial<DifficultyConfig> = {}): DifficultyConfig {
  const out: Record<string, number> = { ...DEFAULT_DIFFICULTY_CONFIG };
  for (const [k, v] of Object.entries(overrides)) {
    const bounds = SAFE_BOUNDS[k as keyof DifficultyConfig];
    if (bounds === undefined) throw invalid(`difficultyConfig.${k}`);
    if (typeof v !== 'number' || !Number.isFinite(v) || v < bounds[0] || v > bounds[1]) throw invalid(`difficultyConfig.${k}`);
    out[k] = v;
  }
  for (const k of ['minEvidence', 'repeatedMistakes', 'recentWindow']) if (!Number.isInteger(out[k])) throw invalid(`difficultyConfig.${k}`);
  if (out.demoteMastery! >= out.promoteMastery!) throw invalid('difficultyConfig.demoteMastery');
  return out as unknown as DifficultyConfig;
}

export interface TopicEstimate {
  readonly topicId: string;
  readonly attempts: number;
  readonly mastery: number;
  readonly uncertainty: number;
  readonly evidence: 'none' | 'limited' | 'sufficient';
  readonly lastAt: string | null;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

function credit(e: LearningEvent, cfg: DifficultyConfig): number | null {
  switch (e.outcome) {
    case 'skipped': return null;
    case 'incorrect': return 0;
    case 'partially-correct': return 0.5;
    case 'correct': return 1 - cfg.hintPenalty * Math.min(e.hintsUsed, 2) / 2;
  }
}

/** Mastery estimate for one topic from its events (oldest first). */
export function estimateTopic(topicId: string, events: readonly LearningEvent[], cfg: DifficultyConfig = DEFAULT_DIFFICULTY_CONFIG): TopicEstimate {
  const own = events.filter((e) => e.topicId === topicId);
  const scored = own.map((e) => credit(e, cfg)).filter((c): c is number => c !== null);
  let a = cfg.priorStrength * cfg.priorMastery;
  let b = cfg.priorStrength * (1 - cfg.priorMastery);
  scored.forEach((c, i) => {
    const w = cfg.decay ** (scored.length - 1 - i);
    a += w * c;
    b += w * (1 - c);
  });
  const n = a + b;
  return {
    topicId,
    attempts: scored.length,
    mastery: round(a / n),
    uncertainty: round(Math.sqrt((a * b) / (n * n * (n + 1)))),
    evidence: scored.length === 0 ? 'none' : scored.length < cfg.minEvidence ? 'limited' : 'sufficient',
    lastAt: own.length === 0 ? null : own[own.length - 1]!.at,
  };
}

export function estimateAll(events: readonly LearningEvent[], cfg: DifficultyConfig = DEFAULT_DIFFICULTY_CONFIG): readonly TopicEstimate[] {
  return [...new Set(events.map((e) => e.topicId))].sort().map((t) => estimateTopic(t, events, cfg));
}

export function levelOfDifficulty(d: number): DifficultyLevel {
  return d <= 2 ? 'beginner' : d === 3 ? 'intermediate' : 'advanced';
}

/** Representative item difficulty (1..5) for a level. */
export function difficultyOfLevel(level: DifficultyLevel): 2 | 3 | 4 {
  return level === 'beginner' ? 2 : level === 'intermediate' ? 3 : 4;
}

export interface DifficultyRecommendation {
  readonly topicId: string;
  readonly level: DifficultyLevel;
  /** Suggested item difficulty 1..5. */
  readonly difficulty: number;
  readonly change: 'increase' | 'decrease' | 'hold';
  readonly reasons: readonly string[];
  readonly estimate: TopicEstimate;
}

/**
 * Recommends the next difficulty for a topic. `current` defaults to the level of the latest
 * attempt, or to `startLevel` (beginner unless the learner's preference says otherwise).
 */
export function recommendDifficulty(topicId: string, events: readonly LearningEvent[], options: {
  readonly config?: DifficultyConfig;
  readonly current?: DifficultyLevel;
  readonly startLevel?: DifficultyLevel;
} = {}): DifficultyRecommendation {
  const cfg = options.config ?? DEFAULT_DIFFICULTY_CONFIG;
  const own = events.filter((e) => e.topicId === topicId && e.outcome !== 'skipped');
  const estimate = estimateTopic(topicId, events, cfg);
  const current = options.current ?? (own.length > 0 ? levelOfDifficulty(own[own.length - 1]!.difficulty) : (options.startLevel ?? 'beginner'));
  const idx = LEVELS.indexOf(current);
  const reasons: string[] = [];
  const result = (change: 'increase' | 'decrease' | 'hold', level: DifficultyLevel): DifficultyRecommendation =>
    ({ topicId, level, difficulty: difficultyOfLevel(level), change, reasons, estimate });

  if (own.length === 0) {
    reasons.push('No attempts recorded for this topic yet, so the starting level is used.');
    return result('hold', current);
  }

  let trailing = 0;
  for (let i = own.length - 1; i >= 0 && own[i]!.outcome === 'incorrect'; i--) trailing++;
  const recent = own.slice(-cfg.recentWindow);
  const mastery = `${Math.round(estimate.mastery * 100)}%`;

  if (trailing >= cfg.repeatedMistakes) {
    reasons.push(`The last ${trailing} attempts were incorrect (threshold ${cfg.repeatedMistakes}).`);
    if (idx === 0) { reasons.push('Already at the beginner level: review prerequisites and worked examples instead.'); return result('hold', current); }
    reasons.push('Difficulty is reduced one level to rebuild confidence with the method.');
    return result('decrease', LEVELS[idx - 1]!);
  }
  if (estimate.evidence === 'sufficient' && estimate.mastery < cfg.demoteMastery) {
    reasons.push(`Estimated mastery ${mastery} is below ${Math.round(cfg.demoteMastery * 100)}% across ${estimate.attempts} attempts.`);
    if (idx === 0) { reasons.push('Already at the beginner level: more guided practice is recommended.'); return result('hold', current); }
    return result('decrease', LEVELS[idx - 1]!);
  }

  if (estimate.evidence !== 'sufficient') {
    reasons.push(`Only ${estimate.attempts} of the ${cfg.minEvidence} attempts needed before changing difficulty; one answer is not enough evidence.`);
    return result('hold', current);
  }
  const atLevel = recent.filter((e) => e.outcome === 'correct' && LEVELS.indexOf(levelOfDifficulty(e.difficulty)) >= idx).length;
  const neededAtLevel = Math.ceil(cfg.minEvidence / 2);
  const hinted = recent.filter((e) => e.hintsUsed > 0).length / recent.length;
  const blockers: string[] = [];
  if (estimate.mastery < cfg.promoteMastery) blockers.push(`estimated mastery ${mastery} is below the ${Math.round(cfg.promoteMastery * 100)}% needed to advance`);
  if (estimate.uncertainty > cfg.maxUncertaintyToPromote) blockers.push('the estimate is still uncertain');
  if (atLevel < neededAtLevel) blockers.push(`${atLevel} of ${neededAtLevel} recent correct answers are at the current level`);
  if (hinted >= 0.5) blockers.push('half or more of the recent attempts needed hints');
  if (own[own.length - 1]!.outcome !== 'correct') blockers.push('the latest attempt was not fully correct');
  if (blockers.length > 0) {
    reasons.push(`Holding at ${current}: ${blockers.join('; ')}.`);
    return result('hold', current);
  }
  if (idx === LEVELS.length - 1) {
    reasons.push(`Mastery ${mastery} is demonstrated at the advanced level; try transfer or mixed-topic questions.`);
    return result('hold', current);
  }
  reasons.push(`Demonstrated understanding: mastery ${mastery} over ${estimate.attempts} attempts, with ${atLevel} recent correct answers at the ${current} level and little hint use.`);
  reasons.push('Completion time was not considered.');
  return result('increase', LEVELS[idx + 1]!);
}

export interface PrerequisiteRecommendation {
  readonly topicId: string;
  readonly forTopic: string;
  readonly reason: string;
}

/**
 * Prerequisites worth reviewing for a topic: those with insufficient evidence or with
 * estimated mastery below the promotion threshold. Nearest prerequisites first.
 */
export function recommendPrerequisites(topicId: string, curriculum: Curriculum, events: readonly LearningEvent[], cfg: DifficultyConfig = DEFAULT_DIFFICULTY_CONFIG): readonly PrerequisiteRecommendation[] {
  const out: PrerequisiteRecommendation[] = [];
  for (const p of curriculum.allPrerequisites(topicId).slice(0, 10)) {
    const est = estimateTopic(p, events, cfg);
    if (est.evidence === 'none') out.push({ topicId: p, forTopic: topicId, reason: 'Prerequisite with no recorded practice yet.' });
    else if (est.mastery < cfg.promoteMastery) out.push({ topicId: p, forTopic: topicId, reason: `Prerequisite with estimated mastery ${Math.round(est.mastery * 100)}%.` });
  }
  return out;
}

/** Topics whose evidence shows they need more practice (sufficient evidence, mastery below promotion). */
export function topicsNeedingPractice(events: readonly LearningEvent[], cfg: DifficultyConfig = DEFAULT_DIFFICULTY_CONFIG): readonly TopicEstimate[] {
  return estimateAll(events, cfg).filter((e) => e.evidence !== 'none' && e.attempts >= 2 && e.mastery < cfg.promoteMastery)
    .sort((a, b) => a.mastery - b.mastery || (a.topicId < b.topicId ? -1 : 1));
}
