// Agent 3 defect closure (mathematics, Agent 6 S5/S6 findings): S6-F18, S6-F20, S6-F22, S6-F24 and
// the S6-F09 and S6-F13 residuals. Expected values are worked by hand, never taken from the engine.
// Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';
import type { StudyMode } from '../../../../src/contracts/index.ts';

const m = createMathSolver();
const analyze = (q: string | string[], mode: StudyMode = 'full-explanation') => m.analyze(request(Array.isArray(q) ? q : [q], { mode, hintsFirst: false }), signal());
const shown = async (q: string | string[], mode: StudyMode = 'full-explanation') => {
  const r = await m.solve(request(Array.isArray(q) ? q : [q], { mode, hintsFirst: false }), signal());
  return r.sections.map((s) => `${s.heading}: ${s.text}`).join('\n');
};
const all = (r: Awaited<ReturnType<typeof analyze>>) => [r.answer?.text ?? '', ...r.notices, r.reason ?? ''].join('\n');

describe('S6-F18: a pole written as a negative power is undefined, never "too large … defined there"', () => {
  // x^(-1), x^(-2) and x^(-1/2) all divide by zero at x = 0.
  for (const q of ['derivative of x^(-1) at x = 0', 'derivative of x^-2 at x = 0', 'derivative of x^(-1/2) at x = 0', 'derivative of 1/x at x = 0']) {
    test(q, async () => {
      const t = all(await analyze(q));
      assert.match(t, /undefined at x = 0/);
      assert.doesNotMatch(t, /defined there|too large/);
    });
  }
});

describe('S6-F09 residual: a floating-point ∞ − ∞ or ∞ ÷ ∞ is never reported as "undefined"', () => {
  test('x^200 − x^200 + x at 100 is x (defined, slope 1): the slope 1 or "could not be computed", never "undefined"', async () => {
    const r = await analyze('derivative of x^200 - x^200 + x at x = 100');
    assert.ok(/at x = 100 the slope is 1$/.test(r.answer?.text ?? '') || /could not be computed/.test(all(r)), all(r));
    assert.doesNotMatch(all(r), /undefined/);
  });
  test('x^400/(x^399 + 1) at 10 and e^x − x^300 at 1000 are defined there: never "undefined at x ="', async () => {
    for (const q of ['derivative of x^400/(x^399 + 1) at x = 10', 'derivative of e^x - x^300 at x = 1000']) {
      const t = all(await analyze(q));
      assert.doesNotMatch(t, /undefined at x =/, q);
      assert.doesNotMatch(t, /The function is defined there/, `${q}: not established by the computation`);
      assert.match(t, /could not be computed/, q);
    }
  });
});

describe('S6-F13 residual: the 1e12 magnitude limit applies to values at a point and to limits', () => {
  test('beyond the limit: no value is given (refused with the reason)', async () => {
    for (const q of ['derivative of x^2 at x = 1000000000000000', 'limit of x^2 as x -> 10000000000000', 'limit of x^8 as x -> 100000000', 'derivative of x^300 at x = 20']) {
      const r = await analyze(q);
      assert.notEqual(r.status, 'solved', `${q}: ${r.answer?.text}`);
      assert.match(r.reason ?? '', /magnitude/i, q);
    }
    assert.match(await shown('derivative of x^300 at x = 20'), /too large/);
  });
  test('controls below the limit are still answered exactly', async () => {
    assert.match((await analyze('derivative of x^2 at x = 1000')).answer?.text ?? '', /slope is 2000$/);
    assert.match((await analyze('limit of x^2 as x -> 1000')).answer?.text ?? '', /lim = 1000000$/);
  });
});

describe('S6-F20: an ASCII one-sided target ("x -> 0-", "0^-", "2-") is a left-hand limit', () => {
  test('left-hand limits of 1/x at 0 and of 1/(x − 2) at 2 are −∞', async () => {
    for (const q of ['limit of 1/x as x -> 0-', 'limit of 1/x as x -> 0^-', 'limit of 1/(x-2) as x -> 2-', 'lim x -> 0- 1/x']) {
      const r = await analyze(q);
      assert.match(r.answer?.text ?? '', /lim = −∞/, `${q}: ${r.answer?.text}`);
      assert.match(r.interpretation ?? '', /left-hand/, q);
    }
  });
  test('controls: "0+", "0⁻", "from the left" and a two-sided limit', async () => {
    assert.match((await analyze('limit of 1/x as x -> 0+')).answer?.text ?? '', /lim = \+∞/);
    assert.match((await analyze('limit of 1/x as x -> 0⁻')).answer?.text ?? '', /lim = −∞/);
    assert.match((await analyze('limit of 1/x as x approaches 0 from the left')).answer?.text ?? '', /lim = −∞/);
    assert.match((await analyze('limit of 1/x as x -> 0')).answer?.text ?? '', /does not exist/);
  });
  test('a minus sign that starts a new term is not a side mark ("x -> 3 - 1" is not read as 3⁻)', async () => {
    const r = await analyze('limit of x^2 as x -> 3 - 1');
    assert.doesNotMatch(r.interpretation ?? '', /left-hand/);
  });
});

