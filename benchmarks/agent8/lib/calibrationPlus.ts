// Agent 8 (R8.2 Part F): calibration extensions. Pure, deterministic, no dependencies.
//  - interval estimates (Wilson; exact one-sided Clopper–Pearson upper bound; zero-event planning);
//  - per-class calibration, over- and under-confidence counts, missing confidence;
//  - two-reader agreement and correlated-error analysis ("agreement is not proof");
//  - deterministic page-level held-out split and threshold selection on the selection split only.
// None of this lowers a command threshold: selection is clamped to a floor (Agent 2's values for commands).

import { calibration, type CalibrationReport } from './calibration.ts';

// ---------------------------------------------------------------- intervals

/** Wilson score interval for k successes in n trials. Returns null for n = 0. */
export function wilson(k: number, n: number, z = 1.959964): { lo: number; hi: number } | null {
  if (!Number.isInteger(k) || !Number.isInteger(n) || n <= 0 || k < 0 || k > n) return null;
  const p = k / n, z2 = z * z, d = 1 + z2 / n;
  const c = (p + z2 / (2 * n)) / d, h = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / d;
  return { lo: Math.max(0, c - h), hi: Math.min(1, c + h) };
}

function logChoose(n: number, k: number): number {
  let s = 0;
  for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i);
  return s;
}

/** P(X ≤ k) for X ~ Binomial(n, p). */
export function binomCdf(k: number, n: number, p: number): number {
  if (p <= 0) return 1;
  if (p >= 1) return k >= n ? 1 : 0;
  let s = 0;
  for (let i = 0; i <= k; i++) s += Math.exp(logChoose(n, i) + i * Math.log(p) + (n - i) * Math.log1p(-p));
  return Math.min(1, s);
}

/**
 * Exact one-sided upper confidence bound on an event rate after observing k events in n trials
 * (Clopper–Pearson): the largest p with P(X ≤ k; n, p) ≥ 1 − confidence. For k = 0 this is 1 − (1 − c)^(1/n) ≈ 3/n at 95 %.
 */
export function upperBound(k: number, n: number, confidence = 0.95): number | null {
  if (!Number.isInteger(k) || !Number.isInteger(n) || n <= 0 || k < 0 || k > n || !(confidence > 0 && confidence < 1)) return null;
  if (k === n) return 1;
  const alpha = 1 - confidence;
  if (k === 0) return 1 - Math.pow(alpha, 1 / n);
  let lo = k / n, hi = 1;
  for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (binomCdf(k, n, mid) > alpha) lo = mid; else hi = mid; }
  return hi;
}

/** Trials needed so that ZERO observed events bound the rate below `targetRate` with the given confidence. */
export function trialsForZeroEvents(targetRate: number, confidence = 0.95): number | null {
  if (!(targetRate > 0 && targetRate < 1) || !(confidence > 0 && confidence < 1)) return null;
  return Math.ceil(Math.log(1 - confidence) / Math.log(1 - targetRate));
}

// ---------------------------------------------------------------- per-class calibration

export interface ClassScored { readonly id: string; readonly page: string; readonly cls: string; readonly confidence: number | null; readonly correct: boolean }

export interface ClassCalibration {
  readonly items: number;
  readonly missingConfidence: number;
  readonly accuracy: number | null;
  readonly accuracyInterval: { lo: number; hi: number } | null;
  /** Wrong with confidence ≥ high. */
  readonly overconfidentWrong: number;
  /** Correct with confidence < low. */
  readonly underconfidentCorrect: number;
  readonly report: CalibrationReport;
}

const valid = (c: number | null): c is number => c !== null && Number.isFinite(c) && c >= 0 && c <= 1;

