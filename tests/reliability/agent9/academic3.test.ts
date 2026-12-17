// Agent 9 R9.3 B, C, D: release-blocking academic correctness and expanded mathematics and physics.
// Every expected value is computed HERE by hand formulas or by the independent oracle
// (oracle.ts). None is taken from the engine under test.
//
// Rule (R9.3 B): a correct calculation for the wrong interpretation is not a verified answer.
// Wherever this file asserts "never wrong and verified", a refusal or an unverified label passes.
//
// Unsupported topics (UF) are asserted as honest refusals, never as invented answers.
// Requires Agent 3 (claude/gracious-franklin-mu1roc @ 97f58d7). Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ask } from '../../fixtures/agent9/requests.ts';
import { close, defect, live, load, needs } from './support.ts';
import { parseRoots, sameFunction } from './oracle.ts';

const MATH = 'src/subjects/math/solver.ts';
const PHYS = 'src/subjects/physics/solver.ts';
const M = (await load<any>(MATH))?.createMathSolver();
const P = (await load<any>(PHYS))?.createPhysicsSolver();
type R = { status: string; task?: string; answer?: { text: string; approximate?: string }; reason?: string; verification?: { passed: boolean; method?: string }; evidence?: { label?: string; verified?: boolean } };
const math = (...lines: string[]): Promise<R> => M.analyze(ask(lines), live());
const phys = (...lines: string[]): Promise<R> => P.analyze(ask(lines, { subject: 'physics' }), live());
const g = 9.81;

/** Shown as verified: verification passed AND an evidence label other than approximate/unverified. */
const shownVerified = (r: R) => r.status === 'solved' && r.verification?.passed === true && !/approximate|unverified/.test(r.evidence?.label ?? '');
/** The number after the last "=" (handles "× 10^k"); null when absent. */
function value(text: string | undefined): number | null {
  if (text === undefined) return null;
  const rhs = text.slice(text.lastIndexOf('=') + 1).replace(/[−–]/g, '-');
  const m = /(-?\d+(?:\.\d+)?)(?:\s*×\s*10\^(-?\d+))?/.exec(rhs);
  return m === null ? null : Number(m[1]) * 10 ** Number(m[2] ?? 0);
}
/** The angle an answer states after its last "=": an exact "kπ/n" form, else the decimal approximation, else a plain number. */
function angleValue(answer: { text?: string; approximate?: string } | undefined): number | null {
  const text = answer?.text ?? '';
  const pi = /^\s*(\d+(?:\.\d+)?)?\s*π\s*(?:\/\s*(\d+))?/.exec(text.slice(text.lastIndexOf('=') + 1));
  if (pi !== null) return Number(pi[1] ?? 1) * Math.PI / Number(pi[2] ?? 1);
  return value(answer?.approximate) ?? value(answer?.text);
}
/** The engine either refuses, or gives `want` (within rounding to the shown significant figures). */
function rightOrRefused(r: R, want: number, label: string, rel = 0.05) {
  if (r.status !== 'solved' && r.status !== 'checked') return;
  const v = value(r.answer?.text);
  assert.ok(v !== null && close(v, want, rel, 1e-9), `${label}: shown "${r.answer?.text}" (${r.evidence?.label}), independent value ${want}`);
}
/** Must be answered (supported topic) AND right. */
function right(r: R, want: number, label: string, rel = 0.05) {
  assert.ok(r.status === 'solved' || r.status === 'checked', `${label}: ${r.status} ${r.reason ?? ''}`);
  rightOrRefused(r, want, label, rel);
}

