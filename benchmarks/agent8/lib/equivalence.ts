// Agent 8 recognition benchmark: numeric mathematical-equivalence probe. Pure, no eval().
// Purpose: SEPARATE "the reading is mathematically equivalent" from "the reading is what the user
// wrote". An equivalent but different reading is still a transcription error (it is reported as
// 'equivalent-not-faithful'). This probe is a heuristic: random-point evaluation can only prove
// NON-equivalence; agreement at every point is strong evidence, not proof.
import { tokenizeFaithful } from './latex.ts';

export type Equivalence = 'equivalent' | 'not-equivalent' | 'not-evaluable';

type Env = Readonly<Record<string, number>>;
type Expr = (env: Env) => number;

class Unsupported extends Error {}

const FUNCS: Readonly<Record<string, (x: number) => number>> = {
  '\\sin': Math.sin, '\\cos': Math.cos, '\\tan': Math.tan, '\\ln': Math.log, '\\log': Math.log10, '\\exp': Math.exp,
};
const CONSTS: Readonly<Record<string, number>> = { '\\pi': Math.PI };
const GREEK = /^\\(alpha|beta|gamma|delta|epsilon|theta|lambda|mu|rho|sigma|tau|phi|omega|nu|eta|kappa|Delta|Sigma|Omega|Phi|Lambda|Theta)$/;
const RELATIONS = new Set(['=', '<', '>', '\\leq', '\\geq', '\\neq', '\\approx']);
const MUL = new Set(['\\times', '\\cdot', '*']);

function compile(toks: readonly string[], vars: Set<string>): Expr {
  let p = 0;
  const peek = () => toks[p];
  const eat = (t: string) => { if (toks[p] !== t) throw new Unsupported(`expected ${t}`); p++; };
  const startsFactor = (t: string | undefined): boolean =>
    t !== undefined && (/^[0-9.]$/.test(t) || /^[A-Za-z]$/.test(t) || t === '(' || t === '{' || t === '\\frac' || t === '\\sqrt' || t in FUNCS || t in CONSTS || GREEK.test(t));
  // A LaTeX argument without braces is ONE token: x^23 is x^2 times 3, \frac12 is 1/2 (R8.3 fix: digits after an
  // unbraced ^ were previously read as one number, which made 10^{2} 3 look like 10^{23}).
  const arg = (): Expr => {
    if (peek() === '{') { p++; const e = expr(); eat('}'); return e; }
    const t = peek();
    if (t !== undefined && /^[0-9]$/.test(t)) { p++; const v = Number(t); return () => v; }
    return primary();
  };
  const primary = (): Expr => {
    const t = toks[p];
    if (t === undefined) throw new Unsupported('unexpected end');
    if (/^[0-9.]$/.test(t)) {
      let s = '';
      while (p < toks.length && /^[0-9.]$/.test(toks[p]!)) s += toks[p++];
      const v = Number(s);
      if (!Number.isFinite(v)) throw new Unsupported('bad number');
      return () => v;
    }
    if (t === '(' || t === '{') { p++; const e = expr(); eat(t === '(' ? ')' : '}'); return e; }
    if (t === '|') { p++; const e = expr(); eat('|'); return (env) => Math.abs(e(env)); }
    if (t === '\\frac') {
      p++;
      // d/dx notation is a derivative, not a quotient: never evaluate it (d would cancel). R8.3.
      if (toks[p] === '{' && toks[p + 1] === 'd') {
        let depth = 0, j = p;
        for (; j < toks.length; j++) { if (toks[j] === '{') depth++; else if (toks[j] === '}') { depth--; if (depth === 0) break; } }
        if (toks[j + 1] === '{' && toks[j + 2] === 'd') throw new Unsupported('derivative notation');
      }
      const n = arg(), d = arg();
      return (env) => n(env) / d(env);
    }
    if (t === '\\sqrt') {
      p++;
      let idx: Expr | null = null;
      if (peek() === '[') { p++; idx = expr(); eat(']'); }
      const r = arg();
      return idx === null ? (env) => Math.sqrt(r(env)) : (env) => Math.pow(r(env), 1 / idx!(env));
    }
    if (t in FUNCS) {
      p++;
      let pow: Expr | null = null;
      if (peek() === '^') {
        p++;
        // sin^{-1} x means arcsin in most textbooks and 1/sin x in others: ambiguous notation, never evaluated. R8.3.
        if (peek() === '-' || (peek() === '{' && toks[p + 1] === '-')) throw new Unsupported('negative power on a function name');
        pow = arg();
      }
      const a = power();
      const f = FUNCS[t]!;
      return pow === null ? (env) => f(a(env)) : (env) => Math.pow(f(a(env)), pow!(env));
    }
    if (t in CONSTS) { p++; const v = CONSTS[t]!; return () => v; }
    if (/^[A-Za-z]$/.test(t) || GREEK.test(t)) {
      p++;
      let name = t;
      if (peek() === '_') {
        p++;
        if (peek() === '{') { p++; let sub = ''; while (p < toks.length && toks[p] !== '}') sub += toks[p++]; eat('}'); name += `_${sub}`; }
        else name += `_${toks[p++] ?? ''}`;
      }
      vars.add(name);
      return (env) => env[name] ?? NaN;
    }
    throw new Unsupported(`unsupported token ${t}`);
  };
  const power = (): Expr => {
    const base = primary();
    if (peek() === '^') { p++; const e = arg(); return (env) => Math.pow(base(env), e(env)); }
    return base;
  };
  const unary = (): Expr => {
    if (peek() === '-') { p++; const f = unary(); return (env) => -f(env); }
    if (peek() === '+') { p++; return unary(); }
    return power();
  };
  const term = (): Expr => {
    let left = unary();
    for (;;) {
      const t = peek();
      if (t !== undefined && MUL.has(t)) { p++; const r = unary(), l = left; left = (env) => l(env) * r(env); }
      else if (t === '/' || t === '\\div') { p++; const r = unary(), l = left; left = (env) => l(env) / r(env); }
      else if (startsFactor(t)) { const r = power(), l = left; left = (env) => l(env) * r(env); }
      else return left;
    }
  };
  const expr = (): Expr => {
    let left = term();
    for (;;) {
      const t = peek();
      if (t === '+') { p++; const r = term(), l = left; left = (env) => l(env) + r(env); }
      else if (t === '-') { p++; const r = term(), l = left; left = (env) => l(env) - r(env); }
      else return left;
    }
  };
  const e = expr();
  if (p !== toks.length) throw new Unsupported(`trailing token ${toks[p]}`);
  return e;
}

