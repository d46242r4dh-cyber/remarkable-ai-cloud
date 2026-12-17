// Agent 9 R9.1 E/I/L: functional reliability of Agent 4's adaptive learning (study) area.
// Generated, seeded, bounded inputs. In-memory store only. Security/answer-leakage checks belong
// to Agent 6 and are not repeated here. Requires Agent 4 (claude/cool-johnson-gv6yvt @ 706bbc7).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { defect, gen, load, needs, prng, property } from './support.ts';
import { faultyStore } from './faults.ts';

const STUDY = 'src/study/index.ts';
const MEM = 'tests/mocks/memoryStore.ts';
const S: any = await load(STUDY);
const M: any = await load(MEM);
const NOW = '2026-12-14T10:00:00Z';

describe('R9 study: spaced repetition (SRS) invariants over generated review histories', needs(STUDY), () => {
  const grades = ['again', 'hard', 'good', 'easy'] as const;
  const g = gen.array(gen.tuple(gen.oneOf(grades), gen.int(0, 40)), 1, 40);

  test('ease and interval stay in bounds, due = review day + interval, state stays valid', () => {
    property('srs bounds', g, (hist) => {
      let st = S.newSrsState(20_000); let day = 20_000;
      for (const [grade, gap] of hist) {
        day += gap;
        const { state } = S.reviewCard(st, grade, day);
        assert.ok(state.ease >= 1.3 && state.ease <= 2.8, `ease ${state.ease}`);
        assert.ok(state.intervalDays >= 1 && state.intervalDays <= 180, `interval ${state.intervalDays}`);
        assert.equal(state.dueDay, day + state.intervalDays);
        assert.equal(state.lastReviewDay, day);
        S.validateSrsState(state);
        if (grade === 'again') { assert.equal(state.intervalDays, 1); assert.equal(state.lapses, st.lapses + 1); }
        st = state;
      }
    }, { runs: 300 });
  });

  test('scheduling is a pure function of (state, grade, day): replay gives the same states', () => {
    property('srs determinism', g, (hist) => {
      const replay = () => { let st = S.newSrsState(100); let d = 100; return hist.map(([gr, gap]) => { d += gap; st = S.reviewCard(st, gr, d).state; return st; }); };
      assert.deepEqual(replay(), replay());
    }, { runs: 100 });
  });

  test('an early review cannot grow the interval faster than the days actually elapsed allow', () => {
    property('early review bound', gen.tuple(gen.int(1, 20), gen.oneOf(['hard', 'good', 'easy'] as const)), ([elapsed, grade]) => {
      // A mature card: interval 60, last reviewed on day 1000, due 1060; reviewed early at 1000 + elapsed.
      const st = { ease: 2.8, intervalDays: 60, repetitions: 5, lapses: 0, dueDay: 1060, lastReviewDay: 1000 };
      const next = S.reviewCard(st, grade, 1000 + elapsed).state;
      // Bound uses ease 2.95: 'easy' raises ease by 0.15 BEFORE computing the interval and clamps to
      // 2.8 only afterwards (observation R9-A03, ambiguous requirement referred to Agent 4).
      assert.ok(next.intervalDays <= Math.round(Math.max(1, elapsed) * (2.8 + 0.15) * 1.3), `elapsed ${elapsed} → ${next.intervalDays}`);
    });
  });

  test('a review dated before the last review is refused (clock moved backwards)', () => {
    const st = S.reviewCard(S.newSrsState(500), 'good', 510).state;
    assert.throws(() => S.reviewCard(st, 'good', 509));
  });
});

