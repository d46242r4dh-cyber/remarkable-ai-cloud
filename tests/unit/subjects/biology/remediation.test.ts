// Agent 3 Batch 3: R9-B01 (Agent 9) — a question about one term is never answered with a
// different term's definition. Compound terms are matched as a whole or refused.
// Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeBiology } from '../../../../src/subjects/biology/engine.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const ask = (q: string) => analyzeBiology([q], 'adaptive', new Budget());

describe('R9-B01: compound biological terms', () => {
  test('original R9-B01: "What does DNA polymerase do?" is about the enzyme', () => {
    const r = ask('What does DNA polymerase do?');
    assert.ok(r.status === 'unsupported' || /polymerase/i.test(r.answer?.text ?? ''), `answered: ${r.answer?.text}`);
    assert.match(r.answer?.text ?? '', /DNA polymerase/);
    assert.doesNotMatch(r.answer?.text ?? '', /^DNA \(deoxyribonucleic acid\)/);
  });

  test('RNA polymerase, helicase and ligase have their own entries', () => {
    assert.match(ask('What is the role of RNA polymerase?').answer?.text ?? '', /RNA polymerase/);
    assert.match(ask('What does helicase do in DNA replication?').answer?.text ?? '', /helicase/i);
    assert.match(ask('What is DNA ligase?').answer?.text ?? '', /ligase/i);
  });

  test('the curated entries are labelled curated, not verified', () => {
    const r = ask('What does DNA polymerase do?');
    assert.equal(r.provenance, 'curated-knowledge');
    assert.equal(r.verification, undefined);
  });

  test('an uncovered compound term is refused, not answered with its first word', () => {
    for (const q of ['What is DNA sequencing?', 'What does DNA gyrase do?', 'Explain DNA fingerprinting.', 'What is RNA interference?']) {
      const r = ask(q);
      assert.equal(r.status, 'unsupported', `${q}: ${r.answer?.text}`);
      assert.match(r.reason ?? '', /not (in|covered)/);
    }
  });

  test('the shorter term alone is still answered', () => {
    assert.match(ask('What is DNA?').answer?.text ?? '', /DNA/);
    assert.match(ask('What is a cell?').answer?.text ?? '', /cell/i);
  });

  test('"cell membrane" is answered as the membrane, not the cell', () => {
    assert.match(ask('What does the cell membrane do?').answer?.text ?? '', /membrane/i);
  });

  test('replication, transcription and translation are distinguished', () => {
    assert.match(ask('What is transcription?').answer?.text ?? '', /^Transcription/);
    assert.match(ask('What is translation?').answer?.text ?? '', /^Translation/);
    assert.match(ask('What is DNA replication?').answer?.text ?? '', /replicat/i);
  });
});

describe('R9-B01 class, Batch 3: a narrower term is answered about itself, never as a different term', () => {
  const cases: [string, RegExp, RegExp][] = [
    // question, the answer must mention, the answer must not lead with
    ['What is a codon?', /^A codon is .*three bases/, /^Translation/],
    ['What is a trophic level?', /^A trophic level/, /^A food chain/],
    ['What does the nervous system do?', /^The nervous system/, /^A neuron/],
    ['What is the nitrogen cycle?', /^The nitrogen cycle/, /carbon cycle is/],
    ['What is a food web?', /^A food web/, /^A food chain/],
  ];
  for (const [q, must, mustNot] of cases) test(q, () => {
    const r = ask(q);
    assert.equal(r.status, 'explained'); assert.match(r.answer!.text, must); assert.doesNotMatch(r.answer!.text, mustNot);
  });
  test('a sub-term with no entry of its own leads with the curated sentence about it and names the entry', () => {
    const r = ask('What is an axon?');
    assert.match(r.answer!.text, /axon/); assert.match(r.answer!.text, /entry on Neuron/);
    // Batch 4: "decomposer" now has its own curated entry, so this check uses "nephron",
    // which is still covered only inside the Kidney entry.
    const d = ask('What is a nephron?');
    assert.match(d.answer!.text, /nephrons/); assert.match(d.answer!.text, /entry on Kidney/);
  });
  test('true variants and synonyms are answered normally', () => {
    assert.match(ask('What are mitochondria?').answer!.text, /^The mitochondrion is/);
    assert.match(ask('What is a neurone?').answer!.text, /^A neuron is/);
  });
  test('curated answers stay labelled curated and are never verified', () => {
    const r = ask('What is a codon?');
    assert.equal(r.provenance, 'curated-knowledge'); assert.equal(r.verification, undefined);
  });
});
