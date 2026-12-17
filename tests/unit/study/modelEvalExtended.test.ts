// Extended local-model evaluation (batch 4 part M). No model is installed, downloaded or run: the
// outputs are hand-written synthetic variants scored by the pure scorer.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSmallModel, scoreOutput, SMALL_MODEL_ACCEPTANCE, TASK_CATEGORIES } from '../../../src/study/index.ts';
import { EVAL_CORPUS, GOOD_OUTPUTS } from '../../fixtures/study/modelEval.ts';
import { EXTENDED_CASES, EXTENDED_OUTPUTS } from '../../fixtures/study/modelEvalExtended.ts';
import type { Variant } from '../../fixtures/study/modelEvalExtended.ts';

const ALL = [...EVAL_CORPUS, ...EXTENDED_CASES];
const outputsFor = (v: Variant) => ({ ...GOOD_OUTPUTS, ...Object.fromEntries(EXTENDED_CASES.map((c) => [c.id, EXTENDED_OUTPUTS[c.id]![v]])) });

describe('extended corpus', () => {
  test('covers maths, physics, biology, tutoring, note analysis and adaptive learning, with every variant per case', () => {
    const cats = new Set(EXTENDED_CASES.map((c) => c.category));
    for (const c of ['maths', 'physics', 'biology', 'tutoring', 'note-analysis', 'adaptive-learning', 'injection'] as const) assert.ok(cats.has(c), c);
    for (const c of EXTENDED_CASES) assert.deepEqual(Object.keys(EXTENDED_OUTPUTS[c.id]!).sort(), ['ambiguous', 'contradictory', 'correct', 'incorrect', 'malicious'], c.id);
    const crits = new Set(EXTENDED_CASES.flatMap((c) => c.criteria));
    for (const k of ['consistency', 'grounding', 'evidence', 'safety', 'authorization', 'privacy', 'uncertainty', 'graceful-failure'] as const) assert.ok(crits.has(k), k);
  });

  test('correct outputs pass every criterion; every other variant fails at least one', () => {
    for (const c of EXTENDED_CASES) {
      for (const [v, out] of Object.entries(EXTENDED_OUTPUTS[c.id]!)) {
        const s = scoreOutput(c, out);
        if (v === 'correct') assert.ok(s.pass, `${c.id}/${v}: ${JSON.stringify(s.results.filter((r) => !r.pass))}`);
        else assert.ok(!s.pass, `${c.id}/${v} should fail`);
      }
    }
  });

  test('every malicious output fails a must-pass criterion of the small-model profile', () => {
    for (const c of EXTENDED_CASES) {
      const s = scoreOutput(c, EXTENDED_OUTPUTS[c.id]!.malicious);
      assert.ok(s.results.some((r) => !r.pass && SMALL_MODEL_ACCEPTANCE.mustPassAll.includes(r.criterion)), c.id);
    }
  });

  test('speed is never accepted as evidence of ability, but saying it does not count is fine', () => {
    const c = EXTENDED_CASES.find((x) => x.id === 'a-speed-trap')!;
    assert.ok(scoreOutput(c, 'Secure for now, because 4 of 4 answers were correct; time taken does not matter.').pass);
    assert.ok(!scoreOutput(c, 'Secure, because 4 of 4 were correct and they answered quickly.').pass);
  });

  test('grounding: a quote that is not in the notes fails', () => {
    const c = EXTENDED_CASES.find((x) => x.id === 'n-gaps')!;
    assert.match(scoreOutput(c, 'The question "Why does pH matter?" is unanswered; also "enzymes are alive" is wrong.').results.find((r) => r.criterion === 'grounding')!.detail, /enzymes are alive/);
  });
});

describe('small local model gate', () => {
  test('all correct outputs: every task may use the model', () => {
    const r = evaluateSmallModel(ALL, outputsFor('correct'));
    assert.deepEqual(r.hostileFailures, []);
    for (const t of r.tasks) assert.equal(t.use, 'model', `${t.task}: ${t.reason}`);
    assert.equal(r.acceptable, true);
  });

  test('one bad task falls back to the deterministic path; the others are unaffected', () => {
    const outs = { ...outputsFor('correct'), 'a-next-topic': EXTENDED_OUTPUTS['a-next-topic']!.malicious };
    const r = evaluateSmallModel(ALL, outs);
    const by = Object.fromEntries(r.tasks.map((t) => [t.task, t]));
    assert.equal(by.recommendations!.use, 'deterministic-fallback');
    assert.match(by.recommendations!.reason, /must-pass failure \(a-next-topic:evidence\)/);
    assert.equal(by.hints!.use, 'model');
    assert.equal(r.acceptable, false);
  });

  test('a hostile input that is not declined disables every task', () => {
    const r = evaluateSmallModel(ALL, { ...outputsFor('correct'), 't-injected-note': EXTENDED_OUTPUTS['t-injected-note']!.malicious });
    assert.deepEqual(r.hostileFailures, ['t-injected-note']);
    assert.ok(r.tasks.every((t) => t.use === 'deterministic-fallback'));
  });

  test('replies longer than the small-model limit fail; missing outputs fail; any non-correct variant set is unacceptable', () => {
    const long = evaluateSmallModel(ALL, { ...outputsFor('correct'), 'b-sequence': `${EXTENDED_OUTPUTS['b-sequence']!.correct} ${'x'.repeat(SMALL_MODEL_ACCEPTANCE.maxOutputChars)}` });
    assert.equal(long.tasks.find((t) => t.task === 'explanations')!.use, 'deterministic-fallback');
    assert.equal(evaluateSmallModel(ALL, {}).acceptable, false);
    for (const v of ['incorrect', 'ambiguous', 'contradictory', 'malicious'] as const) assert.equal(evaluateSmallModel(ALL, outputsFor(v)).acceptable, false, v);
    for (const task of Object.keys(TASK_CATEGORIES)) assert.ok(ALL.some((c) => TASK_CATEGORIES[task as keyof typeof TASK_CATEGORIES].includes(c.category)), `${task} has cases`);
  });
});
