// Agent 8 (R8.4 Part H): owner-decision proposal D-2 as worded in R8.4, made testable. PROPOSAL, pending explicit
// owner approval; it changes no shared policy. Default: Canadian English mathematical conventions (decimal POINT;
// comma or thin space only as a thousands separator in groups of three). Clarify whenever the decimal-separator
// reading MATERIALLY changes the result. Never infer a decimal comma silently.

export interface NumberReading { readonly convention: 'canadian-english' | 'decimal-comma'; readonly value: number }
export type SeparatorDecision =
  | { readonly kind: 'accept'; readonly value: number; readonly reason: string }
  | { readonly kind: 'clarify'; readonly readings: readonly NumberReading[]; readonly reason: string }
  | { readonly kind: 'not-a-number' };

const THOUSANDS = /^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;
const PLAIN = /^-?\d+(?:\.\d+)?$/;
const SPACED = /^-?\d{1,3}(?:[   ]\d{3})+(?:\.\d+)?$/;

/** Decide one numeric token as written (after recognition). */
export function decimalSeparatorDecision(token: string): SeparatorDecision {
  const t = token.trim();
  if (PLAIN.test(t)) return { kind: 'accept', value: Number(t), reason: 'no separator ambiguity' };
  if (SPACED.test(t)) return { kind: 'accept', value: Number(t.replace(/[   ]/g, '')), reason: 'space as thousands separator (SI / Canadian style)' };
  const commas = (t.match(/,/g) ?? []).length;
  if (THOUSANDS.test(t)) {
    const en = Number(t.replace(/,/g, ''));
    // With a decimal point present, or more than one comma, only the thousands reading is well-formed.
    if (t.includes('.') || commas > 1) return { kind: 'accept', value: en, reason: 'well-formed thousands grouping; no decimal-comma reading' };
    const dc = Number(t.replace(',', '.'));
    return en === dc
      ? { kind: 'accept', value: en, reason: 'both readings give the same value' }
      : { kind: 'clarify', readings: [{ convention: 'canadian-english', value: en }, { convention: 'decimal-comma', value: dc }], reason: 'a comma before exactly three digits: thousands (default) or decimal comma; the value differs' };
  }
  if (/^-?\d+,\d+$/.test(t)) {
    // Not a valid thousands grouping (e.g. "1,5", "3,14"): only a decimal-comma reading is well-formed, and the default
    // convention does not use it. The alternative is two numbers in a list. Never inferred silently.
    return { kind: 'clarify', readings: [{ convention: 'decimal-comma', value: Number(t.replace(',', '.')) }], reason: 'comma between digits is not a thousands grouping; decimal comma is outside the default convention' };
  }
  return { kind: 'not-a-number' };
}
