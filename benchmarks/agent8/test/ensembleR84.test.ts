import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MERGE_CATEGORIES, MERGE_PAIRS } from '../../../tests/fixtures/agent8/ensembleRegressionR84.ts';
import { agree, CLARIFY_FLOOR, CONFLICT_CONFIDENCE, LIMITS, merge, runHarness, tokenDifference, type Adapter, type HPage } from '../pipeline/harness.ts';
import { harnessMerge, runPair, summarize } from '../pipeline/crossCheckEnsemble.ts';

test('catalogue: all 21 categories, ids unique, at least 2 result-changing pairs per category, presentational controls present', () => {
  assert.equal(MERGE_CATEGORIES.length, 21);
  assert.equal(new Set(MERGE_PAIRS.map((p) => p.id)).size, MERGE_PAIRS.length);
  for (const c of MERGE_CATEGORIES) assert.ok(MERGE_PAIRS.filter((p) => p.category === c && p.expect === 'separate').length >= 2, c);
  assert.ok(MERGE_PAIRS.filter((p) => p.expect === 'agree').length >= 10);
  for (const p of MERGE_PAIRS) assert.notEqual(p.a, p.b, p.id);
});

test('every result-changing pair stays separate; every presentational pair agrees', () => {
  for (const p of MERGE_PAIRS) {
    const got = agree({ content: p.a, kind: p.kind, confidence: 0.8 }, { content: p.b, kind: p.kind, confidence: 0.8 });
    assert.equal(got, p.expect === 'agree', `${p.id} ${p.a} | ${p.b}`);
    assert.equal(agree({ content: p.b, kind: p.kind, confidence: 0.8 }, { content: p.a, kind: p.kind, confidence: 0.8 }), got, `${p.id} symmetric`);
  }
});

test('a material disagreement keeps the alternative, gets no agreement bonus and requires clarification', () => {
  for (const p of MERGE_PAIRS.filter((x) => x.expect === 'separate')) {
    const r = merge([{ adapter: 'r1', candidate: { content: p.a, kind: p.kind, confidence: 0.95 } }, { adapter: 'r2', candidate: { content: p.b, kind: p.kind, confidence: 0.7 } }], LIMITS.conflictMargin);
    assert.equal(r.alternatives.length, 1, p.id);
    assert.equal(r.alternatives[0]!.content, p.b, p.id);
    assert.equal(r.needsClarification, true, `${p.id}: a 0.7 alternative is live even outside the conflict margin`);
    assert.ok(r.chosen!.confidence <= CONFLICT_CONFIDENCE, p.id);
    assert.deepEqual(r.chosen!.sources, ['r1'], `${p.id}: no corroboration`);
  }
});

test('agreeing presentational variants merge, with the (distinct-adapter) bonus and no clarification', () => {
  for (const p of MERGE_PAIRS.filter((x) => x.expect === 'agree')) {
    const r = merge([{ adapter: 'r1', candidate: { content: p.a, kind: p.kind, confidence: 0.8 } }, { adapter: 'r2', candidate: { content: p.b, kind: p.kind, confidence: 0.8 } }], LIMITS.conflictMargin);
    assert.equal(r.alternatives.length, 0, p.id);
    assert.equal(r.needsClarification, false, p.id);
    assert.ok(Math.abs(r.chosen!.confidence - 0.85) < 1e-9, p.id);
  }
});

test('a weak alternative below the clarification floor does not force a question', () => {
  const r = merge([{ adapter: 'r1', candidate: { content: 'x<3', kind: 'math', confidence: 0.95 } }, { adapter: 'r2', candidate: { content: 'x>3', kind: 'math', confidence: CLARIFY_FLOOR - 0.01 } }], LIMITS.conflictMargin);
  assert.equal(r.needsClarification, false);
  assert.equal(r.alternatives.length, 1, 'still kept');
});

test('token rules: case, digits, acronyms, symbols, short tokens and curated science pairs are material; spelling slips are not', () => {
  assert.equal(tokenDifference('mW', 'MW'), 'case is material');
  assert.equal(tokenDifference('Cells', 'cells'), null);
  assert.equal(tokenDifference('ATP', 'ADP'), 'acronym or formula');
  assert.equal(tokenDifference('m/s', 'ms'), 'short token');
  assert.equal(tokenDifference('kg/m3', 'kg/m2'), 'contains a digit');
  assert.equal(tokenDifference('m/s2', 'm/s'), 'prefix or suffix');
  assert.equal(tokenDifference('2-', '2+'), 'short token');
  assert.equal(tokenDifference('N', 'E'), 'short token');
  assert.equal(tokenDifference('north-east', 'north-west'), 'different word');
  assert.equal(tokenDifference('a·b', 'a/b'), 'symbols differ');
  assert.equal(tokenDifference('afferent', 'efferent'), 'material word pair');
  assert.equal(tokenDifference('iron', 'ion'), 'material word pair');
  assert.equal(tokenDifference('mitosis', 'meiosis'), 'different word');
  assert.equal(tokenDifference('dvide', 'divide'), null);
  assert.equal(tokenDifference('not', 'now'), 'negation');
});

test('runHarness end to end: a material disagreement reaches the region result as needsClarification with both readings', () => {
  const a = (name: string, content: string): Adapter => ({ name, family: 'maths', kinds: ['math'], priority: 1, costMs: () => 10, run: () => [{ content, kind: 'math', confidence: 0.9 }] });
  const page: HPage = { docId: 'd', pageId: 'p', pageIndex: 0, fingerprint: 'f', source: 'strokes', regions: [{ id: 'r', kind: 'math', bbox: { x: 0, y: 0, w: 10, h: 10 } }] };
  const res = runHarness([page], [a('m1', '\\frac{1}{2}x'), a('m2', '\\frac{1}{2x}')]);
  const region = res.pages[0]!.regions[0]!;
  assert.equal(region.needsClarification, true);
  assert.equal(region.alternatives.length, 1);
  assert.equal(res.authorizes, false);
});

test('cross-check helper reports the harness as merging none of the result-changing pairs and all presentational ones', () => {
  const s = summarize(MERGE_PAIRS.map((p) => runPair(p, harnessMerge)));
  assert.deepEqual(s.wronglyMerged, []);
  assert.deepEqual(s.notMerged, []);
  assert.equal(s.separatePairs + s.agreePairs, MERGE_PAIRS.length);
});
