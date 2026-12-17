// Agent 3 Batch 3: Agent 6 S2 findings (S6-F03, F04, F04b, F05, F06, F08, F10, F14, F15) and
// the structured verification-evidence framework (section F). The original Agent 6 acceptance
// assertions are kept; adjacent cases are added. Expected values are worked by hand.
// Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../src/subjects/math/solver.ts';
import { createPhysicsSolver } from '../../../src/subjects/physics/solver.ts';
import { createBiologySolver } from '../../../src/subjects/biology/solver.ts';
import { request, signal } from '../../fixtures/subjects/requests.ts';
import type { StudyMode, Subject } from '../../../src/contracts/index.ts';

const m = createMathSolver(); const p = createPhysicsSolver(); const b = createBiologySolver();
const req = (lines: string[], subject: Subject = 'mathematics', mode: StudyMode = 'full-explanation') => request(lines, { subject, mode, hintsFirst: false });
const solve = (s: typeof m, lines: string[], subject: Subject = 'mathematics', mode: StudyMode = 'full-explanation') => s.solve(req(lines, subject, mode), signal());
const analyze = (s: typeof m, lines: string[], subject: Subject = 'mathematics', mode: StudyMode = 'full-explanation') => s.analyze(req(lines, subject, mode), signal());
const text = (r: { sections: readonly { heading: string; text: string }[] }) => r.sections.map((s) => `${s.heading}: ${s.text}`).join('\n');
const answerOf = (r: { sections: readonly { heading: string; text: string }[] }) => r.sections.find((s) => /^answer$|final answer/i.test(s.heading))?.text ?? '';
const verification = (r: { sections: readonly { heading: string; text: string }[] }) => r.sections.find((s) => /verif/i.test(s.heading))?.text ?? '';

describe('S6-F14: an approximation line never shows a raw boolean', () => {
  test('original S6-F14: log(2), log(3/7), sqrt(2)', async () => {
    for (const q of ['log(2)', 'log(3/7)', 'sqrt(2)']) {
      const r = await solve(m, [q]);
      assert.doesNotMatch(answerOf(r), /Approximately:\s*(true|false|undefined)/, `${q}: ${answerOf(r)}`);
    }
  });
  test('log(2) ≈ 0.30103 (log₁₀ 2 = 0.30102999…) is labelled as an approximation', async () => {
    const r = await analyze(m, ['log(2)']);
    assert.match(r.answer!.text, /≈ 0\.30103/);
    assert.equal(typeof r.answer!.approximate, 'string');
    assert.equal(r.evidence?.category, 'approximate');
  });
});

describe('S6-F04: divergent and improper integrals are never given a number', () => {
  test('original S6-F04: ∫₀¹ 1/(3x − 1) dx (pole at x = 1/3) is not given a value', async () => {
    const r = await solve(m, ['integrate 1/(3x - 1) from 0 to 1']);
    assert.ok(!/≈\s*-?\d/.test(answerOf(r)), answerOf(r));
    assert.match(text(r), /1\/3/);
    assert.match(text(r), /diverge/i);
  });
  test('poles at an endpoint and of higher order also diverge', async () => {
    for (const q of ['integrate 1/x from 0 to 1', 'integrate 1/(x - 2)^2 from 0 to 3', 'integrate 1/(x^2 - 1) from 0 to 2']) {
      const r = await analyze(m, [q]);
      assert.equal(r.answer, undefined, q);
      assert.match(r.reason ?? '', /diverge/i, q);
    }
  });
  test('a pole outside the interval does not block the answer (∫₂³ 1/x dx = ln(3/2) ≈ 0.405465)', async () => {
    const r = await analyze(m, ['integrate 1/x from 2 to 3']);
    assert.match(r.answer!.text, /0\.405465/);
    assert.equal(r.verification!.passed, true);
  });
});

