// Agent 3 Batch 4 (D): mistake models for algebraic steps. Each model applies ONE common error at
// ONE place in the previous expression. If the student's line equals that mistaken expression
// exactly, while it does not equal the correct one, the cause is reported as "likely". The verdict
// that the step is wrong never depends on these models: it comes from exact equality.
import type { Budget } from './shared/limits.ts';
import { LimitError, ScienceDomainError, UnsupportedError } from './shared/limits.ts';
import type { Node } from './parser.ts';
import { polyFromNode, polyEquals, polyMul, polySub, polyIsZero } from './polynomial.ts';
import { ratFrom } from './advanced/algebra.ts';
import { Q } from './rational.ts';

export type MistakePattern = 'distribution' | 'exponent-rule' | 'power-of-sum' | 'invalid-cancellation';

export interface Mistake {
  readonly node: Node;
  readonly pattern: MistakePattern;
  readonly issue: string;
  readonly why: string;
  readonly hint: string;
}

const num = (n: bigint): Node => ({ t: 'num', v: Q(n), text: String(n) });
const bin = (op: '+' | '-' | '*' | '/' | '^', a: Node, b: Node): Node => ({ t: 'bin', op, a, b });

/** Signed terms of a sum written with + and − (left-associative tree). */
function terms(n: Node): { sign: 1 | -1; node: Node }[] {
  if (n.t === 'bin' && (n.op === '+' || n.op === '-')) {
    const right = terms(n.b).map((t) => ({ sign: (n.op === '-' ? -t.sign : t.sign) as 1 | -1, node: t.node }));
    return [...terms(n.a), ...right];
  }
  return [{ sign: 1, node: n }];
}
function sum(ts: readonly { sign: 1 | -1; node: Node }[]): Node {
  let acc: Node = ts[0]!.sign === 1 ? ts[0]!.node : { t: 'neg', a: ts[0]!.node };
  for (const t of ts.slice(1)) acc = bin(t.sign === 1 ? '+' : '-', acc, t.node);
  return acc;
}
const isSum = (n: Node) => n.t === 'bin' && (n.op === '+' || n.op === '-');
const intOf = (n: Node): bigint | null => (n.t === 'num' && n.v.d === 1n ? n.v.n : null);
const powerOfVar = (n: Node): { v: string; k: bigint } | null => {
  if (n.t === 'var') return { v: n.name, k: 1n };
  if (n.t === 'bin' && n.op === '^' && n.a.t === 'var') { const k = intOf(n.b); return k === null ? null : { v: n.a.name, k }; }
  return null;
};

