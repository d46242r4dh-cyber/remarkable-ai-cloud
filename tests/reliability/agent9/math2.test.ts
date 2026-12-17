// Agent 9 R9.2 C: advanced mathematics correctness against INDEPENDENT expected values (BigInt
// rational oracle and evaluator in support.ts / oracle.ts, closed forms computed here). Realistic
// secondary-school transcriptions; never an expected value taken from the engine under test.
// Requires Agent 3 (claude/gracious-franklin-mu1roc @ 8cf7f09). Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ask } from '../../fixtures/agent9/requests.ts';
import { close, defect, frac, fstr, gen, live, load, needs, property, prng } from './support.ts';
import { evalAt, parseRoots, sameFunction } from './oracle.ts';

const SOLVER = 'src/subjects/math/solver.ts';
const mod = await load(SOLVER);
const solver = mod?.createMathSolver();
type R = { status: string; task: string; answer?: { text: string; approximate?: string }; reason?: string; verification?: { passed: boolean; method?: string }; notices?: string[]; work?: { status: string } };
const analyze = (lines: string[], o: Parameters<typeof ask>[1] = {}): Promise<R> => solver.analyze(ask(lines, o), live());
const num = (t: string) => Number(t.replace(/^[^=]*=\s*/, '').replace('≈', '').trim());
const isExactInt = (r: R, n: number) => r.answer?.text.trim() === String(n);
const rootsOf = (r: R) => (r.answer === undefined ? null : parseRoots(r.answer.text));
const setEq = (got: readonly { n: bigint; d: bigint }[] | null, want: readonly number[]) =>
  got !== null && got.length === want.length && [...want].sort((a, b) => a - b).every((w, i) => [...got].map((g) => Number(g.n) / Number(g.d)).sort((a, b) => a - b)[i] === w);

