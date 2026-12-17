// Contract integration preparation (batch 3 part J): synthetic conformance tests for the
// isolated adapters. The proposed contracts do not exist yet; a tiny in-test reference model
// stands in for Agent 1's K-1 VersionedStore.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { ProposedReadResult, ProposedVersionedStore } from '../../../src/study/index.ts';
import {
  buildExam, casUpdate, CONTEXT_MINIMUM_TOKENS, CONTRACT_COMPATIBILITY, courseScope, createQuestionBank, createStudyEngine, decideAuthorization, estimateTokens,
  decodeStoreKey, encodeStoreKey, fitContextBudget, PROPOSED_KEY_PATTERN, fixedClock, fromProposedRole, planResponse, provenanceOf, revisionedFromVersioned, scopedStudyService, scopeFromLearningScope,
  splitPracticeExam, SYNTHETIC_QUESTIONS, toProposedAuthorization, toProposedRole, toSessionRef,
} from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { answerRequest } from '../../fixtures/study/notes.ts';

/** Minimal K-1 reference model: revisions per key, CAS, tombstones. */
function versionedModel(maxValueBytes = 65_536): ProposedVersionedStore & { corrupt(ns: string, key: string): void } {
  const data = new Map<string, ProposedReadResult>();
  return {
    limits: { maxValueBytes, keyPattern: '^[A-Za-z0-9_.-]{1,128}$', retainedRevisions: 4 },
    async read(ns, key) { return data.get(`${ns}/${key}`) ?? { status: 'absent' }; },
    async compareAndSet(ns, key, expected, value) {
      const cur = data.get(`${ns}/${key}`) ?? { status: 'absent' as const };
      const rev = cur.status === 'absent' ? 0 : cur.revision;
      if (rev !== expected) return false;
      data.set(`${ns}/${key}`, value === null ? { status: 'deleted', revision: rev + 1 } : { status: 'ok', revision: rev + 1, value });
      return true;
    },
    async keys(ns) { return [...data.entries()].filter(([k, v]) => k.startsWith(`${ns}/`) && v.status !== 'deleted').map(([k]) => k.slice(ns.length + 1)); },
    corrupt(ns, key) { const cur = data.get(`${ns}/${key}`); if (cur !== undefined && cur.status !== 'absent') data.set(`${ns}/${key}`, { status: 'corrupt', revision: cur.revision }); },
  };
}
const enc = new TextEncoder(), dec = new TextDecoder();

describe('compatibility matrix', () => {
  test('lists every Batch 3 J item with an honest status', () => {
    const items = CONTRACT_COMPATIBILITY.map((c) => c.item).join('\n');
    for (const k of ['Compare-and-set', 'Stable notebook identity', 'Scoped StudyService', 'Tutoring session', 'Solution authorization', 'Section roles', 'Protected exam keys', 'provenance', 'Calculation checker', 'Context budget']) assert.match(items, new RegExp(k, 'i'));
    assert.ok(CONTRACT_COMPATIBILITY.every((c) => ['existing', 'proposed', 'temporary-adapter', 'unimplemented'].includes(c.status)));
    assert.ok(CONTRACT_COMPATIBILITY.some((c) => c.status === 'unimplemented'), 'gaps are not hidden');
  });
});

describe('K-1 storage adapter', () => {
  test('read-modify-write through compare-and-set; stale writers lose; corruption is reported', async () => {
    const vs = versionedModel();
    const rs = revisionedFromVersioned(vs);
    assert.equal(await rs.getWithRevision('study', 'deck.default'), null);
    assert.equal(await rs.putIfRevision('study', 'deck.default', enc.encode('a'), null), true);
    const first = (await rs.getWithRevision('study', 'deck.default'))!;
    assert.equal(await rs.putIfRevision('study', 'deck.default', enc.encode('b'), first.revision), true);
    assert.equal(await rs.putIfRevision('study', 'deck.default', enc.encode('stale'), first.revision), false, 'stale revision must not overwrite');
    assert.equal(await rs.putIfRevision('study', 'deck.default', enc.encode('c'), null), false, 'create-only must not overwrite');
    assert.equal(await casUpdate(rs, 'study', 'deck.default', (cur) => enc.encode(`${dec.decode(cur!)}+`)), 'written');
    assert.equal(dec.decode((await rs.getWithRevision('study', 'deck.default'))!.value), 'b+');
    // Deletion is a tombstone; a stale writer cannot resurrect it.
    const before = (await rs.getWithRevision('study', 'deck.default'))!;
    assert.equal(await rs.putIfRevision('study', 'deck.default', null, before.revision), true);
    assert.equal(await rs.putIfRevision('study', 'deck.default', enc.encode('resurrect'), before.revision), false);
    assert.equal(await rs.getWithRevision('study', 'deck.default'), null);
    vs.corrupt('study', encodeStoreKey('deck.default')); // stored under the encoded key (S6-C05d)
    await assert.rejects(rs.getWithRevision('study', 'deck.default'), (e: Error & { code?: string }) => e.code === 'STORAGE_CORRUPT');
    await assert.rejects(rs.getWithRevision('study', 'bad/key'), /store key/);
    await assert.rejects(rs.putIfRevision('study', 'big', new Uint8Array(70_000), null), (e: Error & { code?: string }) => e.code === 'LIMIT_EXCEEDED');
  });

  test('every key Agent 4 writes fits the proposed key pattern', async () => {
    const store = createMemoryStore();
    const eng = createStudyEngine({ store, clock: fixedClock('2026-05-01T09:00:00Z') });
    await eng.memory.enable();
    await eng.memory.record('default', { topicId: 'math.arithmetic', subject: 'mathematics', activity: 'practice', outcome: 'incorrect', mistake: 'conceptual' });
    await eng.startSession(answerRequest('Solve 2x + 3 = 11'), { scope: courseScope('syn-math-secondary') });
    for (const ns of ['study', 'learning-memory'] as const) for (const k of await store.keys(ns)) {
      assert.match(k, /^[A-Za-z0-9_.-]{1,128}$/, k); // today's PrivateStore layout
      assert.match(encodeStoreKey(k), PROPOSED_KEY_PATTERN, k); // and its ST-10 form after migration
      assert.equal(decodeStoreKey(encodeStoreKey(k)), k);
    }
  });
});

