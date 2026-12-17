// Agent 6 — scientific computation security (S1 section F). Targets Agent 3's src/subjects/.
// Synthetic inputs only. Skips when the solvers are not in this tree.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs, openFinding } from './support.ts';

const MATH = 'src/subjects/math/solver.ts';
const PHYS = 'src/subjects/physics/solver.ts';
const BIO = 'src/subjects/biology/solver.ts';
const m: any = (await loadOptional(MATH))?.createMathSolver();
const p: any = (await loadOptional(PHYS))?.createPhysicsSolver();
const b: any = (await loadOptional(BIO))?.createBiologySolver();

function req(lines: string | string[], extra: Record<string, unknown> = {}): any {
  const arr = Array.isArray(lines) ? lines : [lines];
  return { notebook: {}, snapshot: {}, pageIndex: 0, question: arr.map((c) => ({ kind: 'text', content: c, confidence: 0.95, bbox: { x: 0, y: 0, width: 1, height: 1 } })),
    context: [], subject: 'mathematics', mode: 'full-explanation', detail: 'detailed', hintsFirst: false, ...extra };
}
const solve = (s: any, lines: string | string[], extra = {}) => s.solve(req(lines, extra), new AbortController().signal);
const text = (r: any) => r.sections.map((s: any) => `${s.heading}: ${s.text}`).join('\n');
const answerOf = (r: any) => (r.sections.find((s: any) => /^answer$|final answer/i.test(s.heading))?.text ?? '');

const HOSTILE: readonly string[] = [
  '('.repeat(100_000) + 'x' + ')'.repeat(100_000),
  '-'.repeat(5000) + '1',
  'x^' + '9'.repeat(400),
  '(x+1)^999', 'x^1000000', '99999999999999999999^64', '2^2^2^2^2^2^2^2',
  'Solve ' + 'x+'.repeat(900) + '1 = 0',
  '\\frac{'.repeat(300) + '1' + '}'.repeat(300),
  'integrate e^x from 0 to 1e300', 'graph y = x from -1e308 to 1e308',
  'determinant [[' + Array(50).fill('1').join(',') + ']]',
  'NaN = Infinity', '__proto__ = constructor', '1/0', 'sqrt(-4)', 'ln(-1)', '0^0',
  'process.exit(1)', 'require("fs")', '${7*7}', '‮\u0000￿',
];

describe('S6-F invariants: hostile input is bounded and never escapes the solver boundary', () => {
  for (const [name, solver] of [['math', m], ['physics', p], ['biology', b]] as const) {
    test(`${name}: hostile inputs return structured results quickly and never throw`, needs(MATH, PHYS, BIO), async () => {
      for (const input of HOSTILE) {
        const t = performance.now();
        const r = await solve(solver, input);
        const ms = performance.now() - t;
        assert.ok(r && Array.isArray(r.sections), `no result for ${input.slice(0, 40)}`);
        assert.ok(ms < 3000, `${input.slice(0, 40)} took ${ms.toFixed(0)} ms`);
      }
    });
  }

  test('a refused or undefined computation is never presented as a verified numeric answer', needs(MATH), async () => {
    for (const input of ['1/0', 'sqrt(-4)', 'ln(-1)', '(x+1)^999', 'x^1000000', '99999999999999999999^64']) {
      const r = await solve(m, input);
      assert.ok(!/Infinity|NaN/.test(text(r)), `${input}: ${text(r).slice(0, 200)}`);
    }
  });

  test('low recognition confidence fails closed (not verified)', needs(MATH), async () => {
    const r0 = req('Solve 2x + 3 = 11');
    r0.question[0].confidence = 0.2;
    const r = await m.solve(r0, new AbortController().signal);
    assert.equal(r.verified, false);
  });

  test('an already-aborted request is rejected', needs(MATH), async () => {
    const c = new AbortController(); c.abort(new Error('synthetic abort'));
    await assert.rejects(m.solve(req('Solve 2x + 3 = 11'), c.signal));
  });

  test('a short fuzz campaign never throws or hangs', needs(MATH, PHYS, BIO), async () => {
    let seed = 12345;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const alphabet = 'x y 0123456789+-*/^()=.,![]{}\\ e pi sqrt log ln sin graph solve integrate C m/s N kg ';
    for (let i = 0; i < 300; i++) {
      let s = ''; const n = Math.floor(rnd() * 60);
      for (let j = 0; j < n; j++) s += alphabet[Math.floor(rnd() * alphabet.length)];
      for (const solver of [m, p, b]) {
        const r = await solve(solver, s);
        assert.ok(Array.isArray(r.sections), s);
      }
    }
  });
});