function splitRelations(toks: readonly string[]): { sides: string[][]; rels: string[] } {
  const sides: string[][] = [[]], rels: string[] = [];
  let depth = 0;
  for (const t of toks) {
    if (t === '{' || t === '(') depth++;
    if (t === '}' || t === ')') depth--;
    if (depth === 0 && RELATIONS.has(t)) { rels.push(t); sides.push([]); } else sides[sides.length - 1]!.push(t);
  }
  return { sides, rels };
}

function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Compare two LaTeX strings by evaluation at deterministic random points (seeded).
 * Relations must match exactly and in order; each side is compared numerically.
 * Integrals, sums, limits, primes, vectors and anything outside the subset are 'not-evaluable'.
 */
export function mathEquivalence(reference: string, hypothesis: string, points = 8, seed = 8): Equivalence {
  const r = splitRelations(tokenizeFaithful(reference)), h = splitRelations(tokenizeFaithful(hypothesis));
  if (r.rels.join() !== h.rels.join()) return 'not-equivalent';
  const vars = new Set<string>();
  let fr: Expr[], fh: Expr[];
  try {
    fr = r.sides.map((s) => { if (s.length === 0) throw new Unsupported('empty side'); return compile(s, vars); });
    fh = h.sides.map((s) => { if (s.length === 0) throw new Unsupported('empty side'); return compile(s, vars); });
  } catch (e) {
    if (e instanceof Unsupported) return 'not-evaluable';
    throw e;
  }
  const rand = prng(seed);
  const names = [...vars].sort();
  let valid = 0;
  for (let k = 0; k < points * 3 && valid < points; k++) {
    const env: Record<string, number> = {};
    for (const n of names) env[n] = 0.5 + 2 * rand();
    let ok = true, finite = true;
    for (let i = 0; i < fr.length; i++) {
      const a = fr[i]!(env), b = fh[i]!(env);
      if (!Number.isFinite(a) || !Number.isFinite(b)) { if (Number.isFinite(a) !== Number.isFinite(b)) ok = false; finite = false; continue; }
      // R8.7: relative tolerance only. The former floor of 1 made every value below 1e-9 equal: 1.6×10^-19 and
      // 9.1×10^-31 were 'equivalent'. Cancellation noise near zero now reads as different, the safe direction.
      if (Math.abs(a - b) > 1e-9 * Math.max(Math.abs(a), Math.abs(b))) ok = false;
    }
    if (!ok) return 'not-equivalent';
    if (finite) valid++;
  }
  return valid >= 3 ? 'equivalent' : 'not-evaluable';
}
