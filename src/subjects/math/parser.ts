// Agent 3: restricted recursive-descent parser for school mathematics.
// It never evaluates code: input is tokenized against a fixed grammar and turned
// into a small immutable syntax tree. Length, token, depth and node limits apply.
import { LIMITS, LimitError, UnsupportedError } from './shared/limits.ts';
import { fromDecimalString } from './rational.ts';
import type { Rational } from './rational.ts';

export type FnName = 'sqrt' | 'sin' | 'cos' | 'tan' | 'asin' | 'acos' | 'atan' | 'abs' | 'ln' | 'log';
export type BinOp = '+' | '-' | '*' | '/' | '^';

export type Node =
  | { readonly t: 'num'; readonly v: Rational; readonly text: string }
  | { readonly t: 'var'; readonly name: string }
  | { readonly t: 'const'; readonly name: 'pi' | 'e' }
  | { readonly t: 'neg'; readonly a: Node }
  | { readonly t: 'bin'; readonly op: BinOp; readonly a: Node; readonly b: Node }
  | { readonly t: 'fn'; readonly name: FnName; readonly a: Node }
  | { readonly t: 'call'; readonly name: string; readonly a: Node }
  | { readonly t: 'pct'; readonly a: Node }
  | { readonly t: 'deg'; readonly a: Node };

export type Statement =
  | { readonly kind: 'expression'; readonly expr: Node }
  | { readonly kind: 'equation'; readonly lhs: Node; readonly rhs: Node }
  | { readonly kind: 'chain'; readonly parts: readonly Node[] };

export interface ParseOptions {
  /** Names of user-defined functions (for example f, g) that are read as calls: f(2). */
  readonly functions?: ReadonlySet<string>;
}

