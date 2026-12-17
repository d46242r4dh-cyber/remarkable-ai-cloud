// Agent 7 P7.3 Part B: the owner's general resource policy, applied to every Agent 7 runner.
//
// Owner policy (supersedes the general 1,000 MB start / 500 MB stop thresholds used in P7.1 and P7.2):
//   - at least 300 MB available before testing;
//   - observe memory stability for 30 s before intensive operations;
//   - stop below 300 MB, or on instability;
//   - sequential execution, no parallel heavy operations, one model at a time;
//   - no automatic retries after a resource failure;
//   - settled paging.
//
// The general floor is a SAFETY rule, not a fit test. Each workload also declares its own expected peak,
// and the runner requires floor + that peak before starting it ("stricter rule wins"). Passing the
// general floor never establishes that a particular workload fits.
//
// "Instability" is made operational here as follows (Agent 7 proposal; the owner may tighten it):
//   - any sample below the floor;
//   - any sample below floor + the workload's declared peak (the workload would not fit);
//   - paging activity during the window (Linux: /proc/vmstat pswpin/pswpout deltas > 0).
// Nothing else is invented: no percentage-drift threshold is added.
import { readFileSync } from 'node:fs';
import { arch, cpus, freemem, totalmem } from 'node:os';

export const POLICY = Object.freeze({
  floorMB: 300,
  settleSeconds: 30,
  sampleMs: 1_000,
  sequentialOnly: true,
  automaticRetries: 0,
  source: 'owner general laptop policy (P7.3 Part B); supersedes 1,000 MB start / 500 MB stop',
});

export const availableMB = (): number => Math.round(freemem() / 1_048_576);

/** Pages swapped in and out since boot (Linux only; null elsewhere). */
export function pagingCounters(): { in: number; out: number } | null {
  try {
    const t = readFileSync('/proc/vmstat', 'utf8');
    const get = (k: string): number => Number(new RegExp(`^${k} (\\d+)$`, 'm').exec(t)?.[1] ?? NaN);
    const v = { in: get('pswpin'), out: get('pswpout') };
    return Number.isFinite(v.in) && Number.isFinite(v.out) ? v : null;
  } catch { return null; }
}

export interface PreflightResult {
  readonly ok: boolean;
  readonly reason: string;
  readonly requiredMB: number;
  readonly samples: number;
  readonly minMB: number;
  readonly maxMB: number;
  readonly pagingDelta: { in: number; out: number } | null;
  /** True only when the operator passed --paging-unobserved-ack (recorded; S6-H07). */
  readonly pagingUnobservedAck: boolean;
}

/** `--paging-unobserved-ack`: the operator's explicit, recorded acceptance that paging cannot be measured on this
 *  platform and will be watched by hand (\Memory\Pages Input/sec on Windows). Without it, unmeasured paging is
 *  "not settled" and the run is refused (S6-H07). */
export const pagingAckFromArgs = (args: readonly string[]): boolean => args.includes('--paging-unobserved-ack');

/** Pure decision, for tests. */
export function decide(samplesMB: readonly number[], workloadPeakMB: number, pagingDelta: { in: number; out: number } | null, floorMB = POLICY.floorMB, pagingUnobservedAck = false): PreflightResult {
  const requiredMB = floorMB + Math.max(0, workloadPeakMB);
  const minMB = samplesMB.length ? Math.min(...samplesMB) : 0;
  const maxMB = samplesMB.length ? Math.max(...samplesMB) : 0;
  const base = { requiredMB, samples: samplesMB.length, minMB, maxMB, pagingDelta, pagingUnobservedAck };
  if (samplesMB.length === 0) return { ok: false, reason: 'no samples', ...base };
  if (minMB < floorMB) return { ok: false, reason: `available fell to ${minMB} MB, below the ${floorMB} MB floor`, ...base };
  if (minMB < requiredMB) return { ok: false, reason: `available fell to ${minMB} MB; this workload needs ${requiredMB} MB (floor ${floorMB} + declared peak ${workloadPeakMB})`, ...base };
  if (pagingDelta !== null && (pagingDelta.in > 0 || pagingDelta.out > 0)) return { ok: false, reason: `paging not settled (${pagingDelta.in} in, ${pagingDelta.out} out during the window)`, ...base };
  if (pagingDelta === null && !pagingUnobservedAck) return { ok: false, reason: 'paging not measured on this platform, so it is not settled; refused. Pass --paging-unobserved-ack only with the owner\'s approval to watch \\Memory\\Pages Input/sec by hand (recorded in the result)', ...base };
  if (pagingDelta === null) return { ok: true, reason: 'stable; paging NOT MEASURED: accepted only by the recorded --paging-unobserved-ack; the operator watches \\Memory\\Pages Input/sec (Windows) and stops on sustained paging', ...base };
  return { ok: true, reason: 'stable', ...base };
}

