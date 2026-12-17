// Batch 5 part G: adaptive practice sessions. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptiveStatesFromProfile, buildPracticeSession, createCurriculum, decidePracticeSession, EXTENDED_SYNTHETIC_COURSES, learningProfile,
  resetPracticeSession, SYNTHETIC_COURSES, undoPracticeDecision,
} from '../../../src/study/index.ts';
import type { AdaptiveTopicState } from '../../../src/study/index.ts';

const cur = createCurriculum([...SYNTHETIC_COURSES, ...EXTENDED_SYNTHETIC_COURSES]);
const st = (topicId: string, status: AdaptiveTopicState['status'], daysSinceLast: number | null, extra: Partial<AdaptiveTopicState> = {}): AdaptiveTopicState =>
  ({ topicId, status, attempts: status === 'no-evidence' ? 0 : 6, recurringMisconceptions: [], daysSinceLast, ...extra });

const states: AdaptiveTopicState[] = [
  st('mx.algebra-basics', 'needs-work', 3),
  st('mx.linear-systems', 'developing', 2, { recurringMisconceptions: ['mx.linear-systems:m1'] }),
  st('px.kinematics', 'developing', 20, { corrected: [{ misconceptionId: 'px.kinematics:m1', daysAgo: 2 }] }),
  st('bx.cell-biology', 'secure', 45),
  st('mx.functions', 'developing', 30),
  st('bx.genetics', 'insufficient-evidence', 5),
  st('px.energy', 'no-evidence', null),
];

describe('adaptive practice sessions (G)', () => {
  test('each purpose is chosen from evidence and explained', () => {
    const s = buildPracticeSession(cur, states, { slots: 12 });
    const purposes = new Set(s.slots.map((x) => x.purpose));
    for (const p of ['repeated-misconception', 'recently-corrected', 'weak-prerequisite', 'needs-work', 'progressive', 'transfer', 'retention', 'mastered-maintenance']) assert.ok(purposes.has(p as never), p);
    for (const slot of s.slots) { assert.ok(slot.reason.length > 0); assert.ok(slot.evidence.length > 0); }
    assert.deepEqual(s.notEnoughEvidence, ['bx.genetics', 'px.energy']);
    assert.ok(!s.slots.some((x) => x.topicIds.includes('px.energy')), 'no evidence is never treated as weakness');
  });

  test('a long break starts with an easy warm-up; the rest is interleaved across subjects', () => {
    const s = buildPracticeSession(cur, states, { slots: 6, daysInactive: 30 });
    assert.equal(s.slots[0]!.purpose, 'review-after-inactivity');
    assert.deepEqual(s.slots[0]!.difficulty, [1, 2]);
    for (let i = 2; i < s.slots.length; i++) {
      const a = s.slots[i - 1]!, b = s.slots[i]!;
      assert.ok(!a.topicIds.some((t) => b.topicIds.includes(t)) || s.slots.length <= 2, `slots ${i - 1} and ${i} repeat a topic`);
    }
  });

  test('skip, restore, reorder and undo never change the computed session', () => {
    const s = buildPracticeSession(cur, states, { slots: 4 });
    const [a, b] = s.slots;
    let d = decidePracticeSession(s, { action: 'skip', slotId: a!.id });
    assert.equal(d.slots.some((x) => x.id === a!.id), false);
    d = decidePracticeSession(d, { action: 'restore', slotId: a!.id });
    d = decidePracticeSession(d, { action: 'move-down', slotId: a!.id });
    assert.equal(d.slots[0]!.id, b!.id);
    d = decidePracticeSession(d, { action: 'move-up', slotId: a!.id });
    assert.equal(d.slots[0]!.id, a!.id);
    d = decidePracticeSession(d, { action: 'move-up', slotId: a!.id });
    assert.equal(d.rejected.at(-1)!.reason, 'Already first.');
    d = undoPracticeDecision(undoPracticeDecision(d));
    assert.equal(d.slots[1]!.id, a!.id, 'undo goes back one decision at a time');
    assert.deepEqual(resetPracticeSession(d).slots, s.slots);
    assert.deepEqual(d.base, s.base);
    assert.throws(() => decidePracticeSession(s, { action: 'delete' as never, slotId: a!.id }));
  });

  test('subject restriction never reads other subjects; no gamification in any text', () => {
    const s = buildPracticeSession(cur, states, { slots: 12, subjects: ['biology'] });
    assert.ok(s.slots.every((x) => x.subjects.every((y) => y === 'biology')));
    const text = JSON.stringify(buildPracticeSession(cur, states, { slots: 12, daysInactive: 40 }));
    assert.doesNotMatch(text, /\b(points?|streaks?|badges?|rewards?|level up|xp|leaderboard)\b/i);
  });

  test('invalid states and options are refused', () => {
    assert.throws(() => buildPracticeSession(cur, [st('nope', 'secure', 1)]));
    assert.throws(() => buildPracticeSession(cur, [states[0]!, states[0]!]));
    assert.throws(() => buildPracticeSession(cur, [{ ...states[0]!, attempts: -1 }]));
    assert.throws(() => buildPracticeSession(cur, states, { slots: 0 }));
    assert.throws(() => buildPracticeSession(cur, states, { slots: 99 }));
  });

  test('builds from a learning profile; empty evidence gives a notice, not a guess', () => {
    const p = learningProfile([], cur, { today: '2026-12-10' });
    const s = buildPracticeSession(cur, adaptiveStatesFromProfile(p, {}));
    assert.equal(s.slots.length, 0);
    assert.match(s.notices[0]!, /not enough evidence/);
  });
});
