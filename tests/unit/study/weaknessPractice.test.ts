// Weakness identification and targeted practice (Agent 4).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeWeaknesses, createCurriculum, createQuestionBank, questionKey, recommendPractice, SYNTHETIC_COURSES,
  SYNTHETIC_QUESTIONS, weakTopicIds,
} from '../../../src/study/index.ts';
import { ev, hintDependent, inconsistent, steadyLearner, strugglingQuadratics } from '../../fixtures/study/profiles.ts';

const curriculum = createCurriculum(SYNTHETIC_COURSES);
const bank = createQuestionBank(SYNTHETIC_QUESTIONS);
const TODAY = Math.floor(Date.UTC(2026, 10, 10) / 86_400_000);

describe('weakness identification', () => {
  test('repeated conceptual and calculation mistakes, topic difficulty and a possible prerequisite gap', () => {
    const r = analyzeWeaknesses(strugglingQuadratics(), { today: TODAY, curriculum });
    const kinds = r.weaknesses.map((w) => w.kind);
    assert.ok(kinds.includes('repeated-conceptual-mistakes'));
    assert.ok(kinds.includes('possible-prerequisite-gap'));
    const concept = r.weaknesses.find((w) => w.kind === 'repeated-conceptual-mistakes')!;
    assert.equal(concept.status, 'demonstrated');
    assert.ok(concept.confidence > 0 && concept.confidence < 1);
    assert.ok(concept.evidence.length > 0);
    assert.ok(concept.recommendedMaterial.length > 0);
    assert.equal(concept.suggestedLevel, 'beginner');
    assert.ok(concept.nextActivity.description.length > 0);
    const gap = r.weaknesses.find((w) => w.kind === 'possible-prerequisite-gap')!;
    assert.match(gap.summary, /may relate to/);
    assert.equal(gap.nextActivity.kind, 'prerequisite-review');
  });

  test('every finding provides the six required parts', () => {
    const r = analyzeWeaknesses([...strugglingQuadratics(), ...hintDependent(), ...inconsistent()], { today: TODAY, curriculum });
    for (const w of r.weaknesses) {
      assert.ok(w.summary && w.evidence.length > 0 && typeof w.confidence === 'number' && w.recommendedMaterial.length > 0 && w.suggestedLevel && w.nextActivity.kind, w.kind);
    }
  });

  test('hint dependence and inconsistent performance are detected', () => {
    const kinds = analyzeWeaknesses([...hintDependent(), ...inconsistent()], { today: TODAY, curriculum }).weaknesses.map((w) => `${w.kind}:${w.topicId}`);
    assert.ok(kinds.includes('hint-dependence:physics.forces'));
    assert.ok(kinds.includes('inconsistent-performance:bio12.enzymes'));
  });

  test('insufficient evidence is reported separately from demonstrated difficulty', () => {
    const r = analyzeWeaknesses([ev('math.functions', 'incorrect', 0)], { today: TODAY, curriculum });
    assert.deepEqual(r.weaknesses, []);
    assert.deepEqual(r.insufficientEvidence, [{ topicId: 'math.functions', attempts: 1, needed: 4 }]);
    const two = analyzeWeaknesses([ev('math.functions', 'incorrect', 0), ev('math.functions', 'incorrect', 1)], { today: TODAY, curriculum });
    assert.ok(two.weaknesses.some((w) => w.kind === 'topic-difficulty' && w.status === 'insufficient-evidence'));
    assert.deepEqual(weakTopicIds(two), []);
  });

  test('a strong learner has no weaknesses; long gaps suggest revision', () => {
    assert.deepEqual(analyzeWeaknesses(steadyLearner(), { today: TODAY, curriculum }).weaknesses, []);
    const later = analyzeWeaknesses(steadyLearner(), { today: TODAY + 60, curriculum });
    assert.deepEqual(later.weaknesses.map((w) => w.kind), ['needs-revision']);
  });

  test('a mistake pattern followed by sustained success is treated as resolved', () => {
    const history = [...strugglingQuadratics(), ...[5, 6, 7, 8, 9].map((d) => ev('math.quadratics', 'correct', d))];
    const r = analyzeWeaknesses(history, { today: TODAY, curriculum });
    assert.ok(!r.weaknesses.some((w) => w.kind === 'repeated-conceptual-mistakes' || w.kind === 'possible-prerequisite-gap'));
  });

  test('neutral wording: findings describe work, never the person', () => {
    const r = analyzeWeaknesses([...strugglingQuadratics(), ...hintDependent(), ...inconsistent()], { today: TODAY + 90, curriculum });
    const text = JSON.stringify(r.weaknesses);
    assert.doesNotMatch(text, /\b(incapable|stupid|lazy|bad at|can't learn|cannot learn|weak student|poor student|not smart|unintelligent|disorder|disability)\b/i);
  });
});

describe('targeted practice', () => {
  const base = { bank, curriculum, today: TODAY, seed: 'seed-1' };

  test('reproducible selection for the same seed; different seeds may differ', () => {
    const a = recommendPractice({ ...base, events: strugglingQuadratics(), count: 6 });
    const b = recommendPractice({ ...base, events: strugglingQuadratics(), count: 6 });
    assert.deepEqual(a, b);
  });

  test('mistake correction and prerequisite review come first for a struggling topic', () => {
    const plan = recommendPractice({ ...base, events: strugglingQuadratics(), count: 6, subject: 'mathematics' });
    assert.equal(plan.items[0]!.purpose, 'mistake-correction');
    assert.equal(plan.items[0]!.topicId, 'math.quadratics');
    assert.ok(plan.items.some((i) => i.purpose === 'prerequisite-review' && i.topicId === 'math.linear-equations'));
    assert.equal(new Set(plan.items.map((i) => i.questionId)).size, plan.items.length);
    const perTopic = new Map<string, number>();
    for (const i of plan.items) perTopic.set(i.topicId, (perTopic.get(i.topicId) ?? 0) + 1);
    assert.ok([...perTopic.values()].every((n) => n <= 3));
  });

  test('progressive difficulty and transfer questions for demonstrated understanding', () => {
    const plan = recommendPractice({ ...base, events: steadyLearner(), count: 6, subject: 'mathematics' });
    const linear = plan.items.filter((i) => i.topicId === 'math.linear-equations');
    assert.ok(linear.some((i) => i.purpose === 'progressive' && i.difficulty >= 3));
    assert.ok(linear.some((i) => i.purpose === 'transfer' && bank.get(i.questionId)!.transfer === true));
  });

  test('goals with dates are prioritized; past goals are ignored with a warning', () => {
    const plan = recommendPractice({ ...base, events: [], count: 4, goals: [{ topicId: 'bio12.enzymes', by: '2026-11-20' }, { topicId: 'physics.circuits', by: '2026-01-01' }] });
    assert.equal(plan.items[0]!.purpose, 'goal');
    assert.equal(plan.items[0]!.topicId, 'bio12.enzymes');
    assert.ok(plan.warnings.some((w) => /already passed/.test(w)));
    assert.ok(plan.warnings.some((w) => /No learning history/.test(w)));
  });

  test('recently attempted questions are not repeated', () => {
    const recent = [ev('math.quadratics', 'incorrect', 9, { mistake: 'conceptual', questionKey: questionKey('m-quad-1') }), ...strugglingQuadratics()];
    const plan = recommendPractice({ ...base, events: recent, count: 10, subject: 'mathematics' });
    assert.ok(!plan.items.some((i) => i.questionId === 'm-quad-1'));
  });

  test('spaced review from due flashcard topics and a fixed difficulty preference', () => {
    const plan = recommendPractice({ ...base, events: [], count: 3, dueTopics: ['bio12.dna-structure'], preference: 'beginner' });
    assert.ok(plan.items.some((i) => i.purpose === 'spaced-review' && i.topicId === 'bio12.dna-structure'));
    assert.ok(plan.items.every((i) => i.difficulty <= 3));
  });

  test('bounds and malformed input', () => {
    assert.throws(() => recommendPractice({ ...base, events: [], count: 0 }), /count/);
    assert.throws(() => recommendPractice({ ...base, events: [], count: 51 }), /limit exceeded/);
    assert.throws(() => recommendPractice({ ...base, events: [], count: 3, goals: [{ topicId: 'Bad Topic!' }] }), /goals/);
    assert.throws(() => recommendPractice({ ...base, events: [], count: 3, goals: [{ topicId: 'math.functions', by: 'next week' }] }), /goals.by/);
    assert.throws(() => recommendPractice({ ...base, events: [], count: 3, seed: '' }), /seed/);
  });
});
