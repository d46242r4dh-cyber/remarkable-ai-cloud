// Curriculum intelligence (Agent 4, batch 2): validation reports with cycle paths, strict
// import with alignment honesty, user-defined courses, terminology, relations, coverage,
// readiness, note mapping, exam-topic selection and recommendations. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Course } from '../../../src/study/index.ts';
import {
  blueprintFromCoverage, buildBlueprintExam, checkReadiness, createCurriculum, createCurriculumKit, createQuestionBank, createStudyEngine,
  createNoteIndex, curriculumCoverage, defineCourse, deleteUserCourses, extractNotes, fixedClock, importCurriculum, loadUserCourses, mapNotesToCurriculum,
  recommendFromCurriculum, saveUserCourses, selectExamTopics, SYNTHETIC_COURSES, SYNTHETIC_QUESTIONS, validateCurriculumData,
} from '../../../src/study/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { biologyLectureNotes, mathLectureNotes } from '../../fixtures/study/notes.ts';

const curriculum = createCurriculum(SYNTHETIC_COURSES);
const topic = (id: string, prerequisites: string[] = [], extra: Record<string, unknown> = {}) => ({ id, title: id, objectives: [`Understand ${id}`], prerequisites, keywords: [id.split('.').pop()!], ...extra });
const course = (id: string, topics: ReturnType<typeof topic>[], extra: Record<string, unknown> = {}) => ({ id, subject: 'physics', title: `Course ${id}`, level: 'general', alignment: 'owner-supplied-unverified', sourceNote: 'Synthetic test course', units: [{ id: `${id}.u1`, title: 'Unit 1', topics }], ...extra });
const ev = (topicId: string, outcome: 'correct' | 'incorrect', n: number, subject: 'mathematics' | 'physics' | 'biology' = 'mathematics') =>
  Array.from({ length: n }, (_, i) => ({ topicId, subject, activity: 'practice' as const, outcome, hintsUsed: 0, at: `2026-12-0${1 + (i % 9)}T10:00:00.000Z` }));

describe('validation reports', () => {
  test('cycles are reported with their path; createCurriculum still refuses them', () => {
    const data = [course('c', [topic('p.a', ['p.c']), topic('p.b', ['p.a']), topic('p.c', ['p.b']), topic('p.d')])];
    const r = validateCurriculumData(data);
    assert.equal(r.ok, false);
    assert.equal(r.cycles.length, 1);
    const cyc = r.cycles[0]!;
    assert.equal(cyc[0], cyc.at(-1));
    assert.deepEqual(new Set(cyc), new Set(['p.a', 'p.b', 'p.c']));
    assert.throws(() => createCurriculum(data as Course[]), /cycle/);
  });

  test('unknown, self and duplicate references are all reported (not just the first)', () => {
    const data = [course('c', [topic('p.a', ['p.zz']), topic('p.b', ['p.b']), topic('p.a')]), course('c', [topic('p.e')])];
    const codes = validateCurriculumData(data).issues.map((i) => i.code).sort();
    assert.deepEqual(codes, ['duplicate-course', 'duplicate-topic', 'self-prerequisite', 'unknown-prerequisite']);
    assert.equal(validateCurriculumData(SYNTHETIC_COURSES).ok, true);
    assert.equal(validateCurriculumData('nope').ok, false);
  });

  test('a long chain and a big graph stay bounded', () => {
    const chain = Array.from({ length: 40 }, (_, i) => topic(`p.t${i}`, i === 0 ? [] : [`p.t${i - 1}`]));
    const r = validateCurriculumData([course('c', chain)]);
    assert.equal(r.ok, true);
    const cyclic = Array.from({ length: 40 }, (_, i) => topic(`p.t${i}`, [`p.t${(i + 1) % 40}`]));
    assert.ok(validateCurriculumData([course('c', cyclic)]).cycles.length <= 20);
  });
});

