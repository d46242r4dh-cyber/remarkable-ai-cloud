// Flashcard intelligence (batch 4 part H). Synthetic cards only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { CardInput, Deck } from '../../../src/study/index.ts';
import {
  cardsForCourse, correctCard, CORRECTED_TAG, createCurriculum, createDeck, deckRevision, deleteDeck, flashcardPlan, groupByConcept,
  loadDeck, recallEstimate, retentionForecast, saveDeck, SYNTHETIC_COURSES,
} from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const T0 = 20_000;
const card = (front: string, back: string, topicId = 'bio12.enzymes', o: Partial<CardInput> = {}): CardInput => ({ kind: 'qa', front, back, topicId, subject: 'biology', source: 'notes', ...o });
function deckOf(inputs: CardInput[]): { deck: Deck; ids: string[] } {
  const deck = createDeck();
  const ids = inputs.map((i) => { const r = deck.add(i, T0); assert.equal(r.status, 'added', JSON.stringify(r)); return (r as { id: string }).id; });
  return { deck, ids };
}

describe('concept grouping', () => {
  test('cards about the same idea on the same topic group together; other topics never mix', () => {
    const { deck, ids } = deckOf([
      card('What does an enzyme active site bind?', 'The substrate'),
      card('What happens to the enzyme active site at high temperature?', 'It changes shape (denatures)'),
      card('What is homeostasis?', 'Keeping internal conditions stable', 'bio12.homeostasis'),
      card('Name the enzyme active site partner molecule', 'Substrate', 'bio12.homeostasis'),
    ]);
    const groups = groupByConcept(deck.cards());
    const enzyme = groups.find((g) => g.cardIds.includes(ids[0]!))!;
    assert.ok(enzyme.cardIds.includes(ids[1]!));
    assert.ok(!enzyme.cardIds.includes(ids[3]!), 'different topic, different group');
    assert.deepEqual(groupByConcept(deck.cards()), groups, 'deterministic');
  });
});

describe('corrections and deck revision', () => {
  test('a correction fixes content, makes the card due today, tags it and keeps history; the original deck is unchanged', () => {
    const { deck, ids } = deckOf([card('Optimum temperature of human enzymes?', '57 °C')]);
    deck.review(ids[0]!, 'good', T0);
    deck.review(ids[0]!, 'good', T0 + 3);
    const before = deck.get(ids[0]!)!;
    const r = correctCard(deck, ids[0]!, { back: 'About 37 °C' }, T0 + 5);
    assert.ok('card' in r);
    assert.equal(r.card.back, 'About 37 °C');
    assert.equal(r.card.srs.dueDay, T0 + 5);
    assert.ok(r.card.tags.includes(CORRECTED_TAG));
    assert.deepEqual(r.card.history, before.history);
    assert.equal(deck.get(ids[0]!)!.back, '57 °C', 'original deck untouched');
    const rev = deckRevision(deck, r.deck);
    assert.deepEqual([rev.corrected, rev.edited, rev.added, rev.removed, rev.unchanged], [[ids[0]], [], [], [], 0]);
    const bad = correctCard(deck, ids[0]!, { back: '' }, T0 + 5);
    assert.ok('status' in bad && bad.status === 'invalid' && bad.deck === deck);
  });

  test('revision diff reports additions, removals and edits by id only', () => {
    const { deck, ids } = deckOf([card('Q one about enzymes?', 'A1'), card('Q two about membranes?', 'A2')]);
    const next = createDeck(deck.cards());
    next.remove(ids[0]!);
    next.edit(ids[1]!, { back: 'A2 better' });
    const added = next.add(card('Q three about ribosomes?', 'A3'), T0);
    const rev = deckRevision(deck, next);
    assert.deepEqual([rev.removed, rev.edited, rev.added], [[ids[0]], [ids[1]], [(added as { id: string }).id]]);
    assert.ok(!JSON.stringify(rev).includes('A2'), 'no card text in the diff');
  });

  test('corrected decks save through the normal path, and deleting the deck leaves nothing derived behind', async () => {
    const store = createMemoryStore();
    const { deck, ids } = deckOf([card('Optimum temperature of human enzymes?', '57 °C')]);
    await saveDeck(store, 'course-a', deck);
    const loaded = await loadDeck(store, 'course-a');
    const r = correctCard(loaded, ids[0]!, { back: 'About 37 °C' }, T0);
    assert.ok('card' in r);
    await saveDeck(store, 'course-a', r.deck);
    assert.equal((await loadDeck(store, 'course-a')).get(ids[0]!)!.back, 'About 37 °C');
    await deleteDeck(store, 'course-a');
    const after = await loadDeck(store, 'course-a');
    assert.equal(after.size, 0);
    assert.deepEqual(groupByConcept(after.cards()), []);
    assert.equal(retentionForecast(after, T0).atRisk.length, 0);
  });
});

