// Personalized multi-exam planning (Agent 4, batch 3 part F). Pure and deterministic.
//
// - Several subjects and several exams at once. Each topic is attached to its nearest
//   upcoming exam that includes it; urgency rises as that exam approaches.
// - The user's time per day (or per weekday), their priorities and exam weights shape the plan.
// - Prerequisites first: a topic whose prerequisite is also in the plan is not scheduled
//   before that prerequisite has had a block.
// - Workload balancing: per-topic and per-subject daily caps, and a cool-down so one topic
//   is not studied on consecutive days unless its exam is close.
// - Spaced-repetition review and interleaved mixed review blocks are included.
// - Missed sessions are carried forward by `reschedulePlan` (catch-up), never silently dropped:
//   work that no longer fits before an exam is listed in `unscheduled` with a reason.
// - `planProgress` summarises completed vs planned work.
// - Advisory only: no calendar, reminders, background processes or notifications.

import type { Subject } from '../contracts/index.ts';
import { dayToIso } from './clock.ts';
import { invalid, tooMany } from './errors.ts';
import type { CardForecast, TopicDemand } from './revision.ts';
import { topicScore } from './revision.ts';
import { clampInt, clampNumber, cleanLabel, requireId } from './text.ts';

export interface ExamTarget {
  readonly id: string;
  readonly title: string;
  /** UTC day number of the exam. */
  readonly day: number;
  readonly topics: readonly string[];
  /** 3 = most important. */
  readonly weight?: 1 | 2 | 3;
}

export type ScheduleActivity = 'learn' | 'practice' | 'prerequisite-review' | 'flashcard-review' | 'mixed-review' | 'practice-exam' | 'catch-up';

export interface ScheduleBlock {
  /** Stable id within a plan: `<day>-<index>`. */
  readonly id: string;
  readonly day: number;
  readonly date: string;
  readonly activity: ScheduleActivity;
  readonly minutes: number;
  readonly title: string;
  readonly reason: string;
  readonly topicId?: string;
  readonly subject?: Subject;
  readonly examId?: string;
  readonly topics?: readonly string[];
  readonly cards?: number;
}

export interface ScheduleDay { readonly day: number; readonly date: string; readonly capacity: number; readonly planned: number; readonly blocks: readonly ScheduleBlock[] }

export interface UnscheduledWork { readonly topicId: string; readonly examId?: string; readonly minutes: number; readonly reason: string }

export interface SchedulePlan {
  readonly startDay: number;
  readonly endDay: number;
  readonly days: readonly ScheduleDay[];
  /** Per-topic explanation of its share of the plan. */
  readonly priorities: readonly { readonly topicId: string; readonly title: string; readonly examId: string | null; readonly score: number; readonly minutes: number; readonly reasons: readonly string[] }[];
  readonly unscheduled: readonly UnscheduledWork[];
  readonly warnings: readonly string[];
  readonly notice: string;
}

export interface ScheduleInput {
  readonly today: number;
  readonly topics: readonly TopicDemand[];
  readonly exams?: readonly ExamTarget[];
  /** Minutes available per day, or per weekday (0 = Sunday). */
  readonly minutesPerDay: number | readonly number[];
  /** Days to plan when there is no exam (default 7). Capped by the last exam otherwise. */
  readonly horizonDays?: number;
  readonly blockMinutes?: number;
  readonly forecast?: readonly CardForecast[];
  readonly cardMinutes?: number;
  /** Extra minutes per topic to place first (catch-up from missed blocks). */
  readonly carryOver?: Readonly<Record<string, number>>;
  /** Interleaved mixed review every N days (0 = never; default 3). */
  readonly mixedEvery?: number;
  /** Availability for specific days (day number → minutes), overriding minutesPerDay: holidays, busy days, changed plans. */
  readonly availabilityOverrides?: Readonly<Record<number, number>>;
  /** Optional cap on study minutes per day below availability (a sustainable workload). */
  readonly workloadLimit?: number;
}

