// Agent 8 (R8.7): recognition disagreements that change mathematical meaning. FULLY SYNTHETIC: each pair is a
// described handwriting situation and two readings an engine could return for it. No real notebook content.
//
// Labels:
//   human   – what a careful reader says about the two readings;
//   verdict – what benchmarks/agent8/lib/mathMeaning.ts returns (tested exactly).
// They may differ only in the safe direction: the verdict may be MORE cautious than the human label
// (identical < notation-only < meaning-changed = undetermined), never less.
import type { AmbiguityKind, MeaningCategory, MeaningVerdict } from '../../../benchmarks/agent8/lib/mathMeaning.ts';

export type MeaningTopic = 'exponent' | 'fraction' | 'root' | 'sign' | 'scientific-notation' | 'unit' | 'notation';
export interface MeaningPair {
  readonly id: string;
  readonly topic: MeaningTopic;
  readonly written: string;
  readonly a: string;
  readonly b: string;
  readonly human: MeaningVerdict;
  readonly verdict: MeaningVerdict;
  /** The category the writer is asked about (the first in CATEGORY_PRIORITY). */
  readonly primary?: MeaningCategory;
  readonly note?: string;
}
export interface AmbiguityCase { readonly id: string; readonly written: string; readonly reading: string; readonly kinds: readonly AmbiguityKind[] }

export const MEANING_NOTICE = 'SYNTHETIC maths-meaning disagreements (Agent 8, R8.7). Described handwriting and invented readings, not real notebook content.';

const MC = 'meaning-changed' as const, NO = 'notation-only' as const, ID = 'identical' as const, UN = 'undetermined' as const;
const p = (id: string, topic: MeaningTopic, written: string, a: string, b: string, human: MeaningVerdict, verdict: MeaningVerdict, primary?: MeaningCategory, note?: string): MeaningPair =>
  ({ id, topic, written, a, b, human, verdict, ...(primary === undefined ? {} : { primary }), ...(note === undefined ? {} : { note }) });