describe('import and user-defined courses', () => {
  const json = JSON.stringify({
    version: 1,
    courses: [course('phys-x', [topic('px.vectors'), topic('px.motion', ['px.vectors'])], { title: 'Official Physics 12 (Ministry approved)', alignment: 'owner-verified' })],
    glossary: [{ term: 'Vector', definition: 'A quantity with magnitude and direction.', topicId: 'px.vectors' }],
    relations: [{ from: 'px.motion', to: 'math.linear-equations', kind: 'applies-to' }],
  });

  test('claims of official status or verification are downgraded with a warning', () => {
    const r = importCurriculum(json, { base: SYNTHETIC_COURSES });
    const c = r.kit.curriculum.courses.find((x) => x.id === 'phys-x')!;
    assert.equal(c.alignment, 'owner-supplied-unverified');
    assert.ok(r.kit.warnings.some((w) => /unverified until you confirm/.test(w)));
    assert.equal(r.kit.lookupTerm('vector')[0]!.definition, 'A quantity with magnitude and direction.');
    assert.deepEqual(r.kit.related('px.motion').map((x) => x.kind).sort(), ['applies-to', 'prerequisite']);
    // Only an explicit owner action (not the data) marks a course verified.
    assert.equal(importCurriculum(json, { base: SYNTHETIC_COURSES, ownerVerified: true }).kit.curriculum.courses.find((x) => x.id === 'phys-x')!.alignment, 'owner-verified');
  });

  test('strict schema: bad JSON, unknown fields, cycles, unknown glossary topics, oversize', () => {
    for (const bad of ['{', JSON.stringify({ version: 2, courses: [] }), JSON.stringify({ version: 1, courses: [], extra: 1 }),
      JSON.stringify({ version: 1, courses: [course('c', [topic('p.a', ['p.b']), topic('p.b', ['p.a'])])] }),
      JSON.stringify({ version: 1, courses: [course('c', [topic('p.a')])], glossary: [{ term: 'x', definition: 'y', topicId: 'p.zz' }] }),
      JSON.stringify({ version: 1, courses: [course('c', [topic('p.a')])], relations: [{ from: 'p.a', to: 'p.a', kind: 'related' }] }),
      'x'.repeat(1_000_001)]) {
      assert.throws(() => importCurriculum(bad), /invalid|limit exceeded/, bad.slice(0, 60));
    }
  });

  test('user-defined courses are unverified, validated, persisted and deletable', async () => {
    const c = defineCourse({ id: 'my-bio', subject: 'biology', title: 'My biology revision', units: [{ id: 'my-bio.u1', title: 'Cells', topics: [topic('mb.cells'), topic('mb.transport', ['mb.cells'])] as never }] });
    assert.equal(c.alignment, 'owner-supplied-unverified');
    assert.match(c.sourceNote, /not verified/);
    assert.throws(() => defineCourse({ id: 'bad', subject: 'biology', title: 'Bad', units: [{ id: 'bad.u', title: 'U', topics: [topic('mb.x', ['mb.y'])] as never }] }), /unknown topic/);
    const store = createMemoryStore();
    await saveUserCourses(store, [c]);
    assert.equal((await loadUserCourses(store))[0]!.id, 'my-bio');
    await assert.rejects(saveUserCourses(store, SYNTHETIC_COURSES), /synthetic/);
    await store.put('study', 'curriculum.user', new TextEncoder().encode('{"v":1}'));
    await assert.rejects(loadUserCourses(store), /unreadable/);
    await deleteUserCourses(store);
    assert.deepEqual(await loadUserCourses(store), []);
  });
});

