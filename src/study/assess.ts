// Deterministic answer assessment (Agent 4).
//
// Marks only what can be marked reliably: exact (normalized) matches, numeric answers within
// a tolerance, choices and true/false. Anything ambiguous returns 'review-required' with a
// provisional reading, never a pretended certainty. Units are compared textually only;
// conversions belong to Agent 3's engines.

import { LIMITS } from './limits.ts';
import { normalizeForCompare, tokens } from './text.ts';

export type AssessmentStatus = 'correct' | 'partially-correct' | 'incorrect' | 'review-required';

export interface Assessment {
  readonly status: AssessmentStatus;
  /** 0..1; provisional when status is 'review-required'. */
  readonly score: number;
  readonly certain: boolean;
  readonly reason: string;
  readonly provisional?: 'likely-correct' | 'likely-incorrect' | 'unclear';
}

export interface ParsedNumber { readonly value: number; readonly unit: string }

/** Parses "3.5", "-2", "1/2", "3e8", "6.0 x 10^3", with an optional trailing unit. */
export function parseNumber(text: string): ParsedNumber | null {
  const t = text.trim().replace(/,(?=\d{3}\b)/g, '').replace(/−/g, '-');
  const m = /^(?:[a-z]\s*=\s*)?([-+]?\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?(?:\s*(?:e|[x×*]\s*10\s*\^)\s*([-+]?\d+))?\s*([a-zA-Zµμ°Ω/^0-9·.\- ]{0,20})$/i.exec(t);
  if (m === null) return null;
  let value = Number(m[1]);
  if (m[2] !== undefined) { const d = Number(m[2]); if (d === 0) return null; value /= d; }
  if (m[3] !== undefined) value *= 10 ** Number(m[3]);
  if (!Number.isFinite(value)) return null;
  return { value, unit: (m[4] ?? '').replace(/\s+/g, '').toLowerCase() };
}

/** Numeric comparison with relative tolerance (default 1%) and absolute tolerance for zero. */
export function assessNumeric(response: string, expected: number, options: { readonly relTolerance?: number; readonly absTolerance?: number; readonly unit?: string } = {}): Assessment {
  const rel = Math.min(Math.max(options.relTolerance ?? 0.01, 0), 0.5);
  const abs = Math.min(Math.max(options.absTolerance ?? 1e-9, 0), 1e6);
  if (response.trim().length === 0) return { status: 'incorrect', score: 0, certain: true, reason: 'No answer was given.' };
  const parsed = parseNumber(response.slice(0, 200));
  if (parsed === null) return { status: 'review-required', score: 0, certain: false, reason: 'The answer could not be read as a number.', provisional: 'unclear' };
  const ok = Math.abs(parsed.value - expected) <= Math.max(abs, Math.abs(expected) * rel);
  const wantUnit = (options.unit ?? '').replace(/\s+/g, '').toLowerCase();
  if (wantUnit.length > 0 && parsed.unit !== wantUnit) {
    if (parsed.unit.length === 0) return ok ? { status: 'partially-correct', score: 0.5, certain: true, reason: 'The value is correct but the unit is missing.' } : { status: 'incorrect', score: 0, certain: true, reason: 'The value is outside the accepted tolerance.' };
    return { status: 'review-required', score: ok ? 0.5 : 0, certain: false, reason: 'A different unit was used; a unit conversion check is needed.', provisional: 'unclear' };
  }
  return ok ? { status: 'correct', score: 1, certain: true, reason: 'The value is within the accepted tolerance.' }
    : { status: 'incorrect', score: 0, certain: true, reason: 'The value is outside the accepted tolerance.' };
}

/** Short free-text answers against accepted answers. */
export function assessShortAnswer(response: string, accepted: readonly string[]): Assessment {
  const r = normalizeForCompare(response.slice(0, LIMITS.textChars));
  if (r.length === 0) return { status: 'incorrect', score: 0, certain: true, reason: 'No answer was given.' };
  const acc = accepted.map((a) => normalizeForCompare(a)).filter((a) => a.length > 0);
  if (acc.includes(r)) return { status: 'correct', score: 1, certain: true, reason: 'Matches an accepted answer.' };
  for (const a of acc) {
    const na = parseNumber(a);
    const nr = parseNumber(r);
    if (na !== null && nr !== null && na.unit === nr.unit) return assessNumeric(response, na.value, { unit: na.unit });
  }
  const rt = new Set(tokens(response));
  let best = 0;
  for (const a of acc) {
    const at = tokens(a);
    if (at.length === 0) continue;
    const covered = at.filter((t) => rt.has(t)).length / at.length;
    best = Math.max(best, covered);
  }
  if (best >= 0.999) return { status: 'review-required', score: 1, certain: false, reason: 'Contains every key word of an accepted answer; wording differs, so please confirm.', provisional: 'likely-correct' };
  if (best >= 0.5) return { status: 'review-required', score: 0.5, certain: false, reason: 'Partly matches an accepted answer; please review.', provisional: 'unclear' };
  return { status: 'review-required', score: 0, certain: false, reason: 'Does not match an accepted answer, but may be a correct paraphrase; please review.', provisional: 'likely-incorrect' };
}
