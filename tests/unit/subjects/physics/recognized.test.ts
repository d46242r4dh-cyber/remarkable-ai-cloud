// Agent 3: recognized physics input (LaTeX values and units), symbol meaning, physically
// impossible givens and bare-symbol targets. Expected values worked by hand. Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPhysicsSolver } from '../../../../src/subjects/physics/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';

const p = createPhysicsSolver();
const analyze = (lines: string[]) => p.analyze(request(lines, { subject: 'physics', mode: 'full-explanation', hintsFirst: false }), signal());
const label = (r: { evidence?: { label: string } }) => r.evidence?.label;

describe('recognized LaTeX values and units are read as quantities', () => {
  const cases: [string, string[], RegExp][] = [
    // F = ma = 5 × 2 = 10 N
    ['\\mathrm units', ['$m=5\\,\\mathrm{kg}', '$a=2\\,\\mathrm{m/s^{2}}', 'Find the net force.'], /^F = 10 N/],
    // v = u + at = 3 + 2 × 4 = 11 m/s; units written m\,s^{-1}
    ['negative unit powers', ['$u=3\\,\\mathrm{m\\,s^{-1}}', '$a=2\\,\\mathrm{m\\,s^{-2}}', '$t=4\\,\\mathrm{s}', 'Find the final velocity.'], /^v = 11 m\/s/],
    // I = V/R = 12/4 = 3.0 A
    ['\\Omega', ['$V=12\\,\\mathrm{V}', '$R=4\\,\\Omega', 'Find the current.'], /^I = 3\.0 A/],
    // f = v/λ = 3.0e8 / 500e-9 = 6.0e14 Hz
    ['\\times10^{8} and \\lambda', ['$v=3.0\\times10^{8}\\,\\mathrm{m/s}', '$\\lambda=500\\,\\mathrm{nm}', 'Find the frequency.'], /^f = 6\.0 × 10\^14 Hz/],
    // F_f = μmg = 0.2 × 10 × 9.8 = 19.6 N, 1 s.f. from μ = 0.2
    ['\\mu', ['$\\mu=0.2', '$m=10\\,\\mathrm{kg}', 'Find the friction force on a horizontal surface.'], /^F_f = 2 × 10\^1 N/],
    // P = W/t = 50/10 = 5.0 W
    ['\\text units', ['$W=50\\text{ J}', '$t=10\\text{ s}', 'Find the power.'], /^P = 5\.0 W/],
  ];
  for (const [name, lines, want] of cases) {
    test(name, async () => {
      const r = await analyze(lines);
      assert.equal(r.status, 'solved', `${r.reason ?? ''}`);
      assert.match(r.answer?.text ?? '', want);
    });
  }
  test('a unit written with spaces between its parts is one unit (10 kg m/s is a momentum)', async () => {
    // v = p/m = 10/2 = 5.0 m/s
    const r = await analyze(['The momentum is 10 kg m/s and the mass is 2 kg. Find the velocity.']);
    assert.equal(r.status, 'solved', r.reason);
    assert.match(r.answer?.text ?? '', /^v = 5\.0 m\/s/);
  });
});

describe('a correctly written value is never reported as a verified error', () => {
  test('LaTeX values next to a formula (F=ma, m=5\\text{ kg}, a=2\\text{ m s}^{-2}) are not mistakes', async () => {
    const r = await analyze(['$F=ma, m=5\\text{ kg}, a=2\\text{ m s}^{-2}']);
    assert.notEqual(r.status, 'checked');
    assert.notEqual(label(r), 'failed');
    assert.equal((r.work?.findings ?? []).length, 0);
  });
  test('an unrecognized LaTeX command makes a line unreadable, not wrong', async () => {
    const r = await analyze(['$m=5\\foo{kg}', '$a=2\\,\\mathrm{m/s^{2}}', 'Find the net force.']);
    assert.notEqual(label(r), 'failed');
    assert.ok(!(r.work?.findings ?? []).some((f) => /foo/.test(f.stepText ?? '')));
  });
  test('c with a speed unit is the speed of light, not a specific heat capacity', async () => {
    // f = c/λ = 3.0e8 / 500e-9 = 6.0e14 Hz
    for (const lines of [['c = 3.0 × 10^8 m/s and λ = 500 nm. Find the frequency.'], ['$c=3.0\\times10^{8}\\,\\mathrm{m/s}', '$\\lambda=500\\,\\mathrm{nm}', 'Find the frequency.']]) {
      const r = await analyze(lines);
      assert.equal(r.status, 'solved', r.reason);
      assert.match(r.answer?.text ?? '', /^f = 6\.0 × 10\^14 Hz/);
    }
  });
  test('control: a unit that fits no meaning of the letter is still an error (m = 5 m/s)', async () => {
    const r = await analyze(['m = 5 m/s and a = 2 m/s^2. Find the net force.']);
    assert.notEqual(r.status, 'solved');
    assert.ok((r.work?.findings ?? []).some((f) => f.kind === 'unit'));
  });
});

