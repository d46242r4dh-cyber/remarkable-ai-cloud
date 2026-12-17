// Personalised learning pathways (batch 4 part C). Synthetic curriculum only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PathwayTopicState } from '../../../src/study/index.ts';
import {
  analyzeMastery, buildPathway, createCurriculum, decidePathway, pathwayStatesFromMastery, resetPathway, SYNTHETIC_COURSES, undoLastDecision,
} from '../../../src/study/index.ts';

const cur = createCurriculum(SYNTHETIC_COURSES);
const st = (topicId: string, status: PathwayTopicState['status'], estimate: number | null = null, daysSinceLast: number | null = 1, activeMisconceptions = 0): PathwayTopicState => ({ topicId, status, estimate, daysSinceLast, activeMisconceptions });
const kinds = (p: ReturnType<typeof buildPathway>) => p.steps.map((s) => `${s.kind}:${s.topicIds.join('+')}`);

describe('prerequisites, gaps and sequencing', () => {
  test('a goal with nothing studied: prerequisites first, in dependency order, each explained', () => {
    const p = buildPathway(cur, [], { goals: ['physics.energy'] });
    assert.deepEqual(kinds(p), ['fill-gap:math.arithmetic', 'fill-gap:math.linear-equations', 'fill-gap:physics.kinematics', 'fill-gap:physics.forces', 'learn:physics.energy']);
    for (const s of p.steps) { assert.ok(s.reasons.length > 0); assert.deepEqual(s.supports, ['physics.energy']); assert.ok(s.difficulty[0] <= s.difficulty[1]); }
    assert.deepEqual(p.gaps.map((g) => g.topicId), ['math.arithmetic', 'math.linear-equations', 'physics.forces', 'physics.kinematics']);
    assert.deepEqual(p.gaps.find((g) => g.topicId === 'physics.forces')!.blocks, ['physics.energy']);
  });

  test('secure prerequisites are left out with a reason; weak ones get targeted revision; misconceptions are remediated', () => {
    const p = buildPathway(cur, [st('math.arithmetic', 'demonstrated', 0.9), st('math.linear-equations', 'estimated', 0.4), st('physics.kinematics', 'estimated', 0.7, 2, 1)], { goals: ['physics.forces'] });
    assert.deepEqual(p.alreadySecure.map((a) => a.topicId), ['math.arithmetic']);
    assert.deepEqual(kinds(p).slice(0, 3), ['fill-gap:math.linear-equations', 'remediate:physics.kinematics', 'learn:physics.forces']);
    assert.match(p.steps[0]!.reasons[0]!, /40%/);
  });

  test('progressive difficulty follows the estimate; a long-unpractised mastered topic is revisited', () => {
    const p = buildPathway(cur, [st('math.arithmetic', 'demonstrated', 0.95, 45), st('math.linear-equations', 'estimated', 0.75)], { goals: ['math.quadratics'], mixedRevision: false });
    assert.deepEqual(kinds(p), ['return-to-mastered:math.arithmetic', 'progressive-practice:math.linear-equations', 'learn:math.quadratics']);
    assert.deepEqual(p.steps[1]!.difficulty, [3, 5]);
    assert.match(p.steps[0]!.reasons[0]!, /45 days/);
  });
});

describe('long inactivity and mixed revision', () => {
  test('after a long break a short easier warm-up comes first', () => {
    const states = [st('math.arithmetic', 'demonstrated', 0.9, 40), st('math.linear-equations', 'estimated', 0.7, 40)];
    const p = buildPathway(cur, states, { goals: ['math.functions'], daysInactive: 40 });
    assert.equal(p.steps[0]!.kind, 're-entry-review');
    assert.deepEqual(p.steps[0]!.difficulty, [1, 2]);
    assert.match(p.steps[0]!.reasons[0]!, /40 days/);
    assert.notEqual(buildPathway(cur, states, { goals: ['math.functions'], daysInactive: 3 }).steps[0]!.kind, 're-entry-review');
  });

  test('mixed revision interleaves subjects', () => {
    const p = buildPathway(cur, [st('math.arithmetic', 'estimated', 0.7), st('math.linear-equations', 'estimated', 0.7), st('physics.kinematics', 'estimated', 0.7)], { goals: ['physics.forces', 'math.quadratics'] });
    const mixed = p.steps.find((s) => s.kind === 'mixed-revision')!;
    assert.deepEqual(mixed.subjects, ['mathematics', 'physics']);
    assert.deepEqual(mixed.topicIds, ['math.arithmetic', 'physics.kinematics', 'math.linear-equations']);
  });
});

