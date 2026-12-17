// Targeted practice sets (batch 3 part G). Synthetic bank and events only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { LearningEvent } from '../../../src/study/index.ts';
import { buildPracticeSet, createCurriculum, createQuestionBank, dateToDay, gradePracticeSet, questionKey, SYNTHETIC_COURSES, SYNTHETIC_QUESTIONS } from '../../../src/study/index.ts';

const bank = createQuestionBank(SYNTHETIC_QUESTIONS);
const cur = createCurriculum(SYNTHETIC_COURSES);
const TODAY = dateToDay('2026-05-10', 'today');
const ev = (topicId: string, outcome: LearningEvent['outcome'], day: string, extra: Partial<LearningEvent> = {}): LearningEvent =>
  ({ topicId, subject: 'mathematics', activity: 'practice', outcome, hintsUsed: 0, difficulty: 2, at: `${day}T09:00:00Z`, ...extra });
const base = { count: 6, seed: 's1', today: TODAY };

describe('set kinds', () => {
  test('topic-focused stays on the topic; the paper never contains keys or explanations', () => {
    const s = buildPracticeSet(bank, { ...base, kind: 'topic-focused', topics: ['math.linear-equations'] });
    assert.ok(s.items.length > 0 && s.items.every((i) => i.topicId === 'math.linear-equations'));
    const paperJson = JSON.stringify(s.paper);
    for (const e of s.key.entries) {
      assert.ok(!paperJson.includes(e.explanation), 'explanation leaked into the paper');
      assert.doesNotMatch(paperJson, /"key"|correctIndex|accepted|modelAnswer|markingCriteria/);
    }
    assert.equal(s.key.examId, s.paper.id);
  });

  test('progression orders questions from easier to harder', () => {
    const s = buildPracticeSet(bank, { ...base, kind: 'progression', topics: ['math.linear-equations', 'math.arithmetic'] });
    for (let i = 1; i < s.items.length; i++) assert.ok(s.items[i - 1]!.difficulty <= s.items[i]!.difficulty);
  });

  test('mixed and cumulative sets interleave topics', () => {
    const s = buildPracticeSet(bank, { ...base, kind: 'mixed', topics: ['math.arithmetic', 'math.quadratics', 'physics.forces'] });
    let adjacent = 0;
    for (let i = 1; i < s.items.length; i++) if (s.items[i]!.topicId === s.items[i - 1]!.topicId) adjacent++;
    assert.equal(adjacent, 0);
    const c = buildPracticeSet(bank, { ...base, kind: 'cumulative', events: [ev('math.arithmetic', 'correct', '2026-04-01'), ev('physics.forces', 'correct', '2026-04-02')] });
    assert.deepEqual([...new Set(c.items.map((i) => i.topicId))].sort(), ['math.arithmetic', 'physics.forces']);
  });

  test('prerequisite review draws from prerequisites with reasons', () => {
    const s = buildPracticeSet(bank, { ...base, kind: 'prerequisite-review', topics: ['math.quadratics'], curriculum: cur });
    assert.ok(s.items.length > 0);
    assert.ok(s.items.every((i) => ['math.linear-equations', 'math.arithmetic'].includes(i.topicId)));
    assert.match(s.items[0]!.reason, /supports Quadratic equations/);
  });

  test('misconception-focused needs a REPEATED mistake pattern; correction follows any recent mistake', () => {
    const once = [ev('physics.forces', 'incorrect', '2026-05-01', { mistake: 'conceptual' })];
    assert.equal(buildPracticeSet(bank, { ...base, kind: 'misconception', events: once, curriculum: cur }).items.length, 0);
    assert.ok(buildPracticeSet(bank, { ...base, kind: 'correction', events: once, curriculum: cur }).items.every((i) => i.topicId === 'physics.forces'));
    const twice = [...once, ev('physics.forces', 'incorrect', '2026-05-02', { mistake: 'conceptual' })];
    const m = buildPracticeSet(bank, { ...base, kind: 'misconception', events: twice, curriculum: cur });
    assert.ok(m.items.length > 0 && m.items.every((i) => i.topicId === 'physics.forces'));
    assert.match(m.items[0]!.reason, /recurring conceptual mistake/);
  });

  test('exam-comparison builds two parallel halves of similar difficulty', () => {
    const s = buildPracticeSet(bank, { ...base, kind: 'exam-comparison', count: 4, topics: ['math.linear-equations'] });
    const a = s.items.filter((i) => i.half === 'A'), b = s.items.filter((i) => i.half === 'B');
    assert.equal(a.length, b.length);
    assert.ok(a.length >= 1);
    for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i]!.difficulty - b[i]!.difficulty) <= 2);
  });

  test('validation', () => {
    assert.throws(() => buildPracticeSet(bank, { ...base, kind: 'nope' as never }), /kind/);
    assert.throws(() => buildPracticeSet(bank, { ...base, kind: 'topic-focused' }), /topics/);
    assert.throws(() => buildPracticeSet(bank, { ...base, kind: 'follow-up' }), /previous/);
    assert.throws(() => buildPracticeSet(bank, { ...base, kind: 'mixed', count: 99 }), /count/);
    assert.throws(() => buildPracticeSet(bank, { ...base, kind: 'prerequisite-review', topics: ['math.quadratics'] }), /curriculum/);
  });
});

