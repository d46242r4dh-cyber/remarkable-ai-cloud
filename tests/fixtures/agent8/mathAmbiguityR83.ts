// Agent 8 (R8.3 Part D, with Agent 3): EXTENDED maths ambiguity catalogue. FULLY SYNTHETIC: described handwriting,
// not real notebook content. Extends tests/fixtures/agent8/mathAmbiguity.ts (R8.2, amb2-*), which is unchanged.
//
// Each reading has two labels:
//   semantic – what a careful human reader would say the reading is relative to the intended expression;
//   expected – what Agent 8's classifier (benchmarks/agent8/lib/ambiguity.ts) returns. Tested to match exactly.
// The two may differ ONLY in the safe direction: the classifier may call an equivalent reading result-changing
// (it cannot prove equivalence, e.g. integrals, relations rewritten, piecewise). It must NEVER call a
// result-changing or unsupported reading exact or equivalent. Nothing is ever auto-corrected.
import type { AmbiguityClass } from '../../../benchmarks/agent8/lib/ambiguity.ts';

export type R83Topic =
  | 'nested-fraction' | 'higher-root' | 'exponent' | 'subscript' | 'log' | 'trig' | 'integral' | 'derivative' | 'limit'
  | 'matrix' | 'vector' | 'inequality' | 'piecewise' | 'scientific-notation' | 'handwritten-variable'
  | 'multi-line' | 'decimal-separator' | 'ambiguous-symbol';

export const R83_TOPICS: readonly R83Topic[] = [
  'nested-fraction', 'higher-root', 'exponent', 'subscript', 'log', 'trig', 'integral', 'derivative', 'limit', 'matrix', 'vector',
  'inequality', 'piecewise', 'scientific-notation', 'handwritten-variable', 'multi-line', 'decimal-separator', 'ambiguous-symbol',
];

export interface R83Reading { readonly latex: string; readonly semantic: AmbiguityClass; readonly expected: AmbiguityClass; readonly note?: string }
export interface R83Entry { readonly id: string; readonly topic: R83Topic; readonly written: string; readonly intended: string; readonly readings: readonly R83Reading[]; readonly ownerDecision?: string }

export const R83_NOTICE = 'SYNTHETIC extended maths-ambiguity catalogue (Agent 8, R8.3 Part D). Described handwriting, not real notebook content.';

const RC = 'result-changing' as const, EQ = 'equivalent' as const, EX = 'exact' as const, UN = 'unsupported' as const;

