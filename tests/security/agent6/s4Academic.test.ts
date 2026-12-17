// Agent 6 S4 — independent re-verification of Agent 3's academic-solver findings S6-F07, F09, F11,
// F12 and F13 (originally raised at Agent 3 `7526181`; Agent 3 head checked: `40e50b3`).
// Synthetic inputs only; no network, no device. Skips cleanly where src/subjects/ is absent (main).
//
// Verdicts encoded here (see the per-test titles):
//   S6-F07  linear algebra: verified fixed at 40e50b3 (failed at 7526181). Residual of the same class
//           outside linalg.ts (systems solver, solve.ts) kept as a TODO.
//   S6-F09  overflow reported as "undefined": still open at 40e50b3 (TODO).
//           S5: the narrow case below is verified fixed at d4ac3ea; residuals and the S6-F18
//           regression are TODO in s5Academic.test.ts (S6-F09 remains PARTIAL).
//   S6-F11  ~600-character effective input limit: still open at 40e50b3 (TODO). S5: verified fixed at d4ac3ea.
//   S6-F12  abort cannot interrupt a synchronous run: still open at 40e50b3 (TODO); the
//           already-aborted and cooperative (budget checkpoint) paths are kept as invariants.
//   S6-F13  1e12 magnitude limit not applied in calculus: still open at 40e50b3 (TODO).
//           S5: definite integrals verified fixed at d4ac3ea; derivative values and limits are
//           still unbounded (TODO in s5Academic.test.ts; S6-F13 remains PARTIAL).
//   New defects noticed during S4 (registered as S6-F16, S6-F17): TODO.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadOptional, needs, openFinding, repoPath } from './support.ts';

const MATH = 'src/subjects/math/solver.ts';
const LINALG = 'src/subjects/math/advanced/linalg.ts';
const m: any = (await loadOptional(MATH))?.createMathSolver();

function req(lines: string | string[], extra: Record<string, unknown> = {}): any {
  const arr = Array.isArray(lines) ? lines : [lines];
  return { notebook: {}, snapshot: {}, pageIndex: 0, question: arr.map((c) => ({ kind: 'text', content: c, confidence: 0.95, bbox: { x: 0, y: 0, width: 1, height: 1 } })),
    context: [], subject: 'mathematics', mode: 'full-explanation', detail: 'detailed', hintsFirst: false, ...extra };
}
const solve = (s: any, lines: string | string[], extra = {}) => s.solve(req(lines, extra), new AbortController().signal);
const analyze = (s: any, lines: string | string[], extra = {}) => s.analyze(req(lines, extra), new AbortController().signal);
const text = (r: any) => r.sections.map((s: any) => `${s.heading}: ${s.text}`).join('\n');
const answerOf = (r: any) => (r.sections.find((s: any) => /^answer$|final answer/i.test(s.heading))?.text ?? '');
const VERIFIED_LABELS = new Set(['verified-exact', 'verified-checked']);

/** An incorrect, undefined or unsupported outcome must never carry a verified claim. */
function assertNotVerified(r: any, what: string): void {
  assert.notEqual(r.verified, true, `${what}: verified:true on a result that must not be verified\n${text(r).slice(0, 300)}`);
  if (r.evidence !== undefined) {
    assert.notEqual(r.evidence.verified, true, `${what}: evidence.verified true`);
    assert.ok(!VERIFIED_LABELS.has(r.evidence.label), `${what}: evidence label ${r.evidence.label}`);
  }
}

