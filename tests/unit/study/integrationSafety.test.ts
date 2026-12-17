// Integration safety (study and tutoring integration): defects that would make it unsafe to connect
// the study layer to recognition (Agents 1/2) and reasoning results (Agent 3). Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { RecognizedBlock } from '../../../src/contracts/index.ts';
import { canonical, classifyMathsWork, createStudyEngine, evidenceFromSolverSignal, fixedClock, numbersIn, protectSolution, screenStrict, StudyError } from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { answerRequest, block } from '../../fixtures/study/notes.ts';
import { AGENT3_RECORDED } from '../../fixtures/study/agent3Recorded.ts';

const sec = (heading: string, text: string, role: string) => ({ heading, text, source: 'engine' as const, role });

describe('answer protection: decimal digits of every script (S6-G15b family)', () => {
  const question = 'Solve 3x + 2 = 14';
  const solution = protectSolution([sec('Answer', 'x = 4', 'final-answer'), sec('Step 1', 'Subtract 2 from both sides', 'step')], question);

  test('an answer written in Arabic-Indic, Devanagari, Bengali or Thai digits is withheld from solver hints', () => {
    for (const hint of ['x = ٤', 'x = ۴', 'x = ४', 'x = ৪', 'x = ๔', 'The answer is ٤.']) {
      assert.notEqual(screenStrict(hint, solution, 'solver'), null, hint);
    }
  });

  test('digits of other scripts are read as their values, so question numbers stay usable', () => {
    assert.deepEqual(numbersIn('x = ٤'), [4]);
    assert.deepEqual(numbersIn('१४ and ๒'), [14, 2]);
    assert.equal(canonical('٣x + ٢ = ١٤'), '3x + 2 = 14');
    assert.equal(screenStrict('Subtract ٢ from both sides first.', solution, 'solver'), null, 'a question number in another script is not an answer');
  });
});

describe('answer protection: number words above twenty and fraction words', () => {
  const cases: [string, string, string[]][] = [
    ['Solve x/5 = 6', 'x = 30', ['x is thirty', 'The answer is thirty.', 'x equals thirty', 'thirty']],
    ['Solve 3x = 1', 'x = 1/3', ['x is one third', 'x is a third', 'x is one-third']],
    ['Solve 4x = 3', 'x = 3/4', ['x is three quarters', 'x is three fourths', 'x is three-quarters']],
    ['Solve x/4 = 25', 'x = 100', ['x is a hundred', 'x is one hundred']],
    ['Solve x - 7 = 40', 'x = 47', ['x is forty-seven', 'The answer is forty seven.']],
  ];

  test('an answer written as a larger number word or a fraction word is withheld from solver and provider hints', () => {
    for (const [question, answer, hints] of cases) {
      const solution = protectSolution([sec('Answer', answer, 'final-answer')], question);
      for (const hint of hints) for (const origin of ['solver', 'provider'] as const) assert.notEqual(screenStrict(hint, solution, origin), null, `${origin}: ${hint}`);
    }
  });

  test('template wording that gives such a value is withheld too', () => {
    const solution = protectSolution([sec('Answer', 'x = 30', 'final-answer')], 'Solve x/5 = 6');
    assert.notEqual(screenStrict('It comes to thirty.', solution, 'template'), null);
  });

  test('compound number words and fractions are values; an ordinal on its own is not', () => {
    assert.ok(numbersIn('twenty-five').includes(25));
    assert.ok(numbersIn('forty seven').includes(47));
    assert.ok(numbersIn('a hundred').includes(100));
    assert.ok(numbersIn('three quarters').includes(0.75));
    assert.ok(numbersIn('two thirds').some((v) => Math.abs(v - 2 / 3) < 1e-9));
    assert.deepEqual(numbersIn('Look at the third line.'), []);
    const solution = protectSolution([sec('Answer', 'x = 4', 'final-answer')], 'Solve 3x + 2 = 14');
    assert.equal(screenStrict('Look at the third line of your working.', solution, 'solver'), null);
    assert.equal(screenStrict('Subtract two from both sides.', solution, 'solver'), null);
  });
});

