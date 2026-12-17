// Agent 3: descriptive statistics and basic probability, in exact rational arithmetic.
// Statistics: mean, median, mode, range, quartiles (median-of-halves method, stated),
// IQR, population and sample variance and standard deviation (exact surd when possible).
// Probability: factorials, combinations, permutations, binomial probabilities, and
// complement / independent / mutually exclusive event rules.
import { ScienceDomainError, UnsupportedError } from '../shared/limits.ts';
import type { Budget } from '../shared/limits.ts';
import { baseResult } from '../shared/result.ts';
import type { ScientificResult, Step } from '../shared/result.ts';
import { validateGraph } from '../shared/graphs.ts';
import { Q, add, sub, mul, div, cmp, formatRational, toNumber, ZERO, ONE, pow, isInteger, toDecimalString, terminates } from '../rational.ts';
import type { Rational } from '../rational.ts';
import { simplifySqrt, formatValue } from '../evaluate.ts';
import type { AdvancedCapability, AdvancedInput } from './common.ts';
import { parseExactNumber, approx, concept, answerClaim, writtenTolerance } from './common.ts';
import { findQuantities } from '../../physics/quantities.ts';

type Mutable = ReturnType<typeof baseResult>;
const fq = formatRational;
const MAX_DATA = 200;
const MAX_N = 170;

const dec = (q: Rational) => (isInteger(q) ? fq(q) : terminates(q) ? `${fq(q)} = ${toDecimalString(q)}` : `${fq(q)} ≈ ${approx(toNumber(q))}`);

function sqrtText(q: Rational): { text: string; x: number } {
  const { coef, rad } = simplifySqrt(q);
  return { text: rad === 1n ? fq(coef) : formatValue({ kind: 'surd', coef, rad }), x: Math.sqrt(toNumber(q)) };
}

function median(sorted: readonly Rational[]): Rational {
  const n = sorted.length; const m = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[m]! : div(add(sorted[m - 1]!, sorted[m]!), Q(2n));
}

/** The k-th smallest value (1-based), found by counting rather than sorting (an independent route). */
function kth(data: readonly Rational[], k: number): Rational {
  for (const v of data) {
    let below = 0; let atMost = 0;
    for (const x of data) { const a = x.n * v.d; const b = v.n * x.d; if (a < b) below++; if (a <= b) atMost++; } // denominators are positive
    if (below < k && k <= atMost) return v;
  }
  return data[0]!; // unreachable for 1 ≤ k ≤ n
}
const medianOfRank = (data: readonly Rational[], from: number, len: number) => (len % 2 === 1 ? kth(data, from + (len + 1) / 2) : div(add(kth(data, from + len / 2), kth(data, from + len / 2 + 1)), Q(2n)));

/**
 * S6-F22: an exact check of every statistic answered, by formulas independent of the ones used:
 * the deviations from the mean sum to 0; Σx²/n − x̄² = σ² (and the sample form); the median,
 * quartiles and range from order statistics found by counting instead of sorting.
 */
function exactStatsCheck(data: readonly Rational[], o: { mean: Rational; med: Rational; range: Rational; q1: Rational | null; q3: Rational | null; varP: Rational; varS: Rational }): { ok: boolean; what: string[] } {
  const n = data.length; const nQ = Q(BigInt(n));
  const dev = data.reduce((s, x) => add(s, sub(x, o.mean)), ZERO);
  const sq = data.reduce((s, x) => add(s, mul(x, x)), ZERO);
  const meanOk = cmp(dev, ZERO) === 0;
  const varPOk = cmp(sub(div(sq, nQ), mul(o.mean, o.mean)), o.varP) === 0;
  const varSOk = cmp(div(sub(sq, mul(nQ, mul(o.mean, o.mean))), Q(BigInt(n - 1))), o.varS) === 0;
  const medOk = cmp(medianOfRank(data, 0, n), o.med) === 0;
  const half = Math.floor(n / 2);
  const qOk = o.q1 === null || o.q3 === null || (cmp(medianOfRank(data, 0, half), o.q1) === 0 && cmp(medianOfRank(data, n - half, half), o.q3) === 0);
  const rangeOk = cmp(sub(kth(data, n), kth(data, 1)), o.range) === 0;
  return { ok: meanOk && varPOk && varSOk && medOk && qOk && rangeOk, what: ['Σ(x − x̄) = 0', 'Σx²/n − x̄² = σ²', 'median, quartiles and range from values found by counting'] };
}

