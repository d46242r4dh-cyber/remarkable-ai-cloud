// Agent 9 R9.3 E, F, G: biology terms, recognition and context additions, and evidence labelling
// (S6-G14). The R9.2 tests for X01–X05, R01, C01–C05, G01 and G02 stay in recognition2,
// evidence, render2 and workflows, unchanged. This file adds only the cases R9.3 names that were
// not yet covered.
// Requires A2 @ 43cd500 and A3 @ 97f58d7. Mock recognizers and synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ask } from '../../fixtures/agent9/requests.ts';
import { defect, live, load, needs } from './support.ts';
import { scriptedLlm } from './faults.ts';
import { A2_MODULES, a2, harness, strokesFor } from './harness.ts';

const SOLVERS = ['src/subjects/math/solver.ts', 'src/subjects/physics/solver.ts', 'src/subjects/biology/solver.ts'];
const [M, P, B] = await Promise.all(SOLVERS.map((s) => load<any>(s)));
const NEEDS = [...A2_MODULES, ...SOLVERS, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const reply = JSON.stringify({ sections: [{ role: 'explanation', heading: 'Explanation', text: 'MODEL TEXT.' }] });
const VERIFIED = 'Verified by the calculation engine';
type L = { text: string; line?: number; confidence?: number; kind?: string };

async function flow(pages: L[][], o: { solvers?: any[]; inkFilter?: (l: L) => boolean } = {}) {
  const h = await harness({ solvers: o.solvers ?? [M.createMathSolver(), P.createPhysicsSolver(), B.createBiologySolver()], llm: scriptedLlm([reply, reply, reply]) });
  pages.forEach((lines, i) => h.setPage(h.nbA, i, lines as any));
  if (o.inkFilter !== undefined) h.device.write('Synthetic A', 0, strokesFor(pages[0]!.filter(o.inkFilter) as any, `${h.nbA}:0`));
  const r = await h.handle(h.nbA);
  return { r, outs: r.responses.map((x: any) => a2.COMPOSE.renderPlainText(x) as string), resps: r.responses };
}

describe('R9.3 E: biology answers address the term actually asked (curated content)', needs(SOLVERS[2]!), () => {
  const bio = async (q: string) => B.createBiologySolver().analyze(ask([q], { subject: 'biology' }), live());
  test('similar terms are not confused: DNA vs RNA polymerase, transcription vs translation, genotype vs phenotype', async () => {
    assert.match((await bio('What is DNA polymerase?')).answer?.text ?? '', /replication/i);
    assert.match((await bio('What is RNA polymerase?')).answer?.text ?? '', /transcription/i);
    assert.match((await bio('What is transcription?')).answer?.text ?? '', /mRNA/);
    assert.match((await bio('What is translation in protein synthesis?')).answer?.text ?? '', /ribosome/i);
    const gp = (await bio('What is the difference between genotype and phenotype?')).answer?.text ?? '';
    assert.ok(/genotype/i.test(gp) && /phenotype/i.test(gp), gp);
  });

  test('a term outside the curated reference is refused, not answered with a shorter term inside it (R9-B01 class)', async () => {
    const r = await bio('What is ATP synthase?');
    assert.notEqual(r.status, 'explained');
    assert.equal(r.answer, undefined);
  });

  // R9.4 follow-up: verified FIXED at A3 1922ffb (curated comparison; it also passes with only A3 updated). Fails at A3 33a1f32 (negative control). Assertions unchanged.
  test('R9-B05: "the difference between a gene and an allele" addresses both terms', needs(SOLVERS[2]!), async () => {
    const t = (await bio('What is the difference between a gene and an allele?')).answer?.text ?? '';
    assert.ok(/allele/i.test(t) && /gene/i.test(t), `only one term answered: ${t.slice(0, 120)}`);
  });

  // R9.4: verified FIXED at the pinned cutoff (A3 33a1f32; first passing there). Fails at A3 81bf1bb (negative control). Assertions unchanged.
  test('R9-B06: "the role of mRNA" is answered about mRNA, not with the general RNA definition', needs(SOLVERS[2]!), async () => {
    const t = (await bio('What is the role of mRNA?')).answer?.text ?? '';
    assert.ok(/mRNA|messenger/i.test(t) && !/^RNA \(ribonucleic acid\)/.test(t), `answered: ${t.slice(0, 120)}`);
  });

  // R9.4 follow-up: verified FIXED at A3 1922ffb ("No. Evolution and natural selection are not the same."; it also passes
  // with only A3 updated). Fails at A3 33a1f32 (negative control: refused there). Assertions unchanged.
  test('R9-B02 adjacent: "Is evolution the same as natural selection?" states that they differ', needs(SOLVERS[2]!), async () => {
    const t = (await bio('Is evolution the same as natural selection?')).answer?.text ?? '';
    assert.match(t, /\b(not the same|differ|different|no\b|mechanism)/i, `answered: ${t.slice(0, 160)}`);
  });
});

describe('R9.3 F: written corrections, cross-page definitions, printed commands (mock recognition)', needs(...NEEDS), () => {
  test('a struck-out value with a written correction: the correction is used, never the struck value', async () => {
    const { outs } = await flow([[{ text: '~~m = 5 kg~~', line: 0 }, { text: 'm = 8 kg', line: 1 }, { text: 'a = 2 m/s^2. Find the net force.', line: 2 }, { text: 'ANSWER', line: 3 }]]);
    assert.match(outs[0]!, /F = 16 N/); // 8 kg × 2 m/s²
    assert.doesNotMatch(outs[0]!, /F = 10 N/);
  });

  test('an inline correction inside an equation is never solved with the struck term', async () => {
    const { outs } = await flow([[{ text: 'Solve 2x + ~~5~~ 3 = 11', line: 0 }, { text: 'ANSWER', line: 1 }]]);
    assert.doesNotMatch(outs[0]!, /x = 3\b/, 'solved with the struck 5'); // 2x + 5 = 11 → 3
  });

  test('a definition on another page is not silently used or guessed: clarification, or the same value with its source', async () => {
    const { outs } = await flow([[{ text: 'm = 5 kg', line: 0 }], [{ text: 'a = 2 m/s^2. Find the net force.', line: 0 }, { text: 'ANSWER', line: 1 }]]);
    assert.equal(outs.length, 1);
    assert.ok(/## (Needs clarification|Please clarify)/.test(outs[0]!) || /F = 10 N/.test(outs[0]!), outs[0]!.slice(0, 400));
    assert.doesNotMatch(outs[0]!, /F = (?!10 N)\d+(\.\d+)? N/, 'a different number was used');
  });

  test('a printed or imported "ANSWER" (recognized text with no ink strokes) is not a command', async () => {
    const { r } = await flow([[{ text: 'Solve 3x = 12', line: 0 }, { text: 'ANSWER', line: 1 }]], { inkFilter: (l) => l.text !== 'ANSWER' });
    assert.equal(r.responses.length, 0);
  });
});

describe('R9.3 G: evidence labels for failed checks (S6-G14, Agent 2 composer)', needs(...NEEDS), () => {
  // A synthetic solver whose document says verified: true but whose Verification section contains a
  // failed line after a passed one. A failed check must never be presented as "Verified".
  const fake = (text: string) => ({
    subject: 'mathematics', canHandle: () => 1,
    async solve() {
      return { verified: true, warnings: [], sections: [
        { heading: 'Answer', text: 'x = 4', source: 'engine' },
        { heading: 'Verification', text, source: 'engine' },
      ] };
    },
  });
  test('control: a failed check on the FIRST line is labelled as not confirmed', async () => {
    const { outs } = await flow([[{ text: 'Solve 2x + 3 = 11', line: 0 }, { text: 'ANSWER', line: 1 }]], { solvers: [fake('✗ Substitution: 2(4) + 3 = 12, not 11')] });
    assert.ok(!outs[0]!.includes(VERIFIED), outs[0]!.slice(0, 600));
  });

  // R9.4: verified FIXED at the pinned cutoff (A2 a945a1b; first passing at 73e4584). Fails at A2 43cd500 (negative control). Assertions unchanged.
  test('S6-G14: a failed check on a LATER line is not labelled "Verified by the calculation engine"', needs(...NEEDS), async () => {
    const { outs } = await flow([[{ text: 'Solve 2x + 3 = 11', line: 0 }, { text: 'ANSWER', line: 1 }]], { solvers: [fake('✓ Dimension check\n✗ Substitution: 2(4) + 3 = 12, not 11')] });
    assert.ok(!outs[0]!.includes(VERIFIED), 'a failed check is shown under the Verified label');
  });
});

describe('R9.3 G: a curated comparison table survives into the PDF (independent reader)', needs(...NEEDS, 'tests/reliability/agent9/pdfread.ts'), () => {
  test('every cell of the DNA/RNA table and the curated label are in the PDF text (characters the fonts cannot encode aside)', async () => {
    const { extractText, encodable } = await import('./pdfread.ts');
    const { resps, outs } = await flow([[{ text: 'What is the difference between DNA and RNA?', line: 0 }, { text: 'ANSWER', line: 1 }]]);
    const pdf = extractText(a2.COMPOSE.renderResponsePdf(resps[0])).join(' ').replace(/\s+/g, ' ');
    const rows = outs[0]!.split('\n').filter((l) => l.includes(' | '));
    assert.ok(rows.length >= 3, 'a comparison table is present in the plain text');
    for (const cell of rows.flatMap((r) => r.split(' | ')).map((c) => c.trim()).filter((c) => c.length > 1)) {
      const want = [...cell].map((ch) => (encodable(ch) ? ch : '?')).join('');
      assert.ok(pdf.includes(want), `table cell missing from the PDF: "${cell}"`);
    }
    assert.match(pdf, /Curated reference/);
  });
});
