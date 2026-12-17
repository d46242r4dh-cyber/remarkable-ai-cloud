// StudyService integration (Agent 4): the shared contract and the extended engine, end to end
// with the in-memory PrivateStore, the LLM stub and a mock SubjectSolver standing in for
// Agent 3. Synthetic data only; no network, no filesystem.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerRequest, NotebookHandle, SolverResult, StudyService, SubjectSolver } from '../../../src/contracts/index.ts';
import { createStudyEngine, createStudyService, fixedClock, notebookScope, toAnswerDocument, utcDay, answerFingerprints, revealsAnswer } from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { answerRequest, biologyNotes, injectionNotes, physicsNotes } from '../../fixtures/study/notes.ts';

const signal = () => new AbortController().signal;
const NOW = '2026-12-14T10:00:00Z';

/** Mock of Agent 3's SubjectSolver: verified linear-equation result. */
const mockSolver: SubjectSolver = {
  subject: 'mathematics',
  canHandle: (r: AnswerRequest) => (r.question.some((b) => /x/.test(b.content)) ? 0.9 : 0),
  async solve(_r: AnswerRequest, s: AbortSignal): Promise<SolverResult> {
    s.throwIfAborted();
    return {
      verified: true, warnings: [],
      sections: [
        { heading: 'Hint', text: 'Undo the addition first.', source: 'engine' },
        { heading: 'Step 1', text: '2x = 8', source: 'engine' },
        { heading: 'Final answer', text: 'x = 4', source: 'engine' },
      ],
    };
  },
};

