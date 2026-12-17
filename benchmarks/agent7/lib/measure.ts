// Agent 7 benchmark framework: in-process measurement core.
// Runs inside a dedicated child process (see run.ts), so process-wide peaks (maxRSS) belong to one scenario.
// No dependencies. Uses only Node built-ins available to benchmark code (never to production agent areas).

import { performance } from 'node:perf_hooks';
import v8 from 'node:v8';
import { createHash } from 'node:crypto';

export interface MemorySnapshot {
  readonly rssMB: number;
  readonly heapUsedMB: number;
  readonly externalMB: number;
  readonly arrayBuffersMB: number;
}

export interface MeasureOptions {
  readonly warmup: number;
  readonly iterations: number;
  /** Hard wall-clock budget for the measured loop; iterations stop early when exceeded. */
  readonly budgetMs: number;
}

export interface Measurement {
  readonly iterations: number;
  readonly stoppedByBudget: boolean;
  readonly wallMs: { readonly min: number; readonly median: number; readonly p95: number; readonly max: number; readonly mean: number };
  /** User + system CPU time per iteration (mean). */
  readonly cpuMsMean: number;
  /** Heap growth during one iteration, before GC (allocation pressure), median. */
  readonly heapDeltaMBMedian: number;
  /** Highest post-iteration values observed. */
  readonly peakAfterIteration: MemorySnapshot;
  /** Retained heap after a forced GC at the end compared with before the loop. */
  readonly retainedHeapMB: number;
  readonly outputBytes: number | null;
  /** First 16 hex chars of SHA-256 over the first iteration's output (correctness comparison across commits). */
  readonly outputDigest: string | null;
}

const MB = 1024 * 1024;
const round = (n: number, d = 3): number => Math.round(n * 10 ** d) / 10 ** d;

export function snapshot(): MemorySnapshot {
  const m = process.memoryUsage();
  return { rssMB: round(m.rss / MB, 2), heapUsedMB: round(m.heapUsed / MB, 2), externalMB: round(m.external / MB, 2), arrayBuffersMB: round(m.arrayBuffers / MB, 2) };
}

export function gc(): void {
  const g = (globalThis as { gc?: () => void }).gc;
  if (typeof g === 'function') g();
}

export function hasGc(): boolean { return typeof (globalThis as { gc?: unknown }).gc === 'function'; }

function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[i]!;
}

/** Size in bytes of a workload output (for output-size reporting). */
export function sizeOf(out: unknown): number | null {
  if (out instanceof Uint8Array) return out.byteLength;
  if (typeof out === 'string') return Buffer.byteLength(out, 'utf8');
  if (typeof out === 'number' && Number.isFinite(out)) return out;
  if (out !== null && typeof out === 'object' && 'bytes' in out && typeof (out as { bytes: unknown }).bytes === 'number') return (out as { bytes: number }).bytes;
  return null;
}

/** Stable digest of an output value; null when the value is not serializable. */
export function digestOf(out: unknown): string | null {
  try {
    const h = createHash('sha256');
    if (out instanceof Uint8Array) h.update(out); else h.update(JSON.stringify(out, (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v)) ?? 'undefined');
    return h.digest('hex').slice(0, 16);
  } catch { return null; }
}

/** Measure a (sync or async) workload. Each iteration is preceded by a GC when --expose-gc is set. */
export async function measure(fn: () => unknown, opts: MeasureOptions): Promise<Measurement> {
  for (let i = 0; i < opts.warmup; i++) await fn();
  gc();
  const heapBefore = process.memoryUsage().heapUsed;
  const walls: number[] = [];
  const deltas: number[] = [];
  let cpuTotal = 0;
  let peak = snapshot();
  let outputBytes: number | null = null;
  let outputDigest: string | null = null;
  let stoppedByBudget = false;
  const loopStart = performance.now();
  for (let i = 0; i < opts.iterations; i++) {
    gc();
    const h0 = process.memoryUsage().heapUsed;
    const c0 = process.cpuUsage();
    const t0 = performance.now();
    const out = await fn();
    const t1 = performance.now();
    const c1 = process.cpuUsage(c0);
    const s = snapshot();
    walls.push(t1 - t0);
    cpuTotal += (c1.user + c1.system) / 1000;
    deltas.push((process.memoryUsage().heapUsed - h0) / MB);
    peak = {
      rssMB: Math.max(peak.rssMB, s.rssMB), heapUsedMB: Math.max(peak.heapUsedMB, s.heapUsedMB),
      externalMB: Math.max(peak.externalMB, s.externalMB), arrayBuffersMB: Math.max(peak.arrayBuffersMB, s.arrayBuffersMB),
    };
    if (i === 0) { outputBytes = sizeOf(out); outputDigest = digestOf(out); }
    if (performance.now() - loopStart > opts.budgetMs && i + 1 < opts.iterations) { stoppedByBudget = true; break; }
  }
  gc();
  const retained = (process.memoryUsage().heapUsed - heapBefore) / MB;
  const sorted = [...walls].sort((x, y) => x - y);
  const sortedD = [...deltas].sort((x, y) => x - y);
  return {
    iterations: walls.length,
    stoppedByBudget,
    wallMs: {
      min: round(sorted[0] ?? 0), median: round(quantile(sorted, 0.5)), p95: round(quantile(sorted, 0.95)),
      max: round(sorted[sorted.length - 1] ?? 0), mean: round(walls.reduce((a, b) => a + b, 0) / Math.max(1, walls.length)),
    },
    cpuMsMean: round(cpuTotal / Math.max(1, walls.length)),
    heapDeltaMBMedian: round(quantile(sortedD, 0.5)),
    peakAfterIteration: peak,
    retainedHeapMB: round(retained),
    outputBytes,
    outputDigest,
  };
}

/** Peak resident set size of the whole process so far (MB), from the OS. */
export function maxRssMB(): number { return round(process.resourceUsage().maxRSS / 1024, 2); }

export function heapLimitMB(): number { return round(v8.getHeapStatistics().heap_size_limit / MB, 0); }

/** Log-log slope between consecutive sizes: ~1 linear, ~2 quadratic. */
export function scalingExponent(points: readonly { size: number; ms: number }[]): number | null {
  const p = points.filter((x) => x.size > 0 && x.ms > 0);
  if (p.length < 2) return null;
  const first = p[0]!, last = p[p.length - 1]!;
  if (first.size === last.size) return null;
  return round(Math.log(last.ms / first.ms) / Math.log(last.size / first.size), 2);
}
