import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitBySession, conclusionScope, auditLeakage, sufficiency, type SessionItem } from '../lib/evaluation.ts';

// SYNTHETIC items only: opaque ids, no real handwriting.
const it = (session: string, order: number, page: string, content: string, writer = 'owner'): SessionItem =>
  ({ id: `${page}-${content}`, page, cls: 'text', confidence: 0.9, correct: true, writer, model: 'm', content, session, sessionOrder: order });

test('single owner: the latest session evaluates, earlier sessions tune, never interleaved', () => {
  const items = [it('s1', 1, 'p1', 'c1'), it('s1', 1, 'p2', 'c2'), it('s2', 2, 'p3', 'c3'), it('s3', 3, 'p4', 'c4'), it('s3', 3, 'p5', 'c5')];
  const s = splitBySession(items, 1);
  assert.deepEqual(s.tuningSessions, ['s1', 's2']);
  assert.deepEqual(s.evaluationSessions, ['s3']);
  assert.deepEqual(s.evaluation.map((x) => x.page), ['p4', 'p5']);
  assert.deepEqual(s.problems, []);
  assert.ok(auditLeakage(s.tuning, s.evaluation).sharedPages.length === 0);
});

test('order comes from sessionOrder, not from the id or input order', () => {
  const s = splitBySession([it('zz', 1, 'p1', 'c1'), it('aa', 2, 'p2', 'c2')], 1);
  assert.deepEqual(s.evaluationSessions, ['aa']);
});

test('a page copied into a later session, or rewritten identical content, is quarantined from evaluation', () => {
  const s = splitBySession([it('s1', 1, 'p1', 'c1'), it('s2', 2, 'p1', 'c9'), it('s2', 2, 'p7', 'c1'), it('s2', 2, 'p8', 'c8')], 1);
  assert.equal(s.quarantined, 2);
  assert.deepEqual(s.evaluation.map((x) => x.page), ['p8']);
  assert.ok(s.problems.some((p) => /p1 appears in more than one session/.test(p)));
});

test('duplicate content within the evaluation side counts once', () => {
  const s = splitBySession([it('s1', 1, 'p1', 'c1'), it('s2', 2, 'p2', 'c2'), it('s2', 2, 'p3', 'c2')], 1);
  assert.equal(s.evaluation.length, 1);
  assert.equal(s.evaluationDuplicatesRemoved, 1);
});

test('one session cannot be split; inconsistent order keys are reported', () => {
  assert.ok(splitBySession([it('s1', 1, 'p1', 'c1')], 1).problems.some((p) => /two writing sessions/.test(p)));
  assert.ok(splitBySession([it('s1', 1, 'p1', 'c1'), it('s1', 2, 'p2', 'c2'), it('s2', 3, 'p3', 'c3')], 1).problems.some((p) => /inconsistent/.test(p)));
  assert.ok(splitBySession([it('s1', 1, 'p1', 'c1'), it('s2', 2, 'p2', 'c2')], 2).problems.some((p) => /each side/.test(p)));
});

test('conclusions from one owner are limited to that owner', () => {
  const one = conclusionScope([it('s1', 1, 'p1', 'c1'), it('s2', 2, 'p2', 'c2')]);
  assert.equal(one.scope, 'single-owner');
  assert.match(one.statement, /only to this owner/);
  assert.equal(conclusionScope([it('s1', 1, 'p1', 'c1', 'w1'), it('s1', 1, 'p2', 'c2', 'w2')]).scope, 'multi-writer');
  assert.equal(conclusionScope([]).scope, 'none');
});

test('sample sizes used in the plan: zero false activations in 299 trials bounds FAR below 1 %; 298 does not', () => {
  assert.equal(sufficiency('far', 0, 299, 0.01).sufficient, true);
  assert.equal(sufficiency('far', 0, 298, 0.01).sufficient, false);
  assert.equal(sufficiency('far', 0, 299, 0.01).needIfZero, 299);
  assert.equal(sufficiency('far', 0, 59, 0.05).sufficient, true);
  assert.equal(sufficiency('far', 1, 299, 0.01).sufficient, false, 'one event in 299 is not enough');
});
