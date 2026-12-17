// P1f section B (S8-O1, S8-O2): materially different readings never merge as agreement.
// Data: Agent 8's SYNTHETIC maths ambiguity catalogues (copied verbatim from
// claude/eloquent-feynman-1tsz2b @ c3641a2, tests/fixtures/agent8/*.json) plus Agent 2's own
// synthetic pairs for every category the P1f brief names. Positive controls show that genuinely
// equivalent, presentational variants still merge.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONFLICT_CONFIDENCE, mathKey, mergeCandidates, readingsAgree, textAgree } from '../../../src/recognition/index.ts';

type Kind = 'math' | 'text';
const cand = (r: string, content: string, confidence: number, kind: Kind = 'math') => ({ recognizer: r, candidate: { content, kind, confidence } });
const merges = (a: string, b: string, kind: Kind = 'math') => mergeCandidates([cand('r1', a, 0.9, kind), cand('r2', b, 0.88, kind)]).alternatives.length === 0;

interface Reading { latex: string; expected: string }
interface Entry { id: string; topic: string; intended: string; readings: Reading[] }
const load = (f: string): Entry[] => JSON.parse(readFileSync(new URL(`../../fixtures/recognition/agent8/${f}.json`, import.meta.url), 'utf8')).entries;
const CATALOGUES = { mathAmbiguity: load('mathAmbiguity'), mathAmbiguityR83: load('mathAmbiguityR83') };

describe('S8-O1: Agent 8 maths ambiguity catalogues (all entries)', () => {
  for (const [name, entries] of Object.entries(CATALOGUES)) {
    test(`${name}: no result-changing or unsupported reading merges with the intended reading`, () => {
      let checked = 0;
      for (const e of entries) for (const r of e.readings) {
        if (r.expected !== 'result-changing' && r.expected !== 'unsupported') continue;
        checked++;
        assert.equal(merges(e.intended, r.latex), false, `${e.id} (${e.topic}): ${e.intended} | ${r.latex}`);
        const m = mergeCandidates([cand('r1', e.intended, 0.9), cand('r2', r.latex, 0.88)]);
        assert.ok(m.chosen!.confidence <= 0.9, `${e.id}: confidence must not rise`);
        assert.equal(m.conflict, true, `${e.id}: close competing readings are surfaced as a conflict`);
        assert.equal(m.chosen!.confidence, CONFLICT_CONFIDENCE);
      }
      assert.ok(checked >= 20, `checked ${checked}`);
    });
    test(`${name}: every exact reading still merges (positive control)`, () => {
      for (const e of entries) for (const r of e.readings) if (r.expected === 'exact') assert.equal(merges(e.intended, r.latex), true, `${e.id}: ${e.intended} | ${r.latex}`);
    });
  }

  test('the five S8-O1 pairs Agent 8 reported at 43cd500 no longer merge', () => {
    for (const [a, b] of [['\\frac{1}{2}x', '\\frac{1}{2x}'], ['a_{n+1}', 'a_n+1'], ['\\sqrt{x+1}', '\\sqrt{x}+1'], ['\\frac{a+b}{c+d}', '\\frac{a+b}{c}+d'], ['2^{n+1}', '2^n+1']] as const) {
      assert.equal(merges(a, b), false, `${a} | ${b}`);
    }
  });

  test('negative control: the pre-P1f rule (braces stripped, ≥ 0.9 similarity) merges result-changing catalogue pairs', () => {
    const legacyKey = (s: string) => s.normalize('NFKC').replace(/[−–]/g, '-').replace(/\\times|×|\\cdot|⋅|·/g, '*').replace(/\\left|\\right|\\,|\;|\\!|\s/g, '').replace(/[{}]/g, '');
    let merged = 0;
    for (const entries of Object.values(CATALOGUES)) for (const e of entries) for (const r of e.readings) {
      if (r.expected === 'result-changing' && legacyKey(e.intended) === legacyKey(r.latex)) merged++;
    }
    assert.ok(merged >= 3, `the catalogues must be able to detect the old defect (merged ${merged})`);
  });
});

