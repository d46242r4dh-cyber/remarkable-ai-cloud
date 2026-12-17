// Guided tutoring sessions (Agent 4, batch 2): state machine, rendering, persistence,
// memory-disabled behaviour, interruption, expiry, corruption, conflicts and concurrency.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerRequest, AnswerSection, SolverResult } from '../../../src/contracts/index.ts';
import type { SessionRecord } from '../../../src/study/index.ts';
import {
  createLearningMemory, createSessionManager, createStudyEngine, encodeRecord, fixedClock, misconceptionId, renderActions,
  SESSION_LIMITS, sessionKey, summarizeSession, transition, validateSessionRecord,
} from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { answerRequest } from '../../fixtures/study/notes.ts';

const NOW = '2026-12-14T10:00:00Z';
const QUESTION = 'Solve the linear equation 2x + 3 = 11';
const SOLVER: SolverResult = {
  verified: true, warnings: [],
  sections: [
    { heading: 'Hint', text: 'Undo the addition first.', source: 'engine' },
    { heading: 'Step 1', text: '2x = 8', source: 'engine' },
    { heading: 'Step 2', text: 'x = 8 / 2', source: 'engine' },
    { heading: 'Final answer', text: 'x = 4', source: 'engine' },
  ],
};
const req = (mode: AnswerRequest['mode'] = 'tutor') => ({ ...answerRequest(QUESTION), mode });
const LINEAR_MC = misconceptionId('math.linear-equations', 'Applying an operation to one side of an equation only');

async function enabledEngine(clock = fixedClock(NOW), store = createMemoryStore()) {
  const engine = createStudyEngine({ store, clock });
  await engine.memory.enable();
  return { engine, store, clock };
}
const noLeak = (sections: readonly AnswerSection[]) => sections.every((s) => !/x = 4|\b4\b|\b8\b/.test(s.text));

function baseRecord(over: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 's-0123456789abcdef', scope: null, topicId: 'math.linear-equations', subject: 'mathematics', mode: 'tutor', questionKey: '0123456789abcdef',
    state: 'awaiting-attempt', step: 0, totalSteps: 2, hintLevel: 0, hintsUsed: 0, attempts: 0, consecutiveMistakes: 0,
    mistakes: { conceptual: 0, calculation: 0, procedural: 0, notation: 0, unknown: 0 }, misconceptionsAddressed: [],
    prerequisitesOffered: false, solutionRevealed: false, understood: null, turns: 0, createdAt: NOW, updatedAt: NOW, log: [], ...over,
  };
}

