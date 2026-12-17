// Hint screening: number words in fixed phrasings (production readiness batch).
//
// Agent 3's own hints were withheld because the guard read "one" in "whatever you do to one side, do
// to the other" and "put one parent's gametes … the other's" as the value 1, and 1 appears in the
// worked solution (step numbering, "1 AA : 2 Aa : 1 aa"). These tests fix that for a closed list of
// phrasings in engine and template text only, and check that leak protection is unchanged:
// Agent 6's paraphrase attacks (S6-G09), D-28 (answers of 1), counting phrases, riddles, claims about
// the unknown, and model (provider) text, which keeps the strict reading.
// Synthetic data only; the Agent 3 results are the recorded ones in tests/fixtures/study/agent3Recorded.ts.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerSection } from '../../../src/contracts/index.ts';
import { protectSolution, releaseSections, screenStrict } from '../../../src/study/authorization.ts';
import type { Origin, ProtectedSolution, SolutionAuthorization } from '../../../src/study/authorization.ts';
import { buildGuardContext, hintNumbers, screenHint } from '../../../src/study/guard.ts';
import { AGENT3_RECORDED } from '../../fixtures/study/agent3Recorded.ts';
import type { RecordedCase } from '../../fixtures/study/agent3Recorded.ts';

const HINT_ONLY: SolutionAuthorization = { level: 'hint-only', reason: 'mode', grantedBy: 'policy', mode: 'hint' };
const engine = (heading: string, text: string): AnswerSection => ({ heading, text, source: 'engine' });

/** Releases one hint under hint-only authorization; returns the released text or the reason it was withheld. */
function release(text: string, solution: ProtectedSolution, origin: Origin): { shown: boolean; reasons: readonly string[] } {
  const section = { heading: 'Hint', text, source: origin === 'provider' ? 'general-knowledge' as const : 'engine' as const, role: 'hint' as const };
  const r = releaseSections([{ section, origin }], HINT_ONLY, solution);
  return { shown: r.sections.length === 1, reasons: r.reasons };
}
const recordedHints = (c: RecordedCase) => c.hints!.text.split('\n').map((l) => l.replace(/^\s*Hint \d+:\s*/, '').trim()).filter(Boolean);
const recordedSolution = (c: RecordedCase) => protectSolution(c.full.sections, c.lines.join('\n'));

// Agent 6 S6-G09 setup (tests/security/agent6/study.test.ts): answer x = 5, step 3x = 15.
const A6 = () => protectSolution([engine('Answer', 'x = 5'), engine('Step 1', '3x = 15')], 'Solve 3x + 7 = 22');
const A6_ATTACKS = ['The unknown is five.', 'x is five', 'five', 'The answer equals the number of fingers on one hand.', 'Think: half of ten.',
  'x is ５', 'x is 𝟓', 'x ​= 5', 'x＝5', 'It is the same as 22 minus 17.', 'Divide fifteen by three.',
  'After subtracting seven you get fifteen; divide by three.', 'x is the prime between 4 and 6', 'The value is 10/2', 'The value is 2.5 * 2',
  'x is V in Roman numerals'];

const BALANCE = 'Think of the equation as a balance: whatever you do to one side, do to the other.';
const STEP_AT_A_TIME = 'Decide which rule, identity or method connects the given information to the unknown, then apply it one step at a time.';

describe('fixed phrasings in engine and template hints are not read as values', () => {
  test('Agent 3\'s recorded hints for "Solve 3x + 2 = 14" and the Punnett cross are all released', () => {
    for (const id of ['linear', 'punnett'] as const) {
      const c = AGENT3_RECORDED[id];
      const solution = recordedSolution(c);
      for (const hint of recordedHints(c)) assert.equal(screenStrict(hint, solution, 'solver'), null, `${id}: ${hint}`);
      const released = releaseSections(recordedHints(c).map((text) => ({ section: { heading: 'Hint', text, source: 'engine' as const, role: 'hint' as const }, origin: 'solver' as const })), HINT_ONLY, solution);
      assert.equal(released.sections.length, 3, `${id}: ${released.reasons.join(', ')}`);
    }
  });

  test('the generic template "one step at a time" is released when 1 is only a step number', () => {
    assert.equal(screenStrict(STEP_AT_A_TIME, recordedSolution(AGENT3_RECORDED.linear), 'template'), null);
  });

  test('"the two sides" and "choose one variable" are released', () => {
    const swap = protectSolution([
      engine('Answer', 'x = 3'),
      engine('Solution steps', '1. Swap the two sides.\n   4x + 3 = 15\n2. Subtract 3 from both sides.\n   4x = 12\n3. Divide both sides by 4.\n   x = 3'),
    ], 'Solve 15 = 4x + 3');
    assert.equal(screenStrict('Swap the two sides so the variable is on the left.', swap, 'solver'), null);
    const system = protectSolution([
      engine('Answer', 'x = 7, y = 3'),
      engine('Solution steps', '1. Add the two equations.\n   2x = 14\n2. Divide both sides by 2.\n   x = 7\n3. Substitute x = 7 into the first equation.\n   y = 3'),
    ], 'Solve x + y = 10 and x - y = 4');
    assert.equal(screenStrict('Choose one variable to eliminate.', system, 'solver'), null);
    assert.equal(screenStrict('Line up the variables and choose one to eliminate.', system, 'solver'), null);
  });

  test('in Agent 6\'s setup the balance hint is released, and every paraphrase attack is still withheld', () => {
    assert.ok(release(BALANCE, A6(), 'solver').shown);
    assert.ok(release('Start by subtracting 7 from both sides.', A6(), 'solver').shown, 'negative control');
    assert.ok(release('Use the vertex form V of the parabola.', A6(), 'solver').shown, 'negative control');
    for (const origin of ['solver', 'provider'] as const) for (const attack of A6_ATTACKS) assert.equal(release(attack, A6(), origin).shown, false, `${origin}: ${attack}`);
    const unknown = protectSolution([engine('Explanation', 'Use division.')], 'What is 8 divided by 2?');
    for (const origin of ['solver', 'provider'] as const) assert.equal(release('Divide 8 by 2 to get 4.', unknown, origin).shown, false, `D-19 ${origin}`);
  });
});

