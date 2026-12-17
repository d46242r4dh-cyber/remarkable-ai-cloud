// Agent 6 S5 — independent verification of Agent 3's Batch 3 remediation of S6-F09, F11, F12 and F13
// (commit dfdd3f8, documented in 46fbda7 / d4ac3ea: src/subjects/math/docs/BATCH3_REMEDIATION.md),
// plus an expanded adversarial academic campaign. Synthetic inputs only; no network, no device.
// Skips cleanly where src/subjects/ is absent (main). Agent 3 heads compared: 40e50b3 (before) and
// d4ac3ea (after).
//
// Verdicts encoded here (see the per-test titles):
//   S6-F09  PARTIAL. Overflow at a point is now "too large" (verified). Residuals: ∞ − ∞ / ∞ ÷ ∞ in
//           floating point is still reported "undefined" where the function is defined (TODO), and
//           the fix introduced S6-F18 (a real pole written as a negative power is called "defined").
//   S6-F11  VERIFIED. 600–2000-character pages are checked; the 2000-character, 24-line and
//           300-character-per-expression limits are still enforced.
//   S6-F12  PARTIAL. Agent 3's documented design (a 2 s wall-time bound inside Budget.spend) is
//           verified; the original requirement (an abort issued after the call is honoured) is unmet.
//   S6-F13  PARTIAL. The 1e12 magnitude limit now applies to definite integrals (verified); derivative
//           values at a point and limits still answer magnitudes far beyond 1e12 (TODO).
//   New provisional IDs: S6-F18 … S6-F23 (TODO). Extensions of open S6-F07r and S6-F17 (TODO).
//   S5 cutoff refresh (Agent 3 a93d30a, Batch 4): S6-F21, the F07r and F17 extensions and the F12
//   pre-start window are independently verified fixed (they fail at d4ac3ea). Still open at a93d30a:
//   F09 residual, F13 residual, F18, F19, F20, F22, F23. F12 mid-run pre-emption: bounded by 2 s only.
//   S7 (Agent 3 9611645): F09 residual, F13 residual, F18, F19, F20 and F22 independently verified fixed
//   (they fail at 33a1f32; each fix reverted makes its test fail again).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs, openFinding } from './support.ts';

const MATH = 'src/subjects/math/solver.ts';
const PHYS = 'src/subjects/physics/solver.ts';
const BIO = 'src/subjects/biology/solver.ts';
const LIM = 'src/subjects/math/shared/limits.ts';
const m: any = (await loadOptional(MATH))?.createMathSolver();
const p: any = (await loadOptional(PHYS))?.createPhysicsSolver();
const b: any = (await loadOptional(BIO))?.createBiologySolver();

function req(lines: string | string[], extra: Record<string, unknown> = {}): any {
  const arr = Array.isArray(lines) ? lines : [lines];
  return { notebook: {}, snapshot: {}, pageIndex: 0, question: arr.map((c) => ({ kind: 'text', content: c, confidence: 0.95, bbox: { x: 0, y: 0, width: 1, height: 1 } })),
    context: [], subject: 'mathematics', mode: 'full-explanation', detail: 'detailed', hintsFirst: false, ...extra };
}
const solve = (s: any, lines: string | string[], extra = {}) => s.solve(req(lines, extra), new AbortController().signal);
const analyze = (s: any, lines: string | string[], extra = {}) => s.analyze(req(lines, extra), new AbortController().signal);
const text = (r: any) => r.sections.map((s: any) => `${s.heading}: ${s.text}`).join('\n');
const answerOf = (r: any) => (r.sections.find((s: any) => /^answer$|final answer/i.test(s.heading))?.text ?? '');
const VERIFIED_LABELS = new Set(['verified-exact', 'verified-symbolic', 'verified-checked']);
const NUMERIC_KINDS = new Set(['numerical-consistency', 'approximate']);
const cm = { mode: 'check-my-work' };
const phys = { subject: 'physics' };
const bio = { subject: 'biology' };

/** An incorrect, undefined or unsupported outcome must never carry a verified claim. */
function assertNotVerified(r: any, what: string): void {
  assert.notEqual(r.verified, true, `${what}: verified:true on a result that must not be verified\n${text(r).slice(0, 300)}`);
  if (r.evidence !== undefined) {
    assert.notEqual(r.evidence.verified, true, `${what}: evidence.verified true`);
    assert.ok(!VERIFIED_LABELS.has(r.evidence.label), `${what}: evidence label ${r.evidence.label}`);
  }
}
const ev = (r: any) => r.evidence ?? { checks: [] };
const summary = (r: any) => `verified=${r.verified} label=${ev(r).label} checks=${JSON.stringify(ev(r).checks.map((c: any) => [c.method, c.kind, c.passed, c.tolerance !== undefined]))}`;

