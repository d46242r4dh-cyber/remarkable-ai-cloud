// Agent 3 (S6-F22): an independent exact recomputation of an arithmetic result. It is separate
// from the evaluator: values are kept as c·√r (rational c, rational r ≥ 0) and compared with the
// evaluator's value by their squares and signs, so agreement is exact and has no tolerance.
// Only +, −, ×, ÷, %, whole-number powers and square roots are covered; anything else gives null
// and the result keeps a floating-point check, labelled as numerical.
import { LIMITS } from './shared/limits.ts';
import type { Budget } from './shared/limits.ts';
import type { Node } from './parser.ts';
import type { Value } from './evaluate.ts';
import { Q, ONE, add, div, eq, isInteger, isZero, mul, neg, pow, sign } from './rational.ts';
import type { Rational } from './rational.ts';

/** c·√r with r ≥ 0. A rational value has r = 1. */
interface Root2 { readonly c: Rational; readonly r: Rational }

const isNil = (x: Root2) => isZero(x.c) || isZero(x.r);
const inv = (x: Root2): Root2 => ({ c: div(ONE, x.c), r: div(ONE, x.r) });

function power(x: Root2, k: number): Root2 {
  if (k < 0) return inv(power(x, -k));
  // (c√r)^k = c^k · r^⌊k/2⌋ · (√r if k is odd)
  const half = pow(x.r, Math.floor(k / 2));
  return k % 2 === 0 ? { c: mul(pow(x.c, k), half), r: ONE } : { c: mul(pow(x.c, k), half), r: x.r };
}

function walk(n: Node, budget: Budget, depth: number, vars: ReadonlyMap<string, Rational>): Root2 | null {
  budget.spend();
  if (depth > LIMITS.maxDepth) return null;
  switch (n.t) {
    case 'num': return { c: n.v, r: ONE };
    case 'var': { const q = vars.get(n.name); return q === undefined ? null : { c: q, r: ONE }; }
    case 'neg': { const a = walk(n.a, budget, depth + 1, vars); return a === null ? null : { c: neg(a.c), r: a.r }; }
    case 'pct': { const a = walk(n.a, budget, depth + 1, vars); return a === null ? null : { c: div(a.c, Q(100n)), r: a.r }; }
    case 'fn': {
      if (n.name !== 'sqrt') return null;
      const a = walk(n.a, budget, depth + 1, vars);
      return a === null || !eq(a.r, ONE) || sign(a.c) < 0 ? null : { c: ONE, r: a.c };
    }
    case 'bin': {
      const a = walk(n.a, budget, depth + 1, vars); const b = walk(n.b, budget, depth + 1, vars);
      if (a === null || b === null) return null;
      switch (n.op) {
        case '*': return { c: mul(a.c, b.c), r: mul(a.r, b.r) };
        case '/': return isNil(b) ? null : { c: div(a.c, b.c), r: div(a.r, b.r) };
        case '+': case '-': {
          const b2 = n.op === '-' ? { c: neg(b.c), r: b.r } : b;
          if (isNil(a)) return b2;
          if (isNil(b2)) return a;
          return eq(a.r, b2.r) ? { c: add(a.c, b2.c), r: a.r } : null;
        }
        case '^': {
          if (!eq(b.r, ONE) || !isInteger(b.c)) return null;
          const k = Number(b.c.n);
          if (Math.abs(k) > LIMITS.maxExponent || (k < 0 && isNil(a))) return null;
          return power(a, k);
        }
      }
    }
  }
  return null;
}

/**
 * True when an independent exact recomputation gives the evaluator's value; false when it gives a
 * different value; null when it does not apply (an approximate value, or an operation outside it).
 * `vars` gives exact values for variables (for example a piecewise function's input).
 */
export function exactRecheck(n: Node, v: Value, budget: Budget, vars: ReadonlyMap<string, Rational> = new Map()): boolean | null {
  if (v.kind === 'approx') return null;
  let x: Root2 | null;
  try { x = walk(n, budget, 0, vars); } catch { return null; }
  if (x === null) return null;
  const [vc, vr] = v.kind === 'exact' ? [v.q, ONE] : [v.coef, Q(v.rad)];
  const s1 = isNil(x) ? 0 : sign(x.c); const s2 = isZero(vc) ? 0 : sign(vc);
  return s1 === s2 && eq(mul(mul(x.c, x.c), x.r), mul(mul(vc, vc), vr));
}
