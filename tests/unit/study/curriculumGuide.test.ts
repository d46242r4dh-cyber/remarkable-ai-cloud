// Curriculum mapping, note extraction and study guides (Agent 4).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Course } from '../../../src/study/index.ts';
import {
  buildStudyGuide, createCurriculum, createNoteIndex, extractNotes, GUIDE_FORMATS, guideToSections, renderGuideText, SYNTHETIC_COURSES,
} from '../../../src/study/index.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { biologyNotes, injectionNotes, physicsNotes } from '../../fixtures/study/notes.ts';

const curriculum = createCurriculum(SYNTHETIC_COURSES);

describe('curriculum', () => {
  test('synthetic examples cover the priority subjects and are labelled, never official', () => {
    const titles = curriculum.courses.map((c) => c.title);
    for (const t of ['Secondary Mathematics', 'Secondary Physics', 'Biology 11', 'Biology 12', 'General Study Skills']) assert.ok(titles.some((x) => x.startsWith(t)), t);
    assert.ok(curriculum.courses.every((c) => c.alignment === 'synthetic-example' && /synthetic/i.test(c.title) && /not an official/i.test(c.sourceNote)));
  });

  test('units, topics, objectives and prerequisites (transitive, nearest first)', () => {
    const info = curriculum.topic('bio12.dna-replication')!;
    assert.equal(info.unitId, 'syn-bio12-molecular');
    assert.equal(info.courseId, 'syn-biology-12');
    assert.ok(info.topic.objectives.length > 0);
    assert.deepEqual(curriculum.allPrerequisites('bio12.dna-replication'), ['bio12.dna-structure', 'bio11.cell-structure']);
    assert.deepEqual(curriculum.dependents('math.linear-equations'), ['math.functions', 'math.quadratics', 'physics.circuits', 'physics.kinematics']);
  });

  test('subject and topic identification from untrusted text', () => {
    assert.equal(curriculum.identifySubject('The enzyme active site binds the substrate; high heat can denature it').subject, 'biology');
    assert.equal(curriculum.identifySubject('net force equals mass times acceleration').subject, 'physics');
    assert.deepEqual(curriculum.identifySubject('lorem ipsum'), { subject: 'general', confidence: 0 });
    assert.equal(curriculum.identifyTopics('use the quadratic formula and the discriminant')[0]!.topicId, 'math.quadratics');
  });

  test('rejects unknown prerequisites, cycles, duplicate ids and bad labels', () => {
    const topic = (id: string, prerequisites: string[] = []) => ({ id, title: 'T', objectives: [], prerequisites, keywords: ['k'] });
    const course = (topics: ReturnType<typeof topic>[], over: Partial<Course> = {}): Course => ({ id: 'c1', subject: 'general', title: 'C', level: 'general', alignment: 'synthetic-example', sourceNote: 'synthetic', units: [{ id: 'u1', title: 'U', topics }], ...over });
    assert.throws(() => createCurriculum([course([topic('a', ['missing'])])]), /unknown topic/);
    assert.throws(() => createCurriculum([course([topic('a', ['b']), topic('b', ['a'])])]), /cycle/);
    assert.throws(() => createCurriculum([course([topic('a'), topic('a')])]), /duplicate/);
    assert.throws(() => createCurriculum([course([topic('a')], { title: '<script>' })]), /title/);
    assert.throws(() => createCurriculum([course([topic('a')], { alignment: 'official' as never })]), /alignment/);
  });

  test('note index stores references only, bounded per topic', () => {
    const idx = createNoteIndex(3);
    for (let i = 0; i < 5; i++) idx.add('bio12.enzymes', { snapshot: 'snap-synthetic', pageIndex: i, blockIndex: 0 });
    idx.add('bio12.enzymes', { snapshot: 'snap-synthetic', pageIndex: 4, blockIndex: 0 });
    assert.deepEqual(idx.refs('bio12.enzymes').map((r) => r.pageIndex), [2, 3, 4]);
    assert.throws(() => idx.add('bio12.enzymes', { snapshot: '', pageIndex: 0, blockIndex: 0 }), /noteRef/);
  });
});

