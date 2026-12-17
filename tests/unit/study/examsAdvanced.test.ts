// Advanced practice exams (Agent 4, batch 2): blueprints, topic weighting, difficulty mixes,
// sections and weights, partial credit, review-required grading, comparisons, correction
// worksheets, follow-up exams and answer-key leakage. Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { BankQuestion, ExamBlueprint } from '../../../src/study/index.ts';
import {
  applyReview, apportion, buildBlueprintExam, compareResults, correctionWorksheet, createQuestionBank, followUpExam,
  gradeExam, gradeSectionedExam, paperLeaksKey, SYNTHETIC_QUESTIONS,
} from '../../../src/study/index.ts';

const bank = createQuestionBank(SYNTHETIC_QUESTIONS);
const BP: ExamBlueprint = {
  title: 'Mathematics mock', seed: 'mock-1', subject: 'mathematics', timeLimitMinutes: 40,
  sections: [
    { id: 'a', title: 'Section A: quick questions', count: 3, types: ['multiple-choice', 'true-false'], weightPercent: 30 },
    { id: 'b', title: 'Section B: calculations', count: 4, types: ['calculation'], topicWeights: { 'math.linear-equations': 3, 'math.arithmetic': 1 }, weightPercent: 70 },
  ],
};
const KEY_WORDS = /"(correctIndex|accepted|modelAnswer|explanation|markingCriteria|criteria|partial|key)"\s*:/;
/** Certainly-wrong responses (readable, so they are marked with certainty, not sent to review). */
function wrongResponses(e: { key: { entries: readonly { questionId: string; key: { kind: string; value?: unknown; correctIndex?: number } }[] } }): Record<string, string> {
  return Object.fromEntries(e.key.entries.map((k) => [k.questionId,
    k.key.kind === 'numeric' ? String((k.key.value as number) + 100) : k.key.kind === 'boolean' ? String(!k.key.value) : k.key.kind === 'choice' ? 'ABCDEFGH'[((k.key.correctIndex ?? 0) + 1) % 4]! : '']));
}

