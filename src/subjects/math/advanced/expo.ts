// Agent 3: exponential and logarithmic functions. Exact evaluation of log_b(x) when x is a
// rational power of b; exponential equations k·b^(linear) + m = c (exact by common base when
// possible, otherwise by logarithms with an approximation); logarithmic equations built from
// log laws, with the domain (argument > 0) checked for every candidate.
import { LIMITS, ScienceDomainError, UnsupportedError } from '../shared/limits.ts';
import type { Budget } from '../shared/limits.ts';
import { baseResult } from '../shared/result.ts';
import type { ScientificResult, Step } from '../shared/result.ts';
import type { Node } from '../parser.ts';
import { printNode } from '../parser.ts';
import { Q, add, sub, mul, div, pow, eq, isZero, isInteger, toNumber, formatRational, ONE, ZERO } from '../rational.ts';
import type { Rational } from '../rational.ts';
import { vpow, exact as exactValue } from '../evaluate.ts';
import { polyFromNode, polySub, polyMul, polyPow, polyConst, polyScale, printPoly, uniCoefficients, variablesOf, isConstant, constantOf, degreeIn } from '../polynomial.ts';
import type { Poly } from '../polynomial.ts';
import type { AdvancedCapability, AdvancedInput } from './common.ts';
import { fnum, parseExpr, parseExactNumber, approx, concept, studentClaim, answerClaim, writtenTolerance } from './common.ts';
import { realRoots, claimRoots } from './algebra.ts';
import type { Root } from './algebra.ts';

type Mutable = ReturnType<typeof baseResult>;
type Base = Rational | 'e';
const fq = formatRational;
const MAX_LOG_TERMS = 4;

// ---------- text normalisation ----------

/** Canonical log notation: log_b(arg). Handles LaTeX \log_{b}, "log base b of x", "log_b x". */
export function normalizeLogs(s: string): string {
  return s
    // A braced base ends at its brace: \log_{2}8 is log_2 8, never log_28.
    .replace(/\\log_\{([0-9.]+|e)\}/g, 'log_$1 ')
    .replace(/\\log_\{?([0-9.]+|e)\}?/g, 'log_$1')
    .replace(/\\ln\b/g, 'ln').replace(/\\log\b/g, 'log')
    .replace(/log\s+base\s+([0-9.]+)\s+of\s+\(?([^\s()=,]+)\)?/gi, 'log_$1($2)')
    .replace(/log_\{([0-9.]+|e)\}/g, 'log_$1 ')
    .replace(/(log_(?:[0-9.]+|e)|ln|log)\s+([0-9.]+(?:\/[0-9]+)?|[a-z])(?![\w(])/g, '$1($2)')
    .replace(/[₀₁₂₃₄₅₆₇₈₉]+/g, (m) => `_${[...m].map((c) => '₀₁₂₃₄₅₆₇₈₉'.indexOf(c)).join('')}`)
    .replace(/log__/g, 'log_');
}

interface LogTerm { readonly base: Base; readonly arg: string; readonly start: number; readonly end: number }

function scanLogs(s: string): LogTerm[] {
  const out: LogTerm[] = [];
  const re = /(log_([0-9.]+|e)|ln|log)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    let depth = 1; let i = re.lastIndex;
    for (; i < s.length && depth > 0; i++) { if (s[i] === '(') depth++; else if (s[i] === ')') depth--; }
    if (depth !== 0) throw new UnsupportedError('parse', 'Unbalanced brackets in a logarithm.');
    const base: Base = m[1] === 'ln' || m[2] === 'e' ? 'e' : m[1] === 'log' ? Q(10n) : parseExactNumber(m[2]!);
    out.push({ base, arg: s.slice(re.lastIndex, i - 1), start: m.index, end: i });
    re.lastIndex = i;
    if (out.length > MAX_LOG_TERMS * 2) throw new UnsupportedError('unsupported', 'Too many logarithms in one equation.');
  }
  return out;
}

/** Replace log_b(A) by ln(A)/ln(b) so the restricted parser can evaluate it. */
export function logsToParser(s: string): string {
  const terms = scanLogs(s);
  let out = ''; let last = 0;
  for (const t of terms) {
    const inner = logsToParser(t.arg);
    out += s.slice(last, t.start) + (t.base === 'e' ? `ln(${inner})` : eq(t.base, Q(10n)) ? `log(${inner})` : `(ln(${inner})/ln(${fq(t.base)}))`);
    last = t.end;
  }
  return out + s.slice(last);
}

