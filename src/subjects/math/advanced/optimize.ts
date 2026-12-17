// Agent 3 Batch 4: optimization of a polynomial in one variable, on all real numbers or on a
// closed interval [a, b]. Method: the extreme values of a polynomial on a closed interval occur at
// critical points (f′ = 0) or at the endpoints, so every candidate is evaluated exactly and compared.
// On all real numbers, the leading term decides whether a maximum or minimum exists at all.
// Word problems ("a farmer has 100 m of fencing") need a modelling step that is not performed
// here: they are refused with a request to write the function explicitly.
import { UnsupportedError } from '../shared/limits.ts';
import type { Budget } from '../shared/limits.ts';
import { baseResult } from '../shared/result.ts';
import type { ScientificResult, Step } from '../shared/result.ts';
import { printNode } from '../parser.ts';
import { polyFromNode, printPoly, variablesOf, uniCoefficients, polyFromUni, polyEval } from '../polynomial.ts';
import type { Poly } from '../polynomial.ts';
import { Q, formatRational, toNumber, mul, sign, sub as qsub } from '../rational.ts';
import type { Rational } from '../rational.ts';
import type { AdvancedCapability, AdvancedInput } from './common.ts';
import { parseExpr, parseExactNumber, concept, approx } from './common.ts';
import { realRoots } from './algebra.ts';

type Mutable = ReturnType<typeof baseResult>;

const WANT = /\b(maximi[sz]e|minimi[sz]e|maximum|minimum|largest (?:possible )?value|smallest (?:possible )?value|greatest value|least value)\b/;

interface Cand { readonly x: number; readonly xText: string; readonly exactX: Rational | null; readonly y: number; readonly yText: string; readonly exactY: Rational | null; readonly kind: 'critical point' | 'endpoint' }

function derivativePoly(p: Poly, v: string): Poly {
  const c = uniCoefficients(p, v);
  return polyFromUni(c.slice(1).map((a, i) => mul(a, Q(BigInt(i + 1), 1n))), v);
}

function readQuestion(text: string): { exprText: string; interval: [Rational, Rational] | null; want: 'max' | 'min' | 'both' } | null {
  const line = text.split('\n')[0]!.trim();
  const lower = line.toLowerCase();
  const want = /maximi[sz]e|maximum|largest|greatest/.test(lower) && /minimi[sz]e|minimum|smallest|least/.test(lower) ? 'both' : /maximi[sz]e|maximum|largest|greatest/.test(lower) ? 'max' : 'min';
  let interval: [Rational, Rational] | null = null;
  let t = line;
  const iv = /\s*(?:on|over|for|in)\s*(?:the\s+interval\s*)?\[\s*(-?\d+(?:\.\d+)?(?:\/\d+)?)\s*,\s*(-?\d+(?:\.\d+)?(?:\/\d+)?)\s*\]\s*[.?]?\s*$/i.exec(t)
    ?? /\s*(?:for|where|when)\s+(-?\d+(?:\.\d+)?(?:\/\d+)?)\s*(?:≤|<=)\s*[a-z]\s*(?:≤|<=)\s*(-?\d+(?:\.\d+)?(?:\/\d+)?)\s*[.?]?\s*$/i.exec(t);
  if (iv !== null) { interval = [parseExactNumber(iv[1]!), parseExactNumber(iv[2]!)]; t = t.slice(0, iv.index); }
  if (/\(\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*\)\s*[.?]?\s*$/.test(t)) throw new UnsupportedError('unsupported', 'Optimization on an open interval is not supported (a maximum or minimum may not exist there). Use a closed interval such as [0, 2].');
  t = t.replace(/^\s*(find|determine|calculate|what is)\s+/i, '').replace(/^\s*(the\s+)?(maximum|minimum|largest|smallest|greatest|least)(\s+(possible\s+)?value)?(\s+and\s+(the\s+)?(maximum|minimum)(\s+value)?)?\s+of\s+/i, '').replace(/^\s*(maximi[sz]e|minimi[sz]e)\s+/i, '');
  t = t.replace(/^\s*(?:f\s*\(\s*[a-z]\s*\)|y)\s*=\s*/i, '').replace(/[.?]\s*$/, '').trim();
  if (t.length === 0) return null;
  return { exprText: t, interval, want };
}

