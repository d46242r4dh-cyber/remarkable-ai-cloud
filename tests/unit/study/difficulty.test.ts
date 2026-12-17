// Adaptive difficulty engine (Agent 4).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createCurriculum, DEFAULT_DIFFICULTY_CONFIG, difficultyConfig, estimateTopic, recommendDifficulty,
  recommendPrerequisites, SYNTHETIC_COURSES, topicsNeedingPractice,
} from '../../../src/study/index.ts';
import { ev, hintDependent, steadyLearner, strugglingQuadratics } from '../../fixtures/study/profiles.ts';

const T = 'math.linear-equations';

describe('proficiency estimates', () => {
  test('no evidence gives the prior with high uncertainty; evidence narrows it', () => {
    const none = estimateTopic(T, []);
    assert.equal(none.mastery, 0.5);
    assert.equal(none.evidence, 'none');
    const some = estimateTopic(T, steadyLearner());
    assert.ok(some.mastery > 0.8);
    assert.ok(some.uncertainty < none.uncertainty);
    assert.equal(some.evidence, 'sufficient');
  });

  test('hints reduce credit; skipped attempts carry no evidence', () => {
    const plain = estimateTopic('physics.forces', hintDependent().map((e) => ({ ...e, hintsUsed: 0 })));
    const hinted = estimateTopic('physics.forces', hintDependent());
    assert.ok(hinted.mastery < plain.mastery);
    assert.equal(estimateTopic(T, [ev(T, 'skipped', 0), ev(T, 'skipped', 1)]).evidence, 'none');
  });

  test('deterministic: same events, same estimate', () => {
    assert.deepEqual(estimateTopic(T, steadyLearner()), estimateTopic(T, steadyLearner()));
  });
});

describe('difficulty recommendations', () => {
  test('a single correct answer never increases difficulty', () => {
    const r = recommendDifficulty(T, [ev(T, 'correct', 0, { difficulty: 5 })]);
    assert.equal(r.change, 'hold');
    assert.match(r.reasons.join(' '), /one answer is not enough evidence/);
  });

  test('a single mistake never decreases difficulty', () => {
    const r = recommendDifficulty(T, [...steadyLearner(), ev(T, 'incorrect', 9)]);
    assert.notEqual(r.change, 'decrease');
  });

  test('demonstrated understanding increases difficulty with explained reasons; time is ignored', () => {
    const r = recommendDifficulty(T, steadyLearner());
    assert.equal(r.change, 'increase');
    assert.equal(r.level, 'advanced');
    assert.match(r.reasons.join(' '), /Completion time was not considered/);
  });

  test('repeated mistakes reduce difficulty one level', () => {
    const r = recommendDifficulty('math.quadratics', strugglingQuadratics());
    assert.equal(r.change, 'decrease');
    assert.equal(r.level, 'beginner');
    assert.match(r.reasons[0]!, /last 3 attempts were incorrect/);
  });

  test('correct answers that needed hints do not promote', () => {
    const r = recommendDifficulty('physics.forces', hintDependent());
    assert.equal(r.change, 'hold');
    assert.match(r.reasons.join(' '), /needed hints/);
  });

  test('at the lowest level, repeated mistakes hold and point to prerequisites', () => {
    const events = [0, 1, 2].map((d) => ev(T, 'incorrect', d, { difficulty: 1 }));
    const r = recommendDifficulty(T, events);
    assert.equal(r.change, 'hold');
    assert.equal(r.level, 'beginner');
    assert.match(r.reasons.join(' '), /prerequisites/);
  });

  test('easy-level successes do not count as evidence at a harder current level', () => {
    const easy = [0, 1, 2, 3, 4].map((d) => ev(T, 'correct', d, { difficulty: 1 }));
    const r = recommendDifficulty(T, easy, { current: 'intermediate' });
    assert.equal(r.change, 'hold');
  });
});

describe('configuration', () => {
  test('overrides are bounded and checked for consistency', () => {
    assert.equal(difficultyConfig({ minEvidence: 6 }).minEvidence, 6);
    assert.throws(() => difficultyConfig({ minEvidence: 1 }), /minEvidence/);
    assert.throws(() => difficultyConfig({ repeatedMistakes: 1 }), /repeatedMistakes/);
    assert.throws(() => difficultyConfig({ promoteMastery: 0.99 }), /promoteMastery/);
    assert.throws(() => difficultyConfig({ demoteMastery: 0.6, promoteMastery: 0.6 }), /demoteMastery/);
    assert.throws(() => difficultyConfig({ bogus: 1 } as never), /bogus/);
    assert.throws(() => difficultyConfig({ minEvidence: 4.5 }), /minEvidence/);
    assert.equal(DEFAULT_DIFFICULTY_CONFIG.repeatedMistakes >= 2, true);
  });

  test('a stricter configuration delays promotion', () => {
    const r = recommendDifficulty(T, steadyLearner(), { config: difficultyConfig({ minEvidence: 8 }) });
    assert.equal(r.change, 'hold');
  });
});

describe('prerequisites and practice needs', () => {
  const c = createCurriculum(SYNTHETIC_COURSES);
  test('recommends unpractised or weak prerequisites, nearest first', () => {
    const recs = recommendPrerequisites('math.quadratics', c, strugglingQuadratics());
    assert.deepEqual(recs.map((r) => r.topicId), ['math.linear-equations', 'math.arithmetic']);
    const none = recommendPrerequisites('math.quadratics', c, [...steadyLearner(), ...[0, 1, 2, 3, 4].map((d) => ev('math.arithmetic', 'correct', d))]);
    assert.deepEqual(none, []);
  });

  test('topics needing practice need at least two attempts', () => {
    assert.deepEqual(topicsNeedingPractice([ev(T, 'incorrect', 0)]), []);
    assert.deepEqual(topicsNeedingPractice(strugglingQuadratics()).map((t) => t.topicId), ['math.quadratics']);
  });
});
