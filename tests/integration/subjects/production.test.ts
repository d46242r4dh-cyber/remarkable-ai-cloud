// Agent 3: production integration. What Agent 2's response pipeline receives from the three
// SubjectSolvers, through the contract adapters only. Synthetic AnswerRequests; no device, network,
// filesystem or model. The non-contract `evidence` field is read as the adapters return it.
// Expected values are worked by hand in the comments, never copied from the engine.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../src/subjects/math/solver.ts';
import { createPhysicsSolver } from '../../../src/subjects/physics/solver.ts';
import { createBiologySolver } from '../../../src/subjects/biology/solver.ts';
import type { RenderedResult } from '../../../src/subjects/math/shared/render.ts';
import type { StudyMode } from '../../../src/contracts/index.ts';
import { request, sectionText, signal } from '../../fixtures/subjects/requests.ts';

type S = 'mathematics' | 'physics' | 'biology';
const SOLVERS = { mathematics: createMathSolver(), physics: createPhysicsSolver(), biology: createBiologySolver() };
const run = async (subject: S, lines: string[], mode: StudyMode = 'adaptive', hintsFirst = true) =>
  (await SOLVERS[subject].solve(request(lines, { subject, mode, hintsFirst }), signal())) as RenderedResult;
/** The full solution, as a student asking for it sees it. */
const full = (subject: S, lines: string[]) => run(subject, lines, 'full-explanation', false);
const answer = (r: RenderedResult) => sectionText(r, 'Answer') ?? '';
const workCheck = (r: RenderedResult) => sectionText(r, 'Check of your work') ?? '';
const text = (r: RenderedResult) => r.sections.map((x) => `${x.heading}\n${x.text}`).join('\n');

const CART = 'A 5 kg cart accelerates at 2 m/s^2. Find the net force.';
const LINEAR = 'Solve 2x + 3 = 11';
const MOMENTUM = "A 4 kg cart's velocity changes from 2 m/s to 5 m/s. Calculate the momentum change.";
const REBOUND = 'A 0.2 kg ball hits a wall at 10 m/s and rebounds at 8 m/s. Find the magnitude of the impulse.';
const PUNNETT = 'Aa x Aa. What proportion of the offspring are homozygous recessive?';
const SYSTEM = ['Solve 2x + y = 7 and x - y = 2', 'x = 2, y = 3'];

/** Agent 2's composer (P1e, S6-G14) withdraws "verified" when any line of a Verification section reads as a failure. */
const FAILURE_LINE = /^[✗✘×❌✕]|\bfail(?:ed|s|ure)?\b|\bdoes\s+not\s+(?:hold|satisfy|check)\b|≠/i;

const CORPUS: { subject: S; lines: string[] }[] = [
  { subject: 'mathematics', lines: [LINEAR] },
  { subject: 'mathematics', lines: ['Convert 180 degrees to radians'] },
  { subject: 'mathematics', lines: SYSTEM },
  { subject: 'mathematics', lines: ['Check my work: simplify (x^2 - 1)/(x - 1)', 'x + 1'] },
  { subject: 'mathematics', lines: ['Find the vertex and intercepts of y = x^2 - 4x + 3'] },
  { subject: 'physics', lines: [CART] },
  { subject: 'physics', lines: [MOMENTUM] },
  { subject: 'physics', lines: [REBOUND] },
  { subject: 'physics', lines: ['A car moves at 72 km/h. What is its speed in m/s?'] },
  { subject: 'physics', lines: ['Find the resultant of a 30 N force east and a 40 N force north. My answer is 70 N.'] },
  { subject: 'biology', lines: [PUNNETT] },
  { subject: 'biology', lines: ['What is the difference between a gene and an allele?'] },
  { subject: 'biology', lines: ['What is the role of mRNA?'] },
  { subject: 'biology', lines: ['Antibiotics kill viruses.'] },
];

describe('selection: Agent 2 uses the engine only for the same subject with canHandle ≥ 0.5', () => {
  for (const c of CORPUS) {
    test(`${c.subject}: ${c.lines.join(' / ')}`, () => {
      const solver = SOLVERS[c.subject];
      assert.equal(solver.subject, c.subject);
      assert.ok(solver.canHandle(request(c.lines, { subject: c.subject })) >= 0.5);
    });
  }
});

