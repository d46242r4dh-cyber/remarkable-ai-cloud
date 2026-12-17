// Agent 3 closure: D-29 (Agent 5 I6/I8) and the adjacent "stated condition ignored" answers found
// while reproducing it. A solver must never replace the model the question asks for with an easier
// one: stated air resistance is not answered drag-free, a drag force is not the net force of a
// falling object, and a given coefficient of friction is never silently left out. Each of these was
// answered and labelled verified-checked. Expected values are worked by hand. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePhysics } from '../../../../src/subjects/physics/engine.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const solve = (q: string) => analyzePhysics([q], new Budget());
function refused(q: string, why: RegExp) {
  const r = solve(q);
  assert.notEqual(r.status, 'solved', `${q} → ${r.answer?.text ?? ''}`);
  assert.equal(r.answer, undefined, q);
  assert.notEqual(r.evidence?.verified, true, q);
  assert.match(r.reason ?? '', why, `${q}: ${r.reason}`);
}
/** Solved, with the first value on the answer line near `want`. */
function answers(q: string, want: number, rel = 0.03) {
  const r = solve(q);
  assert.equal(r.status, 'solved', `${q}: ${r.status} ${r.reason ?? ''}`);
  const v = Number(/=\s*(-?\d+(?:\.\d+)?)/.exec((r.answer?.text ?? '').replace(/[−–]/g, '-'))?.[1]);
  assert.ok(Math.abs(v - want) <= rel * Math.abs(want), `${q}: "${r.answer?.text}", by hand ${want}`);
  return r;
}

describe('D-29: stated air resistance is never answered with the drag-free model', () => {
  const DRAG = /air resistance|drag/i;
  test('Agent 5 cases: a projectile with drag proportional to speed, "the drag force is significant", free fall "with quadratic air drag"', () => {
    refused('A projectile is launched at 20 m/s at 30 degrees with air resistance proportional to its speed. What is its range?', DRAG);
    refused('A ball is thrown at 20 m/s at 30 degrees. The drag force is significant. What is its range?', DRAG);
    refused('A ball is dropped from 45 m with quadratic air drag. How long does it take to land?', DRAG);
  });
  test('adjacent wordings: "taking air resistance into account", air resistance acting on a falling object', () => {
    refused('A ball is dropped from 45 m, taking air resistance into account. How long does it take to land?', DRAG);
    refused('A stone falls from a 20 m cliff and air resistance acts on it. Find its speed when it lands.', DRAG);
  });
  test('a drag or resistive force is not the net force of a falling object (2 kg, 5 N drag: a = (19.62 − 5)/2 ≈ 7.3, never 2.5)', () => {
    refused('A 2 kg ball falls with a drag force of 5 N. Find its acceleration.', DRAG);
    refused('A 0.5 kg ball falls through air with a resistive force of 2 N. Find its acceleration.', /air resistance|drag|resistive/i);
  });
  test('energy lost to air resistance is not a drag-free chain (by hand: 2 × 9.81 × 10 − ½ × 2 × 12² ≈ 52 J, never 290 J)', () => {
    refused('A 2 kg ball is dropped from 10 m and hits the ground at 12 m/s. How much energy was lost to air resistance?', DRAG);
    refused('A 2 kg ball is dropped from 10 m and hits the ground at 12 m/s. Find the work done against air resistance.', DRAG);
  });
  test('controls: air resistance stated as neglected, or not mentioned, is answered with the drag-free model', () => {
    answers('Neglecting air resistance, a projectile is launched at 20 m/s at 30 degrees. What is its range?', 35.3);
    answers('A ball is thrown at 20 m/s at 30 degrees. Ignore air resistance. What is its range?', 35.3);
    answers('A ball is dropped from 45 m. Air resistance is negligible. How long does it take to land?', 3.03);
    answers('A stone is dropped from 20 m. Assume no air resistance. Find its speed when it hits the ground.', 19.8);
    answers('A ball is dropped from 20 m without air resistance. Find its impact speed.', 19.8);
    answers('A ball is dropped from 45 m. How long does it take to land?', 3.03);
  });
  test('controls: horizontal motion with one resistive force (it is the net force) is still answered', () => {
    answers('A 1000 kg car coasts to a stop. The resistive force is 500 N. Find its deceleration.', 0.5);
    answers('A 1000 kg car with its engine off is slowed by air resistance of 400 N. Find its deceleration.', 0.4);
  });
});

describe('a given coefficient of friction is never silently left out', () => {
  // By hand: friction = 0.2 × 10 × 9.81 = 19.62 N; a = (40 − 19.62)/10 = 2.04 m/s², never 40/10 = 4.
  test('"pulled across a rough floor with a horizontal force of 40 N. The coefficient of friction is 0.2 and the mass is 10 kg"', () => {
    answers('A box is pulled across a rough floor with a horizontal force of 40 N. The coefficient of friction is 0.2 and the mass is 10 kg. Find the acceleration.', 2.04);
    answers('A box is dragged across a rough floor with a horizontal force of 40 N. The coefficient of friction is 0.2 and the mass is 10 kg. Find the acceleration.', 2.04);
  });
  test('a force whose role is not stated, with μ given, is a question to the student, not a = F/m', () => {
    refused('A force of 40 N acts on a 10 kg box on a rough floor. The coefficient of friction is 0.2. Find the acceleration.', /friction/i);
  });
  test('controls: an applied force near its verb, and a stated net force', () => {
    answers('A 10 kg box is pulled with a horizontal force of 40 N. The coefficient of friction is 0.2. Find the acceleration.', 2.04);
    answers('A 10 kg box on a rough floor (coefficient of friction 0.2) has a net force of 20 N on it. Find its acceleration.', 2);
  });
});
