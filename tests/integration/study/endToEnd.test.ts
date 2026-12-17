// Synthetic end-to-end flows across the agent boundaries (batch 2 H). Agents 1, 2 and 3 are
// represented ONLY by contract-shaped mocks: an in-memory PrivateStore (Agent 1), recognition
// results and an AnswerRequest (Agent 2), and SubjectSolvers plus an evaluator (Agent 3).
// No network, no filesystem, no real notebooks.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerRequest, SolverResult, SubjectSolver } from '../../../src/contracts/index.ts';
import {
  answerFingerprints, checkerFromEvaluator, createStudyEngine, deleteAllLearningData, fixedClock,
  mistakeKindFrom, notesFromRecognition, revealsAnswer, scopeForIdentity, selectSolver, solveSafely, toAnswerDocument, tutoringModeFor,
} from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { answerRequest, mathLectureNotes } from '../../fixtures/study/notes.ts';

const signal = () => new AbortController().signal;
const NOW = '2026-12-14T10:00:00Z';

const mathSolver: SubjectSolver = {
  subject: 'mathematics',
  canHandle: (r: AnswerRequest) => (r.question.some((b) => /=/.test(b.content)) ? 0.9 : 0.1),
  async solve(_r, s): Promise<SolverResult> {
    s.throwIfAborted();
    return {
      verified: true, warnings: [],
      sections: [
        { heading: 'Step 1', text: '2x = 8', source: 'engine' },
        { heading: 'Step 2', text: 'x = 8 / 2', source: 'engine' },
        { heading: 'Final answer', text: 'x = 4', source: 'engine' },
      ],
    };
  },
};
const physicsSolver: SubjectSolver = { subject: 'physics', canHandle: () => 0.2, solve: async () => { throw new Error('not used'); } };

describe('end to end: notes → study material (Agent 2 recognition → Agent 4)', () => {
  test('validated recognition feeds cards, a guide and curriculum coverage; bad results are dropped', async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW) });
    const scope = scopeForIdentity('synthetic_notebook_0001');
    const { notes, rejected } = notesFromRecognition([...mathLectureNotes(), { snapshot: 'x', pageIndex: 0, blocks: 'nope' }]);
    assert.equal(rejected, 1);
    const added = await engine.addCardsFromNotes(scope, notes);
    assert.ok(added.added > 0);
    const guide = await engine.guide(notes, 'quick-revision');
    assert.ok(guide.sections.length > 0);
    const cov = await engine.curriculumCoverage(scope, { notes });
    assert.ok(cov.topics.some((t) => t.noteRefs > 0));
  });
});

describe('end to end: ANSWER request → guided session (Agent 2 → Agent 3 → Agent 4)', () => {
  test('solver chosen by canHandle; hint-mode session never leaks, even on a solution request', async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW) });
    await engine.memory.enable();
    const scope = scopeForIdentity('synthetic_notebook_0002');
    const req = answerRequest('Solve 2x + 3 = 11, a linear equation', { mode: 'hint' });
    const choice = selectSolver([physicsSolver, mathSolver], req);
    assert.equal(choice.solver, mathSolver);
    const { result } = await solveSafely(choice.solver!, req, signal());
    assert.ok(result !== null);
    const fps = answerFingerprints(result!.sections);

    let turn = await engine.startSession(req, { mode: tutoringModeFor(req.mode), scope, solver: result });
    assert.equal(turn.persisted, true);
    const seen: string[] = [...turn.sections.map((s) => s.text)];
    const events = [{ type: 'hint' }, { type: 'attempt', outcome: 'incorrect', mistake: mistakeKindFrom('sign-error') }, { type: 'solution-request' }, { type: 'hint' }] as const;
    for (const ev of events) {
      turn = await engine.sessionTurn(turn.session.id, ev, { scope, solver: result, expectedTurns: turn.session.turns });
      seen.push(...turn.sections.map((s) => s.text));
    }
    assert.equal(revealsAnswer(seen.join('\n'), fps), false, 'hint mode: nothing in the session reveals x = 4');
    assert.ok((await engine.memory.events(scope)).some((e) => e.mistake === 'calculation'));

    // Composition (Agent 2): a one-shot tutor answer becomes a contract AnswerDocument.
    const one = await engine.tutor(req, { solver: result, scope });
    const doc = toAnswerDocument(req, one.response);
    assert.equal(doc.verified, true);
    assert.equal(revealsAnswer(doc.sections.map((x) => x.text).join('\n'), fps), false);
    assert.ok(doc.sections.every((x) => ['engine', 'course-material', 'general-knowledge'].includes(x.source)));
  });

  test('tutor mode withholds the answer until the learner explicitly asks (documented policy)', async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW) });
    const req = answerRequest('Solve 2x + 3 = 11', { mode: 'tutor' });
    const { result } = await solveSafely(mathSolver, req, signal());
    const fps = answerFingerprints(result!.sections);
    // No exam, stated as Agent 2's lock reader would (an omitted exam state withholds the solution, S9-X1).
    let turn = await engine.startSession(req, { mode: 'tutor', solver: result, examRestricted: false });
    assert.equal(turn.persisted, false, 'memory disabled: temporary session');
    turn = await engine.sessionTurn(turn.session.id, { type: 'hint' }, { solver: result, examRestricted: false });
    turn = await engine.sessionTurn(turn.session.id, { type: 'attempt', outcome: 'incorrect' }, { solver: result, examRestricted: false });
    assert.equal(revealsAnswer(turn.sections.map((x) => x.text).join('\n'), fps), false);
    turn = await engine.sessionTurn(turn.session.id, { type: 'solution-request' }, { solver: result, examRestricted: false });
    assert.equal(revealsAnswer(turn.sections.map((x) => x.text).join('\n'), fps), true);
  });
});

describe('end to end: exam with Agent 3 calculation checking, then full deletion (Agent 1)', () => {
  test('evaluator-backed checker grades symbolic answers; deletion clears every Agent 4 record', async () => {
    const store = createMemoryStore();
    const engine = createStudyEngine({ store, clock: fixedClock(NOW), checker: checkerFromEvaluator(async (e) => (e === '16/4' ? 4 : null)) });
    const exam = engine.exam({ title: 'Synthetic quiz', seed: 'e2e', count: 4, topics: ['math.linear-equations'] });
    assert.ok(!JSON.stringify(exam.paper).includes('"correctIndex"'), 'student paper carries no key');
    const responses: Record<string, string> = {};
    for (const q of exam.paper.questions) responses[q.id] = '16/4';
    const graded = await engine.grade(exam, responses, signal());
    assert.equal(graded.results.length, exam.paper.questions.length);
    const numeric = exam.paper.questions.filter((q) => q.type === 'calculation');
    assert.ok(graded.results.filter((r) => numeric.some((q) => q.id === r.questionId)).every((r) => r.status !== 'correct' || r.certain));

    await engine.memory.enable();
    const scope = scopeForIdentity('synthetic_notebook_0003');
    await engine.memory.record(scope, { topicId: 'math.linear-equations', subject: 'mathematics', activity: 'exam', outcome: 'correct' });
    await engine.addCardsFromNotes(scope, mathLectureNotes());
    const report = await deleteAllLearningData(store);
    assert.equal(report.remaining, 0);
    assert.deepEqual(await engine.decks(), []);
    assert.equal(await engine.memory.isEnabled(), false);
  });
});
