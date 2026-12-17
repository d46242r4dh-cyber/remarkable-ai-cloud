// Agent 3 closure (label audit): a "verified" label needs a check that ran. These results used to
// report a check that was never computed ("Exact rational arithmetic ✓", "Range check ✓",
// "Conversion factor check ✓"). Each is now checked independently, or labelled unverified when no
// independent check exists. Expected values are worked by hand. Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { createPhysicsSolver } from '../../../../src/subjects/physics/solver.ts';
import { createBiologySolver } from '../../../../src/subjects/biology/solver.ts';
import { checkLine, checkQuadratic, checkTwoPoints, lineFeatures } from '../../../../src/subjects/math/functions.ts';
import { checkTransformation } from '../../../../src/subjects/math/advanced/functions.ts';
import { parseStatement, parseExpression } from '../../../../src/subjects/math/parser.ts';
import { Q } from '../../../../src/subjects/math/rational.ts';
import { Budget } from '../../../../src/subjects/math/shared/limits.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';

const m = createMathSolver(); const p = createPhysicsSolver();
const math = (q: string) => m.analyze(request([q], { mode: 'full-explanation', hintsFirst: false }), signal());
const UNCHECKED = /^(Exact rational arithmetic|Range check|Exact formula|Exact evaluation of each piece)$/;

async function checked(q: string, method: RegExp, label = 'verified-exact') {
  const r = await math(q);
  assert.equal(r.status, 'solved', `${q}: ${r.status} ${r.reason ?? ''}`);
  assert.doesNotMatch(r.verification!.method, UNCHECKED, q);
  assert.match(r.verification!.method, method, `${q}: ${r.verification!.method}`);
  assert.equal(r.verification!.passed, true, `${q}: ${r.verification!.detail}`);
  assert.equal(r.evidence!.label, label, q);
  return r;
}

describe('lines and quadratics are checked by substitution into the original equation', () => {
  test('quadratic features: y = x^2 - 4x + 3 (vertex (2, -1), intercepts (0, 3), (1, 0), (3, 0))', async () => {
    const r = await checked('Find the vertex and intercepts of y = x^2 - 4x + 3', /substitution into the original/i);
    assert.match(r.verification!.detail, /y\(2\) = -1/);
  });
  test('irrational and absent x-intercepts are checked too (y = x^2 - 2, y = x^2 + 1)', async () => {
    await checked('Find the vertex and intercepts of y = x^2 - 2', /substitution into the original/i);
    await checked('Find the vertex and intercepts of y = x^2 + 1', /substitution into the original/i);
  });
  test('line features: 2x + 3y = 6 (slope -2/3, intercepts (0, 2) and (3, 0))', async () => {
    const r = await checked('Find the slope and intercepts of 2x + 3y = 6', /substitution into the original/i);
    assert.match(r.verification!.detail, /\(0, 2\)/);
    assert.match(r.verification!.detail, /\(3, 0\)/);
  });
  test('two points: the line through (1, 2) and (3, 6) is y = 2x', async () => {
    const r = await checked('Find the slope of the line through (1, 2) and (3, 6)', /substitution/i);
    assert.match(r.answer!.text, /y = 2x/);
  });
  test('each check fails on a wrong value (the checks are not restatements)', () => {
    const b = () => new Budget();
    assert.equal(checkTwoPoints([Q(1n), Q(2n)], [Q(3n), Q(6n)], 'y = 2x + 1', b()).passed, false);
    assert.equal(checkTwoPoints([Q(1n), Q(2n)], [Q(3n), Q(6n)], 'y = 2x', b()).passed, true);
    const line = parseStatement('2x + 3y = 6') as { lhs: never; rhs: never };
    const other = lineFeatures(parseStatement('2x + 3y = 9') as never, b());
    assert.equal(checkLine(line, other, b()).passed, false);
    assert.equal(checkLine(line, lineFeatures(line, b()), b()).passed, true);
    const f = parseExpression('x^2 - 4x + 3');
    assert.equal(checkQuadratic(f, Q(1n), Q(-4n), Q(3n), [Q(2n), Q(-1n)], b()).passed, true);
    assert.equal(checkQuadratic(f, Q(1n), Q(-4n), Q(3n), [Q(2n), Q(1n)], b()).passed, false, 'wrong vertex value');
    assert.equal(checkQuadratic(f, Q(1n), Q(-4n), Q(4n), [Q(2n), Q(-1n)], b()).passed, false, 'wrong coefficient');
  });
});

