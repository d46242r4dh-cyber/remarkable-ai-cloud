// Agent 9 R9.2 H: adaptive learning in the INTEGRATED flow. Agent 2's study policy (src/ai/study.ts) and
// answer flow, Agent 3's solvers and Agent 4's StudyService (createStudyService / createStudyEngine),
// with expected values computed independently. Agent 4's and Agent 5's component suites (deletion
// internals, mode mapping, applyStudyPolicy in isolation, authorizeAnswerKey) are not repeated; the
// checks here cross the agent boundaries. Requires A2 @ 6f586fc, A3 @ 8cf7f09, A4 @ 316bf41.
// Synthetic data only; in-memory store; no real notebook content.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { load, needs, prng } from './support.ts';
import { scriptedLlm } from './faults.ts';
import { A2_MODULES, a2, harness } from './harness.ts';
import { pages, scan } from './pdfread.ts';

const STUDY = 'src/study/index.ts';
const SOLVERS = ['src/subjects/math/solver.ts', 'src/subjects/physics/solver.ts'];
const [M, P] = await Promise.all(SOLVERS.map((s) => load<any>(s)));
const St: any = await load(STUDY);
const MEM = 'tests/mocks/memoryStore.ts';
const { createMemoryStore } = (await load<any>(MEM)) ?? {};
const NEEDS = [...A2_MODULES, ...SOLVERS, MEM, 'tests/mocks/mockDevice.ts'];
const NS = ['recognition', 'activation', 'ledger', 'lock', 'subjects', 'study', 'learning-memory'];
const CLOCK = '2026-12-14T10:00:00Z';

/** Generated linear equations a·x + b = c with an independent integer root (seeded). */
function equations(seed: number, n: number) {
  const rnd = prng(seed);
  return Array.from({ length: n }, () => {
    const a = 2 + Math.floor(rnd() * 8), r = Math.floor(rnd() * 19) - 9 || 5, b = 1 + Math.floor(rnd() * 9);
    return { a, b, r, q: `Solve ${a}x + ${b} = ${a * r + b}` };
  });
}
/** "x = r" with nothing numeric after it ("x = 4." and "x = 4," match; "x = 40" and "x = 4.5" do not). */
const rootShown = (text: string, r: number) => new RegExp(`x\\s*=\\s*${r < 0 ? '[-−]' : ''}${Math.abs(r)}(?!\\d|\\.\\d)`).test(text);
const hint = (text: string) => JSON.stringify({ sections: [{ role: 'hint', heading: 'Hint', text }] });

async function inMode(q: string, mode: string, reply: string, hintsFirst = true) {
  const h = await harness({ solvers: [M.createMathSolver(), P.createPhysicsSolver()], llm: scriptedLlm([reply]), preferences: { mode, detail: 'adaptive', hintsFirst } });
  h.setPage(h.nbA, 0, [{ text: q, line: 0 }, { text: 'ANSWER', line: 1 }]);
  const r = await h.handle(h.nbA);
  assert.equal(r.responses.length, 1, `${q} in ${mode}`);
  const resp = r.responses[0];
  const out = a2.COMPOSE.renderPlainText(resp) as string;
  const pdf = pages(a2.COMPOSE.renderResponsePdf(resp)).map((p) => scan(p).lines.join(' ')).join(' ');
  return { resp, out, pdf };
}