describe('a physically impossible given is refused, never answered', () => {
  const cases: [string, string, RegExp][] = [
    ['negative mass', 'm = -5 kg, a = 2 m/s^2. Find the force.', /mass/i],
    ['negative time', 'u = 3 m/s, a = 2 m/s^2, t = -4 s. Find the final velocity.', /time/i],
    ['negative resistance', 'V = 12 V and R = -4 Ω. Find the current.', /resistance/i],
    ['negative mass in words', 'A -5 kg mass accelerates at 2 m/s^2. Find the force.', /mass/i],
  ];
  for (const [name, line, what] of cases) {
    test(name, async () => {
      const r = await analyze([line]);
      assert.notEqual(r.status, 'solved');
      assert.equal(r.answer, undefined);
      assert.match(r.reason ?? '', what);
      assert.match(r.reason ?? '', /negative/i);
    });
  }
  test('control: a negative velocity is a direction, and is answered', async () => {
    // p = mv = 2 × (−3) = −6.0 kg·m/s
    const r = await analyze(['A 2 kg mass has velocity -3 m/s. Find its momentum.']);
    assert.equal(r.status, 'solved');
    assert.match(r.answer?.text ?? '', /^p = -6\.0 kg·m\/s/);
  });
});

describe('a bare symbol after "find" or "what is" names the unknown', () => {
  const cases: [string, RegExp][] = [
    ['m = 5 kg, a = 2 m/s^2. Find F.', /^F = 10 N/],
    ['u = 3 m/s, a = 2 m/s^2, t = 4 s. Find v.', /^v = 11 m\/s/],
    ['V = 12 V and R = 4 Ω. What is I?', /^I = 3\.0 A/],
    // a = F/m = 10/5 = 2.0 m/s²
    ['m = 5 kg and F = 10 N. Find a.', /^a = 2\.0 m\/s/],
    ['m = 5 kg, a = 2 m/s^2. Calculate F in newtons.', /^F = 10 N/],
  ];
  for (const [line, want] of cases) {
    test(line, async () => {
      const r = await analyze([line]);
      assert.equal(r.status, 'solved', r.reason);
      assert.match(r.answer?.text ?? '', want);
    });
  }
  test('control: the article "a" is not the acceleration', async () => {
    const r = await analyze(['u = 3 m/s and v = 11 m/s. Find a formula for the time.']);
    assert.notEqual(r.status, 'solved');
  });
});

describe('the shared recognized-input rules apply to physics', () => {
  test('an unbraced multi-digit exponent in LaTeX is asked about, the braced one is read', async () => {
    const amb = await analyze(['$m=2\\times10^30\\,\\mathrm{kg}', '$a=3\\,\\mathrm{m/s^{2}}', 'Find the net force.']);
    assert.equal(amb.status, 'ambiguous', amb.answer?.text);
    assert.match(amb.reason ?? '', /exponent in "10\^30"/);
    // F = ma = 2e30 × 3 = 6e30 N
    const ok = await analyze(['$m=2\\times10^{30}\\,\\mathrm{kg}', '$a=3\\,\\mathrm{m/s^{2}}', 'Find the net force.']);
    assert.equal(ok.status, 'solved', ok.reason);
    assert.match(ok.answer?.text ?? '', /^F = 6(\.0)? × 10\^30 N/);
  });
  test('an unread diagram is not part of the question, and the answer says so', async () => {
    const q = request(['[diagram]', 'A 5 kg mass accelerates at 2 m/s^2. Find the net force.'], { subject: 'physics', mode: 'full-explanation', hintsFirst: false });
    const r = await p.solve({ ...q, question: q.question.map((b, i) => (i === 0 ? { ...b, kind: 'diagram' as const, confidence: 0.3 } : b)) }, signal());
    assert.ok(r.sections.some((s) => /F = 10 N/.test(s.text)), r.sections.map((s) => s.text).join(' | '));
    assert.ok(r.warnings.some((w) => /diagram that could not be read/.test(w)), r.warnings.join(' | '));
  });
});

describe('a requested unit written inside the question is read, never silently ignored', () => {
  test('"the kinetic energy, in kJ, of …" and "the force in kN on …" are converted', async () => {
    // E_k = ½ × 2 × 30² = 900 J = 0.90 kJ (2 s.f.); F = 2000 × 3 = 6000 N = 6.0 kN.
    const ke = await analyze(['Calculate the kinetic energy, in kJ, of a 2.0 kg ball moving at 30 m/s.']);
    assert.match(ke.answer?.text ?? '', /= 0\.90 kJ/, ke.answer?.text);
    const f = await analyze(['Find the force in kN on a 2000 kg car accelerating at 3.0 m/s^2']);
    assert.match(f.answer?.text ?? '', /= 6\.0 kN/, f.answer?.text);
  });
  test('a unit that does not fit the quantity is pointed out: force "in kg"', async () => {
    for (const q of ['Find the force in kg on a 2 kg mass accelerating at 3 m/s^2', 'Calculate the force, in kg, on a 2 kg mass accelerating at 3 m/s^2.']) {
      const r = await analyze([q]);
      assert.ok(r.notices.some((n) => /asks for the answer in kg/.test(n)), `${q}: ${r.notices.join(' | ')}`);
      assert.match(r.answer?.text ?? '', / N\b/);
    }
  });
  test('controls: "in" before a number, a word or a time is not a requested unit', async () => {
    for (const q of ['Find the speed of a car that travels 100 m in 5.0 s.', 'Find the distance travelled in 4.0 s by a car moving at 20 m/s.']) {
      const r = await analyze([q]);
      assert.ok(!r.notices.some((n) => /asks for the answer in/.test(n)), `${q}: ${r.notices.join(' | ')}`);
    }
  });
});
