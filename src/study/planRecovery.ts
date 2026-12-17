// Planning additions for batch 5 part J (Agent 4). Pure, deterministic and advisory: no calendar,
// reminders, notifications or background scheduling. Every plan returned is verified to stay within
// the learner's availability (fails closed), and every change is explained.
//
//   recoverFromInterruption  after missed sessions or a break: what was missed, a rebuilt plan with
//                            missed work carried forward, whether each exam still fits, and options
//                            the learner can choose from (nothing is applied automatically)
//   weeklySummary            a week of a plan: minutes per day, per subject and per activity
//   demandsFromProfile       learning-profile topic nodes → planner demands (weaknesses, evidence)

import type { Subject } from '../contracts/index.ts';
import type { Curriculum } from './curriculum.ts';
import { invalid } from './errors.ts';
import type { LearningProfile, ProfileNode } from './learningProfile.ts';
import type { ScheduleActivity, ScheduleInput, SchedulePlan } from './planner.ts';
import { dayCapacity, planProgress, reschedulePlan } from './planner.ts';
import { assertPlanWithinAvailability } from './plannerChanges.ts';
import type { TopicDemand } from './revision.ts';

export type ExamFit = 'on-track' | 'tight' | 'does-not-fit';

export interface RecoveryOption {
  readonly id: 'add-time' | 'lower-priority-topics' | 'fewer-mixed-reviews' | 'accept-gap';
  readonly description: string;
  /** What the option would change, as a ScheduleInput patch the learner can choose to apply. */
  readonly patch: Partial<Pick<ScheduleInput, 'availabilityOverrides' | 'mixedEvery'>> & { readonly dropTopics?: readonly string[] };
}

export interface RecoveryReport {
  readonly plan: SchedulePlan;
  readonly missedBlocks: number;
  readonly missedMinutes: number;
  readonly daysSinceLastCompleted: number | null;
  readonly exams: readonly { readonly examId: string; readonly fit: ExamFit; readonly unscheduledMinutes: number; readonly spareMinutes: number }[];
  readonly options: readonly RecoveryOption[];
  readonly explanation: readonly string[];
}

/**
 * Rebuilds the plan from `input.today` after missed sessions. Missed topic work is carried forward;
 * work that no longer fits is reported, never dropped. Options are proposals only.
 */
export function recoverFromInterruption(previous: SchedulePlan, input: ScheduleInput, completed: readonly string[]): RecoveryReport {
  if (!Array.isArray(completed) || completed.length > 10_000) throw invalid('completed');
  const progress = planProgress(previous, completed, input.today);
  const done = new Set(completed);
  const doneDays = previous.days.filter((d) => d.day < input.today && d.blocks.some((b) => done.has(b.id))).map((d) => d.day);
  const daysSinceLastCompleted = doneDays.length === 0 ? null : input.today - Math.max(...doneDays);
  const plan = assertPlanWithinAvailability(reschedulePlan(previous, completed, input), input);

  const exams = (input.exams ?? []).map((e) => {
    const unscheduledMinutes = plan.unscheduled.filter((u) => u.examId === e.id).reduce((a, u) => a + u.minutes, 0);
    let spare = 0;
    for (const d of plan.days) if (d.day < e.day) spare += Math.max(0, d.capacity - d.planned);
    const fit: ExamFit = unscheduledMinutes > 0 ? 'does-not-fit' : spare < 60 ? 'tight' : 'on-track';
    return { examId: e.id, fit, unscheduledMinutes, spareMinutes: spare };
  }).sort((a, b) => a.examId.localeCompare(b.examId));

  const options: RecoveryOption[] = [];
  const short = plan.unscheduled.reduce((a, u) => a + u.minutes, 0);
  if (short > 0) {
    const days = plan.days.filter((d) => d.capacity < 480).slice(0, 7);
    const per = days.length === 0 ? 0 : Math.ceil(short / days.length);
    if (per > 0) {
      options.push({
        id: 'add-time', patch: { availabilityOverrides: Object.fromEntries(days.map((d) => [d.day, Math.min(480, dayCapacity(input, d.day) + per)])) },
        description: `Add about ${per} minutes a day for the next ${days.length} days to fit the ${short} minutes that no longer fit. Only if that time is really available.`,
      });
    }
    const low = [...plan.priorities].filter((p) => plan.unscheduled.some((u) => u.topicId === p.topicId) || p.score > 0).sort((a, b) => a.score - b.score || a.topicId.localeCompare(b.topicId)).slice(0, 2).map((p) => p.topicId);
    if (low.length > 0) options.push({ id: 'lower-priority-topics', patch: { dropTopics: low }, description: `Set aside the lowest-priority topics (${low.join(', ')}) so the rest fits. They stay in your profile and can come back later.` });
    if ((input.mixedEvery ?? 3) > 0) options.push({ id: 'fewer-mixed-reviews', patch: { mixedEvery: 0 }, description: 'Pause mixed reviews until you have caught up; they come back once the plan fits again.' });
    options.push({ id: 'accept-gap', patch: {}, description: 'Keep the plan as it is and accept that some work will not be covered before the exam.' });
  }

  const explanation: string[] = [];
  if (progress.missedBlocks.length === 0) explanation.push('Nothing was missed; the plan continues as before.');
  else explanation.push(`${progress.missedBlocks.length} block(s) were missed (${progress.plannedToDate - progress.completedToDate} minutes). Missed topic work is placed first; missed flashcard and mixed reviews are replaced by the next ones.`);
  if (daysSinceLastCompleted !== null && daysSinceLastCompleted >= 7) explanation.push(`It has been ${daysSinceLastCompleted} days since the last completed block, so the first sessions start with a short review.`);
  for (const e of exams) {
    if (e.fit === 'does-not-fit') explanation.push(`${e.examId}: ${e.unscheduledMinutes} minutes no longer fit before the exam. Choose one of the options, or keep the plan as it is.`);
    if (e.fit === 'tight') explanation.push(`${e.examId}: everything fits, but with less than an hour to spare.`);
  }
  explanation.push('Nothing is applied automatically; choose an option to rebuild the plan with it.');
  return { plan, missedBlocks: progress.missedBlocks.length, missedMinutes: progress.plannedToDate - progress.completedToDate, daysSinceLastCompleted, exams, options, explanation };
}