describe('repetition and grading', () => {
  test('recently attempted questions are not repeated; deterministic for a seed', () => {
    const recent = ['m-lin-1', 'm-lin-2', 'm-lin-3'].map((id, i) => ev('math.linear-equations', 'correct', `2026-05-0${i + 7}`, { questionKey: questionKey(id) }));
    const s = buildPracticeSet(bank, { ...base, kind: 'topic-focused', topics: ['math.linear-equations'], events: recent });
    assert.ok(s.items.every((i) => !['m-lin-1', 'm-lin-2', 'm-lin-3'].includes(i.questionId)));
    assert.ok(s.warnings.some((w) => /avoid repetition/.test(w)));
    const again = buildPracticeSet(bank, { ...base, kind: 'topic-focused', topics: ['math.linear-equations'], events: recent });
    assert.deepEqual(again, s);
  });

  test('written answers go to human review and are never marked certainly wrong', async () => {
    const s = buildPracticeSet(bank, { ...base, kind: 'topic-focused', count: 8, topics: ['math.linear-equations'] });
    const written = s.items.find((i) => i.grading === 'human-review');
    assert.ok(written !== undefined, 'fixture contains a concept-explanation question');
    const responses: Record<string, string> = {};
    for (const i of s.items) responses[i.questionId] = 'something unclear and partly relevant about both sides';
    const g = await gradePracticeSet(s, responses);
    assert.ok(g.forReview.some((r) => r.questionId === written.questionId));
    assert.ok(!g.graded.some((r) => r.questionId === written.questionId));
    const res = g.result.results.find((r) => r.questionId === written.questionId)!;
    assert.ok(!(res.certain && res.status === 'incorrect'), 'ambiguous written answer marked certainly wrong');
  });

  test('follow-up uses certain mistakes only and excludes the previous questions', async () => {
    const s = buildPracticeSet(bank, { ...base, kind: 'topic-focused', count: 2, topics: ['math.arithmetic'] });
    const responses: Record<string, string> = {};
    for (const i of s.items) responses[i.questionId] = s.paper.questions.find((q) => q.id === i.questionId)!.type === 'true-false' ? 'true' : '999';
    const g = await gradePracticeSet(s, responses);
    const f = buildPracticeSet(bank, { ...base, kind: 'follow-up', previous: g.result, seed: 's2' });
    assert.ok(f.items.every((i) => !s.items.some((p) => p.questionId === i.questionId)));
    assert.equal(f.items.length, 1);
    assert.equal(f.items[0]!.topicId, 'math.arithmetic');
    assert.match(f.items[0]!.reason, /after a mistake/);
  });

  test('exam-comparison grading reports halves with secured marks only', async () => {
    const s = buildPracticeSet(bank, { ...base, kind: 'exam-comparison', count: 4, topics: ['math.linear-equations'] });
    const g = await gradePracticeSet(s, {});
    assert.deepEqual({ A: g.halves!.A, B: g.halves!.B }, { A: 0, B: 0 });
    assert.match(g.halves!.note, /Secured marks only/);
  });
});
