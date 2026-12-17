// Agent 3 Batch 4: regression tests for physics findings re-reported at d4ac3ea (Agent 9 R9.2)
// and for an adjacent defect found by Agent 3 ("kinetic energy lost" answered with the final KE).
// Expected values are computed by hand from first principles (g = 9.81 m/s²). Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePhysics } from '../../../../src/subjects/physics/engine.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const solve = (q: string) => analyzePhysics([q], new Budget());
const lines = (...q: string[]) => analyzePhysics(q, new Budget());
function value(text: string | undefined): number {
  const m = /=\s*(-?[\d.]+)(?:\s*×\s*10\^(-?\d+))?/.exec(text ?? '');
  if (m === null) throw new Error(`no number in answer: ${text}`);
  return Number(m[1]) * 10 ** Number(m[2] ?? 0);
}
const near = (a: number, b: number, rel = 0.05) => Math.abs(a - b) <= rel * Math.max(Math.abs(b), 0.1);

describe('R9-P01d: "How much did the momentum change?" is the change, not the final momentum', () => {
  test('2.0 kg, 3.0 → 7.0 m/s: Δp = 8.0 kg·m/s (final p would be 14)', () => {
    const r = solve('A 2.0 kg trolley speeds up from 3.0 m/s to 7.0 m/s. How much did the momentum change?');
    assert.equal(r.status, 'solved'); assert.ok(near(value(r.answer?.text), 8), r.answer?.text);
  });
  test('"By how much does its speed decrease?" gives the size of the decrease (4.0 m/s)', () => {
    const r = solve('A 1.0 kg cart slows from 6.0 m/s to 2.0 m/s. By how much does its speed decrease?');
    assert.match(r.answer?.text ?? '', /^decrease in speed = 4\.0 m\/s/);
  });
});

describe('R9-P01g: a magnitude of impulse is positive', () => {
  test('0.20 kg, 10 m/s in, 8.0 m/s back: |J| = 0.20 × 18 = 3.6 kg·m/s', () => {
    const r = solve('A 0.20 kg ball hits a wall at 10 m/s and bounces back at 8.0 m/s. Determine the magnitude of the impulse.');
    assert.match(r.answer?.text ?? '', /^\|J\| = 3\.6 kg·m\/s/);
    assert.match(r.answer?.text ?? '', /opposite/);
  });
  test('without "magnitude" the signed change is still given', () => {
    const r = solve('A 0.20 kg ball hits a wall at 10 m/s and bounces back at 8.0 m/s. Find the impulse.');
    assert.ok(near(value(r.answer?.text), -3.6), r.answer?.text);
  });
});

describe('A3-B4-01: "kinetic energy lost/gained" after the noun is a change', () => {
  test('1000 kg, 20 → 10 m/s: lost = ½·1000·(400 − 100) = 1.5 × 10^5 J', () => {
    const r = solve('A 1000 kg car slows from 20 m/s to 10 m/s. Find the kinetic energy lost.');
    assert.equal(r.task, 'change-kinetic'); assert.ok(near(value(r.answer?.text), 150000), r.answer?.text);
  });
  test('a positive size for a loss is accepted in check-my-work; the final momentum is not', () => {
    const ok = solve('A 1.0 kg cart slows from 6.0 m/s to 2.0 m/s. Find the loss of momentum. My answer: 4.0 kg m/s');
    assert.equal(ok.work?.status, 'correct');
    const bad = solve('A 1.0 kg cart slows from 6.0 m/s to 2.0 m/s. Find the loss of momentum. My answer: 2.0 kg m/s');
    assert.equal(bad.work?.status, 'incorrect');
  });
});

describe('R9-P07: gravity implied by falling, climbing or lifting', () => {
  test('falls 5.0 m from rest: v = √(2 × 9.81 × 5.0) = 9.90 m/s', () => {
    const r = solve('A 2.0 kg ball falls 5.0 m from rest. What is its speed just before it hits the ground?');
    assert.ok(near(value(r.answer?.text), Math.sqrt(2 * 9.81 * 5)), r.answer?.text);
    assert.ok(r.notices.some((n) => /9\.81/.test(n)), 'g is stated as an assumption');
  });
  test('60 kg climbs 3.0 m in 4.0 s: P = 60 × 9.81 × 3.0 / 4.0 = 441 W', () => {
    const r = solve('A 60 kg person climbs 3.0 m of stairs in 4.0 s. What is the power?');
    assert.ok(near(value(r.answer?.text), 441.45), r.answer?.text);
    assert.ok(r.notices.some((n) => /steady speed/.test(n)));
  });
  test('climbing with no height is refused, not guessed', () => {
    const r = solve('A 60 kg person climbs stairs in 4.0 s. What is the power?');
    assert.notEqual(r.status, 'solved');
  });
});

describe('R9-P08: the requested unit leads the answer', () => {
  test('100 m in 8.0 s in km/h: 12.5 m/s × 3.6 = 45 km/h', () => {
    const r = solve('A car travels 100 m in 8.0 s. What is its average speed in km/h?');
    assert.match(r.answer?.text ?? '', /= 45 km\/h/);
    assert.ok(near(value(r.answer?.text), 45));
  });
  test('a stated value converted: 72 km/h = 20 m/s; 5.0 m/s = 18 km/h', () => {
    assert.match(solve('A car moves at 72 km/h. What is its speed in m/s?').answer?.text ?? '', /= 20 m\/s/);
    const r = solve('A runner moves at 5.0 m/s. What is the speed in km/h?');
    assert.match(r.answer?.text ?? '', /= 18 km\/h/);
    // Label audit: converting back uses the same factors, so no independent check is claimed.
    assert.equal(r.verification, undefined);
    assert.ok(r.notices.some((n) => /not independently checked/.test(n)));
  });
});

describe('R9-P09: contradictory givens are contradictions, not student errors', () => {
  test('m = 2.0 kg, F = 10 N but a = 3.0 m/s² stated: contradiction (F/m = 5.0)', () => {
    const r = solve('A 2.0 kg mass accelerates at 3.0 m/s^2. The net force is 10 N. What is the acceleration?');
    assert.equal(r.status, 'ambiguous');
    assert.match(`${r.reason} ${r.notices.join(' ')}`, /contradict/i);
    assert.equal(r.work, undefined, 'no student work is diagnosed');
  });
  test('consistent redundant data is answered with a note', () => {
    const r = solve('A 2.0 kg mass accelerates at 5.0 m/s^2. The net force is 10 N. What is the acceleration?');
    assert.equal(r.status, 'solved'); assert.ok(r.notices.some((n) => /already states/.test(n)));
  });
  test('a value after the question, or after "My answer", is still checked as the student answer', () => {
    const a = solve('A net force of 10 N acts on a 2.0 kg mass. Find the acceleration. My answer: 3 m/s^2');
    assert.equal(a.work?.status, 'incorrect');
    const b = lines('A net force of 10 N acts on a 2.0 kg mass. What is the acceleration?', 'a = 5.0 m/s^2');
    assert.equal(b.work?.status, 'correct');
  });
});
