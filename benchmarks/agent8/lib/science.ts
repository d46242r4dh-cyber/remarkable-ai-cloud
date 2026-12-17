// Agent 8 recognition benchmark: scientific quantities (value + unit) and variable identifiers.
// Pure. Compares what was WRITTEN: "m/s^2" and "m s^-2" are the same dimension but different
// transcriptions, and only the former matches a reference written as "m/s^2". Dimensional
// analysis belongs to Agent 3 and is deliberately not done here.
import { tokenizeRaw } from './latex.ts';

export interface Quantity { readonly value: number; readonly exponent: number | null; readonly unit: string; readonly raw: string }

/** LaTeX-ish string to plain text that keeps word boundaries. */
export function toPlain(s: string): string {
  return s.normalize('NFC')
    .replace(/\\(?:mathrm|text|textrm|operatorname|mathit)\{([^{}]*)\}/g, '$1')
    .replace(/\^\{?\\circ\}?/g, '°').replace(/\\degree/g, '°')
    .replace(/\\times/g, '×').replace(/\\cdot/g, '·').replace(/\\mu\b ?/g, 'μ').replace(/\\Omega\b ?/g, 'Ω')
    .replace(/\\(?:,|;|:|!|quad|qquad| )/g, ' ')
    .replace(/\\ce\{([^{}]*)\}/g, '$1')
    .replace(/\^\{([^{}]*)\}/g, '^$1').replace(/_\{([^{}]*)\}/g, '_$1')
    .replace(/[{}]/g, '').replace(/−/g, '-').replace(/\s+/g, ' ').trim();
}

const NUM = String.raw`-?\d+(?:\.\d+)?`;
const SCI = String.raw`(?:\s*(?:×|\*|x)\s*10\^\(?(-?\d+)\)?|[eE](-?\d+))?`;
const ATOM = String.raw`(?:°C|°|[μa-zA-ZΩ]+(?:\^-?\d+)?)`;
const UNIT = String.raw`${ATOM}(?:\s*[/·.*]\s*${ATOM}|\s+(?=[μa-zA-ZΩ]+\^-?\d)${ATOM})*`;
const QUANTITY = new RegExp(String.raw`(?<![\w.^_])(${NUM})${SCI}\s*(${UNIT})?`, 'g');

const BASE_UNITS = new Set(['m', 'g', 's', 'A', 'K', 'mol', 'cd', 'N', 'J', 'W', 'Pa', 'Hz', 'C', 'V', 'Ω', 'F', 'T', 'Wb', 'H',
  'L', 'l', 'eV', 'min', 'h', 'd', 'yr', '°C', '°', 'rad', 'sr', 'Bq', 'Gy', 'Sv', 'bar', 'atm', 'mmHg', 'cal', 'M', 'bp', 'Da', 'u', 'ly', 'au']);
const PREFIXES = ['k', 'M', 'G', 'T', 'm', 'μ', 'u', 'n', 'p', 'c', 'd', 'h'];

/** True when every factor of the unit is a known SI/common unit, optionally prefixed. */
export function isKnownUnit(u: string): boolean {
  return u.split(/[/·]/).every((atom) => {
    const base = atom.replace(/\^-?\d+$/, '');
    return BASE_UNITS.has(base) || PREFIXES.some((p) => base.startsWith(p) && BASE_UNITS.has(base.slice(p.length)));
  });
}

/** Units are compared after removing spaces and unifying the product sign. */
export function canonicalUnit(u: string): string {
  return u.replace(/\s*[·*]\s*/g, '·').replace(/\s+/g, '·').replace(/(?<=[a-zA-Zμ])\.(?=[a-zA-Zμ])/g, '·');
}

export function extractQuantities(s: string): Quantity[] {
  const plain = toPlain(s);
  const out: Quantity[] = [];
  for (const m of plain.matchAll(QUANTITY)) {
    const candidate = m[4] === undefined ? '' : canonicalUnit(m[4].trim());
    const unit = isKnownUnit(candidate) ? candidate : '';
    const exp = m[2] ?? m[3];
    out.push({ value: Number(m[1]), exponent: exp === undefined ? null : Number(exp), unit, raw: m[0].trim() });
  }
  return out;
}

export interface QuantityScore {
  readonly reference: number;
  readonly valueCorrect: number;
  readonly unitCorrect: number;
  readonly magnitudeCorrect: number;   // power-of-ten exponent (scientific notation) read correctly
  readonly bothCorrect: number;
}

/** Index-aligned comparison of the quantities that carry a unit in the reference. */
export function scoreQuantities(reference: string, hypothesis: string | null): QuantityScore {
  const ref = extractQuantities(reference).filter((q) => q.unit !== '' || q.exponent !== null);
  const hyp = hypothesis === null ? [] : extractQuantities(hypothesis).filter((q) => q.unit !== '' || q.exponent !== null);
  let valueCorrect = 0, unitCorrect = 0, magnitudeCorrect = 0, bothCorrect = 0;
  ref.forEach((r, i) => {
    const h = hyp[i];
    if (h === undefined) return;
    const v = r.value === h.value, u = r.unit === h.unit, e = r.exponent === h.exponent;
    if (v) valueCorrect++;
    if (u) unitCorrect++;
    if (e) magnitudeCorrect++;
    if (v && u && e) bothCorrect++;
  });
  return { reference: ref.length, valueCorrect, unitCorrect, magnitudeCorrect, bothCorrect };
}

// ---------------------------------------------------------------------------------------------
// Variables

const GREEK_CMD = /^\\(alpha|beta|gamma|delta|epsilon|theta|lambda|mu|rho|sigma|tau|phi|omega|nu|eta|kappa|Delta|Sigma|Omega|Phi|Lambda|Theta|Pi)$/;
const FONT = new Set(['\\text', '\\mathrm', '\\textrm', '\\operatorname', '\\ce']);

/**
 * Variable identifiers in a math string: single Latin letters and Greek letters, with their
 * subscript (v_0, v_{max}). Case-sensitive. Text inside \text{}/\mathrm{} (units, words) is skipped.
 * Digits, operators and function names are not variables.
 */
export function extractVariables(s: string): string[] {
  const t = tokenizeRaw(s);
  const out: string[] = [];
  for (let i = 0; i < t.length; i++) {
    const tok = t[i]!;
    if (FONT.has(tok) && t[i + 1] === '{') {
      let d = 0;
      for (i = i + 1; i < t.length; i++) { if (t[i] === '{') d++; else if (t[i] === '}' && --d === 0) break; }
      continue;
    }
    if (!(/^[A-Za-z]$/.test(tok) || GREEK_CMD.test(tok))) continue;
    let name = tok.replace(/^\\/, '');
    if (t[i + 1] === '_') {
      if (t[i + 2] === '{') {
        let j = i + 3, sub = '';
        while (j < t.length && t[j] !== '}') sub += t[j++]!.replace(/^\\/, '');
        name += `_${sub}`; i = j;
      } else if (t[i + 2] !== undefined) { name += `_${t[i + 2]!.replace(/^\\/, '')}`; i += 2; }
    }
    out.push(name);
  }
  return out;
}

export interface MultisetScore { readonly reference: number; readonly hypothesis: number; readonly matched: number }

export function multisetMatch(ref: readonly string[], hyp: readonly string[]): MultisetScore {
  const pool = new Map<string, number>();
  for (const h of hyp) pool.set(h, (pool.get(h) ?? 0) + 1);
  let matched = 0;
  for (const r of ref) { const n = pool.get(r) ?? 0; if (n > 0) { matched++; pool.set(r, n - 1); } }
  return { reference: ref.length, hypothesis: hyp.length, matched };
}