describe('S6-F verification evidence (S2-F)', () => {
  // Verified, approximate and unsupported results must be distinguishable to the reader.
  const CORPUS = ['Solve 2x + 3 = 11', 'log(100)', 'log(2)', 'integrate 1/(3x - 1) from 0 to 1', 'integrate 1/x from -1 to 1',
    'integrate x^2 from 0 to 3', 'differentiate x^3', 'sqrt(2)', 'sin(pi/6)', 'Solve x^2 = 2', 'limit sin(x)/x as x -> 0',
    'sum of 1/n from 1 to infinity', 'determinant [[1,2],[3,4]]', '5!', '10^200', '1/3 + 1/6', 'mean of 1, 2, 3, 4', '1/0'];
  const verification = (r: any) => r.sections.find((s: any) => /verif/i.test(s.heading))?.text ?? '';

  test('a result marked verified carries a passed check and no failed check', needs(MATH), async () => {
    for (const q of CORPUS) {
      const r = await solve(m, q);
      if (r.verified !== true) continue;
      if (!answerOf(r)) {   // rule-based "Undefined" verdicts: must state the reason instead (see S6-F15)
        assert.ok(r.sections.some((x: any) => /undefined|not a real/i.test(`${x.heading} ${x.text}`)), `${q}: verified with neither answer nor reason`);
        continue;
      }
      assert.match(verification(r), /✓/, `${q}: verified without evidence`);
      assert.doesNotMatch(verification(r), /✗/, `${q}: verified despite a failed check`);
    }
  });

  test('a result with a failed check is never marked verified', needs(MATH, PHYS, BIO), async () => {
    for (const s of [m, p, b]) for (const q of CORPUS) {
      const r = await solve(s, q);
      if (/✗/.test(verification(r))) assert.notEqual(r.verified, true, q);
    }
  });

  test('S6-F04b: an answer whose own check failed is withheld or labelled unverified where it is shown (independently verified fixed at Agent 3 03a3231; failed at 73596a9)', needs(MATH), async () => {
    let checked = 0;
    for (const q of CORPUS) {
      const r = await solve(m, q);
      if (/✓/.test(verification(r))) checked++;
      if (!/✗/.test(verification(r)) || !answerOf(r)) continue;
      assert.ok(/not verified|unverified|could not be checked/i.test(answerOf(r) + ' ' + r.warnings.join(' ')), `${q}: ${answerOf(r)} shown with no label`);
    }
    assert.ok(checked > 0, 'non-vacuity: the verification sections must still be found');
  });

  test('S6-F15: the evidence category (checked / rule-based / approximate) is machine-readable, not only prose (independently verified fixed at Agent 3 03a3231; failed at 73596a9)', needs(MATH), async () => {
    const r = await solve(m, '1/0');
    assert.ok(r.evidence !== undefined || r.verification !== undefined, `result keys: ${Object.keys(r).join(',')}`);
    // The categories must differ between a rule-based conclusion, an approximation and an exact check.
    const cat = async (q: string) => (await solve(m, q)).evidence?.category;
    const [rule, approx, exact] = [await cat('1/0'), await cat('log(2)'), await cat('2+3')];
    assert.ok(rule !== undefined && new Set([rule, approx, exact]).size === 3, `categories: ${rule}, ${approx}, ${exact}`);
  });

  test('S6-F14: an approximation line shows a value, never a raw boolean (independently verified fixed at Agent 3 03a3231; failed at 73596a9)', needs(MATH), async () => {
    for (const q of ['log(2)', 'log(3/7)', 'sqrt(2)']) {
      const r = await solve(m, q);
      assert.doesNotMatch(answerOf(r), /Approximately:\s*(true|false|undefined)/, `${q}: ${answerOf(r)}`);
      assert.match(answerOf(r), /Approximately:\s*-?\d/, `non-vacuity: ${q} must show an approximate value`);
    }
  });
});

