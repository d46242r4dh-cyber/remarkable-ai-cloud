// Agent 3: checking student work (F19, F20). Every reported error is proven by exact
// calculation; the *diagnosis* of its cause is labelled 'likely' where it is a best
// explanation. Unreadable or ambiguous work is reported as unverifiable, never as wrong.
import { LIMITS, LimitError, ScienceDomainError, UnsupportedError } from './shared/limits.ts';
import type { Budget } from './shared/limits.ts';
import type { ErrorFinding } from './shared/result.ts';
import { Q, eq, isZero, isInteger, formatRational, div, neg, sign, fromDecimalString } from './rational.ts';
import type { Rational } from './rational.ts';
import { parseStatement, printNode } from './parser.ts';
import type { Node, Statement } from './parser.ts';
import { normalizeMathText } from './latex.ts';
import { evaluate, formatValue, leftToRightValue, valueEquals, vneg, toNum } from './evaluate.ts';
import type { Value } from './evaluate.ts';
import type { Poly, Term } from './polynomial.ts';
import { polyFromNode, polySub, polyEquals, polyScale, polyIsZero, isConstant, constantOf, printPoly, variablesOf, polyEval, uniCoefficients, monoKey, totalDegree } from './polynomial.ts';
import { solveEquation, formatRoots } from './solve.ts';
import { mistakeVariants, exprEqual } from './mistakes.ts';
import type { EquationSolution } from './solve.ts';

export interface WorkCheck {
  readonly status: 'correct' | 'incorrect' | 'unverifiable';
  readonly findings: readonly ErrorFinding[];
  readonly checkedSteps: readonly { readonly line: string; readonly ok: boolean | null }[];
  readonly notes: readonly string[];
  /** The mode used to read the work. */
  readonly mode: 'arithmetic' | 'simplification' | 'equation-steps' | 'none';
  /** S6-F24: values the first expression excludes but the final one does not (a cancelled factor). */
  readonly lost?: { readonly v: string; readonly values: readonly Rational[]; readonly original: string };
  /** P2: every value the first expression excludes, when it is a one-variable rational expression whose exclusions are all found exactly. */
  readonly domain?: Domain;
}
export interface Domain { readonly v: string; readonly original: string; readonly excluded: readonly Rational[] }

// ---------- excluded values (S6-F24) ----------

const ZERO_NODE: Node = { t: 'num', v: Q(0n), text: '0' };
function varsOf(n: Node, out = new Set<string>()): Set<string> {
  if (n.t === 'var') out.add(n.name);
  if ('a' in n) varsOf(n.a, out);
  if (n.t === 'bin') varsOf(n.b, out);
  return out;
}
/** The values a one-variable expression excludes (zeros of every denominator, including negative powers); null when they cannot all be found exactly. */
function exclusions(n: Node, v: string, budget: Budget): Rational[] | null {
  const dens: Node[] = [];
  const walk = (x: Node): void => {
    if (x.t === 'bin') {
      if (x.op === '/') dens.push(x.b);
      if (x.op === '^' && (x.b.t === 'neg' || (x.b.t === 'num' && sign(x.b.v) < 0))) dens.push(x.a);
      walk(x.a); walk(x.b);
    } else if ('a' in x) walk(x.a);
  };
  walk(n);
  const out: Rational[] = [];
  for (const d of dens) {
    if (!hasVars(d)) continue;
    let s;
    try { s = solveEquation(d, ZERO_NODE, budget, v); } catch (e) {
      if (e instanceof UnsupportedError || e instanceof LimitError || e instanceof ScienceDomainError) return null;
      throw e;
    }
    if (!s.complete || (s.kind !== 'linear' && s.kind !== 'quadratic' && s.kind !== 'polynomial' && s.kind !== 'contradiction')) return null;
    for (const g of s.roots) {
      if (g.kind !== 'rational') return null;
      if (!out.some((q) => eq(q, g.q))) out.push(g.q);
    }
  }
  return out;
}
/** Only numbers, letters, + − × ÷ and whole-number powers: its domain is everything but the zeros of its denominators. */
function rationalFunction(n: Node): boolean {
  if (n.t === 'num' || n.t === 'var' || n.t === 'const') return true;
  if (n.t === 'neg') return rationalFunction(n.a);
  if (n.t !== 'bin') return false;
  if (n.op === '^') {
    const e = n.b.t === 'neg' ? n.b.a : n.b;
    return e.t === 'num' && isInteger(e.v) && rationalFunction(n.a);
  }
  return rationalFunction(n.a) && rationalFunction(n.b);
}
/**
 * A correct simplification, with the values the first expression excludes that the final form no longer
 * excludes (S6-F24) and, for a rational expression, every value it excludes (P2: to judge a stated restriction).
 */
