// Revision planner (Agent 4, batch 2): deterministic daily, weekly and exam-countdown plans,
// weakness/goal prioritization, prerequisites first, workload limits, flashcard scheduling,
// mixed subjects and scheduling boundaries. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { TopicDemand } from '../../../src/study/index.ts';
import { createStudyEngine, dateToDay, fixedClock, planRevision, PLANNER_LIMITS, topicScore, utcDay } from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const NOW = '2026-12-14T10:00:00Z'; // a Monday
const TODAY = utcDay(new Date(NOW));
const t = (topicId: string, subject: TopicDemand['subject'], extra: Partial<TopicDemand> = {}): TopicDemand => ({ topicId, subject, title: topicId, mastery: 0.5, evidence: 'none', weakness: 0, ...extra });
const TOPICS: TopicDemand[] = [
  t('math.quadratics', 'mathematics', { mastery: 0.3, evidence: 'sufficient', weakness: 0.8, prerequisites: ['math.linear-equations'] }),
  t('math.linear-equations', 'mathematics', { mastery: 0.4, evidence: 'sufficient', weakness: 0.6 }),
  t('physics.forces', 'physics', { mastery: 0.9, evidence: 'sufficient' }),
  t('bio12.enzymes', 'biology', { goalPriority: 1 }),
];
const studyBlocks = (plan: ReturnType<typeof planRevision>) => plan.days.flatMap((d) => d.blocks).filter((b) => b.kind === 'study');

describe('plan kinds and determinism', () => {
  test('daily = 1 day, weekly = 7 days; same input → identical plan', () => {
    const d = planRevision(TOPICS, [], { kind: 'daily', today: TODAY, minutesPerDay: 60 });
    assert.equal(d.days.length, 1);
    const w1 = planRevision(TOPICS, [], { kind: 'weekly', today: TODAY, minutesPerDay: 60 });
    const w2 = planRevision(TOPICS, [], { kind: 'weekly', today: TODAY, minutesPerDay: 60 });
    assert.equal(w1.days.length, 7);
    assert.deepEqual(w1, w2);
    assert.match(w1.notice, /no reminders/);
    assert.equal(w1.days[0]!.date, '2026-12-14');
  });

  test('exam countdown ends the day before the exam with practice exams in the final days', () => {
    const p = planRevision(TOPICS, [], { kind: 'exam-countdown', today: TODAY, examDay: TODAY + 10, minutesPerDay: 90 });
    assert.equal(p.days.length, 10);
    assert.equal(p.endDay, TODAY + 9);
    assert.ok(p.days.at(-1)!.blocks.some((b) => b.kind === 'practice-exam'));
    assert.ok(!p.days[0]!.blocks.some((b) => b.kind === 'practice-exam'));
  });
});

describe('prioritization', () => {
  test('weak and goal topics get more time than strong topics; scores are explained', () => {
    const p = planRevision(TOPICS, [], { kind: 'weekly', today: TODAY, minutesPerDay: 100 });
    const m = new Map(p.priorities.map((x) => [x.topicId, x]));
    assert.ok(m.get('math.quadratics')!.blocks > m.get('physics.forces')!.blocks);
    assert.ok(m.get('bio12.enzymes')!.blocks > m.get('physics.forces')!.blocks);
    assert.ok(m.get('math.quadratics')!.reasons.some((r) => /weakness/.test(r)));
    assert.ok(m.get('bio12.enzymes')!.reasons.some((r) => /goal/.test(r)));
    assert.ok(m.get('physics.forces')!.blocks >= 1, 'strong topics still get some review');
  });

  test('a weak prerequisite is scheduled before the topic that depends on it', () => {
    const p = planRevision(TOPICS, [], { kind: 'daily', today: TODAY, minutesPerDay: 100 });
    const order = studyBlocks(p).map((b) => b.topicId);
    const firstQ = order.indexOf('math.quadratics');
    const firstL = order.indexOf('math.linear-equations');
    assert.ok(firstL !== -1 && (firstQ === -1 || firstL < firstQ));
    assert.ok(studyBlocks(p).some((b) => b.activity === 'prerequisite-review' && /Prerequisite of/.test(b.reason)));
  });

  test('expired goals are not boosted and are reported', () => {
    const late = t('bio12.enzymes', 'biology', { goalPriority: 1, goalDay: TODAY - 1 });
    assert.ok(topicScore(late, TODAY).score < topicScore(t('bio12.enzymes', 'biology', { goalPriority: 1 }), TODAY).score);
    const p = planRevision([late], [], { kind: 'daily', today: TODAY, minutesPerDay: 30 });
    assert.ok(p.warnings.some((w) => /passed/.test(w)));
  });

  test('unrealistic goal deadlines are flagged', () => {
    const tight = [t('a.one', 'mathematics', { goalPriority: 3, goalDay: TODAY }), t('a.two', 'mathematics', { goalPriority: 1 }), t('a.three', 'physics', { userWeight: 3 })];
    const p = planRevision(tight, [], { kind: 'weekly', today: TODAY, minutesPerDay: 25 });
    assert.ok(p.warnings.some((w) => /deadline may not be realistic/.test(w)));
  });
});

