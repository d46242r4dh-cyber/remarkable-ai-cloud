// Agent 8 (R8.3 Part J, revised R8.4 Part B): SYNTHETIC resource-guard rules for a future authorized trial.
// Pure functions over recorded samples; nothing here measures, loads or runs a model, and no laptop is contacted.
//
// R8.4: the owner SUPERSEDED the general 1,000 MB start / 500 MB stop thresholds (R8.3 values, kept in the protocol
// history). The general laptop testing rules are now:
//   - at least 300 MB available RAM;
//   - observe memory stability for 30 s before any intensive operation;
//   - stop below 300 MB or on any instability;
//   - sequential execution, one model loaded at a time, no parallel heavy operations;
//   - no automatic retries after a resource failure.
// A MODEL-SPECIFIC requirement (stated per model, usually far above 300 MB) is kept separately and the stricter of the
// two always applies. A real model run additionally needs an explicit owner authorization record.
// THE THRESHOLDS ARE STOP RULES, NOT EVIDENCE THAT ANY MODEL FITS.

export const RAM = Object.freeze({ OWNER_FLOOR: 300 });
export const STABILITY = Object.freeze({ WINDOW_SEC: 30, MAX_GAP_SEC: 5 });
/** R8.3 general thresholds, superseded by the owner in R8.4. Kept for the record only; never used by the guard. */
export const SUPERSEDED_R83 = Object.freeze({ AGENT7_STOP: 500, AGENT7_START: 1000 });

export interface Sample {
  readonly tSec: number;
  readonly availableMb: number;
  /**
   * Sustained paging as defined by Agent 1's procedure. In a stability window it must be MEASURED (true or false): a
   * window in which paging was never measured cannot show that paging has settled (R8.5, Agent 6 S6-H07).
   */
  readonly paging?: boolean;
  readonly vramFull?: boolean;
  readonly thermalWarning?: boolean;
  /** Any crash, hang, driver reset, unresponsive UI or error code from the helper. */
  readonly instability?: string;
  readonly ownerStop?: boolean;
}

export type StopReason = 'below-owner-floor' | 'below-model-requirement' | 'paging' | 'vram-full' | 'thermal' | 'instability' | 'owner' | 'invalid-sample' | 'monitoring-gap';

/** What is about to run. A model run needs a stated model-specific requirement and an owner authorization. */
export type Operation =
  | { readonly kind: 'light' }
  | { readonly kind: 'intensive'; readonly label: string }
  | { readonly kind: 'model'; readonly model: string; readonly requirementMb: number | null; readonly authorizationId: string | null };

export interface GuardResult {
  readonly started: boolean;
  readonly refusal: string | null;
  readonly stoppedAt: number | null;
  readonly reason: StopReason | null;
  /** Run samples evaluated before the stop (inclusive). Samples after a stop are ignored: the run is over. */
  readonly evaluated: number;
  /** The effective floor used during the run: max(owner floor, model-specific requirement). */
  readonly floorMb: number;
}

function sampleProblem(s: Sample, floor: number): StopReason | null {
  if (!Number.isFinite(s.availableMb) || !Number.isFinite(s.tSec)) return 'invalid-sample';
  if (s.ownerStop) return 'owner';
  if (s.instability !== undefined) return 'instability';
  if (s.availableMb < RAM.OWNER_FLOOR) return 'below-owner-floor';
  if (s.availableMb < floor) return 'below-model-requirement';
  if (s.paging) return 'paging';
  if (s.vramFull) return 'vram-full';
  if (s.thermalWarning) return 'thermal';
  return null;
}

/**
 * Stability observation before an intensive or model operation: samples must cover at least 30 s, with no gap above
 * 5 s, every sample at or above the floor and none flagged. Returns null when stable, otherwise the reason.
 */
export function stabilityProblem(observation: readonly Sample[], floorMb: number): string | null {
  if (observation.length < 2) return 'no stability observation';
  for (let i = 0; i < observation.length; i++) {
    const s = observation[i]!;
    const p = sampleProblem(s, floorMb);
    if (p !== null) return `observation sample ${i}: ${p}`;
    if (i > 0 && s.tSec <= observation[i - 1]!.tSec) return `observation sample ${i}: time not increasing`;
    if (i > 0 && s.tSec - observation[i - 1]!.tSec > STABILITY.MAX_GAP_SEC) return `observation gap > ${STABILITY.MAX_GAP_SEC} s`;
  }
  const unmeasured = observation.findIndex((s) => typeof s.paging !== 'boolean');
  if (unmeasured >= 0) return `observation sample ${unmeasured}: paging not measured`;
  const span = observation[observation.length - 1]!.tSec - observation[0]!.tSec;
  if (span < STABILITY.WINDOW_SEC) return `observed ${span} s < ${STABILITY.WINDOW_SEC} s`;
  return null;
}

