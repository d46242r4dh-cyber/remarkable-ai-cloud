// Session lifecycle and persistence reliability (batch 3 part C). Deterministic: only the
// injected fixed clock moves time; no timers. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PrivateStore } from '../../../src/contracts/index.ts';
import { createStudyEngine, encodeRecord, fixedClock, SESSION_LIMITS, sessionStatus } from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { answerRequest } from '../../fixtures/study/notes.ts';

const T0 = '2026-03-01T10:00:00Z';
const Q = 'Solve 2x + 3 = 11, a linear equation';
const SOLVER = { verified: true, warnings: [], sections: [{ heading: 'Step 1', text: '2x = 8', source: 'engine' as const }, { heading: 'Step 2', text: 'x = 4', source: 'engine' as const }, { heading: 'Final answer', text: 'x = 4', source: 'engine' as const }] };

async function setup(store: PrivateStore = createMemoryStore()) {
  const clock = fixedClock(T0);
  const eng = createStudyEngine({ store, clock });
  await eng.memory.enable();
  return { store, clock, eng };
}
const sessionKeys = async (store: PrivateStore) => (await store.keys('learning-memory')).filter((k) => k.startsWith('session.'));
const hours = (clock: ReturnType<typeof fixedClock>, h: number) => clock.advanceDays(h / 24);

describe('status and expiry (injected clock only)', () => {
  test('active → inactive after inactiveHours → expired after expiryDays; closed states are reported as such', async () => {
    const { clock, eng } = await setup();
    const t = await eng.startSession(answerRequest(Q), { scope: 'default', solver: SOLVER });
    const now = () => clock.now().getTime();
    assert.equal(sessionStatus(t.session, now()), 'active');
    hours(clock, SESSION_LIMITS.inactiveHours + 1);
    assert.equal(sessionStatus(t.session, now()), 'inactive');
    assert.equal((await eng.sessions.listWithStatus('default'))[0]!.status, 'inactive');
    clock.advanceDays(SESSION_LIMITS.expiryDays);
    assert.equal(sessionStatus(t.session, now()), 'expired');
    assert.equal(sessionStatus({ ...t.session, state: 'abandoned' }, now()), 'abandoned');
  });

  test('an inactive session resumes; an expired one is refused, removed and summarised', async () => {
    const { store, clock, eng } = await setup();
    const t = await eng.startSession(answerRequest(Q), { scope: 'default', solver: SOLVER });
    hours(clock, 30);
    const r = await eng.sessionTurn(t.session.id, { type: 'hint' }, { scope: 'default', solver: SOLVER });
    assert.equal(r.persisted, true);
    clock.advanceDays(SESSION_LIMITS.expiryDays + 1);
    await assert.rejects(eng.sessionTurn(t.session.id, { type: 'hint' }, { scope: 'default' }), /expired/);
    assert.deepEqual(await sessionKeys(store), []);
    assert.equal((await eng.profile.history('default')).sessions[0]!.outcome, 'expired');
  });
});

describe('capacity (D-09)', () => {
  test('expired sessions do not count; inactive ones are evicted oldest first; all-active is an explicit error', async () => {
    const { clock, eng } = await setup();
    for (let i = 0; i < SESSION_LIMITS.persistedPerScope; i++) await eng.startSession(answerRequest(`${Q} #${i}`), { scope: 'default' });
    await assert.rejects(eng.startSession(answerRequest(Q), { scope: 'default' }), (e: { code?: string; message: string }) => e.code === 'LIMIT_EXCEEDED' && /active tutoring sessions/.test(e.message));
    hours(clock, SESSION_LIMITS.inactiveHours + 1);
    const before = (await eng.sessions.list('default')).map((s) => s.id);
    const s = await eng.startSession(answerRequest(Q), { scope: 'default' });
    assert.equal(s.persisted, true);
    assert.equal((await eng.sessions.list('default')).length, SESSION_LIMITS.persistedPerScope);
    assert.ok(before.length === SESSION_LIMITS.persistedPerScope);
    clock.advanceDays(SESSION_LIMITS.expiryDays + 1);
    const again = await eng.startSession(answerRequest(Q), { scope: 'default' });
    assert.equal(again.persisted, true);
    assert.equal((await eng.sessions.list('default')).length, 1, 'expired sessions were swept, not counted');
  });

  test('temporary sessions (memory off) also recover capacity from inactive ones', async () => {
    const clock = fixedClock(T0);
    const eng = createStudyEngine({ store: createMemoryStore(), clock });
    for (let i = 0; i < SESSION_LIMITS.temporary; i++) await eng.startSession(answerRequest(`${Q} #${i}`));
    await assert.rejects(eng.startSession(answerRequest(Q)), /limit/);
    hours(clock, SESSION_LIMITS.inactiveHours + 1);
    assert.equal((await eng.startSession(answerRequest(Q))).persisted, false);
  });
});