describe('coverage, readiness, note mapping and exam topics', () => {
  const events = [...ev('math.arithmetic', 'correct', 8), ...ev('math.linear-equations', 'incorrect', 6)];

  test('coverage statuses per topic, unit and course (alignment shown)', () => {
    const cov = curriculumCoverage(curriculum, { events, noteRefs: { 'math.quadratics': 2 }, cardTopics: ['math.functions'], courseId: SYNTHETIC_COURSES[0]!.id });
    const by = Object.fromEntries(cov.topics.map((t) => [t.topicId, t.status]));
    assert.equal(by['math.arithmetic'], 'secure');
    assert.equal(by['math.linear-equations'], 'practising');
    assert.equal(by['math.quadratics'], 'notes-only');
    assert.equal(by['math.functions'], 'notes-only');
    assert.equal(cov.courses.length, 1);
    assert.equal(cov.courses[0]!.alignment, 'synthetic-example');
    assert.ok(cov.courses[0]!.percentCovered > cov.courses[0]!.percentSecure);
    assert.throws(() => curriculumCoverage(curriculum, { events, courseId: 'nope' }), /courseId/);
  });

  test('readiness lists weak prerequisites; unknown evidence is reported, not assumed', () => {
    const r = checkReadiness(curriculum, 'math.quadratics', events);
    assert.equal(r.ready, false);
    assert.deepEqual(r.review.map((x) => x.topicId), ['math.linear-equations']);
    const fresh = checkReadiness(curriculum, 'math.quadratics', []);
    assert.equal(fresh.ready, true);
    assert.equal(fresh.unknown, true);
    assert.throws(() => checkReadiness(curriculum, 'math.nope', []), /unknown topic/);
  });

  test('note references map to topics (references only, no text)', () => {
    // Each lecture is extracted separately (subject detection is per extraction) and mapped into one shared index.
    const index = createNoteIndex();
    mapNotesToCurriculum(extractNotes(biologyLectureNotes(), { curriculum }), curriculum, index);
    const m = mapNotesToCurriculum(extractNotes(mathLectureNotes(), { curriculum }), curriculum, index);
    assert.ok(m.mapped > 0);
    assert.ok(Object.keys(m.byTopic).some((t) => t.startsWith('bio')));
    assert.ok(m.byTopic['math.linear-equations']!.length > 0);
    assert.ok(Object.values(m.byTopic).flat().every((r) => Object.keys(r).sort().join() === 'blockIndex,pageIndex,snapshot'));
  });

  test('exam topics: weakest-first, balanced across units, not-yet-secure; blueprint favours weak topics', () => {
    const cov = curriculumCoverage(curriculum, { events, courseId: SYNTHETIC_COURSES[0]!.id });
    assert.equal(selectExamTopics(cov, { count: 1, strategy: 'weakest-first' })[0], 'math.linear-equations');
    assert.ok(!selectExamTopics(cov, { count: 20, strategy: 'not-yet-secure' }).includes('math.arithmetic'));
    const balanced = selectExamTopics(cov, { count: 3 });
    const units = new Set(balanced.map((id) => cov.topics.find((t) => t.topicId === id)!.unitId));
    assert.equal(units.size, Math.min(3, new Set(cov.topics.map((t) => t.unitId)).size));
    const bp = blueprintFromCoverage(cov, ['math.linear-equations', 'math.arithmetic'], { title: 'Targeted', seed: 's', count: 6 });
    assert.ok(bp.topicWeights!['math.linear-equations']! > bp.topicWeights!['math.arithmetic']!);
    const exam = buildBlueprintExam(createQuestionBank(SYNTHETIC_QUESTIONS), bp, curriculum);
    assert.ok(exam.paper.questions.filter((q) => q.topicId === 'math.linear-equations').length >= exam.paper.questions.filter((q) => q.topicId === 'math.arithmetic').length);
    assert.throws(() => selectExamTopics(cov, { count: 0 }), /count/);
  });

  test('recommendations: weak prerequisite first, then in-progress, then ready-to-start', () => {
    const cov = curriculumCoverage(curriculum, { events: [...events, ...ev('math.quadratics', 'incorrect', 2)] });
    const rec = recommendFromCurriculum(curriculum, cov);
    assert.equal(rec[0]!.action, 'review-prerequisite');
    assert.equal(rec[0]!.topicId, 'math.linear-equations');
    assert.ok(rec.some((r) => r.action === 'start-next'));
  });

  test('engine: memory-disabled coverage uses no history; enabled uses it', async () => {
    const engine = createStudyEngine({ store: createMemoryStore(), clock: fixedClock('2026-12-14T10:00:00Z') });
    const off = await engine.curriculumCoverage('s', { notes: mathLectureNotes() });
    assert.ok(off.topics.every((t) => t.estimate.attempts === 0));
    assert.ok(off.topics.some((t) => t.status === 'notes-only'));
    await engine.memory.enable();
    for (const e of ev('math.linear-equations', 'incorrect', 6)) await engine.memory.record('s', e);
    assert.ok((await engine.curriculumCoverage('s')).topics.some((t) => t.status === 'practising'));
    assert.equal((await engine.readiness('s', 'Quadratic equations')).ready, false);
    assert.ok((await engine.curriculumRecommendations('s')).length > 0);
  });

  test('createCurriculumKit validates glossary and relations', () => {
    assert.throws(() => createCurriculumKit(SYNTHETIC_COURSES, { glossary: [{ term: 't', definition: 'd', topicId: 'math.arithmetic', extra: 1 }] }), /glossary/);
    assert.throws(() => createCurriculumKit(SYNTHETIC_COURSES, { relations: [{ from: 'math.arithmetic', to: 'math.functions', kind: 'owns' }] }), /kind/);
    const kit = createCurriculumKit(SYNTHETIC_COURSES, { relations: [{ from: 'physics.forces', to: 'physics.kinematics', kind: 'contrasts-with' }] });
    assert.ok(kit.related('physics.kinematics').some((r) => r.topicId === 'physics.forces' && r.kind === 'contrasts-with'));
  });
});
