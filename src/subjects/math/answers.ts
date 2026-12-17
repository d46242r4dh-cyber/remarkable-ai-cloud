// Agent 3: a student's final answer line for an equation (R9-M01, R9-M02). Reads root sets
// such as "x = 2 or x = 3", "x = 2, x = 3", "x = 2, 3" and "x = 2 and x = 3", and checks every
// value by exact substitution into the original equation, plus the number of solutions.
// A wrong value is a verified error; a missing solution is reported without revealing it.
import { LimitError, ScienceDomainError, UnsupportedError } from './shared/limits.ts';
import type { Budget } from './shared/limits.ts';
import type { ErrorFinding } from './shared/result.ts';
import { parseExpression, printNode } from './parser.ts';
import type { Node } from './parser.ts';
import { evaluate, formatValue, valueEquals, vsub, exact, toNum } from './evaluate.ts';
import type { Value } from './evaluate.ts';
import { solveEquation, formatRoots } from './solve.ts';
import type { EquationSolution } from './solve.ts';
import { Q, add, sub, sign, toNumber } from './rational.ts';
import type { Rational } from './rational.ts';

export interface FinalAnswer { readonly variable: string; readonly values: readonly { readonly text: string; readonly node: Node }[] }

const MAX_VALUES = 8;

function collectVars(n: Node): string[] {
  const out: string[] = [];
  const walk = (x: Node) => { if (x.t === 'var') { if (!out.includes(x.name)) out.push(x.name); return; } if ('a' in x) walk(x.a); if (x.t === 'bin') walk(x.b); };
  walk(n);
  return out;
}

/** "x = 2 or x = 4" → {x, [2, 4]}. Null when the line is not a list of values for one variable. */
export function parseFinalAnswer(text: string): FinalAnswer | null {
  const t = text.trim().replace(/^(?:so|therefore|answer|final answer|my answer)\s*[:,]?\s*/i, '').replace(/[.;]\s*$/, '');
  if (t.length === 0 || t.length > 200) return null;
  const head = /^([a-zA-Z])\s*=\s*(.+)$/.exec(t);
  if (head === null) return null;
  const v = head[1]!;
  const parts = head[2]!.split(/\s*(?:,|\bor\b|\band\b)\s*/).filter((p) => p.length > 0);
  if (parts.length === 0 || parts.length > MAX_VALUES) return null;
  const values: { text: string; node: Node }[] = [];
  for (const raw of parts) {
    const p = raw.replace(new RegExp(`^${v}\\s*=\\s*`), '');
    if (p.includes('=')) return null;
    let node: Node;
    try { node = parseExpression(p.replace(/^±\s*/, '')); } catch { return null; }
    if (collectVars(node).length > 0) return null;
    if (/^±/.test(p)) { values.push({ text: p.replace(/^±\s*/, ''), node }, { text: `-${p.replace(/^±\s*/, '')}`, node: { t: 'neg', a: node } as Node }); }
    else values.push({ text: p, node });
  }
  return values.length > MAX_VALUES ? null : { variable: v, values };
}

const DECIMAL = /^-?\s*\d+\.(\d{1,8})$/;
const rootNumbers = (sol: EquationSolution): number[] => sol.roots.flatMap((z) => z.kind === 'rational' ? [toNumber(z.q)]
  : [toNumber(z.p) - toNumber(z.s) * Math.sqrt(Number(z.rad)), toNumber(z.p) + toNumber(z.s) * Math.sqrt(Number(z.rad))]);

/**
 * R3: a value written as a decimal to d places is right when a solution rounds to it: a root found
 * exactly lies within half a unit of its last place, or, when not every root could be found, the
 * polynomial lhs − rhs changes sign across that interval (exact rational arithmetic, so a root lies
 * there). Before, "x = 2.41" for x = 1 ± √2 was reported as "not a solution".
 */
function roundsToRoot(lhs: Node, rhs: Node, v: string, sol: EquationSolution, q: Rational, places: number, budget: Budget): boolean {
  const half = Q(5n, 10n ** BigInt(places + 1));
  if (rootNumbers(sol).some((z) => Math.abs(z - toNumber(q)) <= toNumber(half) * (1 + 1e-9))) return true;
  if (sol.complete) return false;
  const signAt = (t: Rational): number => {
    const at = new Map([[v, exact(t)]]);
    const d = vsub(evaluate(lhs, { budget, vars: at }), evaluate(rhs, { budget, vars: at }));
    return d.kind === 'exact' ? sign(d.q) : Number.NaN;
  };
  try { const a = signAt(sub(q, half)); const b = signAt(add(q, half)); return Number.isFinite(a) && Number.isFinite(b) && a * b <= 0; }
  catch (e) { if (e instanceof UnsupportedError || e instanceof LimitError || e instanceof ScienceDomainError) return false; throw e; }
}

/** The result of checking a final answer: findings (empty when correct), whether it was checked, whether the
 *  check covered every solution (false when the equation could not be solved completely), and notes. */
export interface FinalAnswerCheck { readonly findings: ErrorFinding[]; readonly checked: boolean; readonly complete: boolean; readonly notes: readonly string[] }
const UNCHECKED: FinalAnswerCheck = { findings: [], checked: false, complete: false, notes: [] };

