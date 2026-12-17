// EXPERIMENTAL — Agent 11 isolated research prototype. NOT production code and NOT a solver.
// A deliberately small, bounded expression reader used by the F12 / F14 / F16 research
// prototypes. Agent 3 owns all production mathematics and physics (src/subjects/). This module
// only parses synthetic lines so dependency structure can be studied; numeric evaluation lives
// behind a pluggable `Evaluator` (see dependencyGraph.ts) so production can delegate to Agent 3.

import { fail } from './common.ts';

export const EXPR_LIMITS = Object.freeze({
  maxChars: 300,     // Agent 6 AI-SECURITY §F / Agent 3 limit
  maxTokens: 200,
  maxDepth: 24,
  maxNodes: 400,
});

export type Node =
  | { readonly t: 'num'; readonly value: number; readonly text: string }
  | { readonly t: 'var'; readonly name: string }
  | { readonly t: 'neg'; readonly arg: Node }
  | { readonly t: 'bin'; readonly op: '+' | '-' | '*' | '/' | '^'; readonly left: Node; readonly right: Node; readonly implicit?: boolean }
  | { readonly t: 'call'; readonly fn: string; readonly arg: Node };

export type Token =
  | { readonly k: 'num'; readonly text: string }
  | { readonly k: 'id'; readonly text: string }
  | { readonly k: 'op'; readonly text: string };

const GREEK: Readonly<Record<string, string>> = Object.freeze({
  'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'Δ': 'Delta', 'θ': 'theta', 'λ': 'lambda',
  'μ': 'mu', 'π': 'pi', 'ρ': 'rho', 'σ': 'sigma', 'τ': 'tau', 'φ': 'phi', 'ω': 'omega', 'Ω': 'Omega',
});
export const GREEK_NAMES = new Set(Object.values(GREEK).map((g) => g.toLowerCase()));
export const FUNCTIONS = new Set(['sin', 'cos', 'tan', 'sqrt', 'ln', 'log', 'exp', 'abs']);

/** Normalizes common handwriting/LaTeX spellings into the prototype grammar. Never "corrects" letters. */
export function normalize(src: string): string {
  let s = src;
  for (const [g, name] of Object.entries(GREEK)) s = s.split(g).join(` ${name} `);
  return s
    .replace(/\\(cdot|times)/g, '*').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
    .replace(/²/g, '^2').replace(/³/g, '^3')
    .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '(($1)/($2))')
    .replace(/\\(alpha|beta|gamma|delta|Delta|theta|lambda|mu|pi|rho|sigma|tau|phi|omega|Omega|sqrt|sin|cos|tan|ln|log|exp)/g, ' $1 ')
    .replace(/_\{([A-Za-z0-9]+)\}/g, '_$1') // F11.2: LaTeX subscript v_{0} -> v_0
    .replace(/\{/g, '(').replace(/\}/g, ')');
}

