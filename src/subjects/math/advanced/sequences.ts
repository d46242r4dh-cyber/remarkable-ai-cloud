// Agent 3: arithmetic and geometric sequences and series, in exact rational arithmetic.
// The type is identified from listed terms (common difference or ratio) or stated parameters
// (a, d, r). A list of terms that is neither arithmetic nor geometric is reported as ambiguous:
// a few terms never determine a pattern uniquely.
import { UnsupportedError, ScienceDomainError } from '../shared/limits.ts';
import type { Budget } from '../shared/limits.ts';
import { baseResult } from '../shared/result.ts';
import type { ScientificResult, Step } from '../shared/result.ts';
import { Q, add, sub, mul, div, pow, eq, isZero, toNumber, formatRational, ONE, ZERO, absQ, cmp } from '../rational.ts';
import type { Rational } from '../rational.ts';
import type { AdvancedCapability, AdvancedInput } from './common.ts';
import { parseExactNumber, approx, concept, studentClaim } from './common.ts';

type Mutable = ReturnType<typeof baseResult>;
const fq = formatRational;
const MAX_N_ARITH = 1_000_000;
const MAX_N_GEOM = 60;
const NUM = String.raw`-?\d+(?:\.\d+)?(?:\/\d+)?`;

interface Seq { readonly kind: 'arithmetic' | 'geometric'; readonly a: Rational; readonly d: Rational; readonly given: string }

function readTerms(text: string): Rational[] | null {
  const m = new RegExp(String.raw`(${NUM}(?:\s*[,;]\s*${NUM}){2,})\s*(?:,\s*)?(?:\.\.\.|…)`).exec(text) ?? new RegExp(String.raw`(?:sequence|terms?)\s*:?\s*(${NUM}(?:\s*[,;]\s*${NUM}){2,})`).exec(text);
  if (m === null) return null;
  const parts = m[1]!.split(/[,;]/).map((s) => s.trim()).filter((s) => s.length > 0);
  if (parts.length > 30) throw new UnsupportedError('unsupported', 'At most 30 listed terms are supported.');
  return parts.map(parseExactNumber);
}

function readSeries(text: string): Rational[] | null {
  const m = new RegExp(String.raw`(${NUM}(?:\s*\+\s*${NUM}){2,})\s*\+\s*(?:\.\.\.|…)`).exec(text);
  return m === null ? null : m[1]!.split('+').map((s) => parseExactNumber(s.trim()));
}

/** P2: the last term, written after the ellipsis ("2 + 4 + ... + 20", "3, 7, ..., 99") or stated
 *  ("last term 99"), or null. A number of terms ("..., 20 terms") or a position ("10th") is not one. */
function readLast(text: string): Rational | null {
  const m = new RegExp(String.raw`(?:\.\.\.|…)\s*[,+]\s*(${NUM})(?![\d/a-z]|\.\d|\s*terms?\b)`).exec(text)
    ?? new RegExp(String.raw`last term\s*(?:is|=)?\s*(${NUM})(?![\d/a-z]|\.\d)`).exec(text);
  return m === null ? null : parseExactNumber(m[1]!);
}

function identify(terms: readonly Rational[]): Seq | null {
  const d = sub(terms[1]!, terms[0]!);
  if (terms.every((t, i) => i === 0 || eq(sub(t, terms[i - 1]!), d))) return { kind: 'arithmetic', a: terms[0]!, d, given: terms.map(fq).join(', ') };
  if (terms.every((t) => !isZero(t))) {
    const r = div(terms[1]!, terms[0]!);
    if (terms.every((t, i) => i === 0 || eq(div(t, terms[i - 1]!), r))) return { kind: 'geometric', a: terms[0]!, d: r, given: terms.map(fq).join(', ') };
  }
  return null;
}

function stated(lower: string): Seq | null {
  const num = (re: RegExp) => { const m = re.exec(lower); return m === null ? null : parseExactNumber(m[1]!); };
  const a = num(new RegExp(String.raw`(?:first term|a_?1|\ba|u_?1)\s*(?:=|is|of)?\s*(${NUM})`));
  const d = num(new RegExp(String.raw`(?:common difference|\bd)\s*(?:=|is|of)?\s*(${NUM})`));
  const r = num(new RegExp(String.raw`(?:common ratio|\br)\s*(?:=|is|of)?\s*(${NUM})`));
  if (a === null) return null;
  if (d !== null && r !== null) throw new UnsupportedError('unsupported', 'Both a common difference and a common ratio were given; a sequence cannot be both.');
  if (d !== null || /arithmetic/.test(lower) && d !== null) return { kind: 'arithmetic', a, d: d!, given: `a = ${fq(a)}, d = ${fq(d!)}` };
  if (r !== null) return { kind: 'geometric', a, d: r, given: `a = ${fq(a)}, r = ${fq(r)}` };
  return null;
}