export const MEANING_PAIRS: readonly MeaningPair[] = [
  p('mp-01', 'exponent', 'A small raised 2 whose loop could close into a 3', 'x^{2}', 'x^{3}', MC, MC, 'exponent'),
  p('mp-02', 'exponent', 'An exponent written barely above the line', 'x^{2}', 'x2', MC, MC, 'exponent'),
  p('mp-03', 'exponent', 'A small 2 level with the bottom of the x', 'x^{2}', 'x_{2}', MC, MC, 'exponent'),
  p('mp-04', 'exponent', 'The +1 drifts down out of the exponent', '2^{n+1}', '2^{n}+1', MC, MC, 'exponent'),
  p('mp-05', 'exponent', 'A short minus inside the exponent', 'e^{-x}', 'e^{x}', MC, MC, 'exponent'),
  p('mp-06', 'exponent', 'A raised -1 read on the line', 'x^{-1}', 'x-1', MC, MC, 'exponent'),
  p('mp-07', 'exponent', 'Faint brackets before a power', '(x+1)^{2}', 'x+1^{2}', MC, MC, 'exponent'),
  p('mp-08', 'exponent', 'The y is written at the height of the exponent', 'x^{2}y', 'x^{2y}', MC, MC, 'exponent'),
  p('mp-09', 'exponent', 'A raised x returned as a Unicode modifier letter', '2ˣ', '2x', MC, MC, 'exponent', 'NFKC turns 2ˣ into 2x'),
  p('mp-10', 'exponent', 'A subscript n returned as a Unicode subscript letter', 'aₙ', 'an', MC, MC, 'subscript', 'NFKC turns aₙ into an'),
  p('mp-11', 'exponent', 'A squared x returned with a Unicode superscript', 'x²', 'x^{2}', ID, ID),
  p('mp-12', 'exponent', 'e to the x returned with a Unicode modifier letter', 'eˣ', 'e^{x}', ID, ID),
  p('mp-13', 'fraction', 'The x is written close to the end of the bar', '\\frac{1}{2}x', '\\frac{1}{2x}', MC, MC, 'fraction'),
  p('mp-14', 'fraction', 'The bar covers only the b', '\\frac{a+b}{c}', 'a+\\frac{b}{c}', MC, MC, 'fraction'),
  p('mp-15', 'fraction', 'Two bars of nearly equal length', '\\frac{1}{\\frac{2}{3}}', '\\frac{\\frac{1}{2}}{3}', MC, MC, 'fraction'),
  p('mp-16', 'fraction', 'A 3 with an open top under the bar', '\\frac{6}{3}', '\\frac{6}{8}', MC, MC, 'fraction'),
  p('mp-17', 'fraction', 'A half written with a stacked bar or a slash', '\\frac{1}{2}', '1/2', NO, NO, 'fraction'),
  p('mp-18', 'fraction', 'A half returned as the Unicode character', '½', '\\frac{1}{2}', ID, ID),
  p('mp-19', 'fraction', 'The same fraction in two LaTeX spellings', '\\frac{1}{2}', '\\dfrac{1}{2}', ID, ID),
  p('mp-20', 'fraction', 'A mixed number one and a half', '1\\frac{1}{2}', '\\frac{3}{2}', NO, MC, 'fraction', 'a mixed number is a product to the numeric probe: the safe direction'),
  p('mp-21', 'root', 'The radical bar ends above the x', '\\sqrt{x+1}', '\\sqrt{x}+1', MC, MC, 'root'),
  p('mp-22', 'root', 'A small 3 in the notch of the radical', '\\sqrt[3]{8}', '3\\sqrt{8}', MC, MC, 'root'),
  p('mp-23', 'root', 'The x is just past the end of the radical bar', '\\sqrt{2}x', '\\sqrt{2x}', MC, MC, 'root'),
  p('mp-24', 'root', 'A short radical bar over a sum', '\\sqrt{x^{2}+9}', '\\sqrt{x^{2}}+9', MC, MC, 'root'),
  p('mp-25', 'root', 'A root returned with the Unicode radical sign', '\\sqrt{x}', '√x', ID, ID),
  p('mp-26', 'sign', 'A minus with a short vertical slip', 'x-3=0', 'x+3=0', MC, MC, 'sign'),
  p('mp-27', 'sign', 'A leading minus close to the margin', '-2x', '2x', MC, MC, 'sign'),
  p('mp-28', 'sign', 'A plus-minus whose lower bar is faint', '\\pm 3', '+3', MC, UN, 'sign', 'the numeric probe cannot evaluate a plus-minus'),
  p('mp-29', 'sign', 'A minus returned as the Unicode minus sign', 'x−3', 'x-3', ID, ID),
  p('mp-30', 'sign', 'A long minus with a stray stroke under it', 'a-b', 'a=b', MC, MC, 'relation'),
  p('mp-31', 'sign', 'A minus merged with the opening bracket', '3-(-2)', '3-(2)', MC, MC, 'sign'),
  p('mp-32', 'scientific-notation', 'A short minus in the power of ten', '3.0\\times10^{8}', '3.0\\times10^{-8}', MC, MC, 'scientific-notation'),
  p('mp-33', 'scientific-notation', 'The 3 of the exponent drops to the line', '6.02\\times10^{23}', '6.02\\times10^{2}3', MC, MC, 'scientific-notation'),
  p('mp-34', 'scientific-notation', 'The exponent written on the line', '3.0\\times10^{8}', '3.0\\times108', MC, MC, 'scientific-notation'),
  p('mp-35', 'scientific-notation', 'A faint decimal point in the mantissa', '2.5\\times10^{3}', '25\\times10^{3}', MC, MC, 'scientific-notation'),
  p('mp-36', 'scientific-notation', 'A 9 with an open loop in the exponent', '1.6\\times10^{-19}', '1.6\\times10^{-18}', MC, MC, 'scientific-notation'),
  p('mp-37', 'scientific-notation', 'A times cross or a raised dot', '3.0\\times10^{8}', '3.0\\cdot10^{8}', NO, NO, 'operator'),
  p('mp-38', 'scientific-notation', 'A times cross read as the letter x', '3.0\\times10^{8}', '3.0x10^{8}', NO, MC, 'operator', 'the letter x is a variable to the probe: the safe direction'),
  p('mp-39', 'scientific-notation', 'Calculator E notation', '3.0\\times10^{8}', '3.0E8', NO, MC, 'exponent', 'E is a variable to the probe: the safe direction'),
  p('mp-40', 'unit', 'A faint k before the m', '5\\text{ km}', '5\\text{ m}', MC, MC, 'unit'),
  p('mp-41', 'unit', 'A micro sign that looks like an m', '5\\text{ mg}', '5\\text{ μg}', MC, MC, 'unit'),
  p('mp-42', 'unit', 'A small gap between the m and the s', '9.8\\text{ m s}^{-2}', '9.8\\text{ ms}^{-2}', MC, MC, 'unit', 'metres per second squared or per millisecond squared'),
  p('mp-43', 'unit', 'Metre and second as separate text', '9.8\\mathrm{m}\\mathrm{s}^{-1}', '9.8\\mathrm{ms}^{-1}', MC, MC, 'unit'),
  p('mp-44', 'unit', 'A 2 in the unit power that could be a 1', '9.8\\,\\mathrm{m\\,s^{-2}}', '9.8\\,\\mathrm{m\\,s^{-1}}', MC, MC, 'unit'),
  p('mp-45', 'unit', 'A capital N of the same height as the m', '5\\text{ nm}', '5\\text{ Nm}', MC, MC, 'unit'),
  p('mp-46', 'unit', 'A capital M of the same height as the W', '2\\text{ MW}', '2\\text{ mW}', MC, MC, 'unit', 'a factor of 10^9'),
  p('mp-47', 'unit', 'A K whose arms are short', '300\\text{ K}', '300\\text{ k}', MC, MC, 'unit'),
  p('mp-48', 'unit', 'A stray m before the L', '1.5\\text{ mol/L}', '1.5\\text{ mol/mL}', MC, MC, 'unit'),
  p('mp-49', 'unit', 'A power of 2 that could be a 3', '4\\text{ cm}^{2}', '4\\text{ cm}^{3}', MC, MC, 'unit'),
  p('mp-50', 'unit', 'A small raised circle after a number', '30^{\\circ}', '30^{0}', MC, MC, 'unit', 'a degree sign read as a power of zero'),
  p('mp-51', 'unit', 'A degree sign in two notations', '30°', '30^{\\circ}', ID, ID),
  p('mp-52', 'unit', 'A speed written with a slash or a negative power', '5\\text{ m/s}', '5\\text{ m s}^{-1}', NO, NO),
  p('mp-53', 'unit', 'A faint percent sign', '50\\%', '50', MC, MC, 'unit'),
  p('mp-54', 'notation', 'Sized brackets', '\\left(x+1\\right)', '(x+1)', ID, ID),
  p('mp-55', 'notation', 'A times cross or a raised dot between numbers', '3\\times4', '3\\cdot4', NO, NO, 'operator'),
  p('mp-56', 'notation', 'Two LaTeX spellings of less than or equal', 'x \\le 3', 'x\\leq3', ID, ID),
  p('mp-57', 'notation', 'Full-width digits', '１２', '12', ID, ID),
  p('mp-58', 'notation', 'Expanded or factored form', 'x^{2}+2x+1', '(x+1)^{2}', NO, NO, 'exponent', 'equal values, different answers to "factor": never interchangeable'),
];