function dataOf(text: string): Rational[] {
  const t = text.includes(':') ? text.slice(text.indexOf(':') + 1) : text.replace(/^[^\d-]*/, '');
  const nums = [...t.matchAll(/-?\d+(?:\.\d+)?(?:\/\d+)?/g)].map((m) => m[0]);
  if (nums.length > MAX_DATA) throw new UnsupportedError('unsupported', `Data sets of up to ${MAX_DATA} values are supported.`);
  return nums.map(parseExactNumber);
}

const STATISTIC_ASKED = /\b(mean|average|median|mode|range|quartiles?|iqr|interquartile|variance|standard deviation|sd|spread)\b/;
const AVERAGE_RATE = /\baverage\s+(speed|velocity|acceleration|rate|power|force|current|pace|flow|density|pressure)\b/;

/**
 * P4: an average rate, or measurements in different units, are not one data set: the mean of their
 * numbers means nothing ("A car travels 100 m in 20 s. What is its average speed?" was "mean = 60").
 * The units are read as the physics engine reads them.
 */
function refuseIfNotOneDataSet(line: string, lower: string): void {
  // The numbers of an expression or a function ("the mode of f(x) = x^2 + 1") are not data values.
  if (/\^|\b[a-z]\s*\(\s*[a-z]\s*\)/i.test(line)) throw new UnsupportedError('unsupported', 'The numbers here belong to an expression or a function, not to a list of data values, so no statistic of them was calculated. No answer was invented.');
  const rate = AVERAGE_RATE.exec(lower);
  if (rate !== null) throw new UnsupportedError('unsupported', `An average ${rate[1]} is a total divided by a total (a physics calculation), not the mean of the numbers in the question. No answer was invented.`);
  let units: string[] = [];
  try { units = findQuantities(line).map((q) => q.unit); } catch { units = []; }
  const distinct = [...new Set(units)];
  if (distinct.length >= 2) throw new UnsupportedError('unsupported', `The values are in different units (${distinct.slice(0, 4).join(', ')}), so they are not one data set and the mean of the numbers would mean nothing. Convert them to one unit first. No answer was invented.`);
}