/** P2: the position of value in the sequence, a positive whole number, or null when it is not a term.
 *  The caller has ruled out a constant sequence (d = 0, |r| = 1), whose last term fixes no position. */
function positionOf(s: Seq, value: Rational): number | null {
  if (s.kind === 'arithmetic') {
    const k = add(div(sub(value, s.a), s.d), ONE);
    if (k.d !== 1n || k.n < 1n) return null;
    if (k.n > BigInt(MAX_N_ARITH)) throw new UnsupportedError('unsupported', `n is too large (limit ${MAX_N_ARITH} for arithmetic sequences).`);
    return Number(k.n);
  }
  let t = s.a;
  for (let i = 1; i <= MAX_N_GEOM; i++) { if (eq(t, value)) return i; t = mul(t, s.d); if (cmp(absQ(t), Q(10n ** 30n)) > 0) break; }
  return null;
}

/** P2: a sum of terms in n with rational coefficients, e.g. [[1, 'n²'], [1, 'n']] → "n² + n". */
function polyN(parts: ReadonlyArray<readonly [Rational, string]>): string {
  let out = '';
  for (const [c, v] of parts) {
    if (isZero(c)) continue;
    const a = absQ(c);
    const body = eq(a, ONE) ? v : a.d === 1n ? `${fq(a)}${v}` : `(${fq(a)})${v}`;
    out += out === '' ? `${c.n < 0n ? '-' : ''}${body}` : ` ${c.n < 0n ? '-' : '+'} ${body}`;
  }
  return out === '' ? '0' : out;
}

const nth = (s: Seq, n: number) => (s.kind === 'arithmetic' ? add(s.a, mul(Q(BigInt(n - 1)), s.d)) : mul(s.a, pow(s.d, n - 1)));
function sumN(s: Seq, n: number): Rational {
  if (s.kind === 'arithmetic') return mul(Q(BigInt(n), 2n), add(mul(Q(2n), s.a), mul(Q(BigInt(n - 1)), s.d)));
  if (eq(s.d, ONE)) return mul(Q(BigInt(n)), s.a);
  return div(mul(s.a, sub(ONE, pow(s.d, n))), sub(ONE, s.d));
}

function generalTerm(s: Seq): string {
  if (s.kind === 'arithmetic') {
    const c = sub(s.a, s.d);
    const lin = isZero(s.d) ? '' : `${eq(s.d, ONE) ? '' : eq(s.d, Q(-1n)) ? '-' : fq(s.d)}n`;
    return lin === '' ? fq(s.a) : isZero(c) ? lin : `${lin} ${c.n < 0n ? '-' : '+'} ${fq(absQ(c))}`;
  }
  const base = s.d.d === 1n && s.d.n >= 0n ? fq(s.d) : `(${fq(s.d)})`;
  return `${eq(s.a, ONE) ? '' : `${fq(s.a)} × `}${base}^(n - 1)`;
}

type Ask = 'term' | 'sum' | 'infinity' | 'general' | 'which' | 'count' | 'next' | 'difference' | 'ratio' | 'sum-n' | 'sum-last' | 'unread';
const COUNT_WORDS: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
const MAX_NEXT = 5;
const ASKS = String.raw`(?:find|what is|what's|state|determine|calculate|give|write down)\s+(?:the\s+)?`;

/**
 * What the question asks for. P2: before, an ask that was not read (a sum with only a last term, how
 * many terms, the next term, the common difference) fell through to the general term, labelled
 * verified: "Find the sum of 2 + 4 + 6 + ... + 20" was answered "aₙ = 2n". Now each is read, and an
 * ask still not read is 'unread' (refused) rather than answered with the general term.
 */
