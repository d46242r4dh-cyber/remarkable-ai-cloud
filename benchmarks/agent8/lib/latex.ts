// Agent 8 recognition benchmark: LaTeX tokenization, notation-preserving normalization and a
// small layout parser for structural comparison. Pure. Handles the subset of LaTeX that occurs in
// handwritten school and first-year university notation; anything else is reported, never guessed.

const UNICODE_TO_COMMAND: Readonly<Record<string, string>> = {
  '×': '\\times', '·': '\\cdot', '⋅': '\\cdot', '−': '-', '–': '-', '≤': '\\leq', '≥': '\\geq', '≠': '\\neq',
  '≈': '\\approx', '√': '\\sqrt', '∫': '\\int', '∑': '\\sum', '∏': '\\prod', '∞': '\\infty', '→': '\\to',
  '±': '\\pm', '∂': '\\partial', '∆': '\\Delta', '°': '\\circ', 'α': '\\alpha', 'β': '\\beta', 'γ': '\\gamma',
  'δ': '\\delta', 'ε': '\\epsilon', 'θ': '\\theta', 'λ': '\\lambda', 'μ': '\\mu', 'π': '\\pi', 'ρ': '\\rho',
  'σ': '\\sigma', 'τ': '\\tau', 'φ': '\\phi', 'ω': '\\omega', 'Δ': '\\Delta', 'Σ': '\\Sigma', 'Ω': '\\Omega',
  'Φ': '\\Phi', 'Λ': '\\Lambda', 'Θ': '\\Theta', 'Π': '\\Pi', 'ν': '\\nu', 'η': '\\eta', 'κ': '\\kappa',
};

/** Same glyph, different LaTeX spelling. Merging these never hides a handwriting difference. */
const SPELLING_ALIASES: Readonly<Record<string, string>> = {
  '\\dfrac': '\\frac', '\\tfrac': '\\frac', '\\le': '\\leq', '\\ge': '\\geq', '\\ne': '\\neq',
  '\\leqslant': '\\leq', '\\geqslant': '\\geq', '\\varepsilon': '\\epsilon', '\\varphi': '\\phi',
  '\\lvert': '|', '\\rvert': '|', '\\vert': '|', '\\mid': '|', '\\lbrace': '\\{', '\\rbrace': '\\}',
  '\\rightarrow': '\\to', '\\gets': '\\leftarrow', '\\degree': '\\circ', '\\dots': '\\ldots',
};

/** Purely typographic commands: they have no handwritten counterpart and are dropped. */
const INVISIBLE = new Set(['\\left', '\\right', '\\displaystyle', '\\textstyle', '\\,', '\\;', '\\:', '\\!', '\\quad', '\\qquad', '\\ ', '\\big', '\\Big', '\\bigg', '\\Bigg']);
/** Font wrappers whose argument is kept and the wrapper dropped (handwriting has no fonts). */
const FONT_WRAPPERS = new Set(['\\text', '\\mathrm', '\\mathit', '\\operatorname', '\\textrm', '\\mathbf', '\\boldsymbol', '\\mathsf']);

/** Raw tokenization: commands, single characters (digits split), braces. Whitespace dropped. */
export function tokenizeRaw(s: string): string[] {
  const out: string[] = [];
  const src = s.normalize('NFC');
  for (let i = 0; i < src.length;) {
    const c = src[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (c === '\\') {
      const m = /^\\([A-Za-z]+|.)/.exec(src.slice(i));
      if (m === null) { out.push('\\'); i++; continue; }
      out.push(m[0]); i += m[0].length; continue;
    }
    const cp = String.fromCodePoint(src.codePointAt(i)!);
    out.push(UNICODE_TO_COMMAND[cp] ?? cp);
    i += cp.length;
  }
  return out;
}

/**
 * Notation-preserving token sequence: what the writer put on the page.
 * Keeps \times vs \cdot vs x, keeps order, keeps parentheses. Removes only typography.
 */
export function tokenizeFaithful(s: string): string[] {
  const raw = tokenizeRaw(s).map((t) => SPELLING_ALIASES[t] ?? t).filter((t) => !INVISIBLE.has(t));
  // Unwrap font wrappers: \text{m/s} -> m / s
  const unwrapped: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i]!;
    if (FONT_WRAPPERS.has(t) && raw[i + 1] === '{') {
      let depth = 0, j = i + 1;
      for (; j < raw.length; j++) { if (raw[j] === '{') depth++; else if (raw[j] === '}') { depth--; if (depth === 0) break; } }
      unwrapped.push(...raw.slice(i + 2, j).filter((x) => !FONT_WRAPPERS.has(x)));
      i = j; continue;
    }
    unwrapped.push(t);
  }
  // Drop braces around a single token after ^ or _ (x^{2} is written exactly like x^2).
  const out: string[] = [];
  for (let i = 0; i < unwrapped.length; i++) {
    const t = unwrapped[i]!;
    if ((t === '^' || t === '_') && unwrapped[i + 1] === '{' && unwrapped[i + 3] === '}' && unwrapped[i + 2] !== '{') {
      out.push(t, unwrapped[i + 2]!); i += 3; continue;
    }
    out.push(t);
  }
  return out;
}

