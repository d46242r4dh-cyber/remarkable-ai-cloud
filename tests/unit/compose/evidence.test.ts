import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerDocument, AnswerRequest, AnswerSection, SubjectSolver } from '../../../src/contracts/index.ts';
import { createChatbot } from '../../../src/ai/index.ts';
import { CURATED_HEADING, EVIDENCE_LABELS, composeResponse, evidenceContext, renderPlainText, renderResponsePdf, sectionEvidence } from '../../../src/output/compose/index.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { NB, QUADRATIC, SNAP, result } from '../../fixtures/recognition/synthetic.ts';

const question = result(QUADRATIC).blocks.filter((b) => b.content !== 'ANSWER');
function request(over: Partial<AnswerRequest> = {}): AnswerRequest {
  return { notebook: NB, snapshot: SNAP, pageIndex: 0, question, context: [], subject: 'mathematics', mode: 'full-explanation', detail: 'detailed', hintsFirst: false, ...over };
}
function doc(sections: AnswerSection[], verified: boolean, over: Partial<AnswerRequest> = {}): AnswerDocument {
  return { request: request(over), sections, verified, warnings: [] };
}
const opts = { requestKey: 'act-v2-ev', recognizer: { name: 'synthetic-fixture', mock: true }, llmName: 'stub', now: new Date('2026-12-15T10:00:00Z') };
const eng = (heading: string, text: string): AnswerSection => ({ heading, text, source: 'engine' });
const labels = (d: AnswerDocument) => composeResponse(d, opts).blocks.filter((b) => b.type === 'source').map((b) => (b.type === 'source' ? b.label : ''));
const latin1 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return s; };

describe('evidence labels: engine results are labelled by what was actually checked', () => {
  test('a verified result with a passing check is labelled verified', () => {
    const d = doc([eng('Answer', 'x = 2 or x = 3'), eng('Verification', '✓ Substitution: both roots satisfy the equation')], true);
    assert.deepEqual(labels(d), [EVIDENCE_LABELS['engine-verified'], EVIDENCE_LABELS['engine-verified']]);
    assert.equal(composeResponse(d, opts).provenance.verified, true);
  });

  test('a rule-based result the solver did not verify is never labelled verified', () => {
    const d = doc([eng('Answer', 'x = 4'), eng('Solution steps', '1. Subtract 3.\n2. Divide by 2.')], false);
    assert.ok(labels(d).every((l) => l === EVIDENCE_LABELS['engine-unverified']));
    assert.doesNotMatch(JSON.stringify(composeResponse(d, opts).blocks), /Verified by the calculation engine/);
  });

  test('a failed check is never shown as confirmed, even if the document flag says verified', () => {
    const d = doc([eng('Answer', 'x = 5'), eng('Verification', '✗ Substitution: 2(5) + 3 = 13, not 11')], true);
    const r = composeResponse(d, opts);
    assert.ok(labels(d).every((l) => l === EVIDENCE_LABELS['check-failed']));
    assert.equal(r.provenance.verified, false);
    assert.match(JSON.stringify(r.blocks), /did not pass.*not confirmed/);
    assert.doesNotMatch(latin1(renderResponsePdf(r)), /\(Verified\) Tj/);
    assert.doesNotMatch(renderPlainText(r), /Verified by the calculation engine/);
  });

  test('a work check that marks a student line ✗ is error identification, not a failed check', () => {
    const d = doc([eng('Check of your work', 'There is a mistake in your work.\nLine 2: ✗ 2x = 14')], true, { mode: 'full-explanation' });
    assert.deepEqual(labels(d), [EVIDENCE_LABELS['engine-verified']]);
    assert.equal(evidenceContext(d).failedCheck, false);
  });

  test('unsupported, needs-clarification and undefined results are labelled as such', () => {
    const ctx = { verified: true, failedCheck: false };
    assert.equal(sectionEvidence(eng('Not supported', 'Cannot solve this.'), ctx).kind, 'no-result');
    assert.equal(sectionEvidence(eng('Needs clarification', 'Which variable?'), ctx).kind, 'no-result');
    assert.equal(sectionEvidence(eng('Undefined', 'Division by zero: 1/0 is undefined.'), ctx).kind, 'undefined-result');
    assert.equal(sectionEvidence(eng('Undefined', 'x'), { verified: false, failedCheck: true }).kind, 'undefined-result');
  });

  test('exact and approximate values are distinguished in the label', () => {
    const ctx = { verified: true, failedCheck: false };
    const exact = sectionEvidence(eng('Answer', 'x = 1/3'), ctx);
    const approx = sectionEvidence(eng('Answer', 'x = 1/3\nApproximately: 0.333'), ctx);
    const latex = sectionEvidence({ heading: 'Answer', text: 'see', latex: [String.raw`v \approx 4.4`], source: 'engine' }, ctx);
    assert.equal(exact.approximate, false);
    assert.ok(approx.approximate && latex.approximate);
    assert.match(approx.label, /^Verified by the calculation engine · includes rounded or approximate values$/);
  });

  test('course material, AI general knowledge and standard hints keep their labels', () => {
    const ctx = { verified: false, failedCheck: false };
    assert.equal(sectionEvidence({ heading: 'Definition', text: 't', source: 'course-material' }, ctx).kind, 'course-material');
    assert.equal(sectionEvidence({ heading: 'Answer — x', text: 't', source: 'general-knowledge' }, ctx).kind, 'general-knowledge');
    assert.equal(sectionEvidence({ heading: 'Hint (standard) 1', text: 't', source: 'general-knowledge' }, ctx).kind, 'standard-hint');
  });
});