const baseText = (b: Base) => (b === 'e' ? 'ln' : eq(b, Q(10n)) ? 'log' : `log_${fq(b)}`);
const baseNum = (b: Base) => (b === 'e' ? Math.E : toNumber(b));

function checkBase(b: Base): void {
  if (b === 'e') return;
  if (b.n <= 0n || eq(b, ONE)) throw new ScienceDomainError('domain', 'A logarithm base must be positive and not equal to 1.');
}

/** k with b^k = x exactly (k = p/q, q ≤ 6), or null. */
export function exactLog(b: Rational, x: Rational): Rational | null {
  if (x.n <= 0n || b.n <= 0n || eq(b, ONE)) return null;
  const k = Math.log(toNumber(x)) / Math.log(toNumber(b));
  if (!Number.isFinite(k)) return null;
  for (let q = 1; q <= 6; q++) {
    const p = Math.round(k * q);
    if (Math.abs(p) > LIMITS.maxExponent || Math.abs(k * q - p) > 1e-6) continue;
    try { if (eq(pow(b, p), pow(x, q))) return Q(BigInt(p), BigInt(q)); } catch { /* too large */ }
  }
  return null;
}

// ---------- evaluate a logarithm ----------

function evaluateLogTask(text: string, input: AdvancedInput): ScientificResult | null {
  const terms = scanLogs(text);
  if (terms.length !== 1) return null;
  const t0 = terms[0]!;
  const rest = (text.slice(0, t0.start) + text.slice(t0.end)).replace(/^\s*(evaluate|find|calculate|simplify|work out|what is)\s*/i, '').replace(/[?.=\s]+$/, '').trim();
  if (rest.length > 0) return null;
  let x: Rational; try { x = parseExactNumber(t0.arg.replace(/\s/g, '')); } catch { return null; }
  checkBase(t0.base);
  const r: Mutable = baseResult('mathematics', 'logarithm');
  r.interpretation = `Evaluate ${baseText(t0.base)}(${fq(x)})`;
  if (x.n <= 0n) throw new ScienceDomainError('domain', `${baseText(t0.base)}(${fq(x)}) is undefined: a logarithm is only defined for positive arguments.`);
  const k = t0.base === 'e' ? (eq(x, ONE) ? ZERO : null) : exactLog(t0.base, x);
  if (k !== null) {
    r.steps = [{ text: `Ask: to what power must ${t0.base === 'e' ? 'e' : fq(t0.base)} be raised to give ${fq(x)}?`, math: `${t0.base === 'e' ? 'e' : fq(t0.base)}^(${fq(k)}) = ${fq(x)}`, checked: true }];
    r.answer = { text: `${baseText(t0.base)}(${fq(x)}) = ${fq(k)}` };
    // Label audit: the power is computed (by the evaluator's exact power), not assumed.
    let back: Rational | null = null;
    if (t0.base === 'e') back = isZero(k) ? ONE : null;
    else { try { const v = vpow(exactValue(t0.base), exactValue(k)); back = v.kind === 'exact' ? v.q : null; } catch { back = null; } }
    const ok = back !== null && eq(back, x);
    r.verification = { method: 'Exact power', passed: ok, detail: ok ? `${t0.base === 'e' ? 'e' : fq(t0.base)}^(${fq(k)}) = ${fq(x)} exactly ✓` : `${t0.base === 'e' ? 'e' : fq(t0.base)}^(${fq(k)}) could not be confirmed to equal ${fq(x)} ✗` };
  } else {
    const v = Math.log(toNumber(x)) / Math.log(baseNum(t0.base));
    r.steps = [
      { text: `${fq(x)} is not a rational power of ${t0.base === 'e' ? 'e' : fq(t0.base)}, so the exact value stays in logarithm form.`, math: `${baseText(t0.base)}(${fq(x)})` },
      ...(t0.base === 'e' ? [] : [{ text: 'Use the change-of-base formula to approximate.', math: `ln(${fq(x)})/ln(${fq(t0.base)}) ≈ ${approx(v)}` }]),
    ];
    r.answer = { text: `${baseText(t0.base)}(${fq(x)}) ≈ ${approx(v)}`, approximate: `${approx(v, 10)} (decimal approximation)` };
    r.verification = { method: 'Floating point', passed: Math.abs(baseNum(t0.base) ** v - toNumber(x)) < 1e-9 * Math.max(1, toNumber(x)), detail: `${t0.base === 'e' ? 'e' : fq(t0.base)}^${approx(v)} ≈ ${fq(x)}` };
  }
  r.concepts = [concept('Logarithm', 'log_b(x) = k means b^k = x. It is defined only for x > 0, b > 0 and b ≠ 1.')];
  r.hints = ['Rewrite the logarithm as a power question.', 'Write the argument as a power of the base if you can.'];
  r.examTips = ['log_b(b^k) = k; change of base: log_b(x) = ln(x)/ln(b).'];
  // P2: the student's value is checked: exactly against an exact logarithm, or to the decimal places
  // written. Before, no answer to "Evaluate log_2(8)" was checked, even "Answer: 4".
  const claim = answerClaim(input);
  if (claim !== null) {
    const t = claim.replace(/^.*=\s*/, '').replace(/[.\s]+$/, '').replace(/−/g, '-').replace(/\s+/g, '');
    const num = k !== null ? toNumber(k) : Math.log(toNumber(x)) / Math.log(baseNum(t0.base));
    let ok: boolean | null;
    try { const q = parseExactNumber(t); ok = k !== null && !/\.\d/.test(t) ? eq(q, k) : Math.abs(toNumber(q) - num) <= writtenTolerance(t); } catch { ok = null; }
    r.status = 'checked';
    r.work = ok === null ? { status: 'unverifiable', findings: [], checkedSteps: [{ line: claim, ok: null }] }
      : ok ? { status: 'correct', findings: [], checkedSteps: [{ line: claim, ok: true }] }
        : { status: 'incorrect', checkedSteps: [{ line: claim, ok: false }], findings: [{ kind: 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue: 'Your value of the logarithm is incorrect.', why: `${t0.base === 'e' ? 'e' : fq(t0.base)} raised to your value does not give ${fq(x)}.`, correction: r.answer!.text, hint: r.hints[0]! }] };
  }
  return Object.freeze(r);
}

