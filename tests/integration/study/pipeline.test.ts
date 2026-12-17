// Study and tutoring pipeline (integration batch): recognized question → Agent 3 reasoning result →
// Agent 4 study modes → learning memory, practice and flashcards. Synthetic data only.
//
// What is real, recorded or mocked here:
//   REAL      Agent 4 code under test: createStudyEngine (tutor, sessions, practiceExam, flashcards,
//             studyGuide, learning memory), the answer guard, solver-signal evidence, the learning
//             profile and deleteAllLearningData.
//   RECORDED  Agent 3 results: genuine SolverResults and learning signals produced by Agent 3's code
//             at bdbf998 (tests/fixtures/study/agent3Recorded.ts). Not mocks, but not live either.
//   MOCK      The recognized question: synthetic RecognizedBlocks in an AnswerRequest, shaped as
//             Agent 2's answer flow builds it. Agent 2's extraction and question analysis are not run,
//             and no recognizer (Agent 1) is involved. The store is the in-memory test store
//             (tests/mocks/memoryStore.ts), not the production store. No device, model or network.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerRequest, AnswerSection, RecognizedBlock, SolverResult, StudyMode } from '../../../src/contracts/index.ts';
import {
  buildExam, createStudyEngine, deleteAllLearningData, evidenceFromSolverSignal, findProfileNode, fixedClock, learningProfile, splitPracticeExam, StudyError, toAnswerDocument,
} from '../../../src/study/index.ts';
import type { TutoringMode } from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { block, page } from '../../fixtures/study/notes.ts';
import { AGENT3_RECORDED } from '../../fixtures/study/agent3Recorded.ts';
import type { RecordedCase } from '../../fixtures/study/agent3Recorded.ts';

const NOW = '2026-12-01T09:00:00Z';
const engine = (store = createMemoryStore()) => createStudyEngine({ store, clock: fixedClock(NOW) });
const signal = () => new AbortController().signal;

/** MOCK: the AnswerRequest Agent 2 would build from recognized blocks (one block per line). */
function recognized(c: RecordedCase, mode: StudyMode, confidence = 0.95): AnswerRequest {
  const question: RecognizedBlock[] = c.lines.map((l, i) => ({ kind: /[=+^]|\d/.test(l) ? 'math' : 'text', content: l, confidence, bbox: { x: 10, y: 10 + i * 40, width: 400, height: 36 } }));
  return { notebook: 'nb-synthetic' as AnswerRequest['notebook'], snapshot: 'snap-synthetic' as AnswerRequest['snapshot'], pageIndex: 0, question, context: [], subject: c.subject, mode, detail: 'adaptive', hintsFirst: true };
}

/** The full Agent 3 result plus its hints (Agent 3 renders those only in hint-style modes, never with the answer). */
const reasoning = (c: RecordedCase): SolverResult => ({ ...c.full, sections: [...c.full.sections, ...(c.hints === null ? [] : [c.hints])] });
const answerOf = (c: RecordedCase) => c.full.sections.find((s) => s.heading === 'Answer')!.text;
const textOf = (sections: readonly AnswerSection[]) => sections.map((s) => `${s.heading}\n${s.text}`).join('\n');
const contractMode = (m: TutoringMode): StudyMode => (m === 'step-by-step' ? 'full-explanation' : m);

async function tutorWith(id: keyof typeof AGENT3_RECORDED, mode: TutoringMode, options: { attempts?: number; hintsGiven?: number; solutionRequested?: boolean; examRestricted?: boolean } = {}) {
  const c = AGENT3_RECORDED[id];
  // Agent 2's flow states the exam state from its lock reader (S9-X1: an omitted state counts as an exam). No exam here
  // unless a test says otherwise.
  const r = await engine().tutor(recognized(c, contractMode(mode)), { mode, solver: reasoning(c), signal: signal(), examRestricted: false, ...options });
  return { c, r, text: textOf(r.response.sections) };
}

