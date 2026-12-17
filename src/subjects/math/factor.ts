// Agent 3: factoring over the rational numbers (greatest common factor, rational roots,
// homogeneous two-variable forms, difference of squares). Every result is verified by expansion.
import type { Budget } from './shared/limits.ts';
import { Q, ONE, ZERO, mul, div, neg, isZero, isInteger, sign, formatRational, eq } from './rational.ts';
import type { Rational } from './rational.ts';
import type { Poly, Term, Monomial } from './polynomial.ts';
import { polyConst, polyMul, polyScale, polyEquals, printPoly, variablesOf, uniCoefficients, polyFromUni, totalDegree, monoDegree, monoKey, printMonomial, isConstant } from './polynomial.ts';
import { isqrt } from './evaluate.ts';

export interface Factor { readonly poly: Poly; readonly multiplicity: number }
export interface Factorization {
  readonly constant: Rational;
  readonly monomial: Monomial;
  readonly factors: readonly Factor[];
  readonly text: string;
  /** False when a part may still factor further but no supported method applies. */
  readonly complete: boolean;
  /** True when the product of the factors was expanded and matched the input exactly. */
  readonly verified: boolean;
  readonly steps: readonly string[];
}

const DIVISOR_LIMIT = 1_000_000_000n;

function absB(x: bigint): bigint { return x < 0n ? -x : x; }
function gcdB(a: bigint, b: bigint): bigint { a = absB(a); b = absB(b); while (b !== 0n) [a, b] = [b, a % b]; return a; }
function lcmB(a: bigint, b: bigint): bigint { return (a / gcdB(a, b)) * b; }

function divisors(n: bigint, budget: Budget): bigint[] | null {
  n = absB(n);
  if (n === 0n || n > DIVISOR_LIMIT) return null;
  const out: bigint[] = [];
  for (let d = 1n; d * d <= n; d++) {
    budget.spend();
    if (n % d === 0n) { out.push(d); if (d * d !== n) out.push(n / d); }
  }
  return out;
}

function leadingTerm(p: Poly): Term {
  const vars = variablesOf(p);
  return [...p.values()].sort((a, b) => {
    const d = monoDegree(b.mono) - monoDegree(a.mono);
    if (d !== 0) return d;
    for (const v of vars) {
      const ea = a.mono.find(([x]) => x === v)?.[1] ?? 0; const eb = b.mono.find(([x]) => x === v)?.[1] ?? 0;
      if (ea !== eb) return eb - ea;
    }
    return 0;
  })[0]!;
}

/** Greatest common factor: positive-or-sign-fixing rational content and the common monomial. */
function gcfOf(p: Poly): { content: Rational; mono: Monomial } {
  let g = 0n; let l = 1n;
  for (const t of p.values()) { g = gcdB(g, t.c.n); l = lcmB(l, t.c.d); }
  let content = Q(g, l);
  if (sign(leadingTerm(p).c) < 0) content = neg(content);
  const vars = variablesOf(p);
  const mono: [string, number][] = [];
  for (const v of vars) {
    let m = Infinity;
    for (const t of p.values()) m = Math.min(m, t.mono.find(([x]) => x === v)?.[1] ?? 0);
    if (m > 0) mono.push([v, m]);
  }
  return { content, mono };
}

function divideByGcf(p: Poly, content: Rational, mono: Monomial): Poly {
  const out = new Map<string, Term>();
  for (const t of p.values()) {
    const m: [string, number][] = [];
    for (const [v, e] of t.mono) { const r = e - (mono.find(([x]) => x === v)?.[1] ?? 0); if (r > 0) m.push([v, r]); }
    out.set(monoKey(m), { mono: m, c: div(t.c, content) });
  }
  return out;
}

interface LinearRoot { readonly p: bigint; readonly q: bigint } // factor (q·x - p), root p/q