function withExclusions(out: WorkCheck, first: Node, last: Node, budget: Budget): WorkCheck {
  if (out.status !== 'correct') return out;
  const vs = varsOf(first);
  if (vs.size !== 1) return out;
  const v = [...vs][0]!;
  const a = exclusions(first, v, budget);
  if (a === null) return out;
  const b = exclusions(last, v, budget);
  const original = printNode(first);
  const values = b === null ? [] : a.filter((q) => !b.some((p) => eq(p, q)));
  const lost = values.length === 0 ? undefined : { v, values, original };
  const domain = rationalFunction(first) ? { v, original, excluded: a } : undefined;
  return lost === undefined && domain === undefined ? out : Object.freeze({ ...out, ...(lost === undefined ? {} : { lost }), ...(domain === undefined ? {} : { domain }) });
}

const NE = String.raw`(?:≠|!=|=\/=)`;
const RESTRICTION_TAIL = new RegExp(String.raw`(?:\s*,\s*|\s+(?:for|where|when|provided(?:\s+that)?|if|with)\s+|\s+)\(?\s*([a-z])\s*${NE}\s*(±?\s*-?\d+(?:\.\d+)?(?:\/\d+)?)\s*\)?\s*$`, 'i');
/** A restriction written after a result ("x + 1, x ≠ 1", "1 for x != 0", "x + 1 (x ≠ 1)"), peeled off the line. */
export function peelRestrictions(text: string): { text: string; stated: { v: string; value: string }[] } {
  let t = text; const stated: { v: string; value: string }[] = [];
  for (let i = 0; i < 4; i++) {
    const m = RESTRICTION_TAIL.exec(t);
    if (m === null || m.index === 0) break;
    stated.unshift({ v: m[1]!.toLowerCase(), value: m[2]!.replace(/\s+/g, '') });
    t = t.slice(0, m.index).replace(/\s*(?:,|\band)\s*$/i, '');
  }
  return { text: t, stated };
}
const asRational = (s: string): Rational => { const [a, b] = s.split('/'); return b === undefined ? fromDecimalString(a!) : div(fromDecimalString(a!), fromDecimalString(b)); };
/**
 * S6-F24: a simplification that cancels a factor is correct only where the original is defined.
 * Returns the condition and the note for the student: whether they stated the restriction.
 */
const statedValues = (v: string, stated: readonly { v: string; value: string }[]): Rational[] =>
  stated.filter((x) => x.v === v).flatMap((x) => { try { const q = asRational(x.value.replace(/^±/, '')); return x.value.startsWith('±') ? [q, neg(q)] : [q]; } catch { return []; } });
export function restrictionNote(lost: NonNullable<WorkCheck['lost']>, stated: readonly { v: string; value: string }[]): { condition: string; note: string } {
  const vals = lost.values.map(formatRational);
  const condition = `${lost.v} ≠ ${vals.join(' and ')}`;
  const said = statedValues(lost.v, stated);
  const missing = lost.values.filter((q) => !said.some((p) => eq(p, q)));
  const why = `${lost.original} is undefined at ${lost.v} = ${vals.join(' and ')}, so the simplified form is equal to it only for ${condition}`;
  return { condition, note: missing.length === 0 ? `You stated the restriction ${condition} ✓: ${why}.` : `${why[0]!.toUpperCase()}${why.slice(1)}. Write the restriction ${condition} with your answer.` };
}
/**
 * P2: a stated restriction at a value where the original (rational) expression IS defined is wrong, whether or
 * not a factor was cancelled. Before, it was passed over and the work marked correct ("x + 3, x ≠ 4" for
 * (x² − 9)/(x − 3); "2x/(x − 1), x ≠ 2").
 */
export function wrongRestriction(domain: Domain, stated: readonly { v: string; value: string }[]): ErrorFinding | undefined {
  const { v, original, excluded } = domain;
  const wrong = statedValues(v, stated).filter((q) => !excluded.some((p) => eq(p, q)));
  if (wrong.length === 0) return undefined;
  const at = (qs: readonly Rational[]): string => qs.map((q) => `${v} = ${formatRational(q)}`).join(' and ');
  return finding({
    kind: 'domain', step: 0, stepText: `${v} ≠ ${wrong.map(formatRational).join(', ')}`, confidence: 'certain',
    issue: `The restriction ${wrong.map((q) => `${v} ≠ ${formatRational(q)}`).join(' and ')} is wrong: ${original} is defined at ${at(wrong)}.`,
    why: excluded.length === 0
      ? `A restriction excludes only the values that make a denominator of the ORIGINAL expression zero; ${original} has none, so it needs no restriction.`
      : `A restriction excludes only the values that make a denominator of the ORIGINAL expression zero; here that is ${at(excluded)}.`,
    correction: excluded.length === 0 ? 'no restriction' : `${v} ≠ ${excluded.map(formatRational).join(' and ')}`,
    hint: 'Set each denominator of the original expression equal to zero, before cancelling, to find the restrictions.',
  });
}

interface Part { readonly node: Node; readonly line: number }
interface Logical { readonly text: string; readonly lines: number[]; readonly st: Statement | null; readonly error?: string }

