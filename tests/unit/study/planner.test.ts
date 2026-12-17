// Personalized multi-exam planning (batch 3 part F). Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { SchedulePlan, TopicDemand } from '../../../src/study/index.ts';
import { createStudyEngine, dateToDay, fixedClock, planProgress, planSchedule, reschedulePlan } from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const TODAY = dateToDay('2026-04-01', 'today');
const t = (topicId: string, subject: TopicDemand['subject'], mastery = 0.5, extra: Partial<TopicDemand> = {}): TopicDemand =>
  ({ topicId, subject, title: topicId, mastery, evidence: 'sufficient', weakness: 0, ...extra });
const topics = [
  t('math.arithmetic', 'mathematics', 0.4), t('math.linear-equations', 'mathematics', 0.5, { prerequisites: ['math.arithmetic'] }),
  t('physics.motion', 'physics', 0.3), t('bio.cells', 'biology', 0.6),
];
const exams = [
  { id: 'math-test', title: 'Maths test', day: TODAY + 6, topics: ['math.arithmetic', 'math.linear-equations'], weight: 3 as const },
  { id: 'sci-test', title: 'Science test', day: TODAY + 12, topics: ['physics.motion', 'bio.cells'] },
];
const blocks = (p: SchedulePlan) => p.days.flatMap((d) => d.blocks);

describe('multi-exam schedule', () => {
  test('covers several subjects and exams, never plans on or after an exam for its topics, and stops before the last exam', () => {
    const p = planSchedule({ today: TODAY, topics, exams, minutesPerDay: 75 });
    assert.equal(p.endDay, TODAY + 11);
    for (const b of blocks(p)) {
      if (b.examId === 'math-test' && b.activity !== 'practice-exam') assert.ok(b.day < TODAY + 6);
      if (b.topicId?.startsWith('math.') === true && b.activity !== 'mixed-review') assert.ok(b.day < TODAY + 6, `math topic after its exam on day ${b.day - TODAY}`);
    }
    const subjects = new Set(blocks(p).map((b) => b.subject).filter(Boolean));
    assert.ok(subjects.has('mathematics') && subjects.has('physics') && subjects.has('biology'));
    assert.ok(blocks(p).some((b) => b.activity === 'practice-exam' && b.examId === 'math-test' && b.day === TODAY + 5));
    assert.ok(blocks(p).some((b) => b.activity === 'practice-exam' && b.examId === 'sci-test' && b.day === TODAY + 11));
    assert.match(p.notice, /no reminders/);
  });

  test('respects the user\'s time per weekday and never overfills a day', () => {
    const perWeekday = [0, 60, 60, 30, 60, 60, 0];
    const p = planSchedule({ today: TODAY, topics, exams, minutesPerDay: perWeekday });
    for (const d of p.days) {
      assert.ok(d.planned <= d.capacity, `day ${d.date} over capacity`);
      if (d.capacity === 0) assert.equal(d.blocks.length, 0);
    }
  });

  test('prerequisites are scheduled before the topics that need them', () => {
    const p = planSchedule({ today: TODAY, topics, exams, minutesPerDay: 75 });
    const first = (id: string) => blocks(p).findIndex((b) => b.topicId === id);
    assert.ok(first('math.arithmetic') >= 0 && first('math.arithmetic') < first('math.linear-equations'));
    assert.ok(blocks(p).some((b) => b.topicId === 'math.arithmetic' && b.activity === 'prerequisite-review'));
  });

  test('workload is balanced across subjects and topics', () => {
    const p = planSchedule({ today: TODAY, topics, exams, minutesPerDay: 100 });
    for (const d of p.days) {
      const per = new Map<string, number>();
      for (const b of d.blocks) if (b.topicId !== undefined) per.set(b.topicId, (per.get(b.topicId) ?? 0) + 1);
      for (const [, n] of per) assert.ok(n <= 2, 'one topic at most twice a day');
    }
  });

  test('priorities and exam weight shape the plan, with reasons for every block', () => {
    const p = planSchedule({ today: TODAY, topics, exams, minutesPerDay: 50 });
    for (const b of blocks(p)) assert.ok(b.reason.length > 10);
    const mins = new Map(p.priorities.map((x) => [x.topicId, x.minutes]));
    assert.ok(mins.get('math.arithmetic')! > 0 && mins.get('physics.motion')! > 0);
    assert.ok(p.priorities.every((x) => x.reasons.length > 0));
  });

  test('spaced repetition and mixed review are included', () => {
    const p = planSchedule({ today: TODAY, topics, exams, minutesPerDay: 75, forecast: [{ day: TODAY + 1, topicId: 'bio.cells', count: 12 }] });
    const fc = blocks(p).find((b) => b.activity === 'flashcard-review')!;
    assert.equal(fc.day, TODAY + 1);
    assert.equal(fc.cards, 12);
    assert.ok(blocks(p).some((b) => b.activity === 'mixed-review' && (b.topics?.length ?? 0) >= 2));
  });

  test('deterministic and validated', () => {
    assert.deepEqual(planSchedule({ today: TODAY, topics, exams, minutesPerDay: 60 }), planSchedule({ today: TODAY, topics, exams, minutesPerDay: 60 }));
    assert.throws(() => planSchedule({ today: TODAY, topics, exams: [{ ...exams[0]!, day: TODAY }], minutesPerDay: 60 }), /exam.day/);
    assert.throws(() => planSchedule({ today: TODAY, topics, exams: [exams[0]!, exams[0]!], minutesPerDay: 60 }), /duplicate/);
    assert.throws(() => planSchedule({ today: TODAY, topics, minutesPerDay: [1, 2] }), /minutesPerDay/);
    assert.throws(() => planSchedule({ today: TODAY, topics, minutesPerDay: 9999 }), /minutesPerDay/);
  });
});

