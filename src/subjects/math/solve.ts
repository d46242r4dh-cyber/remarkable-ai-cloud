// Agent 3: equation solving (linear, quadratic, polynomial with rational roots, literal
// rearrangement) and systems of linear equations, each with steps and exact verification.
import { LIMITS, LimitError, UnsupportedError } from './shared/limits.ts';
import type { Budget } from './shared/limits.ts';
import type { Alternative, Step } from './shared/result.ts';
import { Q, ZERO, ONE, add, sub, mul, div, neg, isZero, sign, cmp, formatRational, eq, toNumber } from './rational.ts';
import type { Rational } from './rational.ts';
import type { Node } from './parser.ts';
import { printNode } from './parser.ts';
import type { Poly } from './polynomial.ts';
import { polyFromNode, polySub, polyAdd, polyScale, polyConst, polyVar, printPoly, variablesOf, degreeIn, coefficientsIn, uniCoefficients, isConstant, constantOf, polyIsZero, polyFromUni, polyMul, polyEval } from './polynomial.ts';
import { factorPolynomial } from './factor.ts';
import { evaluate, simplifySqrt, valueEquals, exact } from './evaluate.ts';
import type { Value } from './evaluate.ts';

/** A real root: rational, or one member of a conjugate pair p ± s√rad (s > 0). */
export type RootGroup =
  | { readonly kind: 'rational'; readonly q: Rational; readonly multiplicity: number }
  | { readonly kind: 'surd-pair'; readonly p: Rational; readonly s: Rational; readonly rad: bigint };

export interface EquationSolution {
  readonly kind: 'linear' | 'quadratic' | 'polynomial' | 'literal' | 'identity' | 'contradiction';
  readonly variable: string;
  readonly roots: readonly RootGroup[];
  /** For literal equations: the rearranged expression. */
  readonly expression?: string;
  /** False when some roots could not be found exactly. */
  readonly complete: boolean;
  readonly steps: readonly Step[];
  readonly alternatives: readonly Alternative[];
  readonly verified: boolean;
  readonly verification: string;
  readonly notices: readonly string[];
  readonly restrictions: readonly string[];
  readonly order: readonly string[];
}

function variableOrder(nodes: readonly Node[]): string[] {
  const out: string[] = [];
  const walk = (n: Node): void => {
    if (n.t === 'var') { if (!out.includes(n.name)) out.push(n.name); return; }
    if ('a' in n) walk(n.a);
    if (n.t === 'bin') walk(n.b);
  };
  nodes.forEach(walk);
  return out;
}

const eqText = (l: Poly, r: Poly, order: readonly string[]): string => `${printPoly(l, order)} = ${printPoly(r, order)}`;
const term = (c: Rational, v: string): string => `${eq(c, ONE) ? '' : eq(c, Q(-1n)) ? '-' : formatRational(c)}${v}`;

function surdText(p: Rational, s: Rational, rad: bigint, pm = '±'): string {
  const l = (p.d * s.d) / gcdB(p.d, s.d);
  const P = mul(p, Q(l)).n; const S = mul(s, Q(l)).n;
  const sTxt = `${S === 1n ? '' : S.toString()}√${rad}`;
  if (P === 0n) return l === 1n ? `${pm} ${sTxt}` : `${pm} ${sTxt}/${l}`;
  const body = `${P} ${pm} ${sTxt}`;
  return l === 1n ? body : `(${body})/${l}`;
}
function gcdB(a: bigint, b: bigint): bigint { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b !== 0n) [a, b] = [b, a % b]; return a; }

/** "x = 4", "x = 2 or x = 3", "x = 1 ± √2", "no real solutions", ... */
export function formatRoots(s: EquationSolution): string {
  const v = s.variable;
  if (s.kind === 'identity') return `every value of ${v} is a solution`;
  if (s.kind === 'contradiction') return 'no solution';
  if (s.kind === 'literal') return `${v} = ${s.expression!}`;
  // R3: never "no … solutions" when the solutions were simply not found.
  if (s.roots.length === 0) return s.complete ? 'no real solutions' : 'the solutions could not be found exactly';
  if (s.roots.length === 1 && s.roots[0]!.kind === 'rational' && s.roots[0]!.multiplicity > 1 && s.kind === 'quadratic') {
    return `${v} = ${formatRational(s.roots[0]!.q)} (repeated root)`;
  }
  const list = s.roots.map((r) => `${v} = ${r.kind === 'rational' ? formatRational(r.q) : surdText(r.p, r.s, r.rad)}`).join(' or ');
  return s.complete ? list : `${list}; any other solutions could not be found exactly`;
}

