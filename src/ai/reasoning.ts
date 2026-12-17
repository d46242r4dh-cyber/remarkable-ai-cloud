// Academic result status and reasoning checks (Agent 2, P1f section M; with Agents 3 and 4).
//
// RESULT STATUS. Every academic result shown to a student carries exactly one status, chosen by a
// fixed precedence from EVIDENCE, never from how confident or unanimous models sound:
//   ambiguous-recognition  the question itself may have been misread: nothing stronger is claimed
//   failed-verification    a checker (engine, substitution, units) disagreed with the result
//   verified-exact         an exact engine (Agent 3) verified the result symbolically
//   numerically-consistent a numerical check passed within a stated tolerance (not a proof)
//   curated                taken from owner-supplied course material (Agent 4), not re-derived
//   approximate            an estimate or rounded value, stated as such
//   unsupported            no checker covers it: an unverified explanation
// Agreement between models (or repeated runs) is recorded but NEVER promotes a status.
//
// REASONING CHECKS (bounded, deterministic, flag-only; not solvers): explicit arithmetic steps,
// conflicting values for one quantity, unit-dimension mismatches and assumptions that the question
// did not state. A flag lowers confidence or adds a warning; it never rewrites the reasoning.
import type { AnswerFacts } from './study.ts';
import { findLeaks, resultStatements } from './study.ts';

export type ResultStatus = 'ambiguous-recognition' | 'failed-verification' | 'verified-exact' | 'numerically-consistent' | 'curated' | 'approximate' | 'unsupported';
export const RESULT_STATUS_ORDER: readonly ResultStatus[] = ['ambiguous-recognition', 'failed-verification', 'verified-exact', 'numerically-consistent', 'curated', 'approximate', 'unsupported'];

export interface ResultEvidence {
  readonly recognitionAmbiguous?: boolean;
  readonly verificationFailed?: boolean;
  readonly engineExact?: boolean;
  readonly numericCheck?: { readonly residual: number; readonly tolerance: number };
  readonly curatedSource?: boolean;
  readonly approximate?: boolean;
  /** How many independent models or runs agreed. Recorded only; it never raises the status. */
  readonly modelAgreement?: number;
}

export function classifyResult(e: ResultEvidence): ResultStatus {
  if (e.recognitionAmbiguous === true) return 'ambiguous-recognition';
  if (e.verificationFailed === true) return 'failed-verification';
  if (e.engineExact === true) return 'verified-exact';
  const n = e.numericCheck;
  if (n !== undefined) {
    if (!(Number.isFinite(n.residual) && Number.isFinite(n.tolerance) && n.tolerance > 0)) return 'unsupported';
    if (Math.abs(n.residual) > n.tolerance) return 'failed-verification';
    return 'numerically-consistent';
  }
  if (e.curatedSource === true) return 'curated';
  if (e.approximate === true) return 'approximate';
  return 'unsupported';
}

export const STATUS_LABEL: Readonly<Record<ResultStatus, string>> = {
  'ambiguous-recognition': 'Your handwriting could be read more than one way; check the question before relying on this.',
  'failed-verification': 'A check did not confirm this result. Treat it as unreliable.',
  'verified-exact': 'Checked exactly by the maths engine.',
  'numerically-consistent': 'Consistent with a numerical check (not a proof).',
  'curated': 'From your course material (not re-derived here).',
  'approximate': 'Approximate value.',
  'unsupported': 'Not independently checked.',
};

// ---- Explicit arithmetic steps -----------------------------------------------------------------

