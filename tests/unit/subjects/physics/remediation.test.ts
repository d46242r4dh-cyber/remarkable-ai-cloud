// Agent 3 Batch 3: regression tests for independently reported physics defects (Agent 9 R9.1,
// Agent 6 S2). Each block keeps the reviewer's original acceptance assertion and adds adjacent
// edge cases. Expected values are computed by hand here from first principles (g = 9.81 m/s²),
// never taken from the engine. Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePhysics } from '../../../../src/subjects/physics/engine.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const solve = (q: string) => analyzePhysics([q], new Budget());
/** First number after "=" in the answer, with an optional "× 10^n". */
function value(text: string | undefined): number {
  const m = /=\s*(-?[\d.]+)(?:\s*×\s*10\^(-?\d+))?/.exec(text ?? '');
  if (m === null) throw new Error(`no number in answer: ${text}`);
  return Number(m[1]) * 10 ** Number(m[2] ?? 0);
}
const close = (a: number, b: number, rel = 0.02) => Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-9);

describe('R9-P01: change-in quantities are final − initial, never the final value', () => {
  test('original R9-P01: rebound at a wall, |Δp| = 0.50 × (3.0 + 4.0) = 3.5 kg·m/s', () => {
    const r = solve('A 0.50 kg ball hits a wall at 4.0 m/s and rebounds at 3.0 m/s. What is the change in momentum?');
    assert.ok(r.status !== 'solved' || close(Math.abs(value(r.answer?.text)), 3.5), r.answer?.text);
    assert.equal(r.status, 'solved', r.reason);
    assert.equal(value(r.answer?.text), -3.5, 'sign convention: initial direction positive');
    assert.match(r.answer!.text, /opposite to the initial/);
    assert.match(r.notices.join('\n'), /initial direction of motion is taken as positive/i);
    assert.equal(r.verification?.passed, true);
  });

  test('original R9-P01b: 2 kg from 4 m/s to 6 m/s, Δp = 2 × (6 − 4) = 4 kg·m/s, with the direction assumption stated', () => {
    const r = solve('An object moves at 4 m/s then 6 m/s. Mass 2 kg. What is the change in momentum?');
    assert.ok(r.status !== 'solved' || close(value(r.answer?.text), 4), r.answer?.text);
    assert.equal(r.status, 'solved', r.reason);
    assert.match(r.notices.join('\n'), /same direction/);
  });

  test('original R9-P01c: 2 kg at 3 m/s that stops, ΔE_k = 0 − ½·2·9 = −9 J', () => {
    const r = solve('A 2 kg ball at 3 m/s. What is the change in kinetic energy when it stops?');
    assert.ok(r.status !== 'solved' || close(value(r.answer?.text), -9), r.answer?.text);
    assert.equal(r.status, 'solved', r.reason);
  });

  test('"loss of kinetic energy" is reported as a positive loss with ΔE_k negative', () => {
    // ½ × 1200 × (20² − 10²) = 180 000 J lost.
    const r = solve('A 1200 kg car slows from 20 m/s to 10 m/s. What is the loss of kinetic energy?');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(close(value(r.answer?.text), 180000), r.answer?.text);
    // R9-P01i: the answer line states the asked loss only; the signed ΔE_k is in the working.
    assert.ok(r.steps?.some((s) => /ΔE_k = -1\.8 × 10\^5 J/.test(s.math ?? '')), JSON.stringify(r.steps?.map((s) => s.math)));
  });

  test('gain in kinetic energy from rest: ½ × 4.0 × 5.0² = 50 J', () => {
    const r = solve('A 4.0 kg trolley accelerates from rest to 5.0 m/s. Find the gain in kinetic energy.');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(close(value(r.answer?.text), 50), r.answer?.text);
  });

  test('change in velocity of a rebound is −7.0 m/s; change in speed is −1.0 m/s', () => {
    const v = solve('A ball hits a wall at 4.0 m/s and bounces back at 3.0 m/s. What is the change in velocity?');
    assert.equal(v.status, 'solved', v.reason);
    assert.equal(value(v.answer?.text), -7);
    const s = solve('A ball hits a wall at 4.0 m/s and bounces back at 3.0 m/s. What is the change in speed?');
    assert.equal(s.status, 'solved', s.reason);
    assert.equal(value(s.answer?.text), -1);
  });

  test('impulse from a rebound equals the change in momentum', () => {
    const r = solve('A 0.20 kg ball travelling at 10 m/s rebounds from a wall at 8.0 m/s. What impulse does the wall give the ball?');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(close(Math.abs(value(r.answer?.text)), 3.6), r.answer?.text);
  });

  test('signed velocities written by the student are used as given', () => {
    const r = solve('m = 2.0 kg, u = 5.0 m/s, v = -3.0 m/s. Find the change in momentum.');
    assert.equal(r.status, 'solved', r.reason);
    assert.equal(value(r.answer?.text), -16);
  });

  test('a change-in question without enough data is refused, never answered with a final value', () => {
    for (const q of [
      'A ball moves at 4 m/s. What is the change in momentum?',
      'A ball changes speed from 4 m/s to 6 m/s. What is the change in momentum?',
      'A 2 kg ball moves at 4 m/s, then 5 m/s, then 6 m/s. What is the change in momentum?',
    ]) {
      const r = solve(q);
      assert.notEqual(r.status, 'solved', q);
      assert.equal(r.answer, undefined, q);
      assert.ok((r.reason ?? '').length > 0, q);
    }
  });

  test('a change-in question about an unsupported quantity is refused, not answered with the final value', () => {
    const r = solve('A 2.0 kg ball is lifted from 1.0 m to 3.0 m. What is the change in temperature?');
    assert.notEqual(r.status, 'solved');
    assert.equal(r.answer, undefined);
  });

  test('a student answer giving the final momentum as the change is diagnosed', () => {
    const r = solve('A 0.50 kg ball hits a wall at 4.0 m/s and rebounds at 3.0 m/s. What is the change in momentum? My answer: 1.5 kg m/s');
    assert.equal(r.work?.status, 'incorrect');
    assert.match(r.work!.findings[0]!.issue, /final momentum/);
  });
});

