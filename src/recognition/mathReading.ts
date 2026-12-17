// Academic reading aids (Agent 2, P1e section C). Pure, deterministic text and layout functions
// applied AFTER a recognizer has produced readings. They never invent content: they put
// equivalent notations in one form, list plausible alternative readings of confusable symbols
// (kept, never silently chosen), order multi-column pages and flag incomplete questions.
// All behaviour is exercised on synthetic data only; real handwriting accuracy is unmeasured.

import type { RecognizedBlock } from '../contracts/index.ts';

// ---------------------------------------------------------------------------------------------
// Multi-column reading order.

/**
 * Reading order for pages written in two or more columns. A column gutter is a vertical band
 * that no block crosses and that splits the blocks into groups each covering at least a quarter
 * of the written height. Each column is read top to bottom; blocks that span the gutter (a title
 * or a full-width line) are read at their vertical position between column sections. With no
 * clear gutter the usual line-band order is returned (never a guess).
 */
export function columnReadingOrder(blocks: readonly RecognizedBlock[], minGutter = 24): RecognizedBlock[] {
  const band = (list: readonly RecognizedBlock[]) => [...list].sort((a, b) => {
    const h = Math.min(a.bbox.height, b.bbox.height) / 2;
    const ay = a.bbox.y + a.bbox.height / 2, by = b.bbox.y + b.bbox.height / 2;
    return Math.abs(ay - by) > h ? ay - by : a.bbox.x - b.bbox.x;
  });
  if (blocks.length < 4) return band(blocks);
  const xs = [...blocks].sort((a, b) => a.bbox.x - b.bbox.x);
  const top = Math.min(...blocks.map((b) => b.bbox.y)), bottom = Math.max(...blocks.map((b) => b.bbox.y + b.bbox.height));
  const height = Math.max(1, bottom - top);
  // Candidate gutters: gaps in the x-projection of all blocks that are not full-width.
  const narrow = xs.filter((b) => b.bbox.width < 0.6 * (Math.max(...xs.map((x) => x.bbox.x + x.bbox.width)) - xs[0]!.bbox.x));
  if (narrow.length < 4) return band(blocks);
  const cuts: number[] = [];
  let reach = narrow[0]!.bbox.x + narrow[0]!.bbox.width;
  for (const b of narrow.slice(1)) {
    if (b.bbox.x - reach >= minGutter) cuts.push((reach + b.bbox.x) / 2);
    reach = Math.max(reach, b.bbox.x + b.bbox.width);
  }
  if (cuts.length === 0) return band(blocks);
  const columnOf = (b: RecognizedBlock) => {
    const l = b.bbox.x, r = b.bbox.x + b.bbox.width;
    if (cuts.some((c) => l < c && r > c)) return -1; // spans a gutter
    return cuts.filter((c) => c <= l).length;
  };
  const cols = new Map<number, RecognizedBlock[]>();
  for (const b of blocks) cols.set(columnOf(b), [...(cols.get(columnOf(b)) ?? []), b]);
  const columns = [...cols.keys()].filter((k) => k >= 0).sort((a, b) => a - b);
  // Each column must carry real content, or this is not a column layout.
  if (columns.length < 2 || columns.some((k) => {
    const list = cols.get(k)!;
    const span = Math.max(...list.map((b) => b.bbox.y + b.bbox.height)) - Math.min(...list.map((b) => b.bbox.y));
    return list.length < 2 || span < height / 4;
  })) return band(blocks);
  // Spanning blocks split the page into sections; columns are read within each section.
  const spanning = band(cols.get(-1) ?? []);
  const out: RecognizedBlock[] = [];
  let from = -Infinity;
  for (const s of [...spanning, null]) {
    const to = s === null ? Infinity : s.bbox.y;
    for (const k of columns) out.push(...band(cols.get(k)!.filter((b) => b.bbox.y >= from && b.bbox.y < to)));
    if (s !== null) { out.push(s); from = s.bbox.y; }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Canonical notation.

const SUPER: Readonly<Record<string, string>> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-', 'ⁿ': 'n' };
const SUB: Readonly<Record<string, string>> = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '₊': '+', '₋': '-' };
export const GREEK: Readonly<Record<string, string>> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};

/**
 * One written form for equivalent notations, used to compare and to show readings consistently:
 * Unicode super/subscripts → ^ and _, LaTeX Greek commands → Greek letters, and scientific
 * notation (3.0 x 10^8, 3.0×10⁸, 3.0E8, 3.0 · 10^{8}) → "3.0 × 10^8". Content is not changed
 * otherwise; this never decides between two different readings.
 */