// [category, intended, competing reading, kind]
const MATERIAL: readonly (readonly [string, string, string, Kind])[] = [
  ['fraction numerator scope', '\\frac{a+b}{c}', 'a+\\frac{b}{c}', 'math'],
  ['fraction denominator scope', '\\frac{1}{2}x', '\\frac{1}{2x}', 'math'],
  ['nested fraction', '\\frac{1}{\\frac{2}{3}}', '\\frac{\\frac{1}{2}}{3}', 'math'],
  ['exponent scope', '2^{n+1}', '2^n+1', 'math'],
  ['exponent sign', 'x^{-2}', 'x^2', 'math'],
  ['exponent vs coefficient', 'x^2', 'x2', 'math'],
  ['unicode exponent vs coefficient', 'x²', 'x2', 'math'],
  ['grouping', '(a+b)^2', 'a+b^2', 'math'],
  ['grouping of a product', '2(x+1)', '2x+1', 'math'],
  ['radical scope', '\\sqrt{x+1}', '\\sqrt{x}+1', 'math'],
  ['radical index', '\\sqrt[3]{8}', '\\sqrt{8}', 'math'],
  ['radical index as coefficient', '\\sqrt[3]{8}', '3\\sqrt{8}', 'math'],
  ['negative sign of a power', '-3^2', '(-3)^2', 'math'],
  ['lost negative sign', 'x = -4', 'x = 4', 'math'],
  ['negative vs subtraction spacing', 'a - b', 'a b', 'math'],
  ['inverse trig vs reciprocal', '\\sin^{-1}x', '(\\sin x)^{-1}', 'math'],
  ['inverse trig vs cosecant', '\\sin^{-1}x', '\\csc x', 'math'],
  ['reciprocal function', '\\frac{1}{\\cos x}', '\\cos x', 'math'],
  ['arc vs plain trig', '\\arctan x', '\\tan x', 'math'],
  ['derivative order', '\\frac{d^2y}{dx^2}', '\\frac{dy}{dx}', 'math'],
  ['derivative variable', '\\frac{dy}{dx}', '\\frac{dx}{dy}', 'math'],
  ['partial vs total derivative', '\\frac{\\partial f}{\\partial x}', '\\frac{df}{dx}', 'math'],
  ['prime count', "f''(x)", "f'(x)", 'math'],
  ['subscript scope', 'a_{n+1}', 'a_n+1', 'math'],
  ['subscript vs coefficient', 'x_1', 'x1', 'math'],
  ['subscript vs superscript', 'x_2', 'x^2', 'math'],
  ['scientific notation exponent sign', '3 \\times 10^{-8}', '3 \\times 10^{8}', 'math'],
  ['scientific notation exponent scope', '6.02 \\times 10^{23}', '6.02 \\times 10^2 3', 'math'],
  ['decimal separator', '3.5', '3,5', 'math'],
  ['decimal point lost', '0.5', '05', 'math'],
  ['strict vs non-strict inequality', 'x < 4', 'x \\leq 4', 'math'],
  ['inequality direction', 'x > 4', 'x < 4', 'math'],
  ['inequality vs equality', 'x \\geq 4', 'x = 4', 'math'],
  ['absolute value lost', '|x - 2| = 3', 'x - 2 = 3', 'math'],
  ['absolute value scope', '|x| - 2', '|x - 2|', 'math'],
  ['vector arrow lost', '\\vec{F} = m\\vec{a}', 'F = ma', 'math'],
  ['vector vs unit vector', '\\vec{v}', '\\hat{v}', 'math'],
  ['unit prefix (maths)', '5 mg', '5 Mg', 'math'],
  ['unit (maths)', '2 \\mu m', '2 m', 'math'],
  ['chemical formula case', 'CO', 'Co', 'math'],
  ['chemical formula count', 'H_2O_2', 'H_2O', 'math'],
  ['chemical subscript vs coefficient', 'O_2', '2O', 'math'],
  ['chemical charge', 'NO_3^-', 'NO_3', 'math'],
  ['corrected value (struck kept vs replacement)', 'v = 7', 'v = \\cancel{4} 7', 'math'],
  ['crossed-out value vs correction', 'x = 4', 'x = 7', 'math'],
  ['unit prefix (text)', 'the power is 5 mW', 'the power is 5 MW', 'text'],
  ['chemical formula (text)', 'the gas is CO', 'the gas is Co', 'text'],
  ['negation', 'the mass is not conserved', 'the mass is now conserved', 'text'],
  ['negation word dropped', 'energy is not created', 'energy is created', 'text'],
  ['negation contraction', "the charge doesn't change", 'the charge does change', 'text'],
  ['reversible vs irreversible', 'the reaction is reversible', 'the reaction is irreversible', 'text'],
  ['conserved vs not conserved', 'momentum is conserved', 'momentum is unconserved', 'text'],
  ['prefix', 'denitrification returns nitrogen', 'nitrification returns nitrogen', 'text'],
  ['one-edit confusable words', 'the ion is charged', 'the iron is charged', 'text'],
  // P1f follow-up (Agent 6 S8-O2b): one-letter differences between real terms never merge.
  ['afferent vs efferent', 'afferent neurons carry signals', 'efferent neurons carry signals', 'text'],
  ['proton vs photon', 'a proton is emitted', 'a photon is emitted', 'text'],
  ['alkane vs alkene', 'the product is an alkane', 'the product is an alkene', 'text'],
  ['ethane vs ethene', 'ethane is saturated', 'ethene is saturated', 'text'],
  ['nitrate vs nitrite', 'nitrate is reduced', 'nitrite is reduced', 'text'],
  ['sulfate vs sulfite', 'sulfate ions form', 'sulfite ions form', 'text'],
  ['adduction vs abduction', 'adduction of the arm', 'abduction of the arm', 'text'],
  ['isotonic vs isotopic', 'the solution is isotonic', 'the solution is isotopic', 'text'],
  ['one-letter spelling slip (separated, never guessed)', 'photosynthesis needs light', 'photosynthesls needs light', 'text'],
  // P1f follow-up (Agent 6 S8-O1b): a cross product is never a dot product.
  ['cross vs dot product (macros)', '\\vec{a}\\times\\vec{b}', '\\vec{a}\\cdot\\vec{b}', 'math'],
  ['cross vs dot product (symbols)', 'a × b', 'a · b', 'math'],
  // P1f follow-up (Agent 6 S8-O1c): a scalar multiple next to × does not make it a scalar product.
  ['cross vs dot with a scalar multiple (macros)', '\\vec{a}\\times 2\\vec{b}', '\\vec{a}\\cdot 2\\vec{b}', 'math'],
  ['cross vs dot with a scalar multiple (symbols)', 'a × 2b', 'a · 2b', 'math'],
  ['cross vs dot with a scalar multiple (bold)', '\\mathbf{u} \\times 3\\mathbf{v}', '\\mathbf{u} \\cdot 3\\mathbf{v}', 'math'],
  ['one-edit science term', 'gases absorb on the surface', 'gases adsorb on the surface', 'text'],
  ['two-edit science term', 'mitosis produces two cells', 'meiosis produces two cells', 'text'],
  ['comparative', 'the rate will increase', 'the rate will decrease', 'text'],
  ['corrected value (text)', 'the answer is 12', 'the answer is 21', 'text'],
  ['crossed-out word kept', 'the force acts upward', 'the force acts downward upward', 'text'],
];

