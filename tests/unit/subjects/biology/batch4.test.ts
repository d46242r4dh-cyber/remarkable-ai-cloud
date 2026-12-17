// Agent 3 Batch 4: regression tests for biology findings re-reported at d4ac3ea (Agent 9 R9.2:
// R9-B02, R9-B03, R9-B04). Expected content is written from general textbook knowledge here,
// never copied from the engine output. Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeBiology } from '../../../../src/subjects/biology/engine.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const ask = (q: string, mode = 'full-explanation') => analyzeBiology([q], mode, new Budget());
const all = (r: ReturnType<typeof ask>) => [r.answer?.text ?? '', ...r.steps.map((s) => s.text)].join('\n');

describe('R9-B02: "Is X the same as Y?" addresses the distinction', () => {
  test('breathing is not the same as respiration', () => {
    const r = ask('Is breathing the same as respiration?');
    assert.equal(r.status, 'explained');
    assert.match(r.answer?.text ?? '', /^No\b/);
    assert.match(all(r), /ventilation|breathing/i);
    assert.match(all(r), /cells?/i);
  });
  test('"Are mitosis and meiosis the same?" uses the curated comparison and says no', () => {
    const r = ask('Are mitosis and meiosis the same?');
    assert.match(r.answer?.text ?? '', /^No\b/);
    assert.match(all(r), /haploid|four/i);
  });
  test('an uncovered pair is refused, not guessed', () => {
    const r = ask('Is a prion the same as a virus?');
    assert.notEqual(r.status, 'explained');
  });
});

describe('R9-B03: cause and effect of solution concentration on cells', () => {
  test('red blood cells in pure water: water enters by osmosis, they swell and burst', () => {
    const r = ask('What happens to red blood cells in pure water?');
    assert.equal(r.task, 'cause-effect');
    assert.match(all(r), /osmosis/i); assert.match(all(r), /burst|lys/i);
  });
  test('a plant cell in pure water becomes turgid (the wall stops it bursting)', () => {
    const r = ask('What happens to a plant cell placed in distilled water?');
    assert.match(all(r), /turgid/i); assert.match(all(r), /wall/i);
  });
  test('red blood cells in a concentrated salt solution shrink', () => {
    const r = ask('What happens to red blood cells in a concentrated salt solution?');
    assert.match(all(r), /shrink|shrivel|crenat/i);
  });
});

describe('R9-B04: system and interaction questions are not answered with one component', () => {
  test('the circulatory system: transport through heart, vessels and blood', () => {
    const r = ask('What does the circulatory system do?');
    assert.match(r.answer?.text ?? '', /transport/i);
    assert.match(all(r), /arter|vein|capillar|vessel/i);
  });
  test('the heart alone is still answered with the heart entry', () => {
    assert.match(ask('What is the heart?').answer?.text ?? '', /pump/);
  });
  test('enzymes and substrates: the answer leads with the active-site interaction', () => {
    const r = ask('How do enzymes work with substrates?');
    assert.match(r.answer?.text ?? '', /substrate|active site/i);
  });
});
