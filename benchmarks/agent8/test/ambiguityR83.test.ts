import { test } from 'node:test';
import assert from 'node:assert/strict';
import { R83_ENTRIES, R83_TOPICS } from '../../../tests/fixtures/agent8/mathAmbiguityR83.ts';
import { AMBIGUITY_ENTRIES } from '../../../tests/fixtures/agent8/mathAmbiguity.ts';
import { classifyReading, decisionFor } from '../lib/ambiguity.ts';
import { mathEquivalence } from '../lib/equivalence.ts';
import { agree } from '../pipeline/harness.ts';

test('every R8.3 topic is covered; ids unique and disjoint from R8.2', () => {
  const topics = new Set(R83_ENTRIES.map((e) => e.topic));
  for (const t of R83_TOPICS) assert.ok(topics.has(t), t);
  const ids = R83_ENTRIES.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  const old = new Set(AMBIGUITY_ENTRIES.map((e) => e.id));
  assert.ok(ids.every((i) => !old.has(i)));
});

test('every reading matches the classifier exactly', () => {
  for (const e of R83_ENTRIES) for (const r of e.readings) assert.equal(classifyReading(e.intended, r.latex).cls, r.expected, `${e.id}: ${r.latex}`);
});

test('classifier errs only in the safe direction (never calls a change exact or equivalent)', () => {
  let conservative = 0;
  for (const e of R83_ENTRIES) for (const r of e.readings) {
    if (r.semantic === 'result-changing' || r.semantic === 'unsupported') assert.ok(r.expected === 'result-changing' || r.expected === 'unsupported', `${e.id}: ${r.latex}`);
    if (r.semantic !== r.expected) { conservative++; assert.match(r.note ?? '', /CONSERVATIVE|unsupported|incomplete/i, `${e.id}: a disagreement must be explained`); }
  }
  assert.ok(conservative >= 3);
});

test('regressions fixed in R8.3: inverse functions, derivatives, single-token scripts', () => {
  assert.equal(mathEquivalence('\\sin^{-1} x', '\\frac{1}{\\sin x}'), 'not-evaluable');
  assert.equal(mathEquivalence('\\frac{dy}{dx}', '\\frac{y}{x}'), 'not-evaluable');
  assert.equal(mathEquivalence('6.02 \\times 10^{23}', '6.02 \\times 10^{2} 3'), 'not-equivalent');
  assert.equal(mathEquivalence('x^23', 'x^2 \\cdot 3'), 'equivalent', 'LaTeX: an unbraced script is one token');
  assert.equal(mathEquivalence('\\frac12', '0.5'), 'equivalent');
  assert.equal(mathEquivalence('\\sin^2 x', '(\\sin x)^2'), 'equivalent', 'positive powers on functions still evaluate');
});

test('any result-changing reading forces clarification; matrices and piecewise mark incomplete', () => {
  for (const e of R83_ENTRIES) {
    const classes = e.readings.map((r) => r.expected);
    const d = decisionFor(classes);
    if (classes.includes('unsupported')) assert.equal(d, 'mark-incomplete', e.id);
    else if (classes.includes('result-changing')) assert.equal(d, 'clarify', e.id);
  }
  for (const id of ['amb3-16', 'amb3-19']) assert.equal(decisionFor(R83_ENTRIES.find((e) => e.id === id)!.readings.map((r) => r.expected)), 'mark-incomplete');
});

test('decimal-separator readings that need an owner decision say so', () => {
  for (const id of ['amb3-27', 'amb3-29']) assert.match(R83_ENTRIES.find((e) => e.id === id)!.ownerDecision ?? '', /D-2/);
});

test('the orchestration harness never merges a result-changing pair from either catalogue', () => {
  const pairs = [
    ...R83_ENTRIES.flatMap((e) => e.readings.filter((r) => r.semantic === 'result-changing').map((r) => [e.intended, r.latex] as const)),
    ...AMBIGUITY_ENTRIES.flatMap((e) => e.readings.filter((r) => r.expected === 'result-changing').map((r) => [e.intended, r.latex] as const)),
  ];
  assert.ok(pairs.length >= 60);
  for (const [a, b] of pairs) assert.equal(agree({ content: a, kind: 'math', confidence: 1 }, { content: b, kind: 'math', confidence: 1 }), false, `${a} vs ${b}`);
});
