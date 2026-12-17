// Agent 3 R5: synthetic RECOGNIZED questions through the production entry, the way Agent 2's chatbot
// calls it, returning structured results.
//
// ACTUAL integration, nothing mocked: createScienceSolvers() (the solvers Agent 2 passes to
// createChatbot), the shared SubjectSolver contract, and Agent 2's selection rule as written in
// src/ai/chatbot.ts at a7070af (same subject, canHandle >= 0.5, highest score wins), then
// solve(request, signal). Agent 2's own code is not on this branch; agent2Chatbot.test.ts runs the
// same questions through it on the combined tree and skips here.
//
// The blocks are written the way the recognition path delivers them (synthetic, no real handwriting):
//   Agent 1 (8cc92cc): maths as LaTeX with braced scripts (x^{2}); 0.3 for a line with exclusions.
//   Agent 2 (4fa4b2a): [table] / [graph] / [diagram] as 'diagram' blocks; [unreadable] inside a line;
//                      an unscored reading at 0.5 (Agent 2's own 0.6 gate asks the student first).
//   Agent 8 (proposal): [unclear: a | b] for two readings that would change the question.
// CALIBRATED (0.97) stands in for a calibrated reading; it is not evidence of recognition quality.
// Expected values are worked by hand in the comments.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerRequest, RecognizedBlock, SolverResult, StudyMode, Subject, SubjectSolver } from '../../../src/contracts/index.ts';
import { createScienceSolvers } from '../../../src/subjects/math/shared/registry.ts';
import type { SolverOptions } from '../../../src/subjects/math/shared/run.ts';
import { block } from '../../fixtures/subjects/requests.ts';

const CALIBRATED = 0.97;
type Line = readonly [content: string, kind?: RecognizedBlock['kind'], confidence?: number];

function req(lines: readonly Line[], subject: Subject = 'mathematics', mode: StudyMode = 'full-explanation'): AnswerRequest {
  return {
    notebook: 'synthetic-notebook' as AnswerRequest['notebook'], snapshot: 'synthetic-snapshot' as AnswerRequest['snapshot'], pageIndex: 0,
    question: lines.map(([c, kind = 'text', conf = CALIBRATED]) => block(c, kind, conf)), context: [],
    subject, mode, detail: 'adaptive', hintsFirst: mode === 'hint',
  };
}
/** Agent 2's rule (src/ai/chatbot.ts pickSolver, a7070af). */
function pick(solvers: readonly SubjectSolver[], r: AnswerRequest): SubjectSolver | null {
  let best: SubjectSolver | null = null; let bestScore = 0.5;
  for (const s of solvers) {
    if (s.subject !== r.subject) continue;
    let score = 0;
    try { score = s.canHandle(r); } catch { continue; }
    if (Number.isFinite(score) && score >= bestScore) { best = s; bestScore = score; }
  }
  return best;
}
const SOURCES = new Set(['engine', 'course-material', 'general-knowledge']);
/** The shared SolverResult contract, as Agent 2's pipeline reads it. */
function contract(res: SolverResult): SolverResult {
  assert.ok(Array.isArray(res.sections) && res.sections.length > 0, 'no sections');
  for (const s of res.sections) {
    assert.equal(typeof s.heading, 'string'); assert.equal(typeof s.text, 'string');
    assert.ok(s.text.length > 0 && s.text.length <= 20_000, `section "${s.heading}" is empty or too long`);
    assert.ok(SOURCES.has(s.source), `unknown source ${s.source}`);
  }
  assert.equal(typeof res.verified, 'boolean');
  assert.ok(Array.isArray(res.warnings) && res.warnings.every((w) => typeof w === 'string'));
  return res;
}
async function run(lines: readonly Line[], subject: Subject = 'mathematics', mode: StudyMode = 'full-explanation', options?: SolverOptions, signal = new AbortController().signal): Promise<SolverResult> {
  const r = req(lines, subject, mode);
  const solver = pick(createScienceSolvers(options), r);
  assert.ok(solver !== null, `no solver reaches canHandle 0.5 for ${lines.map((l) => l[0]).join(' / ')}`);
  return contract(await solver.solve(r, signal));
}
const sec = (res: SolverResult, heading: string) => res.sections.find((s) => s.heading === heading || s.heading.startsWith(`${heading}:`))?.text ?? '';
const all = (res: SolverResult) => res.sections.map((s) => `${s.heading}\n${s.text}`).join('\n');

