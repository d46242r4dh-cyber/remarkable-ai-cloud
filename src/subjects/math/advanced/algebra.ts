// Agent 3: rational functions as exact numerator/denominator polynomials, used for
// inequalities (sign charts), rational expressions (cancel common factors, keep the
// excluded values), rational equations (extraneous solutions) and radical equations
// (squaring with a check of every candidate in the original equation).
import { LIMITS, ScienceDomainError, UnsupportedError } from '../shared/limits.ts';
import type { Budget } from '../shared/limits.ts';
import { baseResult } from '../shared/result.ts';
import type { ErrorFinding, ScientificResult, Step } from '../shared/result.ts';
import { validateDiagram } from '../shared/graphs.ts';
import type { Node } from '../parser.ts';
import { printNode } from '../parser.ts';
import { Q, formatRational, toNumber, isZero, div as qdiv, ONE, ZERO } from '../rational.ts';
import type { Rational } from '../rational.ts';
import { polyFromNode, polyMul, polyAdd, polySub, polyPow, polyConst, printPoly, variablesOf, uniCoefficients, polyFromUni, polyDivide, polyIsZero, degreeIn, isConstant, constantOf, polyScale, polySubstitute, polyEval } from '../polynomial.ts';
import type { Poly } from '../polynomial.ts';
import { factorPolynomial } from '../factor.ts';
import { solveEquation, solveSystem } from '../solve.ts';
import { formatValue } from '../evaluate.ts';
import type { AdvancedCapability, AdvancedInput, ClaimValue } from './common.ts';
import { fnum, parseExpr, approx, concept, studentClaim, claimValues, finalValuesLine, NO_SOLUTION, EXACT_TOLERANCE, int, substitutionCheck, exactlySatisfies } from './common.ts';

type Mutable = ReturnType<typeof baseResult>;
export interface RatFn { readonly n: Poly; readonly d: Poly }

// ---------- rational form ----------

export function ratFrom(node: Node, budget: Budget): RatFn {
  budget.spend();
  switch (node.t) {
    case 'num': case 'var': case 'const': return { n: polyFromNode(node, budget), d: polyConst(ONE) };
    case 'neg': { const a = ratFrom(node.a, budget); return { n: polyScale(a.n, Q(-1n)), d: a.d }; }
    case 'bin': {
      if (node.op === '^') {
        const k = node.b.t === 'num' && node.b.v.d === 1n ? Number(node.b.v.n) : node.b.t === 'neg' && node.b.a.t === 'num' && node.b.a.v.d === 1n ? -Number(node.b.a.v.n) : null;
        if (k === null || Math.abs(k) > LIMITS.maxDegree) throw new UnsupportedError('unsupported', 'Only whole-number powers are supported in rational expressions.');
        const a = ratFrom(node.a, budget);
        return k >= 0 ? { n: polyPow(a.n, k, budget), d: polyPow(a.d, k, budget) } : { n: polyPow(a.d, -k, budget), d: polyPow(a.n, -k, budget) };
      }
      const a = ratFrom(node.a, budget); const b = ratFrom(node.b, budget);
      if (node.op === '*') return { n: polyMul(a.n, b.n, budget), d: polyMul(a.d, b.d, budget) };
      if (node.op === '/') { if (polyIsZero(b.n)) throw new ScienceDomainError('division-by-zero', 'Division by zero is undefined.'); return { n: polyMul(a.n, b.d, budget), d: polyMul(a.d, b.n, budget) }; }
      const cross = (x: RatFn, y: RatFn) => polyMul(x.n, y.d, budget);
      return { n: node.op === '+' ? polyAdd(cross(a, b), cross(b, a)) : polySub(cross(a, b), cross(b, a)), d: polyMul(a.d, b.d, budget) };
    }
    default: throw new UnsupportedError('unsupported', 'Functions such as sin or √ are not supported in rational expressions or inequalities.');
  }
}

/** Monic-normalised greatest common divisor of two univariate polynomials. */
export function polyGcd(a: Poly, b: Poly, v: string, budget: Budget): Poly {
  let x = a; let y = b;
  for (let i = 0; i < 4 * LIMITS.maxDegree && !polyIsZero(y); i++) { const { remainder } = polyDivide(x, y, v, budget); x = y; y = remainder; }
  if (polyIsZero(x)) return polyConst(ONE);
  const c = uniCoefficients(x, v);
  return polyScale(x, qdiv(ONE, c[c.length - 1]!));
}

export interface Root { readonly x: number; readonly text: string; readonly exact: Rational | null }

/** Real roots of a univariate polynomial (exact rationals or surds). Throws when not all can be found exactly. */
export function realRoots(p: Poly, v: string, budget: Budget): Root[] {
  if (polyIsZero(p) || isConstant(p)) return [];
  const node = parseExpr(printPoly(p, [v]).replace(/\)([a-z])/g, ')*$1'));
  const s = solveEquation(node, int(0), budget, v);
  if (!s.complete) throw new UnsupportedError('unsupported', 'Some critical values are irrational roots of a cubic or higher polynomial, which cannot be found exactly with the supported methods.');
  const out: Root[] = [];
  for (const g of s.roots) {
    if (g.kind === 'rational') out.push({ x: toNumber(g.q), text: formatRational(g.q), exact: g.q });
    else {
      const sr = formatValue({ kind: 'surd', coef: g.s, rad: g.rad });
      const pT = formatRational(g.p); const base = isZero(g.p) ? '' : `${pT} `;
      const a = toNumber(g.p); const b = toNumber(g.s) * Math.sqrt(Number(g.rad));
      out.push({ x: a - b, text: isZero(g.p) ? `-${sr}` : `${base}- ${sr}`, exact: null }, { x: a + b, text: isZero(g.p) ? sr : `${base}+ ${sr}`, exact: null });
    }
  }
  return out.sort((p1, p2) => p1.x - p2.x);
}

const showRat = (f: RatFn, v: string) => (isConstant(f.d) && toNumber(constantOf(f.d)) === 1 ? printPoly(f.n, [v]) : `(${printPoly(f.n, [v])})/(${printPoly(f.d, [v])})`);
const factorText = (p: Poly, budget: Budget) => { try { const f = factorPolynomial(p, budget); return f.text; } catch { return printPoly(p); } };

