// Revision planner (F28, Agent 4, batch 2).
//
// Deterministic daily, weekly and exam-countdown plans. Inputs are whole UTC days (from the
// injectable clock), topic demands and a flashcard due forecast; output is an advisory plan.
// Nothing here creates reminders, calendar entries, timers or background work.
//
// Scheduling, in order, for each day of the horizon:
//   1. Flashcard review block (cards due that day by their SRS state), capped at a share of
//      the day's time so reviews never crowd out new study.
//   2. Study blocks filled by "largest deficit": every topic has a target share proportional to
//      its explainable priority score; the topic furthest below its target gets the next block,
//      subject to: no topic twice in a row in a day, a per-day share cap, alternating subjects
//      when possible (mixed revision) and prerequisites first (a topic whose prerequisite is weak
//      yields its slot to that prerequisite until the prerequisite has been scheduled).
//   3. In the last days before an exam: one mixed practice-exam block per day.
// Ties break on topic id, so the same input always gives the same plan.

import type { Subject } from '../contracts/index.ts';
import { dayToIso } from './clock.ts';
import { invalid, tooMany } from './errors.ts';
import { clampInt, clampNumber, requireId } from './text.ts';

export type PlanKind = 'daily' | 'weekly' | 'exam-countdown';
export type BlockKind = 'flashcards' | 'study' | 'practice-exam';
export type StudyActivity = 'learn-with-worked-examples' | 'targeted-practice' | 'mixed-practice' | 'prerequisite-review' | 'flashcard-review' | 'practice-exam';

export interface TopicDemand {
  readonly topicId: string;
  readonly subject: Subject;
  readonly title: string;
  /** 0..1 posterior mastery estimate (0.5 with no evidence). */
  readonly mastery: number;
  readonly evidence: 'none' | 'insufficient' | 'sufficient';
  /** 0..1 strength of identified weaknesses on this topic. */
  readonly weakness: number;
  /** From a learning goal: 1 = highest. */
  readonly goalPriority?: 1 | 2 | 3;
  /** Goal deadline (UTC day). */
  readonly goalDay?: number;
  /** User-selected study priority weight (3 = most). */
  readonly userWeight?: 1 | 2 | 3;
  readonly prerequisites?: readonly string[];
}

export interface CardForecast { readonly day: number; readonly topicId: string; readonly count: number }

export interface PlannerOptions {
  readonly kind: PlanKind;
  readonly today: number;
  /** Required for exam-countdown: the exam's UTC day (> today). */
  readonly examDay?: number;
  /** Minutes available per day, or per weekday (index 0 = Sunday … 6 = Saturday). */
  readonly minutesPerDay: number | readonly number[];
  readonly blockMinutes?: number;
  readonly maxBlocksPerDay?: number;
  /** Maximum share of a day's study blocks one topic may take (0.2..1). */
  readonly maxTopicShare?: number;
  /** Minutes per flashcard review. */
  readonly cardMinutes?: number;
  /** Maximum share of a day's time for flashcard review (0..0.6). */
  readonly maxCardShare?: number;
}

export interface PlanBlock {
  readonly kind: BlockKind;
  readonly minutes: number;
  readonly title: string;
  readonly activity: StudyActivity;
  readonly reason: string;
  readonly topicId?: string;
  readonly subject?: Subject;
  readonly cards?: number;
}

export interface PlanDay { readonly day: number; readonly date: string; readonly capacityMinutes: number; readonly plannedMinutes: number; readonly blocks: readonly PlanBlock[] }

export interface TopicPriority { readonly topicId: string; readonly title: string; readonly score: number; readonly reasons: readonly string[]; readonly blocks: number; readonly minutes: number }

export interface RevisionPlan {
  readonly kind: PlanKind;
  readonly startDay: number;
  readonly endDay: number;
  readonly days: readonly PlanDay[];
  readonly priorities: readonly TopicPriority[];
  readonly totalMinutes: number;
  readonly warnings: readonly string[];
  readonly notice: string;
}

export const PLANNER_LIMITS = { horizonDays: 60, topics: 40, maxBlocksPerDay: 12, maxMinutesPerDay: 480, minBlockMinutes: 10, maxBlockMinutes: 90, forecastEntries: 5_000 } as const;
const NOTICE = 'Advisory plan only: no reminders, alarms or calendar entries are created. Adjust it freely.';
const SUBJECTS: readonly Subject[] = ['mathematics', 'physics', 'biology', 'general'];

