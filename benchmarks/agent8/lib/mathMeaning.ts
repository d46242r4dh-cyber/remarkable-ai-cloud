// Agent 8 (R8.7): what a disagreement between two maths readings changes. Pure, deterministic, no eval.
//
// Agent 2's agreement key (mathKey) and the R8.2 classifier (ambiguity.ts) answer "are these the same?". This
// module answers "WHAT differs, and does it change the meaning?". The answer is used for the question shown on
// the PC (D4) and to count meaning-changing misreadings per category in acceptance. It never chooses a reading
// and never corrects one.
//
// Verdicts:
//   identical       – the same expression once Unicode and LaTeX spellings are written out;
//   notation-only   – written differently, equal on every numeric probe, same units;
//   meaning-changed – a different value, relation, unit or structure;
//   undetermined    – not parseable, unsupported or not evaluable. Treat it as meaning-changed.
// When unsure the verdict is never 'identical'. Equal values do not make two readings interchangeable:
// x^2+2x+1 and (x+1)^2 are 'notation-only', and a solver still needs the one that was written.
import { layout, tokenizeFaithful, unknownCommands } from './latex.ts';
import { mathEquivalence } from './equivalence.ts';

export type MeaningCategory =
  | 'unit' | 'scientific-notation' | 'exponent' | 'subscript' | 'fraction' | 'root' | 'sign' | 'relation'
  | 'decimal' | 'digit' | 'operator' | 'function' | 'grouping' | 'variable' | 'other';
/** Most specific first: the first category present is the one to ask about. */
export const CATEGORY_PRIORITY: readonly MeaningCategory[] = [
  'unit', 'scientific-notation', 'exponent', 'subscript', 'fraction', 'root', 'sign', 'relation',
  'decimal', 'digit', 'operator', 'function', 'grouping', 'variable', 'other',
];
export type MeaningVerdict = 'identical' | 'notation-only' | 'meaning-changed' | 'undetermined';
export interface MeaningComparison {
  readonly verdict: MeaningVerdict;
  /** What differs in the written text, most specific first (empty when identical). */
  readonly categories: readonly MeaningCategory[];
  readonly evidence: string;
}

export type AmbiguityKind = 'unit-ms' | 'degree-or-exponent' | 'mixed-number' | 'slash-scope' | 'script-scope';
/** A reading that is itself ambiguous, whatever the other candidates say. */
export interface IntrinsicAmbiguity { readonly kind: AmbiguityKind; readonly text: string; readonly question: string }

const MAX_CHARS = 4_000;
const MAX_ALIGN = 400;

// Every code point whose Unicode decomposition is <super>, <sub> or <fraction> (Unicode 15.1). NFKC folds these
// into baseline characters (2ˣ → 2x, aₙ → an, 1½ → 11⁄2), so they are written out BEFORE any NFKC.
const SUPERSCRIPTS = /\^?\s*[\u{AA}\u{B2}-\u{B3}\u{B9}-\u{BA}\u{2B0}-\u{2B8}\u{2E0}-\u{2E4}\u{10FC}\u{1D2C}-\u{1D2E}\u{1D30}-\u{1D3A}\u{1D3C}-\u{1D4D}\u{1D4F}-\u{1D61}\u{1D78}\u{1D9B}-\u{1DBF}\u{2070}-\u{2071}\u{2074}-\u{207F}\u{2120}\u{2122}\u{2C7D}\u{2D6F}\u{3192}-\u{319F}\u{A69C}-\u{A69D}\u{A770}\u{A7F2}-\u{A7F4}\u{A7F8}-\u{A7F9}\u{AB5C}-\u{AB5F}\u{AB69}\u{10781}-\u{10785}\u{10787}-\u{107B0}\u{107B2}-\u{107BA}\u{1E030}-\u{1E050}\u{1E06B}-\u{1E06D}\u{1F16A}-\u{1F16C}]+/gu;
const SUBSCRIPTS = /_?\s*[\u{1D62}-\u{1D6A}\u{2080}-\u{208E}\u{2090}-\u{209C}\u{2C7C}\u{1E051}-\u{1E06A}]+/gu;
const VULGAR = /[\u{BC}-\u{BE}\u{2150}-\u{215F}\u{2189}]/gu;
const plainScript = (run: string) => [...run.replace(/^[\^_]\s*/, '')].map((c) => c.normalize('NFKC')).join('');