/** Lenient tokens: also merges multiplication signs. Reported separately, never as exact transcription. */
export function tokenizeLenient(s: string): string[] {
  return tokenizeFaithful(s).map((t) => (t === '\\times' || t === '\\cdot' || t === '*' ? '\\mul' : t));
}

export const faithfulKey = (s: string): string => tokenizeFaithful(s).join(' ');
export const lenientKey = (s: string): string => tokenizeLenient(s).join(' ');

// ---------------------------------------------------------------------------------------------
// Layout parser (structure only)

export type LayoutNode =
  | { readonly t: 'sym'; readonly v: string }
  | { readonly t: 'frac'; readonly num: readonly LayoutNode[]; readonly den: readonly LayoutNode[] }
  | { readonly t: 'sqrt'; readonly index: readonly LayoutNode[] | null; readonly rad: readonly LayoutNode[] }
  | { readonly t: 'script'; readonly base: LayoutNode; readonly sub: readonly LayoutNode[] | null; readonly sup: readonly LayoutNode[] | null };

export class LatexParseError extends Error {}

export function parseLayout(s: string): LayoutNode[] {
  const toks = tokenizeFaithful(s);
  let p = 0;
  const peek = () => toks[p];
  const seq = (stop: string | null): LayoutNode[] => {
    const out: LayoutNode[] = [];
    while (p < toks.length && peek() !== stop) {
      if (peek() === '}') throw new LatexParseError('unbalanced brace');
      out.push(...postfix(atom()));
    }
    if (stop !== null) { if (peek() !== stop) throw new LatexParseError(`missing ${stop}`); p++; }
    return out;
  };
  const arg = (): LayoutNode[] => {
    if (p >= toks.length) throw new LatexParseError('missing argument');
    if (peek() === '{') { p++; return seq('}'); }
    return [atom()];
  };
  const atom = (): LayoutNode => {
    const t = toks[p++]!;
    if (t === '{') { const inner = seq('}'); return inner.length === 1 ? inner[0]! : groupNode(inner); }
    if (t === '}') throw new LatexParseError('unbalanced brace');
    if (t === '\\frac') { const num = arg(); const den = arg(); return { t: 'frac', num, den }; }
    if (t === '\\sqrt') {
      let index: LayoutNode[] | null = null;
      if (peek() === '[') { p++; index = seq(']'); }
      return { t: 'sqrt', index, rad: arg() };
    }
    if (t === '^' || t === '_') throw new LatexParseError('script without base');
    return { t: 'sym', v: t };
  };
  const postfix = (base: LayoutNode): LayoutNode[] => {
    let sub: LayoutNode[] | null = null, sup: LayoutNode[] | null = null;
    while (peek() === '^' || peek() === '_') {
      const k = toks[p++]!;
      const a = arg();
      if (k === '^') { if (sup !== null) throw new LatexParseError('double superscript'); sup = a; }
      else { if (sub !== null) throw new LatexParseError('double subscript'); sub = a; }
    }
    if (sub === null && sup === null) return [base];
    return [{ t: 'script', base, sub, sup }];
  };
  return seq(null);
}