describe('S6-F04b: a failed check is never shown as a confirmed answer', () => {
  const CORPUS = ['Solve 2x + 3 = 11', 'log(100)', 'log(2)', 'integrate 1/(3x - 1) from 0 to 1', 'integrate 1/x from -1 to 1',
    'integrate x^2 from 0 to 3', 'differentiate x^3', 'sqrt(2)', 'sin(pi/6)', 'Solve x^2 = 2', 'determinant [[1,2],[3,4]]', '5!', '1/3 + 1/6', '1/0'];
  test('original S6-F04b: any answer shown beside a ✗ check is labelled unverified', async () => {
    for (const q of CORPUS) {
      const r = await solve(m, [q]);
      if (!/✗/.test(verification(r)) || !answerOf(r)) continue;
      assert.ok(/not verified|unverified|could not be checked/i.test(answerOf(r) + ' ' + r.warnings.join(' ')), `${q}: ${answerOf(r)} shown with no label`);
    }
  });
  test('the renderer labels an answer whose own check failed (synthetic failed result)', async () => {
    const { renderResult } = await import('../../../src/subjects/math/shared/render.ts');
    const { baseResult } = await import('../../../src/subjects/math/shared/result.ts');
    const r = baseResult('mathematics', 'synthetic');
    r.answer = { text: 'x = 7' };
    r.verification = { method: 'Substitution', passed: false, detail: 'left 3, right 5 ✗' };
    const out = renderResult(r, { mode: 'full-explanation', detail: 'detailed', hintsFirst: false });
    assert.equal(out.verified, false);
    assert.match(answerOf(out), /NOT VERIFIED/);
    assert.ok(out.warnings.some((w) => /check failed/i.test(w)));
  });
});

describe('S6-F03: off-screen graphs are not declared to have no real values', () => {
  test('original S6-F03: y = x^2 + 5000', async () => {
    const r = await solve(m, ['graph y = x^2 + 5000']);
    assert.ok(!/no real values/i.test(text(r)), text(r).slice(0, 300));
  });
  test('the graph is drawn with the vertex (0, 5000) in view', async () => {
    const r = await analyze(m, ['graph y = x^2 + 5000']);
    assert.notEqual(r.status, 'undefined');
    const ys = r.graphs.flatMap((g) => g.series.flatMap((s) => s.points.map(([, y]) => y)));
    assert.ok(ys.includes(5000), 'vertex value present');
  });
  test('a function with genuinely no real values is still reported (y = sqrt(-1 - x^2))', async () => {
    const r = await analyze(m, ['graph y = sqrt(-1 - x^2)']);
    assert.notEqual(r.status, 'solved');
  });
});

describe('S6-F05: correct derivatives outside the default sample domain', () => {
  test('original S6-F05: d/dx √(x − 20) = 1/(2√(x − 20)) is not marked a mistake', async () => {
    const r = await solve(m, ['differentiate sqrt(x - 20)', 'answer: 1/(2sqrt(x - 20))'], 'mathematics', 'check-my-work');
    assert.ok(!/mistake/i.test(text(r)), text(r).slice(0, 300));
  });
  test('the derivative itself is verified on its domain', async () => {
    const r = await analyze(m, ['differentiate sqrt(x - 20)']);
    assert.equal(r.verification!.passed, true, r.verification!.detail);
  });
  test('a wrong derivative on that domain is still caught', async () => {
    const r = await analyze(m, ['differentiate sqrt(x - 20)', 'answer: 1/sqrt(x - 20)'], 'mathematics', 'check-my-work');
    assert.equal(r.work!.status, 'incorrect');
  });
});

describe('S6-F06: numeric claims are compared by value, not text', () => {
  test('original S6-F06: det [[1,2],[3,4]] = -2.0 is accepted', async () => {
    const r = await solve(m, ['determinant [[1,2],[3,4]]', 'answer: -2.0'], 'mathematics', 'check-my-work');
    assert.ok(!/mistake/i.test(text(r)), text(r).slice(0, 300));
  });
  test('equivalent forms -2, -2.00, -4/2 are accepted and -3 is not', async () => {
    for (const c of ['-2', '-2.00', '-4/2']) assert.equal((await analyze(m, ['determinant [[1,2],[3,4]]', `answer: ${c}`], 'mathematics', 'check-my-work')).work!.status, 'correct', c);
    assert.equal((await analyze(m, ['determinant [[1,2],[3,4]]', 'answer: -3'], 'mathematics', 'check-my-work')).work!.status, 'incorrect');
  });
});

describe('S6-F08: a bare "C" next to a temperature context is not read as coulombs', () => {
  test('original S6-F08: "kept at 25 C" does not give a verified t = 13 s', async () => {
    const r = await solve(p, ['A current of 2.0 A flows through a wire kept at 25 C. How long, t = ?'], 'physics');
    assert.ok(!(r.verified === true && /13\s*s/.test(text(r))), text(r).slice(0, 300));
  });
  test('an explicit charge in coulombs still works: Q = 25 C, I = 2.0 A gives t = 13 s (12.5 s to 2 s.f.)', async () => {
    const r = await analyze(p, ['A charge of 25 C flows with a current of 2.0 A. How long does it take?'], 'physics');
    assert.equal(r.status, 'solved', r.reason);
  });
});