/** Check a final answer against an equation. */
export function checkFinalAnswer(lhs: Node, rhs: Node, ans: FinalAnswer, line: number, budget: Budget): FinalAnswerCheck {
  const vars = new Set([...collectVars(lhs), ...collectVars(rhs)]);
  if (vars.size !== 1 || !vars.has(ans.variable)) return UNCHECKED;
  const v = ans.variable;
  let sol;
  try { sol = solveEquation(lhs, rhs, budget); } catch (e) { if (e instanceof UnsupportedError || e instanceof LimitError || e instanceof ScienceDomainError) return UNCHECKED; throw e; }
  if (sol.kind === 'identity' || sol.kind === 'literal') return UNCHECKED;
  const findings: ErrorFinding[] = [];
  const stepText = `${v} = ${ans.values.map((x) => x.text).join(' or ')}`;
  const distinct: Value[] = [];
  const rounded: string[] = [];
  // P2: the solutions the answer gives are counted by WHICH root each value is, so a ± pair counts as
  // two ("x = 1 or x = √2" for x = 1, ±√2 is incomplete) and a root written twice, exactly and as a
  // decimal, counts once. Before, a ± pair counted as one solution: such answers were marked correct.
  const known = rootNumbers(sol);
  const hit = new Set<number>();
  let unmatched = 0;
  const count = (x: number, tol: number): void => {
    let best = -1;
    known.forEach((z, i) => { if (Math.abs(z - x) <= tol && (best < 0 || Math.abs(z - x) < Math.abs(known[best]! - x))) best = i; });
    if (best >= 0) hit.add(best); else unmatched++;
  };
  for (const x of ans.values) {
    let val: Value; let l: Value; let r: Value;
    try {
      val = evaluate(x.node, { budget });
      if (distinct.some((d) => valueEquals(d, val))) continue;
      distinct.push(val);
      const at = new Map([[v, val]]);
      l = evaluate(lhs, { budget, vars: at }); r = evaluate(rhs, { budget, vars: at });
    } catch (e) {
      if (e instanceof ScienceDomainError) {
        findings.push(Object.freeze({ kind: 'domain', step: line, stepText, confidence: 'certain', issue: `${v} = ${x.text} is not allowed: substituting it makes the equation undefined (${e.message}).`, why: 'A value that makes any part of the equation undefined cannot be a solution (it is extraneous).', correction: '', hint: 'Check each value in the original equation before giving it as an answer.' }));
        continue;
      }
      if (e instanceof UnsupportedError || e instanceof LimitError) return UNCHECKED;
      throw e;
    }
    if (!valueEquals(vsub(l, r), { kind: 'exact', q: { n: 0n, d: 1n } } as Value) && !valueEquals(l, r)) {
      const dec = DECIMAL.exec(x.text.trim());
      if (dec !== null && val.kind === 'exact' && roundsToRoot(lhs, rhs, v, sol, val.q, dec[1]!.length, budget)) { rounded.push(x.text.trim()); count(toNum(val), 5 * 10 ** -(dec[1]!.length + 1) * (1 + 1e-9)); continue; }
      findings.push(Object.freeze({ kind: 'final-answer', step: line, stepText, confidence: 'certain', issue: `${v} = ${x.text} is not a solution: substituting it gives ${printNode(lhs)} = ${formatValue(l)} on the left but ${formatValue(r)} on the right.`, why: 'Every value in the final answer must make the original equation true.', correction: '', hint: `Substitute ${v} = ${x.text} into the original equation. Do both sides agree?` }));
      continue;
    }
    count(toNum(val), 1e-9 * Math.max(1, Math.abs(toNum(val))));
  }
  const expected = sol.kind === 'contradiction' ? 0 : sol.complete ? sol.roots.reduce((k, z) => k + (z.kind === 'rational' ? 1 : 2), 0) : -1;
  const given = hit.size + unmatched;
  if (expected >= 0 && given < expected) {
    findings.push(Object.freeze({ kind: 'final-answer', step: line, stepText, confidence: 'certain', issue: `The answer is incomplete: the equation has ${expected} solution${expected === 1 ? '' : 's'}, but ${given === 0 ? 'none of the values given is one' : `only ${given} ${given === 1 ? 'is' : 'are'} given`}.`, why: sol.kind === 'quadratic' ? 'A quadratic equation can have two solutions; each factor set equal to zero gives one.' : 'Every solution of the equation must be listed.', correction: '', hint: 'Set each factor equal to zero (or use the formula) and list every solution.' }));
  }
  const correction = sol.kind === 'contradiction' ? 'no solution' : undefined;
  const full = correction ?? formatRoots(sol);
  const notes: string[] = [];
  if (rounded.length > 0) {
    notes.push(sol.complete ? `${v} = ${rounded.join(', ')} ${rounded.length > 1 ? 'are' : 'is'} rounded; the exact solution${sol.roots.length === 1 && sol.roots[0]!.kind === 'rational' ? ' is' : 's are'} ${full}.`
      : `${v} = ${rounded.join(', ')} ${rounded.length > 1 ? 'are' : 'is'} rounded: the equation changes sign within half a unit of the last decimal place written, so a solution lies there.`);
  }
  if (!sol.complete && findings.length === 0) notes.push('The equation could not be solved completely with the supported methods, so it is not known whether a solution is missing.');
  return { findings: findings.map((f) => Object.freeze({ ...f, correction: full })), checked: true, complete: sol.complete || sol.kind === 'contradiction', notes };
}
