// Curriculum topics for questions that matched none (production readiness batch).
//
// A question without a curriculum topic is excluded from learning evidence: a session attempt is recorded only under
// a topic. Before this batch, "Solve 3x + 2 = 14" matched no topic, and neither did any question whose topic word ended
// a sentence ("Find the net force.") or was plural ("What do enzymes do?"). These tests cover:
// - keyword matching that reads sentence punctuation and plural forms;
// - the form of a bare equation, expression or physics formula;
// - Agent 3's signal topic;
// - the fail-safe cases (no topic when the evidence is missing, ambiguous or contradictory);
// - the engine recording a bare equation's attempt.
// Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createCurriculum } from '../../../src/study/curriculum.ts';
import { SYNTHETIC_COURSES } from '../../../src/study/curricula.synthetic.ts';
import { questionForms, resolveQuestionTopic } from '../../../src/study/questionTopics.ts';
import { createStudyEngine, evidenceFromSolverSignal, fixedClock } from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { answerRequest } from '../../fixtures/study/notes.ts';
import { AGENT3_RECORDED } from '../../fixtures/study/agent3Recorded.ts';

const curriculum = createCurriculum(SYNTHETIC_COURSES);
const top = (text: string, subject: 'mathematics' | 'physics' | 'biology') => curriculum.identifyTopics(text, subject, 1)[0]?.topicId ?? null;
const topicOf = (text: string, subject: 'mathematics' | 'physics' | 'biology' | 'general', solverSignal?: unknown) =>
  resolveQuestionTopic(curriculum, text, subject, solverSignal === undefined ? {} : { solverSignal });

describe('keyword matching reads sentence punctuation and plurals', () => {
  test('a keyword at the end of a sentence matches', () => {
    assert.equal(top('A 5 kg cart accelerates at 2 m/s^2. Find the net force.', 'physics'), 'physics.forces');
    assert.equal(top('A car goes from 0 to 20 m/s in 4 s. Find its acceleration.', 'physics'), 'physics.kinematics');
    assert.equal(top('What is a catalyst?', 'biology'), 'bio12.enzymes');
  });

  test('a plural form of a keyword matches', () => {
    assert.equal(top('What do enzymes do?', 'biology'), 'bio12.enzymes');
    assert.equal(top('How do cells divide?', 'biology'), 'bio11.cell-structure');
    assert.equal(top('Describe the role of ribosomes.', 'biology'), 'bio11.cell-structure');
    assert.equal(top('What forces act on a falling ball?', 'physics'), 'physics.forces');
    const linear = curriculum.identifyTopics('Solve these linear equations: 2x = 8', 'mathematics', 1)[0]!;
    assert.equal(linear.topicId, 'math.linear-equations');
    assert.ok(linear.matched.includes('linear equation'), 'the two-word keyword matches its plural');
  });

  test('other words still do not match: prefixes, other endings, decimals', () => {
    assert.equal(top('The workshop starts at 9.', 'physics'), null);
    assert.equal(top('The cellar is cold.', 'biology'), null);
    assert.equal(top('Find x when x = 0.5', 'mathematics'), null);
  });

  test('a keyword listed with its plural counts once for the same word', () => {
    // The synthetic arithmetic topic lists both "fraction" and "fractions".
    const m = curriculum.identifyTopics('Add these fractions', 'mathematics', 1)[0]!;
    assert.deepEqual([m.topicId, m.score, m.matched.length], ['math.arithmetic', 1, 1]);
    assert.equal(curriculum.identifyTopics('One fraction, then two fractions', 'mathematics', 1)[0]!.score, 2, 'two different words');
  });

  test("instructions about the student's own work name no topic; the physics term still does", () => {
    // "Show your work" named Work and energy before this batch; "Work out the acceleration." did too (a tie on id order).
    for (const t of ['Show your work.', 'Show your work', 'Show all working.', 'Show your working out.', 'Check my work:', 'Work it out.', 'Mark my work please'] as const) {
      assert.equal(top(t, 'physics'), null, t);
    }
    assert.equal(top('A car goes from 0 to 20 m/s in 4 s. Work out the acceleration.', 'physics'), 'physics.kinematics');
    assert.equal(top('Find the force. Show your work.', 'physics'), 'physics.forces');
    const cart = resolveQuestionTopic(curriculum, 'Check my work: F = ma, m = 5 kg, a = 2 m/s^2', 'physics');
    assert.deepEqual([cart.topicId, cart.sources], ['physics.forces', ['question-form']]);
    for (const t of ['Calculate the work done in lifting the box.', 'Show that the work done is 20 J.', 'Show the work done on the box.', 'Show the work needed to lift the box.', 'Show your work done against friction',
      'How much work is needed?'] as const) {
      assert.equal(top(t, 'physics'), 'physics.energy', t);
    }
  });
});

