// Advanced learning memory (Agent 4, batch 2): retention, goals, priorities, mastery history,
// misconception resolution, prerequisite mastery, review coverage, deletion and corruption.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createCurriculum, createLearningMemory, createProfileStore, decodeRecord, DEFAULT_RETENTION, describeMisconceptions, encodeRecord,
  fixedClock, misconceptionId, profileKey, RESOLVE_AFTER_CORRECT, SYNTHETIC_COURSES, withStoreLock, writeRecord,
} from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const NOW = '2026-12-14T10:00:00Z';
const curriculum = createCurriculum(SYNTHETIC_COURSES);
const ev = (outcome: 'correct' | 'incorrect', extra: Record<string, unknown> = {}) => ({ topicId: 'math.linear-equations', subject: 'mathematics' as const, activity: 'practice' as const, outcome, ...extra });

async function setup() {
  const store = createMemoryStore();
  const clock = fixedClock(NOW);
  const memory = createLearningMemory(store, clock);
  const profile = createProfileStore(store, memory, clock, curriculum);
  return { store, clock, memory, profile };
}

describe('retention', () => {
  test('defaults, bounds and immediate application', async () => {
    const { memory, clock } = await setup();
    await memory.enable();
    assert.deepEqual(await memory.retention('s'), DEFAULT_RETENTION);
    for (let i = 0; i < 60; i++) await memory.record('s', ev('correct'));
    await memory.setRetention('s', { maxEvents: 50 });
    assert.equal((await memory.events('s')).length, 50);
    clock.advanceDays(10);
    await memory.setRetention('s', { maxEventAgeDays: 7 });
    assert.equal((await memory.events('s')).length, 0);
    for (const bad of [{ maxEvents: 10 }, { maxEvents: 1e9 }, { maxEventAgeDays: 0 }, { maxSessions: 'many' }, { maxHistoryPoints: 1.5 }]) {
      await assert.rejects(memory.setRetention('s', bad as never), /invalid|limit/);
    }
  });
});

describe('goals and priorities', () => {
  test('stored only when memory is enabled; validated and bounded', async () => {
    const { memory } = await setup();
    await assert.rejects(memory.setGoals('s', [{ topicId: 'math.quadratics', priority: 1 }]), /disabled/);
    await memory.enable();
    await memory.setGoals('s', [{ topicId: 'math.quadratics', priority: 1, by: '2027-01-10' } as never]);
    await memory.setPriorities('s', [{ topicId: 'physics.forces', weight: 3 }]);
    assert.equal((await memory.goals('s'))[0]!.topicId, 'math.quadratics');
    assert.equal((await memory.priorities('s'))[0]!.weight, 3);
    for (const bad of [[{ topicId: 'Bad Topic!', priority: 1 }], [{ topicId: 'math.quadratics', priority: 9 }], [{ topicId: 'math.quadratics', priority: 1, note: 'extra' }]]) {
      await assert.rejects(memory.setGoals('s', bad as never), /invalid/);
    }
    await assert.rejects(memory.setGoals('s', Array.from({ length: 50 }, () => ({ topicId: 'math.quadratics', priority: 1 })) as never), /limit/);
    // Clearing is always allowed, even after disabling.
    await memory.disable();
    await memory.setGoals('s', []);
    assert.deepEqual(await memory.goals('s'), []);
  });
});