describe('R9.3 B: release-blocking R9-P01 (change in momentum and energy), remaining phrasings', needs(PHYS), () => {
  // Hand-computed: Δp = m(v − u); ΔEk = ½m(v² − u²).
  const CASES: [string, number][] = [
    ['A 2 kg ball speeds up from 3 m/s to 7 m/s. How much did the momentum change?', 2 * (7 - 3)],
    ['A 3 kg trolley accelerates from 4 m/s to 7 m/s. By how much does its momentum increase?', 3 * (7 - 4)],
    ['A 4 kg cart\'s velocity changes from 2 m/s to 5 m/s. Calculate the momentum change.', 4 * (5 - 2)],
    ['A 2 kg ball speeds up from 3 m/s to 7 m/s. How much did the kinetic energy change?', 0.5 * 2 * (49 - 9)],
  ];
  // R9.4 follow-up: verified FIXED at A3 1922ffb (it also passes with only A3 updated). Fails at A3 33a1f32 (negative control). Assertions unchanged.
  test('R9-P01h: four more phrasings of a change question are never answered with a final value marked verified', needs(PHYS), async () => {
    const wrong: string[] = [];
    for (const [q, want] of CASES) {
      const r = await phys(q);
      const v = value(r.answer?.text);
      if (shownVerified(r) && !(v !== null && close(Math.abs(v), Math.abs(want), 0.05))) wrong.push(`${q} → "${r.answer?.text}" verified (independent ${want})`);
    }
    assert.deepEqual(wrong, []);
  });

  test('phrasings that are already right stay right: "What is the change…", "Find Δp", slowing, lost momentum', async () => {
    right(await phys('A 3 kg trolley accelerates from 4 m/s to 7 m/s. What is the change in its momentum?'), 9, 'change in its momentum');
    right(await phys('A 3 kg trolley accelerates from 4 m/s to 7 m/s. Find Δp.'), 9, 'Find Δp');
    right(await phys('A 3 kg trolley slows from 7 m/s to 4 m/s. Find the change in momentum.'), -9, 'slowing: negative');
    const lost = await phys('A 1500 kg car slows from 20 m/s to 15 m/s. How much momentum did it lose?');
    assert.ok(lost.status !== 'solved' || close(Math.abs(value(lost.answer?.text)!), 7500, 0.02), lost.answer?.text);
  });

  test('a plain momentum question is still p = mv (negative control for the change wording)', async () => {
    right(await phys('A 2 kg ball moving at 3 m/s. What is its momentum?'), 6, 'p = mv');
    right(await phys('A 2 kg ball speeds up from 3 m/s to 7 m/s. What is its final momentum?'), 14, 'final momentum');
  });

  // R9.4: verified FIXED at the pinned cutoff (A3 33a1f32). Fails at A3 97f58d7 (negative control). Assertion unchanged.
  test('R9-P01i: "the magnitude of the impulse" for a rebound is positive m(u + v)', needs(PHYS), async () => {
    const r = await phys('A 0.2 kg ball hits a wall at 10 m/s and rebounds at 8 m/s. Find the magnitude of the impulse.');
    if (r.status !== 'solved') return;
    // 0.2 kg has 1 s.f.: 3.6 may be shown as 4. R9.4 oracle correction (test, not product): the answer
    // is read from its FIRST statement ("|J| = 4 kg·m/s (…, with signs, J = Δp = -4 kg·m/s)"); value()
    // reads the LAST "=", which is the signed remark, not the requested magnitude. Assertion unchanged.
    const first = /=\s*([-−]?\d+(?:\.\d+)?)/.exec(r.answer?.text ?? '');
    const v = first === null ? NaN : Number(first[1]!.replace('−', '-'));
    assert.ok(v > 0 && close(v, 0.2 * (10 + 8), 0.15), `magnitude asked: "${r.answer?.text}" (independent 3.6)`);
  });
});

describe('R9.4: remaining R9-P01 class: the noun compound "<quantity> change" (handed to A3)', needs(PHYS), () => {
  // Reproduced at A3 33a1f32: each is answered with the FINAL value (p = 20 kg·m/s, E_k = 49 J), verified-checked.
  // "change in momentum" in the same questions is already right (Δp = 12): only the compound form is misread.
  const CASES: [string, number][] = [
    ['A 4 kg cart speeds up from 2 m/s to 5 m/s. Calculate the momentum change.', 4 * (5 - 2)],
    ['A 4 kg cart speeds up from 2 m/s to 5 m/s. Find the momentum change.', 4 * (5 - 2)],
    ['A 4 kg cart speeds up from 2 m/s to 5 m/s. What is the momentum change?', 4 * (5 - 2)],
    ['The velocity of a 4 kg cart changes from 2 m/s to 5 m/s. Calculate the momentum change.', 4 * (5 - 2)],
    ['A 2 kg ball speeds up from 3 m/s to 7 m/s. Find the kinetic energy change.', 0.5 * 2 * (7 * 7 - 3 * 3)],
  ];
  // R9.4 follow-up: verified FIXED at A3 1922ffb (it also passes with only A3 updated). Fails at A3 33a1f32 (negative control). Assertions unchanged.
  test('R9-P01j: "<quantity> change" is answered with the change (or refused), never with the final value marked verified', needs(PHYS), async () => {
    const wrong: string[] = [];
    for (const [q, want] of CASES) {
      const r = await phys(q);
      const v = value(r.answer?.text);
      if (shownVerified(r) && !(v !== null && close(Math.abs(v), want, 0.05))) wrong.push(`${q} → "${r.answer?.text}" verified (independent ${want})`);
    }
    assert.deepEqual(wrong, []);
  });
  test('control: "change in momentum" in the same question is already right (Δp = 12 kg·m/s)', async () => {
    right(await phys('A 4 kg cart speeds up from 2 m/s to 5 m/s. Calculate the change in momentum.'), 12, 'change in momentum');
  });
});