const NOW = '2026-12-01T09:00:00Z';
const engine = (store = createMemoryStore()) => createStudyEngine({ store, clock: fixedClock(NOW) });
const needsClarification = (field: string) => (e: unknown) => e instanceof StudyError && e.code === 'NEEDS_CLARIFICATION' && e.field === field;
const LINEAR_FULL = AGENT3_RECORDED.linear.full;

describe('check-my-work: no claim that work was checked when no check was made', () => {
  test('a verified result with no check of the student work does not say the work is consistent', async () => {
    for (const solver of [{ sections: [{ heading: 'Answer', text: 'x = 4', source: 'engine' as const }], verified: true, warnings: [] }, LINEAR_FULL]) {
      const r = await engine().tutor(answerRequest('Solve 3x + 2 = 14', { mode: 'check-my-work' }), { mode: 'check-my-work', solver });
      const text = r.response.sections.map((s) => s.text).join('\n');
      assert.doesNotMatch(text, /consistent/i);
      assert.match(text, /could not be checked/i);
    }
  });
});

describe('recognition uncertainty: unreliable readings get a clarification request, not tutoring', () => {
  const q = (...blocks: RecognizedBlock[]) => answerRequest('unused', { question: blocks, mode: 'hint' });

  test('a material low-confidence block (math, digits or symbols) stops tutoring before any solver or model use', async () => {
    const llm = createStubLlm(() => 'Think about inverse operations.');
    const e = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW), llm });
    for (const request of [q(block('Solve 3x + 2 = 14', 'math', 0.4)), q(block('Solve for x:', 'text', 0.95), block('3x + 2 = 1?', 'text', 0.5)), q(block('Solve 3x + 2 = 14', 'math', 0.95), block('[unreadable]', 'text', 0))]) {
      await assert.rejects(e.tutor(request, { mode: 'hint', solver: LINEAR_FULL, signal: new AbortController().signal }), needsClarification('request.question'));
    }
    assert.equal(llm.calls.length, 0, 'no model call for an unreliable question');
  });

  test('when most of the question is uncertain it needs clarification even without symbols', async () => {
    await assert.rejects(engine().tutor(q(block('Explain how osmosis works', 'text', 0.5)), { mode: 'hint' }), needsClarification('request.question'));
  });

  test('an incomplete or empty question needs clarification even at full confidence', async () => {
    await assert.rejects(engine().tutor(q(block('Simplify 3x +', 'math', 0.99)), { mode: 'hint' }), needsClarification('request.question'));
    await assert.rejects(engine().tutor(q(), { mode: 'hint' }), needsClarification('request.question'));
  });

  test('a low-confidence word that carries no value is answered, with a warning', async () => {
    const r = await engine().tutor(q(block('Homework', 'text', 0.95), block('Solve 3x + 2 = 14', 'math', 0.95), block('show your working', 'text', 0.5), block('neatly', 'text', 0.95)), { mode: 'hint', solver: LINEAR_FULL });
    assert.ok(r.response.sections.length > 0);
    assert.ok(r.response.warnings.some((w) => /low confidence/i.test(w)), JSON.stringify(r.response.warnings));
  });

  test('no tutoring session starts on a question that needs clarification, and nothing is stored', async () => {
    const store = createMemoryStore();
    const e = engine(store);
    await e.memory.enable();
    await assert.rejects(e.startSession(q(block('Solve 3x + 2 = 14', 'math', 0.4)), { mode: 'tutor', scope: 'learner-a', solver: LINEAR_FULL }), needsClarification('request.question'));
    assert.deepEqual(await e.memory.events('learner-a'), []);
    assert.equal((await e.sessions.list('learner-a')).length, 0);
  });

  test('a session on an answerable but not certain reading is temporary: attempts are never written to learning memory', async () => {
    const e = engine();
    await e.memory.enable();
    // The wording identifies a curriculum topic, so a confirmed attempt on it would be recorded.
    const started = await e.startSession(q(block('Solve the linear equation 3x + 2 = 14', 'math', 0.7)), { mode: 'tutor', scope: 'learner-a', solver: LINEAR_FULL });
    assert.equal(started.persisted, false);
    assert.ok(started.warnings.some((w) => /low confidence/i.test(w) && /not saved/i.test(w)), JSON.stringify(started.warnings));
    const turn = await e.sessionTurn(started.session.id, { type: 'attempt', outcome: 'incorrect', mistake: 'calculation' }, { scope: 'learner-a' });
    assert.equal(turn.persisted, false);
    assert.deepEqual(await e.memory.events('learner-a'), []);
  });

  test('an attempt whose reading is uncertain is not judged, not counted and not recorded', async () => {
    const e = engine();
    await e.memory.enable();
    const started = await e.startSession(answerRequest('Solve the linear equation 3x + 2 = 14', { mode: 'tutor' }), { mode: 'tutor', scope: 'learner-a', solver: LINEAR_FULL });
    assert.equal(started.persisted, true);
    for (const event of [{ type: 'attempt', outcome: 'incorrect', mistake: 'calculation', certainty: 'uncertain' }, { type: 'attempt', outcome: 'correct', certainty: 'uncertain' }] as const) {
      await assert.rejects(e.sessionTurn(started.session.id, event, { scope: 'learner-a' }), needsClarification('session event.certainty'));
    }
    assert.equal((await e.sessions.get(started.session.id, 'learner-a'))!.attempts, 0);
    assert.deepEqual(await e.memory.events('learner-a'), []);
    const confirmed = await e.sessionTurn(started.session.id, { type: 'attempt', outcome: 'incorrect', mistake: 'calculation', certainty: 'confirmed' }, { scope: 'learner-a' });
    assert.equal(confirmed.session.attempts, 1);
    assert.equal((await e.memory.events('learner-a')).length, 1, 'a confirmed attempt is recorded as before');
    await assert.rejects(e.sessionTurn(started.session.id, { type: 'attempt', outcome: 'correct', certainty: 'maybe' } as never, { scope: 'learner-a' }), (err: unknown) => err instanceof StudyError && err.code === 'INVALID_INPUT');
  });
});

