// Mastery and gap intelligence (Agent 4, batch 3 part E). Pure, deterministic and explainable.
//
// Evidence status (never a judgement of the learner):
//   demonstrated          enough INDEPENDENT (hint-free) correct work, on more than one question
//                         and more than one day, recent accuracy high, consistent, not stale.
//   estimated             enough attempts for an estimate, but not enough to call it demonstrated.
//   insufficient-evidence a few attempts only: nothing is concluded either way. One correct answer
//                         is never mastery; one incorrect answer is never inability.
//   not-yet-studied       no scored attempt at all.
//
// Speed is never used: events carry no duration and nothing here infers ability from time.
// Every result carries the signals and the plain reasons behind the recommendation; ordering is a
// fixed rule table, then topic id, so the same history always gives the same output.

import { DAY_MS, dateToDay, parseInstant } from './clock.ts';
import type { Curriculum } from './curriculum.ts';
import type { DifficultyConfig } from './difficulty.ts';
import { DEFAULT_DIFFICULTY_CONFIG, estimateTopic } from './difficulty.ts';
import { invalid } from './errors.ts';
import type { LearningEvent, MistakeKind } from './memory.ts';

export type MasteryStatus = 'demonstrated' | 'estimated' | 'insufficient-evidence' | 'not-yet-studied';

export type MasteryAction =
  | 'learn-prerequisites-first' | 'misconception-practice' | 'prerequisite-review' | 'spaced-review'
  | 'confirm-with-mixed-practice' | 'gather-evidence' | 'targeted-practice' | 'unassisted-confirmation'
  | 'transfer-practice' | 'maintain' | 'learn-new';

export interface MasterySignals {
  readonly attempts: number;
  readonly independentCorrect: number;
  readonly distinctQuestions: number;
  readonly distinctDays: number;
  /** Accuracy over the recent window (partially-correct counts half); null without attempts. */
  readonly recentAccuracy: number | null;
  readonly daysSinceLast: number | null;
  /** Was secure once, but has not been practised for `forgetAfterDays` or more. */
  readonly possiblyForgotten: boolean;
  /** Recent results flip between right and wrong often enough that no conclusion is safe. */
  readonly inconsistent: boolean;
  /** Most frequent recent mistake kind when it repeats (≥ 2 in the window), else null. */
  readonly repeatedMistake: MistakeKind | null;
  /** The latest scored attempt was wrong and nothing correct followed it. */
  readonly unresolved: boolean;
  /** Mistakes later corrected (incorrect → correct on the same question, or the next attempt). */
  readonly corrections: number;
  /** Correct, hint-free work at a harder difficulty than earlier work, or under exam conditions. */
  readonly transfer: boolean;
  /** Prerequisites that are not demonstrated (ids, nearest first). */
  readonly prerequisiteGaps: readonly string[];
  /** Learner-reported confidence when supplied (0..1), else null. Used only to flag mismatches. */
  readonly confidence: number | null;
  readonly confidenceMismatch: 'over-confident' | 'under-confident' | null;
}

export interface TopicMastery {
  readonly topicId: string;
  readonly status: MasteryStatus;
  /** Posterior mean (0..1) or null when not yet studied; an estimate, not a grade. */
  readonly estimate: number | null;
  readonly uncertainty: number | null;
  readonly signals: MasterySignals;
  readonly action: MasteryAction;
  /** Plain reasons, most important first. */
  readonly reasons: readonly string[];
  /** Position in the deterministic rule table (lower first). */
  readonly rank: number;
}

export interface MasteryOptions {
  /** 'YYYY-MM-DD' (from the injected clock). */
  readonly today: string;
  readonly curriculum?: Curriculum;
  /** Topics to report; default: every topic with events plus their prerequisites. */
  readonly topics?: readonly string[];
  /** Learner self-ratings per topic (0..1), optional. */
  readonly confidence?: Readonly<Record<string, number>>;
  readonly config?: DifficultyConfig;
  readonly forgetAfterDays?: number;
  readonly window?: number;
}

export const MASTERY_RULES = {
  demonstrate: { independentCorrect: 3, distinctDays: 2, distinctQuestions: 2, recentAccuracy: 0.8 },
  minForEstimate: 3,
  forgetAfterDays: 30,
  window: 6,
  inconsistentSwitches: 3,
  maxTopics: 400,
} as const;

const ACTION_RANK: readonly MasteryAction[] = [
  'learn-prerequisites-first', 'misconception-practice', 'prerequisite-review', 'spaced-review',
  'confirm-with-mixed-practice', 'targeted-practice', 'gather-evidence', 'unassisted-confirmation',
  'transfer-practice', 'learn-new', 'maintain',
];

const dayOf = (iso: string): number => Math.floor(parseInstant(iso, 'event.at') / DAY_MS);
const round = (n: number) => Math.round(n * 1000) / 1000;
const scoreOf = (e: LearningEvent) => (e.outcome === 'correct' ? 1 : e.outcome === 'partially-correct' ? 0.5 : 0);

