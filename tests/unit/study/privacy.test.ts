// Learning privacy and deletion (batch 3 part B). Independent regressions for Agent 6's
// S6-G01..G08 plus the data categories of Agent 5's classification (C5 learning memory,
// C6 explicitly saved study materials, temporary session state, review history,
// preferences; C4 operational records of other components are never touched).
// Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { RecognitionResult } from '../../../src/contracts/index.ts';
import { createStudyEngine, deserializeDeck, fixedClock, persistableRef } from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { answerRequest } from '../../fixtures/study/notes.ts';

const T0 = '2026-03-01T10:00:00Z';
const dec = new TextDecoder();
const page = (lines: string[], snapshot = 'snap-SYNTH-P'): RecognitionResult => ({ snapshot, pageIndex: 0, blocks: lines.map((content) => ({ kind: 'text', content, confidence: 0.95, bbox: { x: 0, y: 0, width: 10, height: 10 } })) }) as never;
const NOTE = 'Photosynthesis is the process plants use to make glucose PRIVMARKER';
const ev = (topicId: string, outcome: 'correct' | 'incorrect' = 'incorrect') => ({ topicId, subject: 'mathematics' as const, activity: 'practice' as const, outcome, ...(outcome === 'incorrect' ? { mistake: 'conceptual' as const } : {}) });

function setup() {
  const store = createMemoryStore();
  const clock = fixedClock(T0);
  return { store, clock, eng: createStudyEngine({ store, clock }) };
}
async function dump(store: ReturnType<typeof createMemoryStore>): Promise<string> {
  let out = '';
  for (const ns of ['study', 'learning-memory', 'ledger', 'lock', 'activation'] as const) for (const k of await store.keys(ns)) out += `${ns}/${k}=${dec.decode((await store.get(ns, k))!)}\n`;
  return out;
}

describe('S6-G01: decks are saved study material, inside opt-in and deletion', () => {
  test('memory off: generated cards stay in an unsaved working deck; nothing is persisted', async () => {
    const { store, eng } = setup();
    const r = await eng.addCardsFromNotes('default', [page([NOTE])]);
    assert.equal(r.saved, false);
    assert.equal((await eng.deck('default')).size, r.deck.size);
    assert.equal(await dump(store), '');
  });

  test('memory off: an explicit save stores card content with fingerprinted refs, never review history', async () => {
    const { store, eng } = setup();
    const { deck } = await eng.addCardsFromNotes('default', [page([NOTE])], undefined, { save: true });
    const card = deck.cards()[0]!;
    deck.review(card.id, 'good', 20_000);
    await eng.saveDeck('default', deck);
    const raw = await dump(store);
    assert.ok(raw.includes('PRIVMARKER'), 'explicitly saved card text is stored');
    assert.ok(!raw.includes('snap-SYNTH-P'), 'raw snapshot reference never stored');
    const stored = await createStudyEngine({ store, clock: fixedClock(T0) }).deck('default');
    assert.equal(stored.cards()[0]!.history.length, 0, 'review history not collected while memory is off');
    assert.deepEqual(await store.keys('learning-memory'), [], 'saving material enables no personalisation');
  });

  test('memory on: decks with history are saved; delete scope and delete all remove them; foreign keys stay', async () => {
    const { store, eng } = setup();
    await eng.memory.enable();
    await eng.addCardsFromNotes('a', [page([NOTE])]);
    await eng.addCardsFromNotes('b', [page(['Mitosis is the division of a nucleus into two'])]);
    for (const ns of ['ledger', 'lock', 'activation'] as const) await store.put(ns, 'k', new Uint8Array([1]));
    await store.put('study', 'agent2.cache', new Uint8Array([1]));
    assert.equal((await eng.memory.review('a')).otherRecords.savedDeck, true);
    await eng.memory.deleteScope('a');
    assert.deepEqual(await eng.decks(), ['b']);
    await eng.memory.disable({ deleteRecords: true });
    assert.ok(!(await dump(store)).includes('PRIVMARKER'));
    assert.deepEqual(await store.keys('study'), ['agent2.cache']);
    for (const ns of ['ledger', 'lock', 'activation'] as const) assert.deepEqual(await store.keys(ns), ['k'], `${ns} (operational, C4) untouched`);
  });

  test('memory off: practice, plans and the dashboard do not use stored deck progress', async () => {
    const { eng } = setup();
    await eng.memory.enable();
    const { deck } = await eng.addCardsFromNotes('default', [page([NOTE])]);
    for (const c of deck.cards()) deck.review(c.id, 'again', 20_000);
    await eng.saveDeck('default', deck);
    assert.notEqual((await eng.dashboard('default')).flashcards, null, 'control: used while enabled');
    await eng.memory.disable();
    assert.equal((await eng.dashboard('default')).flashcards, null);
    assert.ok((await eng.deck('default')).size > 0, 'the saved deck itself stays available for review');
  });
});

