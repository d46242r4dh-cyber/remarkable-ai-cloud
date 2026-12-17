// Agent 3 Batch 4 (B): the nine evidence categories named in the Batch 4 authorization
// (exact, symbolic, independent numerical, approximation, curated, failed, undefined,
// unsupported, ambiguity), derived from existing results without changing any shared type.
// Rules checked: failed checks are never verified; numerical agreement is never symbolic proof;
// curated biology stays curated; ambiguity is distinct from unsupported.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { contractCategory, CONTRACT_CATEGORIES } from '../../../src/subjects/math/shared/evidence.ts';
import { baseResult } from '../../../src/subjects/math/shared/result.ts';
import type { ScientificResult } from '../../../src/subjects/math/shared/result.ts';
import { analyzePhysics } from '../../../src/subjects/physics/engine.ts';
import { analyzeBiology } from '../../../src/subjects/biology/engine.ts';
import { analyzeMath } from '../../../src/subjects/math/engine.ts';
import { Budget } from '../../../src/subjects/math/shared/limits.ts';

const math = (q: string) => analyzeMath({ lines: [{ text: q, confidence: 0.97 }], context: [], mode: 'full-explanation' }, new Budget());
function make(over: Partial<ScientificResult> & { task?: string }, subject: 'mathematics' | 'physics' | 'biology' = 'mathematics'): ScientificResult {
  const r = baseResult(subject, over.task ?? 't');
  Object.assign(r, over);
  return Object.freeze(r);
}

describe('nine contract categories', () => {
  test('the list is exactly the nine from the authorization', () => {
    assert.deepEqual([...CONTRACT_CATEGORIES], ['exact', 'symbolic', 'independent-numerical', 'approximation', 'curated', 'failed', 'undefined', 'unsupported', 'ambiguity']);
  });
  test('engine results map as expected', () => {
    assert.equal(contractCategory(math('Solve 2x + 3 = 7')).category, 'exact');
    assert.equal(contractCategory(analyzePhysics(['A simple pendulum is 1.0 m long. Find its period.'], new Budget())).category, 'independent-numerical');
    assert.equal(contractCategory(analyzeBiology(['What is a gamete?'], 'full-explanation', new Budget())).category, 'curated');
    assert.equal(contractCategory(make({ status: 'undefined', reason: 'Division by zero is undefined.' })).category, 'undefined');
    assert.equal(contractCategory(analyzePhysics(['An Atwood machine has masses of 3.0 kg and 5.0 kg over a pulley of mass 2.0 kg. Find the acceleration.'], new Budget())).category, 'unsupported');
    assert.equal(contractCategory(analyzePhysics(['A 3.0 kg box is pulled with a force of 20 N at 30° on a frictionless floor. Find the acceleration.'], new Budget())).category, 'ambiguity');
  });
  test('a failed check is never verified, whatever else the result says', () => {
    const c = contractCategory(make({ status: 'solved', answer: { text: 'x = 2' }, verification: { method: 'Exact substitution into the original equation', passed: false, detail: '' } }));
    assert.equal(c.category, 'failed'); assert.equal(c.verified, false);
  });
  test('numerical agreement is never symbolic: sampled identity checks are independent-numerical and not verified', () => {
    const c = contractCategory(make({ status: 'solved', task: 'trigonometric-identity', answer: { text: 'true' }, verification: { method: 'Numerical evidence at sample values', passed: true, detail: '' } }));
    assert.equal(c.category, 'independent-numerical'); assert.equal(c.verified, false);
    assert.match(c.note, /not a proof/);
  });
  test('"symbolic" is reserved: a derivative checked by central differences is independent-numerical, not symbolic', () => {
    const c = contractCategory(math('Differentiate x^3'));
    assert.equal(c.category, 'independent-numerical');
    assert.equal(c.verified, false);
  });
  test('an approximate answer is approximation, not exact', () => {
    const c = contractCategory(make({ status: 'solved', answer: { text: 'x ≈ 1.414' }, verification: { method: 'Exact substitution into the original equation', passed: true, detail: '' } }));
    assert.equal(c.category, 'approximation');
  });
  test('an answer with no independent check is "unverified" (a proposed tenth category), never "unsupported"', () => {
    const c = contractCategory(math('Sketch y = (x^2+1)/(x-1)'));
    assert.equal(c.category, 'unverified'); assert.equal(c.verified, false);
  });
  test('curated content is never verified', () => {
    const c = contractCategory(analyzeBiology(['How is photosynthesis related to cellular respiration?'], 'full-explanation', new Budget()));
    assert.equal(c.category, 'curated'); assert.equal(c.verified, false);
  });
});