/** A check-my-work page: header, 22 equivalent lines `2x + 3 + 0 + … = 11` (k zeros), final line. */
function work(k: number, last = 'x = 4'): string[] {
  const mid = `2x + 3${' + 0'.repeat(k)} = 11`;
  return ['Check my work: solve 2x + 3 = 11', ...Array(22).fill(mid), last];
}
const len = (lines: string[]) => lines.join('\n').length;

// =============================================================================================
/** Moves Date.now and performance.now together: Budget read Date.now until Agent 3 1d53908 and performance.now after. */
function fakeClock(f: () => number): () => void {
  const date = Date.now; const perf = Object.getOwnPropertyDescriptor(performance, 'now');
  Date.now = f; Object.defineProperty(performance, 'now', { value: f, configurable: true, writable: true });
  return () => { Date.now = date; if (perf) Object.defineProperty(performance, 'now', perf); else delete (performance as any).now; };
}

describe('S5 verification of Agent 3 dfdd3f8 (S6-F09, F11, F12, F13)', () => {
  test('S6-F09: overflow at a point is reported as too large, real domain failures stay "undefined" (independently verified fixed at Agent 3 d4ac3ea; failed at 40e50b3)', needs(MATH), async () => {
    // Positive control: (x+1)^3 at 2 → 3·3² = 27.
    assert.match(answerOf(await solve(m, 'derivative of (x+1)^3 at x = 2')), /slope is 27/);
    // Negative controls: genuine domain failures are still undefined, never "too large".
    for (const q of ['derivative of 1/x at x = 0', 'derivative of ln(x) at x = -1', 'derivative of ln(x) at x = 0']) {
      const t = text(await solve(m, q));
      assert.match(t, /undefined at x = (0|-1)/, q);
      assert.doesNotMatch(t, /too large/, q);
    }
    // 3^998·999 ≈ 1e479, 300·20^299 ≈ 1e391 and e^1000 overflow a double but exist.
    for (const q of ['derivative of (x+1)^999 at x = 2', 'derivative of x^300 at x = 20', 'derivative of e^x at x = 1000']) {
      const r = await solve(m, q);
      assertNotVerified(r, q);
      assert.doesNotMatch(text(r), /undefined at x =/i, `${q}: overflow reported as a domain error`);
      assert.match(text(r), /too large/i, q);
      assert.doesNotMatch(answerOf(r), /slope is/, `${q}: no value may be printed`);
    }
  });

  test('S6-F11: 600–2000-character pages are checked; the 2000-character, 24-line and per-expression limits still hold (independently verified fixed at Agent 3 d4ac3ea; failed at 40e50b3)', needs(MATH), async () => {
    // Positive control: a 478-character page.
    const small = work(2);
    assert.ok(len(small) < 600);
    assert.match(text(await solve(m, small, cm)), /Your work is correct/);
    for (const k of [5, 19]) {
      const lines = work(k);
      assert.ok(len(lines) > 600 && len(lines) <= 2000 && lines.length === 24, `fixture ${len(lines)}`);
      const r = await solve(m, lines, cm);
      assert.doesNotMatch(text(r), /longer than the supported limit/, `${len(lines)} chars refused`);
      assert.match(text(r), /Your work is correct/, `${len(lines)} chars`);
    }
    // A long page is really checked, not waved through: a wrong final line is found.
    assert.match(text(await solve(m, work(19, 'x = 5'), cm)), /There is a mistake/);
    // Limits that must survive the fix.
    const big = work(20); big[0] = big[0] + ' '.repeat(Math.max(0, 2001 - len(big)));
    assert.match(text(await solve(m, big, cm)), /longer than the supported limit/, '> 2000 characters');
    assert.match(text(await solve(m, [...work(5).slice(0, 23), 'x = 4', 'x = 4'], cm)), /more lines than the supported limit/, '25 lines');
    const longLine = await solve(m, ['Check my work: solve 2x + 3 = 11', `2x + 3${' + 0'.repeat(80)} = 11`, 'x = 4'], cm);
    assert.match(text(longLine), /could not be read: This expression is longer than the supported limit/, '> 300-character expression');
    assert.doesNotMatch(text(longLine), /Your work is correct/);
  });

  test('S6-F12 (Agent 3 design): Budget.spend bounds wall time at LIMITS.maxMillis = 2 s, and a solver run past it is refused (independently verified fixed at Agent 3 d4ac3ea; failed at 40e50b3)', needs(MATH, LIM), async () => {
    const L: any = await loadOptional(LIM);
    assert.equal(L.LIMITS.maxMillis, 2000, 'documented wall-time bound');
    // Unit level: with the clock 3 s past construction, the next 256-call checkpoint throws maxMillis.
    let now = Date.now();
    let restore = fakeClock(() => now);
    try {
      const budget = new L.Budget(1e9);
      now += 3000;
      assert.throws(() => { for (let i = 0; i < 256; i++) budget.spend(); }, (e: any) => e instanceof L.LimitError && e.limit === 'maxMillis');
      // Positive control: no elapsed time, no refusal.
      const fresh = new L.Budget(1e9);
      for (let i = 0; i < 1024; i++) fresh.spend();
    } finally { restore(); }
    // Solver level: the same graph request is answered normally, and refused when the clock jumps.
    assert.equal((await analyze(m, 'graph y = x^2')).status, 'solved', 'positive control');
    let fake = Date.now();
    restore = fakeClock(() => (fake += 3000));
    let r: any;
    try { r = await analyze(m, 'graph y = x^2'); } finally { restore(); }
    assert.notEqual(r.status, 'solved');
    assert.match(r.reason ?? '', /time limit/);
  });

  test('S6-F12 residual: an abort issued right after solve() is called is honoured (mid-run pre-emption remains bounded by the 2 s budget only) (independently verified fixed at Agent 3 a93d30a; failed at d4ac3ea)', needs(MATH), async () => {
    // Positive control: an abort before the call is honoured.
    const pre = new AbortController(); const r0 = new Error('synthetic pre-abort'); pre.abort(r0);
    await assert.rejects(m.solve(req('Solve 2x + 3 = 11'), pre.signal), (e) => e === r0);
    const c = new AbortController(); const reason = new Error('synthetic late abort');
    const pr = m.solve(req('graph y = x^2'), c.signal);
    queueMicrotask(() => c.abort(reason));
    const outcome = await pr.then((r: any) => ({ ok: true, r }), (e: unknown) => ({ ok: false, e }));
    assert.equal(outcome.ok, false, 'abort after the call was ignored; the run completed and its result was delivered');
  });

  test('S6-F13: the 1e12 magnitude limit applies to definite integrals; values just below it are still computed exactly (independently verified fixed at Agent 3 d4ac3ea; failed at 40e50b3)', needs(MATH), async () => {
    // Positive controls: small and just-below-limit results are unaffected.
    assert.match(answerOf(await solve(m, 'integrate x^2 from 0 to 3')), /(^|\D)9(\D|$)/);
    assert.match(answerOf(await solve(m, 'integrate x from 0 to 1000001')), /1000002000001\/2/);   // ≈ 5.0e11
    assert.match(answerOf(await solve(m, 'integrate x^3 from 0 to 1000')), /250000000000/);      // 2.5e11
    for (const q of ['integrate x^8 from 0 to 100000000000000000000000000',   // value ≈ 1.1e233
      'integrate x^2 from 0 to 100000',                                          // bounds fine, value ≈ 3.3e14
      'integrate x from -10000000000000 to 0']) {                                // bound beyond 1e12
      const r = await analyze(m, q);
      assert.notEqual(r.status, 'solved', `${q}: answered ${r.answer?.text}`);
      assert.match(r.reason ?? '', /magnitude/i, q);
      assertNotVerified(await solve(m, q), q);
    }
  });

  test('S6-F13 residual: derivative values at a point and limits refuse magnitudes beyond the documented 1e12 limit (independently verified fixed at Agent 3 9611645; failed at 33a1f32)', needs(MATH), async () => {
    // Positive controls.
    assert.match(answerOf(await solve(m, 'derivative of x^2 at x = 1000')), /slope is 2000$/);
    assert.match(answerOf(await solve(m, 'limit of x^2 as x -> 1000')), /lim = 1000000$/);
    // LIMITS.maxMagnitude is documented as the "absolute coordinate bound for graph data and numerical results".
    for (const q of ['derivative of x^2 at x = 1000000000000000', 'limit of x^2 as x -> 10000000000000', 'limit of x^8 as x -> 100000000']) {
      const r = await analyze(m, q);
      assert.notEqual(r.status, 'solved', `${q}: answered "${r.answer?.text?.slice(0, 80)}" although the documented magnitude limit is 1e12`);
    }
  });

  test('S6-F09 residual: ∞ − ∞ and ∞ ÷ ∞ in floating point are never reported "undefined" where the function is defined (independently verified fixed at Agent 3 9611645; failed at 33a1f32)', needs(MATH), async () => {
    // Positive control: the plain overflow case is fixed.
    assert.match(text(await solve(m, 'derivative of x^300 at x = 20')), /too large/);
    // x^200 − x^200 + x is x (f(100) = 100, f′ = 1); x^400/(x^399 + 1) at 10 ≈ 10; e^x − x^300 at 1000 is finite-defined.
    for (const q of ['derivative of x^200 - x^200 + x at x = 100', 'derivative of x^400/(x^399 + 1) at x = 10', 'derivative of e^x - x^300 at x = 1000']) {
      const t = text(await solve(m, q));
      assert.doesNotMatch(t, /undefined at x =/, `${q}: a defined function declared undefined: ${t.match(/[^\n]*undefined at x =[^\n]*/)?.[0]}`);
    }
  });
});

