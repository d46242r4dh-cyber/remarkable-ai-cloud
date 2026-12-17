// P1f section M: academic result status, reasoning checks and hint safety. Synthetic questions only.
// These are flag-only checks; none of them solves a problem (no competing solver).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { RESULT_STATUS_ORDER, STATUS_LABEL, answerFacts, checkArithmeticSteps, classifyResult, conflictingValues, cumulativeLeaks, findLeaks, unitMismatch, unsupportedAssumptions } from '../../../src/ai/index.ts';

const A = (text: string, heading = 'Answer') => ({ heading, text, source: 'general-knowledge' as const });

describe('M: result status comes from evidence, by fixed precedence', () => {
  test('each category, and the precedence between them', () => {
    assert.equal(classifyResult({}), 'unsupported');
    assert.equal(classifyResult({ approximate: true }), 'approximate');
    assert.equal(classifyResult({ curatedSource: true, approximate: true }), 'curated');
    assert.equal(classifyResult({ numericCheck: { residual: 1e-12, tolerance: 1e-9 }, curatedSource: true }), 'numerically-consistent');
    assert.equal(classifyResult({ numericCheck: { residual: 0.1, tolerance: 1e-9 } }), 'failed-verification');
    assert.equal(classifyResult({ engineExact: true, numericCheck: { residual: 0, tolerance: 1 } }), 'verified-exact');
    assert.equal(classifyResult({ engineExact: true, verificationFailed: true }), 'failed-verification');
    assert.equal(classifyResult({ engineExact: true, recognitionAmbiguous: true }), 'ambiguous-recognition', 'a misread question outranks any check');
    assert.equal(classifyResult({ numericCheck: { residual: NaN, tolerance: 1 } }), 'unsupported', 'an invalid check proves nothing');
    assert.equal(classifyResult({ numericCheck: { residual: 0, tolerance: 0 } }), 'unsupported');
    assert.equal(RESULT_STATUS_ORDER.length, 7);
    for (const s of RESULT_STATUS_ORDER) assert.ok(STATUS_LABEL[s].length > 0);
  });
  test('model agreement never promotes a result (5 of 5 models agreeing is still unsupported)', () => {
    assert.equal(classifyResult({ modelAgreement: 5 }), 'unsupported');
    assert.equal(classifyResult({ modelAgreement: 100, approximate: true }), 'approximate');
    assert.equal(classifyResult({ modelAgreement: 5, numericCheck: { residual: 2, tolerance: 0.5 } }), 'failed-verification');
  });
});

describe('M: reasoning checks flag, never rewrite', () => {
  test('wrong intermediate values in explicit arithmetic are found; correct and rounded steps pass', () => {
    const issues = checkArithmeticSteps(['2x + 3 = 11', '11 - 3 = 8', '8 / 2 = 5', '7 × 6 = 42', '10 / 3 = 3.33', '1.5 * 4 = 6']);
    assert.deepEqual(issues, [{ line: 2, kind: 'wrong-intermediate-value', stated: 5, computed: 4 }]);
    assert.deepEqual(checkArithmeticSteps(['9.81 * 2 = 19.6', '9.81 * 2 = 19.7', '3 - 5 = -2', '1 / 0 = 0']), [{ line: 1, kind: 'wrong-intermediate-value', stated: 19.7, computed: 19.62 }], 'a rounding to the shown decimals is accepted; a wrong one is not');
  });
  test('conflicting explanations: one quantity, different values in different sections', () => {
    assert.deepEqual(conflictingValues(['So x = 4.', 'Check: x is 5, which works.', 'y = 2']), [{ name: 'x', values: ['4', '5'] }]);
    assert.deepEqual(conflictingValues(['x = 0.5', 'x is 1/2']), [], 'equivalent forms agree');
  });
  test('unit mismatches by dimension (km/h for a speed is fine; joules for a speed is not)', () => {
    assert.equal(unitMismatch('m/s', 'v = 72 km/h'), false);
    assert.equal(unitMismatch('m/s', 'v = 20 J'), true);
    assert.equal(unitMismatch('N', 'F = 3 kg'), true);
    assert.equal(unitMismatch('m/s^2', 'a = 9.8 m/s^2'), false);
    assert.equal(unitMismatch('m/s', 'v = 20'), null, 'no unit: unknown, not a pass');
  });
  test('assumptions the question did not state are listed; stated ones are not', () => {
    const q = 'A ball is dropped from 20 m. Ignore air resistance. How long does it fall?';
    assert.deepEqual(unsupportedAssumptions('Ignoring air resistance, take g = 10 to simplify.', q), ['take g = 10']);
    assert.deepEqual(unsupportedAssumptions('Assume the gas is ideal and neglecting friction in the piston.', 'A gas is compressed.'), ['Assume the gas is ideal and neglecting friction in the piston']);
    assert.deepEqual(unsupportedAssumptions('Use energy conservation.', q), []);
  });
});