describe('identity, scope and the scoped service', () => {
  test('learning scopes map deterministically and never expose the identity', () => {
    assert.equal(scopeFromLearningScope({ kind: 'default' }), 'default');
    assert.equal(scopeFromLearningScope({ kind: 'course', id: 'syn-math-secondary' }), courseScope('syn-math-secondary'));
    const nb = scopeFromLearningScope({ kind: 'notebook', key: 'nbk_0123456789abcdef0123456789abcdef' });
    assert.doesNotMatch(nb, /0123456789abcdef/);
    assert.throws(() => scopeFromLearningScope({ kind: 'nope' } as never), /scope/);
  });

  test('scoped service records into its own scope and rejects unknown topics', async () => {
    const store = createMemoryStore();
    const eng = createStudyEngine({ store, clock: fixedClock('2026-05-01T09:00:00Z') });
    await eng.memory.enable();
    const svc = scopedStudyService(eng, 'nb-scoped');
    await svc.record({ topic: 'Arithmetic and order of operations', subject: 'mathematics', outcome: 'mistake', at: '2026-05-01T08:00:00Z' });
    assert.equal((await eng.memory.events('nb-scoped')).length, 1);
    assert.equal((await eng.memory.events('default')).length, 0);
    await assert.rejects(svc.record({ topic: 'Not a topic', subject: 'mathematics', outcome: 'mistake', at: '2026-05-01T08:00:00Z' }), /unknown topic/);
  });
});

describe('session, authorization, roles, keys, provenance', () => {
  test('session handoff carries only id, state and step', async () => {
    const clock = fixedClock('2026-05-01T09:00:00Z');
    const eng = createStudyEngine({ store: createMemoryStore(), clock });
    const turn = await eng.startSession(answerRequest('Solve 2x + 3 = 11'));
    const ref = toSessionRef(turn.session, clock.now().getTime());
    assert.deepEqual(Object.keys(ref).sort(), ['sessionId', 'state', 'step', 'totalSteps']);
    assert.equal(ref.state, 'awaiting-attempt');
    clock.advanceDays(30);
    assert.equal(toSessionRef(turn.session, clock.now().getTime()).state, 'expired');
  });

  test('authorization maps onto the proposed shape; exam restriction stays hint-only', () => {
    const exam = toProposedAuthorization(decideAuthorization({ plan: planResponse({ mode: 'tutor', solutionRequested: true } as never), examRestricted: true, solutionRequested: true }));
    assert.deepEqual(exam, { level: 'hint-only', reason: 'exam-lock', grantedBy: 'policy' });
    const full = toProposedAuthorization(decideAuthorization({ plan: planResponse({ mode: 'full-explanation', solutionRequested: true } as never), examRestricted: false, solutionRequested: true }));
    assert.equal(full.level, 'full');
  });

  test('roles round-trip and unknown roles fail closed', () => {
    assert.equal(toProposedRole('final-answer'), 'answer');
    for (const r of ['hint', 'step', 'check', 'explanation'] as const) assert.equal(fromProposedRole(toProposedRole(r)), r);
    assert.equal(fromProposedRole('finding'), 'final-answer');
    assert.equal(fromProposedRole(undefined), 'final-answer');
    assert.equal(fromProposedRole('totally-new'), 'final-answer');
    assert.equal(fromProposedRole('note'), 'hint');
  });

  test('practice exams split into a paper without answers and a separate key', () => {
    const built = buildExam(createQuestionBank(SYNTHETIC_QUESTIONS), { count: 6, seed: 'split' });
    const { paper, key } = splitPracticeExam(built);
    assert.equal(paper.examId, key.examId);
    assert.doesNotMatch(JSON.stringify(paper), /answer|explanation|correctIndex|accepted|modelAnswer/i);
    assert.equal(key.answers.length, paper.questions.length);
  });

  test('provenance: provider output is always ai-generated; calculated requires verification', () => {
    assert.equal(provenanceOf('provider', { verified: true }), 'ai-generated');
    assert.equal(provenanceOf('solver'), 'ai-generated');
    assert.equal(provenanceOf('solver', { verified: true }), 'calculated');
    assert.equal(provenanceOf('notes'), 'student-supplied');
  });
});

