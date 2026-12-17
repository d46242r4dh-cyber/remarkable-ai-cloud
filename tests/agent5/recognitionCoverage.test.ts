// Agent 5 I7 Part F: recognition coverage, page-tree identity and provenance (synthetic, test-only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  type PdfShape, type TreeNode, type ElementProvenance, CoverageError, pageTreeOrder, orphanPages, naivePageCount,
  pageRef, coverage, provenanceProblems, decide, MAX_DEPTH,
} from './models/recognitionCoverage.ts';

const page = (obj: number): TreeNode => ({ kind: 'page', obj });
// Shaped like the E2 export: one page in the tree, one unreferenced page object outside it.
const E2_SHAPE: PdfShape = { root: { kind: 'pages', obj: 2, kids: [page(3)] }, pageObjects: [3, 9] };
const SHA = 'a'.repeat(64);

test('[I7 RC-2] pages are counted by walking the page tree; the orphan page object is not counted', () => {
  assert.deepEqual(pageTreeOrder(E2_SHAPE), [3]);
  assert.deepEqual(orphanPages(E2_SHAPE), [9]);
  assert.equal(naivePageCount(E2_SHAPE), 2, 'negative control: scanning for page objects over-counts');
});

test('[I7 RC-2] page-tree order follows nested kids, not object numbers', () => {
  const doc: PdfShape = { root: { kind: 'pages', obj: 1, kids: [{ kind: 'pages', obj: 5, kids: [page(40), page(7)] }, page(12)] }, pageObjects: [7, 12, 40] };
  assert.deepEqual(pageTreeOrder(doc), [40, 7, 12]);
});

test('[I7 RC-2] malformed trees fail closed: cycle, shared node, excessive depth', () => {
  const shared = page(4);
  assert.throws(() => pageTreeOrder({ root: { kind: 'pages', obj: 1, kids: [shared, shared] }, pageObjects: [4] }), CoverageError);
  const cyc: { kind: 'pages'; obj: number; kids: TreeNode[] } = { kind: 'pages', obj: 1, kids: [] };
  cyc.kids.push(cyc);
  assert.throws(() => pageTreeOrder({ root: cyc, pageObjects: [] }), CoverageError);
  let deep: TreeNode = page(999);
  for (let i = 0; i <= MAX_DEPTH; i++) deep = { kind: 'pages', obj: 100 + i, kids: [deep] };
  assert.throws(() => pageTreeOrder({ root: deep, pageObjects: [999] }), /too deep/);
});

test('[I7 RC-1] page identity is per snapshot only: snapshot hash plus page-tree index', () => {
  assert.equal(pageRef(SHA, 0), `${'a'.repeat(16)}:0`);
  assert.notEqual(pageRef(SHA, 0), pageRef('b'.repeat(64), 0), 'the same index in another snapshot is a different page reference');
  assert.throws(() => pageRef('not-a-hash', 0), CoverageError);
  assert.throws(() => pageRef(SHA, -1), CoverageError);
});

test('[I7 RC-3] complete only with an independent expected count equal to the tree count and one recognized record per page in order', () => {
  const ok = coverage(3, 3, [0, 1, 2].map((i) => ({ pageTreeIndex: i, status: 'recognized' as const })));
  assert.equal(ok.complete, true);
  assert.deepEqual(coverage(3, null, [0, 1, 2].map((i) => ({ pageTreeIndex: i, status: 'recognized' as const }))).reasons, ['expected-page-count-unknown']);
});

test('[I7 RC-3] a missing last page is detected only through the expected count (S6-D01d)', () => {
  const recs = [0, 1].map((i) => ({ pageTreeIndex: i, status: 'recognized' as const }));
  const c = coverage(2, 3, recs);   // the export itself lost page 3: the tree has 2 pages
  assert.equal(c.complete, false);
  assert.deepEqual(c.missing, [2]);
  assert.ok(c.reasons.includes('page-count-mismatch'));
  assert.equal(coverage(2, 2, recs).complete, true, 'control: with the wrong expectation it would look complete');
});

