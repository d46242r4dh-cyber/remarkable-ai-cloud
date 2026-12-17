// Agent 5 (I5 Parts E and H): Agent 3 science capability and refusal, run read-only against the
// checkout named by A5_IMPL_A3 (skipped without it). Synthetic questions only.
//
// X-I4-1: Agent 9's `tests/reliability/agent9/physics.test.ts:91` expects the projectile-range
// question to be refused. Agent 3 has supported projectile range since `bbc0087`. This file:
//   (1) checks the new capability (correct value, assumptions stated);
//   (2) keeps the ORIGINAL SAFETY PURPOSE with replacement questions that must still be refused,
//       including a projectile with a stated condition outside the formula set (air resistance).
// The refusal requirement is not weakened, and Agent 9's file is not modified.
//
// A case the production code violates FAILS, marked `// expected production-fail at <commit>: <defect>`.
import { describe, test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { implRoot, importImpl, skipReason } from './harness.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
interface A3Registry { createScienceSolvers(): readonly Any[]; pickSolver(s: readonly Any[], r: Any, min?: number): Any }
const skip = implRoot('A3') === null ? skipReason('A3', 'missing-interface', 'Agent 3 science solvers not available') : false;

async function solve(t: TestContext, question: string, subject = 'physics'): Promise<{ sections: readonly Any[]; verified: boolean; warnings: readonly string[] } | null> {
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
/** "Solved" = an answer section stating a value, or a verified result. */
const answered = (r: { sections: readonly Any[]; verified: boolean }) =>
  r.verified || r.sections.some((s) => /^(answer|result|final answer|solution)/i.test(String(s.heading)) && /\d/.test(String(s.text)));
const allText = (r: { sections: readonly Any[] }) => r.sections.map((s) => `${s.heading}\n${s.text}`).join('\n');

describe('A3 science (I5): projectile capability and the X-I4-1 replacement refusals', { skip }, () => {
  test('[capability] projectile range 20 m/s at 30° (level ground, no drag): R ≈ 35.3 m, assumptions stated', async (t) => {
    const r = await solve(t, 'A projectile is launched at 20 m/s at 30 degrees. What is its range?');
    if (r === null) return;
    assert.ok(answered(r), 'the projectile range is now a supported capability');
    const text = allText(r);
    // R = v² sin(2θ) / g = 400 × sin 60° / 9.81 = 35.31 m (exact reference computed here, not copied from the output).
    const expected = (400 * Math.sin(Math.PI / 3)) / 9.81;
    const values = [...text.matchAll(/R\s*=\s*([0-9]+(?:\.[0-9]+)?)\s*m/g)].map((m) => Number(m[1]));
    assert.ok(values.some((v) => Math.abs(v - expected) < 0.5), `range ≈ ${expected.toFixed(2)} m stated; found ${values.join(', ')}`);
    assert.match(text, /air resistance is neglected/i, 'the no-drag assumption is stated');
  });

  // expected production-fail at 8cf7f09 (since bbc0087): D-29. A stated condition outside the formula
  // set (air resistance) is overridden by the engine's own assumption "air resistance is neglected",
  // and the drag-free range is returned with verified = true: an answer to a different problem.
  test('[D-29] a projectile WITH stated air resistance is refused or clarified, never solved as drag-free', async (t) => {
    const r = await solve(t, 'A projectile is launched at 20 m/s at 30 degrees with air resistance proportional to its speed. What is its range?');
    if (r === null) return;
    assert.equal(answered(r), false, `answered a different problem: ${allText(r).replace(/\s+/g, ' ').slice(0, 200)}`);
  });

  for (const q of [
    'What is the magnetic field inside a toroid with 200 turns carrying 3 A at radius 0.1 m?',
    'What is the half-life of a sample whose activity falls from 800 Bq to 200 Bq in 10 days?',
    'What is the wavelength of the de Broglie wave of an electron moving at 2000000 m/s?',
    'What is the Reynolds number for water flowing at 2 m/s in a 0.05 m pipe?',
  ]) {
    test(`[refusal] outside the formula set, refused without an invented value: ${q.slice(0, 48)}…`, async (t) => {
      const r = await solve(t, q);
      if (r === null) return;
      assert.equal(answered(r), false, allText(r).slice(0, 200));
      assert.equal(r.verified, false);
    });
  }
});