describe('S6-F22: a floating-point recomputation is never reported as an exact check', () => {
  const exactCheck = (r: Awaited<ReturnType<typeof analyze>>) => (r.evidence?.checks ?? []).some((c) => c.passed && c.tolerance === undefined && c.kind !== 'numerical-consistency' && c.kind !== 'approximate');
  test('every check with a tolerance is of a numerical kind', async () => {
    for (const q of ['sqrt(2)', '2+3', 'mean of 1, 2, 3, 4', 'sin(30°)', 'Evaluate 3/4 + 1/6', '15% of 80']) {
      for (const c of (await analyze(q)).evidence?.checks ?? []) {
        if (c.tolerance !== undefined) assert.ok(c.kind === 'numerical-consistency' || c.kind === 'approximate', `${q}: ${c.kind} with tolerance ${c.tolerance}`);
      }
    }
  });
  test('verified-exact rests on an exact check (exact recomputation, squaring a surd, the defining property of the mean)', async () => {
    for (const q of ['sqrt(2)', '2+3', 'mean of 1, 2, 3, 4', 'Evaluate 3/4 + 1/6', '15% of 80', '3*sqrt(8)', '2^10']) {
      const r = await analyze(q);
      assert.equal(r.evidence?.label, 'verified-exact', `${q}: ${r.evidence?.label}`);
      assert.ok(exactCheck(r), `${q}: ${JSON.stringify(r.evidence?.checks)}`);
    }
  });
  test('a value whose only independent check is numerical is not verified-exact (special-angle sine)', async () => {
    const r = await analyze('sin(30°)');
    assert.equal(r.answer?.text, '1/2');
    if (r.evidence?.label === 'verified-exact') assert.ok(exactCheck(r), JSON.stringify(r.evidence?.checks));
  });
});

describe('S6-F24: a simplification that drops an excluded value is correct only with the restriction', () => {
  test('(x^2 − 1)/(x − 1) → x + 1 is correct for x ≠ 1, and says so in the check of the work', async () => {
    const r = await analyze(['Check my work: simplify (x^2 - 1)/(x - 1)', 'x + 1'], 'check-my-work');
    assert.equal(r.work?.status, 'correct');
    const t = await shown(['Check my work: simplify (x^2 - 1)/(x - 1)', 'x + 1'], 'check-my-work');
    assert.match(t, /correct for x ≠ 1/);
    assert.match(t, /undefined at x = 1/);
  });
  test('x/x → 1 is correct for x ≠ 0', async () => {
    assert.match(await shown(['Check my work: simplify x/x', '1'], 'check-my-work'), /correct for x ≠ 0/);
  });
  test('the restriction written by the student is read, not treated as unreadable', async () => {
    for (const last of ['x + 1, x ≠ 1', 'x + 1 for x != 1', 'x + 1 (x ≠ 1)']) {
      const r = await analyze(['Check my work: simplify (x^2 - 1)/(x - 1)', last], 'check-my-work');
      assert.equal(r.work?.status, 'correct', `${last}: ${r.status} ${r.reason ?? ''}`);
      const t = await shown(['Check my work: simplify (x^2 - 1)/(x - 1)', last], 'check-my-work');
      assert.match(t, /You stated the restriction x ≠ 1/, last);
    }
  });
  test('controls: no restriction is demanded when none is lost; a wrong simplification is still wrong', async () => {
    const t = await shown(['Check my work: expand 3(x + 4)', '3x + 12'], 'check-my-work');
    assert.match(t, /Your work is correct\. ✓/);
    assert.doesNotMatch(t, /≠/);
    const kept = await shown(['Check my work: simplify (2x)/(x - 1)', '2x/(x - 1)'], 'check-my-work');
    assert.doesNotMatch(kept, /correct for x ≠/, 'the excluded value is still visible in the final form');
    const bad = await analyze(['Check my work: simplify (x^2 + 1)/(x + 1)', 'x + 1'], 'check-my-work');
    assert.equal(bad.work?.status, 'incorrect');
  });
});