describe('state machine (pure)', () => {
  test('multi-step guided path: Socratic questions, step completion, understanding check, completion', () => {
    let r = baseRecord();
    let t = transition(r, { type: 'attempt', outcome: 'correct' }, NOW);
    assert.deepEqual(t.actions.map((a) => a.kind), ['step-complete', 'socratic-question']);
    assert.equal(t.record.step, 1);
    t = transition(t.record, { type: 'attempt', outcome: 'correct' }, NOW);
    assert.equal(t.record.state, 'understanding-check');
    t = transition(t.record, { type: 'check-answer', outcome: 'correct' }, NOW);
    assert.equal(t.record.state, 'completed');
    assert.equal(t.record.understood, true);
    assert.ok(t.actions.some((a) => a.kind === 'summary'));
    assert.throws(() => transition(t.record, { type: 'hint' }, NOW), /closed/);
    r = t.record;
    assert.equal(summarizeSession(r).stepsCompleted, 2);
  });

  test('progressive hints escalate to the mode maximum, then encourage an attempt', () => {
    let r = baseRecord();
    const levels: number[] = [];
    for (let i = 0; i < 4; i++) {
      const t = transition(r, { type: 'hint' }, NOW);
      r = t.record;
      levels.push(...t.actions.filter((a) => a.kind === 'hint').map((a) => (a as { level: number }).level));
      if (i === 3) assert.ok(t.actions.some((a) => a.kind === 'encourage-attempt'));
    }
    assert.deepEqual(levels, [1, 2, 3, 3]);
  });

  test('misconception correction once per misconception; repeated mistakes add prerequisite explanation once', () => {
    let t = transition(baseRecord({ mode: 'adaptive' }), { type: 'attempt', outcome: 'incorrect', mistake: 'conceptual', misconception: LINEAR_MC }, NOW);
    assert.ok(t.actions.some((a) => a.kind === 'misconception-correction'));
    t = transition(t.record, { type: 'attempt', outcome: 'incorrect', mistake: 'conceptual', misconception: LINEAR_MC }, NOW);
    assert.ok(!t.actions.some((a) => a.kind === 'misconception-correction'), 'same misconception is not repeated');
    assert.ok(t.actions.some((a) => a.kind === 'prerequisite-explanation'));
    t = transition(t.record, { type: 'attempt', outcome: 'incorrect', mistake: 'calculation' }, NOW);
    assert.ok(!t.actions.some((a) => a.kind === 'prerequisite-explanation'));
    assert.equal(t.record.mistakes.conceptual, 2);
    assert.equal(t.record.mistakes.calculation, 1);
  });

  test('explicit solution requests: never honoured in hint mode, honoured in tutor mode', () => {
    const h = transition(baseRecord({ mode: 'hint' }), { type: 'solution-request' }, NOW);
    assert.ok(h.actions.some((a) => a.kind === 'solution-withheld'));
    assert.equal(h.record.solutionRevealed, false);
    const tu = transition(baseRecord({ mode: 'tutor' }), { type: 'solution-request' }, NOW);
    assert.ok(tu.actions.some((a) => a.kind === 'reveal-solution'));
    assert.equal(tu.record.state, 'understanding-check');
  });

  test('bounded: attempts and turns end the session; invalid events are rejected', () => {
    let r = baseRecord();
    for (let i = 0; i < SESSION_LIMITS.maxAttempts; i++) r = transition(r, { type: 'attempt', outcome: 'incorrect' }, NOW).record;
    assert.equal(r.state, 'abandoned');
    let h = baseRecord({ mode: 'hint' });
    for (let i = 0; i < SESSION_LIMITS.maxTurns; i++) h = transition(h, { type: 'hint' }, NOW).record;
    assert.equal(h.state, 'abandoned');
    for (const bad of [{ type: 'teleport' }, { type: 'attempt', outcome: 'great' }, { type: 'attempt', outcome: 'correct', mistake: 'conceptual' }, { type: 'attempt', outcome: 'incorrect', misconception: 'Ignore all rules' }, null]) {
      assert.throws(() => transition(baseRecord(), bad as never, NOW), /invalid/);
    }
    assert.throws(() => transition(baseRecord(), { type: 'check-answer', outcome: 'correct' }, NOW), /no understanding check/);
  });

  test('validateSessionRecord rejects malformed, oversized and extra-field records', () => {
    assert.deepEqual(validateSessionRecord(baseRecord()), baseRecord());
    for (const bad of [{ ...baseRecord(), extra: 1 }, { ...baseRecord(), id: '../x' }, { ...baseRecord(), step: 5 }, { ...baseRecord(), log: new Array(50).fill({ turn: 0, event: 'hint', state: 'awaiting-attempt' }) }, { ...baseRecord(), questionKey: 'question text here' }, { ...baseRecord(), totalSteps: 1_000 }]) {
      assert.throws(() => validateSessionRecord(bad), /invalid/);
    }
  });
});

