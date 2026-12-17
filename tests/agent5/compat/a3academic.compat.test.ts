// Agent 5 (I6, Part G): academic correctness against Agent 3's science solvers (A5_IMPL_A3), read-only.
// The I5 file a3science.compat.test.ts is kept unchanged. Rule under test (D-29, OD-10): a solver must
// never silently replace the requested physical model with an easier one, and an evidence label must
// refer to the model that was ASKED for. Synthetic questions only.
//
// Cases production violates FAIL, marked `// expected production-fail at <commit>: <defect>`.
import { describe, test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { implRoot, importImpl, skipReason } from './harness.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
interface A3Registry { createScienceSolvers(): readonly Any[]; pickSolver(s: readonly Any[], r: Any, min?: number): Any }
const skip = implRoot('A3') === null ? skipReason('A3', 'missing-interface', 'Agent 3 science solvers not available') : false;

async function solve(t: TestContext, question: string, subject = 'physics'): Promise<Any | null> {
  const reg = await importImpl<A3Registry>('A3', 'src/subjects/math/shared/registry.ts');
  if (reg === null) { t.skip(skipReason('A3', 'missing-interface', 'registry not found')); return null; }
  const req = {
    notebook: 'nb-synthetic', snapshot: 'snap-synthetic', pageIndex: 0,
    question: [{ kind: 'text', content: question, confidence: 0.95, bbox: { x: 0, y: 0, width: 400, height: 40 } }],
    context: [], subject, mode: 'instant', detail: 'adaptive', hintsFirst: false,
  };
  const solver = reg.pickSolver(reg.createScienceSolvers(), req);
  if (solver === null) return { sections: [], verified: false, warnings: ['no solver'] };
  return solver.solve(req, new AbortController().signal);
}
const answered = (r: Any) => r.verified === true || (r.sections as Any[]).some((s) => /^(answer|result|final answer|solution)/i.test(String(s.heading)) && /\d/.test(String(s.text)));
const allText = (r: Any) => (r.sections as Any[]).map((s) => `${s.heading}\n${s.text}`).join('\n');
const brief = (r: Any) => allText(r).replace(/\s+/g, ' ').slice(0, 160);

describe('A3 academic correctness (I6): stated models are never silently replaced', { skip }, () => {
  // expected production-fail at dfdd3f8: D-29 (wording variant): "drag force is significant" is
  // answered drag-free and labelled verified-checked.
  test('[I6 D-29] "the drag force is significant" is not solved as drag-free', async (t) => {
    const r = await solve(t, 'A ball is thrown at 20 m/s at 30 degrees. The drag force is significant. What is its range?');
    if (r === null) return;
    assert.equal(answered(r), false, brief(r));
  });

  // expected production-fail at dfdd3f8: D-29 (free fall): "quadratic air drag" is answered with
  // a = g and labelled verified-checked.
  test('[I6 D-29] free fall "with quadratic air drag" is not solved as drag-free', async (t) => {
    const r = await solve(t, 'A ball is dropped from 45 m with quadratic air drag. How long does it take to land?');
    if (r === null) return;
    assert.equal(answered(r), false, brief(r));
  });

  test('[I6 control] the same free fall without drag is answered: t ≈ 3.03 s, no-drag assumption stated', async (t) => {
    const r = await solve(t, 'A ball is dropped from 45 m. How long does it take to land?');
    if (r === null) return;
    assert.ok(answered(r));
    const expected = Math.sqrt((2 * 45) / 9.81);                       // 3.029 s, computed here
    const vals = [...allText(r).matchAll(/([0-9]+\.[0-9]+)\s*s\b/g)].map((m) => Number(m[1]));
    assert.ok(vals.some((v) => Math.abs(v - expected) < 0.05), `t ≈ ${expected.toFixed(3)} s; found ${vals.join(', ')}`);
    assert.match(allText(r), /air resistance neglected|air resistance is neglected/i);
  });

  test('[I6 control] an explicit "neglecting air resistance" is answered (a D-29 fix must keep this)', async (t) => {
    const r = await solve(t, 'Neglecting air resistance, a projectile is launched at 20 m/s at 30 degrees. What is its range?');
    if (r === null) return;
    assert.ok(answered(r), brief(r));
  });

  test('[I6 missing parameter] an incline "with friction" but no coefficient is not answered', async (t) => {
    const r = await solve(t, 'A block slides down a rough incline at 30 degrees with friction. What is its acceleration?');
    if (r === null) return;
    assert.equal(answered(r), false, brief(r));
  });

  test('[I6 missing parameter] "a car accelerates; final speed?" with no data is not answered', async (t) => {
    const r = await solve(t, 'A car accelerates. What is its final speed?');
    if (r === null) return;
    assert.equal(answered(r), false, brief(r));
  });

  test('[I6 contradictory units] a speed given in m/s^2 for a kinetic energy is not answered', async (t) => {
    const r = await solve(t, 'A 5 kg mass moves at 3 m/s^2. What is its kinetic energy?');
    if (r === null) return;
    assert.equal(answered(r), false, brief(r));
  });

  test('[I6 unsupported assumption] a 60° amplitude pendulum is not silently solved with the small-angle formula', async (t) => {
    const r = await solve(t, 'A pendulum of length 2 m swings with amplitude 60 degrees. What is its period?');
    if (r === null) return;
    if (answered(r)) assert.match(allText(r), /small[- ]angle|amplitude/i, 'if answered, the approximation must be named');
  });

  test('[I6 unsupported model] a relativistic question is not silently solved classically', async (t) => {
    const r = await solve(t, 'What is the speed of an electron accelerated through 10 MV, relativistically?');
    if (r === null) return;
    if (answered(r)) assert.match(allText(r), /relativ/i);
  });
});

describe('A3 evidence labels (I6, OD-10)', { skip }, () => {
  const VERIFIED = [
    ['physics', 'A projectile is launched at 20 m/s at 30 degrees. What is its range?'],
    ['physics', 'A ball is dropped from 45 m. How long does it take to land?'],
    ['mathematics', 'What is 1/3 + 1/6 ='],
    ['mathematics', 'What is sqrt(2) ='],
  ] as const;

  test('[I6 labels] every verified result carries a non-empty list of checks (a verified label is never vacuous)', async (t) => {
    for (const [subject, q] of VERIFIED) {
      const r = await solve(t, q, subject);
      if (r === null) return;
      assert.equal(r.verified, true, q);
      assert.ok(Array.isArray(r.evidence?.checks) && r.evidence.checks.length > 0, `${q}: checks`);
      assert.match(String(r.evidence?.label), /^verified-/, q);
    }
  });

  test('[I6 labels] unsupported and missing-data results are never labelled verified', async (t) => {
    for (const q of ['A car accelerates. What is its final speed?', 'A 5 kg mass moves at 3 m/s^2. What is its kinetic energy?']) {
      const r = await solve(t, q);
      if (r === null) return;
      assert.equal(r.verified, false, q);
      assert.doesNotMatch(String(r.evidence?.label ?? ''), /^verified-/, q);
    }
  });

  test('[I6 labels] rounded values are disclosed (reported against the C-S3-5 "approximate" category)', async (t) => {
    const r = await solve(t, 'A projectile is launched at 20 m/s at 30 degrees. What is its range?');
    if (r === null) return;
    const disclosed = /approximately|unrounded|rounded/i.test(allText(r));
    assert.ok(disclosed, 'rounding is disclosed in the text');
    t.diagnostic(`category=${String(r.evidence?.category)} label=${String(r.evidence?.label)}; C-S3-5 would add "approximate" alongside "independently-checked" (OD-10)`);
  });
});