export const SCHEDULE_LIMITS = { exams: 8, topicsPerExam: 40, horizonDays: 90, topics: 60, blocksPerDay: 12 } as const;
const NOTICE = 'Advisory plan only: nothing is added to a calendar, no reminders or notifications are created and nothing runs in the background.';
const SUBJECT_SHARE = 0.6;

function weekdayCapacity(minutes: number | readonly number[], day: number): number {
  if (typeof minutes === 'number') return minutes;
  return minutes[(day + 4) % 7]!; // 1970-01-01 was a Thursday
}

function validateOverrides(o: unknown): Map<number, number> {
  if (o === undefined) return new Map();
  if (typeof o !== 'object' || o === null || Array.isArray(o)) throw invalid('availabilityOverrides');
  const entries = Object.entries(o as Record<string, unknown>);
  if (entries.length > SCHEDULE_LIMITS.horizonDays * 2) throw tooMany('availabilityOverrides', SCHEDULE_LIMITS.horizonDays * 2);
  return new Map(entries.map(([k, v]) => { if (!/^\d{1,8}$/.test(k)) throw invalid('availabilityOverrides'); return [Number(k), clampInt(v, 'availabilityOverrides', 0, 480)]; }));
}

/** Capacity of a day for an input (overrides, weekday availability and the workload limit). */
export function dayCapacity(input: Pick<ScheduleInput, 'minutesPerDay' | 'availabilityOverrides' | 'workloadLimit'>, day: number): number {
  const o = input.availabilityOverrides?.[day];
  return Math.min(o ?? weekdayCapacity(input.minutesPerDay, day), input.workloadLimit ?? 480);
}

function validateExams(exams: readonly ExamTarget[], today: number): ExamTarget[] {
  if (!Array.isArray(exams)) throw invalid('exams');
  if (exams.length > SCHEDULE_LIMITS.exams) throw tooMany('exams', SCHEDULE_LIMITS.exams);
  const ids = new Set<string>();
  return exams.map((e) => {
    if (typeof e !== 'object' || e === null) throw invalid('exam');
    const id = requireId(e.id, 'exam.id');
    if (ids.has(id)) throw invalid('exam.id (duplicate)');
    ids.add(id);
    const day = clampInt(e.day, 'exam.day', today + 1, today + SCHEDULE_LIMITS.horizonDays);
    if (!Array.isArray(e.topics) || e.topics.length === 0) throw invalid('exam.topics');
    if (e.topics.length > SCHEDULE_LIMITS.topicsPerExam) throw tooMany('exam.topics', SCHEDULE_LIMITS.topicsPerExam);
    if (e.weight !== undefined && ![1, 2, 3].includes(e.weight)) throw invalid('exam.weight');
    return { id, title: cleanLabel(e.title, 'exam.title'), day, topics: e.topics.map((t) => requireId(t, 'exam.topics')), ...(e.weight === undefined ? {} : { weight: e.weight }) };
  });
}