describe('the form of a question names its topic when its words do not', () => {
  test('bare equations and expressions', () => {
    const cases: [string, string][] = [
      ['Solve 3x + 2 = 14', 'math.linear-equations'], ['3x + 2 = 14', 'math.linear-equations'], ['2(x - 3) = 8', 'math.linear-equations'],
      ['x/4 = 3', 'math.linear-equations'], ['Solve x + y = 10 and x - y = 4', 'math.linear-equations'],
      ['Solve x² − 5x + 6 = 0', 'math.quadratics'], ['x^2 + 3x - 4 = 0', 'math.quadratics'], ['Factorise x^2 + 5x + 6', 'math.quadratics'],
      ['Evaluate 3/4 + 1/6', 'math.arithmetic'], ['2 + 3 × 4', 'math.arithmetic'], ['(8 - 2) ÷ 3', 'math.arithmetic'],
      ['Find x if sin x = 0.5', 'math.trigonometry'], ['tan 45°', 'math.trigonometry'],
    ];
    for (const [text, topicId] of cases) {
      const r = topicOf(text, 'mathematics');
      assert.deepEqual([r.topicId, r.sources, r.reason], [topicId, ['question-form'], 'matched'], text);
    }
  });

  test('physics formulas and units', () => {
    const cases: [string, string][] = [
      ['F = ma, m = 5 kg, a = 2 m/s^2', 'physics.forces'], ['V = IR, I = 2 A, R = 3 Ω', 'physics.circuits'],
      ['A car goes from 0 to 20 m/s in 4 s. Find a.', 'physics.kinematics'], ['v = u + at, u = 0, a = 3 m/s^2, t = 4 s', 'physics.kinematics'],
      ['Ek = 1/2 m v^2, m = 2 kg, v = 3 m/s', 'physics.energy'],
    ];
    for (const [text, topicId] of cases) {
      const r = topicOf(text, 'physics');
      assert.deepEqual([r.topicId, r.sources], [topicId, ['question-form']], text);
    }
  });

  test('the words of the question keep priority over its form', () => {
    const r = topicOf('Use the quadratic formula on 3x + 2 = 14', 'mathematics');
    assert.deepEqual([r.topicId, r.sources], ['math.quadratics', ['question-keywords']]);
  });

  test('no topic for forms the curriculum does not cover, ambiguous units, other subjects or plain text', () => {
    for (const [text, subject] of [['x^3 - 1 = 0', 'mathematics'], ['Simplify 3x + 2x', 'mathematics'], ['Aa x Aa. What proportion are aa?', 'biology'],
      ['Hello there', 'mathematics'], ['3x + 2 = 14', 'biology'], ['3x + 2 = 14', 'general']] as const) {
      const r = topicOf(text, subject);
      assert.deepEqual([r.topicId, r.sources, r.reason], [null, [], 'no-match'], `${subject}: ${text}`);
    }
    const units = topicOf('m = 5 kg, v = 3 m/s', 'physics');
    assert.deepEqual([units.topicId, units.reason], [null, 'ambiguous'], 'mass (forces) and velocity (kinematics) weigh the same');
  });

  test('forms that only look linear give no form: products, denominators, roots, logarithms, function notation', () => {
    for (const text of ['x(x + 1) = 6', '(x + 1)(x - 2) = 0', 'x*x = 4', '(x + 1)x = 2', '1/x = 2', '3/(x + 1) = 1', '√x = 3', 'sqrt(x) = 3', 'log x = 2',
      'If f(x) = 2x + 1, find f(3)', 'Solve 2x + 3y = 12', 'Solve |x - 3| = 5', 'x^n = 8']) {
      assert.deepEqual(questionForms(text, 'mathematics'), [], text);
      assert.equal(topicOf(text, 'mathematics').topicId, null, text);
    }
    assert.deepEqual(questionForms('Calculate 2^10', 'mathematics').map((f) => f.form), ['arithmetic']);
    assert.deepEqual(questionForms('P = IV, I = 2 A', 'physics').map((f) => f.phrase), ['current'], 'units only when no listed formula matches');
    assert.deepEqual(questionForms('Solve 3x + 2 = 14', 'physics'), [], 'maths forms are read for mathematics requests only');
  });

  test('forms are recognised without evaluating anything', () => {
    assert.deepEqual(questionForms('Solve 3x + 2 = 14', 'mathematics').map((f) => f.form), ['linear-equation']);
    assert.deepEqual(questionForms('Solve x² − 5x + 6 = 0', 'mathematics').map((f) => f.form), ['quadratic']);
    assert.deepEqual(questionForms('x^3 - 1 = 0', 'mathematics'), []);
    assert.deepEqual(questionForms(`${'1 + '.repeat(5_000)}1`, 'mathematics').map((f) => f.form), ['arithmetic'], 'bounded input');
  });
});