function singleVar(...ps: Poly[]): string {
  const vs = new Set(ps.flatMap((p) => variablesOf(p)));
  if (vs.size > 1) throw new UnsupportedError('unsupported', `Only one variable is supported here (found ${[...vs].join(', ')}).`);
  return [...vs][0] ?? 'x';
}

// ---------- inequalities ----------

const OPS = ['<=', '>=', '≤', '≥', '<', '>'] as const;
type Op = '<' | '>' | '≤' | '≥';
const normOp = (o: string): Op => (o === '<=' ? '≤' : o === '>=' ? '≥' : (o as Op));
const flip = (o: Op): Op => ({ '<': '>', '>': '<', '≤': '≥', '≥': '≤' } as const)[o];
const holds = (y: number, o: Op) => (o === '<' ? y < 0 : o === '>' ? y > 0 : o === '≤' ? y <= 0 : y >= 0);

function splitInequality(text: string): { lhs: string; rhs: string; op: Op } | null {
  const t = text.replace(/</g, '<').trim();
  for (const o of OPS) {
    const i = t.indexOf(o);
    if (i > 0) {
      const rest = t.slice(i + o.length);
      if (OPS.some((p) => rest.includes(p))) throw new UnsupportedError('unsupported', 'Compound (double) inequalities such as 1 < 2x + 3 < 7 are not supported; split them into two inequalities.');
      return { lhs: t.slice(0, i), rhs: rest, op: normOp(o) };
    }
  }
  return null;
}

function intervalText(parts: { lo: number; hi: number; loText: string; hiText: string; loIn: boolean; hiIn: boolean }[], v: string): string {
  if (parts.length === 0) return 'no real solution';
  if (parts.length === 1 && parts[0]!.lo === -Infinity && parts[0]!.hi === Infinity) return `all real numbers (${v} ∈ ℝ)`;
  return parts.map((p) => p.lo === p.hi ? `{${p.loText}}` : `${p.loIn ? '[' : '('}${p.lo === -Infinity ? '-∞' : p.loText}, ${p.hi === Infinity ? '∞' : p.hiText}${p.hiIn ? ']' : ')'}`).join(' ∪ ');
}

function setBuilder(parts: { lo: number; hi: number; loText: string; hiText: string; loIn: boolean; hiIn: boolean }[], v: string): string {
  if (parts.length === 0) return 'no real solution';
  return parts.map((p) => {
    if (p.lo === -Infinity && p.hi === Infinity) return `${v} ∈ ℝ`;
    if (p.lo === -Infinity) return `${v} ${p.hiIn ? '≤' : '<'} ${p.hiText}`;
    if (p.hi === Infinity) return `${v} ${p.loIn ? '≥' : '>'} ${p.loText}`;
    if (p.lo === p.hi) return `${v} = ${p.loText}`;
    return `${p.loText} ${p.loIn ? '≤' : '<'} ${v} ${p.hiIn ? '≤' : '<'} ${p.hiText}`;
  }).join(' or ');
}

export function solveInequality(lhsT: string, rhsT: string, op: Op, budget: Budget): { answer: string; setText: string; steps: Step[]; ok: boolean; v: string; table: string[][]; parts: ReturnType<typeof partsOf> } {
  const lhs = parseExpr(lhsT); const rhs = parseExpr(rhsT);
  const f = ratFrom({ t: 'bin', op: '-', a: lhs, b: rhs }, budget);
  const v = singleVar(f.n, f.d);
  const steps: Step[] = [{ text: 'Move every term to one side so the other side is 0.', math: `${showRat(f, v)} ${op} 0` }];
  // Linear case: show balanced steps including the sign flip.
  if (isConstant(f.d) && degreeIn(f.n, v) === 1) {
    const [b, a] = uniCoefficients(f.n, v) as [Rational, Rational];
    const scale = qdiv(ONE, constantOf(f.d));
    const A = Q(a.n * scale.n, a.d * scale.d); const B = Q(b.n * scale.n, b.d * scale.d);
    const bound = qdiv(Q(-B.n, B.d), A);
    const newOp = toNumber(A) < 0 ? flip(op) : op;
    steps.push({ text: `Isolate the ${v}-term.`, math: `${printPoly(polyFromUni([Q(0n), A], v))} ${op} ${formatRational(Q(-B.n, B.d))}` });
    steps.push({ text: `Divide both sides by ${formatRational(A)}${toNumber(A) < 0 ? ' — dividing by a negative number reverses the inequality sign' : ''}.`, math: `${v} ${newOp} ${formatRational(bound)}`, checked: true });
  }
  const zeros = realRoots(f.n, v, budget).map((r) => ({ ...r, kind: 'zero' as const }));
  const poles = realRoots(f.d, v, budget).map((r) => ({ ...r, kind: 'pole' as const }));
  const crit = [...zeros, ...poles].sort((a, b) => a.x - b.x).filter((c, i, arr) => i === 0 || Math.abs(c.x - arr[i - 1]!.x) > 1e-12 || c.kind === 'pole');
  // Merge equal points (a pole wins: excluded).
  const pts: typeof crit = [];
  for (const c of crit) { const last = pts[pts.length - 1]; if (last !== undefined && Math.abs(last.x - c.x) < 1e-12) { if (c.kind === 'pole') pts[pts.length - 1] = c; } else pts.push(c); }
  if (!isConstant(f.d) || degreeIn(f.n, v) > 1) {
    if (!isConstant(f.d)) steps.push({ text: 'Factor the numerator and the denominator.', math: `(${factorText(f.n, budget)})/(${factorText(f.d, budget)}) ${op} 0` });
    else steps.push({ text: 'Factor.', math: `${factorText(f.n, budget)} ${op} 0` });
    steps.push({ text: 'Critical values: where the expression is 0 or undefined.', math: pts.length === 0 ? 'none' : pts.map((p) => `${v} = ${p.text}${p.kind === 'pole' ? ' (undefined — always excluded)' : ''}`).join(', ') });
  }
  const val = (x: number) => { const n = fnumPoly(f.n, v, x); const d = fnumPoly(f.d, v, x); return n / d; };
  const edges = [-Infinity, ...pts.map((p) => p.x), Infinity];
  const table: string[][] = [];
  const parts = partsOf(pts, edges, val, op, table, v);
  if (!isConstant(f.d) || degreeIn(f.n, v) > 1) steps.push({ text: 'Test one value in each interval (sign chart).', math: table.map((r) => `${r[0]}: ${r[2]}`).join('; ') });
  const answer = intervalText(parts, v);
  const setText = setBuilder(parts, v);
  steps.push({ text: 'Write the solution set.', math: `${setText}  (interval notation: ${answer})`, checked: true });
  // Verification: random-ish points tested against the original inequality.
  let ok = true;
  for (const x of [-7.3, -2.2, -0.7, 0.3, 1.1, 2.6, 4.9, 9.4]) {
    const l = fnum(lhs, new Map([[v, x]])); const r = fnum(rhs, new Map([[v, x]]));
    if (!Number.isFinite(l) || !Number.isFinite(r)) continue;
    const inSet = parts.some((p) => (x > p.lo || (p.loIn && x === p.lo)) && (x < p.hi || (p.hiIn && x === p.hi)));
    if (holds(l - r, op) !== inSet) ok = false;
  }
  return { answer, setText, steps, ok, v, table, parts };
}