describe('blueprints', () => {
  test('apportion is exact and deterministic (largest remainder)', () => {
    assert.deepEqual(apportion(10, { a: 1, b: 1, c: 1 }), { a: 4, b: 3, c: 3 });
    assert.deepEqual(apportion(4, { x: 3, y: 1 }), { x: 3, y: 1 });
    const r = apportion(7, { p: 0.2, q: 0.5, r: 0.3 });
    assert.equal(Object.values(r).reduce((a, b) => a + b, 0), 7);
    assert.deepEqual(apportion(5, {}), {});
  });

  test('sections, types, topic weights; continuous numbering; deterministic', () => {
    const e1 = buildBlueprintExam(bank, BP);
    const e2 = buildBlueprintExam(bank, BP);
    assert.deepEqual(e1, e2);
    assert.equal(e1.paper.sections.length, 2);
    assert.ok(e1.paper.sections[0]!.questions.every((q) => ['multiple-choice', 'true-false'].includes(q.type)));
    assert.ok(e1.paper.sections[1]!.questions.every((q) => q.type === 'calculation'));
    assert.deepEqual(e1.paper.questions.map((q) => q.number), e1.paper.questions.map((_, i) => i + 1));
    const lin = e1.report.topics.find((t) => t.topicId === 'math.linear-equations')!;
    assert.equal(lin.target, 3);
    assert.equal(e1.paper.sections[1]!.questions.filter((q) => q.topicId === 'math.linear-equations').length, 3);
    assert.equal(new Set(e1.paper.questions.map((q) => q.id)).size, e1.paper.questions.length, 'no question twice');
    assert.equal(e1.paper.timing, 'advisory');
    assert.match(e1.paper.instructions, /guide only; nothing in this app times or enforces it/);
    assert.match(e1.paper.instructions, /does not change any AI lock or exam-lock/);
  });

  test('difficulty distribution is targeted and reported; shortfalls are warned', () => {
    const e = buildBlueprintExam(bank, { title: 'Mix', seed: 's', sections: [{ id: 'x', title: 'All', count: 6, difficulty: { beginner: 1, intermediate: 1, advanced: 1 } }] });
    const d = Object.fromEntries(e.report.difficulty.map((x) => [x.level, x]));
    assert.equal(d.beginner!.target + d.intermediate!.target + d.advanced!.target, 6);
    assert.equal(d.beginner!.actual, 2);
    assert.equal(d.advanced!.actual, 2);
    const short = buildBlueprintExam(bank, { title: 'Short', seed: 's', subject: 'mathematics', sections: [{ id: 'x', title: 'X', count: 30, types: ['true-false'] }] });
    assert.ok(short.warnings.some((w) => /could be selected/.test(w)));
  });

  test('blueprint validation and resource bounds', () => {
    const bad: unknown[] = [
      { ...BP, sections: [] },
      { ...BP, sections: Array.from({ length: 7 }, (_, i) => ({ id: `s${i}`, title: 'S', count: 1 })) },
      { ...BP, sections: [{ id: 'a', title: 'A', count: 1 }, { id: 'a', title: 'B', count: 1 }] },
      { ...BP, sections: [{ id: 'a', title: 'A', count: 1, weightPercent: 50 }, { id: 'b', title: 'B', count: 1 }] },
      { ...BP, sections: [{ id: 'a', title: 'A', count: 1, weightPercent: 50 }, { id: 'b', title: 'B', count: 1, weightPercent: 40 }] },
      { ...BP, sections: [{ id: 'a', title: 'A', count: 1, topicWeights: { 'BAD ID': 1 } }] },
      { ...BP, sections: [{ id: 'a', title: 'A', count: 1, difficulty: { expert: 1 } }] },
      { ...BP, sections: [{ id: 'a', title: 'A', count: 0 }] },
      { ...BP, sections: [{ id: 'a', title: 'A', count: 31 }] },
      { ...BP, timeLimitMinutes: 0 },
      { ...BP, seed: '' },
    ];
    for (const b of bad) assert.throws(() => buildBlueprintExam(bank, b as ExamBlueprint), /invalid|limit exceeded/, JSON.stringify(b).slice(0, 80));
  });
});

describe('answer-key separation (adversarial)', () => {
  test('the paper never contains key fields, explanations or model answers', () => {
    const e = buildBlueprintExam(bank, { title: 'All types', seed: 'k', sections: [{ id: 'x', title: 'X', count: 30 }] });
    const json = JSON.stringify(e.paper);
    assert.doesNotMatch(json, KEY_WORDS);
    for (const entry of e.key.entries) {
      assert.ok(!json.includes(entry.explanation), entry.questionId);
      if (entry.key.kind === 'rubric') assert.ok(!json.includes(entry.key.modelAnswer));
    }
    assert.deepEqual(paperLeaksKey(e.paper, e.key), []);
  });

  test('a bank question whose prompt contains its own answer is dropped (fail closed)', () => {
    const leaky: BankQuestion = { id: 'leak-1', type: 'short-answer', prompt: 'Photosynthesis happens in the chloroplast. Where does photosynthesis happen?', topicId: 'bio11.cell-structure', subject: 'biology', difficulty: 2, marks: 1, key: { kind: 'text', accepted: ['the chloroplast'] }, explanation: 'Chloroplasts contain chlorophyll.', source: 'synthetic' };
    const ok: BankQuestion = { ...leaky, id: 'ok-1', prompt: 'Which organelle carries out photosynthesis?' };
    const e = buildBlueprintExam(createQuestionBank([leaky, ok]), { title: 'Leak', seed: 's', sections: [{ id: 'x', title: 'X', count: 2 }] });
    assert.deepEqual(e.paper.questions.map((q) => q.id), ['ok-1']);
    assert.deepEqual(e.key.entries.map((k) => k.questionId), ['ok-1']);
    assert.ok(e.warnings.some((w) => /revealed the answer/.test(w)));
  });

  test('paperLeaksKey detects key fields smuggled into a paper object', () => {
    const e = buildBlueprintExam(bank, BP);
    const tampered = { ...e.paper, questions: e.paper.questions.map((q, i) => (i === 0 ? { ...q, key: e.key.entries[0]!.key } : q)) };
    assert.ok(paperLeaksKey(tampered, e.key).includes('paper contains key fields'));
  });
});

