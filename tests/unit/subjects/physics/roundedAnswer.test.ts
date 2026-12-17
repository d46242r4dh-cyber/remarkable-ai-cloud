// Agent 3 P2: a student's physics answer that equals the engine's own rounded answer is right.
// Before, the value was compared with the unrounded result within 1.5 %, so with data of one or two
// significant figures a correctly rounded answer was marked wrong: "The value 13 m/s does not match
// the calculated 13 m/s" (100. m in 8.0 s), "20 ohm does not match 2 × 10^1 Ω" (12 V, 0.5 A).
// Also: a unit conversion with the student's answer under it was refused, and "v = …" under an
// average-speed question or "a = …" under a centripetal-acceleration question was not checked.
// Expected values worked by hand (g = 9.81 m/s²). Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePhysics } from '../../../../src/subjects/physics/engine.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const analyze = (lines: string[]) => analyzePhysics(lines, new Budget());
const verdict = (lines: string[]) => { const r = analyze(lines); return `${r.status}/${r.work?.status ?? '-'}: ${r.answer?.text ?? r.reason?.slice(0, 80)}${r.work?.findings[0] ? ` — ${r.work.findings[0].issue}` : ''}`; };

// R = 12/0.5 = 24 Ω, shown to 1 significant figure (0.5 A): 2 × 10^1 Ω.
const RESISTANCE = 'A 12 V battery drives a current of 0.5 A through a resistor. What is the resistance?';
// v = 100./8.0 = 12.5 m/s, shown to 2 significant figures: 13 m/s.
const SPEED = 'A car travels 100. m in 8.0 s. What is its average speed?';
// t = 25/2.0 = 12.5 s → 13 s.
const CHARGE = 'A charge of 25 C flows with a current of 2.0 A. How long does it take?';
// a = (40 − 0.2 × 10 × 9.81)/10 = 2.04 m/s², shown to 1 significant figure (0.2): 2 m/s².
const PULL = 'A 10 kg box is pulled with a horizontal force of 40 N. The coefficient of friction is 0.2. Find the acceleration.';
// 72 km/h = 20 m/s; 120 rpm = 4π rad/s = 12.6 rad/s → 13 rad/s.
const CAR = 'A car moves at 72 km/h. What is its speed in m/s?';
const WHEEL = 'A wheel spins at 120 rpm. Find its angular velocity.';
// a_c = 4.0²/2.0 = 8.0 m/s².
const CIRCLE = 'An object moves in a circle of radius 2.0 m at 4.0 m/s. Find the centripetal acceleration.';

describe('an answer rounded as the engine rounds it is right', () => {
  test('equal to the shown answer at the precision of the data', () => {
    for (const [q, line] of [[RESISTANCE, 'R = 20 ohm'], [RESISTANCE, 'R = 2 × 10^1 ohm'], [SPEED, 'v_av = 13 m/s'], [CHARGE, 't = 13 s'], [PULL, 'a = 2 m/s^2']] as const) {
      assert.equal(analyze([q, line]).work?.status, 'correct', `${line}: ${verdict([q, line])}`);
    }
  });
  test('more digits, correctly rounded, are right too', () => {
    assert.equal(analyze([RESISTANCE, 'R = 24 ohm']).work?.status, 'correct');
    assert.equal(analyze([SPEED, 'v_av = 12.5 m/s']).work?.status, 'correct');
  });
  test('a wrong value, or one rounded more coarsely than the data, is still wrong', () => {
    for (const [q, line] of [[RESISTANCE, 'R = 30 ohm'], [SPEED, 'v_av = 15 m/s'], [SPEED, 'v_av = 10 m/s'], [CHARGE, 't = 12 s'], [PULL, 'a = 3 m/s^2']] as const) {
      assert.equal(analyze([q, line]).work?.status, 'incorrect', `${line}: ${verdict([q, line])}`);
    }
  });
});

describe('a unit conversion with the student\'s answer under it', () => {
  test('is converted and the answer checked, not refused', () => {
    for (const [q, line, status] of [[CAR, '20 m/s', 'correct'], [CAR, 'v = 20 m/s', 'correct'], [CAR, 'v = 72 m/s', 'incorrect'], [WHEEL, 'ω = 13 rad/s', 'correct'], [WHEEL, 'ω = 120 rad/s', 'incorrect']] as const) {
      const r = analyze([q, line]);
      assert.equal(r.status, 'checked', `${line}: ${verdict([q, line])}`);
      assert.equal(r.work?.status, status, `${line}: ${verdict([q, line])}`);
    }
  });
  test('the conversion is still not labelled as independently verified', () => {
    const r = analyze([CAR, 'v = 20 m/s']);
    assert.notEqual(r.verification?.passed, true);
    assert.equal(r.answer?.text, 'v = 20 m/s');
  });
});

describe('a generic symbol under a question for a specific quantity is the student\'s answer', () => {
  test('"v = …" for an average speed and "a = …" for a centripetal acceleration', () => {
    assert.equal(verdict([SPEED, 'v = 13 m/s']), 'checked/correct: v_avg = 13 m/s');
    assert.match(verdict([SPEED, 'v = 15 m/s']), /^checked\/incorrect: v_avg = 13 m\/s/);
    assert.equal(verdict([CIRCLE, 'a = 8.0 m/s^2']), 'checked/correct: a_c = 8.0 m/s²');
    assert.match(verdict([CIRCLE, 'a = 2.0 m/s^2']), /^checked\/incorrect: a_c = 8\.0 m\/s²/);
  });
});

// θ_c = sin⁻¹(1.00/1.50) = 41.8°.
const CRITICAL = 'Find the critical angle for glass with n1 = 1.50 and n2 = 1.00.';
describe('an angle answer written with a degree sign', () => {
  test('is read and checked', () => {
    assert.equal(analyze([CRITICAL, 'θ_c = 41.8°']).work?.status, 'correct', verdict([CRITICAL, 'θ_c = 41.8°']));
    assert.equal(analyze([CRITICAL, 'θ_c = 30°']).work?.status, 'incorrect', verdict([CRITICAL, 'θ_c = 30°']));
  });
  test('an answer that cannot be read is never marked with a tick', () => {
    const r = analyze([CRITICAL, "θ_c = 41°48'"]);
    assert.equal(r.work?.status, 'unverifiable', verdict([CRITICAL, "θ_c = 41°48'"]));
    assert.ok(r.work?.checkedSteps.every((c) => c.ok !== true), JSON.stringify(r.work?.checkedSteps));
  });
});
