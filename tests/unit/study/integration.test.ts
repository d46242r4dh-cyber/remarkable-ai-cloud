// Integration adapters (batch 2 H): contract-only adapters for Agents 1, 2 and 3, exercised with
// mocks. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerRequest, SolverResult, SubjectSolver } from '../../../src/contracts/index.ts';
import {
  checkerFromEvaluator, createStudyEngine, deleteAllLearningData, fixedClock, isSectionRole, mistakeKindFrom, notesFromRecognition,
  saveUserCourses, scopeForIdentity, selectSolver, solveSafely, tutoringModeFor, validateSolverResult, withExplicitRoles, defineCourse,
} from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { answerRequest, biologyNotes } from '../../fixtures/study/notes.ts';

const signal = () => new AbortController().signal;
const NOW = '2026-12-14T10:00:00Z';
const result = (over: Partial<SolverResult> = {}): SolverResult => ({ verified: true, warnings: [], sections: [{ heading: 'Final answer', text: 'x = 4', source: 'engine' }], ...over });
const solver = (subject: SubjectSolver['subject'], score: number | (() => number), res: unknown = result()): SubjectSolver => ({
  subject,
  canHandle: () => (typeof score === 'function' ? score() : score),
  solve: async (_r: AnswerRequest, s: AbortSignal) => { s.throwIfAborted(); return res as SolverResult; },
});

describe('Agent 1 adapters', () => {
  test('stable identity → scope: deterministic, opaque, validated', () => {
    const a = scopeForIdentity('doc_0123456789abcdef');
    assert.equal(a, scopeForIdentity('doc_0123456789abcdef'));
    assert.notEqual(a, scopeForIdentity('doc_0123456789abcdeg'));
    assert.ok(!a.includes('0123456789abcdef'), 'identity is fingerprinted, not embedded');
    for (const bad of ['short', '', 'has space in it 12345', 'a/b/c/d/e/f/g/h/i/j', 42, null]) assert.throws(() => scopeForIdentity(bad), /notebookIdentity/);
  });

  test('deleteAllLearningData removes memory, profiles, sessions, decks and user curricula; leaves foreign keys', async () => {
    const store = createMemoryStore();
    const engine = createStudyEngine({ store, clock: fixedClock(NOW) });
    await engine.memory.enable();
    const scope = scopeForIdentity('doc_0123456789abcdef');
    await engine.memory.record(scope, { topicId: 'math.quadratics', subject: 'mathematics', activity: 'practice', outcome: 'incorrect' });
    await engine.startSession(answerRequest('Solve 2x + 3 = 11'), { scope, solver: result() });
    await engine.addCardsFromNotes(scope, biologyNotes());
    await saveUserCourses(store, [defineCourse({ id: 'my-bio', title: 'My biology', subject: 'biology', units: [{ id: 'my-bio.u1', title: 'Cells', topics: [{ id: 'mb.cells', title: 'Cells', objectives: ['Describe a cell'], prerequisites: [], keywords: ['cell'] }] }] } as never)]);
    await store.put('study', 'agent-x.unrelated', new Uint8Array([1]));
    assert.ok((await store.keys('learning-memory')).length >= 2);
    const r = await deleteAllLearningData(store);
    assert.equal(r.remaining, 0);
    assert.ok(r.learningMemoryKeys >= 2 && r.studyKeys === 2);
    assert.deepEqual(await store.keys('learning-memory'), []);
    assert.deepEqual(await store.keys('study'), ['agent-x.unrelated']);
    assert.equal(await engine.memory.isEnabled(), false, 'settings removed too: memory is disabled again');
  });

  test('deletion honours cancellation', async () => {
    const c = new AbortController(); c.abort();
    await assert.rejects(deleteAllLearningData(createMemoryStore(), c.signal));
  });
});

describe('Agent 2 adapters', () => {
  test('selectSolver: highest score, subject tie-break, misbehaving solvers ignored', () => {
    const req = answerRequest('Solve 2x + 3 = 11');
    const m = solver('mathematics', 0.8), p = solver('physics', 0.8), low = solver('biology', 0.3);
    assert.equal(selectSolver([p, m, low], req).solver, m, 'tie → subject match');
    assert.equal(selectSolver([low], req).solver, null, 'below threshold');
    const bad = selectSolver([solver('mathematics', () => { throw new Error('x'); }), solver('mathematics', 7), solver('mathematics', Number.NaN), m], req);
    assert.equal(bad.solver, m);
    assert.equal(bad.warnings.length, 3);
    assert.throws(() => selectSolver(Array.from({ length: 17 }, () => m), req), /solvers/);
    assert.throws(() => selectSolver([m], req, 2), /minScore/);
  });

  test('mode mapping: contract modes pass through, step-by-step accepted, unknown → adaptive', () => {
    assert.equal(tutoringModeFor('hint'), 'hint');
    assert.equal(tutoringModeFor('step-by-step'), 'step-by-step');
    assert.equal(tutoringModeFor('reveal-everything'), 'adaptive');
  });

  test('recognition results are validated by the shared strict validator', () => {
    const good = biologyNotes();
    const { notes, rejected } = notesFromRecognition([...good, { snapshot: 's', pageIndex: -1, blocks: [] }, { ...good[0]!, extra: 1 }, null]);
    assert.equal(notes.length, good.length);
    assert.equal(rejected, 3);
  });
});