function joinContinuations(lines: readonly string[]): { text: string; lines: number[] }[] {
  const out: { text: string; lines: number[] }[] = [];
  lines.forEach((raw, i) => {
    const t = raw.trim();
    if (t.startsWith('=') && out.length > 0) { const last = out[out.length - 1]!; last.text += ` ${t}`; last.lines.push(i + 1); }
    else out.push({ text: t, lines: [i + 1] });
  });
  return out;
}

function partsOf(st: Statement, lines: number[]): Part[] {
  const nodes = st.kind === 'expression' ? [st.expr] : st.kind === 'equation' ? [st.lhs, st.rhs] : st.parts;
  // Parts written on continuation lines map one-to-one onto those lines after the first.
  return nodes.map((node, i) => ({ node, line: lines.length > 1 ? (lines[Math.max(0, i - (nodes.length - lines.length))] ?? lines[0]!) : lines[0]! }));
}

function hasVars(n: Node): boolean {
  if (n.t === 'var') return true;
  if ('a' in n && hasVars(n.a)) return true;
  return n.t === 'bin' && hasVars(n.b);
}

function finding(f: ErrorFinding): ErrorFinding { return Object.freeze(f); }

// ---------- arithmetic ----------

function compareNumeric(prev: Part, cur: Part, stepNo: number, budget: Budget, notes: string[]): ErrorFinding | null | 'skip' {
  let vp: Value; let vc: Value;
  try { vp = evaluate(prev.node, { budget }); } catch (e) { return invalid(e, prev, stepNo); }
  try { vc = evaluate(cur.node, { budget }); } catch (e) { return invalid(e, cur, stepNo); }
  if (valueEquals(vp, vc)) return null;
  if (vp.kind === 'approx' || vc.kind === 'approx') {
    const a = toNum(vp); const b = toNum(vc);
    if (Math.abs(a - b) <= 0.01 * Math.max(Math.abs(a), Math.abs(b))) { notes.push(`Step ${stepNo} differs only slightly (${formatValue(vp)} vs ${formatValue(vc)}); this may be rounding, so it was not marked wrong.`); return 'skip'; }
  }
  const shown = printNode(cur.node);
  const correct = `${printNode(prev.node)} = ${formatValue(vp)}`;
  const ltr = leftToRightValue(prev.node);
  if (ltr !== null && vc.kind === 'exact' && eq(ltr, vc.q)) {
    return finding({
      kind: 'order-of-operations', step: stepNo, stepText: shown, confidence: 'likely',
      issue: `${printNode(prev.node)} was evaluated as ${formatValue(vc)}, which is what you get by working strictly from left to right.`,
      why: 'Multiplication and division must be done before addition and subtraction (and powers before both), unless brackets say otherwise.',
      correction: correct,
      hint: 'Which operation in this expression should be done first? Look for multiplication or division before adding or subtracting.',
    });
  }
  if (valueEquals(vc, vneg(vp))) {
    return finding({
      kind: 'sign', step: stepNo, stepText: shown, confidence: 'likely',
      issue: `The result has the wrong sign: ${formatValue(vc)} instead of ${formatValue(vp)}.`,
      why: 'The size of the number is right but the sign is not. Remember: negative × negative is positive, and subtracting a negative adds.',
      correction: correct,
      hint: 'Check the sign rules for each operation with negative numbers in this step.',
    });
  }
  return finding({
    kind: 'arithmetic', step: stepNo, stepText: shown, confidence: 'certain',
    issue: `${printNode(prev.node)} does not equal ${formatValue(vc)}.`,
    why: `Calculating exactly gives ${formatValue(vp)}, so the written value ${formatValue(vc)} is not equal to the previous expression.`,
    correction: correct,
    hint: `Recalculate ${printNode(prev.node)} carefully, one operation at a time.`,
  });
}

function invalid(e: unknown, p: Part, stepNo: number): ErrorFinding | 'skip' {
  if (e instanceof ScienceDomainError) {
    return finding({
      kind: 'invalid-operation', step: Math.max(stepNo, 1), stepText: printNode(p.node), confidence: 'certain',
      issue: `${printNode(p.node)} contains an undefined operation.`, why: e.message,
      correction: 'This expression has no numerical value; the operation cannot be carried out.',
      hint: 'Check whether you are dividing by zero or taking the square root (or logarithm) of a number where it is not defined.',
    });
  }
  if (e instanceof UnsupportedError || e instanceof LimitError) return 'skip';
  throw e;
}

// ---------- algebraic simplification ----------

function counterexample(a: Poly, b: Poly): string {
  const vars = [...new Set([...variablesOf(a), ...variablesOf(b)])];
  for (const val of [1, 2, 3, -1, -2, 5, 7]) {
    const m = new Map(vars.map((v) => [v, Q(BigInt(val))] as const));
    const x = polyEval(a, m); const y = polyEval(b, m);
    if (!eq(x, y)) return `At ${vars.map((v) => `${v} = ${val}`).join(', ')} the previous expression equals ${formatRational(x)} but this one equals ${formatRational(y)}, so they are not equal.`;
  }
  return 'The two expressions are different polynomials, so they are not equal for every value.';
}

