// Agent 3: shared helpers for the dedicated physics modules (projectiles, circuits, vectors,
// inclines): angle reading, student-answer splitting and numeric answer checking. Pure text
// processing with fixed patterns; nothing is evaluated.
import { findQuantities, roundSig, countSigFigs, sigFigInfo } from '../quantities.ts';
import type { Quantity } from '../quantities.ts';
import { sameDim, siUnitFor, formatDim } from '../units.ts';
import type { Dim } from '../units.ts';
import type { ErrorFinding, ErrorKind } from '../../math/shared/result.ts';

export const G_STD = 9.81;
export const toRad = (d: number) => (d * Math.PI) / 180;
export const toDeg = (r: number) => (r * 180) / Math.PI;
/** Significant figures for an answer: the fewest among the given values (at least 1, at most 6). */
export const sigOf = (...ns: number[]) => Math.max(1, Math.min(6, ...ns));
export const show = (x: number, sig: number, unit: string) => `${roundSig(x, sig)}${unit === '' ? '' : unit === '°' ? '°' : ` ${unit}`}`;
/** Cut tiny floating-point noise (1e-16) to zero for display. */
export const clean = (x: number) => (Math.abs(x) < 1e-12 ? 0 : x);

export interface Angle { readonly deg: number; readonly sigFigs: number; readonly index: number; readonly length: number; readonly before: string; readonly after: string }

const ANGLE = /(-?\d+(?:\.\d+)?)\s*(?:°(?!\s*[CF]\b)|degrees?\b(?!\s*(?:celsius|c\b|fahrenheit)))/g;

/** Angles written with ° or "degrees" (not temperatures). */
export function findAngles(text: string): Angle[] {
  const out: Angle[] = [];
  for (const m of text.matchAll(ANGLE)) {
    if (out.length >= 12) break;
    const i = m.index;
    out.push({ deg: Number(m[1]), sigFigs: countSigFigs(m[1]!), index: i, length: m[0].length, before: text.slice(Math.max(0, i - 40), i).toLowerCase(), after: text.slice(i + m[0].length, i + m[0].length + 40).toLowerCase() });
  }
  return out;
}
export function stripAngles(text: string): string { return text.replace(ANGLE, (s) => ' '.repeat(s.length)); }

/** Separate the question from a student's own answer ("My answer: 12 m", "I got 3.2 s"). */
export function splitAnswer(text: string): { question: string; answer: string | null } {
  const m = /(?:\bmy answer(?: is)?\s*[:=]?|\bi got|\banswer\s*[:=]|\bstudent answer\s*[:=]?)\s*/i.exec(text);
  if (m === null) return { question: text, answer: null };
  const answer = text.slice(m.index + m[0].length).split('\n')[0]!.trim();
  return { question: text.slice(0, m.index), answer: answer.length === 0 ? null : answer.slice(0, 200) };
}

/** Common handwritten compound units with a space ("kg m/s", "N m") written as products. */
export function normalizeUnits(text: string): string {
  return text.replace(/\bkg\s+m\s*\/\s*s\b/g, 'kg·m/s').replace(/\bkg\s+m\s*s\^?-1\b/g, 'kg·m/s').replace(/\bN\s+m\b/g, 'N·m').replace(/\bN\s+s\b/g, 'N·s');
}

/** Values the student gave, in order (each with its unit). */
export function answerQuantities(answer: string | null): Quantity[] {
  if (answer === null) return [];
  try { return findQuantities(stripAngles(answer)).slice(0, 6); } catch { return []; }
}
/** Angles the student gave. */
export function answerAngles(answer: string | null): Angle[] { return answer === null ? [] : findAngles(answer).slice(0, 6); }

export interface Expected {
  readonly name: string;
  readonly display: string;
  readonly si: number;
  readonly dim: Dim;
  readonly unit: string;
  readonly sig: number;
}
/** A recognizable wrong value with its diagnosis. */
export interface WrongPath { readonly value: number; readonly kind: ErrorKind; readonly issue: string; readonly why: string; readonly hint: string }