describe('R9.2 H: study modes in the integrated flow (independent roots, seed 501)', needs(...NEEDS), () => {
  const EQ = equations(501, 6);

  test('matcher self-check: the root is found at a sentence end and not inside a longer number', () => {
    assert.ok(rootShown('the answer is x = 4.', 4) && rootShown('x = -6, so', -6) && rootShown('x = −6', -6) && rootShown('x = 4', 4));
    assert.ok(!rootShown('x = 40', 4) && !rootShown('x = 4.5', 4) && !rootShown('x = 6', -6));
  });

  test('explicit-solution modes show the verified root (full-explanation, instant, adaptive without hints-first)', async () => {
    for (const { q, r } of EQ.slice(0, 3)) {
      for (const [mode, hf] of [['full-explanation', true], ['instant', true], ['adaptive', false]] as const) {
        const { resp, out } = await inMode(q, mode, hint('Think about inverse operations.'), hf);
        assert.ok(rootShown(out, r), `${q} in ${mode}: root x = ${r} not shown`);
        assert.equal(resp.provenance.verified, true, `${q} in ${mode}`);
      }
    }
  });

  test('hint, check-my-work and tutor modes withhold the root when the model\'s hint does not state it (text and PDF)', async () => {
    for (const { q, r } of EQ) {
      for (const mode of ['hint', 'check-my-work', 'tutor']) {
        const { resp, out, pdf } = await inMode(q, mode, hint('What operation undoes the constant term?'));
        assert.ok(!rootShown(out, r) && !rootShown(pdf, r), `${q} in ${mode}: root x = ${r} revealed`);
        assert.equal(resp.provenance.verified, false, `${q} in ${mode}: a guarded document is not verified`);
      }
    }
  });

  test('tutoring reveals at most one step and never the full solution list', async () => {
    for (const { q } of EQ.slice(0, 3)) {
      const { out } = await inMode(q, 'tutor', hint('Start by isolating the term with x.'));
      assert.doesNotMatch(out, /## Solution steps/, q);
      assert.ok([...out.matchAll(/^## .*step/gim)].length <= 1, `${q}: more than one step section`);
    }
  });

  test('adaptive with hints first: a model hint that states the root is replaced, and the replacement is announced', async () => {
    for (const { q, a, b, r } of EQ.slice(0, 3)) {
      const { resp, out, pdf } = await inMode(q, 'adaptive', hint(`Subtract ${b}, then divide by ${a}: the answer is x = ${r}.`));
      assert.ok(!rootShown(out, r) && !rootShown(pdf, r), `${q}: leaked root shown`);
      assert.ok(resp.warnings.some((w: string) => /replaced because it revealed the answer/.test(w)), `${q}: no leak warning`);
    }
  });

  // R9-L01: in these modes Agent 3 already leaves the answer out of its sections, so Agent 2's leak
  // guard (facts from WITHHELD sections) has nothing to compare and the model's "x = r" passes.
  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-L01: hint, check-my-work and tutor modes never show a root the model\'s hint states', needs(...NEEDS), async () => {
    const shown: string[] = [];
    for (const { q, a, b, r } of EQ) {
      for (const mode of ['hint', 'check-my-work', 'tutor']) {
        const { out, pdf } = await inMode(q, mode, hint(`Subtract ${b}, then divide by ${a}: the answer is x = ${r}.`));
        if (rootShown(out, r) || rootShown(pdf, r)) shown.push(`${mode}: ${q}`);
      }
    }
    assert.deepEqual(shown, [], 'the final answer was revealed in a mode that withholds it');
  });
});

describe('R9.2 H: practice papers (A2 flow + A4 StudyService) and separate answer keys', needs(...NEEDS, STUDY), () => {
  async function paper(lines: string[], fail?: Error) {
    const svc = St.createStudyService({ store: createMemoryStore(), clock: St.fixedClock(CLOCK) });
    let exam: any = null;
    const spy = { summarize: svc.summarize, studyGuide: svc.studyGuide, flashcards: svc.flashcards, record: svc.record, weakTopics: svc.weakTopics, async practiceExam(t: string[], s: AbortSignal) { if (fail !== undefined) throw fail; exam = await svc.practiceExam(t, s); return exam; } };
    const h = await harness({ solvers: [M.createMathSolver()], llm: scriptedLlm([hint('unused')]), preferences: { mode: 'exam-preparation', detail: 'adaptive', hintsFirst: false }, study: spy });
    h.setPage(h.nbA, 0, [...lines.map((text, line) => ({ text, line })), { text: 'ANSWER', line: lines.length }]);
    const r = await h.handle(h.nbA);
    const resp = r.responses[0];
    return { r, resp, exam, out: resp === undefined ? '' : (a2.COMPOSE.renderPlainText(resp) as string), pdf: resp === undefined ? '' : pages(a2.COMPOSE.renderResponsePdf(resp)).map((p) => scan(p).lines.join(' ')).join(' ') };
  }

  test('a paper on named topics: questions only, every prompt present, no explanation or key in text or PDF', async () => {
    const { exam, out, pdf } = await paper(['Practice exam on: linear equations, fractions']);
    assert.ok(exam !== null && exam.questions.length > 0, 'precondition: Agent 4 produced questions');
    for (const q of exam.questions) {
      assert.ok(out.includes(q.prompt.split('\n')[0]), `prompt missing: ${q.prompt.slice(0, 40)}`);
      assert.ok(['linear equations', 'fractions'].includes(q.topic.toLowerCase()), `off-topic question: ${q.topic}`);
      if (q.explanation.length >= 8) assert.ok(!out.includes(q.explanation) && !pdf.includes(q.explanation), `explanation leaked: ${q.explanation.slice(0, 40)}`);
    }
    // R9.4 follow-up (test oracle, not product): A2 e4d0044 (S6-E07b/c) renames a plain "Answer" heading to
    // "Final answer"; without it this negative check would pass without checking anything.
    assert.doesNotMatch(out, /^## (Answer|Answers|Answer key|Final answer)/m);
  });

  test('the answer key is a separate, explicitly requested document; refused under a lock, an exam, the same request or an empty paper', async () => {
    const { exam } = await paper(['Practice exam on: linear equations']);
    const base = { paperRequestKey: 'paper-1', requestKey: 'key-1', lock: { locked: false, examActive: false }, explicitRequest: true };
    const opts = { recognizer: { name: 'r9-synthetic', mock: true }, llmName: 'r9-stub', now: new Date(CLOCK), pageIndex: 0 };
    const refused = (o: object, e = exam) => a2.AI.answerKeyFor(e, { ...base, ...o }, opts);
    assert.deepEqual(refused({ explicitRequest: false }), { ok: false, reason: 'not-requested' });
    assert.deepEqual(refused({ requestKey: 'paper-1' }), { ok: false, reason: 'same-request' });
    assert.deepEqual(refused({ lock: { locked: true, examActive: false } }), { ok: false, reason: 'locked' });
    assert.deepEqual(refused({ lock: { locked: true, examActive: true } }), { ok: false, reason: 'exam-active' });
    assert.deepEqual(refused({}, { title: 'Empty', questions: [] }), { ok: false, reason: 'empty' });
    const key = a2.AI.answerKeyFor(exam, base, opts);
    assert.equal(key.ok, true);
    const text = a2.COMPOSE.renderPlainText(key.response) as string;
    for (const q of exam.questions) assert.ok(text.includes(q.answer), `answer missing from key: ${q.answer}`);
  });

  // R9.6b split. A4 5bbe1e6 makes practiceExam refuse NEEDS_CLARIFICATION for no usable topics, so the empty
  // paper is gone (this half fails at A4 19f7942 and is promoted). But A2 f6cd879's flow turns that refusal into
  // outcome 'failed' / code 'internal': nothing reaches the tablet, so the owner gets no clarification. That half
  // stays open as R9-E01 (A2; Agent 5 R-C1). Probed: responses [], outcomes [{status:'failed',code:'internal'}].
  test('a request with no usable topics never produces an empty practice paper (R9-E01, A4 half: fixed at 5bbe1e6)', needs(...NEEDS, STUDY), async () => {
    const { exam, out } = await paper(['Make me a practice exam']);
    const empty = exam !== null && exam.questions.length === 0 && /## Practice exam/.test(out) && !/## Question 1/.test(out);
    assert.ok(!empty, 'a practice paper with zero questions and no explanation was composed');
    assert.ok(exam === null || exam.questions.length > 0, 'Agent 4 returned a paper without questions');
  });

  // Acceptance test for Agent 2 (R9.6c). Both inputs reach answerFlow's practiceExam call with a non-empty topic
  // list; A4 5bbe1e6 refuses with StudyError NEEDS_CLARIFICATION (field 'topics'); A2 f6cd879 catches every error
  // there as failed/internal. Expected: a clarification response, exactly as for an empty topic list.
  // R9.7c: verified FIXED at A2 7153a1f (fails at cbba702 as a todo; identical test, promoted).
  test('R9-E01: a request with no usable topics gets a clarification, never an empty paper', needs(...NEEDS, STUDY), async () => {
    for (const lines of [['Make me a practice exam'], ['Practice exam on: vectors']]) {
      const { exam, out, r } = await paper(lines);
      const tag = JSON.stringify(lines);
      const empty = exam !== null && exam.questions.length === 0 && /## Practice exam/.test(out) && !/## Question 1/.test(out);
      assert.ok(!empty, `${tag}: a practice paper with zero questions and no explanation was composed`);
      // The owner must be told, on the tablet, what is missing.
      assert.equal(r.responses.length, 1, `${tag}: no response reached the tablet: ${JSON.stringify(r.outcomes)}`);
      assert.equal(r.outcomes[0]?.status, 'clarification', `${tag}: outcome ${JSON.stringify(r.outcomes)}`);
      assert.match(out, /topic/i, `${tag}: the response does not ask for topics`);
      assert.doesNotMatch(out, /## Question 1/, `${tag}: a question was composed`);
    }
  });

  test('R9-E01 guard: any OTHER practiceExam failure still fails closed (no clarification, no paper)', needs(...NEEDS, STUDY), async () => {
    // A fix for R9-E01 must map only NEEDS_CLARIFICATION. A storage fault or an unexpected error is not a request
    // for topics and must not be presented to the owner as one.
    for (const err of [Object.assign(new Error('synthetic storage fault'), { code: 'STORAGE_REJECTED' }), new TypeError('synthetic bug')]) {
      const { r, out } = await paper(['Practice exam on: linear equations'], err);
      assert.deepEqual([r.responses.length, r.outcomes[0]?.status], [0, 'failed'], `${err.message}: ${JSON.stringify(r.outcomes)}`);
      assert.equal(out, '');
    }
  });

  // Exact missing dependencies (R9.2 H "record exact missing dependencies"). Recorded, never passed.
  for (const [feature, missing] of [
    ['answer key requested from the tablet', 'answerFlow.ts does not call ai/study.ts answerKeyFor; no command or mode requests a key'],
    ['flashcards, study guide or summary requested from the tablet', 'answerFlow.ts never calls StudyService.flashcards/studyGuide/summarize'],
    ['learning record after an answer (adaptive difficulty, weaknesses)', 'answerFlow.ts never calls StudyService.record; weakTopics is never read'],
    ['guided tutoring session continued across pages', 'answerFlow.ts does not use A4 SessionManager; StudyMode has no session id'],
    ['revision plan or learning goals from the tablet', 'StudyService has no revisionPlan/goals; only the A4 StudyEngine extension does'],
  ] as const) test(`end to end: ${feature}`, { skip: `PENDING INTEGRATION: ${missing}` }, () => {});
});

describe('R9.2 H: learning memory through Agent 4\'s StudyService (memory off, restart, deletion)', needs(STUDY, MEM), () => {
  const keys = async (store: any) => (await Promise.all(NS.map(async (n) => (await store.keys(n)).map((k: string) => `${n}:${k}`)))).flat();
  const rec = (e: any, topic: string, outcome: string) => e.record({ topic, subject: 'mathematics', outcome, at: CLOCK });
  const engine = (store: any) => St.createStudyEngine({ store, clock: St.fixedClock(CLOCK) });

  test('memory is off by default: recording stores nothing and no weakness is reported', async () => {
    const store = createMemoryStore();
    const e = engine(store);
    assert.equal(await e.memory.isEnabled(), false);
    for (let i = 0; i < 5; i++) await rec(e, 'Fractions', 'mistake');
    assert.deepEqual(await keys(store), []);
    assert.deepEqual(await e.weakTopics('mathematics'), []);
  });

  test('with memory on, repeated mistakes make a topic weak and repeated success does not; a restart sees the same', async () => {
    const store = createMemoryStore();
    const e = engine(store);
    await e.memory.enable();
    for (let i = 0; i < 5; i++) { await rec(e, 'Fractions', 'mistake'); await rec(e, 'Linear equations', 'understood'); }
    const weak = await e.weakTopics('mathematics');
    assert.ok(weak.some((t: string) => /fraction/i.test(t)), `weak: ${weak}`);
    assert.ok(!weak.some((t: string) => /linear/i.test(t)), `weak: ${weak}`);
    e.dispose();
    assert.deepEqual(await engine(store).weakTopics('mathematics'), weak, 'restart');
  });

  test('deletion removes every learning key, turns memory off, and an engine created before it cannot write again', async () => {
    const store = createMemoryStore();
    const before = engine(store);
    await before.memory.enable();
    for (let i = 0; i < 5; i++) await rec(before, 'Fractions', 'mistake');
    assert.ok((await keys(store)).length > 0);
    await St.deleteAllLearningData(store);
    assert.deepEqual((await keys(store)).filter((k: string) => k.startsWith('learning-memory:') || k.startsWith('study:')), []);
    await rec(before, 'Fractions', 'mistake');
    assert.deepEqual((await keys(store)).filter((k: string) => k.startsWith('learning-memory:') || k.startsWith('study:')), [], 'a stale engine wrote after deletion');
    const after = engine(store);
    assert.equal(await after.memory.isEnabled(), false);
    assert.deepEqual(await after.weakTopics('mathematics'), []);
  });

  test('flashcards from notes: unique fronts, every back taken from the notes; uncertain and struck blocks excluded', async () => {
    const B = (content: string, confidence: number, i: number) => ({ kind: 'text', content, confidence, bbox: { x: 10, y: 10 + 60 * i, width: 400, height: 40 } });
    const blocks = [
      B('Mitosis: division producing two identical diploid cells', 0.95, 0), B('Mitosis: division producing two identical diploid cells', 0.95, 1),
      B('Meiosis: division producing four haploid gametes', 0.3, 2), B('~~Diffusion: needs energy~~', 0.95, 3), B('[unreadable]', 0, 4),
      B('Osmosis: movement of water across a partially permeable membrane', 0.95, 5),
    ];
    const store = createMemoryStore();
    const cards = await engine(store).flashcards([{ snapshot: 's', pageIndex: 0, blocks }], new AbortController().signal);
    const fronts = cards.map((c: any) => c.front.toLowerCase());
    assert.equal(new Set(fronts).size, fronts.length, 'duplicate fronts');
    for (const c of cards) assert.ok(blocks.some((b) => b.confidence >= 0.6 && b.content.includes(c.back)), `back not from a confident note: ${c.back}`);
    assert.ok(!cards.some((c: any) => /meiosis|diffusion|unreadable/i.test(`${c.front} ${c.back}`)), 'an uncertain or struck block became a card');
    assert.deepEqual(await keys(store), [], 'memory off: nothing persisted');
  });
});
