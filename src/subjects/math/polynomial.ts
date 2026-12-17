// Agent 3: multivariate polynomials with exact rational coefficients.
// Used for simplification, expansion, equation solving and step checking.
import { LIMITS, LimitError, UnsupportedError } from './shared/limits.ts';
import type { Budget } from './shared/limits.ts';
import { Q, ZERO, ONE, add, sub, mul, div, neg, isZero, isInteger, sign, formatRational, eq } from './rational.ts';
import type { Rational } from './rational.ts';
import type { Node } from './parser.ts';
import { evaluate } from './evaluate.ts';

/** Sorted [variable, exponent] pairs; [] is the constant monomial. */
export type Monomial = readonly (readonly [string, number])[];
export interface Term { readonly mono: Monomial; readonly c: Rational }
/** Keyed by monomial key. Zero coefficients are never stored. */
export type Poly = ReadonlyMap<string, Term>;

export function monoKey(m: Monomial): string { return m.map(([v, e]) => `${v}^${e}`).join('*'); }
export function monoDegree(m: Monomial): number { return m.reduce((s, [, e]) => s + e, 0); }

function checkSize(p: Map<string, Term>): Map<string, Term> {
  if (p.size > LIMITS.maxTerms) throw new LimitError('maxTerms', 'The expanded polynomial has more terms than the supported limit.');
  for (const t of p.values()) {
    if (monoDegree(t.mono) > LIMITS.maxDegree) throw new LimitError('maxDegree', `Polynomials of degree above ${LIMITS.maxDegree} are outside the supported range.`);
  }
  return p;
}

function put(p: Map<string, Term>, mono: Monomial, c: Rational): void {
  const k = monoKey(mono);
  const prev = p.get(k);
  const nc = prev === undefined ? c : add(prev.c, c);
  if (isZero(nc)) p.delete(k); else p.set(k, { mono, c: nc });
}

export function polyConst(c: Rational): Poly { const p = new Map<string, Term>(); if (!isZero(c)) p.set('', { mono: [], c }); return p; }
export function polyVar(v: string): Poly { return new Map([[monoKey([[v, 1]]), { mono: [[v, 1]] as Monomial, c: ONE }]]); }
export const POLY_ZERO: Poly = new Map();

export function polyAdd(a: Poly, b: Poly): Poly {
  const p = new Map(a);
  for (const t of b.values()) put(p, t.mono, t.c);
  return checkSize(p);
}
export function polyScale(a: Poly, k: Rational): Poly {
  const p = new Map<string, Term>();
  if (isZero(k)) return p;
  for (const [key, t] of a) p.set(key, { mono: t.mono, c: mul(t.c, k) });
  return p;
}
export function polyNeg(a: Poly): Poly { return polyScale(a, Q(-1n)); }
export function polySub(a: Poly, b: Poly): Poly { return polyAdd(a, polyNeg(b)); }

function monoMul(a: Monomial, b: Monomial): Monomial {
  const m = new Map<string, number>(a);
  for (const [v, e] of b) m.set(v, (m.get(v) ?? 0) + e);
  return [...m.entries()].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
}

export function polyMul(a: Poly, b: Poly, budget: Budget): Poly {
  const p = new Map<string, Term>();
  budget.spend(a.size * b.size + 1);
  for (const x of a.values()) for (const y of b.values()) put(p, monoMul(x.mono, y.mono), mul(x.c, y.c));
  return checkSize(p);
}

export function polyPow(a: Poly, k: number, budget: Budget): Poly {
  if (k > LIMITS.maxDegree && a.size > 0 && !isConstant(a)) throw new LimitError('maxDegree', `Polynomials of degree above ${LIMITS.maxDegree} are outside the supported range.`);
  let r: Poly = polyConst(ONE);
  for (let i = 0; i < k; i++) r = polyMul(r, a, budget);
  return r;
}