/** Applies a recovery option the learner chose, as a new verified plan. */
export function applyRecoveryOption(previous: SchedulePlan, input: ScheduleInput, completed: readonly string[], option: RecoveryOption): { readonly plan: SchedulePlan; readonly input: ScheduleInput } {
  if (typeof option !== 'object' || option === null || !['add-time', 'lower-priority-topics', 'fewer-mixed-reviews', 'accept-gap'].includes(option.id)) throw invalid('option');
  const drop = new Set(option.patch.dropTopics ?? []);
  const next: ScheduleInput = {
    ...input,
    topics: input.topics.filter((t) => !drop.has(t.topicId)),
    ...(input.exams === undefined ? {} : { exams: input.exams.map((e) => ({ ...e, topics: e.topics.filter((t) => !drop.has(t)) })).filter((e) => e.topics.length > 0) }),
    ...(option.patch.mixedEvery === undefined ? {} : { mixedEvery: option.patch.mixedEvery }),
    ...(option.patch.availabilityOverrides === undefined ? {} : { availabilityOverrides: { ...(input.availabilityOverrides ?? {}), ...option.patch.availabilityOverrides } }),
  };
  return { plan: assertPlanWithinAvailability(reschedulePlan(previous, completed, next), next), input: next };
}

export interface WeeklySummary {
  readonly fromDay: number;
  readonly days: readonly { readonly day: number; readonly date: string; readonly capacity: number; readonly planned: number }[];
  readonly bySubject: Readonly<Partial<Record<Subject | 'mixed', number>>>;
  readonly byActivity: Readonly<Partial<Record<ScheduleActivity, number>>>;
  readonly totalMinutes: number;
  readonly availableMinutes: number;
}

/** Seven days of a plan from `fromDay` (fewer when the plan ends sooner). */
export function weeklySummary(plan: SchedulePlan, fromDay: number): WeeklySummary {
  if (!Number.isSafeInteger(fromDay)) throw invalid('fromDay');
  const week = plan.days.filter((d) => d.day >= fromDay && d.day < fromDay + 7);
  const bySubject: Partial<Record<Subject | 'mixed', number>> = {};
  const byActivity: Partial<Record<ScheduleActivity, number>> = {};
  for (const d of week) for (const b of d.blocks) {
    const s = b.subject ?? 'mixed';
    bySubject[s] = (bySubject[s] ?? 0) + b.minutes;
    byActivity[b.activity] = (byActivity[b.activity] ?? 0) + b.minutes;
  }
  return {
    fromDay, days: week.map((d) => ({ day: d.day, date: d.date, capacity: d.capacity, planned: d.planned })), bySubject, byActivity,
    totalMinutes: week.reduce((a, d) => a + d.planned, 0), availableMinutes: week.reduce((a, d) => a + d.capacity, 0),
  };
}

const MASTERY: Readonly<Record<ProfileNode['status'], number>> = { 'no-evidence': 0.5, 'insufficient-evidence': 0.5, 'needs-work': 0.3, developing: 0.6, secure: 0.85 };

/** Planner demands from a learning profile: weaknesses raise priority; missing evidence is not weakness. */
export function demandsFromProfile(profile: LearningProfile, curriculum: Curriculum, topicIds?: readonly string[]): TopicDemand[] {
  const want = topicIds === undefined ? null : new Set(topicIds);
  const out: TopicDemand[] = [];
  const walk = (n: ProfileNode) => {
    if (n.level !== 'topic') { n.children.forEach(walk); return; }
    if (want !== null && !want.has(n.id)) return;
    const info = curriculum.topic(n.id);
    if (info === undefined) return;
    const evidence = n.status === 'no-evidence' ? 'none' : n.status === 'insufficient-evidence' ? 'insufficient' : 'sufficient';
    out.push({
      topicId: n.id, subject: info.subject, title: info.title, mastery: MASTERY[n.status], evidence,
      weakness: n.status === 'needs-work' ? Math.min(1, 0.5 + 0.25 * n.recurringMisconceptions.length) : n.recurringMisconceptions.length > 0 ? 0.4 : 0,
      prerequisites: curriculum.prerequisites(n.id),
    });
  };
  profile.subjects.forEach(walk);
  return out.sort((a, b) => a.topicId.localeCompare(b.topicId));
}
