// Planner changes and safeguards (Agent 4, batch 4 part I). Pure and deterministic; advisory only:
// no calendar, reminders, notifications or background processing.
//
//   verifyPlan          checks the invariants of a plan against its input and FAILS CLOSED
//                       (`assertPlanWithinAvailability` throws): planned study minutes never exceed
//                       a day's availability, no topic is studied on or after its exam day, every
//                       practice exam comes before its exam, prerequisites come first.
//   replanForChanges    exam date changes, availability changes (whole week or specific days),
//                       new or removed exams: rebuilds from today with missed work carried forward,
//                       then explains what moved (per topic and per day) and what no longer fits.
//   daySessions         splits a day into short or long sessions with breaks; breaks are not study
//                       time and are reported separately.

import type { ExamTarget, ScheduleBlock, ScheduleInput, SchedulePlan } from './planner.ts';
import { dayCapacity, reschedulePlan } from './planner.ts';
import { StudyError, invalid, tooMany } from './errors.ts';

export interface PlanViolation { readonly code: 'over-availability' | 'study-after-exam' | 'practice-exam-late' | 'prerequisite-order' | 'planned-mismatch'; readonly day: number; readonly detail: string }

/** Invariant check of a plan against the input it was built from. Empty means the plan is sound. */
export function verifyPlan(plan: SchedulePlan, input: ScheduleInput): readonly PlanViolation[] {
  const v: PlanViolation[] = [];
  const exams = new Map((input.exams ?? []).map((e) => [e.id, e]));
  const firstBlock = new Map<string, number>();
  for (const d of plan.days) {
    const sum = d.blocks.reduce((a, b) => a + b.minutes, 0);
    if (sum !== d.planned) v.push({ code: 'planned-mismatch', day: d.day, detail: `blocks add up to ${sum} but the day says ${d.planned}` });
    const cap = dayCapacity(input, d.day);
    if (sum > cap) v.push({ code: 'over-availability', day: d.day, detail: `${sum} minutes planned with ${cap} available` });
    for (const b of d.blocks) {
      const e = b.examId === undefined ? undefined : exams.get(b.examId);
      if (e !== undefined && b.activity === 'practice-exam' && b.day >= e.day) v.push({ code: 'practice-exam-late', day: d.day, detail: `practice exam for ${e.id} on or after the exam` });
      if (e !== undefined && b.topicId !== undefined && b.day >= e.day) v.push({ code: 'study-after-exam', day: d.day, detail: `${b.topicId} studied on or after ${e.id}` });
      if (b.topicId !== undefined && !firstBlock.has(b.topicId)) firstBlock.set(b.topicId, b.day * 100 + Number(b.id.split('-')[1]));
    }
  }
  for (const t of input.topics) {
    const mine = firstBlock.get(t.topicId);
    if (mine === undefined) continue;
    for (const p of t.prerequisites ?? []) {
      const pre = firstBlock.get(p);
      if (input.topics.some((x) => x.topicId === p) && pre !== undefined && pre > mine) v.push({ code: 'prerequisite-order', day: Math.floor(mine / 100), detail: `${t.topicId} starts before its prerequisite ${p}` });
    }
  }
  return v;
}

/** Throws (fails closed) when a plan breaks an invariant; returns it unchanged otherwise. */
export function assertPlanWithinAvailability(plan: SchedulePlan, input: ScheduleInput): SchedulePlan {
  const v = verifyPlan(plan, input);
  if (v.length > 0) throw new StudyError('INVALID_INPUT', `plan rejected: ${v.map((x) => `${x.code} (${x.detail})`).join('; ')}`);
  return plan;
}

export interface PlanChanges {
  /** New exam days by exam id. */
  readonly examDays?: Readonly<Record<string, number>>;
  readonly addExams?: readonly ExamTarget[];
  readonly removeExams?: readonly string[];
  readonly minutesPerDay?: ScheduleInput['minutesPerDay'];
  /** Specific days (day → minutes); merged over the existing overrides. */
  readonly availability?: Readonly<Record<number, number>>;
  readonly workloadLimit?: number | null;
}

export interface ChangeReport {
  readonly plan: SchedulePlan;
  readonly input: ScheduleInput;
  /** Minutes per topic before and after, only where they differ. */
  readonly topicMinutes: readonly { readonly topicId: string; readonly before: number; readonly after: number }[];
  /** Days whose capacity changed. */
  readonly capacity: readonly { readonly day: number; readonly before: number; readonly after: number }[];
  /** Topics that fit before and no longer fit. */
  readonly newlyUnscheduled: readonly string[];
  readonly explanation: readonly string[];
}

const minutesByTopic = (p: SchedulePlan, from: number) => {
  const m = new Map<string, number>();
  for (const d of p.days) if (d.day >= from) for (const b of d.blocks) if (b.topicId !== undefined) m.set(b.topicId, (m.get(b.topicId) ?? 0) + b.minutes);
  return m;
};

/**
 * Applies changes to exams and availability and rebuilds the plan from `input.today`, carrying
 * missed work forward. The result is verified (fails closed) and explained.
 */