export function isConstant(p: Poly): boolean { return p.size === 0 || (p.size === 1 && p.has('')); }
export function constantOf(p: Poly): Rational { return p.get('')?.c ?? ZERO; }
export function polyIsZero(p: Poly): boolean { return p.size === 0; }
export function polyEquals(a: Poly, b: Poly): boolean {
  if (a.size !== b.size) return false;
  for (const [k, t] of a) { const u = b.get(k); if (u === undefined || !eq(u.c, t.c)) return false; }
  return true;
}
export function variablesOf(p: Poly): string[] {
  const s = new Set<string>();
  for (const t of p.values()) for (const [v] of t.mono) s.add(v);
  return [...s].sort();
}
export function degreeIn(p: Poly, v: string): number {
  let d = 0;
  for (const t of p.values()) for (const [x, e] of t.mono) if (x === v && e > d) d = e;
  return d;
}
export function totalDegree(p: Poly): number { let d = 0; for (const t of p.values()) d = Math.max(d, monoDegree(t.mono)); return d; }

/** Coefficients of a polynomial in one variable only: index = power. */
export function uniCoefficients(p: Poly, v: string): Rational[] {
  const vars = variablesOf(p);
  if (vars.some((x) => x !== v)) throw new UnsupportedError('unsupported', 'Expected a polynomial in one variable.');
  const c: Rational[] = Array.from({ length: degreeIn(p, v) + 1 }, () => ZERO);
  for (const t of p.values()) c[t.mono.length === 0 ? 0 : t.mono[0]![1]] = t.c;
  return c;
}
export function polyFromUni(coeffs: readonly Rational[], v: string): Poly {
  const p = new Map<string, Term>();
  coeffs.forEach((c, i) => { if (!isZero(c)) put(p, i === 0 ? [] : [[v, i]], c); });
  return p;
}

/** Split p into coefficient polynomials of v: p = Σ coeff[i] · v^i. */
export function coefficientsIn(p: Poly, v: string): Poly[] {
  const out: Map<string, Term>[] = Array.from({ length: degreeIn(p, v) + 1 }, () => new Map());
  for (const t of p.values()) {
    const e = t.mono.find(([x]) => x === v)?.[1] ?? 0;
    const rest = t.mono.filter(([x]) => x !== v);
    put(out[e]!, rest, t.c);
  }
  return out;
}

export function polyEval(p: Poly, values: ReadonlyMap<string, Rational>): Rational {
  let s = ZERO;
  for (const t of p.values()) {
    let m = t.c;
    for (const [v, e] of t.mono) {
      const x = values.get(v);
      if (x === undefined) throw new UnsupportedError('unsupported', `No value for ${v}.`);
      for (let i = 0; i < e; i++) m = mul(m, x);
    }
    s = add(s, m);
  }
  return s;
}

/** Substitute v := q (another polynomial). */
export function polySubstitute(p: Poly, v: string, q: Poly, budget: Budget): Poly {
  let r: Poly = POLY_ZERO;
  const coeffs = coefficientsIn(p, v);
  coeffs.forEach((c, i) => { r = polyAdd(r, polyMul(c, polyPow(q, i, budget), budget)); });
  return r;
}

/** Univariate long division by a non-zero divisor in v. */
export function polyDivide(a: Poly, b: Poly, v: string, budget: Budget): { quotient: Poly; remainder: Poly } {
  const n = uniCoefficients(a, v);
  const d = uniCoefficients(b, v);
  while (d.length > 0 && isZero(d[d.length - 1]!)) d.pop();
  if (d.length === 0) throw new UnsupportedError('unsupported', 'Division by the zero polynomial is undefined.');
  const q: Rational[] = Array.from({ length: Math.max(n.length - d.length + 1, 1) }, () => ZERO);
  const r = [...n];
  for (let i = n.length - d.length; i >= 0; i--) {
    budget.spend(d.length);
    const f = div(r[i + d.length - 1]!, d[d.length - 1]!);
    q[i] = f;
    for (let j = 0; j < d.length; j++) r[i + j] = sub(r[i + j]!, mul(f, d[j]!));
  }
  return { quotient: polyFromUni(q, v), remainder: polyFromUni(r.slice(0, d.length - 1), v) };
}