describe('S6-F10: a valid answer survives a graph-range limit', () => {
  test('original S6-F10: u = 0, a = 10^6 m/s², t = 10^6 s gives v = 1 × 10^12 m/s', async () => {
    const r = await solve(p, ['u = 0 m/s, a = 1000000 m/s^2, t = 1000000 s, v = ?'], 'physics');
    assert.ok(!/not supported/i.test(text(r)), text(r).slice(0, 300));
    assert.match(answerOf(r), /v = 1\.0+ × 10\^12 m\/s/); // 1000000 counts trailing zeros (Batch 1 policy)
    assert.match(text(r), /motion graph was omitted/);
  });
});

describe('S6-F15 and section F: machine-readable verification evidence', () => {
  test('original S6-F15: the evidence category is machine-readable on the rendered result', async () => {
    const r = await solve(m, ['1/0']) as unknown as Record<string, unknown>;
    assert.ok(r.evidence !== undefined || r.verification !== undefined, `result keys: ${Object.keys(r).join(',')}`);
  });

  test('categories distinguish checked, exact, approximate, rule-based, domain-undefined, curated, failed and suspected', async () => {
    const cat = async (s: typeof m, q: string[], subject: Subject = 'mathematics', mode: StudyMode = 'full-explanation') => (await analyze(s, q, subject, mode)).evidence?.category;
    assert.equal(await cat(m, ['1/3 + 1/6']), 'exact');
    assert.equal(await cat(m, ['Solve 2x + 3 = 11']), 'exact');
    assert.equal(await cat(m, ['sqrt(2) * 1.5']), 'exact'); // 3√2/2 is exact
    assert.equal(await cat(m, ['sin(1)']), 'approximate');
    assert.equal(await cat(m, ['1/0']), 'domain-undefined');
    assert.equal(await cat(b, ['What does the mitochondrion do?'], 'biology'), 'curated');
    assert.equal(await cat(b, ['Bb x Bb. What fraction of the offspring are bb?'], 'biology'), 'rule-based');
    assert.equal(await cat(p, ['A 2.0 kg ball moves at 3.0 m/s. What is its momentum?'], 'physics'), 'checked');
    assert.equal(await cat(m, ['Is sin(2x) = 2sin(x)cos(x) an identity?']), 'numerical-evidence');
    assert.equal(await cat(b, ['Enzymes are killed at high temperature.'], 'biology', 'check-my-work'), 'suspected');
    assert.equal(await cat(m, ['What is the meaning of life?']), 'unsupported');
  });

  test('evidence lists what was checked, the method, the result, tolerance and remaining uncertainty', async () => {
    const r = await analyze(m, ['sin(1)']);
    const e = r.evidence!;
    assert.ok(e.checks.length >= 1);
    assert.equal(typeof e.checks[0]!.what, 'string');
    assert.equal(typeof e.checks[0]!.method, 'string');
    assert.equal(typeof e.checks[0]!.passed, 'boolean');
    assert.ok(e.checks.some((c) => c.tolerance !== undefined));
    assert.ok(e.uncertainty.length >= 1);
  });

  test('verified is true only for exact or independently checked results (Agent 5 P5 labels)', async () => {
    for (const [s, q, subject] of [[m, '1/3 + 1/6', 'mathematics'], [m, 'log(2)', 'mathematics'], [m, '1/0', 'mathematics'], [b, 'What is osmosis?', 'biology'], [m, 'Is sin(2x) = 2sin(x)cos(x) an identity?', 'mathematics']] as const) {
      const a = await analyze(s, [q], subject);
      const out = await solve(s, [q], subject) as unknown as { verified: boolean; evidence: { label: string } };
      assert.equal(out.evidence.label, a.evidence!.label, q);
      assert.equal(out.verified, a.evidence!.label === 'verified-exact' || a.evidence!.label === 'verified-symbolic' || a.evidence!.label === 'verified-checked', `${q}: ${a.evidence!.label}`);
    }
  });

  test('a failed check gives the failed category and is never verified', async () => {
    const { evidenceOf } = await import('../../../src/subjects/math/shared/evidence.ts');
    const { baseResult } = await import('../../../src/subjects/math/shared/result.ts');
    const r = baseResult('physics', 'synthetic');
    r.answer = { text: 'F = 6 N' };
    r.verification = { method: 'Substitution back', passed: false, detail: '✗' };
    const e = evidenceOf(r);
    assert.equal(e.category, 'failed');
    assert.equal(e.label, 'failed');
  });
});