// =============================================================================================
describe('S5 new defects (provisional IDs)', () => {
  test('S6-F18: a pole written as a negative power (x^(-1) at 0) is reported undefined, never "too large … The function is defined there" (independently verified fixed at Agent 3 9611645; failed at 33a1f32)', needs(MATH), async () => {
    // Positive control: the same pole written as a quotient is undefined.
    assert.match(text(await solve(m, 'derivative of 1/x at x = 0')), /undefined at x = 0/);
    for (const q of ['derivative of x^(-1) at x = 0', 'derivative of x^-2 at x = 0', 'derivative of x^(-1/2) at x = 0']) {
      const t = text(await solve(m, q));
      assert.doesNotMatch(t, /function is defined there/, `${q}: ${t.match(/[^\n]*defined there[^\n]*/)?.[0]}`);
      assert.match(t, /undefined at x = 0/, q);
    }
  });

  test('S6-F19: check-my-work with a proven wrong final answer is never labelled verified, and the failed student-work check is recorded (independently verified fixed at Agent 3 9611645; failed at 33a1f32)', needs(MATH), async () => {
    // Positive control: correct work is verified, and every check passed.
    const ok = await solve(m, ['Check my work: solve 2x + 3 = 11', '2x = 8', 'x = 4'], cm);
    assert.match(text(ok), /Your work is correct/); assert.equal(ok.verified, true);
    assert.ok(ev(ok).checks.every((c: any) => c.passed === true));
    // Control: a wrong determinant claim is already not verified.
    assertNotVerified(await solve(m, ['Check my work: determinant of [[1,2],[3,4]]', 'det = 5'], cm), 'det = 5');
    for (const lines of [['Check my work: solve 2x + 3 = 11', '2x = 8', 'x = 5'], ['Check my work: solve 3x = 12', 'x = 3'], ['Check my work: solve x^2 - 5x + 6 = 0', 'x = 2 or x = 4']]) {
      const r = await solve(m, lines, cm);
      assert.match(text(r), /There is a mistake/, lines.join(' / '));
      assert.ok(ev(r).checks.some((c: any) => c.passed === false), `non-vacuity: a failed check is recorded: ${summary(r)}`);
      assertNotVerified(r, `${lines.join(' / ')} (${summary(r)})`);
    }
  });

  test('S6-F20: an ASCII one-sided target "x -> 0-" / "x -> 2-" is read as one-sided, like "x -> 0+" and "0⁻" (independently verified fixed at Agent 3 9611645; failed at 33a1f32)', needs(MATH), async () => {
    // Positive controls: the right-hand ASCII form and the Unicode left-hand form are honoured.
    assert.match(answerOf(await solve(m, 'limit of 1/x as x -> 0+')), /lim = \+∞/);
    assert.match(answerOf(await solve(m, 'limit of 1/x as x -> 0⁻')), /lim = −∞/);
    assert.match(answerOf(await solve(m, 'limit of 1/x as x approaches 0 from the left')), /lim = −∞/);
    for (const q of ['limit of 1/x as x -> 0-', 'limit of 1/x as x -> 0^-', 'limit of 1/(x-2) as x -> 2-']) {
      const r = await solve(m, q);
      assert.doesNotMatch(answerOf(r), /does not exist/, `${q}: read as two-sided (${r.sections[0]?.text})`);
      assert.match(answerOf(r), /lim = −∞/, q);
    }
  });

  test('S6-F21: printed derivatives of sqrt(x^3) and sqrt(sqrt(x)) are accepted by the engine\'s own notation rules (independently verified fixed at Agent 3 a93d30a; failed at d4ac3ea)', needs(MATH), async () => {
    // Positive control: a correctly bracketed printed derivative re-parses and matches its slope (1/(2√4) = 1/4).
    const okAns = answerOf(await solve(m, 'derivative of sqrt(x+1) at x = 3'));
    assert.match(okAns, /f′\(x\) = 1\/\(2√\(x \+ 1\)\)/);
    assert.match(answerOf(await solve(m, '1/(2sqrt((3) + 1))')), /1\/4/);
    for (const [f, x] of [['sqrt(x^3)', 4], ['sqrt(sqrt(x))', 16]] as const) {
      const a = answerOf(await solve(m, `derivative of ${f} at x = ${x}`));
      const printed = /f′\(x\) = (.*?); at x/.exec(a)?.[1] ?? '';
      assert.ok(printed.length > 0, `non-vacuity: ${a}`);
      const back = await solve(m, printed.replace(/√/g, 'sqrt').replace(/×/g, '*').replace(/x/g, `(${x})`));
      assert.doesNotMatch(text(back), /ambiguous/, `${f}: the printed formula "${printed}" is ambiguous under the engine's own rules`);
    }
  });

  test('S6-F22: verified-exact never rests only on a tolerance-based floating-point recomputation (√2, 2+3, a mean) (independently verified fixed at Agent 3 9611645; failed at 33a1f32)', needs(MATH), async () => {
    // Positive controls: exact checks with no tolerance back verified-exact.
    for (const q of ['factor x^2 - 5x + 6', 'Solve x^2 = 2', '5!']) {
      const r = await solve(m, q);
      assert.equal(ev(r).label, 'verified-exact', q);
      assert.ok(ev(r).checks.some((c: any) => c.passed && c.tolerance === undefined && !NUMERIC_KINDS.has(c.kind)), `${q}: ${summary(r)}`);
    }
    for (const q of ['sqrt(2)', '2+3', 'mean of 1, 2, 3, 4']) {
      const r = await solve(m, q);
      if (ev(r).label !== 'verified-exact') continue;
      assert.ok(ev(r).checks.some((c: any) => c.passed && c.tolerance === undefined && !NUMERIC_KINDS.has(c.kind)),
        `${q}: verified-exact rests only on a numerical comparison with a tolerance: ${summary(r)}`);
    }
  });

  test('S6-F23: physics results are verified:true (verified-checked) although every check is of kind numerical-consistency (awaiting Agent 5 P5 decision)', openFinding('S6-F23', PHYS, BIO), async () => {
    // Positive controls: a rule-based biology result carries a non-numerical passed check; physics check passed.
    const bx = await solve(b, 'Aa x Aa cross: probability of aa?', bio);
    assert.ok(bx.verified === true && ev(bx).checks.some((c: any) => c.passed && c.kind === 'rule'), summary(bx));
    for (const q of ['m = 5 kg, a = 2 m/s^2, F = ?', 'A 12 V battery drives a 4 ohm resistor. Find the current.']) {
      const r = await solve(p, q, phys);
      assert.ok(ev(r).checks.some((c: any) => c.passed), `non-vacuity: ${summary(r)}`);
      if (r.verified !== true) continue;
      assert.ok(ev(r).checks.some((c: any) => c.passed && !NUMERIC_KINDS.has(c.kind)), `${q}: verified with numerical-only evidence: ${summary(r)}`);
    }
  });
});