describe("Agent 3's signal topic", () => {
  test('a recorded signal names the topic when the question does not', () => {
    const linear = topicOf('Please do this one', 'mathematics', AGENT3_RECORDED.linear.signal);
    assert.deepEqual([linear.topicId, linear.sources], ['math.linear-equations', ['solver-topic']]);
    const cart = topicOf('Do question 3', 'physics', AGENT3_RECORDED.cart.signal);
    assert.deepEqual([cart.topicId, cart.sources], ['physics.forces', ['solver-topic']]);
  });

  test('a signal with no curriculum topic, a General topic or a malformed signal adds nothing', () => {
    assert.equal(topicOf('Aa x Aa', 'biology', AGENT3_RECORDED.punnett.signal).topicId, null);
    // workWrong: topic "General", subtopic "check-work"; its practice topics are remediation, not the question's topic.
    const work = topicOf('Check my work: solve 2x + 3 = 11', 'mathematics', AGENT3_RECORDED.workWrong.signal);
    assert.deepEqual([work.topicId, work.sources], ['math.linear-equations', ['question-form']]);
    for (const bad of [null, 'linear', { topic: 42 }, { signalVersion: 2, subject: 'mathematics', topic: 'x'.repeat(10_000) }]) {
      assert.deepEqual([topicOf('Please do this one', 'mathematics', bad).topicId], [null], JSON.stringify(bad).slice(0, 40));
    }
  });

  test('form and signal agreeing give both sources; disagreeing give no topic', () => {
    const agree = topicOf('Solve 3x + 2 = 14', 'mathematics', AGENT3_RECORDED.linear.signal);
    assert.deepEqual([agree.topicId, agree.sources], ['math.linear-equations', ['question-form', 'solver-topic']]);
    const disagree = topicOf('Solve x² − 5x + 6 = 0', 'mathematics', AGENT3_RECORDED.linear.signal);
    assert.deepEqual([disagree.topicId, disagree.reason], [null, 'ambiguous']);
    const otherSubject = topicOf('Solve 3x + 2 = 14', 'mathematics', AGENT3_RECORDED.cart.signal);
    assert.deepEqual([otherSubject.topicId, otherSubject.reason], [null, 'ambiguous'], 'a physics signal for a mathematics request');
  });

  test('a General request takes its topic from its words only', () => {
    // A General request has no subject to check a signal against, and its keywords are read in every subject: a signal
    // marked General would otherwise name any subject's topic, unchecked.
    const general = { ...AGENT3_RECORDED.linear.signal, subject: 'general' };
    assert.equal(curriculum.identifyTopics(`${String(general.topic)} ${String(general.subtopic)}`, 'general', 1)[0]?.topicId, 'math.linear-equations');
    for (const signal of [general, { ...AGENT3_RECORDED.workWrong.signal, subject: 'general' }, AGENT3_RECORDED.linear.signal]) {
      const r = topicOf('Please do this one', 'general', signal);
      assert.deepEqual([r.topicId, r.sources, r.reason], [null, [], 'no-match'], String(signal.subject));
    }
    assert.equal(topicOf('What is an enzyme?', 'general', AGENT3_RECORDED.linear.signal).topicId, 'bio12.enzymes', 'its words still count');
  });
});

