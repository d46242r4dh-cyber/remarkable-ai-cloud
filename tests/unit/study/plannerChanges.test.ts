// Planner changes and safeguards (batch 4 part I). Synthetic topics only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { ScheduleInput, TopicDemand } from '../../../src/study/index.ts';
import {
  assertPlanWithinAvailability, dateToDay, daySessions, dayCapacity, planSchedule, replanForChanges, seededRandom, verifyPlan,
} from '../../../src/study/index.ts';

const TODAY = dateToDay('2026-04-01', 'today');
const t = (topicId: string, subject: TopicDemand['subject'], mastery = 0.5, extra: Partial<TopicDemand> = {}): TopicDemand => ({ topicId, subject, title: topicId, mastery, evidence: 'sufficient', weakness: 0, ...extra });
const topics = [t('math.arithmetic', 'mathematics', 0.4), t('math.linear-equations', 'mathematics', 0.3, { prerequisites: ['math.arithmetic'] }), t('physics.motion', 'physics', 0.5), t('bio.cells', 'biology', 0.6)];
const base: ScheduleInput = {
  today: TODAY, topics, minutesPerDay: 75,
  exams: [{ id: 'math', title: 'Maths', day: TODAY + 8, topics: ['math.arithmetic', 'math.linear-equations'], weight: 3 }, { id: 'sci', title: 'Science', day: TODAY + 12, topics: ['physics.motion', 'bio.cells'] }],
};

describe('never more study time than available', () => {
  test('property: across many random inputs every plan passes the invariants', () => {
    const rnd = seededRandom('planner-property');
    for (let i = 0; i < 60; i++) {
      const weekday = Array.from({ length: 7 }, () => Math.floor(rnd() * 5) * 30);
      const overrides: Record<number, number> = {};
      for (let k = 0; k < 4; k++) overrides[TODAY + Math.floor(rnd() * 14)] = Math.floor(rnd() * 4) * 20;
      const input: ScheduleInput = {
        ...base, minutesPerDay: rnd() < 0.5 ? weekday : Math.floor(rnd() * 200), availabilityOverrides: overrides,
        ...(rnd() < 0.3 ? { workloadLimit: 30 + Math.floor(rnd() * 90) } : {}),
        blockMinutes: 10 + Math.floor(rnd() * 40), forecast: [{ day: TODAY + 1, topicId: 'bio.cells', count: Math.floor(rnd() * 200) }],
        ...(rnd() < 0.3 ? { exams: [{ id: 'a', title: 'A', day: TODAY + 5, topics: ['math.arithmetic'] }, { id: 'b', title: 'B', day: TODAY + 5, topics: ['bio.cells', 'physics.motion'] }] } : {}),
      };
      const plan = planSchedule(input);
      assert.deepEqual(verifyPlan(plan, input), [], `case ${i}`);
      for (const d of plan.days) assert.ok(d.planned <= dayCapacity(input, d.day));
    }
  });

  test('a day off and a workload limit are respected and explained by capacity', () => {
    const plan = planSchedule({ ...base, availabilityOverrides: { [TODAY + 2]: 0 }, workloadLimit: 50 });
    assert.equal(plan.days.find((d) => d.day === TODAY + 2)!.planned, 0);
    assert.ok(plan.days.every((d) => d.planned <= 50 && d.capacity <= 50));
    assert.throws(() => planSchedule({ ...base, availabilityOverrides: { [TODAY]: 900 } }));
    assert.throws(() => planSchedule({ ...base, availabilityOverrides: { abc: 10 } as never }));
  });

  test('a tampered plan is rejected (fail closed)', () => {
    const plan = planSchedule(base);
    const d0 = plan.days[0]!;
    const tampered = { ...plan, days: [{ ...d0, planned: d0.planned + 200, blocks: [...d0.blocks, { ...d0.blocks[0]!, id: `${d0.day}-9`, minutes: 200 }] }, ...plan.days.slice(1)] };
    assert.throws(() => assertPlanWithinAvailability(tampered, base), /over-availability/);
  });

  test('simultaneous deadlines: both exams get practice papers the day before and nothing after', () => {
    const input: ScheduleInput = { ...base, minutesPerDay: 120, exams: [{ id: 'a', title: 'A', day: TODAY + 6, topics: ['math.arithmetic', 'math.linear-equations'] }, { id: 'b', title: 'B', day: TODAY + 6, topics: ['bio.cells', 'physics.motion'] }] };
    const plan = planSchedule(input);
    assert.deepEqual(verifyPlan(plan, input), []);
    const eve = plan.days.find((d) => d.day === TODAY + 5)!;
    assert.deepEqual(eve.blocks.filter((b) => b.activity === 'practice-exam').map((b) => b.examId).sort(), ['a', 'b']);
  });
});

