// Agent 3: the physics SubjectSolver end to end on synthetic AnswerRequests.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPhysicsSolver } from '../../../src/subjects/physics/solver.ts';
import { request, sectionText, allText, signal } from '../../fixtures/subjects/requests.ts';

const solver = createPhysicsSolver();
const opts = (o: Parameters<typeof request>[1] = {}) => ({ subject: 'physics' as const, ...o });
const run = (lines: string[], o: Parameters<typeof request>[1] = {}) => solver.solve(request(lines, opts(o)), signal());
const analyze = (lines: string[], o: Parameters<typeof request>[1] = {}) => solver.analyze(request(lines, opts(o)), signal());

describe('physics solver: contract behaviour', () => {
  test('canHandle prefers physics questions and is pure', () => {
    const r = request(['A 5.0 kg cart accelerates at 2.0 m/s^2. Find the net force.'], opts());
    assert.equal(solver.canHandle(r), solver.canHandle(r));
    assert.ok(solver.canHandle(r) >= 0.9);
    assert.ok(solver.canHandle(request(['Solve 2x + 3 = 11'])) < 0.3);
    assert.ok(solver.canHandle(request(['What is a ribosome?'], { subject: 'biology' })) < 0.2);
    assert.equal(solver.canHandle({} as never), 0);
  });

  test('cancellation is honoured', async () => {
    const c = new AbortController(); c.abort(new Error('cancelled'));
    await assert.rejects(solver.solve(request(['F = 10 N, m = 2 kg, a = ?'], opts()), c.signal), /cancelled/);
  });
});