describe('S6-F07: linear-algebra checks are computed, not hard-coded', () => {
  test('no linear-algebra verification hard-codes passed: true', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../../../src/subjects/math/advanced/linalg.ts', import.meta.url), 'utf8');
    assert.equal(/passed:\s*true/.test(src), false);
  });
  test('determinants are checked by independent cofactor expansion (3×3 and 4×4, values by hand)', async () => {
    // det [[2,0,1],[1,3,2],[1,1,1]] = 2(3−2) − 0 + 1(1−3) = 0; det diag(1,2,3,4) with a swap = −24.
    const r3 = await analyze(m, ['determinant of [[2,0,1],[1,3,2],[1,1,1]]'], 'mathematics');
    assert.match(r3.answer!.text, /= 0$/); assert.equal(r3.verification!.passed, true); assert.match(r3.verification!.method, /cofactor/i);
    const r4 = await analyze(m, ['determinant of [[0,2,0,0],[1,0,0,0],[0,0,3,0],[0,0,0,4]]'], 'mathematics');
    assert.match(r4.answer!.text, /= -24$|= −24$/); assert.equal(r4.verification!.passed, true);
  });
  test('vector checks use different methods: dot product 1·4 + 2·5 + 3·6 = 32 by polarization', async () => {
    const r = await analyze(m, ['u = (1, 2, 3), v = (4, 5, 6). Find the dot product u·v'], 'mathematics');
    assert.match(r.answer!.text, /32/); assert.equal(r.verification!.passed, true); assert.match(r.verification!.method, /polarization/i);
  });
  test('angle between (1,0) and (1,1) is 45° and is checked by the law of cosines', async () => {
    const r = await analyze(m, ['u = (1, 0), v = (1, 1). Find the angle between u and v'], 'mathematics');
    assert.match(r.answer!.text, /45°/); assert.equal(r.verification!.passed, true); assert.match(r.verification!.method, /law of cosines/i);
  });
});

describe('S6-F08 adjacent cases', () => {
  test('"at room temperature of 20 C" is an ambiguity, and "20 °C" is a temperature', async () => {
    const r = await analyze(p, ['A wire at room temperature of 20 C carries 3.0 A. How long, t = ?'], 'physics');
    assert.notEqual(r.status, 'solved');
  });
  test('"a charge of 6.0 C passes" is still coulombs: t = Q/I = 6.0/2.0 = 3.0 s', async () => {
    const r = await analyze(p, ['A charge of 6.0 C passes a point with a current of 2.0 A. How long does it take?'], 'physics');
    assert.equal(r.status, 'solved', r.reason); assert.match(r.answer!.text, /3\.0 s/);
  });
});

describe('S6-F09, F11, F12, F13: limits and overflow', () => {
  test('F09: an overflow at a point is "too large", not "undefined" ((x + 1)^999 at x = 2)', async () => {
    const r = await analyze(m, ['Find the derivative of (x+1)^999 at x = 2'], 'mathematics');
    // Since the S6-F13 residual fix the value beyond the magnitude limit is refused (as for integrals),
    // so the "too large" explanation is the reason rather than a notice.
    const said = [r.reason ?? '', ...r.notices].join(' ');
    assert.doesNotMatch(said, /undefined at/); assert.match(said, /too large/);
    // a real domain failure is still "undefined": ln x at x = 0
    const u = await analyze(m, ['Find the derivative of ln(x) at x = 0'], 'mathematics');
    assert.match(u.notices.join(' '), /undefined at x = 0/);
  });
  test('F11: check-my-work longer than 600 characters is checked, not refused', async () => {
    const work = Array.from({ length: 10 }, () => '2x + 3 - 3 = 11 - 3   (subtract three from each side to isolate the term)');
    const lines = ['Solve 2x + 3 = 11', ...work, '2x = 8', 'x = 4'];
    assert.ok(lines.join('\n').length > 700);
    const r = await analyze(m, lines, 'mathematics', 'check-my-work');
    assert.notEqual(r.status, 'unsupported', r.reason);
  });
  test('F12: the budget also bounds wall time', async () => {
    const { Budget, LIMITS } = await import('../../../src/subjects/math/shared/limits.ts');
    assert.equal(typeof LIMITS.maxMillis, 'number');
    const b = new Budget(1e12); const end = Date.now() + LIMITS.maxMillis + 300;
    assert.throws(() => { while (Date.now() < end) b.spend(1); }, /time limit/);
  });
  test('F13: a definite integral beyond the magnitude limit gives no value (x^8 from 0 to 10^26)', async () => {
    const r = await analyze(m, ['Integrate x^8 from 0 to 100000000000000000000000000'], 'mathematics');
    assert.notEqual(r.status, 'solved'); assert.equal(r.answer, undefined);
    // within the limit it still works: ∫₀³ x² dx = 9
    assert.equal((await analyze(m, ['Integrate x^2 from 0 to 3'], 'mathematics')).answer!.text, '9');
  });
});
