// Agent 3 Batch 4 (E): connected objects (Atwood machine, table pulley), angled forces on a
// level surface, one-dimensional collisions and simple harmonic oscillators. Every expected
// value is derived by hand from Newton's laws or conservation laws (g = 9.81 m/s²); the
// derivation is written next to each test. Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePhysics } from '../../../../src/subjects/physics/engine.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const solve = (q: string) => analyzePhysics([q], new Budget());
function nums(text: string | undefined): number[] {
  return [...(text ?? '').matchAll(/=\s*(-?[\d.]+)(?:\s*×\s*10\^(-?\d+))?/g)].map((m) => Number(m[1]) * 10 ** Number(m[2] ?? 0));
}
const has = (text: string | undefined, v: number, rel = 0.02) => nums(text).some((x) => Math.abs(x - v) <= rel * Math.max(Math.abs(v), 0.1));

describe('Atwood machine (two hanging masses over a light frictionless pulley)', () => {
  test('3.0 kg and 5.0 kg: a = (5−3)/8·g = 2.5 m/s², T = 2·3·5/8·g = 37 N', () => {
    const r = solve('An Atwood machine has masses of 3.0 kg and 5.0 kg. Find the acceleration and the tension.');
    assert.equal(r.status, 'solved', r.reason);
    assert.equal(r.task, 'connected-objects');
    assert.ok(has(r.answer?.text, 2.5), r.answer?.text);
    assert.ok(has(r.answer?.text, 37), r.answer?.text);
    assert.match(r.answer?.text ?? '', /5\.0 kg[^;]*down/);
    assert.equal(r.verification?.passed, true);
    assert.match(r.verification?.method ?? '', /each object separately/);
    assert.ok(r.notices.some((n) => /light|massless/i.test(n) && /frictionless/i.test(n)), r.notices.join(' | '));
  });
  test('equal masses: a = 0 (no motion from rest)', () => {
    const r = solve('Two 2.0 kg masses hang over a pulley on either side. Find the acceleration.');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(has(r.answer?.text, 0), r.answer?.text);
  });
  test('a massive pulley (moment of inertia) is refused, not ignored', () => {
    const r = solve('An Atwood machine has masses of 3.0 kg and 5.0 kg over a pulley of mass 2.0 kg. Find the acceleration.');
    assert.equal(r.status, 'unsupported');
  });
  test('three hanging masses are refused', () => {
    const r = solve('An Atwood machine has masses of 3.0 kg, 4.0 kg and 5.0 kg. Find the acceleration.');
    assert.equal(r.status, 'unsupported');
  });
  test('check my work: using g instead of the net-force/total-mass ratio is diagnosed', () => {
    const r = solve('An Atwood machine has masses of 3.0 kg and 5.0 kg. Find the acceleration. My answer: 9.81 m/s^2');
    assert.equal(r.work?.status, 'incorrect');
    const ok = solve('An Atwood machine has masses of 3.0 kg and 5.0 kg. Find the acceleration. My answer: 2.5 m/s^2');
    assert.equal(ok.work?.status, 'correct');
  });
});

describe('Block on a table connected over a pulley to a hanging mass', () => {
  test('frictionless: a = m_h·g/(m_t + m_h) = 9.81/3 = 3.3 m/s², T = m_t·a = 6.5 N', () => {
    const r = solve('A 2.0 kg block on a frictionless table is connected over a pulley to a hanging 1.0 kg mass. Find the acceleration and the tension.');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(has(r.answer?.text, 3.3), r.answer?.text);
    assert.ok(has(r.answer?.text, 6.5), r.answer?.text);
  });
  test('μ_k = 0.20: a = (9.81 − 0.20·2.0·9.81)/3.0 = 2.0 m/s², T = 1.0·(9.81 − 1.962) = 7.8 N', () => {
    const r = solve('A 2.0 kg block on a table is connected by a string over a pulley to a hanging 1.0 kg mass. The coefficient of kinetic friction is 0.20. Find the acceleration and the tension.');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(has(r.answer?.text, 2.0), r.answer?.text);
    assert.ok(has(r.answer?.text, 7.8), r.answer?.text);
  });
  test('μ_s = 0.60: max static friction 11.8 N > hanging weight 9.81 N, so it stays at rest (T = 9.8 N)', () => {
    const r = solve('A 2.0 kg block on a table is connected over a pulley to a hanging 1.0 kg mass. The coefficient of static friction is 0.60. Find the acceleration.');
    assert.equal(r.status, 'solved', r.reason);
    assert.match(r.answer?.text ?? '', /rest/);
    assert.ok(has(r.answer?.text, 0), r.answer?.text);
  });
  test('friction not stated: refused rather than assumed', () => {
    const r = solve('A 2.0 kg block on a table is connected over a pulley to a hanging 1.0 kg mass. Find the acceleration.');
    assert.equal(r.status, 'ambiguous');
  });
  test('which mass hangs is unclear: refused', () => {
    const r = solve('A 2.0 kg block and a 1.0 kg block are connected over a pulley on a frictionless table. Find the acceleration.');
    assert.equal(r.status, 'ambiguous');
  });
});