describe('the engine uses the resolved topic', () => {
  const NOW = '2026-12-01T09:00:00Z';

  test('a bare equation gets its topic in tutor and sessions, and an attempt becomes learning evidence', async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW) });
    await engine.memory.enable();
    const req = answerRequest('Solve 3x + 2 = 14', { mode: 'hint', subject: 'mathematics' });
    assert.equal((await engine.tutor(req, { mode: 'hint', examRestricted: false })).topicId, 'math.linear-equations');
    const turn = await engine.startSession(req, { mode: 'hint', scope: 'scope-a', examRestricted: false });
    await engine.sessionTurn(turn.session.id, { type: 'attempt', outcome: 'incorrect', mistake: 'calculation' }, { scope: 'scope-a', expectedTurns: turn.session.turns, examRestricted: false });
    const events = await engine.memory.events('scope-a');
    assert.deepEqual(events.map((e) => [e.topicId, e.activity, e.outcome]), [['math.linear-equations', 'tutor', 'incorrect']]);
  });

  test('questionTopic gives the caller the topic for a solver signal', () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW) });
    const r = engine.questionTopic('Check my work: solve 2x + 3 = 11', 'mathematics', { solverSignal: AGENT3_RECORDED.workWrong.signal });
    assert.deepEqual([r.topicId, r.title], ['math.linear-equations', 'Linear equations']);
    const evidence = evidenceFromSolverSignal(AGENT3_RECORDED.workWrong.signal, { topicId: r.topicId!, at: NOW, hintsUsed: 0, activity: 'practice', catalogue: [] });
    assert.equal(evidence.evidence?.topicId, 'math.linear-equations');
    assert.equal(evidence.evidence?.outcome, 'incorrect', 'the student\'s checked work, not the engine\'s own solution');
    assert.throws(() => engine.questionTopic(42 as unknown as string, 'mathematics'), { code: 'INVALID_INPUT' });
    assert.deepEqual([engine.questionTopic('Please do this one', 'mathematics', { solverSignal: AGENT3_RECORDED.linear.signal }).topicId], ['math.linear-equations']);
  });

  test('tutor and sessions take the topic from a solver signal; the signal itself is never evidence', async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW) });
    await engine.memory.enable();
    const req = answerRequest('Please do this one', { mode: 'hint', subject: 'mathematics' });
    // Outcome 'solved': the engine solved the question; nothing about the student.
    const solverSignal = AGENT3_RECORDED.linear.signal;
    assert.equal(solverSignal.outcome, 'solved');
    assert.equal((await engine.tutor(req, { mode: 'hint', examRestricted: false })).topicId, null, 'without the signal the question names no topic');
    const tutored = await engine.tutor(req, { mode: 'hint', examRestricted: false, solverSignal });
    assert.equal(tutored.topicId, 'math.linear-equations');
    const turn = await engine.startSession(req, { mode: 'hint', scope: 'scope-a', examRestricted: false, solverSignal });
    assert.deepEqual(await engine.memory.events('scope-a'), [], 'starting a session records nothing, whatever the signal says');
    await engine.sessionTurn(turn.session.id, { type: 'attempt', outcome: 'correct' }, { scope: 'scope-a', expectedTurns: turn.session.turns, examRestricted: false });
    const events = await engine.memory.events('scope-a');
    assert.deepEqual(events.map((e) => [e.topicId, e.activity, e.outcome]), [['math.linear-equations', 'tutor', 'correct']], "the student's own attempt");

    // A signal that disagrees with the question's form names no topic: the attempt is not recorded under either.
    const quadratic = answerRequest('Solve x² − 5x + 6 = 0', { mode: 'hint', subject: 'mathematics' });
    const other = await engine.startSession(quadratic, { mode: 'hint', scope: 'scope-b', examRestricted: false, solverSignal });
    await engine.sessionTurn(other.session.id, { type: 'attempt', outcome: 'incorrect', mistake: 'calculation' }, { scope: 'scope-b', expectedTurns: other.session.turns, examRestricted: false });
    assert.deepEqual(await engine.memory.events('scope-b'), []);
  });
});
