// Learning memory: opt-in, isolation, review, reset, deletion and data minimization (Agent 4).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { NotebookHandle } from '../../../src/contracts/index.ts';
import { courseScope, createLearningMemory, fixedClock, notebookScope, questionKey, topicIdFromLabel } from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const clock = () => fixedClock('2026-12-14T09:30:00Z');
const input = { topicId: 'math.linear-equations', subject: 'mathematics' as const, activity: 'practice' as const, outcome: 'correct' as const };

describe('opt-in', () => {
  test('disabled by default: nothing is stored until enabled', async () => {
    const store = createMemoryStore();
    const m = createLearningMemory(store, clock());
    assert.equal(await m.isEnabled(), false);
    assert.equal(await m.record('default', input), 'disabled');
    assert.deepEqual(await store.keys('learning-memory'), []);
    await m.enable();
    assert.equal(await m.record('default', input), 'recorded');
    assert.equal((await m.events('default')).length, 1);
  });

  test('corrupt settings fail closed (disabled)', async () => {
    const store = createMemoryStore();
    await store.put('learning-memory', 'settings', new TextEncoder().encode('{not json'));
    const m = createLearningMemory(store, clock());
    assert.equal(await m.isEnabled(), false);
    assert.equal(await m.record('default', input), 'disabled');
  });

  test('disable keeps records for review unless deletion is requested', async () => {
    const store = createMemoryStore();
    const m = createLearningMemory(store, clock());
    await m.enable();
    await m.record('default', input);
    await m.disable();
    assert.equal(await m.record('default', input), 'disabled');
    assert.equal((await m.events('default')).length, 1);
    await m.disable({ deleteRecords: true });
    assert.deepEqual(await m.scopes(), []);
  });
});

describe('isolation and review', () => {
  test('scopes are isolated per notebook and per course; handles are fingerprinted', async () => {
    const m = createLearningMemory(createMemoryStore(), clock());
    await m.enable();
    const a = notebookScope('nb-1' as NotebookHandle);
    const b = notebookScope('nb-2' as NotebookHandle);
    assert.notEqual(a, b);
    assert.doesNotMatch(a, /nb-1$/);
    await m.record(a, input);
    await m.record(b, { ...input, topicId: 'math.quadratics', outcome: 'incorrect', mistake: 'conceptual' });
    assert.deepEqual((await m.events(a)).map((e) => e.topicId), ['math.linear-equations']);
    assert.deepEqual((await m.events(b)).map((e) => e.topicId), ['math.quadratics']);
    assert.match(courseScope('syn-biology-12'), /^course-[0-9a-f]{16}$/);
  });

  test('review summarizes subjects, topics, repeated mistakes, attempted questions, hints and preferences', async () => {
    const m = createLearningMemory(createMemoryStore(), clock());
    await m.enable();
    await m.record('s1', { ...input, question: 'Solve 2x + 3 = 11', hintsUsed: 1 });
    await m.record('s1', { ...input, outcome: 'incorrect', mistake: 'calculation', question: 'Solve 5x = 20' });
    await m.record('s1', { ...input, outcome: 'incorrect', mistake: 'calculation', question: 'Solve 5x = 20' });
    await m.record('s1', { topicId: 'bio12.enzymes', subject: 'biology', activity: 'flashcard', outcome: 'correct' });
    const r = await m.review('s1');
    assert.equal(r.enabled, true);
    assert.equal(r.eventCount, 4);
    assert.deepEqual(r.subjects, ['biology', 'mathematics']);
    assert.equal(r.attemptedQuestions, 2);
    assert.deepEqual(r.repeatedMistakes, [{ topicId: 'math.linear-equations', mistake: 'calculation', count: 2 }]);
    assert.equal(r.topics.find((t) => t.topicId === 'math.linear-equations')!.hintsUsed, 1);
    assert.deepEqual(r.preferences, { difficulty: 'adaptive', hintsFirst: true });
    assert.ok(r.storedFields.includes('questionKey (opaque fingerprint)'));
  });

  test('preferences are stored per scope and validated', async () => {
    const store = createMemoryStore();
    const m = createLearningMemory(store, clock());
    // Batch 3 (S6-G06): preferences are not stored while memory is off, and no record is created.
    await assert.rejects(m.setPreferences('s1', { difficulty: 'beginner' }), /disabled/);
    assert.deepEqual(await store.keys('learning-memory'), []);
    await m.enable();
    await m.setPreferences('s1', { difficulty: 'beginner' });
    assert.equal((await m.preferences('s1')).difficulty, 'beginner');
    assert.equal((await m.preferences('s2')).difficulty, 'adaptive');
    await assert.rejects(m.setPreferences('s1', { difficulty: 'expert' as never }), /invalid study input/);
  });
});

