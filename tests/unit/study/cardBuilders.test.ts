// Batch 5 part I: formula, diagram and process cards, related misconceptions, workload limits, the
// proposed save policy (pending OD-9), and Agent 7 G-1/G-2 performance changes kept bit-identical.
// Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cardSaveDecision, consolidateDuplicates, createCurriculum, createDeck, diagramCard, duplicateSets, EXTENDED_SYNTHETIC_COURSES, fingerprint,
  formulaCards, isDuplicate, misconceptionCatalogue, previewCards, processCards, relatedMisconceptions, seededRandom, SYNTHETIC_BIOLOGY_PROCESSES,
  tokenSets, workloadLimit,
} from '../../../src/study/index.ts';
import { fnv1a } from '../../../src/study/text.ts';

const ref = { snapshot: 'snap-synthetic-1', pageIndex: 2, blockIndex: 4 };

describe('formula, diagram and process cards (I)', () => {
  test('formula cards carry symbols, units and conditions and are valid cards', () => {
    const cards = formulaCards({ name: 'constant-acceleration velocity', formula: 'v = u + at', variables: { v: { meaning: 'final velocity', unit: 'm/s' }, u: { meaning: 'initial velocity', unit: 'm/s' }, a: { meaning: 'acceleration', unit: 'm/s^2' }, t: { meaning: 'time', unit: 's' } }, conditions: 'acceleration is constant', topicId: 'px.kinematics', source: 'course-material' });
    assert.equal(cards.length, 2);
    assert.match(cards[0]!.back, /Applies when: acceleration is constant/);
    assert.match(cards[1]!.back, /a: acceleration \(m\/s\^2\)/);
    assert.ok(previewCards(cards).every((p) => p.ok));
    assert.throws(() => formulaCards({ name: 'x', formula: 'y', variables: {}, source: 'notes' }));
  });

  test('a diagram card needs a confirmed label; a detected region alone is refused', () => {
    const c = diagramCard({ ref, diagramTitle: 'Animal cell', labelId: 'B', structure: 'nucleus', confirmedBy: 'learner', topicId: 'bx.cell-biology' });
    assert.deepEqual(c.refs, [ref]);
    assert.deepEqual(c.tags, ['diagram']);
    assert.throws(() => diagramCard({ ref, diagramTitle: 'Animal cell', labelId: 'B', structure: 'nucleus', confirmedBy: 'detection' }), /not proof/);
  });

  test('process cards: one whole-sequence card and one per transition', () => {
    const mitosis = SYNTHETIC_BIOLOGY_PROCESSES.find((p) => p.id === 'proc.mitosis')!;
    const cards = processCards(mitosis);
    assert.equal(cards.length, mitosis.stages.length);
    assert.match(cards[0]!.back, /prophase → metaphase/);
    assert.equal(cards[1]!.back, 'metaphase');
    assert.ok(cards.every((c) => c.kind === 'sequence' && c.topicId === 'bx.mitosis'));
  });

  test('related misconceptions come from the same topic only', () => {
    const cat = misconceptionCatalogue(createCurriculum(EXTENDED_SYNTHETIC_COURSES));
    const r = relatedMisconceptions({ topicId: 'bx.mitosis', front: 'When does DNA replicate?', back: 'Interphase, before prophase' }, cat);
    assert.equal(r.length, 1);
    assert.match(r[0]!.description, /prophase/);
    assert.deepEqual(relatedMisconceptions({ topicId: 'unclassified', front: 'x', back: 'y' }, cat), []);
  });
});