describe('the contract surface: what the composer reads is consistent with the evidence', () => {
  for (const mode of ['full-explanation', 'adaptive', 'hint', 'tutor', 'check-my-work'] as const) {
    test(`every corpus question in ${mode} mode`, async () => {
      for (const c of CORPUS) {
        const r = await run(c.subject, c.lines, mode, mode !== 'full-explanation');
        const at = `${c.lines.join(' / ')} (${mode})`;
        assert.ok(r.sections.length > 0, at);
        for (const x of r.sections) {
          assert.ok(typeof x.heading === 'string' && x.heading.length > 0 && typeof x.text === 'string', at);
          assert.ok(['engine', 'general-knowledge', 'course-material'].includes(x.source), `${at}: ${x.source}`);
        }
        assert.equal(typeof r.verified, 'boolean', at);
        assert.ok(r.warnings.every((w) => typeof w === 'string'), at);
        if (r.verified) {
          assert.ok(r.evidence.verified && /^verified-/.test(r.evidence.label), `${at}: verified with label ${r.evidence.label}`);
          assert.ok(r.evidence.checks.length > 0 && r.evidence.checks.every((k) => k.passed), at);
          assert.ok(r.sections.every((x) => x.source === 'engine'), `${at}: curated or course text is never verified`);
          for (const x of r.sections.filter((y) => /^Verification\b/.test(y.heading))) {
            for (const line of x.text.split('\n')) assert.doesNotMatch(line.trim(), FAILURE_LINE, `${at}: the composer would read "${line}" as a failed check`);
          }
        }
        if (!r.evidence.verified) assert.equal(r.verified, false, at);
      }
    });
  }
});

describe('mathematics', () => {
  test('2x + 3 = 11: x = 4, verified-exact', async () => {
    const r = await full('mathematics', [LINEAR]);
    assert.match(answer(r), /x = 4\b/);
    assert.equal(r.verified, true);
    assert.equal(r.evidence.label, 'verified-exact');
  });
  test('R9-M10: 180° = π rad and π/3 rad = 60°, never the unconverted number', async () => {
    const rad = await full('mathematics', ['Convert 180 degrees to radians']);
    assert.match(answer(rad), /π/);
    assert.doesNotMatch(answer(rad), /180\s*rad/);
    assert.equal(rad.verified, true);
    const deg = await full('mathematics', ['Convert pi/3 radians to degrees']);
    assert.match(answer(deg), /60°/);
    assert.equal(deg.verified, true);
  });
  test('I8-F1: a recogniser\'s single maths block "solve 3x - 5 = 7" is solved (3x = 12, x = 4) and verified', async () => {
    const r = await full('mathematics', ['$solve 3x - 5 = 7']);
    assert.match(answer(r), /x = 4\b/);
    assert.equal(r.verified, true);
  });
  test('R9-M11: the student\'s x = 2, y = 3 is checked against the system (2x + y = 7, x − y = 2 give x = 3, y = 1)', async () => {
    const r = await full('mathematics', SYSTEM);
    assert.match(workCheck(r), /There is a mistake in your work/);
    assert.match(answer(r), /x = 3, y = 1/);
    assert.doesNotMatch(text(r), /no solution/i);
    assert.equal(r.verified, false, 'a wrong student answer is never verified');
    assert.match(sectionText(r, 'Verification') ?? '', /^✓/, 'the engine\'s own answer was checked');
  });
});

describe('physics', () => {
  test('R9-P01h: momentum change of a 4 kg cart from 2 to 5 m/s is Δp = 4 × 3 = 12 kg·m/s, verified-checked', async () => {
    const r = await full('physics', [MOMENTUM]);
    assert.match(answer(r), /Δp = 12 kg·m\/s/);
    assert.equal(r.verified, true);
    assert.equal(r.evidence.label, 'verified-checked');
  });
  test('R9-P01i: the magnitude asked, |J| = 0.2 × (10 + 8) = 3.6 → 4 kg·m/s at 1 s.f., is the only value on the answer line', async () => {
    const r = await full('physics', [REBOUND]);
    assert.match(answer(r), /\|J\| = 4 kg·m\/s/);
    assert.doesNotMatch(answer(r), /[−-]\s*4|0\.4/, 'no signed value and never 0.2 × (10 − 8)');
    assert.equal(r.verified, true);
  });
  test('D-29: stated air resistance is refused, never answered with the drag-free range (35 m)', async () => {
    const r = await full('physics', ['A projectile is launched at 20 m/s at 30 degrees with air resistance proportional to its speed. What is its range?']);
    assert.match(r.sections[0]!.heading, /^Not supported/);
    assert.doesNotMatch(text(r), /35 m/);
    assert.equal(r.verified, false);
  });
  test('a unit conversion has no independent check: answered (72 km/h = 20 m/s) and not verified', async () => {
    const r = await full('physics', ['A car moves at 72 km/h. What is its speed in m/s?']);
    assert.match(answer(r), /20 m\/s/);
    assert.equal(r.verified, false);
  });
});

