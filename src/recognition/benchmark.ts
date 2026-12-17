// Recognition benchmark scoring (Agent 2, P1c, section B). Pure. Scores recognizer output against
// owner-written reference transcriptions of about 30 SYNTHETIC pages (methodology:
// docs/agent2/BENCHMARK-METHODOLOGY.md). Accuracy is reported separately per category; no
// accuracy figure exists until Agent 1 runs the benchmark on the owner's PC with real models.

export type BenchmarkCategory = 'handwriting' | 'maths' | 'physics' | 'biology' | 'diagrams';
export const BENCHMARK_CATEGORIES: readonly BenchmarkCategory[] = ['handwriting', 'maths', 'physics', 'biology', 'diagrams'];

export interface BenchmarkItem {
  readonly page: string;
  readonly category: BenchmarkCategory;
  readonly kind: 'text' | 'math' | 'diagram';
  readonly reference: string;
  /** Recognizer output; null when the recognizer produced nothing for this item. */
  readonly hypothesis: string | null;
  readonly confidence: number;
}

export interface CategoryScore {
  readonly items: number;
  /** Character error rate (edit distance / reference length), mean over items. */
  readonly meanCer: number;
  /** Word error rate (text items). */
  readonly meanWer: number | null;
  /** Exact match after normalization (maths: normalized LaTeX; text: case and spacing). */
  readonly exactMatch: number;
  readonly missing: number;
  /** Mean confidence of exact matches and of misses: a usable recognizer reports less confidence when wrong. */
  readonly confidenceWhenRight: number | null;
  readonly confidenceWhenWrong: number | null;
  /** Wrong readings given confidence ≥ 0.9 (dangerous: they would not trigger a clarification). */
  readonly confidentErrors: number;
}

const MAX_LEN = 2_000;

export function editDistance<T>(a: readonly T[], b: readonly T[]): number {
  const x = a.slice(0, MAX_LEN), y = b.slice(0, MAX_LEN);
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[y.length]!;
}

const normText = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();

/** LaTeX normalization for comparison: spacing, braces around single tokens, equivalent commands. */
export function normalizeMath(s: string): string {
  return s.normalize('NFKC')
    .replace(/\\(left|right|displaystyle|,|;|!|quad|qquad)/g, '')
    .replace(/\\dfrac|\\tfrac/g, '\\frac').replace(/\\cdot|\\times|×|·/g, '*').replace(/−/g, '-')
    .replace(/\\le\b/g, '\\leq').replace(/\\ge\b/g, '\\geq')
    .replace(/\s+/g, '')
    .replace(/\{([A-Za-z0-9])\}/g, '$1');
}

export function cer(reference: string, hypothesis: string): number {
  const r = [...normText(reference)], h = [...normText(hypothesis)];
  return r.length === 0 ? (h.length === 0 ? 0 : 1) : Math.min(1, editDistance(r, h) / r.length);
}
export function wer(reference: string, hypothesis: string): number {
  const r = normText(reference).split(' ').filter(Boolean), h = normText(hypothesis).split(' ').filter(Boolean);
  return r.length === 0 ? (h.length === 0 ? 0 : 1) : Math.min(1, editDistance(r, h) / r.length);
}

function exact(item: BenchmarkItem): boolean {
  if (item.hypothesis === null) return false;
  return item.kind === 'math' ? normalizeMath(item.reference) === normalizeMath(item.hypothesis) : normText(item.reference) === normText(item.hypothesis);
}

const mean = (xs: readonly number[]) => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);

