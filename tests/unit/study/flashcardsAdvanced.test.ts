// Advanced flashcards (Agent 4, batch 2): deck organization, editing, suspension, review
// sessions, forgotten/difficult cards, duplicate consolidation, statistics and injection-safe
// CSV/Anki export. Synthetic cards only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { CardInput } from '../../../src/study/index.ts';
import {
  buildReviewSession, consolidateDuplicates, createDeck, createStudyEngine, deserializeDeck, exportDeck, filterCards, fixedClock,
  isDifficult, isForgotten, neutralizeCell, reviewStatistics,
} from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const DAY = 20_000;
const card = (front: string, back: string, extra: Partial<CardInput> = {}): CardInput => ({ kind: 'qa', front, back, source: 'notes', subject: 'biology', topicId: 'bio12.enzymes', ...extra });

function sampleDeck() {
  const deck = createDeck();
  const ids = [
    deck.add(card('What does an enzyme lower?', 'The activation energy', { tags: ['unit-3'] }), DAY),
    deck.add(card('What binds to the active site?', 'The substrate', { tags: ['unit-3', 'exam'] }), DAY),
    deck.add(card('What is velocity?', 'Displacement per unit time', { subject: 'physics', topicId: 'physics.kinematics' }), DAY),
    deck.add(card('What is a codon?', 'Three mRNA bases coding for one amino acid', { topicId: 'bio12.protein-synthesis' }), DAY),
  ].map((r) => (r.status === 'added' ? r.id : assert.fail(r.status)));
  return { deck, ids };
}

describe('organization, editing and suspension', () => {
  test('tags and filters by subject, topic, tag, kind, search and suspension', () => {
    const { deck, ids } = sampleDeck();
    assert.equal(filterCards(deck.cards(), { subject: 'physics' }).length, 1);
    assert.equal(filterCards(deck.cards(), { tag: 'unit-3' }).length, 2);
    assert.equal(filterCards(deck.cards(), { topicId: 'bio12.protein-synthesis' }).length, 1);
    assert.equal(filterCards(deck.cards(), { search: 'SUBSTRATE' }).length, 1);
    deck.setSuspended(ids[0]!, true);
    assert.equal(filterCards(deck.cards(), { tag: 'unit-3' }).length, 1);
    assert.equal(filterCards(deck.cards(), { suspended: 'only' }).length, 1);
    assert.throws(() => filterCards(deck.cards(), { tag: 'Not A Tag' }), /invalid/);
    assert.equal(deck.add(card('Bad tags here?', 'yes', { tags: ['UPPER CASE'] }), DAY).status, 'invalid');
  });

  test('suspended cards are never due and are excluded from sessions; unsuspend restores them', () => {
    const { deck, ids } = sampleDeck();
    deck.setSuspended(ids[1]!, true);
    assert.ok(!deck.due(DAY).some((c) => c.id === ids[1]));
    assert.ok(!buildReviewSession(deck, DAY).items.some((i) => i.id === ids[1]));
    assert.equal(deck.stats(DAY).suspended, 1);
    deck.setSuspended(ids[1]!, false);
    assert.ok(deck.due(DAY).some((c) => c.id === ids[1]));
  });

  test('editing keeps id, schedule and history; is revalidated; refuses duplicates', () => {
    const { deck, ids } = sampleDeck();
    deck.review(ids[0]!, 'good', DAY);
    const r = deck.edit(ids[0]!, { back: 'The activation energy of a reaction', tags: ['unit-4'] });
    assert.equal(r.status, 'edited');
    const edited = deck.get(ids[0]!)!;
    assert.equal(edited.history.length, 1);
    assert.deepEqual(edited.tags, ['unit-4']);
    assert.equal(deck.edit(ids[0]!, { front: 'What binds to the active site?', back: 'The substrate' }).status, 'duplicate');
    assert.equal(deck.edit(ids[0]!, { front: '' }).status, 'invalid');
    assert.equal(deck.edit(ids[0]!, { front: 'What does it lower?', back: 'it lower' }).status, 'invalid');
    assert.equal(deck.edit(ids[0]!, { srs: {} } as never).status, 'invalid');
    // Survives a save/load round trip with the stable id.
    const restored = deserializeDeck(deck.serialize());
    assert.equal(restored.get(ids[0]!)!.back, 'The activation energy of a reaction');
  });

  test('version-1 decks still load; malformed version-2 decks are corrupt', () => {
    const { deck } = sampleDeck();
    const v2 = JSON.parse(new TextDecoder().decode(deck.serialize()));
    const v1 = { version: 1, cards: v2.cards.map(({ tags: _t, suspended: _s, ...rest }: Record<string, unknown>) => rest) };
    assert.equal(deserializeDeck(new TextEncoder().encode(JSON.stringify(v1))).size, 4);
    for (const bad of [
      { ...v2, cards: [{ ...v2.cards[0], id: 'x' }] },
      { ...v2, cards: [v2.cards[0], v2.cards[0]] },
      { ...v2, cards: [{ ...v2.cards[0], suspended: 'no' }] },
      { ...v2, cards: [{ ...v2.cards[0], tags: ['=cmd()'] }] },
      { ...v2, cards: [null] },
    ]) assert.throws(() => deserializeDeck(new TextEncoder().encode(JSON.stringify(bad))), /unreadable/);
  });
});

