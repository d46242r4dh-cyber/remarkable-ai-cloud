// Agent 3 P2: the student's answer written on the line(s) under a physics question is their answer,
// not more data. Before, the dedicated modules (circuits, inclines, projectiles, collisions,
// oscillations, impulse) read it as data: "R = 2.0 ohm" under "3.0 Ω and 6.0 Ω in parallel" became
// a third resistor and "R_eq = 1.0 Ω" was labelled verified; "a = 4.9 m/s²" under a 30° incline was
// used as g ("a = 2.4 m/s²", verified); "h = 5.1 m" became a launch height ("H = 10 m", verified).
// The lines are read as the answer only when the question above them is complete without them and
// the value is of the quantity asked. Expected values worked by hand (g = 9.81 m/s²). Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePhysics } from '../../../../src/subjects/physics/engine.ts';
import { createPhysicsSolver } from '../../../../src/subjects/physics/solver.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';

const analyze = (lines: string[]) => analyzePhysics(lines, new Budget());
const verdict = (lines: string[]) => { const r = analyze(lines); return `${r.status}/${r.work?.status ?? '-'}: ${r.answer?.text ?? r.reason}`; };

// 1/R = 1/3.0 + 1/6.0 → R = 2.0 Ω.
const PARALLEL = 'A 3.0 ohm and a 6.0 ohm resistor are connected in parallel. Find the equivalent resistance.';
// a = g sin 30° = 4.905 ≈ 4.9 m/s².
const INCLINE = 'A 10 kg box slides down a frictionless incline of 30 degrees. Find the acceleration.';
// v_y = 10 m/s → H = 10²/(2 × 9.81) = 5.10 m; R = 20² sin 60°/9.81 = 35.3 m.
const HEIGHT = 'A ball is launched at 20 m/s at 30 degrees above the horizontal from level ground. Find the maximum height.';
const RANGE = 'A ball is launched at 20 m/s at 30 degrees above the horizontal from level ground. Find the range.';
// t = √(2 × 20/9.81) = 2.02 s → d = 12 × 2.02 = 24.2 m.
const CLIFF = 'A ball is thrown horizontally at 12 m/s from a 20 m high cliff. How far from the base does it land?';
// v = (2.0 × 3.0)/(2.0 + 1.0) = 2.0 m/s.
const CARTS = 'A 2.0 kg cart moving at 3.0 m/s collides with a 1.0 kg cart at rest and they stick together. Find the final velocity.';
// T = 2π√(1.0/9.81) = 2.006 s.
const PENDULUM = 'A simple pendulum is 1.0 m long. Find its period.';
// J = 0.50 × (−3.0 − 4.0) = −3.5 kg·m/s.
const WALL = 'A 0.50 kg ball moving at 4.0 m/s hits a wall and rebounds at 3.0 m/s. Find the impulse.';

describe('the value under the question is the student\'s answer, never more data', () => {
  test('a right answer is confirmed, and the answer is the one for the question asked', () => {
    for (const [q, line, answer] of [
      [PARALLEL, 'R = 2.0 ohm', /R_eq = 2\.0 Ω/], [INCLINE, 'a = 4.9 m/s^2', /a = 4\.9 m\/s²/], [HEIGHT, 'h = 5.1 m', /H = 5\.1 m/],
      [RANGE, 'R = 35 m', /= 35 m/], [CLIFF, 'd = 24 m', /= 24 m/], [CARTS, 'v = 2.0 m/s', /v = 2\.0 m\/s/], [PENDULUM, 'T = 2.0 s', /T = 2\.0 s/],
    ] as const) {
      const r = analyze([q, line]);
      assert.equal(r.status, 'checked', `${line}: ${verdict([q, line])}`);
      assert.equal(r.work?.status, 'correct', `${line}: ${JSON.stringify(r.work?.findings.map((f) => f.issue))}`);
      assert.match(r.answer?.text ?? '', answer, line);
    }
  });
  test('a wrong answer is reported, and the correct value is still the one for the question', () => {
    for (const [q, line, answer] of [
      [PARALLEL, 'R = 9.0 ohm', /R_eq = 2\.0 Ω/], [INCLINE, 'a = 9.8 m/s^2', /a = 4\.9 m\/s²/], [HEIGHT, 'h = 10 m', /H = 5\.1 m/],
      [RANGE, 'R = 40 m', /= 35 m/], [CLIFF, 'd = 30 m', /= 24 m/], [CARTS, 'v = 3.0 m/s', /v = 2\.0 m\/s/], [PENDULUM, 'T = 6.3 s', /T = 2\.0 s/],
    ] as const) {
      const r = analyze([q, line]);
      assert.equal(r.status, 'checked', `${line}: ${verdict([q, line])}`);
      assert.equal(r.work?.status, 'incorrect', line);
      assert.match(r.answer?.text ?? '', answer, line);
    }
  });
  test('a bare value with its unit is read the same way', () => {
    assert.equal(analyze([PARALLEL, '2.0 ohm']).work?.status, 'correct');
    assert.equal(analyze([CARTS, '3.0 m/s']).work?.status, 'incorrect');
  });
  test('the impulse is not recomputed with the student\'s value as data', () => {
    const r = analyze([WALL, 'J = 3.5 N s']);
    assert.equal(r.status, 'checked', verdict([WALL, 'J = 3.5 N s']));
    assert.match(r.answer?.text ?? '', /-3\.5 kg·m\/s/);
  });
  test('lines of working above the answer are named as not checked, and only the final value is judged', () => {
    const r = analyze([PARALLEL, '1/R = 1/3.0 + 1/6.0', 'R = 2.0 ohm']);
    assert.equal(r.work?.status, 'correct', verdict([PARALLEL, '1/R = 1/3.0 + 1/6.0', 'R = 2.0 ohm']));
    assert.match(r.answer?.text ?? '', /R_eq = 2\.0 Ω/);
    assert.ok(r.notices.some((n) => /working/i.test(n) && /not checked/.test(n)), JSON.stringify(r.notices));
  });
  test('through the solver in check-my-work, as a student would send it', async () => {
    const s = createPhysicsSolver();
    const out = await s.solve(request([INCLINE, 'a = 4.9 m/s^2'], { subject: 'physics', mode: 'check-my-work', hintsFirst: false }), signal());
    const text = out.sections.map((x) => x.text).join('\n');
    assert.doesNotMatch(text, /g = 4\.9 m\/s² \(as given\)|2\.4 m\/s²/);
    assert.ok(out.sections.some((x) => x.heading === 'Check of your work'), out.sections.map((x) => x.heading).join(' | '));
  });
});