// Groups ({...} with several items) are flattened: they are invisible in handwriting.
const GROUP = '\u0000group';
const GROUP_BASE = '\u0001group:';
const groups = new WeakMap<object, LayoutNode[]>();
function groupNode(inner: LayoutNode[]): LayoutNode {
  const n: LayoutNode = { t: 'sym', v: GROUP };
  groups.set(n, inner);
  return n;
}
function expand(nodes: readonly LayoutNode[]): LayoutNode[] {
  const out: LayoutNode[] = [];
  for (const n of nodes) {
    if (n.t === 'sym' && n.v === GROUP) out.push(...expand(groups.get(n) ?? []));
    else if (n.t === 'script' && n.base.t === 'sym' && n.base.v === GROUP) {
      const inner = expand(groups.get(n.base) ?? []);
      // A script on a group attaches to the group as a whole: keep it as a script on a pseudo-base.
      out.push({ t: 'script', base: { t: 'sym', v: `${GROUP_BASE}${inner.length}` }, sub: n.sub && expand(n.sub), sup: n.sup && expand(n.sup) });
    } else if (n.t === 'frac') out.push({ t: 'frac', num: expand(n.num), den: expand(n.den) });
    else if (n.t === 'sqrt') out.push({ t: 'sqrt', index: n.index && expand(n.index), rad: expand(n.rad) });
    else if (n.t === 'script') out.push({ t: 'script', base: expand([n.base])[0]!, sub: n.sub && expand(n.sub), sup: n.sup && expand(n.sup) });
    else out.push(n);
  }
  return out;
}

/** Parse, then flatten invisible groups. Returns null when the string is not parseable. */
export function layout(s: string): LayoutNode[] | null {
  try { return expand(parseLayout(s)); } catch (e) { if (e instanceof LatexParseError) return null; throw e; }
}

/**
 * Structure skeleton: the 2-D layout with every symbol label replaced by '•'.
 * Two transcriptions with equal skeletons have the same symbol count and spatial relations
 * (the CROHME notion of "structure correct, labels possibly wrong").
 */
export function skeleton(nodes: readonly LayoutNode[]): string {
  const one = (n: LayoutNode): string => {
    switch (n.t) {
      case 'sym': return n.v.startsWith(GROUP_BASE) ? `G${n.v.slice(GROUP_BASE.length)}` : '•';
      case 'frac': return `F(${skeleton(n.num)}|${skeleton(n.den)})`;
      case 'sqrt': return `R(${n.index ? skeleton(n.index) : ''}|${skeleton(n.rad)})`;
      case 'script': return `S(${one(n.base)}|${n.sub ? skeleton(n.sub) : '-'}|${n.sup ? skeleton(n.sup) : '-'})`;
    }
  };
  return nodes.map(one).join(' ');
}

/** Labelled tree string (for exact structural equality including labels). */
export function treeString(nodes: readonly LayoutNode[]): string {
  const one = (n: LayoutNode): string => {
    switch (n.t) {
      case 'sym': return n.v.startsWith(GROUP_BASE) ? `G${n.v.slice(GROUP_BASE.length)}` : n.v;
      case 'frac': return `F(${treeString(n.num)}|${treeString(n.den)})`;
      case 'sqrt': return `R(${n.index ? treeString(n.index) : ''}|${treeString(n.rad)})`;
      case 'script': return `S(${one(n.base)}|${n.sub ? treeString(n.sub) : '-'}|${n.sup ? treeString(n.sup) : '-'})`;
    }
  };
  return nodes.map(one).join(' ');
}

/** Commands this benchmark understands. Anything else in a reference is flagged 'unsupported-notation'. */
export const KNOWN_COMMANDS = new Set([
  '\\frac', '\\sqrt', '\\times', '\\cdot', '\\div', '\\pm', '\\mp', '\\leq', '\\geq', '\\neq', '\\approx', '\\to',
  '\\leftarrow', '\\rightleftharpoons', '\\int', '\\sum', '\\prod', '\\lim', '\\infty', '\\partial', '\\circ',
  '\\sin', '\\cos', '\\tan', '\\ln', '\\log', '\\exp', '\\ldots', '\\{', '\\}', '\\vec', '\\hat', '\\bar',
  '\\Delta', '\\alpha', '\\beta', '\\gamma', '\\delta', '\\epsilon', '\\theta', '\\lambda', '\\mu', '\\pi', '\\rho',
  '\\sigma', '\\tau', '\\phi', '\\omega', '\\nu', '\\eta', '\\kappa', '\\Sigma', '\\Omega', '\\Phi', '\\Lambda',
  '\\Theta', '\\Pi', '\\prime', '\\cdots', '\\propto', '\\angle', '\\perp', '\\parallel', '\\ce',
]);

export function unknownCommands(s: string): string[] {
  return [...new Set(tokenizeFaithful(s).filter((t) => /^\\[A-Za-z]+$/.test(t) && !KNOWN_COMMANDS.has(t)))];
}