function validateDemand(d: TopicDemand): TopicDemand {
  if (typeof d !== 'object' || d === null) throw invalid('topic');
  requireId(d.topicId, 'topic.topicId');
  if (!SUBJECTS.includes(d.subject)) throw invalid('topic.subject');
  if (typeof d.title !== 'string' || d.title.length === 0 || d.title.length > 200) throw invalid('topic.title');
  if (!['none', 'insufficient', 'sufficient'].includes(d.evidence)) throw invalid('topic.evidence');
  clampNumber(d.mastery, 'topic.mastery', 0, 1);
  clampNumber(d.weakness, 'topic.weakness', 0, 1);
  if (d.goalPriority !== undefined && ![1, 2, 3].includes(d.goalPriority)) throw invalid('topic.goalPriority');
  if (d.userWeight !== undefined && ![1, 2, 3].includes(d.userWeight)) throw invalid('topic.userWeight');
  if (d.goalDay !== undefined) clampInt(d.goalDay, 'topic.goalDay', 0, 10_000_000);
  if (d.prerequisites !== undefined && (!Array.isArray(d.prerequisites) || d.prerequisites.length > 20)) throw invalid('topic.prerequisites');
  return d;
}

/** Explainable priority score of a topic on `day` (higher = more time). */
export function topicScore(d: TopicDemand, day: number, examDay?: number): { readonly score: number; readonly reasons: readonly string[] } {
  const reasons: string[] = [];
  let score = 1;
  const gap = d.evidence === 'none' ? 0.5 : 1 - d.mastery;
  score += 3 * gap;
  if (d.evidence === 'sufficient' && d.mastery < 0.6) reasons.push(`low recorded mastery (${Math.round(d.mastery * 100)}%)`);
  if (d.evidence !== 'sufficient') reasons.push('little recorded evidence yet');
  if (d.weakness > 0) { score += 3 * d.weakness; reasons.push('identified weakness'); }
  if (d.goalPriority !== undefined) {
    const active = d.goalDay === undefined || d.goalDay >= day;
    if (active) {
      score += 4 - d.goalPriority;
      reasons.push(`learning goal (priority ${d.goalPriority})`);
      if (d.goalDay !== undefined && d.goalDay - day <= 7) { score += 2; reasons.push('goal deadline within a week'); }
    }
  }
  if (d.userWeight !== undefined) { score += d.userWeight; reasons.push(`your study priority (${d.userWeight})`); }
  if (examDay !== undefined && examDay - day <= 7 && d.evidence === 'sufficient' && d.mastery >= 0.8) { score *= 0.7; reasons.push('already strong; lighter before the exam'); }
  return { score: Math.round(score * 1000) / 1000, reasons };
}

function activityFor(d: TopicDemand, prerequisiteFor: string | null): StudyActivity {
  if (prerequisiteFor !== null) return 'prerequisite-review';
  if (d.evidence !== 'sufficient' || d.mastery < 0.5) return d.weakness > 0 || d.evidence === 'none' ? 'learn-with-worked-examples' : 'targeted-practice';
  return d.mastery < 0.8 ? 'targeted-practice' : 'mixed-practice';
}

const ACTIVITY_TEXT: { readonly [A in StudyActivity]: string } = {
  'learn-with-worked-examples': 'Work through an example from your notes, then try one similar question unaided.',
  'targeted-practice': 'Do a short set of targeted practice questions and check each one.',
  'mixed-practice': 'Do mixed practice questions to keep this topic fresh.',
  'prerequisite-review': 'Review this earlier topic first; later topics build on it.',
  'flashcard-review': 'Review the flashcards due today.',
  'practice-exam': 'Take a short mixed practice exam under self-timed conditions, then mark it.',
};

