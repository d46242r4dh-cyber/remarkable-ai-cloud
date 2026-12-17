// Agent 9 R9.1 F: independent functional reliability of Agent 3's mathematics engine.
// Expected values come from Agent 9's own exact oracle (support.ts / oracle.ts), never from the
// engine. Generated inputs are seeded and bounded; a failure prints the seed and a minimal case.
// Synthetic problems only. Requires Agent 3 (claude/gracious-franklin-mu1roc @ fd1e42a or later).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ask } from '../../fixtures/agent9/requests.ts';
import { defect, fadd, fdiv, fmul, frac, fstr, fsub, gen, live, load, needs, property } from './support.ts';
import { evalAt, parseRoots, sameFunction } from './oracle.ts';

const SOLVER = 'src/subjects/math/solver.ts';
const mod = await load(SOLVER);
const solver = mod?.createMathSolver();
type R = { status: string; task: string; answer?: { text: string; approximate?: string }; work?: { status: string; findings: { kind: string }[] }; verification?: { passed: boolean; detail: string }; graphs: { series: { points: [number, number][] }[] }[]; reason?: string };
const analyze = (lines: string[], o: Parameters<typeof ask>[1] = {}): Promise<R> => solver.analyze(ask(lines, o), live());
const solve = (lines: string[], o: Parameters<typeof ask>[1] = {}) => solver.solve(ask(lines, o), live());

describe('R9 math: exact arithmetic against an independent rational oracle', needs(SOLVER), () => {
  test('generated fraction arithmetic (+ − × ÷ with negatives) gives the oracle value', async () => {
    const g = gen.tuple(gen.int(-12, 12), gen.nonZeroInt(1, 12), gen.oneOf(['+', '-', '*', '/']), gen.int(-12, 12), gen.nonZeroInt(1, 12));
    // Pre-sample deterministically, evaluate the engine, then check with property() for shrinking.
    const answers = new Map<string, R>();
    const key = (v: [number, number, string, number, number]) => `(${v[0]}/${v[1]}) ${v[2]} (${v[3]}/${v[4]})`;
    const expect = (v: [number, number, string, number, number]) => {
      const a = frac(v[0], v[1]), b = frac(v[3], v[4]);
      if (v[2] === '/' && b.n === 0n) return null;
      return v[2] === '+' ? fadd(a, b) : v[2] === '-' ? fsub(a, b) : v[2] === '*' ? fmul(a, b) : fdiv(a, b);
    };
    const runs = 150;
    // Warm the cache for the cases property() will visit first (shrinks are evaluated lazily below).
    const { prng } = await import('./support.ts');
    const rnd = prng(0x9e3779b9);
    for (let i = 0; i < runs; i++) { const v = g.sample(rnd); answers.set(key(v), await analyze([key(v)])); }
    let checked = 0;
    property('fraction arithmetic', g, (v) => {
      const r = answers.get(key(v));
      if (r === undefined) return true; // shrink candidate not pre-evaluated: skip (bounded)
      checked++;
      const e = expect(v);
      if (e === null) { assert.equal(r.status, 'undefined', key(v)); return; }
      assert.equal(r.status, 'solved', `${key(v)}: ${r.reason ?? ''}`);
      assert.equal(r.answer?.text, fstr(e), key(v));
    }, { runs, seed: 0x9e3779b9 });
    assert.ok(checked >= runs);
  });

  test('decimals are exact (0.1 + 0.2 = 3/10) and equivalent fraction forms give one answer', async () => {
    assert.equal((await analyze(['0.1 + 0.2'])).answer?.text, '3/10');
    const forms = ['2/4', '3/6', '50/100', '0.5', '1/2'];
    const texts = new Set<string>();
    for (const f of forms) texts.add((await analyze([f])).answer!.text);
    assert.deepEqual([...texts], ['1/2']);
  });

  test('order of operations, unary minus and right-associative powers', async () => {
    const cases: [string, string][] = [['3 + 4 * 2', '11'], ['-2^2', '-4'], ['(-2)^2', '4'], ['2^3^2', '512'], ['10 - 2 - 3', '5'], ['12 / 3 / 2', '2'], ['8 ÷ 2 × 4', '16'], ['2(3+4)', '14'], ['-0.5 - -0.25', '-1/4']];
    for (const [q, a] of cases) assert.equal((await analyze([q])).answer?.text, a, q);
  });

  test('domain restrictions are reported as undefined, never as a number', async () => {
    for (const q of ['1/0', 'sqrt(-4)', 'ln(0)', 'tan(90°)', '(-8)^(1/3)', '0^(-1)']) {
      const r = await analyze([q]);
      assert.equal(r.status, 'undefined', `${q} → ${r.status} ${r.answer?.text ?? ''}`);
      assert.equal(r.answer, undefined, q);
    }
  });

  test('inverse operations are consistent: (a × b) ÷ b = a, (a + b) − b = a', async () => {
    const g = gen.tuple(gen.int(-40, 40), gen.nonZeroInt(-9, 9));
    const { prng } = await import('./support.ts');
    const rnd = prng(7);
    for (let i = 0; i < 40; i++) {
      const [a, b] = g.sample(rnd);
      assert.equal((await analyze([`(${a} * ${b}) / ${b}`])).answer?.text, String(a));
      assert.equal((await analyze([`(${a} + ${b}) - ${b}`])).answer?.text, String(a));
    }
  });
});