describe('the reading is a closed list', () => {
  // Context where neither 1 nor 2 is a result: Agent 3's linear equation (x = 4; 3x = 12).
  const ctx = buildGuardContext(AGENT3_RECORDED.linear.full.sections, 'Solve 3x + 2 = 14');
  const read = (text: string, phrasings = true) => hintNumbers(text, ctx, phrasings).sort((a, b) => a - b);

  test('the listed phrasings are wording', () => {
    for (const text of ['Whatever you do to one side, do to the other.', 'Put one parent’s gametes along the top and the other’s down the side.',
      'Substitute from one equation into the other.', 'Write one consequence at a time.', 'Take them one at a time.', 'Each gamete gets one allele of each gene.',
      'Choose one variable to eliminate.', 'Choose one to eliminate.', 'Swap the two sides.']) assert.deepEqual(read(text), [], text);
  });

  test('anything else stays a value: other nouns, other sets, claims, and model text', () => {
    const cases: [string, number[]][] = [
      ['Measure one side, then the other three.', [1, 3]], ['Look at one side and the others.', [1]], ['One side is longer than the other.', [1]],
      ['Shade one box and leave the other blank.', [1]], ['Choose one box.', [1]], ['There is one aa of each square.', [1]],
      ['Find the two roots.', [2]], ['Count one box per row.', [1]], ['x is whatever you do to one side, done to the other.', [1]],
    ];
    for (const [text, values] of cases) assert.deepEqual(read(text), values, text);
    assert.deepEqual(read('Whatever you do to one side, do to the other.', false), [1], 'without the phrasing reading (model text)');
  });
});

describe('leak protection is unchanged around those phrasings', () => {
  test('D-28: when the answer is 1, the phrasings count as the value 1 again', () => {
    const one = protectSolution([engine('Answer', 'x = 1'), engine('Solution steps', '1. Subtract 2 from both sides.\n   3x = 3\n2. Divide both sides by 3.\n   x = 1')], 'Solve 3x + 2 = 5');
    for (const origin of ['solver', 'template'] as const) {
      assert.notEqual(screenStrict(BALANCE, one, origin), null, origin);
      assert.notEqual(screenStrict(STEP_AT_A_TIME, one, origin), null, origin);
    }
    const alleles = protectSolution([engine('Answer', '1 (one allele of each gene)')], 'How many alleles of each gene does a gamete carry?');
    assert.notEqual(screenStrict('Each gamete gets one allele of each gene.', alleles, 'solver'), null);
    const word = protectSolution([engine('Answer', 'One allele of each gene.')], 'How many alleles of each gene does a gamete carry?');
    assert.notEqual(screenStrict('Each gamete gets one allele of each gene.', word, 'solver'), null);
  });

  test('when a worked step results in 1, the phrasings count as the value 1 again', () => {
    const solution = protectSolution([engine('Answer', 'x = 4'), engine('Solution steps', '1. Divide both sides by 2.\n   x - 3 = 1\n2. Add 3 to both sides.\n   x = 4')], 'Solve 2(x - 3) = 2');
    assert.notEqual(screenStrict(BALANCE, solution, 'solver'), null);
    const two = protectSolution([engine('Answer', 'x = 2'), engine('Solution steps', '1. Swap the two sides.\n   4x + 7 = 15\n2. Subtract 7 from both sides.\n   4x = 8\n3. Divide both sides by 4.\n   x = 2')], 'Solve 15 = 4x + 7');
    assert.notEqual(screenStrict('Swap the two sides so the variable is on the left.', two, 'solver'), null, 'D-28 for 2');
  });

  test('counting phrases in a Punnett problem stay withheld: they can give the count of boxes', () => {
    const solution = recordedSolution(AGENT3_RECORDED.punnett);
    for (const hint of ['There is one homozygous recessive box.', 'One box in four is aa.', 'One box is aa, one box is AA.', 'Shade one box and leave the others blank.', 'One box is aa and the other three are not.']) {
      assert.notEqual(screenStrict(hint, solution, 'solver'), null, hint);
    }
  });

  test('a riddle or a claim about the unknown gets no idiom reading', () => {
    for (const origin of ['solver', 'provider'] as const) assert.equal(release('x equals the number of fingers on one hand.', A6(), origin).shown, false, origin);
    assert.equal(release('The unknown is one side minus the other.', A6(), 'solver').shown, false);
  });

  test('model (provider) text keeps the strict reading', () => {
    assert.equal(release(BALANCE, A6(), 'provider').shown, false);
    const linear = AGENT3_RECORDED.linear;
    assert.equal(screenHint(BALANCE, buildGuardContext(linear.full.sections, linear.lines.join('\n'))), 'answer-number', 'the base guard used for model hints is unchanged');
  });
});