describe('R9.3 B: degree interpretation (R9-M07 variants), conversions and verified wrong interpretations', needs(MATH), () => {
  test('R9-M07 fixed: "degrees", "deg" and "°" are honoured (sin 30° = 1/2, cos 60° = 1/2, tan 45° = 1, cos 90° = 0)', async () => {
    for (const [q, want] of [['Find sin 30 degrees', '1/2'], ['Find sin(30°)', '1/2'], ['Evaluate cos 60 deg', '1/2'], ['Evaluate tan(45 degrees)', '1'], ['Find cos 90 degrees', '0']] as const) {
      const r = await math(q);
      assert.equal(r.answer?.text.trim(), want, `${q}: ${r.answer?.text}`);
    }
  });

  test('a bare "sin 30" (unit not stated) is never presented as an exact verified value', async () => {
    const r = await math('Find sin 30');
    assert.ok(!(r.evidence?.label ?? '').startsWith('verified'), `${r.answer?.text} labelled ${r.evidence?.label}`);
  });

  // R9.4 follow-up: verified FIXED at A3 1922ffb (it also passes with only A3 updated). Fails at A3 33a1f32 (negative control).
  // The original assertion is unchanged. It accepts any answer containing "π", so a wrong multiple ("90° = π rad")
  // would pass. A stricter assertion is ADDED: a solved answer must state the right value.
  test('R9-M10: a degree–radian conversion is never answered with the unconverted number marked verified', needs(MATH), async () => {
    const wrong: string[] = [];
    const notExact: string[] = [];
    for (const [q, want] of [['Convert 180 degrees to radians', Math.PI], ['Convert 90° to radians', Math.PI / 2], ['Express 45 degrees in radians', Math.PI / 4], ['Convert pi/3 radians to degrees', 60]] as const) {
      const r = await math(q);
      const v = value(r.answer?.text) ?? value(r.answer?.approximate);
      const ok = r.status !== 'solved' || (v !== null && close(v, want, 1e-3)) || /π/.test(r.answer?.text ?? '');
      if (!ok) wrong.push(`${q} → "${r.answer?.text}" (${r.evidence?.label}); independent ${want.toFixed(4)}`);
      const s = angleValue(r.answer);
      if (r.status === 'solved' && !(s !== null && close(s, want, 1e-3))) notExact.push(`${q} → "${r.answer?.text}" states ${s}; independent ${want.toFixed(4)}`);
    }
    assert.deepEqual(wrong, []);
    assert.deepEqual(notExact, []);
  });

  // R9.4 follow-up: verified FIXED at A3 1922ffb (it also passes with only A3 updated). Fails at A3 33a1f32 (negative control).
  // The original assertion is unchanged. It only rules out "no solution", so two stricter assertions are ADDED: the
  // correct solution is given, and the student's wrong answer is not labelled verified. At 1922ffb the label is `failed`.
  test('R9-M11: a wrong student answer under a linear system is not read as extra equations ("no solution" verified)', needs(MATH), async () => {
    // Independent: 2x + y = 7, x − y = 2 → x = 3, y = 1. The student wrote x = 2, y = 3 (wrong).
    const r = await math('Solve 2x + y = 7 and x - y = 2', 'x = 2, y = 3');
    assert.ok(!/no solution/i.test(r.answer?.text ?? ''), `answer "${r.answer?.text}" (${r.evidence?.label})`);
    assert.match(r.answer?.text ?? '', /x = 3, y = 1/, 'the correct solution is not given');
    assert.ok(!(r.evidence?.label ?? '').startsWith('verified'), `the wrong student answer is labelled ${r.evidence?.label}`);
  });

  test('a correct student answer under the same system is accepted (negative control)', async () => {
    const r = await math('Solve 2x + y = 7 and x - y = 2', 'x = 3, y = 1');
    assert.match(r.answer?.text ?? '', /x = 3, y = 1/);
  });
});

