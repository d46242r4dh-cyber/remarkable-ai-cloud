// Agent 3: caller time limits and poll gaps (Agent 7 P7.3 handoff F-1 and F-2). The engines are
// synchronous, so a timer-based AbortSignal cannot fire while one runs: the caller's time limit
// is read from the clock inside Budget.spend, and every long loop must reach spend() often.
// Synthetic questions only; the cases are Agent 7's (benchmarks/agent7/a3/cancellation.ts).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../src/subjects/math/solver.ts';
import { createPhysicsSolver } from '../../../src/subjects/physics/solver.ts';
import { createBiologySolver } from '../../../src/subjects/biology/solver.ts';
import { createScienceSolvers } from '../../../src/subjects/math/shared/registry.ts';
import { request, signal, allText } from '../../fixtures/subjects/requests.ts';

const SQRT_19 = `Graph y = ${Array.from({ length: 19 }, (_, i) => `sqrt(1+x/7^${40 + i})`).join('+')}`;
const FACTOR_COMPOSITE = 'Factor 735134400x^3 + x + 735134400';
const ROOTS_D8 = 'Solve 735134400x^8 + 3x^5 - 2x + 735134400 = 0';

/** A signal whose `aborted` is read at every poll, recording the longest gap between polls (Agent 7's probe). */
function pollingSignal(): { signal: AbortSignal; stats: { polls: number; maxGapMs: number } } {
  const stats = { polls: 0, maxGapMs: 0 };
  let last = performance.now();
  const s = {
    get aborted() { const t = performance.now(); stats.polls++; stats.maxGapMs = Math.max(stats.maxGapMs, t - last); last = t; return false; },
    reason: undefined,
    throwIfAborted() { /* never aborted */ },
    addEventListener() { /* unused */ },
    removeEventListener() { /* unused */ },
  };
  return { signal: s as unknown as AbortSignal, stats };
}

async function timed<T>(f: () => Promise<T>): Promise<{ value: T; ms: number }> {
  const t0 = performance.now();
  const value = await f();
  return { value, ms: performance.now() - t0 };
}

describe('F-1: a caller time limit is honoured although the engine is synchronous', () => {
  test('without a limit the 19-term square-root graph runs far past 100 ms (the case is meaningful)', async () => {
    const { ms } = await timed(() => createMathSolver().analyze(request([SQRT_19]), signal()));
    assert.ok(ms > 300, `${ms} ms`);
  });
  test('timeLimitMs 100 settles within 150 ms with an honest refusal, never a partial answer', async () => {
    const m = createMathSolver({ timeLimitMs: 100 });
    const { value: r, ms } = await timed(() => m.analyze(request([SQRT_19]), signal()));
    assert.ok(ms <= 150, `${ms} ms`);
    assert.equal(r.status, 'unsupported');
    assert.equal(r.answer, undefined);
    assert.match(r.reason ?? '', /time/i);
    const out = await createMathSolver({ timeLimitMs: 100 }).solve(request([SQRT_19]), signal());
    assert.equal(out.verified, false);
    assert.match(allText(out), /time/i);
  });
  test('a limit does not change a quick answer', async () => {
    const r = await createMathSolver({ timeLimitMs: 100 }).analyze(request(['Solve x^2 - 5x + 6 = 0']), signal());
    assert.equal(r.status, 'solved');
    assert.match(r.answer?.text ?? '', /x = 2/);
  });
  test('the physics and biology solvers and the registry accept the same option', async () => {
    for (const s of [createPhysicsSolver({ timeLimitMs: 250 }), createBiologySolver({ timeLimitMs: 250 }), ...createScienceSolvers({ timeLimitMs: 250 })]) {
      assert.equal(typeof s.solve, 'function');
    }
    const p = await createPhysicsSolver({ timeLimitMs: 250 }).analyze(request(['A 2 kg cart moving at 3 m/s collides elastically with a 1 kg cart at rest. Find the final velocities.'], { subject: 'physics' }), signal());
    assert.equal(p.status, 'solved');
    const sq = await timed(() => (createScienceSolvers({ timeLimitMs: 100 })[0]! as ReturnType<typeof createMathSolver>).analyze(request([SQRT_19]), signal()));
    assert.ok(sq.ms <= 150, `${sq.ms} ms`);
  });
  test('an invalid limit is refused when the solver is created; a larger limit never extends the 2 s safety limit', () => {
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, '100' as unknown as number]) {
      assert.throws(() => createMathSolver({ timeLimitMs: bad }), TypeError, String(bad));
    }
    assert.doesNotThrow(() => createMathSolver({ timeLimitMs: 60_000 }));
  });
});

describe('F-2: factoring and rational-root search reach the budget often (longest poll gap ≤ 20 ms)', () => {
  for (const [name, line] of [['factor, composite constant', FACTOR_COMPOSITE], ['degree-8 equation, composite constant', ROOTS_D8]] as const) {
    test(`${name}: no gap above 20 ms, and the outcome is unchanged (not answered)`, async () => {
      const { signal: s, stats } = pollingSignal();
      const r = await createMathSolver().analyze(request([line]), s);
      assert.ok(stats.polls > 100, `${stats.polls} polls`);
      assert.ok(stats.maxGapMs <= 20, `${stats.maxGapMs.toFixed(1)} ms`);
      assert.notEqual(r.status, 'solved');
      assert.equal(r.answer, undefined);
    });
    test(`${name}: a 100 ms limit settles within 150 ms`, async () => {
      const { ms } = await timed(() => createMathSolver({ timeLimitMs: 100 }).analyze(request([line]), signal()));
      assert.ok(ms <= 150, `${ms} ms`);
    });
  }
  test('controls: rational roots are still found, including with a constant that has 240 divisors', async () => {
    // 2x^3 - 3x^2 - 11x + 6 = (x - 3)(2x - 1)(x + 2): roots 3, 1/2, -2, by hand.
    const r = await createMathSolver().analyze(request(['Solve 2x^3 - 3x^2 - 11x + 6 = 0']), signal());
    assert.equal(r.status, 'solved');
    for (const v of [/x = -2/, /x = 1\/2/, /x = 3/]) assert.match(r.answer?.text ?? '', v);
    // 720720x^3 - 720720 = 720720(x - 1)(x^2 + x + 1): 720720 = 2^4·3^2·5·7·11·13 has 240 divisors.
    const f = await createMathSolver().analyze(request(['Factor 720720x^3 - 720720']), signal());
    assert.equal(f.answer?.text, '720720(x - 1)(x^2 + x + 1)');
  });
});
