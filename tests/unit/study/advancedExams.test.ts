// Advanced practice exams (batch 4 part G). Synthetic bank and curriculum only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyReview, buildAdvancedExam, createCurriculum, createQuestionBank, gradeSectionedExam, markingGuide, paperLeaksKey, parseLabelResponse,
  partialCreditProposals, postExamRecommendations, releaseMarkingGuide, SYNTHETIC_COURSES, SYNTHETIC_QUESTIONS, validateQuestion,
} from '../../../src/study/index.ts';

const cur = createCurriculum(SYNTHETIC_COURSES);
const bank = createQuestionBank(SYNTHETIC_QUESTIONS);
const spec = {
  title: 'Mixed science practice', seed: 'adv-1', subjects: ['biology', 'physics'] as const,
  sections: [{ kind: 'short-answer' as const, count: 3 }, { kind: 'calculation' as const, count: 2, targetMarks: 4 }, { kind: 'diagram-based' as const, count: 2 }, { kind: 'extended-response' as const, count: 1 }, { kind: 'mixed-topic' as const, count: 3 }],
  difficulty: { beginner: 1, intermediate: 1 },
};

describe('building', () => {
  test('several subjects, configurable sections and marks targets, with a report', () => {
    const { exam, report } = buildAdvancedExam(bank, cur, { ...spec, subjects: [...spec.subjects] });
    assert.deepEqual(report.subjects.map((s) => s.subject), ['biology', 'physics']);
    assert.ok(report.subjects.every((s) => s.questions > 0), JSON.stringify(report));
    assert.equal(exam.paper.sections.length, 5);
    const diagram = report.sections.find((s) => s.kind === 'diagram-based')!;
    assert.ok(diagram.diagramQuestions >= 1);
    assert.ok(exam.paper.questions.some((q) => q.figure !== undefined && q.figure.labels !== undefined));
    assert.deepEqual(paperLeaksKey(exam.paper, exam.key), []);
    assert.ok(!JSON.stringify(exam.paper).includes('cytoplasm'), 'diagram answers are never on the paper');
    const again = buildAdvancedExam(bank, cur, { ...spec, subjects: [...spec.subjects] });
    assert.deepEqual(again.exam.paper, exam.paper, 'same seed, same paper');
  });

  test('unit selection limits the topics; unknown units fail closed', () => {
    const { exam } = buildAdvancedExam(bank, cur, { title: 'Algebra only', seed: 's', subjects: ['mathematics'], units: ['syn-math-algebra'], sections: [{ kind: 'mixed-topic', count: 4 }] });
    const unitTopics = new Set(cur.courses.flatMap((c) => c.units).find((u) => u.id === 'syn-math-algebra')!.topics.map((t) => t.id));
    assert.ok(exam.paper.questions.every((q) => unitTopics.has(q.topicId)));
    assert.throws(() => buildAdvancedExam(bank, cur, { title: 'x', seed: 's', subjects: ['mathematics'], units: ['syn-bio11-cells'], sections: [{ kind: 'mixed-topic', count: 2 }] }), /unit/);
    assert.throws(() => buildAdvancedExam(bank, cur, { title: 'x', seed: 's', subjects: [], sections: [{ kind: 'mixed-topic', count: 2 }] }));
    assert.throws(() => buildAdvancedExam(bank, cur, { title: 'x', seed: 's', subjects: ['physics'], sections: [{ kind: 'essay' as never, count: 2 }] }));
  });

  test('a marks target that cannot be met is reported, not silently ignored', () => {
    const { report } = buildAdvancedExam(bank, cur, { title: 'x', seed: 's', subjects: ['physics'], sections: [{ kind: 'short-answer', count: 1, targetMarks: 40 }] });
    assert.ok(report.warnings.some((w) => /target of 40/.test(w)));
  });
});

describe('diagram questions', () => {
  test('labels must match the figure, one mark each; answers parse per label', () => {
    const base = SYNTHETIC_QUESTIONS.find((q) => q.id === 'b-cell-d1')!;
    assert.throws(() => validateQuestion({ ...base, figure: { description: 'cell', labels: ['A', 'B'] } }), /figure/);
    assert.throws(() => validateQuestion({ ...base, figure: undefined } as never), /figure/);
    assert.throws(() => validateQuestion({ ...base, marks: 2 }), /label/);
    assert.deepEqual(parseLabelResponse('A: nucleus; b = cell membrane\nC) cytoplasm'), { A: 'nucleus', B: 'cell membrane', C: 'cytoplasm' });
  });

  test('graded through the exam: exact labels certain; uncertain spellings to review', async () => {
    const { exam } = buildAdvancedExam(bank, cur, { title: 'Cells', seed: 'd', subjects: ['biology'], units: ['syn-bio11-cells'], sections: [{ kind: 'diagram-based', count: 1 }] });
    const q = exam.paper.questions.find((x) => x.type === 'diagram-labelling');
    assert.ok(q, 'diagram question selected');
    const ok = await gradeSectionedExam(exam, { [q.id]: 'A: nucleus; B: membrane; C: cytoplasm' });
    assert.deepEqual([ok.results[0]!.status, ok.results[0]!.marks, ok.results[0]!.certain], ['correct', 3, true]);
    const unsure = await gradeSectionedExam(exam, { [q.id]: 'A: nucleus; B: membrane; C: cytoplasim' });
    assert.deepEqual([unsure.results[0]!.status, unsure.results[0]!.certain, unsure.results[0]!.marks], ['review-required', false, 0]);
  });
});