describe('transformations, piecewise values, probability rules, logarithms and long sequences', () => {
  test('transformation parameters are checked with a sample function (y = 2f(3x - 6) + 1, (1, 4) → (7/3, 9))', async () => {
    const r = await checked('Describe the transformations from y = f(x) to y = 2f(3x - 6) + 1 and map the point (1, 4)', /sample function/i);
    assert.match(r.answer!.text, /\(7\/3, 9\)/);
    const b = () => new Budget();
    assert.equal(checkTransformation('2f(3x - 6) + 1', { a: Q(2n), b: Q(3n), h: Q(2n), k: Q(1n) }, null, b()).passed, true);
    assert.equal(checkTransformation('2f(3x - 6) + 1', { a: Q(2n), b: Q(3n), h: Q(-2n), k: Q(1n) }, null, b()).passed, false, 'wrong h');
    assert.equal(checkTransformation('2f(3x - 6) + 1', { a: Q(2n), b: Q(3n), h: Q(2n), k: Q(1n) }, [Q(1n), Q(4n), Q(3n), Q(9n)], b()).passed, false, 'wrong mapped x');
  });
  test('piecewise values and continuity are recomputed independently (f(3) = 7, f(-2) = 4, a jump at x = 1)', async () => {
    const r = await checked('f(x) = { x^2 if x < 1; 2x + 1 if x ≥ 1 }. Find f(3) and f(-2). Is f continuous at x = 1?', /independent exact recomputation/i);
    assert.match(r.answer!.text, /f\(3\) = 7; f\(-2\) = 4; not continuous at x = 1/);
  });
  test('probability rules are checked by an independent relation, not a 0–1 range (P(A or B) = 0.65)', async () => {
    const r = await checked('P(A) = 0.3 and P(B) = 0.5 and A and B are independent. Find P(A or B)', /complement|independent relation/i);
    assert.match(r.answer!.text, /0\.65/);
  });
  test('a logarithm is checked by computing the power (log_4(2) = 1/2: 4^(1/2) = 2)', async () => {
    const r = await checked('Evaluate log_4(2)', /exact power/i);
    assert.match(r.verification!.detail, /= 2/);
  });
  test('a sequence beyond direct generation is checked by binary splitting of the recurrence (S_1000 = 2001000, a_1000 = 3999)', async () => {
    const s = await checked('Find the sum of the first 1000 terms of the arithmetic sequence 3, 7, 11, ...', /recurrence/i);
    assert.match(s.answer!.text, /2001000/);
    const t = await checked('Find the 1000th term of the arithmetic sequence 3, 7, 11, ...', /recurrence/i);
    assert.match(t.answer!.text, /3999/);
  });
});

describe('physics: a conversion with no independent check is not labelled verified; units are the quantity\'s own', () => {
  const phys = (q: string) => request([q], { subject: 'physics', mode: 'full-explanation', hintsFirst: false });
  for (const [q, want] of [['A car moves at 72 km/h. What is its speed in m/s?', /v = 20 m\/s/], ['A wheel spins at 120 rpm. Find its angular velocity.', /ω = 13 rad\/s/]] as const) {
    test(`"${q}" is answered, labelled unverified, and says why`, async () => {
      const r = await p.analyze(phys(q), signal());
      assert.match(r.answer!.text, want);
      assert.equal(r.evidence!.label, 'unverified');
      assert.ok(r.notices.some((n) => /not independently checked/i.test(n)), JSON.stringify(r.notices));
      assert.equal((await p.solve(phys(q), signal())).verified, false);
    });
  }
  test('angular velocity is in rad/s, never Hz (120 rpm is 2 Hz, not 12.6 Hz)', async () => {
    for (const q of ['A wheel spins at 120 rpm. Find its angular velocity.', 'A wheel of radius 0.5 m turns so its rim moves at 4 m/s. Find its angular velocity.']) {
      const out = (await p.solve(phys(q), signal())).sections.map((s) => s.text).join('\n');
      assert.doesNotMatch(out, /\bHz\b/, q);
      assert.match(out, /rad\/s/, q);
    }
  });
});

describe('biology: the X-linked count check computes what it states', () => {
  test('X^H X^h × X^H Y: four boxes, two of them sons, P(affected son) = 1/2', async () => {
    const r = await createBiologySolver().analyze(request(['X^H X^h x X^H Y. What is the probability that a son has haemophilia?'], { subject: 'biology', mode: 'full-explanation', hintsFirst: false }), signal());
    assert.match(r.answer!.text, /1\/2/);
    assert.equal(r.verification!.passed, true);
    assert.match(r.verification!.detail, /4 boxes\), and 2 of them are sons/);
  });
});

describe('student work: a recognised wrong value is a proven mistake with a likely cause, never a "wording" match', () => {
  // Worked by hand: 30 N east + 40 N north gives |R| = √(30² + 40²) = 50 N, so 70 N (the sizes added)
  // is wrong by calculation. Tt × Tt gives phenotypes 3:1, so 1:2:1 (the genotype ratio) is wrong
  // under the stated Mendelian model. In both the cause is the likely part, not the mistake.
  const b = createBiologySolver();
  const CASES = [
    { solver: p, subject: 'physics', q: 'Find the resultant of a 30 N force east and a 40 N force north. My answer is 70 N.' },
    { solver: b, subject: 'biology', q: 'Tt x Tt: what is the phenotype ratio? My answer: 1:2:1' },
  ] as const;
  for (const c of CASES) {
    test(`${c.subject}: "${c.q}"`, async () => {
      const req = request([c.q], { subject: c.subject, mode: 'check-my-work', hintsFirst: false });
      const r = await c.solver.analyze(req, signal());
      assert.equal(r.work?.status, 'incorrect');
      assert.ok(r.work!.findings.some((f) => f.kind === 'misconception'), 'the finding is still a misconception (the learning signal is unchanged)');
      const check = (await c.solver.solve(req, signal())).sections.find((s) => s.heading === 'Check of your work')!.text;
      assert.doesNotMatch(check, /wording|curated list/i, check);
      assert.match(check, /Status: verified error, suspected cause/);
      assert.match(check, /definitely wrong/);
      assert.notEqual(r.evidence!.category, 'suspected');
      assert.ok(!r.evidence!.uncertainty.some((u) => /not proven wrong/i.test(u)), JSON.stringify(r.evidence!.uncertainty));
      assert.equal(r.evidence!.verified, false, 'a wrong answer is never verified');
    });
  }
  test('control: a statement matched on its wording alone stays suspected', async () => {
    const req = request(['Antibiotics kill viruses.'], { subject: 'biology', mode: 'check-my-work', hintsFirst: false });
    const r = await b.analyze(req, signal());
    assert.equal(r.evidence!.category, 'suspected');
    assert.equal(r.evidence!.label, 'unverified');
    const check = (await b.solve(req, signal())).sections.find((s) => s.heading === 'Check of your work')!.text;
    assert.match(check, /Status: suspected — the wording matches a known pattern/);
  });
});