function approxOf(r: RootGroup): string {
  if (r.kind === 'rational') return Number(toNumber(r.q).toPrecision(6)).toString();
  const a = toNumber(r.p); const b = toNumber(r.s) * Math.sqrt(Number(r.rad));
  return `${Number((a - b).toPrecision(6))} and ${Number((a + b).toPrecision(6))}`;
}

function checkRoot(lhs: Node, rhs: Node, v: string, q: Rational, budget: Budget, consts: ReadonlyMap<string, Value>): { ok: boolean; text: string } {
  const vars = new Map(consts);
  vars.set(v, exact(q));
  const l = evaluate(lhs, { budget, vars }); const r = evaluate(rhs, { budget, vars });
  const ok = valueEquals(l, r, 0);
  const lt = l.kind === 'exact' ? formatRational(l.q) : '?'; const rt = r.kind === 'exact' ? formatRational(r.q) : '?';
  return { ok, text: `${v} = ${formatRational(q)}: left side = ${lt}, right side = ${rt} ${ok ? '✓' : '✗'}` };
}

/** Quadratic a v² + b v + c = 0 → roots (exact) and steps. */
export function quadraticRoots(a: Rational, b: Rational, c: Rational): { roots: RootGroup[]; disc: Rational; complexText?: string } {
  const disc = sub(mul(b, b), mul(Q(4n), mul(a, c)));
  const twoA = mul(Q(2n), a);
  const p = div(neg(b), twoA);
  if (sign(disc) < 0) {
    const s = simplifySqrt(neg(disc));
    const sc = div(s.coef, twoA);
    const sAbs = sign(sc) < 0 ? neg(sc) : sc;
    const im = s.rad === 1n ? `${formatRational(sAbs)}i` : `${eq(sAbs, ONE) ? '' : formatRational(sAbs)}i√${s.rad}`;
    return { roots: [], disc, complexText: `${formatRational(p)} ± ${im}` };
  }
  if (isZero(disc)) return { roots: [{ kind: 'rational', q: p, multiplicity: 2 }], disc };
  const s = simplifySqrt(disc);
  const sc = div(s.coef, twoA);
  const sAbs = sign(sc) < 0 ? neg(sc) : sc;
  if (s.rad === 1n) {
    const r1 = sub(p, sAbs); const r2 = add(p, sAbs);
    return { roots: [{ kind: 'rational', q: r1, multiplicity: 1 }, { kind: 'rational', q: r2, multiplicity: 1 }], disc };
  }
  return { roots: [{ kind: 'surd-pair', p, s: sAbs, rad: s.rad }], disc };
}

function quadraticFormulaSteps(a: Rational, b: Rational, c: Rational, v: string): Step[] {
  const { roots, disc, complexText } = quadraticRoots(a, b, c);
  const steps: Step[] = [
    { text: `Identify a = ${formatRational(a)}, b = ${formatRational(b)}, c = ${formatRational(c)}.` },
    { text: `Discriminant: b² - 4ac = (${formatRational(b)})² - 4(${formatRational(a)})(${formatRational(c)}) = ${formatRational(disc)}.`, checked: true },
  ];
  if (sign(disc) < 0) {
    steps.push({ text: `The discriminant is negative, so there are no real solutions. (Complex solutions: ${v} = ${complexText!}.)` });
    return steps;
  }
  steps.push({ text: `Quadratic formula: ${v} = (-b ± √(b² - 4ac)) / (2a) = (${formatRational(neg(b))} ± √${formatRational(disc)}) / ${formatRational(mul(Q(2n), a))}.` });
  if (isZero(disc)) steps.push({ text: `The discriminant is zero, so there is one repeated root: ${v} = ${formatRational(roots[0]!.kind === 'rational' ? roots[0]!.q : ZERO)}.` });
  else if (roots[0]!.kind === 'rational') steps.push({ text: `√${formatRational(disc)} is rational, so ${v} = ${roots.map((r) => formatRational((r as { q: Rational }).q)).join(' or ')}.` });
  else { const r = roots[0]!; steps.push({ text: `Simplify the radical: ${v} = ${surdText(r.p, r.s, r.rad)}.` }); }
  return steps;
}

