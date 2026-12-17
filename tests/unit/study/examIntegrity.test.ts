// Batch 5 part H: exams — graph questions, single-subject and unit papers with marks targets, leakage
// through every surface (figure labels and metadata included), restriction through storage and
// release, stale releases, and unsupported answers never auto-graded correct. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertNoKeyLeak, buildAdvancedExam, buildExam, createCurriculum, createQuestionBank, examDocuments, examStorageRecords, gradeExam,
  graphInterpretationQuestion, releaseAnswerKey, stillReleased, SYNTHETIC_COURSES, SYNTHETIC_QUESTIONS, unsupportedCorrect,
} from '../../../src/study/index.ts';
import type { PresentationDocument } from '../../../src/study/index.ts';

const cur = createCurriculum(SYNTHETIC_COURSES);
const graphQ = graphInterpretationQuestion({ id: 'g-1', topicId: 'physics.kinematics', subject: 'physics', difficulty: 2, x: { label: 'time', unit: 's' }, y: { label: 'distance', unit: 'm' }, feature: 'gradient' });
const bank = createQuestionBank([...SYNTHETIC_QUESTIONS, graphQ]);

describe('graph-interpretation questions (H)', () => {
  test('the key comes from the axis units and is not in the prompt or figure', () => {
    assert.deepEqual(graphQ.key, { kind: 'text', accepted: ['velocity', 'velocity'] });
    assert.doesNotMatch(`${graphQ.prompt} ${graphQ.figure!.description}`, /velocity/i);
    const area = graphInterpretationQuestion({ id: 'g-2', topicId: 'physics.kinematics', subject: 'physics', difficulty: 3, x: { label: 'time', unit: 's' }, y: { label: 'speed', unit: 'm/s' }, feature: 'area' });
    assert.ok(area.key.kind === 'text' && area.key.accepted.includes('displacement'));
  });

  test('an axis label that names the answer, an unknown quantity or unsafe labels are refused', () => {
    assert.throws(() => graphInterpretationQuestion({ id: 'g-3', topicId: 'physics.kinematics', subject: 'physics', difficulty: 2, x: { label: 'time', unit: 's' }, y: { label: 'acceleration rate', unit: 'm/s' }, feature: 'gradient' }), /names the answer/);
    assert.throws(() => graphInterpretationQuestion({ id: 'g-4', topicId: 'physics.kinematics', subject: 'physics', difficulty: 2, x: { label: 'time', unit: 's' }, y: { label: 'thing', unit: 'K' }, feature: 'gradient' }));
    assert.throws(() => graphInterpretationQuestion({ id: 'g-5', topicId: 'physics.kinematics', subject: 'physics', difficulty: 2, x: { label: 'time<script>', unit: 's' }, y: { label: 'distance', unit: 'm' }, feature: 'gradient' }));
  });
});

describe('single-subject and unit papers (H)', () => {
  test('a physics-only mechanics paper with a marks target stays in its subject and unit', () => {
    const { exam, report } = buildAdvancedExam(bank, cur, { title: 'Mechanics check', seed: 's1', subjects: ['physics'], units: ['syn-phys-mechanics'], sections: [{ kind: 'mixed-topic', count: 4, targetMarks: 6 }] });
    const mech = new Set(['physics.kinematics', 'physics.forces', 'physics.energy']);
    assert.ok(exam.paper.questions.every((q) => mech.has(q.topicId)));
    assert.equal(report.subjects.length, 1);
    assert.equal(report.sections[0]!.targetMarks, 6);
  });
});