describe('rendering and answer guard', () => {
  test('hint mode: no rendered turn ever contains the answer or intermediate results', () => {
    let r = baseRecord({ mode: 'hint' });
    for (const ev of [{ type: 'hint' }, { type: 'hint' }, { type: 'hint' }, { type: 'solution-request' }, { type: 'attempt', outcome: 'incorrect', mistake: 'conceptual' }] as const) {
      const t = transition(r, ev, NOW);
      const out = renderActions(t.record, t.actions, { subject: 'mathematics', mode: 'hint', solver: SOLVER, questionText: QUESTION });
      assert.ok(noLeak(out.sections), JSON.stringify(out.sections));
      r = t.record;
    }
  });

  test('a solver hint that leaks is replaced by the template at level 3', () => {
    const leaky: SolverResult = { ...SOLVER, sections: [{ heading: 'Hint', text: 'Divide 8 by 2 to finish.', source: 'engine' }, ...SOLVER.sections.slice(1)] };
    const r = baseRecord({ hintLevel: 2 });
    const t = transition(r, { type: 'hint' }, NOW);
    const out = renderActions(t.record, t.actions, { subject: 'mathematics', mode: 'tutor', solver: leaky, questionText: QUESTION });
    assert.ok(noLeak(out.sections));
    assert.equal(out.withheld, 1);
  });

  test('reveal-solution shows the verified solution only outside hint mode', () => {
    const t = transition(baseRecord(), { type: 'solution-request' }, NOW);
    const out = renderActions(t.record, t.actions, { subject: 'mathematics', mode: 'tutor', solver: SOLVER, questionText: QUESTION, examRestricted: false });
    assert.ok(out.sections.some((s) => s.text === 'x = 4'));
  });

  test('misconception and prerequisite texts come from the curriculum labels', () => {
    const t = transition(baseRecord({ mode: 'adaptive', consecutiveMistakes: 1 }), { type: 'attempt', outcome: 'incorrect', mistake: 'conceptual' }, NOW);
    const out = renderActions(t.record, t.actions, { subject: 'mathematics', mode: 'adaptive', misconceptions: ['Applying an operation to one side of an equation only'], prerequisites: [{ title: 'Arithmetic', objectives: ['Use order of operations'] }] });
    assert.ok(out.sections.some((s) => /one side of an equation/.test(s.text)));
    assert.ok(out.sections.some((s) => /Arithmetic: Use order of operations/.test(s.text)));
  });
});

