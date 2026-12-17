// Agent 8: unit tests for the dependency-free evaluation utilities.
// Run: node --test benchmarks/agent8/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alignOps, cer, editDistance, normalizeText, wer } from '../lib/text.ts';
import { layout, skeleton, tokenizeFaithful, tokenizeLenient, unknownCommands } from '../lib/latex.ts';
import { mathEquivalence } from '../lib/equivalence.ts';
import { extractQuantities, extractVariables, multisetMatch, scoreQuantities } from '../lib/science.ts';
import { calibration } from '../lib/calibration.ts';
import { scoreCommands, type CommandOutcome } from '../lib/commands.ts';

test('edit distance and alignment', () => {
  assert.equal(editDistance([...'kitten'], [...'sitting']), 3);
  assert.equal(editDistance([], [...'abc']), 3);
  assert.deepEqual(alignOps(['a', 'b', 'c'], ['a', 'x', 'c']), [{ op: 'sub', ref: 'b', hyp: 'x' }]);
});

test('CER and WER: known values, not clamped, empty reference handled', () => {
  assert.equal(cer('abcd', 'abcd'), 0);
  assert.equal(cer('abcd', 'abed'), 0.25);
  assert.equal(cer('ab', 'abcdef'), 2);          // insertions can exceed 1
  assert.equal(cer('', ''), 0);
  assert.equal(cer('', 'x'), 1);
  assert.equal(wer('the cell wall', 'the cell wal'), 1 / 3);
  assert.equal(wer('a b c d', 'a c d'), 0.25);
});

test('text normalization levels keep case at standard, drop it at lenient', () => {
  assert.equal(normalizeText('  Hello   World ', 'standard'), 'Hello World');
  assert.equal(normalizeText('Hello, World!', 'lenient'), 'hello world');
  assert.notEqual(normalizeText('ANSWER', 'strict'), normalizeText('Answer', 'strict'));
});

test('LaTeX faithful tokens: typography removed, notation kept', () => {
  assert.deepEqual(tokenizeFaithful('x^{2}'), tokenizeFaithful('x^2'));
  assert.deepEqual(tokenizeFaithful('\\dfrac{1}{2}'), tokenizeFaithful('\\frac{1}{2}'));
  assert.deepEqual(tokenizeFaithful('\\left(x\\right)'), tokenizeFaithful('(x)'));
  assert.deepEqual(tokenizeFaithful('9.8\\,\\mathrm{m/s}'), ['9', '.', '8', 'm', '/', 's']);
  assert.deepEqual(tokenizeFaithful('a ≤ b'), tokenizeFaithful('a \\le b'));
  // × and · are different marks on paper: faithful keeps them apart, lenient merges them.
  assert.notDeepEqual(tokenizeFaithful('2\\times3'), tokenizeFaithful('2\\cdot3'));
  assert.deepEqual(tokenizeLenient('2\\times3'), tokenizeLenient('2\\cdot3'));
  assert.deepEqual(unknownCommands('\\oint_C B'), ['\\oint']);
});

test('layout skeleton separates structure from labels', () => {
  const s = (x: string) => skeleton(layout(x)!);
  assert.equal(s('\\frac{3}{4}'), s('\\frac{1}{2}'));       // labels differ, structure same
  assert.notEqual(s('\\frac{3}{4}'), s('3 - 4'));            // fraction bar vs minus
  assert.notEqual(s('x^2'), s('x2'));                        // exponent vs digit
  assert.notEqual(s('x^2'), s('x_2'));                       // superscript vs subscript
  assert.notEqual(s('\\sqrt{x} + 1'), s('\\sqrt{x + 1}'));   // root extent
  assert.equal(layout('\\frac{1}{'), null);                  // unparseable is reported, not guessed
});