describe('correct recognition: answered and verified', () => {
  test('LaTeX from the recognizer: x^{2}-5x+6=0 gives x = 2 or x = 3', async () => {
    // (x − 2)(x − 3) = 0.
    const res = await run([['x^{2}-5x+6=0', 'math']]);
    assert.equal(res.verified, true);
    assert.equal(sec(res, 'Answer'), 'x = 2 or x = 3');
  });
  test('a text line and a maths line: "Solve" / 2x+3=11 gives x = 4', async () => {
    const res = await run([['Solve'], ['2x+3=11', 'math']]);
    assert.equal(res.verified, true);
    assert.equal(sec(res, 'Answer'), 'x = 4');
  });
  test('\\frac{3}{4}+\\frac{1}{6} = 9/12 + 2/12 = 11/12, with the method shown', async () => {
    const res = await run([['\\frac{3}{4}+\\frac{1}{6}', 'math']]);
    assert.equal(res.verified, true);
    assert.match(sec(res, 'Answer'), /^11\/12/);
    assert.match(sec(res, 'Solution steps'), /9\/12 \+ 2\/12 = 11\/12/);
  });
  test('physics with LaTeX units: m = 2.0 kg, a = 3.0 m/s² gives F = 6.0 N', async () => {
    const res = await run([['m=2.0\\,\\mathrm{kg}', 'math'], ['a=3.0\\,\\mathrm{m/s^{2}}', 'math'], ['Find the net force.']], 'physics');
    assert.equal(res.verified, true);
    assert.match(sec(res, 'Answer'), /^F = 6\.0 N/);
  });
  test('a figure that could not be read is reported; the written question is still answered', async () => {
    const res = await run([['[diagram]', 'diagram', 0.3], ['Solve 2x + 3 = 11']]);
    assert.equal(sec(res, 'Answer'), 'x = 4');
    assert.match(all(res) + res.warnings.join('\n'), /diagram that could not be read/);
  });
});

describe('incorrect recognition: a misreading that would change the question is asked about, never verified', () => {
  for (const [name, lines, says] of [
    ['the letter O where a zero is meant', [['x^{2}-5x+6=O', 'math']], /"O" here may be a zero/],
    ['an unbraced exponent run', [['x^23=8', 'math']], /x\^\{23\} or x\^\{2\} followed by 3/],
    ['a letter the equation does not contain', [['Hence find x when y = 10.']], /asks for x/],
  ] as const) {
    test(name, async () => {
      const res = await run(lines);
      assert.equal(res.verified, false);
      assert.equal(sec(res, 'Answer'), '');
      assert.match(all(res), says);
    });
  }
  test('a unit that does not fit the quantity is pointed out (force "in kg")', async () => {
    const res = await run([['Find the force in kg on a 2 kg mass accelerating at 3 m/s^2']], 'physics');
    assert.match(sec(res, 'Answer'), / N\b/);
    assert.match(all(res), /asks for the answer in kg/);
  });
});

describe('ambiguous recognition', () => {
  test('two readings ([unclear: 3.5 | 35]) are both offered; nothing is answered', async () => {
    const res = await run([['Solve [unclear: 3.5 | 35]x = 7']]);
    assert.equal(res.verified, false);
    assert.equal(sec(res, 'Answer'), '');
    assert.match(all(res), /"3\.5" or "35"/);
  });
  test('an unscored reading (0.5) is answered with a warning; 0.3 is refused (Agent 2 gates at 0.6 first)', async () => {
    const unscored = await run([['x^{2}-5x+6=0', 'math', 0.5]]);
    assert.ok(unscored.warnings.some((w) => /low confidence/.test(w)), unscored.warnings.join(' | '));
    const low = await run([['x^{2}-5x+6=0', 'math', 0.3]]);
    assert.equal(low.verified, false);
    assert.equal(sec(low, 'Answer'), '');
  });
});

describe('incomplete questions are never answered', () => {
  for (const [name, lines] of [
    ['a missing operand', [['2x+=7', 'math']]],
    ['an empty denominator', [['\\frac{1}{}+2', 'math']]],
    ['an unreadable part', [['Solve 2x + [unreadable] = 7']]],
    ['only a graph', [['[graph]', 'diagram', 0.3]]],
    ['a value for only one of two variables', [['Evaluate 2x + 3y when x = 4']]],
  ] as const) {
    test(name, async () => {
      const res = await run(lines);
      assert.equal(res.verified, false);
      assert.equal(sec(res, 'Answer'), '');
    });
  }
});

