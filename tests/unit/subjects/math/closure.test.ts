// Agent 3 defect closure (mathematics): R9-M11 (Agent 9 R9.3), S6-F19 (Agent 6) and R9-M10 with
// the adjacent "instruction words discarded" defects found while reproducing it. Expected values
// are worked by hand, never taken from the engine. Synthetic questions only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';
import type { StudyMode } from '../../../../src/contracts/index.ts';

const m = createMathSolver();
const analyze = (lines: string[], mode: StudyMode = 'adaptive') => m.analyze(request(lines, { mode, hintsFirst: false }), signal());
const VERIFIED = /^verified-/;

describe('R9-M11: a student\'s values under a system are checked, never merged into the system', () => {
  // Independent: 2x + y = 7 and x − y = 2 give x = 3, y = 1.
  test('a wrong answer (x = 2, y = 3) is reported as incorrect, with the system\'s solution; never "no solution"', async () => {
    for (const lines of [['Solve 2x + y = 7 and x - y = 2', 'x = 2, y = 3'], ['Solve the simultaneous equations', '2x + y = 7', 'x - y = 2', 'x = 2, y = 3'], ['2x + y = 7', 'x - y = 2', 'x = 2', 'y = 3'], ['Solve 2x + y = 7 and x - y = 2', 'My answer: x = 2 and y = 3']]) {
      for (const mode of ['adaptive', 'check-my-work'] as const) {
        const r = await analyze(lines, mode);
        assert.doesNotMatch(r.answer?.text ?? '', /no solution/i, `${lines.join(' / ')} (${mode})`);
        assert.equal(r.status, 'checked', `${lines.join(' / ')} (${mode}): ${r.status} ${r.answer?.text}`);
        assert.equal(r.work?.status, 'incorrect', lines.join(' / '));
        assert.match(r.answer?.text ?? '', /x = 3, y = 1/);
        assert.ok(r.work!.findings.some((f) => /x − y = 2|x - y = 2/.test(`${f.issue} ${f.why}`)), JSON.stringify(r.work!.findings.map((f) => f.issue)));
        assert.doesNotMatch(r.evidence?.label ?? '', VERIFIED, 'S6-F19: a proven mistake withdraws "verified"');
      }
    }
  });
  test('a correct answer is accepted and the result stays verified-exact', async () => {
    const r = await analyze(['Solve 2x + y = 7 and x - y = 2', 'x = 3, y = 1']);
    assert.equal(r.work?.status, 'correct');
    assert.match(r.answer?.text ?? '', /x = 3, y = 1/);
    assert.equal(r.evidence?.label, 'verified-exact');
  });
  test('a partial answer is checked against the solution (x = 3 right but y missing; x = 2 wrong)', async () => {
    const ok = await analyze(['Solve 2x + y = 7 and x - y = 2', 'x = 3']);
    assert.equal(ok.work?.status, 'incorrect'); assert.ok(ok.work!.findings.some((f) => /\by\b.*missing|missing.*\by\b/i.test(f.issue)), JSON.stringify(ok.work!.findings));
    const bad = await analyze(['Solve 2x + y = 7 and x - y = 2', 'x = 2']);
    assert.equal(bad.work?.status, 'incorrect'); assert.match(bad.answer?.text ?? '', /x = 3, y = 1/);
  });
  test('fewer equations than unknowns: a trailing equation is part of the system (x + y = 5, x = 3; and Agent 9\'s 3×3)', async () => {
    const r = await analyze(['Solve the system', 'x + y = 5', 'x = 3']);
    assert.match(r.answer?.text ?? '', /x = 3, y = 2/);
    const three = await analyze(['Solve x + y + z = 6', 'x - y = 0', 'z = 2']);
    assert.equal(three.answer?.text, 'x = 2, y = 2, z = 2');
  });
  test('a dependent system: values that satisfy every equation are one solution of many, not the whole answer', async () => {
    const r = await analyze(['Solve x + y = 2 and 2x + 2y = 4', 'x = 1, y = 1']);
    assert.match(r.answer?.text ?? '', /infinitely many/); assert.equal(r.work?.status, 'incorrect');
  });
  test('a system with no solution: the student\'s values are incorrect and the answer stays "no solution"', async () => {
    const r = await analyze(['Solve x + y = 2 and x + y = 3', 'x = 1, y = 1']);
    assert.equal(r.work?.status, 'incorrect'); assert.match(r.answer?.text ?? '', /no solution/);
  });
});

