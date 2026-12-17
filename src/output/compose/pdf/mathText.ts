// A small LaTeX-subset linearizer for the dependency-free renderer. It turns common school
// mathematics (fractions, roots, powers, indices, Greek letters, operators, \text) into runs of
// Unicode text with superscript/subscript positions. Anything unknown stays visible as its
// command name, never silently dropped. LaTeX here is model or engine output: it is only ever
// typeset, never executed. A full typesetter (proposal in docs/agent2/PDF-RENDERING.md) can
// replace this later without changing the composer.

export type Script = 'base' | 'sup' | 'sub';
export interface MathRun { readonly text: string; readonly script: Script }

const SYMBOLS: Readonly<Record<string, string>> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'θ', iota: 'ι',
  kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'ϕ', chi: 'χ',
  psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  times: '×', cdot: '⋅', div: '÷', pm: '±', mp: '−/+', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', equiv: '≡',
  sim: '∼', propto: '∝', infty: '∞', to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', iff: '⇔',
  implies: '⇒', int: '∫', sum: '∑', prod: '∏', partial: '∂', nabla: '∇', in: '∈', notin: '∉', cap: '∩', cup: '∪', subset: '⊂', subseteq: '⊆',
  forall: '∀', exists: '∃', angle: '∠', degree: '°', circ: '°', perp: '⊥', therefore: '∴', emptyset: '∅', ldots: '…', cdots: '…', dots: '…',
  prime: '′', lim: 'lim', sin: 'sin', cos: 'cos', tan: 'tan', log: 'log', ln: 'ln', exp: 'exp', max: 'max', min: 'min',
  quad: '  ', qquad: '    ', ',': ' ', ';': ' ', ':': ' ', '!': '', '{': '{', '}': '}', '%': '%', '$': '$', '_': '_', '&': '&', '#': '#', '\\': ' ; ',
};
const WRAPPERS = new Set(['text', 'mathrm', 'mathbf', 'mathit', 'mathsf', 'textbf', 'textit', 'operatorname', 'boldsymbol', 'vec', 'hat', 'bar', 'overline', 'mathbb', 'mathcal']);
const IGNORED = new Set(['left', 'right', 'displaystyle', 'big', 'Big', 'bigg', 'Bigg', 'limits']);

const SUPERSCRIPT: Readonly<Record<string, string>> = { '1': '¹', '2': '²', '3': '³' };
const MAX_INPUT = 2_000;
const MAX_DEPTH = 20;

export function linearizeLatex(latex: string): MathRun[] {
  const src = latex.slice(0, MAX_INPUT);
  let i = 0;
  const out: MathRun[] = [];
  const emit = (text: string, script: Script) => {
    if (text.length === 0) return;
    const last = out[out.length - 1];
    if (last !== undefined && last.script === script) out[out.length - 1] = { text: last.text + text, script };
    else out.push({ text, script });
  };

  // Reads one group: {...}, a command, or a single character; returns its plain text.
  function group(depth: number): string {
    if (i >= src.length) return '';
    if (src[i] === '{') {
      i++;
      let s = '';
      while (i < src.length && src[i] !== '}') s += inner(depth + 1);
      i++;
      return s;
    }
    return atom(depth + 1);
  }
  // Inside a group (fraction, root) scripts cannot be raised: use superscript digits where the
  // standard fonts have them, otherwise an explicit ^(...) / _(...) notation.
  function inner(depth: number): string {
    const ch = src[i];
    if (ch !== '^' && ch !== '_') return atom(depth);
    i++;
    const t = group(depth);
    if (ch === '^' && t in SUPERSCRIPT) return SUPERSCRIPT[t]!;
    return `${ch}${simple(t) && t.length === 1 ? t : `(${t})`}`;
  }
  function simple(s: string): boolean { return /^[A-Za-z0-9.α-ωΑ-Ω′]+$/.test(s); }

  function atom(depth: number): string {
    if (depth > MAX_DEPTH) { i = src.length; return '…'; }
    const ch = src[i]!;
    if (ch === '\\') {
      i++;
      let name = '';
      if (i < src.length && /[A-Za-z]/.test(src[i]!)) { while (i < src.length && /[A-Za-z]/.test(src[i]!)) name += src[i++]; }
      else name = src[i++] ?? '';
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
        const a = group(depth), b = group(depth);
        return `${simple(a) ? a : `(${a})`}/${simple(b) ? b : `(${b})`}`;
      }
      if (name === 'sqrt') {
        let n = '';
        if (src[i] === '[') { i++; while (i < src.length && src[i] !== ']') n += src[i++]; i++; }
        const a = group(depth);
        return `${n}√${simple(a) ? a : `(${a})`}`;
      }
      if (WRAPPERS.has(name)) return group(depth);
      if (IGNORED.has(name)) return '';
      return SYMBOLS[name] ?? name;
    }
    if (ch === '{') return group(depth);
    if (ch === '}') { i++; return ''; }
    if (ch === '-') { i++; return '−'; }
    i++;
    return ch === '~' ? ' ' : ch;
  }

  while (i < src.length) {
    const ch = src[i]!;
    if (ch === '^' || ch === '_') {
      i++;
      emit(group(0), ch === '^' ? 'sup' : 'sub');
      continue;
    }
    emit(atom(0), 'base');
  }
  return out.map((r) => ({ ...r, text: r.text.replace(/\s+/g, ' ') }));
}
