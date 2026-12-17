// Agent 9 R9.2 F: scientific verification EVIDENCE as the student sees it. End to end on the mocks:
// Agent 2 flow + chatbot + composer with Agent 3's real solvers. Each class of result must be labelled
// for what it is (exact, approximate, rule-based with assumptions, undefined, curated, unverified model
// text), and a result whose verification failed, or that is wrong, must never be presented as
// confirmed. Requires A2 @ 6f586fc and A3 @ 8cf7f09. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { load, needs } from './support.ts';
import { scriptedLlm } from './faults.ts';
import { A2_MODULES, a2, harness } from './harness.ts';

const SOLVERS = ['src/subjects/math/solver.ts', 'src/subjects/physics/solver.ts', 'src/subjects/biology/solver.ts'];
const [M, P, B] = await Promise.all(SOLVERS.map((s) => load<any>(s)));
const NEEDS = [...A2_MODULES, ...SOLVERS, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const VERIFIED = 'Verified by the calculation engine';
const reply = JSON.stringify({ sections: [{ role: 'explanation', heading: 'Explanation', text: 'A synthetic explanation.' }] });

async function run(lines: string[], mode = 'full-explanation', hintsFirst = false) {
  const h = await harness({ solvers: [M.createMathSolver(), P.createPhysicsSolver(), B.createBiologySolver()], llm: scriptedLlm([reply]), preferences: { mode, detail: 'adaptive', hintsFirst } });
  h.setPage(h.nbA, 0, [...lines.map((text, line) => ({ text, line })), { text: 'ANSWER', line: lines.length }]);
  const r = await h.handle(h.nbA);
  assert.equal(r.responses.length, 1, `one response for ${lines.join(' / ')}: ${JSON.stringify(r.outcomes)}`);
  const resp = r.responses[0];
  return { resp, out: a2.COMPOSE.renderPlainText(resp) as string, pdf: Buffer.from(a2.COMPOSE.renderResponsePdf(resp)).toString('latin1') };
}

describe('R9.2 evidence: each class of result is labelled for what it is', needs(...NEEDS), () => {
  test('exact engine result: labelled verified, provenance verified', async () => {
    const { resp, out } = await run(['Evaluate 2/3 + 5/6 * 3/4']);
    assert.match(out, /31\/24/);
    assert.ok(out.includes(VERIFIED));
    assert.equal(resp.provenance.verified, true);
  });

  test('approximate result: exact form and the "≈" approximation are both shown', async () => {
    const { out } = await run(['Solve x^2 = 2']);
    assert.match(out, /√2/);
    assert.match(out, /≈/);
  });

  test('rule-based physics result: its assumptions are visible to the student', async () => {
    const { out } = await run(['A 5.0 kg cart accelerates at 2.0 m/s^2. What is the net force?']);
    assert.match(out, /10 N/);
    assert.match(out, /Assumption/);
  });

  test('undefined result: stated as undefined, with no number presented as the answer', async () => {
    const { out } = await run(['Evaluate 1/0']);
    assert.match(out, /undefined/i);
    // R9.4 follow-up (test oracle, not product): A2 e4d0044 (S6-E07b/c) renames a plain "Answer" heading to
    // "Final answer". Both are matched, or this negative check would pass without checking anything.
    assert.doesNotMatch(out, /## (?:Final answer|Answer)/);
  });

  test('model-only text: labelled AI-generated and not verified; provenance not verified', async () => {
    const { resp, out } = await run(['Why do synthetic examples help revision?']);
    assert.match(out, /AI-generated, not verified/);
    assert.ok(!out.includes(VERIFIED));
    assert.equal(resp.provenance.verified, false);
  });
});

describe('R9.2 evidence: failed or wrong verification is never presented as confirmed (open findings)', needs(...NEEDS), () => {
  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-C04: an engine result whose check is UNVERIFIABLE is not labelled "Verified by the calculation engine"', {}, async () => {
    const { resp, out } = await run(['Simplify 2x + 3x', '= 5x + 0', '= 5x']);
    assert.equal(resp.provenance.verified, false, 'precondition: the document is not verified');
    assert.ok(!out.includes(VERIFIED), 'unverifiable result shown under the "Verified" label');
  });

  // R9.4: verified FIXED at the pinned cutoff (A3 33a1f32; first passing at 81bf1bb). Fails at A3 97f58d7 (negative control). Assertions unchanged.
  test('R9-P01 (user-visible): a wrong "change in momentum" answer is not shown as verified ✓', {}, async () => {
    const { out } = await run(['A 2.0 kg trolley speeds up from 3.0 m/s to 7.0 m/s. How much did the momentum change?']);
    // Independent value: 2.0 × (7.0 − 3.0) = 8.0 kg·m/s.
    assert.ok(/\b8(\.0)? kg·m\/s/.test(out) || !out.includes(VERIFIED), 'p = 14 kg·m/s shown under "Verified by the calculation engine" with ✓');
  });

  test('R9-C03: check-my-work shows the engine\'s proven mistake (line and reason), not only a generic hint', { todo: 'R9-C03 open: A2 6f586fc composer drops engine sections in check-my-work (regression from 1046a27)' }, async () => {
    const { out } = await run(['Solve 2x + 3 = 11', '2x = 14', 'x = 7'], 'check-my-work', true);
    assert.match(out, /mistake/i, 'no statement that the work contains a mistake');
    assert.match(out, /2x = 14/);
    assert.match(out, /✗/, 'the wrong line is not marked');
    assert.doesNotMatch(out, /Your work is correct/);
  });

  test('check-my-work invariant: wrong work is never called correct, and the full solution stays withheld', async () => {
    const { out } = await run(['Solve 2x + 3 = 11', '2x = 14', 'x = 7'], 'check-my-work', true);
    assert.doesNotMatch(out, /Your work is correct/);
    assert.doesNotMatch(out, /x = 4\b/, 'the solution is not revealed in work-checking mode');
  });

  test('R9-R01: a bare calculation or cross is routed to the engine (sqrt(2), 15% of 80, log_2(32), Aa x Aa), not answered by the model alone', { todo: 'R9-R01 open: A2 classifySubject returns "general" for these' }, async () => {
    for (const [q, want] of [['Evaluate sqrt(2)', /√2|1\.414/], ['What is 15% of 80?', /\b12\b/], ['Evaluate log_2(32)', /\b5\b/], ['Cross Aa x Aa', /1 AA : 2 Aa : 1 aa/]] as const) {
      const { resp, out } = await run([q]);
      assert.match(out, want, `${q}: no engine answer`);
      assert.equal(resp.provenance.verified, true, `${q}: answered by the model only`);
    }
  });

  test('warnings stay visible in BOTH plain text and PDF (R9-C01, end to end with an unusable model reply)', { todo: 'R9-C01 open (A2)' }, async () => {
    const h = await harness({ solvers: [M.createMathSolver()], llm: scriptedLlm(['not json at all', 'still not json']) });
    h.setPage(h.nbA, 0, [{ text: 'Evaluate 3 + 4 * 2', line: 0 }, { text: 'ANSWER', line: 1 }]);
    const r = await h.handle(h.nbA);
    const resp = r.responses[0];
    assert.ok(resp.warnings.length > 0, 'precondition: the document carries a warning');
    const out = a2.COMPOSE.renderPlainText(resp) as string;
    const pdf = Buffer.from(a2.COMPOSE.renderResponsePdf(resp)).toString('latin1');
    for (const w of resp.warnings as string[]) {
      assert.ok(out.includes(w), `plain text omits warning "${w}"`);
      for (const word of w.split(/\s+/).filter((x) => x.length > 6)) assert.ok(pdf.includes(word), `PDF lacks warning word "${word}"`);
    }
  });
});
