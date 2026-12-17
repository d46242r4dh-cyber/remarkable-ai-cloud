// Recognition integration (Agent 2): a provider-independent page reading through the whole
// application path: reading → recognizePage → command validation (activation engine: identity,
// ledger, locks) → question interpretation (context extraction and analysis) → deterministic
// reasoning (Agent 3's SubjectSolver contract) → chatbot → study policy → composition → delivery
// to the mock tablet → valid PDF.
//
// INTEGRATED (production code): the reading converter, recognizePage, the activation engine with
// its ledger, lock controller and baseline, context extraction and analysis, chatbot routing,
// study policy, composition, PDF rendering and delivery; Agent 3's real maths solver when its
// code is present (src/subjects/math/solver.ts, unmerged: run with it overlaid).
// MOCKED: the recognizer (scripted readings of synthetic lines; it reads no ink), the tablet, the
// store and the LLM; the maths solver is a fixed stand-in when Agent 3's code is absent.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AnswerRequest, SolverResult, SubjectSolver } from '../../../src/contracts/index.ts';
import { createReadingProvider } from '../../../src/recognition/index.ts';
import { renderPlainText } from '../../../src/output/compose/index.ts';
import { HEAD_WINDOW, TAIL_WINDOW, XREF_WINDOW, parseStartxref, validatePdfFormat } from '../../../src/export/pdfFormat.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { flowHarness } from '../../fixtures/ai/flowHarness.ts';
import type { ReaderLine } from '../../fixtures/recognition/pageReader.ts';
import { mockPageReader } from '../../fixtures/recognition/pageReader.ts';
import { JSON_REPLY } from '../../fixtures/recognition/synthetic.ts';

function pdfOk(pdf: Uint8Array): boolean {
  const tail = pdf.subarray(Math.max(0, pdf.length - TAIL_WINDOW));
  const off = parseStartxref(tail, pdf.length);
  return validatePdfFormat({ size: pdf.length, head: pdf.subarray(0, HEAD_WINDOW), tail, xref: off === null ? null : pdf.subarray(off, off + XREF_WINDOW), maxBytes: 10_000_000 }).ok;
}

// Agent 3's maths solver, when its (unmerged) code is present; otherwise a fixed stand-in.
const AGENT3 = new URL('../../../src/subjects/math/solver.ts', import.meta.url);
const agent3 = existsSync(fileURLToPath(AGENT3)) ? (await import(AGENT3.href)) as { createMathSolver(): SubjectSolver } : null;
const STAND_IN: SolverResult = { verified: true, warnings: [], sections: [{ heading: 'Answer', text: 'x = 4', source: 'engine' }] };
function mathsSolver(): SubjectSolver & { requests: AnswerRequest[] } {
  const real = agent3?.createMathSolver();
  const requests: AnswerRequest[] = [];
  return {
    subject: 'mathematics', requests,
    canHandle: (r) => (real === undefined ? (/2x \+ 3 = 11/.test(r.question.map((b) => b.content).join(' ')) ? 0.9 : 0) : real.canHandle(r)),
    solve: async (r, signal) => { requests.push(r); return real === undefined ? STAND_IN : real.solve(r, signal); },
  };
}

const ANSWER: ReaderLine = { text: 'ANSWER', line: 1, score: 0.97, words: [['ANSWER', 'ANSWERS']] };
const question = (text: string, extra: Partial<ReaderLine> = {}): ReaderLine => ({ text, kind: 'math', line: 0, score: 0.96, ...extra });

async function harness(calibrated = true) {
  const solver = mathsSolver();
  const llm = createStubLlm(() => JSON_REPLY);
  const h = await flowHarness('full-explanation', { solvers: [solver], llm, recognizer: (lines) => createReadingProvider(mockPageReader(lines, calibrated)) });
  return { ...h, solver, llm };
}