describe('reset and deletion', () => {
  test('reset, delete topic, delete scope and delete all', async () => {
    const store = createMemoryStore();
    const m = createLearningMemory(store, clock());
    await m.enable();
    for (const t of ['math.arithmetic', 'math.quadratics', 'math.quadratics']) await m.record('s1', { ...input, topicId: t });
    await m.record('s2', input);
    assert.equal(await m.deleteTopic('s1', 'math.quadratics'), 2);
    assert.deepEqual((await m.events('s1')).map((e) => e.topicId), ['math.arithmetic']);
    await m.setPreferences('s1', { hintsFirst: false });
    await m.resetScope('s1');
    assert.equal((await m.events('s1')).length, 0);
    assert.equal((await m.preferences('s1')).hintsFirst, false);
    await m.deleteScope('s2');
    assert.deepEqual(await m.scopes(), ['s1']);
    await m.deleteAll();
    assert.deepEqual(await store.keys('learning-memory'), []);
    assert.equal(await m.isEnabled(), false);
  });
});

describe('data minimization and privacy', () => {
  test('question text is never stored, only an opaque fingerprint; unknown fields are rejected', async () => {
    const store = createMemoryStore();
    const m = createLearningMemory(store, clock());
    await m.enable();
    const secret = 'SYNTHETIC-QUESTION-TEXT-9a1b find x';
    await m.record('s1', { ...input, question: secret });
    const raw = new TextDecoder().decode((await store.get('learning-memory', 'scope.s1'))!);
    assert.doesNotMatch(raw, /SYNTHETIC-QUESTION-TEXT/);
    assert.match(raw, new RegExp(questionKey(secret)));
    await assert.rejects(m.record('s1', { ...input, name: 'Synthetic Student' } as never), /invalid study input/);
  });

  test('rejects mistakes on correct outcomes, bad subjects, out-of-range hints and bad scopes', async () => {
    const m = createLearningMemory(createMemoryStore(), clock());
    await m.enable();
    await assert.rejects(m.record('s1', { ...input, mistake: 'conceptual' }), /event.mistake/);
    await assert.rejects(m.record('s1', { ...input, subject: 'history' as never }), /event.subject/);
    await assert.rejects(m.record('s1', { ...input, hintsUsed: 99 }), /event.hintsUsed/);
    await assert.rejects(m.record('../escape', input), /scope/);
    await assert.rejects(m.record('s1', { ...input, at: 'yesterday' }), /event.at/);
  });

  test('corrupt scope records are reported, not silently overwritten', async () => {
    const store = createMemoryStore();
    const m = createLearningMemory(store, clock());
    await m.enable();
    await store.put('learning-memory', 'scope.s1', new TextEncoder().encode('{"version":1,"events":[{"topicId":"x"}],"preferences":{}}'));
    await assert.rejects(m.events('s1'), (e: Error & { code?: string }) => e.code === 'STORAGE_CORRUPT');
    await assert.rejects(m.record('s1', input), (e: Error & { code?: string }) => e.code === 'STORAGE_CORRUPT');
  });

  test('event count per scope is bounded (oldest dropped) and timestamps use the injected clock', async () => {
    const c = fixedClock('2026-12-14T09:30:00Z');
    const m = createLearningMemory(createMemoryStore(), c);
    await m.enable();
    for (let i = 0; i < 2_005; i++) await m.record('s1', { ...input, at: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString() });
    const events = await m.events('s1');
    assert.equal(events.length, 2_000);
    assert.equal(events[0]!.at, new Date(Date.UTC(2026, 0, 1) + 5 * 60_000).toISOString());
    await m.record('s2', input);
    assert.equal((await m.events('s2'))[0]!.at, '2026-12-14T09:30:00.000Z');
  });

  test('concurrent records do not lose updates', async () => {
    const m = createLearningMemory(createMemoryStore(), clock());
    await m.enable();
    await Promise.all(Array.from({ length: 25 }, () => m.record('s1', input)));
    assert.equal((await m.events('s1')).length, 25);
  });

  test('topic labels map to ids', () => {
    assert.equal(topicIdFromLabel('Linear Equations'), 'linear-equations');
    assert.equal(topicIdFromLabel('math.quadratics'), 'math.quadratics');
    assert.throws(() => topicIdFromLabel('!!!'), /invalid study input/);
  });
});