export const R83_ENTRIES: readonly R83Entry[] = [
  { id: 'amb3-01', topic: 'nested-fraction', written: 'One over two-thirds; the main bar is barely longer than the inner one', intended: '\\frac{1}{\\frac{2}{3}}', readings: [
    { latex: '\\frac{\\frac{1}{2}}{3}', semantic: RC, expected: RC, note: 'main bar misidentified: 1/6 instead of 3/2' },
    { latex: '\\frac{3}{2}', semantic: EQ, expected: EQ, note: 'simplified: equal value, different text; keep both' }] },
  { id: 'amb3-02', topic: 'nested-fraction', written: 'A long bar over a+b and c+d where the bar is short at both ends', intended: '\\frac{a+b}{c+d}', readings: [
    { latex: 'a+\\frac{b}{c}+d', semantic: RC, expected: RC, note: 'bar covers only the inner terms' },
    { latex: '\\frac{a+b}{c}+d', semantic: RC, expected: RC },
    { latex: '(a+b)/(c+d)', semantic: EQ, expected: EQ }] },
  { id: 'amb3-03', topic: 'higher-root', written: 'Cube root with a small 3 tucked into the radical', intended: '\\sqrt[3]{8}', readings: [
    { latex: '3\\sqrt{8}', semantic: RC, expected: RC, note: 'index read as a coefficient' },
    { latex: '\\sqrt{8}', semantic: RC, expected: RC, note: 'index lost' },
    { latex: '2', semantic: EQ, expected: EQ }] },
  { id: 'amb3-04', topic: 'higher-root', written: 'nth root of x', intended: '\\sqrt[n]{x}', readings: [
    { latex: '\\sqrt{x}', semantic: RC, expected: RC },
    { latex: 'n\\sqrt{x}', semantic: RC, expected: RC },
    { latex: 'x^{\\frac{1}{n}}', semantic: EQ, expected: EQ }] },
  { id: 'amb3-05', topic: 'exponent', written: 'Exponent n+1 written partly on the baseline', intended: '2^{n+1}', readings: [
    { latex: '2^n+1', semantic: RC, expected: RC },
    { latex: '2^{n}\\cdot 2', semantic: EQ, expected: EQ }] },
  { id: 'amb3-06', topic: 'exponent', written: 'Raised x that drifts down to the baseline', intended: '2^x', readings: [
    { latex: '2x', semantic: RC, expected: RC }] },
  { id: 'amb3-07', topic: 'subscript', written: 'x sub 1, squared, with the 2 slightly low', intended: 'x_1^2', readings: [
    { latex: 'x_{12}', semantic: RC, expected: RC, note: 'superscript read as part of the subscript' },
    { latex: 'x_1 2', semantic: RC, expected: RC }] },
  { id: 'amb3-08', topic: 'log', written: 'Log base 2 of 8 with a small, low 2', intended: '\\log_2 8', readings: [
    { latex: '\\log 28', semantic: RC, expected: RC, note: 'base read as a digit of the argument' },
    { latex: '\\log_{2} 8', semantic: EX, expected: EX, note: 'single-token braces are presentational' },
    { latex: '3', semantic: EQ, expected: RC, note: 'CONSERVATIVE: log bases are not evaluated, so equality cannot be shown' }] },
  { id: 'amb3-09', topic: 'log', written: 'ln of x squared, bracket faint', intended: '\\ln(x^2)', readings: [
    { latex: '(\\ln x)^2', semantic: RC, expected: RC },
    { latex: '2\\ln x', semantic: EQ, expected: EQ, note: 'equal only for x > 0; probes are positive. Domain caveat recorded for Agent 3' }] },
  { id: 'amb3-10', topic: 'trig', written: 'sin squared x with the 2 close to the x', intended: '\\sin^2 x', readings: [
    { latex: '\\sin x^2', semantic: RC, expected: RC },
    { latex: '(\\sin x)^2', semantic: EQ, expected: EQ }] },
  { id: 'amb3-11', topic: 'trig', written: 'Inverse sine written sin^-1 x', intended: '\\sin^{-1} x', readings: [
    { latex: '\\frac{1}{\\sin x}', semantic: RC, expected: RC, note: 'arcsin is not cosecant. The evaluator must refuse ^{-1} on a function name, or it would call these equal' },
    { latex: '\\sin^{-1} x', semantic: EX, expected: EX }] },
  { id: 'amb3-12', topic: 'integral', written: 'Definite integral 0 to 1 of x dx, upper limit small', intended: '\\int_0^1 x dx', readings: [
    { latex: '\\int_0^7 x dx', semantic: RC, expected: RC, note: '1 read as 7' },
    { latex: '\\int_0^{1} x dx', semantic: EX, expected: EX },
    { latex: '\\int_0^1 x', semantic: RC, expected: RC, note: 'dx lost: incomplete expression' }] },
  { id: 'amb3-13', topic: 'derivative', written: 'dy/dx as a stacked fraction', intended: '\\frac{dy}{dx}', readings: [
    { latex: '\\frac{y}{x}', semantic: RC, expected: RC, note: 'a derivative is not a quotient. The evaluator must refuse d/d notation, or it would cancel d' },
    { latex: '\\frac{d y}{d x}', semantic: EX, expected: EX }] },
  { id: 'amb3-14', topic: 'derivative', written: 'f prime of x with a faint prime', intended: "f'(x)", readings: [
    { latex: 'f(x)', semantic: RC, expected: RC, note: 'prime lost' }] },
  { id: 'amb3-15', topic: 'limit', written: 'Limit as x tends to 0 of sin x over x; the 0 is small', intended: '\\lim_{x \\to 0} \\frac{\\sin x}{x}', readings: [
    { latex: '\\lim_{x \\to 6} \\frac{\\sin x}{x}', semantic: RC, expected: RC },
    { latex: '\\frac{\\sin x}{x}', semantic: RC, expected: RC, note: 'limit operator lost' }] },
  { id: 'amb3-16', topic: 'matrix', written: 'Two-by-two matrix in round brackets, entries close together', intended: '\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}', readings: [
    { latex: '\\begin{pmatrix} 1 & 3 \\\\ 2 & 4 \\end{pmatrix}', semantic: RC, expected: UN, note: 'transposed. Matrices are outside the supported subset: mark incomplete' },
    { latex: '(1 2 3 4)', semantic: RC, expected: RC, note: 'structure lost' }] },
  { id: 'amb3-17', topic: 'vector', written: 'F = ma with arrows over F and a', intended: '\\vec{F} = m\\vec{a}', readings: [
    { latex: 'F = ma', semantic: RC, expected: RC, note: 'vector marks lost: direction information gone' },
    { latex: '\\vec{F} = m \\vec{a}', semantic: EX, expected: EX }] },
  { id: 'amb3-18', topic: 'inequality', written: 'x less than or equal to 3; the lower bar is faint', intended: 'x \\leq 3', readings: [
    { latex: 'x < 3', semantic: RC, expected: RC },
    { latex: 'x \\geq 3', semantic: RC, expected: RC },
    { latex: '3 \\geq x', semantic: EQ, expected: RC, note: 'CONSERVATIVE: relations are compared in written order' }] },
  { id: 'amb3-19', topic: 'piecewise', written: 'f(x) with a brace: x if x >= 0, -x if x < 0', intended: 'f(x) = \\begin{cases} x & x \\geq 0 \\\\ -x & x < 0 \\end{cases}', readings: [
    { latex: 'f(x) = \\begin{cases} x & x \\geq 0 \\\\ x & x < 0 \\end{cases}', semantic: RC, expected: UN, note: 'minus lost in the second case; piecewise is unsupported: mark incomplete' },
    { latex: 'f(x) = |x|', semantic: EQ, expected: RC, note: 'CONSERVATIVE: intended form not evaluable' }] },
  { id: 'amb3-20', topic: 'scientific-notation', written: '3 times 10 to the minus 3, minus sign tiny', intended: '3 \\times 10^{-3}', readings: [
    { latex: '3 \\times 10^{3}', semantic: RC, expected: RC },
    { latex: '3 \\times 10 - 3', semantic: RC, expected: RC, note: 'exponent dropped to the baseline' },
    { latex: '0.003', semantic: EQ, expected: EQ }] },
  { id: 'amb3-21', topic: 'scientific-notation', written: "Avogadro's number with a cramped exponent", intended: '6.02 \\times 10^{23}', readings: [
    { latex: '6.02 \\times 10^{2} 3', semantic: RC, expected: RC },
    { latex: '602 \\times 10^{21}', semantic: EQ, expected: EQ }] },
  { id: 'amb3-22', topic: 'handwritten-variable', written: 'u with a pointed base, like v', intended: 'u = 2', readings: [
    { latex: 'v = 2', semantic: RC, expected: RC, note: 'different variable: changes which quantity is assigned' }] },
  { id: 'amb3-23', topic: 'handwritten-variable', written: 'b with a closed bowl, like 6', intended: '2b', readings: [
    { latex: '26', semantic: RC, expected: RC }] },
  { id: 'amb3-24', topic: 'handwritten-variable', written: 'g written with a straight tail, like 9', intended: 'mg', readings: [
    { latex: 'm9', semantic: RC, expected: RC }] },
  { id: 'amb3-25', topic: 'handwritten-variable', written: 't with a short cross, like +', intended: '4t', readings: [
    { latex: '4+', semantic: RC, expected: RC, note: 'incomplete expression' }] },
  { id: 'amb3-26', topic: 'multi-line', written: 'Two-line expansion; the second line starts under the first', intended: '2(x+3) = 2x+6', readings: [
    { latex: '2(x+3) = 2x+3', semantic: RC, expected: RC, note: 'a term from the line above was copied' },
    { latex: '2(x+3) = 2x+6 = 8', semantic: RC, expected: RC, note: 'a line from a neighbouring calculation was joined' }] },
  { id: 'amb3-27', topic: 'decimal-separator', written: 'One and a half written with a comma', intended: '1.5', readings: [
    { latex: '1,5', semantic: RC, expected: RC, note: 'decimal comma or a list of 1 and 5: OWNER DECISION D-2' },
    { latex: '15', semantic: RC, expected: RC, note: 'separator lost' }],
    ownerDecision: 'D-2 (decimal comma): see docs/agent8/OWNER-DECISION-PROPOSALS.md' },
  { id: 'amb3-28', topic: 'decimal-separator', written: 'A coordinate pair (1, 5) with a small gap', intended: '(1, 5)', readings: [
    { latex: '(1.5)', semantic: RC, expected: RC, note: 'pair read as one decimal' }] },
  { id: 'amb3-29', topic: 'decimal-separator', written: 'One thousand with a thousands comma', intended: '1,000', readings: [
    { latex: '1.000', semantic: RC, expected: RC, note: 'a European reader sees 1.000 as one thousand; a decimal reader as one' },
    { latex: '1000', semantic: EQ, expected: RC, note: 'CONSERVATIVE: the comma is not evaluated' }],
    ownerDecision: 'D-2 (decimal comma)' },
  { id: 'amb3-30', topic: 'ambiguous-symbol', written: 'Division sign with faint dots', intended: 'a \\div b', readings: [
    { latex: 'a - b', semantic: RC, expected: RC },
    { latex: '\\frac{a}{b}', semantic: EQ, expected: EQ }] },
  { id: 'amb3-31', topic: 'ambiguous-symbol', written: 'Plus-minus with a short lower bar', intended: 'x = 2 \\pm 1', readings: [
    { latex: 'x = 2 + 1', semantic: RC, expected: RC, note: 'one of two roots lost' }] },
  { id: 'amb3-32', topic: 'ambiguous-symbol', written: 'Centred multiplication dot that sits low', intended: 'x \\cdot y', readings: [
    { latex: 'x.y', semantic: RC, expected: RC, note: 'a low dot reads as a decimal point' },
    { latex: 'xy', semantic: EQ, expected: EQ }] },
];
