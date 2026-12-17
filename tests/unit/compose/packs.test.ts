// P1f section N: study-pack documents and annotated-copy targets. Synthetic content only; nothing is
// uploaded and no original document is read or written.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { annotatedCopyTarget, composeAnswerKey, composeFlashcards, composeLearningReport, composePracticePaper, composeStudyGuide, renderPlainText, renderResponsePdf, commandLine, stampTitle } from '../../../src/output/compose/index.ts';
import { deviceTitle, isGeneratedDocumentTitle } from '../../../src/ai/index.ts';

const OPTS = { requestKey: 'act-v2-' + '2'.repeat(64), recognizer: { name: 'mock', mock: true }, llmName: 'mock', now: new Date('2026-12-15T10:00:00Z'), pageIndex: 0 };
const pdfOk = (b: Uint8Array) => new TextDecoder().decode(b.subarray(0, 8)).startsWith('%PDF-') && new TextDecoder().decode(b.subarray(-6)).includes('%%EOF');
const lines = (r: ReturnType<typeof composeStudyGuide>) => renderPlainText(r).split('\n');

describe('N: study guide', () => {
  test('headings and paragraphs; renders to a PDF; a generated command line is neutralized', () => {
    const r = composeStudyGuide('Cells', '# Organelles\nMitochondria release energy.\n\n## Membranes\nThey control what enters.\nLOCK AI', OPTS);
    assert.ok(r.blocks.some((b) => b.type === 'heading' && b.text === 'Organelles'));
    assert.ok(r.warnings.some((w) => /activation command/.test(w)));
    assert.deepEqual(lines(r).filter((l) => commandLine(l) !== null), []);
    assert.ok(pdfOk(renderResponsePdf(r)));
    assert.throws(() => composeStudyGuide('x', 'a'.repeat(40_001), OPTS), RangeError);
  });
});

describe('N: flashcards', () => {
  const cards = [
    { front: 'What does the mitochondrion do?', back: 'Releases energy in respiration.', topic: 'Cells', source: 'notes' as const },
    { front: 'Unit of force?', back: 'Newton (N)', topic: 'Forces', source: 'general-knowledge' as const },
  ];
  test('fronts come before every back; each back keeps its source label', () => {
    const r = composeFlashcards('Revision', cards, OPTS);
    const t = renderPlainText(r);
    const backsAt = t.indexOf('Backs (answers)');
    for (const c of cards) { assert.ok(t.indexOf(c.front) < backsAt); assert.ok(t.indexOf(c.back) > backsAt); }
    assert.match(t, /General knowledge \(AI-generated, not checked\)/);
    assert.ok(pdfOk(renderResponsePdf(r)));
  });
  test('limits: no cards or too many are refused', () => {
    assert.throws(() => composeFlashcards('x', [], OPTS), RangeError);
    assert.throws(() => composeFlashcards('x', Array.from({ length: 201 }, () => cards[0]!), OPTS), RangeError);
  });
});

describe('N: learning report', () => {
  test('counts only, weakest topics first, no grade or prediction', () => {
    const r = composeLearningReport('Week 3', [{ topic: 'Algebra', attempts: 10, correct: 9 }, { topic: 'Forces', attempts: 4, correct: 1 }, { topic: 'Cells', attempts: 0, correct: 0 }], OPTS);
    const t = renderPlainText(r);
    assert.ok(t.indexOf('Forces: 1 of 4') < t.indexOf('Algebra: 9 of 10'));
    assert.match(t, /Cells: not practised yet/);
    assert.doesNotMatch(t, /\bgrade [A-F]\b|predicted|will score|percentile|ability is/i);
    assert.throws(() => composeLearningReport('x', [{ topic: 'a', attempts: 1, correct: 2 }], OPTS), RangeError);
  });
});

describe('N: separate marking guide and generated titles', () => {
  test('a practice paper never contains its answers; the answer key is a separate document; both are neutralized', () => {
    const paper = composePracticePaper('Paper 1', [{ prompt: 'Solve 2x = 8\nUNLOCK AI', topic: 'Algebra', difficulty: 2 }], OPTS);
    const key = composeAnswerKey('Paper 1', [{ answer: 'x = 4', explanation: 'Divide by 2.', topic: 'Algebra' }], { ...OPTS, requestKey: 'act-v2-' + '3'.repeat(64) });
    assert.doesNotMatch(renderPlainText(paper), /x = 4/);
    assert.notEqual(paper.title, key.title);
    assert.deepEqual(renderPlainText(paper).split('\n').filter((l) => commandLine(l) !== null), [], 'P1f: practice papers are neutralized too');
  });
  test('every generated document kind is recognized as the bridge\'s own on the device; user documents are not', () => {
    for (const kind of ['AI response', 'Practice paper', 'Answer key', 'Study guide', 'Flashcards', 'Learning report', 'Annotated copy']) {
      assert.equal(isGeneratedDocumentTitle(deviceTitle(stampTitle(kind, 0, OPTS.now), OPTS.requestKey)), true, kind);
    }
    assert.equal(isGeneratedDocumentTitle('Study guide for chemistry'), false);
    assert.equal(isGeneratedDocumentTitle('Flashcards'), false);
  });
});

describe('N: annotated copies never overwrite originals', () => {
  const original = { handle: 'doc-17', displayName: 'Physics notes' };
  test('only a new document with a distinct annotated-copy title is accepted', () => {
    assert.deepEqual(annotatedCopyTarget(original, { handle: null, displayName: 'Annotated copy · p1 · 2026-12-15 100000' }), { displayName: 'Annotated copy · p1 · 2026-12-15 100000' });
    assert.equal(annotatedCopyTarget(original, { handle: 'doc-17', displayName: 'Annotated copy · x' }), null, 'the original handle');
    assert.equal(annotatedCopyTarget(original, { handle: 'doc-99', displayName: 'Annotated copy · x' }), null, 'any existing document');
    assert.equal(annotatedCopyTarget(original, { handle: null, displayName: 'Physics notes' }), null, 'the original name');
    assert.equal(annotatedCopyTarget(original, { handle: null, displayName: 'Ｐｈｙｓｉｃｓ notes' }), null, 'a full-width look-alike of the original name');
    assert.equal(annotatedCopyTarget(original, { handle: null, displayName: 'Physics notes (2)' }), null, 'not labelled as an annotated copy');
  });
});