describe('study modes consume recognized questions and Agent 3 results', () => {
  test('instant answers, full explanations and step-by-step solutions show Agent 3\'s verified answer', async () => {
    for (const id of ['linear', 'cart', 'punnett'] as const) {
      for (const mode of ['instant', 'full-explanation', 'step-by-step'] as const) {
        const { c, r, text } = await tutorWith(id, mode);
        assert.equal(r.response.revealedAnswer, true, `${id} ${mode}`);
        assert.equal(r.response.verified, true);
        assert.ok(text.includes(answerOf(c)), `${id} ${mode}: answer shown`);
      }
      const { text } = await tutorWith(id, 'step-by-step');
      assert.match(text, /Solution steps/, 'steps are shown');
    }
  });

  test('hints are Agent 3\'s own hints, one at a time, and never the answer', async () => {
    // Agent 3's first hint ("…whatever you do to one side, do to the other.") is shown first. Until the production
    // readiness batch the guard read "one" there as the value 1 and withheld it (tests/unit/study/hintIdioms.test.ts).
    const first = await tutorWith('linear', 'hint');
    assert.match(first.text, /whatever you do to one side, do to the other\./);
    assert.doesNotMatch(first.text, /Subtract 2 from both sides/, 'one hint at a time');
    assert.equal(first.r.response.revealedAnswer, false);
    const third = await tutorWith('linear', 'hint', { hintsGiven: 2 });
    assert.match(third.text, /Subtract 2 from both sides\./);
    assert.match(third.text, /Divide both sides by 3\./);
    for (const { text } of [first, third]) assert.doesNotMatch(text, /x\s*=\s*4|\b4\b/);
    const physics = await tutorWith('cart', 'hint', { hintsGiven: 2 });
    assert.doesNotMatch(physics.text, /10 N|F = 10/);
    const punnett = await tutorWith('punnett', 'hint', { hintsGiven: 2 });
    assert.match(punnett.text, /one allele of each gene per gamete/);
    assert.match(punnett.text, /Put one parent’s gametes along the top and the other’s down the side/);
    assert.match(punnett.text, /Count each genotype/);
    assert.doesNotMatch(punnett.text, /1\/4|25\s*%|one in four/i);
    assert.equal(punnett.r.response.revealedAnswer, false);
  });

  test('check-my-work says where the mistake is, never the correction', async () => {
    const wrong = await tutorWith('workWrong', 'check-my-work');
    assert.match(wrong.text, /There is a mistake in your work\./);
    assert.match(wrong.text, /Your first line is correct\./);
    assert.match(wrong.text, /Your third line has a mistake\./);
    assert.match(wrong.text, /Redo the arithmetic on the numbers in this step\./);
    assert.doesNotMatch(wrong.text, /x\s*=\s*4|should be 4|Suggested correction/);
    const right = await tutorWith('workRight', 'check-my-work');
    assert.match(right.text, /Your work is correct\./);
    assert.match(right.text, /Your third line is correct\./);
    const physics = await tutorWith('resultantWrong', 'check-my-work');
    assert.match(physics.text, /Your first line has a mistake\./);
    assert.match(physics.text, /Resolve each vector into components/);
    assert.doesNotMatch(physics.text, /50 N|Suggested correction/);
    const biology = await tutorWith('antibiotics', 'check-my-work');
    assert.match(biology.text, /wording matches a known pattern/, 'a suspected finding is shown as suspected');
    assert.doesNotMatch(biology.text, /treat bacterial infections only/, 'the correction is withheld');
  });

  test('check-my-work on a question with no work to check claims nothing about the work', async () => {
    const { text } = await tutorWith('linear', 'check-my-work');
    assert.match(text, /could not be checked automatically/);
    assert.doesNotMatch(text, /consistent|correct\./);
  });

  test('tutor, adaptive and exam preparation hold the answer back until their rules allow it', async () => {
    for (const mode of ['tutor', 'adaptive', 'exam-preparation'] as const) {
      const { r, text } = await tutorWith('linear', mode);
      assert.equal(r.response.revealedAnswer, false, mode);
      assert.doesNotMatch(text, /x\s*=\s*4/, mode);
    }
    assert.equal((await tutorWith('linear', 'exam-preparation', { attempts: 1 })).r.response.revealedAnswer, true, 'exam preparation: after one attempt');
    assert.equal((await tutorWith('linear', 'tutor', { attempts: 2, hintsGiven: 3 })).r.response.revealedAnswer, true, 'tutor: after attempts with hints used');
    assert.equal((await tutorWith('linear', 'tutor', { solutionRequested: true })).r.response.revealedAnswer, true, 'tutor: on an explicit request');
    assert.equal((await tutorWith('linear', 'hint', { solutionRequested: true, attempts: 5 })).r.response.revealedAnswer, false, 'hint mode never reveals');
  });

  test('an exam restriction keeps every solution-bearing section back, in every mode', async () => {
    for (const mode of ['instant', 'full-explanation', 'step-by-step', 'tutor', 'adaptive', 'exam-preparation', 'check-my-work', 'hint'] as const) {
      const { r, text } = await tutorWith('linear', mode, { examRestricted: true, solutionRequested: true, attempts: 3 });
      assert.equal(r.response.revealedAnswer, false, mode);
      assert.doesNotMatch(text, /x\s*=\s*4/, mode);
    }
  });

  test('the response converts to the AnswerDocument contract for Agent 2\'s composer', async () => {
    const c = AGENT3_RECORDED.linear;
    const request = recognized(c, 'hint');
    const r = await engine().tutor(request, { mode: 'hint', solver: reasoning(c) });
    const doc = toAnswerDocument(request, r.response);
    assert.ok(doc.sections.length > 0);
    assert.doesNotMatch(JSON.stringify(doc), /x\s*=\s*4/);
  });
});

