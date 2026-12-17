// Agent 3 Batch 4 (H, I): handwritten variable interpretation and recalculation proposals.
// Synthetic lines only. Recognition (the text and its confidence, from Agent 2) is input; this
// module only interprets it. It never activates the AI, never modifies a notebook and never
// delivers anything: recalculation results are proposals.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeVariables } from '../../../../src/subjects/math/variables.ts';
import { proposeRecalculation } from '../../../../src/subjects/math/recalculation.ts';

const near = (a: number | undefined, b: number, rel = 1e-9) => a !== undefined && Math.abs(a - b) <= rel * Math.max(1, Math.abs(b));
const bind = (t: ReturnType<typeof analyzeVariables>, s: string) => t.bindings.find((b) => b.symbol === s);
const issue = (t: ReturnType<typeof analyzeVariables>, kind: string) => t.issues.filter((i) => i.kind === kind);

describe('definitions, units and derived variables', () => {
  test('m = 5 kg, a = 3 m/s², F = m*a → F = 15 N, depending on m and a', () => {
    const t = analyzeVariables(['m = 5 kg', 'a = 3 m/s^2', 'F = m*a']);
    assert.ok(near(bind(t, 'm')?.value, 5));
    assert.equal(bind(t, 'F')?.kind, 'derived');
    assert.ok(near(bind(t, 'F')?.value, 15));
    assert.equal(bind(t, 'F')?.unit, 'N');
    assert.deepEqual([...bind(t, 'F')!.dependsOn].sort(), ['a', 'm']);
    assert.deepEqual(t.order.indexOf('F') > t.order.indexOf('m'), true);
    assert.equal(t.issues.length, 0);
  });
  test('unit prefixes are converted to SI: d = 250 cm, t = 2 s, v = d/t → 1.25 m/s', () => {
    const t = analyzeVariables(['d = 250 cm', 't = 2 s', 'v = d/t']);
    assert.ok(near(bind(t, 'v')?.value, 1.25));
    assert.equal(bind(t, 'v')?.unit, 'm/s');
  });
  test('adding quantities of different dimensions is a unit error, not a number', () => {
    const t = analyzeVariables(['m = 5 kg', 't = 2 s', 'x = m + t']);
    assert.equal(bind(t, 'x')?.value, undefined);
    assert.equal(issue(t, 'unit-mismatch').length, 1);
  });
  test('a stated result that agrees is recognised as a result, not a redefinition', () => {
    const t = analyzeVariables(['m = 5 kg', 'a = 3 m/s^2', 'F = m*a', 'F = 15 N']);
    assert.equal(issue(t, 'conflict').length, 0);
    assert.equal(bind(t, 'F')?.stated?.agrees, true);
  });
  test('a stated result that disagrees is flagged (the written value is not trusted over the calculation, or vice versa)', () => {
    const t = analyzeVariables(['m = 5 kg', 'a = 3 m/s^2', 'F = m*a', 'F = 12 N']);
    assert.equal(bind(t, 'F')?.stated?.agrees, false);
    assert.equal(issue(t, 'stated-result-mismatch').length, 1);
  });
});

describe('symbols: Greek letters, subscripts, multiple variables', () => {
  test('ω, θ and Δ are read as names; ω = 2 rad/s and r = 0.5 m give v = ω*r = 1 m/s', () => {
    const t = analyzeVariables(['ω = 2 rad/s', 'r = 0.5 m', 'v = ω*r']);
    assert.ok(near(bind(t, 'v')?.value, 1));
    assert.equal(bind(t, 'omega')?.display, 'ω');
  });
  test('subscripts: v₀, v_0 and v_{0} are the same symbol', () => {
    const t = analyzeVariables(['v₀ = 3 m/s', 'v_{0} = 3 m/s']);
    assert.equal(t.bindings.filter((b) => b.symbol === 'v_0').length, 1);
    assert.equal(issue(t, 'conflict').length, 0);
  });
  test('Δx and Δt: v = Δx/Δt', () => {
    const t = analyzeVariables(['Δx = 12 m', 'Δt = 4 s', 'v = Δx/Δt']);
    assert.ok(near(bind(t, 'v')?.value, 3));
  });
  test('implicit product "ma" is read as m·a only because both are defined, and the reading is reported', () => {
    const t = analyzeVariables(['m = 2 kg', 'a = 4 m/s^2', 'F = ma']);
    assert.ok(near(bind(t, 'F')?.value, 8));
    assert.equal(issue(t, 'implicit-product').length, 1);
  });
  test('"x = 2 m" with a variable m defined is ambiguous (metres, or 2 times m), never guessed', () => {
    const t = analyzeVariables(['m = 3 kg', 'x = 2 m']);
    assert.equal(bind(t, 'x')?.value, undefined);
    assert.equal(issue(t, 'ambiguous-unit').length, 1);
  });
});

describe('earlier, corrected and conflicting values', () => {
  test('a redefinition with a different value is a conflict; latest-wins is never assumed', () => {
    const t = analyzeVariables(['m = 5 kg', 'm = 4 kg', 'p = m*2']);
    assert.equal(issue(t, 'conflict').length, 1);
    assert.equal(bind(t, 'm')?.value, undefined);
    assert.equal(bind(t, 'p')?.value, undefined);
  });
  test('an explicit correction supersedes the earlier value and keeps the history', () => {
    for (const fix of ['correction: m = 4 kg', 'I meant m = 4 kg', 'm = 4 kg (corrected)']) {
      const t = analyzeVariables(['m = 5 kg', fix, 'p = m*2']);
      assert.equal(issue(t, 'conflict').length, 0, fix);
      assert.ok(near(bind(t, 'm')?.value, 4), fix);
      assert.equal(bind(t, 'm')?.history.length, 2, fix);
    }
  });
  test('the same value written twice (in different units) is not a conflict', () => {
    const t = analyzeVariables(['d = 1.5 km', 'd = 1500 m']);
    assert.equal(issue(t, 'conflict').length, 0);
  });
});

