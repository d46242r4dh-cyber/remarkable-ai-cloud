// EXPERIMENTAL — Agent 11 isolated research prototype (F11.3 PART B): formula-equivalence signatures for search.
// NOT production code and NOT a computer-algebra system. Agent 3 owns mathematics. This module maps
// recognized formulas to a canonical string so that trivially equivalent spellings index alike:
//   F = m a  ≡  F = a·m  ≡  m*a = F          E_k = 1/2 m v^2  ≡  E_k = m v^2 / 2
//   θ / \theta / theta  ≡  theta            v_{0}  ≡  v_0                   a - b  ≡  -b + a
// Deliberately NOT equated (ambiguous or beyond scope): "ma" vs "m a" (a multi-character variable may be
// meant — never silently split), rearrangements across "=" (F - m a = 0), distributivity, trig identities.

import { fnv1a } from './common.ts';
import { type Node, parseExpression } from './expression.ts';

type C = { readonly op: 'num'; readonly v: number } | { readonly op: 'var'; readonly name: string }
  | { readonly op: '+' | '*'; readonly args: readonly C[] } | { readonly op: '^'; readonly base: C; readonly exp: C }
  | { readonly op: 'call'; readonly fn: string; readonly arg: C };

const fmt = (v: number): string => (Object.is(v, -0) ? 0 : Number(v.toPrecision(12))).toString();
const NUM = (v: number): C => ({ op: 'num', v });

function key(c: C): string {
  switch (c.op) {
    case 'num': return fmt(c.v);
    case 'var': return c.name;
    case 'call': return `${c.fn}(${key(c.arg)})`;
    case '^': return `pow(${key(c.base)},${key(c.exp)})`;
    default: return `${c.op}(${c.args.map(key).join(',')})`;
  }
}

function assoc(op: '+' | '*', parts: readonly C[]): C {
  const flat: C[] = [];
  for (const p of parts) if (p.op === op) flat.push(...p.args); else flat.push(p);
  let constant = op === '+' ? 0 : 1;
  const rest: C[] = [];
  for (const p of flat) if (p.op === 'num') constant = op === '+' ? constant + p.v : constant * p.v; else rest.push(p);
  if (op === '*' && constant === 0) return NUM(0);
  const identity = op === '+' ? 0 : 1;
  const args = [...(constant !== identity || rest.length === 0 ? [NUM(constant)] : []), ...rest].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  return args.length === 1 ? args[0]! : { op, args };
}

function canon(n: Node): C {
  switch (n.t) {
    case 'num': return NUM(n.value);
    case 'var': return { op: 'var', name: n.name };
    case 'neg': return assoc('*', [NUM(-1), canon(n.arg)]);
    case 'call': return { op: 'call', fn: n.fn, arg: canon(n.arg) };
    case 'bin': {
      const a = canon(n.left), b = canon(n.right);
      switch (n.op) {
        case '+': return assoc('+', [a, b]);
        case '-': return assoc('+', [a, assoc('*', [NUM(-1), b])]);
        case '*': return assoc('*', [a, b]);
        case '/': return assoc('*', [a, b.op === 'num' && b.v !== 0 ? NUM(1 / b.v) : { op: '^', base: b, exp: NUM(-1) }]);
        case '^': return a.op === 'num' && b.op === 'num' ? NUM(a.v ** b.v) : { op: '^', base: a, exp: b };
      }
    }
  }
}

/** Canonical key of one expression, or null when it does not parse (never throws on untrusted text). */
export function canonicalExpression(src: string): string | null {
  try { return key(canon(parseExpression(src).ast)); } catch { return null; }
}

/** Canonical key of a relation "lhs = rhs" (sides ordered), or of a lone expression. */
export function canonicalFormula(src: string): string | null {
  const parts = src.split('=');
  if (parts.length > 2) return null;
  if (parts.length === 1) return canonicalExpression(src);
  const l = canonicalExpression(parts[0]!), r = canonicalExpression(parts[1]!);
  if (l === null || r === null) return null;
  return [l, r].sort().join('=');
}

/**
 * Index terms for a math block: `fq:` for the whole relation, `fe:` for each side that is a compound
 * expression (single symbols and numbers are not indexed as expressions — too unspecific).
 */
/** A line counts as a formula only with `=` or an explicit operator (implicit products alone look like prose). */
const FORMULA_MARK = /[=+\-*/^·×]|\\(frac|cdot|times|sqrt)/;

export function formulaSignatures(content: string): string[] {
  const out = new Set<string>();
  for (const line of content.split(/\n|;|\\\\/)) {
    const t = line.trim();
    if (t === '' || t.length > 300 || !FORMULA_MARK.test(t)) continue;
    const rel = canonicalFormula(t);
    if (rel !== null && t.includes('=')) out.add(`fq:${fnv1a(rel)}`);
    for (const side of t.split('=')) {
      const c = canonicalExpression(side);
      if (c !== null && /[(,]/.test(c)) out.add(`fe:${fnv1a(c)}`);
    }
  }
  return [...out].sort();
}

/** Query terms for "find this formula, in any trivially equivalent spelling". */
export function formulaQueryTerms(query: string): string[] {
  const t = query.trim();
  if (!FORMULA_MARK.test(t)) return [];
  if (t.includes('=')) { const c = canonicalFormula(t); return c === null ? [] : [`fq:${fnv1a(c)}`]; }
  const c = canonicalExpression(t);
  return c === null || !/[(,]/.test(c) ? [] : [`fe:${fnv1a(c)}`];
}