describe('S8-O1/O2: every category in the P1f brief stays separate', () => {
  for (const [category, a, b, kind] of MATERIAL) {
    test(`${category}: “${a}” vs “${b}” does not merge, and is surfaced as a conflict`, () => {
      assert.equal(readingsAgree({ content: a, kind, confidence: 0.9 }, { content: b, kind, confidence: 0.9 }), false);
      const m = mergeCandidates([cand('r1', a, 0.9, kind), cand('r2', b, 0.9, kind)]);
      assert.equal(m.alternatives.length, 1);
      assert.equal(m.conflict, true);
      assert.ok(m.chosen!.confidence <= CONFLICT_CONFIDENCE, 'similar spelling never raises confidence');
    });
  }
});

const EQUIVALENT: readonly (readonly [string, string, string, Kind])[] = [
  ['spacing', 'x - 4', 'x -4', 'math'],
  ['single-token subscript braces', 'x_1 + x_2', 'x_{1} + x_{2}', 'math'],
  ['single-token exponent braces', 'x^2', 'x^{2}', 'math'],
  ['unicode superscript', 'x²', 'x^2', 'math'],
  ['unicode subscript', 'H₂O', 'H_2O', 'math'],
  ['unicode minus', 'x − 1', 'x - 1', 'math'],
  ['multiplication sign', '3 \\times 4', '3 \\cdot 4', 'math'],
  ['\\left/\\right', '\\left(a+b\\right)', '(a+b)', 'math'],
  ['\\dfrac', '\\dfrac{1}{2}', '\\frac{1}{2}', 'math'],
  ['\\frac12', '\\frac12', '\\frac{1}{2}', 'math'],
  ['function backslash', '\\sin x', 'sin x', 'math'],
  ['vector braces', '\\vec v', '\\vec{v}', 'math'],
  ['absolute-value macros', '\\lvert x\\rvert', '|x|', 'math'],
  ['inequality macros', 'x \\le 4', 'x ≤ 4', 'math'],
  ['case and trailing punctuation', 'Photosynthesis happens in chloroplasts', 'photosynthesis  happens in chloroplasts.', 'text'],
];