describe('R9 study: date handling is UTC and calendar-exact', needs(STUDY), () => {
  test('day ↔ ISO date round-trips over generated days; impossible dates are refused', () => {
    property('day round trip', gen.int(0, 80_000), (d) => { assert.equal(S.dateToDay(S.dayToIso(d), 'd'), d); });
    for (const bad of ['2026-02-29', '2026-13-01', '2026-04-31', '26-01-01', '2026-1-1']) assert.throws(() => S.dateToDay(bad, 'd'), bad);
    assert.equal(S.dayToIso(S.dateToDay('2028-02-29', 'd')), '2028-02-29');
  });

  test('utcDay does not depend on the process time zone or the offset an instant is written in', () => {
    const a = S.utcDay(new Date('2026-12-14T23:30:00-05:00'));
    const b = S.utcDay(new Date('2026-12-15T04:30:00Z'));
    assert.equal(a, b);
    assert.throws(() => S.parseInstant('2026-12-14T10:00:00', 'f'), 'an instant without an offset is ambiguous and refused');
  });
});

describe('R9 study: tutoring session state machine (bounded generated event sequences)', needs(STUDY), () => {
  const modes = ['adaptive', 'tutor', 'hint', 'check-my-work', 'exam-preparation', 'instant', 'full-explanation', 'step-by-step'] as const;
  const ev = gen.oneOf([
    { type: 'hint' }, { type: 'attempt', outcome: 'correct' }, { type: 'attempt', outcome: 'incorrect', mistake: 'calculation' },
    { type: 'attempt', outcome: 'incorrect', mistake: 'conceptual', misconception: 'm1' }, { type: 'attempt', outcome: 'partially-correct' },
    { type: 'solution-request' }, { type: 'check-answer', outcome: 'correct' }, { type: 'check-answer', outcome: 'incorrect' }, { type: 'end' },
  ] as const);
  const base = (mode: string, totalSteps: number) => ({
    id: 's-0123456789abcdef', scope: null, topicId: null, subject: 'mathematics', mode, questionKey: '0123456789abcdef',
    state: 'awaiting-attempt', step: 0, totalSteps, hintLevel: 0, hintsUsed: 0, attempts: 0, consecutiveMistakes: 0,
    mistakes: { conceptual: 0, calculation: 0, procedural: 0, notation: 0, unknown: 0 }, misconceptionsAddressed: [],
    prerequisitesOffered: false, solutionRevealed: false, understood: null, turns: 0, createdAt: NOW, updatedAt: NOW, log: [],
  });

  test('every reachable record is valid; invalid/out-of-order events are refused without side effects; closed states are terminal', () => {
    property('session machine', gen.tuple(gen.oneOf(modes), gen.int(1, 4), gen.array(ev, 1, 40)), ([mode, steps, events]) => {
      let rec: any = base(mode, steps);
      for (const e of events) {
        const before = JSON.stringify(rec);
        if (rec.state === 'completed' || rec.state === 'abandoned') {
          assert.throws(() => S.transition(rec, e, NOW), 'a closed session accepts no event');
          assert.equal(JSON.stringify(rec), before);
          continue;
        }
        let out: any;
        try { out = S.transition(rec, e, NOW); } catch (err: any) {
          assert.equal(err.code ?? err.name, err.code !== undefined ? 'INVALID_INPUT' : err.name, String(err));
          assert.equal(JSON.stringify(rec), before, 'a refused event must not change the record');
          continue;
        }
        const r = out.record;
        S.validateSessionRecord(r);
        assert.equal(r.turns, rec.turns + 1);
        assert.ok(r.hintsUsed >= rec.hintsUsed && r.attempts >= rec.attempts, 'counters never decrease');
        assert.ok(r.step < r.totalSteps && r.hintLevel <= 3 && r.log.length <= 20);
        if (mode === 'hint') assert.ok(!out.actions.some((a: any) => a.kind === 'reveal-solution'), 'hint-only mode never reveals the solution');
        if (r.solutionRevealed) assert.ok(rec.solutionRevealed || out.actions.some((a: any) => a.kind === 'reveal-solution'));
        rec = r;
      }
    }, { runs: 400 });
  });

  test('repeated mistakes escalate hints monotonically up to the mode limit', () => {
    let rec: any = base('tutor', 2);
    const levels: number[] = [];
    for (let i = 0; i < 5; i++) { const o = S.transition(rec, { type: 'attempt', outcome: 'incorrect', mistake: 'calculation' }, NOW); rec = o.record; levels.push(rec.hintLevel); }
    assert.deepEqual(levels, [1, 2, 3, 3, 3]);
  });
});

