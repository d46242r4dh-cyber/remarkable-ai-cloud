// Agent 3: Batch 2 biology — exact genetic probabilities, X-linked crosses, Hardy–Weinberg,
// terminology errors, new anatomy content, evidence notes and the no-curriculum-claim rule.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeBiology } from '../../../../src/subjects/biology/engine.ts';
import { ENTRIES } from '../../../../src/subjects/biology/knowledge.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const bio = (q: string, mode = 'full-explanation') => analyzeBiology(q.split('|'), mode, new Budget());
const kinds = (q: string) => (bio(q).work?.findings ?? []).map((f) => f.kind);

describe('autosomal crosses', () => {
  test('exact probability of a genotype, with Punnett-square and table diagrams', () => {
    const r = bio('Cross Bb x Bb. What is the probability that an offspring is bb?');
    assert.equal(r.answer!.text, 'P(genotype bb) = 1/4 (25%)');
    assert.equal(r.provenance, 'deterministic-engine');
    assert.deepEqual(r.diagrams.map((d) => d.kind), ['punnett-square', 'table']);
    assert.equal(r.verification!.passed, true);
  });
  test('the genotype in the cross itself is not mistaken for the target', () => {
    assert.equal(bio('What is the probability that offspring of Aa x Aa are aa?').answer!.text, 'P(genotype aa) = 1/4 (25%)');
  });
  test('heterozygous fraction and expected counts labelled as expectations', () => {
    const r = bio('Aa x Aa. What fraction of offspring are heterozygous? Out of 400 offspring, how many?');
    assert.equal(r.answer!.text, 'P(heterozygous) = 1/2 (50%); expected about 200 of 400');
    assert.match(r.steps.map((s) => s.text).join('\n'), /not a guarantee/);
  });
  test('dihybrid: recessive for both genes is 1/16', () => {
    assert.equal(bio('AaBb x AaBb. What is the probability of an offspring that is recessive for both?').answer!.text, 'P(recessive phenotype for both genes) = 1/16 (6.25%)');
  });
  test('incomplete dominance gives a 1 : 2 : 1 phenotype ratio', () => {
    assert.match(bio('In snapdragons with incomplete dominance, cross Rr x Rr. Give the phenotype ratio.').answer!.text, /phenotype ratio 1 homozygous RR phenotype : 2 intermediate \(Rr\) : 1 homozygous rr phenotype/);
  });
  test('an unclear probability target is asked about, not guessed', () => {
    assert.equal(bio('Bb x bb. What is the probability?').status, 'ambiguous');
  });
  test('student ratios: genotype ratio given for phenotypes; correct answers accepted', () => {
    assert.deepEqual(kinds('Tt x Tt: what is the phenotype ratio? My answer: 1:2:1'), ['misconception']);
    assert.equal(bio('Tt x Tt: what is the phenotype ratio? My answer: 3:1').work!.status, 'correct');
    assert.deepEqual(kinds('Cross Bb x Bb. What is the probability that an offspring shows the recessive phenotype? My answer: 3/4'), ['misconception']);
  });
});

describe('X-linked crosses', () => {
  test('a son’s probability is conditional on being a son', () => {
    const r = bio('X^H X^h x X^H Y. What is the probability that a son has haemophilia?');
    assert.equal(r.task, 'x-linked-cross');
    assert.equal(r.answer!.text, 'P(a son is affected) = 1/2 (50%)');
    assert.equal(r.diagrams[0]!.kind, 'punnett-square');
  });
  test('"an affected son" counts out of all children; the wrong denominator is diagnosed', () => {
    const r = bio('XHXh × XhY. What is the probability of a child being an affected son? My answer: 1/2');
    assert.equal(r.answer!.text, 'P(a child is a son who is affected) = 1/4 (25%)');
    assert.deepEqual(r.work!.findings.map((f) => f.kind), ['misconception']);
  });
  test('a description without genotypes is not guessed', () => {
    const r = bio('A carrier woman has children with a man with normal vision. What is the chance a son is colour-blind?');
    assert.equal(r.status, 'ambiguous');
    assert.match(r.reason!, /not guessed/);
  });
});

describe('Hardy–Weinberg', () => {
  test('from the recessive phenotype percentage to the carrier frequency', () => {
    const r = bio('In a population, 9% of individuals show the recessive phenotype. Use Hardy-Weinberg to find the frequency of carriers.');
    assert.match(r.answer!.text, /^carrier \(heterozygous\) frequency 2pq = 0\.42 \(42%\)/);
    assert.equal(r.verification!.passed, true);
    assert.match(r.notices.join('\n'), /random mating/);
  });
  test('"1 in N" and a population size; inexact roots are labelled', () => {
    assert.match(bio('Hardy-Weinberg: 1 in 2500 people are born with cystic fibrosis. Find the number of carriers in a population of 10000.').answer!.text, /about 392 of 10000/);
    const r = bio('Hardy-Weinberg: q² = 0.1. Find p.');
    assert.match(r.answer!.text, /q ≈ 0\.3162/);
    assert.ok(r.answer!.approximate !== undefined);
  });
  test('inconsistent frequencies are reported', () => {
    const r = bio('Hardy-Weinberg: q = 0.3 and p = 0.6.');
    assert.equal(r.status, 'ambiguous');
    assert.equal(r.work!.findings[0]!.kind, 'inconsistent-data');
  });
  test('student mistakes: q² used as q; q given instead of 2pq', () => {
    assert.deepEqual(kinds('Hardy Weinberg: 16% show the recessive phenotype. Find q. My answer: 0.16'), ['misconception']);
    assert.deepEqual(kinds('Hardy-Weinberg: 1 in 2500 people are born with cystic fibrosis. Find the carrier frequency. My answer: 0.02'), ['missing-step']);
  });
});

describe('terminology and content', () => {
  test('wrong terms are reported as terminology findings', () => {
    const r = bio('Check: Osmosis moves glucose into the cell.|During anaphase the sister chromosomes separate.|Transcription makes a protein at the ribosome.|Photosynthesis takes place in the mitochondria.');
    assert.deepEqual(r.work!.findings.map((f) => f.kind), ['terminology', 'terminology', 'terminology', 'terminology']);
    assert.ok(r.work!.findings.every((f) => f.confidence === 'likely'));
  });
  test('correct terms are not flagged', () => {
    assert.deepEqual(kinds('Check: Osmosis is the diffusion of water across a partially permeable membrane.|Sister chromatids separate in anaphase.'), []);
  });
  test('new anatomy entries and labelled structures', () => {
    assert.equal(bio('What does the kidney do?').task, 'definition');
    for (const q of ['Label a diagram of a nephron', 'Draw and label a leaf cross-section', 'Label the parts of a villus', 'Label an alveolus']) {
      const r = bio(q);
      assert.equal(r.task, 'structure-diagram', q);
      assert.equal(r.diagrams[0]!.kind, 'structure');
    }
  });
  test('evidence and uncertainty notes accompany contested or evidence-based topics', () => {
    assert.match(bio('What is evolution?').notices.join('\n'), /^Evidence:/m);
    assert.match(bio('What is a cell?').notices.join('\n'), /viruses/);
  });
  test('no curriculum alignment or teacher-review claim is made', () => {
    const notices = bio('What is a ribosome?').notices.join('\n');
    assert.doesNotMatch(notices, /Biology 1[12]|aligned to (the|your) curriculum|teacher-reviewed/i);
    assert.match(notices, /not been reviewed by a teacher/);
    assert.ok(ENTRIES.length >= 77);
  });
});
