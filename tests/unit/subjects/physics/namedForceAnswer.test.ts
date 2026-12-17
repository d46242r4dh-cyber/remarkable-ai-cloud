// Agent 3 P2: under a question for a named force (centripetal, friction, normal, applied) or energy
// (kinetic, potential, elastic, work), the student's line "F = …" or "E = …" written after the
// question is their answer and is checked; before, it was taken as a given net force or energy and
// the student's value was never checked. Expected
// values worked by hand (g = 9.81 m/s²). Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePhysics } from '../../../../src/subjects/physics/engine.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';

const analyze = (lines: string[]) => analyzePhysics(lines, new Budget());
// F_c = mv²/r = 2.0 × 3.0² / 0.50 = 36 N.
const CIRCLE = 'A 2.0 kg mass moves in a circle of radius 0.50 m at 3.0 m/s. Find the centripetal force.';
// F_f = μmg = 0.20 × 5.0 × 9.81 = 9.81 N ≈ 9.8 N.
const FLOOR = 'A 5.0 kg box slides across a floor. The coefficient of kinetic friction is 0.20. Find the friction force.';

describe('the student\'s "F = …" under a question for a named force is their answer', () => {
  test('a wrong centripetal force (F = mv/r = 12 N) is reported, with F_c = 36 N', () => {
    for (const work of ['F = mv^2/r = 2.0(3.0)/0.50 = 12 N', 'F = 12 N']) {
      const r = analyze([CIRCLE, work]);
      assert.equal(r.status, 'checked', `${work}: ${r.status} ${r.answer?.text}`);
      assert.equal(r.work?.status, 'incorrect', work);
      assert.equal(r.answer?.text, 'F_c = 36 N', work);
      assert.ok(r.work!.findings.length > 0, work);
    }
  });
  test('a right centripetal force is confirmed', () => {
    for (const work of ['F = mv^2/r = 2.0(3.0)^2/0.50 = 36 N', 'F = 36 N']) {
      const r = analyze([CIRCLE, work]);
      assert.equal(r.status, 'checked', `${work}: ${r.status} ${r.answer?.text}`);
      assert.equal(r.work?.status, 'correct', `${work}: ${JSON.stringify(r.work?.findings.map((f) => f.issue))}`);
    }
  });
  test('a friction force: 9.8 N is right, 1.0 N (g left out) is wrong', () => {
    const ok = analyze([FLOOR, 'F = 0.20 x 5.0 x 9.81 = 9.8 N']);
    assert.equal(ok.work?.status, 'correct', `${ok.status} ${ok.answer?.text} ${JSON.stringify(ok.work?.findings.map((f) => f.issue))}`);
    const bad = analyze([FLOOR, 'F = 0.20 x 5.0 = 1.0 N']);
    assert.equal(bad.work?.status, 'incorrect', `${bad.status} ${bad.answer?.text}`);
    assert.equal(bad.answer?.text, 'F_f = 9.8 N');
  });
  test('an energy: "KE = … = 9.0 J" or "E = 9.0 J" under "Find its kinetic energy" is the answer, right or wrong', () => {
    // E_k = ½mv² = ½ × 2.0 × 3.0² = 9.0 J.
    const KE = 'A 2.0 kg ball moves at 3.0 m/s. Find its kinetic energy.';
    for (const [work, status] of [['KE = 1/2 mv^2 = 0.5(2.0)(3.0)^2 = 9.0 J', 'correct'], ['E = 9.0 J', 'correct'], ['E = 3.0 J', 'incorrect'], ['KE = 1/2 mv^2 = 0.5(2.0)(3.0) = 3.0 J', 'incorrect']] as const) {
      const r = analyze([KE, work]);
      assert.equal(r.status, 'checked', `${work}: ${r.status} ${r.answer?.text}`);
      assert.equal(r.work?.status, status, work);
      assert.equal(r.answer?.text, 'E_k = 9.0 J', work);
    }
  });
  test('controls: a force given in the question is still a given value', () => {
    const r = analyze(['F = 12 N and m = 3.0 kg.', 'Find the acceleration.']);
    assert.equal(r.answer?.text, 'a = 4.0 m/s²', `${r.status} ${r.reason}`);
    // "F = 36 N" stated before the question is data (here not enough: no speed), never the student's answer.
    const before = analyze(['A 2.0 kg mass moves in a circle of radius 0.50 m. The force on it is F = 36 N.', 'Find the centripetal force.']);
    assert.notEqual(before.status, 'checked', `${before.status} ${before.answer?.text}`);
    // KE = 9.0 J before the question is data: v = √(2E/m) = √(2 × 9.0 / 2.0) = 3.0 m/s.
    const v = analyze(['A 2.0 kg ball has kinetic energy KE = 9.0 J.', 'Find its speed.']);
    assert.equal(v.answer?.text, 'v = 3.0 m/s', `${v.status} ${v.reason}`);
    const s = analyze([CIRCLE]);
    assert.equal(s.answer?.text, 'F_c = 36 N');
    assert.equal(s.work, undefined);
  });
});
