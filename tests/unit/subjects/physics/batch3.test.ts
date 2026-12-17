// Agent 3 Batch 3: inverse projectiles, an applied force on an incline, and internal resistance.
// Every expected value is computed here from first principles (g = 9.81 m/s²) with the
// formulas written out in the test, never taken from the engine. Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePhysics } from '../../../../src/subjects/physics/engine.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const solve = (q: string) => analyzePhysics([q], new Budget());
const g = 9.81; const rad = (d: number) => (d * Math.PI) / 180; const deg = (r: number) => (r * 180) / Math.PI;
const nums = (t: string | undefined) => [...(t ?? '').matchAll(/(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
const close = (a: number, b: number, rel = 0.05) => Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-9);
const unrounded = (t: string | undefined, key: string) => Number(new RegExp(`${key} = (-?[\\d.e+-]+)`).exec(t ?? '')?.[1]);

describe('inverse projectile: launch speed from angle and range', () => {
  test('level ground, 30°, 40 m: u = √(R·g / sin 2θ) = √(40·9.81/sin 60°) ≈ 21.29 m/s', () => {
    const r = solve('A ball is thrown at 30 degrees and lands 40 m away on level ground. What was its launch speed?');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(close(unrounded(r.answer!.approximate, 'u'), Math.sqrt((40 * g) / Math.sin(rad(60))), 1e-6));
    assert.equal(r.verification!.passed, true);
  });
  test('from a 20 m cliff at 45°, landing 50 m from the base: u² = gR²/(2cos²θ(h + R tan θ)) = 9.81·2500/70', () => {
    const r = solve('A ball is kicked at 45 degrees from a cliff 20 m high and lands 50 m from the base. What was its launch speed?');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(close(unrounded(r.answer!.approximate, 'u'), Math.sqrt((9.81 * 2500) / 70), 1e-6));
  });
  test('a missing angle is not assumed', () => {
    assert.notEqual(solve('A ball is thrown and lands 40 m away on level ground. What was its launch speed?').status, 'solved');
  });
});

describe('inverse projectile: every launch angle from speed and range', () => {
  test('20 m/s, 30 m level: sin 2θ = 30·9.81/400 gives two complementary angles (≈ 23.7° and ≈ 66.3°)', () => {
    const r = solve('A ball is launched at 20 m/s and lands 30 m away on level ground. At what angle was it launched?');
    const t1 = deg(Math.asin((30 * g) / 400)) / 2;
    const a = nums(r.answer!.approximate);
    assert.ok(a.some((x) => close(x, t1, 1e-6)) && a.some((x) => close(x, 90 - t1, 1e-6)), r.answer!.approximate);
    assert.match(r.answer!.text, /two launch angles/);
  });
  test('out of reach: 10 m/s cannot reach 30 m (max range u²/g = 10.2 m), so no angle is given', () => {
    const r = solve('A ball is launched at 10 m/s and lands 30 m away on level ground. At what angle was it launched?');
    assert.match(r.answer!.text, /No launch angle works/);
    assert.match(r.answer!.text, /10 m/);
  });
  test('from a 20 m cliff at 15 m/s to 30 m: one angle slightly below the horizontal, one ≈ 57°', () => {
    // k = gR²/(2u²) = 19.62; k T² − 30 T + (k − 20) = 0
    const k = (g * 900) / (2 * 225); const d = Math.sqrt(900 - 4 * k * (k - 20));
    const want = [(30 - d) / (2 * k), (30 + d) / (2 * k)].map((t) => deg(Math.atan(t)));
    const r = solve('A stone is thrown at 15 m/s from a cliff 20 m high and lands 30 m from the base. At what angle was it thrown?');
    assert.match(r.answer!.text, /below the horizontal/);
    const a = nums(r.answer!.approximate);
    assert.ok(want.every((w) => a.some((x) => close(x, w, 1e-6))), `${a} vs ${want}`);
  });
  test('giving only one of two angles is flagged as incomplete; a wrong angle is flagged as wrong', () => {
    const one = solve('A ball is launched at 20 m/s and lands 30 m away. At what angle was it launched? My answer: 23.7 degrees');
    assert.equal(one.work!.status, 'incorrect'); assert.match(one.work!.findings[0]!.issue, /incomplete/);
    const both = solve('A ball is launched at 20 m/s and lands 30 m away. At what angle was it launched? My answer: 23.7 degrees or 66.3 degrees');
    assert.equal(both.work!.status, 'correct');
    const wrong = solve('A ball is launched at 20 m/s and lands 30 m away. At what angle was it launched? My answer: 45 degrees');
    assert.equal(wrong.work!.status, 'incorrect');
  });
});

describe('incline with an applied force parallel to the slope', () => {
  test('5 kg, 30°, 40 N up, μk = 0.2: a = (40 − mg sin θ − μ mg cos θ)/m ≈ 1.40 m/s² up the slope', () => {
    const m = 5; const W = m * g; const want = (40 - W * Math.sin(rad(30)) - 0.2 * W * Math.cos(rad(30))) / m;
    const r = solve('A 5 kg block is pulled up a 30 degree incline by a 40 N force parallel to the slope. The coefficient of kinetic friction is 0.2. Find the acceleration.');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(close(unrounded(r.answer!.approximate, 'a'), want, 1e-6));
    assert.match(r.answer!.text, /up the slope/); assert.equal(r.verification!.passed, true);
  });
  test('stays at rest when |F − mg sin θ| ≤ μ mg cos θ: 20 N up, 5 kg, 30°, μ = 0.3', () => {
    // |20 − 24.525| = 4.525 N ≤ 0.3 × 42.48 = 12.74 N
    const r = solve('A 5 kg block on a 30 degree incline is pushed up the slope by a 20 N force. The coefficient of friction is 0.3. Find the acceleration.');
    assert.match(r.answer!.text, /stays at rest/);
  });
  test('smooth slope, push down: a = (F + mg sin θ)/m = (5 + 2·9.81·sin 20°)/2', () => {
    const r = solve('A 2 kg box on a smooth 20 degree ramp is pushed down the slope with a 5 N force. Find the acceleration.');
    assert.ok(close(unrounded(r.answer!.approximate, 'a'), (5 + 2 * g * Math.sin(rad(20))) / 2, 1e-6));
    assert.match(r.answer!.text, /down the slope/);
  });
  test('no direction, horizontal forces, and pulleys are refused, not guessed', () => {
    for (const q of ['A 5 kg block on a 30 degree incline has a 40 N force on it. mu = 0.2. Find the acceleration.',
      'A 5 kg block is pushed with a horizontal 40 N force on a 30 degree incline, mu = 0.2. Find the acceleration.',
      'A 5 kg block on a 30 degree incline is connected over a pulley to a hanging mass and pulled up the slope by a 40 N force. mu = 0.2. Find the acceleration.']) {
      assert.notEqual(solve(q).status, 'solved', q);
    }
  });
  test('leaving friction out is diagnosed: (40 − 24.525)/5 ≈ 3.1 m/s²', () => {
    const r = solve('A 5 kg block is pulled up a 30 degree incline by a 40 N force parallel to the slope. The coefficient of kinetic friction is 0.2. Find the acceleration. My answer: 3.1 m/s^2');
    assert.equal(r.work!.status, 'incorrect'); assert.match(r.work!.findings[0]!.issue, /Friction was left out/);
  });
});

describe('internal resistance', () => {
  test('ε = 12 V, r = 0.5 Ω, R = 5.5 Ω: I = 12/6 = 2 A', () => {
    const r = solve('A battery of emf 12 V and internal resistance 0.5 ohm is connected to a 5.5 ohm resistor. Find the current.');
    assert.equal(r.status, 'solved', r.reason); assert.ok(close(unrounded(r.answer!.approximate, 'I'), 2, 1e-9)); assert.equal(r.verification!.passed, true);
  });
  test('ε = 6.0 V, r = 1.0 Ω, R = 2.0 Ω: V = 2.0 × 2.0 = 4.0 V and P = 2² × 2 = 8.0 W', () => {
    const r = solve('A cell of emf 6.0 V and internal resistance 1.0 ohm is connected to a 2.0 ohm resistor. Find the terminal potential difference and the power delivered to the resistor.');
    assert.match(r.answer!.text, /V = 4\.0 V/); assert.match(r.answer!.text, /8\.0 W/);
  });
  test('r from the terminal p.d.: I = 8.0/4.0 = 2.0 A, r = (9.0 − 8.0)/2.0 = 0.50 Ω', () => {
    const r = solve('A cell of emf 9.0 V is connected to a 4.0 ohm resistor. The terminal p.d. is 8.0 V. Find the internal resistance.');
    assert.match(r.answer!.text, /r = 0\.50 Ω/);
  });
  test('impossible circuit (terminal p.d. above the emf) is refused', () => {
    const r = solve('A cell of emf 9.0 V is connected to a 4.0 ohm resistor. The terminal p.d. is 10 V. Find the internal resistance.');
    assert.equal(r.status, 'unsupported'); assert.match(r.reason!, /impossible/);
  });
  test('ignoring r (12/5.5 ≈ 2.2 A) is diagnosed', () => {
    const r = solve('A battery of emf 12 V and internal resistance 0.5 ohm is connected to a 5.5 ohm resistor. Find the current. My answer: 2.2 A');
    assert.equal(r.work!.status, 'incorrect'); assert.match(r.work!.findings[0]!.issue, /internal resistance was left out/);
  });
  test('over-determined data is not silently accepted', () => {
    assert.notEqual(solve('A cell of emf 9.0 V and internal resistance 0.5 ohm is connected to a 4.0 ohm resistor. The terminal p.d. is 8.0 V. Find the current.').status, 'solved');
  });
});