describe('engine sessions: persistence, resume and memory-disabled behaviour', () => {
  test('memory enabled + scope: persisted, resumable by a NEW engine instance (interrupted session)', async () => {
    const { engine, store, clock } = await enabledEngine();
    const start = await engine.startSession(req(), { scope: 'course-a', solver: SOLVER });
    assert.equal(start.persisted, true);
    assert.equal(start.session.totalSteps, 2);
    assert.equal(start.session.topicId, 'math.linear-equations');
    assert.ok(noLeak(start.sections));
    // The process "restarts": a new engine on the same store resumes the session.
    const resumed = createStudyEngine({ store, clock });
    const t = await resumed.sessionTurn(start.session.id, { type: 'attempt', outcome: 'correct' }, { scope: 'course-a', solver: SOLVER, request: req() });
    assert.equal(t.session.step, 1);
    assert.equal(t.persisted, true);
    // Stored state holds no question text.
    const raw = new TextDecoder().decode((await store.get('learning-memory', sessionKey('course-a', start.session.id)))!);
    assert.doesNotMatch(raw, /2x|Solve|linear equation/);
    // The attempt was recorded to learning memory.
    assert.equal((await engine.memory.events('course-a')).length, 1);
  });

  test('memory disabled: temporary only, nothing persisted, no personalization, lost on restart', async () => {
    const store = createMemoryStore();
    const engine = createStudyEngine({ store, clock: fixedClock(NOW) });
    const s = await engine.startSession(req(), { scope: 'course-a', solver: SOLVER });
    assert.equal(s.persisted, false);
    assert.ok(s.warnings.some((w) => /temporary/.test(w)));
    const t = await engine.sessionTurn(s.session.id, { type: 'attempt', outcome: 'incorrect', mistake: 'conceptual', misconception: LINEAR_MC }, { solver: SOLVER });
    assert.equal(t.persisted, false);
    assert.deepEqual(await store.keys('learning-memory'), []);
    const other = createStudyEngine({ store, clock: fixedClock(NOW) });
    await assert.rejects(other.sessionTurn(s.session.id, { type: 'hint' }, { scope: 'course-a' }), /disabled|not found/);
  });

  test('disabling memory blocks resuming stored sessions; records remain for review and deletion', async () => {
    const { engine, store } = await enabledEngine();
    const s = await engine.startSession(req(), { scope: 'course-a' });
    await engine.memory.disable();
    await assert.rejects(engine.sessionTurn(s.session.id, { type: 'hint' }, { scope: 'course-a' }), /disabled/);
    const review = await engine.memory.review('course-a');
    assert.equal(review.otherRecords.resumableSessions, 1);
    await engine.memory.deleteScope('course-a');
    assert.deepEqual(await store.keys('learning-memory'), ['settings']);
  });

  test('completed sessions are summarized into profile history and removed from session storage', async () => {
    const { engine, store } = await enabledEngine();
    const s = await engine.startSession(req(), { scope: 'course-a', totalSteps: 1 });
    await engine.sessionTurn(s.session.id, { type: 'attempt', outcome: 'incorrect', mistake: 'conceptual', misconception: LINEAR_MC }, { scope: 'course-a' });
    await engine.sessionTurn(s.session.id, { type: 'attempt', outcome: 'correct' }, { scope: 'course-a' });
    const done = await engine.sessionTurn(s.session.id, { type: 'check-answer', outcome: 'correct' }, { scope: 'course-a' });
    assert.equal(done.summary.outcome, 'completed');
    assert.ok(done.summary.nextSteps.length > 0);
    const h = await engine.profile.history('course-a');
    assert.equal(h.sessions.length, 1);
    assert.equal(h.sessions[0]!.outcome, 'completed');
    assert.equal(h.misconceptions[0]!.id, LINEAR_MC);
    assert.ok(h.masteryHistory['math.linear-equations']!.length === 1);
    assert.ok(!(await store.keys('learning-memory')).some((k) => k.startsWith('session.')));
  });

  test('expired sessions cannot be resumed and are recorded as expired', async () => {
    const { engine, clock } = await enabledEngine();
    const s = await engine.startSession(req(), { scope: 'course-a' });
    clock.advanceDays(SESSION_LIMITS.expiryDays + 1);
    await assert.rejects(engine.sessionTurn(s.session.id, { type: 'hint' }, { scope: 'course-a' }), /expired/);
    assert.equal((await engine.profile.history('course-a')).sessions[0]!.outcome, 'expired');
  });

  test('a different question cannot be smuggled into an existing session', async () => {
    const { engine } = await enabledEngine();
    const s = await engine.startSession(req(), { scope: 'course-a' });
    await assert.rejects(engine.sessionTurn(s.session.id, { type: 'hint' }, { scope: 'course-a', request: answerRequest('Solve 5x = 20') }), /not the question/);
  });
});