function fnumPoly(p: Poly, v: string, x: number): number { return uniCoefficients(p, v).reduceRight((acc, c) => acc * x + toNumber(c), 0); }

function partsOf(pts: readonly (Root & { kind: 'zero' | 'pole' })[], edges: readonly number[], val: (x: number) => number, op: Op, table: string[][], v: string) {
  const parts: { lo: number; hi: number; loText: string; hiText: string; loIn: boolean; hiIn: boolean }[] = [];
  const strict = op === '<' || op === '>';
  for (let i = 0; i < edges.length - 1; i++) {
    const lo = edges[i]!; const hi = edges[i + 1]!;
    const test = lo === -Infinity && hi === Infinity ? 0 : lo === -Infinity ? hi - 1 : hi === Infinity ? lo + 1 : (lo + hi) / 2;
    const y = val(test);
    const ok = holds(y, op) && y !== 0;
    const loP = i === 0 ? null : pts[i - 1]!; const hiP = i === edges.length - 2 ? null : pts[i]!;
    table.push([`${lo === -Infinity ? '-∞' : loP!.text} < ${v} < ${hi === Infinity ? '∞' : hiP!.text}`, approx(test, 4), y > 0 ? '+' : '−', ok ? 'yes' : 'no']);
    if (ok) {
      const loIn = !strict && loP !== null && loP.kind === 'zero'; const hiIn = !strict && hiP !== null && hiP.kind === 'zero';
      const prev = parts[parts.length - 1];
      if (prev !== undefined && prev.hi === lo && prev.hiIn) { prev.hi = hi; prev.hiText = hiP?.text ?? ''; prev.hiIn = hiIn; }
      else parts.push({ lo, hi, loText: loP?.text ?? '', hiText: hiP?.text ?? '', loIn, hiIn });
    }
  }
  // Isolated zeros (for ≤/≥) that are not inside any interval.
  if (!strict) for (const p of pts) if (p.kind === 'zero' && !parts.some((q) => (p.x > q.lo && p.x < q.hi) || (q.loIn && p.x === q.lo) || (q.hiIn && p.x === q.hi))) {
    parts.push({ lo: p.x, hi: p.x, loText: p.text, hiText: p.text, loIn: true, hiIn: true }); parts.sort((a, b) => a.lo - b.lo);
  }
  return parts;
}

function inequalityTask(input: AdvancedInput, budget: Budget): ScientificResult | null {
  const line = input.text.split('\n')[0]!;
  const body = line.includes(':') ? line.slice(line.lastIndexOf(':') + 1) : line.replace(/^\s*(solve|find|for which values of [a-z] is|when is)\s+(the\s+)?(inequality\s+)?/i, '');
  const parts = splitInequality(body.replace(/[?.]\s*$/, ''));
  if (parts === null) return null;
  const s = solveInequality(parts.lhs, parts.rhs, parts.op, budget);
  const r: Mutable = baseResult('mathematics', 'inequality');
  r.interpretation = `Solve ${parts.lhs.trim()} ${parts.op} ${parts.rhs.trim()}`;
  r.answer = { text: s.parts.length === 0 ? 'no real solution' : `${s.setText}; in interval notation ${s.answer}` };
  r.steps = s.steps;
  r.verification = { method: 'Test values in the original inequality', passed: s.ok, detail: s.ok ? 'every test value agrees with the solution set' : 'a test value disagrees with the solution set' };
  r.concepts = [concept('Inequality', 'Solve like an equation, but multiplying or dividing by a negative number reverses the sign.'), concept('Sign chart', 'Critical values split the number line; the sign of the expression is constant on each interval.')];
  r.hints = ['Move everything to one side and factor.', 'Mark where the expression is 0 or undefined on a number line.', 'Test one number in each interval.'];
  r.examTips = ['Use open circles / round brackets for < and >, closed for ≤ and ≥.', 'Values that make a denominator zero are never included.'];
  if (s.table.length > 1) r.diagrams = [validateDiagram({ kind: 'table', title: 'Sign chart', columns: ['interval', 'test value', 'sign', 'satisfies?'], rows: s.table })];
  const claim = studentClaim(input.lines);
  if (claim !== null) {
    const c = splitInequality(claim);
    r.status = 'checked';
    if (c === null) r.work = { status: 'unverifiable', findings: [], checkedSteps: [{ line: claim, ok: null }] };
    else {
      let same = true;
      for (const x of [-9.1, -4.2, -1.6, -0.4, 0.45, 1.3, 2.8, 5.7, 8.2]) {
        const lv = fnum(parseExpr(c.lhs), new Map([[s.v, x]])); const rv = fnum(parseExpr(c.rhs), new Map([[s.v, x]]));
        const inSet = s.parts.some((p) => (x > p.lo || (p.loIn && x === p.lo)) && (x < p.hi || (p.hiIn && x === p.hi)));
        if (Number.isFinite(lv - rv) && holds(lv - rv, c.op) !== inSet) same = false;
      }
      const flipped = !same && (() => { for (const x of [-9.1, -4.2, -0.4, 1.3, 5.7]) { const lv = fnum(parseExpr(c.lhs), new Map([[s.v, x]])); const rv = fnum(parseExpr(c.rhs), new Map([[s.v, x]])); const inSet = s.parts.some((p) => x > p.lo && x < p.hi); if (holds(lv - rv, c.op) === inSet) return false; } return true; })();
      const f: ErrorFinding = { kind: flipped ? 'sign' : 'final-answer', step: 0, stepText: claim, confidence: flipped ? 'likely' : 'certain', issue: flipped ? 'The inequality sign points the wrong way.' : 'Your solution set is not the same as the correct one.', why: flipped ? 'When both sides are multiplied or divided by a negative number, the inequality sign must be reversed.' : 'A test value satisfies one of the two sets but not the other.', correction: s.setText, hint: flipped ? 'Did you divide by a negative number? Then reverse the sign.' : 'Test a value from each interval in the original inequality.' };
      r.work = same ? { status: 'correct', findings: [], checkedSteps: [{ line: claim, ok: true }] } : { status: 'incorrect', findings: [f], checkedSteps: [{ line: claim, ok: false }] };
    }
  }
  return Object.freeze(r);
}