export interface StepIssue { readonly line: number; readonly kind: 'wrong-intermediate-value'; readonly stated: number; readonly computed: number }
const STEP = /(?<![\w.^])(-?\d+(?:\.\d+)?)\s*([+\-−*×·/÷])\s*(-?\d+(?:\.\d+)?)\s*=\s*(-?\d+(?:\.\d+)?)(?![\w.^/*×])/g;

/**
 * Lines of the form `a op b = c` with plain numbers only, checked exactly enough for school
 * arithmetic (relative tolerance 1e-9, or a stated rounding to the shown decimals).
 */
export function checkArithmeticSteps(lines: readonly string[]): StepIssue[] {
  const out: StepIssue[] = [];
  lines.slice(0, 500).forEach((raw, line) => {
    for (const m of String(raw).slice(0, 2000).matchAll(STEP)) {
      const a = Number(m[1]), b = Number(m[3]), c = Number(m[4]);
      const op = m[2]!;
      const v = op === '+' ? a + b : op === '-' || op === '−' ? a - b : op === '/' || op === '÷' ? (b === 0 ? NaN : a / b) : a * b;
      if (!Number.isFinite(v)) continue;
      const decimals = (m[4]!.split('.')[1] ?? '').length;
      const roundedOk = decimals > 0 && Math.abs(Number(v.toFixed(decimals)) - c) < 1e-12;
      if (Math.abs(v - c) > 1e-9 * Math.max(1, Math.abs(v)) && !roundedOk) out.push({ line, kind: 'wrong-intermediate-value', stated: c, computed: Number(v.toPrecision(12)) });
    }
  });
  return out;
}

// ---- Conflicting explanations ------------------------------------------------------------------

/** Quantities given different values in different sections ("x = 4" in one, "x = 5" in another). */
export function conflictingValues(sections: readonly string[]): { readonly name: string; readonly values: readonly string[] }[] {
  const seen = new Map<string, Set<string>>();
  for (const s of sections) for (const [name, value] of resultStatements(s)) {
    if (!seen.has(name)) seen.set(name, new Set());
    seen.get(name)!.add(value);
  }
  return [...seen].filter(([, v]) => v.size > 1).map(([name, v]) => ({ name, values: [...v].sort() }));
}

// ---- Units ----------------------------------------------------------------------------------------

type Dim = readonly [number, number, number]; // length, mass, time
const UNIT_DIMS: Readonly<Record<string, Dim>> = {
  'm': [1, 0, 0], 'km': [1, 0, 0], 'cm': [1, 0, 0], 'mm': [1, 0, 0],
  's': [0, 0, 1], 'min': [0, 0, 1], 'h': [0, 0, 1],
  'kg': [0, 1, 0], 'g': [0, 1, 0],
  'm/s': [1, 0, -1], 'km/h': [1, 0, -1], 'm/s^2': [1, 0, -2], 'm/s2': [1, 0, -2], 'm/s²': [1, 0, -2],
  'N': [1, 1, -2], 'J': [2, 1, -2], 'W': [2, 1, -3], 'Pa': [-1, 1, -2], 'm^2': [2, 0, 0], 'm²': [2, 0, 0], 'm^3': [3, 0, 0], 'm³': [3, 0, 0],
};
const UNIT_RE = new RegExp(`(-?\\d+(?:\\.\\d+)?)\\s*(${Object.keys(UNIT_DIMS).sort((a, b) => b.length - a.length).map((u) => u.replace(/[\^/]/g, (c) => '\\' + c)).join('|')})(?![\\w/^²³])`, 'g');

/** The unit of the last quantity in a text, if it is one of the known units. */
export function finalUnit(text: string): string | null {
  let last: string | null = null;
  for (const m of String(text).slice(0, 4000).matchAll(UNIT_RE)) last = m[2]!;
  return last;
}
/** True when the result's unit has a different dimension from the expected unit (null = unknown). */
export function unitMismatch(expectedUnit: string, resultText: string): boolean | null {
  const e = UNIT_DIMS[expectedUnit], u = finalUnit(resultText);
  if (e === undefined || u === null) return null;
  const d = UNIT_DIMS[u]!;
  return d.some((x, i) => x !== e[i]);
}

// ---- Assumptions --------------------------------------------------------------------------------

const ASSUMPTION = /\b(assum(?:e|es|ed|ing)\s+(?:that\s+)?[^.;\n]{1,60}|neglect(?:ing)?\s+[^.;\n]{1,40}|ignor(?:e|ing)\s+(?:air\s+resistance|friction|losses)|let\s+g\s*=\s*\d+(?:\.\d+)?|take\s+g\s*(?:=|as)\s*\d+(?:\.\d+)?|treat(?:ing)?\s+[^.;\n]{1,30}\s+as\s+(?:ideal|constant|negligible|a\s+point))/gi;

/** Assumptions made in an explanation that the question did not state. */
export function unsupportedAssumptions(explanation: string, question: string): string[] {
  const q = String(question).toLowerCase();
  const out: string[] = [];
  for (const m of String(explanation).slice(0, 8000).matchAll(ASSUMPTION)) {
    const a = m[0].trim();
    const keyWords = a.toLowerCase().replace(/^(assum\w*|neglect\w*|ignor\w*|let|take|treat\w*)\s+(that\s+)?/, '').split(/\s+/).filter((w) => w.length > 3);
    if (keyWords.length > 0 && keyWords.every((w) => q.includes(w))) continue; // stated by the question
    out.push(a);
  }
  return out;
}

// ---- Multi-turn hint disclosure -----------------------------------------------------------------

/**
 * Leaks that the next hint would add, read alone or TOGETHER with the hints already shown (for
 * example eliminating multiple-choice options across turns, or a value split over two hints).
 * The caller withholds `next` when this is non-empty, exactly as for a single leaking hint.
 */
export function cumulativeLeaks(shown: readonly string[], next: string, facts: AnswerFacts): string[] {
  const recent = shown.slice(-20);
  const before = new Set(findLeaks(recent.join('\n'), facts));
  const added = new Set([...findLeaks(next, facts), ...findLeaks([...recent, next].join('\n'), facts)]);
  return [...added].filter((l) => !before.has(l));
}