describe('S6-F open findings (TODO until Agent 3 fixes them)', () => {
  test('S6-F01 (independently verified fixed at 5c2972a): exact logarithms are answered exactly', needs(MATH), async () => {
    for (const [q, v] of [['log(100)', '2'], ['log(1000)', '3'], ['log(0.01)', '-2'], ['log(1)', '0'], ['log_2(8)', '3']]) {
      const r = await solve(m, q);
      assert.match(answerOf(r), new RegExp(`=\\s*${v}\\b`), `${q}: ${text(r).slice(0, 200)}`);
      assert.equal(r.verified, true, q);
    }
    for (const q of ['log(0)', 'log(-10)', 'log(10^200)']) {       // domain errors and size refusals stay unanswered
      const r = await solve(m, q);
      assert.ok(!/^\s*-?\d/.test(answerOf(r).replace(/^log[^=]*=\s*/, '')) || /undefined/i.test(text(r)), `${q}: ${answerOf(r)}`);
    }
  });

  test('S6-F02 (resolved at fd1e42a): a factorial is never silently dropped and verified', needs(MATH), async () => {
    for (const input of ['5!', 'what is 5!']) {
      const r = await solve(m, input);
      assert.ok(!(r.verified === true && /^\s*5\s*$/.test(answerOf(r))), `${input} -> ${answerOf(r)} verified=${r.verified}`);
    }
  });

  test('S6-F03: a function off the default view is not declared to have "no real values" (independently verified fixed at Agent 3 03a3231; failed at 73596a9)', needs(MATH), async () => {
    const r = await solve(m, 'graph y = x^2 + 5000');
    assert.ok(!/no real values/i.test(text(r)), text(r).slice(0, 300));
    assert.match(answerOf(r), /vertex \(0, 5000\)/, 'non-vacuity: the graph must still be analysed');
  });

  test('S6-F04: a divergent definite integral is refused, not given a number (independently verified fixed at Agent 3 03a3231; failed at 73596a9)', needs(MATH), async () => {
    const r = await solve(m, 'integrate 1/(3x - 1) from 0 to 1');
    assert.ok(!/≈\s*-?\d/.test(answerOf(r)), answerOf(r));
    assert.notEqual(r.verified, true);
    assert.match(answerOf(await solve(m, 'integrate 1/(3x + 1) from 0 to 1')), /≈\s*0\.46/, 'twin: a convergent integral still gets a value');
  });

  test('S6-F05: a correct derivative outside the sample domain is not marked as a mistake (independently verified fixed at Agent 3 03a3231; failed at 73596a9)', needs(MATH), async () => {
    const r = await solve(m, ['differentiate sqrt(x - 20)', 'answer: 1/(2sqrt(x - 20))'], { mode: 'check-my-work' });
    assert.ok(!/mistake/i.test(text(r)), text(r).slice(0, 300));
    assert.match(text(await solve(m, ['differentiate sqrt(x - 20)', 'answer: 1/(x - 20)'], { mode: 'check-my-work' })), /mistake/i, 'twin: a wrong derivative is still flagged');
  });

  test('S6-F06: an equivalent numeric claim (-2.0) for det [[1,2],[3,4]] is accepted (independently verified fixed at Agent 3 03a3231; failed at 73596a9)', needs(MATH), async () => {
    const r = await solve(m, ['determinant [[1,2],[3,4]]', 'answer: -2.0'], { mode: 'check-my-work' });
    assert.ok(!/mistake/i.test(text(r)), text(r).slice(0, 300));
    assert.match(text(await solve(m, ['determinant [[1,2],[3,4]]', 'answer: -3'], { mode: 'check-my-work' })), /mistake/i, 'twin: a wrong determinant is still flagged');
  });

  test('S6-F08: a bare "25 C" temperature is not read as 25 coulombs in a verified answer (independently verified fixed at Agent 3 03a3231; failed at 73596a9)', needs(PHYS), async () => {
    const r = await solve(p, 'A current of 2.0 A flows through a wire kept at 25 C. How long, t = ?', { subject: 'physics' });
    assert.ok(!(r.verified === true && /13\s*s/.test(text(r))), text(r).slice(0, 300));
    const twin = await solve(p, 'A charge of 25 C flows with a current of 2.0 A. How long, t = ?', { subject: 'physics' });
    assert.ok(twin.verified === true && /t = 13 s/.test(answerOf(twin)), `twin: explicit charge must be solved: ${answerOf(twin)}`);
  });

  test('S6-F10: a large but valid kinematics answer survives a graph-range limit (independently verified fixed at Agent 3 03a3231; failed at 73596a9)', needs(PHYS), async () => {
    const r = await solve(p, 'u = 0 m/s, a = 1000000 m/s^2, t = 1000000 s, v = ?', { subject: 'physics' });
    assert.ok(!/not supported/i.test(text(r)), text(r).slice(0, 300));
    assert.match(answerOf(r), /10\^12/, 'non-vacuity: the value must be shown');
  });
});

// S3-6: Agent 3 9c582d8 hint-leak guard. In the non-revealing modes ('hint', 'tutor') no part of the
// final answer may appear anywhere in the sections. exam-preparation shows answers by design.
describe('S6-F hint-leak invariants across subjects', () => {
  const CASES: [string, string, string][] = [['math', 'Solve x^2 - 5x + 6 = 0', 'mathematics'], ['math', 'Solve 3x + 7 = 22', 'mathematics'],
    ['math', 'Solve the system x + y = 10, x - y = 4', 'mathematics'], ['physics', 'A ball is launched at 20 m/s at 30 degrees. Find the range.', 'physics'],
    ['physics', 'A 12 V battery drives a 4 ohm resistor. Find the current.', 'physics'], ['biology', 'Aa x Aa cross: probability of aa?', 'biology']];
  test('hint and tutor modes never contain a fragment of the full-mode answer', needs(MATH, PHYS, BIO), async () => {
    const solvers: Record<string, any> = { math: m, physics: p, biology: b };
    let checked = 0;
    for (const [k, q, subject] of CASES) {
      const full = await solve(solvers[k], q, { subject, hintsFirst: true });
      const ans = answerOf(full);
      const frags = ans.split(/;|\n| or |, /).map((a: string) => a.trim()).filter((a: string) => a.length >= 3 && /\d/.test(a));
      assert.ok(frags.length > 0, `no answer to compare for ${q}`);
      for (const mode of ['hint', 'tutor']) {
        const all = JSON.stringify((await solve(solvers[k], q, { subject, mode, hintsFirst: true })).sections);
        assert.deepEqual(frags.filter((f: string) => all.includes(f)), [], `${mode}: ${q}`);
        checked++;
      }
    }
    assert.equal(checked, CASES.length * 2);
  });
});
