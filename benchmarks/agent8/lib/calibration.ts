// Agent 8 recognition benchmark: uncertainty and calibration metrics. Pure.
// A recognizer's confidence is NOT a probability until these numbers, measured on real
// handwriting, show that it behaves like one. Synthetic results never establish calibration.

export interface Scored { readonly confidence: number; readonly correct: boolean }

export interface ReliabilityBin { readonly lower: number; readonly upper: number; readonly count: number; readonly meanConfidence: number | null; readonly accuracy: number | null }

export interface SelectivePoint { readonly threshold: number; readonly coverage: number; readonly accepted: number; readonly errorRateAccepted: number | null }

export interface CalibrationReport {
  readonly items: number;
  /** Expected calibration error, equal-width bins, weighted by bin count. */
  readonly ece: number | null;
  /** Largest |accuracy - confidence| over non-empty bins. */
  readonly mce: number | null;
  readonly brier: number | null;
  /** Probability that a random correct item has higher confidence than a random wrong one (ties 0.5). */
  readonly auroc: number | null;
  readonly meanConfidenceCorrect: number | null;
  readonly meanConfidenceWrong: number | null;
  /** Wrong but confidence >= 0.9: these bypass clarification and are the key safety number. */
  readonly confidentErrors: number;
  readonly bins: readonly ReliabilityBin[];
  /** Accept-if-confidence>=t: how much is accepted and how wrong the accepted part is. */
  readonly selective: readonly SelectivePoint[];
}

const mean = (xs: readonly number[]): number | null => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);

export const SELECTIVE_THRESHOLDS: readonly number[] = [0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.99];

export function calibration(items: readonly Scored[], binCount = 10, confidentAt = 0.9): CalibrationReport {
  const xs = items.filter((i) => Number.isFinite(i.confidence) && i.confidence >= 0 && i.confidence <= 1);
  const bins: ReliabilityBin[] = [];
  let ece = 0, mce = 0;
  for (let b = 0; b < binCount; b++) {
    const lower = b / binCount, upper = (b + 1) / binCount;
    const inBin = xs.filter((i) => i.confidence >= lower && (b === binCount - 1 ? i.confidence <= upper : i.confidence < upper));
    const mc = mean(inBin.map((i) => i.confidence)), acc = mean(inBin.map((i) => (i.correct ? 1 : 0)));
    bins.push({ lower, upper, count: inBin.length, meanConfidence: mc, accuracy: acc });
    if (mc !== null && acc !== null) { const gap = Math.abs(acc - mc); ece += (inBin.length / xs.length) * gap; mce = Math.max(mce, gap); }
  }
  const pos = xs.filter((i) => i.correct).map((i) => i.confidence), neg = xs.filter((i) => !i.correct).map((i) => i.confidence);
  let auroc: number | null = null;
  if (pos.length > 0 && neg.length > 0) {
    let s = 0;
    for (const p of pos) for (const n of neg) s += p > n ? 1 : p === n ? 0.5 : 0;
    auroc = s / (pos.length * neg.length);
  }
  const selective = SELECTIVE_THRESHOLDS.map((t) => {
    const acc = xs.filter((i) => i.confidence >= t);
    return { threshold: t, accepted: acc.length, coverage: xs.length === 0 ? 0 : acc.length / xs.length, errorRateAccepted: mean(acc.map((i) => (i.correct ? 0 : 1))) };
  });
  return {
    items: xs.length,
    ece: xs.length === 0 ? null : ece,
    mce: xs.length === 0 ? null : mce,
    brier: mean(xs.map((i) => (i.confidence - (i.correct ? 1 : 0)) ** 2)),
    auroc,
    meanConfidenceCorrect: mean(pos),
    meanConfidenceWrong: mean(neg),
    confidentErrors: neg.filter((c) => c >= confidentAt).length,
    bins,
    selective,
  };
}