describe('review sessions', () => {
  test('forgotten first, then difficult, then due, then a limited number of new cards', () => {
    const deck = createDeck();
    const add = (f: string, b: string, topicId = 'bio12.enzymes') => { const r = deck.add(card(f, b, { topicId }), DAY); return r.status === 'added' ? r.id : assert.fail(); };
    const forgotten = add('Forgotten card front?', 'forgotten back');
    const difficult = add('Difficult card front?', 'difficult back');
    const normal = add('Normal card front?', 'normal back', 'physics.kinematics');
    for (let i = 0; i < 12; i++) add(`New card number ${i} here?`, `answer ${i} text`, i % 2 ? 'math.quadratics' : 'bio12.enzymes');
    deck.review(forgotten, 'good', DAY); deck.review(forgotten, 'again', DAY + 1);
    for (let d = 0; d < 4; d++) deck.review(difficult, 'hard', DAY + d);
    deck.review(normal, 'good', DAY);
    const today = DAY + 30;
    assert.ok(isForgotten(deck.get(forgotten)!));
    assert.ok(isDifficult(deck.get(difficult)!));
    const s = buildReviewSession(deck, today, { limit: 10, newLimit: 4 });
    assert.deepEqual(s.items.slice(0, 3).map((i) => i.reason), ['forgotten', 'difficult', 'due']);
    assert.equal(s.counts.new, 4);
    assert.equal(s.items.length, 7);
    const newTopics = s.items.filter((i) => i.reason === 'new').map((i) => i.topicId);
    assert.notEqual(newTopics[0], newTopics[1], 'new cards are interleaved across topics');
    const tight = buildReviewSession(deck, today, { limit: 1 });
    assert.equal(tight.items.length, 1);
    assert.equal(tight.deferred, 2);
  });
});

describe('duplicate consolidation', () => {
  test('near-duplicates merge history, tags and references into the card with more history', () => {
    const deck = createDeck();
    const a = deck.add(card('What does an enzyme lower?', 'The activation energy', { tags: ['a'] }), DAY);
    // Different id (different kind would not merge; same kind, slightly different text does).
    const cards = deck.cards();
    const twin = { ...cards[0]!, id: 'c-ffffffffffffffff', front: 'What does an enzyme lower ?', tags: ['b'], history: [{ day: DAY, grade: 'good' as const }, { day: DAY + 1, grade: 'good' as const }] };
    const both = createDeck([cards[0]!, twin]);
    assert.equal(a.status, 'added');
    const r = consolidateDuplicates(both);
    assert.deepEqual(r.merged, [{ kept: 'c-ffffffffffffffff', removed: cards[0]!.id }]);
    assert.equal(both.size, 1);
    assert.deepEqual(both.get('c-ffffffffffffffff')!.tags, ['a', 'b']);
    assert.equal(both.get('c-ffffffffffffffff')!.history.length, 2);
  });
});

