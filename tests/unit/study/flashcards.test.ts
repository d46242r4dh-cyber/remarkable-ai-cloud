// Flashcards and spaced repetition (Agent 4).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BLANK, createCurriculum, createDeck, deserializeDeck, extractNotes, fixedClock, generateCards, isDuplicate,
  loadDeck, newSrsState, reviewCard, saveDeck, deleteDeck, SRS_BOUNDS, SYNTHETIC_COURSES, utcDay, validateCard, CARD_KINDS,
} from '../../../src/study/index.ts';
import type { CardInput, Grade } from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { biologyNotes, physicsNotes } from '../../fixtures/study/notes.ts';

const curriculum = createCurriculum(SYNTHETIC_COURSES);
const DAY = utcDay(new Date('2026-12-14T12:00:00Z'));
const card = (over: Partial<CardInput> = {}): CardInput => ({ kind: 'definition', front: 'Define: Enzyme', back: 'a protein that speeds up a reaction', source: 'notes', topicId: 'bio12.enzymes', subject: 'biology', ...over });

describe('generation from notes', () => {
  test('all seven card kinds can be generated from synthetic notes, with topics and sources', () => {
    const cards = [biologyNotes(), physicsNotes()].flatMap((n) => generateCards(extractNotes(n, { curriculum }), { curriculum }));
    const kinds = new Set(cards.map((c) => c.kind));
    for (const k of CARD_KINDS) assert.ok(kinds.has(k), k);
    assert.ok(cards.every((c) => (c.refs ?? []).length === 1));
    assert.ok(cards.filter((c) => c.kind === 'definition').every((c) => c.topicId !== undefined));
    assert.equal(cards.find((c) => c.kind === 'qa')!.source, 'notes');
    const blank = cards.find((c) => c.kind === 'fill-in-blank')!;
    assert.ok(blank.front.includes(BLANK));
    assert.equal(blank.back, 'Enzyme');
  });

  test('generation is deterministic and invents nothing beyond the notes', () => {
    const a = generateCards(extractNotes(biologyNotes(), { curriculum }), { curriculum });
    assert.deepEqual(a, generateCards(extractNotes(biologyNotes(), { curriculum }), { curriculum }));
    const noteText = biologyNotes().flatMap((p) => p.blocks.map((b) => b.content)).join('\n').toLowerCase();
    for (const c of a) for (const line of c.back.split('\n')) assert.ok(noteText.includes(line.replace(/^\d+\.\s*/, '').replace(/^[^:]+:\s*/, '').toLowerCase()), line);
  });
});

describe('validation and duplicates', () => {
  test('rejects empty sides, identical sides, answer leaks, bad blanks and bad difficulty', () => {
    assert.equal(validateCard(card()).ok, true);
    assert.deepEqual(validateCard(card({ back: '' })), { ok: false, reason: 'empty side' });
    assert.deepEqual(validateCard(card({ back: 'Define: Enzyme' })), { ok: false, reason: 'front equals back' });
    assert.deepEqual(validateCard(card({ front: 'The enzyme amylase digests starch', back: 'amylase' })), { ok: false, reason: 'front reveals the answer' });
    assert.deepEqual(validateCard(card({ kind: 'fill-in-blank', front: 'No blank here', back: 'x' })), { ok: false, reason: 'fill-in-blank needs exactly one blank' });
    assert.deepEqual(validateCard(card({ difficulty: 9 })), { ok: false, reason: 'difficulty out of range' });
    assert.deepEqual(validateCard(card({ front: 'x'.repeat(5_000) })), { ok: false, reason: 'side too long' });
    assert.deepEqual(validateCard(card({ kind: 'riddle' as never })), { ok: false, reason: 'unknown kind' });
  });

  test('duplicates are detected by id and by near-identical content', () => {
    const deck = createDeck();
    assert.equal(deck.add(card(), DAY).status, 'added');
    assert.equal(deck.add(card(), DAY).status, 'duplicate');
    assert.equal(deck.add(card({ front: 'Define:  enzyme!', back: 'A protein that speeds up a reaction.' }), DAY).status, 'duplicate');
    assert.equal(deck.add(card({ front: 'Define: Substrate', back: 'the molecule an enzyme acts on' }), DAY).status, 'added');
    assert.equal(isDuplicate({ id: 'a', kind: 'qa', front: 'What is ATP?', back: 'energy currency' }, { id: 'b', kind: 'qa', front: 'What is DNA?', back: 'genetic material' }), false);
  });
});