export function canonicalMath(text: string): string {
  let t = String(text);
  t = t.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ]+/g, (m) => `^${m.length > 1 ? `{${[...m].map((c) => SUPER[c]).join('')}}` : SUPER[m]}`);
  t = t.replace(/[₀₁₂₃₄₅₆₇₈₉₊₋]+/g, (m) => `_${m.length > 1 ? `{${[...m].map((c) => SUB[c]).join('')}}` : SUB[m]}`);
  t = t.replace(/\\([A-Za-z]+)(?![A-Za-z])/g, (m, name: string) => GREEK[name] ?? m);
  // Scientific notation: mantissa, a multiplication sign (x, ×, ·, *, \times, \cdot), 10^exponent.
  t = t.replace(/(\d+(?:\.\d+)?)\s*(?:[x×·*]|\\times|\\cdot)\s*10\s*\^\s*\{?\s*([+-−]?\d+)\s*\}?/g, (_m, a: string, e: string) => `${a} × 10^${e.replace('−', '-').replace(/^\+/, '')}`);
  t = t.replace(/(?<![\w.])(\d+(?:\.\d+)?)[eE]([+-]?\d+)(?![\w.])/g, (_m, a: string, e: string) => `${a} × 10^${e.replace(/^\+/, '')}`);
  return t;
}

// ---------------------------------------------------------------------------------------------
// Confusable symbols: alternatives are listed, never silently chosen.

export interface ReadingAlternative {
  readonly reading: string;
  readonly reason: string;
}

/** Pairs a handwriting recognizer commonly confuses, with the context that would favour each. */
const CONFUSABLE: readonly { readonly a: string; readonly b: string; readonly why: string }[] = [
  { a: 'x', b: '×', why: 'letter x or multiplication sign' },
  { a: 'l', b: '1', why: 'letter l or digit 1' },
  { a: '|', b: '1', why: 'vertical bar or digit 1' },
  { a: 'O', b: '0', why: 'letter O or digit 0' },
  { a: 'S', b: '5', why: 'letter S or digit 5' },
  { a: 'Z', b: '2', why: 'letter Z or digit 2' },
  { a: 'z', b: '2', why: 'letter z or digit 2' },
  { a: 'B', b: '8', why: 'letter B or digit 8' },
  { a: 'g', b: '9', why: 'letter g or digit 9' },
  { a: 'u', b: 'μ', why: 'letter u or Greek mu' },
  { a: 't', b: '+', why: 'letter t or plus sign' },
  { a: 'v', b: 'ν', why: 'letter v or Greek nu' },
  { a: 'a', b: 'α', why: 'letter a or Greek alpha' },
  { a: 'w', b: 'ω', why: 'letter w or Greek omega' },
];

/**
 * Alternative readings of a maths reading, at most `max`, each changing ONE confusable symbol.
 * Context decides only the ORDER: symbols that are known variables of the page (`knownSymbols`)
 * keep their letter reading first; a letter between two digits ("3x4") offers the operator.
 * The original reading is always kept by the caller; nothing here replaces it.
 */