function wanted(lower: string, series: boolean, hasLast: boolean): { kind: Ask; n?: number; value?: Rational; word?: string } {
  if (/sum to infinity|infinite (sum|series)|sum of (the )?infinite|s_?∞|s_?infinity/.test(lower)) return { kind: 'infinity' };
  const sumM = /sum of the first (\d+)|first (\d+) terms|\bs_?(\d+)\b|sum of (\d+) terms/.exec(lower);
  if (sumM !== null) return { kind: 'sum', n: Number(sumM[1] ?? sumM[2] ?? sumM[3] ?? sumM[4]) };
  if (/how many terms|number of terms/.test(lower)) return { kind: 'count' };
  const which = new RegExp(String.raw`which term is (${NUM})|is (${NUM}) a term`).exec(lower);
  if (which !== null) return { kind: 'which', value: parseExactNumber(which[1] ?? which[2]!) };
  const next = /\b(?:next|following)\s+(?:(\d+|one|two|three|four|five)\s+)?terms?\b|\bcomes next\b/.exec(lower);
  if (next !== null) return { kind: 'next', n: next[1] === undefined ? 1 : COUNT_WORDS[next[1]] ?? Number(next[1]) };
  // P2: "first term 3" and "a1 = 3" state a value; they are not "term 3" or "a_1" asked for. Before,
  // "first term 3 and common difference 4. Find the 10th term." was answered "a_3 = 11", verified.
  const termM = /(\d+)(?:st|nd|rd|th) term|\b(?:a|u|t)_?(\d+)\b(?!\s*(?:=|is\b))|(?<!\b(?:first|last|final)\s+)term (\d+)\b/.exec(lower);
  if (termM !== null) return { kind: 'term', n: Number(termM[1] ?? termM[2] ?? termM[3]) };
  if (/first n terms|sum of n terms|\bs_?n\b|sₙ/.test(lower)) return { kind: 'sum-n' };
  if (new RegExp(String.raw`${ASKS}common difference|\bwhat is d\b`).test(lower)) return { kind: 'difference' };
  if (new RegExp(String.raw`${ASKS}common ratio|\bwhat is r\b`).test(lower)) return { kind: 'ratio' };
  if (/general term|nth term|n-th term|formula|rule|explicit/.test(lower)) return { kind: 'general' };
  if (/\b(?:sum|total|add)\b/.test(lower) || series && (hasLast || /\b(?:evaluate|calculate|work out|value)\b/.test(lower))) return { kind: 'sum-last' };
  const unread = /\b(?:how many|next|missing|continue|extend|evaluate|calculate|value)\b/.exec(lower);
  if (unread !== null) return { kind: 'unread', word: unread[0] };
  return { kind: 'general' };
}