/** " + 5x", " - 5x", " + (3/2)x", " - 1" (v = ''), or "" for 0: a signed term written after a leading term. */
function signedTerm(c: Rational, v: string): string {
  if (isZero(c)) return '';
  const a = sign(c) < 0 ? neg(c) : c;
  const k = v === '' ? formatRational(a) : eq(a, ONE) ? '' : a.d === 1n ? formatRational(a) : `(${formatRational(a)})`;
  return ` ${sign(c) < 0 ? '-' : '+'} ${k}${v}`;
}

// R3 (Agent 10 INT-07): signed terms ("x² - 5x", never "x² + (-5)x" or "x + -5/2") and a bracketed,
// simplified root ("±√(1/4) = ±1/2", never "±√1/4", which reads as √1 ÷ 4).
function completingSquareSteps(a: Rational, b: Rational, c: Rational, v: string): Step[] {
  const bA = div(b, a); const cA = div(c, a); const half = div(bA, Q(2n));
  const rhs = sub(mul(half, half), cA);
  const steps: Step[] = [];
  if (!eq(a, ONE)) steps.push({ text: `Divide every term by ${formatRational(a)}: ${v}²${signedTerm(bA, v)}${signedTerm(cA, '')} = 0.` });
  steps.push({ text: `Move the constant: ${v}²${signedTerm(bA, v)} = ${formatRational(neg(cA))}.` });
  const base = isZero(half) ? v : `${v}${signedTerm(half, '')}`;
  steps.push({ text: `Add (half of ${formatRational(bA)})² = ${formatRational(mul(half, half))} to both sides: ${isZero(half) ? `${v}²` : `(${base})²`} = ${formatRational(rhs)}.` });
  if (sign(rhs) < 0) { steps.push({ text: 'A square cannot be negative, so there are no real solutions.' }); return steps; }
  if (isZero(rhs)) { steps.push({ text: `So ${base} = 0, and ${v} = ${formatRational(neg(half))}.` }); return steps; }
  const sq = simplifySqrt(rhs);
  const root = rhs.d === 1n ? `√${formatRational(rhs)}` : `√(${formatRational(rhs)})`;
  if (sq.rad === 1n) steps.push({ text: `Take square roots: ${base} = ±${root} = ±${formatRational(sq.coef)}, so ${v} = ${formatRational(sub(neg(half), sq.coef))} or ${v} = ${formatRational(add(neg(half), sq.coef))}.` });
  else steps.push({ text: `Take square roots: ${base} = ±${root}, so ${v} = ${surdText(neg(half), sq.coef, sq.rad)}.` });
  return steps;
}

