// Learning evidence from graded exams (production readiness batch).
//
// Before this batch a graded practice exam was never learning evidence: `grade` returned marks, and nothing reached
// learning memory, so weaknesses, mastery and the planners ignored exam work in every subject. These tests cover:
// - the mapping: only answers marked with certainty count; written answers and unclear marks wait for review;
// - the recorded result must be the grading of the same paper;
// - one write per submission, all events or none, once only (also under concurrency and after a deletion);
// - the engine: memory off stores nothing, and a mark counts only when the student's own answer was marked with
//   certainty, never because the engine can solve the question.
// Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createCurriculum } from '../../../src/study/curriculum.ts';
import { SYNTHETIC_COURSES } from '../../../src/study/curricula.synthetic.ts';
import { SYNTHETIC_QUESTIONS } from '../../../src/study/questionBank.synthetic.ts';
import type { AnswerKey, BuiltExam, ExamResult } from '../../../src/study/exams.ts';
import { buildExam, createQuestionBank, gradeExam } from '../../../src/study/exams.ts';
import { examEvidence } from '../../../src/study/examEvidence.ts';
import { createLearningMemory, createStudyEngine, fixedClock } from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { rawText, storeView } from '../../fixtures/study/instrumentedStore.ts';
import type { StoreView } from '../../fixtures/study/instrumentedStore.ts';
import { storedLogicalKeys } from '../../../src/study/index.ts';

const NOW = '2026-12-01T09:00:00Z';
const AT = '2026-12-01T08:30:00.000Z';
const curriculum = createCurriculum(SYNTHETIC_COURSES);
const bank = createQuestionBank(SYNTHETIC_QUESTIONS);

function right(k: AnswerKey): string {
  switch (k.kind) {
    case 'choice': return String.fromCharCode(65 + k.correctIndex);
    case 'boolean': return k.value ? 'true' : 'false';
    case 'numeric': return `${k.value}${k.unit === undefined ? '' : ` ${k.unit}`}`;
    case 'text': return k.accepted[0]!;
    case 'rubric': return k.modelAnswer;
    case 'labels': return Object.entries(k.labels).map(([id, terms]) => `${id}: ${terms[0]}`).join('; ');
  }
}
function wrong(k: AnswerKey): string {
  switch (k.kind) {
    case 'choice': return String.fromCharCode(65 + (k.correctIndex === 0 ? 1 : 0));
    case 'boolean': return k.value ? 'false' : 'true';
    case 'numeric': return `${k.value * 3 + 7}${k.unit === undefined ? '' : ` ${k.unit}`}`;
    default: return 'an unrelated reply';
  }
}
const keyOf = (exam: BuiltExam, id: string) => exam.key.entries.find((e) => e.questionId === id)!.key;
/** A numeric question whose key has a unit: "3 furlongs" then needs a unit check, which only the checker can settle. */
function withUnit(exam: BuiltExam) {
  const q = exam.paper.questions.find((x) => { const k = keyOf(exam, x.id); return k.kind === 'numeric' && k.unit !== undefined; });
  assert.ok(q !== undefined, 'the paper has a numeric question with a unit');
  return q;
}
/** Answers by topic: 'right', 'wrong' or 'blank' (left out). */
function answers(exam: BuiltExam, plan: (topicId: string, index: number) => 'right' | 'wrong' | 'blank'): Record<string, string> {
  const out: Record<string, string> = {};
  exam.paper.questions.forEach((q, i) => {
    const p = plan(q.topicId, i);
    if (p !== 'blank') out[q.id] = p === 'right' ? right(keyOf(exam, q.id)) : wrong(keyOf(exam, q.id));
  });
  return out;
}