describe('R9 study: session manager capacity, restart and interruption', needs(STUDY, MEM), () => {
  async function engine(store = M.createMemoryStore(), clock = S.fixedClock(NOW), enable = true) {
    const memory = S.createLearningMemory(store, clock);
    if (enable) await memory.enable();
    return { store, clock, memory, sessions: S.createSessionManager({ store, memory, clock }) };
  }
  const start = (m: any, i: number, scope?: string) => m.start({ ...(scope === undefined ? {} : { scope }), subject: 'mathematics', mode: 'tutor', question: `Synthetic question ${i}`, totalSteps: 2 });

  test('a persisted session resumes after a restart (new manager over the same store)', async () => {
    const a = await engine();
    const { session } = await start(a.sessions, 1, 'learner-a');
    await a.sessions.apply(session.id, { type: 'hint' }, { scope: 'learner-a' });
    const b = S.createSessionManager({ store: a.store, memory: S.createLearningMemory(a.store, a.clock), clock: a.clock });
    const r = await b.apply(session.id, { type: 'attempt', outcome: 'correct' }, { scope: 'learner-a', expectedTurns: 1 });
    assert.equal(r.session.turns, 2);
    assert.equal(r.session.hintsUsed, 1, 'state written before the restart is kept');
  });

  test('a stale writer is refused (expectedTurns), so two devices cannot silently overwrite each other', async () => {
    const a = await engine();
    const { session } = await start(a.sessions, 1, 'learner-a');
    await a.sessions.apply(session.id, { type: 'hint' }, { scope: 'learner-a', expectedTurns: 0 });
    await assert.rejects(a.sessions.apply(session.id, { type: 'hint' }, { scope: 'learner-a', expectedTurns: 0 }), (e: any) => e.code === 'CONFLICT');
  });

  test('a write interrupted by a storage failure leaves the stored session unchanged and retryable', async () => {
    const inner = M.createMemoryStore();
    const store = faultyStore(inner);
    const a = await engine(store);
    const { session } = await start(a.sessions, 1, 'learner-a');
    store.failNext('put');
    await assert.rejects(a.sessions.apply(session.id, { type: 'hint' }, { scope: 'learner-a' }));
    const after = await a.sessions.get(session.id, 'learner-a');
    assert.equal(after.turns, 0, 'nothing partial was written');
    const ok = await a.sessions.apply(session.id, { type: 'hint' }, { scope: 'learner-a', expectedTurns: 0 });
    assert.equal(ok.session.turns, 1);
  });

  test('a corrupted stored session is reported as corrupt, never silently replaced', async () => {
    const a = await engine();
    const { session } = await start(a.sessions, 1, 'learner-a');
    const key = (await a.store.keys('learning-memory')).find((k: string) => k.includes(session.id.slice(2)));
    assert.ok(key !== undefined);
    await a.store.put('learning-memory', key, new TextEncoder().encode('{"not":"a session"'));
    await assert.rejects(a.sessions.apply(session.id, { type: 'hint' }, { scope: 'learner-a' }), (e: any) => e.code === 'STORAGE_CORRUPT');
  });

  test('ending sessions frees capacity: 20 started and ended, then a 21st starts', async () => {
    const a = await engine();
    for (let i = 0; i < 20; i++) { const { session } = await start(a.sessions, i, 'learner-a'); await a.sessions.apply(session.id, { type: 'end' }, { scope: 'learner-a' }); }
    await start(a.sessions, 99, 'learner-a');
  });

  // R9-S01 / R9-S02: open at A4 706bbc7 (R9.1), verified FIXED at A4 316bf41 (R9.2). Now permanent
  // invariants. On 706bbc7 these two tests fail with "study limit exceeded" (historical evidence kept
  // in docs/agent9/FUNCTIONAL-DEFECTS.md). Adjacent cases below pin the capacity rule so the fix
  // cannot be "unlimited sessions".
  test('R9-S01 (fixed): unfinished sessions older than the 7-day expiry do not block new sessions', async () => {
    const a = await engine();
    for (let i = 0; i < 20; i++) await start(a.sessions, i, 'learner-a'); // abandoned without 'end'
    a.clock.advanceDays(8);
    await start(a.sessions, 99, 'learner-a');
  });

  test('R9-S02 (fixed): with learning memory off, 50 unfinished temporary sessions do not block tutoring permanently', async () => {
    const a = await engine(undefined, undefined, false);
    for (let i = 0; i < 50; i++) await start(a.sessions, i);
    a.clock.advanceDays(8);
    await start(a.sessions, 99);
  });

  test('capacity is still enforced: 20 sessions all active refuse a 21st (no silent eviction of active work)', async () => {
    const a = await engine();
    for (let i = 0; i < 20; i++) await start(a.sessions, i, 'learner-a');
    await assert.rejects(start(a.sessions, 20, 'learner-a'), (e: any) => /limit/i.test(String(e.message)) || e.code === 'LIMIT_EXCEEDED');
  });

  test('temporary capacity is still enforced: 50 active temporary sessions refuse a 51st', async () => {
    const a = await engine(undefined, undefined, false);
    for (let i = 0; i < 50; i++) await start(a.sessions, i);
    await assert.rejects(start(a.sessions, 50), (e: any) => /limit/i.test(String(e.message)) || e.code === 'LIMIT_EXCEEDED');
  });

  test('at capacity, an inactive (not expired) session is evicted, reported, and the evicted one cannot be resumed', async () => {
    const a = await engine();
    const first = await start(a.sessions, 0, 'learner-a');
    a.clock.advanceDays(2); // first is now inactive (> 24 h), not expired (< 7 days)
    for (let i = 1; i < 20; i++) await start(a.sessions, i, 'learner-a');
    const r = await start(a.sessions, 20, 'learner-a');
    assert.deepEqual(r.evicted, [first.session.id], 'exactly the oldest inactive session is evicted, and the caller is told');
    await assert.rejects(a.sessions.apply(first.session.id, { type: 'hint' }, { scope: 'learner-a' }));
  });

  test('an expired session is never resumed (no fabricated continuation)', async () => {
    const a = await engine();
    const { session } = await start(a.sessions, 1, 'learner-a');
    a.clock.advanceDays(8);
    await assert.rejects(a.sessions.apply(session.id, { type: 'hint' }, { scope: 'learner-a' }));
  });

  test('temporary (memory-off) sessions are reported as not found after a restart, not fabricated', async () => {
    const a = await engine(undefined, undefined, false);
    const { session, persisted } = await start(a.sessions, 1);
    assert.equal(persisted, false);
    const b = S.createSessionManager({ store: a.store, memory: a.memory, clock: a.clock });
    await assert.rejects(b.apply(session.id, { type: 'hint' }), (e: any) => e.code === 'NOT_FOUND');
  });
});

