// Two-dimensional mathematics layout (Agent 2, P1c, section C). Dependency-free typesetting of a
// school/university LaTeX subset into positioned drawing operations: stacked fractions, radicals
// with vinculum, raised and lowered scripts, Greek and operator symbols, accents, stretchy
// delimiters, aligned multi-line working, units and scientific notation. Long lines break at
// relations and operators; anything still too wide is scaled down (to 60 %) and, failing that,
// falls back to the linear renderer. Unknown commands are shown by name and reported, never
// silently dropped. LaTeX here is untrusted model or engine output: it is only typeset.
import type { FontId } from './fonts.ts';
import { SYMBOL_CODES, VECTOR_SYMBOL_CODES, charWidth, winAnsi } from './fonts.ts';

// ---------------------------------------------------------------------------------------------
// Supported notation (public, also documented in docs/agent2/PDF-RENDERING.md).

const GREEK: Readonly<Record<string, string>> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'θ', iota: 'ι',
  kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'ϕ', chi: 'χ',
  psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};
const RELATIONS: Readonly<Record<string, string>> = {
  leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', equiv: '≡', sim: '∼', propto: '∝', to: '→', rightarrow: '→',
  leftarrow: '←', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', iff: '⇔', implies: '⇒', in: '∈', notin: '∉', subset: '⊂',
  subseteq: '⊆', supset: '⊃', perp: '⊥', leftrightarrow: '↔', uparrow: '↑', downarrow: '↓',
};
const BINARY: Readonly<Record<string, string>> = { times: '×', cdot: '⋅', div: '÷', pm: '±', mp: '∓', cap: '∩', cup: '∪', wedge: '∧', vee: '∨', circ: '∘' };
const ORDINARY: Readonly<Record<string, string>> = {
  infty: '∞', partial: '∂', nabla: '∇', forall: '∀', exists: '∃', angle: '∠', degree: '°', therefore: '∴', emptyset: '∅', varnothing: '∅',
  ldots: '…', cdots: '⋯', dots: '…', prime: '′', '%': '%', '$': '$', '_': '_', '&': '&', '#': '#', '{': '{', '}': '}',
  hbar: 'ħ', ell: 'l', AA: 'Å', ohm: 'Ω',
};
const BIG_OPERATORS: Readonly<Record<string, '∑' | '∏' | '∫' | '∮'>> = { sum: '∑', prod: '∏', int: '∫', oint: '∮' };
/** Functions whose sub/superscripts are set as limits below and above. */
const LIMIT_FUNCTIONS = new Set(['lim', 'max', 'min', 'sup', 'inf', 'det', 'gcd']);
const FUNCTIONS = new Set(['sup', 'inf', 'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'lg', 'exp', 'lim', 'max', 'min', 'det', 'gcd', 'deg', 'mod']);
const SPACES: Readonly<Record<string, number>> = { ',': 0.17, ':': 0.22, ';': 0.28, '!': -0.17, ' ': 0.25, quad: 1, qquad: 2, enspace: 0.5 };
/** Literal text: contents are shown as written. */
const LITERAL_TEXT = new Set(['text', 'textrm', 'textsf', 'textnormal', 'mbox']);
/** Upright maths (units, operator names): contents are parsed, letters set upright. */
const ROMAN = new Set(['mathrm', 'mathsf', 'operatorname', 'unit', 'si', 'rm']);
const STYLE_WRAPPERS = new Set(['mathbf', 'textbf', 'boldsymbol', 'bm', 'mathit', 'textit', 'mathbb', 'mathcal', 'mathfrak', 'displaystyle', 'textstyle']);
const IGNORED = new Set(['displaystyle', 'textstyle', 'scriptstyle', 'limits', 'nolimits', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr', 'nonumber', 'notag']);
const ACCENTS: Readonly<Record<string, 'vec' | 'bar' | 'hat' | 'dot' | 'ddot' | 'tilde'>> = { vec: 'vec', overrightarrow: 'vec', bar: 'bar', overline: 'bar', hat: 'hat', widehat: 'hat', dot: 'dot', ddot: 'ddot', tilde: 'tilde', widetilde: 'tilde' };
const MATRIX_ENVS: Readonly<Record<string, readonly [string, string]>> = {
  matrix: ['.', '.'], smallmatrix: ['.', '.'], array: ['.', '.'], pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['{', '}'], vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'],
};
/** Bounds on matrix size; larger grids are shown as written. */
const MAX_MATRIX_CELLS = 64;
const ALIGN_ENVS = new Set(['aligned', 'align', 'align*', 'gathered', 'gather', 'gather*', 'split', 'eqnarray', 'eqnarray*', 'cases']);
/** Known LaTeX that this renderer does not typeset (shown by name, reported to the reader). */
export const KNOWN_UNSUPPORTED: readonly string[] = ['tabular', 'overbrace', 'underbrace', 'stackrel', 'overset', 'underset', 'xrightarrow', 'cancel', 'substack', 'tikz', 'includegraphics'];

export interface MathSupport {
  readonly greek: readonly string[];
  readonly relations: readonly string[];
  readonly operators: readonly string[];
  readonly symbols: readonly string[];
  readonly functions: readonly string[];
  readonly structures: readonly string[];
  readonly environments: readonly string[];
  readonly unsupported: readonly string[];
}

export function mathSupport(): MathSupport {
  return {
    greek: Object.keys(GREEK), relations: Object.keys(RELATIONS), operators: Object.keys(BINARY), symbols: Object.keys(ORDINARY).filter((k) => /^[a-zA-Z]+$/.test(k)),
    functions: [...FUNCTIONS],
    structures: [...Object.keys(MATRIX_ENVS).map((e) => `${e} (up to ${MAX_MATRIX_CELLS} cells)`), 'frac', 'dfrac', 'tfrac', 'binom', 'sqrt', 'sqrt[n]', '^', '_', 'sum/prod/int/oint with limits', 'lim/max/min with limits', 'left/right ( ) [ ] | . \\{ \\}', 'boxed', 'color/textcolor (colour ignored: monochrome)', ...Object.keys(ACCENTS), ...LITERAL_TEXT, ...ROMAN, ...STYLE_WRAPPERS, 'spaces \\, \\: \\; \\! \\quad \\qquad'],
    environments: [...ALIGN_ENVS, 'top-level \\\\ and &'],
    unsupported: KNOWN_UNSUPPORTED,
  };
}

// ---------------------------------------------------------------------------------------------
// Parsing.

type Style = 'math' | 'roman' | 'bold';
type Node =
  | { readonly t: 'chars'; readonly text: string; readonly style: Style }
  | { readonly t: 'func'; readonly name: string }
  | { readonly t: 'bigop'; readonly ch: '∑' | '∏' | '∫' | '∮' }
  | { readonly t: 'frame'; readonly body: Node[] }
  | { readonly t: 'op'; readonly ch: string; readonly cls: 'bin' | 'rel' | 'punct' }
  | { readonly t: 'frac'; readonly num: Node[]; readonly den: Node[]; readonly bar?: false }
  | { readonly t: 'sqrt'; readonly index: Node[] | null; readonly body: Node[] }
  | { readonly t: 'scripts'; readonly base: Node[]; readonly sup: Node[] | null; readonly sub: Node[] | null }
  | { readonly t: 'accent'; readonly kind: 'vec' | 'bar' | 'hat' | 'dot' | 'ddot' | 'tilde'; readonly body: Node[] }
  | { readonly t: 'delim'; readonly left: string; readonly right: string; readonly body: Node[] }
  | { readonly t: 'space'; readonly em: number }
  | { readonly t: 'unknown'; readonly name: string }
  | { readonly t: 'align' }
  | { readonly t: 'newline' }
  | { readonly t: 'cases'; readonly rows: Node[][] }
  | { readonly t: 'matrix'; readonly rows: Node[][][]; readonly left: string; readonly right: string };

const MAX_INPUT = 2_000;
const MAX_DEPTH = 24;
const MAX_NODES = 3_000;

class Parser {
  i = 0;
  nodes = 0;
  readonly unsupported = new Set<string>();
  readonly src: string;
  constructor(src: string) { this.src = src; }

  private count() { if (++this.nodes > MAX_NODES) throw new RangeError('expression too complex'); }

  /** Parses until `stop` (a closing brace, \right, or end); returns the node list. */
  list(depth: number, stop: '}' | 'right' | 'end' | ']' | null): Node[] {
    if (depth > MAX_DEPTH) throw new RangeError('expression nested too deeply');
    const out: Node[] = [];
    while (this.i < this.src.length) {
      const ch = this.src[this.i]!;
      if (stop === '}' && ch === '}') { this.i++; return out; }
      if (stop === ']' && ch === ']') { this.i++; return out; }
      if (stop === 'right' && this.src.startsWith('\\right', this.i)) return out;
      if (stop === 'end' && this.src.startsWith('\\end', this.i)) return out;
      if (ch === '^' || ch === '_') {
        this.i++;
        const arg = this.argument(depth + 1);
        const last = out[out.length - 1];
        let base: Node[] = [];
        let sup: Node[] | null = null, sub: Node[] | null = null;
        if (last !== undefined && last.t === 'scripts') { out.pop(); base = last.base; sup = last.sup; sub = last.sub; }
        else if (last !== undefined && last.t !== 'op' && last.t !== 'space' && last.t !== 'align' && last.t !== 'newline') { out.pop(); base = [last]; }
        if (ch === '^') sup = sup === null ? arg : [...sup, ...arg]; else sub = sub === null ? arg : [...sub, ...arg];
        this.count();
        out.push({ t: 'scripts', base, sup, sub });
        continue;
      }
      const n = this.atom(depth + 1);
      if (n !== null) out.push(...n);
    }
    return out;
  }

  /** One argument: a braced group, a command, or one character. */
  argument(depth: number): Node[] {
    while (this.src[this.i] === ' ') this.i++;
    if (this.src[this.i] === '{') { this.i++; return this.list(depth, '}'); }
    if (this.i >= this.src.length) return [];
    return this.atom(depth) ?? [];
  }

  private rawGroup(): string {
    while (this.src[this.i] === ' ') this.i++;
    if (this.src[this.i] !== '{') return this.src[this.i++] ?? '';
    let d = 0, s = '';
    for (; this.i < this.src.length; this.i++) {
      const c = this.src[this.i]!;
      if (c === '{') { d++; if (d === 1) continue; }
      if (c === '}') { d--; if (d === 0) { this.i++; break; } }
      s += c;
    }
    return s;
  }

  private delimiter(): string {
    while (this.src[this.i] === ' ') this.i++;
    if (this.src[this.i] === '\\') {
      const m = /^\\([A-Za-z]+|.)/.exec(this.src.slice(this.i));
      this.i += m?.[0].length ?? 1;
      const name = m?.[1] ?? '';
      return name === '{' ? '{' : name === '}' ? '}' : name === '|' || name === 'Vert' ? '‖' : name === 'langle' ? '⟨' : name === 'rangle' ? '⟩' : name === 'vert' ? '|' : '.';
    }
    return this.src[this.i++] ?? '.';
  }

  atom(depth: number): Node[] | null {
    this.count();
    const ch = this.src[this.i]!;
    if (ch === '{') { this.i++; return this.list(depth, '}'); }
    if (ch === '}') { this.i++; return null; }
    if (ch === '&') { this.i++; return [{ t: 'align' }]; }
    if (ch === '~') { this.i++; return [{ t: 'space', em: 0.25 }]; }
    if (/\s/.test(ch)) { this.i++; return null; }
    if (ch !== '\\') {
      this.i++;
      if ('=<>'.includes(ch)) return [{ t: 'op', ch: ch === '<' ? '<' : ch === '>' ? '>' : '=', cls: 'rel' }];
      if (ch === '+') return [{ t: 'op', ch: '+', cls: 'bin' }];
      if (ch === '-') return [{ t: 'op', ch: '−', cls: 'bin' }];
      if (ch === '/') return [{ t: 'chars', text: '/', style: 'roman' }];
      if (ch === '*') return [{ t: 'op', ch: '⋅', cls: 'bin' }];
      if (ch === ',' || ch === ';') return [{ t: 'op', ch, cls: 'punct' }];
      if (ch === "'") return [{ t: 'chars', text: '′', style: 'roman' }];
      return [{ t: 'chars', text: ch, style: 'math' }];
    }
    // A command.
    this.i++;
    let name = '';
    if (/[A-Za-z]/.test(this.src[this.i] ?? '')) { while (/[A-Za-z]/.test(this.src[this.i] ?? '')) name += this.src[this.i++]; if (this.src[this.i] === '*') name += this.src[this.i++]; }
    else name = this.src[this.i++] ?? '';
    if (name === '\\') return [{ t: 'newline' }];
    if (name in SPACES) return [{ t: 'space', em: SPACES[name]! }];
    if (name === 'frac' || name === 'dfrac' || name === 'tfrac' || name === 'cfrac') return [{ t: 'frac', num: this.argument(depth), den: this.argument(depth) }];
    if (name === 'binom' || name === 'dbinom' || name === 'tbinom') return [{ t: 'delim', left: '(', right: ')', body: [{ t: 'frac', num: this.argument(depth), den: this.argument(depth), bar: false }] }];
    if (name in BIG_OPERATORS) return [{ t: 'bigop', ch: BIG_OPERATORS[name]! }];
    if (name === 'color') { this.rawGroup(); return null; }
    if (name === 'textcolor') { this.rawGroup(); return this.argument(depth); }
    if (name === 'boxed' || name === 'fbox') return [{ t: 'frame', body: this.argument(depth) }];
    if (name === 'sqrt') {
      let index: Node[] | null = null;
      while (this.src[this.i] === ' ') this.i++;
      if (this.src[this.i] === '[') { this.i++; index = this.list(depth, ']'); }
      return [{ t: 'sqrt', index, body: this.argument(depth) }];
    }
    if (name in GREEK) return [{ t: 'chars', text: GREEK[name]!, style: /^[A-Z]/.test(name) ? 'roman' : 'math' }];
    if (name in RELATIONS) return [{ t: 'op', ch: RELATIONS[name]!, cls: 'rel' }];
    if (name in BINARY) return [{ t: 'op', ch: BINARY[name]!, cls: 'bin' }];
    if (name in ORDINARY) return [{ t: 'chars', text: ORDINARY[name]!, style: 'roman' }];
    if (FUNCTIONS.has(name)) return [{ t: 'func', name }];
    if (name === 'operatorname') return [{ t: 'func', name: this.rawGroup().slice(0, 24) }];
    if (LITERAL_TEXT.has(name)) {
      // \text{...}: literal text (escaped characters unescaped, spaces kept).
      const raw = this.rawGroup().replace(/\\([%$&#_{}])/g, '$1').replace(/\\,|\\;|~/g, ' ');
      return [{ t: 'chars', text: raw, style: 'roman' }];
    }
    if (ROMAN.has(name)) {
      if (name === 'rm') return null;
      return upright(this.argument(depth));
    }
    if (STYLE_WRAPPERS.has(name)) {
      if (name === 'displaystyle' || name === 'textstyle') return null;
      const body = this.argument(depth);
      return name === 'mathbf' || name === 'textbf' || name === 'boldsymbol' || name === 'bm' ? body.map((n) => (n.t === 'chars' ? { ...n, style: 'bold' as const } : n)) : body;
    }
    if (name in ACCENTS) return [{ t: 'accent', kind: ACCENTS[name]!, body: this.argument(depth) }];
    if (name === 'left') {
      const left = this.delimiter();
      const body = this.list(depth, 'right');
      let right = '.';
      if (this.src.startsWith('\\right', this.i)) { this.i += 6; right = this.delimiter(); }
      return [{ t: 'delim', left, right, body }];
    }
    if (name === 'right') return null; // unmatched: ignored
    if (name === 'begin') {
      const env = this.rawGroup();
      if (env in MATRIX_ENVS) {
        const start = this.i;
        if (env === 'array' && this.src[this.i] === '{') this.rawGroup(); // column spec: alignment only
        const body = this.list(depth, 'end');
        if (this.src.startsWith('\\end', this.i)) { this.i += 4; this.rawGroup(); }
        const rows: Node[][][] = [[[]]];
        for (const n of body) {
          const row = rows[rows.length - 1]!;
          if (n.t === 'newline') rows.push([[]]);
          else if (n.t === 'align') row.push([]);
          else row[row.length - 1]!.push(n);
        }
        while (rows.length > 1 && rows[rows.length - 1]!.every((c) => c.length === 0)) rows.pop();
        const cells = rows.reduce((t, r) => t + r.length, 0);
        if (cells <= MAX_MATRIX_CELLS) {
          const [left, right] = MATRIX_ENVS[env]!;
          return [{ t: 'matrix', rows, left, right }];
        }
        this.unsupported.add(`${env} larger than ${MAX_MATRIX_CELLS} cells`);
        const raw = this.src.slice(start, this.i);
        return [{ t: 'chars', text: `[${raw.replace(/\s+/g, ' ').trim().slice(0, 300)}]`, style: 'roman' }];
      }
      if (!ALIGN_ENVS.has(env)) {
        // Shown as written, on one line, so nothing is lost or rearranged.
        this.unsupported.add(env);
        const close = this.src.indexOf(`\\end{${env}}`, this.i);
        const raw = this.src.slice(this.i, close < 0 ? this.src.length : close);
        this.i = close < 0 ? this.src.length : close + `\\end{${env}}`.length;
        return [{ t: 'unknown', name: env }, { t: 'chars', text: `[${raw.replace(/\s+/g, ' ').trim().slice(0, 300)}]`, style: 'roman' }];
      }
      const body = this.list(depth, 'end');
      if (this.src.startsWith('\\end', this.i)) { this.i += 4; this.rawGroup(); }
      if (env === 'cases') {
        const rows: Node[][] = [[]];
        for (const n of body) { if (n.t === 'newline') rows.push([]); else rows[rows.length - 1]!.push(n.t === 'align' ? { t: 'space', em: 1 } : n); }
        return [{ t: 'cases', rows: rows.filter((r) => r.length > 0) }];
      }
      return [{ t: 'newline' }, ...body, { t: 'newline' }];
    }
    if (name === 'end') { this.rawGroup(); return null; }
    if (IGNORED.has(name)) return null;
    if (name === 'not') { const next = this.atom(depth); if (next?.[0]?.t === 'op' && next[0].ch === '=') return [{ t: 'op', ch: '≠', cls: 'rel' }]; return next; }
    if (/^[%$&#_{}]$/.test(name)) return [{ t: 'chars', text: name, style: 'roman' }];
    this.unsupported.add(name);
    // Arguments of an unknown command are typeset after its name, so no content
    // disappears; braced arguments keep visible braces so the notation reads as written.
    const out: Node[] = [{ t: 'unknown', name }];
    for (let k = 0; k < 3; k++) {
      let j = this.i;
      while (this.src[j] === ' ') j++;
      if (this.src[j] !== '{') break;
      this.i = j + 1;
      out.push({ t: 'chars', text: '{', style: 'roman' }, ...this.list(depth + 1, '}'), { t: 'chars', text: '}', style: 'roman' });
    }
    return out;
  }
}

function upright(nodes: Node[]): Node[] {
  return nodes.map((n): Node => {
    switch (n.t) {
      case 'chars': return n.style === 'math' ? { ...n, style: 'roman' } : n;
      case 'scripts': return { ...n, base: upright(n.base), sup: n.sup === null ? null : upright(n.sup), sub: n.sub === null ? null : upright(n.sub) };
      case 'frac': return { ...n, num: upright(n.num), den: upright(n.den) };
      default: return n;
    }
  });
}

// ---------------------------------------------------------------------------------------------
// Layout.

export type MathOp =
  | { readonly k: 'text'; readonly x: number; readonly y: number; readonly font: FontId; readonly size: number; readonly bytes: string }
  | { readonly k: 'rule'; readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  | { readonly k: 'path'; readonly pts: readonly (readonly [number, number])[]; readonly width: number; readonly closed?: boolean }
  | { readonly k: 'glyph'; readonly code: number; readonly x: number; readonly y: number; readonly size: number };

interface Box { readonly w: number; readonly a: number; readonly d: number; readonly ops: readonly MathOp[]; readonly breakBefore?: 'rel' | 'bin' }

function shift(ops: readonly MathOp[], dx: number, dy: number): MathOp[] {
  return ops.map((o) => {
    switch (o.k) {
      case 'text': case 'glyph': return { ...o, x: o.x + dx, y: o.y + dy };
      case 'rule': return { ...o, x: o.x + dx, y: o.y + dy };
      case 'path': return { ...o, pts: o.pts.map(([x, y]) => [x + dx, y + dy] as const) };
    }
  });
}
function hbox(boxes: readonly Box[]): Box {
  let x = 0, a = 0, d = 0;
  const ops: MathOp[] = [];
  for (const b of boxes) { ops.push(...shift(b.ops, x, 0)); x += b.w; a = Math.max(a, b.a); d = Math.max(d, b.d); }
  return { w: x, a, d, ops };
}

const ASCENT = 0.72, DESCENT = 0.21, AXIS = 0.27;

function charBox(ch: string, style: Style, size: number): Box {
  const latin = /^[A-Za-z]$/.test(ch);
  const font: FontId = style === 'bold' ? 'bold' : style === 'math' && latin ? 'italic' : 'regular';
  // The minus sign uses Helvetica's en dash: every viewer has Helvetica, and the spacing is exact.
  const w = ch === '−' ? 0x96 : winAnsi(ch);
  if (w !== null) return { w: (charWidth(font, w) / 1000) * size, a: ASCENT * size, d: DESCENT * size, ops: [{ k: 'text', x: 0, y: 0, font, size, bytes: String.fromCharCode(w) }] };
  const s = ch === '−' ? 0x2d : ch === '∓' ? null : SYMBOL_CODES[ch];
  if (s !== undefined && s !== null) {
    const width = (charWidth('symbol', s) / 1000) * size;
    if (VECTOR_SYMBOL_CODES.has(s)) return { w: width, a: ASCENT * size, d: DESCENT * size, ops: [{ k: 'glyph', code: s, x: 0, y: 0, size }] };
    return { w: width, a: ASCENT * size, d: DESCENT * size, ops: [{ k: 'text', x: 0, y: 0, font: 'symbol', size, bytes: String.fromCharCode(s) }] };
  }
  if (ch === '∓') return hbox([charBox('−', style, size), charBox('+', style, size)]);
  if (ch === '⋯') return hbox([charBox('⋅', style, size), charBox('⋅', style, size), charBox('⋅', style, size)]);
  if (ch === '∘') return { w: 0.4 * size, a: ASCENT * size, d: 0, ops: [{ k: 'path', pts: circlePts(0.2 * size, AXIS * size, 0.12 * size), width: 0.05 * size, closed: true }] };
  if (ch === '⟨' || ch === '⟩') return charBox(ch === '⟨' ? '<' : '>', 'roman', size);
  if (ch === 'ħ') return hbox([charBox('h', style, size)]);
  // Not encodable: a visible marker, never dropped.
  return { w: (charWidth('regular', 0x3f) / 1000) * size, a: ASCENT * size, d: DESCENT * size, ops: [{ k: 'text', x: 0, y: 0, font: 'regular', size, bytes: '?' }] };
}

function circlePts(cx: number, cy: number, r: number): [number, number][] {
  return Array.from({ length: 16 }, (_, i) => [cx + r * Math.cos((i / 16) * 2 * Math.PI), cy + r * Math.sin((i / 16) * 2 * Math.PI)] as [number, number]);
}

interface Ctx { readonly size: number; readonly level: number }

function layoutList(nodes: readonly Node[], ctx: Ctx): Box[] {
  const boxes: Box[] = [];
  let prevOperand = false;
  for (const n of nodes) {
    const b = layoutNode(n, ctx, prevOperand);
    if (b === null) continue;
    boxes.push(b);
    prevOperand = !(n.t === 'op' || n.t === 'space' || n.t === 'align' || n.t === 'newline');
  }
  return boxes;
}

function layoutNode(n: Node, ctx: Ctx, prevOperand: boolean): Box | null {
  const S = ctx.size;
  switch (n.t) {
    case 'chars': return hbox([...n.text].map((c) => charBox(c, n.style, S)));
    case 'space': return { w: n.em * S, a: 0, d: 0, ops: [] };
    case 'func': {
      const b = hbox([...n.name].map((c) => charBox(c, 'roman', S)));
      return { ...b, w: b.w + 0.15 * S };
    }
    case 'bigop': return bigOperator(n.ch, S);
    case 'frame': {
      const body = hbox(layoutList(n.body, ctx));
      const p = 0.2 * S, lw = Math.max(0.4, 0.04 * S);
      const x1 = body.w + 2 * p, top = body.a + p, bottom = -body.d - p;
      return { w: x1 + 0.1 * S, a: top + lw, d: -bottom + lw, ops: [...shift(body.ops, p, 0), { k: 'path', pts: [[0, bottom], [x1, bottom], [x1, top], [0, top]], width: lw, closed: true }] };
    }
    case 'unknown': {
      const text = `\\${n.name}`;
      return { ...hbox([...text].map((c) => charBox(c, 'roman', S * 0.9))) };
    }
    case 'op': {
      const glyph = charBox(n.ch, 'roman', S);
      // Unary minus or plus (nothing before it) gets no surrounding space.
      const pad = n.cls === 'rel' ? 0.28 * S : n.cls === 'bin' ? (prevOperand ? 0.22 * S : 0) : 0;
      const after = n.cls === 'punct' ? 0.17 * S : pad;
      const smaller = ctx.level > 0 ? 0.5 : 1;
      return { w: glyph.w + (pad + after) * smaller, a: glyph.a, d: glyph.d, ops: shift(glyph.ops, pad * smaller, 0), ...(n.cls === 'punct' ? {} : { breakBefore: n.cls }) };
    }
    case 'frac': {
      const sub: Ctx = { size: Math.max(6, S * (ctx.level === 0 ? 0.9 : 0.8)), level: ctx.level + 1 };
      const num = hbox(layoutList(n.num, sub)), den = hbox(layoutList(n.den, sub));
      const pad = 0.12 * S, gap = 0.14 * S, thick = Math.max(0.5, 0.055 * S), axis = AXIS * S;
      const w = Math.max(num.w, den.w) + 2 * pad;
      const numBase = axis + thick / 2 + gap + num.d;
      const denBase = axis - thick / 2 - gap - den.a;
      const ops: MathOp[] = [
        ...shift(num.ops, (w - num.w) / 2, numBase),
        ...shift(den.ops, (w - den.w) / 2, denBase),
      ];
      if (n.bar !== false) ops.push({ k: 'rule', x: 0.04 * S, y: axis - thick / 2, w: w - 0.08 * S, h: thick });
      return { w: w + 0.06 * S, a: numBase + num.a, d: -(denBase - den.d), ops };
    }
    case 'sqrt': {
      const body = hbox(layoutList(n.body, ctx));
      const gap = 0.12 * S, thick = Math.max(0.5, 0.05 * S);
      const top = Math.max(body.a, 0.6 * S) + gap + thick / 2;
      const bottom = -Math.max(body.d, 0.1 * S);
      const h = top - bottom;
      let lead = 0;
      const ops: MathOp[] = [];
      if (n.index !== null) {
        const idx = hbox(layoutList(n.index, { size: Math.max(5, S * 0.55), level: ctx.level + 1 }));
        lead = Math.max(0, idx.w - 0.25 * S);
        ops.push(...shift(idx.ops, 0, bottom + 0.6 * h));
      }
      const signW = 0.5 * S;
      const x0 = lead;
      ops.push({ k: 'path', pts: [[x0, bottom + 0.42 * h], [x0 + 0.12 * S, bottom + 0.5 * h], [x0 + 0.26 * S, bottom], [x0 + signW, top], [x0 + signW + body.w + 0.08 * S, top]], width: thick });
      ops.push(...shift(body.ops, x0 + signW + 0.04 * S, 0));
      return { w: x0 + signW + body.w + 0.14 * S, a: top + thick, d: -bottom, ops };
    }
    case 'scripts': {
      const base = hbox(layoutList(n.base, ctx));
      const ss: Ctx = { size: Math.max(5.5, S * 0.7), level: ctx.level + 1 };
      const sup = n.sup === null ? null : hbox(layoutList(n.sup, ss));
      const sub = n.sub === null ? null : hbox(layoutList(n.sub, ss));
      const only = n.base.length === 1 ? n.base[0]! : null;
      const stacked = only !== null && ((only.t === 'bigop' && only.ch !== '∫' && only.ch !== '∮') || (only.t === 'func' && LIMIT_FUNCTIONS.has(only.name)));
      if (stacked) {
        // Limits centred below and above the operator (display style).
        const gap = 0.12 * S;
        const coreW = only.t === 'func' ? base.w - 0.15 * S : base.w;
        const w = Math.max(coreW, sup?.w ?? 0, sub?.w ?? 0);
        const ops: MathOp[] = shift(base.ops, (w - coreW) / 2, 0);
        let a = base.a, d = base.d;
        if (sup !== null) { const y = base.a + gap + sup.d; ops.push(...shift(sup.ops, (w - sup.w) / 2, y)); a = y + sup.a; }
        if (sub !== null) { const y = -(base.d + gap + sub.a); ops.push(...shift(sub.ops, (w - sub.w) / 2, y)); d = -y + sub.d; }
        return { w: w + 0.17 * S, a, d, ops };
      }
      if (only !== null && only.t === 'bigop') {
        // Integrals: limits at the top right and the bottom right of the tall sign.
        const ops: MathOp[] = [...base.ops];
        const supX = base.w + 0.02 * S, subX = base.w - 0.3 * S;
        if (sup !== null) ops.push(...shift(sup.ops, supX, base.a - sup.a));
        if (sub !== null) ops.push(...shift(sub.ops, subX, -base.d + sub.d));
        const w = Math.max(base.w, supX + (sup?.w ?? 0), subX + (sub?.w ?? 0)) + 0.15 * S;
        return { w, a: base.a, d: base.d, ops };
      }
      let u = sup === null ? 0 : Math.max(0.42 * S, base.a - 0.35 * ss.size);
      let v = sub === null ? 0 : Math.max(0.2 * S, base.d + 0.1 * ss.size);
      if (sup !== null && sub !== null) {
        const clearance = (u - sup.d) - (sub.a - v);
        if (clearance < 0.1 * S) { const extra = 0.1 * S - clearance; u += extra / 2; v += extra / 2; }
      }
      const x = base.w + 0.03 * S;
      const ops = [...base.ops];
      if (sup !== null) ops.push(...shift(sup.ops, x + 0.03 * S, u));
      if (sub !== null) ops.push(...shift(sub.ops, x, -v));
      const w = x + Math.max(sup === null ? 0 : sup.w + 0.03 * S, sub?.w ?? 0) + 0.04 * S;
      return { w, a: Math.max(base.a, sup === null ? 0 : u + sup.a), d: Math.max(base.d, sub === null ? 0 : v + sub.d), ops };
    }
    case 'accent': {
      const body = hbox(layoutList(n.body, ctx));
      const y = Math.max(body.a, 0.66 * S) + 0.1 * S;
      const lw = Math.max(0.45, 0.05 * S);
      const w = Math.max(body.w, 0.45 * S), x0 = (w - body.w) / 2;
      const ops: MathOp[] = shift(body.ops, x0, 0);
      if (n.kind === 'bar') ops.push({ k: 'rule', x: 0.02 * S, y, w: w - 0.04 * S, h: lw });
      if (n.kind === 'vec') {
        ops.push({ k: 'path', pts: [[0.02 * S, y + 0.06 * S], [w - 0.02 * S, y + 0.06 * S]], width: lw });
        ops.push({ k: 'path', pts: [[w - 0.16 * S, y + 0.14 * S], [w - 0.02 * S, y + 0.06 * S], [w - 0.16 * S, y - 0.02 * S]], width: lw });
      }
      if (n.kind === 'hat') ops.push({ k: 'path', pts: [[w / 2 - 0.16 * S, y], [w / 2, y + 0.12 * S], [w / 2 + 0.16 * S, y]], width: lw });
      if (n.kind === 'tilde') ops.push({ k: 'path', pts: [[w / 2 - 0.2 * S, y], [w / 2 - 0.08 * S, y + 0.08 * S], [w / 2 + 0.08 * S, y], [w / 2 + 0.2 * S, y + 0.08 * S]], width: lw });
      if (n.kind === 'dot' || n.kind === 'ddot') {
        const xs = n.kind === 'dot' ? [w / 2] : [w / 2 - 0.1 * S, w / 2 + 0.1 * S];
        for (const cx of xs) ops.push({ k: 'rule', x: cx - 0.04 * S, y, w: 0.08 * S, h: 0.08 * S });
      }
      return { w, a: y + 0.2 * S, d: body.d, ops };
    }
    case 'delim': {
      const body = hbox(layoutList(n.body, ctx));
      const axis = AXIS * S;
      const half = Math.max(body.a - axis, body.d + axis, 0.5 * S) + 0.08 * S;
      const left = delimiterBox(n.left, axis - half, axis + half, S);
      const right = delimiterBox(n.right, axis - half, axis + half, S);
      return hbox([left, body, right]);
    }
    case 'cases': {
      const rows = n.rows.map((r) => hbox(layoutList(r, ctx)));
      const lineGap = 0.35 * S;
      let y = 0;
      const placed: { b: Box; y: number }[] = [];
      for (const [k, r] of rows.entries()) { if (k > 0) y -= rows[k - 1]!.d + lineGap + r.a; placed.push({ b: r, y }); }
      const top = placed[0] === undefined ? 0 : placed[0].b.a;
      const bottom = placed.length === 0 ? 0 : -placed[placed.length - 1]!.y + placed[placed.length - 1]!.b.d;
      const center = (top - bottom) / 2;
      const brace = delimiterBox('{', -bottom - center + AXIS * S, top - center + AXIS * S, S);
      const ops: MathOp[] = [...brace.ops];
      const shiftY = -center + AXIS * S;
      for (const p of placed) ops.push(...shift(p.b.ops, brace.w + 0.1 * S, p.y + shiftY));
      const w = brace.w + 0.1 * S + Math.max(0, ...rows.map((r) => r.w));
      return { w, a: top + shiftY, d: bottom - shiftY, ops };
    }
    case 'matrix': {
      const cells = n.rows.map((r) => r.map((c) => hbox(layoutList(c, ctx))));
      const cols = Math.max(1, ...cells.map((r) => r.length));
      const colW = Array.from({ length: cols }, (_, j) => Math.max(0, ...cells.map((r) => r[j]?.w ?? 0)));
      const colGap = 0.8 * S, rowGap = 0.3 * S;
      const rowA = cells.map((r) => Math.max(0.72 * S, ...r.map((c) => c.a)));
      const rowD = cells.map((r) => Math.max(0.21 * S, ...r.map((c) => c.d)));
      const body: MathOp[] = [];
      let y = 0;
      const ys: number[] = [];
      for (let i = 0; i < cells.length; i += 1) { if (i > 0) y -= rowD[i - 1]! + rowGap + rowA[i]!; ys.push(y); }
      const top = rowA[0] ?? 0, bottom = -(ys[ys.length - 1] ?? 0) + (rowD[rowD.length - 1] ?? 0);
      // Centre the grid (top at +top, bottom at -bottom) on the maths axis.
      const dy = AXIS * S - (top - bottom) / 2;
      const pad = 0.15 * S;
      for (const [i, r] of cells.entries()) {
        let x = pad;
        for (let j = 0; j < cols; j += 1) {
          const c = r[j];
          if (c !== undefined) body.push(...shift(c.ops, x + (colW[j]! - c.w) / 2, ys[i]! + dy));
          x += colW[j]! + (j < cols - 1 ? colGap : 0);
        }
      }
      const gridW = colW.reduce((a, b) => a + b, 0) + colGap * (cols - 1) + 2 * pad;
      const gTop = top + dy + 0.08 * S, gBottom = dy - bottom - 0.08 * S;
      const left = delimiterBox(n.left, gBottom, gTop, S);
      const right = delimiterBox(n.right, gBottom, gTop, S);
      return hbox([left, { w: gridW, a: gTop, d: -gBottom, ops: body }, right]);
    }
    case 'align': case 'newline': return null;
  }
}

/** Large operators: Sigma and Pi from the Symbol font at 1.4x; integrals drawn as tall vector signs. */
function bigOperator(ch: '∑' | '∏' | '∫' | '∮', S: number): Box {
  if (ch === '∑' || ch === '∏') {
    const g = charBox(ch, 'roman', S * 1.4);
    // Centre the enlarged glyph on the maths axis.
    const dy = AXIS * S - (0.32 * S * 1.4);
    return { w: g.w + 0.1 * S, a: ASCENT * S * 1.4 + dy, d: Math.max(0, -dy) + 0.05 * S, ops: shift(g.ops, 0.05 * S, dy) };
  }
  // A slanted, elongated S from (0.62, 1.12) down to (0.06, -0.5), centred on the maths axis.
  const lw = Math.max(0.6, 0.085 * S);
  const pts: [number, number][] = [
    [0.66, 1.02], [0.62, 1.12], [0.55, 1.16], [0.48, 1.12], [0.44, 1.02], [0.41, 0.85],
    [0.36, 0.35], [0.31, -0.15], [0.28, -0.36], [0.23, -0.47], [0.16, -0.51], [0.09, -0.47], [0.06, -0.38],
  ].map(([x, y]) => [x! * S, y! * S]);
  const ops: MathOp[] = [{ k: 'path', pts, width: lw }];
  if (ch === '∮') ops.push({ k: 'path', pts: circlePts(0.36 * S, 0.33 * S, 0.17 * S), width: lw * 0.8, closed: true });
  return { w: 0.78 * S, a: 1.2 * S, d: 0.56 * S, ops };
}

function delimiterBox(ch: string, bottom: number, top: number, S: number): Box {
  const w = 0.35 * S, lw = Math.max(0.5, 0.06 * S), h = top - bottom, mid = (top + bottom) / 2;
  if (ch === '.' || ch === '') return { w: 0.05 * S, a: top, d: -bottom, ops: [] };
  let pts: [number, number][] = [];
  if (ch === '(' || ch === ')') {
    const dir = ch === '(' ? 1 : -1;
    const cx = ch === '(' ? w * 0.85 : w * 0.15;
    pts = Array.from({ length: 13 }, (_, i) => { const t = (i / 12) * 2 - 1; return [cx - dir * (1 - t * t) * w * 0.55, mid + t * h / 2] as [number, number]; });
  } else if (ch === '[' || ch === ']') {
    const xIn = ch === '[' ? w * 0.75 : w * 0.25, xOut = ch === '[' ? w * 0.3 : w * 0.7;
    pts = [[xIn, top], [xOut, top], [xOut, bottom], [xIn, bottom]];
  } else if (ch === '|' || ch === '‖') {
    const ops: MathOp[] = [{ k: 'path', pts: [[w / 2, bottom], [w / 2, top]], width: lw }];
    if (ch === '‖') ops.push({ k: 'path', pts: [[w / 2 + 0.12 * S, bottom], [w / 2 + 0.12 * S, top]], width: lw });
    return { w: w + (ch === '‖' ? 0.12 * S : 0), a: top, d: -bottom, ops };
  } else if (ch === '{' || ch === '}') {
    const xm = ch === '{' ? w * 0.25 : w * 0.75, xs = ch === '{' ? w * 0.55 : w * 0.45, xe = ch === '{' ? w * 0.85 : w * 0.15;
    pts = [[xe, top], [xs, top - 0.08 * h], [xs, mid + 0.06 * h], [xm, mid], [xs, mid - 0.06 * h], [xs, bottom + 0.08 * h], [xe, bottom]];
  } else {
    return charBox(ch, 'roman', S);
  }
  return { w, a: top, d: -bottom, ops: [{ k: 'path', pts, width: lw }] };
}

// ---------------------------------------------------------------------------------------------
// Lines, alignment and breaking.

export interface MathLine { readonly width: number; readonly ascent: number; readonly descent: number; readonly ops: readonly MathOp[] }
export interface MathLayout {
  readonly lines: readonly MathLine[];
  /** Commands or environments shown by name because they are not supported. */
  readonly unsupported: readonly string[];
  /** True when the expression could not be laid out in 2-D and must use the linear renderer. */
  readonly fallback: boolean;
  /** Smallest scale applied to fit the width (1 = none). */
  readonly scale: number;
}

const MIN_SCALE = 0.6;
/** Tallest line (points) the page can hold whole; taller lines are scaled down or fall back. */
export const MAX_LINE_HEIGHT = 380;

function scaleOps(ops: readonly MathOp[], k: number): MathOp[] {
  return ops.map((o) => {
    switch (o.k) {
      case 'text': case 'glyph': return { ...o, x: o.x * k, y: o.y * k, size: o.size * k };
      case 'rule': return { ...o, x: o.x * k, y: o.y * k, w: o.w * k, h: o.h * k };
      case 'path': return { ...o, width: o.width * k, pts: o.pts.map(([x, y]) => [x * k, y * k] as const) };
    }
  });
}

/** Greedy line breaking of top-level boxes, preferring breaks before relations, then operators. */
function breakLine(boxes: readonly Box[], maxWidth: number, indent: number): Box[][] {
  const lines: Box[][] = [];
  let cur: Box[] = [];
  let w = 0;
  for (const b of boxes) {
    if (cur.length > 0 && w + b.w > maxWidth - (lines.length > 0 ? indent : 0)) {
      // Find the last break opportunity in the current line (a relation preferred).
      let at = -1;
      for (let k = cur.length - 1; k > 0; k--) if (cur[k]!.breakBefore === 'rel') { at = k; break; }
      if (at < 0) for (let k = cur.length - 1; k > 0; k--) if (cur[k]!.breakBefore === 'bin') { at = k; break; }
      if (at > 0) { lines.push(cur.slice(0, at)); cur = cur.slice(at); w = cur.reduce((s, x) => s + x.w, 0); }
      else if (b.breakBefore !== undefined) { lines.push(cur); cur = []; w = 0; }
    }
    cur.push(b); w += b.w;
  }
  if (cur.length > 0) lines.push(cur);
  return lines;
}

function toLine(b: Box, scale: number): MathLine {
  return { width: b.w * scale, ascent: b.a * scale, descent: b.d * scale, ops: scale === 1 ? b.ops : scaleOps(b.ops, scale) };
}

/**
 * Lays out a LaTeX expression into lines no wider than `maxWidth` (points) at `size`.
 * Multi-line input (\\ or an aligned environment) is aligned at the first & of each line.
 */
export function layoutMath(latex: string, size: number, maxWidth: number): MathLayout {
  const src = String(latex).slice(0, MAX_INPUT);
  let nodes: Node[];
  const parser = new Parser(src);
  try { nodes = parser.list(0, null); } catch { return { lines: [], unsupported: [...parser.unsupported], fallback: true, scale: 1 }; }
  const unsupported = [...parser.unsupported];
  // Split into rows at newlines, and each row at its first alignment point.
  const rows: { left: Node[]; right: Node[] | null }[] = [];
  let cur: Node[] = [];
  const flush = () => {
    if (cur.length === 0) return;
    const k = cur.findIndex((n) => n.t === 'align');
    rows.push(k < 0 ? { left: cur, right: null } : { left: cur.slice(0, k), right: cur.slice(k + 1).filter((n) => n.t !== 'align') });
    cur = [];
  };
  for (const n of nodes) { if (n.t === 'newline') flush(); else cur.push(n); }
  flush();
  if (rows.length === 0) return { lines: [], unsupported, fallback: false, scale: 1 };

  const ctx: Ctx = { size, level: 0 };
  const laid = rows.map((r) => ({ left: layoutList(r.left, ctx), right: r.right === null ? null : layoutList(r.right, ctx) }));
  const aligned = laid.some((r) => r.right !== null);
  const lines: MathLine[] = [];
  let minScale = 1;
  if (aligned) {
    const col = Math.max(...laid.map((r) => (r.right === null ? 0 : r.left.reduce((s, b) => s + b.w, 0))));
    const rowBoxes = laid.map((r) => {
      if (r.right === null) return hbox(r.left);
      const lw = r.left.reduce((s, b) => s + b.w, 0);
      return hbox([{ w: col - lw, a: 0, d: 0, ops: [] }, ...r.left, ...r.right]);
    });
    const widest = Math.max(...rowBoxes.map((b) => b.w));
    if (widest <= maxWidth) return fitHeight(rowBoxes.map((b) => toLine(b, 1)), unsupported, 1);
    const k = maxWidth / widest;
    if (k >= MIN_SCALE) return fitHeight(rowBoxes.map((b) => toLine(b, k)), unsupported, k);
    // Too wide to align: each row is broken on its own below.
  }
  for (const r of laid) {
    const boxes = r.right === null ? r.left : [...r.left, ...r.right];
    const indent = 1.5 * size;
    for (const [i, part] of breakLine(boxes, maxWidth, indent).entries()) {
      const b = hbox(i === 0 ? part : [{ w: indent, a: 0, d: 0, ops: [] }, ...part]);
      if (b.w <= maxWidth) { lines.push(toLine(b, 1)); continue; }
      const k = maxWidth / b.w;
      if (k < MIN_SCALE) return { lines: [], unsupported, fallback: true, scale: k };
      minScale = Math.min(minScale, k);
      lines.push(toLine(b, k));
    }
  }
  return fitHeight(lines, unsupported, minScale);
}

/** Scales down any line too tall to fit on one page; falls back when that would be unreadable. */
function fitHeight(lines: readonly MathLine[], unsupported: readonly string[], scale: number): MathLayout {
  let min = scale;
  const out: MathLine[] = [];
  for (const l of lines) {
    const h = l.ascent + l.descent;
    if (h <= MAX_LINE_HEIGHT) { out.push(l); continue; }
    const k = MAX_LINE_HEIGHT / h;
    if (k < MIN_SCALE) return { lines: [], unsupported, fallback: true, scale: k };
    min = Math.min(min, k);
    out.push({ width: l.width * k, ascent: l.ascent * k, descent: l.descent * k, ops: scaleOps(l.ops, k) });
  }
  return { lines: out, unsupported, fallback: false, scale: min };
}