/**
 * Text lines (not LaTeX) whose only difference is the case of a unit symbol after a number: 2 MW and 2 mW differ by a
 * factor of 10^9, 5 nm and 5 Nm are different quantities. Every pair changes the meaning by construction.
 */
export const UNIT_CASE_TEXT: readonly { readonly id: string; readonly a: string; readonly b: string }[] = [
  { id: 'ut-01', a: 'Power: 2 MW!', b: 'Power: 2 mW!' },
  { id: 'ut-02', a: 'It is 2 MW: too high', b: 'It is 2 mW: too high' },
  { id: 'ut-03', a: 'Is it 2 MW?', b: 'Is it 2 mW?' },
  { id: 'ut-04', a: 'Write "5 nm"', b: 'Write "5 Nm"' },
  { id: 'ut-05', a: 'P = 2 MW', b: 'P = 2 mW' },
  { id: 'ut-06', a: 'The mass is 5 Mg.', b: 'The mass is 5 mg.' },
  { id: 'ut-07', a: 'T = 300 K', b: 'T = 300 k' },
];

export const AMBIGUITY_CASES: readonly AmbiguityCase[] = [
  { id: 'ia-01', written: 'An acceleration unit with no gap between m and s', reading: '9.8\\text{ ms}^{-2}', kinds: ['unit-ms'] },
  { id: 'ia-02', written: 'A speed unit with no gap between m and s', reading: '9.8 ms^{-1}', kinds: ['unit-ms'] },
  { id: 'ia-03', written: 'A small raised zero after an angle', reading: '30^{0}', kinds: ['degree-or-exponent'] },
  { id: 'ia-04', written: 'An ordinal indicator used as a degree sign', reading: '30º', kinds: ['degree-or-exponent'] },
  { id: 'ia-05', written: 'A mixed number', reading: '1\\frac{1}{2}', kinds: ['mixed-number'] },
  { id: 'ia-06', written: 'A mixed number returned with the Unicode half', reading: '1½', kinds: ['mixed-number'] },
  { id: 'ia-07', written: 'An inline fraction followed by a variable', reading: '1/2x', kinds: ['slash-scope'] },
  { id: 'ia-08', written: 'An inline fraction followed by a bracket', reading: '3/4(x+1)', kinds: ['slash-scope'] },
  { id: 'ia-09', written: 'A negative power without braces', reading: 'x^-1', kinds: ['script-scope'] },
  { id: 'ia-10', written: 'A two-digit power of ten without braces', reading: '6.02\\times10^23', kinds: ['script-scope'] },
  { id: 'ia-11', written: 'Control: a plain square', reading: 'x^{2}+1', kinds: [] },
  { id: 'ia-12', written: 'Control: metres per second squared with a gap', reading: '9.8\\text{ m s}^{-2}', kinds: [] },
  { id: 'ia-13', written: 'Control: milliseconds', reading: '5\\text{ ms}', kinds: [] },
  { id: 'ia-14', written: 'Control: a degree sign', reading: '30^{\\circ}', kinds: [] },
  { id: 'ia-15', written: 'Control: a power of zero on a variable', reading: 'x^{0}', kinds: [] },
  { id: 'ia-16', written: 'Control: a speed with a slash', reading: '5 m/s', kinds: [] },
  { id: 'ia-17', written: 'Control: a stacked fraction', reading: '\\frac{1}{2x}', kinds: [] },
  { id: 'ia-18', written: 'Control: a braced negative power', reading: 'x^{-1}', kinds: [] },
];
