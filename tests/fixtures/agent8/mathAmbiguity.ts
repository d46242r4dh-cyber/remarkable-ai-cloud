// Agent 8 (R8.2 Part G, with Agent 3): maths ambiguity catalogue. FULLY SYNTHETIC.
// Each entry: what was intended, and readings a recognizer could plausibly produce from the same marks.
// expected = class of each reading relative to the intended expression (benchmarks/agent8/lib/ambiguity.ts).
// Never auto-correct: the pipeline keeps the original reading and all alternatives; the class only decides
// accept / accept-keep-alternatives / clarify / mark-incomplete. An equals sign never activates the AI.
import type { AmbiguityClass } from '../../../benchmarks/agent8/lib/ambiguity.ts';

export interface AmbiguityEntry {
  readonly id: string;
  readonly topic:
    | 'x-times' | '1-l' | '0-O' | '2-z' | '5-S' | 'decimal' | 'negative' | 'fraction-bar' | 'exponent' | 'subscript'
    | 'root' | 'greek' | 'inequality' | 'trailing-equals' | 'assignment' | 'scientific-notation' | 'unit-prefix' | 'unsupported';
  readonly written: string;
  readonly intended: string;
  readonly readings: readonly { readonly latex: string; readonly expected: AmbiguityClass; readonly note?: string }[];
}

export const AMBIGUITY_NOTICE = 'SYNTHETIC maths-ambiguity catalogue (Agent 8, R8.2 Part G). Described handwriting, not real notebook content.';