describe('physics solver: solving', () => {
  test("Newton's second law with steps, verification and a force diagram", async () => {
    const r = await run(['A 5.0 kg cart accelerates at 2.0 m/s^2. What is the net force?'], { mode: 'full-explanation' });
    assert.match(sectionText(r, 'Answer')!, /F = 10 N/);
    const steps = sectionText(r, 'Solution steps')!;
    assert.match(steps, /Newton's second law/);
    assert.match(steps, /Rearrange for F/);
    assert.match(steps, /Substitute/);
    assert.match(sectionText(r, 'Verification')!, /satisfied/);
    assert.match(sectionText(r, 'Diagram')!, /net force/);
    assert.equal(r.verified, true);
  });

  test('unit conversion, negative acceleration and motion graphs', async () => {
    const r = await run(['A car travelling at 72 km/h brakes and comes to rest in 4.0 s. What is its acceleration?'], { mode: 'full-explanation' });
    assert.match(sectionText(r, 'Answer')!, /a = -5\.0 m\/s²/);
    assert.match(sectionText(r, 'Solution steps')!, /72 km\/h = 72 ÷ 3\.6 m\/s = 20 m\/s/);
    const graphs = r.sections.filter((s) => s.heading === 'Graph');
    assert.equal(graphs.length, 3);
    assert.ok(graphs.every((g) => g.plots!.length === 1 && g.plots![0]!.series[0]!.points.length <= 201));
  });

  test('free fall assumes g = 9.81 m/s² and says so', async () => {
    const r = await analyze(['A ball is dropped from a height of 20 m. How fast is it moving when it hits the ground?']);
    assert.equal(r.answer!.text, 'v = 20 m/s');
    assert.ok(r.notices.some((n) => /9\.81/.test(n) && /air resistance/.test(n)));
  });

  test('an intermediate quantity is chained', async () => {
    const r = await analyze(['m = 2.0 kg, u = 0 m/s, v = 6.0 m/s, t = 3.0 s, F = ?']);
    assert.equal(r.answer!.text, 'F = 4.0 N');
    assert.ok(r.steps.filter((s) => /Choose the formula/.test(s.text)).length === 2);
  });

  test('electricity, waves, energy, momentum, work at an angle', async () => {
    assert.equal((await analyze(['A 12 V battery drives a current of 0.50 A through a resistor. What is the resistance?'])).answer!.text, 'R = 24 Ω');
    assert.equal((await analyze(['A 12 V battery drives a current of 0.5 A through a resistor. What is the resistance?'])).answer!.text, 'R = 2 × 10^1 Ω');
    assert.equal((await analyze(['A wave has a frequency of 50 Hz and a wavelength of 2.0 m. What is its speed?'])).answer!.text, 'v = 1.0 × 10^2 m/s');
    assert.equal((await analyze(['m = 2.0 kg, v = 3.0 m/s, KE = ?'])).answer!.text, 'E_k = 9.0 J');
    assert.equal((await analyze(['A 2.0 kg cart moving at 3.0 m/s collides with a 1.0 kg cart at rest and they stick together. What is their final velocity?'])).answer!.text, 'v = 2.0 m/s');
    assert.equal((await analyze(['A force of 20. N pushes a box 5.0 m at 30 degrees. How much work is done?'])).answer!.text, 'W = 87 J');
  });

  test('significant figures follow the least precise data', async () => {
    const r = await analyze(['A car travels 100. m in 8.0 s. What is its average speed?']);
    assert.equal(r.answer!.text, 'v_avg = 13 m/s');
    assert.match(r.answer!.approximate!, /12\.5/);
  });
});

describe('physics solver: never invents data', () => {
  test('a missing variable is reported with the formulas that would need it', async () => {
    const r = await run(['Find the force on a 3 kg object.']);
    const t = sectionText(r, 'Needs clarification')!;
    assert.match(t, /missing acceleration/);
    assert.match(t, /No value was invented/);
    assert.equal(sectionText(r, 'Answer'), undefined);
    assert.equal(r.verified, false);
  });

  test('an unidentified unknown asks for clarification', async () => {
    const r = await run(['m = 2 kg and a = 3 m/s^2']);
    assert.ok(sectionText(r, 'Needs clarification') !== undefined);
  });

  test('a physically impossible result is refused', async () => {
    const r = await run(['u = 10 m/s, a = -2 m/s^2, s = 50 m, v = ?']);
    assert.ok(/not possible|inconsistent|impossible/i.test(allText(r)), allText(r));
    assert.equal(sectionText(r, 'Answer'), undefined);
  });
});

describe('physics solver: checking student work', () => {
  test('a wrong unit', async () => {
    const r = await analyze(['A car of mass 1200 kg moves at 20 m/s. Find its momentum. I got 24 kN']);
    assert.equal(r.work!.findings[0]!.kind, 'unit');
    assert.match(r.work!.findings[0]!.why, /dimension/);
  });

  test('a missing unit', async () => {
    const r = await analyze(['m = 2 kg, v = 3 m/s, KE = ?', 'KE = 9']);
    assert.equal(r.work!.findings[0]!.kind, 'unit');
    assert.match(r.work!.findings[0]!.issue, /no unit/);
  });

  test('a missing ½ is diagnosed as a formula error, correction withheld when hints come first', async () => {
    const q = ['KE = 1/2*m*v^2', 'm = 2 kg, v = 3 m/s, KE = ?', 'KE = 18 J'];
    const a = await analyze(q);
    assert.equal(a.work!.findings[0]!.kind, 'formula');
    const r = await run(q, { mode: 'check-my-work', hintsFirst: true });
    const check = sectionText(r, 'Check of your work')!;
    assert.match(check, /withheld/);
    assert.doesNotMatch(allText(r), /E_k = 9 J/);
  });

  test('a unit-conversion slip (km/h not converted)', async () => {
    const r = await analyze(['A car accelerates from rest to 36 km/h in 5.0 s. Find the acceleration.', 'a = 7.2 m/s^2']);
    assert.equal(r.work!.findings[0]!.kind, 'unit');
    assert.match(r.work!.findings[0]!.why, /3\.6/);
  });

  test('a sign error', async () => {
    const r = await analyze(['u = 20 m/s, v = 0 m/s, t = 4.0 s, a = ?', 'a = 5.0 m/s^2']);
    assert.equal(r.work!.findings[0]!.kind, 'sign');
  });

  test('a dimensionally wrong formula', async () => {
    const r = await analyze(['KE = m*v', 'm = 2 kg, v = 3 m/s, KE = ?']);
    const f = r.work!.findings.find((x) => x.kind === 'formula')!;
    assert.match(f.issue, /not dimensionally consistent/);
    assert.match(f.correction, /1\/2|½/);
  });

  test('a correct answer, and g = 10 accepted with a notice', async () => {
    const ok = await analyze(['F = 10 N, m = 2 kg, a = ?', 'a = 5 m/s^2']);
    assert.equal(ok.work!.status, 'correct');
    const g = await analyze(['A 2.0 kg book rests on a table. What is its weight? I got 20 N']);
    assert.equal(g.work!.status, 'correct');
  });

  test('every finding has the five required parts', async () => {
    const r = await analyze(['A car accelerates from rest to 36 km/h in 5.0 s. Find the acceleration.', 'a = 7.2 m/s^2']);
    for (const f of r.work!.findings) for (const k of ['stepText', 'issue', 'why', 'correction', 'hint'] as const) assert.ok(f[k].length > 0, k);
  });
});

describe('physics solver: modes and safety', () => {
  test('hint mode reveals no answer', async () => {
    const r = await run(['A 5.0 kg cart accelerates at 2.0 m/s^2. What is the net force?'], { mode: 'hint' });
    assert.ok(sectionText(r, 'Hints') !== undefined);
    assert.doesNotMatch(allText(r), /10 N/);
  });

  test('instant mode gives the answer only', async () => {
    const r = await run(['A 5.0 kg cart accelerates at 2.0 m/s^2. What is the net force?'], { mode: 'instant' });
    assert.ok(sectionText(r, 'Answer') !== undefined);
    assert.equal(sectionText(r, 'Solution steps'), undefined);
  });

  test('malformed and oversized input fails safely', async () => {
    for (const q of [['F = 1e400 N, m = 2 kg, a = ?'], ['x'.repeat(3000)], ['m = abc kg, a = ?'], [''], ['m = 2 kg '.repeat(300)]]) {
      const r = await run(q);
      assert.ok(r.sections.length > 0);
      assert.equal(r.verified, false);
    }
  });
});