const close = (a: number, b: number, tol = 0.015) => Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-12) || Math.abs(a - b) < 1e-12;

/**
 * Compare one student value with the expected result. Returns null when it is correct.
 * A recognized wrong path is reported as 'likely' (the cause is a best explanation); an
 * unexplained wrong value is reported as a 'certain' final-answer error.
 */
export function checkValue(student: Quantity, e: Expected, wrong: readonly WrongPath[]): ErrorFinding | null {
  const shown = `${e.display} = ${student.raw}`;
  const correction = `${e.display} = ${show(e.si, e.sig, e.unit)}`;
  if (!sameDim(student.u.dim, e.dim)) {
    return { kind: 'unit', step: 0, stepText: shown, confidence: 'certain', issue: `The unit ${student.unit} is not a unit of ${e.name}.`, why: `${student.unit} has dimension ${formatDim(student.u.dim)}, but ${e.name} is measured in ${siUnitFor(e.dim) || e.unit}.`, correction, hint: `What is the SI unit of ${e.name}?` };
  }
  // Batch 4: a value correctly rounded to the student's own number of significant figures (at
  // least as many as the data allow) is right, even when rounding moves it more than 1.5 %.
  const studentSf = sigFigInfo(student.raw.replace(/\s*[x×*·]\s*10.*$/, '').replace(/[^\d.\-].*$/, '')).max;
  const roundedOk = studentSf >= e.sig && Math.abs(Number((e.si / student.u.factor).toPrecision(Math.min(15, Math.max(1, studentSf)))) - student.value) <= 1e-9 * Math.max(1, Math.abs(student.value));
  if (close(student.si, e.si) || roundedOk) {
    // Batch 4 (F): only digits that are certainly significant count (trailing zeros of a whole number are ambiguous).
    const sf = sigFigInfo(student.raw.replace(/\s*[x×*·]\s*10.*$/, '').replace(/[^\d.\-].*$/, '')).min;
    if (sf > e.sig + 2) return { kind: 'significant-figures', step: 0, stepText: shown, confidence: 'certain', issue: `The value is right but is given to ${sf} significant figures.`, why: `The data limit the answer to ${e.sig} significant figure${e.sig === 1 ? '' : 's'}; extra digits claim a precision the measurements do not have.`, correction, hint: 'Round the final answer to the fewest significant figures in the data.' };
    return null;
  }
  if (close(student.si, -e.si)) return { kind: 'sign', step: 0, stepText: shown, confidence: 'likely', issue: 'The size is right but the sign (direction) is wrong.', why: 'The sign shows the direction relative to the chosen positive direction.', correction, hint: 'Choose a positive direction and check the sign of each quantity.' };
  for (const w of wrong) {
    if (Number.isFinite(w.value) && !close(w.value, e.si) && close(student.si, w.value)) return { kind: w.kind, step: 0, stepText: shown, confidence: 'likely', issue: w.issue, why: w.why, correction, hint: w.hint };
  }
  if (close(student.si, e.si, 0.05)) return { kind: 'arithmetic', step: 0, stepText: shown, confidence: 'likely', issue: 'The value is close to the correct answer but not equal to it (more than rounding).', why: 'Rounding too early in intermediate steps, or a small arithmetic slip, changes the final digits.', correction, hint: 'Keep unrounded values in intermediate steps and round only at the end.' };
  return { kind: 'final-answer', step: 0, stepText: shown, confidence: 'certain', issue: `The value ${student.raw} does not match the calculated ${e.name}.`, why: 'Substituting the given data into the correct relationships gives a different value.', correction, hint: `Recalculate ${e.name} step by step, checking each substitution.` };
}

/**
 * Status of a checked student answer. "correct" only when every value the student gave was
 * checked and none was wrong; a value that could not be matched to a quantity makes the
 * result "unverifiable", never "correct" (the R9-M01 rule, applied to physics).
 */