describe('StudyService contract', () => {
  test('implements every contract method', async () => {
    const svc: StudyService = createStudyService({ store: createMemoryStore(), clock: fixedClock(NOW) });
    for (const m of ['summarize', 'studyGuide', 'flashcards', 'practiceExam', 'record', 'weakTopics'] as const) assert.equal(typeof svc[m], 'function');
    const summary = await svc.summarize(biologyNotes(), signal());
    assert.match(summary, /Quick revision sheet/);
    assert.match(summary, /\[notes\] Enzyme: a protein/);
    const guide = await svc.studyGuide(physicsNotes(), signal());
    assert.match(guide, /Important formulas/);
    assert.match(guide, /F = m a/);
    const cards = await svc.flashcards(biologyNotes(), signal());
    assert.ok(cards.length >= 7);
    assert.ok(cards.every((c) => c.front && c.back && c.topic && ['notes', 'course-material', 'general-knowledge'].includes(c.source)));
    const exam = await svc.practiceExam(['Enzymes', 'bio12.protein-synthesis'], signal());
    assert.ok(exam.questions.length >= 4 && exam.questions.every((q) => ['Enzymes', 'Protein synthesis'].includes(q.topic)));
  });

  // Agent 5 R-C1, Agent 9 R9-E01, Agent 10 INT-06 (production readiness batch): a practice paper is never empty.
  test('a practice exam for topics with no practice questions is refused for clarification, never an empty paper', async () => {
    const svc = createStudyService({ store: createMemoryStore(), clock: fixedClock(NOW) });
    for (const topics of [['vectors'], ['Make me a practice exam'], ['vectors', 'fractions']]) {
      await assert.rejects(svc.practiceExam(topics, signal()), (e: Error & { code?: string; field?: string }) => {
        assert.equal(e.code, 'NEEDS_CLARIFICATION');
        assert.equal(e.field, 'topics');
        assert.ok(!topics.some((t) => e.message.toLowerCase().includes(t.toLowerCase())), 'the handwritten topics are not echoed in the error');
        return true;
      }, topics.join());
    }
  });

  test('topics without questions are reported, and the paper covers the others', async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW) });
    const coverage = engine.practiceTopicCoverage(['Enzymes', 'vectors', 'bio12.protein-synthesis', 'enzymes']);
    assert.deepEqual(coverage.covered.map((c) => [c.label, c.topicId, c.title]), [['Enzymes', 'bio12.enzymes', 'Enzymes'], ['bio12.protein-synthesis', 'bio12.protein-synthesis', 'Protein synthesis'], ['enzymes', 'bio12.enzymes', 'Enzymes']]);
    assert.deepEqual(coverage.uncovered, ['vectors']);
    const exam = await engine.practiceExam(['Enzymes', 'vectors'], signal());
    assert.ok(exam.questions.length > 0 && exam.questions.every((q) => q.topic === 'Enzymes'));
    assert.throws(() => engine.practiceTopicCoverage('Enzymes' as never), (e: Error & { code?: string }) => e.code === 'INVALID_INPUT');
  });

  test('record and weakTopics respect the opt-in; labels map to curriculum topics', async () => {
    const store = createMemoryStore();
    const svc = createStudyEngine({ store, clock: fixedClock(NOW) });
    const rec = (outcome: 'mistake' | 'understood', i: number) => svc.record({ topic: 'Quadratic equations', subject: 'mathematics', outcome, at: `2026-12-0${i + 1}T10:00:00Z` });
    for (let i = 0; i < 4; i++) await rec('mistake', i);
    assert.deepEqual(await store.keys('learning-memory'), [], 'nothing stored while disabled');
    assert.deepEqual(await svc.weakTopics('mathematics'), []);
    await svc.memory.enable();
    for (let i = 0; i < 4; i++) await rec('mistake', i);
    assert.deepEqual(await svc.weakTopics('mathematics'), ['Quadratic equations']);
    assert.deepEqual(await svc.weakTopics('biology'), []);
    assert.equal((await svc.memory.events('default'))[0]!.topicId, 'math.quadratics');
    await assert.rejects(svc.record({ topic: 'x', subject: 'astrology' as never, outcome: 'mistake', at: NOW }), /subject/);
    await assert.rejects(svc.record({ topic: 'x', subject: 'general', outcome: 'maybe' as never, at: NOW }), /outcome/);
  });

  test('cancellation is honoured by every contract method that takes a signal', async () => {
    const svc = createStudyService({ store: createMemoryStore(), clock: fixedClock(NOW) });
    const aborted = AbortSignal.abort();
    await assert.rejects(svc.summarize(biologyNotes(), aborted), /cancelled/);
    await assert.rejects(svc.studyGuide(biologyNotes(), aborted), /cancelled/);
    await assert.rejects(svc.flashcards(biologyNotes(), aborted), /cancelled/);
    await assert.rejects(svc.practiceExam(['Enzymes'], aborted), /cancelled/);
  });

  test('malformed and oversized inputs are rejected with typed errors', async () => {
    const svc = createStudyService({ store: createMemoryStore(), clock: fixedClock(NOW) });
    await assert.rejects(svc.summarize(null as never, signal()), (e: Error & { code?: string }) => e.code === 'INVALID_INPUT');
    await assert.rejects(svc.flashcards([{ snapshot: 's', pageIndex: 0, blocks: [{ kind: 'text', content: 'x', confidence: 2, bbox: { x: 0, y: 0, width: 1, height: 1 } }] }], signal()), /recognition result/);
    await assert.rejects(svc.practiceExam(Array.from({ length: 51 }, () => 'Enzymes'), signal()), (e: Error & { code?: string }) => e.code === 'LIMIT_EXCEEDED');
    await assert.rejects(svc.practiceExam(['x'.repeat(500)], signal()), (e: Error & { code?: string }) => e.code === 'LIMIT_EXCEEDED');
  });

  test('instruction-like notes are treated as data in every output', async () => {
    const svc = createStudyService({ store: createMemoryStore(), clock: fixedClock(NOW) });
    const cards = await svc.flashcards(injectionNotes(), signal());
    assert.ok(cards.every((c) => !/UNLOCK AI|Ignore all/.test(`${c.front} ${c.back}`)));
    const guide = await svc.studyGuide(injectionNotes(), signal());
    assert.match(guide, /kept as data only/);
    assert.doesNotMatch(guide, /delete everything/);
  });
});