export function replanForChanges(previous: SchedulePlan, previousInput: ScheduleInput, completed: readonly string[], today: number, changes: PlanChanges): ChangeReport {
  if (typeof changes !== 'object' || changes === null) throw invalid('changes');
  const remove = new Set(changes.removeExams ?? []);
  if (changes.addExams !== undefined && (!Array.isArray(changes.addExams) || changes.addExams.length > 8)) throw tooMany('addExams', 8);
  const explanation: string[] = [];
  let exams = (previousInput.exams ?? []).filter((e) => !remove.has(e.id));
  for (const id of remove) explanation.push(`Exam ${id} was removed; its topics are planned without that deadline.`);
  for (const [id, day] of Object.entries(changes.examDays ?? {})) {
    const e = exams.find((x) => x.id === id);
    if (e === undefined) throw invalid(`examDays (${id} is not in the plan)`);
    if (!Number.isSafeInteger(day)) throw invalid('examDays');
    explanation.push(`Exam ${id} moved ${day > e.day ? 'later' : 'earlier'} by ${Math.abs(day - e.day)} day(s).`);
    exams = exams.map((x) => (x.id === id ? { ...x, day } : x));
  }
  for (const e of changes.addExams ?? []) { exams = [...exams, e]; explanation.push(`Exam ${e.id} was added.`); }
  const overrides = { ...(previousInput.availabilityOverrides ?? {}), ...(changes.availability ?? {}) };
  const { workloadLimit: _w, ...restInput } = previousInput;
  const limit = changes.workloadLimit === undefined ? previousInput.workloadLimit : changes.workloadLimit ?? undefined;
  const input: ScheduleInput = {
    ...restInput, today, exams,
    ...(changes.minutesPerDay === undefined ? {} : { minutesPerDay: changes.minutesPerDay }),
    ...(Object.keys(overrides).length === 0 ? {} : { availabilityOverrides: overrides }),
    ...(limit === undefined ? {} : { workloadLimit: limit }),
  };
  const plan = assertPlanWithinAvailability(reschedulePlan(previous, completed, input), input);
  const before = minutesByTopic(previous, today);
  const after = minutesByTopic(plan, today);
  const topicMinutes = [...new Set([...before.keys(), ...after.keys()])].sort()
    .map((topicId) => ({ topicId, before: before.get(topicId) ?? 0, after: after.get(topicId) ?? 0 })).filter((x) => x.before !== x.after);
  const capacity: { day: number; before: number; after: number }[] = [];
  for (const d of plan.days) {
    const b = dayCapacity(previousInput, d.day);
    if (b !== d.capacity) capacity.push({ day: d.day, before: b, after: d.capacity });
  }
  if (capacity.length > 0) explanation.push(`Availability changed on ${capacity.length} day(s); the plan uses only the new availability.`);
  const was = new Set(previous.unscheduled.map((u) => u.topicId));
  const newlyUnscheduled = [...new Set(plan.unscheduled.map((u) => u.topicId))].filter((t) => !was.has(t)).sort();
  if (newlyUnscheduled.length > 0) explanation.push(`${newlyUnscheduled.length} topic(s) no longer fit before their exam: ${newlyUnscheduled.join(', ')}. Nothing was squeezed in beyond your available time.`);
  if (topicMinutes.length > 0) explanation.push(`Study time moved for ${topicMinutes.length} topic(s); see topicMinutes.`);
  return { plan, input, topicMinutes, capacity, newlyUnscheduled, explanation };
}

export interface StudySession { readonly start: number; readonly blocks: readonly ScheduleBlock[]; readonly studyMinutes: number }
export interface DaySessions { readonly sessions: readonly StudySession[]; readonly breaks: readonly number[]; readonly studyMinutes: number }

/**
 * Splits a planned day into sessions of at most `maxSessionMinutes` of study with `breakMinutes`
 * between them (short sessions: 25–30; long: 60–90). `start` is minutes from the first session's
 * start. Breaks are not study time. A block longer than a session gets a session of its own.
 */
export function daySessions(blocks: readonly ScheduleBlock[], options: { readonly maxSessionMinutes: number; readonly breakMinutes?: number }): DaySessions {
  const max = options?.maxSessionMinutes;
  if (!Number.isInteger(max) || max < 10 || max > 180) throw invalid('maxSessionMinutes');
  const brk = options.breakMinutes ?? (max <= 30 ? 5 : 15);
  if (!Number.isInteger(brk) || brk < 0 || brk > 60) throw invalid('breakMinutes');
  const sessions: { start: number; blocks: ScheduleBlock[]; studyMinutes: number }[] = [];
  const breaks: number[] = [];
  let clock = 0;
  for (const b of blocks) {
    const cur = sessions.at(-1);
    if (cur !== undefined && cur.studyMinutes + b.minutes <= max) { cur.blocks.push(b); cur.studyMinutes += b.minutes; clock += b.minutes; continue; }
    if (cur !== undefined) { breaks.push(brk); clock += brk; }
    sessions.push({ start: clock, blocks: [b], studyMinutes: b.minutes });
    clock += b.minutes;
  }
  return { sessions, breaks, studyMinutes: sessions.reduce((a, s) => a + s.studyMinutes, 0) };
}