describe('R9 math: equations verified by substitution with the independent oracle', needs(SOLVER), () => {
  test('generated linear equations ax + b = cx + d: the reported root satisfies the equation', async () => {
    const { prng } = await import('./support.ts');
    const rnd = prng(101);
    const g = gen.tuple(gen.nonZeroInt(-9, 9), gen.int(-20, 20), gen.int(-9, 9), gen.int(-20, 20));
    for (let i = 0; i < 60; i++) {
      const [a, b, c, d] = g.sample(rnd);
      const q = `Solve ${a}x + ${b} = ${c}x + ${d}`.replace(/\+ -/g, '- ');
      const r = await analyze([q]);
      if (a === c) { assert.match(r.answer?.text ?? '', b === d ? /every value/ : /no solution/, q); continue; }
      const roots = parseRoots(r.answer?.text ?? '');
      assert.ok(roots !== null && roots.length === 1, `${q} → ${r.answer?.text}`);
      const x = roots![0]!;
      const lhs = evalAt(`${a}x + ${b}`.replace(/\+ -/g, '- '), x), rhs = evalAt(`${c}x + ${d}`.replace(/\+ -/g, '- '), x);
      assert.deepEqual(lhs, rhs, `${q}: x = ${fstr(x)} does not satisfy the equation`);
      assert.deepEqual(x, frac(d - b, a - c));
    }
  });

  test('generated quadratics k(x − r)(x − s) = 0 with integer roots: exactly the roots, each substitutes to 0', async () => {
    const { prng } = await import('./support.ts');
    const rnd = prng(202);
    const g = gen.tuple(gen.nonZeroInt(-3, 3), gen.int(-9, 9), gen.int(-9, 9));
    for (let i = 0; i < 50; i++) {
      const [k, r1, r2] = g.sample(rnd);
      const b = -k * (r1 + r2), c = k * r1 * r2;
      const poly = `${k}x^2 + ${b}x + ${c}`.replace(/\+ -/g, '- ');
      const res = await analyze([`Solve ${poly} = 0`]);
      const roots = parseRoots(res.answer?.text ?? '');
      assert.ok(roots !== null, `${poly} → ${res.answer?.text}`);
      const want = [...new Set([r1, r2])].sort((p, q) => p - q).map((v) => fstr(frac(v)));
      assert.deepEqual(roots!.map(fstr).sort((p, q) => Number(p) - Number(q)), want, poly);
      for (const x of roots!) assert.equal(evalAt(poly, x).n, 0n, `${poly} at ${fstr(x)}`);
    }
  });

  test('a quadratic with negative discriminant reports no real solutions', async () => {
    assert.match((await analyze(['Solve x^2 + 1 = 0'])).answer?.text ?? '', /no real solutions/);
  });

  test('2×2 linear systems: the reported pair satisfies both equations', async () => {
    const { prng } = await import('./support.ts');
    const rnd = prng(303);
    const g = gen.tuple(gen.int(-5, 5), gen.int(-5, 5), gen.nonZeroInt(-4, 4), gen.nonZeroInt(-4, 4), gen.nonZeroInt(-4, 4), gen.nonZeroInt(-4, 4));
    let solved = 0;
    for (let i = 0; i < 30; i++) {
      const [x, y, a, b, c, d] = g.sample(rnd);
      if (a * d - b * c === 0) continue;
      const e1 = `${a}x + ${b}y = ${a * x + b * y}`.replace(/\+ -/g, '- '), e2 = `${c}x + ${d}y = ${c * x + d * y}`.replace(/\+ -/g, '- ');
      const r = await analyze(['Solve the system', e1, e2]);
      assert.equal(r.answer?.text, `x = ${x}, y = ${y}`, `${e1}; ${e2}`);
      solved++;
    }
    assert.ok(solved >= 20);
  });
});