function optimizeTask(input: AdvancedInput, budget: Budget): ScientificResult | null {
  const q = readQuestion(input.text);
  if (q === null) return null;
  if (/^-?\d+(\.\d+)?\s*(,\s*-?\d+(\.\d+)?\s*)+$/.test(q.exprText)) return null; // a data list: statistics
  let node; try { node = parseExpr(q.exprText); } catch {
    throw new UnsupportedError('unsupported', 'Optimization word problems need a modelling step that is not supported. Write the quantity to optimize as a function of one variable, for example "Maximize x(10 - x)" or "Maximize x^3 - 3x on [0, 2]".');
  }
  let p: Poly;
  try { p = polyFromNode(node, budget); } catch { throw new UnsupportedError('unsupported', 'Optimization is supported for polynomials in one variable.'); }
  const vs = variablesOf(p);
  if (vs.length !== 1) throw new UnsupportedError('unsupported', vs.length === 0 ? 'The expression has no variable, so there is nothing to optimize.' : 'Optimization is supported for functions of one variable only.');
  const v = vs[0]!;
  const coeffs = uniCoefficients(p, v);
  const deg = coeffs.length - 1;
  if (deg > 6) throw new UnsupportedError('unsupported', 'Optimization is supported for polynomials of degree at most 6.');
  const dp = derivativePoly(p, v);
  const steps: Step[] = [{ text: `Differentiate.`, math: `f′(${v}) = ${printPoly(dp, [v])}` }];
  const crit = deg <= 1 ? [] : realRoots(dp, v, budget);
  steps.push({ text: 'Critical points: solve f′ = 0.', math: crit.length === 0 ? 'no real critical points' : crit.map((c) => `${v} = ${c.text}`).join(', ') });
  const fval = (x: number) => coeffs.reduceRight((acc, c) => acc * x + toNumber(c), 0);
  const value = (x: number, ex: Rational | null): { y: number; text: string; exact: Rational | null } => {
    if (ex !== null) { const y = polyEval(p, new Map([[v, ex]])); return { y: toNumber(y), text: formatRational(y), exact: y }; }
    const y = fval(x); return { y, text: approx(y), exact: null };
  };
  const cands: Cand[] = [];
  const lo = q.interval?.[0]; const hi = q.interval?.[1];
  if (lo !== undefined && hi !== undefined && sign(qsub(hi, lo)) <= 0) throw new UnsupportedError('ambiguous', 'The interval must be written [a, b] with a < b.');
  for (const c of crit) {
    if (lo !== undefined && hi !== undefined && (c.x < toNumber(lo) - 1e-12 || c.x > toNumber(hi) + 1e-12)) continue;
    const y = value(c.x, c.exact);
    cands.push({ x: c.x, xText: c.text, exactX: c.exact, y: y.y, yText: y.text, exactY: y.exact, kind: 'critical point' });
  }
  if (lo !== undefined && hi !== undefined) {
    for (const e of [lo, hi]) { const y = value(toNumber(e), e); cands.push({ x: toNumber(e), xText: formatRational(e), exactX: e, y: y.y, yText: y.text, exactY: y.exact, kind: 'endpoint' }); }
  }
  steps.push({ text: q.interval === null ? 'Evaluate f at each critical point.' : 'Evaluate f at each critical point inside the interval and at both endpoints.', math: cands.length === 0 ? 'no candidates' : cands.map((c) => `f(${c.xText}) = ${c.yText} (${c.kind})`).join('; '), checked: true });
  // Existence on all real numbers: the leading term decides.
  const lead = coeffs[deg]!;
  const unboundedAbove = q.interval === null && (deg % 2 === 1 || (deg >= 1 && sign(lead) > 0));
  const unboundedBelow = q.interval === null && (deg % 2 === 1 || (deg >= 1 && sign(lead) < 0));
  if (q.interval === null) steps.push({ text: 'On all real numbers, the leading term decides the end behaviour.', math: `leading term ${formatRational(lead)}${v}^${deg}: ${unboundedAbove ? 'f → +∞ in at least one direction (no maximum)' : 'f → −∞ in both directions'}${unboundedBelow ? '; f → −∞ in at least one direction (no minimum)' : ''}` });
  const best = (dir: 1 | -1) => cands.reduce<Cand | null>((b, c) => (b === null || dir * (c.y - b.y) > 1e-12 ? c : b), null);
  const describe = (dir: 1 | -1): string => {
    const name = dir === 1 ? 'maximum' : 'minimum';
    if (dir === 1 ? unboundedAbove : unboundedBelow) return `no ${name}: f is not bounded ${dir === 1 ? 'above' : 'below'} (f → ${dir === 1 ? '+' : '−'}∞)`;
    const b = best(dir);
    if (b === null) return `no ${name}`;
    const ties = cands.filter((c) => Math.abs(c.y - b.y) <= 1e-12 && c !== b);
    return `${name} value ${b.yText} at ${[b, ...ties].map((c) => `${v} = ${c.xText}`).join(' and ')}`;
  };
  const r: Mutable = baseResult('mathematics', 'optimization');
  r.interpretation = `${q.want === 'max' ? 'Maximize' : q.want === 'min' ? 'Minimize' : 'Find the maximum and minimum of'} f(${v}) = ${printNode(node)}${q.interval === null ? ' over all real numbers' : ` on [${formatRational(lo!)}, ${formatRational(hi!)}]`}`;
  const parts = q.want === 'both' ? [describe(1), describe(-1)] : [describe(q.want === 'max' ? 1 : -1)];
  r.answer = { text: parts.join('; '), ...(cands.some((c) => c.exactY === null) ? { approximate: 'some candidate values are irrational and shown rounded' } : {}) };
  r.steps = steps;
  // Independent check: a dense sample of f never beats the reported extreme value.
  const a = lo !== undefined ? toNumber(lo) : Math.min(-10, ...cands.map((c) => c.x - 10));
  const bnd = hi !== undefined ? toNumber(hi) : Math.max(10, ...cands.map((c) => c.x + 10));
  let ok = true;
  for (const dir of q.want === 'both' ? [1, -1] as const : [q.want === 'max' ? 1 : -1] as const) {
    if (dir === 1 ? unboundedAbove : unboundedBelow) {
      // "Not bounded": far from the origin, f exceeds (in the stated direction) every candidate value.
      const far = Math.max(dir * fval(1e4), dir * fval(-1e4));
      ok = ok && cands.every((c) => far > dir * c.y); continue;
    }
    const b = best(dir); if (b === null) continue;
    for (let i = 0; i <= 2000; i++) { const x = a + (bnd - a) * i / 2000; if (dir * (fval(x) - b.y) > 1e-9 * Math.max(1, Math.abs(b.y))) { ok = false; break; } }
  }
  const allExact = cands.every((c) => c.exactY !== null);
  r.verification = { method: allExact ? 'Exact values at every critical point and endpoint compared, cross-checked by a 2001-point sample scan' : 'Values at every critical point and endpoint compared in floating point, cross-checked by a 2001-point sample scan', passed: ok, detail: ok ? `no sampled value on [${Number(a.toPrecision(6))}, ${Number(bnd.toPrecision(6))}] beats the reported value ✓` : 'a sampled value beats the reported extreme value ✗' };
  r.concepts = [concept('Extreme values', 'On a closed interval a continuous function has a maximum and a minimum, found at a critical point (f′ = 0) or at an endpoint.'), concept('End behaviour', 'On all real numbers a polynomial has a global maximum only if its degree is even and its leading coefficient is negative.')];
  r.hints = ['Differentiate and solve f′(x) = 0.', q.interval === null ? 'Does f go to +∞ or −∞ as x grows? Then a maximum (or minimum) may not exist.' : 'Evaluate f at each critical point in the interval and at both endpoints.', 'Compare the values: the largest is the maximum, the smallest the minimum.'];
  r.examTips = ['State both the extreme value and where it occurs.', 'On a closed interval, never forget the endpoints.'];
  return Object.freeze(r);
}

export const OPTIMIZATION: AdvancedCapability = Object.freeze({
  id: 'optimization', topic: 'calculus',
  matches: (l: string) => WANT.test(l) && !/\b(mean|median|mode|data|list|stationary|turning|critical)\b/.test(l),
  analyze: (input: AdvancedInput, budget: Budget) => optimizeTask(input, budget),
});