// ---------- exponential equations ----------

interface ExpSide { readonly k: Rational; readonly b: Base | null; readonly E: Poly | null; readonly m: Rational }

function linearIn(p: Poly, v: string): [Rational, Rational] {
  if (variablesOf(p).some((w) => w !== v) || degreeIn(p, v) > 1) throw new UnsupportedError('unsupported', 'Only exponents that are linear in one variable are supported.');
  const c = uniCoefficients(p, v);
  return [c[1] ?? ZERO, c[0] ?? ZERO];
}

function hasVar(n: Node): boolean { return n.t === 'var' ? true : n.t === 'bin' ? hasVar(n.a) || hasVar(n.b) : 'a' in n ? hasVar(n.a) : false; }
function constQ(n: Node, budget: Budget): Rational | null { if (hasVar(n)) return null; try { const p = polyFromNode(n, budget); return isConstant(p) ? constantOf(p) : null; } catch { return null; } }

/** side = k·b^E + m (or a constant). */
function expSide(n: Node, budget: Budget): ExpSide | null {
  const c = constQ(n, budget);
  if (c !== null) return { k: ZERO, b: null, E: null, m: c };
  if (n.t === 'bin' && n.op === '^' && !hasVar(n.a) && hasVar(n.b)) {
    const b: Base | null = n.a.t === 'const' && n.a.name === 'e' ? 'e' : constQ(n.a, budget);
    if (b === null) return null;
    return { k: ONE, b, E: polyFromNode(n.b, budget), m: ZERO };
  }
  if (n.t === 'neg') { const s = expSide(n.a, budget); return s && { ...s, k: Q(-s.k.n, s.k.d), m: Q(-s.m.n, s.m.d) }; }
  if (n.t === 'bin' && (n.op === '*' || n.op === '/')) {
    const ca = constQ(n.a, budget); const cb = constQ(n.b, budget);
    if (n.op === '*' && ca !== null) { const s = expSide(n.b, budget); return s && s.m.n === 0n ? { ...s, k: mul(ca, s.k) } : null; }
    if (cb !== null && !isZero(cb)) { const s = expSide(n.a, budget); return s && s.m.n === 0n ? { ...s, k: n.op === '*' ? mul(s.k, cb) : div(s.k, cb) } : null; }
    return null;
  }
  if (n.t === 'bin' && (n.op === '+' || n.op === '-')) {
    const ca = constQ(n.a, budget); const cb = constQ(n.b, budget);
    if (cb !== null) { const s = expSide(n.a, budget); return s && { ...s, m: n.op === '+' ? add(s.m, cb) : sub(s.m, cb) }; }
    if (ca !== null) { const s = expSide(n.b, budget); if (s === null) return null; return n.op === '+' ? { ...s, m: add(s.m, ca) } : { ...s, k: Q(-s.k.n, s.k.d), m: sub(ca, s.m) }; }
  }
  return null;
}