export function confusableAlternatives(reading: string, knownSymbols: ReadonlySet<string> = new Set(), max = 3): ReadingAlternative[] {
  const out: ReadingAlternative[] = [];
  const seen = new Set<string>([reading]);
  const chars = [...reading];
  const scored: { alt: ReadingAlternative; score: number }[] = [];
  chars.forEach((ch, i) => {
    for (const p of CONFUSABLE) {
      const other = ch === p.a ? p.b : ch === p.b ? p.a : null;
      if (other === null) continue;
      const prev = chars[i - 1] ?? '', next = chars[i + 1] ?? '';
      const betweenDigits = /\d/.test(prev.trim() === '' ? (chars[i - 2] ?? '') : prev) && /\d/.test(next.trim() === '' ? (chars[i + 2] ?? '') : next);
      const inWord = /[A-Za-z]/.test(prev) || /[A-Za-z]/.test(next);
      if (inWord && !/\p{L}/u.test(other) && !betweenDigits) continue; // "sin", "log": letters in a word stay letters
      const alt = [...chars.slice(0, i), other, ...chars.slice(i + 1)].join('');
      if (seen.has(alt)) continue;
      seen.add(alt);
      let score = 1;
      if (betweenDigits && /[×+12590]/.test(other)) score += 2; // "3x4" → "3×4", "2l" → "21"
      if (knownSymbols.has(ch)) score -= 2; // a known variable keeps its letter reading
      if (knownSymbols.has(other)) score += 1;
      scored.push({ alt: { reading: alt, reason: `${p.why} at position ${i + 1}` }, score });
    }
  });
  scored.sort((x, y) => y.score - x.score);
  for (const s of scored) { if (out.length >= max) break; out.push(s.alt); }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Chemical formulas.

const ELEMENTS = new Set(('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U').split(' '));

export interface ChemicalFormula {
  readonly text: string;
  /** Element symbols with their total count ("C6H12O6" → C:6, H:12, O:6). */
  readonly elements: Readonly<Record<string, number>>;
  /** Ionic charge written after the formula ("SO4^2-" → -2), or 0. */
  readonly charge: number;
}

/**
 * Parses a chemical formula written with plain or subscript digits, brackets and an optional
 * charge (H2O, CO₂, Ca(OH)2, C6H12O6, SO4^2-, NH4+). Returns null for anything that is not made
 * only of real element symbols (so "Find" or "x2" are never read as chemistry).
 */
export function parseChemicalFormula(text: string): ChemicalFormula | null {
  const t = canonicalMath(String(text).trim()).replace(/_\{?(\d+)\}?/g, '$1');
  const m = /^((?:[A-Z][a-z]?\d*|\((?:[A-Z][a-z]?\d*)+\)\d*)+)(?:\^?\{?(\d*)([+-])\}?)?$/.exec(t);
  if (m === null) return null;
  const counts: Record<string, number> = {};
  const add = (body: string, mult: number): boolean => {
    for (const g of body.matchAll(/\(((?:[A-Z][a-z]?\d*)+)\)(\d*)|([A-Z][a-z]?)(\d*)/g)) {
      if (g[1] !== undefined) { if (!add(g[1], mult * (g[2] === '' ? 1 : Number(g[2])))) return false; continue; }
      if (!ELEMENTS.has(g[3]!)) return false;
      counts[g[3]!] = (counts[g[3]!] ?? 0) + mult * (g[4] === '' ? 1 : Number(g[4]));
    }
    return true;
  };
  if (!add(m[1]!, 1)) return null;
  // A single element with no count ("C", "I") is a letter, not a formula.
  if (Object.keys(counts).length === 1 && Object.values(counts)[0] === 1 && m[3] === undefined) return null;
  const charge = m[3] === undefined ? 0 : (m[3] === '-' ? -1 : 1) * (m[2] === '' || m[2] === undefined ? 1 : Number(m[2]));
  return { text: String(text).trim(), elements: counts, charge };
}

/** Chemical formulas found in a line of text. */
export function chemicalFormulasIn(text: string): ChemicalFormula[] {
  const out: ChemicalFormula[] = [];
  for (const m of String(text).matchAll(/(?<![A-Za-z0-9])(?:[A-Z][a-z]?[\d₀-₉]*|\((?:[A-Z][a-z]?[\d₀-₉]*)+\)[\d₀-₉]*)+(?:\^?\{?\d*[+-]\}?)?(?![A-Za-z0-9])/g)) {
    const f = parseChemicalFormula(m[0]);
    if (f !== null) out.push(f);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Multi-line equations and derivations.

/**
 * Joins a derivation written over several lines, where continuation lines start with "=", "⇒",
 * "=>" or "∴", into chains. Each chain keeps its lines in order; nothing is rewritten.
 */
export function derivationChains(lines: readonly string[]): string[][] {
  const chains: string[][] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (line.length === 0) continue;
    const continues = /^(=|⇒|=>|∴|\\Rightarrow|\\implies|&=)/.test(line);
    if (continues && chains.length > 0) chains[chains.length - 1]!.push(line);
    else chains.push([line]);
  }
  return chains;
}

// ---------------------------------------------------------------------------------------------
// Incomplete questions.

export type IncompleteReason = 'trailing-operator' | 'unbalanced-brackets' | 'missing-target' | 'cut-off' | 'unreadable-part';

/**
 * Why a question reads as incomplete, or [] if it reads as complete. A trailing "=" asks for a
 * value and is complete. Used to ask the student instead of answering a guessed question.
 */
export function incompleteQuestion(text: string): IncompleteReason[] {
  const t = String(text).trim();
  const out: IncompleteReason[] = [];
  if (t.length === 0) return ['cut-off'];
  if (/(\+|−|-|×|\*|\/|\^|\\frac\{[^}]*\}\{\s*\}|\(\s*)$/.test(t)) out.push('trailing-operator');
  let depth = 0;
  for (const c of t.replace(/\\[{}]/g, '')) { if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; if (depth < 0) break; }
  if (depth !== 0) out.push('unbalanced-brackets');
  if (/\b(find|calculate|determine|work out|what is)\s*(the)?\s*[.?]?$/i.test(t)) out.push('missing-target');
  if (/(\.{3}|…|\b(and|of|the|is|to|with|a|an))\s*$/i.test(t) && !/\?$/.test(t)) out.push('cut-off');
  if (t.includes('[unreadable]')) out.push('unreadable-part');
  return out;
}