describe('dependencies, cycles, missing information, uncertainty', () => {
  test('a chain is evaluated in dependency order even if written out of order', () => {
    const t = analyzeVariables(['E = 0.5*m*v^2', 'v = 4 m/s', 'm = 2 kg']);
    assert.ok(near(bind(t, 'E')?.value, 16));
    assert.equal(bind(t, 'E')?.unit, 'J');
  });
  test('a circular dependency is reported and nothing in the cycle gets a value', () => {
    const t = analyzeVariables(['a = b + 1', 'b = 2*a']);
    assert.equal(issue(t, 'circular').length, 1);
    assert.equal(bind(t, 'a')?.value, undefined);
    assert.equal(bind(t, 'b')?.value, undefined);
  });
  test('a missing variable is named, and dependents stay without a value', () => {
    const t = analyzeVariables(['m = 2 kg', 'F = m*a', 'W = F*d']);
    const miss = issue(t, 'missing');
    assert.ok(miss.some((i) => i.symbols.includes('a')));
    assert.equal(bind(t, 'W')?.value, undefined);
  });
  test('a low-confidence recognition is not used for a value', () => {
    const t = analyzeVariables([{ text: 'm = 5 kg', confidence: 0.4 }, 'F = m*2']);
    assert.equal(issue(t, 'uncertain').length, 1);
    assert.equal(bind(t, 'F')?.value, undefined);
  });
  test('recognition is kept separate from interpretation: each binding records its source line text and line id', () => {
    const t = analyzeVariables([{ text: 'm = 5 kg', lineId: 'ln_1', page: 2, confidence: 0.95 }]);
    assert.equal(bind(t, 'm')?.source.lineId, 'ln_1');
    assert.equal(bind(t, 'm')?.source.recognized, 'm = 5 kg');
    assert.equal(bind(t, 'm')?.source.page, 2);
  });
});

describe('activation safety', () => {
  test('a trailing "=" is a query only: it never activates anything and gets no delivered value', () => {
    const t = analyzeVariables(['m = 5 kg', 'a = 3 m/s^2', 'F = m*a =']);
    assert.equal(t.activation, 'none');
    assert.ok(t.queries.length === 1);
    assert.equal(t.queries[0]!.delivered, false);
    assert.ok(t.notices.some((n) => /ANSWER/.test(n)));
  });
  test('"ANSWER" lines are not interpreted here (activation belongs to the device layer)', () => {
    const t = analyzeVariables(['m = 5 kg', 'ANSWER']);
    assert.equal(t.activation, 'none');
    assert.equal(t.bindings.length, 1);
  });
  test('bounds: too many lines or too long an expression is refused safely', () => {
    assert.throws(() => analyzeVariables(Array.from({ length: 401 }, (_, i) => `x${i} = ${i}`)), /limit/i);
    const t = analyzeVariables([`y = ${'x+'.repeat(200)}x`]);
    assert.equal(issue(t, 'unreadable').length, 1);
  });
});

describe('recalculation proposals (Agent 11 workflow; proposals only)', () => {
  // d is written in cm: "d = 2 m" beside a mass variable m is genuinely ambiguous (tested below).
  const lines = ['m = 5 kg', 'a = 3 m/s^2', 'F = m*a', 'd = 200 cm', 'W = F*d'];
  test('changing m proposes new F and W, in dependency order, with old and new values', () => {
    const p = proposeRecalculation(lines, { symbol: 'm', text: 'm = 4 kg' });
    assert.equal(p.kind, 'proposal');
    assert.equal(p.modifiesNotebook, false);
    assert.equal(p.delivers, false);
    assert.equal(p.activates, false);
    assert.deepEqual(p.changes.map((c) => c.symbol), ['F', 'W']);
    assert.ok(near(p.changes[0]!.from, 15) && near(p.changes[0]!.to, 12));
    assert.ok(near(p.changes[1]!.from, 30) && near(p.changes[1]!.to, 24));
    assert.deepEqual(p.changes[1]!.because, ['m', 'F']);
  });
  test('unaffected variables are not proposed', () => {
    const p = proposeRecalculation(lines, { symbol: 'd', text: 'd = 300 cm' });
    assert.deepEqual(p.changes.map((c) => c.symbol), ['W']);
  });
  test('a change that creates a cycle or a unit error is blocked, with no values proposed', () => {
    const cyc = proposeRecalculation(lines, { symbol: 'm', text: 'm = W/9' });
    assert.equal(cyc.status, 'blocked');
    assert.equal(cyc.changes.length, 0);
    const unit = proposeRecalculation(lines, { symbol: 'd', text: 'd = 2 kg' });
    assert.equal(unit.status, 'blocked');
  });
  test('an ambiguous unit anywhere in the lines blocks the proposal ("2 m" beside a variable m)', () => {
    const p = proposeRecalculation(['m = 5 kg', 'a = 3 m/s^2', 'F = m*a', 'd = 2 m', 'W = F*d'], { symbol: 'm', text: 'm = 4 kg' });
    assert.equal(p.status, 'blocked');
    assert.ok(p.issues.some((i) => i.kind === 'ambiguous-unit'));
  });
  test('the input lines are never mutated', () => {
    const copy = [...lines];
    proposeRecalculation(lines, { symbol: 'm', text: 'm = 4 kg' });
    assert.deepEqual(lines, copy);
  });
  test('changing a variable that is not defined is refused', () => {
    assert.equal(proposeRecalculation(lines, { symbol: 'q', text: 'q = 1 C' }).status, 'blocked');
  });
});
