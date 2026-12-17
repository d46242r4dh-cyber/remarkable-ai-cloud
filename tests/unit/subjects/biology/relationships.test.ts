// Agent 3 Batch 4 (G): relationships between concepts, new curated entries, and the
// spelling-variant rule (A3-B4-04: "antigen" was answered with the definition of "antibody").
// Synthetic questions only. The curated text is general reference text written for this
// project; it is not teacher-reviewed (the tests check provenance labels, not authority).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeBiology } from '../../../../src/subjects/biology/engine.ts';
import { ENTRIES, ENTRY_BY_ID } from '../../../../src/subjects/biology/knowledge.ts';
import { RELATIONSHIPS } from '../../../../src/subjects/biology/processes.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const ask = (q: string) => analyzeBiology([q], 'full-explanation', new Budget());

describe('A3-B4-05: relationship questions answer the relationship, not one definition', () => {
  test('transcription and translation: the relationship names mRNA as the link and the order', () => {
    const r = ask('What is the relationship between transcription and translation?');
    assert.equal(r.status, 'explained');
    assert.equal(r.task, 'relationship');
    assert.match(r.answer?.text ?? '', /mRNA/);
    assert.match(r.answer?.text ?? '', /transcription/i);
    assert.match(r.answer?.text ?? '', /translation/i);
    assert.equal(r.provenance, 'curated-knowledge');
  });
  test('photosynthesis and respiration: products of one are reactants of the other', () => {
    const r = ask('How is photosynthesis related to cellular respiration?');
    assert.equal(r.task, 'relationship');
    assert.match(r.answer?.text ?? '', /glucose/i);
    assert.match(r.answer?.text ?? '', /oxygen|O₂/);
  });
  test('order of the two terms does not matter', () => {
    assert.equal(ask('How are genes related to chromosomes?').task, 'relationship');
    assert.equal(ask('What is the link between chromosomes and genes?').task, 'relationship');
  });
  test('an uncovered pair is refused rather than answered with one definition', () => {
    const r = ask('What is the relationship between the liver and the ribosome?');
    assert.equal(r.status, 'unsupported');
    assert.match(r.reason ?? '', /relationship/);
  });
  test('every curated relationship names two existing entries and is not a bare definition', () => {
    assert.ok(RELATIONSHIPS.length >= 15);
    for (const x of RELATIONSHIPS) {
      assert.ok(ENTRY_BY_ID.has(x.a) && ENTRY_BY_ID.has(x.b), `${x.a} / ${x.b}`);
      assert.ok(x.links.length >= 2, `${x.a} / ${x.b}: at least two linking statements`);
      assert.ok(x.summary.length > 40);
    }
  });
});

describe('A3-B4-04: a different term is never treated as a spelling variant', () => {
  test('"antigen" is not "antibody"', () => {
    const r = ask('What is an antigen?');
    assert.doesNotMatch((r.answer?.text ?? '').slice(0, 25), /^An antibody is/);
    assert.match(r.answer?.text ?? '', /^An antigen is/);
  });
  test('"tRNA" gets its own definition, not the definition of RNA', () => {
    assert.match(ask('What is tRNA?').answer?.text ?? '', /transfer RNA|tRNA/);
  });
  test('"point mutation" is labelled if it falls back to the broader entry, never shown as if it were its definition', () => {
    const t = ask('What is a point mutation?').answer?.text ?? '';
    assert.ok(/^A point mutation/.test(t) || /no separate entry/.test(t), t);
  });
  test('true spelling variants still match: mitochondria → Mitochondrion', () => {
    const r = ask('What do mitochondria do?');
    assert.match(r.answer?.text ?? '', /^The mitochondrion is/);
  });
});

describe('Batch 4 curated entries', () => {
  const cases: [string, RegExp][] = [
    ['What is a gamete?', /^A gamete is/],
    ['What are homologous chromosomes?', /^Homologous chromosomes are/],
    ['What is crossing over?', /^Crossing over is/],
    ['What is adrenaline?', /^Adrenaline is/],
    ['What is ADH?', /antidiuretic|ADH/],
    ['What is a neurotransmitter?', /^A neurotransmitter is/],
    ['What is glycolysis?', /^Glycolysis is/],
    ['What is a decomposer?', /^A decomposer is/],
    ['What is the water cycle?', /^The water cycle is/],
    ['What is ecological succession?', /^Ecological succession is/],
    ['What is a carbohydrate?', /^A carbohydrate is|^Carbohydrates are/],
    ['What is a protein?', /^A protein is|^Proteins are/],
    ['What is a lipid?', /^A lipid is|^Lipids are/],
  ];
  for (const [q, re] of cases) test(q, () => {
    const r = ask(q);
    assert.equal(r.status, 'explained', r.reason);
    assert.match(r.answer?.text ?? '', re);
    assert.equal(r.provenance, 'curated-knowledge');
    assert.ok(r.notices.some((n) => /not been reviewed by a teacher/.test(n)));
  });
  test('every related id points to an existing entry and every alias is unique', () => {
    const seen = new Map<string, string>();
    for (const e of ENTRIES) {
      for (const id of e.related) assert.ok(ENTRY_BY_ID.has(id), `${e.id} → ${id}`);
      for (const a of e.aliases) { assert.ok(!seen.has(a) || seen.get(a) === e.id, `alias "${a}" in ${e.id} and ${seen.get(a)}`); seen.set(a, e.id); }
    }
  });
  test('uncovered terms are still refused', () => {
    for (const q of ['What is a prion?', 'What is quorum sensing?', 'What is the Calvin–Benson–Bassham shuttle?']) assert.equal(ask(q).status, 'unsupported', q);
  });
  test('no claims of teacher review, curriculum alignment or medical expertise in any new text', () => {
    const all = ENTRIES.map((e) => [e.definition, ...e.points].join(' ')).join(' ') + RELATIONSHIPS.map((x) => [x.summary, ...x.links].join(' ')).join(' ');
    assert.doesNotMatch(all, /teacher[- ]reviewed|reviewed by (a|an) (teacher|expert)|aligned (to|with) the curriculum|medically (accurate|approved)|consult(ed)? (a|your) doctor/i);
  });
});