describe('workload limits (I)', () => {
  const deck = createDeck();
  for (let i = 0; i < 40; i++) deck.add({ kind: 'qa', front: `Synthetic question number ${i} about topic ${i * 7}`, back: `Synthetic answer ${i} unique ${i * 13}`, source: 'notes' }, 10);

  test('new cards fit the time budget; a backlog holds new cards back', () => {
    const fresh = workloadLimit(deck, 10, { minutesPerDay: 5 });
    assert.ok(fresh.minutes <= 5);
    assert.equal(fresh.reviews, 0);
    assert.equal(fresh.newCards, 3);
    for (const c of deck.cards()) deck.review(c.id, 'good', 10);
    const backlog = workloadLimit(deck, 400, { minutesPerDay: 2 });
    assert.equal(backlog.reviews, 12);
    assert.equal(backlog.newCards, 0);
    assert.equal(backlog.backlogDays, 4);
    assert.ok(backlog.minutes <= 2);
    assert.throws(() => workloadLimit(deck, 10, { minutesPerDay: 0 }));
  });
});

describe('proposed save policy (pending OD-9)', () => {
  test('generated cards are preview-only until an explicit save with storage and memory on', () => {
    const base = { generated: true, explicitSave: true, storageEnabled: true, memoryEnabled: true };
    assert.equal(cardSaveDecision(base).decision, 'save');
    assert.equal(cardSaveDecision({ ...base, explicitSave: false }).decision, 'preview-only');
    assert.equal(cardSaveDecision({ ...base, memoryEnabled: false }).decision, 'preview-only');
    assert.equal(cardSaveDecision({ ...base, storageEnabled: false }).decision, 'preview-only');
    assert.equal(cardSaveDecision({ ...base, generated: false, memoryEnabled: false }).decision, 'refuse');
    assert.equal(cardSaveDecision({ ...base, memoryEnabled: 'yes' as never }).decision, 'preview-only', 'fails closed');
  });

  test('a preview never enters a deck', () => {
    const p = previewCards([{ kind: 'qa', front: 'Synthetic front', back: 'Synthetic back', source: 'notes' }, { kind: 'qa', front: '', back: 'x', source: 'notes' }]);
    assert.deepEqual(p.map((x) => x.ok), [true, false]);
  });
});

describe('performance changes are bit-identical (Agent 7 G-1, G-2)', () => {
  test('fused fingerprint equals the two-pass definition', () => {
    const rnd = seededRandom(11);
    for (let n = 0; n < 2000; n++) {
      let s = '';
      const len = Math.floor(rnd() * 80);
      for (let i = 0; i < len; i++) s += String.fromCharCode(Math.floor(rnd() * 0xffff));
      assert.equal(fingerprint(s), fnv1a(s) + fnv1a(`\u0001${s}`));
    }
  });

  test('token-set duplicate decisions equal isDuplicate (size filter never drops a match)', () => {
    const rnd = seededRandom(5);
    const words = ['cell', 'nucleus', 'membrane', 'energy', 'force', 'mass', 'charge', 'gene', 'wave', 'field'];
    const side = () => Array.from({ length: 1 + Math.floor(rnd() * 9) }, () => words[Math.floor(rnd() * words.length)]).join(' ');
    let agree = 0;
    for (let n = 0; n < 3000; n++) {
      const a = { id: 'a', kind: 'qa' as const, front: side(), back: side() };
      const b = { id: 'b', kind: 'qa' as const, front: rnd() < 0.5 ? a.front : side(), back: rnd() < 0.5 ? a.back : side() };
      assert.equal(duplicateSets(tokenSets(a), tokenSets(b)), isDuplicate(a, b), JSON.stringify([a, b]));
      agree++;
    }
    assert.equal(agree, 3000);
  });

  test('consolidation on a large deck stays fast and finds the same merges', () => {
    const deck = createDeck();
    for (let i = 0; i < 600; i++) deck.add({ kind: 'qa', front: `Synthetic prompt ${i} alpha beta`, back: `Synthetic reply ${i} gamma`, source: 'notes' }, 1);
    const started = performance.now();
    const r = consolidateDuplicates(deck);
    assert.ok(performance.now() - started < 2000);
    assert.equal(r.remaining, deck.size);
  });
});