export function scoreBenchmark(items: readonly BenchmarkItem[]): Readonly<Record<BenchmarkCategory, CategoryScore>> {
  const out = {} as Record<BenchmarkCategory, CategoryScore>;
  for (const category of BENCHMARK_CATEGORIES) {
    const xs = items.filter((i) => i.category === category);
    const cers = xs.map((i) => (i.hypothesis === null ? 1 : i.kind === 'math' ? Math.min(1, editDistance([...normalizeMath(i.reference)], [...normalizeMath(i.hypothesis)]) / Math.max(1, [...normalizeMath(i.reference)].length)) : cer(i.reference, i.hypothesis)));
    const texts = xs.filter((i) => i.kind === 'text');
    const right = xs.filter(exact), wrong = xs.filter((i) => !exact(i));
    out[category] = {
      items: xs.length,
      meanCer: mean(cers) ?? 0,
      meanWer: mean(texts.map((i) => (i.hypothesis === null ? 1 : wer(i.reference, i.hypothesis)))),
      exactMatch: xs.length === 0 ? 0 : right.length / xs.length,
      missing: xs.filter((i) => i.hypothesis === null).length,
      confidenceWhenRight: mean(right.map((i) => i.confidence)),
      confidenceWhenWrong: mean(wrong.filter((i) => i.hypothesis !== null).map((i) => i.confidence)),
      confidentErrors: wrong.filter((i) => i.hypothesis !== null && i.confidence >= 0.9).length,
    };
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// P1d: confidence calibration from labelled benchmark results. A recognizer's self-reported
// confidence is NOT a probability. `fitCalibration` maps reported confidence to the observed exact-
// match rate per confidence bin (monotone, by pooling adjacent violators), for use as the
// ensemble's CalibrationMap. On synthetic data it only proves the mechanism; real maps need
// Agent 1's benchmark on the owner's PC with real models.

export interface CalibrationReport {
  /** [reported, calibrated] points, ascending (a CalibrationMap). */
  readonly map: readonly (readonly [number, number])[];
  /** Expected calibration error before and after (weighted mean |confidence − accuracy| per bin). */
  readonly eceBefore: number;
  readonly eceAfter: number;
  readonly items: number;
}

/** Bins items by reported confidence and fits a monotone (pool-adjacent-violators) calibration map. */
export function fitCalibration(items: readonly BenchmarkItem[], bins = 10): CalibrationReport {
  const usable = items.filter((i) => i.hypothesis !== null && Number.isFinite(i.confidence) && i.confidence >= 0 && i.confidence <= 1);
  const n = Math.max(2, Math.min(50, Math.floor(bins)));
  const groups: { conf: number; right: number; count: number }[] = [];
  for (let k = 0; k < n; k++) {
    const lo = k / n, hi = (k + 1) / n;
    const xs = usable.filter((i) => i.confidence >= lo && (k === n - 1 ? i.confidence <= hi : i.confidence < hi));
    if (xs.length === 0) continue;
    groups.push({ conf: xs.reduce((a, i) => a + i.confidence, 0) / xs.length, right: xs.filter(exact).length, count: xs.length });
  }
  // Pool adjacent violators: accuracy must not decrease as reported confidence increases.
  const pooled: { conf: number; right: number; count: number }[] = [];
  for (const g of groups) {
    pooled.push({ ...g });
    while (pooled.length >= 2 && pooled[pooled.length - 2]!.right / pooled[pooled.length - 2]!.count > pooled[pooled.length - 1]!.right / pooled[pooled.length - 1]!.count) {
      const b = pooled.pop()!, a = pooled.pop()!;
      pooled.push({ conf: (a.conf * a.count + b.conf * b.count) / (a.count + b.count), right: a.right + b.right, count: a.count + b.count });
    }
  }
  const map = pooled.map((g) => [Number(g.conf.toFixed(4)), Number((g.right / g.count).toFixed(4))] as const);
  const ece = (f: (c: number) => number) => {
    if (usable.length === 0) return 0;
    let sum = 0;
    for (const g of groups) {
      const xs = usable.filter((i) => Math.min(n - 1, Math.floor(i.confidence * n)) === Math.min(n - 1, Math.floor(g.conf * n)));
      if (xs.length === 0) continue;
      const acc = xs.filter(exact).length / xs.length;
      const conf = xs.reduce((a, i) => a + f(i.confidence), 0) / xs.length;
      sum += (xs.length / usable.length) * Math.abs(conf - acc);
    }
    return Number(sum.toFixed(4));
  };
  const apply = (c: number) => {
    if (map.length === 0) return c;
    if (c <= map[0]![0]) return map[0]![1];
    for (let k = 1; k < map.length; k++) if (c <= map[k]![0]) { const [x0, y0] = map[k - 1]!, [x1, y1] = map[k]!; return y0 + ((c - x0) / (x1 - x0)) * (y1 - y0); }
    return map[map.length - 1]![1];
  };
  return { map, eceBefore: ece((c) => c), eceAfter: ece(apply), items: usable.length };
}