function flipOneTerm(p: Poly): { flipped: Poly; term: Term }[] {
  return [...p.values()].map((t) => { const m = new Map(p); m.set(monoKey(t.mono), { mono: t.mono, c: neg(t.c) }); return { flipped: m, term: t }; });
}

/** Additive terms as written (before collecting), each flipped in turn. */
function flipWrittenTerm(n: Node, budget: Budget): { flipped: Poly; term: string }[] {
  const terms: { node: Node; negative: boolean }[] = [];
  const walk = (x: Node, negative: boolean): void => {
    if (x.t === 'bin' && (x.op === '+' || x.op === '-')) { walk(x.a, negative); walk(x.b, x.op === '-' ? !negative : negative); }
    else terms.push({ node: x, negative });
  };
  walk(n, false);
  if (terms.length < 2 || terms.length > LIMITS.maxTerms) return [];
  const polys = terms.map((t) => { const p = polyFromNode(t.node, budget); return t.negative ? polyScale(p, Q(-1n)) : p; });
  return terms.map((t, i) => ({
    flipped: polys.reduce<Poly>((acc, p, k) => polySub(acc, k === i ? p : polyScale(p, Q(-1n))), new Map()),
    term: `${t.negative ? '-' : '+'}${printNode(t.node)}`,
  }));
}

function termText(t: Term): string { return printPoly(new Map([[monoKey(t.mono), t]])); }

function containsDistribution(n: Node): boolean {
  if (n.t === 'bin' && n.op === '*' && [n.a, n.b].some((x) => x.t === 'bin' && (x.op === '+' || x.op === '-'))) return true;
  if ('a' in n && containsDistribution(n.a)) return true;
  return n.t === 'bin' && containsDistribution(n.b);
}

function compareAlgebraic(prev: Part, cur: Part, stepNo: number, budget: Budget): ErrorFinding | null | 'skip' {
  // Batch 4: exact equality as polynomials, or as rational functions (cross-multiplication).
  const same = exprEqual(prev.node, cur.node, budget);
  if (same === null) return 'skip';
  if (same) return null;
  const shown = printNode(cur.node);
  let A: Poly | null = null; let B: Poly | null = null;
  try { A = polyFromNode(prev.node, budget); B = polyFromNode(cur.node, budget); } catch (e) {
    if (!(e instanceof UnsupportedError || e instanceof LimitError || e instanceof ScienceDomainError)) throw e;
  }
  const correction = A !== null ? `${printNode(prev.node)} = ${printPoly(A)}` : `${printNode(prev.node)} is not equal to ${shown}`;
  const witness = A !== null && B !== null ? counterexample(A, B) : 'Substituting a value such as x = 2 into both gives different results.';
  // Batch 4 (D): a known mistake applied once to the previous line gives exactly the student's line.
  for (const m of mistakeVariants(prev.node)) {
    if (exprEqual(m.node, cur.node, budget) === true) {
      return finding({ kind: m.pattern === 'invalid-cancellation' ? 'invalid-operation' : 'algebraic-transformation', pattern: m.pattern, step: stepNo, stepText: shown, confidence: 'likely', issue: m.issue, why: `${m.why} ${witness}`.trim(), correction, hint: m.hint });
    }
  }
  if (A !== null && B !== null) {
    for (const { flipped, term } of flipOneTerm(B)) {
      if (polyEquals(flipped, A)) {
        return finding({
          kind: 'sign', step: stepNo, stepText: shown, confidence: 'likely',
          issue: `The term ${termText(term)} has the wrong sign.`,
          why: `With ${termText({ mono: term.mono, c: neg(term.c) })} instead, the expression would equal the previous line exactly. ${counterexample(A, B)}`,
          correction, hint: `Check the sign of the term ${termText(term)}. Multiplying a negative by a positive gives a negative.`,
        });
      }
    }
  }
  const distribution = containsDistribution(prev.node);
  return finding({
    kind: 'algebraic-transformation', step: stepNo, stepText: shown, confidence: distribution ? 'likely' : 'certain',
    issue: distribution ? 'The expansion is not equal to the original: it looks like the factor outside the brackets was not multiplied by every term inside.' : 'This expression is not equal to the previous one.',
    why: witness, correction,
    hint: distribution ? 'Multiply the factor outside the brackets by every term inside the brackets.' : 'Substitute a simple number such as 1 into both expressions to find where they stop being equal.',
  });
}

// ---------- equation steps ----------

interface Eq { readonly lhs: Node; readonly rhs: Node; readonly L: Poly; readonly R: Poly; readonly P: Poly; readonly line: number; readonly text: string }