/** Smallest integer g ≥ 2 with b = g^j (j integer, possibly negative), or null. */
function asPowerOf(b: Rational, g: bigint): number | null { return exactLog(Q(g), b) !== null && isInteger(exactLog(Q(g), b)!) ? Number(exactLog(Q(g), b)!.n) : null; }

function commonBase(bases: readonly Rational[]): bigint | null {
  for (let g = 2n; g <= 64n; g++) if (bases.every((b) => asPowerOf(b, g) !== null)) return g;
  return null;
}

function exponentialTask(input: AdvancedInput, L: Node, R: Node, budget: Budget): ScientificResult | null {
  let a = expSide(L, budget); let b = expSide(R, budget);
  if (a === null || b === null) {
    if (hasExpVar(L) || hasExpVar(R)) throw new UnsupportedError('unsupported', 'Only exponential equations of the form k·b^(linear) + m = c, or with one exponential on each side, are supported (not, for example, quadratics in 2^x).');
    return null;
  }
  if (a.b === null && b.b === null) return null;
  if (a.b === null) [a, b] = [b, a];
  const vars = variablesOf(a.E!).concat(b.E === null ? [] : variablesOf(b.E));
  const v = vars[0] ?? 'x';
  for (const s of [a, b]) if (s.b !== null && s.b !== 'e' && (s.b.n <= 0n || eq(s.b, ONE))) throw new UnsupportedError('unsupported', 'The base of an exponential must be positive and not 1.');
  const [a1, b1] = linearIn(a.E!, v);
  const steps: Step[] = [];
  const show = (s: ExpSide) => s.b === null ? fq(s.m) : `${eq(s.k, ONE) ? '' : `${fq(s.k)} × `}${s.b === 'e' ? 'e' : fq(s.b)}^(${printPoly(s.E!, [v])})${isZero(s.m) ? '' : ` ${s.m.n < 0n ? '-' : '+'} ${fq(Q(s.m.n < 0n ? -s.m.n : s.m.n, s.m.d))}`}`;
  const r: Mutable = baseResult('mathematics', 'exponential-equation');
  r.interpretation = `Solve ${printNode(L)} = ${printNode(R)}`;
  r.concepts = [concept('Exponential equation', 'Write both sides as powers of the same base and equate the exponents, or take logarithms of both sides.'), concept('Range of b^x', 'For b > 0, b^x is always positive, so b^x = (negative or zero) has no solution.')];
  r.hints = ['Isolate the power first.', 'Can both sides be written as powers of the same number?', 'If not, take logarithms of both sides.'];
  r.examTips = ['Give the exact answer (in logarithm form) before the decimal approximation.'];
  let roots: Root[] = [];
  if (b.b === null) {
    const rhs = div(sub(b.m, a.m), a.k);
    steps.push({ text: 'Isolate the exponential.', math: `${a.b === 'e' ? 'e' : fq(a.b!)}^(${printPoly(a.E!, [v])}) = ${fq(rhs)}` });
    if (rhs.n <= 0n) {
      steps.push({ text: 'A positive base raised to any real power is positive, so it can never equal this value.', math: `${fq(rhs)} ≤ 0`, checked: true });
      r.steps = steps; r.answer = { text: 'no real solution' };
      r.verification = { method: 'Range argument', passed: true, detail: 'b^x > 0 for every real x' };
      return claimRoots(r, input, [], v);
    }
    const k = a.b === 'e' ? (eq(rhs, ONE) ? ZERO : null) : exactLog(a.b!, rhs);
    if (k !== null) {
      steps.push({ text: `Write the right-hand side as a power of ${a.b === 'e' ? 'e' : fq(a.b!)} and equate exponents.`, math: `${printPoly(a.E!, [v])} = ${fq(k)}` });
      const x = div(sub(k, b1), a1);
      steps.push({ text: `Solve for ${v}.`, math: `${v} = ${fq(x)}`, checked: true });
      roots = [{ x: toNumber(x), text: fq(x), exact: x }];
    } else {
      const logT = `${baseText(a.b!)}(${fq(rhs)})`;
      const val = Math.log(toNumber(rhs)) / Math.log(baseNum(a.b!));
      steps.push({ text: 'Take logarithms of both sides.', math: `${printPoly(a.E!, [v])} = ${logT}${a.b === 'e' ? '' : ` = ln(${fq(rhs)})/ln(${fq(a.b!)})`}` });
      const exactText = eq(a1, ONE) && isZero(b1) ? logT : eq(a1, ONE) ? `${logT} ${b1.n < 0n ? '+' : '-'} ${fq(Q(b1.n < 0n ? -b1.n : b1.n, b1.d))}` : `(${logT}${isZero(b1) ? '' : ` ${b1.n < 0n ? '+' : '-'} ${fq(Q(b1.n < 0n ? -b1.n : b1.n, b1.d))}`})/${fq(a1)}`;
      const x = (val - toNumber(b1)) / toNumber(a1);
      steps.push({ text: `Solve for ${v}.`, math: `${v} = ${exactText} ≈ ${approx(x)}`, checked: true });
      roots = [{ x, text: `${exactText} ≈ ${approx(x)}`, exact: null }];
      r.answer = { text: `${v} = ${exactText} ≈ ${approx(x)}`, approximate: `${approx(x, 10)} (decimal approximation)` };
    }
  } else {
    if (!isZero(a.m) || !isZero(b.m)) throw new UnsupportedError('unsupported', 'With an exponential on each side, additional constant terms are not supported.');
    const [a2, b2] = linearIn(b.E!, v);
    steps.push({ text: 'Exponentials appear on both sides.', math: `${show(a)} = ${show(b)}` });
    const g = a.b !== 'e' && b.b !== 'e' ? commonBase([a.b!, b.b!, ...(eq(a.k, ONE) ? [] : [a.k]), ...(eq(b.k, ONE) ? [] : [b.k])].filter((q) => !eq(q, ONE))) : null;
    if (g !== null) {
      const j = (q: Rational) => (eq(q, ONE) ? 0 : asPowerOf(q, g)!);
      const ja = j(a.b as Rational); const jb = j(b.b as Rational); const ka = j(a.k); const kb = j(b.k);
      steps.push({ text: `Write everything as a power of ${g}.`, math: `${g}^(${ja}(${printPoly(a.E!, [v])})${ka === 0 ? '' : ` + ${ka}`}) = ${g}^(${jb}(${printPoly(b.E!, [v])})${kb === 0 ? '' : ` + ${kb}`})` });
      // ja(a1 x + b1) + ka = jb(a2 x + b2) + kb
      const A = sub(mul(Q(BigInt(ja)), a1), mul(Q(BigInt(jb)), a2));
      const B = sub(add(mul(Q(BigInt(jb)), b2), Q(BigInt(kb))), add(mul(Q(BigInt(ja)), b1), Q(BigInt(ka))));
      steps.push({ text: 'Equate the exponents and solve the linear equation.', math: `${fq(A)}${v} = ${fq(B)}` });
      if (isZero(A)) { r.steps = steps; r.answer = { text: isZero(B) ? `every real ${v} is a solution` : 'no solution' }; r.verification = { method: 'Exponent comparison', passed: true, detail: 'the exponents are parallel linear expressions' }; return Object.freeze(r); }
      const x = div(B, A);
      steps.push({ text: `Solve for ${v}.`, math: `${v} = ${fq(x)}`, checked: true });
      roots = [{ x: toNumber(x), text: fq(x), exact: x }];
    } else {
      const la = Math.log(baseNum(a.b!)); const lb = Math.log(baseNum(b.b!));
      steps.push({ text: 'Take natural logarithms of both sides and use ln(k·b^E) = ln(k) + E·ln(b).', math: `ln(${fq(a.k)}) + (${printPoly(a.E!, [v])})ln(${a.b === 'e' ? 'e' : fq(a.b!)}) = ln(${fq(b.k)}) + (${printPoly(b.E!, [v])})ln(${b.b === 'e' ? 'e' : fq(b.b!)})` });
      if (a.k.n <= 0n || b.k.n <= 0n) throw new UnsupportedError('unsupported', 'Negative coefficients in front of both exponentials are not supported.');
      const den = toNumber(a1) * la - toNumber(a2) * lb;
      if (Math.abs(den) < 1e-14) throw new UnsupportedError('unsupported', 'The exponents cancel; this equation has no unique solution.');
      const x = (Math.log(toNumber(b.k)) - Math.log(toNumber(a.k)) + toNumber(b2) * lb - toNumber(b1) * la) / den;
      steps.push({ text: `Collect the ${v}-terms and solve.`, math: `${v} ≈ ${approx(x)}`, checked: true });
      roots = [{ x, text: `≈ ${approx(x)}`, exact: null }];
      r.answer = { text: `${v} ≈ ${approx(x)}`, approximate: `${approx(x, 10)} (decimal approximation)` };
    }
  }
  r.steps = steps;
  if (r.answer === undefined) r.answer = { text: roots.map((x) => `${v} = ${x.text}`).join(' or ') };
  const ok = roots.every((x) => { const l = fnum(L, new Map([[v, x.x]])); const rr = fnum(R, new Map([[v, x.x]])); return Math.abs(l - rr) <= 1e-7 * Math.max(1, Math.abs(l)); });
  r.verification = { method: 'Substitution', passed: ok, detail: ok ? 'the solution satisfies the original equation ✓' : 'substitution does not confirm the solution' };
  return claimRoots(r, input, roots, v);
}