/** Builds a deterministic multi-subject, multi-exam study schedule. */
export function planSchedule(input: ScheduleInput): SchedulePlan {
  if (typeof input !== 'object' || input === null) throw invalid('schedule');
  const today = clampInt(input.today, 'today', 0, 10_000_000);
  if (!Array.isArray(input.topics)) throw invalid('topics');
  if (input.topics.length > SCHEDULE_LIMITS.topics) throw tooMany('topics', SCHEDULE_LIMITS.topics);
  const topics = input.topics.map((t) => ({ ...t, topicId: requireId(t.topicId, 'topic.topicId') }));
  if (new Set(topics.map((t) => t.topicId)).size !== topics.length) throw invalid('topics (duplicate topic)');
  const exams = validateExams(input.exams ?? [], today);
  const mpd = input.minutesPerDay;
  if (Array.isArray(mpd)) { if (mpd.length !== 7) throw invalid('minutesPerDay'); mpd.forEach((m) => clampInt(m, 'minutesPerDay', 0, 480)); }
  else clampInt(mpd, 'minutesPerDay', 0, 480);
  const block = clampInt(input.blockMinutes ?? 25, 'blockMinutes', 10, 90);
  const cardMinutes = clampNumber(input.cardMinutes ?? 0.5, 'cardMinutes', 0.1, 5);
  const mixedEvery = clampInt(input.mixedEvery ?? 3, 'mixedEvery', 0, 14);
  const overrides = validateOverrides(input.availabilityOverrides);
  const workloadLimit = input.workloadLimit === undefined ? null : clampInt(input.workloadLimit, 'workloadLimit', 10, 480);
  const lastExam = exams.reduce((m, e) => Math.max(m, e.day), 0);
  const horizon = exams.length > 0 ? lastExam - today : clampInt(input.horizonDays ?? 7, 'horizonDays', 1, SCHEDULE_LIMITS.horizonDays);
  const endDay = today + horizon - 1; // exam days themselves are not planned
  const warnings: string[] = [];
  const known = new Set(topics.map((t) => t.topicId));
  for (const e of exams) for (const t of e.topics) if (!known.has(t)) warnings.push(`Exam "${e.title}" lists a topic with no study data (${t}); add it to the topics to plan for it.`);

  // Nearest upcoming exam per topic.
  const examOf = new Map<string, ExamTarget>();
  for (const e of [...exams].sort((a, b) => a.day - b.day || a.id.localeCompare(b.id))) for (const t of e.topics) if (!examOf.has(t)) examOf.set(t, e);
  const carry = new Map<string, number>();
  for (const [t, m] of Object.entries(input.carryOver ?? {})) if (known.has(t)) carry.set(t, clampInt(m, 'carryOver', 0, 2000));

  const lastStudied = new Map<string, number>();
  const blocksOf = new Map<string, number>();
  const minutesOf = new Map<string, number>();
  const days: ScheduleDay[] = [];
  const inPlan = (t: string) => known.has(t);

  for (let d = today; d <= endDay; d++) {
    const capacity = Math.min(overrides.get(d) ?? weekdayCapacity(mpd, d), workloadLimit ?? 480);
    const blocks: ScheduleBlock[] = [];
    let used = 0;
    const push = (b: Omit<ScheduleBlock, 'id' | 'day' | 'date'>) => { blocks.push({ id: `${d}-${blocks.length}`, day: d, date: dayToIso(d), ...b }); used += b.minutes; };

    // Day before an exam: a mixed practice exam for it.
    for (const e of exams) {
      if (e.day - 1 === d && capacity - used >= block) {
        push({ activity: 'practice-exam', minutes: Math.min(capacity - used, block * 2), title: `Practice exam: ${e.title}`, reason: `"${e.title}" is tomorrow; a mixed practice paper under self-timed conditions.`, examId: e.id, topics: e.topics.filter(inPlan) });
      }
    }
    // Flashcards due today (at most 30% of the day).
    const due = (input.forecast ?? []).filter((f) => f.day === d).reduce((n, f) => n + f.count, 0);
    if (due > 0 && capacity - used > 0) {
      const minutes = Math.max(1, Math.min(Math.ceil(due * cardMinutes), Math.floor(capacity * 0.3), capacity - used));
      push({ activity: 'flashcard-review', minutes, title: 'Flashcard review', reason: `${due} card(s) are due for spaced review today.`, cards: due });
    }
    // Interleaved mixed review of topics already studied.
    if (mixedEvery > 0 && d > today && (d - today) % mixedEvery === 0 && capacity - used >= block) {
      const studied = [...lastStudied.keys()].sort().slice(0, 5);
      if (studied.length >= 2) push({ activity: 'mixed-review', minutes: block, title: 'Mixed review', reason: 'Interleaving earlier topics helps you tell problem types apart and keeps them fresh.', topics: studied });
    }

    const subjMinutes = new Map<Subject, number>();
    const topicToday = new Map<string, number>();
    const subjectsLeft = new Set(topics.filter((t) => { const e = examOf.get(t.topicId); return e === undefined || e.day > d; }).map((t) => t.subject));
    while (capacity - used >= block && blocks.length < SCHEDULE_LIMITS.blocksPerDay) {
      const candidates = topics.filter((t) => {
        const e = examOf.get(t.topicId);
        if (e !== undefined && e.day <= d) return false;
        if ((topicToday.get(t.topicId) ?? 0) >= 2) return false;
        if (subjectsLeft.size > 1 && (subjMinutes.get(t.subject) ?? 0) + block > Math.max(block, capacity * SUBJECT_SHARE)) return false;
        // Prerequisites first.
        return (t.prerequisites ?? []).every((p) => !inPlan(p) || (blocksOf.get(p) ?? 0) > 0 || p === t.topicId);
      });
      if (candidates.length === 0) break;
      const scored = candidates.map((t) => {
        const e = examOf.get(t.topicId);
        const base = topicScore({ ...t, ...(e === undefined ? {} : { goalDay: e.day }) }, d, e?.day);
        let score = base.score;
        const reasons = [...base.reasons];
        if (e !== undefined) {
          const left = e.day - d;
          score *= 1 + 3 / (left + 1);
          score *= 1 + ((e.weight ?? 2) - 2) * 0.25;
          reasons.push(`exam "${e.title}" in ${left} day(s)`);
        }
        const c = carry.get(t.topicId) ?? 0;
        if (c > 0) { score += 5; reasons.push(`catching up ${c} missed minute(s)`); }
        const last = lastStudied.get(t.topicId);
        if (last !== undefined && d - last < 2 && (e === undefined || e.day - d > 3)) { score *= 0.5; reasons.push('studied recently; spaced out'); }
        score /= 1 + (topicToday.get(t.topicId) ?? 0);
        return { t, e, score: Math.round(score * 1000) / 1000, reasons };
      }).sort((a, b) => b.score - a.score || a.t.topicId.localeCompare(b.t.topicId));
      const pick = scored[0]!;
      const id = pick.t.topicId;
      const isPrereqFor = topics.find((o) => (o.prerequisites ?? []).includes(id) && (blocksOf.get(o.topicId) ?? 0) === 0 && o.topicId !== id);
      const c = carry.get(id) ?? 0;
      const activity: ScheduleActivity = c > 0 ? 'catch-up' : isPrereqFor !== undefined ? 'prerequisite-review' : pick.t.evidence !== 'sufficient' || pick.t.mastery < 0.5 ? 'learn' : 'practice';
      push({
        activity, minutes: block, title: pick.t.title, topicId: id, subject: pick.t.subject, ...(pick.e === undefined ? {} : { examId: pick.e.id }),
        reason: `${activity === 'prerequisite-review' ? `Needed first for "${isPrereqFor!.title}". ` : ''}${pick.reasons.join('; ')}.`,
      });
      if (c > 0) carry.set(id, Math.max(0, c - block));
      topicToday.set(id, (topicToday.get(id) ?? 0) + 1);
      subjMinutes.set(pick.t.subject, (subjMinutes.get(pick.t.subject) ?? 0) + block);
      blocksOf.set(id, (blocksOf.get(id) ?? 0) + 1);
      minutesOf.set(id, (minutesOf.get(id) ?? 0) + block);
      lastStudied.set(id, d);
    }
    days.push({ day: d, date: dayToIso(d), capacity, planned: used, blocks });
  }

  const unscheduled: UnscheduledWork[] = [];
  for (const [t, m] of carry) if (m > 0) unscheduled.push({ topicId: t, ...(examOf.get(t) === undefined ? {} : { examId: examOf.get(t)!.id }), minutes: m, reason: 'Missed work that no longer fits before the exam with the time available.' });
  for (const t of topics) {
    const e = examOf.get(t.topicId);
    if (e !== undefined && (blocksOf.get(t.topicId) ?? 0) === 0) unscheduled.push({ topicId: t.topicId, examId: e.id, minutes: block, reason: `No time left for this topic before "${e.title}"; consider more minutes per day or fewer topics.` });
  }
  if (unscheduled.length > 0) warnings.push(`${unscheduled.length} item(s) could not be scheduled; see "unscheduled".`);
  const priorities = topics.map((t) => {
    const e = examOf.get(t.topicId);
    const s = topicScore({ ...t, ...(e === undefined ? {} : { goalDay: e.day }) }, today, e?.day);
    return { topicId: t.topicId, title: t.title, examId: e?.id ?? null, score: s.score, minutes: minutesOf.get(t.topicId) ?? 0, reasons: [...s.reasons, ...(e === undefined ? [] : [`part of "${e.title}" (${dayToIso(e.day)})`])] };
  }).sort((a, b) => b.minutes - a.minutes || b.score - a.score || a.topicId.localeCompare(b.topicId));
  return { startDay: today, endDay, days, priorities, unscheduled, warnings, notice: NOTICE };
}