function proportional(a: Poly, b: Poly): boolean {
  if (polyIsZero(a) || polyIsZero(b)) return polyIsZero(a) && polyIsZero(b);
  const ta = [...a.values()][0]!; const tb = b.get(monoKey(ta.mono));
  if (tb === undefined) return false;
  return polyEquals(polyScale(a, div(tb.c, ta.c)), b);
}

function solutionKey(s: EquationSolution): string | null {
  if (!s.complete) return null;
  if (s.kind === 'identity' || s.kind === 'contradiction') return s.kind;
  return s.roots.map((r) => (r.kind === 'rational' ? formatRational(r.q) : `${formatRational(r.p)}±${formatRational(r.s)}√${r.rad}`)).sort().join('|');
}

function solveQuiet(e: Eq, budget: Budget): EquationSolution | null {
  try { return solveEquation(e.lhs, e.rhs, budget); } catch (err) {
    if (err instanceof UnsupportedError || err instanceof LimitError || err instanceof ScienceDomainError) return null;
    throw err;
  }
}

function finalForm(e: Eq): { v: string; c: Rational } | null {
  if (e.lhs.t === 'var' && isConstant(e.R)) return { v: e.lhs.name, c: constantOf(e.R) };
  if (e.rhs.t === 'var' && isConstant(e.L)) return { v: e.rhs.name, c: constantOf(e.L) };
  return null;
}

function isZeroProductForm(e: Eq): boolean {
  return polyIsZero(e.R) && e.lhs.t === 'bin' && e.lhs.op === '*';
}