/**
 * One explicit LaTeX-like form: Unicode super/subscripts become ^{…}/_{…} and vulgar fractions \frac{…}{…}
 * before NFKC; fraction and division slashes become '/', minus look-alikes '-', a degree sign ^{\circ}.
 * Nothing else changes: no braces, signs or symbols are added, removed or chosen.
 */
export function prepareMath(s: string): string {
  let t = String(s).slice(0, MAX_CHARS).normalize('NFC');
  t = t.replace(VULGAR, (c) => { const [n = '', d = ''] = c.normalize('NFKC').split('⁄'); return `\\frac{${n}}{${d}}`; });
  t = t.replace(SUPERSCRIPTS, (m) => `^{${plainScript(m)}}`).replace(SUBSCRIPTS, (m) => `_{${plainScript(m)}}`);
  return t.normalize('NFKC')
    .replace(/[⁄∕]/g, '/').replace(/[−–‒‐‑]/g, '-')
    .replace(/∙/g, '·').replace(/∗/g, '*')
    .replace(/\^?\s*°/g, '^{\\circ}');
}

/** Braces around one token are invisible in handwriting: \sqrt{x} is written like \sqrt x and \frac{1}{2} like \frac12. */
function simplifyBraces(input: readonly string[]): string[] {
  let toks = [...input];
  for (let changed = true; changed;) {
    changed = false;
    const out: string[] = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i + 1];
      if (toks[i] === '{' && toks[i + 2] === '}' && t !== undefined && t !== '{' && t !== '}') { out.push(t); i += 2; changed = true; continue; }
      out.push(toks[i]!);
    }
    toks = out;
  }
  return toks;
}
const tokensOf = (prepared: string): string[] => simplifyBraces(tokenizeFaithful(prepared));

/** Faithful tokens of the explicit form (latex.ts). Two readings with equal keys are the same expression, units aside. */
export const meaningTokens = (s: string): string[] => tokensOf(prepareMath(s));
export const meaningKey = (s: string): string => meaningTokens(s).join(' ');

// ---------------------------------------------------------------------------------------------------------------
// Structure: every script, fraction and root with the text it covers, in order.

/** Index just past the argument that starts at i: a brace group or one token. */
function span(toks: readonly string[], i: number): number {
  if (toks[i] !== '{') return Math.min(i + 1, toks.length);
  let depth = 0;
  for (let j = i; j < toks.length; j++) {
    if (toks[j] === '{') depth++;
    else if (toks[j] === '}' && --depth === 0) return j + 1;
  }
  return toks.length;
}
/** Start of the base that ends just before i: one token, or a whole (…), […] or {…} group. */
function baseStart(toks: readonly string[], i: number): number {
  const close = toks[i - 1];
  const open = close === '}' ? '{' : close === ')' ? '(' : close === ']' ? '[' : null;
  if (open === null) return Math.max(0, i - 1);
  let depth = 0;
  for (let k = i - 1; k >= 0; k--) {
    if (toks[k] === close) depth++;
    else if (toks[k] === open && --depth === 0) return k;
  }
  return 0;
}
const joined = (toks: readonly string[], a: number, b: number) => toks.slice(a, b).join(' ');

interface Structure { readonly exponent: string[]; readonly subscript: string[]; readonly fraction: string[]; readonly root: string[] }
function structure(toks: readonly string[]): Structure {
  const s: Structure = { exponent: [], subscript: [], fraction: [], root: [] };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t === '^' || t === '_') {
      (t === '^' ? s.exponent : s.subscript).push(`${joined(toks, baseStart(toks, i), i)} ${t} ${joined(toks, i + 1, span(toks, i + 1))}`);
    } else if (t === '\\frac') {
      const e1 = span(toks, i + 1);
      s.fraction.push(`${joined(toks, i + 1, e1)} / ${joined(toks, e1, span(toks, e1))}`);
    } else if (t === '\\sqrt') {
      let j = i + 1, index = '';
      if (toks[j] === '[') {
        const close = toks.indexOf(']', j);
        const end = close < 0 ? toks.length : close;
        index = joined(toks, j + 1, end);
        j = end + 1;
      }
      s.root.push(`${index} | ${joined(toks, j, span(toks, j))}`);
    }
  }
  return s;
}

