// Agent 3: measured quantities (value + unit) found in recognized text, with
// significant-figure tracking. Numbers are read with a fixed pattern, never evaluated.
import { LIMITS, LimitError, UnsupportedError } from '../math/shared/limits.ts';
import { parseUnit } from './units.ts';
import type { Unit } from './units.ts';

export interface Quantity {
  readonly value: number;
  readonly unit: string;
  readonly u: Unit;
  /** Value in SI base units. */
  readonly si: number;
  readonly sigFigs: number;
  /** Batch 4 (F): 'explicit' when a decimal point or scientific notation fixes the precision;
   *  'unspecified' for a whole number, whose precision the writer did not state. */
  readonly precision: 'explicit' | 'unspecified';
  readonly raw: string;
  /** Character offset in the source text. */
  readonly index: number;
}

const NUM = String.raw`(-?(?:\d+(?:\.\d*)?|\.\d+))(?:\s*(?:[x×*·]\s*10\s*\^\s*\{?\s*(-?\d+)\s*\}?|[eE](-?\d+)))?`;
const UNIT = String.raw`((?:°?[A-Za-zΩµμ]+(?:\^-?\d|[²³])?)(?:\s*[/*·]\s*\(?\s*°?[A-Za-zΩµμ]+(?:\^-?\d|[²³])?(?:\s*[*·]\s*°?[A-Za-zΩµμ]+(?:\^-?\d|[²³])?)?(?:\s*\))?){0,3})`;
const QTY = new RegExp(`${NUM}\\s*${UNIT}`, 'g');

/** Significant figures of a written number (trailing zeros of an integer count as significant). */
export function countSigFigs(digits: string): number {
  const d = digits.replace(/^-/, '');
  const [i = '', f] = d.split('.');
  if (f === undefined) { const s = i.replace(/^0+/, ''); return Math.max(1, s.length); }
  const all = (i + f).replace(/^0+/, '');
  return Math.max(1, all.length);
}

/**
 * Batch 4 (F): what the written digits say about precision. A decimal point (or a scientific
 * notation mantissa) makes the count explicit. A whole number has unspecified precision: its
 * trailing zeros may or may not be significant, so only the range [min, max] is known, and a
 * single digit is NOT assumed to have two significant figures.
 */
export function sigFigInfo(digits: string): { min: number; max: number; precision: 'explicit' | 'unspecified' } {
  const d = digits.replace(/^-/, '');
  if (d.includes('.')) { const n = countSigFigs(d); return { min: n, max: n, precision: 'explicit' }; }
  const s = d.replace(/^0+/, '');
  const max = Math.max(1, s.length);
  const min = Math.max(1, s.replace(/0+$/, '').length);
  return { min, max, precision: 'unspecified' };
}

/**
 * Precision used for calculation. A whole number written without a decimal point ("2 minutes",
 * "3 kg") has ambiguous precision (R9-A04); it limits an answer to no fewer than 2 significant
 * figures, so a single digit does not round 1500 W × 2 min to 2 × 10^5 J.
 */
export function precisionOf(digits: string): number {
  // Batch 4 (F): for a whole number the certain digits (trailing zeros excluded) are used, floored at a
  // WORKING precision of 2 for rounding. This is a presentation rule, not a claim about the data; the
  // engine labels any answer whose rounding was limited by such a value.
  const info = sigFigInfo(digits);
  return info.precision === 'explicit' ? info.min : Math.max(2, info.min);
}

export function roundSig(x: number, sig: number): string {
  if (x === 0) return '0';
  const s = Math.min(Math.max(sig, 1), 15);
  const e = Math.floor(Math.log10(Math.abs(x)));
  // Scientific notation when trailing zeros would otherwise look significant (e.g. 100 to 2 s.f.).
  if (e >= s || e < -4) {
    const m = Number((x / 10 ** e).toPrecision(s));
    return m === 10 || m === -10 ? `${(m / 10).toPrecision(s)} × 10^${e + 1}` : `${m.toPrecision(s)} × 10^${e}`;
  }
  const r = Number(x.toPrecision(s));
  const decimals = Math.max(0, s - 1 - e);
  return decimals > 0 ? r.toFixed(decimals) : String(r);
}

function build(mant: string, exp: string | undefined, unitText: string, raw: string, index: number): Quantity {
  const value = Number(mant) * (exp === undefined ? 1 : 10 ** Number(exp));
  if (!Number.isFinite(value) || Math.abs(value) > 1e40 || (exp !== undefined && Math.abs(Number(exp)) > 40)) {
    throw new LimitError('maxMagnitude', 'A value is outside the supported numerical range.');
  }
  const u = parseUnit(unitText);
  return Object.freeze({ value, unit: unitText, u, si: value * u.factor, sigFigs: exp !== undefined ? countSigFigs(mant) : precisionOf(mant), precision: exp !== undefined || mant.includes('.') ? 'explicit' : 'unspecified', raw: raw.trim(), index });
}

/** Parse one quantity such as "3.0 × 10^3 N". */
export function parseQuantity(text: string): Quantity {
  const re = new RegExp(`^\\s*${NUM}\\s*${UNIT}\\s*$`);
  const m = re.exec(text.replace(/\u2212/g, '-'));
  if (m === null) throw new UnsupportedError('unsupported', 'Not a value with a unit.');
  return build(m[1]!, m[2] ?? m[3], m[4]!, m[0], 0);
}

/** Every value-with-unit in a text (unrecognized units are skipped). */
export function findQuantities(text: string): Quantity[] {
  const out: Quantity[] = [];
  const src = text.replace(/\u2212/g, '-');
  for (const m of src.matchAll(QTY)) {
    if (out.length >= 32) break;
    // Try the full unit first, then drop trailing factors ("m/s per" -> "m/s").
    let unitText = m[4]!;
    for (;;) {
      try { out.push(build(m[1]!, m[2] ?? m[3], unitText, m[0], m.index)); break; } catch (e) {
        if (e instanceof LimitError) throw e;
        const shorter = unitText.replace(/\s*[/*·]\s*[^/*·]*$/, '');
        if (shorter === unitText || shorter.length === 0) break;
        unitText = shorter;
      }
    }
  }
  return out;
}