export const AMBIGUITY_ENTRIES: readonly AmbiguityEntry[] = [
  { id: 'amb2-01', topic: 'x-times', written: 'Multiplication cross that could be a letter x', intended: '3 \\times 4', readings: [
    { latex: '3 \\times 4', expected: 'exact' }, { latex: '3x4', expected: 'result-changing' }, { latex: '3 \\cdot 4', expected: 'equivalent', note: 'Equivalent but not what was written: keep both.' }] },
  { id: 'amb2-02', topic: 'x-times', written: 'Variable x written with a crossed stroke', intended: '2x', readings: [
    { latex: '2x', expected: 'exact' }, { latex: '2 \\times x', expected: 'equivalent' }] },
  { id: 'amb2-03', topic: '1-l', written: 'A length l that looks like the digit 1', intended: 'l = 2', readings: [
    { latex: 'l = 2', expected: 'exact' }, { latex: '1 = 2', expected: 'result-changing' }] },
  { id: 'amb2-04', topic: '0-O', written: 'Oxygen O_2 where the O is small and round', intended: 'O_2', readings: [
    { latex: 'O_2', expected: 'exact' }, { latex: '0_2', expected: 'result-changing', note: 'Not evaluable: treated as a change.' }] },
  { id: 'amb2-05', topic: '0-O', written: 'Angle theta with a faint bar', intended: '\\theta', readings: [
    { latex: '\\theta', expected: 'exact' }, { latex: '0', expected: 'result-changing' }] },
  { id: 'amb2-06', topic: '2-z', written: 'A 2 with a flat base that looks like z', intended: '2^2', readings: [
    { latex: '2^2', expected: 'exact' }, { latex: 'z^2', expected: 'result-changing' }] },
  { id: 'amb2-07', topic: '5-S', written: 'Capital S for displacement that looks like 5', intended: 'S = 5t', readings: [
    { latex: 'S = 5t', expected: 'exact' }, { latex: '5 = 5t', expected: 'result-changing' }] },
  { id: 'amb2-08', topic: 'decimal', written: 'Decimal point written as a comma', intended: '0.5', readings: [
    { latex: '0.5', expected: 'exact' }, { latex: '0,5', expected: 'result-changing', note: 'A comma may be a list separator: never normalized silently.' }, { latex: '.5', expected: 'equivalent' }] },
  { id: 'amb2-09', topic: 'decimal', written: 'Faint decimal point', intended: '1.5', readings: [
    { latex: '1.5', expected: 'exact' }, { latex: '15', expected: 'result-changing' }] },
  { id: 'amb2-10', topic: 'negative', written: 'Minus sign close to a power', intended: '-3^2', readings: [
    { latex: '-3^2', expected: 'exact' }, { latex: '(-3)^2', expected: 'result-changing' }] },
  { id: 'amb2-11', topic: 'negative', written: 'Minus sign with uneven spacing', intended: 'x - 4', readings: [
    { latex: 'x -4', expected: 'exact' }] },
  { id: 'amb2-12', topic: 'negative', written: 'Distributed minus', intended: '-(x+1)', readings: [
    { latex: '-(x+1)', expected: 'exact' }, { latex: '-x-1', expected: 'equivalent' }] },
  { id: 'amb2-13', topic: 'fraction-bar', written: 'Short fraction bar with x beside it', intended: '\\frac{1}{2}x', readings: [
    { latex: '\\frac{1}{2}x', expected: 'exact' }, { latex: '\\frac{1}{2x}', expected: 'result-changing' }] },
  { id: 'amb2-14', topic: 'fraction-bar', written: 'Fraction that a reader may simplify', intended: '\\frac{6}{3}', readings: [
    { latex: '\\frac{6}{3}', expected: 'exact' }, { latex: '2', expected: 'equivalent', note: 'Equivalent but not faithful: scored as an error by the benchmark.' }] },
  { id: 'amb2-15', topic: 'exponent', written: 'Small raised 2 close to the baseline', intended: 'x^2', readings: [
    { latex: 'x^2', expected: 'exact' }, { latex: 'x2', expected: 'result-changing' }] },
  { id: 'amb2-16', topic: 'exponent', written: 'Negative exponent with a faint minus', intended: 'x^{-2}', readings: [
    { latex: 'x^{-2}', expected: 'exact' }, { latex: 'x^{2}', expected: 'result-changing' }] },
  { id: 'amb2-17', topic: 'subscript', written: 'Subscripts with and without braces', intended: 'x_1 + x_2', readings: [
    { latex: 'x_{1} + x_{2}', expected: 'exact' }] },
  { id: 'amb2-18', topic: 'subscript', written: 'Subscript n+1 where the +1 drifts to the baseline', intended: 'a_{n+1}', readings: [
    { latex: 'a_{n+1}', expected: 'exact' }, { latex: 'a_n + 1', expected: 'result-changing' }] },
  { id: 'amb2-19', topic: 'root', written: 'Root sign whose roof stops early', intended: '\\sqrt{x+1}', readings: [
    { latex: '\\sqrt{x+1}', expected: 'exact' }, { latex: '\\sqrt{x}+1', expected: 'result-changing' }] },
  { id: 'amb2-20', topic: 'greek', written: 'Alpha that looks like a', intended: '\\alpha + 1', readings: [
    { latex: '\\alpha + 1', expected: 'exact' }, { latex: 'a + 1', expected: 'result-changing' }] },
  { id: 'amb2-21', topic: 'inequality', written: 'Less-or-equal with a faint underline', intended: 'x \\leq 4', readings: [
    { latex: 'x \\leq 4', expected: 'exact' }, { latex: 'x < 4', expected: 'result-changing' }] },
  { id: 'amb2-22', topic: 'trailing-equals', written: 'Expression ending with an equals sign (request to evaluate)', intended: '12 \\div 4 + 2^3 =', readings: [
    { latex: '12 \\div 4 + 2^3 =', expected: 'exact' }, { latex: '12 \\div 4 + 2^3', expected: 'result-changing', note: 'Dropping the trailing equals loses the request; neither reading activates the AI.' }] },
  { id: 'amb2-23', topic: 'assignment', written: 'Variable assignment written with a doubled equals', intended: 'x = 5', readings: [
    { latex: 'x = 5', expected: 'exact' }, { latex: 'x == 5', expected: 'result-changing' }] },
  { id: 'amb2-24', topic: 'scientific-notation', written: 'Exponent sign that could be a stray mark', intended: '3.0 \\times 10^{8}', readings: [
    { latex: '3.0 \\times 10^{8}', expected: 'exact' }, { latex: '3.0 \\times 10^{-8}', expected: 'result-changing' }, { latex: '3 \\times 10^{8}', expected: 'equivalent', note: 'Same value, lost significant figure: keep both.' }] },
  { id: 'amb2-25', topic: 'unit-prefix', written: 'Milligram with a tall m', intended: '5 mg', readings: [
    { latex: '5 mg', expected: 'exact' }, { latex: '5 Mg', expected: 'result-changing', note: 'A factor of 10^9.' }] },
  { id: 'amb2-26', topic: 'unit-prefix', written: 'Micrometre where the mu has a short tail', intended: '2 \\mu m', readings: [
    { latex: '2 \\mu m', expected: 'exact' }, { latex: '2 um', expected: 'result-changing', note: 'Units are compared as written; an ASCII u is flagged, not mapped.' }] },
  { id: 'amb2-27', topic: 'unsupported', written: 'Integral sign with a small circle', intended: '\\int_0^1 x dx', readings: [
    { latex: '\\int_0^1 x dx', expected: 'exact' }, { latex: '\\oint_0^1 x dx', expected: 'unsupported' }] },
];
