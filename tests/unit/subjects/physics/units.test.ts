// Agent 3: physics units, dimensions, quantities and significant figures (synthetic values).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUnit, formatDim, sameDim, DIM } from '../../../../src/subjects/physics/units.ts';
import { parseQuantity, findQuantities, countSigFigs, roundSig } from '../../../../src/subjects/physics/quantities.ts';
import { dimensionOf } from '../../../../src/subjects/physics/dimensions.ts';
import { parseExpression } from '../../../../src/subjects/math/parser.ts';
import { UnsupportedError } from '../../../../src/subjects/math/shared/limits.ts';

describe('units', () => {
  test('simple, prefixed and compound units convert to SI', () => {
    assert.equal(parseUnit('km').factor, 1000);
    assert.equal(parseUnit('g').factor, 0.001);
    assert.ok(Math.abs(parseUnit('km/h').factor - 1 / 3.6) < 1e-12);
    assert.ok(sameDim(parseUnit('m/s^2').dim, DIM.acceleration));
    assert.ok(sameDim(parseUnit('m/s²').dim, DIM.acceleration));
    assert.ok(sameDim(parseUnit('kg·m/s').dim, DIM.momentum));
    assert.ok(sameDim(parseUnit('N*s').dim, DIM.momentum));
    assert.ok(sameDim(parseUnit('kWh').dim, DIM.energy));
    assert.equal(parseUnit('kWh').factor, 3.6e6);
    assert.ok(sameDim(parseUnit('Ω').dim, parseUnit('V/A').dim));
  });

  test('derived units have the right base dimensions', () => {
    assert.equal(formatDim(parseUnit('N').dim), 'kg·m·s⁻²');
    assert.equal(formatDim(parseUnit('J').dim), 'kg·m²·s⁻²');
    assert.ok(sameDim(parseUnit('W').dim, parseUnit('J/s').dim));
    assert.ok(sameDim(parseUnit('V').dim, parseUnit('W/A').dim));
  });

  test('unknown or malformed units are refused', () => {
    for (const u of ['furlong', 'm//s', 'kg^', '', 'm/s/s/s/s/s/s/s/s/s/s/s/s/s/s/s']) assert.throws(() => parseUnit(u), UnsupportedError, u);
  });
});

describe('quantities and significant figures', () => {
  test('values, scientific notation and units', () => {
    const q = parseQuantity('3.0 × 10^3 N');
    assert.equal(q.si, 3000);
    assert.equal(q.sigFigs, 2);
    assert.equal(parseQuantity('72 km/h').si, 20);
    assert.equal(parseQuantity('-4.5 m/s^2').si, -4.5);
    assert.equal(parseQuantity('2.5e-3 A').si, 0.0025);
  });

  test('counting significant figures', () => {
    assert.equal(countSigFigs('0.00450'), 3);
    assert.equal(countSigFigs('120'), 3);
    assert.equal(countSigFigs('1.20'), 3);
    assert.equal(countSigFigs('7'), 1);
  });

  test('rounding to significant figures', () => {
    assert.equal(roundSig(12.3456, 3), '12.3');
    assert.equal(roundSig(0.0012345, 2), '0.0012');
    assert.equal(roundSig(98765, 2), '9.9 × 10^4');
    assert.equal(roundSig(20, 2), '20');
    assert.equal(roundSig(100, 2), '1.0 × 10^2');
    assert.equal(roundSig(24, 1), '2 × 10^1');
  });

  test('finds every quantity in a sentence', () => {
    const qs = findQuantities('A 5.0 kg cart accelerates at 2.0 m/s^2 for 3 s.');
    assert.deepEqual(qs.map((q) => q.unit), ['kg', 'm/s^2', 's']);
  });

  test('out-of-range magnitudes are refused', () => {
    assert.throws(() => parseQuantity('1e400 m'));
  });
});

describe('dimensional analysis of formulas', () => {
  const dims = { m: DIM.mass, a: DIM.acceleration, v: DIM.velocity, u: DIM.velocity, t: DIM.time, F: DIM.force, E_k: DIM.energy };
  test('consistent formulas yield the right dimension', () => {
    assert.ok(sameDim(dimensionOf(parseExpression('m*a'), dims), DIM.force));
    assert.ok(sameDim(dimensionOf(parseExpression('(v - u)/t'), dims), DIM.acceleration));
    assert.ok(sameDim(dimensionOf(parseExpression('1/2 * m * v^2'), dims), DIM.energy));
  });

  test('adding different dimensions is inconsistent', () => {
    assert.throws(() => dimensionOf(parseExpression('v + a'), dims), /dimension/i);
    assert.throws(() => dimensionOf(parseExpression('sqrt(m)'), dims), /dimension/i);
  });
});