// ---------- rational expressions and equations ----------

function excludedValues(d: Poly, v: string, budget: Budget): Root[] { return realRoots(d, v, budget); }

function rationalSimplifyTask(input: AdvancedInput, exprText: string, budget: Budget): ScientificResult {
  const node = parseExpr(exprText);
  const f = ratFrom(node, budget);
  const v = singleVar(f.n, f.d);
  const g = polyGcd(f.n, f.d, v, budget);
  const n2 = polyDivide(f.n, g, v, budget).quotient; const d2 = polyDivide(f.d, g, v, budget).quotient;
  // Normalise the sign/scale so the denominator's leading coefficient is positive and integral where possible.
  const lead = uniCoefficients(d2, v).at(-1)!;
  const nS = polyScale(n2, qdiv(ONE, lead)); const dS = polyScale(d2, qdiv(ONE, lead));
  const ex = excludedValues(f.d, v, budget);
  const numT = factorText(nS, budget); const wrap = (t: string) => (/^-?[\w.]+$/.test(t) ? t : `(${t})`);
  const out = isConstant(dS) ? printPoly(nS, [v]) : `${wrap(numT)}/${wrap(factorText(dS, budget))}`;
  const r: Mutable = baseResult('mathematics', 'rational-expression');
  r.interpretation = `Simplify ${printNode(node)}`;
  r.steps = [
    { text: 'Write as a single fraction and factor the numerator and denominator.', math: `(${factorText(f.n, budget)})/(${factorText(f.d, budget)})` },
    { text: 'Note the excluded values first: the original denominator cannot be 0.', math: ex.length === 0 ? 'none' : ex.map((e) => `${v} ≠ ${e.text}`).join(', ') },
    { text: isConstant(g) ? 'There is no common factor to cancel.' : `Cancel the common factor ${printPoly(g, [v])}.`, math: out, checked: true },
  ];
  r.answer = { text: `${out}${ex.length === 0 ? '' : `, ${ex.map((e) => `${v} ≠ ${e.text}`).join(', ')}`}` };
  let ok = true;
  for (const x of [-2.7, -0.3, 0.9, 1.8, 3.3]) {
    const a = fnum(node, new Map([[v, x]])); const b = fnumPoly(nS, v, x) / fnumPoly(dS, v, x);
    if (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) > 1e-9 * Math.max(1, Math.abs(a))) ok = false;
  }
  r.verification = { method: 'Sample values', passed: ok, detail: 'the original and simplified expressions agree wherever both are defined' };
  r.notices = ex.length > 0 ? ['The simplified form is equal to the original only where the original is defined; the excluded values stay excluded.'] : [];
  r.concepts = [concept('Rational expression', 'A fraction of polynomials. Only common factors (not terms) may be cancelled; values that make the denominator 0 are excluded.')];
  r.hints = ['Factor the top and the bottom completely.', 'Cancel factors, never individual terms.', 'List the values that make the original denominator zero.'];
  r.examTips = ['State the restrictions on the variable with the simplified answer.'];
  return Object.freeze(r);
}

function rationalEquationTask(input: AdvancedInput, lhsT: string, rhsT: string, budget: Budget): ScientificResult {
  const lhs = parseExpr(lhsT); const rhs = parseExpr(rhsT);
  const f = ratFrom({ t: 'bin', op: '-', a: lhs, b: rhs }, budget);
  const v = singleVar(f.n, f.d);
  const ex = excludedValues(ratFrom(lhs, budget).d, v, budget).concat(excludedValues(ratFrom(rhs, budget).d, v, budget));
  if (polyIsZero(f.n)) return rationalIdentityTask(input, lhs, rhs, ex, v, budget);
  const cands = realRoots(f.n, v, budget);
  const bad = (x: number) => ex.some((e) => Math.abs(e.x - x) < 1e-9);
  const good = cands.filter((c) => !bad(c.x)); const extraneous = cands.filter((c) => bad(c.x));
  const r: Mutable = baseResult('mathematics', 'rational-equation');
  r.interpretation = `Solve ${printNode(lhs)} = ${printNode(rhs)}`;
  r.steps = [
    { text: 'Excluded values (a denominator would be 0).', math: ex.length === 0 ? 'none' : [...new Set(ex.map((e) => `${v} ≠ ${e.text}`))].join(', ') },
    { text: 'Multiply both sides by the lowest common denominator and simplify to a polynomial equation.', math: `${printPoly(f.n, [v])} = 0` },
    { text: 'Solve the polynomial equation.', math: cands.length === 0 ? 'no real solutions' : cands.map((c) => `${v} = ${c.text}`).join(' or ') },
    { text: 'Check every candidate against the excluded values.', math: cands.map((c) => `${v} = ${c.text} ${bad(c.x) ? '✗ extraneous (makes a denominator 0)' : '✓'}`).join('; ') || 'nothing to check', checked: true },
  ];
  r.answer = { text: good.length === 0 ? 'no solution' : good.map((c) => `${v} = ${c.text}`).join(' or ') };
  let ok = true;
  for (const c of good) { const l = fnum(lhs, new Map([[v, c.x]])); const rr = fnum(rhs, new Map([[v, c.x]])); if (!(Math.abs(l - rr) <= 1e-9 * Math.max(1, Math.abs(l)))) ok = false; }
  const sub = substitutionCheck(lhs, rhs, v, good, () => true, budget);
  r.verification = { method: sub.method, passed: ok && sub.passed, detail: good.length === 0 ? 'no candidate survives' : `every solution satisfies the original equation ${ok && sub.passed ? '✓' : '✗'}` };
  if (extraneous.length > 0) r.notices = [`Extraneous solution${extraneous.length > 1 ? 's' : ''} rejected: ${extraneous.map((c) => `${v} = ${c.text}`).join(', ')} (makes a denominator 0).`];
  r.concepts = [concept('Extraneous solution', 'Multiplying by an expression containing the variable can introduce values that do not satisfy the original equation; they must be checked and rejected.')];
  r.hints = ['Find the values that make any denominator zero before you start.', 'Multiply every term by the lowest common denominator.', 'Check each answer in the original equation.'];
  r.examTips = ['Always state which solutions are rejected and why.'];
  return claimRoots(r, input, good, v);
}