describe('workload, balance and mixing', () => {
  test('never exceeds the day capacity, the block cap or the per-topic share', () => {
    const p = planRevision(TOPICS, [{ day: TODAY, topicId: 'math.quadratics', count: 40 }], { kind: 'weekly', today: TODAY, minutesPerDay: 200, maxBlocksPerDay: 5, maxTopicShare: 0.4 });
    for (const d of p.days) {
      assert.ok(d.plannedMinutes <= d.capacityMinutes);
      const study = d.blocks.filter((b) => b.kind === 'study');
      assert.ok(study.length <= 5);
      const counts = new Map<string, number>();
      for (const b of study) counts.set(b.topicId!, (counts.get(b.topicId!) ?? 0) + 1);
      assert.ok([...counts.values()].every((c) => c <= 2));
      for (let i = 1; i < study.length; i++) assert.notEqual(study[i]!.topicId, study[i - 1]!.topicId, 'no topic twice in a row');
    }
  });

  test('subjects are interleaved when several are planned', () => {
    const p = planRevision(TOPICS, [], { kind: 'daily', today: TODAY, minutesPerDay: 150 });
    const subjects = studyBlocks(p).map((b) => b.subject);
    assert.ok(new Set(subjects).size >= 3);
  });

  test('unsustainable time budgets are capped with a warning; per-weekday time and rest days', () => {
    const p = planRevision(TOPICS, [], { kind: 'weekly', today: TODAY, minutesPerDay: 900 });
    assert.ok(p.days.every((d) => d.capacityMinutes <= PLANNER_LIMITS.maxMinutesPerDay));
    assert.ok(p.warnings.some((w) => /not sustainable/.test(w)));
    const rest = planRevision(TOPICS, [], { kind: 'weekly', today: TODAY, minutesPerDay: [0, 60, 60, 60, 60, 60, 0] });
    const sat = rest.days.find((d) => (d.day + 4) % 7 === 6)!;
    assert.equal(sat.blocks.length, 0);
  });

  test('flashcards: overdue cards land on day one, are capped, and overflow carries forward', () => {
    const p = planRevision(TOPICS, [{ day: TODAY - 5, topicId: 'math.quadratics', count: 200 }, { day: TODAY + 3, topicId: 'bio12.enzymes', count: 4 }], { kind: 'weekly', today: TODAY, minutesPerDay: 60 });
    const first = p.days[0]!.blocks.find((b) => b.kind === 'flashcards')!;
    assert.ok(first.minutes <= 18, 'at most 30% of the day');
    assert.ok(first.cards! < 200);
    assert.ok(p.days[1]!.blocks.some((b) => b.kind === 'flashcards'), 'overflow carried to the next day');
  });
});