describe('Agent 3 learning signals: only results about the student\'s own work count (recorded bdbf998 signals)', () => {
  const ctx = (topicId: string) => ({ topicId, at: NOW, hintsUsed: 0, activity: 'practice' as const, catalogue: [] });

  test('a wording-match ("suspected") finding is not counted as a mistake', () => {
    const r = evidenceFromSolverSignal(AGENT3_RECORDED.antibiotics.signal, ctx('bio.microbes'));
    assert.equal(r.evidence, null);
    assert.ok(r.review.some((x) => /not proven/i.test(x)), JSON.stringify(r.review));
  });

  test('a question the solver answered by itself ("solved") is not evidence about the student', () => {
    for (const id of ['linear', 'cart', 'punnett'] as const) assert.equal(evidenceFromSolverSignal(AGENT3_RECORDED[id].signal, ctx('mx.linear')).evidence, null, id);
  });

  test('checked student work still counts: a proven mistake, a value proven wrong and verified correct work', () => {
    const wrong = evidenceFromSolverSignal(AGENT3_RECORDED.workWrong.signal, ctx('mx.linear')).evidence!;
    assert.equal(wrong.outcome, 'incorrect');
    assert.deepEqual(wrong.errors, ['calculation']);
    assert.equal(wrong.certainty, 'confirmed');
    assert.equal(evidenceFromSolverSignal(AGENT3_RECORDED.resultantWrong.signal, ctx('px.vectors')).evidence!.outcome, 'incorrect');
    assert.equal(evidenceFromSolverSignal(AGENT3_RECORDED.workRight.signal, ctx('mx.linear')).evidence!.outcome, 'correct');
  });

  test('genuine signals are not rejected: up to 24 biology misconceptions and the newer maths mistake patterns', () => {
    const many = { ...AGENT3_RECORDED.antibiotics.signal, misconceptions: Array.from({ length: 24 }, () => ({ issue: 'Antibiotics act on bacteria, not viruses.', confidence: 'likely' })) };
    assert.doesNotThrow(() => evidenceFromSolverSignal(many, ctx('bio.microbes')));
    const c = classifyMathsWork(AGENT3_RECORDED.workWrong.signal, ['term-moved-without-sign-change', 'incorrect-differentiation', 'incorrect-integration'] as never);
    assert.equal(c.review, true);
    assert.ok(c.explanations.some((x) => /not classified/i.test(x)), JSON.stringify(c.explanations));
  });
});