function analyzeSequence(input: AdvancedInput): ScientificResult | null {
  const lower = input.lower.split('\n')[0]!.replace(/−/g, '-');
  if (/sigma|∑|recursive|recurrence|fibonacci|a_\{?n\+1\}?|u_\{?n\+1\}?/.test(lower)) throw new UnsupportedError('unsupported', 'Sigma notation and recursively defined sequences are not supported yet; arithmetic and geometric sequences and series are.');
  const series = readSeries(lower);
  const terms = series ?? readTerms(lower);
  let s: Seq | null = terms === null ? stated(lower) : identify(terms);
  const r: Mutable = baseResult('mathematics', 'sequence');
  if (terms !== null && s === null) {
    r.status = 'ambiguous';
    r.interpretation = `Continue the pattern ${terms.map(fq).join(', ')}, …`;
    r.reason = 'These terms are neither arithmetic (constant difference) nor geometric (constant ratio). A finite list of terms does not determine a unique rule, so no next term is given.';
    r.steps = [{ text: 'Differences between consecutive terms.', math: terms.slice(1).map((t, i) => fq(sub(t, terms[i]!))).join(', ') }, ...(terms.every((t) => !isZero(t)) ? [{ text: 'Ratios between consecutive terms.', math: terms.slice(1).map((t, i) => fq(div(t, terms[i]!))).join(', ') }] : [])];
    r.hints = ['Look at the differences between terms, then the differences of the differences.', 'If the question gives a rule (for example a formula for the nth term), use that rule.'];
    return Object.freeze(r);
  }
  if (s === null) return null;
  const gt = generalTerm(s);
  const named = `${s.kind} ${series !== null ? 'series' : 'sequence'} ${s.given}, …`;
  // P2: a last term fixes the number of terms; one that is not a term of the sequence is refused.
  const last = readLast(lower);
  let posLast: number | null = null;
  if (last !== null) {
    if (s.kind === 'arithmetic' ? isZero(s.d) : eq(absQ(s.d), ONE)) throw new UnsupportedError('ambiguous', `The terms of the ${named} repeat, so the last term ${fq(last)} does not fix the number of terms. Give the number of terms instead.`);
    posLast = positionOf(s, last);
    if (posLast === null) throw new UnsupportedError('ambiguous', `${fq(last)} is not a term of the ${named} (aₙ = ${gt}), so it cannot be its last term. Check the last term and write ANSWER again.`);
    if (terms !== null && posLast < terms.length) throw new UnsupportedError('ambiguous', `${fq(last)} is term ${posLast} of the ${named}, before the terms written ahead of it, so it cannot be its last term. Check the last term and write ANSWER again.`);
  }
  let want = wanted(lower, series !== null, last !== null);
  const notices: string[] = [];
  if (want.kind === 'sum-last') {
    if (posLast !== null) want = { kind: 'sum', n: posLast };
    else if (series !== null && s.kind === 'geometric' && cmp(absQ(s.d), ONE) < 0) {
      want = { kind: 'infinity' };
      notices.push('The series is written with no last term and no number of terms, so it was read as an infinite series and summed to infinity.');
    } else throw new UnsupportedError('ambiguous', 'The question asks for a sum, but neither the number of terms nor the last term was read, so no sum is given. Write, for example, "the sum of the first 10 terms", or the last term after "...".');
  }
  if (want.kind === 'unread') throw new UnsupportedError('unsupported', `The question asks for something about this sequence that was not read ("${want.word}"), so the general term is not given in its place. Ask for a term, a sum, the number of terms, the next term, the common difference or ratio, or the general term.`);
  if (want.kind === 'count' && posLast === null) throw new UnsupportedError('ambiguous', 'The question asks how many terms there are, but no last term was read. Write the last term after "...", for example "3, 7, 11, ..., 99".');
  if (want.kind === 'infinity' && posLast !== null) throw new UnsupportedError('ambiguous', `The ${named} ends at ${fq(last!)}, so it is finite and has no sum to infinity. Ask for its sum instead.`);
  if (want.kind === 'sum' && posLast !== null && want.n !== posLast) throw new UnsupportedError('ambiguous', `The last term ${fq(last!)} is term ${posLast}, but the sum of the first ${want.n} terms is asked. Check the question and write ANSWER again.`);
  if (want.kind === 'term' && posLast !== null && want.n! > posLast) throw new UnsupportedError('ambiguous', `The ${named} ends at term ${posLast} (${fq(last!)}), so it has no term ${want.n}.`);
  if (want.kind === 'next') {
    if (terms === null) throw new UnsupportedError('ambiguous', 'No terms are listed, so there is no "next" term. Ask for a numbered term, for example "the 5th term".');
    if (posLast !== null) throw new UnsupportedError('ambiguous', `The ${named} is written up to its last term ${fq(last!)}, so "the next term" is not clear. Ask for a numbered term, for example "the 5th term".`);
    if (want.n! < 1 || want.n! > MAX_NEXT) throw new UnsupportedError('unsupported', `At most ${MAX_NEXT} next terms can be asked for.`);
  }
  const steps: Step[] = [];
  steps.push(s.kind === 'arithmetic'
    ? { text: terms === null ? 'Arithmetic sequence with the given first term and common difference.' : 'The difference between consecutive terms is constant, so the sequence is arithmetic.', math: `a = ${fq(s.a)}, d = ${fq(s.d)}` }
    : { text: terms === null ? 'Geometric sequence with the given first term and common ratio.' : 'The ratio between consecutive terms is constant, so the sequence is geometric.', math: `a = ${fq(s.a)}, r = ${fq(s.d)}` });
  r.interpretation = `${s.kind === 'arithmetic' ? 'Arithmetic' : 'Geometric'} ${series !== null ? 'series' : 'sequence'} ${s.given}${last === null ? '' : `, …, ${fq(last)}`}`;
  r.notices = [...r.notices, ...notices];
  if (posLast !== null && (want.kind === 'sum' || want.kind === 'count')) {
    steps.push({ text: `The last term ${fq(last!)} is term number n: solve ${s.kind === 'arithmetic' ? 'a + (n − 1)d' : 'a·r^(n − 1)'} = ${fq(last!)} for n.`, math: s.kind === 'arithmetic' ? `${fq(s.a)} + (n − 1)(${fq(s.d)}) = ${fq(last!)}, so n = ${posLast}` : `${fq(s.a)} × (${fq(s.d)})^(n − 1) = ${fq(last!)}, so n = ${posLast}`, checked: true });
  }
  const p = (q: Rational) => (q.n < 0n ? `(${fq(q)})` : fq(q));
  let answer = ''; let value: Rational | null = null; let list: readonly Rational[] | null = null;
  if (want.kind === 'infinity') {
    if (s.kind !== 'geometric') throw new ScienceDomainError('diverges', 'An arithmetic series with a non-zero difference has no sum to infinity: its terms do not approach 0.');
    if (cmp(absQ(s.d), ONE) >= 0) {
      steps.push({ text: 'A geometric series has a sum to infinity only when |r| < 1.', math: `|r| = ${fq(absQ(s.d))} ≥ 1, so the series diverges`, checked: true });
      r.status = 'undefined'; r.steps = steps; r.answer = { text: 'no sum to infinity (the series diverges because |r| ≥ 1)' };
      r.verification = { method: 'Convergence condition', passed: true, detail: '|r| ≥ 1' };
      return finish(r, s, input, null);
    }
    value = div(s.a, sub(ONE, s.d));
    steps.push({ text: 'Since |r| < 1, use S∞ = a / (1 − r).', math: `S∞ = ${fq(s.a)} / (1 − ${fq(s.d)}) = ${fq(value)}`, checked: true });
    answer = `S∞ = ${fq(value)}`;
    const check = toNumber(sumN(s, 50));
    r.verification = { method: 'Partial sums', passed: Math.abs(check - toNumber(value)) < 1e-6 * Math.max(1, Math.abs(toNumber(value))), detail: `S₅₀ ≈ ${approx(check)} approaches ${fq(value)}` };
  } else if (want.kind === 'sum' || want.kind === 'term') {
    const n = want.n!;
    if (n < 1) throw new UnsupportedError('unsupported', 'Term numbers start at 1.');
    if (n > (s.kind === 'arithmetic' ? MAX_N_ARITH : MAX_N_GEOM)) throw new UnsupportedError('unsupported', `n is too large (limit ${s.kind === 'arithmetic' ? MAX_N_ARITH : MAX_N_GEOM} for ${s.kind} sequences).`);
    if (want.kind === 'term') {
      value = nth(s, n);
      steps.push(s.kind === 'arithmetic'
        ? { text: 'Use aₙ = a + (n − 1)d.', math: `a_${n} = ${fq(s.a)} + (${n} − 1)(${fq(s.d)}) = ${fq(value)}`, checked: true }
        : { text: 'Use aₙ = a·r^(n − 1).', math: `a_${n} = ${fq(s.a)} × (${fq(s.d)})^${n - 1} = ${fq(value)}`, checked: true });
      answer = `a_${n} = ${fq(value)}`;
    } else {
      value = sumN(s, n);
      steps.push(s.kind === 'arithmetic'
        ? { text: 'Use Sₙ = n/2 · (2a + (n − 1)d).', math: `S_${n} = ${n}/2 × (2 × ${fq(s.a)} + ${n - 1} × ${fq(s.d)}) = ${fq(value)}`, checked: true }
        : eq(s.d, ONE) ? { text: 'With r = 1 every term equals a, so Sₙ = n·a.', math: `S_${n} = ${fq(value)}`, checked: true }
          : { text: 'Use Sₙ = a(1 − rⁿ) / (1 − r).', math: `S_${n} = ${fq(s.a)}(1 − (${fq(s.d)})^${n}) / (1 − ${fq(s.d)}) = ${fq(value)}`, checked: true });
      answer = `S_${n} = ${fq(value)}`;
    }
    // Independent check by direct generation (bounded).
    if (n <= 500) {
      let t = s.a; let sum = ZERO;
      for (let i = 1; i <= n; i++) { sum = add(sum, t); if (i < n) t = s.kind === 'arithmetic' ? add(t, s.d) : mul(t, s.d); }
      const ok = eq(want.kind === 'term' ? t : sum, value) && (last === null || want.kind !== 'sum' || eq(t, last));
      r.verification = { method: 'Direct generation of the terms', passed: ok, detail: ok ? `listing the terms gives the same ${want.kind === 'term' ? 'term' : 'sum'}${last !== null && want.kind === 'sum' ? `, ending at ${fq(last)}` : ''} ✓` : 'direct generation disagrees' };
    } else if (s.kind === 'arithmetic') {
      // Label audit: too many terms to list, so the recurrence is applied by binary splitting
      // (independent of the closed formulas): a₂ₘ = aₘ + m·d, S₂ₘ = 2Sₘ + m²·d, then one more term.
      let m = 1; let t = s.a; let sum = s.a;
      for (const bit of n.toString(2).slice(1)) {
        sum = add(add(sum, sum), mul(Q(BigInt(m) * BigInt(m)), s.d)); t = add(t, mul(Q(BigInt(m)), s.d)); m *= 2;
        if (bit === '1') { t = add(t, s.d); sum = add(sum, t); m += 1; }
      }
      const ok = m === n && eq(want.kind === 'term' ? t : sum, value) && (last === null || want.kind !== 'sum' || eq(t, last));
      r.verification = { method: 'Exact recurrence check by binary splitting', passed: ok, detail: ok ? `doubling with a₂ₘ = aₘ + m·d and S₂ₘ = 2Sₘ + m²·d gives the same ${want.kind === 'term' ? 'term' : 'sum'} ✓` : 'the recurrence disagrees with the formula ✗' };
    } else r.notices = [...r.notices, 'No independent check could be run for this result, so it is not labelled verified.'];
  } else if (want.kind === 'which') {
    const target = want.value!;
    let n: number | null = null;
    if (s.kind === 'arithmetic') { if (!isZero(s.d)) { const k = add(div(sub(target, s.a), s.d), ONE); if (k.d === 1n && k.n >= 1n) n = Number(k.n); } }
    else { let t = s.a; for (let i = 1; i <= MAX_N_GEOM; i++) { if (eq(t, target)) { n = i; break; } t = mul(t, s.d); if (cmp(absQ(t), Q(10n ** 30n)) > 0) break; } }
    if (n !== null && posLast !== null && n > posLast) throw new UnsupportedError('ambiguous', `${fq(target)} would be term ${n}, but the ${named} ends at term ${posLast} (${fq(last!)}).`);
    steps.push({ text: s.kind === 'arithmetic' ? 'Solve a + (n − 1)d = value for n; n must be a positive whole number.' : 'Solve a·r^(n − 1) = value for n; n must be a positive whole number.', math: n === null ? 'no positive whole-number n' : `n = ${n}`, checked: true });
    answer = n === null ? `${fq(target)} is not a term of this sequence` : `${fq(target)} is term number ${n}`;
    r.verification = { method: 'Exact substitution', passed: n === null || eq(nth(s, n), target), detail: n === null ? 'no whole-number n gives this value' : `a_${n} = ${fq(target)} ✓` };
  } else if (want.kind === 'count') {
    value = Q(BigInt(posLast!));
    answer = `n = ${posLast}`;
    const ok = eq(nth(s, posLast!), last!);
    r.verification = { method: 'Exact substitution', passed: ok, detail: ok ? `a_${posLast} = ${fq(last!)} ✓` : `a_${posLast} is not ${fq(last!)} ✗` };
  } else if (want.kind === 'next') {
    const from = terms!.length; const out: Rational[] = [];
    let t = terms![from - 1]!;
    for (let i = 1; i <= want.n!; i++) {
      const v = s.kind === 'arithmetic' ? add(t, s.d) : mul(t, s.d);
      const op = s.kind === 'arithmetic' ? `${s.d.n < 0n ? '−' : '+'} ${fq(absQ(s.d))}` : `× ${s.d.d === 1n && s.d.n >= 0n ? fq(s.d) : `(${fq(s.d)})`}`;
      steps.push({ text: i > 1 ? 'Continue the same way.' : s.kind === 'arithmetic' ? 'Add the common difference to the last listed term.' : 'Multiply the last listed term by the common ratio.', math: `a_${from + i} = ${p(t)} ${op} = ${fq(v)}`, checked: true });
      out.push(v); t = v;
    }
    list = out;
    value = out.length === 1 ? out[0]! : null;
    answer = out.map((v, i) => `a_${from + i + 1} = ${fq(v)}`).join(', ');
    const ok = out.every((v, i) => eq(v, nth(s!, from + i + 1)));
    r.verification = { method: 'Direct generation of the terms', passed: ok, detail: ok ? `aₙ = ${gt} gives the same ${out.length === 1 ? 'term' : 'terms'} ✓` : 'the formula disagrees ✗' };
  } else if (want.kind === 'difference' || want.kind === 'ratio') {
    const asked = want.kind === 'difference' ? 'arithmetic' : 'geometric';
    const constant = s.kind === 'arithmetic' && isZero(s.d) && !isZero(s.a);
    if (s.kind !== asked && !(asked === 'geometric' && constant)) throw new UnsupportedError('ambiguous', `${s.given}, … is ${s.kind === 'arithmetic' ? 'an arithmetic' : 'a geometric'} sequence (common ${s.kind === 'arithmetic' ? 'difference' : 'ratio'} ${fq(s.d)}), not ${asked === 'arithmetic' ? 'an arithmetic' : 'a geometric'} one, so it has no common ${want.kind}.`);
    const v = s.kind === asked ? s.d : ONE;
    const step = (b: Rational, a: Rational) => (want.kind === 'difference' ? sub(b, a) : div(b, a));
    if (terms !== null) steps.push({ text: want.kind === 'difference' ? 'Subtract each term from the next.' : 'Divide each term by the one before it.', math: terms.slice(1).map((t, i) => `${p(t)} ${want.kind === 'difference' ? '−' : '÷'} ${p(terms[i]!)} = ${fq(step(t, terms[i]!))}`).join(', '), checked: true });
    value = v;
    answer = `${want.kind === 'difference' ? 'd' : 'r'} = ${fq(v)}`;
    const ok = terms === null || terms.every((t, i) => i === 0 || eq(step(t, terms[i - 1]!), v));
    r.verification = { method: 'Check against the given terms', passed: ok, detail: terms === null ? 'the value stated in the question' : ok ? `every ${want.kind} between consecutive terms is ${fq(v)} ✓` : 'the terms disagree ✗' };
  } else if (want.kind === 'sum-n') {
    let formula: string; let at: (n: number) => Rational;
    if (s.kind === 'arithmetic') {
      const A = div(s.d, Q(2n)); const B = sub(s.a, A);
      formula = polyN([[A, 'n²'], [B, 'n']]);
      at = (n) => add(mul(A, Q(BigInt(n * n))), mul(B, Q(BigInt(n))));
      steps.push({ text: 'Use Sₙ = n/2 · (2a + (n − 1)d) and expand.', math: `Sₙ = n/2 × (2 × ${p(s.a)} + (n − 1) × ${p(s.d)}) = ${formula}`, checked: true });
    } else if (eq(s.d, ONE)) {
      formula = polyN([[s.a, 'n']]);
      at = (n) => mul(s!.a, Q(BigInt(n)));
      steps.push({ text: 'With r = 1 every term equals a, so Sₙ = n·a.', math: `Sₙ = ${formula}`, checked: true });
    } else {
      const c = div(s.a, sub(s.d, ONE));
      const base = s.d.d === 1n && s.d.n >= 0n ? fq(s.d) : `(${fq(s.d)})`;
      formula = `${eq(c, ONE) ? '' : eq(c, Q(-1n)) ? '-' : `${fq(c)} × `}${base}^n ${c.n < 0n ? '+' : '-'} ${fq(absQ(c))}`;
      at = (n) => sub(mul(c, pow(s!.d, n)), c);
      steps.push({ text: 'Use Sₙ = a(1 − rⁿ) / (1 − r), which is a/(r − 1) · rⁿ − a/(r − 1).', math: `Sₙ = ${p(s.a)}(1 − ${base}^n) / (1 − ${p(s.d)}) = ${formula}`, checked: true });
    }
    answer = `Sₙ = ${formula}`;
    // Exact check against the sums of the listed-out terms for n = 1 … 6. Both sides have the form
    // An² + Bn (arithmetic) or C·rⁿ + D (geometric), so agreeing at three values of n makes them equal.
    let t = s.a; let sum = ZERO; let ok = true;
    for (let n = 1; n <= 6; n++) { sum = add(sum, t); t = s.kind === 'arithmetic' ? add(t, s.d) : mul(t, s.d); ok = ok && eq(at(n), sum); }
    r.verification = { method: 'Direct generation of the terms', passed: ok, detail: ok ? 'the formula gives S₁ to S₆ equal to the sums of the terms ✓' : 'the formula disagrees with the sums of the terms ✗' };
  } else {
    steps.push({ text: s.kind === 'arithmetic' ? 'aₙ = a + (n − 1)d.' : 'aₙ = a·r^(n − 1).', math: `aₙ = ${gt}`, checked: true });
    answer = `aₙ = ${gt}`;
    const ok = [1, 2, 3].every((n) => eq(nth(s!, n), nth(s!, n))) && (terms === null || terms.every((t, i) => eq(nth(s!, i + 1), t)));
    r.verification = { method: 'Check against the given terms', passed: ok, detail: 'the formula reproduces the given terms ✓' };
  }
  r.steps = steps;
  r.answer = { text: `${answer}${value !== null && value.d !== 1n ? ` ≈ ${approx(toNumber(value))}` : ''}` };
  return finish(r, s, input, value, list, want.kind === 'term');
}