/**
 * P2: the two sides are equal wherever both are defined ("(x² − 9)/(x − 3) = x + 3"): every allowed value
 * is a solution. Before, the cleared numerator 0 had no roots, so the answer was "no solution", labelled
 * verified-exact. The identity is found by exact algebra (the sides differ by 0) and checked by exact
 * substitution of sample values; the student's answer is compared with the excluded values.
 */
const ALL_REAL = /\b(?:all|every|any)\b[^.]*\breal\b|\binfinitely many\b|^\s*[a-z]\s*(?:≠|!=)/i;
const IDENTITY_SAMPLES: readonly Rational[] = [Q(-7n, 2n), Q(-1n, 3n), Q(1n, 2n), Q(5n, 4n), Q(17n, 7n), Q(11n)];
function rationalIdentityTask(input: AdvancedInput, lhs: Node, rhs: Node, exRaw: readonly Root[], v: string, budget: Budget): ScientificResult {
  const ex = [...exRaw].filter((e, i) => exRaw.findIndex((o) => Math.abs(o.x - e.x) < 1e-9) === i).sort((a, b) => a.x - b.x);
  const except = ex.map((e) => `${v} = ${e.text}`).join(' and ');
  const r: Mutable = baseResult('mathematics', 'rational-equation');
  r.interpretation = `Solve ${printNode(lhs)} = ${printNode(rhs)}`;
  r.steps = [
    { text: 'Excluded values (a denominator would be 0).', math: ex.length === 0 ? 'none' : ex.map((e) => `${v} ≠ ${e.text}`).join(', ') },
    { text: 'Multiply both sides by the lowest common denominator and simplify: everything cancels.', math: '0 = 0', checked: true },
    { text: `0 = 0 is true for every value, so every value of ${v} that keeps the denominators non-zero is a solution.`, math: ex.length === 0 ? `every real ${v}` : ex.map((e) => `${v} ≠ ${e.text}`).join(', ') },
  ];
  r.answer = { text: ex.length === 0 ? 'every real number' : `every real number except ${except}` };
  const samples = IDENTITY_SAMPLES.filter((q) => !ex.some((e) => Math.abs(e.x - toNumber(q)) < 1e-9));
  const checks = samples.map((q) => exactlySatisfies(lhs, rhs, v, q, budget));
  const passed = checks.length > 0 && checks.every((c) => c === true);
  r.verification = { method: 'Exact substitution of sample values into the original equation', passed, detail: `both sides are equal at ${v} = ${samples.map(formatRational).join(', ')} ${passed ? '✓' : '✗'}` };
  r.notices = [`The equation is true wherever it is defined${ex.length === 0 ? '' : `, so only ${except} (${ex.length === 1 ? 'it makes' : 'they make'} a denominator 0) ${ex.length === 1 ? 'is' : 'are'} not a solution`}.`];
  r.concepts = [concept('Identity', 'An equation that is true for every allowed value of the variable. Its solutions are all those values.')];
  r.hints = ['Find the values that make any denominator zero before you start.', 'Multiply every term by the lowest common denominator. What is left?'];
  r.examTips = ['When everything cancels to a true statement such as 0 = 0, every allowed value is a solution; state the excluded values.'];
  const last = input.lines.length >= 2 ? input.lines[input.lines.length - 1]!.text.trim() : '';
  const claim = studentClaim(input.lines) ?? finalValuesLine(input.lines, v) ?? (ALL_REAL.test(last) ? last : null);
  if (claim === null) return Object.freeze(r);
  const finding = (issue: string, why: string): ErrorFinding => ({ kind: 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue, why, correction: r.answer!.text, hint: 'Multiply by the lowest common denominator: what is left? Then check which values make a denominator 0.' });
  let work: NonNullable<Mutable['work']>;
  if (NO_SOLUTION.test(claim.trim())) work = { status: 'incorrect', findings: [finding('The equation does have solutions: it is true for every allowed value.', 'After multiplying by the common denominator everything cancels (0 = 0), which is true for every value.')], checkedSteps: [{ line: claim, ok: false }] };
  else if (ALL_REAL.test(claim)) {
    // The values written as exceptions must be exactly the excluded values.
    const written = [...claim.matchAll(/-?\d+(?:\.\d+)?(?:\s*\/\s*\d+)?/g)].map((m2) => { const [a, b] = m2[0].replace(/\s+/g, '').split('/'); return Number(a) / (b === undefined ? 1 : Number(b)); });
    const same = written.length === ex.length && ex.every((e) => written.some((w) => Math.abs(w - e.x) < 1e-9));
    work = /\binfinitely many\b/i.test(claim) && written.length === 0 ? { status: 'unverifiable', findings: [], checkedSteps: [{ line: claim, ok: null }] }
      : same ? { status: 'correct', findings: [], checkedSteps: [{ line: claim, ok: true }] }
        : { status: 'incorrect', findings: [finding(ex.length === 0 ? 'No value has to be left out: no denominator can be 0.' : `The values left out must be exactly those that make a denominator 0: ${except}.`, 'A value that makes a denominator 0 is never a solution; every other value is.')], checkedSteps: [{ line: claim, ok: false }] };
  } else {
    const vals = claimValues(claim, v);
    work = vals === null ? { status: 'unverifiable', findings: [], checkedSteps: [{ line: claim, ok: null }] }
      : { status: 'incorrect', findings: [finding('Solutions are missing: every allowed value satisfies the equation, not only the values you wrote.', 'After multiplying by the common denominator everything cancels (0 = 0), so every allowed value is a solution.')], checkedSteps: [{ line: claim, ok: false }] };
  }
  r.status = 'checked';
  r.work = work;
  if (work.findings.length > 0) r.hints = [work.findings[0]!.hint, ...r.hints];
  return Object.freeze(r);
}