describe('incorrect student answers are found and never verified', () => {
  test('2x + 3 = 11 / 2x = 14 / x = 7: line 2 is wrong (11 − 3 = 8); the mistake is computed, not withheld', async () => {
    const res = await run([['2x + 3 = 11'], ['2x = 14'], ['x = 7']], 'mathematics', 'check-my-work');
    assert.equal(res.verified, false);
    assert.match(sec(res, 'Check of your work'), /Line 2: ✗ 2x = 14/);
  });
  test('3/4 + 1/6 = 4/10 under "Evaluate 3/4 + 1/6" is a proven error (11/12)', async () => {
    const res = await run([['Evaluate 3/4 + 1/6'], ['3/4 + 1/6 = 4/10']], 'mathematics', 'check-my-work');
    assert.equal(res.verified, false);
    assert.match(sec(res, 'Check of your work'), /verified error/);
  });
  test('a kept extraneous root: √(x + 2) = x with "x = 2 or x = -1" (√1 = 1 ≠ −1)', async () => {
    const res = await run([['Solve sqrt(x + 2) = x'], ['x = 2 or x = -1']], 'mathematics', 'check-my-work');
    assert.equal(res.verified, false);
    assert.match(sec(res, 'Check of your work'), /does not satisfy the original equation/);
  });
  test('correct work is confirmed; hint mode still gives hints, not the answer', async () => {
    const ok = await run([['Solve 2x + 3 = 11'], ['2x = 8'], ['x = 4']], 'mathematics', 'check-my-work');
    assert.doesNotMatch(sec(ok, 'Check of your work'), /mistake/);
    const hint = await run([['Solve 3x + 2 = 14']], 'mathematics', 'hint');
    assert.notEqual(sec(hint, 'Hints'), '');
    assert.equal(sec(hint, 'Answer'), '');
  });
});

describe('unsupported operations are refused, never verified', () => {
  for (const [name, lines] of [
    ['a cubic with no rational root (x³ − 2x − 5 = 0)', [['x^{3}-2x-5=0', 'math']]],
    ['a proof', [['Prove that there are infinitely many primes.']]],
  ] as const) {
    test(name, async () => {
      const res = await run(lines);
      assert.equal(res.verified, false);
      assert.equal(sec(res, 'Answer'), '');
      assert.notEqual(sec(res, 'Not supported'), '');
    });
  }
});

describe('variable values given with the question (Agent 11)', () => {
  test('"Evaluate 2x + 3 when x = 4" is 11; "If x = 3, evaluate x^2 + 1" is 10', async () => {
    const a = await run([['Evaluate 2x + 3 when x = 4']]);
    assert.equal(a.verified, true);
    assert.equal(sec(a, 'Answer'), '11');
    assert.match(sec(a, 'Solution steps'), /Substitute the known values \(x = 4\)/);
    assert.equal(sec(await run([['If x = 3, evaluate x^2 + 1']]), 'Answer'), '10');
  });
});

describe('cancellation and computation limits', () => {
  // 19 nested square roots over a graph: far more than 100 ms of work without a limit.
  const HEAVY = `Graph y = ${Array.from({ length: 19 }, (_, i) => `sqrt(1+x/7^${40 + i})`).join('+')}`;
  const timed = async <T>(f: () => Promise<T>) => { const t0 = performance.now(); const value = await f(); return { value, ms: performance.now() - t0 }; };
  test('an aborted request is rejected before any work (Agent 2 maps this to "cancelled")', async () => {
    const c = new AbortController(); c.abort();
    await assert.rejects(run([['x^{2}-5x+6=0', 'math']], 'mathematics', 'full-explanation', undefined, c.signal), { name: 'AbortError' });
  });
  test('the caller\'s time limit (timeLimitMs 100) settles within 400 ms with an honest refusal', async () => {
    const { value: res, ms } = await timed(() => run([[HEAVY]], 'mathematics', 'full-explanation', { timeLimitMs: 100 }));
    assert.ok(ms < 400, `${ms.toFixed(0)} ms`);
    assert.equal(res.verified, false);
    assert.match(all(res), /did not finish within the time allowed/);
  });
  test('KNOWN LIMIT: an abort during the computation is not seen until the time limit; the default limit is 2 s', async () => {
    // The engine computes synchronously: the abort() call cannot run until the computation yields, so
    // only a deadline read inside the computation bounds it. Agent 2 must pass timeLimitMs (its own
    // remaining time) to createScienceSolvers; its timer cannot interrupt the engine.
    const c = new AbortController();
    setTimeout(() => c.abort(), 20);
    const { value: res, ms } = await timed(() => run([[HEAVY]], 'mathematics', 'full-explanation', undefined, c.signal));
    assert.ok(ms < 2600, `${ms.toFixed(0)} ms`);
    assert.equal(res.verified, false);
  });
  test('an over-long recognized line is refused at once', async () => {
    const { value: res, ms } = await timed(() => run([[`${'1+'.repeat(1500)}1`, 'math']]));
    assert.ok(ms < 200, `${ms.toFixed(0)} ms`);
    assert.equal(res.verified, false);
  });
});