function statisticsTask(input: AdvancedInput, budget: Budget): ScientificResult | null {
  const line = input.text.split('\n')[0]!;
  const data = dataOf(line);
  if (data.length < 2) return null;
  refuseIfNotOneDataSet(line, input.lower);
  // P4: only a statistic that is asked for is answered. The capability also matches counting words
  // ("combination", "choose"); when the counting reader could not read the question, its numbers are
  // not a data set either ("… 3 books be chosen from 7? Use combinations." was "mean = 5; median = 5").
  if (!STATISTIC_ASKED.test(input.lower)) throw new UnsupportedError('unsupported', 'No statistic (mean, median, mode, range, quartiles, variance or standard deviation) is asked for, and the question could not be read as a counting question, for example "7 choose 3" or C(7, 3). No answer was invented.');
  budget.spend(data.length * 4);
  const l = input.lower;
  const n = data.length; const nQ = Q(BigInt(n));
  const sorted = [...data].sort((a, b) => cmp(a, b));
  const sum = data.reduce((s, x) => add(s, x), ZERO);
  const mean = div(sum, nQ);
  const med = median(sorted);
  const counts = new Map<string, number>(); for (const x of data) counts.set(fq(x), (counts.get(fq(x)) ?? 0) + 1);
  const maxC = Math.max(...counts.values());
  const modes = maxC === 1 ? [] : [...counts].filter(([, c]) => c === maxC).map(([k]) => k);
  const range = sub(sorted[n - 1]!, sorted[0]!);
  const lower = sorted.slice(0, Math.floor(n / 2)); const upper = sorted.slice(Math.ceil(n / 2));
  const q1 = n >= 4 ? median(lower) : null; const q3 = n >= 4 ? median(upper) : null;
  const ss = data.reduce((s, x) => add(s, mul(sub(x, mean), sub(x, mean))), ZERO);
  const varP = div(ss, nQ); const varS = div(ss, Q(BigInt(n - 1)));
  const sdP = sqrtText(varP); const sdS = sqrtText(varS);
  const r: Mutable = baseResult('mathematics', 'statistics');
  r.interpretation = `Data (n = ${n}): ${data.map(fq).join(', ')}`;
  const steps: Step[] = [{ text: 'Order the data.', math: sorted.map(fq).join(', ') }];
  const answers: string[] = [];
  const want = (re: RegExp) => re.test(l);
  if (want(/\bmean|average\b/)) { steps.push({ text: 'Mean = sum ÷ number of values.', math: `${fq(sum)} ÷ ${n} = ${dec(mean)}`, checked: true }); answers.push(`mean = ${dec(mean)}`); }
  if (want(/\bmedian\b/)) { steps.push({ text: n % 2 === 1 ? 'Median: the middle value of the ordered data.' : 'Median: the mean of the two middle values.', math: dec(med), checked: true }); answers.push(`median = ${dec(med)}`); }
  if (want(/\bmode\b/)) { steps.push({ text: 'Mode: the most frequent value(s).', math: modes.length === 0 ? 'no mode (every value occurs once)' : `${modes.join(', ')} (${maxC} times)` }); answers.push(`mode = ${modes.length === 0 ? 'none' : modes.join(', ')}`); }
  if (want(/\brange\b/)) { steps.push({ text: 'Range = largest − smallest.', math: `${fq(sorted[n - 1]!)} − ${fq(sorted[0]!)} = ${fq(range)}`, checked: true }); answers.push(`range = ${fq(range)}`); }
  if (want(/quartile|iqr|interquartile/)) {
    if (q1 === null || q3 === null) throw new UnsupportedError('unsupported', 'Quartiles need at least 4 values.');
    steps.push({ text: 'Quartiles: medians of the lower and upper halves (the middle value is excluded when n is odd).', math: `Q1 = ${dec(q1)}, Q3 = ${dec(q3)}`, checked: true }, { text: 'IQR = Q3 − Q1.', math: dec(sub(q3, q1)) });
    answers.push(`Q1 = ${dec(q1)}, Q3 = ${dec(q3)}, IQR = ${dec(sub(q3, q1))}`);
    r.notices.push('Quartile conventions differ between textbooks and calculators; this uses the median-of-halves method.');
  }
  if (want(/variance|standard deviation|\bsd\b|spread/)) {
    const sample = want(/\bsample\b/); const population = want(/\bpopulation\b/);
    steps.push({ text: 'Sum of squared deviations from the mean: Σ(x − x̄)².', math: fq(ss) });
    if (!sample) { steps.push({ text: 'Population variance σ² = Σ(x − x̄)²/n; σ = √σ².', math: `σ² = ${dec(varP)}, σ = ${sdP.text}${sdP.text.includes('√') ? ` ≈ ${approx(sdP.x)}` : ''}`, checked: true }); answers.push(`population σ = ${sdP.text}${sdP.text.includes('√') ? ` ≈ ${approx(sdP.x)}` : ''}`); }
    if (!population) { steps.push({ text: 'Sample variance s² = Σ(x − x̄)²/(n − 1); s = √s².', math: `s² = ${dec(varS)}, s = ${sdS.text}${sdS.text.includes('√') ? ` ≈ ${approx(sdS.x)}` : ''}`, checked: true }); answers.push(`sample s = ${sdS.text}${sdS.text.includes('√') ? ` ≈ ${approx(sdS.x)}` : ''}`); }
    if (!sample && !population) r.notices.push('The question does not say whether the data are a sample or the whole population, so both standard deviations are given.');
  }
  // Floating-point cross-check of the mean and variance, and (S6-F22) an exact check by independent formulas.
  const fx = data.map(toNumber); const fm = fx.reduce((a, b) => a + b, 0) / n; const fv = fx.reduce((a, b) => a + (b - fm) ** 2, 0) / n;
  const ok = Math.abs(fm - toNumber(mean)) < 1e-9 * Math.max(1, Math.abs(fm)) && Math.abs(fv - toNumber(varP)) < 1e-9 * Math.max(1, fv);
  budget.spend(n * n);
  const ex = exactStatsCheck(data, { mean, med, range, q1, q3, varP, varS });
  r.steps = steps;
  r.answer = { text: answers.join('; ') };
  r.verification = { method: 'Exact check by independent formulas', passed: ok && ex.ok, detail: `${ex.what.join('; ')}${ex.ok ? ' (all hold exactly)' : ' — a check failed'}; a decimal recomputation also ${ok ? 'agrees' : 'disagrees'} (mean ≈ ${approx(fm, 8)}, σ² ≈ ${approx(fv, 8)})` };
  r.concepts = [concept('Measures of centre', 'Mean (sum ÷ n), median (middle value) and mode (most frequent). The median resists outliers.'), concept('Measures of spread', 'Range, interquartile range and standard deviation (typical distance from the mean).')];
  r.hints = ['Put the data in order first.', 'For the mean, add all values and divide by how many there are.', 'For the median, find the middle position (n + 1)/2.'];
  r.examTips = ['State which standard deviation (sample or population) you use.', 'Keep exact values until the final rounding.'];
  if (counts.size <= 40) {
    const pts = [...counts].map(([k, c]) => [toNumber(parseExactNumber(k)), c] as [number, number]).sort((a, b) => a[0] - b[0]);
    const xs = pts.map((p) => p[0]);
    r.graphs = [validateGraph({ kind: 'statistics', title: 'Frequency of each value (dot plot)', x: { label: 'value', min: Math.min(...xs) - 1, max: Math.max(...xs) + 1 }, y: { label: 'frequency', min: 0, max: maxC + 1 }, series: [{ label: 'frequency', points: pts }], keyPoints: [{ label: 'mean', x: toNumber(mean), y: 0 }, { label: 'median', x: toNumber(med), y: 0 }] })];
  }
  return claimCheck(r, input, (claim) => {
    // P2: the value after the last "=", so "(2 + 4 + 6)/3 = 4" is read as 4, not 2.
    const m = /-?\d+(?:\.\d+)?(?:\/\d+)?/.exec(claim.replace(/^.*=\s*/, '')); if (m === null) return null;
    const v = toNumber(parseExactNumber(m[0]));
    const targets = [mean, med, range, varP, varS].map(toNumber).concat([sdP.x, sdS.x]);
    const kind = /mean|average/.test(l) ? toNumber(mean) : /median/.test(l) ? toNumber(med) : /range/.test(l) ? toNumber(range) : null;
    if (kind === null) return targets.some((t) => Math.abs(t - v) < 0.005 * Math.max(1, Math.abs(t)));
    return Math.abs(kind - v) < 0.005 * Math.max(1, Math.abs(kind));
  });
}