describe('profile history', () => {
  test('disabled memory: nothing written', async () => {
    const { profile, store } = await setup();
    assert.equal(await profile.noteMisconception('s', 'math.linear-equations'), 'disabled');
    assert.equal(await profile.snapshotMastery('s'), 'disabled');
    assert.deepEqual(await store.keys('learning-memory'), []);
  });

  test('mastery history: one point per topic per day, bounded by retention', async () => {
    const { memory, profile, clock } = await setup();
    await memory.enable();
    await memory.setRetention('s', { maxHistoryPoints: 5 });
    for (let d = 0; d < 8; d++) {
      await memory.record('s', ev(d % 3 === 0 ? 'incorrect' : 'correct'));
      await profile.snapshotMastery('s');
      await profile.snapshotMastery('s');
      clock.advanceDays(1);
    }
    const pts = (await profile.history('s')).masteryHistory['math.linear-equations']!;
    assert.equal(pts.length, 5);
    assert.equal(new Set(pts.map((p) => p.day)).size, 5);
  });

  test(`misconceptions resolve after ${RESOLVE_AFTER_CORRECT} correct attempts following the last conceptual mistake`, async () => {
    const { memory, profile, clock } = await setup();
    await memory.enable();
    const text = 'Applying an operation to one side of an equation only';
    await memory.record('s', ev('incorrect', { mistake: 'conceptual' }));
    await profile.noteMisconception('s', 'math.linear-equations', text);
    clock.advanceDays(1);
    for (let i = 0; i < RESOLVE_AFTER_CORRECT - 1; i++) await memory.record('s', ev('correct'));
    await profile.refreshMisconceptions('s');
    assert.equal((await profile.history('s')).misconceptions[0]!.status, 'open');
    await memory.record('s', ev('correct'));
    await profile.refreshMisconceptions('s');
    const h = await profile.history('s');
    assert.equal(h.misconceptions[0]!.status, 'resolved');
    assert.equal(h.misconceptions[0]!.id, misconceptionId('math.linear-equations', text));
    const described = describeMisconceptions(h, curriculum);
    assert.equal(described[0]!.label, text);
    // No free text is stored in the profile record.
    assert.doesNotMatch(JSON.stringify(h), /one side/);
  });

  test('prerequisite mastery is derived (not stored) and empty-evidence when disabled', async () => {
    const { memory, profile, store } = await setup();
    const pre = await profile.prerequisiteMastery('s', 'math.quadratics');
    assert.deepEqual(pre.map((p) => p.topicId), ['math.linear-equations', 'math.arithmetic']);
    assert.ok(pre.every((p) => p.evidence !== 'sufficient'));
    assert.equal(pre[0]!.direct, true);
    assert.equal(pre[1]!.direct, false);
    await memory.enable();
    for (let i = 0; i < 6; i++) await memory.record('s', ev('correct'));
    const after = await profile.prerequisiteMastery('s', 'math.quadratics');
    assert.ok(after[0]!.mastery > pre[0]!.mastery);
    assert.ok(!(await store.keys('learning-memory')).includes(profileKey('s')));
  });

  test('malformed or tampered profile records are reported as corrupt and can be deleted', async () => {
    const { memory, profile, store } = await setup();
    await memory.enable();
    await store.put('learning-memory', profileKey('s'), encodeRecord('study.profile', 1, { masteryHistory: {}, misconceptions: [{ id: 'mc-x', topicId: 'BAD', status: 'open' }], sessions: [] }));
    await assert.rejects(profile.history('s'), /unreadable/);
    await assert.rejects(profile.noteMisconception('s', 'math.linear-equations'), /unreadable/);
    await store.put('learning-memory', profileKey('s'), encodeRecord('study.profile', 1, { masteryHistory: {}, misconceptions: [], sessions: [], notes: 'raw notebook text' }));
    await assert.rejects(profile.history('s'), /unreadable/);
    await store.put('learning-memory', profileKey('s'), encodeRecord('study.other', 1, {}));
    await assert.rejects(profile.history('s'), /unreadable/);
    await memory.resetScope('s');
    assert.equal(await store.get('learning-memory', profileKey('s')), null);
  });
});

describe('review and deletion coverage', () => {
  test('review lists goals, priorities, retention and the other stored records; deleteAll removes everything', async () => {
    const { memory, profile, store } = await setup();
    await memory.enable();
    await memory.record('s', ev('correct'));
    await memory.setGoals('s', [{ topicId: 'math.quadratics', priority: 2 }]);
    await profile.snapshotMastery('s');
    const r = await memory.review('s');
    assert.equal(r.goals.length, 1);
    assert.deepEqual(r.retention, DEFAULT_RETENTION);
    assert.equal(r.otherRecords.profileHistory, true);
    assert.ok(r.storedFields.some((f) => /NOT stored/.test(f)));
    await memory.deleteAll();
    assert.deepEqual(await store.keys('learning-memory'), []);
    assert.equal(await memory.isEnabled(), false);
  });
});

describe('storage primitives', () => {
  test('revisioned writes detect conflicts; envelopes detect tampering', async () => {
    const store = createMemoryStore();
    const r1 = await writeRecord(store, 'learning-memory', 'k', 'kind', null, { a: 1 });
    assert.equal(r1, 1);
    await assert.rejects(writeRecord(store, 'learning-memory', 'k', 'kind', null, { a: 2 }), /changed since it was read/);
    assert.equal(await writeRecord(store, 'learning-memory', 'k', 'kind', 1, { a: 2 }), 2);
    const bytes = (await store.get('learning-memory', 'k'))!;
    assert.deepEqual(decodeRecord(bytes, 'kind').data, { a: 2 });
    assert.throws(() => decodeRecord(bytes, 'other'), /unreadable/);
    const tampered = new TextEncoder().encode(new TextDecoder().decode(bytes).replace('"a":2', '"a":3'));
    assert.throws(() => decodeRecord(tampered, 'kind'), /unreadable/);
    assert.throws(() => encodeRecord('kind', 1, { big: 'x'.repeat(4_100_000) }), /limit/);
  });

  test('withStoreLock serializes per store object and survives a failing operation (interrupted write)', async () => {
    const store = createMemoryStore();
    const order: number[] = [];
    const slow = withStoreLock(store, async () => { await Promise.resolve(); order.push(1); throw new Error('interrupted'); });
    const next = withStoreLock(store, async () => { order.push(2); return 'ok'; });
    await assert.rejects(slow, /interrupted/);
    assert.equal(await next, 'ok');
    assert.deepEqual(order, [1, 2]);
  });

  test('a put that throws midway leaves the previous record readable', async () => {
    const base = createMemoryStore();
    let fail = false;
    const flaky = { ...base, async put(ns: never, key: string, value: Uint8Array) { if (fail) throw new Error('disk full'); return base.put(ns, key, value); } };
    const memory = createLearningMemory(flaky, fixedClock(NOW));
    await memory.enable();
    await memory.record('s', ev('correct'));
    fail = true;
    await assert.rejects(memory.record('s', ev('incorrect')), /disk full/);
    fail = false;
    assert.equal((await memory.events('s')).length, 1);
    assert.equal(await memory.record('s', ev('correct')), 'recorded');
  });
});