test('equivalence probe distinguishes equivalence from faithful transcription', () => {
  assert.equal(mathEquivalence('2x + 3', '3 + 2x'), 'equivalent');
  assert.equal(mathEquivalence('x^2', 'x2'), 'not-equivalent');
  assert.equal(mathEquivalence('\\sin^2\\theta + \\cos^2\\theta', '1'), 'equivalent');
  assert.equal(mathEquivalence('F = ma', 'F = m\\times a'), 'equivalent');
  assert.equal(mathEquivalence('2x = 6', 'x = 3'), 'not-equivalent');   // side-wise, not solution sets
  assert.equal(mathEquivalence('x < 3', 'x = 3'), 'not-equivalent');
  assert.equal(mathEquivalence('\\int_0^1 x dx', '\\int_0^1 x dx'), 'not-evaluable');
  assert.equal(mathEquivalence('\\sqrt{x^2}', '|x|'), 'equivalent');
  assert.equal(mathEquivalence('x', 'y'), 'not-equivalent');
});

test('quantities: value, unit and power of ten scored separately', () => {
  assert.deepEqual(extractQuantities('c = 3.0 \\times 10^{8}\\,\\mathrm{m/s}').map((q) => [q.value, q.exponent, q.unit]), [[3, 8, 'm/s']]);
  assert.deepEqual(extractQuantities('25 °C = 298 K').map((q) => q.unit), ['°C', 'K']);
  assert.deepEqual(extractQuantities('v = 20 m s^-1').map((q) => q.unit), ['m·s^-1']);
  assert.equal(extractQuantities('2x + 3 = 7')[0]!.unit, '');   // x is not a unit
  const s = scoreQuantities('e = 1.6 \\times 10^{-19}\\,\\mathrm{C}', 'e = 1.6 \\times 10^{19}\\,\\mathrm{C}');
  assert.deepEqual([s.valueCorrect, s.unitCorrect, s.magnitudeCorrect, s.bothCorrect], [1, 1, 0, 0]);
  const u = scoreQuantities('g = 9.8\\,\\mathrm{m/s^2}', 'g = 9.8\\,\\mathrm{m/s}');
  assert.deepEqual([u.valueCorrect, u.unitCorrect], [1, 0]);
  assert.equal(scoreQuantities('F = 12\\,\\mathrm{N}', null).bothCorrect, 0);
});

test('variables: case-sensitive, subscripts kept, unit text skipped', () => {
  assert.deepEqual(extractVariables('v = v_0 + at'), ['v', 'v_0', 'a', 't']);
  assert.deepEqual(extractVariables('F_{net} = 12\\,\\mathrm{N}'), ['F_net']);
  assert.deepEqual(extractVariables('\\Delta x'), ['Delta', 'x']);
  assert.deepEqual(multisetMatch(['V', 'I', 'R'], ['v', 'I', 'R']), { reference: 3, hypothesis: 3, matched: 2 });
});

test('calibration: perfect separation and overconfidence', () => {
  const good = calibration([{ confidence: 1, correct: true }, { confidence: 0, correct: false }]);
  assert.equal(good.ece, 0);
  assert.equal(good.auroc, 1);
  assert.equal(good.brier, 0);
  const bad = calibration([{ confidence: 0.95, correct: false }, { confidence: 0.95, correct: true }]);
  assert.equal(bad.confidentErrors, 1);
  assert.ok(Math.abs(bad.ece! - 0.45) < 1e-12);
  assert.equal(bad.selective.find((p) => p.threshold === 0.9)!.errorRateAccepted, 0.5);
  assert.equal(calibration([]).ece, null);
});

test('command metrics: precision, recall, false activation, safety counts', () => {
  const o = (expected: CommandOutcome['expected'], detected: CommandOutcome['detected'], category = 'x'): CommandOutcome => ({ id: `${expected}-${detected}`, category, expected, detected, confidence: 0.9 });
  const r = scoreCommands([
    o('ANSWER', 'ANSWER'), o('ANSWER', 'none'), o('none', 'ANSWER'), o('none', 'none'), o('none', 'UNLOCK_AI'),
    o('LOCK_AI', 'UNLOCK_AI'), o('LOCK_AI', 'LOCK_AI'),
  ]);
  assert.equal(r.perKind.ANSWER.precision, 0.5);
  assert.equal(r.perKind.ANSWER.recall, 0.5);
  assert.equal(r.falseAnswer, 1);
  assert.equal(r.falseUnlock, 2);
  assert.equal(r.crossCommandConfusions, 1);
  assert.equal(r.missedLock, 1);
  assert.equal(r.falseActivationRate, 2 / 3);
});