export function claimRoots(r: Mutable, input: AdvancedInput, good: readonly Root[], v: string): ScientificResult {
  const claim = studentClaim(input.lines) ?? finalValuesLine(input.lines, v);
  if (claim !== null) {
    const vals = NO_SOLUTION.test(claim.trim()) ? [] : claimValues(claim, v);
    const near = (x: number, c: ClaimValue) => Math.abs(x - c.x) <= c.tol;
    const same = vals !== null && vals.length === good.length && vals.every((c) => good.some((g) => near(g.x, c))) && good.every((g) => vals.some((c) => near(g.x, c)));
    const keptExtraneous = vals !== null && vals.some((c) => !good.some((g) => near(g.x, c)));
    // A rounded answer is right at the precision written; the exact solutions are still shown.
    if (same && vals.some((c) => !good.some((g) => Math.abs(g.x - c.x) <= EXACT_TOLERANCE))) r.notices = [...r.notices, `Your answer is rounded; the exact solution${good.length > 1 ? 's are' : ' is'} ${good.map((g) => `${v} = ${g.text}`).join(', ')}.`];
    r.status = 'checked';
    r.work = vals === null ? { status: 'unverifiable', findings: [], checkedSteps: [{ line: claim, ok: null }] }
      : same ? { status: 'correct', findings: [], checkedSteps: [{ line: claim, ok: true }] }
        : { status: 'incorrect', checkedSteps: [{ line: claim, ok: false }], findings: [{ kind: keptExtraneous ? 'invalid-operation' : 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue: keptExtraneous ? 'Your answer includes a value that does not satisfy the original equation.' : 'A solution is missing.', why: keptExtraneous ? 'Squaring or multiplying by an expression with the variable can create extraneous solutions; they make the original equation false or undefined.' : 'Every value that satisfies the original equation must be listed.', correction: r.answer!.text, hint: 'Substitute each of your answers into the original equation.' }] };
    if (r.work.findings.length > 0) r.hints = [r.work.findings[0]!.hint, ...r.hints];
  }
  return Object.freeze(r);
}

// ---------- radical equations ----------

const hasSqrt = (n: Node): boolean => n.t === 'fn' && n.name === 'sqrt' ? true : n.t === 'bin' ? hasSqrt(n.a) || hasSqrt(n.b) : 'a' in n ? hasSqrt(n.a) : false;
const countSqrt = (n: Node): number => (n.t === 'fn' && n.name === 'sqrt' ? 1 + countSqrt(n.a) : n.t === 'bin' ? countSqrt(n.a) + countSqrt(n.b) : 'a' in n ? countSqrt(n.a) : 0);

/** Write side as k·√A + C with k a nonzero constant and C, A polynomials. */
function radicalForm(n: Node, budget: Budget): { k: Rational; A: Node; C: Node } | null {
  if (n.t === 'fn' && n.name === 'sqrt') return { k: ONE, A: n.a, C: int(0) };
  if (n.t === 'neg') { const f = radicalForm(n.a, budget); return f && { k: Q(-f.k.n, f.k.d), A: f.A, C: { t: 'neg', a: f.C } }; }
  if (n.t === 'bin' && n.op === '*' && n.a.t === 'num') { const f = radicalForm(n.b, budget); return f && f.C.t === 'num' && isZero(f.C.v) ? { k: Q(n.a.v.n * f.k.n, n.a.v.d * f.k.d), A: f.A, C: int(0) } : null; }
  if (n.t === 'bin' && (n.op === '+' || n.op === '-')) {
    if (hasSqrt(n.a) && !hasSqrt(n.b)) { const f = radicalForm(n.a, budget); return f && { ...f, C: { t: 'bin', op: n.op, a: f.C, b: n.b } }; }
    if (hasSqrt(n.b) && !hasSqrt(n.a)) { const f = radicalForm(n.b, budget); return f && { k: n.op === '-' ? Q(-f.k.n, f.k.d) : f.k, A: f.A, C: n.op === '-' ? { t: 'bin', op: '-', a: n.a, b: f.C } : { t: 'bin', op: '+', a: n.a, b: f.C } }; }
  }
  return null;
}

function radicalTask(input: AdvancedInput, lhsT: string, rhsT: string, budget: Budget): ScientificResult {
  let lhs = parseExpr(lhsT); let rhs = parseExpr(rhsT);
  if (countSqrt(lhs) + countSqrt(rhs) !== 1) throw new UnsupportedError('unsupported', 'Only equations with exactly one square root containing the variable are supported.');
  if (!hasSqrt(lhs)) [lhs, rhs] = [rhs, lhs];
  const form = radicalForm(lhs, budget);
  if (form === null) throw new UnsupportedError('unsupported', 'Write the equation so the square root appears as k√(…) plus other terms.');
  // k√A = rhs − C  →  √A = (rhs − C)/k
  const other: Node = { t: 'bin', op: '/', a: { t: 'bin', op: '-', a: rhs, b: form.C }, b: { t: 'num', v: form.k.n < 0n ? Q(-form.k.n, form.k.d) : form.k, text: formatRational(form.k.n < 0n ? Q(-form.k.n, form.k.d) : form.k) } };
  const otherSigned: Node = form.k.n < 0n ? { t: 'neg', a: other } : other;
  const A = polyFromNode(form.A, budget); const B = polyFromNode(otherSigned, budget);
  const v = singleVar(A, B);
  const squared = polySub(A, polyMul(B, B, budget));
  const cands = realRoots(squared, v, budget);
  const check = (x: number) => { const l = fnum(lhs, new Map([[v, x]])); const r = fnum(rhs, new Map([[v, x]])); return Number.isFinite(l) && Number.isFinite(r) && Math.abs(l - r) <= 1e-9 * Math.max(1, Math.abs(l)); };
  const good = cands.filter((c) => check(c.x)); const bad = cands.filter((c) => !check(c.x));
  const r: Mutable = baseResult('mathematics', 'radical-equation');
  r.interpretation = `Solve ${printNode(lhs)} = ${printNode(rhs)}`;
  r.steps = [
    { text: 'Isolate the square root.', math: `√(${printNode(form.A)}) = ${printPoly(B, [v])}` },
    { text: 'Domain: the expression under the root must be ≥ 0, and the other side must be ≥ 0 because a square root is never negative.', math: `${printPoly(A, [v])} ≥ 0 and ${printPoly(B, [v])} ≥ 0` },
    { text: 'Square both sides.', math: `${printPoly(A, [v])} = (${printPoly(B, [v])})²` },
    { text: 'Solve the resulting equation.', math: `${printPoly(squared, [v])} = 0 → ${cands.length === 0 ? 'no real solutions' : cands.map((c) => `${v} = ${c.text}`).join(' or ')}` },
    { text: 'Squaring can create extraneous solutions: check each candidate in the original equation.', math: cands.map((c) => `${v} = ${c.text} ${check(c.x) ? '✓' : '✗ extraneous'}`).join('; ') || 'nothing to check', checked: true },
  ];
  r.answer = { text: good.length === 0 ? 'no solution' : good.map((c) => `${v} = ${c.text}`).join(' or ') };
  const sub = substitutionCheck(lhs, rhs, v, cands, (c) => good.some((g) => g.x === c.x), budget);
  r.verification = { method: sub.method, passed: sub.passed, detail: good.length === 0 ? 'no candidate satisfies the original equation' : `each solution satisfies the original equation${bad.length > 0 ? ' and each rejected candidate does not' : ''} ${sub.passed ? '✓' : '✗'}` };
  if (bad.length > 0) r.notices = [`Extraneous solution${bad.length > 1 ? 's' : ''} rejected: ${bad.map((c) => `${v} = ${c.text}`).join(', ')}.`];
  r.concepts = [concept('Radical equation', 'Isolate the root and square both sides. Squaring is not reversible, so every candidate must be checked in the original equation.')];
  r.hints = ['Get the square root on its own first.', 'Square both sides (square the whole other side, not term by term).', 'Check every answer in the original equation.'];
  r.examTips = ['Write “reject” next to extraneous solutions and say why.'];
  return claimRoots(r, input, good, v);
}