describe('R9-P03: times in words are converted', () => {
  test('original R9-P03: a 1500 W kettle for 2 minutes uses 1500 × 120 = 180 000 J', () => {
    const r = solve('A 1500 W kettle runs for 2 minutes. How much energy does it use?');
    assert.ok(r.status === 'solved' ? close(value(r.answer?.text), 180000) : !/missing time/.test(r.reason ?? ''), `${r.status}: ${r.reason ?? r.answer?.text}`);
    assert.equal(r.status, 'solved', r.reason);
  });

  test('hours, seconds and "min" are all converted', () => {
    for (const [q, want] of [
      ['A 60 W lamp is on for 3 hours. How much energy does it use?', 60 * 3 * 3600],
      ['A 2000 W heater runs for 90 seconds. How much energy does it transfer?', 180000],
      ['A 1500 W kettle runs for 2 min. How much energy does it use?', 180000],
    ] as const) {
      const r = solve(q);
      assert.equal(r.status, 'solved', `${q}: ${r.reason}`);
      assert.ok(close(value(r.answer?.text), want), `${q}: ${r.answer?.text}`);
    }
  });
});

describe('R9-P04: constant speed and time give a distance', () => {
  test('original R9-P04: 20 m/s for 15 s gives 300 m, with the constant-speed assumption stated', () => {
    const r = solve('A car moves at 20 m/s for 15 s. How far does it travel?');
    assert.ok(r.status === 'solved' ? close(value(r.answer?.text), 300) : !/missing average speed/.test(r.reason ?? ''), `${r.status}: ${r.reason ?? r.answer?.text}`);
    assert.equal(r.status, 'solved', r.reason);
    assert.match(r.notices.join('\n'), /constant speed/i);
  });

  test('km/h and minutes are converted: 90 km/h for 20 minutes is 30 km', () => {
    const r = solve('A train travels at 90 km/h for 20 minutes. How far does it go?');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(close(value(r.answer?.text), 30000) || /30 km/.test(r.answer!.text), r.answer?.text);
  });

  test('an accelerating object is not treated as constant speed', () => {
    const r = solve('A car accelerates at 2 m/s^2 and reaches 20 m/s after 10 s. How far does it travel?');
    assert.notEqual(r.answer?.text, 'd = 200 m');
  });
});

describe('R9-P05: a requested unit of the wrong dimension is flagged', () => {
  test('original R9-P05: acceleration "in km/h" is flagged, and the answer is not given in km/h', () => {
    const r = solve('A 3 kg object has a force of 12 N. Find the acceleration in km/h.');
    assert.ok(r.status !== 'solved' || r.notices.some((n) => /km\/h|requested unit/i.test(n)), 'the impossible requested unit is silently ignored');
    assert.ok(r.notices.some((n) => /km\/h is not a unit of acceleration/.test(n)), r.notices.join('\n'));
    assert.doesNotMatch(r.answer?.text ?? '', /km\/h/);
  });

  test('a valid requested unit is honoured with the conversion shown', () => {
    const r = solve('A car travels 100 m in 20 s. What is its average speed in km/h?');
    assert.equal(r.status, 'solved', r.reason);
    assert.match(r.answer!.text, /18 km\/h/);
  });

  test('energy requested "in N" is flagged', () => {
    const r = solve('A 2.0 kg ball moves at 3.0 m/s. What is its kinetic energy in N?');
    assert.ok(r.notices.some((n) => /N is not a unit of (kinetic )?energy/.test(n)), r.notices.join('\n'));
  });
});

describe('R9-P02 (already corrected in Batch 2): assignment before ". Find"', () => {
  test('original R9-P02: m = 0.50 kg, v = 3.0 m/s. Find the momentum → 1.5 kg·m/s', () => {
    const r = solve('m = 0.50 kg, v = 3.0 m/s. Find the momentum.');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(close(value(r.answer?.text), 1.5));
  });
  test('adjacent: "kg." at a sentence end keeps its value', () => {
    const r = solve('The mass is 2.0 kg. The speed is 3.0 m/s. Find the kinetic energy.');
    assert.equal(r.status, 'solved', r.reason);
    assert.ok(close(value(r.answer?.text), 9));
  });
});