describe('Agent 3 adapters', () => {
  test('validateSolverResult rejects malformed results and keeps roles for fail-closed handling', () => {
    assert.equal(validateSolverResult(null).result, null);
    assert.equal(validateSolverResult({ verified: 'yes', warnings: [], sections: [] }).result, null);
    assert.equal(validateSolverResult(result({ sections: [{ heading: 'A', text: 'b', source: 'web' as never }] })).result, null);
    assert.equal(validateSolverResult({ ...result(), sections: Array.from({ length: 51 }, () => ({ heading: 'S', text: 't', source: 'engine' })) }).result, null);
    const ok = validateSolverResult({ ...result(), sections: [{ heading: 'Note', text: 'x = 4', source: 'engine', role: 'surprise', plots: [] }] });
    assert.ok(ok.result !== null);
    const roles = withExplicitRoles(ok.result!);
    assert.equal(roles.sections[0]!.role, 'final-answer', 'unknown role fails closed');
    assert.ok(!('plots' in ok.result!.sections[0]!));
  });

  test('withExplicitRoles reports heuristic sections', () => {
    const r = withExplicitRoles(result({ sections: [{ heading: 'Step 1', text: '2x = 8', source: 'engine' }, { heading: 'x', text: 'y', source: 'engine', role: 'hint' } as never] }));
    assert.deepEqual(r.sections.map((s) => s.role), ['step', 'hint']);
    assert.deepEqual(r.heuristic, [0]);
    assert.equal(isSectionRole('check'), true);
    assert.equal(isSectionRole('answer'), false);
  });

  test('solveSafely: failures → null with warning; cancellation propagates; unverified flagged', async () => {
    const req = answerRequest('Solve 2x + 3 = 11');
    const failing: SubjectSolver = { subject: 'mathematics', canHandle: () => 1, solve: async () => { throw new Error('boom'); } };
    const f = await solveSafely(failing, req, signal());
    assert.equal(f.result, null);
    assert.match(f.warnings[0]!, /failed/);
    const junk = await solveSafely(solver('mathematics', 1, { verified: true }), req, signal());
    assert.equal(junk.result, null);
    assert.match(junk.warnings[0]!, /rejected/);
    const unv = await solveSafely(solver('mathematics', 1, result({ verified: false })), req, signal());
    assert.ok(unv.result !== null && unv.warnings.length === 1);
    const c = new AbortController(); c.abort();
    await assert.rejects(solveSafely(solver('mathematics', 1), req, c.signal));
  });

  test('checkerFromEvaluator: tolerance, units, and every failure path is "unknown"', async () => {
    const evalMock = async (e: string) => ({ '2√3': 2 * Math.sqrt(3), '7/2': 3.5, 'nan': Number.NaN } as Record<string, number>)[e] ?? null;
    const ck = checkerFromEvaluator(evalMock);
    assert.equal(await ck.check(3.4641, '2√3', undefined, signal()), 'correct');
    assert.equal(await ck.check(3.5, '7/2 m', 'm', signal()), 'correct');
    assert.equal(await ck.check(3, '7/2', undefined, signal()), 'incorrect');
    assert.equal(await ck.check(3.5, '7/2', 'm', signal()), 'unknown', 'missing unit');
    assert.equal(await ck.check(1, 'nan', undefined, signal()), 'unknown');
    assert.equal(await ck.check(1, '???', undefined, signal()), 'unknown');
    assert.equal(await ck.check(1, 'x'.repeat(201), undefined, signal()), 'unknown');
    assert.equal(await checkerFromEvaluator(async () => { throw new Error('x'); }).check(1, '1', undefined, signal()), 'unknown');
    const c = new AbortController(); c.abort();
    assert.equal(await ck.check(3.5, '7/2', undefined, c.signal), 'unknown');
    assert.throws(() => checkerFromEvaluator(evalMock, 0.5), /relTolerance/);
  });

  test('mistake codes map to categories; unknown or hostile codes → unknown', () => {
    assert.equal(mistakeKindFrom('sign-error'), 'calculation');
    assert.equal(mistakeKindFrom('wrong-formula'), 'conceptual');
    assert.equal(mistakeKindFrom('__proto__'), 'unknown');
    assert.equal(mistakeKindFrom(5), 'unknown');
  });
});

describe('LLM provider locality', () => {
  test('a non-local provider is never sent question text for hints', async () => {
    const calls: unknown[] = [];
    const cloud = { name: 'remote', local: false, complete: async (m: unknown) => { calls.push(m); return 'Hint: think.'; } };
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW), llm: cloud });
    // Exam state exactly false, so the locality guard (not the exam guard) is what keeps the text local.
    const r = await engine.tutor(answerRequest('Solve 2x + 3 = 11, a linear equation'), { signal: signal(), examRestricted: false });
    assert.equal(calls.length, 0);
    assert.ok(r.response.warnings.some((w) => /not local/.test(w)));
  });
});