function hasExpVar(n: Node): boolean { return n.t === 'bin' && n.op === '^' && hasVar(n.b) ? true : n.t === 'bin' ? hasExpVar(n.a) || hasExpVar(n.b) : 'a' in n ? hasExpVar(n.a) : false; }

// ---------- logarithmic equations ----------

const PLACEHOLDERS = ['g', 'h', 'j', 'k', 'm', 'n', 'p', 'q', 'r', 's', 'u', 'w'];

function logEquationTask(input: AdvancedInput, eqText: string, budget: Budget): ScientificResult | null {
  const [lt, rt, ...extra] = eqText.split('=');
  if (rt === undefined || extra.length > 0) return null;
  const all = scanLogs(eqText);
  if (all.length === 0) return null;
  if (all.length > MAX_LOG_TERMS) throw new UnsupportedError('unsupported', `At most ${MAX_LOG_TERMS} logarithms are supported in one equation.`);
  const free = PLACEHOLDERS.filter((c) => !new RegExp(`\\b${c}\\b|${c}(?=[^a-z])`).test(eqText.replace(/log|ln/g, '')));
  const termsBySide = [lt!, rt].map((side) => {
    const ts = scanLogs(side); let out = ''; let last = 0; const items: { ph: string; t: LogTerm }[] = [];
    for (const t of ts) { const ph = free.shift(); if (ph === undefined) throw new UnsupportedError('unsupported', 'Too many logarithms.'); out += `${side.slice(last, t.start)}(${ph})`; last = t.end; items.push({ ph, t }); }
    return { text: out + side.slice(last), items };
  });
  const items = termsBySide.flatMap((s) => s.items);
  const base = items[0]!.t.base;
  checkBase(base);
  if (items.some((i) => (i.t.base === 'e') !== (base === 'e') || (i.t.base !== 'e' && base !== 'e' && !eq(i.t.base, base)))) throw new UnsupportedError('unsupported', 'Logarithms with different bases are not supported in one equation; use the change-of-base formula first.');
  let P: Poly;
  try { P = polySub(polyFromNode(parseExpr(termsBySide[0]!.text), budget), polyFromNode(parseExpr(termsBySide[1]!.text), budget)); } catch { throw new UnsupportedError('unsupported', 'Only sums and differences of logarithms (with whole-number multiples) and constants are supported.'); }
  const phs = new Set(items.map((i) => i.ph));
  const coef = new Map<string, number>();
  let C = ZERO;
  for (const t of P.values()) {
    if (t.mono.length === 0) { C = Q(-t.c.n, t.c.d); continue; }
    if (t.mono.length !== 1 || t.mono[0]![1] !== 1 || !phs.has(t.mono[0]![0]) || !isInteger(t.c) || Math.abs(Number(t.c.n)) > 4) throw new UnsupportedError('unsupported', 'Only whole-number multiples of logarithms plus constants are supported (the variable must appear only inside logarithms).');
    coef.set(t.mono[0]![0], Number(t.c.n));
  }
  if (coef.size === 0) return null;
  const argPolys = new Map(items.map((i) => [i.ph, polyFromNode(parseExpr(logsToParser(i.t.arg)), budget)] as const));
  const v = [...new Set([...argPolys.values()].flatMap((p) => variablesOf(p)))];
  if (v.length !== 1) throw new UnsupportedError('unsupported', v.length === 0 ? 'No variable appears inside the logarithms.' : 'Only one variable is supported.');
  const x = v[0]!;
  let N: Poly = polyConst(ONE); let D: Poly = polyConst(ONE);
  for (const [ph, c] of coef) { const p = polyPow(argPolys.get(ph)!, Math.abs(c), budget); if (c > 0) N = polyMul(N, p, budget); else D = polyMul(D, p, budget); }
  const bT = base === 'e' ? 'e' : fq(base);
  const steps: Step[] = [
    { text: 'Domain: every logarithm needs a positive argument.', math: items.map((i) => `${printPoly(argPolys.get(i.ph)!, [x])} > 0`).join(', ') },
  ];
  if (coef.size > 1 || [...coef.values()].some((c) => c !== 1)) steps.push({ text: 'Combine using the log laws: log A + log B = log(AB), log A − log B = log(A/B), n·log A = log(Aⁿ).', math: `${baseText(base)}(${isConstant(D) ? printPoly(N, [x]) : `(${printPoly(N, [x])})/(${printPoly(D, [x])})`}) = ${fq(C)}` });
  let cands: Root[];
  const r: Mutable = baseResult('mathematics', 'logarithmic-equation');
  r.interpretation = `Solve ${eqText.trim()}`;
  if (base === 'e' && !isZero(C)) {
    if (!(isConstant(D) && degreeIn(N, x) === 1)) throw new UnsupportedError('unsupported', 'With natural logarithms equal to a non-zero constant, only a single linear argument is supported.');
    const [a1, b1] = linearIn(N, x);
    steps.push({ text: 'Rewrite in exponential form.', math: `${printPoly(N, [x])} = e^(${fq(C)})` });
    const val = (Math.exp(toNumber(C)) - toNumber(b1)) / toNumber(a1);
    const ex = `${eq(a1, ONE) ? '' : '('}e^(${fq(C)})${isZero(b1) ? '' : ` ${b1.n < 0n ? '+' : '-'} ${fq(Q(b1.n < 0n ? -b1.n : b1.n, b1.d))}`}${eq(a1, ONE) ? '' : `)/${fq(a1)}`}`;
    cands = [{ x: val, text: `${ex} ≈ ${approx(val)}`, exact: null }];
    steps.push({ text: `Solve for ${x}.`, math: `${x} = ${ex} ≈ ${approx(val)}` });
  } else {
    let B: Rational;
    if (base === 'e') B = ONE;
    else if (isInteger(C) && Math.abs(Number(C.n)) <= LIMITS.maxExponent) B = pow(base, Number(C.n));
    else throw new UnsupportedError('unsupported', 'The constant must be a whole number so the exponential form is exact.');
    steps.push({ text: 'Rewrite in exponential form.', math: `${isConstant(D) ? printPoly(N, [x]) : `(${printPoly(N, [x])})/(${printPoly(D, [x])})`} = ${bT}^${fq(C)} = ${fq(B)}` });
    const poly = polySub(N, polyScale(D, B));
    if (degreeIn(poly, x) > LIMITS.maxDegree) throw new UnsupportedError('unsupported', 'The resulting polynomial is of too high a degree.');
    steps.push({ text: 'Solve the resulting polynomial equation.', math: `${printPoly(poly, [x])} = 0` });
    cands = realRoots(poly, x, budget);
  }
  const inDomain = (c: Root) => [...argPolys.values()].every((p) => uniCoefficients(p, x).reduceRight((acc, q) => acc * c.x + toNumber(q), 0) > 1e-12);
  const good = cands.filter(inDomain); const bad = cands.filter((c) => !inDomain(c));
  steps.push({ text: 'Check each candidate against the domain.', math: cands.length === 0 ? 'no candidates' : cands.map((c) => `${x} = ${c.text} ${inDomain(c) ? '✓' : '✗ (a logarithm argument would not be positive)'}`).join('; '), checked: true });
  r.steps = steps;
  r.answer = r.answer ?? { text: good.length === 0 ? 'no solution' : good.map((c) => `${x} = ${c.text}`).join(' or '), approximate: good.some((c) => c.exact === null && /≈/.test(c.text)) || undefined };
  if (bad.length > 0) r.notices = [`Rejected (outside the domain of the logarithm): ${bad.map((c) => `${x} = ${c.text}`).join(', ')}.`];
  const lhsN = parseExpr(logsToParser(lt!)); const rhsN = parseExpr(logsToParser(rt));
  const ok = good.every((c) => Math.abs(fnum(lhsN, new Map([[x, c.x]])) - fnum(rhsN, new Map([[x, c.x]]))) < 1e-7);
  // Batch 4: the check is a floating-point comparison (logarithms are rarely exact), and is named as such.
  r.verification = { method: 'Substitution into the original equation in floating point (tolerance 1e-7)', passed: ok, detail: good.length === 0 ? 'no candidate is in the domain' : `each solution satisfies the original equation ${ok ? '✓' : '✗'}` };
  r.concepts = [concept('Logarithm laws', 'log(AB) = log A + log B; log(A/B) = log A − log B; log(Aⁿ) = n·log A — valid only where A and B are positive.'), concept('Domain', 'Combining logarithms can widen the domain, so candidates must be checked in the original equation.')];
  r.hints = ['Write down the domain first: every argument must be positive.', 'Combine the logarithms into one.', 'Convert log_b(A) = c into A = b^c.'];
  r.examTips = ['Reject any solution that makes a logarithm argument zero or negative.'];
  return claimRoots(r, input, good, x);
}

