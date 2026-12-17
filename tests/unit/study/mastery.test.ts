// Mastery and gap intelligence (batch 3 part E). Synthetic events only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { LearningEvent } from '../../../src/study/index.ts';
import { analyzeMastery, createCurriculum, createStudyEngine, fixedClock, SYNTHETIC_COURSES } from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const cur = createCurriculum(SYNTHETIC_COURSES);
let n = 0;
const ev = (topicId: string, outcome: LearningEvent['outcome'], day: string, extra: Partial<LearningEvent> = {}): LearningEvent => ({
  topicId, subject: 'mathematics', activity: 'practice', outcome, hintsUsed: 0, difficulty: 2,
  questionKey: `q${n++}`, at: `${day}T10:00:00Z`, ...(outcome === 'incorrect' ? { mistake: 'conceptual' as const } : {}), ...extra,
});
const TODAY = '2026-03-20';
const one = (events: LearningEvent[], topic = 'math.arithmetic', extra = {}) => analyzeMastery(events, { today: TODAY, ...extra }).find((m) => m.topicId === topic)!;

describe('evidence status', () => {
  test('one correct answer is never mastery; one incorrect answer is never inability', () => {
    const c = one([ev('math.arithmetic', 'correct', '2026-03-19')]);
    assert.equal(c.status, 'insufficient-evidence');
    assert.equal(c.action, 'gather-evidence');
    const w = one([ev('math.arithmetic', 'incorrect', '2026-03-19')]);
    assert.equal(w.status, 'insufficient-evidence');
    assert.match(w.reasons.join(' '), /does not mean the topic is out of reach/);
  });

  test('demonstrated needs independent correct work on several questions and days', () => {
    const sameDay = [1, 2, 3, 4].map(() => ev('math.arithmetic', 'correct', '2026-03-19'));
    assert.equal(one(sameDay).status, 'estimated', 'all on one day is not enough');
    const hinted = ['2026-03-17', '2026-03-18', '2026-03-19'].map((d) => ev('math.arithmetic', 'correct', d, { hintsUsed: 2 }));
    assert.equal(one(hinted).status, 'estimated', 'correct only with hints is not independent');
    const repeatQ = ['2026-03-17', '2026-03-18', '2026-03-19'].map((d) => ev('math.arithmetic', 'correct', d, { questionKey: 'same' }));
    assert.equal(one(repeatQ).status, 'estimated', 'the same question repeated is not enough');
    const good = ['2026-03-17', '2026-03-18', '2026-03-19'].map((d) => ev('math.arithmetic', 'correct', d));
    assert.equal(one(good).status, 'demonstrated');
    assert.match(one(sameDay).reasons.join(' '), /another day/);
  });

  test('not-yet-studied topics are reported separately and prerequisites are surfaced', () => {
    const r = analyzeMastery([], { today: TODAY, curriculum: cur, topics: ['math.quadratics'] });
    assert.deepEqual(r.map((m) => m.topicId).sort(), ['math.arithmetic', 'math.linear-equations', 'math.quadratics']);
    const q = r.find((m) => m.topicId === 'math.quadratics')!;
    assert.equal(q.estimate, null);
    assert.deepEqual(q.signals.prerequisiteGaps, ['math.linear-equations', 'math.arithmetic']);
    assert.equal(q.action, 'learn-prerequisites-first');
    assert.equal(r.find((m) => m.topicId === 'math.arithmetic')!.action, 'learn-new');
    for (const m of r) assert.equal(m.status, 'not-yet-studied');
  });
});

