// Agent 9 R9.2 E: biology terminology, compound terms and question types (definition, comparison,
// process, cause and effect). SOFTWARE correctness only: does the curated engine answer the term and
// the question that was asked, consistently, with curated provenance? The expected facts below are
// standard secondary-school statements used as assertion anchors; they are NOT a teacher review and
// make no claim about the educational accuracy of the curated text (see
// docs/agent9/BIOLOGY-CONTENT-REVIEW-CHECKLIST.md). Requires Agent 3 @ 8cf7f09. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ask } from '../../fixtures/agent9/requests.ts';
import { defect, live, load, needs } from './support.ts';

const SOLVER = 'src/subjects/biology/solver.ts';
const mod = await load(SOLVER);
const solver = mod?.createBiologySolver();
type R = { status: string; task: string; provenance?: string; answer?: { text: string }; reason?: string };
const analyze = (q: string): Promise<R> => solver.analyze(ask([q], { subject: 'biology' }), live());
const text = (r: R) => (r.answer?.text ?? '').toLowerCase();

describe('R9.2 biology: comparisons distinguish the two terms correctly', needs(SOLVER), () => {
  const cases: [string, RegExp[]][] = [
    ['What is the difference between mitosis and meiosis?', [/one/, /two/, /four/, /diploid/, /haploid/]],
    ['Compare transcription and translation', [/nucleus/, /ribosome/, /mrna/, /dna/]],
    ['What is the difference between osmosis and diffusion?', [/water/, /membrane/]],
    ['What is the difference between genotype and phenotype?', [/allele/, /observable/]],
  ];
  for (const [q, anchors] of cases) {
    test(q, async () => {
      const r = await analyze(q);
      assert.equal(r.task, 'comparison', `${q}: task ${r.task}`);
      for (const a of anchors) assert.match(text(r), a, `${q}: missing ${a}`);
      assert.equal(r.provenance, 'curated-knowledge');
    });
  }

  test('mitosis vs meiosis: the numbers belong to the right process (row order, not just presence)', async () => {
    const t = text(await analyze('What is the difference between mitosis and meiosis?'));
    assert.match(t, /divisions \| one \| two/);
    assert.match(t, /daughter cells \| two \| four/);
  });
});

describe('R9.2 biology: definitions answer the term that was asked', needs(SOLVER), () => {
  const cases: [string, RegExp][] = [
    ['What is cellular respiration?', /glucose.*oxygen|c₆h₁₂o₆ \+ 6o₂/],
    ['What is homeostasis?', /stable internal environment/],
    ['What is an active site?', /substrate/],
    ['What is the function of the cell membrane?', /selectively permeable|controls what enters/],
    ['What does RNA polymerase do?', /rna polymerase/],
    ['What is a recessive allele?', /recessive/],
  ];
  for (const [q, anchor] of cases) {
    test(q, async () => {
      const r = await analyze(q);
      assert.match(text(r), anchor, `${q}: ${r.answer?.text?.slice(0, 120)}`);
      assert.equal(r.provenance, 'curated-knowledge');
    });
  }

  test('the same curated answer every time (terminology consistency over 3 calls, 10 questions)', async () => {
    for (const q of [...['What is DNA?', 'What is homeostasis?', 'Explain natural selection', 'What is a food chain?', 'Why does temperature affect enzyme activity?'], 'What is the difference between osmosis and diffusion?', 'What is a cell?', 'What is an active site?', 'Compare transcription and translation', 'What is cellular respiration?']) {
      const a = JSON.stringify(await analyze(q));
      assert.equal(JSON.stringify(await analyze(q)), a, q);
      assert.equal(JSON.stringify(await analyze(q)), a, q);
    }
  });
});

describe('R9.2 biology: wrong-target answers (open findings)', needs(SOLVER), () => {
  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-B01 adjacent: "DNA polymerase" is not answered with the definition of DNA', needs(SOLVER), async () => {
    const r = await analyze('What does DNA polymerase do?');
    assert.ok(r.status !== 'explained' || /polymerase|replicat/.test(text(r)), `answered: ${r.answer?.text}`);
  });

  // R9.4: verified FIXED at the pinned cutoff (A3 33a1f32; first passing at 81bf1bb). Fails at A3 97f58d7 (negative control). Assertions unchanged.
  test('R9-B02: "Is breathing the same as respiration?" states that they differ', needs(SOLVER), async () => {
    const r = await analyze('Is breathing the same as respiration?');
    assert.ok(r.status !== 'explained' || (/breathing|ventilation/.test(text(r)) && /not the same|differ|no[,.]/.test(text(r))), `answer does not address the misconception: ${r.answer?.text?.slice(0, 140)}`);
  });

  // R9.4: verified FIXED at the pinned cutoff (A3 33a1f32; first passing at 81bf1bb). Fails at A3 97f58d7 (negative control). Assertions unchanged.
  test('R9-B03: a cause-and-effect question ("red blood cells in pure water") is answered by its mechanism, not a keyword definition', needs(SOLVER), async () => {
    const r = await analyze('What happens to red blood cells in pure water?');
    assert.ok(r.status !== 'explained' || /osmosis|water (moves|enters)|burst|swell|lys/.test(text(r)), `answered: ${r.answer?.text?.slice(0, 140)}`);
  });

  // R9.4: verified FIXED at the pinned cutoff (A3 33a1f32; first passing at 81bf1bb). Fails at A3 97f58d7 (negative control). Assertions unchanged.
  test('R9-B04: a system or interaction question is not answered with the definition of one component', needs(SOLVER), async () => {
    const sys = await analyze('What does the circulatory system do?');
    assert.ok(sys.status !== 'explained' || /vessel|transport|arter|vein|capillar/.test(text(sys)), `circulatory system → ${sys.answer?.text?.slice(0, 100)}`);
    const sub = await analyze('How do enzymes work with substrates?');
    assert.ok(sub.status !== 'explained' || /substrate|active site/.test(text(sub)), `enzymes + substrates → ${sub.answer?.text?.slice(0, 100)}`);
  });
});