export function tokenize(src: string): Token[] {
  if (src.length > EXPR_LIMITS.maxChars) fail('LIMIT_EXCEEDED', 'expression too long');
  const s = normalize(src);
  const out: Token[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (c === ' ' || c === '\t') { i++; continue; }
    const num = /^(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(s.slice(i));
    if (num !== null) { out.push({ k: 'num', text: num[1]! }); i += num[1]!.length; }
    else {
      const id = /^([A-Za-z]+(?:_[A-Za-z0-9]+)?)/.exec(s.slice(i));
      if (id !== null) { out.push({ k: 'id', text: id[1]! }); i += id[1]!.length; }
      else if ('+-*/^()'.includes(c)) { out.push({ k: 'op', text: c }); i++; }
      else fail('UNSUPPORTED_SYNTAX', `unsupported character at ${i}`);
    }
    if (out.length > EXPR_LIMITS.maxTokens) fail('LIMIT_EXCEEDED', 'too many tokens');
  }
  return out;
}

export interface ParseOptions {
  /**
   * Known single-letter symbols. A multi-letter identifier like `ma` is split into an implicit
   * product only when it is not itself known and every letter is known. The split is reported,
   * never silent (Agent 8: never silently correct handwriting).
   */
  readonly known?: ReadonlySet<string>;
}

export interface ParseResult { readonly ast: Node; readonly notes: readonly string[] }

export function parseExpression(src: string, opts: ParseOptions = {}): ParseResult {
  const tokens = tokenize(src);
  if (tokens.length === 0) fail('EMPTY', 'empty expression');
  const notes: string[] = [];
  let pos = 0;
  let nodes = 0;
  const known = opts.known ?? new Set<string>();

  const count = (): void => { if (++nodes > EXPR_LIMITS.maxNodes) fail('LIMIT_EXCEEDED', 'too many nodes'); };
  const peek = (): Token | undefined => tokens[pos];
  const isOp = (t: Token | undefined, v: string): boolean => t !== undefined && t.k === 'op' && t.text === v;

  function expr(depth: number): Node {
    if (depth > EXPR_LIMITS.maxDepth) fail('LIMIT_EXCEEDED', 'expression too deep');
    let left = term(depth + 1);
    while (isOp(peek(), '+') || isOp(peek(), '-')) {
      const op = peek()!.text as '+' | '-';
      pos++; count();
      left = { t: 'bin', op, left, right: term(depth + 1) };
    }
    return left;
  }
  function startsFactor(t: Token | undefined): boolean {
    return t !== undefined && (t.k === 'num' || t.k === 'id' || isOp(t, '('));
  }
  function term(depth: number): Node {
    if (depth > EXPR_LIMITS.maxDepth) fail('LIMIT_EXCEEDED', 'expression too deep');
    let left = unary(depth + 1);
    for (;;) {
      if (isOp(peek(), '*') || isOp(peek(), '/')) {
        const op = peek()!.text as '*' | '/';
        pos++; count();
        left = { t: 'bin', op, left, right: unary(depth + 1) };
      } else if (startsFactor(peek())) {
        count();
        left = { t: 'bin', op: '*', left, right: unary(depth + 1), implicit: true };
      } else return left;
    }
  }
  function unary(depth: number): Node {
    if (depth > EXPR_LIMITS.maxDepth) fail('LIMIT_EXCEEDED', 'expression too deep');
    if (isOp(peek(), '-')) { pos++; count(); return { t: 'neg', arg: unary(depth + 1) }; }
    if (isOp(peek(), '+')) { pos++; return unary(depth + 1); }
    return power(depth + 1);
  }
  function power(depth: number): Node {
    const base = atom(depth + 1);
    if (isOp(peek(), '^')) { pos++; count(); return { t: 'bin', op: '^', left: base, right: unary(depth + 1) }; }
    return base;
  }
  function atom(depth: number): Node {
    if (depth > EXPR_LIMITS.maxDepth) fail('LIMIT_EXCEEDED', 'expression too deep');
    const t = peek();
    if (t === undefined) fail('INCOMPLETE', 'expression ends unexpectedly');
    count();
    if (t.k === 'num') { pos++; return { t: 'num', value: Number(t.text), text: t.text }; }
    if (t.k === 'id') {
      pos++;
      const lower = t.text.toLowerCase();
      if (FUNCTIONS.has(lower)) {
        if (!isOp(peek(), '(')) fail('INCOMPLETE', `${t.text} needs parentheses`);
        return { t: 'call', fn: lower, arg: atom(depth + 1) };
      }
      return identifier(t.text);
    }
    if (isOp(t, '(')) {
      pos++;
      const inner = expr(depth + 1);
      if (!isOp(peek(), ')')) fail('INCOMPLETE', 'missing closing parenthesis');
      pos++;
      return inner;
    }
    fail('INCOMPLETE', `unexpected operator ${t.text}`);
  }
  function identifier(name: string): Node {
    if (known.has(name) || name.includes('_') || GREEK_NAMES.has(name.toLowerCase()) || name.length === 1) return { t: 'var', name };
    const letters = [...name];
    if (letters.every((l) => known.has(l))) {
      notes.push(`read "${name}" as the product ${letters.join('·')} (all letters are defined symbols)`);
      let node: Node = { t: 'var', name: letters[0]! };
      for (const l of letters.slice(1)) node = { t: 'bin', op: '*', left: node, right: { t: 'var', name: l }, implicit: true };
      return node;
    }
    return { t: 'var', name };
  }

  const ast = expr(0);
  if (pos !== tokens.length) fail('INCOMPLETE', 'unexpected trailing input');
  return { ast, notes };
}

/** Free variables of an expression, sorted. */
export function freeVariables(n: Node, out: Set<string> = new Set()): Set<string> {
  switch (n.t) {
    case 'var': out.add(n.name); break;
    case 'neg': freeVariables(n.arg, out); break;
    case 'bin': freeVariables(n.left, out); freeVariables(n.right, out); break;
    case 'call': freeVariables(n.arg, out); break;
    case 'num': break;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Units (prototype): SI base-dimension vectors so dependency research can check consistency.
// Agent 3's src/subjects/physics/units.ts is the production unit system; this table is a tiny
// synthetic subset for the experiment only.

export type Dim = readonly [number, number, number, number, number]; // kg, m, s, A, K
export const DIMENSIONLESS: Dim = [0, 0, 0, 0, 0];

const BASE_UNITS: Readonly<Record<string, { readonly dim: Dim; readonly factor: number }>> = Object.freeze({
  kg: { dim: [1, 0, 0, 0, 0], factor: 1 }, g: { dim: [1, 0, 0, 0, 0], factor: 1e-3 },
  m: { dim: [0, 1, 0, 0, 0], factor: 1 }, cm: { dim: [0, 1, 0, 0, 0], factor: 1e-2 }, km: { dim: [0, 1, 0, 0, 0], factor: 1e3 },
  s: { dim: [0, 0, 1, 0, 0], factor: 1 }, min: { dim: [0, 0, 1, 0, 0], factor: 60 }, h: { dim: [0, 0, 1, 0, 0], factor: 3600 },
  A: { dim: [0, 0, 0, 1, 0], factor: 1 }, K: { dim: [0, 0, 0, 0, 1], factor: 1 },
  N: { dim: [1, 1, -2, 0, 0], factor: 1 }, J: { dim: [1, 2, -2, 0, 0], factor: 1 }, W: { dim: [1, 2, -3, 0, 0], factor: 1 },
  V: { dim: [1, 2, -3, -1, 0], factor: 1 }, Pa: { dim: [1, -1, -2, 0, 0], factor: 1 },
});

export function addDim(a: Dim, b: Dim, sign = 1): Dim { return a.map((x, i) => x + sign * b[i]!) as unknown as Dim; }
export function scaleDim(a: Dim, k: number): Dim { return a.map((x) => x * k) as unknown as Dim; }
export function sameDim(a: Dim, b: Dim): boolean { return a.every((x, i) => Math.abs(x - b[i]!) < 1e-12); }

export function formatDim(d: Dim): string {
  const names = ['kg', 'm', 's', 'A', 'K'];
  const parts = d.map((e, i) => (e === 0 ? '' : e === 1 ? names[i]! : `${names[i]}^${e}`)).filter((p) => p !== '');
  return parts.length === 0 ? '1' : parts.join('·');
}

/** Parses a unit string like "m/s^2", "kg*m/s^2", "m/s²", "N". Returns null when unknown. */
export function parseUnit(src: string): { readonly dim: Dim; readonly factor: number } | null {
  const s = normalize(src).replace(/\s+/g, '');
  if (s.length === 0 || s.length > 40) return null;
  let dim: Dim = DIMENSIONLESS;
  let factor = 1;
  const [num, ...dens] = s.split('/');
  const apply = (part: string, sign: number): boolean => {
    for (const piece of part.split('*')) {
      if (piece === '' || piece === '1') continue;
      const m = /^([A-Za-z]+)(?:\^(-?\d+))?$/.exec(piece);
      if (m === null) return false;
      const u = BASE_UNITS[m[1]!];
      if (u === undefined) return false;
      const p = m[2] === undefined ? 1 : Number(m[2]);
      dim = addDim(dim, scaleDim(u.dim, p), sign);
      factor *= u.factor ** (p * sign);
    }
    return true;
  };
  if (!apply(num!, 1)) return null;
  for (const d of dens) if (!apply(d, -1)) return null;
  return { dim, factor };
}