/** Missing or invalid confidence is reported and treated as 0 (never accepted), never imputed. */
export function perClassCalibration(items: readonly ClassScored[], high = 0.9, low = 0.5): Record<string, ClassCalibration> {
  const groups = new Map<string, ClassScored[]>();
  for (const it of items) { const g = groups.get(it.cls) ?? []; g.push(it); groups.set(it.cls, g); }
  const out: Record<string, ClassCalibration> = {};
  for (const [cls, g] of [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const correct = g.filter((x) => x.correct).length;
    out[cls] = {
      items: g.length,
      missingConfidence: g.filter((x) => !valid(x.confidence)).length,
      accuracy: g.length ? correct / g.length : null,
      accuracyInterval: wilson(correct, g.length),
      overconfidentWrong: g.filter((x) => !x.correct && valid(x.confidence) && x.confidence >= high).length,
      underconfidentCorrect: g.filter((x) => x.correct && (!valid(x.confidence) || x.confidence < low)).length,
      report: calibration(g.map((x) => ({ confidence: valid(x.confidence) ? x.confidence : 0, correct: x.correct }))),
    };
  }
  return out;
}

// ---------------------------------------------------------------- two readers

export interface PairItem { readonly id: string; readonly cls?: string; readonly aCorrect: boolean; readonly bCorrect: boolean; readonly agree: boolean }

export interface AgreementReport {
  readonly items: number;
  readonly agreementRate: number | null;
  readonly aErrorRate: number | null;
  readonly bErrorRate: number | null;
  /** Both readers wrong. */
  readonly bothWrong: number;
  /** Both wrong AND agreeing: errors that agreement cannot catch. */
  readonly agreedErrors: number;
  /** P(wrong | readers agree), with an upper bound. */
  readonly errorGivenAgreement: number | null;
  readonly errorGivenAgreementUpper95: number | null;
  /** Observed P(both wrong) / (P(a wrong)·P(b wrong)). 1 = independent errors; > 1 = correlated. */
  readonly errorCorrelationLift: number | null;
  /** Phi coefficient between the two readers' error indicators. */
  readonly phi: number | null;
}

export function agreementAnalysis(items: readonly PairItem[]): AgreementReport {
  const n = items.length;
  const r = (x: number) => (n === 0 ? null : x / n);
  const aw = items.filter((x) => !x.aCorrect).length, bw = items.filter((x) => !x.bCorrect).length;
  const both = items.filter((x) => !x.aCorrect && !x.bCorrect).length;
  const agreeItems = items.filter((x) => x.agree);
  // When the readers agree, their answers are the same, so "agreed and wrong" means both are wrong.
  const agreedErrors = agreeItems.filter((x) => !x.aCorrect && !x.bCorrect).length;
  const pa = aw / (n || 1), pb = bw / (n || 1), pab = both / (n || 1);
  const denom = Math.sqrt(pa * (1 - pa) * pb * (1 - pb));
  return {
    items: n,
    agreementRate: r(agreeItems.length),
    aErrorRate: r(aw), bErrorRate: r(bw), bothWrong: both, agreedErrors,
    errorGivenAgreement: agreeItems.length ? agreedErrors / agreeItems.length : null,
    errorGivenAgreementUpper95: agreeItems.length ? upperBound(agreedErrors, agreeItems.length) : null,
    errorCorrelationLift: n && pa > 0 && pb > 0 ? pab / (pa * pb) : null,
    phi: n && denom > 0 ? (pab - pa * pb) / denom : null,
  };
}

// ---------------------------------------------------------------- held-out protocol

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  // Avalanche finalizer (MurmurHash3 fmix32): FNV-1a alone mixes similar page ids poorly in the high bits.
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16;
  return h >>> 0;
}

/** Deterministic split by PAGE (all items of a page land on the same side). `salt` must be fixed before any data is seen. */
export function splitOf(page: string, salt: string, evaluationFraction = 0.5): 'selection' | 'evaluation' {
  return fnv1a(`${salt}\u0000${page}`) / 0x1_0000_0000 < evaluationFraction ? 'evaluation' : 'selection';
}

export interface ThresholdChoice {
  readonly threshold: number | null;
  readonly floor: number;
  readonly selection: { readonly accepted: number; readonly wrong: number; readonly wrongUpper95: number | null };
  readonly evaluation: { readonly accepted: number; readonly wrong: number; readonly wrongRate: number | null; readonly wrongInterval: { lo: number; hi: number } | null; readonly wrongUpper95: number | null; readonly coverage: number | null };
  readonly note: string;
}

/**
 * Choose the LOWEST candidate threshold ≥ floor whose wrong-acceptance upper bound (95 %, exact) on the SELECTION split
 * is ≤ maxWrongRate, then report it once on the EVALUATION split. Evaluation data never influences the choice.
 * Returns threshold null when no candidate qualifies (the class must then always clarify).
 */
export function selectThreshold(items: readonly ClassScored[], salt: string, maxWrongRate: number, floor: number, candidates: readonly number[] = [0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 0.97, 0.99]): ThresholdChoice {
  const sel = items.filter((x) => splitOf(x.page, salt) === 'selection');
  const ev = items.filter((x) => splitOf(x.page, salt) === 'evaluation');
  const acc = (set: readonly ClassScored[], t: number) => set.filter((x) => valid(x.confidence) && x.confidence >= t);
  let chosen: number | null = null, selAcc = 0, selWrong = 0, selUpper: number | null = null;
  for (const t of [...candidates].filter((c) => c >= floor).sort((a, b) => a - b)) {
    const a = acc(sel, t), w = a.filter((x) => !x.correct).length;
    const ub = a.length ? upperBound(w, a.length) : null;
    if (ub !== null && ub <= maxWrongRate) { chosen = t; selAcc = a.length; selWrong = w; selUpper = ub; break; }
  }
  const evA = chosen === null ? [] : acc(ev, chosen), evW = evA.filter((x) => !x.correct).length;
  return {
    threshold: chosen, floor,
    selection: { accepted: selAcc, wrong: selWrong, wrongUpper95: selUpper },
    evaluation: {
      accepted: evA.length, wrong: evW,
      wrongRate: evA.length ? evW / evA.length : null,
      wrongInterval: wilson(evW, evA.length),
      wrongUpper95: evA.length ? upperBound(evW, evA.length) : null,
      coverage: ev.length ? evA.length / ev.length : null,
    },
    note: chosen === null
      ? 'No threshold at or above the floor meets the target on the selection split: always clarify for this class.'
      : 'Threshold chosen on the selection split only; evaluation figures are reported once and must not be used to retune.',
  };
}
