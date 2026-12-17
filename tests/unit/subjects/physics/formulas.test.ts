// Agent 3: every physics formula is dimensionally consistent and every rearrangement
// agrees with the formula's residual (deterministic synthetic values).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { FORMULAS, QUANTITIES, dimsTable } from '../../../../src/subjects/physics/formulas.ts';
import { dimensionOf } from '../../../../src/subjects/physics/dimensions.ts';
import { sameDim } from '../../../../src/subjects/physics/units.ts';
import { parseStatement } from '../../../../src/subjects/math/parser.ts';
import { normalizeMathText } from '../../../../src/subjects/math/latex.ts';

function sample(vars: readonly string[], seed: number): Record<string, number> {
  const out: Record<string, number> = {};
  vars.forEach((v, i) => { out[v] = v === 'theta' ? 30 + 10 * ((seed + i) % 4) : 1 + ((seed * 7 + i * 3) % 9) * 0.75; });
  return out;
}

describe('physics formula library', () => {
  test('ids are unique and every variable is catalogued', () => {
    assert.equal(new Set(FORMULAS.map((f) => f.id)).size, FORMULAS.length);
    for (const f of FORMULAS) for (const v of f.vars) assert.ok(QUANTITIES[v], `${f.id}: ${v}`);
  });

  for (const f of FORMULAS) {
    test(`${f.id}: dimensionally homogeneous`, () => {
      const st = parseStatement(normalizeMathText(f.equation));
      assert.equal(st.kind, 'equation');
      if (st.kind !== 'equation') return;
      const dims = dimsTable();
      assert.ok(sameDim(dimensionOf(st.lhs, dims), dimensionOf(st.rhs, dims)), f.equation);
    });

    test(`${f.id}: every rearrangement satisfies the formula`, () => {
      for (const target of Object.keys(f.solve)) {
        for (let seed = 0; seed < 4; seed++) {
          // Build consistent values: pick the other variables, compute target, check residual.
          const k = sample(f.vars, seed);
          if (f.id === 'displacement-time' && target === 't') { k.u = 2; k.a = 3; k.s = 10; }
          if (f.id === 'velocity-displacement' && target === 'u') { k.v = 10; k.a = 2; k.s = 5; }
          if (f.id === 'critical-angle') { k.n_1 = 1.5 + seed * 0.1; k.n_2 = 1.0; k.theta_c = 40; }
          if (f.id === 'efficiency') { k.E_in = 100 + seed; k.E_out = 40; k.eta = 0.4; }
          if (f.id === 'snell') { k.n_1 = 1.0; k.n_2 = 1.5; k.theta_1 = 30 + seed; k.theta_2 = 20; }
          if (f.id === 'free-fall-energy' || f.id === 'kinetic-energy' || f.id === 'electric-power-i2r' || f.id === 'electric-power-v2r') { /* positive data */ }
          const out = f.solve[target]!.f(k);
          assert.equal(typeof out, 'number', `${f.id} → ${target}: ${JSON.stringify(out)}`);
          const vals = { ...k, [target]: out as number };
          const res = f.residual(vals);
          assert.ok(Math.abs(res) <= 1e-9 * Math.max(1, f.scale(vals)), `${f.id} → ${target}: residual ${res}`);
        }
      }
    });
  }

  test('division by zero and impossible data are reported, not computed', () => {
    const ohm = FORMULAS.find((f) => f.id === 'ohm')!;
    assert.deepEqual(typeof ohm.solve.I!.f({ V: 12, R: 0 }), 'object');
    const v2 = FORMULAS.find((f) => f.id === 'velocity-displacement')!;
    assert.ok('impossible' in (v2.solve.v!.f({ u: 0, a: -2, s: 5 }) as object));
    const st = FORMULAS.find((f) => f.id === 'displacement-time')!;
    assert.ok('ambiguous' in (st.solve.t!.f({ u: 20, a: -9.81, s: 10 }) as object));
  });
});