describe('grading: partial credit, review-required and section weights', () => {
  const numeric: BankQuestion = { id: 'p-num', type: 'calculation', prompt: 'A car travels 100 m in 8 s. Find its average speed in m/s.', topicId: 'physics.kinematics', subject: 'physics', difficulty: 2, marks: 2, key: { kind: 'numeric', value: 12.5, relTolerance: 0.01, unit: 'm/s' }, explanation: 'Speed = distance / time.', source: 'synthetic', partial: [{ kind: 'numeric-tolerance', relTolerance: 0.1, fraction: 0.5 }] };
  const short: BankQuestion = { id: 'p-txt', type: 'short-answer', prompt: 'Name the molecule that carries the genetic code from DNA to the ribosome.', topicId: 'bio12.protein-synthesis', subject: 'biology', difficulty: 2, marks: 2, key: { kind: 'text', accepted: ['mRNA', 'messenger RNA'] }, explanation: 'Transcription produces mRNA.', source: 'synthetic', partial: [{ kind: 'accepted', answers: ['RNA'], fraction: 0.5 }] };
  const essay = SYNTHETIC_QUESTIONS.find((q) => q.type === 'concept-explanation')!;
  const pb = createQuestionBank([numeric, short, essay]);
  const exam = buildBlueprintExam(pb, { title: 'Partial', seed: 'p', sections: [{ id: 'one', title: 'One', count: 2, types: ['calculation', 'short-answer'], weightPercent: 50 }, { id: 'two', title: 'Two', count: 1, weightPercent: 50 }] });

  test('deterministic partial credit is certain; review-required stays provisional', async () => {
    const r = await gradeSectionedExam(exam, { 'p-num': '13 m/s', 'p-txt': 'RNA', [essay.id]: 'Both sides stay equal so the balance and the same solution hold.' });
    const by = Object.fromEntries(r.results.map((x) => [x.questionId, x]));
    assert.equal(by['p-num']!.status, 'partially-correct');
    assert.equal(by['p-num']!.marks, 1);
    assert.equal(by['p-num']!.certain, true);
    assert.equal(by['p-txt']!.marks, 1);
    assert.equal(by[essay.id]!.status, 'review-required');
    assert.equal(by[essay.id]!.marks, 0);
    assert.ok(by[essay.id]!.provisionalMarks > 0);
    assert.equal(r.securedPercent, 25); // 2/4 of a 50% section, 0 of the other
    // Outside the partial tolerance: no credit.
    const far = await gradeExam(exam.paper, exam.key, { 'p-num': '20 m/s' });
    assert.equal(far.results.find((x) => x.questionId === 'p-num')!.marks, 0);
  });

  test('review decisions apply only to uncertain questions, in half-mark steps', async () => {
    const r = await gradeSectionedExam(exam, { 'p-num': '12.5 m/s', [essay.id]: 'balance' });
    const reviewed = applyReview(exam.paper, r, [{ questionId: essay.id, marks: 1.5, note: 'Good idea, incomplete.' }]);
    const q = reviewed.results.find((x) => x.questionId === essay.id)!;
    assert.equal(q.certain, true);
    assert.equal(q.marks, 1.5);
    assert.equal(reviewed.pendingReview, 0);
    assert.ok('sections' in reviewed);
    assert.throws(() => applyReview(exam.paper, r, [{ questionId: 'p-num', marks: 0 }]), /certainty/);
    assert.throws(() => applyReview(exam.paper, r, [{ questionId: essay.id, marks: 1.3 }]), /marks/);
    assert.throws(() => applyReview(exam.paper, r, [{ questionId: essay.id, marks: 99 }]), /marks/);
    assert.throws(() => applyReview(exam.paper, r, [{ questionId: 'unknown', marks: 1 }]), /questionId/);
  });

  test('partial-credit rules are validated', () => {
    assert.throws(() => createQuestionBank([{ ...numeric, partial: [{ kind: 'numeric-tolerance', relTolerance: 0.005, fraction: 0.5 }] }]), /partial/);
    assert.throws(() => createQuestionBank([{ ...numeric, partial: [{ kind: 'numeric-tolerance', relTolerance: 0.1, fraction: 1 }] }]), /partial/);
    assert.throws(() => createQuestionBank([{ ...short, partial: [{ kind: 'numeric-tolerance', relTolerance: 0.1, fraction: 0.5 }] }]), /partial/);
    assert.throws(() => createQuestionBank([{ ...short, partial: [{ kind: 'mystery', fraction: 0.5 } as never] }]), /partial/);
  });
});