describe('S6-G02: retention before use or presentation', () => {
  test('events and profile history older than the limit are invisible before any write', async () => {
    const { clock, eng } = setup();
    await eng.memory.enable();
    await eng.memory.setRetention('default', { maxEventAgeDays: 7 });
    await eng.memory.record('default', ev('math.quadratics'));
    await eng.profile.noteMisconception('default', 'math.quadratics');
    await eng.profile.snapshotMastery('default');
    clock.advanceDays(60);
    assert.equal((await eng.memory.events('default')).length, 0);
    assert.equal((await eng.memory.review('default')).eventCount, 0);
    const h = await eng.profile.history('default');
    assert.equal(h.misconceptions.length, 0);
    assert.deepEqual(h.masteryHistory, {});
    assert.equal((await eng.weaknesses('default')).estimates.length, 0);
  });
});

describe('S6-G03 / S6-G06: topic deletion is complete; nothing is created while off', () => {
  test('deleteTopic removes events, goals, priorities, profile, misconceptions, sessions and deck progress', async () => {
    const { store, eng } = setup();
    await eng.memory.enable();
    await eng.memory.record('default', ev('math.quadratics'));
    await eng.memory.record('default', ev('math.arithmetic', 'correct'));
    await eng.profile.noteMisconception('default', 'math.quadratics');
    await eng.profile.snapshotMastery('default');
    await eng.memory.setGoals('default', [{ topicId: 'math.quadratics', priority: 3 }]);
    await eng.memory.setPriorities('default', [{ topicId: 'math.quadratics', weight: 2 }]);
    await eng.startSession(answerRequest('Use the quadratic formula on x^2 - 5x + 6 = 0'), { scope: 'default' });
    await eng.memory.deleteTopic('default', 'math.quadratics');
    const all = await dump(store);
    assert.ok(!all.includes('math.quadratics'), all.slice(0, 300));
    assert.ok(all.includes('math.arithmetic'), 'other topics are kept');
  });

  test('configuration and deletion calls while off create no records', async () => {
    const { store, eng } = setup();
    await eng.memory.resetScope('course-z');
    await eng.memory.deleteTopic('course-y', 'math.arithmetic');
    await eng.memory.setRetention('course-x', { maxEventAgeDays: 30 });
    await eng.memory.setGoals('course-w', []);
    await assert.rejects(eng.memory.setPreferences('course-v', { difficulty: 'beginner' }), /disabled/);
    await assert.rejects(eng.memory.setGoals('course-w', [{ topicId: 'math.arithmetic', priority: 1 }]), /disabled/);
    assert.deepEqual(await store.keys('learning-memory'), []);
  });
});

describe('S6-G04 / stale operations: deletion is never undone in this process', () => {
  test('a racing session start cannot survive disable-and-delete', async () => {
    for (let i = 0; i < 5; i++) {
      const { store, eng } = setup();
      await eng.memory.enable();
      const p1 = eng.startSession(answerRequest('Solve 2x + 3 = 11, a linear equation'), { scope: 'default', mode: 'tutor' });
      const p2 = eng.memory.disable({ deleteRecords: true });
      await Promise.allSettled([p1, p2]);
      assert.deepEqual(await store.keys('learning-memory'), ['settings']);
    }
  });

  test('writes captured before a deletion are refused afterwards (stale generation)', async () => {
    const { eng } = setup();
    await eng.memory.enable();
    const g = eng.memory.generation();
    await eng.memory.deleteScope('default');
    assert.equal(await eng.memory.record('default', ev('math.arithmetic'), { generation: g }), 'stale');
    assert.equal(await eng.profile.noteMisconception('default', 'math.arithmetic', undefined, { generation: g }), 'stale');
    assert.equal((await eng.memory.events('default')).length, 0);
  });

  test('a session turn racing a scope deletion leaves no learning record behind', async () => {
    const { store, eng } = setup();
    await eng.memory.enable();
    const t = await eng.startSession(answerRequest('Solve 2x + 3 = 11, a linear equation'), { scope: 'default', mode: 'tutor' });
    const turn = eng.sessionTurn(t.session.id, { type: 'attempt', outcome: 'incorrect', mistake: 'conceptual' }, { scope: 'default' });
    const del = eng.memory.deleteScope('default');
    await Promise.allSettled([turn, del]);
    assert.deepEqual((await store.keys('learning-memory')).filter((k) => k !== 'settings'), []);
  });
});