function diagnoseEquation(prev: Eq, cur: Eq, budget: Budget, sp: EquationSolution | null, sc: EquationSolution | null): ErrorFinding {
  const stepNo = cur.line;
  const shown = cur.text;
  const v = variablesOf(prev.P)[0] ?? 'x';
  const correctText = sp !== null ? formatRoots(sp) : '';
  // (a) an operation applied to one side only
  const dl = polySub(cur.L, prev.L); const dr = polySub(cur.R, prev.R);
  if ((isConstant(dl) && !polyIsZero(dl) && polyIsZero(dr)) || (isConstant(dr) && !polyIsZero(dr) && polyIsZero(dl))) {
    const side = polyIsZero(dr) ? 'left' : 'right';
    const other = side === 'left' ? 'right' : 'left';
    const c = constantOf(polyIsZero(dr) ? dl : dr);
    const op = c.n < 0n ? `subtracted ${formatRational(neg(c))}` : `added ${formatRational(c)}`;
    return finding({
      kind: 'one-sided-operation', step: stepNo, stepText: shown, confidence: 'likely',
      issue: `It looks like you ${op} on the ${side} side only.`,
      why: `An equation stays balanced only if the same operation is done to both sides. The ${other} side was left unchanged.`,
      correction: side === 'left' ? `${printPoly(cur.L)} = ${printPoly(polyAddConst(prev.R, c))}` : `${printPoly(polyAddConst(prev.L, c))} = ${printPoly(cur.R)}`,
      hint: 'Whatever you do to one side of an equation, you must also do to the other side.',
    });
  }
  // (b) final answer missing solutions (zero-product form) or division by the variable
  const ff = finalForm(cur);
  if (ff !== null && sp !== null && sp.roots.some((r) => r.kind === 'rational' && eq(r.q, ff.c))) {
    const missing = sp.roots.filter((r) => !(r.kind === 'rational' && eq(r.q, ff.c)));
    const missingText = missing.map((r) => (r.kind === 'rational' ? `${v} = ${formatRational(r.q)}` : 'an irrational root')).join(' and ');
    if (isZeroProductForm(prev) || variablesOf(prev.P).length !== 1 || uniCoefficients(prev.P, v)[0] === undefined || !isZero(uniCoefficients(prev.P, v)[0]!)) {
      return finding({
        kind: 'final-answer', step: stepNo, stepText: shown, confidence: 'certain',
        issue: `${v} = ${formatRational(ff.c)} is a solution, but it is not the only one.`,
        why: `The previous line has another solution: ${missingText}. ${isZeroProductForm(prev) ? 'A product is zero when any one of its factors is zero, so every factor gives a solution.' : ''}`.trim(),
        correction: correctText, hint: 'How many solutions can this equation have? Check every factor (or use the discriminant).',
      });
    }
    return finding({
      kind: 'invalid-operation', step: stepNo, stepText: shown, confidence: 'likely',
      issue: `It looks like both sides were divided by an expression containing ${v}.`,
      why: `Dividing by ${v} is only allowed when ${v} ≠ 0, so the solution${missing.length > 1 ? 's' : ''} ${missingText} ${missing.length > 1 ? 'were' : 'was'} lost.`,
      correction: `${correctText} (move every term to one side and factor instead of dividing)`,
      hint: `Instead of dividing by ${v}, move everything to one side and factor out ${v}.`,
    });
  }
  // (c) a single term with the wrong sign (typically a term moved without changing sign)
  for (const side of ['L', 'R'] as const) {
    for (const { flipped, term } of [...flipWrittenTerm(side === 'L' ? cur.lhs : cur.rhs, budget), ...flipOneTerm(cur[side]).map((x) => ({ flipped: x.flipped, term: termText(x.term) }))]) {
      const P = side === 'L' ? polySub(flipped, cur.R) : polySub(cur.L, flipped);
      if (proportional(prev.P, P)) {
        return finding({
          kind: 'sign', step: stepNo, stepText: shown, confidence: 'likely',
          issue: `The term ${term} on the ${side === 'L' ? 'left' : 'right'} side has the wrong sign.`,
          why: 'When a term moves to the other side of an equation, it changes sign, because you are really subtracting (or adding) it on both sides.',
          correction: side === 'L' ? `${printPoly(flipped)} = ${printPoly(cur.R)}` : `${printPoly(cur.L)} = ${printPoly(flipped)}`,
          hint: `Moving a term across the equals sign means doing the opposite operation. Check the sign of ${term}.`,
        });
      }
    }
  }
  // (c2) Batch 4: a term moved across "=" without changing sign: the left side lost T while the right
  // side gained T (it should have lost it too): cur.L − prev.L = −(cur.R − prev.R) ≠ 0.
  {
    const dL = polySub(cur.L, prev.L); const dR = polySub(cur.R, prev.R);
    if (!polyIsZero(dL) && polyEquals(dL, polyScale(dR, Q(-1n)))) {
      const fixedR = polySub(cur.R, polyScale(dR, Q(2n)));
      return finding({
        kind: 'sign', pattern: 'term-moved-without-sign-change', step: stepNo, stepText: shown, confidence: 'likely',
        issue: `A term was moved to the other side without changing its sign.`,
        why: `Moving ${printPoly(polyScale(dL, Q(-1n)))} across the equals sign means subtracting it from both sides, so it appears as ${printPoly(dL)} on the other side.`,
        correction: `${printPoly(cur.L)} = ${printPoly(fixedR)}`,
        hint: 'When a term moves across the equals sign, does its sign stay the same or change?',
      });
    }
  }
  // (d) one constant is miscalculated
  const lead = [...cur.P.values()].find((t) => t.mono.length > 0);
  const leadPrev = lead === undefined ? undefined : prev.P.get(monoKey(lead.mono));
  if (lead !== undefined && leadPrev !== undefined) {
    const expected = polyScale(prev.P, div(lead.c, leadPrev.c));
    const d = polySub(cur.P, expected);
    if (isConstant(d) && !polyIsZero(d)) {
      const fixedR = polyAddConst(cur.R, constantOf(d));
      return finding({
        kind: 'arithmetic', step: stepNo, stepText: shown, confidence: 'certain',
        issue: 'A number in this step was calculated incorrectly.',
        why: `The variable part is consistent with the previous line, but the constant is not: the right side should be ${printPoly(fixedR)}, not ${printPoly(cur.R)}.`,
        correction: `${printPoly(cur.L)} = ${printPoly(fixedR)}`,
        hint: 'Redo the arithmetic on the numbers in this step.',
      });
    }
  }
  // (e) generic non-equivalence with a concrete witness
  const witness = sp?.roots.find((r) => r.kind === 'rational');
  let why = 'This equation does not have the same solutions as the previous line.';
  if (witness?.kind === 'rational') {
    const holds = (e: Eq) => isZero(polyEval(e.P, new Map([[v, witness.q]])));
    if (!holds(cur)) why = `${v} = ${formatRational(witness.q)} satisfies the previous line but not this one, so the two equations are not equivalent.`;
  } else if (sc !== null && sp !== null) why = `The previous line gives ${formatRoots(sp)}, but this line gives ${formatRoots(sc)}.`;
  return finding({
    kind: 'algebraic-transformation', step: stepNo, stepText: shown, confidence: 'certain',
    issue: 'This step changes the solutions of the equation.', why, correction: correctText === '' ? 'Redo this step.' : `The solution should be ${correctText}.`,
    hint: 'Check that this step does exactly the same thing to both sides of the previous line.',
  });
}

function polyAddConst(p: Poly, c: Rational): Poly { return polySub(p, new Map([['', { mono: [], c: neg(c) }]])); }

// ---------- entry point ----------