/** Integer coefficients (ascending) → rational-root linear factors and the leftover. */
function rationalRootSplit(c: bigint[], budget: Budget, steps: string[], v: string): { roots: LinearRoot[]; rest: bigint[]; complete: boolean } {
  const roots: LinearRoot[] = [];
  let cur = [...c];
  let complete = true;
  while (cur.length > 2) {
    const a0 = cur[0]!; const an = cur[cur.length - 1]!;
    if (a0 === 0n) { roots.push({ p: 0n, q: 1n }); cur = cur.slice(1); continue; }
    const ps = divisors(a0, budget); const qs = divisors(an, budget);
    if (ps === null || qs === null) { complete = false; break; }
    // Agent 7 F-2: every (p, q) pair is charged, so a constant with many divisors (735134400 has
    // 1,344) reaches the budget's clock and abort checks instead of running uncharged. The sort
    // key is computed once per candidate; the order is the same as before.
    const cands: { p: bigint; q: bigint; v: number }[] = [];
    for (const q of qs) for (const p of ps) {
      budget.spend();
      if (gcdB(p, q) === 1n) { const v = Number(p) / Number(q); cands.push({ p, q, v }, { p: -p, q, v: -v }); }
    }
    cands.sort((x, y) => Math.abs(x.v) - Math.abs(y.v) || y.v - x.v);
    let found: LinearRoot | null = null;
    for (const r of cands) {
      budget.spend(cur.length);
      // Horner: Σ c_i (p/q)^i · q^n = 0 ⇔ Σ c_i p^i q^(n-i) = 0
      let s = 0n; const n = cur.length - 1;
      for (let i = n; i >= 0; i--) s = s * r.p + cur[i]! * r.q ** BigInt(n - i); // Σ c_i p^i q^(n-i)
      if (s === 0n) { found = r; break; }
    }
    if (found === null) break;
    steps.push(`Test ${v} = ${formatRational(Q(found.p, found.q))}: it makes the polynomial zero, so (${linearText(found, v)}) is a factor.`);
    roots.push(found);
    // synthetic division of cur by (q x - p): integer result (Gauss's lemma).
    const n = cur.length - 1;
    const out: bigint[] = new Array<bigint>(n).fill(0n);
    let carry = cur[n]!;
    for (let i = n - 1; i >= 0; i--) {
      out[i] = carry / found.q;
      carry = cur[i]! + out[i]! * found.p;
    }
    cur = out;
  }
  if (cur.length - 1 >= 4) complete = false;
  if (cur.length === 2) { roots.push({ p: -cur[0]!, q: cur[1]! }); cur = [1n]; }
  return { roots, rest: cur, complete };
}

function linearText(r: LinearRoot, v: string): string {
  const q = r.q < 0n ? -r.q : r.q; const p = r.q < 0n ? -r.p : r.p;
  const lead = q === 1n ? v : `${q}${v}`;
  if (p === 0n) return lead;
  return p > 0n ? `${lead} - ${p}` : `${lead} + ${-p}`;
}

function linearPoly(r: LinearRoot, v: string): Poly {
  const q = r.q < 0n ? -r.q : r.q; const p = r.q < 0n ? -r.p : r.p;
  return polyFromUni([Q(-p), Q(q)], v);
}

/** Homogenize a univariate factor in x to total degree k with y. */
function homogenize(f: Poly, x: string, y: string): Poly {
  const c = uniCoefficients(f, x);
  const k = c.length - 1;
  const out = new Map<string, Term>();
  c.forEach((ci, i) => {
    if (isZero(ci)) return;
    const m: [string, number][] = [];
    if (i > 0) m.push([x, i]);
    if (k - i > 0) m.push([y, k - i]);
    m.sort(([a], [b]) => (a < b ? -1 : 1));
    out.set(monoKey(m), { mono: m, c: ci });
  });
  return out;
}

function isHomogeneous(p: Poly): boolean {
  const d = totalDegree(p);
  return [...p.values()].every((t) => monoDegree(t.mono) === d);
}