describe('leakage through every surface (H)', () => {
  const built = buildExam(createQuestionBank(SYNTHETIC_QUESTIONS), { count: 6, seed: 'leak', subject: 'biology' });
  const docs = examDocuments(built.paper, built.key);
  const textAnswer = built.key.entries.flatMap((e) => (e.key.kind === 'text' ? e.key.accepted : [])).find((a) => a.length >= 4);

  test('the generated paper passes', () => assert.doesNotThrow(() => assertNoKeyLeak(docs.paper, built.key)));

  test('an answer in a figure label or in document metadata is refused', { skip: textAnswer === undefined }, () => {
    const withLabel: PresentationDocument = { ...docs.paper, blocks: [...docs.paper.blocks, { type: 'question', number: 99, prompt: 'Label the diagram.', marks: 1, answerSpace: 'labels', figure: { description: 'A diagram.', labels: ['A', textAnswer!] } }] };
    assert.throws(() => assertNoKeyLeak(withLabel, built.key), /figure label/);
    assert.throws(() => assertNoKeyLeak({ ...docs.paper, id: `paper-${textAnswer}` }, built.key), /metadata/);
    assert.throws(() => assertNoKeyLeak({ ...docs.paper, pairedWith: `${textAnswer} sheet` }, built.key), /metadata/);
  });

  test('fails closed when one question\'s answer appears in another question (cross-question leak)', () => {
    const mixed = buildExam(bank, { count: 6, seed: 'leak', subject: 'physics' });
    assert.ok(mixed.paper.questions.some((q) => q.id === 'g-1'));
    assert.throws(() => examDocuments(mixed.paper, mixed.key), /answer key text/);
  });

  test('generated hash ids in metadata are not mistaken for numeric answers', () => {
    assert.doesNotThrow(() => assertNoKeyLeak({ ...docs.paper, id: 'exam-2-key-11', pairedWith: 'exam-2-key-11' }, built.key));
  });
});

describe('restriction through storage and release (H)', () => {
  const built = buildExam(bank, { count: 4, seed: 'store' });

  test('paper and key are separate records; the key is sealed until released; nothing is stored with storage off', () => {
    const r = examStorageRecords(built, { examRestricted: true, submitted: false, storageEnabled: true });
    assert.deepEqual(r.records.map((x) => [x.kind, x.sealed]), [['paper', false], ['answer-key', true]]);
    assert.ok(!JSON.stringify(r.records[0]!.content).includes('"key"'));
    assert.equal(examStorageRecords(built, { examRestricted: false, submitted: true, storageEnabled: true }).records[1]!.sealed, false);
    assert.deepEqual(examStorageRecords(built, { examRestricted: false, submitted: true, storageEnabled: false }).records, []);
    assert.equal(examStorageRecords(built, { examRestricted: 'no' as never, submitted: true, storageEnabled: true }).records[1]!.sealed, true, 'fails closed');
  });

  test('release fails closed and a cached release is withdrawn when a restriction is set later', () => {
    assert.equal(releaseAnswerKey(built, { examRestricted: true, submitted: true }).key, null);
    assert.equal(releaseAnswerKey(built, { examRestricted: false, submitted: false }).reason, 'not-submitted');
    assert.equal(releaseAnswerKey(built, { examRestricted: undefined as never, submitted: true }).reason, 'exam-restriction');
    const ok = releaseAnswerKey(built, { examRestricted: false, submitted: true });
    assert.equal(ok.reason, 'released');
    assert.equal(stillReleased(ok, built, { examRestricted: true, submitted: true }).key, null);
    const other = buildExam(bank, { count: 4, seed: 'other' });
    assert.equal(stillReleased(ok, other, { examRestricted: false, submitted: true }).key, null, 'a release for another exam is not reused');
  });
});

describe('unsupported answers are never auto-graded correct (H)', () => {
  test('non-numeric calculations without a checker, unknown checker verdicts and explanations secure no marks', async () => {
    const built = buildExam(bank, { count: 12, seed: 'unsupported', subject: 'mathematics', types: ['calculation', 'concept-explanation'] });
    const responses = Object.fromEntries(built.paper.questions.map((q) => [q.id, q.type === 'calculation' ? '2√3 (roughly)' : 'Both sides stay equal so the solution is the same.']));
    const none = await gradeExam(built.paper, built.key, responses);
    assert.deepEqual(unsupportedCorrect(none), []);
    const unknown = await gradeExam(built.paper, built.key, responses, { checker: { check: async () => 'unknown' } });
    assert.deepEqual(unsupportedCorrect(unknown), []);
    const throwing = await gradeExam(built.paper, built.key, responses, { checker: { check: async () => { throw new Error('engine down'); } } });
    assert.deepEqual(unsupportedCorrect(throwing), []);
    for (const r of [...none.results, ...unknown.results]) if (!r.certain) assert.equal(r.marks, 0);
    assert.ok(none.pendingReview > 0);
  });
});