export function workStatus(given: readonly Quantity[], checked: readonly string[], findings: readonly ErrorFinding[]): 'correct' | 'incorrect' | 'unverifiable' {
  if (findings.length > 0) return 'incorrect';
  if (given.length === 0 || checked.length < given.length) return 'unverifiable';
  return 'correct';
}

/** Friction information read from a question (Batch 4: shared by the connected-object and angled-force modules). */
export interface FrictionInfo {
  readonly smooth: boolean;
  /** Coefficient used to decide whether the object starts to move (NaN when no coefficient). */
  readonly muS: number;
  /** Coefficient used once it moves (NaN when only a static coefficient was given). */
  readonly muK: number;
  readonly sigs: readonly number[];
  readonly shown: string;
  readonly notices: readonly string[];
}

const MU_RE = /(?:coefficient of (static |kinetic |sliding )?friction(?: between [^,.;]{1,40}?)?\s*(?:is|of|=|:)?\s*|(?:μ|\bmu)(_?[sk])?\s*=\s*)(\d*\.?\d+)/gi;

/**
 * Read "frictionless"/"smooth" or the coefficients of friction. Returns a reason string when
 * the friction is not stated, contradictory or out of range: nothing is assumed.
 */
export function readFriction(question: string, surface: string): FrictionInfo | string {
  const ql = question.toLowerCase();
  const smooth = /\b(smooth|frictionless|no friction|negligible friction)\b/.test(ql);
  const mus = [...question.matchAll(MU_RE)].map((x) => {
    const word = (x[1] ?? '').trim(); const sub = (x[2] ?? '').replace('_', '').toLowerCase();
    const kind = word === 'static' || sub === 's' ? 'static' : word === 'kinetic' || word === 'sliding' || sub === 'k' ? 'kinetic' : 'unspecified';
    return { v: Number(x[3]), raw: x[3]!, kind };
  });
  if (mus.length > 2) return 'More than two friction coefficients were found.';
  if (mus.some((x) => !(x.v >= 0 && x.v <= 5))) return 'The coefficient of friction must be between 0 and 5.';
  if (smooth && mus.some((x) => x.v > 0)) return `The ${surface} is described as frictionless but a coefficient of friction is also given. Which applies?`;
  if (!smooth && mus.length === 0) return `Say whether the ${surface} is frictionless or give the coefficient of friction μ. Neither was found, and none is assumed.`;
  if (mus.length === 2 && mus[0]!.kind === mus[1]!.kind) return 'Two friction coefficients of the same kind were found. Label them μ_s (static) and μ_k (kinetic).';
  if (smooth) return { smooth: true, muS: 0, muK: 0, sigs: [], shown: 'frictionless', notices: [] };
  const notices: string[] = [];
  const st = mus.find((x) => x.kind === 'static'); const kn = mus.find((x) => x.kind === 'kinetic'); const un = mus.find((x) => x.kind === 'unspecified');
  const muS = (st ?? un ?? kn)!.v;
  const muK = (kn ?? un)?.v ?? Number.NaN;
  if (mus.length === 1 && kn !== undefined) notices.push('Only the kinetic coefficient was given, so it is also used to decide whether the object starts to move (μ_s is usually a little larger).');
  if (mus.length === 1 && un !== undefined) notices.push('The coefficient was not labelled static or kinetic, so the same value is used for both.');
  const shown = mus.map((x) => `μ${x.kind === 'static' ? '_s' : x.kind === 'kinetic' ? '_k' : ''} = ${x.raw}`).join(', ');
  return { smooth: false, muS, muK, sigs: mus.map((x) => countSigFigs(x.raw)), shown, notices };
}

/** A value of g written in the question ("g = 9.8 m/s²", "where g is 1.6 m/s²"), or null. */
export function givenG(question: string, accel: readonly Quantity[]): Quantity | null {
  return accel.find((q) => /\bg\s*(=|is|of)\s*$/i.test(question.slice(Math.max(0, q.index - 8), q.index))) ?? null;
}