describe('reversible learner decisions', () => {
  test('skip warns dependents; undo and reset restore the computed pathway; base never changes', () => {
    const p = buildPathway(cur, [], { goals: ['math.quadratics'] });
    const skipped = decidePathway(cur, p, { action: 'skip', stepId: 'fill-gap:math.arithmetic' });
    assert.ok(!kinds(skipped).includes('fill-gap:math.arithmetic'));
    assert.match(skipped.steps.find((s) => s.topicIds.includes('math.quadratics'))!.warnings[0]!, /math\.arithmetic/);
    assert.deepEqual(skipped.base, p.base);
    assert.deepEqual(undoLastDecision(cur, skipped).steps, p.steps);
    const restored = decidePathway(cur, skipped, { action: 'restore', stepId: 'fill-gap:math.arithmetic' });
    assert.deepEqual(restored.steps, p.steps);
    assert.deepEqual(resetPathway(cur, restored).decisions, []);
  });

  test('move-earlier respects prerequisites; impossible decisions are rejected with a reason, not applied', () => {
    const p = buildPathway(cur, [st('math.arithmetic', 'demonstrated', 0.9)], { goals: ['math.trigonometry', 'math.linear-equations'] });
    assert.deepEqual(kinds(p), ['learn:math.linear-equations', 'learn:math.trigonometry']);
    const moved = decidePathway(cur, p, { action: 'move-earlier', stepId: 'learn:math.trigonometry' });
    assert.deepEqual(kinds(moved), ['learn:math.trigonometry', 'learn:math.linear-equations']);
    const q = buildPathway(cur, [], { goals: ['math.quadratics'] });
    const bad = decidePathway(cur, q, { action: 'move-earlier', stepId: 'learn:math.quadratics' });
    assert.deepEqual(bad.steps, q.steps);
    assert.match(bad.rejected[0]!.reason, /builds on/);
    assert.match(decidePathway(cur, q, { action: 'skip', stepId: 'nope' }).rejected[0]!.reason, /No such step/);
    assert.throws(() => decidePathway(cur, q, { action: 'delete', stepId: 'x' } as never));
  });
});

describe('validation and adapter', () => {
  test('unknown goals and bad options fail closed', () => {
    assert.throws(() => buildPathway(cur, [], { goals: [] }));
    assert.throws(() => buildPathway(cur, [], { goals: ['no.such'] }));
    assert.throws(() => buildPathway(cur, [], { goals: ['math.quadratics'], maxSteps: 0 }));
    assert.throws(() => buildPathway(cur, [], { goals: ['math.quadratics'], daysInactive: -1 }));
  });

  test('batch 3 mastery analysis feeds pathways', () => {
    const events = [1, 2, 3, 4].map((d) => ({ topicId: 'math.arithmetic', subject: 'mathematics' as const, activity: 'practice' as const, outcome: 'correct' as const, hintsUsed: 0, difficulty: 2, questionKey: `q${d}`, at: `2026-12-0${d}T10:00:00Z` }));
    const states = pathwayStatesFromMastery(analyzeMastery(events, { today: '2026-12-05', curriculum: cur }));
    const p = buildPathway(cur, states, { goals: ['math.linear-equations'] });
    assert.deepEqual(p.alreadySecure.map((a) => a.topicId), ['math.arithmetic']);
    assert.deepEqual(kinds(p), ['learn:math.linear-equations']);
  });
});