/** Solve one equation lhs = rhs. `target` names the variable when several appear. */
export function solveEquation(lhs: Node, rhs: Node, budget: Budget, target?: string, consts: ReadonlyMap<string, Value> = new Map()): EquationSolution {
  const constQ = new Map<string, Rational>();
  for (const [k, v] of consts) if (v.kind === 'exact') constQ.set(k, v.q);
  const L = polyFromNode(lhs, budget, constQ);
  const R = polyFromNode(rhs, budget, constQ);
  const P = polySub(L, R);
  const order = variableOrder([lhs, rhs]).filter((x) => !constQ.has(x));
  const vars = variablesOf(polyAdd(L, R)).filter((x) => !constQ.has(x));
  const steps: Step[] = [];
  const notices: string[] = [];
  const original = `${printNode(lhs)} = ${printNode(rhs)}`;
  const simplified = eqText(L, R, order);
  if (simplified !== original.replace(/ × /g, '')) steps.push({ text: 'Expand brackets and collect like terms on each side.', math: simplified });

  let v: string;
  if (target !== undefined) {
    if (!vars.includes(target)) throw new UnsupportedError('unsupported', `The equation does not contain ${target}.`);
    v = target;
  } else if (vars.length === 1) v = vars[0]!;
  else if (vars.length === 0) v = order[0] ?? 'x';
  else throw new UnsupportedError('ambiguous', `The equation contains several variables (${vars.join(', ')}); say which one to solve for.`);

  const base = { variable: v, order, notices, restrictions: [] as string[] };

  if (variablesOf(P).filter((x) => x === v).length === 0) {
    const ident = polyIsZero(P);
    steps.push({ text: ident ? 'Both sides are identical after simplifying, so the equation is true for every value.' : 'The variable cancels and the remaining statement is false, so there is no solution.', math: eqText(L, R, order) });
    return { ...base, kind: ident ? 'identity' : 'contradiction', roots: [], complete: true, steps, alternatives: [], verified: true, verification: ident ? 'Both sides simplify to the same polynomial, so every value satisfies the equation.' : `The variable cancels and the sides simplify to ${eqText(L, R, order)}, a false statement: the two sides are never equal, so there is no solution.` };
  }

  const others = variablesOf(P).filter((x) => x !== v);
  const deg = degreeIn(P, v);

  // Literal equations: linear in v with other symbols.
  if (others.length > 0) {
    if (deg !== 1) throw new UnsupportedError('unsupported', `Rearranging for ${v} is only supported when ${v} appears to the first power.`);
    const [B, A] = coefficientsIn(P, v) as [Poly, Poly];
    let num = polyScale(B, Q(-1n)); let den = A;
    const lead = [...den.values()][0];
    if (lead !== undefined && sign(lead.c) < 0) { num = polyScale(num, Q(-1n)); den = polyScale(den, Q(-1n)); }
    let expression: string;
    const restrictions: string[] = [];
    if (isConstant(den)) {
      expression = printPoly(polyScale(num, div(ONE, constantOf(den))), order);
    } else {
      const n = printPoly(num, order); const d = printPoly(den, order);
      expression = `${num.size > 1 ? `(${n})` : n}/${den.size > 1 ? `(${d})` : d}`;
      restrictions.push(`${d} ≠ 0`);
    }
    steps.push({ text: `Collect the terms containing ${v} on one side and everything else on the other side.`, math: `${printPoly(polyMul(den, polyVar(v), budget), order)} = ${printPoly(num, order)}` });
    if (!isConstant(den) || !eq(constantOf(den), ONE)) steps.push({ text: `Divide both sides by ${printPoly(den, order)}${restrictions.length > 0 ? ` (allowed only when ${restrictions[0]!})` : ''}.`, math: `${v} = ${expression}` });
    // Verify: substituting back gives the zero polynomial times den.
    const check = polyAdd(polyMul(A, num, budget), polyMul(B, den, budget));
    return { ...base, kind: 'literal', roots: [], expression, complete: true, steps, alternatives: [], verified: polyIsZero(check), verification: `Substituting ${v} = ${expression} back makes both sides equal.`, restrictions };
  }

  if (deg === 1) {
    const [lb, la] = [coefOf(L, v, 0), coefOf(L, v, 1)];
    const [rd, rc] = [coefOf(R, v, 0), coefOf(R, v, 1)];
    let l = L; let r = R;
    let a = la; let b = lb; let c = rc; let d = rd;
    if (isZero(a) && !isZero(c)) {
      [l, r] = [r, l]; [a, b, c, d] = [c, d, a, b];
      steps.push({ text: 'Swap the two sides so the variable is on the left.', math: eqText(l, r, order) });
    }
    if (!isZero(c)) {
      const t = polyScale(polyVar(v), c);
      l = polySub(l, t); r = polySub(r, t);
      steps.push({ text: sign(c) > 0 ? `Subtract ${term(c, v)} from both sides.` : `Add ${term(neg(c), v)} to both sides.`, math: eqText(l, r, order), checked: true });
    }
    if (!isZero(b)) {
      l = polySub(l, polyConst(b)); r = polySub(r, polyConst(b));
      steps.push({ text: sign(b) > 0 ? `Subtract ${formatRational(b)} from both sides.` : `Add ${formatRational(neg(b))} to both sides.`, math: eqText(l, r, order), checked: true });
    }
    const k = sub(a, c);
    const root = div(sub(d, b), k);
    if (!eq(k, ONE)) steps.push({ text: `Divide both sides by ${formatRational(k)}.`, math: `${v} = ${formatRational(root)}`, checked: true });
    const chk = checkRoot(lhs, rhs, v, root, budget, consts);
    return { ...base, kind: 'linear', roots: [{ kind: 'rational', q: root, multiplicity: 1 }], complete: true, steps, alternatives: [], verified: chk.ok, verification: chk.text };
  }

  // Polynomial of degree ≥ 2 in one variable.
  if (deg > LIMITS.maxDegree) throw new LimitError('maxDegree', 'The equation degree is above the supported limit.');
  const coeffs = uniCoefficients(P, v);
  const lead = coeffs[coeffs.length - 1]!;
  const Pn = sign(lead) < 0 ? polyScale(P, Q(-1n)) : P;
  if (!polyIsZero(R) || L !== P) steps.push({ text: 'Move every term to one side so the other side is 0.', math: `${printPoly(Pn, order)} = 0` });

  if (deg === 2) {
    const [c, b, a] = uniCoefficients(Pn, v) as [Rational, Rational, Rational];
    const q = quadraticRoots(a, b, c);
    const formula = quadraticFormulaSteps(a, b, c, v);
    const completing = completingSquareSteps(a, b, c, v);
    const alternatives: Alternative[] = [];
    const factorable = q.roots.length > 0 && q.roots.every((r) => r.kind === 'rational');
    if (factorable) {
      const f = factorPolynomial(Pn, budget);
      steps.push({ text: `Factor: ${f.text} = 0.`, checked: f.verified });
      const sols = q.roots.map((r) => formatRational((r as { q: Rational }).q));
      steps.push({ text: `Zero product property: a product is 0 only if a factor is 0, so ${[...new Set(sols)].map((s) => `${v} = ${s}`).join(' or ')}.` });
      alternatives.push({ method: 'Quadratic formula', steps: formula }, { method: 'Completing the square', steps: completing });
    } else {
      steps.push(...formula);
      alternatives.push({ method: 'Completing the square', steps: completing });
    }
    if (q.complexText !== undefined) notices.push(`There are no real solutions; the complex solutions are ${v} = ${q.complexText}.`);
    const { ok, text } = verifyRoots(q.roots, a, b, c, lhs, rhs, v, budget, consts);
    for (const r of q.roots) if (r.kind === 'surd-pair') notices.push(`${v} = ${surdText(r.p, r.s, r.rad)} is exact; approximately ${v} ≈ ${approxOf(r)}.`);
    return { ...base, kind: 'quadratic', roots: dedupe(q.roots), complete: true, steps, alternatives, verified: ok, verification: text };
  }

  // Degree 3..8: factor with rational roots, finish quadratic factors exactly.
  const f = factorPolynomial(Pn, budget);
  steps.push(...f.steps.map((t) => ({ text: t })));
  const roots: RootGroup[] = [];
  let complete = f.complete;
  const checks: string[] = [];
  let ok = f.verified;
  const linearFactors: Poly[] = f.monomial.length > 0 ? [polyVar(v)] : [];
  for (const fac of f.factors) {
    const fd = degreeIn(fac.poly, v);
    if (fd === 1) linearFactors.push(fac.poly);
    else if (fd === 2) {
      const [c, b, a] = uniCoefficients(fac.poly, v) as [Rational, Rational, Rational];
      const q = quadraticRoots(a, b, c);
      steps.push({ text: `Solve ${printPoly(fac.poly, order)} = 0 with the quadratic formula.` }, ...quadraticFormulaSteps(a, b, c, v));
      roots.push(...q.roots);
      if (q.complexText !== undefined) notices.push(`The factor ${printPoly(fac.poly, order)} gives complex solutions ${v} = ${q.complexText}.`);
      const vr = verifyRoots(q.roots, a, b, c, null, null, v, budget, consts);
      ok &&= vr.ok; checks.push(vr.text);
    } else { complete = false; notices.push(`The factor ${printPoly(fac.poly, order)} has no rational roots; its solutions could not be found exactly with the supported methods.`); }
  }
  for (const lf of linearFactors) {
    const [c0, c1] = uniCoefficients(lf, v) as [Rational, Rational];
    const q = div(neg(c0), c1);
    if (!roots.some((r) => r.kind === 'rational' && eq(r.q, q))) roots.push({ kind: 'rational', q, multiplicity: 1 });
    const chk = checkRoot(lhs, rhs, v, q, budget, consts);
    ok &&= chk.ok; checks.push(chk.text);
  }
  roots.sort((x, y) => (x.kind === 'rational' && y.kind === 'rational' ? cmp(x.q, y.q) : x.kind === 'rational' ? -1 : 1));
  for (const r of roots) if (r.kind === 'surd-pair') notices.push(`${v} = ${surdText(r.p, r.s, r.rad)} is exact; approximately ${v} ≈ ${approxOf(r)}.`);
  if (complete) steps.push({ text: `Set each factor equal to 0.` });
  return { ...base, kind: 'polynomial', roots, complete, steps, alternatives: [], verified: ok && complete, verification: checks.join('; ') };
}