describe('after the exam', () => {
  test('comparison across attempts uses secured marks and reports topic trends', async () => {
    const e = buildBlueprintExam(bank, BP);
    const wrong = wrongResponses(e);
    const right = Object.fromEntries(e.key.entries.map((k) => [k.questionId, k.key.kind === 'numeric' ? String(k.key.value) : k.key.kind === 'boolean' ? String(k.key.value) : k.key.kind === 'choice' ? 'ABCDEFGH'[k.key.correctIndex]! : 'zzz']));
    const r1 = await gradeExam(e.paper, e.key, wrong);
    const r2 = await gradeExam(e.paper, e.key, right);
    const c = compareResults([r1, r2]);
    assert.ok(c.attempts[1]!.percent > c.attempts[0]!.percent);
    assert.ok(c.topics.some((t) => t.trend === 'improving'));
    assert.match(c.summary, /^Up/);
    assert.throws(() => compareResults([r1]), /at least two/);
  });

  test('correction worksheet shows corrections and retries; retry answers only in the retry key', async () => {
    const e = buildBlueprintExam(bank, BP);
    const responses = Object.fromEntries(e.paper.questions.map((q) => [q.id, '999']));
    const r = await gradeExam(e.paper, e.key, responses);
    const w = correctionWorksheet(bank, e, r, responses, 'w1');
    assert.ok(w.items.length > 0);
    assert.ok(w.items.every((i) => i.correction.length > 0 && i.yourAnswer === '999'));
    const retries = w.items.flatMap((i) => (i.retry === undefined ? [] : [i.retry]));
    assert.ok(retries.length > 0);
    assert.ok(retries.every((q) => !e.paper.questions.some((p) => p.id === q.id)), 'retries are new questions');
    assert.doesNotMatch(JSON.stringify(retries), KEY_WORDS);
    assert.equal(w.retryKey.entries.length, retries.length);
  });

  test('follow-up exam targets weak topics and excludes questions already seen', async () => {
    const e = buildBlueprintExam(bank, BP);
    const r = await gradeExam(e.paper, e.key, wrongResponses(e));
    assert.ok(r.followUp.length > 0);
    const f = followUpExam(bank, e.paper, r, { seed: 'f1', count: 4 });
    assert.ok(f.paper.questions.every((q) => !e.paper.questions.some((p) => p.id === q.id)) || f.warnings.length > 0);
    const weak = new Set(r.followUp.map((x) => x.topicId));
    assert.ok(f.paper.questions.every((q) => weak.has(q.topicId)));
    assert.doesNotMatch(JSON.stringify(f.paper), KEY_WORDS);
  });
});
