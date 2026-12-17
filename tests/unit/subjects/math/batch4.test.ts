// Agent 3 Batch 4: regression tests for reviewer findings re-reported against d4ac3ea
// (Agent 9 R9.2, Agent 6 S4). Each block keeps the reviewer's acceptance assertion and adds
// adjacent edge cases. Expected values are worked by hand, never taken from the engine.
// Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';
import type { StudyMode } from '../../../../src/contracts/index.ts';

const m = createMathSolver();
const analyze = (lines: string[], mode: StudyMode = 'full-explanation') => m.analyze(request(lines, { mode, hintsFirst: false }), signal());
const solve = (lines: string[], mode: StudyMode = 'full-explanation') => m.solve(request(lines, { mode, hintsFirst: false }), signal());
const text = (r: { sections: readonly { heading: string; text: string }[] }) => r.sections.map((s) => `${s.heading}: ${s.text}`).join('\n');

describe('S6-F07r: system outcomes report the check that was actually performed', () => {
  test('reviewer assertion: no-solution / infinite systems do not claim substitution', async () => {
    for (const lines of [['Solve the system', 'x + y = 2', 'x + y = 3'], ['Solve the system', 'x + y = 2', '2x + 2y = 4'], ['x + y = 2', 'x + y = 3'], ['x + y = 2', '2x + 2y = 4']]) {
      const r = await solve(lines);
      const v = r.sections.find((s) => /verif/i.test(s.heading))?.text ?? '';
      assert.ok(!(r.verified === true && /substitution into every/i.test(v)), `${lines.join('; ')}: ${v}`);
    }
  });

  test('no solution: a combination of the ORIGINAL equations gives 0 = non-zero', async () => {
    // (x + y = 2) − (x + y = 3) gives 0 = −1.
    const r = await analyze(['x + y = 2', 'x + y = 3']);
    assert.equal(r.answer?.text, 'no solution');
    assert.match(r.verification!.method, /contradiction|combination/i);
    assert.equal(r.verification!.passed, true);
    assert.match(r.verification!.detail, /0 = (-|−)?1|0 = 1/);
  });

  test('infinitely many: two distinct solutions are substituted into every original equation', async () => {
    // x + y = 2 and 2x + 2y = 4: (2, 0) and (1, 1) both satisfy both.
    const r = await analyze(['x + y = 2', '2x + 2y = 4']);
    assert.equal(r.answer?.text, 'infinitely many solutions');
    assert.equal(r.verification!.passed, true);
    assert.match(r.verification!.detail, /two different solutions/i);
    // 3-variable dependent system: x + y + z = 1, 2x + 2y + 2z = 2, x − y = 0.
    const r3 = await analyze(['x + y + z = 1', '2x + 2y + 2z = 2', 'x - y = 0']);
    assert.equal(r3.answer?.text, 'infinitely many solutions');
    assert.equal(r3.verification!.passed, true);
  });

  test('unique solution still substitutes (x = 2, y = 1)', async () => {
    const r = await analyze(['x + y = 3', 'x - y = 1']);
    assert.equal(r.answer?.text, 'x = 2, y = 1');
    assert.match(r.verification!.method, /Substitution/);
    assert.match(r.verification!.detail, /\(1\): 3 = 3/);
  });

  test('a 3-equation inconsistent system finds the certificate', async () => {
    // (1) + (2) − (3): (x+y) + (y+z) − (x+2y+z) = 0, constants 1 + 1 − 5 = −3.
    const r = await analyze(['x + y = 1', 'y + z = 1', 'x + 2y + z = 5']);
    assert.equal(r.answer?.text, 'no solution');
    assert.equal(r.verification!.passed, true);
  });
});

describe('R9-M09: "Solve" an expression without "=" asks instead of guessing', () => {
  test('Solve x^2 − 5x is ambiguous; the equation form is solved', async () => {
    const a = await analyze(['Solve x^2 - 5x']);
    assert.equal(a.status, 'ambiguous');
    assert.match(a.reason ?? '', /= 0/);
    const b = await analyze(['Solve x^2 - 5x = 0']);
    assert.match(b.answer?.text ?? '', /x = 0.*x = 5/);
  });
  test('simplify / factor of an expression are unaffected', async () => {
    assert.equal((await analyze(['Factor x^2 - 5x'])).status, 'solved');
    assert.equal((await analyze(['Simplify 2x + 3x'])).status, 'solved');
  });
});

describe('R9-M05 adjacent: ln of a power of e is exact', () => {
  for (const [q, v] of [['ln(e^2)', '2'], ['ln(e)', '1'], ['ln(e^(1/2))', '1/2'], ['ln(e^(-3))', '-3']] as const) {
    test(`${q} = ${v} exactly`, async () => {
      const r = await analyze([`Evaluate ${q}`]);
      assert.equal(r.status, 'solved');
      assert.match(r.answer!.text.replace('−', '-'), new RegExp(`(^|= )${v.replace('/', '\\/')}$`));
      assert.ok(!r.answer!.text.includes('≈'));
    });
  }
});

describe('R9-M07: the word "degrees" marks an angle', () => {
  test('sin 30 degrees = 1/2, cos 60 deg = 1/2', async () => {
    assert.match((await analyze(['Find sin 30 degrees'])).answer?.text ?? '', /1\/2$/);
    assert.match((await analyze(['Evaluate cos 60 deg'])).answer?.text ?? '', /1\/2$/);
  });
  test('"degrees Celsius" is not an angle', async () => {
    const r = await analyze(['Find sin 30 degrees celsius']);
    assert.ok(!/= 1\/2$/.test(r.answer?.text ?? ''));
  });
});

describe('S6-F16: limits at scientific-notation targets', () => {
  test('lim x→1e3 of x^2 = 1000000; lim x→1e-2 of x = 1/100', async () => {
    assert.match((await analyze(['lim x->1e3 x^2'])).answer?.text ?? '', /1000000/);
    assert.match((await analyze(['lim x->1e-2 x'])).answer?.text ?? '', /1\/100/);
  });
  test('an exponent beyond the supported range is refused', async () => {
    const r = await analyze(['lim x->1e40 x']);
    assert.notEqual(r.status, 'solved');
  });
});

describe('S6-F17: printed derivatives are re-read and bracketed', () => {
  test('d/dx sqrt(x) prints with a bracketed denominator', async () => {
    const r = await analyze(['Differentiate sqrt(x)']);
    assert.match(r.answer?.text ?? '', /1\/\(2√\(x\)\)/);
    assert.match(r.verification!.detail, /re-read and agrees/);
  });
  test('d/dx 1/x = −1/x^2', async () => {
    const r = await analyze(['Differentiate 1/x']);
    assert.match(r.answer?.text ?? '', /-1\/\(?x\^2\)?/);
  });
});

describe('S6-F12: an abort issued after solve() is called is honoured', () => {
  test('reviewer assertion: late abort rejects with the reason', async () => {
    const c = new AbortController(); const reason = new Error('synthetic late abort');
    const p = m.solve(request(['Solve x^2 - 5x + 6 = 0'], { mode: 'full-explanation', hintsFirst: false }), c.signal);
    c.abort(reason);
    await assert.rejects(p, (e) => e === reason);
  });
  test('without an abort the same request still answers', async () => {
    const r = await solve(['Solve x^2 - 5x + 6 = 0']);
    assert.match(text(r), /x = 2/);
  });
});