describe('spaced repetition', () => {
  test('bounded SM-2 progression with explanations', () => {
    let s = newSrsState(DAY);
    const intervals: number[] = [];
    for (const g of ['good', 'good', 'good', 'easy'] as Grade[]) {
      const r = reviewCard(s, g, s.dueDay);
      intervals.push(r.state.intervalDays);
      assert.match(r.explanation, /Next review in \d+ day/);
      s = r.state;
    }
    assert.deepEqual(intervals.slice(0, 2), [1, 3]);
    assert.ok(intervals[2]! > 3 && intervals[3]! > intervals[2]!);
    const lapse = reviewCard(s, 'again', s.dueDay);
    assert.equal(lapse.state.intervalDays, 1);
    assert.equal(lapse.state.lapses, 1);
    assert.equal(lapse.state.repetitions, 0);
  });

  test('ease and interval stay within bounds after many reviews', () => {
    let s = newSrsState(DAY);
    for (let i = 0; i < 60; i++) s = reviewCard(s, 'easy', s.dueDay).state;
    assert.equal(s.ease, SRS_BOUNDS.maxEase);
    assert.equal(s.intervalDays, SRS_BOUNDS.maxInterval);
    for (let i = 0; i < 20; i++) s = reviewCard(s, 'again', s.dueDay).state;
    assert.equal(s.ease, SRS_BOUNDS.minEase);
  });

  test('early reviews cannot inflate the interval; reviews before the last one are rejected', () => {
    let s = newSrsState(DAY);
    for (const g of ['good', 'good', 'good'] as Grade[]) s = reviewCard(s, g, s.dueDay).state;
    const early = reviewCard(s, 'easy', s.lastReviewDay! + 1);
    assert.ok(early.state.intervalDays <= Math.round(1 * 2.8 * 1.3) + 1);
    assert.match(early.explanation, /early/);
    assert.throws(() => reviewCard(s, 'good', s.lastReviewDay! - 1), /before last review/);
  });

  test('scheduling is independent of time zone offsets and restarts (same UTC instant, same day)', () => {
    const a = utcDay(new Date('2026-12-14T23:30:00-08:00'));
    const b = utcDay(new Date('2026-12-15T07:30:00Z'));
    assert.equal(a, b);
    const clock = fixedClock('2026-12-15T07:30:00+00:00');
    assert.equal(utcDay(clock.now()), b);
    const deck = createDeck();
    const { id } = deck.add(card(), a) as { id: string };
    deck.review(id, 'good', a);
    const restored = deserializeDeck(deck.serialize());
    assert.deepEqual(restored.get(id), deck.get(id));
    assert.deepEqual(restored.due(a + 1).map((c) => c.id), deck.due(a + 1).map((c) => c.id));
  });
});

describe('deck behaviour', () => {
  test('due cards prioritize weak topics, lapses and overdue cards; deterministic order', () => {
    const deck = createDeck();
    const ids = ['Enzyme', 'Substrate', 'Catalyst', 'Codon'].map((t, i) => (deck.add(card({ front: `Define: ${t}`, back: `meaning number ${i} of ${t}`, topicId: i === 3 ? 'bio12.protein-synthesis' : 'bio12.enzymes' }), DAY) as { id: string }).id);
    deck.review(ids[1]!, 'again', DAY);
    const due = deck.due(DAY + 1, { weakTopics: ['bio12.protein-synthesis'] });
    assert.equal(due[0]!.id, ids[3]);
    assert.equal(due[1]!.id, ids[1]);
    assert.deepEqual(deck.due(DAY + 1, { weakTopics: ['bio12.protein-synthesis'] }), due);
    assert.equal(deck.due(DAY + 1, { limit: 1 }).length, 1);
  });

  test('review history is bounded', () => {
    const deck = createDeck();
    const { id } = deck.add(card(), DAY) as { id: string };
    let day = DAY;
    for (let i = 0; i < 40; i++) { deck.review(id, 'again', day); day++; }
    assert.equal(deck.get(id)!.history.length, 30);
  });

  test('answer assessment suggests grades; multi-part cards need self-grading', () => {
    const deck = createDeck();
    const { id } = deck.add(card(), DAY) as { id: string };
    assert.equal(deck.assess(id, 'A protein that speeds up a reaction').suggestedGrade, 'good');
    assert.equal(deck.assess(id, '').suggestedGrade, 'again');
    const unclear = deck.assess(id, 'a catalyst made of protein');
    assert.equal(unclear.assessment.status, 'review-required');
    assert.equal(unclear.suggestedGrade, null);
    const seq = deck.add(card({ kind: 'sequence', front: 'List the steps of replication.', back: '1. unwind\n2. prime\n3. extend' }), DAY) as { id: string };
    assert.equal(deck.assess(seq.id, '1. unwind 2. prime 3. extend').suggestedGrade, null);
  });

  test('stats and contract conversion', () => {
    const deck = createDeck();
    for (const c of generateCards(extractNotes(biologyNotes(), { curriculum }), { curriculum })) deck.add(c, DAY);
    const st = deck.stats(DAY);
    assert.equal(st.total, deck.size);
    assert.equal(st.due, deck.size);
    assert.equal(st.newCards, deck.size);
    const contract = deck.toContract(curriculum);
    assert.ok(contract.every((c) => ['notes', 'course-material', 'general-knowledge'].includes(c.source)));
    assert.ok(contract.some((c) => c.topic === 'Enzymes'));
  });

  test('persistence goes through PrivateStore; corrupt decks are rejected', async () => {
    const store = createMemoryStore();
    const deck = createDeck();
    deck.add(card(), DAY);
    await saveDeck(store, 'scope-a', deck);
    assert.deepEqual(await store.keys('study'), ['deck.scope-a']);
    assert.equal((await loadDeck(store, 'scope-a')).size, 1);
    assert.equal((await loadDeck(store, 'scope-b')).size, 0);
    await store.put('study', 'deck.scope-a', new TextEncoder().encode('{"version":1,"cards":[{"id":"c-x"}]}'));
    await assert.rejects(loadDeck(store, 'scope-a'), /unreadable/);
    await deleteDeck(store, 'scope-a');
    assert.deepEqual(await store.keys('study'), []);
    await assert.rejects(saveDeck(store, '../x', deck), /scope/);
  });

  test('deck size is bounded', () => {
    const deck = createDeck();
    for (let i = 0; i < 2_000; i++) deck.add(card({ front: `Define: synthetic term ${i}`, back: `synthetic meaning ${i}`, topicId: 'unclassified' }), DAY);
    assert.equal(deck.size, 2_000);
    assert.throws(() => deck.add(card({ front: 'Define: one more term', back: 'overflow meaning' }), DAY), /limit exceeded/);
  });
});