describe('R9 study: revision planning over generated inputs', needs(STUDY), () => {
  const subjects = ['mathematics', 'physics', 'biology'] as const;
  const topic = gen.tuple(gen.int(0, 9), gen.oneOf(subjects), gen.int(0, 100), gen.int(0, 100), gen.oneOf(['none', 'insufficient', 'sufficient'] as const));
  const toTopics = (ts: [number, string, number, number, string][]) => {
    const seen = new Set<number>();
    return ts.filter(([i]) => !seen.has(i) && seen.add(i)).map(([i, subject, mastery, weakness, evidence]) => ({ topicId: `t.topic-${i}`, subject, title: `Topic ${i}`, mastery: mastery / 100, weakness: weakness / 100, evidence }));
  };
  const today = S === null ? 0 : S.utcDay(new Date(NOW));

  test('plans respect daily capacity and block limits, have consecutive dates and are deterministic', () => {
    property('revision plan', gen.tuple(gen.array(topic, 1, 10), gen.int(0, 480), gen.oneOf(['daily', 'weekly', 'exam-countdown'] as const), gen.int(1, 30)), ([ts, minutes, kind, examIn]) => {
      const topics = toTopics(ts);
      const opts = { kind, today, minutesPerDay: minutes, ...(kind === 'exam-countdown' ? { examDay: today + examIn } : {}) };
      const p = S.planRevision(topics, [], opts);
      assert.deepEqual(S.planRevision(topics, [], opts), p, 'same input → same plan');
      const expectedDays = kind === 'daily' ? 1 : kind === 'weekly' ? 7 : Math.min(examIn, 60);
      assert.ok(p.days.length >= 1 && p.days.length <= Math.max(expectedDays, 1) + 1, `${kind}: ${p.days.length} days`);
      p.days.forEach((d: any, i: number) => {
        assert.equal(d.day, p.days[0].day + i);
        assert.equal(d.date, S.dayToIso(d.day));
        assert.ok(d.plannedMinutes <= d.capacityMinutes, `day ${i}: ${d.plannedMinutes} > ${d.capacityMinutes}`);
        assert.equal(d.plannedMinutes, d.blocks.reduce((n: number, b: any) => n + b.minutes, 0));
        assert.ok(d.blocks.length <= 12);
      });
    }, { runs: 150 });
  });

  test('topic input order does not change the plan (stable results from the same data)', () => {
    property('order independence', gen.array(topic, 2, 8), (ts) => {
      const topics = toTopics(ts);
      if (topics.length < 2) return;
      const a = S.planRevision(topics, [], { kind: 'weekly', today, minutesPerDay: 90 });
      const b = S.planRevision([...topics].reverse(), [], { kind: 'weekly', today, minutesPerDay: 90 });
      assert.deepEqual(b.days, a.days);
    }, { runs: 100 });
  });
});