function dedupe(r: RootGroup[]): RootGroup[] {
  if (r.length === 2 && r[0]!.kind === 'rational' && r[1]!.kind === 'rational' && eq(r[0]!.q, r[1]!.q)) return [{ ...r[0]!, multiplicity: 2 }];
  return r;
}

function coefOf(p: Poly, v: string, power: number): Rational {
  const c = coefficientsIn(p, v)[power];
  return c === undefined ? ZERO : constantOf(c);
}

function verifyRoots(roots: readonly RootGroup[], a: Rational, b: Rational, c: Rational, lhs: Node | null, rhs: Node | null, v: string, budget: Budget, consts: ReadonlyMap<string, Value>): { ok: boolean; text: string } {
  if (roots.length === 0) {
    const disc = sub(mul(b, b), mul(Q(4n), mul(a, c)));
    return { ok: sign(disc) < 0, text: `The discriminant ${formatRational(disc)} is negative, confirming there are no real solutions.` };
  }
  const texts: string[] = []; let ok = true;
  for (const r of roots) {
    if (r.kind === 'rational') {
      if (lhs !== null && rhs !== null) { const chk = checkRoot(lhs, rhs, v, r.q, budget, consts); ok &&= chk.ok; texts.push(chk.text); }
      else { const val = polyEval(polyFromUni([c, b, a], v), new Map([[v, r.q]])); const good = isZero(val); ok &&= good; texts.push(`${v} = ${formatRational(r.q)} gives 0 ${good ? '✓' : '✗'}`); }
    } else {
      // Vieta: sum = 2p = -b/a, product = p² - s²·rad = c/a (exact).
      const sum = mul(Q(2n), r.p); const prod = sub(mul(r.p, r.p), mul(mul(r.s, r.s), Q(r.rad)));
      const good = eq(sum, div(neg(b), a)) && eq(prod, div(c, a));
      ok &&= good;
      texts.push(`sum of roots = ${formatRational(sum)} = -b/a and product = ${formatRational(prod)} = c/a ${good ? '✓' : '✗'}`);
    }
  }
  return { ok, text: texts.join('; ') };
}

