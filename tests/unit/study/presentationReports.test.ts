// Study report presentation (batch 4 part K) and Agent 10 handoffs A4-1..A4-5. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PresentationDocument } from '../../../src/study/index.ts';
import {
  analyzeMastery, analyzeMasteryProfile, assertNoKeyLeak, buildAdvancedExam, buildPathway, createCurriculum, createDeck, createQuestionBank,
  deletionScopeDocument, documentStrings, examDocuments, examFeedbackDocument, extractNotes, flashcardPlan, flashcardPlanDocument, markingGuide, markingGuideDocument,
  MASTERY_WORDS, masteryReportDocument, masteryWord, misconceptionReportDocument, MODE_DISPLAY_NAMES, noteInsights, noteInsightsDocument, pathwayDocument,
  selfTestDocument, SYNTHETIC_COURSES, SYNTHETIC_QUESTIONS, TUTORING_MODES,
} from '../../../src/study/index.ts';
import { biologyNotes } from '../../fixtures/study/notes.ts';

const cur = createCurriculum(SYNTHETIC_COURSES);
const bank = createQuestionBank(SYNTHETIC_QUESTIONS);
const ev = (topicId: string, outcome: 'correct' | 'incorrect', d: number, extra: Record<string, unknown> = {}) => ({ topicId, subject: 'mathematics' as const, activity: 'practice' as const, outcome, hintsUsed: 0, difficulty: 2, questionKey: `q${d}`, at: `2026-12-${String(d).padStart(2, '0')}T10:00:00Z`, ...extra });
const GAMIFIED = /\b(\d+ points?|points? (?:earned|scored|won)|streaks?|badges?|level up|xp|leaderboard|troph(?:y|ies)|rewards?)\b/i;
const NUMBERS_WITHOUT_DENOMINATOR = (s: string) => /\b\d+%/.test(s) && !/ of \d/.test(s);

function houseRules(d: PresentationDocument): void {
  for (const { where, text } of documentStrings(d)) assert.ok(!GAMIFIED.test(text), `gamified wording in ${where}: ${text}`);
  const ordered = d.blocks.filter((b) => b.type === 'list' && b.ordered && d.blocks[d.blocks.indexOf(b) - 1]?.type === 'heading');
  for (const b of ordered) if (b.type === 'list') assert.ok(b.items.length <= 3, 'at most three recommendations');
  assert.equal(d.interactive, false);
}

describe('Agent 10 handoffs', () => {
  test('A4-1: every tutoring mode has a display name', () => {
    for (const m of TUTORING_MODES) assert.ok(MODE_DISPLAY_NAMES[m]!.length > 0, m);
  });

  test('A4-2: five mastery words with an uncertainty flag', () => {
    const events = [
      ...[1, 2, 3, 4].map((d) => ev('math.arithmetic', 'correct', d)),
      ev('math.linear-equations', 'correct', 5),
      ...[6, 7, 8, 9].map((d) => ev('math.quadratics', 'correct', d, { difficulty: d - 4 })),
    ];
    const m = analyzeMastery(events, { today: '2026-12-10', curriculum: cur, topics: ['math.arithmetic', 'math.linear-equations', 'math.quadratics', 'math.functions'] });
    const by = Object.fromEntries(m.map((x) => [x.topicId, masteryWord(x)]));
    assert.deepEqual(by['math.functions'], { word: 'Not started', uncertain: false });
    assert.deepEqual(by['math.linear-equations'], { word: 'Learning', uncertain: true });
    assert.equal(by['math.quadratics']!.word, 'Mastered');
    for (const w of Object.values(by)) assert.ok(MASTERY_WORDS.includes(w.word));
    const d = masteryReportDocument(m, 'mr-1', { profiles: analyzeMasteryProfile([], { today: '2026-12-10' }) });
    houseRules(d);
    const table = d.blocks.find((b) => b.type === 'table')!;
    assert.ok(table.type === 'table' && table.rows.every((r) => / of \d+ answered/.test(r[3]!)), 'every number has a denominator');
  });

  test('A4-3: self-test results with denominators and at most three suggestions', () => {
    const d = selfTestDocument([{ topicId: 'a', correct: 1, total: 4 }, { topicId: 'b', correct: 4, total: 4 }, { topicId: 'c', correct: 0, total: 2 }, { topicId: 'd', correct: 1, total: 3 }, { topicId: 'e', correct: 2, total: 5 }], 'st-1');
    houseRules(d);
    assert.ok(documentStrings(d).some((s) => s.text === '8 of 18 cards recalled correctly.'));
    assert.throws(() => selfTestDocument([{ topicId: 'a', correct: 5, total: 4 }], 'x'));
  });

  test('A4-4: key text in a title, heading, caption, column header or figure caption is refused', () => {
    const { exam } = buildAdvancedExam(bank, cur, { title: 'Cells', seed: 'd', subjects: ['biology'], units: ['syn-bio11-cells'], sections: [{ kind: 'diagram-based', count: 1 }] });
    const { paper } = examDocuments(exam.paper, exam.key);
    const q = paper.blocks.find((b) => b.type === 'question');
    assert.ok(q !== undefined && q.type === 'question' && q.figure !== undefined && q.answerSpace === 'labels');
    for (const leak of [
      { ...paper, title: 'Cells: cytoplasm' },
      { ...paper, blocks: [...paper.blocks, { type: 'heading' as const, text: 'Hint: cytoplasm', level: 2 as const }] },
      { ...paper, blocks: [...paper.blocks, { type: 'table' as const, caption: 'The cytoplasm', columns: ['a'], rows: [], role: 'note' as const }] },
      { ...paper, blocks: [...paper.blocks, { type: 'table' as const, columns: ['cell membrane'], rows: [], role: 'note' as const }] },
      { ...paper, blocks: paper.blocks.map((b) => (b.type === 'question' ? { ...b, figure: { description: 'arrow to the nucleus' } } : b)) },
    ]) assert.throws(() => assertNoKeyLeak(leak, exam.key), /answer key text/);
  });

  test('A4-5: deletion scope shows counts before deleting and says notes are untouched', () => {
    const d = deletionScopeDocument('Biology 12', { learningEvents: 40, sessions: 3, flashcards: 25, profilePoints: 12, goals: 2, courses: 0 }, 'del-1');
    const strings = documentStrings(d).map((s) => s.text).join(' | ');
    assert.match(strings, /82 record\(s\) in total/);
    assert.match(strings, /notes themselves are not touched/);
    assert.throws(() => deletionScopeDocument('x', { learningEvents: -1, sessions: 0, flashcards: 0, profilePoints: 0, goals: 0, courses: 0 }, 'd'));
  });
});