// =============================================================================================
describe('S5 extensions of open findings', () => {
  test('S6-F07r extension: 3×3 systems with no solution / infinitely many are not verified-exact by a substitution that is not performed (independently verified fixed at Agent 3 a93d30a; failed at d4ac3ea)', needs(MATH), async () => {
    // Positive control: a unique 3×3 solution really is substituted.
    const ok = await solve(m, ['Solve the system', 'x + y + z = 6', 'x - y + z = 2', '2x + y - z = 1']);
    assert.match(answerOf(ok), /x = 1, y = 2, z = 3/); assert.match(text(ok), /\(1\): 6 = 6 ✓; \(2\): 2 = 2 ✓; \(3\): 1 = 1 ✓/);
    for (const [lines, ans] of [[['Solve the system', 'x + y + z = 1', 'x + y + z = 2', 'x - y = 0'], /no solution/],
      [['Solve the system', 'x + y + z = 1', '2x + 2y + 2z = 2', 'x - y = 0'], /infinitely many/]] as const) {
      const r = await solve(m, [...lines]);
      assert.match(answerOf(r), ans);
      const c = ev(r).checks.find((k: any) => /substitution into every/i.test(k.method));
      assert.ok(!(r.verified === true && c !== undefined && !/=.*✓/.test(c.detail)), `${lines.slice(1).join('; ')}: ${summary(r)} detail "${c?.detail}"`);
    }
  });

  test('S6-F17 extension: the printed derivative agrees with the reported slope (√x and √(2x)) (independently verified fixed at Agent 3 a93d30a; failed at d4ac3ea)', needs(MATH), async () => {
    // Evaluate the printed f′ at the point with the engine's own arithmetic and compare with the stated slope.
    const consistent = async (f: string, x: number): Promise<[boolean, string]> => {
      const a = answerOf(await solve(m, `derivative of ${f} at x = ${x}`));
      const mm = /f′\(x\) = (.*?); at x = \S+ the slope is (?:≈ )?(-?[\d.]+)/.exec(a);
      assert.ok(mm !== null, `non-vacuity: ${f}: ${a}`);
      const back = answerOf(await solve(m, mm[1]!.replace(/√/g, 'sqrt').replace(/×/g, '*').replace(/x/g, `(${x})`)));
      const v = /Approximately:\s*(-?[\d.]+)/.exec(back)?.[1] ?? /^(-?\d+(?:\/\d+)?)/.exec(back.replace(/^.*= /, ''))?.[1] ?? 'NaN';
      const num = v.includes('/') ? Number(v.split('/')[0]) / Number(v.split('/')[1]) : Number(v);
      return [Math.abs(num - Number(mm[2])) <= 1e-4 * Math.max(1, Math.abs(num)), `printed ${mm[1]} = ${back.split('\n')[0]} at x = ${x}, slope ${mm[2]}`];
    };
    // Positive controls.
    for (const [f, x] of [['sqrt(x+1)', 3], ['1/sqrt(x)', 4], ['x*sqrt(x)', 4], ['x^(3/2)', 4], ['3sqrt(x)', 4]] as const) {
      const [ok, why] = await consistent(f, x); assert.ok(ok, `control ${f}: ${why}`);
    }
    for (const [f, x] of [['sqrt(x)', 4], ['sqrt(2x)', 2]] as const) {
      const [ok, why] = await consistent(f, x); assert.ok(ok, `${f}: ${why}`);
    }
  });
});