// ---------- capability ----------

function equationBody(line: string): string {
  const t = line.includes(':') ? line.slice(line.lastIndexOf(':') + 1) : line;
  return t.replace(/^\s*(solve|find|evaluate|calculate|simplify|work out|what is)\b\s*(the\s+)?(equation\s+)?/i, '').replace(/\s+for\s+[a-z]\s*$/i, '').replace(/[?.]\s*$/, '').trim();
}

export const EXPONENTIAL: AdvancedCapability = Object.freeze({
  id: 'exponential', topic: 'exponential-logarithmic',
  matches: (l: string) => /log|\bln\b|\bln\(|\\ln|\^\s*[({]?\s*-?\d*\.?\d*\s*[a-z]|e\^/.test(l),
  analyze: (input: AdvancedInput, budget: Budget) => {
    const first = normalizeLogs(input.text.split('\n')[0]!);
    if (/\b(log|ln)\b/.test(first) && /\b(expand|condense|single logarithm|write as a single)\b/i.test(first)) throw new UnsupportedError('unsupported', 'Expanding or condensing logarithmic expressions is not supported yet; solving log equations and evaluating logarithms are.');
    const body = equationBody(first);
    const hasLog = /(log(_[0-9.]+|_e)?|ln)\s*\(/.test(body);
    if (!body.includes('=')) return hasLog ? evaluateLogTask(body, input) : null;
    if (hasLog) return logEquationTask(input, body, budget);
    const [l, r, ...rest] = body.split('=');
    if (rest.length > 0 || r === undefined) return null;
    let L: Node; let R: Node; try { L = parseExpr(l!); R = parseExpr(r); } catch { return null; }
    if (!hasExpVar(L) && !hasExpVar(R)) return null;
    return exponentialTask(input, L, R, budget);
  },
});
