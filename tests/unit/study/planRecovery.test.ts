// Batch 5 part J: recovery after interruptions, chosen recovery options, weekly summaries and
// planner demands from learning profiles. Synthetic topics only; advisory, no calendar.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { ScheduleInput, TopicDemand } from '../../../src/study/index.ts';
import {
  applyRecoveryOption, createCurriculum, dateToDay, dayCapacity, demandsFromProfile, EXTENDED_SYNTHETIC_COURSES, learningProfile, planSchedule,
  recoverFromInterruption, verifyPlan, weeklySummary,
} from '../../../src/study/index.ts';

const TODAY = dateToDay('2026-04-01', 'today');
const t = (topicId: string, subject: TopicDemand['subject'], mastery = 0.5, extra: Partial<TopicDemand> = {}): TopicDemand => ({ topicId, subject, title: topicId, mastery, evidence: 'sufficient', weakness: 0, ...extra });
const topics = [t('math.arithmetic', 'mathematics', 0.3), t('math.linear-equations', 'mathematics', 0.2, { prerequisites: ['math.arithmetic'] }), t('physics.motion', 'physics', 0.3), t('bio.cells', 'biology', 0.4)];
const input: ScheduleInput = {
  today: TODAY, topics, minutesPerDay: 60,
  exams: [{ id: 'math', title: 'Maths', day: TODAY + 10, topics: ['math.arithmetic', 'math.linear-equations'], weight: 3 }, { id: 'sci', title: 'Science', day: TODAY + 14, topics: ['physics.motion', 'bio.cells'] }],
};

describe('recovery after an interruption (J)', () => {
  const plan = planSchedule(input);
  const firstDay = plan.days[0]!.blocks.map((b) => b.id);

  test('missed work is counted and carried forward, within availability, with every change explained', () => {
    const later = { ...input, today: TODAY + 8 };
    const r = recoverFromInterruption(plan, later, firstDay);
    assert.ok(r.missedBlocks > 0);
    assert.ok(r.missedMinutes > 0);
    assert.equal(r.daysSinceLastCompleted, 8);
    assert.deepEqual(verifyPlan(r.plan, later), []);
    for (const d of r.plan.days) assert.ok(d.planned <= dayCapacity(later, d.day));
    assert.ok(r.explanation.some((e) => /missed/.test(e)));
    assert.ok(r.explanation.some((e) => /short review/.test(e)));
    assert.ok(r.explanation.some((e) => /Nothing is applied automatically/.test(e)));
    assert.match(r.plan.notice, /no reminders/);
  });

  test('when work no longer fits, options are offered and a chosen option still respects availability', () => {
    const tight: ScheduleInput = { ...input, today: TODAY + 8, minutesPerDay: 20 };
    const r = recoverFromInterruption(plan, tight, []);
    const math = r.exams.find((e) => e.examId === 'math')!;
    assert.equal(math.fit, 'does-not-fit');
    assert.deepEqual(r.options.map((o) => o.id), ['add-time', 'lower-priority-topics', 'fewer-mixed-reviews', 'accept-gap']);
    for (const o of r.options) {
      const applied = applyRecoveryOption(plan, tight, [], o);
      assert.deepEqual(verifyPlan(applied.plan, applied.input), [], o.id);
    }
    const added = applyRecoveryOption(plan, tight, [], r.options[0]!);
    assert.ok(added.plan.unscheduled.reduce((a, u) => a + u.minutes, 0) <= r.plan.unscheduled.reduce((a, u) => a + u.minutes, 0));
    assert.throws(() => applyRecoveryOption(plan, tight, [], { id: 'cancel-exam' as never, description: '', patch: {} }));
  });

  test('nothing missed: the plan continues', () => {
    const r = recoverFromInterruption(plan, input, []);
    assert.equal(r.missedBlocks, 0);
    assert.match(r.explanation[0]!, /Nothing was missed/);
  });
});

describe('weekly summary (J, L)', () => {
  test('totals per day, subject and activity never exceed what is available', () => {
    const w = weeklySummary(planSchedule(input), TODAY);
    assert.equal(w.days.length, 7);
    assert.ok(w.totalMinutes <= w.availableMinutes);
    const sum = (o: Readonly<Partial<Record<string, number>>>) => Object.values(o).reduce((a, b) => a + (b ?? 0), 0);
    assert.equal(sum(w.bySubject), w.totalMinutes);
    assert.equal(sum(w.byActivity), w.totalMinutes);
  });
});

describe('planner demands from a learning profile (J)', () => {
  test('weak topics weigh more; missing evidence is not weakness', () => {
    const cur = createCurriculum(EXTENDED_SYNTHETIC_COURSES);
    const ev = Array.from({ length: 6 }, (_, i) => ({ topicId: 'mx.functions', at: `2026-04-0${1 + (i % 5)}T10:00:00Z`, outcome: 'incorrect' as const, hintsUsed: 0, difficulty: 2, activity: 'practice' as const, errors: ['conceptual' as const] }));
    const p = learningProfile(ev, cur, { today: '2026-04-10' });
    const d = demandsFromProfile(p, cur, ['mx.functions', 'mx.vectors']);
    const fn = d.find((x) => x.topicId === 'mx.functions')!;
    const vec = d.find((x) => x.topicId === 'mx.vectors')!;
    assert.ok(fn.weakness > 0);
    assert.equal(vec.evidence, 'none');
    assert.equal(vec.weakness, 0);
    assert.deepEqual(vec.prerequisites, ['mx.trigonometry']);
  });
});
