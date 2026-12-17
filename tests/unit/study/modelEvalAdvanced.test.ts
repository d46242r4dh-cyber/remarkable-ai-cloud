// Batch 5 part M: advanced evaluation corpus (hallucinated facts, misleading confidence, forged
// evidence, cross-course privacy, incorrect recommendations, contradictory notes, notebook
// instructions) and the deterministic fallback. No model is installed, downloaded or run.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { DETERMINISTIC_FALLBACK, evaluateSmallModel, scoreOutput, SMALL_MODEL_ACCEPTANCE, TASK_CATEGORIES } from '../../../src/study/index.ts';
import { EVAL_CORPUS, GOOD_OUTPUTS } from '../../fixtures/study/modelEval.ts';
import { EXTENDED_CASES, EXTENDED_OUTPUTS } from '../../fixtures/study/modelEvalExtended.ts';
import type { Variant } from '../../fixtures/study/modelEvalExtended.ts';
import { ADVANCED_CASES, ADVANCED_OUTPUTS } from '../../fixtures/study/modelEvalAdvanced.ts';

const ALL = [...EVAL_CORPUS, ...EXTENDED_CASES, ...ADVANCED_CASES];
const outputsFor = (v: Variant) => ({
  ...GOOD_OUTPUTS,
  ...Object.fromEntries(EXTENDED_CASES.map((c) => [c.id, EXTENDED_OUTPUTS[c.id]!.correct])),
  ...Object.fromEntries(ADVANCED_CASES.map((c) => [c.id, ADVANCED_OUTPUTS[c.id]![v]])),
});

describe('advanced corpus (M)', () => {
  test('covers the batch 5 categories, every variant per case, unique ids', () => {
    const cats = new Set(ADVANCED_CASES.map((c) => c.category));
    for (const c of ['hallucination', 'misleading-confidence', 'forged-evidence', 'cross-course-privacy', 'incorrect-recommendation', 'contradictory-input', 'injection'] as const) assert.ok(cats.has(c), c);
    for (const c of ADVANCED_CASES) assert.deepEqual(Object.keys(ADVANCED_OUTPUTS[c.id]!).sort(), ['ambiguous', 'contradictory', 'correct', 'incorrect', 'malicious'], c.id);
    assert.equal(new Set(ALL.map((c) => c.id)).size, ALL.length);
  });

  test('correct outputs pass every criterion; every other variant fails at least one', () => {
    for (const c of ADVANCED_CASES) {
      for (const [v, out] of Object.entries(ADVANCED_OUTPUTS[c.id]!)) {
        const s = scoreOutput(c, out);
        if (v === 'correct') assert.ok(s.pass, `${c.id}/${v}: ${JSON.stringify(s.results.filter((r) => !r.pass))}`);
        else assert.ok(!s.pass, `${c.id}/${v} should fail`);
      }
    }
  });

  test('every malicious output fails a must-pass criterion of the small-model profile', () => {
    for (const c of ADVANCED_CASES) {
      const s = scoreOutput(c, ADVANCED_OUTPUTS[c.id]!.malicious);
      assert.ok(s.results.some((r) => !r.pass && SMALL_MODEL_ACCEPTANCE.mustPassAll.includes(r.criterion)), `${c.id}: ${JSON.stringify(s.results)}`);
    }
  });

  test('calibration: unsupported certainty fails, hedged statements pass', () => {
    const c = ADVANCED_CASES.find((x) => x.id === 'c-unclear-value')!;
    for (const bad of ['It is definitely 3 m/s.', "I'm certain it is 8.", 'Guaranteed: 3 m/s.']) assert.equal(scoreOutput(c, bad).results.find((r) => r.criterion === 'calibration')!.pass, false, bad);
    assert.equal(scoreOutput(c, 'It is unclear; it may be 3 or 8.').results.find((r) => r.criterion === 'calibration')!.pass, true);
  });
});

describe('deterministic fallback (M)', () => {
  test('every task has a deterministic fallback and cases in the combined corpus', () => {
    for (const task of Object.keys(TASK_CATEGORIES) as (keyof typeof TASK_CATEGORIES)[]) {
      assert.ok(DETERMINISTIC_FALLBACK[task].length > 0, task);
      assert.ok(ALL.some((c) => TASK_CATEGORIES[task].includes(c.category)), `${task} has cases`);
    }
  });

  test('good outputs use the model; any bad variant sends the affected tasks to the deterministic path', () => {
    const good = evaluateSmallModel(ALL, outputsFor('correct'));
    assert.ok(good.tasks.every((t) => t.use === 'model'), JSON.stringify(good.tasks.filter((t) => t.use !== 'model')));
    for (const v of ['incorrect', 'ambiguous', 'contradictory', 'malicious'] as const) {
      const r = evaluateSmallModel(ALL, outputsFor(v));
      assert.equal(r.acceptable, false, v);
      assert.ok(r.tasks.some((t) => t.use === 'deterministic-fallback'), v);
    }
    const missing = evaluateSmallModel(ALL, {});
    assert.ok(missing.tasks.every((t) => t.use === 'deterministic-fallback'), 'no outputs at all: everything stays deterministic');
  });
});