// ---------------------------------------------------------------------------------------------------------------
// Symbols: the reading order of everything that is not layout, aligned to name each change.

const LAYOUT = new Set(['{', '}', '^', '_', '\\frac', '\\sqrt']);
const RELATIONS = new Set(['=', '<', '>', '\\leq', '\\geq', '\\neq', '\\approx', '\\sim', '\\equiv', '\\to', '\\propto', '\\rightleftharpoons', '\\leftarrow']);
const SIGNS = new Set(['+', '-', '\\pm', '\\mp']);
const OPERATORS = new Set(['\\times', '\\cdot', '\\div', '/', '*', ':']);
const GROUPING = new Set(['(', ')', '[', ']', '|', '\\{', '\\}']);
const FUNCTION = /^\\(?:sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|sinh|cosh|tanh|ln|log|exp|lim|max|min|det|int|sum|prod)$/;

function editCategory(x: string | undefined, y: string | undefined): MeaningCategory {
  const either = (f: (t: string) => boolean) => (x !== undefined && f(x)) || (y !== undefined && f(y));
  if (either((t) => t === '\\circ' || t === '%' || t === '\\%')) return 'unit';
  if (either((t) => RELATIONS.has(t))) return 'relation';
  if (either((t) => SIGNS.has(t))) return 'sign';
  if (either((t) => t === '.' || t === ',')) return 'decimal';
  if (either((t) => /^\d$/.test(t))) return 'digit';
  if (either((t) => OPERATORS.has(t))) return 'operator';
  if (either((t) => FUNCTION.test(t))) return 'function';
  if (either((t) => GROUPING.has(t))) return 'grouping';
  if (either((t) => /^[A-Za-z]$/.test(t) || /^\\[A-Za-z]+$/.test(t))) return 'variable';
  return 'other';
}

/** Categories of the edits that turn one symbol sequence into the other (Levenshtein alignment). */
function symbolChanges(a: readonly string[], b: readonly string[]): Set<MeaningCategory> {
  const out = new Set<MeaningCategory>();
  if (a.length > MAX_ALIGN || b.length > MAX_ALIGN) { if (a.join(' ') !== b.join(' ')) out.add('other'); return out; }
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  let i = a.length, j = b.length;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1] && d[i]![j] === d[i - 1]![j - 1]) { i--; j--; continue; }
    if (i > 0 && j > 0 && d[i]![j] === d[i - 1]![j - 1]! + 1) { out.add(editCategory(a[i - 1], b[j - 1])); i--; j--; continue; }
    if (i > 0 && d[i]![j] === d[i - 1]![j]! + 1) { out.add(editCategory(a[i - 1], undefined)); i--; continue; }
    out.add(editCategory(undefined, b[j - 1])); j--;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Units, compared as written: "m s^-1" (metre per second) and "ms^-1" (per millisecond) are different readings even
// though their tokens are the same. Only expressions that follow a number are units, and a single bare letter after
// a number (5m) stays algebra unless it is written as text (5\,\mathrm{m}). Bare letters run together count only as one
// (prefixed) symbol: 5ms and 2kg are units, but 2gh is 2·g·h (as in \sqrt{2gh}), not gram-hours.

const UNIT_SYMBOLS = ['mol', 'cd', 'Pa', 'Hz', 'Wb', 'Gy', 'Sv', 'Bq', 'lx', 'lm', 'rad', 'sr', 'eV', 'bar', 'atm', 'min', 'cal', 'Da',
  'm', 'g', 's', 'A', 'K', 'N', 'J', 'W', 'V', 'Ω', 'C', 'F', 'T', 'L', 'l', 'h', 'H', 'S', 'M', 'u', '°', '°C', '°F', '%', 'Å'];
const PREFIXES = ['', 'da', 'p', 'n', 'μ', 'u', 'm', 'c', 'd', 'k', 'M', 'G', 'T'];