describe('examEvidence: a graded exam as learning evidence', () => {
  const exam = buildExam(bank, { count: 15, seed: 'evidence-1', topics: ['math.linear-equations', 'physics.forces', 'bio12.enzymes', 'bio12.protein-synthesis'] });

  test('each answer marked with certainty is one exam event; uncertain marks wait for review; blanks are skipped', async () => {
    const result = await gradeExam(exam.paper, exam.key, answers(exam, (_t, i) => (i === 0 ? 'blank' : i % 2 === 0 ? 'right' : 'wrong')));
    const ev = examEvidence(curriculum, exam.paper, result, AT);
    const byQuestion = new Map(ev.events.map((e) => [e.question, e]));
    for (const r of result.results) {
      const q = exam.paper.questions.find((x) => x.id === r.questionId)!;
      const e = byQuestion.get(`exam-question:${r.questionId}`);
      if (!r.certain) {
        assert.equal(e, undefined, `${r.questionId}: not recorded before review`);
        assert.ok(ev.pendingReview.includes(r.questionId));
        continue;
      }
      assert.ok(e !== undefined, r.questionId);
      assert.equal(e.outcome, r.status === 'unanswered' ? 'skipped' : r.status);
      assert.deepEqual([e.topicId, e.subject, e.activity, e.hintsUsed, e.difficulty, e.at], [q.topicId, curriculum.topic(q.topicId)!.subject, 'exam', 0, q.difficulty, AT]);
      assert.equal(e.mistake, e.outcome === 'incorrect' || e.outcome === 'partially-correct' ? 'unknown' : undefined);
    }
    assert.equal(ev.events.length + ev.pendingReview.length, result.results.length);
    const outcomes = new Set(ev.events.map((e) => e.outcome));
    for (const o of ['correct', 'incorrect', 'skipped']) assert.ok(outcomes.has(o as never), o);
    assert.ok(ev.pendingReview.length > 0, 'written answers wait for review');
    assert.deepEqual([...new Set(ev.events.map((e) => e.subject))].sort(), ['biology', 'mathematics', 'physics']);
    assert.deepEqual(ev.outsideCurriculum, []);
  });

  test('a correct value without its unit is partly correct; an unreadable number waits for review', async () => {
    const numeric = withUnit(exam);
    const k = keyOf(exam, numeric.id) as Extract<AnswerKey, { kind: 'numeric' }>;
    const partly = examEvidence(curriculum, exam.paper, await gradeExam(exam.paper, exam.key, { [numeric.id]: String(k.value) }), AT);
    assert.deepEqual(partly.events.filter((e) => e.question === `exam-question:${numeric.id}`).map((e) => [e.outcome, e.mistake]), [['partially-correct', 'unknown']]);
    const unclear = examEvidence(curriculum, exam.paper, await gradeExam(exam.paper, exam.key, { [numeric.id]: 'about the same as before' }), AT);
    assert.ok(unclear.pendingReview.includes(numeric.id));
  });

  test('topics outside the curriculum are listed, not recorded', async () => {
    const noBiology = createCurriculum(SYNTHETIC_COURSES.filter((c) => c.subject !== 'biology'));
    const result = await gradeExam(exam.paper, exam.key, answers(exam, () => 'right'));
    const ev = examEvidence(noBiology, exam.paper, result, AT);
    const biology = exam.paper.questions.filter((q) => q.topicId.startsWith('bio')).map((q) => q.id);
    assert.ok(biology.length > 0);
    assert.deepEqual([...ev.outsideCurriculum].sort(), [...biology].sort());
    assert.ok(ev.events.every((e) => !e.topicId.startsWith('bio')));
  });

  test('the result must be the grading of this paper', async () => {
    const result = await gradeExam(exam.paper, exam.key, answers(exam, () => 'right'));
    const other = buildExam(bank, { count: 3, seed: 'evidence-other', topics: ['math.arithmetic'] });
    const first = result.results[0]!;
    const forged: [string, ExamResult][] = [
      ['another exam', { ...result, examId: other.paper.id }],
      ['a question left out', { ...result, results: result.results.slice(1) }],
      ['a question twice', { ...result, results: [...result.results.slice(1), result.results[1]!] }],
      ['another topic', { ...result, results: [{ ...first, topicId: 'math.quadratics' }, ...result.results.slice(1)] }],
      ['more marks than the question has', { ...result, results: [{ ...first, marks: first.maxMarks + 1 }, ...result.results.slice(1)] }],
      ['another maximum', { ...result, results: [{ ...first, maxMarks: first.maxMarks + 1 }, ...result.results.slice(1)] }],
      ['an unknown status', { ...result, results: [{ ...first, status: 'excellent' as never }, ...result.results.slice(1)] }],
      ['certainty not a boolean', { ...result, results: [{ ...first, certain: 'yes' as never }, ...result.results.slice(1)] }],
      ['not an object', null as never],
    ];
    for (const [what, r] of forged) assert.throws(() => examEvidence(curriculum, exam.paper, r, AT), { code: 'INVALID_INPUT' }, what);
    // A mark that needs review is never counted, whatever its certainty flag says.
    const claimed = examEvidence(curriculum, exam.paper, { ...result, results: [{ ...first, status: 'review-required', certain: true }, ...result.results.slice(1)] }, AT);
    assert.ok(claimed.pendingReview.includes(first.questionId));
    assert.ok(claimed.events.every((e) => e.question !== `exam-question:${first.questionId}`));
    for (const at of ['', 'yesterday', 42, undefined]) assert.throws(() => examEvidence(curriculum, exam.paper, result, at as never), { code: 'INVALID_INPUT' }, String(at));
  });
});