describe('R9 math: factoring and expansion agree with the original polynomial', needs(SOLVER), () => {
  test('generated products (px + q)(rx + s): factor answer expands back to the polynomial', async () => {
    const { prng } = await import('./support.ts');
    const rnd = prng(404);
    const g = gen.tuple(gen.int(1, 4), gen.nonZeroInt(-7, 7), gen.int(1, 4), gen.nonZeroInt(-7, 7));
    for (let i = 0; i < 40; i++) {
      const [p, q, r, s] = g.sample(rnd);
      const A = p * r, B = p * s + q * r, C = q * s;
      if (B === 0) continue;
      const poly = `${A}x^2 + ${B}x + ${C}`.replace(/\+ -/g, '- ');
      const res = await analyze([`Factor ${poly}`]);
      assert.equal(res.status, 'solved', `${poly}: ${res.reason}`);
      assert.ok(sameFunction(res.answer!.text, poly), `Factor ${poly} → ${res.answer!.text} does not expand back`);
    }
  });

  test('expand gives an expression equal to the product at every sample point', async () => {
    const r = await analyze(['Expand (x - 2)(x + 5)']);
    assert.ok(sameFunction(r.answer!.text, '(x - 2)(x + 5)'));
  });
});

describe('R9 math: graphs and functions', needs(SOLVER), () => {
  test('every plotted point of y = f(x) satisfies the defining equation', async () => {
    for (const f of ['x^2 - 4', '2x + 1', '-x^2 + 3x - 2']) {
      const r = await analyze([`Graph y = ${f}`]);
      assert.ok(r.graphs.length >= 1, `no graph for ${f}`);
      for (const s of r.graphs[0]!.series) for (const [x, y] of s.points) {
        const exact = evalAt(f, frac(Math.round(x * 1000), 1000));
        assert.ok(Math.abs(Number(exact.n) / Number(exact.d) - y) < 1e-6, `${f}: (${x}, ${y})`);
      }
    }
  });
});

