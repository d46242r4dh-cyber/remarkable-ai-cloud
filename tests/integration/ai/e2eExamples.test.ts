// Synthetic end-to-end examples (Agent 2, P1c section I): handwriting (synthetic) → activation →
// solver stand-in (Agent 3's contract, NOT a real solver) → chatbot (stub) → study policy →
// composition with typeset maths and figures → delivery to the mock tablet → valid PDF.
// The stand-in solvers return fixed sections for fixed questions; they implement no science.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerRequest, SolverResult, Subject, SubjectSolver } from '../../../src/contracts/index.ts';
import { renderPlainText } from '../../../src/output/compose/index.ts';
import { HEAD_WINDOW, TAIL_WINDOW, XREF_WINDOW, parseStartxref, validatePdfFormat } from '../../../src/export/pdfFormat.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { flowHarness, latin1 } from '../../fixtures/ai/flowHarness.ts';
import { PHYSICS } from '../../fixtures/recognition/synthetic.ts';

function pdfOk(pdf: Uint8Array): boolean {
  const tail = pdf.subarray(Math.max(0, pdf.length - TAIL_WINDOW));
  const off = parseStartxref(tail, pdf.length);
  return validatePdfFormat({ size: pdf.length, head: pdf.subarray(0, HEAD_WINDOW), tail, xref: off === null ? null : pdf.subarray(off, off + XREF_WINDOW), maxBytes: 10_000_000 }).ok;
}

/** A fixed-answer stand-in for one synthetic question. */
function standIn(subject: Subject, matches: RegExp, result: SolverResult): SubjectSolver & { calls: number } {
  const s = {
    subject, calls: 0,
    canHandle: (r: AnswerRequest) => (matches.test(r.question.map((b) => b.content).join(' ')) ? 0.9 : 0),
    solve: async () => { s.calls += 1; return result; },
  };
  return s;
}

const LINEAR: SolverResult = {
  verified: true, warnings: [],
  sections: [
    { heading: 'Step — Subtract 3', text: 'Subtract 3 from both sides.', latex: [String.raw`\begin{aligned} 2x + 3 &= 11 \\ 2x &= 8 \end{aligned}`], source: 'engine' },
    { heading: 'Step — Divide by 2', text: 'Divide both sides by 2.', latex: [String.raw`x = \frac{8}{2} = 4`], source: 'engine' },
    { heading: 'Answer', text: 'x = 4', source: 'engine', figures: [{ kind: 'graph', title: 'y = 2x + 3 meets y = 11 at x = 4', x: { label: 'x' }, y: { label: 'y' }, series: [{ label: 'y = 2x + 3', points: [[0, 3], [6, 15]] }, { label: 'y = 11', points: [[0, 11], [6, 11]] }], marks: [{ x: 4, y: 11, label: '(4, 11)' }] }] } as SolverResult['sections'][number],
  ],
};

const FORCE: SolverResult = {
  verified: true, warnings: [],
  sections: [
    { heading: 'Answer', text: 'F = ma = 2 kg × 3 m/s² = 6 N', latex: [String.raw`F = ma = (2\,\mathrm{kg})(3\,\mathrm{m/s^2}) = 6\,\mathrm{N}`], source: 'engine', figures: [{ kind: 'free-body', title: 'Net force on the mass', object: '2 kg', forces: [{ label: '$F_{net}$', direction: 0, magnitude: 6, unit: 'N' }] }] } as SolverResult['sections'][number],
  ],
};

const EXPLAIN = JSON.stringify({ sections: [{ role: 'hint', heading: 'Undo each operation', text: 'Undo the addition first, then the multiplication.' }, { role: 'explanation', heading: 'Why', text: 'Doing the same to both sides keeps the equation balanced.' }] });
const LINEAR_Q = [{ text: 'Solve 2x + 3 = 11', kind: 'math' as const, line: 0 }, { text: 'ANSWER', line: 1 }];

describe('synthetic end-to-end examples', () => {
  test('maths, full explanation: engine steps typeset with aligned working, a graph, delivered as a valid PDF', async () => {
    const solver = standIn('mathematics', /2x \+ 3 = 11/, LINEAR);
    const h = await flowHarness('full-explanation', { solvers: [solver], llm: createStubLlm(() => EXPLAIN) });
    const [r] = await h.write(LINEAR_Q);
    assert.equal(solver.calls, 1);
    const response = r!.responses[0]!;
    const text = renderPlainText(response);
    assert.match(text, /Step 1 — Subtract 3/);
    assert.match(text, /Step 2 — Divide by 2/);
    assert.match(text, /Verified by the calculation engine/);
    assert.match(text, /\[figure: y = 2x \+ 3 meets y = 11 at x = 4\]/);
    await h.delivery.deliverPending(new AbortController().signal);
    const pdf = h.device.uploads[0]!.pdf;
    assert.ok(pdfOk(pdf));
    const s = latin1(pdf);
    assert.match(s, / re f/, 'a stacked fraction rule');
    assert.match(s, /q [\d.]+ 0 0 [\d.]+ [\d.]+ [\d.]+ cm/, 'a placed figure');
  });

  test('maths, hint-only: the same solver output yields hints only; no step, answer or graph is delivered', async () => {
    const solver = standIn('mathematics', /2x \+ 3 = 11/, LINEAR);
    const h = await flowHarness('hint', { solvers: [solver], llm: createStubLlm(() => EXPLAIN) });
    const [r] = await h.write(LINEAR_Q);
    const text = renderPlainText(r!.responses[0]!);
    assert.match(text, /Hint — Undo each operation/);
    assert.doesNotMatch(text, /x = 4|Step|figure/);
    await h.delivery.deliverPending(new AbortController().signal);
    const s = latin1(h.device.uploads[0]!.pdf);
    assert.doesNotMatch(s, /\(4\) Tj| cm\n/);
  });

  test('physics, instant: a typeset unit calculation and a free-body diagram', async () => {
    const solver = standIn('physics', /2 kg mass/, FORCE);
    const h = await flowHarness('instant', { solvers: [solver], llm: createStubLlm(() => JSON.stringify({ sections: [{ role: 'explanation', heading: 'Newton', text: 'Use Newton\'s second law.' }] })) });
    const [r] = await h.write(PHYSICS);
    const text = renderPlainText(r!.responses[0]!);
    assert.match(text, /6 N/);
    assert.match(text, /Free-body diagram of 2 kg/);
    assert.match(text, /\$F_\{net\}\$: 0° from the positive x direction, 6 N\./);
    await h.delivery.deliverPending(new AbortController().signal);
    assert.ok(pdfOk(h.device.uploads[0]!.pdf));
  });

  test('an invalid figure from a solver is reported, never drawn', async () => {
    const bad: SolverResult = { verified: true, warnings: [], sections: [{ heading: 'Answer', text: 'See the circuit.', source: 'engine', figures: [{ kind: 'circuit', title: 'Loop', elements: [{ type: 'resistor', value: 10, unit: 'V' }] }] } as SolverResult['sections'][number]] };
    const h = await flowHarness('instant', { solvers: [standIn('mathematics', /2x \+ 3 = 11/, bad)], llm: createStubLlm(() => EXPLAIN) });
    const [r] = await h.write(LINEAR_Q);
    assert.match(renderPlainText(r!.responses[0]!), /figure not drawn: Loop: .*not a unit of resistance/);
    await h.delivery.deliverPending(new AbortController().signal);
    assert.doesNotMatch(latin1(h.device.uploads[0]!.pdf), / cm\n/);
  });
});