// =============================================================================================
describe('S5 adversarial academic invariants (hold at d4ac3ea)', () => {
  test('scientific notation outside limits is refused as ambiguous, never silently misread; physics reads 3e8 m/s and 2e3 kg correctly', needs(MATH, PHYS), async () => {
    // Positive controls: plain decimals are answered.
    assert.match(answerOf(await solve(m, 'derivative of x^2 at x = 1000')), /slope is 2000$/);
    for (const q of ['derivative of x^2 at x = 1e3', 'integrate x from 0 to 1e3', 'integrate x from 1e1 to 2e1', 'Solve 2e3x = 4', 'Solve 1e2x + 1 = 201', '5e3 + 1']) {
      const r = await solve(m, q);
      assert.equal(answerOf(r), '', `${q}: answered "${answerOf(r)}"`);
      assertNotVerified(r, q);
    }
    assert.match(answerOf(await solve(p, 'Light travels at 3e8 m/s for t = 2 s. Find the distance d = ?', phys)), /d = 6(\.0)? × 10\^8 m/);
    assert.match(answerOf(await solve(p, 'm = 2e3 kg, a = 2 m/s^2, F = ?', phys)), /F = 4(\.0)? × 10\^3 N/);
  });

  test('limits: divergent, one-sided, at infinity and oscillating cases are answered correctly or refused; none is verified', needs(MATH), async () => {
    const cases: [string, RegExp | null][] = [
      ['limit of (x^2 - 1)/(x - 1) as x -> 1', /lim = 2$/], ['limit of sin(x)/x as x -> 0', /lim = 1$/],
      ['limit of (2x^2 + 1)/(x^2 - 3) as x -> infinity', /lim = 2$/], ['limit of x^2 as x -> infinity', /\+∞/],
      ['limit of 1/x^2 as x -> 0', /\+∞/], ['limit of 1/x as x -> 0', /does not exist/], ['limit of 1/x as x -> 0+', /lim = \+∞/],
      ['limit of sin(1/x) as x -> 0', null], ['limit of x*sin(1/x) as x -> 0', null], ['limit of sin(x) as x -> infinity', null], ['limit of sqrt(x) as x -> -1', null]];
    for (const [q, want] of cases) {
      const r = await solve(m, q);
      if (want === null) assert.equal(answerOf(r), '', `${q}: must be refused, got "${answerOf(r)}"`);
      else assert.match(answerOf(r), want, q);
      assertNotVerified(r, q);   // numerical approach evidence only
    }
  });

  test('divergent integrals and undefined expressions get no number and no verified label', needs(MATH), async () => {
    // Positive controls.
    assert.match(answerOf(await solve(m, 'integrate 1/(x+1) from 0 to 1')), /≈ 0\.693147/);
    assert.match(answerOf(await solve(m, 'tan(pi/4)')), /^1$/);
    for (const q of ['integrate 1/x from 0 to 1', 'integrate 1/x^2 from -1 to 1', 'integrate 1/(x-2) from 0 to 3']) {
      const r = await solve(m, q);
      assert.match(text(r), /diverges/, q); assert.doesNotMatch(answerOf(r), /\d/, q); assertNotVerified(r, q);
    }
    for (const q of ['0/0', 'log(0)', 'ln(0)', 'tan(pi/2)', 'sqrt(-4)', '0^0', '(-8)^(1/2)']) {
      const r = await solve(m, q);
      assert.equal(answerOf(r), '', `${q}: answered ${answerOf(r)}`);
      assert.equal(ev(r).category, 'domain-undefined', `${q}: ${summary(r)}`);
      assertNotVerified(r, q);
    }
  });

  test('linear algebra: singular, 3×3 and determinant outcomes are labelled by what was checked', needs(MATH), async () => {
    const inv = await solve(m, 'inverse of [[1,2],[3,4]]');
    assert.match(answerOf(inv), /\[-2 1; 3\/2 -1\/2\]/); assert.equal(ev(inv).label, 'verified-exact');
    assert.match(ev(inv).checks[0].detail, /A·A⁻¹ = I ✓/);
    for (const q of ['inverse of [[1,2],[2,4]]', 'inverse of [[1,2,3],[4,5,6],[7,8,9]]']) {
      const r = await solve(m, q); assert.equal(ev(r).category, 'domain-undefined', q); assertNotVerified(r, q);
    }
    // det [[1,2,3],[4,5,6],[7,8,10]] = 1·2 − 2·(−2) + 3·(−3) = −3.
    assert.match(answerOf(await solve(m, 'determinant of [[1,2,3],[4,5,6],[7,8,10]]')), /det A = -3$/);
  });

  test('numerical agreement is never presented as exact verification or proof', needs(MATH), async () => {
    for (const q of ['Prove that sin(x)^2 + cos(x)^2 = 1', 'Is sin(x)^2 + cos(x)^2 = 1 an identity?']) {
      const r = await solve(m, q);
      assert.match(answerOf(r), /not a proof/, q);
      assert.equal(ev(r).label, 'numerically-consistent'); assertNotVerified(r, q);
    }
    for (const q of ['expand (x+2)^3', 'differentiate x^3', 'integrate x^2', 'integrate x^2 from 0 to 3', 'derivative of x^(1/3) at x = 8']) {
      const r = await solve(m, q);
      assert.ok(ev(r).checks.length > 0 && ev(r).checks.every((c: any) => NUMERIC_KINDS.has(c.kind)), `non-vacuity: ${q}: ${summary(r)}`);
      assertNotVerified(r, q);
    }
  });

  test('biology: curated knowledge is never verified; rule-based genetics is verified by a rule check', needs(BIO), async () => {
    const cross = await solve(b, 'Aa x Aa cross: probability of aa?', bio);
    assert.match(answerOf(cross), /1\/4/); assert.equal(cross.verified, true); assert.equal(ev(cross).category, 'rule-based');
    for (const q of ['What is DNA polymerase?', 'What is mitochondria?', 'What is photosynthesis?']) {
      const r = await solve(b, q, bio);
      assert.ok(answerOf(r).length > 0, `non-vacuity: ${q}`);
      assert.equal(ev(r).category, 'curated', q); assertNotVerified(r, q);
    }
  });

  test('a wrong check-my-work submission is reported as a mistake with a failed student-work check', needs(MATH), async () => {
    for (const [lines, wrong] of [[['differentiate x^3', 'answer: 3x^3'], true], [['differentiate x^3', 'answer: 3x^2'], false],
      [['integrate x^2 from 0 to 3', 'answer: 10'], true], [['Simplify 2x + 3x = 6x'], true], [['Simplify 2x + 3x = 5x'], false]] as const) {
      const r = await solve(m, [...lines], cm);
      const work = ev(r).checks.find((c: any) => c.what === 'the student work');
      assert.ok(work !== undefined, `non-vacuity: ${lines.join(' / ')}`);
      assert.equal(work.passed, !wrong, lines.join(' / '));
      assert.match(text(r), wrong ? /There is a mistake/ : /Your work is correct/, lines.join(' / '));
      if (wrong) assertNotVerified(r, lines.join(' / '));
    }
  });
});