describe('Force at an angle on a level surface', () => {
  test('frictionless, 20 N at 30° above horizontal on 3.0 kg: a = 20·cos30°/3.0 = 5.8 m/s²', () => {
    const r = solve('A 3.0 kg box is pulled with a force of 20 N at 30 degrees above the horizontal on a frictionless floor. Find the acceleration.');
    assert.equal(r.status, 'solved', r.reason);
    assert.equal(r.task, 'angled-force');
    assert.ok(has(r.answer?.text, 5.8), r.answer?.text);
  });
  test('pull above with μ = 0.20: N = 29.43 − 10 = 19.43 N, a = (17.32 − 3.886)/3.0 = 4.5 m/s²', () => {
    const r = solve('A 3.0 kg box is pulled with a force of 20 N at 30° above the horizontal along a floor. The coefficient of kinetic friction is 0.20. Find the acceleration.');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(has(r.answer?.text, 4.5), r.answer?.text);
    assert.ok(has(r.answer?.text, 19), r.answer?.text); // normal force reported
  });
  test('push below with μ = 0.20: N = 29.43 + 10 = 39.43 N, a = (17.32 − 7.886)/3.0 = 3.1 m/s²', () => {
    const r = solve('A 3.0 kg box is pushed with a force of 20 N at 30° below the horizontal along a floor. The coefficient of kinetic friction is 0.20. Find the acceleration.');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(has(r.answer?.text, 3.1), r.answer?.text);
  });
  test('a pull whose vertical component exceeds the weight lifts the box: refused as outside the model', () => {
    const r = solve('A 1.0 kg box is pulled with a force of 50 N at 60° above the horizontal on a frictionless floor. Find the acceleration.');
    assert.equal(r.status, 'unsupported');
    assert.match(r.reason ?? '', /lift|leaves the (floor|surface)/i);
  });
  test('above or below not stated: refused', () => {
    const r = solve('A 3.0 kg box is pulled with a force of 20 N at 30° on a frictionless floor. Find the acceleration.');
    assert.equal(r.status, 'ambiguous');
  });
  test('static friction holds the box: μ_s = 0.80 and 10 N at 30° above (horizontal 8.66 N < 0.80·(29.43−5) = 19.5 N)', () => {
    const r = solve('A 3.0 kg box rests on a floor with a coefficient of static friction of 0.80. It is pulled with a force of 10 N at 30° above the horizontal. Find the acceleration.');
    assert.equal(r.status, 'solved', r.reason);
    assert.match(r.answer?.text ?? '', /rest/);
  });
});