test('[I7 RC-3] missing, duplicated, out-of-order, out-of-tree and partially recognized pages are each named', () => {
  assert.deepEqual(coverage(3, 3, [{ pageTreeIndex: 0, status: 'recognized' }, { pageTreeIndex: 2, status: 'recognized' }]).missing, [1]);
  assert.deepEqual(coverage(2, 2, [{ pageTreeIndex: 0, status: 'recognized' }, { pageTreeIndex: 0, status: 'recognized' }, { pageTreeIndex: 1, status: 'recognized' }]).duplicated, [0]);
  assert.equal(coverage(2, 2, [{ pageTreeIndex: 1, status: 'recognized' }, { pageTreeIndex: 0, status: 'recognized' }]).outOfOrder, true);
  assert.ok(coverage(1, 1, [{ pageTreeIndex: 0, status: 'recognized' }, { pageTreeIndex: 1, status: 'recognized' }]).reasons.includes('record-outside-page-tree'));
  for (const s of ['partial', 'failed', 'unsupported', 'skipped-resource-limit'] as const) {
    const c = coverage(1, 1, [{ pageTreeIndex: 0, status: s }]);
    assert.deepEqual([c.complete, c.notRecognized], [false, [0]], s);
  }
});

const P = (o: Partial<ElementProvenance>): ElementProvenance => ({ geometry: 'vector-outline', strokeOrder: 'unavailable', timing: 'unavailable', pressure: 'unavailable', reconstructionConfidence: null, ...o });

test('[I7 RC-5] a PDF export never yields ORIGINAL stroke order, timing or pressure', () => {
  assert.deepEqual(provenanceProblems('pdf-export', P({})), []);
  assert.deepEqual(provenanceProblems('pdf-export', P({ timing: 'original' })), ['timing-not-original-in-pdf']);
  assert.deepEqual(provenanceProblems('pdf-export', P({ strokeOrder: 'original', pressure: 'original' })), ['strokeOrder-not-original-in-pdf', 'pressure-not-original-in-pdf']);
  assert.deepEqual(provenanceProblems('native-stroke-data', P({ timing: 'original', strokeOrder: 'original', pressure: 'original' })), [], 'control: native data may carry originals');
});

test('[I7 RC-5] anything reconstructed carries a reconstruction confidence, and only then', () => {
  assert.deepEqual(provenanceProblems('pdf-export', P({ geometry: 'reconstructed-stroke' })), ['reconstruction-confidence-required']);
  assert.deepEqual(provenanceProblems('pdf-export', P({ geometry: 'reconstructed-stroke', strokeOrder: 'reconstructed', reconstructionConfidence: 0.8 })), []);
  assert.deepEqual(provenanceProblems('pdf-export', P({ reconstructionConfidence: 0.8 })), ['confidence-without-reconstruction']);
  assert.deepEqual(provenanceProblems('pdf-export', P({ geometry: 'reconstructed-stroke', reconstructionConfidence: 1.5 })), ['reconstruction-confidence-required']);
});

test('[I7 RC-6] incomplete coverage blocks ANSWER and UNLOCK but never LOCK', () => {
  const incomplete = coverage(2, 3, [0, 1].map((i) => ({ pageTreeIndex: i, status: 'recognized' as const })));
  assert.deepEqual(decide(incomplete, true, { command: 'LOCK', confidence: 0.95, calibrated: false }), { act: true, locked: true, reason: 'lock' });
  assert.deepEqual(decide(incomplete, true, { command: 'LOCK', confidence: 0.6, calibrated: false }), { act: true, locked: true, reason: 'unresolved-lock' });
  assert.equal(decide(incomplete, true, { command: 'UNLOCK', confidence: 0.99, calibrated: true }).act, false);
  assert.equal(decide(incomplete, true, { command: 'ANSWER', confidence: 0.99, calibrated: true }).act, false);
});

test('[I7 RC-6] UNLOCK needs complete coverage, known identity and a CALIBRATED confidence ≥ 0.95', () => {
  const full = coverage(1, 1, [{ pageTreeIndex: 0, status: 'recognized' }]);
  assert.deepEqual(decide(full, true, { command: 'UNLOCK', confidence: 0.99, calibrated: false }), { act: false, reason: 'confidence-uncalibrated' });
  assert.deepEqual(decide(full, false, { command: 'UNLOCK', confidence: 0.99, calibrated: true }), { act: false, reason: 'identity-unknown' });
  assert.deepEqual(decide(full, true, { command: 'UNLOCK', confidence: 0.94, calibrated: true }), { act: false, reason: 'below-unlock-threshold' });
  assert.deepEqual(decide(full, true, { command: 'UNLOCK', confidence: 0.95, calibrated: true }), { act: true, locked: false, reason: 'unlock' });
  assert.deepEqual(decide(full, true, { command: 'ANSWER', confidence: 0.8, calibrated: true }), { act: false, reason: 'clarify' });
});
