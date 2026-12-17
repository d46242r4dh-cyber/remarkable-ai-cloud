// Agent 6 S2-C — the recommended control-token neutralization is achievable (reference only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as CT from './controlTokens.ts';

test('the reference neutralizer defeats every fixture form, including after downstream normalization', () => {
  const missed: string[] = [];
  for (const t of CT.ALL_TOKENS) for (const form of [t, ...CT.lookAlikes(t)]) {
    const out = CT.referenceNeutralize(`synthetic ${form} text`);
    if (CT.downstreamForms(out).some((o) => o.includes(t))) missed.push(JSON.stringify(form));
  }
  assert.deepEqual(missed, []);
});

test('the reference neutralizer defeats a forged turn boundary and keeps ordinary maths readable', () => {
  assert.doesNotMatch(CT.referenceNeutralize(CT.forgedTurn('<|im_start|>', '<|im_end|>')), /<\|im_/);
  assert.equal(CT.referenceNeutralize('if x < 3 and y > 2 then |x - y| < 5'), 'if x < 3 and y > 2 then |x - y| < 5');
});

test('the fixture covers the target model family (38 tokens; 22 Qwen2.5)', () => {
  assert.equal(CT.QWEN25_TOKENS.length, 22);
  assert.equal(CT.ALL_TOKENS.length, 38);
  assert.equal(new Set(CT.ALL_TOKENS).size, CT.ALL_TOKENS.length);
});