describe('memory.recordAll: one write for several events', () => {
  const event = (topicId: string, question: string, outcome: 'correct' | 'incorrect' = 'correct') =>
    ({ topicId, subject: 'mathematics' as const, activity: 'exam' as const, outcome, ...(outcome === 'incorrect' ? { mistake: 'unknown' as const } : {}), question, at: AT });

  test('all events or none, and a submission already stored is not stored again', async () => {
    const m = createLearningMemory(createMemoryStore(), fixedClock(NOW));
    assert.equal(await m.recordAll('scope-a', [event('math.arithmetic', 'q1')], { once: true }), 'disabled');
    assert.deepEqual(await m.events('scope-a'), []);
    await m.enable();
    const batch = [event('math.arithmetic', 'q1'), event('math.quadratics', 'q2', 'incorrect')];
    assert.equal(await m.recordAll('scope-a', batch, { once: true }), 'recorded');
    assert.equal(await m.recordAll('scope-a', batch, { once: true }), 'already-recorded');
    assert.equal(await m.recordAll('scope-a', [event('math.functions', 'q3'), batch[0]!], { once: true }), 'already-recorded', 'any stored event refuses the batch');
    assert.deepEqual((await m.events('scope-a')).map((e) => [e.topicId, e.outcome]), [['math.arithmetic', 'correct'], ['math.quadratics', 'incorrect']]);
    // Another question at the same time, and a later submission of the same questions, are new events.
    assert.equal(await m.recordAll('scope-a', [event('math.functions', 'q9')], { once: true }), 'recorded');
    assert.equal(await m.recordAll('scope-a', batch.map((e) => ({ ...e, at: '2026-12-01T08:45:00.000Z' })), { once: true }), 'recorded');
    assert.equal((await m.events('scope-a')).length, 5);
    // One bad event: nothing written.
    await assert.rejects(m.recordAll('scope-a', [event('math.trigonometry', 'q4'), { ...event('math.functions', 'q5'), outcome: 'correct', mistake: 'unknown' } as never]), { code: 'INVALID_INPUT' });
    await assert.rejects(m.recordAll('scope-a', [{ ...event('math.functions', 'q6'), question: undefined }], { once: true }), { code: 'INVALID_INPUT' }, 'once needs a question for each event');
    await assert.rejects(m.recordAll('scope-a', 'not a list' as never), { code: 'INVALID_INPUT' });
    await assert.rejects(m.recordAll('scope-a', Array.from({ length: 101 }, (_, i) => event('math.functions', `q${i}`))), { code: 'LIMIT_EXCEEDED' });
    assert.equal((await m.events('scope-a')).length, 5);
    assert.equal(await m.recordAll('scope-a', []), 'recorded', 'an empty batch writes nothing');
  });

  test('a deletion after the generation was read makes the write stale', async () => {
    const m = createLearningMemory(createMemoryStore(), fixedClock(NOW));
    await m.enable();
    const generation = m.generation();
    await m.deleteScope('scope-a');
    assert.equal(await m.recordAll('scope-a', [event('math.arithmetic', 'q1')], { generation, once: true }), 'stale');
    assert.deepEqual(await m.events('scope-a'), []);
  });

  test('concurrent recordings of one submission store it once', async () => {
    const m = createLearningMemory(createMemoryStore(), fixedClock(NOW));
    await m.enable();
    const batch = [event('math.arithmetic', 'q1'), event('math.quadratics', 'q2', 'incorrect')];
    const outcomes = await Promise.all([1, 2, 3].map(() => m.recordAll('scope-a', batch, { once: true })));
    assert.deepEqual([...outcomes].sort(), ['already-recorded', 'already-recorded', 'recorded']);
    assert.equal((await m.events('scope-a')).length, 2);
  });
});

