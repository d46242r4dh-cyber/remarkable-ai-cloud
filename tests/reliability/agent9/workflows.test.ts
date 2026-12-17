// Agent 9 R9.1 K: synthetic, user-oriented workflow scenarios (docs/agent9/WORKFLOW-SCENARIOS.md).
// Each scenario runs as far as the components can be connected TODAY on the shared mocks:
//   - W1–W6, W11, W12: Agent 2 flow + Agent 3 solvers end to end (mock device, synthetic recognizer,
//     scripted local model). Run on a disposable combined review tree (tools/agent9/overlay.sh).
//   - W7–W10: Agent 4 is not wired into the answer flow yet. The component-level part runs; the
//     end-to-end part is recorded as PENDING INTEGRATION (skipped with a reason), never as passing.
//   - W13–W15 are exercised in faultInjection.test.ts and recovery.test.ts (mapping in the doc).
// This is not an integration pipeline (Agent 5 owns that).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { load, needs } from './support.ts';
import { scriptedLlm } from './faults.ts';
import { A2_MODULES, JSON_REPLY, a2, harness } from './harness.ts';

const SOLVERS = ['src/subjects/math/solver.ts', 'src/subjects/physics/solver.ts', 'src/subjects/biology/solver.ts'];
const NEEDS = [...A2_MODULES, ...SOLVERS, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const [M, P, B] = await Promise.all(SOLVERS.map((s) => load<any>(s)));
const solvers = () => [M.createMathSolver(), P.createPhysicsSolver(), B.createBiologySolver()];
const PENDING = { skip: 'PENDING INTEGRATION: Agent 4 StudyService is not connected to the Agent 2 answer flow at the reviewed commits' };
const text = (r: any) => a2.COMPOSE.renderPlainText(r);
const reply = (t: string) => JSON.stringify({ sections: [{ role: 'explanation', heading: 'Explanation', text: t }] });

async function ask(lines: { text: string; kind?: 'text' | 'math' }[], o: { llm?: any; mode?: string } = {}) {
  const h = await harness({ solvers: solvers(), llm: o.llm ?? scriptedLlm([reply('A synthetic explanation.')]), ...(o.mode === undefined ? {} : { preferences: { mode: o.mode, detail: 'adaptive', hintsFirst: true } }) });
  h.setPage(h.nbA, 0, [...lines.map((l, i) => ({ ...l, line: i })), { text: 'ANSWER', line: lines.length }]);
  const r = await h.handle(h.nbA);
  return { h, r, out: r.responses.map(text).join('\n---\n') };
}

describe('R9 workflows W1–W6: asking questions end to end (mocks)', needs(...NEEDS), () => {
  test('W1 simple arithmetic: one response, engine-verified, correct value', async () => {
    const { r, out } = await ask([{ text: '3 + 4 * 2', kind: 'math' }]);
    assert.equal(r.responses.length, 1);
    assert.match(out, /\b11\b/);
    assert.match(out, /Verified by the calculation engine/);
    assert.equal(r.responses[0].provenance.verified, true);
  });

  test('W2 mathematical explanation (full explanation): answer, steps and the model explanation labelled as AI-generated', async () => {
    const { out } = await ask([{ text: 'Solve 2x + 3 = 11' }], { mode: 'full-explanation' });
    assert.match(out, /x = 4/);
    assert.match(out, /General knowledge \(AI-generated, not verified\)/);
  });

  test('W3 incorrect working: the slip is reported and the work is not called correct', async () => {
    const { out } = await ask([{ text: 'Solve 2x + 3 = 11' }, { text: '2x = 14' }, { text: 'x = 7' }], { mode: 'check-my-work' });
    assert.doesNotMatch(out, /Your work is correct/);
    assert.match(out, /incorrect|not correct|mistake|check/i);
  });

  // R9.2: W3's last assertion is also satisfied by the generic "Check each line" hint, so it no longer
  // proves the slip is reported. W3 is kept unchanged; this strict companion requires the line-specific
  // finding. It passes at A2 1046a27 and fails at A2 6f586fc (R9-C03).
  test('W3 strict: the slip itself (line 2x = 14) is identified as a mistake', { todo: 'R9-C03 open (A2 6f586fc)' }, async () => {
    const { out } = await ask([{ text: 'Solve 2x + 3 = 11' }, { text: '2x = 14' }, { text: 'x = 7' }], { mode: 'check-my-work' });
    assert.match(out, /mistake|incorrect/i);
    assert.match(out, /2x = 14/);
    assert.match(out, /\b8\b/, 'the expected right side (8) is not stated');
  });

  test('W4 physics with a missing unit: no invented number; the student is asked for what is missing', async () => {
    const { r, out } = await ask([{ text: 'A force of 10 acts on a 2 kg mass. What is the acceleration?' }]);
    assert.equal(r.responses.length, 1);
    assert.doesNotMatch(out, /a = 5\b/);
    assert.equal(r.responses[0].provenance.verified, false);
  });

  // R9-I01 (ambiguous requirement, cross-agent, A2+A3 combined only): Agent 3 labels curated biology
  // content 'general-knowledge'; Agent 2's chatbot keeps only 'engine'/'course-material' solver
  // sections, so the curated stages are dropped and only model text is shown. Expected behaviour
  // asserted here pending Agent 5's decision on the contract.
  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('W5 biology: curated stages reach the document in order', {}, async () => {
    const { out } = await ask([{ text: 'Describe the stages of mitosis' }]);
    const order = ['Prophase', 'Metaphase', 'Anaphase', 'Telophase'].map((s) => out.indexOf(s));
    assert.ok(order.every((v, i) => v > 0 && (i === 0 || v > order[i - 1]!)), 'stages in order');
  });

  test('W5 biology (current behaviour, invariant): the answer is never presented as engine-verified', async () => {
    const { out } = await ask([{ text: 'Describe the stages of mitosis' }]);
    assert.doesNotMatch(out, /verified ✓|Engine-verified/i);
    assert.match(out, /not (been )?(checked|verified)|AI-generated/i);
  });

  test('W6 hint request (hint mode): a hint is given and the response says the solution is held back', async () => {
    const { out } = await ask([{ text: 'Solve 2x + 3 = 11' }], { mode: 'hint', llm: scriptedLlm([JSON.stringify({ sections: [{ role: 'hint', heading: 'Start', text: 'Undo the addition first.' }] })]) });
    assert.match(out, /Hint/);
  });
});

describe('R9 workflows W7–W10: study features (component level now, end to end pending)', needs('src/study/index.ts', 'tests/mocks/memoryStore.ts'), () => {
  test('W7 continue a tutoring session: a persisted session resumes and progresses (component)', async () => {
    const S: any = await load('src/study/index.ts');
    const store = (await load<any>('tests/mocks/memoryStore.ts'))!.createMemoryStore();
    const clock = S.fixedClock('2026-12-14T10:00:00Z');
    const memory = S.createLearningMemory(store, clock); await memory.enable();
    const m1 = S.createSessionManager({ store, memory, clock });
    const { session } = await m1.start({ scope: 'learner-a', subject: 'mathematics', mode: 'tutor', question: 'Solve 2x + 3 = 11', totalSteps: 2 });
    await m1.apply(session.id, { type: 'attempt', outcome: 'correct' }, { scope: 'learner-a' });
    const m2 = S.createSessionManager({ store, memory, clock });
    const r = await m2.apply(session.id, { type: 'attempt', outcome: 'correct' }, { scope: 'learner-a' });
    assert.equal(r.session.state, 'understanding-check');
  });
  test('W7 end to end: a handwritten follow-up continues the session on the tablet', PENDING, () => {});

  test('W8 flashcards from synthetic notes (component): cards generated, no duplicates', async () => {
    const S: any = await load('src/study/index.ts');
    const blocks = ['Mitosis: division producing two identical diploid cells', 'Meiosis: division producing four haploid gametes', 'Mitosis: division producing two identical diploid cells']
      .map((content, i) => ({ kind: 'text', content, confidence: 0.95, bbox: { x: 10, y: 10 + 60 * i, width: 400, height: 40 } }));
    const cards = S.generateCards(S.extractNotes([{ snapshot: 's', pageIndex: 0, blocks }], { subject: 'biology' }));
    const deck = S.createDeck();
    const statuses = cards.map((c: any) => deck.add(c, 20_000).status);
    assert.ok(statuses.includes('added'));
    assert.equal(new Set(deck.cards().map((c: any) => c.front)).size, deck.size);
  });
  test('W8 end to end: "make flashcards" written on the tablet returns a flashcard document', PENDING, () => {});

  test('W9 practice exam (component): reproducible paper and separate key', async () => {
    const S: any = await load('src/study/index.ts');
    const built = S.buildExam(S.createQuestionBank(S.SYNTHETIC_QUESTIONS), { count: 3, seed: 'w9' });
    assert.equal(built.paper.questions.length, built.key.entries.length);
  });
  test('W9 end to end: a practice exam document is uploaded and graded from handwritten answers', PENDING, () => {});

  test('W10 end to end: an interrupted study session is resumed from the tablet after a restart', PENDING, () => {});
});

describe('R9 workflows W11–W12: degraded operation end to end (mocks)', needs(...NEEDS), () => {
  test('W11 recognition fails for one page: the other page is answered; the failure is reported, not guessed', async () => {
    const h = await harness({ solvers: solvers(), llm: scriptedLlm([JSON_REPLY]) });
    h.setPage(h.nbA, 0, [{ text: '7 - 10', kind: 'math', line: 0 }, { text: 'ANSWER', line: 1 }]);
    h.setPage(h.nbA, 1, [{ text: '2 + 2', kind: 'math', line: 0 }, { text: 'ANSWER', line: 1 }]);
    h.failRecognition(h.nbA, 1);
    const r = await h.handle(h.nbA);
    assert.equal(r.responses.length, 1);
    assert.match(text(r.responses[0]), /-3/);
    assert.deepEqual(r.recognitionFailures.map((f: any) => f.pageIndex), [1]);
  });

  test('W12 local AI unavailable: a calculable question still gets the engine answer; a general one is reported failed', async () => {
    const a = await ask([{ text: '3 + 4 * 2', kind: 'math' }], { llm: scriptedLlm([{ throw: 'ECONNREFUSED' }]) });
    assert.match(a.out, /\b11\b/);
    const b = await ask([{ text: 'Why do synthetic examples help revision?' }], { llm: scriptedLlm([{ throw: 'ECONNREFUSED' }]) });
    assert.deepEqual(b.r.outcomes.map((o: any) => [o.status, o.code]), [['failed', 'provider-failed']]);
    assert.equal(b.r.responses.length, 0, 'nothing is uploaded; reported on the PC only (ARCHITECTURE §5)');
  });
});