describe('changes to exams and availability', () => {
  test('an exam moved earlier: replanned, verified, explained; work that no longer fits is listed, not squeezed in', () => {
    const plan = planSchedule(base);
    const r = replanForChanges(plan, base, [], TODAY, { examDays: { math: TODAY + 2 }, availability: { [TODAY]: 25, [TODAY + 1]: 25 } });
    assert.deepEqual(verifyPlan(r.plan, r.input), []);
    assert.ok(r.explanation.some((e) => /Exam math moved earlier by 6 day/.test(e)));
    assert.ok(r.capacity.some((c) => c.day === TODAY && c.before === 75 && c.after === 25));
    assert.ok(r.plan.days.filter((d) => d.day < TODAY + 2).every((d) => d.planned <= 25));
    assert.deepEqual(r.newlyUnscheduled, ['math.linear-equations'], 'two 25-minute days fit only the prerequisite');
    assert.ok(r.explanation.some((e) => /math\.linear-equations\. Nothing was squeezed in/.test(e)));
  });

  test('missed days are carried forward after an availability drop; a later exam date spreads the work', () => {
    const plan = planSchedule(base);
    const r = replanForChanges(plan, base, [], TODAY + 2, { examDays: { sci: TODAY + 20 }, minutesPerDay: 60 });
    assert.ok(r.plan.warnings.some((w) => /missed block/.test(w)));
    assert.ok(r.plan.days.some((d) => d.blocks.some((b) => b.activity === 'catch-up')));
    assert.deepEqual(verifyPlan(r.plan, r.input), []);
    assert.ok(r.topicMinutes.length > 0);
  });

  test('adding and removing exams; unknown exams fail closed', () => {
    const plan = planSchedule(base);
    const r = replanForChanges(plan, base, [], TODAY, { removeExams: ['sci'], addExams: [{ id: 'bio', title: 'Biology', day: TODAY + 7, topics: ['bio.cells'] }] });
    assert.deepEqual(r.input.exams!.map((e) => e.id).sort(), ['bio', 'math']);
    assert.ok(r.plan.days.flatMap((d) => d.blocks).every((b) => b.examId !== 'sci'));
    assert.throws(() => replanForChanges(plan, base, [], TODAY, { examDays: { nope: TODAY + 3 } }));
  });
});

describe('short and long sessions', () => {
  test('sessions never exceed the session length; breaks are reported and not counted as study', () => {
    const plan = planSchedule({ ...base, minutesPerDay: 150, blockMinutes: 25 });
    const day = plan.days.find((d) => d.blocks.length >= 4)!;
    const short = daySessions(day.blocks, { maxSessionMinutes: 30 });
    assert.ok(short.sessions.every((s) => s.studyMinutes <= 30 || s.blocks.length === 1));
    assert.equal(short.breaks.length, short.sessions.length - 1);
    assert.equal(short.studyMinutes, day.planned);
    const long = daySessions(day.blocks, { maxSessionMinutes: 90, breakMinutes: 15 });
    assert.ok(long.sessions.length < short.sessions.length);
    assert.equal(long.studyMinutes, day.planned);
    assert.throws(() => daySessions(day.blocks, { maxSessionMinutes: 5 }));
  });

  test('the plan stays advisory: no calendar, reminders or background work', () => {
    assert.match(planSchedule(base).notice, /nothing is added to a calendar/i);
  });
});
