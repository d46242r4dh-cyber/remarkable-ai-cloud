// Practice examinations and deterministic grading (Agent 4).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assessNumeric, assessShortAnswer, buildExam, createCurriculum, createQuestionBank, gradeExam, parseNumber,
  QUESTION_TYPES, SYNTHETIC_COURSES, SYNTHETIC_QUESTIONS, toContractExam,
} from '../../../src/study/index.ts';
import type { BankQuestion, CalculationChecker } from '../../../src/study/index.ts';

const bank = createQuestionBank(SYNTHETIC_QUESTIONS);
const curriculum = createCurriculum(SYNTHETIC_COURSES);

describe('question bank', () => {
  test('the synthetic bank covers all six question types and validates', () => {
    assert.deepEqual([...new Set(bank.questions.map((q) => q.type))].sort(), [...QUESTION_TYPES].sort());
    for (const q of bank.questions) assert.ok(curriculum.topic(q.topicId), q.id);
  });

  test('rejects mismatched keys, bad choices, rubric totals and duplicate ids', () => {
    const q = SYNTHETIC_QUESTIONS[0]!;
    const bad = (over: Partial<BankQuestion>) => () => createQuestionBank([{ ...q, ...over } as BankQuestion]);
    assert.throws(bad({ key: { kind: 'boolean', value: true } }), /question.key/);
    assert.throws(bad({ type: 'multiple-choice', key: { kind: 'choice', correctIndex: 5 }, choices: ['a', 'b'] }), /question.key/);
    assert.throws(bad({ type: 'multiple-choice', key: { kind: 'choice', correctIndex: 0 }, choices: ['same', 'Same'] }), /duplicate/);
    assert.throws(bad({ type: 'extended-response', marks: 3, key: { kind: 'rubric', modelAnswer: 'm', criteria: [{ description: 'd', marks: 1, keywords: [] }] } }), /sum/);
    assert.throws(bad({ difficulty: 0 }), /difficulty/);
    assert.throws(() => createQuestionBank([q, q]), /duplicate/);
  });
});

describe('building exams', () => {
  test('topic, difficulty and type selection with a configurable count', () => {
    const e = buildExam(bank, { topics: ['math.linear-equations'], count: 3, seed: 's' });
    assert.equal(e.paper.questions.length, 3);
    assert.ok(e.paper.questions.every((q) => q.topicId === 'math.linear-equations'));
    const beginner = buildExam(bank, { subject: 'biology', level: 'beginner', count: 50, seed: 's' });
    assert.ok(beginner.paper.questions.every((q) => q.difficulty <= 2));
    assert.ok(beginner.warnings.some((w) => /shorter than requested/.test(w)));
    const tf = buildExam(bank, { types: ['true-false'], count: 2, seed: 's' });
    assert.ok(tf.paper.questions.every((q) => q.type === 'true-false'));
  });

  test('the paper never contains keys, explanations or marking criteria', () => {
    const e = buildExam(bank, { count: 20, seed: 'k', timeLimitMinutes: 45 });
    const paper = JSON.stringify(e.paper);
    assert.doesNotMatch(paper, /"(correctIndex|accepted|modelAnswer|explanation|criteria|markingCriteria|key)":/);
    for (const q of SYNTHETIC_QUESTIONS) if (e.paper.questions.some((p) => p.id === q.id)) assert.ok(!paper.includes(q.explanation));
    assert.equal(e.paper.timeLimitMinutes, 45);
    assert.equal(e.key.entries.length, 20);
    assert.ok(e.key.entries.every((k) => k.markingCriteria.length > 0));
    assert.match(e.paper.instructions, /does not change any AI lock or exam-lock/);
  });

  test('reproducible for a seed; choices are shuffled and the key remapped', () => {
    const a = buildExam(bank, { types: ['multiple-choice'], count: 8, seed: 'x' });
    assert.deepEqual(a, buildExam(bank, { types: ['multiple-choice'], count: 8, seed: 'x' }));
    for (const q of a.paper.questions) {
      const original = bank.get(q.id)!;
      const k = a.key.entries.find((e) => e.questionId === q.id)!.key;
      assert.equal(k.kind, 'choice');
      if (k.kind === 'choice' && original.key.kind === 'choice') assert.equal(q.choices![k.correctIndex], original.choices![original.key.correctIndex]);
    }
  });

  test('balances topics and avoids recently seen questions when possible', () => {
    const e = buildExam(bank, { topics: ['bio12.enzymes', 'bio12.protein-synthesis'], count: 4, seed: 'b' });
    assert.equal(e.paper.questions.filter((q) => q.topicId === 'bio12.enzymes').length, 2);
    const ex = buildExam(bank, { topics: ['bio12.enzymes'], count: 2, seed: 'b', exclude: ['b-enz-1'] });
    assert.ok(!ex.paper.questions.some((q) => q.id === 'b-enz-1'));
  });

  test('limits and malformed options', () => {
    assert.throws(() => buildExam(bank, { count: 101, seed: 's' }), /limit exceeded/);
    assert.throws(() => buildExam(bank, { count: 0, seed: 's' }), /count/);
    assert.throws(() => buildExam(bank, { count: 1, seed: 's', topics: ['NOT VALID'] }), /topics/);
    assert.throws(() => buildExam(bank, { count: 1, seed: 's', timeLimitMinutes: 0 }), /timeLimitMinutes/);
  });
});