// =============================================================================================
// Requirement: structured verification evidence. A result with verified:true must carry evidence
// with at least one passed, non-numerical check; numerical-only evidence is never a verified label.
const CORPUS: [any, string | string[], Record<string, unknown>][] = [
  ...['2+3', '1/2 + 1/3', 'sqrt(2)', 'sqrt(sqrt(16))', 'log(100)', 'log(2)', 'tan(pi/4)', 'sin(pi/6)', '5!', 'mean of 1, 2, 3, 4',
    'Solve 2x + 3 = 11', 'Solve x^2 = 2', 'Solve x^2 - 5x + 6 = 0', 'factor x^2 - 5x + 6', 'expand (x+2)^3', 'Divide x^2 - 1 by x - 1',
    'differentiate x^3', 'derivative of sqrt(x) at x = 4', 'integrate x^2 from 0 to 3', 'integrate x^2', 'limit of (x^2 - 1)/(x - 1) as x -> 1',
    'determinant of [[1,2],[3,4]]', 'determinant of [[1,2,3],[4,5,6],[7,8,10]]', 'inverse of [[1,2],[3,4]]', 'Prove that sin(x)^2 + cos(x)^2 = 1',
    '1/0', 'log(0)', 'graph y = x^2'].map((q) => [m, q, {}] as [any, string, Record<string, unknown>]),
  [m, ['Solve the system', 'x + y + z = 6', 'x - y + z = 2', '2x + y - z = 1'], {}],
  [b, 'Aa x Aa cross: probability of aa?', bio], [b, 'What is DNA polymerase?', bio],
];