describe('K-13 context budget', () => {
  test('required context is never dropped: refuse instead; optional context is dropped and recorded', () => {
    const q = 'Solve 2x + 3 = 11 and explain each step.';
    const ok = fitContextBudget({ required: [q], optional: ['a'.repeat(3000), 'short note'] }, CONTEXT_MINIMUM_TOKENS);
    assert.equal(ok.ok, true);
    if (ok.ok) { assert.equal(ok.included[0], q); assert.equal(ok.dropped, 1); assert.match(ok.note!, /left out/); }
    const big = fitContextBudget({ required: ['x'.repeat(5000)] }, CONTEXT_MINIMUM_TOKENS);
    assert.deepEqual(big.ok, false);
    assert.throws(() => fitContextBudget({ required: [q] }, 512), /contextTokens/);
    assert.ok(estimateTokens('∫∫∫ ∑ = 1/2 + √3') > estimateTokens('plain words here'), 'symbol-heavy text is estimated conservatively');
  });
});

describe('I5 roles and P6 authorization (batch 4)', async () => {
  const { I5_ROLES, toP6Authorization, fromP6Authorization, decideAuthorization: decide, planResponse: plan, protectSolution, releaseSections } = await import('../../../src/study/index.ts');
  test('every I5 role maps; answer is answer-bearing; clarification/unsupported get no exemption (D-24)', () => {
    const map = Object.fromEntries(I5_ROLES.map((r) => [r, fromProposedRole(r)]));
    assert.deepEqual(map, { answer: 'final-answer', step: 'step', explanation: 'explanation', hint: 'hint', concept: 'hint', check: 'check', clarification: 'hint', unsupported: 'hint', 'mistake-type': 'check', note: 'hint', meta: 'hint' });
    const sol = protectSolution([{ heading: 'Answer', text: 'x = 4', source: 'engine' }], 'Solve 2x + 3 = 11');
    const auth = { level: 'hint-only', reason: 'mode', grantedBy: 'policy', mode: 'hint' } as const;
    for (const role of ['clarification', 'unsupported', 'concept', 'meta', 'mistake-type']) {
      const out = releaseSections([{ section: { heading: 'H', text: 'In other words, x = 4.', source: 'engine', role: fromProposedRole(role) } as never, origin: 'provider' }], auth as never, sol);
      assert.equal(out.sections.length, 0, `${role} leaked`);
    }
  });
  test('toP6Authorization: hints-first → step; explicit full → owner-request; exam lock never full', () => {
    const p6 = (mode: string, extra: Record<string, unknown> = {}) => toP6Authorization(decide({ plan: plan({ mode, solutionRequested: extra.solutionRequested } as never), ...extra } as never));
    assert.equal(p6('hint').level, 'hint-only');
    const full = p6('full-explanation', { solutionRequested: true, examRestricted: false });
    assert.equal(full.level, 'full');
    const exam = p6('tutor', { solutionRequested: true, examRestricted: true });
    assert.deepEqual([exam.level, exam.reason, exam.grantedBy], ['hint-only', 'exam-lock', 'policy']);
    for (const a of [full, exam]) assert.ok(['policy', 'owner-request'].includes(a.grantedBy));
  });
  test('fromP6Authorization is a fail-closed cap', () => {
    for (const bad of [null, 'full', {}, { level: 'full' }, { level: 'full', reason: 'exam-lock', grantedBy: 'owner-request' }, { level: 'full', reason: 'explicit-request', grantedBy: 'policy' },
      { level: 'full', reason: 'mode', grantedBy: 'owner-request' }, { level: 'full', reason: 'mode', grantedBy: 'admin' }, { level: 'step', reason: 'exam-lock', grantedBy: 'policy' }]) {
      assert.equal(fromP6Authorization(bad).level, 'hint-only', JSON.stringify(bad));
    }
    assert.equal(fromP6Authorization({ level: 'step', reason: 'attempts', grantedBy: 'policy' }).level, 'hints-first');
    assert.equal(fromP6Authorization({ level: 'full', reason: 'explicit-request', grantedBy: 'owner-request' }).level, 'full');
  });
});