/** Preflight (operation checks, stability window) then sample-by-sample monitoring. Fails closed throughout. */
export function guardRun(op: Operation, observation: readonly Sample[], samples: readonly Sample[]): GuardResult {
  let floor: number = RAM.OWNER_FLOOR;
  const refuse = (refusal: string): GuardResult => ({ started: false, refusal, stoppedAt: null, reason: null, evaluated: 0, floorMb: floor });
  if (op.kind === 'model') {
    if (op.authorizationId === null || op.authorizationId.trim() === '') return refuse('model execution needs explicit owner authorization');
    if (op.requirementMb === null || !Number.isFinite(op.requirementMb) || op.requirementMb <= 0) return refuse(`no stated model-specific requirement for ${op.model}`);
    floor = Math.max(floor, op.requirementMb);
  }
  if (op.kind !== 'light') {
    const p = stabilityProblem(observation, floor);
    if (p !== null) return refuse(`not stable: ${p}`);
    // R8.5 (Agent 6 S6-H03c): the run must FOLLOW its window. The first run reading comes after the window's last reading
    // by more than 0 s and at most MAX_GAP_SEC; a window observed long before, or a run timestamped inside it, does not run.
    const last = observation[observation.length - 1]!.tSec, first = samples[0]?.tSec;
    if (first !== undefined && Number.isFinite(first) && !(first > last && first - last <= STABILITY.MAX_GAP_SEC)) {
      return { started: false, refusal: `not stable: the run (first reading t=${first} s) does not follow the observation (last reading t=${last} s) within ${STABILITY.MAX_GAP_SEC} s`, stoppedAt: null, reason: 'monitoring-gap', evaluated: 0, floorMb: floor };
    }
  } else if (observation.length > 0) {
    const p = sampleProblem(observation[observation.length - 1]!, floor);
    if (p !== null) return refuse(`preflight: ${p}`);
  }
  for (let i = 0; i < samples.length; i++) {
    // R8.4 (Agent 6 S6-H03): a missing reading is a stop. Monitoring must be continuous: a gap above MAX_GAP_SEC, or a
    // timestamp that does not increase, means the run was not observed, so it stops (fail closed).
    const prev = i > 0 ? samples[i - 1]! : null;
    const gap = prev !== null && Number.isFinite(samples[i]!.tSec) && (samples[i]!.tSec <= prev.tSec || samples[i]!.tSec - prev.tSec > STABILITY.MAX_GAP_SEC);
    const reason = sampleProblem(samples[i]!, floor) ?? (gap ? 'monitoring-gap' : null);
    if (reason !== null) return { started: true, refusal: null, stoppedAt: samples[i]!.tSec, reason, evaluated: i + 1, floorMb: floor };
  }
  return { started: true, refusal: null, stoppedAt: null, reason: null, evaluated: samples.length, floorMb: floor };
}

// ---------- no parallel heavy operations ----------
export interface HeavyInterval { readonly label: string; readonly startSec: number; readonly endSec: number }
/** Heavy operations must not overlap in time (touching end-to-start is allowed). Returns the overlapping pairs. */
export function parallelHeavyOps(intervals: readonly HeavyInterval[]): string[] {
  const s = [...intervals].sort((a, b) => a.startSec - b.startSec);
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length && s[j]!.startSec < s[i]!.endSec; j++) out.push(`${s[i]!.label} overlaps ${s[j]!.label}`);
  return out;
}

// ---------- bounded recognition queue ----------
export type JobKind = 'command-candidate' | 'question-region' | 'context' | 'background-index';
const PRIORITY: Readonly<Record<JobKind, number>> = { 'command-candidate': 3, 'question-region': 2, context: 1, 'background-index': 0 };
export interface Job { readonly id: string; readonly kind: JobKind; readonly lockCandidate?: boolean }
export interface QueueState {
  readonly jobs: readonly Job[]; readonly rejected: readonly string[]; readonly evicted: readonly string[];
  /** Set (and kept) once a lock candidate arrives at the hard limit: the caller blocks the AI at once, as for a LOCK AI. */
  readonly failClosedLock?: boolean;
}

/** Hard limit on queued jobs. Lock candidates may exceed `capacity`, never this (R8.5, Agent 6 S6-H05). */
export const QUEUE_HARD_LIMIT = 256;

