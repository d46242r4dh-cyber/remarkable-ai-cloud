// Agent 3: Batch 2 physics topics (friction, circular motion, gravitation, electrostatics,
// torque, optics, thermal, springs, efficiency) on synthetic questions.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePhysics } from '../../../../src/subjects/physics/engine.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const solve = (q: string) => analyzePhysics([q], new Budget());
const ans = (q: string) => { const r = solve(q); assert.equal(r.status, 'solved', `${q}\n${r.reason ?? ''}`); return r.answer!.text; };
const notes = (q: string) => solve(q).notices.join('\n');

describe('physics batch 2: formulas from realistic questions', () => {
  test('friction with an applied force (μ in words keeps its significant figures)', () => {
    assert.equal(ans('A 5.0 kg box is pushed with a force of 30 N across a floor. The coefficient of friction is 0.20. Find the acceleration.'), 'a = 4.0 m/s²');
    assert.match(notes('A 5.0 kg box is pushed with a force of 30 N across a floor. The coefficient of friction is 0.20. Find the acceleration.'), /normal force balances the weight/);
  });
  test('friction force from μ and mass; trailing punctuation after an assignment', () => {
    assert.equal(ans('A 2.0 kg block slides on a horizontal table. μ = 0.30. Find the friction force.'), 'F_f = 5.9 N');
    assert.match(ans('A 3.0 kg block is pulled with 20 N on a rough floor (μ = 0.25). Find the net force.'), /^F = 13 N/);
  });
  test('circular motion', () => {
    assert.equal(ans('A 1200 kg car goes round a bend of radius 50 m at 15 m/s. Find the centripetal force.'), 'F_c = 5.4 × 10^3 N');
    assert.equal(ans('A ball moves in a circle of radius 0.80 m with a period of 2.0 s. Find its speed.'), 'v = 2.5 m/s');
    assert.equal(ans('A 0.50 kg ball on a string moves in a circle of radius 1.2 m at 4.0 m/s. Find the tension in the string.'), 'F_c = 6.7 N');
  });
  test('gravitation with astronomical magnitudes', () => {
    assert.match(ans('Find the gravitational force between two masses of 50 kg and 80 kg separated by 2.0 m.'), /6\.7 × 10\^-8 N/);
    assert.equal(ans('A planet has mass 6.0 × 10^24 kg and radius 6.4 × 10^6 m. Find the gravitational field strength at its surface.'), 'g = 9.8 m/s²');
    assert.equal(ans('A satellite orbits a planet of mass 6.0 × 10^24 kg at a radius of 7.0 × 10^6 m. Find its orbital speed.'), 'v = 7.6 × 10^3 m/s');
    assert.match(notes('Find the gravitational force between two masses of 50 kg and 80 kg separated by 2.0 m.'), /G = 6\.674e-11/);
  });
  test('electrostatics ("apart" after the value)', () => {
    assert.equal(ans('Two point charges of 3.0 µC and 5.0 µC are 0.20 m apart. Find the electrostatic force between them.'), 'F = 3.4 N');
    assert.equal(ans('A charge of 2.0 µC experiences a force of 0.010 N. Find the electric field strength.'), 'E = 5.0 × 10^3 N/C');
  });
  test('torque, optics, thermal, springs, efficiency, rpm', () => {
    assert.equal(ans('A force of 40 N is applied at the end of a 0.25 m spanner, perpendicular to it. Find the torque.'), 'τ = 10 N·m');
    assert.equal(ans('Light passes from air into glass with refractive index 1.50 at an angle of incidence of 30°. Find the angle of refraction.'), 'θ₂ = 19°');
    assert.match(notes('Light passes from air into glass with refractive index 1.50 at an angle of incidence of 30°. Find the angle of refraction.'), /air is taken as 1\.00/);
    assert.equal(ans('Find the critical angle for glass with n1 = 1.50 and n2 = 1.00.'), 'θ_c = 41.8°');
    assert.equal(ans('An object is 30 cm from a converging lens of focal length 10 cm. Find the image distance.'), 'd_i = 0.15 m');
    assert.equal(ans('How much heat is needed to warm 2.0 kg of water from 20 °C to 80 °C? c = 4200 J/(kg·K)'), 'Q = 5.0 × 10^5 J');
    assert.equal(ans('Find the energy needed to melt 0.50 kg of ice. L = 3.34 × 10^5 J/kg'), 'Q = 1.7 × 10^5 J');
    assert.equal(ans('A spring with spring constant 200 N/m is stretched by 0.10 m. Find the elastic potential energy.'), 'E_e = 1.0 J');
    // Batch 4 (F) policy change: 500 J and 350 J state no precision (trailing zeros ambiguous), so they are
    // no longer counted as 3 s.f.; the answer uses a labelled 2 s.f. working precision (was 'η = 0.700').
    assert.equal(ans('A motor uses 500 J of input energy and gives 350 J of useful energy. Find the efficiency.'), 'η = 0.70');
    // Batch 4 (F): "120" has 2 or 3 s.f. (trailing zero ambiguous); the certain 2 are used and labelled (was 12.6).
    assert.equal(ans('A wheel spins at 120 rpm. Find its angular velocity.'), 'ω = 13 rad/s');
    assert.equal(ans('A wheel spins at 120. rpm. Find its angular velocity.'), 'ω = 12.6 rad/s');
  });
});

describe('physics batch 2: never invents data', () => {
  test('a single temperature is not a temperature change', () => {
    const r = solve('How much heat is needed to warm 2.0 kg of water at 20 °C? c = 4200 J/(kg·K)');
    assert.equal(r.status, 'ambiguous');
    assert.match(r.reason!, /not a temperature change/);
  });
  test('missing information is listed, not guessed', () => {
    const r = solve('Find the electrostatic force between two charges of 3.0 µC and 5.0 µC.');
    assert.equal(r.status, 'ambiguous');
    assert.match(r.reason!, /missing/);
  });
});

describe('physics batch 2: inconsistent data and significant figures', () => {
  test('given values that contradict a formula are reported, not used', () => {
    const r = solve('A 5.0 kg cart accelerates at 2.0 m/s^2 under a net force of 15 N. Find the momentum after 3.0 s from rest.');
    assert.equal(r.status, 'ambiguous');
    assert.equal(r.task, 'inconsistent-data');
    assert.match(r.reason!, /do not satisfy Newton's second law/);
    assert.equal(r.work!.findings[0]!.kind, 'inconsistent-data');
  });
  test('values that agree within rounding are accepted', () => {
    assert.equal(ans('A 5.0 kg cart accelerates at 2.0 m/s^2 under a net force of 10.1 N. Find the time to reach 6.0 m/s from rest.'), 't = 3.0 s');
  });
  test('an over-precise but correct answer gets a significant-figures finding', () => {
    const r = solve('A 5.0 kg cart accelerates at 2.0 m/s^2. Find the net force. My answer: 10.000 N');
    assert.deepEqual(r.work!.findings.map((f) => f.kind), ['significant-figures']);
    assert.equal(solve('A 5.0 kg cart accelerates at 2.0 m/s^2. Find the net force. My answer: 10 N').work!.status, 'correct');
  });
});