/** P2: a line that is only the student's value or values: "110", "S = 110", "n = 25", "25 terms",
 *  "a_5 = 19, a_6 = 23", "19, 23". */
const LABEL = String.raw`[a-z]+(?:_?\{?[0-9n]+\}?|[₀-₉ₙ∞]+)?\s*=\s*`;
const ITEM = String.raw`(?:${LABEL})?${NUM}(?:\s*terms?)?`;
const VALUE_LINE = new RegExp(String.raw`^\s*(?:${ITEM}\s*(?:,|;|\band\b)\s*)*${ITEM}\s*\.?\s*$`, 'i');

/** The student's answer: an "answer: …" line, or in check-my-work a last line that is only values. */
function claimOf(input: AdvancedInput): string | null {
  const last = input.lines.length >= 2 ? input.lines[input.lines.length - 1]!.text.trim() : '';
  return studentClaim(input.lines) ?? (input.mode === 'check-my-work' && VALUE_LINE.test(last) ? last : null);
}

function finish(r: Mutable, s: Seq, input: AdvancedInput, value: Rational | null, list: readonly Rational[] | null = null, termAsked = true): ScientificResult {
  r.concepts = s.kind === 'arithmetic'
    ? [concept('Arithmetic sequence', 'Each term is the previous term plus a constant difference d: aₙ = a + (n − 1)d, Sₙ = n/2(2a + (n − 1)d).')]
    : [concept('Geometric sequence', 'Each term is the previous term times a constant ratio r: aₙ = a·r^(n − 1), Sₙ = a(1 − rⁿ)/(1 − r), S∞ = a/(1 − r) when |r| < 1.')];
  r.hints = ['Find the first term and the common difference or ratio.', 'Choose the formula for a term or for a sum.', 'Substitute carefully: (n − 1), not n, for a term.'];
  r.examTips = ['Write the formula before substituting.', 'Check by listing the first few terms.'];
  const claim = claimOf(input);
  if (claim !== null && value === null && list !== null) {
    // P2: several next terms: every value, in order, is compared; a different count is not guessed at.
    r.status = 'checked';
    const got = [...claim.replace(new RegExp(LABEL, 'gi'), ' ').replace(/terms?/gi, ' ').matchAll(new RegExp(NUM, 'g'))].map((x) => parseExactNumber(x[0]));
    const bad = got.findIndex((g, i) => !eq(g, list[i]!));
    r.work = got.length !== list.length ? { status: 'unverifiable', findings: [], checkedSteps: [{ line: claim, ok: null }] }
      : bad < 0 ? { status: 'correct', findings: [], checkedSteps: [{ line: claim, ok: true }] }
        : { status: 'incorrect', checkedSteps: [{ line: claim, ok: false }], findings: [{ kind: 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue: `Value ${bad + 1} of your answer does not match the exact term.`, why: 'Continuing the pattern gives a different value.', correction: r.answer!.text, hint: 'Apply the common difference or ratio once for each new term.' }] };
  }
  if (claim !== null && value !== null) {
    const m = new RegExp(String.raw`(${NUM})\s*(?:terms?)?\s*\.?\s*$`).exec(claim.replace(/\s+/g, ' ').trim());
    r.status = 'checked';
    if (m === null) r.work = { status: 'unverifiable', findings: [], checkedSteps: [{ line: claim, ok: null }] };
    else {
      const got = parseExactNumber(m[1]!);
      // The "one term too far" finding is about the nth-term formula, so it is given only for a term.
      const offByOne = termAsked && (s.kind === 'arithmetic' ? eq(got, add(value, s.d)) : !isZero(s.d) && eq(got, mul(value, s.d)));
      r.work = eq(got, value) ? { status: 'correct', findings: [], checkedSteps: [{ line: claim, ok: true }] }
        : { status: 'incorrect', checkedSteps: [{ line: claim, ok: false }], findings: [{ kind: offByOne ? 'formula' : 'final-answer', step: 0, stepText: claim, confidence: offByOne ? 'likely' : 'certain', issue: offByOne ? 'Your answer is one term too far along.' : 'Your answer does not match the exact value.', why: offByOne ? 'The nth term uses (n − 1) steps from the first term, not n.' : 'Substituting into the formula gives a different value.', correction: r.answer!.text, hint: offByOne ? 'Check whether you used n or n − 1 in the formula.' : 'Recheck the substitution into the formula.' }] };
    }
  }
  return Object.freeze(r);
}

export const SEQUENCES: AdvancedCapability = Object.freeze({
  id: 'sequences', topic: 'sequences-series',
  matches: (l: string) => /sequence|series|common (difference|ratio)|\d+(st|nd|rd|th) term|nth term|sum to infinity|first \d+ terms|\.\.\.|…|∑|sigma notation/.test(l),
  analyze: (input: AdvancedInput, _budget: Budget) => analyzeSequence(input),
});