describe('recognition uncertainty across the pipeline', () => {
  test('a low-confidence reading of the equation gets a clarification request: no tutoring and nothing stored', async () => {
    const store = createMemoryStore();
    const e = engine(store);
    await e.memory.enable();
    const request = recognized(AGENT3_RECORDED.linear, 'hint', 0.45);
    await assert.rejects(e.tutor(request, { mode: 'hint', solver: reasoning(AGENT3_RECORDED.linear) }), (err: unknown) => err instanceof StudyError && err.code === 'NEEDS_CLARIFICATION');
    await assert.rejects(e.startSession(request, { mode: 'tutor', scope: 'learner-a' }), (err: unknown) => err instanceof StudyError && err.code === 'NEEDS_CLARIFICATION');
    assert.deepEqual(await e.memory.events('learner-a'), []);
  });

  test('uncertain note blocks never become flashcards and are marked in the study guide', async () => {
    const e = engine();
    const notes = [page('snap-unc', 0, [
      block('Osmosis: the movement of water across a partially permeable membrane', 'text', 0.95),
      block('Diffusion: the net movement of particles from high to low concentration', 'text', 0.7),
      block('Active transport: movement against a concentration gradient', 'text', 0.4),
    ])];
    const cards = await e.flashcards(notes, signal());
    const all = JSON.stringify(cards);
    assert.match(all, /Osmosis/);
    assert.doesNotMatch(all, /Diffusion|Active transport/, 'uncertain (0.7) and unreadable (0.4) blocks make no card');
    const guide = await e.studyGuide(notes, signal());
    assert.doesNotMatch(guide, /Active transport/, 'below 0.6 is left out');
    assert.match(guide, /Diffusion[^\n]*(uncertain|\?)|(uncertain|\?)[^\n]*Diffusion/i, 'between 0.6 and 0.8 is marked uncertain');
  });
});

describe('adaptive learning from Agent 3 signals: only checked student work counts', () => {
  test('recorded signals → evidence → learning profile', () => {
    const ctx = (topicId: string, day: number) => ({ topicId, at: `2026-11-${String(day).padStart(2, '0')}T09:00:00Z`, hintsUsed: 0, activity: 'practice' as const, catalogue: [] });
    const results = [
      evidenceFromSolverSignal(AGENT3_RECORDED.workWrong.signal, ctx('math.linear-equations', 10)),
      evidenceFromSolverSignal(AGENT3_RECORDED.workWrong.signal, ctx('math.linear-equations', 12)),
      evidenceFromSolverSignal(AGENT3_RECORDED.workRight.signal, ctx('math.linear-equations', 14)),
      evidenceFromSolverSignal(AGENT3_RECORDED.linear.signal, ctx('math.linear-equations', 15)),
      evidenceFromSolverSignal(AGENT3_RECORDED.antibiotics.signal, ctx('bio.cells', 15)),
    ];
    assert.deepEqual(results.map((r) => r.evidence?.outcome ?? null), ['incorrect', 'incorrect', 'correct', null, null], 'solved and suspected are not evidence');
    const items = results.flatMap((r) => (r.evidence === null ? [] : [r.evidence]));
    const e = engine();
    const profile = learningProfile(items, e.curriculum, { today: '2026-12-01' });
    const node = findProfileNode(profile, 'topic', 'math.linear-equations')!;
    assert.equal(node.attempts, 3);
    assert.equal(node.unconfirmed, 0);
  });
});