describe('S6-G05 / S6-G07: deck writes and corruption', () => {
  test('concurrent additions are not lost (memory off and on)', async () => {
    for (const enabled of [false, true]) {
      const { eng } = setup();
      if (enabled) await eng.memory.enable();
      await Promise.all([
        eng.addCardsFromNotes('default', [page(['Osmosis is the movement of water across a membrane'])]),
        eng.addCardsFromNotes('default', [page(['Mitosis is the division of a nucleus into two'])]),
      ]);
      assert.equal((await eng.deck('default')).cards().length, 2, `enabled=${enabled}`);
    }
  });

  test('a stale saved deck cannot overwrite newer history (CONFLICT)', async () => {
    const { eng } = setup();
    await eng.memory.enable();
    await eng.addCardsFromNotes('default', [page([NOTE])]);
    const a = await eng.deck('default');
    const b = await eng.deck('default');
    a.review(a.cards()[0]!.id, 'good', 20_000);
    await eng.saveDeck('default', a);
    b.review(b.cards()[0]!.id, 'again', 20_000);
    await assert.rejects(eng.saveDeck('default', b), /changed since it was loaded/);
  });

  test('malformed decks are STORAGE_CORRUPT, never a raw TypeError; damaged envelopes are detected', async () => {
    const card = { kind: 'qa', front: 'What?', back: 'x', source: 'notes', refs: 'abc', history: [], id: 'c' };
    assert.throws(() => deserializeDeck(new TextEncoder().encode(JSON.stringify({ version: 1, cards: [card] }))), (e: { code?: string }) => e.code === 'STORAGE_CORRUPT');
    const { store, eng } = setup();
    await eng.memory.enable();
    await eng.addCardsFromNotes('default', [page([NOTE])]);
    const bytes = await store.get('study', 'deck.default');
    const tampered = dec.decode(bytes!).replace('PRIVMARKER', 'TAMPERED');
    await store.put('study', 'deck.default', new TextEncoder().encode(tampered));
    await assert.rejects(createStudyEngine({ store, clock: fixedClock(T0) }).deck('default'), (e: { code?: string }) => e.code === 'STORAGE_CORRUPT');
    assert.equal(persistableRef({ snapshot: 'snap-1', pageIndex: 0, blockIndex: 0 }).snapshot.startsWith('ref-'), true);
  });
});

describe('S6-G08: expired sessions', () => {
  test('expired sessions are neither listed nor retained', async () => {
    const { store, clock, eng } = setup();
    await eng.memory.enable();
    await eng.startSession(answerRequest('Solve 2x + 3 = 11'), { scope: 'default', mode: 'tutor' });
    clock.advanceDays(400);
    assert.equal((await eng.sessions.list('default')).length, 0);
    assert.deepEqual((await store.keys('learning-memory')).filter((k) => k.startsWith('session.')), []);
  });
});

describe('S6-G12: retention removes expired data from storage, not only from results', () => {
  test('expired events are purged on read; recent ones stay', async () => {
    const { store, clock, eng } = setup();
    await eng.memory.enable();
    await eng.memory.setRetention('default', { maxEventAgeDays: 7 });
    await eng.memory.record('default', ev('math.expired-topic'));
    clock.advanceDays(60);
    await eng.memory.record('default', ev('math.recent-topic'));
    const events = await eng.memory.events('default');
    assert.deepEqual(events.map((e) => e.topicId), ['math.recent-topic']);
    const all = await dump(store);
    assert.doesNotMatch(all, /math\.expired-topic/);
    assert.match(all, /math\.recent-topic/);
  });

  test('a read inside a locked section does not deadlock (purge is deferred, then applied)', async () => {
    const { store, clock, eng } = setup();
    await eng.memory.enable();
    await eng.memory.setRetention('default', { maxEventAgeDays: 7 });
    await eng.memory.record('default', ev('math.expired-topic'));
    clock.advanceDays(60);
    // profile.snapshotMastery reads events while holding the store lock.
    assert.equal(await eng.profile.snapshotMastery('default'), 'recorded');
    await eng.memory.events('default');
    assert.doesNotMatch(await dump(store), /math\.expired-topic/);
  });
});