describe('reports for batch 4 results', () => {
  test('pathway, misconception, flashcard plan, notes check and exam feedback documents validate and follow house rules', () => {
    const p = buildPathway(cur, [], { goals: ['math.quadratics'] });
    houseRules(pathwayDocument(p, 'pw-1'));
    const profiles = analyzeMasteryProfile([1, 2].map((d) => ({ topicId: 'alg', at: `2026-12-0${d}T10:00:00Z`, outcome: 'incorrect' as const, hintsUsed: 0, difficulty: 2, activity: 'practice' as const, errors: ['conceptual' as const], misconception: 'alg:m1' })), { today: '2026-12-05' });
    const mis = misconceptionReportDocument(profiles, 'mc-1', (id) => (id === 'alg:m1' ? 'Applying an operation to one side only' : undefined));
    assert.ok(documentStrings(mis).some((s) => s.text === 'seen in 2 of 2 attempts'));
    const deck = createDeck();
    deck.add({ kind: 'qa', front: 'Q?', back: 'A', topicId: 'bio12.enzymes', subject: 'biology', source: 'notes' }, 20_000);
    houseRules(flashcardPlanDocument(flashcardPlan(deck, 20_000, { dailyLimit: 10 }), 10, 'fp-1'));
    const notesDoc = noteInsightsDocument(noteInsights(extractNotes(biologyNotes(), { curriculum: cur }), { curriculum: cur }), 'ni-1');
    houseRules(notesDoc);
    assert.ok(documentStrings(notesDoc).some((s) => /Suggestion: /.test(s.text)));
    const fb = examFeedbackDocument([{ topicId: 'math.arithmetic', action: 'targeted-revision', evidence: ['math.arithmetic: 1 of 4 marks secured'], reasoning: 'Below 70%.' }], { secured: 5, total: 12, pendingReview: 1 }, 'ef-1');
    houseRules(fb);
    assert.ok(documentStrings(fb).some((s) => /5 of 12 marks secured; 1 answer\(s\) still need checking \(check this yourself\)/.test(s.text)));
    for (const d of [mis, notesDoc, fb]) for (const s of documentStrings(d)) assert.ok(!NUMBERS_WITHOUT_DENOMINATOR(s.text), s.text);
  });

  test('marking guide is an answer-key document paired with its paper; review items say check this yourself', () => {
    const { exam } = buildAdvancedExam(bank, cur, { title: 'Bio', seed: 'g', subjects: ['biology'], sections: [{ kind: 'extended-response', count: 1 }, { kind: 'short-answer', count: 2 }] });
    const { paper } = examDocuments(exam.paper, exam.key);
    const g = markingGuideDocument(markingGuide(exam), paper.id);
    assert.equal(g.audience, 'answer-key');
    assert.equal(g.pairedWith, paper.id);
    assert.ok(documentStrings(g).some((s) => /check this yourself/.test(s.text)));
    assert.ok(documentStrings(g).some((s) => s.text.startsWith('Do not accept: ')));
  });
});