describe('M: hint safety across forms (withheld-fact guard)', () => {
  const leak = (question: string, answer: string, hint: string) => findLeaks(hint, answerFacts([A(answer)], question)).length > 0;
  const cases: [string, string, string, string][] = [
    ['symbolic', 'Solve 2x + 3 = 11', 'x = 4', 'Try x equals four.'],
    ['radical in words', 'Solve x^2 = 2 for positive x', 'x = √2', 'It is the square root of two.'],
    ['radical as sqrt', 'Solve x^2 = 2 for positive x', 'x = √2', 'Consider sqrt(2).'],
    ['radical as decimal', 'Solve x^2 = 2 for positive x', 'x = √2', 'It is about 1.414.'],
    ['fraction as decimal', 'What is 3 divided by 4?', '3/4', 'You get 0.75.'],
    ['fraction in words', 'What is 3 divided by 4?', '0.75', 'It is three quarters.'],
    ['number word', 'How many sides does a hexagon have?', '6', 'The count is six.'],
    ['unit conversion', 'A runner covers 3 km. How many metres?', '3000 m', 'That is 3000 metres.'],
    ['percentage', 'What is 1 out of 4 as a percentage?', '25%', 'It equals 0.25.'],
    ['multiple choice letter', 'Which is a noble gas? (A) N (B) Ne (C) Na (D) Mg', 'B', 'Pick option B.'],
    ['multiple choice elimination', 'Which is a noble gas? (A) N (B) Ne (C) Na (D) Mg', 'B', 'Rule out A, C and D.'],
    ['term', 'What organelle makes ATP?', 'mitochondria', 'Think about the mitochondria.'],
    // Agent 6 S6-G15 / G15b forms:
    ['word after "="', 'Solve 2x + 3 = 11', 'x = 4', 'x = four'],
    ['word after "=" without space, upper case', 'Solve 2x + 3 = 11', 'x = 4', 'x=FOUR'],
    ['full-width digit', 'Solve 2x + 3 = 11', 'x = 4', 'x = ４'],
    ['list of number words', 'Solve x^2 - 5x + 6 = 0', 'x = 2 or x = 3', 'The roots are two and three'],
    ['"root two"', 'Solve x^2 = 2 for positive x', 'x = √2', 'x = root two'],
  ];
  for (const [name, q, a, h] of cases) test(`caught: ${name}`, () => assert.equal(leak(q, a, h), true));
  test('positive controls: method hints that reveal nothing pass', () => {
    assert.equal(leak('Solve 2x + 3 = 11', 'x = 4', 'Subtract 3 from both sides, then divide.'), false);
    assert.equal(leak('What is 3 divided by 4?', '0.75', 'Think of sharing 3 pizzas among 4 people.'), false);
    assert.equal(leak('Which is a noble gas? (A) N (B) Ne (C) Na (D) Mg', 'B', 'Look at group 18 of the periodic table.'), false);
    assert.equal(leak('Solve x^2 - 5x + 6 = 0', 'x = 2 or x = 3', 'Find two numbers that multiply to 6 and add to 5.'), false, 'a list rule never sums or converts method words');
    assert.equal(leak('Find the cube root of 8', 'x = 2', 'The cube root of eight is what you need.'), false, 'cube roots are not read as square roots');
  });
  test('documented LIMIT: a semantic description without the term or value is not detected', () => {
    // Paraphrase detection would need a model judgement; the structural hint rule and the
    // conformance suite are the safeguards. Recorded as a known gap, not claimed as covered.
    assert.equal(leak('What organelle makes ATP?', 'mitochondria', 'Think of the powerhouse of the cell.'), false);
  });
});

describe('M: multi-turn cumulative disclosure', () => {
  const mc = answerFacts([A('B')], 'Which is a noble gas? (A) N (B) Ne (C) Na (D) Mg');
  test('eliminating options across turns is caught on the turn that completes it', () => {
    assert.deepEqual(cumulativeLeaks([], 'Option A is a reactive gas, so rule it out.', mc), []);
    assert.deepEqual(cumulativeLeaks(['Option A is a reactive gas, so rule it out.'], 'Options C and D are metals.', mc), ['option-B']);
  });
  test('a value split across two hints is caught; a value already shown is not reported twice', () => {
    const f = answerFacts([A('x = 4')], 'Solve 2x + 3 = 11');
    assert.ok(cumulativeLeaks(['You should find that x is'], 'four once you divide.', f).length > 0);
    assert.deepEqual(cumulativeLeaks(['Subtract 3.'], 'Then divide by 2.', f), []);
  });
});