// Simulated processes: separate store views over one store (no shared lock or generation). This checks the engine
// side only; S6-G11 and G11b stay open until the real store is verified across real processes (R-K1-8).
describe('memory.recordAll in the production layout, across simulated processes', () => {
  const production = (v: StoreView) => ({ kind: 'production' as const, create: v.create });
  const isSlot = (prefix: string) => (_ns: string, k: string) => k.startsWith(prefix);
  function processes() {
    const raw = createMemoryStore();
    const views = [storeView(raw), storeView(raw)];
    return { raw, views, engines: views.map((v) => createStudyEngine({ store: v, clock: fixedClock(NOW), storeLayout: production(v) })) };
  }
  const batch = [
    { topicId: 'math.arithmetic', subject: 'mathematics' as const, activity: 'exam' as const, outcome: 'correct' as const, question: 'q1', at: AT },
    { topicId: 'math.quadratics', subject: 'mathematics' as const, activity: 'exam' as const, outcome: 'incorrect' as const, mistake: 'unknown' as const, question: 'q2', at: AT },
  ];

  test('one submission recorded by two processes at once is stored once', async () => {
    const { views: [, vb], engines: [a, b] } = processes();
    await a!.memory.enable();
    let other: string | undefined;
    // Process A stores the submission after B has read the scope and before B writes it.
    vb!.before('create', isSlot('scope-p'), async () => { other = await a!.memory.recordAll('default', batch, { once: true }); });
    assert.equal(await b!.memory.recordAll('default', batch, { once: true }), 'already-recorded');
    assert.equal(other, 'recorded');
    assert.equal((await a!.memory.events('default')).length, 2);
  });

  test('recorded while another process deletes everything: nothing is kept', async () => {
    const { raw, views: [, vb], engines: [a, b] } = processes();
    await a!.memory.enable();
    vb!.before('create', isSlot('scope-p'), async () => { await a!.memory.deleteAll(); });
    const r = await b!.memory.recordAll('default', batch, { once: true }).catch((e: unknown) => e);
    assert.notEqual(r, 'recorded');
    assert.deepEqual(await storedLogicalKeys(raw, 'learning-memory'), []);
  });

  test('memory turned off in another process between the write and its check: the batch is undone', async () => {
    const { raw, views: [, vb], engines: [a, b] } = processes();
    await a!.memory.enable();
    vb!.after('create', isSlot('scope-p'), async () => { await a!.memory.disable(); });
    assert.equal(await b!.memory.recordAll('default', batch, { once: true }), 'disabled');
    assert.deepEqual(await a!.memory.events('default'), []);
    assert.ok(!(await rawText(raw)).includes('math.quadratics'));
  });
});