/** Mistaken versions of this node itself (not its children). */
function local(n: Node): Mistake[] {
  const out: Mistake[] = [];
  if (n.t === 'bin' && n.op === '*') {
    for (const [k, s] of [[n.a, n.b], [n.b, n.a]] as const) {
      if (!isSum(s) || isSum(k)) continue;
      const ts = terms(s);
      if (ts.length < 2) continue;
      out.push({ node: sum([{ sign: ts[0]!.sign, node: bin('*', k, ts[0]!.node) }, ...ts.slice(1)]), pattern: 'distribution', issue: 'The factor outside the brackets was multiplied by the first term only.', why: 'The distributive law multiplies the outside factor by EVERY term inside the brackets: k(a + b) = ka + kb.', hint: 'Multiply the number outside the brackets by each term inside, one at a time.' });
    }
    const a = powerOfVar(n.a); const b = powerOfVar(n.b);
    if (a !== null && b !== null && a.v === b.v && (a.k !== 1n || b.k !== 1n)) {
      out.push({ node: bin('^', { t: 'var', name: a.v }, num(a.k * b.k)), pattern: 'exponent-rule', issue: 'The exponents were multiplied instead of added.', why: `When multiplying powers of the same base, ADD the exponents: ${a.v}^${a.k} × ${a.v}^${b.k} = ${a.v}^${a.k + b.k}.`, hint: 'Multiplying powers with the same base: what happens to the exponents?' });
    }
  }
  if (n.t === 'neg' && isSum(n.a)) {
    const ts = terms(n.a);
    out.push({ node: sum([{ sign: (-ts[0]!.sign) as 1 | -1, node: ts[0]!.node }, ...ts.slice(1)]), pattern: 'distribution', issue: 'The minus sign in front of the brackets was applied to the first term only.', why: '−(a + b) = −a − b: the minus sign changes the sign of EVERY term inside the brackets.', hint: 'A minus sign before brackets changes the sign of each term inside.' });
  }
  if (n.t === 'bin' && n.op === '-' && isSum(n.b)) {
    const ts = terms(n.b);
    out.push({ node: sum([...terms(n.a), { sign: (-ts[0]!.sign) as 1 | -1, node: ts[0]!.node }, ...ts.slice(1)]), pattern: 'distribution', issue: 'Only the first term in the subtracted brackets changed sign.', why: 'a − (b + c) = a − b − c: subtracting a bracket subtracts every term in it.', hint: 'When you remove brackets after a minus sign, change the sign of each term inside.' });
  }
  if (n.t === 'bin' && n.op === '^') {
    const base = powerOfVar(n.a); const k = intOf(n.b);
    if (base !== null && base.k !== 1n && k !== null && n.a.t === 'bin') {
      out.push({ node: bin('^', { t: 'var', name: base.v }, num(base.k + k)), pattern: 'exponent-rule', issue: 'The exponents were added instead of multiplied.', why: `A power of a power MULTIPLIES the exponents: (${base.v}^${base.k})^${k} = ${base.v}^${base.k * k}.`, hint: 'Raising a power to a power: add or multiply the exponents?' });
    }
    if (isSum(n.a) && k !== null && k >= 2n && k <= 4n) {
      const ts = terms(n.a);
      if (k % 2n === 0n && ts.some((t) => t.sign === -1)) out.push({ node: sum(ts.map((t) => ({ sign: t.sign, node: bin('^', t.node, num(k)) }))), pattern: 'power-of-sum', issue: 'The power was applied to each term separately.', why: 'A power does not distribute over addition or subtraction: (a − b)^2 = a^2 − 2ab + b^2, not a^2 − b^2.', hint: 'Write the power as repeated multiplication, for example (a − b)(a − b), and expand.' });
      out.push({ node: sum(ts.map((t) => ({ sign: (k % 2n === 0n ? 1 : t.sign) as 1 | -1, node: bin('^', t.node, num(k)) }))), pattern: 'power-of-sum', issue: 'The power was applied to each term separately.', why: `A power does not distribute over addition: (a + b)^2 = a^2 + 2ab + b^2, not a^2 + b^2.`, hint: 'Write the power as repeated multiplication, for example (a + b)(a + b), and expand.' });
    }
    if (n.a.t === 'bin' && n.a.op === '*' && k !== null) {
      out.push({ node: bin('*', n.a.a, bin('^', n.a.b, n.b)), pattern: 'exponent-rule', issue: 'The power was applied to only one factor of the product.', why: '(ab)^n = a^n b^n: the power applies to every factor inside the brackets.', hint: 'Apply the power to each factor in the brackets.' });
    }
  }
  if (n.t === 'bin' && n.op === '/') {
    const a = powerOfVar(n.a); const b = powerOfVar(n.b);
    if (a !== null && b !== null && a.v === b.v && b.k !== 0n && a.k % b.k === 0n && b.k !== 1n) {
      out.push({ node: bin('^', { t: 'var', name: a.v }, num(a.k / b.k)), pattern: 'exponent-rule', issue: 'The exponents were divided instead of subtracted.', why: `When dividing powers of the same base, SUBTRACT the exponents: ${a.v}^${a.k} ÷ ${a.v}^${b.k} = ${a.v}^${a.k - b.k}.`, hint: 'Dividing powers with the same base: what happens to the exponents?' });
    }
    if (isSum(n.a)) {
      const ts = terms(n.a);
      for (let i = 0; i < ts.length && ts.length <= 4; i++) {
        out.push({ node: sum(ts.map((t, j) => (j === i ? { sign: t.sign, node: bin('/', t.node, n.b) } : t))), pattern: 'invalid-cancellation', issue: 'Only one term of the numerator was divided by the denominator.', why: '(a + b)/c = a/c + b/c: the denominator divides the WHOLE numerator. You can only cancel a factor that is common to every term.', hint: 'Can the denominator be factored out of every term of the numerator? If not, it cannot be cancelled.' });
      }
      if (isSum(n.b)) {
        const ds = terms(n.b);
        if (ds.length === ts.length && ts.length === 2) {
          out.push({ node: sum(ts.map((t, j) => ({ sign: t.sign, node: bin('/', t.node, ds[j]!.node) }))), pattern: 'invalid-cancellation', issue: 'Terms were cancelled across a sum, term by term.', why: 'Only common FACTORS cancel. Terms joined by + or − cannot be cancelled separately: (a + b)/(c + d) is not a/c + b/d.', hint: 'Factorise the numerator and the denominator first; then cancel only identical factors.' });
        }
      }
    }
  }
  return out;
}

/** Every version of n with exactly one mistake applied somewhere in it (bounded). */
export function mistakeVariants(n: Node, limit = 40): Mistake[] {
  const out: Mistake[] = [...local(n)];
  const rebuild = (child: 'a' | 'b') => {
    const c = (n as unknown as Record<string, Node>)[child];
    if (c === undefined || typeof c !== 'object' || c === null || !('t' in c)) return;
    for (const m of mistakeVariants(c, limit)) { if (out.length >= limit) return; out.push({ ...m, node: { ...(n as object), [child]: m.node } as Node }); }
  };
  if (n.t === 'bin') { rebuild('a'); rebuild('b'); } else if ('a' in n) rebuild('a');
  return out.slice(0, limit);
}

/** Exact equality of two expressions as polynomials, or as rational functions by cross-multiplication. null: not decidable here. */
export function exprEqual(a: Node, b: Node, budget: Budget): boolean | null {
  try { return polyEquals(polyFromNode(a, budget), polyFromNode(b, budget)); } catch (e) { if (!(e instanceof UnsupportedError || e instanceof LimitError || e instanceof ScienceDomainError)) throw e; }
  try {
    const A = ratFrom(a, budget); const B = ratFrom(b, budget);
    return polyIsZero(polySub(polyMul(A.n, B.d, budget), polyMul(B.n, A.d, budget)));
  } catch (e) { if (e instanceof UnsupportedError || e instanceof LimitError || e instanceof ScienceDomainError) return null; throw e; }
}