// ---------- probability ----------

export function factorial(n: number, budget: Budget): bigint {
  if (!Number.isInteger(n) || n < 0) throw new ScienceDomainError('factorial', 'Factorials are defined for non-negative integers only.');
  if (n > MAX_N) throw new UnsupportedError('unsupported', `Factorials above ${MAX_N}! are outside the supported range.`);
  budget.spend(n);
  let f = 1n; for (let i = 2; i <= n; i++) f *= BigInt(i); return f;
}
export function nCr(n: number, k: number, budget: Budget): bigint {
  if (k < 0 || k > n) throw new ScienceDomainError('combination', `C(${n}, ${k}) needs 0 ≤ r ≤ n.`);
  return factorial(n, budget) / (factorial(k, budget) * factorial(n - k, budget));
}
export function nPr(n: number, k: number, budget: Budget): bigint {
  if (k < 0 || k > n) throw new ScienceDomainError('permutation', `P(${n}, ${k}) needs 0 ≤ r ≤ n.`);
  return factorial(n, budget) / factorial(n - k, budget);
}

function probabilityValue(s: string): Rational {
  const t = s.trim().replace(/%$/, '');
  const q = parseExactNumber(t);
  const v = s.trim().endsWith('%') ? div(q, Q(100n)) : q;
  if (cmp(v, ZERO) < 0 || cmp(v, ONE) > 0) throw new ScienceDomainError('probability', `A probability must be between 0 and 1 (got ${fq(v)}).`);
  return v;
}

