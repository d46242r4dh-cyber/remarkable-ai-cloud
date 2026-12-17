// P1e section C: academic reading aids on SYNTHETIC readings only (no models, no real handwriting).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { RecognizedBlock } from '../../../src/contracts/index.ts';
import { canonicalMath, chemicalFormulasIn, columnReadingOrder, confusableAlternatives, derivationChains, incompleteQuestion, parseChemicalFormula } from '../../../src/recognition/index.ts';

const blk = (content: string, x: number, y: number, width = 200, height = 30): RecognizedBlock => ({ kind: 'text', content, confidence: 0.9, bbox: { x, y, width, height } });

describe('multi-column reading order', () => {
  test('two columns are read column by column; a full-width title comes first', () => {
    const blocks = [blk('Title across the page', 50, 20, 800), blk('L1', 50, 100), blk('R1', 600, 100), blk('L2', 50, 160), blk('R2', 600, 160), blk('L3', 50, 220), blk('R3', 600, 220)];
    assert.deepEqual(columnReadingOrder(blocks).map((b) => b.content), ['Title across the page', 'L1', 'L2', 'L3', 'R1', 'R2', 'R3']);
  });
  test('a full-width line between sections splits the columns', () => {
    const blocks = [blk('L1', 50, 100), blk('R1', 600, 100), blk('L2', 50, 160), blk('R2', 600, 160), blk('Section 2 heading', 50, 300, 800), blk('L3', 50, 360), blk('R3', 600, 360), blk('L4', 50, 420), blk('R4', 600, 420)];
    assert.deepEqual(columnReadingOrder(blocks).map((b) => b.content), ['L1', 'L2', 'R1', 'R2', 'Section 2 heading', 'L3', 'L4', 'R3', 'R4']);
  });
  test('single-column text (a line written as two words far apart) keeps line order', () => {
    const blocks = [blk('x = 2', 50, 100, 100), blk('(given)', 600, 100, 100), blk('y = 3', 50, 160, 100)];
    assert.deepEqual(columnReadingOrder(blocks).map((b) => b.content), ['x = 2', '(given)', 'y = 3']);
  });
});

describe('canonical notation', () => {
  test('superscripts, subscripts, Greek and scientific notation share one form', () => {
    assert.equal(canonicalMath('x² + y₁'), 'x^2 + y_1');
    assert.equal(canonicalMath('m s⁻²'), 'm s^{-2}');
    assert.equal(canonicalMath('\\theta = 30°, \\Delta x'), 'θ = 30°, Δ x');
    for (const s of ['3.0 x 10^8', '3.0×10⁸', '3.0E8', '3.0 \\times 10^{8}', '3.0 · 10^8']) assert.equal(canonicalMath(s), '3.0 × 10^8', s);
    assert.equal(canonicalMath('6.63e-34'), '6.63 × 10^-34');
  });
  test('words and identifiers are left alone', () => {
    assert.equal(canonicalMath('see page 2e and \\sin x'), 'see page 2e and \\sin x');
  });
});

describe('confusable symbols: alternatives are listed, never chosen', () => {
  test('"3x4" offers multiplication first; a known variable keeps its letter reading', () => {
    assert.equal(confusableAlternatives('3x4')[0]?.reading, '3×4');
    const known = confusableAlternatives('2x + 3 = 7', new Set(['x']));
    assert.ok(known.every((a) => a.reading !== '2× + 3 = 7') || known[0]?.reading !== '2× + 3 = 7');
  });
  test('digits and letters: l/1, O/0, S/5, z/2, u/μ; letters inside words stay letters', () => {
    const readings = (s: string) => confusableAlternatives(s, new Set(), 6).map((a) => a.reading);
    assert.ok(readings('2l + 3').includes('21 + 3'));
    assert.ok(readings('1O0').includes('100'));
    assert.ok(readings('S0 m').includes('50 m'));
    assert.ok(readings('5 um').includes('5 μm'));
    assert.deepEqual(readings('sin x').filter((r) => r.startsWith('5in')), [], '"sin" stays a word');
  });
  test('bounded: at most max alternatives, each with a reason', () => {
    const a = confusableAlternatives('l + O + S', new Set(), 2);
    assert.equal(a.length, 2);
    assert.ok(a.every((x) => x.reason.length > 0));
  });
});

describe('chemical formulas', () => {
  test('formulas with counts, brackets, subscripts and charges', () => {
    assert.deepEqual(parseChemicalFormula('H2O')?.elements, { H: 2, O: 1 });
    assert.deepEqual(parseChemicalFormula('CO₂')?.elements, { C: 1, O: 2 });
    assert.deepEqual(parseChemicalFormula('Ca(OH)2')?.elements, { Ca: 1, O: 2, H: 2 });
    assert.deepEqual(parseChemicalFormula('C6H12O6')?.elements, { C: 6, H: 12, O: 6 });
    assert.equal(parseChemicalFormula('SO4^2-')?.charge, -2);
    assert.equal(parseChemicalFormula('NH4+')?.charge, 1);
  });
  test('words, variables and single letters are not chemistry', () => {
    for (const s of ['Find', 'x2', 'C', 'I', 'He', 'Hello', 'Xy2']) assert.equal(parseChemicalFormula(s), null, s);
    assert.deepEqual(chemicalFormulasIn('Glucose C6H12O6 and O2 give CO2 and H2O').map((f) => f.text), ['C6H12O6', 'O2', 'CO2', 'H2O']);
  });
});

describe('multi-line equations and incomplete questions', () => {
  test('continuation lines join the derivation they continue', () => {
    assert.deepEqual(derivationChains(['(x+1)^2', '= x^2 + 2x + 1', '⇒ expand', 'y = 3', '= 1 + 2']), [['(x+1)^2', '= x^2 + 2x + 1', '⇒ expand'], ['y = 3', '= 1 + 2']]);
  });
  test('incomplete questions are flagged with reasons; a trailing = is complete', () => {
    assert.deepEqual(incompleteQuestion('12 × 4 ='), []);
    assert.deepEqual(incompleteQuestion('Solve 2x + 3 = 7'), []);
    assert.ok(incompleteQuestion('Simplify (x + 2').includes('unbalanced-brackets'));
    assert.ok(incompleteQuestion('Calculate 3 +').includes('trailing-operator'));
    assert.ok(incompleteQuestion('A car travels 100 m. Find the').includes('missing-target'));
    assert.ok(incompleteQuestion('The force acting on the').includes('cut-off'));
    assert.ok(incompleteQuestion('Solve [unreadable] = 4').includes('unreadable-part'));
  });
});
