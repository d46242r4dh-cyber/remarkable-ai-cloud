// Agent 9 (R9.1 §L): self-test of the seeded, bounded, dependency-free property runner in
// support.ts. The runner must be reproducible from a recorded seed, must stop at its bounds, and
// must report a minimal counterexample. These tests need no production module and run on any tree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gen, prng, property, propertyAsync, frac, fadd, fmul, fstr } from './support.ts';

test('prng: the same seed gives the same sequence; different seeds differ', () => {
  const take = (seed: number) => { const r = prng(seed); return Array.from({ length: 20 }, () => r()); };
  assert.deepEqual(take(42), take(42));
  assert.notDeepEqual(take(42), take(43));
  for (const x of take(7)) assert.ok(x >= 0 && x < 1);
});

test('generators stay inside their bounds', () => {
  const r = prng(1);
  const i = gen.int(-5, 9); const nz = gen.nonZeroInt(-3, 3); const a = gen.array(gen.int(0, 4), 2, 6);
  for (let k = 0; k < 2_000; k++) {
    const v = i.sample(r); assert.ok(Number.isInteger(v) && v >= -5 && v <= 9);
    assert.notEqual(nz.sample(r), 0);
    const xs = a.sample(r); assert.ok(xs.length >= 2 && xs.length <= 6 && xs.every((x) => x >= 0 && x <= 4));
  }
});

test('a failing property reports the seed and a minimal counterexample, reproducibly', () => {
  const run = () => { try { property('x < 37', gen.int(0, 1_000), (x) => x < 37, { seed: 2024, runs: 500 }); return null; } catch (e) { return (e as Error).message; } };
  const first = run();
  assert.ok(first !== null, 'the property must fail');
  assert.match(first, /seed=2024/);
  assert.match(first, /minimal: {2}37\b/, 'shrinks to the boundary value');
  assert.equal(run(), first, 'same seed → identical report');
});

test('shrinking a tuple finds the smallest failing pair', () => {
  let msg = '';
  try { property('a + b < 10', gen.tuple(gen.int(0, 100), gen.int(0, 100)), ([a, b]) => a + b < 10, { seed: 5 }); } catch (e) { msg = (e as Error).message; }
  const m = /minimal: {2}(\[.*\])/.exec(msg);
  assert.ok(m !== null, msg);
  const [a, b] = JSON.parse(m[1]!) as [number, number];
  assert.equal(a + b, 10, `minimal pair sums to exactly 10, got ${m[1]}`);
});

test('runs are bounded (at most 5000) and shrinking is bounded', () => {
  let calls = 0;
  const r = property('always true', gen.int(0, 1), () => { calls++; return true; }, { runs: 1_000_000 });
  assert.equal(r.runs, 5_000); assert.equal(calls, 5_000);
  let shrinkCalls = 0;
  try { property('always false', gen.int(-1_000_000, 1_000_000), () => { shrinkCalls++; return false; }, { seed: 3, maxShrinks: 25 }); } catch { /* expected */ }
  assert.ok(shrinkCalls <= 1 + 25 + 3, `shrink attempts bounded, got ${shrinkCalls}`);
});

test('async runner is seeded and bounded', async () => {
  let n = 0;
  await propertyAsync('ok', gen.int(0, 3), async () => { n++; return true; }, { runs: 10_000 });
  assert.equal(n, 1_000);
  await assert.rejects(propertyAsync('fails', gen.int(5, 5), async (x) => x < 5, { seed: 9 }), /seed=9 case=0 input=5/);
});

test('rational oracle: canonical form and exactness', () => {
  assert.equal(fstr(frac(6, -4)), '-3/2');
  assert.equal(fstr(fadd(frac(1, 3), frac(1, 6))), '1/2');
  assert.equal(fstr(fmul(frac(10n ** 20n, 3), frac(3, 10n ** 20n))), '1');
  assert.throws(() => frac(1, 0));
});