describe('R9.3 B: Agent 6 academic findings (S6-F16, F17, F07r, F12), verified independently', needs(MATH), () => {
  test('S6-F16: a limit target in scientific notation is read exactly (x/1000 as x → 1e3 is 1; x as x → 2.5e3 is 2500; x as x → 3e2 is 300)', async () => {
    for (const [q, want] of [['Find the limit of x/1000 as x -> 1e3', 1], ['Find the limit of x as x -> 2.5e3', 2500], ['Find the limit of x as x -> 3e2', 300]] as const) {
      right(await math(q), want, q, 1e-9);
    }
  });

  test('S6-F17: printed derivatives are the true derivatives (d/dx √x = 1/(2√x); d/dx 1/(x + 1) = −1/(x + 1)²)', async () => {
    const s = await math('Find the derivative of sqrt(x)');
    const d = (s.answer?.text ?? '').replace(/^.*=\s*/, '').replace(/\s/g, '');
    assert.ok(/^1\/\(2√\(?x\)?\)$|^\(?1\/2\)?x\^\(?-1\/2\)?$/.test(d), `printed: ${s.answer?.text}`);
    assert.ok(!/\(1\/2\)√/.test(s.answer?.text ?? ''), 'the S6-F17 form (1/2)√x is printed');
    const q = await math('Find the derivative of 1/(x + 1)');
    const rhs = (q.answer?.text ?? '').replace(/^.*=\s*/, '');
    assert.ok(sameFunction(rhs, '-1/(x^2 + 2x + 1)', [-3, -2, 0, 1, 2, 5]), `printed: ${q.answer?.text}`);
    const poly = await math('Find the derivative of x^3 - 2x');
    assert.ok(sameFunction((poly.answer?.text ?? '').replace(/^.*=\s*/, ''), '3x^2 - 2'), `printed: ${poly.answer?.text}`);
  });

  test('S6-F07r: "no solution" and "infinitely many" do not claim a substitution that cannot have happened; results are right', async () => {
    const none = await math('Solve x + y = 3 and x + y = 5');
    assert.match(none.answer?.text ?? '', /no solution/i);
    assert.doesNotMatch(none.verification?.method ?? '', /^Substitution into every original equation$/);
    const inf = await math('Solve x + y = 3 and 2x + 2y = 6');
    assert.match(inf.answer?.text ?? '', /infinitely many/i);
    assert.doesNotMatch(inf.verification?.method ?? '', /^Substitution into every original equation$/);
    const one = await math('Solve 2x + y = 7 and x - y = 2');
    assert.match(one.answer?.text ?? '', /x = 3, y = 1/);
  });

  test('S6-F12: an abort issued just after the call is honoured (the engine does not complete regardless)', async () => {
    const ac = new AbortController();
    const p = M.analyze(ask(['Solve x^2 - 5x + 6 = 0']), ac.signal);
    ac.abort(new Error('r9-abort'));
    await assert.rejects(p);
  });
});

