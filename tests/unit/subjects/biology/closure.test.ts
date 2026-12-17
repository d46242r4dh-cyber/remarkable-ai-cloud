// Agent 3 closure (R9-B05, R9-B02 adjacent): a comparison of two curated terms that has no
// curated comparison table describes both terms (with their curated relationship, when there is
// one) instead of answering with the first term's definition, and "Is X the same as Y?" about two
// different curated terms says that they differ. Generated sentences keep acronyms in capitals
// ("DNA and RNA", never "rNA"). Expected content is written from general textbook knowledge here,
// not copied from the engine output. Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeBiology } from '../../../../src/subjects/biology/engine.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const ask = (q: string, mode = 'full-explanation') => analyzeBiology([q], mode, new Budget());
const text = (q: string) => ask(q).answer?.text ?? '';
const refused = (q: string) => {
  const r = ask(q);
  assert.notEqual(r.status, 'explained', `${q} → ${r.answer?.text ?? ''}`);
  assert.equal(r.answer, undefined);
  return r;
};

describe('R9-B05: a comparison of two curated terms addresses both terms', () => {
  const GENE_ALLELE = [
    'What is the difference between a gene and an allele?',
    'What is the difference between an allele and a gene?',
    'What are the differences between genes and alleles?',
    'Compare a gene and an allele.',
    'Compare and contrast a gene and an allele.',
    'How does a gene differ from an allele?',
    'How do genes and alleles differ?',
    'Differentiate between a gene and an allele.',
    'Distinguish between a gene and an allele.',
  ];
  for (const q of GENE_ALLELE) {
    test(q, () => {
      const r = ask(q);
      assert.equal(r.status, 'explained');
      assert.equal(r.task, 'comparison');
      const t = r.answer?.text ?? '';
      assert.match(t, /^Gene: .*section of DNA/m, t);
      assert.match(t, /^Allele: .*versions? of a gene/m, t);
      assert.match(t, /version of a gene/, 'the curated gene–allele relationship is given');
    });
  }

  test('tRNA and mRNA: each is described, mRNA from the RNA entry’s sentence about mRNA', () => {
    const t = text('What is the difference between tRNA and mRNA?');
    assert.match(t, /tRNA.*amino acid/);
    assert.match(t, /^mRNA: .*mRNA carries the code from DNA to the ribosome/m, t);
    assert.doesNotMatch(t, /^mRNA: RNA \(ribonucleic acid\)/m, 'mRNA answered with the general RNA definition');
  });

  test('chromosome and gene, DNA and gene: both terms and the curated relationship', () => {
    const cg = text('What is the difference between a chromosome and a gene?');
    assert.match(cg, /^Chromosome: /m); assert.match(cg, /^Gene: /m); assert.match(cg, /each chromosome carries many genes/);
    const dg = text('What is the difference between DNA and a gene?');
    assert.match(dg, /^DNA: /m); assert.match(dg, /^Gene: /m); assert.match(dg, /A gene is a section of DNA/);
  });

  test('a pair with no curated relationship: both definitions and no invented link', () => {
    const r = ask('What is the difference between an artery and a capillary?');
    const t = r.answer?.text ?? '';
    assert.match(t, /^Artery: /m); assert.match(t, /^Capillary: /m);
    assert.doesNotMatch(t, /related/i);
    assert.ok(r.notices.some((n) => /no curated comparison table/i.test(n)), 'the answer says it is built from the two definitions');
  });
});

describe('R9-B02 adjacent: "Is X the same as Y?" about two different curated terms says no', () => {
  test('Is evolution the same as natural selection? (natural selection is a mechanism of evolution)', () => {
    const r = ask('Is evolution the same as natural selection?');
    assert.equal(r.status, 'explained');
    const t = r.answer?.text ?? '';
    assert.match(t, /^No\. Evolution and natural selection are not the same/);
    assert.match(t, /mechanism of evolution/);
  });
  test('Is a gene the same as an allele? / Are genes and alleles the same thing?', () => {
    for (const q of ['Is a gene the same as an allele?', 'Are genes and alleles the same thing?']) {
      const t = text(q);
      assert.match(t, /^No\. Gene and allele are not the same/, `${q} → ${t}`);
      assert.match(t, /version of a gene/);
    }
  });
  test('Is mRNA the same as tRNA?', () => {
    assert.match(text('Is mRNA the same as tRNA?'), /^No\. mRNA and transfer RNA \(tRNA\) are not the same/);
  });
});

describe('still refused, or unchanged', () => {
  test('two terms filed under one curated entry are not declared different (insulin/glucagon, gene/genome)', () => {
    refused('Is insulin the same as glucagon?');
    refused('Is a gene the same as a genome?');
  });
  test('a "same as" question about something other than the two terms is refused', () => {
    refused('Is the DNA in a sperm cell the same as the DNA in an egg cell?');
  });
  test('a comparison naming curated terms that cannot be paired is refused, not answered about one of them', () => {
    const r = refused('Compare the structure of a mitochondrion and a chloroplast.');
    assert.match(r.reason ?? '', /mitochondrion/i); assert.match(r.reason ?? '', /chloroplast/i);
  });
  test('an uncovered term in the pair is refused', () => { refused('Is a gene the same as a cistron?'); });
  test('curated comparison tables are still used', () => {
    assert.match(text('Compare mitosis and meiosis.'), /^Feature \| Mitosis \| Meiosis/m);
    assert.match(text('Is breathing the same as respiration?'), /^No\. Breathing/);
    assert.match(text('What is the difference between genotype and phenotype?'), /^Feature \| Genotype \| Phenotype/m);
  });
  test('R9-B06 unchanged: the role of mRNA is answered about mRNA', () => {
    const t = text('What is the role of mRNA?');
    assert.match(t, /mRNA/); assert.doesNotMatch(t, /^RNA \(ribonucleic acid\)/);
  });
  test('single definitions unchanged', () => {
    assert.match(text('What is a gene?'), /^A gene is a section of DNA/);
    assert.match(text('What is an allele?'), /^An allele is one of the different versions of a gene/);
  });
});

describe('acronyms keep their capitals in generated sentences', () => {
  test('Is DNA the same as RNA? → "No. DNA and RNA are not the same"', () => {
    assert.match(text('Is DNA the same as RNA?'), /^No\. DNA and RNA are not the same/);
  });
  test('comparison steps and hints keep DNA and RNA in capitals', () => {
    const r = ask('Compare DNA and RNA.');
    const words = [...r.steps.map((s) => s.text), ...r.hints].join('\n');
    assert.match(words, /\bDNA\b/);
    assert.doesNotMatch(words, /\b(dna|rna|rNA)\b/);
  });
  test('definition and relationship hints keep acronyms (DNA, ATP, tRNA)', () => {
    for (const q of ['What is DNA?', 'What is ATP?', 'What is tRNA?', 'How is DNA related to a gene?']) {
      const h = ask(q).hints.join('\n');
      assert.doesNotMatch(h, /\b(dna|atp|trna|rna)\b/, `${q} → ${h}`);
    }
  });
  test('ordinary terms are still written in lower case inside sentences', () => {
    assert.match(ask('What is a gene?').hints.join('\n'), /what gene does/);
  });
});