describe('statistics', () => {
  test('retention, grades, forecast and per-topic breakdown', () => {
    const { deck, ids } = sampleDeck();
    deck.review(ids[0]!, 'good', DAY);
    deck.review(ids[1]!, 'again', DAY);
    deck.review(ids[2]!, 'easy', DAY);
    const st = reviewStatistics(deck, DAY);
    assert.equal(st.reviews, 3);
    assert.equal(st.retention, 0.67);
    assert.equal(st.forgotten, 1);
    assert.equal(st.newCards, 1);
    assert.equal(st.forecast.length, 7);
    assert.ok(st.byTopic.some((t) => t.topicId === 'bio12.enzymes' && t.reviews === 2));
    assert.equal(reviewStatistics(createDeck(), DAY).retention, null);
  });
});

describe('export (in memory, injection-safe)', () => {
  const evil = ['=HYPERLINK("http://example.invalid","x")', '+SUM(A1:A9)', '-2+3', '@cmd', '\t=1', '\r=1', ' =1', '＝1+1', '＋1'];

  test('neutralizeCell prefixes every formula-like start, including full-width and leading blanks', () => {
    for (const e of evil) assert.ok(neutralizeCell(e).startsWith("'"), JSON.stringify(e));
    assert.equal(neutralizeCell('Plain text'), 'Plain text');
    assert.equal(neutralizeCell('A-1 = 2'), 'A-1 = 2');
  });

  test('CSV: every cell neutralized and properly quoted; no raw formula at a cell start', () => {
    const deck = createDeck();
    evil.forEach((e, i) => deck.add(card(`Question ${i} about ${i}?`, e === '' ? 'x' : `${e}`, { kind: 'qa' }), DAY));
    deck.add(card('=1+1 front with, comma and "quotes"', 'line one\nline two'), DAY);
    const ex = exportDeck(deck, DAY, { format: 'csv', includeScheduling: true });
    assert.equal(ex.mediaType, 'text/csv');
    assert.equal(ex.cardCount, evil.length + 1, 'every malicious card is exported (neutralized), none silently dropped');
    assert.equal(ex.header.length, 12);
    for (const row of ex.rows) for (const cell of row) assert.ok(!/^[\s]*[=+\-@\t\r]/.test(cell.normalize('NFKC')), cell);
    // Parse the text minimally: each cell either quoted or plain, never starting with a formula char.
    for (const line of ex.text.split('\r\n').slice(1).filter((l) => l.length > 0 && !l.startsWith('line two'))) {
      assert.doesNotMatch(line, /(^|,)"?[=+@]/);
    }
    assert.match(ex.text, /"'=1\+1 front with, comma and ""quotes"""/);
  });

  test('Anki TSV: headers, HTML-escaped fields, tags column, no tabs inside fields', () => {
    const deck = createDeck();
    deck.add(card('What is <b>bold</b>?', '@SUM(1)\tthen', { tags: ['exam'] }), DAY);
    const ex = exportDeck(deck, DAY, { format: 'anki-tsv' });
    const lines = ex.text.trim().split('\n');
    assert.deepEqual(lines.slice(0, 3), ['#separator:tab', '#html:true', '#tags column:3']);
    const fields = lines[3]!.split('\t');
    assert.equal(fields.length, 3);
    assert.equal(fields[0], 'What is &lt;b&gt;bold&lt;/b&gt;?');
    assert.ok(fields[1]!.startsWith("'@"));
    assert.equal(fields[2], 'exam bio12.enzymes');
  });

  test('export filters and requires an explicit format; engine export writes nothing', async () => {
    const store = createMemoryStore();
    const engine = createStudyEngine({ store, clock: fixedClock('2026-12-14T10:00:00Z') });
    const { deck } = sampleDeck();
    await engine.saveDeck('course-a', deck);
    const before = await store.keys('study');
    const ex = await engine.exportDeck('course-a', { format: 'csv', filter: { subject: 'physics' } });
    assert.equal(ex.cardCount, 1);
    assert.deepEqual(await store.keys('study'), before);
    await assert.rejects(engine.exportDeck('course-a', { format: 'xlsx' as never }), /invalid/);
    assert.deepEqual(await engine.decks(), ['course-a']);
    const session = await engine.reviewSession('course-a', { limit: 2 });
    assert.equal(session.items.length, 2);
    assert.equal((await engine.reviewStats('course-a')).newCards, 4);
    await engine.deleteDeck('course-a');
    assert.deepEqual(await engine.decks(), []);
  });
});