/** Convert a syntax tree into a polynomial. Throws UnsupportedError for non-polynomial input. */
export function polyFromNode(n: Node, budget: Budget, consts?: ReadonlyMap<string, Rational>): Poly {
  budget.spend();
  switch (n.t) {
    case 'num': return polyConst(n.v);
    case 'var': { const c = consts?.get(n.name); return c !== undefined ? polyConst(c) : polyVar(n.name); }
    case 'neg': return polyNeg(polyFromNode(n.a, budget, consts));
    case 'pct': return polyScale(polyFromNode(n.a, budget, consts), Q(1n, 100n));
    case 'bin': {
      const a = polyFromNode(n.a, budget, consts);
      if (n.op === '^') {
        const e = polyFromNode(n.b, budget, consts);
        if (!isConstant(e)) throw new UnsupportedError('unsupported', 'Variable exponents are not supported in algebra yet.');
        const k = constantOf(e);
        if (!isInteger(k) || sign(k) < 0) {
          if (isConstant(a)) return numericConstant(n, budget, consts);
          throw new UnsupportedError('unsupported', 'Only whole-number powers of variables are supported in algebra.');
        }
        if (k.n > BigInt(LIMITS.maxDegree) && !isConstant(a)) throw new LimitError('maxDegree', `Polynomials of degree above ${LIMITS.maxDegree} are outside the supported range.`);
        if (isConstant(a)) return numericConstant(n, budget, consts);
        return polyPow(a, Number(k.n), budget);
      }
      const b = polyFromNode(n.b, budget, consts);
      if (n.op === '+') return polyAdd(a, b);
      if (n.op === '-') return polySub(a, b);
      if (n.op === '*') return polyMul(a, b, budget);
      if (!isConstant(b)) throw new UnsupportedError('unsupported', 'Division by an expression containing a variable (a rational expression) is not supported yet.');
      if (polyIsZero(b)) throw new UnsupportedError('unsupported', 'Division by zero is undefined.');
      return polyScale(a, div(ONE, constantOf(b)));
    }
    default:
      return numericConstant(n, budget, consts);
  }
}

function hasVariable(n: Node, consts?: ReadonlyMap<string, Rational>): boolean {
  if (n.t === 'var') return consts?.has(n.name) !== true;
  if ('a' in n && hasVariable(n.a, consts)) return true;
  return n.t === 'bin' && hasVariable(n.b, consts);
}

function numericConstant(n: Node, budget: Budget, consts?: ReadonlyMap<string, Rational>): Poly {
  if (hasVariable(n, consts)) throw new UnsupportedError('unsupported', 'Functions of variables (such as √x or sin x) are not supported in algebraic simplification yet.');
  const vars = new Map([...(consts ?? new Map<string, Rational>())].map(([k, q]) => [k, { kind: 'exact' as const, q }]));
  const v = evaluate(n, { budget, vars });
  if (v.kind !== 'exact') throw new UnsupportedError('unsupported', 'Irrational coefficients are not supported in algebraic simplification yet.');
  return polyConst(v.q);
}

// ---------- printing ----------

function compareTerms(a: Term, b: Term, order: readonly string[]): number {
  const da = monoDegree(a.mono); const db = monoDegree(b.mono);
  if (da !== db) return db - da;
  for (const v of order) {
    const ea = a.mono.find(([x]) => x === v)?.[1] ?? 0;
    const eb = b.mono.find(([x]) => x === v)?.[1] ?? 0;
    if (ea !== eb) return eb - ea;
  }
  return 0;
}

export function printMonomial(m: Monomial): string { return m.map(([v, e]) => (e === 1 ? v : `${v}^${e}`)).join(''); }

function coefText(c: Rational, hasMono: boolean): string {
  if (!hasMono) return formatRational(c);
  if (eq(c, ONE)) return '';
  if (isInteger(c)) return formatRational(c);
  return `(${formatRational(c)})`;
}

/** "x^2 - 3x - 10", "(5/6)x", "0". Terms by total degree, then variable order. */
export function printPoly(p: Poly, order?: readonly string[]): string {
  if (p.size === 0) return '0';
  const vars = order ?? variablesOf(p);
  const terms = [...p.values()].sort((a, b) => compareTerms(a, b, vars));
  let out = '';
  terms.forEach((t, i) => {
    const negative = sign(t.c) < 0;
    const body = `${coefText(negative ? neg(t.c) : t.c, t.mono.length > 0)}${printMonomial(t.mono)}`;
    out += i === 0 ? (negative ? `-${body}` : body) : negative ? ` - ${body}` : ` + ${body}`;
  });
  return out;
}

/** True when the expression contains no division by a variable, roots of variables, etc. */
export function isPolynomialNode(n: Node, budget: Budget): boolean {
  try { polyFromNode(n, budget); return true; } catch (e) { if (e instanceof UnsupportedError) return false; throw e; }
}