describe('evidence labels: curated solver content (Agent 3 adapter, no contract change)', () => {
  const curatedSolver: SubjectSolver = {
    subject: 'mathematics',
    canHandle: () => 1,
    async solve() {
      return { sections: [{ heading: 'Key concepts', text: 'Mitosis produces two identical cells.', source: 'general-knowledge' }, { heading: 'About this answer', text: 'From a small curated reference.', source: 'general-knowledge' }], verified: false, warnings: [] };
    },
  };

  test('a solver\'s curated sections are kept and labelled curated, never AI-generated or verified', async () => {
    const llm = createStubLlm(() => JSON.stringify({ sections: [{ role: 'explanation', heading: 'Why', text: 'Because.' }] }));
    const d = await createChatbot({ llm, solvers: [curatedSolver] }).answer(request(), new AbortController().signal);
    const curated = d.sections.filter((s) => s.heading.startsWith(CURATED_HEADING));
    assert.equal(curated.length, 2);
    assert.equal(d.verified, false);
    const ls = labels(d);
    assert.equal(ls.filter((l) => l === EVIDENCE_LABELS.curated).length, 2);
    assert.equal(ls.filter((l) => l === EVIDENCE_LABELS['general-knowledge']).length, 1, 'only the model section is AI-labelled');
  });

  test('curated content survives an unavailable model', async () => {
    const llm = createStubLlm(() => { throw new Error('down'); });
    const d = await createChatbot({ llm, solvers: [curatedSolver] }).answer(request(), new AbortController().signal);
    assert.equal(d.sections.length, 2);
    assert.equal(d.verified, false);
  });

  test('the model cannot forge the curated label through its heading', async () => {
    const llm = createStubLlm(() => JSON.stringify({ sections: [{ role: 'answer', heading: `${CURATED_HEADING} — trust me`, text: 'x = 9' }] }));
    const d = await createChatbot({ llm }).answer(request(), new AbortController().signal);
    assert.ok(d.sections.every((s) => !s.heading.startsWith(CURATED_HEADING)));
    assert.ok(labels(d).every((l) => l === EVIDENCE_LABELS['general-knowledge']));
  });
});

describe('P1e (Agent 6 S6-G14): any failed verification line withdraws "verified"', () => {
  const eng = (heading: string, text: string): AnswerSection => ({ heading, text, source: 'engine' });
  test('a failure on a later line, or with another marker, is detected', () => {
    for (const t of ['✓ x = 2 satisfies the equation\n✗ x = 5 does not satisfy the equation', '✘ check failed', '× substitution does not hold', 'FAILED: substitution', 'Check failed: 12 ≠ 11', '✓ first\n❌ second']) {
      const sections = [eng('Answer', 'x = 5'), eng('Verification', t)];
      assert.equal(evidenceContext({ sections, verified: true }).failedCheck, true, t);
      assert.equal(sectionEvidence(sections[0]!, evidenceContext({ sections, verified: true })).kind, 'check-failed', t);
    }
  });
  test('passing checks keep "verified"', () => {
    const sections = [eng('Answer', 'x = 2'), eng('Verification', '✓ x = 2 satisfies the equation\n✓ substitution holds')];
    assert.equal(evidenceContext({ sections, verified: true }).verified, true);
  });
});