describe('scheduling boundaries and validation', () => {
  test('exam date boundaries', () => {
    assert.throws(() => planRevision(TOPICS, [], { kind: 'exam-countdown', today: TODAY, minutesPerDay: 60 }), /examDay/);
    assert.throws(() => planRevision(TOPICS, [], { kind: 'exam-countdown', today: TODAY, examDay: TODAY, minutesPerDay: 60 }), /after today/);
    const tomorrow = planRevision(TOPICS, [], { kind: 'exam-countdown', today: TODAY, examDay: TODAY + 1, minutesPerDay: 60 });
    assert.equal(tomorrow.days.length, 1);
    assert.ok(tomorrow.days[0]!.blocks.some((b) => b.kind === 'practice-exam'));
    const far = planRevision(TOPICS, [], { kind: 'exam-countdown', today: TODAY, examDay: TODAY + 400, minutesPerDay: 60 });
    assert.equal(far.days.length, PLANNER_LIMITS.horizonDays);
    assert.ok(far.warnings.some((w) => /only the next/.test(w)));
  });

  test('strict date parsing (no impossible dates, no time-zone drift)', () => {
    assert.equal(dateToDay('2026-12-14', 'd'), TODAY);
    for (const bad of ['2026-02-30', '2026-13-01', '14/12/2026', '2026-12-14T00:00:00Z', '', 20261214]) assert.throws(() => dateToDay(bad, 'd'), /invalid/);
  });

  test('zero time, no topics and invalid inputs', () => {
    const none = planRevision(TOPICS, [], { kind: 'weekly', today: TODAY, minutesPerDay: 0 });
    assert.equal(none.totalMinutes, 0);
    assert.ok(none.warnings.some((w) => /No study time/.test(w)));
    assert.ok(planRevision([], [], { kind: 'daily', today: TODAY, minutesPerDay: 30 }).warnings.some((w) => /No topics/.test(w)));
    assert.throws(() => planRevision([TOPICS[0]!, TOPICS[0]!], [], { kind: 'daily', today: TODAY, minutesPerDay: 30 }), /duplicate/);
    assert.throws(() => planRevision(TOPICS, [], { kind: 'monthly' as never, today: TODAY, minutesPerDay: 30 }), /kind/);
    assert.throws(() => planRevision(TOPICS, [], { kind: 'daily', today: TODAY, minutesPerDay: [30, 30] }), /seven/);
    assert.throws(() => planRevision(TOPICS, [], { kind: 'daily', today: TODAY, minutesPerDay: -5 }), /invalid/);
    assert.throws(() => planRevision([{ ...TOPICS[0]!, mastery: 7 }], [], { kind: 'daily', today: TODAY, minutesPerDay: 30 }), /invalid/);
  });

  test('resource exhaustion: too many topics or forecast entries are refused', () => {
    const many = Array.from({ length: PLANNER_LIMITS.topics + 1 }, (_, i) => t(`x.t${i}`, 'general'));
    assert.throws(() => planRevision(many, [], { kind: 'daily', today: TODAY, minutesPerDay: 30 }), /limit exceeded/);
    const fc = Array.from({ length: PLANNER_LIMITS.forecastEntries + 1 }, () => ({ day: TODAY, topicId: 'x', count: 1 }));
    assert.throws(() => planRevision(TOPICS, fc, { kind: 'daily', today: TODAY, minutesPerDay: 30 }), /limit exceeded/);
    const big = planRevision(Array.from({ length: PLANNER_LIMITS.topics }, (_, i) => t(`x.t${i}`, 'general')), [], { kind: 'exam-countdown', today: TODAY, examDay: TODAY + 60, minutesPerDay: 480, blockMinutes: 10, maxBlocksPerDay: 12 });
    assert.ok(big.days.every((d) => d.blocks.length <= 14));
  });
});

describe('engine integration', () => {
  test('uses goals, priorities and history only when memory is enabled', async () => {
    const store = createMemoryStore();
    const engine = createStudyEngine({ store, clock: fixedClock(NOW) });
    const off = await engine.revisionPlan('course-a', { kind: 'weekly', minutesPerDay: 60, subjects: ['physics'] });
    assert.ok(off.warnings.some((w) => /memory is off/.test(w)));
    assert.ok(off.priorities.every((p) => p.topicId.startsWith('physics.')));
    await engine.memory.enable();
    await engine.memory.setGoals('course-a', [{ topicId: 'math.quadratics', priority: 1, by: '2026-12-20' }]);
    for (let i = 0; i < 6; i++) await engine.memory.record('course-a', { topicId: 'math.linear-equations', subject: 'mathematics', activity: 'practice', outcome: 'incorrect', mistake: 'conceptual' });
    const on = await engine.revisionPlan('course-a', { kind: 'exam-countdown', minutesPerDay: 60, examDate: '2026-12-21' });
    const ids = on.priorities.map((p) => p.topicId);
    assert.ok(ids.includes('math.quadratics') && ids.includes('math.linear-equations'));
    assert.ok(!on.warnings.some((w) => /memory is off/.test(w)));
    assert.equal(on.days.length, 7);
    await assert.rejects(engine.revisionPlan('course-a', { kind: 'exam-countdown', minutesPerDay: 60, examDate: '2026-02-30' }), /invalid/);
  });
});
