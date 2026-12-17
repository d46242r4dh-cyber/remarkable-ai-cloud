// Agent 3: dedicated physics modules (projectiles, inclines, circuits, vectors) on synthetic
// questions: answers, verification, diagrams, refusal to invent data, and mistake diagnosis.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePhysics } from '../../../../src/subjects/physics/engine.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const solve = (q: string) => analyzePhysics([q], new Budget());
const ans = (q: string) => { const r = solve(q); assert.ok(r.status === 'solved' || r.status === 'checked', `${q}\n${r.status}: ${r.reason ?? ''}`); return r.answer!.text; };
const kinds = (q: string) => (solve(q).work?.findings ?? []).map((f) => f.kind);

describe('projectile motion', () => {
  test('level ground: range and maximum height, with the assumption stated', () => {
    const q = 'A ball is kicked at 20 m/s at 30° above the horizontal. Find its range and maximum height.';
    const r = solve(q);
    assert.equal(r.task, 'projectile');
    assert.equal(r.answer!.text, 'maximum height H = 5.1 m; horizontal distance R = 35 m');
    assert.match(r.notices.join('\n'), /assumed to be launched from and land on the same level/);
    assert.equal(r.verification!.passed, true);
    assert.equal(r.graphs[0]!.kind, 'trajectory');
    assert.equal(r.diagrams[0]!.kind, 'vector-diagram');
  });
  test('horizontal launch from a cliff, and mass is irrelevant', () => {
    assert.equal(ans('A stone is thrown horizontally at 15 m/s from a cliff 45 m high. How far from the base of the cliff does it land?'), 'horizontal distance R = 45 m');
    assert.match(solve('A 0.20 kg stone is thrown horizontally at 15 m/s from a cliff 45 m high. Find the time of flight.').notices.join('\n'), /does not depend on mass/);
    assert.equal(ans('A stone is thrown horizontally at 15 m/s from a cliff 45 m high. Find the impact speed.'), 'impact speed v = 33 m/s at 63° below the horizontal');
  });
  test('a horizontal launch without a height is refused, not assumed', () => {
    const r = solve('A ball is thrown horizontally at 10 m/s. How far does it travel?');
    assert.equal(r.status, 'ambiguous');
    assert.match(r.reason!, /needs a launch height/);
  });
  test('student mistakes: time to the top only; level-ground formula from a height; sin/cos swapped', () => {
    assert.deepEqual(kinds('A ball is launched at 25 m/s at an angle of 40° to the horizontal from a 2.0 m high platform. Find the time of flight. I got 1.64 s'), ['missing-step']);
    assert.deepEqual(kinds('A ball is launched at 25 m/s at 40° above the horizontal from a 2.0 m high platform. Find the range. My answer: 62.7 m'), ['formula']);
    assert.deepEqual(kinds('A ball is kicked at 20 m/s at 30° above the horizontal. Find its maximum height. My answer: 15.3 m'), ['formula']);
    assert.equal(solve('A ball is kicked at 20 m/s at 30° above the horizontal. Find its range. My answer: 35.3 m').work!.status, 'correct');
  });
  test('range or speed questions it cannot do are declared unsupported', () => {
    assert.equal(solve('A ball launched at 20 m/s at 30° above the horizontal lands 40 m away. Find the time.').status, 'unsupported');
  });
});