describe('R9 math: student work verification', needs(SOLVER), () => {
  test('a correct derivation is marked correct and an arithmetic slip is marked incorrect', async () => {
    assert.equal((await analyze(['Solve 3x = 12', 'x = 4'])).work?.status, 'correct');
    const wrong = await analyze(['Solve 2x + 3 = 11', '2x = 14', 'x = 7']);
    assert.equal(wrong.work?.status, 'incorrect');
    assert.equal((await analyze(['2/3 + 1/4 = 3/7'])).work?.status, 'incorrect', 'adding numerators and denominators is caught');
  });

  test('an incomplete final answer (one of two roots) is not accepted as correct', async () => {
    const r = await analyze(['Solve x^2 - 5x + 6 = 0', 'x = 2']);
    assert.equal(r.work?.status, 'incorrect');
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-M01: a wrong final answer on an unreadable line is never reported "correct"', needs(SOLVER), async () => {
    // "x = 2 or x = 4" uses the same "or" format the engine itself prints for two roots.
    const r = await analyze(['Solve x^2 - 5x + 6 = 0', '(x - 2)(x - 3) = 0', 'x = 2 or x = 4'], { mode: 'check-my-work' });
    assert.notEqual(r.work?.status, 'correct', 'the wrong final answer x = 4 was skipped and the work marked correct');
    const out = await solve(['Solve x^2 - 5x + 6 = 0', '(x - 2)(x - 3) = 0', 'x = 2 or x = 4'], { mode: 'check-my-work' });
    assert.ok(!out.sections.some((s: { text: string }) => /Your work is correct/.test(s.text)));
  });

  // Re-verification of Agent 5's BRANCH-REVIEW hints-first finding (owner: Agent 3). Functional
  // study-mode policy check only; answer-leak security tests are Agent 6's.
  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('A5 finding (hints-first): when the correction is withheld, the correct value is not stated elsewhere', needs(SOLVER), async () => {
    const out = await solve(['2x+3=11', '2x=8', 'x=3'], { mode: 'tutor', hintsFirst: true });
    const text = out.sections.map((s: { text: string }) => s.text).join('\n');
    assert.match(text, /withheld/, 'precondition: the correction is withheld');
    assert.doesNotMatch(text, /should be 4\b|x\s*=\s*4\b/, 'the withheld value 4 is printed in the "Why" line');
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-M02: a student answer line "x = 2 or x = 4" under a question is checked, not ignored', needs(SOLVER), async () => {
    const r = await analyze(['Solve x^2 - 5x + 6 = 0', 'x = 2 or x = 4']);
    assert.equal(r.work?.status, 'incorrect', `status ${r.status}/${r.task}: the student's wrong answer was not checked`);
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-M03: "Simplify 2x + 3x = 6x" checks the simplification instead of solving for x', needs(SOLVER), async () => {
    const r = await analyze(['Simplify 2x + 3x = 6x']);
    assert.notEqual(r.answer?.text, 'x = 0', 'the request to simplify was answered as an equation');
  });
});

describe('R9 math: reporting consistency', needs(SOLVER), () => {
  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-M04: verification text for "no solution" does not claim both sides are identical', needs(SOLVER), async () => {
    const r = await analyze(['Solve 0x = 5']);
    assert.match(r.answer?.text ?? '', /no solution/);
    assert.doesNotMatch(r.verification?.detail ?? '', /same polynomial/);
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('R9-M05: an exact cube root (8^(1/3) = 2) is not labelled approximate', needs(SOLVER), async () => {
    assert.equal((await analyze(['8^(1/3)'])).answer?.text, '2');
  });

  // R9.2 CP6: verified FIXED at A2 43cd500 / A3 d4ac3ea / A4 eedd9f5 (identical test, formerly a todo; fails on older heads).
  test('A5 finding (arithmetic ending in "="): "1/2 + 1/3 =" is answered', needs(SOLVER), async () => {
    const r = await analyze(['1/2 + 1/3 =']);
    assert.equal(r.answer?.text, '5/6', `${r.status}: ${r.reason ?? ''}`);
  });

  test('unsupported notation is refused with a reason, never guessed', async () => {
    for (const q of ['Solve |x - 2| = 5', '1e3 + 1', '3 1/2 + 1', '6 ÷ 2(1+2)']) {
      const r = await analyze([q]);
      assert.ok(['unsupported', 'ambiguous'].includes(r.status), `${q} → ${r.status} ${r.answer?.text ?? ''}`);
      assert.ok((r.reason ?? '').length > 0);
      assert.equal(r.answer, undefined);
    }
  });

  test('repeated analysis of the same request gives identical results (determinism)', async () => {
    for (const q of ['Solve x^2 - 5x + 6 = 0', 'Factor 6x^2 + 5x - 21', 'Differentiate x^3 + 2x', 'Integrate 3x^2 from 0 to 2']) {
      const a = JSON.stringify(await solve([q])), b = JSON.stringify(await solve([q]));
      assert.equal(a, b, q);
    }
  });

  test('supported calculus: derivative and definite integral of a polynomial', async () => {
    assert.match((await analyze(['Differentiate x^3 + 2x'])).answer?.text ?? '', /3x\^2 \+ 2/);
    assert.equal((await analyze(['Integrate 3x^2 from 0 to 2'])).answer?.text, '8');
  });

  test('exact trigonometry for special angles', async () => {
    const cases: [string, string][] = [['sin(30°)', '1/2'], ['cos(60°)', '1/2'], ['tan(45°)', '1'], ['cos(pi)', '-1'], ['sin(30°) + cos(60°)', '1']];
    for (const [q, a] of cases) assert.equal((await analyze([q])).answer?.text, a, q);
  });
});