// ---------- dispatcher ----------

const hasVarDenominator = (n: Node): boolean => n.t === 'bin' && n.op === '/' && /[a-z]/i.test(printNode(n.b).replace(/π|e\b/g, '')) ? true : n.t === 'bin' ? hasVarDenominator(n.a) || hasVarDenominator(n.b) : 'a' in n ? hasVarDenominator(n.a) : false;

function bodyOf(line: string): string {
  const t = line.includes(':') ? line.slice(line.lastIndexOf(':') + 1) : line;
  return t.replace(/^\s*(solve|simplify|find|for which values of [a-z] is|when is|the equation|the inequality|reduce|write in simplest form)\b\s*/gi, '').replace(/^\s*(the\s+)?(equation|inequality|expression)\s+/i, '').replace(/\s+for\s+[a-z]\s*$/i, '').replace(/[?.]\s*$/, '').trim();
}

export const ALGEBRA: AdvancedCapability = Object.freeze({
  id: 'algebra', topic: 'algebra',
  matches: (l: string) => /[<>≤≥]|√|sqrt|\\sqrt|\/\s*\(?\s*[a-z]|inequalit/.test(l),
  analyze: (input: AdvancedInput, budget: Budget) => {
    const line = input.text.split('\n')[0]!;
    const body = bodyOf(line);
    if (/[<>≤≥]/.test(body)) return inequalityTask(input, budget);
    if (!body.includes('=')) {
      // Simplify a rational expression with a variable denominator.
      let node: Node; try { node = parseExpr(body); } catch { return null; }
      // Batch 4 (D): further lines are the student's steps; the step checker compares them exactly.
      // A restriction written with a step ("x + 1 for x != 1") is not an equation (S6-F24).
      if (input.lines.length >= 2 && input.lines.slice(1).every((l) => !/=/.test(l.text.replace(/!=|=\/=/g, '≠')) && /[a-z0-9]/i.test(l.text))) return null;
      if (hasVarDenominator(node) && !hasSqrt(node)) return rationalSimplifyTask(input, body, budget);
      return null;
    }
    // P2: "Simplify A = B" claims that A simplifies to B: it is checked as a simplification (the core
    // step checker), never solved as an equation. Before, "Simplify (x² − 9)/(x − 3) = x + 4" was
    // answered "no solution", labelled verified-exact, and the wrong simplification was not marked.
    if (/^\s*(?:simplify|reduce|write in simplest form)\b/i.test(line.includes(':') ? line.slice(line.lastIndexOf(':') + 1) : line)) return null;
    const [l, ...rest] = body.split('='); if (rest.length !== 1) return null;
    let a: Node; let b: Node; try { a = parseExpr(l!); b = parseExpr(rest[0]!); } catch { return null; }
    if (hasSqrt(a) || hasSqrt(b)) { const t = printNode(a) + printNode(b); if (/√\([^)]*[a-z]/.test(t)) return radicalTask(input, l!, rest[0]!, budget); return null; }
    if (hasVarDenominator(a) || hasVarDenominator(b)) return rationalEquationTask(input, l!, rest[0]!, budget);
    return null;
  },
});

// ---------- nonlinear systems (one linear equation, substitution) ----------


export function splitEquations(text: string): string[] {
  const body = text;
  return body.split(/\n|;|,(?![^(]*\))|\band\b/).map((s) => s.replace(/^[^=]*:\s*/, '').replace(/^\s*((solve|find)\s+)?(the\s+)?(pair of\s+)?(simultaneous(ly)?\s+)?(linear\s+)?(equations?|system( of equations)?)?\s*/i, '').replace(/[.?]\s*$/, '').trim()).filter((s) => s.includes('='));
}

// P2: "f(x) = 2x + 1" defines a function; "f(3) = 7" under it is a value of f. Read here as products,
// the two were solved as a system in "f" and "x" ("x = 3, f = 7/3", labelled verified). The core
// engine reads function notation.
const FUNCTION_DEFINITION = /(?:^|[^a-z])[fgh]\s*\(\s*[a-z]\s*\)\s*=/i;

function nonlinearSystem(input: AdvancedInput, budget: Budget): ScientificResult | null {
  if (input.lines.some((l) => FUNCTION_DEFINITION.test(l.text))) return null;
  const eqs = splitEquations(input.text);
  if (eqs.length < 2 || eqs.length > LIMITS.maxSystemSize) return null;
  // Linear systems written on one line (the core engine reads one equation per line).
  const nonEmptyLines = input.lines.filter((l) => l.text.includes('=')).length;
  if (nonEmptyLines < eqs.length) {
    let parsed: { lhs: Node; rhs: Node }[] | null = null;
    try { parsed = eqs.map((e) => { const [l, r] = e.split('='); return { lhs: parseExpr(l!), rhs: parseExpr(r!) }; }); } catch { parsed = null; }
    const linear = parsed !== null && parsed.every((e) => { try { const p = polySub(polyFromNode(e.lhs, budget), polyFromNode(e.rhs, budget)); return [...p.values()].every((t) => t.mono.reduce((a, [, k]) => a + k, 0) <= 1); } catch { return false; } });
    if (linear) {
      const sol = solveSystem(parsed!, budget);
      const r: Mutable = baseResult('mathematics', 'linear-system');
      r.interpretation = `Solve simultaneously: ${eqs.join('; ')}`;
      r.steps = [...sol.steps];
      r.answer = { text: sol.text };
      r.alternatives = [...sol.alternatives];
      r.verification = { method: sol.method, passed: sol.verified, detail: sol.verification };
      if (sol.status !== 'unique') r.status = 'solved';
      r.concepts = [concept('Simultaneous linear equations', 'Eliminate or substitute one variable at a time; check the solution in every original equation.')];
      r.hints = ['Line up the variables and choose one to eliminate.', 'Add or subtract multiples of the equations.', 'Substitute back to find the other variable.'];
      r.examTips = ['Check your answer in both original equations.'];
      return Object.freeze(r);
    }
  }
  if (eqs.length !== 2) return null;
  const P = eqs.map((e) => { const [l, r, ...x] = e.split('='); if (r === undefined || x.length > 0) return null; try { return polySub(polyFromNode(parseExpr(l!), budget), polyFromNode(parseExpr(r), budget)); } catch { return null; } });
  if (P.some((p) => p === null)) return null;
  const [p1, p2] = P as [Poly, Poly];
  const vars = [...new Set([...variablesOf(p1), ...variablesOf(p2)])].sort();
  if (vars.length !== 2) return null;
  const deg = (p: Poly) => Math.max(0, ...[...p.values()].map((t) => t.mono.reduce((s, [, e]) => s + e, 0)));
  if (deg(p1) <= 1 && deg(p2) <= 1) return null; // linear: the core engine handles it
  const [lin, other] = deg(p1) <= 1 ? [p1, p2] : deg(p2) <= 1 ? [p2, p1] : [null, null];
  if (lin === null || other === null) throw new UnsupportedError('unsupported', 'Systems are supported when at least one equation is linear (solved by substitution).');
  // Solve the linear equation for the variable with the simpler coefficient.
  const coef = (v: string) => [...lin.values()].find((t) => t.mono.length === 1 && t.mono[0]![0] === v)?.c ?? ZERO;
  const [sv, keep] = !isZero(coef(vars[1]!)) && (isZero(coef(vars[0]!)) || toNumber(coef(vars[1]!)) ** 2 === 1) ? [vars[1]!, vars[0]!] : [vars[0]!, vars[1]!];
  const a = coef(sv);
  if (isZero(a)) throw new UnsupportedError('unsupported', 'The linear equation does not contain both variables.');
  const expr = polyScale(polySub(lin, polyScale(polyFromUni([ZERO, a], sv), ONE)), qdiv(Q(-1n), a)); // sv = expr(keep)
  const sub = polySubstitute(other, sv, expr, budget);
  if (variablesOf(sub).some((w) => w !== keep)) throw new UnsupportedError('unsupported', 'Substitution did not give an equation in one variable.');
  const steps: Step[] = [
    { text: `Rearrange the linear equation for ${sv}.`, math: `${sv} = ${printPoly(expr, [keep])}` },
    { text: `Substitute into the other equation.`, math: `${printPoly(sub, [keep])} = 0` },
  ];
  const roots = isConstant(sub) ? [] : realRoots(sub, keep, budget);
  if (isConstant(sub) && isZero(constantOf(sub))) throw new UnsupportedError('unsupported', 'The equations are dependent: there are infinitely many solutions.');
  const sols = roots.map((r) => {
    const svVal = r.exact !== null ? formatRational(polyEval(expr, new Map([[keep, r.exact]]))) : approx(uniCoefficients(expr, keep).reduceRight((acc, c) => acc * r.x + toNumber(c), 0));
    return { r, svVal, svNum: uniCoefficients(expr, keep).reduceRight((acc, c) => acc * r.x + toNumber(c), 0) };
  });
  steps.push({ text: `Solve for ${keep}, then substitute back to find ${sv}.`, math: sols.length === 0 ? 'no real solutions' : sols.map((s) => `${keep} = ${s.r.text} → ${sv} = ${s.svVal}`).join('; '), checked: true });
  const ord = (s: (typeof sols)[number]) => (vars[0] === keep ? `(${s.r.text}, ${s.svVal})` : `(${s.svVal}, ${s.r.text})`);
  const r: Mutable = baseResult('mathematics', 'nonlinear-system');
  r.interpretation = `Solve simultaneously: ${eqs.join('; ')}`;
  r.steps = steps;
  r.answer = { text: sols.length === 0 ? 'no real solutions (the graphs do not meet)' : `${sols.map((s) => `${keep} = ${s.r.text}, ${sv} = ${s.svVal}`).join(' or ')}; as points (${vars[0]}, ${vars[1]}): ${sols.map(ord).join(' and ')}` };
  const ok = sols.every((s) => [p1, p2].every((p) => { const m = new Map([[keep, s.r.x], [sv, s.svNum]]); let tot = 0; for (const t of p.values()) tot += toNumber(t.c) * t.mono.reduce((acc, [w, e]) => acc * m.get(w)! ** e, 1); return Math.abs(tot) < 1e-7; }));
  r.verification = { method: 'Substitution into both equations', passed: ok, detail: ok ? 'every pair satisfies both equations ✓' : 'a pair fails an equation' };
  r.concepts = [concept('Substitution method', 'Make one variable the subject of the linear equation and substitute into the non-linear one, giving an equation in one variable.')];
  r.hints = ['Rearrange the linear equation to make one variable the subject.', 'Substitute into the other equation and solve.', 'Find the matching value of the other variable for each solution.'];
  r.examTips = ['Pair up the values correctly: each x has its own y.'];
  return Object.freeze(r);
}

export const SYSTEMS: AdvancedCapability = Object.freeze({
  id: 'nonlinear-systems', topic: 'systems',
  matches: (l: string) => (l.match(/=/g) ?? []).length >= 2,
  analyze: (input: AdvancedInput, budget: Budget) => nonlinearSystem(input, budget),
});