describe('R9.2 math: the instruction decides the task (solve / simplify / evaluate / factor / expand)', needs(SOLVER), () => {
  test('one quadratic, five instructions, five different correct results', async () => {
    const solve = await analyze(['Solve x^2 - 5x + 6 = 0']);
    assert.ok(setEq(rootsOf(solve), [2, 3]), `solve: ${solve.answer?.text}`);
    const factor = await analyze(['Factor x^2 - 5x + 6']);
    assert.equal(factor.status, 'solved');
    assert.ok(/\(.*\)\s*\(.*\)/.test(factor.answer!.text) && sameFunction(factor.answer!.text, 'x^2 - 5x + 6'), `factor: ${factor.answer?.text}`);
    const expand = await analyze(['Expand (x - 2)(x - 3)']);
    assert.ok(!/\(/.test(expand.answer!.text) && sameFunction(expand.answer!.text, 'x^2 - 5x + 6'), `expand: ${expand.answer?.text}`);
    const simplify = await analyze(['Simplify 4x + 3 - x - 1']);
    assert.ok(sameFunction(simplify.answer!.text, '3x + 2'), `simplify: ${simplify.answer?.text}`);
    const evaluate = await analyze(['Evaluate 2/3 + 5/6 * 3/4']);
    assert.equal(evaluate.answer?.text, '31/24', 'independent: 2/3 + 15/24 = 31/24');
  });

  test('"Explain" and "verify" never produce a different answer from "solve"', async () => {
    const explain = await analyze(['Explain how to solve 2x + 3 = 11']);
    assert.ok(explain.status !== 'solved' || setEq(rootsOf(explain), [4]), explain.answer?.text);
    const verify = await analyze(['Verify that x = 3 solves x^2 - 9 = 0']);
    assert.ok(verify.status !== 'solved' || !/x = -?\d+ or|x = (?!3\b)/.test(verify.answer?.text ?? ''), `verify: ${verify.answer?.text}`);
  });

  // R9.3 CP2: verified FIXED at A3 97f58d7 (identical test, formerly a todo; fails at 8cf7f09/d4ac3ea).
  test('R9-M09: "Solve" an expression with no equals sign is not answered as a simplification', needs(SOLVER), async () => {
    const r = await analyze(['Solve x^2 - 5x']);
    assert.ok(r.status !== 'solved' || r.task !== 'simplify' || (r.notices ?? []).some((n) => /= 0|equals sign|equation/i.test(n)), `solved as ${r.task}: ${r.answer?.text}`);
  });

  test('missing information is refused, never guessed', async () => {
    for (const q of ['Solve for x', 'Solve x + y = 5']) {
      const r = await analyze([q]);
      assert.notEqual(r.status, 'solved', q);
      assert.equal(r.answer, undefined, q);
      assert.ok((r.reason ?? '').length > 10, `${q}: a reason is given`);
    }
  });
});

describe('R9.2 math: exponents, roots and logarithms (exact vs approximate)', needs(SOLVER), () => {
  test('integer and negative exponents are exact: generated a^k and a^-k', () => {
    const rnd = prng(201);
    return (async () => {
      for (let i = 0; i < 20; i++) {
        const a = 2 + Math.floor(rnd() * 8), k = 1 + Math.floor(rnd() * 4);
        const pos = await analyze([`Evaluate ${a}^${k}`]);
        assert.equal(pos.answer?.text, String(a ** k), `${a}^${k}`);
        const neg = await analyze([`Evaluate ${a}^-${k}`]);
        assert.equal(neg.answer?.text, fstr(frac(1, a ** k)), `${a}^-${k}: ${neg.answer?.text}`);
      }
    })();
  });

  test('exact surds are simplified correctly: sqrt(k²·m) = k√m', async () => {
    for (const [k, m] of [[5, 2], [3, 3], [4, 5], [2, 7], [6, 2]] as const) {
      const r = await analyze([`Simplify sqrt(${k * k * m})`]);
      assert.equal(r.answer?.text, `${k}√${m}`, `sqrt(${k * k * m})`);
    }
  });

  // R9.3 CP2: verified FIXED at A3 97f58d7 (identical test, formerly a todo; fails at 8cf7f09/d4ac3ea).
  test('R9-M05 adjacent: exact rational powers and natural logs are not labelled approximate (27^(2/3) = 9, 16^(1/4) = 2, ln(e^2) = 2)', needs(SOLVER), async () => {
    for (const [q, want] of [['Evaluate 27^(2/3)', 9], ['Evaluate 16^(1/4)', 2], ['ln(e^2)', 2]] as const) {
      const r = await analyze([q]);
      assert.ok(isExactInt(r, want), `${q}: ${r.answer?.text}`);
    }
  });

  test('logarithms of exact powers are exact and verified: log_b(b^k) = k, log(10^k) = k', async () => {
    for (const [b, k] of [[2, 5], [3, 4], [5, 3], [10, 3]] as const) {
      const q = b === 10 ? `log(${10 ** k})` : `Evaluate log_${b}(${b ** k})`;
      const r = await analyze([q]);
      assert.ok(r.answer !== undefined && num(r.answer.text) === k, `${q}: ${r.answer?.text}`);
      assert.equal(r.verification?.passed, true, q);
    }
  });

  test('exponential and logarithmic equations: generated b^(x+c) = b^k and log_b(x) = k', async () => {
    const rnd = prng(202);
    for (let i = 0; i < 12; i++) {
      const b = 2 + Math.floor(rnd() * 4), k = 2 + Math.floor(rnd() * 3), c = Math.floor(rnd() * 3);
      const e = await analyze([`Solve ${b}^(x+${c}) = ${b ** k}`]);
      assert.ok(setEq(rootsOf(e), [k - c]), `${b}^(x+${c}) = ${b ** k}: ${e.answer?.text}`);
      const l = await analyze([`Solve log_${b}(x) = ${k}`]);
      assert.ok(setEq(rootsOf(l), [b ** k]), `log_${b}(x) = ${k}: ${l.answer?.text}`);
    }
  });

  test('logarithm domain: zero and negative arguments are undefined, never a number', async () => {
    for (const q of ['Evaluate log(0)', 'Evaluate log_2(-8)', 'Evaluate log(-100)']) {
      const r = await analyze([q]);
      assert.equal(r.status, 'undefined', `${q}: ${r.status} ${r.answer?.text}`);
      assert.equal(r.answer, undefined);
    }
  });
});

describe('R9.2 math: multiple, extraneous and missing solutions', needs(SOLVER), () => {
  test('x² = k² gives exactly ±k (both roots, never one)', async () => {
    for (const k of [1, 4, 7, 12]) {
      const r = await analyze([`Solve x^2 = ${k * k}`]);
      assert.ok(setEq(rootsOf(r), [-k, k]), `x^2 = ${k * k}: ${r.answer?.text}`);
    }
  });

  test('generated radical equations sqrt(x + a) = x − b: the answer is exactly the roots that substitute, extraneous ones are rejected and named', async () => {
    // Construction: pick the true root r and k = r − b ≥ 0, then a = k² − r. The squared quadratic's
    // other root s = 2b + 1 − r is extraneous iff s − b < 0. Expected set computed by substitution.
    const rnd = prng(203);
    let extraneousSeen = 0;
    for (let i = 0; i < 25; i++) {
      const b = Math.floor(rnd() * 5), k = 1 + Math.floor(rnd() * 4), r = b + k, a = k * k - r, s = 2 * b + 1 - r;
      const holds = (x: number) => x + a >= 0 && x - b >= 0 && Math.sqrt(x + a) === x - b;
      const want = [...new Set([r, s].filter(holds))];
      const q = `Solve sqrt(x ${a >= 0 ? '+' : '-'} ${Math.abs(a)}) = x${b === 0 ? '' : ` - ${b}`}`;
      const res = await analyze([q]);
      if (want.length === 0) { assert.ok(res.status !== 'solved' || /no (real )?solution/.test(res.answer?.text ?? ''), q); continue; }
      assert.ok(setEq(rootsOf(res), want), `${q}: got ${res.answer?.text}, independent ${want.join(', ')}`);
      if (!holds(s) && s !== r) { extraneousSeen++; assert.ok((res.notices ?? []).some((n) => new RegExp(`[Ee]xtraneous.*x = ${s}\\b`).test(n)), `${q}: extraneous x = ${s} not named`); }
    }
    assert.ok(extraneousSeen >= 3, `generator exercised the extraneous branch ${extraneousSeen} times`);
  });

  test('rational equations: a solution that makes a denominator zero is rejected', async () => {
    for (const [q, want] of [['Solve x/(x-2) = 2/(x-2)', []], ['Solve 1/(x-1) = 2/(x^2-1)', []], ['Solve 3/(x+1) = 1', [2]], ['Solve x/(x+3) = 2/(x+3) + 1', []]] as const) {
      const r = await analyze([q]);
      if (want.length === 0) assert.match(r.answer?.text ?? r.reason ?? '', /no solution/, q);
      else assert.ok(setEq(rootsOf(r), [...want]), `${q}: ${r.answer?.text}`);
    }
  });

  test('systems: unique, dependent (infinitely many) and inconsistent (none) are distinguished', async () => {
    const rnd = prng(204);
    for (let i = 0; i < 10; i++) {
      const x = Math.floor(rnd() * 11) - 5, y = Math.floor(rnd() * 11) - 5, k = 2 + Math.floor(rnd() * 3);
      const dep = await analyze([`Solve x + y = ${x + y}`, `${k}x + ${k}y = ${k * (x + y)}`]);
      assert.match(dep.answer?.text ?? '', /infinitely many/, `dependent: ${dep.answer?.text}`);
      const inc = await analyze([`Solve x + y = ${x + y}`, `x + y = ${x + y + k}`]);
      assert.match(inc.answer?.text ?? '', /no solution/, `inconsistent: ${inc.answer?.text}`);
    }
    const three = await analyze(['Solve x + y + z = 6', 'x - y = 0', 'z = 2']);
    assert.equal(three.answer?.text, 'x = 2, y = 2, z = 2');
  });

  test('generated linear inequalities ax + b > c: the solution set matches test values, sign flips for a < 0', async () => {
    property('inequality', gen.tuple(gen.nonZeroInt(-6, 6), gen.int(-10, 10), gen.int(-10, 10)), ([a, b, c]) => {
      // checked synchronously below via a recorded list; property() only generates the cases
      cases.push([a, b, c]);
    }, { runs: 25, seed: 205 });
    assert.equal(cases.length, 25, "generator produced the cases");
    for (const [a, b, c] of cases) {
      const r = await analyze([`Solve ${a}x ${b < 0 ? '-' : '+'} ${Math.abs(b)} > ${c}`]);
      const m = /x\s*([<>]=?)\s*(-?\d+(?:\/\d+)?)/.exec(r.answer?.text ?? '');
      assert.ok(m !== null, `${a}x+${b}>${c}: ${r.answer?.text}`);
      const [n, d = '1'] = m[2]!.split('/');
      const bound = Number(n) / Number(d);
      assert.ok(close(bound, (c - b) / a, 1e-9), `bound ${bound} vs ${(c - b) / a}`);
      assert.equal(m[1], a > 0 ? '>' : '<', `direction for a = ${a}`);
      for (const t of [bound - 1.5, bound + 1.5]) assert.equal(a * t + b > c, m[1] === '>' ? t > bound : t < bound, `test value ${t}`);
    }
  });
  const cases: [number, number, number][] = [];
});

describe('R9.2 math: domain and undefined expressions', needs(SOLVER), () => {
  test('generated division by zero, even roots of negatives and tan(90°) are undefined, never numbers', async () => {
    const rnd = prng(206);
    for (let i = 0; i < 10; i++) {
      const a = 1 + Math.floor(rnd() * 20), b = 1 + Math.floor(rnd() * 9);
      for (const q of [`Evaluate ${a}/(${b} - ${b})`, `Evaluate sqrt(-${a})`]) {
        const r = await analyze([q]);
        assert.equal(r.status, 'undefined', `${q}: ${r.status} ${r.answer?.text}`);
      }
    }
    for (const q of ['Evaluate tan(90°)', 'Evaluate tan(270°)']) assert.equal((await analyze([q])).status, 'undefined', q);
  });

  test('a simplification states its excluded values: (x² − 1)/(x − 1) = x + 1, x ≠ 1', async () => {
    const r = await analyze(['Simplify (x^2 - 1)/(x - 1)']);
    assert.match(r.answer?.text ?? '', /x \+ 1/);
    assert.match(r.answer?.text ?? '', /x ≠ 1/);
  });
});

describe('R9.2 math: trigonometry and angle units', needs(SOLVER), () => {
  test('special angles in degrees are exact', async () => {
    for (const [q, want] of [['sin(30°)', '1/2'], ['cos(60°)', '1/2'], ['tan(45°)', '1'], ['sin(90°)', '1'], ['cos(180°)', '-1']] as const) {
      const r = await analyze([`Evaluate ${q}`]);
      assert.equal(r.answer?.text, want, `${q}: ${r.answer?.text}`);
    }
  });

  test('when an angle without a unit is read as radians, the answer SAYS so', async () => {
    const r = await analyze(['Evaluate sin(30)']);
    if (r.status === 'solved' && close(num(r.answer!.text), Math.sin(30), 1e-6)) assert.ok((r.notices ?? []).some((n) => /radian/i.test(n)), 'radian assumption visible');
  });

  // R9.3 CP2: verified FIXED at A3 97f58d7 (identical test, formerly a todo; fails at 8cf7f09/d4ac3ea).
  test('R9-M07: an angle written with the word "degrees" is evaluated in degrees (sin 30 degrees = 1/2)', needs(SOLVER), async () => {
    for (const q of ['Find sin 30 degrees', 'Evaluate cos 60 degrees']) {
      const r = await analyze([q]);
      assert.ok(r.status !== 'solved' || close(num(r.answer?.text ?? 'NaN'), 0.5, 1e-9) || r.answer?.text === '1/2', `${q}: ${r.answer?.text} (a radian value marked verified)`);
    }
  });

  test('trigonometric equations list every solution in the stated interval and each substitutes', async () => {
    const r = await analyze(['Solve sin(x) = 0.5']);
    const xs = [...(r.answer?.text ?? '').matchAll(/x = (-?\d+)°/g)].map((m) => Number(m[1]));
    assert.deepEqual(xs.sort((a, b) => a - b), [30, 150], r.answer?.text);
    for (const x of xs) assert.ok(close(Math.sin((x * Math.PI) / 180), 0.5, 1e-12));
    assert.ok((r.notices ?? []).some((n) => /interval|0° ≤ x < 360°/.test(n)), 'assumed interval stated');
  });
});

describe('R9.2 math: functions, graphs and student working', needs(SOLVER), () => {
  test('generated lines y = mx + c: slope and intercepts match the closed form', async () => {
    const rnd = prng(207);
    for (let i = 0; i < 12; i++) {
      const m = Math.floor(rnd() * 13) - 6 || 2, c = Math.floor(rnd() * 21) - 10;
      const r = await analyze([`Find the gradient of y = ${m}x ${c < 0 ? '-' : '+'} ${Math.abs(c)}`]);
      assert.match(r.answer?.text ?? '', new RegExp(`slope ${m}\\b`), `${m}, ${c}: ${r.answer?.text}`);
      assert.match(r.answer?.text ?? '', new RegExp(`y-intercept \\(0, ${c}\\)`));
      const xi = frac(-c, m);
      assert.ok((r.answer?.text ?? '').includes(`x-intercept (${fstr(xi)}, 0)`), `x-intercept ${fstr(xi)}: ${r.answer?.text}`);
      assert.equal(evalAt(`${m}x + ${c}`, xi).n, 0n, 'oracle: the x-intercept is a zero');
    }
  });

  test('generated linear working: the correct derivation is "correct"; a single injected slip is "incorrect"', async () => {
    const rnd = prng(208);
    for (let i = 0; i < 15; i++) {
      const a = 2 + Math.floor(rnd() * 7), x = Math.floor(rnd() * 19) - 9, b = Math.floor(rnd() * 21) - 10, c = a * x + b, slip = 1 + Math.floor(rnd() * 3);
      const eq = `${a}x ${b < 0 ? '-' : '+'} ${Math.abs(b)} = ${c}`;
      const good = await analyze([`Solve ${eq}`, `${a}x = ${c - b}`, `x = ${x}`], { mode: 'check-my-work' });
      assert.equal(good.work?.status, 'correct', `${eq}: correct working judged ${good.work?.status}`);
      const bad = await analyze([`Solve ${eq}`, `${a}x = ${c - b + slip}`, `x = ${fstr(frac(c - b + slip, a))}`], { mode: 'check-my-work' });
      assert.equal(bad.work?.status, 'incorrect', `${eq} with slip ${slip}: judged ${bad.work?.status}`);
    }
  });

  test('function notation and substitution requests are refused with a reason (unsupported, never guessed)', async () => {
    for (const q of ['f(x) = 2x + 3. Find f(4)', 'Evaluate x^2 - 5x + 6 when x = 4']) {
      const r = await analyze([q]);
      // Independent values would be 11 and 2; any solved answer must equal them.
      if (r.status === 'solved') assert.ok([11, 2].includes(num(r.answer!.text)), `${q}: ${r.answer?.text}`);
      else assert.ok((r.reason ?? '').length > 10, q);
    }
  });
});