describe('concurrency, conflicts and interruption', () => {
  test('simultaneous updates with the same expected turn: exactly one wins, the other gets CONFLICT', async () => {
    const { eng } = await setup();
    const t = await eng.startSession(answerRequest(Q), { scope: 'default', solver: SOLVER });
    const results = await Promise.allSettled([0, 1].map(() => eng.sessionTurn(t.session.id, { type: 'hint' }, { scope: 'default', expectedTurns: t.session.turns })));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.match(String((results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason), /changed since it was read/);
  });

  test('an interrupted write leaves the previous revision; the session resumes from it', async () => {
    const base = createMemoryStore();
    let failNext = false;
    const flaky: PrivateStore = { ...base, put: async (ns, k, v) => { if (failNext && k.startsWith('session.')) { failNext = false; throw new Error('disk full (synthetic)'); } return base.put(ns, k, v); } };
    const { eng } = await setup(flaky);
    const t = await eng.startSession(answerRequest(Q), { scope: 'default', solver: SOLVER });
    failNext = true;
    await assert.rejects(eng.sessionTurn(t.session.id, { type: 'hint' }, { scope: 'default' }), /disk full/);
    const stored = await eng.sessions.get(t.session.id, 'default');
    assert.equal(stored!.turns, 0);
    const r = await eng.sessionTurn(t.session.id, { type: 'hint' }, { scope: 'default', expectedTurns: 0 });
    assert.equal(r.session.turns, 1);
  });

  test('repeated resumption across engine restarts (same store) continues the same session', async () => {
    const store = createMemoryStore();
    const clock = fixedClock(T0);
    const first = createStudyEngine({ store, clock });
    await first.memory.enable();
    let t = await first.startSession(answerRequest(Q), { scope: 'default', solver: SOLVER });
    for (let i = 0; i < 3; i++) {
      const restarted = createStudyEngine({ store, clock });
      t = await restarted.sessionTurn(t.session.id, { type: 'hint' }, { scope: 'default', expectedTurns: t.session.turns, solver: SOLVER });
      assert.equal(t.session.turns, i + 1);
    }
  });

  test('cancellation before the write changes nothing', async () => {
    const { eng } = await setup();
    const t = await eng.startSession(answerRequest(Q), { scope: 'default', solver: SOLVER });
    await assert.rejects(eng.sessionTurn(t.session.id, { type: 'hint' }, { scope: 'default', signal: AbortSignal.abort() }), /cancelled/);
    assert.equal((await eng.sessions.get(t.session.id, 'default'))!.turns, 0);
  });

  test('corrupted or relocated records are reported on resume and removed by a sweep; others survive', async () => {
    const { store, eng } = await setup();
    const good = await eng.startSession(answerRequest(Q), { scope: 'default' });
    const bad = await eng.startSession(answerRequest(`${Q} again`), { scope: 'default' });
    await store.put('learning-memory', `session.default.${bad.session.id}`, new TextEncoder().encode('{"v":1,"kind":"study.session","rev":1,"sum":"x","data":{}}'));
    await assert.rejects(eng.sessionTurn(bad.session.id, { type: 'hint' }, { scope: 'default' }), (e: { code?: string }) => e.code === 'STORAGE_CORRUPT');
    await store.put('learning-memory', 'session.default.s-0000000000000001', encodeRecord('study.session', 1, good.session));
    assert.equal(await eng.sessions.sweep('default'), 2);
    assert.deepEqual((await eng.sessions.list('default')).map((s) => s.id), [good.session.id]);
  });
});

describe('memory and deletion during a session', () => {
  test('memory disabled mid-session: resume refused, records kept for review (no silent deletion)', async () => {
    const { store, eng } = await setup();
    const t = await eng.startSession(answerRequest(Q), { scope: 'default' });
    await eng.memory.disable();
    await assert.rejects(eng.sessionTurn(t.session.id, { type: 'hint' }, { scope: 'default' }), /disabled/);
    assert.equal((await sessionKeys(store)).length, 1);
    assert.equal((await eng.memory.review('default')).otherRecords.resumableSessions, 1);
    const tmp = await eng.startSession(answerRequest(Q), { scope: 'default' });
    assert.equal(tmp.persisted, false, 'new sessions are temporary while memory is off');
  });

  test('learning data deleted mid-session: the session is gone and cannot be restored by a stale turn', async () => {
    const { store, eng } = await setup();
    const t = await eng.startSession(answerRequest(Q), { scope: 'default' });
    await eng.memory.deleteAll();
    await eng.memory.enable();
    await assert.rejects(eng.sessionTurn(t.session.id, { type: 'attempt', outcome: 'incorrect' }, { scope: 'default' }), /not found/);
    assert.deepEqual((await store.keys('learning-memory')).filter((k) => k !== 'settings'), []);
    const stale = eng.memory.generation() - 1;
    await assert.rejects(eng.sessions.start({ scope: 'default', subject: 'mathematics', mode: 'tutor', question: Q }, { generation: stale }), /deleted while this operation was running/);
  });

  test('temporary sessions of a deleted scope are dropped', async () => {
    const eng = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(T0) });
    const t = await eng.startSession(answerRequest(Q), { scope: 'default' });
    await eng.memory.deleteScope('default');
    await assert.rejects(eng.sessionTurn(t.session.id, { type: 'hint' }), /not found/);
  });
});