/** Check lines of student work. `intent` disambiguates a single line such as "2(x+3) = 2x+6". */
export function checkWork(rawLines: readonly string[], budget: Budget, intent?: 'simplify' | 'solve'): WorkCheck {
  if (rawLines.length > LIMITS.maxLines) throw new LimitError('maxLines', 'There are more lines of work than the supported limit.');
  const notes: string[] = [];
  const logical: Logical[] = joinContinuations(rawLines).map(({ text, lines }) => {
    try { return { text, lines, st: parseStatement(normalizeMathText(text)) }; } catch (e) {
      if (e instanceof UnsupportedError || e instanceof LimitError) return { text, lines, st: null, error: e.message };
      throw e;
    }
  });
  const steps: { line: string; ok: boolean | null }[] = rawLines.map((l) => ({ line: l, ok: null }));
  const findings: ErrorFinding[] = [];
  const mark = (line: number, ok: boolean | null) => { if (steps[line - 1] !== undefined) steps[line - 1]!.ok = ok; };
  const firstBad = logical.findIndex((l) => l.st === null);
  const usable = firstBad < 0 ? logical : logical.slice(0, firstBad);
  if (firstBad >= 0) notes.push(`Line ${logical[firstBad]!.lines[0]} could not be read reliably (${logical[firstBad]!.error ?? 'unreadable'}); checking stopped there.`);
  const result = (mode: WorkCheck['mode']): WorkCheck => {
    const status = findings.length > 0 ? 'incorrect' : firstBad >= 0 || steps.some((s) => s.ok === null) ? 'unverifiable' : 'correct';
    return Object.freeze({ status, findings: Object.freeze(findings), checkedSteps: Object.freeze(steps.map((s) => Object.freeze(s))), notes: Object.freeze(notes), mode });
  };
  if (usable.length === 0) return result('none');

  const anyVars = usable.some((l) => partsOf(l.st!, l.lines).some((p) => hasVars(p.node)));

  // Arithmetic: every logical line checked on its own.
  if (!anyVars) {
    for (const l of usable) {
      const parts = partsOf(l.st!, l.lines);
      if (parts.length < 2) { notes.push(`Line ${l.lines[0]} has no "=" so there is nothing to check.`); continue; }
      let ok = true;
      for (let j = 1; j < parts.length; j++) {
        const f = compareNumeric(parts[j - 1]!, parts[j]!, l.lines.length > 1 ? parts[j]!.line : j, budget, notes);
        if (f === 'skip') { ok = false; mark(parts[j]!.line, null); break; }
        if (f !== null) { findings.push(f); ok = false; mark(parts[j]!.line, false); break; }
      }
      if (ok) for (const n of l.lines) mark(n, true);
      if (findings.length > 0) break;
    }
    return result('arithmetic');
  }

  // Simplification chain.
  const single = usable.length === 1 ? usable[0]! : null;
  if (single !== null && (single.st!.kind === 'chain' || single.lines.length > 1 || (intent === 'simplify' && single.st!.kind === 'equation'))) {
    const parts = partsOf(single.st!, single.lines);
    mark(parts[0]!.line, true);
    for (let j = 1; j < parts.length; j++) {
      const stepNo = single.lines.length > 1 ? parts[j]!.line : j;
      const f = compareAlgebraic(parts[j - 1]!, parts[j]!, stepNo, budget);
      if (f === 'skip') { mark(parts[j]!.line, null); notes.push(`Step ${stepNo} is outside the supported algebra, so it was not checked.`); break; }
      if (f !== null) { findings.push(f); mark(parts[j]!.line, false); if (single.lines.length === 1) mark(single.lines[0]!, false); break; }
      mark(parts[j]!.line, true);
    }
    return withExclusions(result('simplification'), parts[0]!.node, parts[parts.length - 1]!.node, budget);
  }

  // Batch 4: expression lines written one under another ("3(x + 4)" then "3x + 12") are steps of a
  // simplification; each is compared with the line before it, and checking stops at the earliest error.
  if (usable.length >= 2 && usable.every((l) => l.st!.kind === 'expression')) {
    const parts = usable.map((l) => partsOf(l.st!, l.lines)[0]!);
    mark(parts[0]!.line, true);
    for (let j = 1; j < parts.length; j++) {
      const f = compareAlgebraic(parts[j - 1]!, parts[j]!, parts[j]!.line, budget);
      if (f === 'skip') { mark(parts[j]!.line, null); notes.push(`Line ${parts[j]!.line} is outside the supported algebra, so it was not checked.`); break; }
      if (f !== null) { findings.push(f); mark(parts[j]!.line, false); if (j + 1 < parts.length) notes.push('Lines after the first error were not judged.'); break; }
      mark(parts[j]!.line, true);
    }
    return withExclusions(result('simplification'), parts[0]!.node, parts[parts.length - 1]!.node, budget);
  }

  // Equation-solving steps.
  if (usable.every((l) => l.st!.kind === 'equation') && usable.length >= 2) {
    const eqs: Eq[] = [];
    for (const l of usable) {
      const st = l.st as Extract<Statement, { kind: 'equation' }>;
      try {
        const L = polyFromNode(st.lhs, budget); const R = polyFromNode(st.rhs, budget);
        eqs.push({ lhs: st.lhs, rhs: st.rhs, L, R, P: polySub(L, R), line: l.lines[0]!, text: l.text });
      } catch (e) {
        if (e instanceof UnsupportedError || e instanceof LimitError || e instanceof ScienceDomainError) { notes.push(`Line ${l.lines[0]} is outside the supported algebra, so checking stopped there.`); break; }
        throw e;
      }
    }
    const allVars = new Set(eqs.flatMap((e) => variablesOf(e.P)));
    if (eqs.length < 2 || allVars.size > 1) {
      if (allVars.size > 1) notes.push('Steps with several variables are only compared for proportionality; other steps were not judged.');
      return result('equation-steps');
    }
    mark(eqs[0]!.line, true);
    const firstSolution = solveQuiet(eqs[0]!, budget);
    for (let i = 1; i < eqs.length; i++) {
      const prev = eqs[i - 1]!; const cur = eqs[i]!;
      if (proportional(prev.P, cur.P)) { mark(cur.line, true); continue; }
      const sp = solveQuiet(prev, budget); const sc = solveQuiet(cur, budget);
      const kp = sp === null ? null : solutionKey(sp); const kc = sc === null ? null : solutionKey(sc);
      if (kp !== null && kp === kc) {
        mark(cur.line, true);
        // Correct, but a large jump straight to the answer: say which working is missing (not an error).
        if (finalForm(cur) !== null && (totalDegree(prev.P) >= 2 || /[()/]/.test(prev.text))) {
          notes.push(`Missing working (not an error): line ${cur.line} goes straight from "${prev.text.slice(0, 60)}" to the answer. Show the intermediate step (${totalDegree(prev.P) >= 2 ? 'factorising, completing the square or the quadratic formula' : 'expanding brackets or clearing fractions'}) so that method marks can be awarded.`);
        }
        continue;
      }
      if (sp === null || kp === null || (sc === null && totalDegree(cur.P) > 2)) { mark(cur.line, null); notes.push(`Line ${cur.line} could not be verified with the supported methods.`); break; }
      findings.push(diagnoseEquation(prev, cur, budget, sp, sc));
      mark(cur.line, false);
      // Later lines: say whether they follow correctly from the mistaken line.
      if (i + 1 < eqs.length) {
        const follows = eqs.slice(i + 1).every((e, k) => proportional((k === 0 ? cur : eqs[i + k]!).P, e.P) || solutionKey(solveQuiet(e, budget) ?? sc!) === (sc === null ? null : solutionKey(sc)));
        notes.push(follows ? 'The lines after the mistake follow correctly from it, so only the one step needs fixing.' : 'The lines after the mistake were not checked further.');
      }
      break;
    }
    if (findings.length === 0 && firstSolution !== null) {
      const last = eqs[eqs.length - 1]!;
      const ff = finalForm(last);
      if (ff !== null && firstSolution.roots.length > 1) {
        const sp = solveQuiet(eqs[eqs.length - 2]!, budget);
        if (sp !== null) findings.push(diagnoseEquation(eqs[eqs.length - 2]!, last, budget, sp, null));
      }
    }
    return result('equation-steps');
  }

  notes.push('A single equation was given without a request (solve or simplify), so it was not judged.');
  return result('none');
}

