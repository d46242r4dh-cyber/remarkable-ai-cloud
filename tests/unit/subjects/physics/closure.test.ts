// Agent 3 defect closure: R9-P01h, R9-P01i (Agent 9 R9.3) and the adjacent two-state defects found
// while reproducing them. Momentum and kinetic energy belong to ONE state of motion: with an
// initial and a final velocity, a change question gets the change, a named state gets that state,
// and an unnamed state is a clarification, never the final value by default.
// Expected values are computed by hand: Δp = m(v − u), ΔE_k = ½m(v² − u²). Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePhysics } from '../../../../src/subjects/physics/engine.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const solve = (q: string) => analyzePhysics([q], new Budget());
/** Every number stated after an "=" in the answer line (handles "× 10^k"). */
function stated(text: string | undefined): number[] {
  return [...(text ?? '').replace(/[−–]/g, '-').matchAll(/=\s*(-?\d+(?:\.\d+)?)(?:\s*×\s*10\^(-?\d+))?/g)].map((m) => Number(m[1]) * 10 ** Number(m[2] ?? 0));
}
const near = (a: number, b: number, rel = 0.05) => Math.abs(a - b) <= rel * Math.max(Math.abs(b), 0.1);
/** Solved with exactly one stated value (no second, signed or final value on the answer line), near `want`. */
function answers(q: string, want: number, rel = 0.05) {
  const r = solve(q);
  assert.equal(r.status, 'solved', `${q}: ${r.status} ${r.reason ?? ''}`);
  const v = stated(r.answer?.text);
  assert.ok(v.length >= 1 && v.every((x) => x === v[0]), `${q}: one value expected on the answer line, got "${r.answer?.text}"`);
  assert.ok(near(Math.abs(v[0]!), Math.abs(want), rel), `${q}: "${r.answer?.text}", independent ${want}`);
  return r;
}

const CART = "A 4 kg cart's velocity changes from 2 m/s to 5 m/s.";

describe('R9-P01h: a change asked in any word order is the change (4 kg, 2 → 5 m/s: Δp = 12, ΔE_k = 42)', () => {
  test('Agent 9 phrasings, including "Calculate the momentum change."', () => {
    answers('A 2 kg ball speeds up from 3 m/s to 7 m/s. How much did the momentum change?', 8);
    answers('A 3 kg trolley accelerates from 4 m/s to 7 m/s. By how much does its momentum increase?', 9);
    answers(`${CART} Calculate the momentum change.`, 12);
    answers('A 2 kg ball speeds up from 3 m/s to 7 m/s. How much did the kinetic energy change?', 40);
  });
  test('adjacent phrasings found by Agent 3: possessive, compound noun, perfect tense, "does the cart gain", "difference"', () => {
    for (const q of ["Find the change in the cart's momentum.", 'How much has the momentum changed?', 'Find the momentum gain.', 'How much momentum does the cart gain?', 'Find the difference in momentum.', 'What is the momentum difference?']) answers(`${CART} ${q}`, 12);
    for (const q of ['Determine the kinetic energy change.', 'How much kinetic energy does the cart gain?']) answers(`${CART} ${q}`, 42);
  });
  test('a qualitative change is worded "an increase", never "a increase"', () => {
    const r = solve('A 2 kg ball speeds up from 3 m/s to 7 m/s. How much did the kinetic energy change?');
    assert.doesNotMatch(r.answer?.text ?? '', /\ba increase\b/);
  });
  test('an asked loss or gain is one value on the answer line; the signed change is kept in the working', () => {
    const r = answers('A 1500 kg car slows from 20 m/s to 15 m/s. How much kinetic energy does it lose?', 0.5 * 1500 * (400 - 225), 0.02);
    assert.ok(r.steps?.some((s) => /ΔE_k\s*=\s*[−-]/.test(`${s.math ?? ''}`)), 'the signed ΔE_k appears in the steps');
  });
});

describe('R9-P01i: the magnitude of a rebound impulse is one positive value', () => {
  test('0.2 kg, 10 m/s in, 8 m/s back: |J| = m(u + v) = 3.6 → 4 kg·m/s at 1 s.f.; the direction is in words', () => {
    const r = answers('A 0.2 kg ball hits a wall at 10 m/s and rebounds at 8 m/s. Find the magnitude of the impulse.', 3.6, 0.15);
    assert.ok(stated(r.answer?.text)[0]! > 0, r.answer?.text);
    assert.match(r.answer?.text ?? '', /opposite to the initial direction/);
    assert.ok(r.steps?.some((s) => /[−-]\s*4/.test(`${s.math ?? ''}`)), 'the signed impulse is kept in the working');
  });
});

describe('two velocities given: momentum and kinetic energy need the state (structural guard)', () => {
  test('a named state is used: final p = 20, initial p = 8, initial E_k = 8 J, final E_k = 50 J', () => {
    answers(`${CART} What is its final momentum?`, 20);
    answers(`${CART} What is its initial momentum?`, 8);
    answers(`${CART} What is its initial kinetic energy?`, 8);
    answers(`${CART} What is its kinetic energy at the end?`, 50);
  });
  test('an unnamed state is a clarification naming the choices, never the final value', () => {
    for (const q of ['Find its momentum.', 'Find the kinetic energy.']) {
      const r = solve(`${CART} ${q}`);
      assert.notEqual(r.status, 'solved', `${q}: answered "${r.answer?.text}"`);
      assert.match(r.reason ?? '', /initial/i); assert.match(r.reason ?? '', /final/i); assert.match(r.reason ?? '', /change/i);
    }
  });
  test('labelled velocities keep their labels: u = 3 m/s to v = 7 m/s, E_k at the end = 49 J (not 9 J)', () => {
    answers('A 2 kg ball speeds up from u = 3 m/s to v = 7 m/s. Find the kinetic energy at the end.', 49);
  });
  test('"starts from rest and reaches 5 m/s": the speed reached is the final velocity (E_k = 25 J, p = 10)', () => {
    answers('A 2 kg ball starts from rest and reaches 5 m/s. Find its kinetic energy.', 25);
    answers('A 2 kg ball starts from rest and reaches 5 m/s. Find its momentum.', 10);
  });
  test('"comes to rest": the initial kinetic energy is 3.0 × 10^5 J, never the 0 J of the final state', () => {
    answers('A 1500 kg car travelling at 20 m/s comes to rest. Find its initial kinetic energy.', 3e5);
    const r = solve('A 1500 kg car travelling at 20 m/s comes to rest. Find its kinetic energy.');
    assert.ok(r.status !== 'solved' || near(stated(r.answer?.text)[0]!, 3e5), `answered "${r.answer?.text}"`);
  });
  test('negative controls: one velocity, the force from two velocities, and the impulse are unchanged', () => {
    answers('A 2 kg ball moving at 3 m/s. What is its momentum?', 6);
    answers('A 2 kg ball speeds up from 3 m/s to 7 m/s in 2 s. Find the force.', 4);
    answers('A 2 kg ball speeds up from 3 m/s to 7 m/s. Find the impulse.', 8);
    answers('A 2 kg ball is dropped from rest from a height of 5.0 m. Find its kinetic energy just before it hits the ground.', 2 * 9.81 * 5);
  });
});