describe('recognition integration: ANSWER activation through a page reading', () => {
  test('a calibrated, exact, standalone ANSWER activates once; the unchanged page never activates again', async (t) => {
    t.diagnostic(agent3 === null ? 'maths solver: fixed stand-in (Agent 3 code absent)' : 'maths solver: Agent 3 createMathSolver (integrated)');
    const h = await harness();
    const [r] = await h.write([question('Solve 2x + 3 = 11'), ANSWER]);
    assert.equal(r!.status, 'done');
    assert.equal(r!.mockRecognition, true);
    assert.deepEqual(r!.outcomes.map((o) => o.status), ['composed']);
    assert.equal(h.solver.requests.length, 1);
    const text = renderPlainText(r!.responses[0]!);
    assert.match(text, /Recognition source: synthetic test fixture \(MOCK\)/);
    assert.match(text, /Your question \(as recognized\)[\s\S]*Solve 2x \+ 3 = 11/);
    assert.match(text, /x = 4/);
    await h.delivery.deliverPending(new AbortController().signal);
    assert.equal(h.device.uploads.length, 1);
    assert.ok(pdfOk(h.device.uploads[0]!.pdf));

    const [again] = await h.write([question('Solve 2x + 3 = 11'), ANSWER]);
    assert.deepEqual([again!.outcomes.length, again!.responses.length, h.solver.requests.length], [0, 0, 1]);
  });

  test('uncalibrated recognition never activates the AI, and the rejection is reported', async () => {
    const h = await harness(false);
    const [r] = await h.write([question('Solve 2x + 3 = 11', { score: 0.99 }), { ...ANSWER, score: 0.99 }]);
    assert.deepEqual([r!.outcomes.length, r!.responses.length, h.llm.calls.length, h.solver.requests.length], [0, 0, 0, 0]);
    assert.ok(r!.notes.some((n) => n.type === 'rejected' && n.rejection.kind === 'ANSWER' && n.rejection.reason === 'low-confidence'));
  });

  test('a context-selected, crossed-out, written-over or ambiguous ANSWER never activates', async () => {
    const h = await harness();
    const [r] = await h.write([
      question('Solve 2x + 3 = 11'),
      { text: 'ANSWER', line: 2, score: 0.97, words: [['ANSWFR', 'ANSWER']] },
      { text: 'ANSWER', line: 4, score: 0.97, struck: true },
      { text: 'ANSWER', line: 6, score: 0.97, excluded: { writtenOver: 1 } },
      { text: 'ANSWER', line: 8, score: 0.93, alternatives: [{ content: 'ANSWERS', score: 0.88 }] },
    ]);
    assert.deepEqual([r!.outcomes.length, r!.responses.length, h.llm.calls.length], [0, 0, 0]);
    const reasons = r!.notes.flatMap((n) => (n.type === 'rejected' ? [n.rejection.reason] : [])).sort();
    assert.deepEqual(reasons, ['decorated', 'low-confidence', 'low-confidence']);
  });

  test('locks are preserved: a LOCK AI read through the reader locks, and a later ANSWER does nothing', async () => {
    const h = await harness();
    const [locked] = await h.write([{ text: 'LOCK AI', line: 0, score: 0.97 }]);
    assert.ok(locked!.notes.some((n) => n.type === 'lock-applied'));
    assert.equal((await h.lock.read()).locked, true);
    const [r] = await h.write([question('Solve 2x + 3 = 11', { line: 3 }), { ...ANSWER, line: 4 }]);
    assert.equal(r!.status, 'locked');
    assert.deepEqual([r!.responses.length, h.llm.calls.length, h.solver.requests.length], [0, 0, 0]);
  });
});

describe('recognition integration: question interpretation of correct, incorrect, incomplete and ambiguous readings', () => {
  // Uncertain readings get the approved "could not read" clarification (outcome 'unreadable');
  // other gaps get the analysis clarification (outcome 'clarification'). Neither calls a model.
  const clarification = async (lines: ReaderLine[], status: 'unreadable' | 'clarification', expected: RegExp) => {
    const h = await harness();
    const [r] = await h.write(lines);
    assert.deepEqual(r!.outcomes.map((o) => o.status), [status]);
    assert.deepEqual([h.llm.calls.length, h.solver.requests.length], [0, 0], 'nothing is answered from an unreliable reading');
    assert.match(renderPlainText(r!.responses[0]!), expected);
    await h.delivery.deliverPending(new AbortController().signal);
    assert.ok(pdfOk(h.device.uploads[0]!.pdf), 'the clarification is delivered as a valid PDF');
  };

  test('incorrect, detected: a low calibrated score on the question asks for a rewrite', () => clarification([question('Solve 2x + 8 = 11', { score: 0.45 }), ANSWER], 'unreadable', /could not be read reliably/));

  test('incorrect, undetectable: a confident misreading is answered as read, and the response shows the reading', async () => {
    const h = await harness();
    const [r] = await h.write([question('Solve 2x + 8 = 11'), ANSWER]);
    assert.deepEqual(r!.outcomes.map((o) => o.status), ['composed']);
    assert.match(renderPlainText(r!.responses[0]!), /Your question \(as recognized\)[\s\S]*Solve 2x \+ 8 = 11/);
  });

  test('ambiguous: two close readings that differ in a value ask for a rewrite', () => clarification([
    question('Solve 2x + 3 = 11', { score: 0.8, alternatives: [{ content: 'Solve 2x + 8 = 11', score: 0.74 }] }), ANSWER,
  ], 'unreadable', /could not be read reliably/));

  test('incomplete: an unclosed bracket asks for the rest of the question', () => clarification([question('Simplify (2x + 1'), ANSWER], 'clarification', /stop part-way/));

  test('incomplete: a trailing operator asks for the rest of the question', () => clarification([question('Calculate 3 +'), ANSWER], 'clarification', /stop part-way/));

  test('missing symbol: an unreadable symbol in the expression asks for a rewrite', () => clarification([question('x^{2} + � = 0', { score: 0.95 }), ANSWER], 'unreadable', /could not be read reliably/));

  test('crossed-out lines are never part of the question', async () => {
    const h = await harness();
    const [r] = await h.write([
      { text: 'Solve 2x + 5 = 11', kind: 'math', line: 0, score: 0.95, struck: true },
      { ...question('Solve 2x + 3 = 11'), line: 1 },
      { ...ANSWER, line: 2 },
    ]);
    assert.deepEqual(r!.outcomes.map((o) => o.status), ['composed']);
    assert.equal(h.solver.requests.length, 1);
    assert.deepEqual(h.solver.requests[0]!.question.map((b) => b.content), ['Solve 2x + 3 = 11']);
  });
});