export interface AnswerVerification { readonly correct: boolean; readonly detail: string; readonly complete: boolean | null }

/** Verify a student's final answer ("x = 4", "x = 2 or x = 3") against the original equation. */
export function verifyAnswer(question: string, answer: string, budget: Budget): AnswerVerification {
  const q = parseStatement(normalizeMathText(question));
  if (q.kind !== 'equation') throw new UnsupportedError('unsupported', 'The question is not an equation.');
  const claims = answer.split(/\s*(?:,|;|\bor\b|\band\b)\s*/i).filter((s) => s.length > 0).map((s) => {
    const st = parseStatement(normalizeMathText(s));
    if (st.kind !== 'equation' || st.lhs.t !== 'var') throw new UnsupportedError('ambiguous', 'The answer should look like "x = 4".');
    return { v: st.lhs.name, value: evaluate(st.rhs, { budget }) };
  });
  const texts: string[] = []; let ok = true;
  for (const c of claims) {
    const vars = new Map<string, Value>([[c.v, c.value]]);
    const l = evaluate(q.lhs, { budget, vars }); const r = evaluate(q.rhs, { budget, vars });
    const good = valueEquals(l, r);
    ok &&= good;
    texts.push(`Substituting ${c.v} = ${formatValue(c.value)}: left side = ${formatValue(l)}, right side = ${formatValue(r)} ${good ? '✓' : '✗'}`);
  }
  let complete: boolean | null = null;
  try {
    const s = solveEquation(q.lhs, q.rhs, budget);
    if (s.complete && s.kind !== 'literal') {
      const n = s.roots.reduce((k, r) => k + (r.kind === 'rational' ? 1 : 2), 0);
      complete = claims.length >= n;
      if (ok && !complete) texts.push(`The equation has ${n} solutions, but only ${claims.length} ${claims.length === 1 ? 'was' : 'were'} given.`);
    }
  } catch (e) { if (!(e instanceof UnsupportedError || e instanceof LimitError || e instanceof ScienceDomainError)) throw e; }
  return { correct: ok && complete !== false, detail: texts.join('\n'), complete };
}