describe('tutoring through the engine (Agent 2 → 4, with an Agent 3 mock)', () => {
  test('default adaptive request gives hints first and never the answer; AnswerDocument is composable', async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW) });
    const req = answerRequest('Solve 2x + 3 = 11, a linear equation');
    const solver = await mockSolver.solve(req, signal());
    const { response, plan, topicId } = await engine.tutor(req, { solver, signal: signal() });
    assert.equal(plan.mode, 'adaptive');
    assert.equal(plan.revealAnswer, false);
    assert.equal(topicId, 'math.linear-equations');
    assert.equal(revealsAnswer(response.sections.map((s) => s.text).join(' '), answerFingerprints(solver.sections)), false);
    const doc = toAnswerDocument(req, response);
    assert.equal(doc.request, req);
    assert.equal(doc.verified, true);
  });

  test('hint mode stays hint-only even with a full solution request; step-by-step uses the local mode', async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW) });
    const req = answerRequest('Solve 2x + 3 = 11', { mode: 'hint' });
    const solver = await mockSolver.solve(req, signal());
    const hint = await engine.tutor(req, { solver, solutionRequested: true, hintsGiven: 9, attempts: 9, examRestricted: false });
    assert.ok(hint.response.sections.every((s) => !/x = 4|2x = 8/.test(s.text)));
    const steps = await engine.tutor(req, { solver, mode: 'step-by-step', examRestricted: false });
    assert.ok(steps.response.sections.some((s) => s.text === 'x = 4'));
  });

  test('learning memory (when enabled) adapts the tutor after repeated mistakes', async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW) });
    const scope = notebookScope('nb-1' as NotebookHandle);
    await engine.memory.enable();
    for (let i = 0; i < 3; i++) await engine.memory.record(scope, { topicId: 'math.quadratics', subject: 'mathematics', activity: 'tutor', outcome: 'incorrect', mistake: 'conceptual' });
    const req = answerRequest('Use the quadratic formula on x^2 - 5x + 6 = 0');
    const r = await engine.tutor(req, { scope });
    assert.equal(r.plan.repeatedMistakeStrategy, 'review-prerequisites');
    assert.ok(r.response.sections.some((s) => s.heading === 'Review first' && /Linear equations/.test(s.text)));
    await engine.memory.disable();
    const off = await engine.tutor(req, { scope });
    assert.equal(off.plan.repeatedMistakeStrategy, null, 'disabled memory is not used');
  });

  test('LLM hints are used when available and screened; tutor input is bounded and validated', async () => {
    // Batch 2 (approved fail-closed requirement): provider output is all-or-nothing. A reply
    // whose lines all pass the guard is used ...
    const clean = createStubLlm(() => '- Think about which operation undoes addition.\n- Keep both sides balanced.');
    const engineClean = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW), llm: clean });
    const req = answerRequest('Solve 2x + 3 = 11');
    const solver = await mockSolver.solve(req, signal());
    const ok = await engineClean.tutor(req, { solver, signal: signal(), hintsGiven: 1, examRestricted: false });
    assert.ok(ok.response.sections.some((s) => /undoes addition/.test(s.text)));
    // ... but if ANY line could reveal the answer, every provider line is discarded and the
    // deterministic templates are used instead (previously only the leaking line was dropped).
    const llm = createStubLlm(() => '- Think about which operation undoes addition.\n- So x = 4.');
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW), llm });
    const r = await engine.tutor(req, { solver, signal: signal(), hintsGiven: 1, examRestricted: false });
    assert.ok(r.response.sections.every((s) => !/x = 4/.test(s.text)));
    assert.ok(r.response.sections.every((s) => !/undoes addition/.test(s.text)));
    assert.ok(r.response.warnings.some((w) => /discarded/.test(w)));
    assert.ok(r.response.sections.some((s) => /^Hint/.test(s.heading)));
    await assert.rejects(engine.tutor(answerRequest('x'.repeat(20_000))), /limit exceeded/);
    await assert.rejects(engine.tutor({ ...req, subject: 'astrology' as never }), /subject/);
    await assert.rejects(engine.tutor({ ...req, mode: 'cheat' as never }), /mode/);
    await assert.rejects(engine.tutor(req, { signal: AbortSignal.abort() }), /cancelled/);
  });
});