interface Raw { readonly signals: Omit<MasterySignals, 'prerequisiteGaps' | 'confidence' | 'confidenceMismatch'>; readonly status: MasteryStatus; readonly estimate: number | null; readonly uncertainty: number | null }

function rawTopic(topicId: string, all: readonly LearningEvent[], o: { today: number; cfg: DifficultyConfig; forget: number; window: number }): Raw {
  const events = all.filter((e) => e.topicId === topicId && e.outcome !== 'skipped');
  const R = MASTERY_RULES.demonstrate;
  if (events.length === 0) {
    return {
      status: 'not-yet-studied', estimate: null, uncertainty: null,
      signals: { attempts: 0, independentCorrect: 0, distinctQuestions: 0, distinctDays: 0, recentAccuracy: null, daysSinceLast: null, possiblyForgotten: false, inconsistent: false, repeatedMistake: null, unresolved: false, corrections: 0, transfer: false },
    };
  }
  const independent = events.filter((e) => e.outcome === 'correct' && e.hintsUsed === 0);
  const keys = new Set(independent.map((e, i) => e.questionKey ?? `anon-${i}`));
  const days = new Set(independent.map((e) => dayOf(e.at)));
  const recent = events.slice(-o.window);
  const recentAccuracy = round(recent.reduce((s, e) => s + scoreOf(e), 0) / recent.length);
  const last = events[events.length - 1]!;
  const daysSinceLast = Math.max(0, o.today - dayOf(last.at));
  let switches = 0;
  for (let i = 1; i < recent.length; i++) if ((scoreOf(recent[i]!) >= 0.5) !== (scoreOf(recent[i - 1]!) >= 0.5)) switches++;
  const inconsistent = recent.length >= 4 && switches >= MASTERY_RULES.inconsistentSwitches;
  const mistakeCounts = new Map<MistakeKind, number>();
  for (const e of recent) if (e.outcome === 'incorrect' && e.mistake !== undefined && e.mistake !== 'unknown') mistakeCounts.set(e.mistake, (mistakeCounts.get(e.mistake) ?? 0) + 1);
  const repeated = [...mistakeCounts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  let corrections = 0;
  for (let i = 0; i < events.length; i++) {
    if (events[i]!.outcome !== 'incorrect') continue;
    const k = events[i]!.questionKey;
    const later = events.slice(i + 1).find((e) => k === undefined || e.questionKey === undefined || e.questionKey === k);
    if (later !== undefined && later.outcome === 'correct') corrections++;
  }
  const unresolved = last.outcome === 'incorrect';
  let maxDifficultyBefore = 0;
  let transfer = false;
  for (const e of events) {
    const independentOk = e.outcome === 'correct' && e.hintsUsed === 0;
    if (independentOk && (e.activity === 'exam' || (maxDifficultyBefore > 0 && e.difficulty > maxDifficultyBefore))) transfer = true;
    maxDifficultyBefore = Math.max(maxDifficultyBefore, e.difficulty);
  }
  const wasSecure = independent.length >= R.independentCorrect && days.size >= R.distinctDays;
  const possiblyForgotten = wasSecure && daysSinceLast >= o.forget;
  const est = estimateTopic(topicId, events, o.cfg);
  const meetsDemonstrated = independent.length >= R.independentCorrect && days.size >= R.distinctDays && keys.size >= R.distinctQuestions &&
    recentAccuracy >= R.recentAccuracy && !inconsistent && !possiblyForgotten && !unresolved;
  const status: MasteryStatus = meetsDemonstrated ? 'demonstrated' : events.length >= MASTERY_RULES.minForEstimate ? 'estimated' : 'insufficient-evidence';
  return {
    status, estimate: est.mastery, uncertainty: est.uncertainty,
    signals: { attempts: events.length, independentCorrect: independent.length, distinctQuestions: keys.size, distinctDays: days.size, recentAccuracy, daysSinceLast, possiblyForgotten, inconsistent, repeatedMistake: repeated === undefined ? null : repeated[0], unresolved, corrections, transfer },
  };
}

function decide(raw: Raw, s: MasterySignals): { action: MasteryAction; reasons: string[] } {
  const reasons: string[] = [];
  const gaps = s.prerequisiteGaps.length;
  if (raw.status === 'not-yet-studied') {
    if (gaps > 0) return { action: 'learn-prerequisites-first', reasons: [`Not studied yet, and ${gaps} prerequisite topic(s) are not secure yet.`] };
    return { action: 'learn-new', reasons: ['Not studied yet; its prerequisites are secure or it has none.'] };
  }
  if (s.unresolved && s.repeatedMistake !== null) return { action: 'misconception-practice', reasons: [`The same kind of mistake (${s.repeatedMistake}) keeps recurring and the latest attempt is not yet corrected.`] };
  if (gaps > 0 && raw.status !== 'demonstrated') return { action: 'prerequisite-review', reasons: [`${gaps} prerequisite topic(s) are not secure; reviewing them first usually helps.`] };
  if (s.possiblyForgotten) return { action: 'spaced-review', reasons: [`Secure before, but not practised for ${s.daysSinceLast} days; a short review checks whether it is still fresh.`] };
  if (s.inconsistent) return { action: 'confirm-with-mixed-practice', reasons: ['Recent results go back and forth, so no conclusion is safe yet; a few mixed questions will settle it.'] };
  if (raw.status === 'insufficient-evidence') {
    reasons.push(`Only ${s.attempts} attempt(s) so far: too few to conclude anything${s.unresolved ? ' (one wrong answer does not mean the topic is out of reach)' : ''}.`);
    return { action: 'gather-evidence', reasons };
  }
  if (raw.status === 'estimated') {
    if ((raw.estimate ?? 0) < 0.6 || s.unresolved) return { action: 'targeted-practice', reasons: [`Estimated mastery ${Math.round((raw.estimate ?? 0) * 100)}% with ${s.attempts} attempts${s.unresolved ? '; the latest mistake is not corrected yet' : ''}.`] };
    const missing: string[] = [];
    const R = MASTERY_RULES.demonstrate;
    if (s.independentCorrect < R.independentCorrect) missing.push(`${R.independentCorrect - s.independentCorrect} more correct answer(s) without hints`);
    if (s.distinctDays < R.distinctDays) missing.push('success on another day');
    if (s.distinctQuestions < R.distinctQuestions) missing.push('a different question');
    return { action: 'unassisted-confirmation', reasons: [`Looks promising (estimate ${Math.round((raw.estimate ?? 0) * 100)}%); to call it demonstrated it still needs ${missing.length === 0 ? 'higher recent accuracy' : missing.join(', ')}.`] };
  }
  if (!s.transfer) return { action: 'transfer-practice', reasons: ['Demonstrated on familiar questions; a harder or mixed question checks that it transfers.'] };
  return { action: 'maintain', reasons: ['Demonstrated, including on harder or exam-style questions; occasional review keeps it fresh.'] };
}

/** Per-topic evidence status, signals and an explainable, deterministic next action. */
export function analyzeMastery(events: readonly LearningEvent[], options: MasteryOptions): readonly TopicMastery[] {
  if (typeof options !== 'object' || options === null) throw invalid('options');
  const today = dateToDay(options.today, 'today');
  if (!Array.isArray(events)) throw invalid('events');
  const cfg = options.config ?? DEFAULT_DIFFICULTY_CONFIG;
  const forget = options.forgetAfterDays ?? MASTERY_RULES.forgetAfterDays;
  const window = options.window ?? MASTERY_RULES.window;
  if (!Number.isInteger(forget) || forget < 1 || forget > 365) throw invalid('forgetAfterDays');
  if (!Number.isInteger(window) || window < 3 || window > 20) throw invalid('window');
  const sorted = [...events].sort((a, b) => parseInstant(a.at, 'event.at') - parseInstant(b.at, 'event.at') || a.topicId.localeCompare(b.topicId));
  const cur = options.curriculum;
  const base = options.topics ?? [...new Set(sorted.map((e) => e.topicId))];
  const ids = new Set<string>(base);
  if (cur !== undefined) for (const t of base) for (const p of cur.allPrerequisites(t)) ids.add(p);
  const topics = [...ids].sort().slice(0, MASTERY_RULES.maxTopics);
  const o = { today, cfg, forget, window };
  const raws = new Map(topics.map((t) => [t, rawTopic(t, sorted, o)]));
  const statusOf = (t: string) => (raws.get(t) ?? rawTopic(t, sorted, o)).status;

  const out = topics.map((topicId): TopicMastery => {
    const raw = raws.get(topicId)!;
    const prerequisiteGaps = cur === undefined ? [] : cur.allPrerequisites(topicId).filter((p) => statusOf(p) !== 'demonstrated');
    const c = options.confidence?.[topicId];
    const confidence = typeof c === 'number' && Number.isFinite(c) && c >= 0 && c <= 1 ? c : null;
    let confidenceMismatch: MasterySignals['confidenceMismatch'] = null;
    if (confidence !== null && raw.estimate !== null && raw.status !== 'insufficient-evidence') {
      if (confidence - raw.estimate >= 0.35) confidenceMismatch = 'over-confident';
      else if (raw.estimate - confidence >= 0.35) confidenceMismatch = 'under-confident';
    }
    const signals: MasterySignals = { ...raw.signals, prerequisiteGaps, confidence, confidenceMismatch };
    const { action, reasons } = decide(raw, signals);
    if (signals.corrections > 0) reasons.push(`${signals.corrections} earlier mistake(s) were later corrected.`);
    if (confidenceMismatch === 'over-confident') reasons.push('Your confidence is higher than the evidence so far; a quick unassisted check is worthwhile.');
    if (confidenceMismatch === 'under-confident') reasons.push('The evidence is stronger than your confidence suggests.');
    return { topicId, status: raw.status, estimate: raw.estimate, uncertainty: raw.uncertainty, signals, action, reasons, rank: ACTION_RANK.indexOf(action) };
  });
  return out.sort((a, b) => a.rank - b.rank || a.topicId.localeCompare(b.topicId));
}