// ---------- systems ----------

export interface SystemSolution {
  readonly status: 'unique' | 'none' | 'infinite';
  readonly variables: readonly string[];
  readonly values: ReadonlyMap<string, Rational>;
  readonly text: string;
  readonly steps: readonly Step[];
  readonly alternatives: readonly Alternative[];
  readonly verified: boolean;
  /** Name of the check actually performed (Batch 4, S6-F07r). */
  readonly method: string;
  readonly verification: string;
}

function rowText(row: readonly Rational[], vars: readonly string[]): string {
  const lhs = new Map<string, { mono: readonly (readonly [string, number])[]; c: Rational }>();
  vars.forEach((v, i) => { if (!isZero(row[i]!)) lhs.set(`${v}^1`, { mono: [[v, 1]], c: row[i]! }); });
  return `${printPoly(lhs, vars)} = ${formatRational(row[vars.length]!)}`;
}

function det(m: Rational[][]): Rational {
  if (m.length === 1) return m[0]![0]!;
  if (m.length === 2) return sub(mul(m[0]![0]!, m[1]![1]!), mul(m[0]![1]!, m[1]![0]!));
  let s = ZERO;
  for (let j = 0; j < m.length; j++) {
    const minor = m.slice(1).map((r) => r.filter((_, k) => k !== j));
    const t = mul(m[0]![j]!, det(minor));
    s = j % 2 === 0 ? add(s, t) : sub(s, t);
  }
  return s;
}