describe('signals', () => {
  test('contradictory evidence is flagged as inconsistent rather than concluded', () => {
    const days = ['2026-03-14', '2026-03-15', '2026-03-16', '2026-03-17', '2026-03-18', '2026-03-19'];
    const flip = days.map((d, i) => ev('math.arithmetic', i % 2 === 0 ? 'correct' : 'incorrect', d, i % 2 === 0 ? {} : { mistake: undefined }));
    const m = one(flip);
    assert.equal(m.signals.inconsistent, true);
    assert.notEqual(m.status, 'demonstrated');
    assert.ok(['confirm-with-mixed-practice', 'misconception-practice'].includes(m.action));
  });

  test('forgotten material: secure work that is old gets a spaced review', () => {
    const old = ['2026-01-10', '2026-01-11', '2026-01-12'].map((d) => ev('math.arithmetic', 'correct', d));
    const m = one(old);
    assert.equal(m.signals.possiblyForgotten, true);
    assert.equal(m.status, 'estimated');
    assert.equal(m.action, 'spaced-review');
    assert.match(m.reasons[0]!, /not practised for \d+ days/);
  });

  test('repeated misconceptions with an unresolved latest attempt lead to misconception practice', () => {
    const ms = ['2026-03-17', '2026-03-18', '2026-03-19'].map((d) => ev('math.arithmetic', 'incorrect', d, { mistake: 'procedural' }));
    const m = one(ms);
    assert.equal(m.signals.repeatedMistake, 'procedural');
    assert.equal(m.signals.unresolved, true);
    assert.equal(m.action, 'misconception-practice');
  });

  test('repeated corrections are credited and resolve the weakness', () => {
    const evs = [
      ev('math.arithmetic', 'incorrect', '2026-03-15', { questionKey: 'a' }), ev('math.arithmetic', 'correct', '2026-03-16', { questionKey: 'a' }),
      ev('math.arithmetic', 'incorrect', '2026-03-17', { questionKey: 'b' }), ev('math.arithmetic', 'correct', '2026-03-18', { questionKey: 'b' }),
      ev('math.arithmetic', 'correct', '2026-03-19', { questionKey: 'c' }),
    ];
    const m = one(evs);
    assert.equal(m.signals.corrections, 2);
    assert.equal(m.signals.unresolved, false);
    assert.match(m.reasons.join(' '), /later corrected/);
  });

  test('transfer is recognised on harder or exam-condition work, and demonstrated topics without it get transfer practice', () => {
    const base = ['2026-03-16', '2026-03-17', '2026-03-18'].map((d) => ev('math.arithmetic', 'correct', d));
    assert.equal(one(base).action, 'transfer-practice');
    const withHard = [...base, ev('math.arithmetic', 'correct', '2026-03-19', { difficulty: 4 })];
    assert.equal(one(withHard).signals.transfer, true);
    assert.equal(one(withHard).action, 'maintain');
    const hintedHard = [...base, ev('math.arithmetic', 'correct', '2026-03-19', { difficulty: 4, hintsUsed: 1 })];
    assert.equal(one(hintedHard).signals.transfer, false, 'hinted work does not count as transfer');
  });

  test('confidence mismatches are flagged only when there is enough evidence', () => {
    const weak = ['2026-03-16', '2026-03-17', '2026-03-18', '2026-03-19'].map((d) => ev('math.arithmetic', 'incorrect', d, { mistake: undefined }));
    assert.equal(one(weak, 'math.arithmetic', { confidence: { 'math.arithmetic': 0.95 } }).signals.confidenceMismatch, 'over-confident');
    const sparse = [ev('math.arithmetic', 'incorrect', '2026-03-19')];
    assert.equal(one(sparse, 'math.arithmetic', { confidence: { 'math.arithmetic': 0.95 } }).signals.confidenceMismatch, null);
    assert.equal(one(weak, 'math.arithmetic', { confidence: { 'math.arithmetic': 7 } }).signals.confidence, null, 'out-of-range confidence ignored');
  });

  test('speed is never an input: identical outcomes at different times of day give identical results', () => {
    const a = ['2026-03-17', '2026-03-18', '2026-03-19'].map((d, i) => ({ ...ev('math.arithmetic', 'correct', d), questionKey: `k${i}` }));
    const b = a.map((e) => ({ ...e, at: e.at.replace('10:00:00', '10:00:05') }));
    assert.deepEqual(one(a), one(b));
  });
});

describe('determinism and engine wiring', () => {
  test('output order is a fixed rule table, then topic id; input order does not matter', () => {
    const evs = [
      ev('math.arithmetic', 'correct', '2026-03-19'),
      ev('physics.motion', 'incorrect', '2026-03-17', { mistake: 'procedural' }), ev('physics.motion', 'incorrect', '2026-03-18', { mistake: 'procedural' }), ev('physics.motion', 'incorrect', '2026-03-19', { mistake: 'procedural' }),
    ];
    const r1 = analyzeMastery(evs, { today: TODAY, curriculum: cur });
    const r2 = analyzeMastery([...evs].reverse(), { today: TODAY, curriculum: cur });
    assert.deepEqual(r1, r2);
    for (let i = 1; i < r1.length; i++) assert.ok(r1[i - 1]!.rank < r1[i]!.rank || (r1[i - 1]!.rank === r1[i]!.rank && r1[i - 1]!.topicId < r1[i]!.topicId));
    assert.ok(r1.every((m) => m.reasons.length > 0));
  });

  test('invalid options are rejected', () => {
    assert.throws(() => analyzeMastery([], { today: '2026-02-30' }), /today/);
    assert.throws(() => analyzeMastery([], { today: TODAY, forgetAfterDays: 0 }), /forgetAfterDays/);
  });

  test('engine.mastery uses history only while memory is enabled', async () => {
    const store = createMemoryStore();
    const eng = createStudyEngine({ store, clock: fixedClock('2026-03-20T09:00:00Z') });
    await eng.memory.enable();
    await eng.memory.record('default', { topicId: 'math.arithmetic', subject: 'mathematics', activity: 'practice', outcome: 'correct', at: '2026-03-19T10:00:00Z' });
    assert.equal((await eng.mastery('default')).find((m) => m.topicId === 'math.arithmetic')!.status, 'insufficient-evidence');
    await eng.memory.disable();
    assert.deepEqual(await eng.mastery('default'), []);
  });
});