describe('positive controls: genuinely equivalent, presentational variants still merge', () => {
  for (const [category, a, b, kind] of EQUIVALENT) {
    test(`${category}: “${a}” ≡ “${b}”`, () => {
      const m = mergeCandidates([cand('r1', a, 0.8, kind), cand('r2', b, 0.75, kind)]);
      assert.equal(m.alternatives.length, 0, `${mathKey(a)} | ${mathKey(b)}`);
      assert.equal(m.conflict, false);
      assert.ok(m.chosen!.confidence > 0.8, 'agreement of independent recognizers raises confidence');
      assert.deepEqual(m.chosen!.sources, ['r1', 'r2']);
    });
  }
  test('mathematically equivalent but differently written readings are NOT merged (text similarity never proves equivalence)', () => {
    for (const [a, b] of [['\\frac{3}{2}', '1.5'], ['\\frac{1}{\\frac{2}{3}}', '\\frac{3}{2}'], ['\\sqrt[3]{8}', '2'], ['\\arcsin x', '\\sin^{-1}x']] as const) {
      assert.equal(merges(a, b), false, `${a} | ${b}: kept as competing readings`);
    }
  });
  test('products of two numbers written with × or · still agree (positive control for S8-O1b, O1c)', () => {
    assert.equal(merges('3 \\times 4', '3 \\cdot 4'), true);
    assert.equal(merges('6.02 \\times 10^{23}', '6.02 \\cdot 10^{23}'), true);
    assert.equal(merges('2 × 10^{3}', '2 \\cdot 10^{3}'), true);
  });
  test('drift: a chain of individually small slips never merges readings that differ in two places', () => {
    assert.equal(textAgree('photosynthesis requires chlorophyll molecules', 'photosynthesls requires chlorophyl molecules'), false);
    const m = mergeCandidates([cand('a', 'photosynthesis requires light', 0.9, 'text'), cand('b', 'photosynthesls requires light', 0.85, 'text'), cand('c', 'photosynthesls requlres light', 0.85, 'text')]);
    assert.equal(m.alternatives.length, 2, 'no in-word slip merges (P1f, S8-O2b): every reading stays separate');
  });
});
