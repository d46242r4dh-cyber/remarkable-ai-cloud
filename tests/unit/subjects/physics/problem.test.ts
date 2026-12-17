// Agent 3: extraction of knowns, the unknown and student work from synthetic physics questions.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { extractProblem } from '../../../../src/subjects/physics/problem.ts';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

describe('physics problem extraction', () => {
  test('knowns and target from a sentence', () => {
    const p = extractProblem(['A 5.0 kg cart accelerates at 2.0 m/s^2. What is the net force?']);
    assert.equal(p.target, 'F');
    near(p.knowns.get('m')!.si, 5);
    near(p.knowns.get('a')!.si, 2);
    assert.equal(p.knowns.get('m')!.sigFigs, 2);
  });

  test('"from rest" states u = 0 without limiting significant figures', () => {
    const p = extractProblem(['A car accelerates from rest to 20 m/s in 5.0 s. Find the acceleration.']);
    assert.equal(p.knowns.get('u')!.si, 0);
    assert.equal(p.knowns.get('u')!.source, 'stated');
    near(p.knowns.get('v')!.si, 20);
    assert.equal(p.target, 'a');
  });

  test('km/h is converted to SI and "comes to rest" makes the written speed the initial velocity', () => {
    const p = extractProblem(['A car travelling at 72 km/h brakes and comes to rest in 4.0 s. What is its acceleration?']);
    near(p.knowns.get('u')!.si, 20);
    assert.equal(p.knowns.get('v')!.si, 0);
    assert.match(p.knowns.get('u')!.conversion!, /72 ÷ 3\.6 m\/s = 20 m\/s/);
  });

  test('explicit assignments, the unknown and the student answer', () => {
    const p = extractProblem(['F = 10 N, m = 2 kg, a = ?', 'a = 20 m/s^2']);
    assert.equal(p.target, 'a');
    assert.equal(p.studentAnswer!.text, '20 m/s^2');
    near(p.studentAnswer!.quantity!.si, 20);
  });

  test('a unit that does not fit its symbol is reported, not silently converted', () => {
    const p = extractProblem(['m = 5 m/s, a = 2 m/s^2, F = ?']);
    assert.equal(p.unitErrors.length, 1);
    assert.equal(p.unitErrors[0]!.symbol, 'm');
    assert.equal(p.knowns.has('m'), false);
  });

  test('a value without a unit is taken as SI with a notice', () => {
    const p = extractProblem(['m = 2, v = 3, KE = ?']);
    near(p.knowns.get('m')!.si, 2);
    assert.ok(p.notices.some((n) => /No unit was written/.test(n)));
  });

  test('a written formula is recorded as student work, not as a value', () => {
    const p = extractProblem(['KE = m*v', 'm = 2 kg, v = 3 m/s, KE = ?']);
    assert.equal(p.studentFormulas.length, 1);
    assert.equal(p.studentFormulas[0]!.rhs, 'm*v');
    assert.equal(p.studentAnswer, null);
  });

  test('"I got" marks the student answer even with a wrong unit', () => {
    const p = extractProblem(['A car of mass 1200 kg moves at 20 m/s. Find its momentum. I got 24 kN']);
    assert.equal(p.target, 'p');
    assert.equal(p.studentAnswer!.text, '24 kN');
    assert.equal(p.knowns.has('F'), false);
  });

  test('two different values for one quantity are ambiguous', () => {
    const p = extractProblem(['m = 2 kg, m = 3 kg, a = 2 m/s^2, F = ?']);
    assert.ok(p.ambiguities.length > 0);
  });

  test('angles in degrees become θ', () => {
    const p = extractProblem(['A force of 20 N pushes a box 5.0 m at 30 degrees. How much work is done?']);
    near(p.knowns.get('theta')!.si, 30);
    assert.equal(p.target, 'W');
  });

  test('a collision assigns masses and velocities to each object', () => {
    const p = extractProblem(['A 2.0 kg cart moving at 3.0 m/s collides with a 1.0 kg cart at rest and they stick together. What is their final velocity?']);
    near(p.knowns.get('m_1')!.si, 2); near(p.knowns.get('m_2')!.si, 1);
    near(p.knowns.get('u_1')!.si, 3); assert.equal(p.knowns.get('u_2')!.si, 0);
  });

  test('very long input is refused', () => {
    assert.throws(() => extractProblem(['m = 2 kg '.repeat(400)]), /limit/);
  });
});
