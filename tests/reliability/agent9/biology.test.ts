// Agent 9 R9.1 H: functional reliability of Agent 3's curated biology engine.
// SOFTWARE correctness only: ordering, consistency, determinism, provenance, refusal behaviour and
// genetics arithmetic (checked against an independent Punnett oracle). Whether the curated text is
// educationally accurate is NOT established here; it needs independent educational review (see
// docs/agent9/SCIENTIFIC-VERIFICATION.md). Requires Agent 3 @ fd1e42a. Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ask } from '../../fixtures/agent9/requests.ts';
import { bgcd, defect, gen, live, load, needs, prng } from './support.ts';

const SOLVER = 'src/subjects/biology/solver.ts';
const mod = await load(SOLVER);
const solver = mod?.createBiologySolver();
type R = { status: string; task: string; provenance: string; answer?: { text: string }; reason?: string; diagrams: any[]; steps: { text: string }[]; work?: { status: string } };
const analyze = (q: string, mode = 'adaptive'): Promise<R> => solver.analyze(ask([q], { subject: 'biology', mode: mode as never }), live());

/** Independent oracle: genotype counts of a cross, alleles normalized dominant-first per gene. */
function cross(p1: string, p2: string): Map<string, number> {
  const genes = p1.length / 2;
  const gametes = (p: string) => {
    let out = [''];
    for (let g = 0; g < genes; g++) out = out.flatMap((s) => [s + p[2 * g], s + p[2 * g + 1]]);
    return out;
  };
  const counts = new Map<string, number>();
  for (const a of gametes(p1)) for (const b of gametes(p2)) {
    let geno = '';
    for (let g = 0; g < genes; g++) geno += [a[g]!, b[g]!].sort((x, y) => (x === y ? 0 : x === x.toUpperCase() ? -1 : 1)).join('');
    counts.set(geno, (counts.get(geno) ?? 0) + 1);
  }
  const k = [...counts.values()].reduce((x, y) => Number(bgcd(BigInt(x), BigInt(y))));
  return new Map([...counts].map(([g, n]) => [g, n / k]));
}
function parseGenotypes(text: string): Map<string, number> {
  const seg = /Genotype ratio ([^;]+)/.exec(text)?.[1] ?? '';
  return new Map(seg.split(':').map((s) => s.trim().split(/\s+/)).map(([n, g]) => [g!, Number(n)]));
}

describe('R9 biology: genetics arithmetic against an independent Punnett oracle', needs(SOLVER), () => {
  test('generated monohybrid and dihybrid crosses give the oracle genotype ratio', async () => {
    const rnd = prng(31);
    const gene = (L: string) => gen.oneOf([L + L, L + L.toLowerCase(), L.toLowerCase() + L.toLowerCase()]);
    const mono = gen.tuple(gene('A'), gene('A'));
    const di = gen.tuple(gene('A'), gene('B'), gene('A'), gene('B'));
    const cases: [string, string][] = [];
    for (let i = 0; i < 12; i++) { const [a, b] = mono.sample(rnd); cases.push([a, b]); }
    for (let i = 0; i < 12; i++) { const [a1, b1, a2, b2] = di.sample(rnd); cases.push([a1 + b1, a2 + b2]); }
    for (const [p1, p2] of cases) {
      const r = await analyze(`Cross ${p1} x ${p2}`);
      assert.equal(r.status, 'solved', `${p1} x ${p2}: ${r.reason}`);
      assert.deepEqual(parseGenotypes(r.answer!.text), cross(p1, p2), `${p1} x ${p2}: ${r.answer!.text}`);
      const square = r.diagrams.find((d) => d.kind === 'structure' || d.kind === 'punnett-square');
      const cells = square?.parts?.length ?? square?.cells?.flat().length;
      // The engine draws one row/column per DISTINCT gamete (a homozygous parent has one).
      const distinct = (p: string) => { let n = 1; for (let g = 0; g < p.length; g += 2) n *= p[g] === p[g + 1] ? 1 : 2; return n; };
      assert.equal(cells, distinct(p1) * distinct(p2), 'every combination of distinct gametes appears once');
    }
  });
});

describe('R9 biology: process ordering, terminology and provenance', needs(SOLVER), () => {
  test('mitosis stages are in biological order and the steps match the diagram', async () => {
    const r = await analyze('Describe the stages of mitosis');
    const labels: string[] = r.diagrams[0].nodes.map((n: { label: string }) => n.label);
    const order = ['Interphase', 'Prophase', 'Metaphase', 'Anaphase', 'Telophase', 'Cytokinesis'].map((s) => labels.findIndex((l) => l.startsWith(s)));
    assert.ok(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1]!)), labels.join(' → '));
    assert.deepEqual(r.steps.map((s) => s.text.split(':')[0]), labels);
  });

  test('meiosis has two divisions in order and ends with four haploid cells', async () => {
    const r = await analyze('Describe the stages of meiosis');
    const labels: string[] = r.diagrams[0].nodes.map((n: { label: string }) => n.label);
    assert.ok(labels.findIndex((l) => /Prophase I\b/.test(l)) < labels.findIndex((l) => /Meiosis II/.test(l)));
    assert.match(r.steps.at(-1)!.text, /[Ff]our haploid/);
  });

  test('curated explanations are labelled curated-knowledge; calculations deterministic-engine', async () => {
    for (const q of ['Describe the stages of mitosis', 'Explain photosynthesis', 'What is the function of the mitochondria?', 'Compare mitosis and meiosis']) {
      const r = await analyze(q);
      assert.equal(r.status, 'explained', q);
      assert.equal(r.provenance, 'curated-knowledge', q);
    }
    assert.equal((await analyze('Cross Aa x Aa')).provenance, 'deterministic-engine');
  });

  test('a stated misconception is detected and labelled incorrect', async () => {
    assert.equal((await analyze('Plants get their food from the soil')).work?.status, 'incorrect');
  });

  test('a non-biology question is refused, not answered', async () => {
    const r = await analyze('What is the capital of France?');
    assert.equal(r.status, 'unsupported');
    assert.equal(r.answer, undefined);
  });

  test('the same question gives the same curated answer every time (terminology consistency)', async () => {
    for (const q of ['Describe the stages of mitosis', 'Compare mitosis and meiosis']) {
      assert.equal(JSON.stringify(await analyze(q)), JSON.stringify(await analyze(q)));
    }
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-B01: a question about a specific term is not answered with a different term’s definition', needs(SOLVER), async () => {
    const r = await analyze('What does DNA polymerase do?');
    // Either "polymerase" is covered, or the engine says it is not; answering "what DNA is" is wrong.
    assert.ok(r.status === 'unsupported' || /polymerase/i.test(r.answer?.text ?? ''), `answered: ${r.answer?.text}`);
  });
});