describe('One-dimensional collisions', () => {
  test('elastic: 2.0 kg at 3.0 m/s hits 1.0 kg at rest → v₁ = 1.0 m/s, v₂ = 4.0 m/s', () => {
    const r = solve('A 2.0 kg ball moving at 3.0 m/s collides elastically with a stationary 1.0 kg ball. Find the velocities after the collision.');
    assert.equal(r.status, 'solved', r.reason);
    assert.equal(r.task, 'collision');
    assert.ok(has(r.answer?.text, 1.0), r.answer?.text);
    assert.ok(has(r.answer?.text, 4.0), r.answer?.text);
    assert.match(r.verification?.method ?? '', /momentum/i);
    assert.match(r.verification?.method ?? '', /kinetic energy/i);
    assert.equal(r.verification?.passed, true);
  });
  test('stick together: 2.0 kg at 3.0 m/s + 1.0 kg at rest → v = 2.0 m/s, 3.0 J of kinetic energy lost', () => {
    const r = solve('A 2.0 kg trolley moving at 3.0 m/s collides with a stationary 1.0 kg trolley and they stick together. Find their common velocity and the kinetic energy lost.');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(has(r.answer?.text, 2.0), r.answer?.text);
    assert.ok(has(r.answer?.text, 3.0), r.answer?.text);
  });
  test('head-on, towards each other: 2.0 kg at 3.0 m/s, 1.0 kg at 3.0 m/s, stick → (6 − 3)/3 = 1.0 m/s in the 2.0 kg direction', () => {
    const r = solve('A 2.0 kg cart moving at 3.0 m/s and a 1.0 kg cart moving at 3.0 m/s move towards each other, collide and stick together. Find the velocity after the collision.');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(has(r.answer?.text, 1.0), r.answer?.text);
    assert.match(r.answer?.text ?? '', /direction the 2\.0 kg/);
  });
  test('one final velocity given: 2.0 kg at 3.0 m/s hits 1.0 kg at rest, then moves at 1.5 m/s → v₂ = 3.0 m/s', () => {
    const r = solve('A 2.0 kg ball moving at 3.0 m/s hits a stationary 1.0 kg ball. After the collision the 2.0 kg ball moves at 1.5 m/s in the same direction. Find the velocity of the 1.0 kg ball.');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(has(r.answer?.text, 3.0), r.answer?.text);
  });
  test('a collision that would create kinetic energy is impossible and refused', () => {
    // 2.0 kg stops: v₂ = 6.0 m/s, KE after 18 J > 9 J before.
    const r = solve('A 2.0 kg ball moving at 3.0 m/s hits a stationary 1.0 kg ball. After the collision the 2.0 kg ball is at rest. Find the velocity of the 1.0 kg ball.');
    assert.equal(r.status, 'unsupported');
    assert.match(r.reason ?? '', /kinetic energy/i);
  });
  test('collision type not stated and no final velocity: refused', () => {
    const r = solve('A 2.0 kg ball moving at 3.0 m/s collides with a stationary 1.0 kg ball. Find the velocities after the collision.');
    assert.equal(r.status, 'ambiguous');
  });
  test('direction of the second moving object not stated: refused', () => {
    const r = solve('A 2.0 kg cart moving at 3.0 m/s collides with a 1.0 kg cart moving at 1.0 m/s and they stick together. Find the final velocity.');
    assert.equal(r.status, 'ambiguous');
  });
  test('check my work: adding speeds without momentum is diagnosed', () => {
    const r = solve('A 2.0 kg trolley moving at 3.0 m/s collides with a stationary 1.0 kg trolley and they stick together. Find their common velocity. My answer: 3.0 m/s');
    assert.equal(r.work?.status, 'incorrect');
  });
});

describe('Simple harmonic oscillators', () => {
  test('pendulum 1.0 m: T = 2π√(1.0/9.81) = 2.0 s (small-angle assumption stated)', () => {
    const r = solve('A simple pendulum is 1.0 m long. Find its period.');
    assert.equal(r.status, 'solved', r.reason);
    assert.equal(r.task, 'oscillation');
    assert.ok(has(r.answer?.text, 2.0), r.answer?.text);
    assert.ok(r.notices.some((n) => /small/i.test(n)), r.notices.join(' | '));
  });
  test('pendulum length from a period: T = 1.5 s → L = g·T²/(4π²) = 0.56 m', () => {
    const r = solve('A simple pendulum has a period of 1.5 s. Find its length.');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(has(r.answer?.text, 0.559), r.answer?.text);
  });
  test('mass on a spring: 0.50 kg, k = 200 N/m → T = 2π√(0.50/200) = 0.31 s, f = 3.2 Hz', () => {
    const r = solve('A 0.50 kg mass oscillates on a spring with spring constant 200 N/m. Find the period and the frequency.');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(has(r.answer?.text, 0.31), r.answer?.text);
    assert.ok(has(r.answer?.text, 3.2), r.answer?.text);
  });
  test('a pendulum swung through a large angle is refused (the small-angle formula would not apply)', () => {
    const r = solve('A simple pendulum 1.0 m long is released from 60° to the vertical. Find its period.');
    assert.equal(r.status, 'unsupported');
  });
});