describe('S6-F19: a proven mistake in check-my-work withdraws "verified"; the engine\'s own check is still reported', () => {
  test('wrong final answers are labelled failed, with the engine check passed and the student-work check failed', async () => {
    for (const lines of [['Check my work: solve 2x + 3 = 11', '2x = 8', 'x = 5'], ['Check my work: solve 3x = 12', 'x = 3']]) {
      const r = await analyze(lines, 'check-my-work');
      assert.equal(r.work?.status, 'incorrect', lines.join(' / '));
      assert.equal(r.evidence?.label, 'failed', lines.join(' / '));
      assert.equal(r.evidence?.verified, false);
      assert.ok(r.evidence!.checks.some((c) => c.what !== 'the student work' && c.passed), 'the engine\'s own check passed');
      assert.ok(r.evidence!.checks.some((c) => c.what === 'the student work' && !c.passed), 'the student-work check failed');
      assert.ok(r.evidence!.uncertainty.some((u) => /student/i.test(u)), JSON.stringify(r.evidence!.uncertainty));
    }
  });
  test('correct work stays verified-exact (control)', async () => {
    const r = await analyze(['Check my work: solve 2x + 3 = 11', '2x = 8', 'x = 4'], 'check-my-work');
    assert.equal(r.work?.status, 'correct'); assert.equal(r.evidence?.label, 'verified-exact');
  });
});

describe('R9-M10: a degree–radian conversion is a conversion, never the unconverted number', () => {
  const PI = Math.PI;
  /** The answer's exact form and its decimal: "π/2" means 0.5π. */
  async function converts(q: string, exact: string, decimal: number) {
    const r = await analyze([q]);
    assert.equal(r.status, 'solved', `${q}: ${r.status} ${r.reason ?? ''}`);
    assert.ok((r.answer?.text ?? '').includes(exact), `${q}: "${r.answer?.text}", expected ${exact}`);
    const shown = Number(/≈\s*(-?\d+(?:\.\d+)?)/.exec(`${r.answer?.approximate ?? ''} ${r.answer?.text ?? ''}`)?.[1] ?? Number.NaN);
    if (!/^[−-]?\d+°?$/.test(exact)) assert.ok(Math.abs(shown - decimal) < 1e-6 * Math.max(1, Math.abs(decimal)), `${q}: decimal ${shown}, independent ${decimal}`);
    return r;
  }
  test('Agent 9 cases: 180° = π, 90° = π/2, 45° = π/4, π/3 rad = 60°', async () => {
    assert.equal((await converts('Convert 180 degrees to radians', 'π', PI)).evidence?.label, 'verified-exact');
    await converts('Convert 90° to radians', 'π/2', PI / 2);
    await converts('Express 45 degrees in radians', 'π/4', PI / 4);
    assert.equal((await converts('Convert pi/3 radians to degrees', '60°', 60)).evidence?.label, 'verified-exact');
  });
  test('adjacent wordings and values: into, "what is … in", change … to, negative, fractional degrees, 3π/4', async () => {
    await converts('Convert 30° into radians', 'π/6', PI / 6);
    await converts('What is 270 degrees in radians?', '3π/2', 1.5 * PI);
    await converts('Change 60 degrees to radians', 'π/3', PI / 3);
    await converts('Convert -90° to radians', '−π/2', -PI / 2);
    await converts('Convert 22.5 degrees to radians', 'π/8', PI / 8);
    await converts('Express 3pi/4 in degrees', '135°', 135);
  });
  test('radians without π: 2 rad = (360/π)° ≈ 114.591559°, exact form kept', async () => {
    await converts('Convert 2 radians to degrees', '360/π', 360 / PI);
  });
  test('a number with no unit is taken as the other unit, and the assumption is stated', async () => {
    const r = await converts('Convert 180 to radians', 'π', PI);
    assert.ok(r.notices.some((n) => /taken as degrees/i.test(n)), JSON.stringify(r.notices));
  });
  test('gradians are refused (not supported), never answered with the unconverted number', async () => {
    const r = await analyze(['Convert 100 gradians to degrees']);
    assert.notEqual(r.status, 'solved', `answered "${r.answer?.text}"`);
  });
});

