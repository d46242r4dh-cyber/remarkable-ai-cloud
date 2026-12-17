// Bounded, explainable spaced repetition (F29, Agent 4).
//
// A small SM-2 variant over whole UTC days:
//   again → relearn tomorrow, ease −0.20, lapse counted
//   hard  → interval × 1.2,    ease −0.15
//   good  → 1, 3, then interval × ease
//   easy  → 3, 6, then interval × ease × 1.3, ease +0.15
// Ease is clamped to [1.3, 2.8] and intervals to [1, 180] days. When a card is reviewed early,
// growth is based on the days actually elapsed, so early reviews cannot inflate intervals.
// State is plain integers and decimals; the same state and the same day always give the same
// schedule, independent of time zone, restarts or the machine's clock format.

import { invalid } from './errors.ts';

export type Grade = 'again' | 'hard' | 'good' | 'easy';
export const GRADES: readonly Grade[] = ['again', 'hard', 'good', 'easy'];

export interface SrsState {
  readonly ease: number;
  readonly intervalDays: number;
  readonly repetitions: number;
  readonly lapses: number;
  /** UTC day number when the card is next due. */
  readonly dueDay: number;
  readonly lastReviewDay: number | null;
}

export const SRS_BOUNDS = { minEase: 1.3, maxEase: 2.8, startEase: 2.5, minInterval: 1, maxInterval: 180 } as const;

export function newSrsState(today: number): SrsState {
  return { ease: SRS_BOUNDS.startEase, intervalDays: 0, repetitions: 0, lapses: 0, dueDay: today, lastReviewDay: null };
}

export function validateSrsState(v: unknown): SrsState {
  if (typeof v !== 'object' || v === null) throw invalid('srs');
  const r = v as Record<string, unknown>;
  const num = (x: unknown, lo: number, hi: number) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
  const int = (x: unknown, lo: number, hi: number) => Number.isSafeInteger(x) && (x as number) >= lo && (x as number) <= hi;
  if (!num(r.ease, SRS_BOUNDS.minEase, SRS_BOUNDS.maxEase) || !int(r.intervalDays, 0, SRS_BOUNDS.maxInterval) ||
    !int(r.repetitions, 0, 100_000) || !int(r.lapses, 0, 100_000) || !int(r.dueDay, 0, 10_000_000) ||
    !(r.lastReviewDay === null || int(r.lastReviewDay, 0, 10_000_000))) throw invalid('srs');
  return { ease: r.ease as number, intervalDays: r.intervalDays as number, repetitions: r.repetitions as number, lapses: r.lapses as number, dueDay: r.dueDay as number, lastReviewDay: r.lastReviewDay as number | null };
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round2 = (n: number) => Math.round(n * 100) / 100;

export interface ReviewResult { readonly state: SrsState; readonly explanation: string }

export function reviewCard(state: SrsState, grade: Grade, today: number): ReviewResult {
  if (!GRADES.includes(grade)) throw invalid('grade');
  if (!Number.isSafeInteger(today) || today < 0) throw invalid('today');
  if (state.lastReviewDay !== null && today < state.lastReviewDay) throw invalid('today (before last review)');
  const elapsed = state.lastReviewDay === null ? 0 : today - state.lastReviewDay;
  const early = state.lastReviewDay !== null && today < state.dueDay;
  const base = early ? Math.max(1, elapsed) : Math.max(1, state.intervalDays);
  let ease = state.ease;
  let interval: number;
  let reps = state.repetitions;
  let lapses = state.lapses;
  let why: string;
  switch (grade) {
    case 'again':
      ease -= 0.2; interval = 1; reps = 0; lapses++;
      why = 'Forgotten: the card returns tomorrow and its interval restarts.';
      break;
    case 'hard':
      ease -= 0.15; interval = reps === 0 ? 1 : Math.round(base * 1.2); reps++;
      why = 'Recalled with difficulty: the interval grows slowly.';
      break;
    case 'good':
      interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.round(base * ease); reps++;
      why = 'Recalled: the interval grows by the card’s ease factor.';
      break;
    case 'easy':
      ease += 0.15; interval = reps === 0 ? 3 : reps === 1 ? 6 : Math.round(base * ease * 1.3); reps++;
      why = 'Recalled easily: the interval grows faster.';
      break;
  }
  ease = round2(clamp(ease, SRS_BOUNDS.minEase, SRS_BOUNDS.maxEase));
  interval = clamp(interval, SRS_BOUNDS.minInterval, SRS_BOUNDS.maxInterval);
  if (early && grade !== 'again') why += ' Reviewed early, so growth uses the days actually elapsed.';
  return {
    state: { ease, intervalDays: interval, repetitions: reps, lapses, dueDay: today + interval, lastReviewDay: today },
    explanation: `${why} Next review in ${interval} day${interval === 1 ? '' : 's'}.`,
  };
}

/** Days overdue (negative when not yet due). */
export function overdueDays(state: SrsState, today: number): number {
  return today - state.dueDay;
}