describe('R9 study: flashcards and practice exams', needs(STUDY), () => {
  test('flashcard decks refuse duplicates, review deterministically and survive serialization', () => {
    const today = 20_000;
    const deck = S.createDeck();
    const a = deck.add({ kind: 'qa', front: 'What is the synthetic constant k?', back: 'k is 7 in this synthetic set', source: 'notes', topicId: 'syn.topic' }, today);
    assert.equal(a.status, 'added');
    assert.equal(deck.add({ kind: 'qa', front: 'What is the synthetic constant k?', back: 'k is 7 in this synthetic set', source: 'notes', topicId: 'syn.topic' }, today).status, 'duplicate');
    deck.review(a.id, 'good', today);
    const copy = S.deserializeDeck(deck.serialize());
    assert.deepEqual(copy.cards(), deck.cards());
    assert.equal(copy.due(today + 1).length, 1);
    assert.equal(copy.due(today).length, 0);
  });

  test('the same bank, options and seed build the same paper and key; numbering is 1..n', () => {
    const bank = S.createQuestionBank(S.SYNTHETIC_QUESTIONS);
    const opts = { count: 5, seed: 'r9-seed-1' };
    const x = S.buildExam(bank, opts), y = S.buildExam(bank, opts);
    assert.deepEqual(x, y);
    assert.deepEqual(x.paper.questions.map((q: any) => q.number), x.paper.questions.map((_: unknown, i: number) => i + 1));
    assert.deepEqual(x.key.entries.map((e: any) => e.questionId), x.paper.questions.map((q: any) => q.questionId ?? q.id));
  });

  test('grading: an empty response set scores zero and marks every question unanswered; repeat grading is identical', async () => {
    const bank = S.createQuestionBank(S.SYNTHETIC_QUESTIONS);
    const { paper, key } = S.buildExam(bank, { count: 4, seed: 'r9-seed-2' });
    const g1 = await S.gradeExam(paper, key, {});
    const g2 = await S.gradeExam(paper, key, {});
    assert.deepEqual(g1, g2);
    const results = g1.results ?? g1.questions;
    assert.ok(results.every((r: any) => r.status === 'unanswered' && r.marks === 0));
  });
});