describe('grading', () => {
  test('deterministic marking, review-required for written answers, topic summary and follow-up', async () => {
    const e = buildExam(bank, { topics: ['math.linear-equations', 'physics.forces'], count: 10, seed: 'g' });
    const responses: Record<string, string> = {};
    for (const q of e.paper.questions) {
      const k = e.key.entries.find((x) => x.questionId === q.id)!.key;
      if (q.topicId === 'physics.forces') responses[q.id] = k.kind === 'rubric' ? 'gravity pulls down and the normal force pushes up so they cancel' : k.kind === 'choice' ? String.fromCharCode(65 + ((k.correctIndex + 1) % 4)) : '999 N';
      else responses[q.id] = k.kind === 'numeric' ? String(k.value) : k.kind === 'choice' ? String.fromCharCode(65 + k.correctIndex) : 'equal sides keep the same solution';
    }
    const r = await gradeExam(e.paper, e.key, responses, { curriculum });
    const lin = r.byTopic.find((t) => t.topicId === 'math.linear-equations')!;
    assert.equal(lin.accuracy, 1);
    const forces = r.byTopic.find((t) => t.topicId === 'physics.forces')!;
    assert.equal(forces.accuracy, 0);
    assert.ok(r.pendingReview >= 1);
    const written = r.results.filter((x) => !x.certain);
    assert.ok(written.every((x) => x.status === 'review-required' && x.marks === 0 && x.provisionalMarks > 0));
    assert.deepEqual(r.followUp.map((f) => f.topicId), ['physics.forces']);
    assert.ok(r.securedMarks <= r.provisionalMarks);
  });

  test('unanswered, unknown ids and a key from another exam', async () => {
    const e = buildExam(bank, { count: 3, seed: 'u' });
    const r = await gradeExam(e.paper, e.key, {});
    assert.ok(r.results.every((x) => x.status === 'unanswered'));
    await assert.rejects(gradeExam(e.paper, e.key, { 'nope': 'x' }), /unknown question/);
    const other = buildExam(bank, { count: 3, seed: 'other' });
    await assert.rejects(gradeExam(e.paper, other.key, {}), /does not belong/);
  });

  test('a calculation checker (Agent 3 mock) resolves non-numeric calculation answers', async () => {
    const e = buildExam(bank, { topics: ['math.trigonometry'], count: 1, seed: 'c' });
    const q = e.paper.questions[0]!;
    const calls: string[] = [];
    const checker: CalculationChecker = { async check(expected, response) { calls.push(response); return response === 'sin(30°)' && expected === 0.5 ? 'correct' : 'unknown'; } };
    const r = await gradeExam(e.paper, e.key, { [q.id]: 'sin(30°)' }, { checker });
    assert.equal(r.results[0]!.status, 'correct');
    assert.deepEqual(calls, ['sin(30°)']);
    const without = await gradeExam(e.paper, e.key, { [q.id]: 'sin(30°)' });
    assert.equal(without.results[0]!.status, 'review-required');
  });

  test('cancellation stops grading', async () => {
    const e = buildExam(bank, { count: 3, seed: 'z' });
    await assert.rejects(gradeExam(e.paper, e.key, {}, { signal: AbortSignal.abort() }), /cancelled/);
  });

  test('contract PracticeExam conversion keeps answers for the separate key document', () => {
    const e = buildExam(bank, { topics: ['bio12.enzymes'], count: 3, seed: 'p' });
    const c = toContractExam(e, curriculum);
    assert.equal(c.questions.length, 3);
    assert.ok(c.questions.every((q) => q.topic === 'Enzymes' && q.answer.length > 0 && q.difficulty >= 1));
  });
});

describe('assessment primitives', () => {
  test('numbers, fractions, scientific notation and units', () => {
    assert.deepEqual(parseNumber('1/2'), { value: 0.5, unit: '' });
    assert.equal(parseNumber('3e8')!.value, 3e8);
    assert.equal(parseNumber('6.0 x 10^3 m')!.value, 6000);
    assert.equal(parseNumber('x = 4')!.value, 4);
    assert.equal(parseNumber('four'), null);
    assert.equal(assessNumeric('15 N', 15, { unit: 'N' }).status, 'correct');
    assert.equal(assessNumeric('15', 15, { unit: 'N' }).status, 'partially-correct');
    assert.equal(assessNumeric('15 kg', 15, { unit: 'N' }).status, 'review-required');
    assert.equal(assessNumeric('15.1', 15).status, 'correct');
    assert.equal(assessNumeric('16', 15).status, 'incorrect');
  });

  test('short answers: exact matches are certain, paraphrases need review', () => {
    assert.equal(assessShortAnswer('The Mitochondria', ['mitochondria', 'the mitochondria']).status, 'correct');
    const para = assessShortAnswer('it is the active site region', ['active site']);
    assert.equal(para.status, 'review-required');
    assert.equal(para.provisional, 'likely-correct');
    assert.equal(assessShortAnswer('', ['x']).status, 'incorrect');
  });
});