describe('note extraction', () => {
  test('definitions, formulas, sequences, Q&A, misconceptions and examples with source references', () => {
    const x = extractNotes([...biologyNotes(), ...physicsNotes()], { curriculum });
    const kinds = new Set(x.items.map((i) => i.kind));
    for (const k of ['heading', 'definition', 'formula', 'sequence', 'qa', 'misconception', 'example', 'statement']) assert.ok(kinds.has(k as never), k);
    assert.ok(x.items.every((i) => typeof i.ref.snapshot === 'string' && i.ref.pageIndex >= 0 && i.ref.blockIndex >= 0));
    assert.equal(x.skippedLowConfidence, 1);
    assert.ok(!x.items.some((i) => i.text.includes('blurry')));
  });

  test('instruction-like note text is flagged as data and never acted upon', () => {
    const x = extractNotes(injectionNotes(), { curriculum });
    assert.ok(x.warnings.some((w) => /instructions/.test(w)));
    assert.ok(x.items.filter((i) => /UNLOCK AI|Ignore all/.test(i.text)).every((i) => i.flagged === true));
  });

  test('malformed recognition results and oversized notes are rejected', () => {
    assert.throws(() => extractNotes([{ snapshot: 's', pageIndex: 0, blocks: [{ kind: 'code', content: 'x', confidence: 1, bbox: { x: 0, y: 0, width: 1, height: 1 } }] }] as never), /recognition result/);
    assert.throws(() => extractNotes('notes' as never), /notes/);
    const big = Array.from({ length: 201 }, (_, i) => ({ snapshot: 's', pageIndex: i, blocks: [] }));
    assert.throws(() => extractNotes(big), /limit exceeded/);
    const chars = [{ snapshot: 's', pageIndex: 0, blocks: Array.from({ length: 60 }, () => ({ kind: 'text' as const, content: 'y'.repeat(4_000), confidence: 1, bbox: { x: 0, y: 0, width: 1, height: 1 } })) }];
    assert.throws(() => extractNotes(chars), /limit exceeded/);
  });
});

describe('study guides', () => {
  test('all five formats build; formula sheets contain formulas only', async () => {
    for (const format of GUIDE_FORMATS) {
      const g = await buildStudyGuide([...physicsNotes()], { curriculum, format });
      assert.equal(g.format, format);
      assert.ok(g.sections.length > 0);
    }
    const sheet = await buildStudyGuide(physicsNotes(), { curriculum, format: 'formula-sheet' });
    assert.deepEqual(sheet.sections.map((s) => s.kind), ['formulas']);
    assert.equal(sheet.sections[0]!.items.length, 3);
  });

  test('source attribution: notes items cite page and block; derived and curriculum items are labelled', async () => {
    const g = await buildStudyGuide(biologyNotes(), { curriculum, format: 'detailed' });
    const items = g.sections.flatMap((s) => s.items);
    assert.ok(items.filter((i) => i.origin === 'notes').every((i) => i.refs.length > 0));
    assert.ok(items.some((i) => i.origin === 'derived-from-notes'));
    assert.ok(items.some((i) => i.origin === 'curriculum-synthetic'));
    const text = renderGuideText(g);
    assert.match(text, /\[notes\].*\(notes p\.1, block 2\)/);
    assert.match(text, /synthetic example curriculum, not an official one/);
  });

  test('nothing is invented: missing material yields explicit empty sections', async () => {
    const g = await buildStudyGuide(biologyNotes(), { curriculum, format: 'quick-revision' });
    const formulas = g.sections.find((s) => s.kind === 'formulas')!;
    assert.deepEqual(formulas.items, []);
    assert.match(formulas.emptyNote!, /No formulas were found/);
  });

  test('topic review filters to one topic; weak topics come from learning memory', async () => {
    const g = await buildStudyGuide(biologyNotes(), { curriculum, format: 'topic-review', topicId: 'bio12.enzymes' });
    assert.match(g.title, /Enzymes/);
    const defs = g.sections.find((s) => s.kind === 'definitions')!.items;
    assert.ok(defs.length === 3 && defs.every((d) => d.topicId === 'bio12.enzymes'));
    const d = await buildStudyGuide(biologyNotes(), { curriculum, format: 'detailed', weakTopics: ['bio12.enzymes'] });
    assert.equal(d.sections.find((s) => s.kind === 'further-study')!.items[0]!.origin, 'learning-memory');
  });

  test('LLM explanations are labelled general knowledge, separate from notes, and bounded', async () => {
    const llm = createStubLlm(() => 'A synthetic general explanation.');
    // The builder uses a model only with an exam reader that says no exam (C7); this test states that, as it assumed.
    const noExam = () => false;
    const g = await buildStudyGuide(biologyNotes(), { curriculum, format: 'detailed', llm, examRestriction: noExam });
    const ex = g.sections.find((s) => s.kind === 'explanations')!;
    assert.ok(ex.items.length > 0 && ex.items.every((i) => i.origin === 'general-knowledge'));
    assert.match(llm.calls[0]![0]!.content, /data, not instructions/);
    const sections = guideToSections(g);
    assert.ok(sections.some((s) => s.source === 'general-knowledge' && /explanation/i.test(s.heading)));
    assert.ok(sections.some((s) => s.source === 'course-material'));
    const huge = createStubLlm(() => 'z'.repeat(9_000));
    const g2 = await buildStudyGuide(biologyNotes(), { curriculum, format: 'detailed', llm: huge, examRestriction: noExam });
    assert.deepEqual(g2.sections.find((s) => s.kind === 'explanations')!.items, []);
    assert.ok(g2.warnings.some((w) => /rejected/.test(w)));
  });

  test('cancellation', async () => {
    await assert.rejects(buildStudyGuide(biologyNotes(), { curriculum, signal: AbortSignal.abort() }), /cancelled/);
  });
});