describe('course separation', () => {
  test('only cards of the requested course; unclassified cards are never included', () => {
    const cur = createCurriculum(SYNTHETIC_COURSES);
    const { deck } = deckOf([card('Q enzymes?', 'A', 'bio12.enzymes'), card('Q cells?', 'B', 'bio11.cell-structure'), card('Q loose?', 'C', undefined, { topicId: undefined })]);
    assert.deepEqual(cardsForCourse(deck.cards(), cur, 'syn-biology-12').map((c) => c.topicId), ['bio12.enzymes']);
    assert.deepEqual(cardsForCourse(deck.cards(), cur, 'syn-biology-11').map((c) => c.topicId), ['bio11.cell-structure']);
    assert.throws(() => cardsForCourse(deck.cards(), cur, 'nope'));
  });
});

describe('retention scheduling and recommendations', () => {
  test('recall estimate is 0.9 at the due date and falls when overdue; forecast counts overdue as today', () => {
    const { deck, ids } = deckOf([card('Q a?', 'A'), card('Q b?', 'B')]);
    deck.review(ids[0]!, 'good', T0);
    const c = deck.get(ids[0]!)!;
    assert.equal(recallEstimate(c, c.srs.dueDay), 0.9);
    assert.ok(recallEstimate(c, c.srs.dueDay + 10) < 0.8);
    assert.equal(recallEstimate(deck.get(ids[1]!)!, T0), 0, 'never reviewed: no estimate of recall');
    const f = retentionForecast(deck, c.srs.dueDay + 10, 7);
    assert.equal(f.days[0]!.due, 2);
    assert.deepEqual(f.atRisk.map((x) => x.id), [ids[0]]);
  });

  test('the daily limit is never exceeded; forgotten and difficult cards first; the backlog is explained', () => {
    const inputs = Array.from({ length: 12 }, (_, i) => card(`Question number ${i} about topic ${i}?`, `Answer ${i}`));
    const { deck, ids } = deckOf(inputs);
    for (const id of ids) deck.review(id, 'good', T0);
    deck.review(ids[5]!, 'again', T0 + 1);
    const day = T0 + 30;
    const plan = flashcardPlan(deck, day, { dailyLimit: 5 });
    assert.equal(plan.today.length, 5);
    assert.equal(plan.today[0], ids[5], 'forgotten first');
    assert.equal(plan.deferred, 7);
    const backlog = plan.recommendations.find((r) => r.action === 'clear-backlog')!;
    assert.match(backlog.evidence[0]!, /12 reviews due against a daily limit of 5/);
    assert.ok(plan.recommendations.length <= 3);
    for (const r of plan.recommendations) assert.ok(r.evidence.length > 0 && r.reasoning.length > 0);
    assert.throws(() => flashcardPlan(deck, day, { dailyLimit: 0 }));
  });

  test('new cards fill only the room left; forgotten concept groups suggest relearning; weak topics without cards are named', () => {
    const { deck, ids } = deckOf([card('What does an enzyme active site bind?', 'Substrate'), card('What changes the enzyme active site shape?', 'Heat'), card('Fresh card one?', 'x', 'bio12.homeostasis'), card('Fresh card two?', 'y', 'bio12.homeostasis')]);
    deck.review(ids[0]!, 'again', T0);
    deck.review(ids[1]!, 'again', T0);
    const plan = flashcardPlan(deck, T0 + 1, { dailyLimit: 3, newLimit: 5, weakTopics: ['bio12.dna-structure'] });
    assert.deepEqual(plan.today.slice(0, 2).sort(), [ids[0], ids[1]].sort());
    assert.equal(plan.today.length, 3);
    assert.equal(plan.recommendations[0]!.action, 'relearn-concept');
    assert.match(plan.recommendations[0]!.evidence[0]!, /2 of 2 cards/);
  });
});