describe('values that are not the answer are left as they were', () => {
  test('data written after the question stays data when the question needs it', () => {
    assert.equal(verdict(['Two carts collide and stick together. Find their final velocity.', 'm1 = 2.0 kg, u1 = 3.0 m/s', 'm2 = 1.0 kg, at rest']),
      'ambiguous/-: Two objects with their masses are needed before the collision is described.');
  });
  test('an initial value or a value of another quantity is never taken as the answer', () => {
    assert.equal(verdict([CARTS, 'u = 0 m/s']), 'solved/-: v = 2.0 m/s');
    assert.notEqual(analyze([INCLINE, 'm = 10 kg']).status, 'checked');
  });
  test('the formula engine\'s own reading of an answer is unchanged', () => {
    assert.equal(verdict(['A car accelerates from rest at 2.0 m/s^2 for 5.0 s. Find its final velocity.', 'v = 12 m/s']), 'checked/incorrect: v = 10 m/s');
    assert.equal(verdict(['A car accelerates from rest at 2.0 m/s^2 for 5.0 s. Find its final velocity.', 'v = u + at', 'v = 0 + 2.0 x 5.0', 'v = 10 m/s']), 'checked/correct: v = 10 m/s');
  });
});

describe('an answer for the launch speed is written as an initial value', () => {
  // u² = gR/sin 2θ = 9.81 × 40/sin 60° → u = 21.3 m/s.
  const LAUNCH = 'A ball is thrown at 30 degrees and lands 40 m away on level ground. What was its launch speed?';
  test('"u = …" is the answer when the launch speed is what is asked', () => {
    assert.equal(analyze([LAUNCH, 'u = 21 m/s']).work?.status, 'correct', verdict([LAUNCH, 'u = 21 m/s']));
    assert.equal(analyze([LAUNCH, 'u = 30 m/s']).work?.status, 'incorrect', verdict([LAUNCH, 'u = 30 m/s']));
  });
});

// a = (1.0 × 9.81)/(2.0 + 1.0) = 3.27 ≈ 3.3 m/s²; T = 2.0 × 3.27 = 6.5 N.
const PULLEY = 'A 2.0 kg block on a frictionless table is connected over a pulley to a hanging 1.0 kg mass. Find the acceleration and the tension.';

describe('an answer under the question written without a unit', () => {
  test('a right value with no unit is marked for its missing unit only', () => {
    const r = analyze([PULLEY, 'a = 3.3']);
    assert.equal(r.status, 'checked');
    assert.equal(r.work?.status, 'incorrect');
    assert.deepEqual(r.work?.findings.map((f) => f.kind), ['unit']);
    assert.match(r.work?.findings[0]?.issue ?? '', /no unit/);
    assert.match(r.answer?.text ?? '', /a = 3\.3 m\/s²/);
  });
  test('a wrong value with no unit is marked for its value and its unit', () => {
    const r = analyze([PULLEY, 'a = 4.5']);
    assert.equal(r.work?.status, 'incorrect');
    assert.deepEqual(r.work?.findings.map((f) => f.kind).sort(), ['final-answer', 'unit']);
    assert.equal(analyze([CARTS, 'v = 1.5']).work?.status, 'incorrect');
  });
  test('a letter the answer does not name is not guessed at', () => {
    const r = analyze([PULLEY, 'x = 4.5']);
    assert.notEqual(r.work?.status, 'correct');
    assert.notEqual(r.status, 'checked');
  });
});
