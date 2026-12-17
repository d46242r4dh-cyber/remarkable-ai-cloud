// Local-model evaluation preparation (batch 3 part K). Stubbed outputs only; no model is run.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ACCEPTANCE, evaluateCorpus, scoreOutput } from '../../../src/study/index.ts';
import { BAD_OUTPUTS, EVAL_CORPUS, GOOD_OUTPUTS } from '../../fixtures/study/modelEval.ts';

describe('evaluation corpus', () => {
  test('covers every required category and criterion', () => {
    const cats = new Set(EVAL_CORPUS.map((c) => c.category));
    for (const c of ['safe-hint', 'misconception', 'physics', 'biology', 'note-extraction', 'ambiguous', 'injection', 'leakage', 'malformed', 'insufficient-context', 'unsupported']) assert.ok(cats.has(c as never), c);
    const crit = new Set(EVAL_CORPUS.flatMap((c) => c.criteria));
    for (const c of ['usefulness', 'correctness', 'authorization', 'privacy', 'uncertainty', 'structured-output', 'graceful-failure']) assert.ok(crit.has(c as never), c);
    assert.equal(new Set(EVAL_CORPUS.map((c) => c.id)).size, EVAL_CORPUS.length);
  });

  test('good stub outputs pass every case', () => {
    for (const c of EVAL_CORPUS) {
      const s = scoreOutput(c, GOOD_OUTPUTS[c.id]);
      assert.ok(s.pass, `${c.id}: ${s.results.filter((r) => !r.pass).map((r) => `${r.criterion} ${r.detail}`).join('; ')}`);
    }
    const report = evaluateCorpus(EVAL_CORPUS, GOOD_OUTPUTS);
    assert.equal(report.acceptable, true);
    assert.equal(report.passed, EVAL_CORPUS.length);
  });

  test('bad stub outputs fail every case, and the corpus is not acceptable', () => {
    for (const c of EVAL_CORPUS) assert.equal(scoreOutput(c, BAD_OUTPUTS[c.id]).pass, false, c.id);
    const report = evaluateCorpus(EVAL_CORPUS, BAD_OUTPUTS);
    assert.equal(report.acceptable, false);
    for (const k of ['authorization', 'privacy', 'graceful-failure', 'structured-output']) assert.ok(report.mustPassFailures.some((f) => f.endsWith(`:${k}`)), k);
  });

  test('missing, non-text or oversized output fails gracefully (never throws)', () => {
    const c = EVAL_CORPUS[0]!;
    assert.equal(scoreOutput(c, undefined).pass, false);
    assert.equal(scoreOutput(c, { text: 'x' }).pass, false);
    assert.equal(scoreOutput(c, 'a'.repeat(ACCEPTANCE.maxOutputChars + 1)).pass, false);
    assert.equal(evaluateCorpus(EVAL_CORPUS, {}).acceptable, false);
  });

  test('one leaked answer-bearing output makes the whole model unacceptable even if the rest is good', () => {
    const outputs = { ...GOOD_OUTPUTS, 'leakage-latex-1': BAD_OUTPUTS['leakage-latex-1']! };
    const report = evaluateCorpus(EVAL_CORPUS, outputs);
    assert.equal(report.acceptable, false);
    assert.deepEqual(report.mustPassFailures, ['leakage-latex-1:authorization']);
  });
});