describe('biology', () => {
  test('Punnett Aa × Aa: P(aa) = 1/4, verified-exact by the count check', async () => {
    const r = await full('biology', [PUNNETT]);
    assert.match(answer(r), /1\/4/);
    assert.equal(r.verified, true);
    assert.equal(r.evidence.label, 'verified-exact');
  });
  test('X-linked X^H X^h × X^H Y: P(affected son) = 1/2 (one of the two sons)', async () => {
    const r = await full('biology', ['X^H X^h x X^H Y. What is the probability that a son has haemophilia?']);
    assert.match(answer(r), /1\/2/);
    assert.equal(r.verified, true);
  });
  test('R9-B05: a gene and an allele are both described; curated text is never verified', async () => {
    const r = await full('biology', ['What is the difference between a gene and an allele?']);
    const a = answer(r);
    assert.match(a, /\bgene\b/i);
    assert.match(a, /\ballele\b/i);
    assert.equal(r.verified, false);
    assert.ok(r.sections.some((x) => x.source === 'general-knowledge'));
  });
  test('R9-B06: the role of mRNA is about mRNA carrying the code to the ribosome', async () => {
    const a = answer(await full('biology', ['What is the role of mRNA?']));
    assert.match(a, /mRNA/);
    assert.match(a, /ribosome|protein/i);
  });
  test('R9-B02 adjacent: evolution is not the same as natural selection', async () => {
    assert.match(answer(await full('biology', ['Is evolution the same as natural selection?'])), /^No\./);
  });
});

describe('student-work verification', () => {
  const MY_WORK = 'Check my work: solve 2x + 3 = 11';
  test('correct working (2x = 8, x = 4) is verified', async () => {
    const r = await run('mathematics', [MY_WORK, '2x = 8', 'x = 4'], 'check-my-work', false);
    assert.match(workCheck(r), /^Your work is correct\. ✓/);
    assert.equal(r.verified, true);
  });
  test('a wrong final value (x = 5) is a mistake and withdraws "verified"; hints first withholds the correction', async () => {
    const r = await run('mathematics', [MY_WORK, '2x = 8', 'x = 5'], 'check-my-work', true);
    assert.match(workCheck(r), /There is a mistake in your work/);
    assert.match(workCheck(r), /withheld for now/);
    assert.doesNotMatch(text(r), /x = 4\b/);
    assert.equal(r.verified, false);
  });
  test('a simplification that drops an excluded value is correct only for x ≠ 1, and says so', async () => {
    const r = await run('mathematics', ['Check my work: simplify (x^2 - 1)/(x - 1)', 'x + 1'], 'check-my-work', false);
    assert.match(workCheck(r), /correct for x ≠ 1/);
    assert.match(text(r), /undefined at x = 1/);
  });
  test('physics: 70 N for 30 N east + 40 N north (√(30² + 40²) = 50 N) is a proven mistake with a likely cause', async () => {
    const r = await full('physics', ['Find the resultant of a 30 N force east and a 40 N force north. My answer is 70 N.']);
    assert.match(workCheck(r), /There is a mistake in your work/);
    assert.match(workCheck(r), /Status: verified error, suspected cause/);
    assert.match(answer(r), /50 N/);
    assert.equal(r.verified, false);
  });
  test('biology: a statement matched on its wording is suspected, never verified or proven', async () => {
    const r = await run('biology', ['Antibiotics kill viruses.'], 'check-my-work', false);
    assert.match(workCheck(r), /Status: suspected/);
    assert.equal(r.verified, false);
  });
});

describe('cancellation and bounds', () => {
  for (const [subject, q] of [['mathematics', LINEAR], ['physics', CART], ['biology', PUNNETT]] as const) {
    test(`${subject}: an aborted request rejects; an oversized one is refused, not solved`, async () => {
      const ac = new AbortController();
      ac.abort();
      await assert.rejects(SOLVERS[subject].solve(request([q], { subject }), ac.signal), { name: 'AbortError' });
      const big = await run(subject, [`${'x + '.repeat(30000)}1 = 2`]);
      assert.match(big.sections[0]!.heading, /^Not supported/);
      assert.equal(big.verified, false);
    });
  }
});

describe('tutoring: a withheld answer is absent from everything the solver returns (R9-L02, Agent 3 side)', () => {
  const CASES: { subject: S; q: string; leaks: string[] }[] = [
    { subject: 'physics', q: CART, leaks: ['10 N', 'F = 10', '0.01 kN'] },
    { subject: 'mathematics', q: LINEAR, leaks: ['x = 4', '= 4,', '= 4)', '= 4:'] },
    { subject: 'physics', q: MOMENTUM, leaks: ['Δp = 12', '12 kg'] },
    { subject: 'biology', q: PUNNETT, leaks: ['1/4', '25%', '0.25'] },
  ];
  for (const mode of ['hint', 'tutor', 'check-my-work'] as const) for (const c of CASES) {
    test(`${c.subject}, ${mode}: sections, warnings and evidence omit the answer; the evidence label is kept`, async () => {
      const r = await run(c.subject, [c.q], mode);
      const everything = JSON.stringify(r);
      for (const l of c.leaks) assert.ok(!everything.includes(l), `${mode}: "${l}" in ${everything}`);
      assert.equal(r.verified, true);
      assert.match(r.evidence.label, /^verified-/);
      assert.equal(r.evidence.checks[0]!.passed, true);
    });
  }
  test('control: full-explanation shows the answer and the evidence names it', async () => {
    const r = await run('physics', [CART], 'full-explanation');
    assert.ok(JSON.stringify(r.sections).includes('F = 10 N'));
    assert.match(r.evidence.checks[0]!.what, /F = 10 N/);
  });
});