describe('R9-M10 root cause: instruction words that change the meaning are never discarded', () => {
  /** Either refused, or the right value: never the bare number shown as verified. */
  async function neverBare(q: string, bare: string, right?: string) {
    const r = await analyze([q]);
    if (r.status !== 'solved') return;
    assert.ok(right !== undefined && (r.answer?.text ?? '').trim() === right, `${q}: answered "${r.answer?.text}" (${r.evidence?.label})${right === undefined ? ', expected a refusal' : `, expected ${right}`}`);
    assert.notEqual((r.answer?.text ?? '').trim(), bare);
  }
  test('operations named in words: squared, factorial, square of', async () => {
    await neverBare('Find 12 squared', '12', '144');
    await neverBare('Calculate 5 factorial', '5', '120');
    await neverBare('Find the square of 12', '12', '144');
  });
  test('unit conversions and forms the engine does not do are refused', async () => {
    for (const [q, bare] of [['Express 2.5 hours in minutes', '5/2'], ['Convert 3 hours into seconds', '3'], ['Convert 250 grams to kilograms', '250'], ['Change 1.5 metres into centimetres', '3/2'], ['Write 3500 in standard form', '3500']] as const) await neverBare(q, bare);
  });
  test('controls: instruction words around supported questions are still read', async () => {
    const cases: [string[], RegExp][] = [
      [['Simplify 2x + 3x'], /5x/], [['Solve 2x + 3 = 11'], /x = 4/], [['Evaluate 3/4 + 1/6'], /11\/12/], [['Factorise x^2 - 5x + 6 fully'], /\(x − 2\)\(x − 3\)|\(x - 2\)\(x - 3\)/],
      [['Find the value of 3^4'], /81/], [['What is 15% of 80?'], /12/], [['Explain how to solve 2x + 3 = 11'], /x = 4/], [['Find sin 30 degrees'], /1\/2/],
    ];
    for (const [lines, want] of cases) {
      const r = await analyze(lines);
      assert.match(r.answer?.text ?? '', want, `${lines.join(' / ')}: ${r.status} "${r.answer?.text ?? r.reason}"`);
    }
  });
});

describe('I8-F1 (Agent 5): an instruction word inside a maths block is read as in a text line', () => {
  // A recogniser may return "solve 3x - 5 = 7" as ONE maths block ('$' marks a maths block here).
  // By hand: 3x − 5 = 7 gives x = 4; 2x + 3x = 5x; (x + 1)^2 = x^2 + 2x + 1; x^2 − 5x + 6 = (x − 2)(x − 3); 3^4 = 81.
  test('solve, with plain and LaTeX instruction words, gives x = 4 verified-exact', async () => {
    for (const q of ['$solve 3x - 5 = 7', '$Solve 3x - 5 = 7', '$\\text{solve } 3x - 5 = 7', '$\\mathrm{solve}\\ 3x-5=7', '$find x: 3x - 5 = 7']) {
      const r = await analyze([q]);
      assert.equal(r.status, 'solved', `${q}: ${r.status} ${r.reason ?? ''}`);
      assert.match(r.answer?.text ?? '', /x = 4\b/, q);
      assert.equal(r.evidence?.label, 'verified-exact', q);
    }
  });
  test('simplify, expand, factorise and evaluate in a maths block', async () => {
    for (const [q, want] of [['$simplify 2x + 3x', /5x/], ['$expand (x+1)^2', /x\^2 \+ 2x \+ 1/], ['$factorise x^2 - 5x + 6', /\(x - 2\)\(x - 3\)/], ['$evaluate 3^4', /81/]] as const) {
      const r = await analyze([q]);
      assert.equal(r.status, 'solved', `${q}: ${r.status} ${r.reason ?? ''}`);
      assert.match(r.answer?.text ?? '', want, q);
    }
  });
  test('controls: a maths block without words is unchanged; an unknown word is still refused', async () => {
    assert.match((await analyze(['$3x - 5 = 7'])).answer?.text ?? '', /x = 4\b/);
    assert.notEqual((await analyze(['$3 apples + 2'])).status, 'solved');
  });
});