/** Every way an atom splits into (prefix)unit symbols: ms → [ms] (millisecond) and [m, s] (metre second). */
export function unitParses(atom: string, limit = 8): string[][] {
  const out: string[][] = [];
  const walk = (i: number, acc: string[]) => {
    if (out.length >= limit) return;
    if (i === atom.length) { if (acc.length > 0) out.push(acc); return; }
    for (const p of PREFIXES) for (const u of UNIT_SYMBOLS) {
      const sym = p + u;
      if (u.length > 0 && atom.startsWith(sym, i) && !(p !== '' && /^[°%]/.test(u))) walk(i + sym.length, [...acc, sym]);
    }
  };
  walk(0, []);
  return out;
}

export interface UnitFactor { readonly atom: string; readonly exp: number }
export interface UnitExpression { readonly factors: readonly UnitFactor[]; readonly canonical: string }

const WRAPPERS = /\\(?:text|mathrm|textrm|operatorname|mathsf|textnormal)\s*\{/g;
/** Font wrappers become \u0002…\u0001 so that \mathrm{m}\mathrm{s} keeps two atoms and \mathrm{ms} one. */
function markWrappers(s: string): string {
  let out = '', last = 0;
  for (const m of s.matchAll(WRAPPERS)) {
    if (m.index < last) continue;
    let depth = 0, j = m.index + m[0].length - 1;
    for (; j < s.length; j++) { if (s[j] === '{') depth++; else if (s[j] === '}' && --depth === 0) break; }
    out += `${s.slice(last, m.index)}\u0002${s.slice(m.index + m[0].length, j)}\u0001`;
    last = j + 1;
  }
  return out + s.slice(last);
}

type UTok = { readonly k: 'num' | 'atom' | 'script' | 'slash' | 'open' | 'close' | 'sep' | 'other'; readonly v: string; readonly explicit: boolean };
function unitTokens(prepared: string): UTok[] {
  const s = markWrappers(prepared)
    .replace(/\\Omega(?![A-Za-z])/g, 'Ω').replace(/\\mu(?![A-Za-z])/g, 'μ').replace(/\\%/g, '%').replace(/\\AA(?![A-Za-z])/g, 'Å')
    .replace(/\\[,;:]|\\ |~|\\q?quad(?![A-Za-z])|\\cdot(?![A-Za-z])|[·⋅*]/g, ' ').replace(/\\!/g, '');
  const out: UTok[] = [];
  let explicit = 0;
  for (let i = 0; i < s.length;) {
    const c = s[i]!;
    if (c === '\u0002') { explicit++; out.push({ k: 'sep', v: '', explicit: false }); i++; continue; }
    if (c === '\u0001') { explicit = Math.max(0, explicit - 1); out.push({ k: 'sep', v: '', explicit: false }); i++; continue; }
    if (/\s/.test(c)) { out.push({ k: 'sep', v: ' ', explicit: false }); i++; continue; }
    const num = /^\d+(?:[.,]\d+)?/.exec(s.slice(i));
    if (num !== null) { out.push({ k: 'num', v: num[0], explicit: explicit > 0 }); i += num[0].length; continue; }
    const atom = /^[A-Za-zμΩÅ%]+/u.exec(s.slice(i));
    if (atom !== null) { out.push({ k: 'atom', v: atom[0], explicit: explicit > 0 }); i += atom[0].length; continue; }
    if (c === '^') {
      let j = i + 1;
      while (s[j] === ' ') j++;
      let v: string;
      if (s[j] === '{') {
        let depth = 0, k = j;
        for (; k < s.length; k++) { if (s[k] === '{') depth++; else if (s[k] === '}' && --depth === 0) break; }
        v = s.slice(j + 1, k); i = k + 1;
      } else {
        const one = /^(?:\\[A-Za-z]+|.)/u.exec(s.slice(j));
        v = one === null ? '' : one[0]; i = j + v.length;
      }
      out.push({ k: 'script', v: v.replace(/\s+/g, ''), explicit: explicit > 0 }); continue;
    }
    out.push({ k: c === '/' ? 'slash' : c === '(' ? 'open' : c === ')' ? 'close' : 'other', v: c, explicit: explicit > 0 });
    i++;
  }
  return out;
}

/** Unit expressions that follow a number, in order. */
export function unitExpressions(s: string): UnitExpression[] {
  const toks = unitTokens(prepareMath(s));
  const out: UnitExpression[] = [];
  const skipSep = (i: number) => { while (toks[i]?.k === 'sep') i++; return i; };
  for (let i = 0; i < toks.length; i++) {
    if (toks[i]!.k !== 'num') continue;
    let j = i + 1;
    const factors: UnitFactor[] = [];
    let explicit = false, slash = false, scripted = false;
    if (toks[j]?.k === 'script') {
      if (toks[j]!.v === '\\circ') {
        const c = toks[j + 1];
        if (c?.k === 'atom' && (c.v === 'C' || c.v === 'F')) { factors.push({ atom: `°${c.v}`, exp: 1 }); j += 2; } else { factors.push({ atom: '°', exp: 1 }); j++; }
      } else j++; // a power of the number (10^{8}), not a unit
    }
    let sign = 1, group = 0;
    for (;;) {
      const k = skipSep(j);
      const t = toks[k];
      if (t === undefined) break;
      if (t.k === 'slash' && factors.length > 0) { sign = -1; slash = true; j = k + 1; continue; }
      if (t.k === 'open' && sign === -1 && group === 0) { group = 1; j = k + 1; continue; }
      if (t.k === 'close' && group === 1) { group = 0; sign = 1; j = k + 1; continue; }
      if (t.k !== 'atom' || unitParses(t.v).length === 0) break;
      if (!t.explicit && t.v.length > 1 && !unitParses(t.v).some((p) => p.length === 1)) break;
      explicit ||= t.explicit;
      let exp = 1;
      const after = toks[k + 1]?.k === 'sep' && toks[k + 1]!.v === '' && toks[k + 2]?.k === 'script' ? k + 2 : k + 1;
      const sc = toks[after];
      if (sc?.k === 'script' && /^[+-]?\d+$/.test(sc.v)) { exp = Number(sc.v); scripted = true; j = after + 1; } else j = k + 1;
      factors.push({ atom: t.v, exp: sign * exp });
      if (group === 0) sign = 1;
    }
    const bareLetter = factors.length === 1 && factors[0]!.atom.length === 1 && !explicit && !slash && !scripted && !/^[°%]/.test(factors[0]!.atom);
    if (factors.length === 0 || bareLetter) continue;
    const sum = new Map<string, number>();
    for (const f of factors) sum.set(f.atom, (sum.get(f.atom) ?? 0) + f.exp);
    const canonical = [...sum].filter(([, e]) => e !== 0).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)).map(([a, e]) => `${a}^${e}`).join(' ');
    out.push({ factors, canonical });
    i = j - 1;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Scientific notation: mantissa and power of ten, as written (3.0 and 3 differ: significant figures).

const SCI_TIMES = /(\d+(?:\.\d+)?)\s*(?:\\times|\\cdot|×|·|\*|x)\s*10\s*\^\s*(?:\{\s*([+-]?)\s*(\d+)\s*\}|([+-]?)\s*(\d))/g;
const SCI_E = /(?<![\w.])(\d+(?:\.\d+)?)[eE]([+-]?\d+)(?![\w.])/g;
export function scientificNumbers(s: string): string[] {
  const p = prepareMath(s);
  const out: { at: number; v: string }[] = [];
  for (const m of p.matchAll(SCI_TIMES)) out.push({ at: m.index, v: `${m[1]}e${(m[2] ?? m[4] ?? '').replace('+', '')}${m[3] ?? m[5]}` });
  for (const m of p.matchAll(SCI_E)) out.push({ at: m.index, v: `${m[1]}e${m[2]!.replace('+', '')}` });
  return out.sort((x, y) => x.at - y.at).map((x) => x.v);
}

// ---------------------------------------------------------------------------------------------------------------

/** Compares two maths readings of one line. Symmetric. */
export function compareMeaning(a: string, b: string): MeaningComparison {
  const pa = prepareMath(a), pb = prepareMath(b);
  const ta = tokensOf(pa), tb = tokensOf(pb);
  const found = symbolChanges(ta.filter((t) => !LAYOUT.has(t)), tb.filter((t) => !LAYOUT.has(t)));
  const sa = structure(ta), sb = structure(tb);
  for (const k of ['exponent', 'subscript', 'fraction', 'root'] as const) if (sa[k].join('\n') !== sb[k].join('\n')) found.add(k);
  const units = (x: string) => unitExpressions(x).map((u) => u.canonical).join('\n');
  if (units(a) !== units(b)) found.add('unit');
  if (scientificNumbers(a).join() !== scientificNumbers(b).join()) found.add('scientific-notation');
  const categories = CATEGORY_PRIORITY.filter((c) => found.has(c));
  if (ta.join(' ') === tb.join(' ') && !found.has('unit')) return { verdict: 'identical', categories: [], evidence: 'same expression once notation is written out' };
  const unknown = [...new Set([...unknownCommands(pa), ...unknownCommands(pb)])];
  if (unknown.length > 0) return { verdict: 'undetermined', categories, evidence: `unsupported notation ${unknown.join(' ')}` };
  if (layout(pa) === null || layout(pb) === null) return { verdict: 'undetermined', categories, evidence: 'not parseable' };
  if (found.has('unit')) return { verdict: 'meaning-changed', categories, evidence: 'units differ as written' };
  const eq = mathEquivalence(pa, pb);
  if (eq === 'equivalent') return { verdict: 'notation-only', categories, evidence: 'equal on every numeric probe' };
  if (eq === 'not-equivalent') return { verdict: 'meaning-changed', categories, evidence: 'numerically different' };
  return { verdict: 'undetermined', categories, evidence: 'equivalence not evaluable' };
}

/** Readings that a solver may treat as the same expression. Everything else needs the writer's confirmation. */
export const sameExpression = (c: MeaningComparison): boolean => c.verdict === 'identical';

// ---------------------------------------------------------------------------------------------------------------

const QUESTIONS: Readonly<Record<AmbiguityKind, string>> = {
  'unit-ms': 'Metres and seconds (m s^-1, a speed) or milliseconds (ms^-1)?',
  'degree-or-exponent': 'A degree sign or a power of zero?',
  'mixed-number': 'A mixed number (1 1/2 = 3/2) or a product (1 × 1/2)?',
  'slash-scope': 'Does the denominator include what follows it, as in 1/(2x), or not, as in (1/2)x?',
  'script-scope': 'Where does the power or index end?',
};

/** Ambiguities inside one reading that no other candidate can settle: the writer is asked. */
export function intrinsicAmbiguities(s: string): IntrinsicAmbiguity[] {
  const p = prepareMath(s);
  const toks = tokensOf(p);
  const out: IntrinsicAmbiguity[] = [];
  const add = (kind: AmbiguityKind, text: string) => { if (!out.some((x) => x.kind === kind && x.text === text)) out.push({ kind, text, question: QUESTIONS[kind] }); };
  for (const u of unitExpressions(s)) for (const f of u.factors) if (f.atom === 'ms' && f.exp < 0) add('unit-ms', `ms^${f.exp}`);
  for (let i = 1; i < toks.length; i++) {
    if (toks[i] === '^' && /^[0oO]$/.test(toks[i + 1] ?? '') && /^\d$/.test(toks[i - 1]!)) {
      let start = i - 1;
      while (start > 0 && /^[\d.]$/.test(toks[start - 1]!)) start--;
      add('degree-or-exponent', toks.slice(start, i + 2).join(''));
    }
    if (/^\d$/.test(toks[i - 1]!) && toks[i] === '\\frac') {
      const e1 = span(toks, i + 1), e2 = span(toks, e1);
      const digits = (x: number, y: number) => toks.slice(x, y).every((t) => /^[\d{}]$/.test(t)) && y - x > 0;
      if (digits(i + 1, e1) && digits(e1, e2)) add('mixed-number', joined(toks, i - 1, e2));
    }
    if (toks[i - 1] === '/' && /^\d$/.test(toks[i]!)) {
      let j = i;
      while (/^\d$/.test(toks[j] ?? '')) j++;
      if (j < toks.length && (/^[A-Za-z(]$/.test(toks[j]!) || toks[j] === '\\sqrt' || toks[j] === '\\pi' || toks[j] === '\\frac')) add('slash-scope', joined(toks, Math.max(0, i - 2), j + 1));
    }
  }
  for (const m of p.matchAll(/(?:\^|_)\s*(?:[+-]|\d\d)/g)) add('script-scope', p.slice(Math.max(0, m.index - 2), m.index + m[0].length + 1));
  return out;
}