describe('progress, missed sessions and catch-up', () => {
  test('progress counts completed vs planned blocks up to today', () => {
    const p = planSchedule({ today: TODAY, topics, exams, minutesPerDay: 50 });
    const day0 = p.days[0]!.blocks.map((b) => b.id);
    const r = planProgress(p, day0, TODAY + 2);
    assert.ok(r.plannedToDate > r.completedToDate);
    assert.equal(r.missedBlocks.every((b) => b.day === TODAY + 1), true);
    assert.match(r.summary, /missed/);
    assert.equal(planProgress(p, [], TODAY).summary, 'Nothing was planned before today yet.');
    assert.throws(() => planProgress(p, ['../etc'], TODAY), /completed/);
  });

  test('rescheduling carries missed topic work forward as catch-up blocks placed first', () => {
    const p = planSchedule({ today: TODAY, topics, exams, minutesPerDay: 50 });
    const later = TODAY + 2;
    const next = reschedulePlan(p, [], { today: later, topics, exams, minutesPerDay: 50 });
    assert.equal(next.startDay, later);
    assert.ok(blocks(next).some((b) => b.activity === 'catch-up'));
    assert.match(next.warnings[0]!, /Rescheduled after \d+ missed block/);
    const firstCatchUp = blocks(next).find((b) => b.activity === 'catch-up')!;
    assert.equal(firstCatchUp.day, later);
  });

  test('missed work that no longer fits is reported, never silently dropped', () => {
    const p = planSchedule({ today: TODAY, topics, exams, minutesPerDay: 100 });
    const late = TODAY + 5; // one day before the maths test, little time left
    const next = reschedulePlan(p, [], { today: late, topics, exams, minutesPerDay: 25 });
    assert.ok(next.unscheduled.length > 0);
    assert.ok(next.unscheduled.every((u) => u.minutes > 0 && u.reason.length > 0));
    assert.ok(next.warnings.some((w) => /could not be scheduled/.test(w)));
  });
});

describe('engine wiring', () => {
  test('studySchedule resolves topics and exam dates and adds missing prerequisites', async () => {
    const store = createMemoryStore();
    const eng = createStudyEngine({ store, clock: fixedClock('2026-04-01T08:00:00Z') });
    const plan = await eng.studySchedule('default', {
      exams: [{ id: 'm1', title: 'Algebra quiz', date: '2026-04-08', topics: ['math.quadratics'] }, { id: 'p1', title: 'Physics quiz', date: '2026-04-10', topics: ['physics.motion'] }],
      minutesPerDay: 60,
    });
    const ids = new Set(plan.priorities.map((p) => p.topicId));
    assert.ok(ids.has('math.quadratics') && ids.has('math.linear-equations'), 'prerequisite joined');
    assert.ok(plan.warnings.some((w) => /memory is off/.test(w)));
    const next = await eng.studySchedule('default', { exams: [{ id: 'm1', title: 'Algebra quiz', date: '2026-04-08', topics: ['math.quadratics'] }], minutesPerDay: 60, previous: { plan, completed: [] } });
    assert.ok(next.days.length > 0);
    await assert.rejects(eng.studySchedule('default', { exams: [{ id: 'x', title: 'X', date: '2026-02-30', topics: ['math.arithmetic'] }], minutesPerDay: 60 }), /exam.date/);
  });
});