/**
 * Bounded queue. When full, a new job evicts the lowest-priority queued job only if the new job has strictly higher
 * priority; otherwise the new job is rejected (and the caller marks coverage incomplete). A plausible LOCK candidate is
 * never rejected or evicted: if the queue is full, capacity is exceeded rather than drop a lock, up to
 * QUEUE_HARD_LIMIT. Beyond that the queue fails closed (`failClosedLock`): malformed input cannot grow it without bound,
 * and the lock is not lost.
 */
export function enqueue(q: QueueState, job: Job, capacity: number): QueueState {
  if (job.lockCandidate && q.jobs.length >= Math.max(capacity, QUEUE_HARD_LIMIT)) return { ...q, failClosedLock: true };
  if (q.jobs.length < capacity || job.lockCandidate) return { ...q, jobs: [...q.jobs, job] };
  let victim = -1;
  q.jobs.forEach((j, i) => { if (!j.lockCandidate && (victim < 0 || PRIORITY[j.kind] < PRIORITY[q.jobs[victim]!.kind])) victim = i; });
  if (victim >= 0 && PRIORITY[q.jobs[victim]!.kind] < PRIORITY[job.kind]) {
    return { ...q, jobs: [...q.jobs.slice(0, victim), ...q.jobs.slice(victim + 1), job], evicted: [...q.evicted, q.jobs[victim]!.id] };
  }
  return { ...q, rejected: [...q.rejected, job.id] };
}

// ---------- sequential model switching ----------
export type Step = { readonly op: 'load'; readonly model: string; readonly mb: number } | { readonly op: 'unload'; readonly model: string; readonly residualMb: number } | { readonly op: 'infer'; readonly model: string };
export interface SwitchCheck { readonly ok: boolean; readonly problems: readonly string[]; readonly peakResidentMb: number }

/**
 * Validates a planned sequence: one model resident at a time (R8.4: no co-residency option); inference only on a loaded
 * model; every unload leaves ≤ 50 MB residual (Agent 7 RR-5); the plan ends with nothing loaded.
 */
export function checkSwitchPlan(steps: readonly Step[], maxResidualMb = 50): SwitchCheck {
  const loaded = new Map<string, number>();
  const problems: string[] = [];
  let residual = 0, peak = 0;
  steps.forEach((s, i) => {
    if (s.op === 'load') {
      if (loaded.has(s.model)) problems.push(`step ${i}: ${s.model} already loaded`);
      if (loaded.size > 0) problems.push(`step ${i}: loading ${s.model} while ${[...loaded.keys()].join(', ')} resident`);
      loaded.set(s.model, s.mb);
    } else if (s.op === 'unload') {
      if (!loaded.has(s.model)) problems.push(`step ${i}: unloading ${s.model}, which is not loaded`);
      loaded.delete(s.model);
      if (s.residualMb > maxResidualMb) problems.push(`step ${i}: residual ${s.residualMb} MB after unloading ${s.model}`);
      residual += Math.max(0, s.residualMb);
    } else if (!loaded.has(s.model)) problems.push(`step ${i}: inference on ${s.model}, which is not loaded`);
    peak = Math.max(peak, residual + [...loaded.values()].reduce((a, b) => a + b, 0));
  });
  if (loaded.size > 0) problems.push(`plan ends with ${[...loaded.keys()].join(', ')} still loaded`);
  return { ok: problems.length === 0, problems, peakResidentMb: peak };
}

// ---------- after a failure ----------
export type RecoveryAction = 'stop-run-await-owner';
/**
 * R8.4: NO automatic retry after a resource failure (the R8.3 "retry once smaller" is withdrawn). EVERY failure stops
 * the run and waits for the owner, including a timeout: a timeout is a hang, i.e. instability under the owner's rules
 * (Agent 6 S6-H02; the earlier "skip the region and continue" is withdrawn). Pages not processed are reported as
 * incomplete coverage. Any rerun is a new, owner-started run.
 */
export function recoveryAfterFailure(_kind: 'oom' | 'timeout' | 'helper-crash' | 'instability'): RecoveryAction {
  return 'stop-run-await-owner';
}

// ---------- model-specific requirements (kept separate from the general floor) ----------
export interface ModelRequirement {
  readonly model: string;
  /** Stated working-set requirement in MB, or null when unknown (then no run may start). */
  readonly requirementMb: number | null;
  readonly basis: 'measured-authorized' | 'published-estimate' | 'unknown';
}
/** Whether the general floor could even be relevant: an unknown or higher model requirement always dominates. */
export function effectiveFloor(req: ModelRequirement | null): number | null {
  if (req === null) return RAM.OWNER_FLOOR;
  if (req.requirementMb === null || req.basis === 'unknown') return null;
  return Math.max(RAM.OWNER_FLOOR, req.requirementMb);
}