/** Observe memory for `seconds` (default 30), then decide. Never retries. */
export async function preflight(workloadPeakMB: number, seconds: number = POLICY.settleSeconds, pagingUnobservedAck: boolean = pagingAckFromArgs(process.argv)): Promise<PreflightResult> {
  const p0 = pagingCounters();
  const samples: number[] = [availableMB()];
  const n = Math.max(0, Math.round((seconds * 1000) / POLICY.sampleMs));
  for (let i = 0; i < n; i++) {
    await new Promise((r) => setTimeout(r, POLICY.sampleMs));
    samples.push(availableMB());
    if (samples[samples.length - 1]! < POLICY.floorMB) break;
  }
  const p1 = pagingCounters();
  return decide(samples, workloadPeakMB, p0 && p1 ? { in: p1.in - p0.in, out: p1.out - p0.out } : null, POLICY.floorMB, pagingUnobservedAck);
}

/** Between sequential steps: stop below the floor or when the next step would not fit. No retry. */
export function checkBetweenSteps(workloadPeakMB: number): { ok: boolean; reason: string; availableMB: number } {
  const a = availableMB();
  if (a < POLICY.floorMB) return { ok: false, reason: `stopping: ${a} MB available < ${POLICY.floorMB} MB floor`, availableMB: a };
  if (a < POLICY.floorMB + workloadPeakMB) return { ok: false, reason: `stopping: ${a} MB available; next step needs ${POLICY.floorMB + workloadPeakMB} MB`, availableMB: a };
  return { ok: true, reason: 'ok', availableMB: a };
}

/** The declared peak of one Agent 7 child: its heap cap plus Node's own baseline (≈ 150 MB measured). */
export const childPeakMB = (heapMB: number): number => heapMB + 150;

/** Settle seconds from argv (`--settle=N`, 30..600); default 30. The owner's 30 s observation is a minimum: a value
 *  below 30 is refused (S6-H06), never shortened. Recorded in results. */
export function settleFromArgs(args: readonly string[]): number {
  const v = args.find((a) => a.startsWith('--settle='))?.slice(9);
  if (v === undefined) return POLICY.settleSeconds;
  const n = Number(v);
  if (!Number.isInteger(n) || n < POLICY.settleSeconds || n > 600) throw new Error(`--settle must be an integer ${POLICY.settleSeconds}..600 (the owner's ${POLICY.settleSeconds} s observation is a minimum)`);
  return n;
}

/** Coarse platform label for result files (S6-K05): no OS release string, no CPU model. */
export function envLabel(): { node: string; platform: string; arch: string; logicalCpus: number; totalMemGB: number } {
  return { node: process.version, platform: process.platform, arch: arch(), logicalCpus: cpus().length, totalMemGB: Math.round(totalmem() / 2 ** 30) };
}

/** `--child-heap=N` (MB, 128..512): a smaller declared child heap so a workload can fit the laptop's typical
 *  availability (P7.3 Part J). Scenarios that need more are recorded as "heap limit exceeded", never retried. */
export function childHeapFromArgs(args: readonly string[], fallback = 512): number {
  const v = args.find((a) => a.startsWith('--child-heap='))?.slice(13);
  if (v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 128 || n > 512) throw new Error('--child-heap must be an integer 128..512');
  return n;
}