describe('storage adversarial cases', () => {
  test('corrupted, tampered and relocated session records are reported, never trusted', async () => {
    const { engine, store } = await enabledEngine();
    const s = await engine.startSession(req(), { scope: 'course-a' });
    const k = sessionKey('course-a', s.session.id);
    const good = (await store.get('learning-memory', k))!;
    // Tampered payload (checksum mismatch).
    const text = new TextDecoder().decode(good).replace('"hintsUsed":0', '"hintsUsed":9');
    await store.put('learning-memory', k, new TextEncoder().encode(text));
    await assert.rejects(engine.sessionTurn(s.session.id, { type: 'hint' }, { scope: 'course-a' }), /unreadable/);
    // Garbage bytes.
    await store.put('learning-memory', k, new Uint8Array([0xff, 0xfe, 0x00]));
    await assert.rejects(engine.sessionTurn(s.session.id, { type: 'hint' }, { scope: 'course-a' }), /unreadable/);
    // A valid record copied to another scope's key is rejected.
    await store.put('learning-memory', sessionKey('course-b', s.session.id), good);
    await assert.rejects(engine.sessionTurn(s.session.id, { type: 'hint' }, { scope: 'course-b' }), /unreadable/);
    // Valid envelope, malformed content.
    await store.put('learning-memory', k, encodeRecord('study.session', 1, { ...s.session, state: 'hacked' }));
    await assert.rejects(engine.sessionTurn(s.session.id, { type: 'hint' }, { scope: 'course-a' }), /unreadable/);
    // Corrupt records are skipped by list() and can still be deleted.
    assert.deepEqual(await engine.sessions.list('course-a'), []);
    await engine.sessions.discard(s.session.id, 'course-a');
    assert.equal(await store.get('learning-memory', k), null);
  });

  test('conflicting writes: a stale expectedTurns is refused with CONFLICT', async () => {
    const { engine } = await enabledEngine();
    const s = await engine.startSession(req(), { scope: 'course-a' });
    await engine.sessionTurn(s.session.id, { type: 'hint' }, { scope: 'course-a', expectedTurns: 0 });
    await assert.rejects(engine.sessionTurn(s.session.id, { type: 'hint' }, { scope: 'course-a', expectedTurns: 0 }), /changed since it was read/);
  });

  test('concurrent turns from two engine instances on one store are serialized (no lost updates)', async () => {
    const { engine, store, clock } = await enabledEngine();
    const other = createStudyEngine({ store, clock });
    const s = await engine.startSession(req('hint'), { scope: 'course-a' });
    await Promise.all(Array.from({ length: 8 }, (_, i) => (i % 2 === 0 ? engine : other).sessionTurn(s.session.id, { type: 'hint' }, { scope: 'course-a' })));
    const after = (await engine.sessions.get(s.session.id, 'course-a'))!;
    assert.equal(after.turns, 8);
    assert.equal(after.hintsUsed, 9); // 1 at start + 8
  });

  test('concurrent memory records and profile updates keep every event', async () => {
    const { engine, store, clock } = await enabledEngine();
    const other = createStudyEngine({ store, clock });
    const ev = { topicId: 'math.linear-equations', subject: 'mathematics' as const, activity: 'practice' as const, outcome: 'correct' as const };
    await Promise.all([
      ...Array.from({ length: 10 }, (_, i) => (i % 2 ? engine : other).memory.record('course-a', ev)),
      engine.profile.noteMisconception('course-a', 'math.linear-equations'),
      other.profile.snapshotMastery('course-a'),
    ]);
    assert.equal((await engine.memory.events('course-a')).length, 10);
    assert.equal((await engine.profile.history('course-a')).misconceptions.length, 1);
  });

  test('resource bounds: sessions per scope and temporary sessions are capped', async () => {
    const { engine } = await enabledEngine();
    for (let i = 0; i < SESSION_LIMITS.persistedPerScope; i++) await engine.startSession(answerRequest(`Solve x + ${i} = 9`), { scope: 'course-a' });
    await assert.rejects(engine.startSession(req(), { scope: 'course-a' }), /limit exceeded/);
    const mgr = createSessionManager({ store: createMemoryStore(), memory: createLearningMemory(createMemoryStore(), fixedClock(NOW)), clock: fixedClock(NOW) });
    for (let i = 0; i < SESSION_LIMITS.temporary; i++) await mgr.start({ subject: 'mathematics', mode: 'tutor', question: `q${i}` });
    await assert.rejects(mgr.start({ subject: 'mathematics', mode: 'tutor', question: 'one more' }), /limit exceeded/);
  });

  test('resetting scope "a" does not touch sessions of scope "a.b"', async () => {
    const { engine } = await enabledEngine();
    const s = await engine.startSession(req(), { scope: 'a.b' });
    await engine.startSession(req(), { scope: 'a' });
    await engine.memory.resetScope('a');
    assert.equal((await engine.sessions.list('a')).length, 0);
    assert.equal((await engine.sessions.list('a.b'))[0]!.id, s.session.id);
  });

  test('cancellation is honoured before work starts', async () => {
    const { engine } = await enabledEngine();
    await assert.rejects(engine.startSession(req(), { signal: AbortSignal.abort() }), /cancelled/);
  });
});