/**
 * P2: a line under the question that gives a probability for the result ("P = 5/16", "P(X = 2) =
 * 10/32", "Answer: …") is the student's answer and is never read as data. Before, "P = 5/16" under
 * "exactly 2 heads in 5 tosses" was read as p = 5/16 and "P = 166375/524288" was labelled verified.
 * A probability of one event ("P(A) = 0.3, P(B) = 0.5") written after the question is still data.
 */
const RESULT_LINE = /^\s*(?:(?:my\s+)?answer\b|P\s*(?:\((?![A-Za-z]\s*\))[^)]{1,40}\))?\s*[=≈])/;
function questionLower(input: AdvancedInput): string {
  let end = input.lines.length;
  while (end > 1 && RESULT_LINE.test(input.lines[end - 1]!.text) && !/,\s*P\s*\(/.test(input.lines[end - 1]!.text)) end--;
  return input.lines.slice(0, end).map((x) => x.text).join(' ').toLowerCase();
}

const WORDED_CHOICE = /\b(\d+)\s+(?:[a-z]+\s+){0,3}?(?:(?:be|is|are)\s+)?(?:chosen|selected|picked)\s+from\s+(?:a\s+(?:group|set|class|team|list|shelf)\s+of\s+)?(\d+)\b/;
const ORDER_OR_CONDITION = /\b(arrange\w*|order\w*|in a row|line\w* up|places?|placed|first|second|third|president|secretary|treasurer|captain|chair\w*|ranked|at least|at most|exactly|must|cannot|can't|not|includ\w*|exclud\w*|without|if|unless|given|only|both|either|neither|together|next to|replace\w*|again|repeat\w*)\b/;

/**
 * P4: "In how many ways can 3 books be chosen from 7?" is C(7, 3), but only in its plain form: the question
 * asks how many, names exactly two numbers, and says nothing about order or a condition. Any other choice
 * question is left to the honest refusal (no formula is guessed). Returns [n, k].
 */
const COUNT_ANSWER_LINE = /^\s*(?:(?:my\s+)?answer\s*[:=]?\s*|c\s*\(\s*\d+\s*,\s*\d+\s*\)\s*=\s*|\d+\s*c\s*\d+\s*=\s*|=\s*)?\d+(?:\s*(?:ways|committees|teams|groups|selections))?\s*\.?\s*$/;

export function wordedChoice(text: string): readonly [number, number] | null {
  // The student's count on a line of its own ("35", "C(7, 3) = 35") is not part of the question.
  const lines = text.split('\n');
  while (lines.length > 1 && COUNT_ANSWER_LINE.test(lines[lines.length - 1]!)) lines.pop();
  // A question that says the order does not matter states the combination; it is not a condition.
  const lower = lines.join(' ').replace(/\b(?:(?:if|when|as|since)\s+)?(?:the\s+)?order\s+(?:does\s+not|doesn't|is\s+not|isn't)\s+(?:matter|important|relevant)\b|\bin\s+any\s+order\b/g, ' ');
  const m = WORDED_CHOICE.exec(lower);
  if (m === null || !/\bhow many\b|\bnumber of\b/.test(lower) || ORDER_OR_CONDITION.test(lower)) return null;
  if ((lower.match(/\d+(?:\.\d+)?/g) ?? []).length !== 2) return null;
  const k = Number(m[1]); const n = Number(m[2]);
  return Number.isSafeInteger(n) && Number.isSafeInteger(k) && k >= 0 && k <= n ? [n, k] : null;
}

function probabilityTask(input: AdvancedInput, budget: Budget): ScientificResult | null {
  const l = questionLower(input);
  const r: Mutable = baseResult('mathematics', 'probability');
  r.concepts = [concept('Probability', 'P(event) = favourable outcomes ÷ equally likely outcomes; 0 ≤ P ≤ 1; P(not A) = 1 − P(A).')];
  r.examTips = ['Write probabilities as fractions or decimals, not ratios.', 'Check that your answer is between 0 and 1.'];
  let m: RegExpExecArray | null;
  const worded = wordedChoice(input.lower);
  if ((m = /(?:\bc\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)|\b(\d+)\s*c\s*(\d+)\b|\b(\d+)\s+choose\s+(\d+))/.exec(l)) !== null || worded !== null) {
    const [n, k] = m !== null ? [Number(m[1] ?? m[3] ?? m[5]), Number(m[2] ?? m[4] ?? m[6])] : worded!;
    const v = nCr(n, k, budget);
    r.task = 'combinations';
    if (m === null) r.interpretation = `Choosing ${k} from ${n} when the order does not matter: C(${n}, ${k})`;
    r.steps = [{ text: 'C(n, r) = n! / (r!(n − r)!): choices where order does not matter.', math: `C(${n}, ${k}) = ${n}! / (${k}! × ${n - k}!) = ${v}`, checked: true }];
    r.answer = { text: `C(${n}, ${k}) = ${v}` };
    r.verification = { method: 'Symmetry', passed: nCr(n, n - k, budget) === v, detail: `C(${n}, ${k}) = C(${n}, ${n - k}) ✓` };
    r.hints = ['Does the order of the chosen items matter? If not, use combinations.'];
  } else if ((m = /(?:\bp\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)|\b(\d+)\s*p\s*(\d+)\b)/.exec(l)) !== null && !/p\s*\(\s*[a-z]/.test(l)) {
    const n = Number(m[1] ?? m[3]); const k = Number(m[2] ?? m[4]);
    const v = nPr(n, k, budget);
    r.task = 'permutations';
    r.steps = [{ text: 'P(n, r) = n! / (n − r)!: arrangements where order matters.', math: `P(${n}, ${k}) = ${v}`, checked: true }];
    r.answer = { text: `P(${n}, ${k}) = ${v}` };
    r.verification = { method: 'Relation to combinations', passed: nCr(n, k, budget) * factorial(k, budget) === v, detail: 'P(n, r) = C(n, r) × r! ✓' };
    r.hints = ['Does the order matter? If so, use permutations.'];
  } else if ((m = /\b(\d+)\s*!/.exec(l)) !== null) {
    const n = Number(m[1]); const v = factorial(n, budget);
    r.task = 'factorial';
    r.steps = [{ text: `${n}! = ${n} × ${n - 1} × … × 1.`, math: `${v}`, checked: true }];
    r.answer = { text: `${n}! = ${v}` };
    r.verification = { method: 'Recurrence', passed: n === 0 || v === BigInt(n) * factorial(n - 1, budget), detail: 'n! = n × (n − 1)! ✓' };
    r.hints = ['Multiply all whole numbers from n down to 1 (0! = 1).'];
  } else if (/binomial|exactly \d+|at least \d+|at most \d+/.test(l) && /(\d+)\s*(?:trials|times|questions|tosses|flips|rolls|attempts)/.test(l)) {
    const n = Number(/(\d+)\s*(?:trials|times|questions|tosses|flips|rolls|attempts)/.exec(l)![1]);
    const pm = /(?:p\s*=|probability (?:of success )?(?:of |is )?)\s*(\d*\.?\d+(?:\/\d+)?%?)/.exec(l) ?? (/(coin|tosses|flips)/.test(l) ? ['', '1/2'] as unknown as RegExpExecArray : null);
    if (pm === null) throw new UnsupportedError('ambiguous', 'Give the probability of success in one trial, for example p = 0.3.');
    const p = probabilityValue(pm[1]!);
    const km = /(exactly|at least|at most)\s+(\d+)/.exec(l);
    if (km === null) throw new UnsupportedError('ambiguous', 'Say how many successes: exactly, at least or at most k.');
    const k = Number(km[2]);
    if (n > 60 || k > n) throw new UnsupportedError('unsupported', 'Binomial problems need k ≤ n ≤ 60.');
    const term = (j: number) => mul(Q(nCr(n, j, budget)), mul(pow(p, j), pow(sub(ONE, p), n - j)));
    const js = km[1] === 'exactly' ? [k] : km[1] === 'at least' ? Array.from({ length: n - k + 1 }, (_, i) => k + i) : Array.from({ length: k + 1 }, (_, i) => i);
    const total = js.reduce((s, j) => add(s, term(j)), ZERO);
    r.task = 'binomial-probability';
    r.interpretation = `Binomial: n = ${n} trials, p = ${fq(p)}, ${km[1]} ${k} successes`;
    r.steps = [{ text: 'P(X = j) = C(n, j) pʲ (1 − p)ⁿ⁻ʲ for independent trials with the same p.' }, { text: `Add the terms for j = ${js.length > 6 ? `${js[0]} … ${js[js.length - 1]}` : js.join(', ')}.`, math: dec(total), checked: true }];
    r.answer = { text: `P = ${dec(total)}` };
    const all = Array.from({ length: n + 1 }, (_, j) => term(j)).reduce((s, x) => add(s, x), ZERO);
    r.verification = { method: 'All probabilities sum to 1', passed: cmp(all, ONE) === 0, detail: `Σ P(X = j) for j = 0…${n} = 1 ✓` };
    r.notices = ['Assumes independent trials with the same probability of success.'];
    r.concepts.push(concept('Binomial distribution', 'Counts successes in n independent trials with constant probability p.'));
    r.hints = ['Identify n, p and the number of successes.', km[1] === 'exactly' ? 'Use C(n, k)·pᵏ·(1 − p)ⁿ⁻ᵏ.' : 'Add the probabilities of each allowed number of successes, or use the complement.'];
  } else if (/p\s*\(\s*a\s*\)\s*=/.test(l)) {
    const pa = probabilityValue(/p\s*\(\s*a\s*\)\s*=\s*(\d*\.?\d+(?:\/\d+)?%?)/.exec(l)![1]!);
    const pbm = /p\s*\(\s*b\s*\)\s*=\s*(\d*\.?\d+(?:\/\d+)?%?)/.exec(l); const pb = pbm === null ? null : probabilityValue(pbm[1]!);
    const indep = /independent/.test(l); const excl = /mutually exclusive|disjoint/.test(l);
    const ask = /(find|calculate|what is|determine|work out)[\s\S]*$/.exec(l)?.[0] ?? l;
    r.task = 'event-probability';
    // Label audit: the result is checked by a second route through the complements where one
    // exists; a single-rule result (mutually exclusive events) has no independent check.
    let alt: { v: Rational; lhs: Rational; rhs: Rational; how: string } | null = null;
    if (/not a|complement|a'|a′/.test(ask)) {
      const v = sub(ONE, pa);
      alt = { v, lhs: add(pa, v), rhs: ONE, how: 'P(A) + P(not A)' };
      r.steps = [{ text: 'Complement rule: P(not A) = 1 − P(A).', math: dec(v), checked: true }]; r.answer = { text: `P(not A) = ${dec(v)}` };
    } else if (pb !== null && /\band\b|∩|both/.test(ask)) {
      if (excl) { r.steps = [{ text: 'Mutually exclusive events cannot happen together.', math: '0' }]; r.answer = { text: 'P(A and B) = 0' }; }
      else if (indep) { const v = mul(pa, pb); alt = { v, lhs: sub(add(pa, pb), sub(ONE, mul(sub(ONE, pa), sub(ONE, pb)))), rhs: v, how: 'P(A) + P(B) − [1 − P(not A)·P(not B)]' }; r.steps = [{ text: 'Independent events: P(A and B) = P(A) × P(B).', math: `${fq(pa)} × ${fq(pb)} = ${dec(v)}`, checked: true }]; r.answer = { text: `P(A and B) = ${dec(v)}` }; }
      else throw new UnsupportedError('ambiguous', 'P(A and B) depends on how the events are related. Say whether they are independent or mutually exclusive, or give P(B | A).');
    } else if (pb !== null && /\bor\b|∪|either/.test(ask)) {
      if (excl) { const v = add(pa, pb); if (cmp(v, ONE) > 0) throw new ScienceDomainError('probability', 'These events cannot be mutually exclusive: their probabilities add to more than 1.'); r.steps = [{ text: 'Mutually exclusive: P(A or B) = P(A) + P(B).', math: dec(v), checked: true }]; r.answer = { text: `P(A or B) = ${dec(v)}` }; }
      else if (indep) { const v = sub(add(pa, pb), mul(pa, pb)); alt = { v, lhs: sub(ONE, mul(sub(ONE, pa), sub(ONE, pb))), rhs: v, how: '1 − P(not A)·P(not B)' }; r.steps = [{ text: 'Addition rule: P(A or B) = P(A) + P(B) − P(A and B), with P(A and B) = P(A)P(B) for independent events.', math: dec(v), checked: true }]; r.answer = { text: `P(A or B) = ${dec(v)}` }; }
      else throw new UnsupportedError('ambiguous', 'P(A or B) needs P(A and B). Say whether the events are independent or mutually exclusive.');
    } else return null;
    if (alt === null) r.notices = [...r.notices, 'This follows from a single probability rule; no independent check could be run, so it is not labelled verified.'];
    else {
      const ok = cmp(alt.lhs, alt.rhs) === 0 && cmp(alt.v, ZERO) >= 0 && cmp(alt.v, ONE) <= 0;
      r.verification = { method: 'Exact check by an independent relation (the complement route)', passed: ok, detail: `${alt.how} = ${dec(alt.lhs)}${ok ? `, as required (${dec(alt.rhs)}), and the result lies between 0 and 1 ✓` : `, not ${dec(alt.rhs)} ✗`}` };
    }
    r.hints = ['Decide whether the events are independent, mutually exclusive, or complements.'];
  } else return null;
  // P2: the exact value is the first whole number or fraction after "=" ("P = 32/81 ≈ 0.395062"); a decimal
  // written by the student is right when the exact value rounds to it at its last written place (R3), with
  // the exact value given. Before, only an exact match counted, so "0.395" for 32/81 was marked wrong.
  return claimCheck(r, input, (claim) => {
    const exact = /=\s*(-?\d+(?:\/\d+)?)(?![\d.])/.exec(r.answer!.text);
    const written = claim.replace(/^.*=\s*/, '').trim().replace(/\.$/, '');
    let x: number; let want: number;
    try { x = toNumber(parseExactNumber(written)); want = toNumber(parseExactNumber(exact?.[1] ?? '')); } catch { return null; }
    const decimal = /\.\d+$/.test(written);
    const ok = Math.abs(x - want) <= (decimal ? writtenTolerance(written) : 1e-9 * Math.max(1, Math.abs(want)));
    if (ok && decimal && Math.abs(x - want) > 1e-12 * Math.max(1, Math.abs(want))) r.notices = [...r.notices, `Your answer is rounded; the exact value is ${r.answer!.text}.`];
    return ok;
  });
}

function claimCheck(r: Mutable, input: AdvancedInput, check: (claim: string) => boolean | null): ScientificResult {
  const claim = answerClaim(input);
  if (claim !== null) {
    const ok = check(claim);
    r.status = 'checked';
    r.work = ok === null ? { status: 'unverifiable', findings: [], checkedSteps: [{ line: claim, ok: null }] }
      : ok ? { status: 'correct', findings: [], checkedSteps: [{ line: claim, ok: true }] }
        : { status: 'incorrect', findings: [{ kind: 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue: 'Your value does not match the exact result.', why: 'Recomputing with exact arithmetic gives a different value.', correction: r.answer!.text, hint: r.hints[0] ?? 'Recheck each step.' }], checkedSteps: [{ line: claim, ok: false }] };
  }
  return Object.freeze(r);
}

export const STATISTICS: AdvancedCapability = Object.freeze({
  id: 'statistics', topic: 'statistics-probability',
  matches: (l: string) => /\b(mean|average|median|mode|range of|quartiles?|iqr|interquartile|variance|standard deviation|probability|binomial|choose|combinations?|permutations?|factorial|\d+\s*c\s*\d+|\d+\s*p\s*\d+)\b|\d\s*!|\b[cp]\s*\(\s*\d+\s*,|\bp\s*\(\s*a\s*\)/.test(l) || wordedChoice(l) !== null,
  analyze: (input: AdvancedInput, budget: Budget) => {
    if (/\b(probability|binomial|choose|combination|permutation|factorial)|\bp\s*\(\s*a\b|\d\s*!|\b[cp]\s*\(\s*\d|\d\s*[cp]\s*\d/.test(input.lower) || wordedChoice(input.lower) !== null) {
      const p = probabilityTask(input, budget);
      if (p !== null) return p;
      if (/probability/.test(input.lower)) throw new UnsupportedError('unsupported', 'This probability question is outside the supported set (combinations, permutations, factorials, binomial probabilities, and complement / independent / mutually exclusive rules). No answer was invented.');
    }
    return statisticsTask(input, budget);
  },
});