export interface ProgressReport {
  readonly plannedToDate: number;
  readonly completedToDate: number;
  /** 0..100 of planned-to-date minutes completed. */
  readonly percent: number;
  readonly missedBlocks: readonly ScheduleBlock[];
  readonly byExam: readonly { readonly examId: string; readonly planned: number; readonly completed: number }[];
  readonly summary: string;
}

const BLOCK_ID = /^\d{1,8}-\d{1,2}$/;

function completedSet(completed: readonly string[]): Set<string> {
  if (!Array.isArray(completed) || completed.length > 5_000) throw invalid('completed');
  for (const id of completed) if (typeof id !== 'string' || !BLOCK_ID.test(id)) throw invalid('completed');
  return new Set(completed);
}

/** Planned vs completed work up to (not including) `today`, with missed blocks listed. */
export function planProgress(plan: SchedulePlan, completed: readonly string[], today: number): ProgressReport {
  const done = completedSet(completed);
  const past = plan.days.filter((d) => d.day < today).flatMap((d) => d.blocks);
  const missed = past.filter((b) => !done.has(b.id));
  const plannedToDate = past.reduce((n, b) => n + b.minutes, 0);
  const completedToDate = past.filter((b) => done.has(b.id)).reduce((n, b) => n + b.minutes, 0);
  const examIds = [...new Set(plan.days.flatMap((d) => d.blocks).map((b) => b.examId).filter((x): x is string => x !== undefined))].sort();
  const byExam = examIds.map((examId) => ({ examId, planned: past.filter((b) => b.examId === examId).reduce((n, b) => n + b.minutes, 0), completed: past.filter((b) => b.examId === examId && done.has(b.id)).reduce((n, b) => n + b.minutes, 0) }));
  const percent = plannedToDate === 0 ? 100 : Math.round((completedToDate / plannedToDate) * 100);
  const summary = plannedToDate === 0 ? 'Nothing was planned before today yet.' : missed.length === 0 ? 'On track: every planned block so far is done.' : `${missed.length} planned block(s) were missed (${plannedToDate - completedToDate} minutes); reschedule to fit them in before your exams.`;
  return { plannedToDate, completedToDate, percent, missedBlocks: missed, byExam, summary };
}

/**
 * Catch-up: rebuilds the plan from `today`, carrying missed topic blocks forward (flashcard,
 * mixed-review and past practice-exam blocks are not carried: the next ones replace them).
 * Work that no longer fits is reported in `unscheduled`, never dropped silently.
 */
export function reschedulePlan(previous: SchedulePlan, completed: readonly string[], input: ScheduleInput): SchedulePlan {
  const report = planProgress(previous, completed, input.today);
  const carryOver: Record<string, number> = { ...(input.carryOver ?? {}) };
  for (const b of report.missedBlocks) {
    if (b.topicId === undefined || !['learn', 'practice', 'prerequisite-review', 'catch-up'].includes(b.activity)) continue;
    carryOver[b.topicId] = (carryOver[b.topicId] ?? 0) + b.minutes;
  }
  const plan = planSchedule({ ...input, carryOver });
  const note = report.missedBlocks.length === 0 ? [] : [`Rescheduled after ${report.missedBlocks.length} missed block(s); catch-up blocks are placed first.`];
  return { ...plan, warnings: [...note, ...plan.warnings] };
}
