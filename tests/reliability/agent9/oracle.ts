// Agent 9: an INDEPENDENT, deliberately minimal exact evaluator used as a test oracle for answers
// printed by the mathematics engine (for example "(2x - 3)(3x + 7)" or "-2/3"). It is not a
// competing engine: it only evaluates a printed polynomial/arithmetic expression at given rational
// values of x, so that answers can be checked by substitution and expansion at sample points.
// Supported: integers, decimals, x (or one named variable), + - * / ^ (non-negative integer
// exponent), parentheses, implicit multiplication (2x, 3(…), )(, x(…)), unary minus.
import type { Frac } from './support.ts';
import { fadd, fdiv, fmul, frac, fsub } from './support.ts';

type Tok = { t: 'num'; v: Frac } | { t: 'var' } | { t: 'op'; v: string };

function tokenize(src: string, variable: string): Tok[] {
  const s = src.replace(/−/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    const m = /^\d+(\.\d+)?/.exec(s.slice(i));
    if (m !== null) {
      const [int, dec = ''] = m[0].split('.');
      out.push({ t: 'num', v: frac(BigInt(int! + dec), 10n ** BigInt(dec.length)) });
      i += m[0].length;
    } else if (s.startsWith(variable, i)) { out.push({ t: 'var' }); i += variable.length; }
    else if ('+-*/^()'.includes(c)) { out.push({ t: 'op', v: c }); i++; }
    else throw new SyntaxError(`oracle: unexpected "${c}" in ${src}`);
  }
  // implicit multiplication
  const res: Tok[] = [];
  for (const tk of out) {
    const prev = res.at(-1);
    const prevEnds = prev !== undefined && (prev.t === 'num' || prev.t === 'var' || (prev.t === 'op' && prev.v === ')'));
    const curStarts = tk.t === 'num' || tk.t === 'var' || (tk.t === 'op' && tk.v === '(');
    if (prevEnds && curStarts) res.push({ t: 'op', v: '*' });
    res.push(tk);
  }
  return res;
}

/** Evaluates `src` exactly with the variable bound to `x`. Throws on anything unsupported. */
export function evalAt(src: string, x: Frac, variable = 'x'): Frac {
  const toks = tokenize(src, variable);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => { const t = peek(); return t !== undefined && t.t === 'op' && t.v === v; };
  function primary(): Frac {
    const t = toks[p++];
    if (t === undefined) throw new SyntaxError('oracle: unexpected end');
    if (t.t === 'num') return t.v;
    if (t.t === 'var') return x;
    if (t.v === '(') { const v = sum(); if (!isOp(')')) throw new SyntaxError('oracle: missing )'); p++; return v; }
    if (t.v === '-') return fsub(frac(0), power());
    throw new SyntaxError(`oracle: unexpected ${t.v}`);
  }
  function power(): Frac {
    const b = primary();
    if (!isOp('^')) return b;
    p++;
    const neg = isOp('-'); if (neg) p++;
    const e = primary();
    if (e.d !== 1n || e.n > 64n) throw new SyntaxError('oracle: unsupported exponent');
    let r = frac(1);
    for (let i = 0n; i < e.n; i++) r = fmul(r, b);
    return neg ? fdiv(frac(1), r) : r;
  }
  function unary(): Frac { if (isOp('-')) { p++; return fsub(frac(0), unary()); } if (isOp('+')) { p++; return unary(); } return power(); }
  function product(): Frac {
    let v = unary();
    while (isOp('*') || isOp('/')) { const op = (toks[p++] as { v: string }).v; const r = unary(); v = op === '*' ? fmul(v, r) : fdiv(v, r); }
    return v;
  }
  function sum(): Frac {
    let v = product();
    while (isOp('+') || isOp('-')) { const op = (toks[p++] as { v: string }).v; const r = product(); v = op === '+' ? fadd(v, r) : fsub(v, r); }
    return v;
  }
  const v = sum();
  if (p !== toks.length) throw new SyntaxError(`oracle: trailing input in ${src}`);
  return v;
}

/** True when two printed expressions agree exactly at `points` sample values of x. */
export function sameFunction(a: string, b: string, points: readonly number[] = [-3, -1, 0, 2, 5, 7], variable = 'x'): boolean {
  return points.every((k) => { const A = evalAt(a, frac(k), variable); const B = evalAt(b, frac(k), variable); return A.n === B.n && A.d === B.d; });
}

/** Parses an engine answer like "x = -2 or x = 2", "x = 5", "x = -3/4" into exact roots (null if not that shape). */
export function parseRoots(answer: string, variable = 'x'): Frac[] | null {
  const parts = answer.replace(/\(repeated root\)/, '').split(/\s+or\s+|,\s*/).map((s) => s.trim()).filter(Boolean);
  const out: Frac[] = [];
  for (const part of parts) {
    const m = new RegExp(`^${variable}\\s*=\\s*(-?\\d+(?:/\\d+)?)$`).exec(part);
    if (m === null) return null;
    const [n, d = '1'] = m[1]!.split('/');
    out.push(frac(BigInt(n!), BigInt(d)));
  }
  return out;
}