// ---------------------------------------------------------------------------------------------
describe('S6-F07: linear-algebra verification claims are computed, not hard-coded', () => {
  test('linalg.ts sets no literal `passed: true`, and the checks it reports are real (independently verified fixed at Agent 3 40e50b3; failed at 7526181)', needs(MATH, LINALG), async () => {
    const src = readFileSync(repoPath(LINALG), 'utf8');
    const hard = src.split('\n').map((l, i) => [i + 1, l] as const).filter(([, l]) => /passed:\s*true\b/.test(l));
    assert.deepEqual(hard.map(([n]) => n), [], `hard-coded passed: true in linalg.ts at lines ${hard.map(([n, l]) => `${n}: ${l.trim().slice(0, 80)}`).join(' | ')}`);
    // Positive controls: values worked by hand, and the check that is claimed is reported as passed.
    // det [[1,2,0,0],[3,4,0,0],[0,0,1,0],[0,0,0,1]] = (1·4 − 2·3)·1·1 = −2.
    const d = await analyze(m, 'determinant of [[1,2,0,0],[3,4,0,0],[0,0,1,0],[0,0,0,1]]');
    assert.equal(d.status, 'solved'); assert.match(d.answer.text, /= (-|−)2$/); assert.equal(d.verification.passed, true);
    // [[2,0],[0,4]]⁻¹ = [1/2 0; 0 1/4]; A·A⁻¹ = I is exact, so it is the one case that may be verified.
    const inv = await solve(m, 'inverse of [[2,0],[0,4]]');
    assert.match(answerOf(inv), /1\/2 0; 0 1\/4/); assert.equal(inv.verified, true);
    if (inv.evidence !== undefined) assert.equal(inv.evidence.label, 'verified-exact');
  });

  test('singular / undefined / wrong linear-algebra outcomes are never labelled verified (independently verified fixed at Agent 3 40e50b3; failed at 7526181)', needs(MATH), async () => {
    // Negative controls: no inverse exists (det 0), the zero vector has no direction, a wrong claim.
    for (const q of ['inverse of [[1,2],[2,4]]', 'inverse of [[1,2,3],[4,5,6],[7,8,9]]', 'unit vector of (0,0,0)']) {
      const r = await solve(m, q);
      assert.match(text(r), /Undefined/, q);
      assertNotVerified(r, q);
    }
    // det [[1,2],[3,4]] = −2; the student's "det = 5" is wrong, so the result is not "verified".
    const wrong = await solve(m, ['Check my work: determinant of [[1,2],[3,4]]', 'det = 5'], { mode: 'check-my-work' });
    assertNotVerified(wrong, 'check-my-work det = 5');
  });

  test('S6-F07 residual (solve.ts): "no solution" / "infinitely many" systems no longer claim a substitution that is not performed (independently verified fixed at Agent 3 a93d30a; failed at d4ac3ea)', needs(MATH), async () => {
    // Positive control: a unique solution really is substituted (x = 2, y = 1).
    const ok = await solve(m, ['Solve the system', 'x + y = 3', 'x - y = 1']);
    assert.match(answerOf(ok), /x = 2, y = 1/); assert.match(text(ok), /\(1\): 3 = 3/);
    for (const [lines, ans] of [[['Solve the system', 'x + y = 2', 'x + y = 3'], /no solution/], [['Solve the system', 'x + y = 2', '2x + 2y = 4'], /infinitely many/]] as const) {
      const r = await solve(m, [...lines]);
      assert.match(answerOf(r), ans);
      const v = r.sections.find((s: any) => /verif/i.test(s.heading))?.text ?? '';
      assert.ok(!(r.verified === true && /substitution into every/i.test(v)),
        `${lines.slice(1).join('; ')}: verified via "${v}" — the named check (substitution) was not performed; the detail restates the elimination that produced the answer`);
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe('S6-F09: floating overflow is not reported as a domain error', () => {
  test('derivative of (x+1)^999 at x = 2 is reported as too large, not "undefined" (independently verified fixed at Agent 3 d4ac3ea; failed at 40e50b3)', needs(MATH), async () => {
    // Positive control: (x+1)^3 at 2 → 3(3)^2 = 27.
    const ok = await solve(m, 'derivative of (x+1)^3 at x = 2');
    assert.match(answerOf(ok), /slope is 27/);
    // Negative control: a real domain failure stays a domain failure (1/x at 0).
    const dom = await solve(m, 'derivative of 1/x at x = 0');
    assert.match(text(dom), /undefined at x = 0/);
    // 3^998·999 ≈ 1e479 overflows a double; it exists, so "undefined" is a false mathematical claim.
    for (const q of ['derivative of (x+1)^999 at x = 2', 'derivative of x^300 at x = 20']) {
      const r = await solve(m, q);
      assertNotVerified(r, q);
      assert.ok(!/undefined at x =/i.test(text(r)), `${q}: overflow reported as a domain error: ${text(r).match(/[^\n]*undefined at x =[^\n]*/i)?.[0]}`);
      assert.match(text(r), /too large|overflow|out of (the )?(supported )?range|larger than|safety limit/i, q);
    }
  });
});

// ---------------------------------------------------------------------------------------------
/** A check-my-work page: a header, 22 equivalent lines `2x + 3 + 0 + … = 11` (k zeros), then `x = 4`. */
function work(k: number): string[] {
  const mid = `2x + 3${' + 0'.repeat(k)} = 11`;
  return ['Check my work: solve 2x + 3 = 11', ...Array(22).fill(mid), 'x = 4'];
}
const len = (lines: string[]) => lines.join('\n').length;

describe('S6-F11: the documented 2000-character / 24-line input limit is the effective limit', () => {
  test('24-line check-my-work pages of 742 and 1974 characters (every line ≤ 90) are checked, not refused (independently verified fixed at Agent 3 d4ac3ea; failed at 40e50b3)', needs(MATH), async () => {
    // Positive control: the same page at 478 characters is checked and correct.
    const small = work(2);
    assert.ok(len(small) < 600 && small.length === 24);
    const r0 = await solve(m, small, { mode: 'check-my-work' });
    assert.match(text(r0), /Your work is correct/); assert.equal(r0.verified, true);
    // Negative control: above the documented 2000 characters the question is refused as too long.
    const big = work(20); big[0] = big[0] + ' '.repeat(Math.max(0, 2001 - len(big)));
    assert.ok(len(big) > 2000);
    assert.match(text(await solve(m, big, { mode: 'check-my-work' })), /longer than the supported limit/);
    for (const k of [5, 19]) {
      const lines = work(k);
      const n = len(lines);
      assert.ok(n > 600 && n <= 2000 && lines.length <= 24 && Math.max(...lines.map((l) => l.length)) <= 90, `fixture length ${n}`);
      const r = await solve(m, lines, { mode: 'check-my-work' });
      assert.ok(!/longer than the supported limit/.test(text(r)), `${n}-character, 24-line page refused: ${text(r).slice(0, 120)}`);
      assert.match(text(r), /Your work is correct/, `${n} chars`);
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe('S6-F12: cancellation of a solver run', () => {
  test('invariant: an already-aborted signal is rejected with its reason (original honoured at 7526181 too)', needs(MATH), async () => {
    const c = new AbortController(); const reason = new Error('synthetic abort');
    c.abort(reason);
    await assert.rejects(m.solve(req('Solve 2x + 3 = 11'), c.signal), (e) => e === reason);
    // Positive control: the same request with a live signal is answered.
    assert.match(answerOf(await solve(m, 'Solve 2x + 3 = 11')), /x = 4/);
  });

  test('invariant: an abort observed at a budget checkpoint during the run stops it (cooperative path)', needs(MATH), async () => {
    const reason = new Error('synthetic mid-run abort');
    let reads = 0;
    // Not aborted for the entry check; aborted from the first budget checkpoint onwards.
    const sig: any = { get aborted() { return ++reads > 2; }, reason, throwIfAborted() { if (this.aborted) throw reason; },
      addEventListener() {}, removeEventListener() {}, onabort: null };
    await assert.rejects(m.solve(req('Solve 2x + 3 = 11'), sig), (e) => e === reason);
    assert.ok(reads > 2, 'the signal was polled during the run');
  });

  test('an abort issued after solve() is called but before its promise settles is honoured (pre-start window; mid-run pre-emption is bounded by the 2 s budget only) (independently verified fixed at Agent 3 a93d30a; failed at d4ac3ea)', needs(MATH), async () => {
    // The engine runs synchronously inside solve(), so nothing issued after the call (a timer such as
    // AbortSignal.timeout, or the caller's own abort) can interrupt it; only the operation budget bounds
    // it. The fix may yield before or during the run; a time-based budget would need this test adjusted.
    const c = new AbortController(); const reason = new Error('synthetic late abort');
    const p = m.solve(req('Solve x^2 - 5x + 6 = 0'), c.signal);
    c.abort(reason);
    const outcome = await p.then((r: any) => ({ ok: true, r }), (e: unknown) => ({ ok: false, e }));
    assert.equal(outcome.ok, false, `abort after the call was ignored; the run completed: ${outcome.ok ? answerOf(outcome.r) : ''}`);
    assert.equal((outcome as any).e, reason);
  });
});

// ---------------------------------------------------------------------------------------------
describe('S6-F13: the documented 1e12 magnitude limit applies to calculus', () => {
  test('integrate x^8 from 0 to 10^26 is refused at the safety limit, not answered ≈ 1.1e233 (independently verified fixed at Agent 3 d4ac3ea; failed at 40e50b3)', needs(MATH), async () => {
    // Positive controls: ∫₀³ x² dx = 9; ∫₀¹⁰⁰⁰ x dx = 500000 (below 1e12).
    assert.match(answerOf(await solve(m, 'integrate x^2 from 0 to 3')), /(^|\D)9(\D|$)/);
    assert.match(answerOf(await solve(m, 'integrate x from 0 to 1000')), /500000/);
    // Negative control: arithmetic over the float range is refused at the exponent limit.
    assert.match(text(await solve(m, '10^400')), /safety limit/);
    const q = 'integrate x^8 from 0 to 100000000000000000000000000';
    const r = await analyze(m, q);
    assert.notEqual(r.status, 'solved', `${q}: answered ${r.answer?.text} although the documented magnitude limit is 1e12`);
    assert.match(r.reason ?? '', /limit|range/i);
    assertNotVerified(await solve(m, q), q);
  });
});

// ---------------------------------------------------------------------------------------------
describe('S4 new defects noticed while re-verifying (provisional IDs)', () => {
  test('S6-F16: "x -> 1e3" in a limit is read as x → 1000, not x → 1 (independently verified fixed at Agent 3 a93d30a; failed at d4ac3ea)', needs(MATH), async () => {
    // Positive control: a plain target is read correctly (1000² = 1000000).
    assert.match(answerOf(await solve(m, 'limit of x^2 as x -> 1000')), /1000000/);
    // Arithmetic refuses scientific notation as ambiguous; the limit parser silently drops "e3".
    assert.doesNotMatch(text(await solve(m, '5e3 + 1')), /^Answer:/m);
    for (const [q, wrong] of [['limit of x^2 as x -> 1e3', /lim = 1$/], ['limit of x as x -> 3e2', /lim = 3$/]] as const) {
      const r = await solve(m, q);
      assert.doesNotMatch(answerOf(r), wrong, `${q}: target misread (${r.sections[0]?.text})`);
    }
  });

  test('S6-F17: the derivative of sqrt(x) is printed as an unambiguous 1/(2√x), consistent with the slope (independently verified fixed at Agent 3 a93d30a; failed at d4ac3ea)', needs(MATH), async () => {
    // Positive control: √(x + 1) is printed correctly, and the slope of √x at 4 is 1/4.
    assert.match(answerOf(await solve(m, 'derivative of sqrt(x+1)')), /1\/\(2√\(x \+ 1\)\)/);
    const r = await solve(m, 'derivative of sqrt(x) at x = 4');
    assert.match(answerOf(r), /slope is ≈ 0\.25/);
    assert.doesNotMatch(answerOf(r), /f′\(x\) = \(1\/2\)√\(x\)/, `printed formula contradicts the slope: ${answerOf(r)}`);
  });
});