function squareRootTerm(t: Term): Term | null {
  if (sign(t.c) <= 0 && !isZero(t.c)) return null;
  const rn = isqrt(t.c.n); const rd = isqrt(t.c.d);
  if (rn * rn !== t.c.n || rd * rd !== t.c.d) return null;
  if (t.mono.some(([, e]) => e % 2 !== 0)) return null;
  return { mono: t.mono.map(([v, e]) => [v, e / 2] as const), c: Q(rn, rd) };
}

function factorRest(rest: Poly, budget: Budget, steps: string[]): { factors: Factor[]; constant: Rational; complete: boolean } {
  const vars = variablesOf(rest);
  if (isConstant(rest)) return { factors: [], constant: rest.get('')?.c ?? ZERO, complete: true };
  if (vars.length === 1 || (vars.length === 2 && isHomogeneous(rest))) {
    const x = vars[0]!; const y = vars[1];
    let uni: Poly = rest;
    if (y !== undefined) {
      const m = new Map<string, Term>();
      for (const t of rest.values()) { const e = t.mono.find(([v]) => v === x)?.[1] ?? 0; m.set(monoKey(e > 0 ? [[x, e]] : []), { mono: e > 0 ? [[x, e]] : [], c: t.c }); }
      uni = m;
      steps.push(`Every term has the same total degree, so treat it as a polynomial in ${x} with ${y} = 1, factor, then restore ${y}.`);
    }
    const coeffs = uniCoefficients(uni, x);
    let l = 1n;
    for (const c of coeffs) l = lcmB(l, c.d);
    const ints = coeffs.map((c) => (c.n * l) / c.d);
    const split = rationalRootSplit(ints, budget, steps, x);
    let constant = Q(1n, l);
    const factors: Factor[] = [];
    const sorted = [...split.roots].sort((a, b) => {
      const qa = absB(a.q); const qb = absB(b.q);
      if (qa !== qb) return qa < qb ? -1 : 1;
      const ra = Math.abs(Number(a.p) / Number(a.q)); const rb = Math.abs(Number(b.p) / Number(b.q));
      if (ra !== rb) return ra - rb;
      return Number(b.p) / Number(b.q) - Number(a.p) / Number(a.q);
    });
    for (const r of sorted) {
      let lin = linearPoly(r, x);
      if (y !== undefined) lin = homogenize(lin, x, y);
      const prev = factors.find((f) => polyEquals(f.poly, lin));
      if (prev !== undefined) factors[factors.indexOf(prev)] = { poly: prev.poly, multiplicity: prev.multiplicity + 1 };
      else factors.push({ poly: lin, multiplicity: 1 });
    }
    // Normalize so the factors' leading coefficients are positive; sign goes to the constant.
    let leftover = polyFromUni(split.rest.map((c) => Q(c)), x);
    if (split.rest.length > 1) {
      if (split.rest.length === 3) steps.push(`${printPoly(y !== undefined ? homogenize(leftover, x, y) : leftover)} has no rational roots, so it cannot be factored further over the rational numbers.`);
      if (y !== undefined) leftover = homogenize(leftover, x, y);
      factors.push({ poly: leftover, multiplicity: 1 });
    } else constant = mul(constant, Q(split.rest[0] ?? 1n));
    if (y !== undefined) {
      // Missing powers of y when the x-degree is below the total degree.
      const dx = coeffs.length - 1; const dt = totalDegree(rest);
      if (dt > dx) factors.unshift({ poly: new Map([[monoKey([[y, 1]]), { mono: [[y, 1]], c: ONE }]]), multiplicity: dt - dx });
    }
    // Sign correction from linear factors with q < 0 is already applied by linearPoly; recompute constant exactly below.
    return { factors, constant, complete: split.complete };
  }
  // Difference of two squares: A² - B².
  const terms = [...rest.values()];
  if (terms.length === 2) {
    const pos = terms.find((t) => sign(t.c) > 0); const negT = terms.find((t) => sign(t.c) < 0);
    if (pos !== undefined && negT !== undefined) {
      const a = squareRootTerm(pos); const b = squareRootTerm({ mono: negT.mono, c: neg(negT.c) });
      if (a !== null && b !== null) {
        const A = new Map([[monoKey(a.mono), a]]); const B = new Map([[monoKey(b.mono), b]]);
        steps.push(`This is a difference of two squares: (${printPoly(A)})² - (${printPoly(B)})² = (A - B)(A + B).`);
        const minus = new Map(A); const pb = [...B.values()][0]!; minus.set(monoKey(pb.mono), { mono: pb.mono, c: neg(pb.c) });
        const plus = new Map(A); plus.set(monoKey(pb.mono), pb);
        return { factors: [{ poly: minus, multiplicity: 1 }, { poly: plus, multiplicity: 1 }], constant: ONE, complete: true };
      }
    }
  }
  steps.push('No further factorization was found with the supported methods (common factor, rational roots, difference of squares, homogeneous forms).');
  return { factors: [{ poly: rest, multiplicity: 1 }], constant: ONE, complete: false };
}