describe('inclines', () => {
  test('normal force is mg cos θ, with a free-body diagram', () => {
    const r = solve('A box of mass 10 kg is on a ramp inclined at 30°. Find the normal force.');
    assert.equal(r.answer!.text, 'F_N = 85 N');
    assert.equal(r.diagrams[0]!.kind, 'force-diagram');
    assert.equal(r.verification!.passed, true);
  });
  test('frictionless, sliding with friction, and static equilibrium', () => {
    assert.equal(ans('A 5.0 kg block slides down a frictionless incline at 25°. Find its acceleration.'), 'a = 4.1 m/s² down the slope');
    assert.equal(ans('A 4.0 kg crate on a 35° ramp has μ = 0.30. Find the acceleration.'), 'a = 3.2 m/s² down the slope');
    assert.match(ans('A 2.0 kg block is on a 20° slope. The coefficient of static friction is 0.50. Will it slide? Find the friction force.'), /f = 6\.7 N up the slope \(static.*stays at rest/);
  });
  test('friction is never assumed', () => {
    const r = solve('A 3.0 kg box is on a slope at 30°. Find its acceleration.');
    assert.equal(r.status, 'ambiguous');
    assert.match(r.reason!, /frictionless|coefficient/);
  });
  test('student mistakes: normal force = weight, friction left out', () => {
    assert.deepEqual(kinds('A 3.0 kg box rests on a slope at 30°. Find the normal force. Answer: 29.4 N'), ['misconception']);
    assert.deepEqual(kinds('A 4.0 kg crate on a 35° ramp has μ = 0.30. Find the acceleration. My answer: 5.6 m/s^2'), ['missing-step']);
    assert.deepEqual(kinds('A box of mass 10 kg is on a ramp inclined at 30°. Find the normal force. My answer: 49 N'), ['formula']);
  });
  test('applied forces outside the supported set are declared unsupported (Batch 3 added one force parallel to the slope)', () => {
    assert.equal(solve('A 5.0 kg box is pushed with a horizontal force of 40 N up a 30° ramp. It is smooth. Find the acceleration.').status, 'unsupported');
    // The Batch 1 example gives no friction information, so it is still never solved.
    assert.notEqual(solve('A 5.0 kg box is pushed up a 30° ramp with a force of 40 N. Find the acceleration.').status, 'solved');
  });
});

describe('circuits', () => {
  test('series: current and each voltage; Kirchhoff verification; diagram and table', () => {
    const r = solve('Resistors of 4.0 Ω and 6.0 Ω are connected in series to a 12 V battery. Find the current and the voltage across each resistor.');
    assert.equal(r.answer!.text, 'total current I = 1.2 A; V_R1 = 4.8 V, V_R2 = 7.2 V');
    assert.equal(r.verification!.passed, true);
    assert.deepEqual(r.diagrams.map((d) => d.kind), ['circuit', 'table']);
  });
  test('parallel and mixed networks', () => {
    assert.equal(ans('Two resistors of 4.0 Ω and 12 Ω are connected in parallel. Find the equivalent resistance.'), 'R_eq = 3.0 Ω');
    assert.equal(ans('A 3.0 Ω resistor is in series with a parallel combination of 6.0 Ω and 3.0 Ω, connected to a 9.0 V supply. Find the current in each resistor.'), 'total current I = 1.8 A (R1: 1.8 A, R2: 0.60 A, R3: 1.2 A)');
    assert.equal(ans('A 6.0 Ω and a 3.0 Ω resistor are connected in parallel, and this combination is in series with a 3.0 Ω resistor and a 9.0 V supply. Find the total current.'), 'total current I = 1.8 A (R1: 1.8 A, R2: 0.60 A, R3: 1.2 A)');
  });
  test('missing layout or source is never assumed', () => {
    assert.match(solve('Resistors of 2 Ω and 3 Ω are connected to a 6 V battery. Find the current.').reason!, /series or in parallel/);
    assert.match(solve('Resistors of 2.0 Ω and 3.0 Ω are connected in series. Find the current.').reason!, /source voltage/);
  });
  test('student mistakes: parallel resistances added directly; forgetting the final reciprocal', () => {
    assert.deepEqual(kinds('Two resistors of 4.0 Ω and 12 Ω are connected in parallel. Find the equivalent resistance. My answer: 16 Ω'), ['formula']);
    assert.deepEqual(kinds('Two resistors of 4.0 Ω and 12 Ω are connected in parallel. Find the equivalent resistance. My answer: 0.33 Ω'), ['missing-step']);
  });
  test('limits: too many resistors; unsupported components', () => {
    const many = Array.from({ length: 9 }, (_, i) => `${i + 1}.0 Ω`).join(', ');
    assert.equal(solve(`Resistors of ${many} are in series with a 12 V battery. Find the current.`).status, 'unsupported');
    assert.equal(solve('A 12 V battery with internal resistance 0.5 Ω is connected to resistors of 2.0 Ω and 4.0 Ω in series. Find the current.').status, 'unsupported');
  });
});

describe('vectors', () => {
  test('distance and displacement; units kept as written', () => {
    assert.equal(ans('A hiker walks 3.0 km east and then 4.0 km north. Find the distance travelled and the displacement.'), 'distance travelled = 7.0 km; displacement = 5.0 km 53° north of east (bearing 037°)');
    assert.equal(ans('A car travels 5 km north then 5 km south. Find the displacement.'), 'resultant = 0 km (the vectors cancel)');
  });
  test('resolution and bearings', () => {
    assert.equal(ans('Resolve a force of 50 N at 30° to the horizontal into components.'), 'x-component = 43 N, y-component = 25 N');
    assert.equal(ans('A boat travels 5.0 km at 30° north of east, then 3.0 km on a bearing of 120°. Find the resultant displacement.'), 'resultant = 7.0 km 8.2° north of east (bearing 082°)');
    assert.equal(solve('Resolve a force of 50 N at 30° to the horizontal into components.').verification!.passed, true);
  });
  test('student mistakes: magnitudes added directly; wrong direction', () => {
    assert.deepEqual(kinds('Find the resultant of a 30 N force east and a 40 N force north. My answer: 70 N'), ['misconception']);
    assert.deepEqual(kinds('Find the resultant of a 30 N force east and a 40 N force north. My answer: 50 N at 37° north of east'), ['final-answer']);
    assert.equal(solve('Find the resultant of a 30 N force east and a 40 N force north. My answer: 50 N at 53° north of east').work!.status, 'correct');
  });
  test('mixed kinds of vector and missing directions are refused', () => {
    assert.equal(solve('Find the resultant of 30 N east and 40 m/s north.').status, 'ambiguous');
    assert.match(solve('Find the resultant of a 30 N force east and a 40 N force.').reason!, /No direction was found/);
  });
});