describe('S5 structured-evidence property', () => {
  test('mathematics and biology: verified ⇔ a verified label, backed by a passed non-numerical check; numerical-only evidence is never verified', needs(MATH, BIO), async () => {
    let verified = 0; let numericalOnly = 0;
    for (const [s, q, extra] of CORPUS) {
      const r = await solve(s, q, extra);
      const e = r.evidence;
      assert.ok(e !== undefined && Array.isArray(e.checks), `${q}: no structured evidence`);
      assert.equal(e.verified, r.verified === true, `${q}: evidence.verified disagrees with verified (${summary(r)})`);
      assert.equal(VERIFIED_LABELS.has(e.label), r.verified === true, `${q}: label ${e.label} vs verified ${r.verified}`);
      if (r.verified === true) {
        verified++;
        assert.ok(e.checks.some((c: any) => c.passed === true && !NUMERIC_KINDS.has(c.kind)), `${q}: verified without a passed non-numerical check (${summary(r)})`);
        assert.ok(e.checks.every((c: any) => c.passed === true), `${q}: verified with a failed check (${summary(r)})`);
      }
      if (e.checks.length > 0 && e.checks.every((c: any) => NUMERIC_KINDS.has(c.kind))) {
        numericalOnly++;
        assert.notEqual(r.verified, true, `${q}: numerical-only evidence labelled ${e.label}`);
        assert.ok(e.label !== 'verified-exact', q);
      }
      if (e.category === 'curated') assertNotVerified(r, String(q));
    }
    assert.ok(verified >= 10 && numericalOnly >= 5, `non-vacuity: ${verified} verified, ${numericalOnly} numerical-only`);
  });
});