describe('A3-B4-03: an angled pull on snow was answered ignoring the angle', () => {
  test('"40 N at 25° to the horizontal" with friction is not answered as if the force were horizontal (a = 7.0 was wrong)', () => {
    const r = solve('A 5.0 kg sled is pulled with a force of 40 N at 25° to the horizontal across snow with a coefficient of kinetic friction of 0.10. Find the acceleration.');
    assert.notEqual(r.status, 'solved', r.answer?.text);
    assert.equal(r.status, 'ambiguous');
  });
  test('with "above": F_x = 36.25 N, F_N = 49.05 − 16.90 = 32.15 N, a = (36.25 − 3.215)/5.0 = 6.6 m/s²', () => {
    const r = solve('A 5.0 kg sled is pulled with a force of 40 N at 25° above the horizontal across snow with a coefficient of kinetic friction of 0.10. Find the acceleration.');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(has(r.answer?.text, 6.6), r.answer?.text);
  });
  test('work done by an angled force is still the work formula, not this module', () => {
    const r = solve('A force of 20 N at 30° to the horizontal pulls a box 5.0 m along the floor. Find the work done.');
    assert.equal(r.status, 'solved');
    assert.ok(has(r.answer?.text, 87), r.answer?.text);
  });
});

describe('Independent examples (values derived by hand)', () => {
  test('sticks to: 2.0 kg at 4.0 m/s + 3.0 kg at rest → 8.0/5.0 = 1.6 m/s', () => {
    assert.ok(has(solve('A 2.0 kg trolley at 4.0 m/s collides and sticks to a stationary 3.0 kg trolley. What is their common velocity?').answer?.text, 1.6));
  });
  test('elastic, equal masses, left/right: velocities exchange (−2.0 and +4.0 m/s)', () => {
    const t = solve('A 1.0 kg ball moving at 4.0 m/s to the right collides elastically with a 1.0 kg ball moving at 2.0 m/s to the left. Find the velocities after the collision.').answer?.text;
    assert.ok(has(t, -2.0) && has(t, 4.0), t);
  });
  test('rebound given: 0.50 kg at 6.0 m/s bounces back at 2.0 m/s from 1.5 kg at rest → v₂ = 4.0/1.5 = 2.7 m/s, ΔE_k = 9.0 − 6.33 = 2.7 J', () => {
    const t = solve('A 0.50 kg ball at 6.0 m/s hits a stationary 1.5 kg ball. After the collision the 0.50 kg ball bounces back at 2.0 m/s. Find the velocity of the 1.5 kg ball and the kinetic energy lost.').answer?.text;
    assert.equal(nums(t).filter((x) => Math.abs(x - 2.7) < 0.05).length, 2, t);
  });
  test('Atwood on the Moon with g given: (3.0 − 2.0)·1.6/5.0 = 0.32 m/s²', () => {
    assert.ok(has(solve('An Atwood machine has masses of 2.0 kg and 3.0 kg on the Moon where g = 1.6 m/s^2. Find the acceleration.').answer?.text, 0.32));
  });
  test('spring constant from a frequency: k = 4π²·0.20·2.0² = 32 N/m', () => {
    assert.ok(has(solve('A 0.20 kg mass on a spring oscillates with a frequency of 2.0 Hz. Find the spring constant.').answer?.text, 32));
  });
  test('pendulum on the Moon without g is refused', () => {
    assert.equal(solve('A simple pendulum on the Moon is 2.0 m long. Find its period.').status, 'ambiguous');
  });
  test('a correctly rounded student answer (2.5 for 2.4525) is accepted', () => {
    assert.equal(solve('An Atwood machine has masses of 3.0 kg and 5.0 kg. Find the acceleration. My answer: 2.5 m/s^2').work?.status, 'correct');
    assert.equal(solve('An Atwood machine has masses of 3.0 kg and 5.0 kg. Find the acceleration. My answer: 2.45 m/s^2').work?.status, 'correct');
    assert.equal(solve('An Atwood machine has masses of 3.0 kg and 5.0 kg. Find the acceleration. My answer: 2.6 m/s^2').work?.status, 'incorrect');
  });
});