export function solveSystem(equations: readonly { lhs: Node; rhs: Node }[], budget: Budget): SystemSolution {
  if (equations.length < 2) throw new UnsupportedError('unsupported', 'A system needs at least two equations.');
  const polys = equations.map((e) => polySub(polyFromNode(e.lhs, budget), polyFromNode(e.rhs, budget)));
  const vars = variableOrder(equations.flatMap((e) => [e.lhs, e.rhs])).sort();
  if (vars.length > LIMITS.maxSystemSize || equations.length > LIMITS.maxSystemSize) throw new LimitError('maxSystemSize', `Systems with more than ${LIMITS.maxSystemSize} equations or variables are outside the supported range.`);
  for (const p of polys) for (const t of p.values()) if (t.mono.length > 1 || (t.mono[0]?.[1] ?? 1) > 1) {
    throw new UnsupportedError('unsupported', 'Only systems of linear equations are supported.');
  }
  const rows: Rational[][] = polys.map((p) => [...vars.map((v) => p.get(`${v}^1`)?.c ?? ZERO), neg(constantOf(p))]);
  const original = rows.map((r) => [...r]);
  // combo[i][k]: multiple of ORIGINAL equation k contained in the current row i (a certificate).
  const combo: Rational[][] = rows.map((_, i) => rows.map((__, k) => (k === i ? ONE : ZERO)));
  const steps: Step[] = rows.map((r, i) => ({ text: `Equation (${i + 1}) in standard form.`, math: rowText(r, vars) }));
  const n = vars.length; const m = rows.length;
  let pr = 0;
  const pivots: number[] = [];
  for (let col = 0; col < n && pr < m; col++) {
    budget.spend(m * (n + 1));
    const sel = rows.findIndex((r, i) => i >= pr && !isZero(r[col]!));
    if (sel < 0) continue;
    if (sel !== pr) { [rows[pr], rows[sel]] = [rows[sel]!, rows[pr]!]; [combo[pr], combo[sel]] = [combo[sel]!, combo[pr]!]; steps.push({ text: `Swap equations (${pr + 1}) and (${sel + 1}).` }); }
    const piv = rows[pr]![col]!;
    if (!eq(piv, ONE)) {
      rows[pr] = rows[pr]!.map((x) => div(x, piv));
      combo[pr] = combo[pr]!.map((x) => div(x, piv));
      steps.push({ text: `Divide equation (${pr + 1}) by ${formatRational(piv)}.`, math: rowText(rows[pr]!, vars) });
    }
    for (let i = 0; i < m; i++) {
      if (i === pr || isZero(rows[i]![col]!)) continue;
      const f = rows[i]![col]!;
      rows[i] = rows[i]!.map((x, k) => sub(x, mul(f, rows[pr]![k]!)));
      combo[i] = combo[i]!.map((x, k) => sub(x, mul(f, combo[pr]![k]!)));
      steps.push({ text: `Eliminate ${vars[col]} from equation (${i + 1}): subtract ${formatRational(f)} × equation (${pr + 1}).`, math: rowText(rows[i]!, vars), checked: true });
    }
    pivots.push(col);
    pr++;
  }
  const badRow = rows.findIndex((r) => r.slice(0, n).every(isZero) && !isZero(r[n]!));
  if (badRow >= 0) {
    steps.push({ text: 'One equation became 0 = (non-zero number), which is impossible, so the system has no solution (the lines or planes are parallel).' });
    // Independent check: rebuild the combination from the ORIGINAL equations and confirm that every
    // coefficient cancels while the constant does not.
    const y = combo[badRow]!;
    const comb = original[0]!.map((_, k) => original.reduce((s2, r, i) => add(s2, mul(y[i]!, r[k]!)), ZERO));
    const ok = comb.slice(0, n).every(isZero) && !isZero(comb[n]!);
    const used = y.map((c, i) => (isZero(c) ? '' : `${formatRational(c)} × (${i + 1})`)).filter(Boolean).join(' + ');
    return { status: 'none', variables: vars, values: new Map(), text: 'no solution', steps, alternatives: [], verified: ok, method: 'Contradiction from a combination of the original equations',
      verification: ok ? `${used} gives 0 = ${formatRational(comb[n]!)}, which is false; no values can satisfy every equation` : 'the combination of the original equations did not reproduce the contradiction' };
  }
  if (pivots.length < n) {
    steps.push({ text: 'An equation became 0 = 0, so the equations are not independent: there are infinitely many solutions.' });
    // Independent check: build two different solutions (free variables 0, then 1) from the reduced rows and
    // substitute both into every ORIGINAL equation. Two distinct solutions of a linear system imply infinitely many.
    const free = vars.map((_, k) => k).filter((k) => !pivots.includes(k));
    const build = (t: Rational): Rational[] => {
      const x = vars.map(() => ZERO);
      for (const k of free) x[k] = t;
      pivots.forEach((col, i) => { x[col] = free.reduce((acc, k) => sub(acc, mul(rows[i]![k]!, t)), rows[i]![n]!); });
      return x;
    };
    const sols = [build(ZERO), build(ONE)];
    const satisfies = (x: Rational[]) => original.every((r) => eq(x.reduce((acc, xv, k) => add(acc, mul(r[k]!, xv)), ZERO), r[n]!));
    const ok = sols.every(satisfies);
    const show = (x: Rational[]) => `(${vars.map((v, k) => `${v} = ${formatRational(x[k]!)}`).join(', ')})`;
    return { status: 'infinite', variables: vars, values: new Map(), text: 'infinitely many solutions', steps, alternatives: [], verified: ok, method: 'Substitution of two different solutions into every original equation',
      verification: ok ? `two different solutions ${show(sols[0]!)} and ${show(sols[1]!)} each satisfy every original equation, so the solutions are not unique` : 'the constructed solutions did not satisfy every original equation' };
  }
  const values = new Map<string, Rational>();
  pivots.forEach((col, i) => values.set(vars[col]!, rows[i]![n]!));
  const text = vars.map((v) => `${v} = ${formatRational(values.get(v)!)}`).join(', ');
  steps.push({ text: 'Read off the solution.', math: text });
  const checks = original.map((r, i) => {
    const lhs = vars.reduce((s, v, k) => add(s, mul(r[k]!, values.get(v)!)), ZERO);
    return { ok: eq(lhs, r[n]!), text: `(${i + 1}): ${formatRational(lhs)} = ${formatRational(r[n]!)}` };
  });
  const alternatives: Alternative[] = [];
  if (n === m && n <= 3) {
    const A = original.map((r) => r.slice(0, n));
    const D = det(A);
    const cramer: Step[] = [{ text: `Determinant of the coefficients: D = ${formatRational(D)}.` }];
    vars.forEach((v, j) => {
      const Aj = A.map((r, i) => r.map((x, k) => (k === j ? original[i]![n]! : x)));
      const Dj = det(Aj);
      cramer.push({ text: `D_${v} = ${formatRational(Dj)}, so ${v} = D_${v} / D = ${formatRational(div(Dj, D))}.` });
    });
    alternatives.push({ method: "Cramer's rule (determinants)", steps: cramer });
  }
  return { status: 'unique', variables: vars, values, text, steps, alternatives, verified: checks.every((c) => c.ok), method: 'Substitution into every original equation', verification: `Substitute into every original equation: ${checks.map((c) => `${c.text} ${c.ok ? '✓' : '✗'}`).join('; ')}` };
}