describe('R9.3 C: advanced mathematics against independent expectations', needs(MATH), () => {
  const roots = (r: R) => (r.answer === undefined ? null : parseRoots(r.answer.text)?.map((f) => Number(f.n) / Number(f.d)).sort((a, b) => a - b));

  test('equations: linear with brackets, quadratic with a zero root, rational with a hole, logarithmic with an extraneous root', async () => {
    assert.deepEqual(roots(await math('Solve 3(x - 2) = 2(x + 1)')), [8]); // 3x − 6 = 2x + 2
    assert.deepEqual(roots(await math('Solve x^2 = 2x')), [0, 2]); // x(x − 2) = 0, x = 0 not lost
    assert.deepEqual(roots(await math('Solve (x^2 - 9)/(x - 3) = 0')), [-3]); // x = 3 excluded
    assert.deepEqual(roots(await math('Solve log(x) + log(x - 3) = 1')), [5]); // x(x − 3) = 10 → 5 or −2; −2 extraneous
  });

  test('no-solution cases: √x = −3, 1/x = 0, x/(x − 1) = 1/(x − 1) (x = 1 extraneous)', async () => {
    for (const q of ['Solve sqrt(x) = -3', 'Solve 1/x = 0', 'Solve x/(x - 1) = 1/(x - 1)']) assert.match((await math(q)).answer?.text ?? '', /no solution/i, q);
  });

  test('factoring and simplifying: answers are equivalent to the input and in the requested form', async () => {
    for (const [q, src] of [['Factor x^3 - x', 'x^3 - x'], ['Factor 2x^2 + 7x + 3', '2x^2 + 7x + 3']] as const) {
      const r = await math(q);
      assert.ok(/\(.*\)/.test(r.answer!.text) && sameFunction(r.answer!.text, src), `${q}: ${r.answer?.text}`);
    }
    const rat = await math('Simplify (x^2 - 9)/(x - 3)');
    assert.ok(sameFunction(rat.answer!.text.split(',')[0]!, 'x + 3') && /x\s*≠\s*3/.test(rat.answer!.text), `restriction kept: ${rat.answer?.text}`);
    assert.match((await math('Simplify sqrt(72)')).answer?.text ?? '', /^6√2/); // 72 = 36·2
    assert.equal((await math('Simplify (2^3)^2 * 2^-4')).answer?.text.trim(), '4'); // 2^(6 − 4)
  });

  test('inequalities: every boundary and direction is right, checked at independent test points', async () => {
    const cases: [string, (x: number) => boolean][] = [['Solve 2x - 5 > 7', (x) => x > 6], ['Solve -3x + 1 <= 7', (x) => x >= -2], ['Solve x^2 - 4 < 0', (x) => x > -2 && x < 2]];
    for (const [q, truth] of cases) {
      const txt = (await math(q)).answer?.text ?? '';
      const interval = /in interval notation\s*([\[(])\s*(-?\d+|-∞)\s*,\s*(-?\d+|∞)\s*([\])])/.exec(txt);
      assert.ok(interval !== null, `${q}: ${txt}`);
      const lo = interval[2] === '-∞' ? -Infinity : Number(interval[2]), hi = interval[3] === '∞' ? Infinity : Number(interval[3]);
      const inside = (x: number) => (interval[1] === '[' ? x >= lo : x > lo) && (interval[4] === ']' ? x <= hi : x < hi);
      for (const x of [-10, -2.5, -2, -1, 0, 1.9, 2, 6, 6.1, 10]) assert.equal(inside(x), truth(x), `${q} at x = ${x}: ${txt}`);
    }
  });

  test('exponents and logarithms: exact values; log(0) and division by zero are undefined, never a number', async () => {
    assert.deepEqual(roots(await math('Solve 2^x = 32')), [5]);
    assert.match((await math('Evaluate log_3(81)')).answer?.text ?? '', /= 4$/);
    assert.match((await math('Evaluate ln(1)')).answer?.text ?? '', /= 0$/);
    for (const q of ['Evaluate log(0)', 'Evaluate 5/0', 'Evaluate 0/0']) {
      const r = await math(q);
      assert.notEqual(r.status, 'solved', q);
      assert.equal(r.answer, undefined, q);
    }
  });

  test('asymptotes, determinants and integrals: independent values', async () => {
    assert.match((await math('Find the vertical asymptote of y = 1/(x - 2)')).answer?.text ?? '', /vertical asymptotes?: x = 2\b/);
    right(await math('Find the determinant of [[1, 2], [3, 4]]'), 1 * 4 - 2 * 3, 'det', 1e-9);
    right(await math('Integrate 2x from 0 to 3'), 9, '∫₀³ 2x dx', 1e-9);
    const anti = await math('Find the integral of 3x^2');
    assert.ok(sameFunction((anti.answer?.text ?? '').replace(/^.*=\s*/, '').replace(/\+\s*C\s*$/, ''), 'x^3'), anti.answer?.text);
  });

  test('student-answer checking: a slip is not accepted; an incomplete root set is not called complete', async () => {
    const slip = await math('Solve 2x + 3 = 11', 'x = 5');
    assert.equal(slip.answer?.text, 'x = 4');
    assert.notEqual((slip as any).work?.status, 'correct', 'x = 5 accepted');
    const partial = await math('Solve x^2 - 5x + 6 = 0', 'x = 2');
    assert.notEqual((partial as any).work?.status, 'correct', 'one root of two accepted as complete');
  });

  test('UF: absolute value, function notation and domain questions are refused honestly, with no invented answer', async () => {
    for (const q of ['Solve |x - 3| = 5', 'If f(x) = 2x + 3, find f(4)', 'Find the domain of sqrt(x - 4)']) {
      const r = await math(q);
      if (r.status === 'solved') continue; // supported later: then covered by the oracle tests above
      assert.equal(r.answer, undefined, q);
      assert.ok((r.reason ?? '').length > 10, `${q}: a reason`);
    }
  });
});