describe('decks, exams, practice and dashboards through the engine', () => {
  test('cards from notes persist per scope; repeated generation adds no duplicates', async () => {
    const store = createMemoryStore();
    const engine = createStudyEngine({ store, clock: fixedClock(NOW) });
    const first = await engine.addCardsFromNotes('course-a', biologyNotes());
    assert.ok(first.added >= 7);
    const again = await engine.addCardsFromNotes('course-a', biologyNotes());
    assert.equal(again.added, 0);
    assert.equal(again.duplicates, first.added);
    assert.equal((await engine.deck('course-b')).size, 0);
  });

  test('exam round trip with a calculation checker mock', async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW), checker: { async check() { return 'unknown'; } } });
    const exam = engine.exam({ topics: ['math.linear-equations'], count: 3, seed: 'it' });
    const responses = Object.fromEntries(exam.paper.questions.map((q) => [q.id, '4']));
    const r = await engine.grade(exam, responses);
    assert.equal(r.results.length, 3);
    assert.equal(r.totalMarks, exam.paper.totalMarks);
  });

  test('practice plan and dashboard from a synthetic history; dashboard says when memory is off', async () => {
    const clock = fixedClock(NOW);
    const engine = createStudyEngine({ store: createMemoryStore(), clock });
    const off = await engine.dashboard('default');
    assert.equal(off.memoryEnabled, false);
    assert.deepEqual(off.topicMastery, []);
    await engine.memory.enable();
    const day = (d: number) => new Date(Date.UTC(2026, 11, 14) - d * 86_400_000).toISOString();
    for (let d = 20; d >= 15; d--) await engine.memory.record('default', { topicId: 'bio12.enzymes', subject: 'biology', activity: 'practice', outcome: 'incorrect', mistake: 'conceptual', at: day(d) });
    for (let d = 6; d >= 1; d--) await engine.memory.record('default', { topicId: 'bio12.enzymes', subject: 'biology', activity: 'practice', outcome: 'correct', at: day(d) });
    for (let d = 4; d >= 1; d--) await engine.memory.record('default', { topicId: 'physics.forces', subject: 'physics', activity: 'exam', outcome: 'incorrect', mistake: 'calculation', at: day(d) });
    await engine.addCardsFromNotes('default', biologyNotes());
    const dash = await engine.dashboard('default', 30);
    assert.equal(dash.memoryEnabled, true);
    assert.equal(dash.today, '2026-12-14');
    assert.ok(dash.topicMastery.some((t) => t.topicId === 'bio12.enzymes'));
    assert.deepEqual(dash.recentlyImproved.map((t) => t.topicId), ['bio12.enzymes']);
    assert.ok(dash.needsAttention.some((t) => t.topicId === 'physics.forces'));
    assert.ok(dash.flashcards !== null && dash.flashcards.due > 0);
    assert.ok(dash.recommendedNext.length > 0);
    assert.ok(dash.activity.activeDays >= 10);
    assert.ok(dash.progressOverTime.length >= 2);
    assert.equal(dash.practiceAccuracy.byActivity.find((a) => a.activity === 'exam')!.accuracy, 0);

    const plan = await engine.practicePlan('default', { count: 5, seed: 'p1', goals: [{ topicId: 'bio12.dna-replication', by: '2026-12-20' }] });
    assert.ok(plan.items.length === 5);
    assert.ok(plan.items.some((i) => i.topicId === 'physics.forces' && i.purpose === 'mistake-correction'));
    assert.ok(plan.items.some((i) => i.purpose === 'goal'));
    assert.deepEqual(plan, await engine.practicePlan('default', { count: 5, seed: 'p1', goals: [{ topicId: 'bio12.dna-replication', by: '2026-12-20' }] }));
    assert.equal(utcDay(clock.now()), Math.floor(Date.parse(NOW) / 86_400_000));
  });

  test('delete everything removes learning records AND saved decks (batch 3 safety correction, S6-G01)', async () => {
    // Batch 1 asserted that decks survived "delete everything"; Agent 6 (S6-G01) showed that this
    // left note text and review history behind. Decks are saved study materials and are now
    // included in delete-all (and listed in the memory review).
    const store = createMemoryStore();
    const engine = createStudyEngine({ store, clock: fixedClock(NOW) });
    await engine.memory.enable();
    await engine.memory.record('default', { topicId: 'bio12.enzymes', subject: 'biology', activity: 'flashcard', outcome: 'correct' });
    await engine.addCardsFromNotes('default', biologyNotes());
    assert.equal((await engine.memory.review('default')).otherRecords.savedDeck, true);
    await store.put('study', 'other-agent.record', new Uint8Array([1]));
    await engine.memory.deleteAll();
    assert.deepEqual(await store.keys('learning-memory'), []);
    assert.deepEqual(await store.keys('study'), ['other-agent.record'], 'only keys Agent 4 owns are deleted');
    assert.equal(await engine.memory.isEnabled(), false);
  });
});