const FUNCTIONS: ReadonlySet<string> = new Set(['sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'abs', 'ln', 'log']);
const GREEK: ReadonlySet<string> = new Set(['theta', 'alpha', 'beta', 'lambda', 'mu', 'tau', 'omega', 'eta', 'rho', 'phi']);
/** Short words that must not be split into single-letter variables. */
const REFUSED_WORDS: ReadonlySet<string> = new Set([
  'the', 'and', 'of', 'is', 'to', 'in', 'at', 'if', 'for', 'let', 'are', 'be', 'by', 'an', 'as', 'or', 'on', 'it', 'its',
  'not', 'how', 'why', 'who', 'we', 'you', 'use', 'get', 'set', 'put', 'sec', 'csc', 'cot', 'exp', 'mod', 'max', 'min',
  'lim', 'det', 'int', 'sum', 'gcd', 'lcm', 'rad', 'deg', 'all', 'any', 'can', 'do', 'has', 'new', 'now', 'out', 'say',
  'see', 'two', 'one', 'six', 'ten', 'add', 'yes', 'no', 'so', 'up', 'me', 'my', 'he', 'she', 'his', 'her', 'var', 'try',
]);

/** Operators as printed by this engine (so printed steps can be re-read). */
const PRINTED_OPS: Readonly<Record<string, string>> = { '×': '*', '·': '*', '÷': '/', '−': '-' };

type Tok =
  | { readonly k: 'num'; readonly text: string }
  | { readonly k: 'id'; readonly text: string }
  | { readonly k: 'op'; readonly text: string };

export function tokenize(src: string): Tok[] {
  if (src.length > LIMITS.maxExpressionChars) throw new LimitError('maxExpressionChars', 'This expression is longer than the supported limit.');
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const rest = src.slice(i);
    const ws = /^\s+/.exec(rest);
    if (ws !== null) { i += ws[0].length; continue; }
    const num = /^(\d+(\.\d+)?|\.\d+)/.exec(rest);
    if (num !== null) {
      if (/^[.\d]/.test(rest.slice(num[0].length))) throw new UnsupportedError('unsupported', 'Malformed number.');
      out.push({ k: 'num', text: num[0].startsWith('.') ? `0${num[0]}` : num[0] });
      i += num[0].length;
    } else {
      const id = /^[A-Za-z]+(_[A-Za-z0-9]{1,4})?/.exec(rest);
      if (id !== null) { out.push({ k: 'id', text: id[0] }); i += id[0].length; }
      else if ('+-*/^()=%°,'.includes(rest[0]!)) { out.push({ k: 'op', text: rest[0]! }); i++; }
      else if (Object.hasOwn(PRINTED_OPS, rest[0]!)) { out.push({ k: 'op', text: PRINTED_OPS[rest[0]!]! }); i++; }
      else throw new UnsupportedError('unsupported', 'The expression contains a symbol that is not supported.');
    }
    if (out.length > LIMITS.maxTokens) throw new LimitError('maxTokens', 'This expression has more parts than the supported limit.');
  }
  return out;
}

/** Splits identifiers into function names, constants and variables. */
function expandIdentifiers(tokens: readonly Tok[], userFns: ReadonlySet<string>): Tok[] {
  const out: Tok[] = [];
  for (const tk of tokens) {
    if (tk.k !== 'id') { out.push(tk); continue; }
    const w = tk.text;
    if (FUNCTIONS.has(w) || userFns.has(w) || GREEK.has(w) || w === 'pi' || w.length === 1 || /^[A-Za-z]_/.test(w) || (w.includes('_') && GREEK.has(w.slice(0, w.indexOf('_'))))) { out.push(tk); continue; }
    const lower = w.toLowerCase();
    if (w.length > 3 || REFUSED_WORDS.has(lower) || w.includes('_')) {
      throw new UnsupportedError('unsupported', 'The expression contains words or names the mathematics engine does not recognize.');
    }
    for (const c of w) out.push({ k: 'id', text: c });
  }
  return out;
}

class Parser {
  readonly #toks: readonly Tok[];
  readonly #fns: ReadonlySet<string>;
  #pos = 0;
  #depth = 0;
  #nodes = 0;
  constructor(toks: readonly Tok[], fns: ReadonlySet<string>) { this.#toks = toks; this.#fns = fns; }

  #peek(): Tok | undefined { return this.#toks[this.#pos]; }
  #isOp(text: string): boolean { const t = this.#peek(); return t !== undefined && t.k === 'op' && t.text === text; }
  #node<T extends Node>(n: T): T {
    if (++this.#nodes > LIMITS.maxNodes) throw new LimitError('maxNodes', 'This expression is larger than the supported limit.');
    return Object.freeze(n);
  }
  #enter(): void { if (++this.#depth > LIMITS.maxDepth) throw new LimitError('maxDepth', 'The expression is nested more deeply than the supported limit.'); }
  #leave(): void { this.#depth--; }
  get done(): boolean { return this.#pos >= this.#toks.length; }

  statement(): Statement {
    const parts: Node[] = [this.expr()];
    while (this.#isOp('=')) { this.#pos++; parts.push(this.expr()); }
    if (!this.done) throw new UnsupportedError('unsupported', 'The expression could not be read completely.');
    if (parts.length === 1) return { kind: 'expression', expr: parts[0]! };
    if (parts.length === 2) return { kind: 'equation', lhs: parts[0]!, rhs: parts[1]! };
    if (parts.length > LIMITS.maxLines) throw new LimitError('maxLines', 'Too many equal signs in one line.');
    return { kind: 'chain', parts };
  }

  expr(): Node {
    let left = this.term();
    for (;;) {
      if (this.#isOp('+') || this.#isOp('-')) {
        const op = (this.#toks[this.#pos++] as Tok).text as BinOp;
        left = this.#node({ t: 'bin', op, a: left, b: this.term() });
      } else return left;
    }
  }

  #startsPrimary(): boolean {
    const t = this.#peek();
    if (t === undefined) return false;
    if (t.k === 'op') return t.text === '(';
    return true;
  }

  term(): Node {
    let left = this.unary();
    let afterDivision = false;
    for (;;) {
      if (this.#isOp('*') || this.#isOp('/')) {
        const op = (this.#toks[this.#pos++] as Tok).text as BinOp;
        left = this.#node({ t: 'bin', op, a: left, b: this.unary() });
        afterDivision = op === '/';
      } else if (this.#startsPrimary()) {
        const next = this.#peek()!;
        if (next.k === 'num') throw new UnsupportedError('ambiguous', 'Two numbers or a variable and a number are written side by side; the intended operation is unclear.');
        if (afterDivision) throw new UnsupportedError('ambiguous', 'An expression such as 1/2x is ambiguous: it could mean (1/2)x or 1/(2x). Please add brackets.');
        left = this.#node({ t: 'bin', op: '*', a: left, b: this.power() });
      } else return left;
    }
  }

  unary(): Node {
    if (this.#isOp('-') || this.#isOp('+')) {
      const minus = this.#isOp('-');
      this.#pos++;
      this.#enter();
      const a = this.unary();
      this.#leave();
      return minus ? this.#node({ t: 'neg', a }) : a;
    }
    return this.power();
  }

  power(): Node {
    const base = this.postfix();
    if (this.#isOp('^')) {
      this.#pos++;
      this.#enter();
      const exp = this.unary();
      this.#leave();
      return this.#node({ t: 'bin', op: '^', a: base, b: exp });
    }
    return base;
  }

  postfix(): Node {
    let n = this.primary();
    while (this.#isOp('%') || this.#isOp('°')) {
      n = this.#isOp('%') ? this.#node({ t: 'pct', a: n }) : this.#node({ t: 'deg', a: n });
      this.#pos++;
    }
    return n;
  }

  primary(): Node {
    const t = this.#peek();
    if (t === undefined) throw new UnsupportedError('unsupported', 'The expression ends unexpectedly.');
    if (t.k === 'num') { this.#pos++; return this.#node({ t: 'num', v: fromDecimalString(t.text), text: t.text }); }
    if (t.k === 'op') {
      if (t.text !== '(') throw new UnsupportedError('unsupported', `Unexpected "${t.text}" in the expression.`);
      this.#pos++;
      this.#enter();
      const inner = this.expr();
      this.#leave();
      if (!this.#isOp(')')) throw new UnsupportedError('unsupported', 'A bracket is not closed.');
      this.#pos++;
      return inner;
    }
    this.#pos++;
    const w = t.text;
    if (w === 'pi') return this.#node({ t: 'const', name: 'pi' });
    if (w === 'e') return this.#node({ t: 'const', name: 'e' });
    if (FUNCTIONS.has(w)) {
      this.#enter();
      const a = this.#isOp('(') ? this.primary() : this.postfix();
      this.#leave();
      return this.#node({ t: 'fn', name: w as FnName, a });
    }
    if (this.#fns.has(w) && this.#isOp('(')) {
      this.#enter();
      const a = this.primary();
      this.#leave();
      return this.#node({ t: 'call', name: w, a });
    }
    // Recognition often reads a handwritten 0 as the letter O: it is never taken as a variable.
    if (w === 'O' || w === 'o') throw new UnsupportedError('ambiguous', `The letter "${w}" here may be a zero. Please rewrite it so that it is clear, and write ANSWER again.`);
    return this.#node({ t: 'var', name: w });
  }
}

function prepare(src: string, options: ParseOptions): Parser {
  if (src.trim().length === 0) throw new UnsupportedError('unsupported', 'There is no expression to read.');
  const toks = expandIdentifiers(tokenize(src), options.functions ?? new Set());
  if (toks.some((tk) => tk.k === 'op' && tk.text === ',')) throw new UnsupportedError('unsupported', 'Commas are not supported inside one expression.');
  return new Parser(toks, options.functions ?? new Set());
}

/** Parse an expression, an equation (one "=") or an equality chain (several "="). */
export function parseStatement(src: string, options: ParseOptions = {}): Statement {
  return prepare(src, options).statement();
}

/** Parse a single expression with no "=". */
export function parseExpression(src: string, options: ParseOptions = {}): Node {
  const s = parseStatement(src, options);
  if (s.kind !== 'expression') throw new UnsupportedError('unsupported', 'Expected an expression without an equals sign.');
  return s.expr;
}

// ---------- printing ----------

function prec(n: Node): number {
  switch (n.t) {
    case 'bin': return n.op === '+' || n.op === '-' ? 1 : n.op === '^' ? 4 : 2;
    case 'neg': return 3;
    default: return 5;
  }
}
function wrap(n: Node, minPrec: number): string { const s = printNode(n); return prec(n) < minPrec ? `(${s})` : s; }
function isNumLit(n: Node): boolean { return n.t === 'num'; }
function juxtaposable(a: Node, b: Node): boolean {
  if (isNumLit(a)) return b.t === 'var' || b.t === 'const' || b.t === 'fn' || b.t === 'call' || (b.t === 'bin' && (b.op === '+' || b.op === '-' || (b.op === '^' && b.a.t === 'var')));
  return a.t === 'bin' && (a.op === '+' || a.op === '-') && b.t === 'bin' && (b.op === '+' || b.op === '-');
}

/** Human-readable form using ×, √ and π. */
export function printNode(n: Node): string {
  switch (n.t) {
    case 'num': return n.text;
    case 'var': return n.name;
    case 'const': return n.name === 'pi' ? 'π' : 'e';
    case 'neg': return `-${wrap(n.a, 5)}`;
    case 'fn': return n.name === 'sqrt' ? `√(${printNode(n.a)})` : n.name === 'abs' ? `|${printNode(n.a)}|` : `${n.name}(${printNode(n.a)})`;
    case 'call': return `${n.name}(${printNode(n.a)})`;
    case 'pct': return `${wrap(n.a, 5)}%`;
    case 'deg': return `${wrap(n.a, 5)}°`;
    case 'bin': {
      if (n.op === '+') return `${wrap(n.a, 1)} + ${n.b.t === 'neg' ? `(${printNode(n.b)})` : wrap(n.b, 2)}`;
      if (n.op === '-') return `${wrap(n.a, 1)} - ${wrap(n.b, 2)}`;
      if (n.op === '*') {
        if (juxtaposable(n.a, n.b)) return `${wrap(n.a, 2)}${wrap(n.b, 4)}`;
        return `${wrap(n.a, 2)} × ${n.b.t === 'neg' ? `(${printNode(n.b)})` : wrap(n.b, 3)}`;
      }
      if (n.op === '/') return `${wrap(n.a, 2)}/${wrap(n.b, 4)}`;
      return `${wrap(n.a, 5)}^${prec(n.b) >= 5 && !(n.b.t === 'num' && /[./]/.test(n.b.text)) ? printNode(n.b) : `(${printNode(n.b)})`}`;
    }
  }
}