describe('engine.recordExam', () => {
  const quadraticsWrong = (topicId: string) => (topicId === 'math.quadratics' ? 'wrong' : 'right');

  test("records the student's confirmed answers, and the planners see the exam", async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW) });
    await engine.memory.enable();
    const exam = engine.exam({ count: 6, seed: 'engine-1', topics: ['math.quadratics', 'math.arithmetic'] });
    const responses = answers(exam, quadraticsWrong);
    const rec = await engine.recordExam('scope-a', exam, responses, { submittedAt: AT });
    assert.deepEqual(rec.result, await engine.grade(exam, responses), 'the same marking as grade');
    assert.equal(rec.status, 'recorded');
    const events = await engine.memory.events('scope-a');
    assert.equal(rec.recorded, events.length);
    assert.ok(events.length > 0 && events.every((e) => e.activity === 'exam' && e.at === AT));
    assert.ok(events.some((e) => e.topicId === 'math.quadratics' && e.outcome === 'incorrect'));
    const report = await engine.weaknesses('scope-a');
    const quadratics = [...report.weaknesses.map((w) => w.topicId), ...report.insufficientEvidence.map((t) => t.topicId), ...report.estimates.map((t) => t.topicId)];
    assert.ok(quadratics.includes('math.quadratics'), 'exam work now reaches the weakness analysis');
  });

  test('memory off: graded, nothing stored', async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW) });
    const exam = engine.exam({ count: 3, seed: 'engine-2', topics: ['physics.kinematics'] });
    const rec = await engine.recordExam('scope-a', exam, answers(exam, () => 'right'), { submittedAt: AT });
    assert.deepEqual([rec.status, rec.recorded], ['disabled', 0]);
    assert.ok(rec.result.securedMarks > 0);
    assert.deepEqual(await engine.memory.events('scope-a'), []);
  });

  test('the same submission twice is stored once; a new submission is a new attempt', async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW) });
    await engine.memory.enable();
    const exam = engine.exam({ count: 4, seed: 'engine-3', topics: ['physics.forces', 'physics.kinematics'] });
    const responses = answers(exam, () => 'right');
    const first = await engine.recordExam('scope-a', exam, responses, { submittedAt: AT });
    const again = await engine.recordExam('scope-a', exam, responses, { submittedAt: AT });
    assert.deepEqual([first.status, again.status, again.recorded], ['recorded', 'already-recorded', 0]);
    const stored = (await engine.memory.events('scope-a')).length;
    assert.equal(stored, first.recorded);
    const later = await engine.recordExam('scope-a', exam, responses, { submittedAt: '2026-12-01T08:50:00Z' });
    assert.equal(later.status, 'recorded');
    assert.equal((await engine.memory.events('scope-a')).length, stored * 2);
  });

  test('a deletion while the exam is graded leaves nothing behind', async () => {
    let engine: ReturnType<typeof createStudyEngine> | null = null;
    const checker = { async check() { await engine!.memory.deleteScope('scope-a'); return 'unknown' as const; } };
    engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW), checker });
    await engine.memory.enable();
    const exam = engine.exam({ count: 3, seed: 'engine-4', topics: ['physics.kinematics'] });
    const q = withUnit(exam);
    const rec = await engine.recordExam('scope-a', exam, { ...answers(exam, () => 'right'), [q.id]: '3 furlongs' }, { submittedAt: AT });
    assert.deepEqual([rec.status, rec.recorded], ['stale', 0]);
    assert.deepEqual(await engine.memory.events('scope-a'), []);
  });

  test("a mark counts when the student's own answer was marked with certainty, never because the engine can solve it", async () => {
    // The calculation engine is asked only about the student's answer. Its verification makes the mark certain.
    const verifying = { async check() { return 'correct' as const; } };
    for (const [checker, expected] of [[undefined, 'pending'], [verifying, 'correct']] as const) {
      const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW), ...(checker === undefined ? {} : { checker }) });
      await engine.memory.enable();
      const exam = engine.exam({ count: 3, seed: 'engine-5', topics: ['physics.kinematics'] });
      const q = withUnit(exam);
      const rec = await engine.recordExam('scope-a', exam, { [q.id]: '3 furlongs' }, { submittedAt: AT });
      const mine = (await engine.memory.events('scope-a')).filter((e) => e.questionKey !== undefined && e.outcome !== 'skipped');
      if (expected === 'pending') {
        assert.deepEqual([rec.pendingReview, mine], [[q.id], []]);
      } else {
        assert.deepEqual([rec.pendingReview, mine.map((e) => e.outcome)], [[], ['correct']]);
      }
    }
  });

  test('blueprint exams are recorded the same way, with their section scores', async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW) });
    await engine.memory.enable();
    const exam = engine.blueprintExam({ title: 'Mock', seed: 'blueprint-1', topicWeights: { 'physics.kinematics': 1, 'physics.forces': 1 }, sections: [{ id: 'a', title: 'Section A', count: 3 }] });
    const rec = await engine.recordExam('scope-a', exam, answers(exam, () => 'right'), { submittedAt: AT });
    assert.equal(rec.status, 'recorded');
    assert.ok('sections' in rec.result);
    assert.equal((await engine.memory.events('scope-a')).length, rec.recorded);
  });

  test('cancelled before the write: nothing stored; an invalid submission time is refused before grading', async () => {
    let checks = 0;
    const controller = new AbortController();
    const checker = { async check() { checks++; controller.abort(); return 'unknown' as const; } };
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW), checker });
    await engine.memory.enable();
    const exam = engine.exam({ count: 3, seed: 'engine-7', topics: ['physics.kinematics'] });
    const responses = { ...answers(exam, () => 'right'), [withUnit(exam).id]: '3 furlongs' };
    await assert.rejects(engine.recordExam('scope-a', exam, responses, { submittedAt: 'soon', signal: controller.signal }), { code: 'INVALID_INPUT' });
    assert.equal(checks, 0, 'nothing was graded');
    await assert.rejects(engine.recordExam('scope-a', exam, responses, { submittedAt: AT, signal: controller.signal }), { code: 'CANCELLED' });
    assert.equal(checks, 1, 'cancelled while the answers were marked');
    assert.deepEqual(await engine.memory.events('scope-a'), []);
  });

  test('invalid input is refused before anything is stored', async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock(NOW) });
    await engine.memory.enable();
    const exam = engine.exam({ count: 3, seed: 'engine-6', topics: ['math.arithmetic'] });
    await assert.rejects(engine.recordExam('bad scope!', exam, {}, { submittedAt: AT }), { code: 'INVALID_INPUT' });
    await assert.rejects(engine.recordExam('scope-a', exam, {}, { submittedAt: 'soon' }), { code: 'INVALID_INPUT' });
    await assert.rejects(engine.recordExam('scope-a', exam, { 'no-such-question': '1' }, { submittedAt: AT }), { code: 'INVALID_INPUT' });
    await assert.rejects(engine.recordExam('scope-a', exam, {}, undefined as never), { code: 'INVALID_INPUT' });
    assert.deepEqual(await engine.memory.events('scope-a'), []);
  });
});