/** Builds a deterministic revision plan. */
export function planRevision(topicsIn: readonly TopicDemand[], forecast: readonly CardForecast[], options: PlannerOptions): RevisionPlan {
  if (!['daily', 'weekly', 'exam-countdown'].includes(options.kind)) throw invalid('kind');
  const today = clampInt(options.today, 'today', 0, 10_000_000);
  if (!Array.isArray(topicsIn)) throw invalid('topics');
  if (topicsIn.length > PLANNER_LIMITS.topics) throw tooMany('topics', PLANNER_LIMITS.topics);
  if (!Array.isArray(forecast) || forecast.length > PLANNER_LIMITS.forecastEntries) throw tooMany('forecast', PLANNER_LIMITS.forecastEntries);
  const topics = topicsIn.map(validateDemand);
  if (new Set(topics.map((t) => t.topicId)).size !== topics.length) throw invalid('topics (duplicate topic)');
  const warnings: string[] = [];
  const blockMinutes = clampInt(options.blockMinutes ?? 25, 'blockMinutes', PLANNER_LIMITS.minBlockMinutes, PLANNER_LIMITS.maxBlockMinutes);
  const maxBlocks = clampInt(options.maxBlocksPerDay ?? 6, 'maxBlocksPerDay', 1, PLANNER_LIMITS.maxBlocksPerDay);
  const maxShare = clampNumber(options.maxTopicShare ?? 0.5, 'maxTopicShare', 0.2, 1);
  const cardMinutes = clampNumber(options.cardMinutes ?? 0.5, 'cardMinutes', 0.1, 5);
  const maxCardShare = clampNumber(options.maxCardShare ?? 0.3, 'maxCardShare', 0, 0.6);

  const perWeekday: number[] = typeof options.minutesPerDay === 'number' ? new Array(7).fill(options.minutesPerDay) : [...(options.minutesPerDay as number[])];
  if (perWeekday.length !== 7) throw invalid('minutesPerDay (one number, or seven weekday values)');
  const capacity = perWeekday.map((m) => {
    const v = clampNumber(m, 'minutesPerDay', 0, 24 * 60);
    if (v > PLANNER_LIMITS.maxMinutesPerDay) { warnings.push(`More than ${PLANNER_LIMITS.maxMinutesPerDay} minutes a day is not sustainable; the plan is capped at ${PLANNER_LIMITS.maxMinutesPerDay}.`); return PLANNER_LIMITS.maxMinutesPerDay; }
    return Math.floor(v);
  });

  let examDay: number | undefined;
  let horizon: number;
  if (options.kind === 'exam-countdown') {
    if (options.examDay === undefined) throw invalid('examDay');
    examDay = clampInt(options.examDay, 'examDay', 0, 10_000_000);
    if (examDay <= today) throw invalid('examDay (must be after today)');
    horizon = examDay - today; // study days up to the day before the exam
    if (horizon > PLANNER_LIMITS.horizonDays) { warnings.push(`The exam is more than ${PLANNER_LIMITS.horizonDays} days away; only the next ${PLANNER_LIMITS.horizonDays} days are planned.`); horizon = PLANNER_LIMITS.horizonDays; }
  } else horizon = options.kind === 'daily' ? 1 : 7;

  const byId = new Map(topics.map((t) => [t.topicId, t]));
  const weakPrereq = (t: TopicDemand): TopicDemand | undefined => (t.prerequisites ?? []).map((p) => byId.get(p)).find((p) => p !== undefined && (p.weakness > 0 || (p.evidence === 'sufficient' && p.mastery < 0.6)));

  for (const t of topics) if (t.goalDay !== undefined && t.goalDay < today) warnings.push(`The goal date for ${t.title} has passed; it is no longer boosted.`);

  // Flashcard forecast: overdue cards count on the first day.
  const cardsOn = new Map<number, Map<string, number>>();
  for (const f of forecast) {
    const d = Math.max(today, clampInt(f.day, 'forecast.day', 0, 10_000_000));
    const c = clampInt(f.count, 'forecast.count', 0, 100_000);
    if (c === 0 || d >= today + horizon) continue;
    const m = cardsOn.get(d) ?? new Map<string, number>();
    m.set(f.topicId, (m.get(f.topicId) ?? 0) + c);
    cardsOn.set(d, m);
  }

  const assigned = new Map<string, number>(topics.map((t) => [t.topicId, 0]));
  const scheduledOnce = new Set<string>();
  const days: PlanDay[] = [];
  let carriedCards = 0;
  for (let i = 0; i < horizon; i++) {
    const day = today + i;
    const weekday = (day + 4) % 7; // 1970-01-01 was a Thursday
    const cap = capacity[weekday]!;
    const blocks: PlanBlock[] = [];
    let used = 0;
    // 1. Flashcards.
    const dueMap = cardsOn.get(day);
    const dueCount = carriedCards + (dueMap === undefined ? 0 : [...dueMap.values()].reduce((a, b) => a + b, 0));
    if (dueCount > 0 && cap > 0) {
      const wanted = Math.max(5, Math.ceil(dueCount * cardMinutes));
      const allowed = Math.floor(cap * maxCardShare);
      const minutes = Math.min(wanted, Math.max(allowed, Math.min(5, cap)));
      const reviewed = Math.min(dueCount, Math.floor(minutes / cardMinutes));
      carriedCards = dueCount - reviewed;
      if (minutes > 0) {
        blocks.push({ kind: 'flashcards', minutes, cards: reviewed, title: 'Flashcard review', activity: 'flashcard-review', reason: carriedCards > 0 ? `${reviewed} of ${dueCount} due cards; the rest move to the next day.` : `${reviewed} card(s) due.` });
        used += minutes;
      }
    }
    // 2. Practice exam in the final days of a countdown.
    const daysLeft = examDay === undefined ? Infinity : examDay - day;
    const finalPhase = examDay !== undefined && daysLeft <= Math.max(1, Math.min(3, Math.floor(horizon / 5)));
    if (finalPhase && cap - used >= blockMinutes && topics.length > 0) {
      blocks.push({ kind: 'practice-exam', minutes: blockMinutes, title: 'Mixed practice exam', activity: 'practice-exam', reason: `${daysLeft} day(s) before the exam: practise under exam-like conditions.` });
      used += blockMinutes;
    }
    // 3. Study blocks.
    const slots = Math.min(maxBlocks - blocks.filter((b) => b.kind !== 'flashcards').length, Math.floor((cap - used) / blockMinutes));
    const perTopicCap = Math.max(1, Math.floor(Math.max(slots, 1) * maxShare));
    const today_count = new Map<string, number>();
    let last: TopicDemand | undefined;
    for (let s = 0; s < slots && topics.length > 0; s++) {
      const scores = topics.map((t) => ({ t, ...topicScore(t, day, examDay) }));
      const total = scores.reduce((a, x) => a + x.score, 0);
      const done = [...assigned.values()].reduce((a, b) => a + b, 0) + 1;
      const ranked = scores
        .map((x) => ({ ...x, deficit: (x.score / total) * done - assigned.get(x.t.topicId)! }))
        .filter((x) => (today_count.get(x.t.topicId) ?? 0) < perTopicCap && (topics.length === 1 || x.t.topicId !== last?.topicId))
        .sort((a, b) => b.deficit - a.deficit || (a.t.topicId < b.t.topicId ? -1 : 1));
      if (ranked.length === 0) break;
      // Mixed subjects: prefer a different subject from the previous block when close.
      let pick = ranked[0]!;
      if (last !== undefined && pick.t.subject === last.subject) {
        const alt = ranked.find((x) => x.t.subject !== last!.subject && x.deficit >= pick.deficit - 0.5);
        if (alt !== undefined) pick = alt;
      }
      // Prerequisites first.
      let chosen = pick.t;
      let prereqFor: string | null = null;
      const pre = weakPrereq(chosen);
      if (pre !== undefined && !scheduledOnce.has(pre.topicId) && (today_count.get(pre.topicId) ?? 0) < perTopicCap && pre.topicId !== last?.topicId) {
        prereqFor = chosen.title;
        chosen = pre;
      }
      assigned.set(chosen.topicId, assigned.get(chosen.topicId)! + 1);
      today_count.set(chosen.topicId, (today_count.get(chosen.topicId) ?? 0) + 1);
      scheduledOnce.add(chosen.topicId);
      const why = prereqFor !== null ? `Prerequisite of ${prereqFor}, which depends on it.` : topicScore(chosen, day, examDay).reasons.join('; ') || 'balanced coverage';
      blocks.push({ kind: 'study', minutes: blockMinutes, topicId: chosen.topicId, subject: chosen.subject, title: chosen.title, activity: activityFor(chosen, prereqFor), reason: `${why}. ${ACTIVITY_TEXT[activityFor(chosen, prereqFor)]}` });
      used += blockMinutes;
      last = chosen;
    }
    days.push({ day, date: dayToIso(day), capacityMinutes: cap, plannedMinutes: used, blocks });
  }

  if (carriedCards > 0) warnings.push(`${carriedCards} flashcard review(s) do not fit in the plan; consider more time or fewer new cards.`);
  if (topics.length === 0) warnings.push('No topics to plan: add goals, priorities or practice results, or choose topics.');
  if (capacity.every((c) => c === 0)) warnings.push('No study time is available in this plan.');
  for (const t of topics) {
    if (t.goalDay !== undefined && t.goalDay >= today && t.goalDay < today + horizon) {
      const before = days.filter((d) => d.day <= t.goalDay!).flatMap((d) => d.blocks).filter((b) => b.topicId === t.topicId).length;
      if (before < 2) warnings.push(`${t.title}: fewer than two study blocks fit before the goal date; the deadline may not be realistic.`);
    }
  }
  const studyBlocks = days.flatMap((d) => d.blocks);
  const priorities = topics.map((t) => {
    const { score, reasons } = topicScore(t, today, examDay);
    const own = studyBlocks.filter((b) => b.topicId === t.topicId);
    return { topicId: t.topicId, title: t.title, score, reasons, blocks: own.length, minutes: own.reduce((a, b) => a + b.minutes, 0) };
  }).sort((a, b) => b.score - a.score || (a.topicId < b.topicId ? -1 : 1));
  return {
    kind: options.kind, startDay: today, endDay: today + horizon - 1, days, priorities,
    totalMinutes: days.reduce((a, d) => a + d.plannedMinutes, 0), warnings: [...new Set(warnings)], notice: NOTICE,
  };
}