function factorText(constant: Rational, mono: Monomial, factors: readonly Factor[]): string {
  const parts = factors.map((f) => {
    const t = printPoly(f.poly);
    const single = f.poly.size === 1 && [...f.poly.values()][0]!.mono.length > 0 && eq([...f.poly.values()][0]!.c, ONE);
    const base = single ? t : `(${t})`;
    return f.multiplicity > 1 ? (single ? `${t}^${f.multiplicity}` : `${base}^${f.multiplicity}`) : base;
  });
  const monoText = printMonomial(mono);
  let c = '';
  if (eq(constant, Q(-1n))) c = '-';
  else if (!eq(constant, ONE)) c = isInteger(constant) ? formatRational(constant) : `(${formatRational(constant)})`;
  const body = monoText + parts.join('');
  if (factors.length === 1 && factors[0]!.multiplicity === 1 && monoText === '' && c === '') return printPoly(factors[0]!.poly);
  return `${c}${body}`;
}

/** Factor a polynomial over the rationals, with steps, and verify by expansion. */
export function factorPolynomial(p: Poly, budget: Budget): Factorization {
  const steps: string[] = [];
  if (isConstant(p)) {
    const c = p.get('')?.c ?? ZERO;
    return { constant: c, monomial: [], factors: [], text: formatRational(c), complete: true, verified: true, steps: ['A constant has no variable factors.'] };
  }
  const { content, mono } = gcfOf(p);
  const rest = divideByGcf(p, content, mono);
  const gcfText = `${eq(content, ONE) ? '' : eq(content, Q(-1n)) ? '-' : formatRational(content)}${printMonomial(mono)}`;
  if (gcfText !== '' && gcfText !== '-') steps.push(`Take out the greatest common factor ${gcfText}: ${gcfText}(${printPoly(rest)}).`);
  else if (gcfText === '-') steps.push(`Take out a factor of -1: -(${printPoly(rest)}).`);
  const r = factorRest(rest, budget, steps);
  // Recompute the constant exactly so that the product equals p.
  let product: Poly = polyConst(ONE);
  for (const f of r.factors) for (let i = 0; i < f.multiplicity; i++) product = polyMul(product, f.poly, budget);
  product = polyMul(product, new Map([[monoKey(mono), { mono, c: ONE }]]), budget);
  const lt = leadingTerm(p); const lp = product.get(monoKey(lt.mono));
  const constant = lp === undefined ? mul(content, r.constant) : div(lt.c, lp.c);
  const verified = polyEquals(polyScale(product, constant), p);
  const text = factorText(constant, mono, r.factors);
  if (verified) steps.push(`Check by expanding: ${text} = ${printPoly(p)}. ✓`);
  if (r.factors.length === 1 && r.factors[0]!.multiplicity === 1 && mono.length === 0 && eq(constant, ONE) && r.complete && !steps.some((s) => s.includes('cannot be factored'))) {
    steps.push(`${printPoly(p)} cannot be factored further over the rational numbers.`);
  }
  return { constant, monomial: mono, factors: r.factors, text, complete: r.complete, verified, steps };
}