describe('practice exams', () => {
  test('the contract practice exam (Agent 2\'s only study call) is built from the requested topic', async () => {
    const exam = await engine().practiceExam(['Linear equations'], signal());
    assert.ok(exam.questions.length > 0);
    for (const q of exam.questions) assert.match(q.topic, /linear equations/i);
  });

  test('the paper carries no answers; the key is a separate object', () => {
    const e = engine();
    const built = buildExam(e.bank, { count: 5, seed: 'pipeline', topics: ['math.linear-equations'] });
    const { paper, key } = splitPracticeExam(built);
    assert.ok(paper.questions.length > 0);
    const paperText = JSON.stringify(paper);
    for (const a of key.answers) if (a.answer.length >= 3) assert.ok(!paperText.includes(a.explanation), 'no explanation on the paper');
    assert.ok(paper.questions.every((q) => !('answer' in q) && !('explanation' in q)));
  });
});

describe('learning memory: off by default, confirmed outcomes only, deletion', () => {
  const linear = { ...AGENT3_RECORDED.linear, lines: ['Solve the linear equation 3x + 2 = 14'] };

  test('with memory off nothing is stored; with memory on only confirmed attempts are recorded; delete-all removes them', async () => {
    const store = createMemoryStore();
    const e = engine(store);
    const off = await e.startSession(recognized(linear, 'tutor'), { mode: 'tutor', scope: 'learner-a', solver: reasoning(linear) });
    assert.equal(off.persisted, false);
    await e.sessionTurn(off.session.id, { type: 'attempt', outcome: 'incorrect', mistake: 'calculation' }, { scope: 'learner-a' });
    assert.deepEqual(await e.memory.events('learner-a'), [], 'memory off: nothing recorded');

    await e.memory.enable();
    const on = await e.startSession(recognized(linear, 'tutor'), { mode: 'tutor', scope: 'learner-a', solver: reasoning(linear) });
    assert.equal(on.persisted, true);
    await assert.rejects(e.sessionTurn(on.session.id, { type: 'attempt', outcome: 'incorrect', certainty: 'uncertain' }, { scope: 'learner-a' }), (err: unknown) => err instanceof StudyError && err.code === 'NEEDS_CLARIFICATION');
    await e.sessionTurn(on.session.id, { type: 'attempt', outcome: 'incorrect', mistake: 'calculation', certainty: 'confirmed' }, { scope: 'learner-a' });
    assert.equal((await e.memory.events('learner-a')).length, 1);

    const report = await deleteAllLearningData(store);
    assert.ok(report.learningMemoryKeys + report.studyKeys > 0);
    assert.equal(report.remaining, 0);
    assert.deepEqual(await e.memory.events('learner-a'), []);
  });
});

describe('flashcards: explicit saving (existing controls; the default with memory on awaits owner decision OD-9)', () => {
  test('memory off: nothing is saved by default; an explicit save keeps the cards without learning history; delete-all removes them', async () => {
    const store = createMemoryStore();
    const notes = [page('snap-fc', 0, [
      block('Osmosis: the movement of water across a partially permeable membrane', 'text', 0.95),
      block('Diffusion: the net movement of particles from high to low concentration', 'text', 0.7),
    ])];
    const e = engine(store);
    assert.equal((await e.addCardsFromNotes('deck-a', notes, signal())).saved, false);
    assert.equal((await engine(store).deck('deck-a')).size, 0, 'not saved: after a restart there are no cards');
    assert.equal((await e.addCardsFromNotes('deck-a', notes, signal(), { save: true })).saved, true);
    const reloaded = await engine(store).deck('deck-a');
    assert.equal(reloaded.size, 1, 'only the certain block became a card');
    assert.ok(reloaded.cards().every((c) => c.history.length === 0), 'no review history is kept while memory is off');
    const report = await deleteAllLearningData(store);
    assert.equal(report.remaining, 0);
    assert.equal((await engine(store).deck('deck-a')).size, 0);
  });
});
