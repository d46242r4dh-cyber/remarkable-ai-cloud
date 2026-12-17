// Presentation data (batch 3 part I). Synthetic data only; no rendering.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExam, buildPracticeSet, createCurriculum, createDeck, createQuestionBank, createStudyEngine, examDocuments, extractNotes, fixedClock, flashcardSheet,
  gapDocument, planDocument, planSchedule, practiceSetDocuments, progressDocument, recommendationsDocument, reviewNotes, SYNTHETIC_COURSES, SYNTHETIC_QUESTIONS,
  tutoringDocument, validateDocument,
} from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { answerRequest, biologyNotes } from '../../fixtures/study/notes.ts';

const bank = createQuestionBank(SYNTHETIC_QUESTIONS);
const cur = createCurriculum(SYNTHETIC_COURSES);

describe('separate answer keys', () => {
  test('exam paper and key are separate, paired documents; the paper has no key material', () => {
    const exam = buildExam(bank, { count: 5, seed: 'p1' });
    const { paper, key } = examDocuments(exam.paper, exam.key);
    assert.equal(paper.audience, 'learner');
    assert.equal(key.audience, 'answer-key');
    assert.equal(paper.pairedWith, key.id);
    assert.equal(key.pairedWith, paper.id);
    assert.ok(paper.blocks.every((b) => b.type !== 'key-entry'));
    const pj = JSON.stringify(paper);
    for (const e of exam.key.entries) assert.ok(!pj.includes(e.explanation));
    assert.equal(key.blocks.filter((b) => b.type === 'key-entry').length, exam.paper.questions.length);
    assert.equal(paper.interactive, false);
    assert.ok(paper.blocks.filter((b) => b.type === 'question').every((b) => b.type === 'question' && ['none', 'lines', 'box'].includes(b.answerSpace)));
  });

  test('validation refuses key material in a learner document and a key without its paper', () => {
    assert.throws(() => validateDocument({ id: 'x', kind: 'practice-exam', audience: 'learner', title: 'x', interactive: false, notices: [], blocks: [{ type: 'key-entry', number: 1, answer: '7', explanation: 'e', criteria: [] }] }), /answer key material/);
    assert.throws(() => validateDocument({ id: 'x', kind: 'answer-key', audience: 'answer-key', title: 'x', interactive: false, notices: [], blocks: [] }), /without its paper/);
    assert.throws(() => validateDocument({ id: 'x', kind: 'tutoring', audience: 'learner', title: 'x', interactive: true as never, notices: [], blocks: [] }), /document/);
  });

  test('practice sets note which questions are checked by a person', () => {
    const set = buildPracticeSet(bank, { kind: 'topic-focused', count: 8, seed: 's', today: 20_000, topics: ['math.linear-equations'] });
    const { paper } = practiceSetDocuments(set);
    assert.ok(paper.notices.some((n) => /checked by a person/.test(n)));
  });
});

describe('authorization and roles', () => {
  test('hint-only tutoring documents state the authorization and contain no answer or step blocks', async () => {
    const eng = createStudyEngine({ store: createMemoryStore(), clock: fixedClock('2026-05-01T09:00:00Z') });
    const solver = { subject: 'mathematics', sections: [{ heading: 'Step 1', text: '3x = 15', source: 'engine', role: 'step' }, { heading: 'Answer', text: 'x = 5', source: 'engine', role: 'final-answer' }], verified: true } as never;
    const r = (await eng.tutor(answerRequest('Solve 3x + 5 = 20', { mode: 'hint' }), { solver })).response;
    const d = tutoringDocument(r, 'tut-1');
    assert.equal(d.authorization!.level, 'hint-only');
    assert.ok(d.blocks.every((b) => !('role' in b) || (b.role !== 'answer' && b.role !== 'step')));
    assert.doesNotMatch(JSON.stringify(d), /x = 5/);
    assert.throws(() => validateDocument({ ...d, blocks: [...d.blocks, { type: 'paragraph', text: 'x = 5', role: 'answer' }] }), /without full authorization/);
  });

  test('full authorization keeps answer roles', async () => {
    const eng = createStudyEngine({ store: createMemoryStore(), clock: fixedClock('2026-05-01T09:00:00Z') });
    const solver = { subject: 'mathematics', sections: [{ heading: 'Answer', text: 'x = 5', source: 'engine', role: 'final-answer' }], verified: true } as never;
    const r = (await eng.tutor(answerRequest('Solve 3x + 5 = 20', { mode: 'full-explanation' }), { solver, solutionRequested: true, examRestricted: false })).response;
    const d = tutoringDocument(r, 'tut-2');
    assert.equal(d.authorization!.level, 'full');
    assert.ok(d.blocks.some((b) => 'role' in b && b.role === 'answer'));
  });
});

describe('other documents', () => {
  test('progress, plan, flashcards, gaps and recommendations are structured and valid', async () => {
    const store = createMemoryStore();
    const eng = createStudyEngine({ store, clock: fixedClock('2026-05-01T09:00:00Z') });
    const prog = progressDocument(await eng.dashboard('default'), 'prog');
    assert.ok(prog.blocks.some((b) => b.type === 'paragraph' && /memory is off/i.test(b.text)));
    const plan = planDocument(planSchedule({ today: 20_000, topics: [{ topicId: 'math.arithmetic', subject: 'mathematics', title: 'Arithmetic', mastery: 0.4, evidence: 'sufficient', weakness: 0 }], minutesPerDay: 50 }), 'plan');
    assert.ok(plan.blocks.some((b) => b.type === 'table' && b.columns[0] === 'Done'));
    assert.ok(plan.notices.some((n) => /no reminders/.test(n)));
    const x = extractNotes(biologyNotes(), { curriculum: cur });
    const deck = createDeck();
    for (const c of (await eng.flashcards(biologyNotes(), new AbortController().signal)).slice(0, 3)) deck.add({ kind: 'definition', front: c.front, back: c.back, source: 'derived-from-notes' } as never, 20_000);
    const sheet = flashcardSheet(deck.cards(), 'fc', { showBacks: false });
    assert.ok(sheet.blocks.filter((b) => b.type === 'card').every((b) => b.type === 'card' && b.back === undefined));
    const gaps = gapDocument(reviewNotes(x, cur), 'gaps');
    assert.ok(gaps.notices.some((n) => /does not correct/.test(n)));
    const recs = recommendationsDocument(await eng.mastery('default'), 'recs');
    assert.equal(recs.kind, 'recommendations');
    for (const d of [prog, plan, sheet, gaps, recs]) assert.equal(validateDocument(d), d);
  });
});