describe('marking guide, restriction and partial credit', () => {
  test('the guide has mark points, accept and do-not-accept notes, and flags review items', () => {
    const { exam } = buildAdvancedExam(bank, cur, { ...spec, subjects: [...spec.subjects] });
    const g = markingGuide(exam);
    assert.equal(g.entries.length, exam.paper.questions.length);
    for (const e of g.entries) {
      assert.ok(e.markPoints.length > 0 && e.doNotAccept.length > 0, e.questionId);
      assert.equal(e.markPoints.reduce((a, m) => a + m.marks, 0), e.maxMarks, `${e.questionId} mark points sum to the marks`);
    }
    assert.ok(g.entries.some((e) => e.reviewRequired));
    assert.match(g.notice, /Check this yourself/);
    assert.ok(!('guide' in exam.paper) && !JSON.stringify(exam.paper).includes('markPoints'));
  });

  test('exam restriction is authoritative and fails closed; nothing before submission', () => {
    const { exam } = buildAdvancedExam(bank, cur, { ...spec, subjects: [...spec.subjects] });
    assert.deepEqual(releaseMarkingGuide(exam, { examRestricted: true, submitted: true }), { guide: null, reason: 'exam-restriction' });
    assert.equal(releaseMarkingGuide(exam, { examRestricted: 'no' as never, submitted: true }).guide, null);
    assert.equal(releaseMarkingGuide(exam, null as never).guide, null);
    assert.deepEqual(releaseMarkingGuide(exam, { examRestricted: false, submitted: false }), { guide: null, reason: 'not-submitted' });
    assert.equal(releaseMarkingGuide(exam, { examRestricted: false, submitted: true }).reason, 'released');
  });

  test('partial-credit proposals cover exactly the uncertain answers and are confirmed by review', async () => {
    const { exam } = buildAdvancedExam(bank, cur, { title: 'Bio', seed: 'p', subjects: ['biology'], sections: [{ kind: 'extended-response', count: 2 }] });
    const responses = Object.fromEntries(exam.paper.questions.map((q) => [q.id, 'The enzyme denatures because the active site changes shape; transcription makes mRNA in the nucleus.']));
    const result = await gradeSectionedExam(exam, responses);
    const proposals = partialCreditProposals(result);
    assert.equal(proposals.length, result.pendingReview);
    assert.ok(proposals.every((p) => p.status === 'proposed' && /Check this yourself/.test(p.reason)));
    const reviewed = applyReview(exam.paper, result, proposals.map((p) => ({ questionId: p.questionId, marks: p.proposedMarks })));
    assert.equal(reviewed.pendingReview, 0);
  });
});

describe('post-exam recommendations', () => {
  const topic = (topicId: string, secured: number, max: number, pending = 0) => ({ topicId, questions: 2, securedMarks: secured, maxMarks: max, pendingReview: pending, accuracy: max - 0 === 0 ? null : Math.round((secured / max) * 100) / 100 });
  const result = (byTopic: ReturnType<typeof topic>[]) => ({ examId: 'e', results: byTopic.map((t, i) => ({ number: i + 1, questionId: `q${i}`, topicId: t.topicId, status: 'incorrect' as const, certain: t.pendingReview === 0, marks: t.securedMarks, provisionalMarks: t.securedMarks, maxMarks: t.maxMarks, reason: 'r' })), securedMarks: 0, provisionalMarks: 0, totalMarks: 0, pendingReview: byTopic.reduce((a, t) => a + t.pendingReview, 0), byTopic, followUp: [] });

  test('a weak prerequisite comes first; every recommendation has evidence with denominators', () => {
    const recs = postExamRecommendations(result([topic('math.arithmetic', 1, 4), topic('math.linear-equations', 1, 6), topic('physics.circuits', 1, 4)]), cur);
    assert.ok(recs.length > 0 && recs.length <= 3);
    assert.deepEqual([recs[0]!.action, recs[0]!.topicId], ['review-prerequisite-first', 'math.arithmetic']);
    assert.match(recs[0]!.reasoning, /builds on math\.arithmetic/);
    assert.equal(new Set(recs.map((r) => r.topicId)).size, recs.length, 'one recommendation per topic');
    for (const r of recs) { assert.ok(r.evidence.every((e) => /\d+ of \d+/.test(e)), JSON.stringify(r)); assert.ok(r.reasoning.length > 0); }
  });

  test('pending review comes first; strong results suggest a harder attempt', () => {
    assert.equal(postExamRecommendations(result([topic('math.arithmetic', 0, 4, 2)]), cur)[0]!.action, 'finish-review');
    assert.equal(postExamRecommendations(result([topic('math.arithmetic', 4, 4)]), cur)[0]!.action, 'retry-harder');
  });

  test('a fully unanswerable attempt (everything to review) does not invent weaknesses', async () => {
    const { exam } = buildAdvancedExam(bank, cur, { title: 'Algebra', seed: 'r', subjects: ['mathematics'], units: ['syn-math-algebra'], sections: [{ kind: 'mixed-topic', count: 9 }] });
    const r = await gradeSectionedExam(exam, Object.fromEntries(exam.paper.questions.map((q) => [q.id, 'zzz'])));
    assert.deepEqual(postExamRecommendations(r, cur).map((x) => x.action), ['finish-review']);
  });
});