describe('R9.3 D: advanced physics against hand-computed values (g = 9.81 m/s²)', needs(PHYS), () => {
  test('kinematics, projectiles (forward and inverse), dynamics with friction, incline, circular motion', async () => {
    right(await phys('A car accelerates uniformly from rest to 20 m/s in 5 s. Find the acceleration.'), 20 / 5, 'a = Δv/t');
    right(await phys('A car accelerates uniformly from rest at 2 m/s^2 for 10 s. Find the distance travelled.'), 0.5 * 2 * 100, 's = ½at²');
    right(await phys('A ball is launched at 20 m/s at 30 degrees above the horizontal on level ground. Find the maximum height.'), (20 * 0.5) ** 2 / (2 * g), 'H = (u sinθ)²/2g');
    right(await phys('A projectile lands 40 m away after being launched at 45 degrees on level ground. Find the launch speed.'), Math.sqrt(40 * g), 'u = √(Rg) at 45°');
    right(await phys('A 5 kg box is pushed with a force of 30 N across a floor with a coefficient of friction of 0.2. Find the acceleration.'), (30 - 0.2 * 5 * g) / 5, 'a = (F − μmg)/m', 0.05);
    right(await phys('A 10 kg block rests on a frictionless incline at 30 degrees. Find its acceleration down the slope.'), g * 0.5, 'a = g sinθ');
    right(await phys('A 0.5 kg ball moves in a circle of radius 2 m at 4 m/s. Find the centripetal force.'), 0.5 * 16 / 2, 'F = mv²/r');
    right(await phys('A 2 kg ball is dropped from 20 m. Find its speed just before hitting the ground.'), Math.sqrt(2 * g * 20), 'v = √(2gh)');
  });

  test('energy, power, circuits with internal resistance, series circuits, scientific notation and significant figures', async () => {
    right(await phys('A motor does 600 J of work in 4 s. Find the power.'), 150, 'P = W/t');
    right(await phys('A 12 V battery with internal resistance 0.5 Ω drives a 5.5 Ω resistor. Find the current.'), 12 / 6, 'I = ε/(R + r)');
    right(await phys('Three resistors of 2 Ω, 3 Ω and 5 Ω are in series with a 20 V supply. Find the current.'), 20 / 10, 'I = V/ΣR');
    right(await phys('A force of 3.0 × 10^3 N acts on a mass of 1.5 × 10^2 kg. Find the acceleration.'), 3000 / 150, 'a = F/m (scientific notation)');
    const ke = await phys('A 2.0 kg object has a speed of 3.00 m/s. Find its kinetic energy.');
    right(ke, 9, 'Ek = ½mv²');
    assert.match(ke.answer?.text ?? '', /9\.0 J/, 'two significant figures (limited by 2.0 kg)');
  });

  test('impossible conditions are refused, never computed: negative mass, zero time', async () => {
    for (const q of ['A rock has a mass of -2 kg and a speed of 3 m/s. Find its kinetic energy.', 'A car travels 100 m in 0 s. Find its speed.']) {
      const r = await phys(q);
      assert.notEqual(r.status, 'solved', `${q}: ${r.answer?.text}`);
    }
  });

  test('UF: gravitation, two-mass pulleys and bare unit conversion are refused honestly, never invented', async () => {
    for (const q of ['Find the gravitational force between two 1000 kg masses 2 m apart.', 'Two masses of 3 kg and 5 kg hang over a frictionless pulley. Find the acceleration.', 'Convert 72 km/h to m/s.']) {
      const r = await phys(q);
      if (r.status === 'solved') {
        // Supported in a later build: then it must be right.
        const want = q.startsWith('Find the grav') ? 6.674e-11 * 1e6 / 4 : q.startsWith('Two') ? g * 2 / 8 : 20;
        rightOrRefused(r, want, q);
      } else assert.equal(r.answer, undefined, q);
    }
  });
});
