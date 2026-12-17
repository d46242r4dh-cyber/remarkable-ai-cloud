// Agent 7 Windows integration readiness: the lightweight telemetry and acceptance ADAPTERS that
// docs/agent7/RT-WINDOWS-ACCEPTANCE.md §1 requires of the production composition root. Nothing here runs a
// Windows tool, spawns a process, touches the tablet or loads a model: process launch is INJECTED (Agent 6 reviews
// the child_process boundary; Agent 1's root owns it), and every function is testable with synthetic input.
//
//   X-1  createRunRecorder(): one sanitized run record per job from the governor's records and readings, plus a
//        JSONL line writer with a field whitelist (no notebook content, no paths, no device identifiers).
//   X-2  createTypeperfStream(): a long-lived `typeperf -si 1` stream parsed incrementally into a governor
//        ReadingSource. A stale, missing, partial or unparseable reading counts as NOT settled (fail closed).
//   X-7  acceptanceArgs(): the strictness-only hook (can only RAISE the floor or a stage peak) and the observation
//        window argument (W-A1(c): below 30 s is refused, never shortened); stopTrigger() for W-A3.
//   X-5  startupChecks() + requireSolverLimits(): solver threads are REFUSED (OD-T1-L) when Agent 3's per-thread heap
//        limit is not in force, e.g. when the process carries
//        --max-old-space-size (measured, 3609e38): recorded, and W-A4 cannot pass without it.
//   Gates: gateWA1a/b, gateWA2, gateWA3, gateWA9 read a run record and return pass/fail with reasons. They do not
//        decide anything at run time; they make the owner's acceptance mechanical and identical on every run.
import { POLICY, envLabel } from '../lib/resourcePolicy.ts';
import { ResourceRefusal, type Governor, type GovernorRecord, type StageRecord, type StateRecord } from './governor.ts';
import type { Reading, ReadingSource } from './memoryMonitor.ts';
import { heapLimitProbe, limitsReadout, processHasHeapFlag, PROBE_PEAK_MB, type HeapLimitProbe, type ThreadLimits } from './heapLimitProbe.ts';

// ---------------------------------------------------------------------------------------------------------------
// X-1 run record
// ---------------------------------------------------------------------------------------------------------------
export const STAGE_NAMES = Object.freeze(['recognition', 'reasoning', 'model', 'render', 'delivery'] as const);
export interface RunStage {
  readonly stage: string;
  readonly declaredPeakMB: number;
  readonly requiredMB: number;
  readonly outcome: StageRecord['outcome'];
  readonly refusal: string | null;
  readonly reason: string | null;
  readonly startMs: number;
  readonly ms: number;
  readonly availableAtStartMB: number | null;
  readonly minAvailableMB: number | null;
  readonly released: readonly { readonly name: string; readonly kind: string; readonly ok: boolean; readonly ms: number; readonly detail: string | null }[];
  readonly retries: 0;
}
export interface RunRecord {
  readonly v: 1;
  readonly job: string;
  readonly evidence: string;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly env: ReturnType<typeof envLabel>;
  readonly policy: { readonly floorMB: number; readonly windowS: number; readonly sampleMs: number; readonly automaticRetries: 0 };
  /** Readings observed since the job began, including the window before the first stage (preflight). */
  readonly readings: {
    readonly n: number; readonly invalid: number; readonly minAvailableMB: number | null; readonly maxAvailableMB: number | null;
    readonly pagingKind: 'rate' | 'cumulative' | 'unmeasured' | 'mixed'; readonly pagingMax: number | null; readonly pagingNonZero: number;
    /** Readings per kind ('unmeasured' includes invalid readings). */
    readonly rate: number; readonly cumulative: number; readonly unmeasured: number;
  };
  readonly pagingUnobservedAck: boolean;
  readonly strictness: StageRecord['strictness'];
  readonly stages: readonly RunStage[];
  readonly states: readonly { readonly from: string; readonly to: string; readonly reason: string; readonly atMs: number }[];
  readonly startup: StartupChecks | null;
  readonly process: { readonly cpuUserMs: number; readonly cpuSystemMs: number; readonly rssMB: number };
  readonly retries: 0;
}

/** Strings in a record come from the governor and ports; this still strips anything path-like or long. */
export function clean(s: unknown, max = 200): string {
  return String(s ?? '').replace(/[A-Za-z]:\\[^\s"']*/g, '<path>').replace(/(?:\/[\w.-]+){2,}/g, '<path>').replace(/[\u0000-\u001f]/g, ' ').slice(0, max);
}
const job = (s: string) => { if (!/^[a-z0-9-]{1,40}$/.test(s)) throw new Error('job id must match ^[a-z0-9-]{1,40}$'); return s; };

export interface RunRecorder {
  /** Wraps the governor's reading source so the record sees every reading. */
  wrap(source: ReadingSource): ReadingSource;
  /** Pass as (or call from) the governor's onRecord. */
  onRecord(r: GovernorRecord): void;
  finish(o?: { startup?: StartupChecks | null }): RunRecord;
}
export function createRunRecorder(o: { job: string; pagingUnobservedAck?: boolean; now?: () => number; evidence?: string }): RunRecorder {
  const id = job(o.job);
  const now = o.now ?? (() => performance.now());
  const t0 = now(), startedAt = new Date().toISOString(), cpu0 = process.cpuUsage();
  const stages: RunStage[] = [], states: RunRecord['states'][number][] = [];
  let n = 0, invalid = 0, minA: number | null = null, maxA: number | null = null, pagingMax: number | null = null, pagingNonZero = 0;
  const kinds = new Set<string>();
  const perKind = { rate: 0, cumulative: 0, unmeasured: 0 };
  let prev: Reading | null = null, strictness: StageRecord['strictness'] = null;
  function see(r: Reading) {
    n++;
    if (!r || !Number.isFinite(r.availableMB)) { invalid++; kinds.add('unmeasured'); perKind.unmeasured++; prev = null; return; }
    minA = minA === null ? r.availableMB : Math.min(minA, r.availableMB);
    maxA = maxA === null ? r.availableMB : Math.max(maxA, r.availableMB);
    if (r.paging === null) { kinds.add('unmeasured'); perKind.unmeasured++; prev = r; return; }
    kinds.add(r.paging.kind); perKind[r.paging.kind]++;
    const v = r.paging.kind === 'rate' ? r.paging.in : prev?.paging?.kind === 'cumulative' ? r.paging.in - prev.paging.in + r.paging.out - prev.paging.out : 0;
    pagingMax = pagingMax === null ? v : Math.max(pagingMax, v);
    if (v > 0) pagingNonZero++;
    prev = r;
  }
  return {
    wrap(source) {
      return async () => {
        let r: Reading;
        try { r = await source(); } catch (e) { see({ availableMB: NaN, paging: null }); throw e; }
        see(r); // running aggregates only: memory does not grow with the length of a job
        return r;
      };
    },
    onRecord(r) {
      const at = now() - t0;
      if (r.t === 'state') { const s = r as StateRecord; states.push({ from: s.from, to: s.to, reason: clean(s.reason), atMs: Math.round(at) }); return; }
      const s = r as StageRecord;
      strictness = s.strictness;
      stages.push({
        stage: (STAGE_NAMES as readonly string[]).includes(s.stage) ? s.stage : clean(s.stage, 40), declaredPeakMB: s.declaredPeakMB, requiredMB: s.requiredMB,
        outcome: s.outcome, refusal: s.refusal ?? null, reason: s.reason === undefined ? null : clean(s.reason),
        startMs: Math.round(at - s.ms), ms: s.ms, availableAtStartMB: s.availableAtStartMB, minAvailableMB: s.minAvailableMB,
        released: s.released.map((x) => ({ name: clean(x.name, 40), kind: x.kind, ok: x.ok, ms: x.ms, detail: x.detail === undefined ? null : clean(x.detail) })),
        retries: 0,
      });
    },
    finish(f = {}) {
      const c = process.cpuUsage(cpu0);
      const k = [...kinds];
      return {
        v: 1, job: id, evidence: o.evidence ?? 'unlabelled', startedAt, endedAt: new Date().toISOString(), env: envLabel(),
        policy: { floorMB: POLICY.floorMB, windowS: POLICY.settleSeconds, sampleMs: POLICY.sampleMs, automaticRetries: 0 },
        readings: { n, invalid, minAvailableMB: minA, maxAvailableMB: maxA, pagingKind: (k.length === 1 ? k[0] : k.length === 0 ? 'unmeasured' : 'mixed') as RunRecord['readings']['pagingKind'], pagingMax, pagingNonZero, ...perKind },
        pagingUnobservedAck: o.pagingUnobservedAck === true, strictness, stages, states, startup: f.startup ?? null,
        process: { cpuUserMs: Math.round(c.user / 1000), cpuSystemMs: Math.round(c.system / 1000), rssMB: Math.round(process.memoryUsage().rss / 1048576) },
        retries: 0,
      };
    },
  };
}

/** One JSON line per run record, through a whitelist of fields (anything else a caller adds is dropped). */
export function runRecordLine(r: RunRecord): string {
  const keep: (keyof RunRecord)[] = ['v', 'job', 'evidence', 'startedAt', 'endedAt', 'env', 'policy', 'readings', 'pagingUnobservedAck', 'strictness', 'stages', 'states', 'startup', 'process', 'retries'];
  const line = JSON.stringify(Object.fromEntries(keep.map((k) => [k, r[k]])));
  if (line.length > 256_000) throw new Error('run record too large');
  return line + '\n';
}

// ---------------------------------------------------------------------------------------------------------------
// X-2 Windows paging source: a long-lived `typeperf -si 1` stream (NOT executed here)
// ---------------------------------------------------------------------------------------------------------------
/** Arguments for the stream form; the process is started by the root (Agent 1) after Agent 6's review. */
export const TYPEPERF_STREAM_ARGS: readonly string[] = Object.freeze(['\\Memory\\Available MBytes', '\\Memory\\Pages Input/sec', '-si', '1']);
const MAX_LINE = 512;
export interface TypeperfStream {
  /** Feed stdout bytes (decoded text) as they arrive; partial lines are buffered (bounded). */
  push(chunk: string): void;
  /** The process ended (any reason): every later reading is unmeasured. */
  end(): void;
  readonly source: ReadingSource;
  stats(): { lines: number; samples: number; rejected: number; headerOk: boolean; ended: boolean; lastAgeMs: number | null };
}
/**
 * A reading older than `staleMs` (default 2.5 s: 2.5 samples at 1 Hz) or before a valid header is NOT a measurement:
 * the source then returns { availableMB: NaN, paging: null }, which the governor treats as not settled (and as a
 * stop during a stage). The header must name the two English counters; a localized Windows that prints other names
 * is rejected (fail closed) rather than guessed.
 */
export function createTypeperfStream(o: { now?: () => number; staleMs?: number } = {}): TypeperfStream {
  const now = o.now ?? (() => performance.now());
  const staleMs = o.staleMs ?? 2_500;
  let buf = '', headerOk = false, ended = false, lines = 0, samples = 0, rejected = 0;
  let last: { r: Reading; at: number } | null = null;
  const fields = (l: string) => l.split('","').map((s) => s.replace(/^"|"$/g, ''));
  function line(l: string) {
    lines++;
    const t = l.trim();
    if (!t.startsWith('"')) return; // blank lines, "Exiting, please wait..." and similar
    const f = fields(t);
    if (f.length !== 3) { rejected++; return; }
    if (!headerOk || /PDH-CSV/i.test(f[0]!)) {
      headerOk = /Available MBytes$/i.test(f[1]!) && /Pages Input\/sec$/i.test(f[2]!);
      if (!headerOk) rejected++;
      return;
    }
    const a = Number(f[1]), p = Number(f[2]);
    if (f[1]!.trim() === '' || f[2]!.trim() === '' || !Number.isFinite(a) || !Number.isFinite(p) || a < 0 || p < 0) { rejected++; last = null; return; }
    samples++;
    last = { r: { availableMB: Math.round(a), paging: { in: p, out: 0, kind: 'rate' } }, at: now() };
  }
  return {
    push(chunk) {
      if (ended) return;
      buf += chunk;
      let i: number;
      while ((i = buf.search(/\r?\n/)) >= 0) { line(buf.slice(0, i)); buf = buf.slice(buf[i] === '\r' ? i + 2 : i + 1); }
      if (buf.length > MAX_LINE) { buf = ''; rejected++; }
    },
    end() { ended = true; last = null; },
    source: () => (ended || last === null || now() - last.at > staleMs ? { availableMB: NaN, paging: null } : last.r),
    stats: () => ({ lines, samples, rejected, headerOk, ended, lastAgeMs: last === null ? null : Math.round(now() - last.at) }),
  };
}

/** The process boundary, injected: Agent 1's root supplies it after Agent 6's review. Nothing here spawns. */
export interface StreamProcess { onStdout(f: (text: string) => void): void; onExit(f: () => void): void; kill(): void }
export function typeperfSource(start: (args: readonly string[]) => StreamProcess, o: { now?: () => number; staleMs?: number } = {}) {
  const s = createTypeperfStream(o);
  const p = start(TYPEPERF_STREAM_ARGS);
  p.onStdout((t) => s.push(t));
  p.onExit(() => s.end());
  return { source: s.source, stats: s.stats, close() { s.end(); p.kill(); } };
}

// ---------------------------------------------------------------------------------------------------------------
// X-7 strictness hook and window argument (W-A1(b), W-A1(c), W-A3)
// ---------------------------------------------------------------------------------------------------------------
export interface AcceptanceArgs { readonly windowMs: number; readonly strictness: { extraFloorMB: number; peakOverrideMB: number | null } | null }
/**
 *   --window-s=N            N >= 30 (the owner's observation is a minimum: shorter is REFUSED, W-A1(c))
 *   --accept-extra-floor-mb=N, --accept-peak-mb=N   N >= 0; they can only raise requirements (W-A1(b), W-A3)
 * Anything else that would lower a requirement does not exist as an option.
 */
export function acceptanceArgs(args: readonly string[]): AcceptanceArgs {
  const get = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  const int = (k: string, min: number, max: number) => {
    const v = get(k); if (v === undefined) return undefined;
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) throw new RangeError(`--${k} must be an integer ${min}..${max}`);
    return n;
  };
  const w = int('window-s', POLICY.settleSeconds, 600);
  const extra = int('accept-extra-floor-mb', 0, 64_000);
  const peak = int('accept-peak-mb', 0, 64_000);
  return {
    windowMs: (w ?? POLICY.settleSeconds) * 1000,
    strictness: extra === undefined && peak === undefined ? null : { extraFloorMB: extra ?? 0, peakOverrideMB: peak ?? null },
  };
}
/** W-A3 operator trigger: raise the floor just above the current reading. No memory pressure is created. */
export function stopTrigger(gov: Governor, currentAvailableMB: number): { extraFloorMB: number } {
  if (!Number.isFinite(currentAvailableMB)) throw new RangeError('no current reading');
  const extraFloorMB = Math.max(0, Math.ceil(currentAvailableMB - POLICY.floorMB) + 1);
  gov.setStrictness({ extraFloorMB });
  return { extraFloorMB };
}

// ---------------------------------------------------------------------------------------------------------------
// X-5 startup checks
// ---------------------------------------------------------------------------------------------------------------
export interface StartupChecks { readonly processHeapFlag: boolean; readonly solverHeap: HeapLimitProbe | null; readonly findings: readonly string[]; readonly ok: boolean }
/** Thrown by requireSolverLimits(): solver threads must not start in this process (Agent 6 OD-T1-L). */
export class StartupRefusal extends Error {
  override readonly name = 'StartupRefusal';
  readonly findings: readonly string[];
  constructor(findings: readonly string[]) { super(`solver threads refused: ${findings.join('; ')}`); this.findings = findings; }
}
/**
 * Agent 6 OD-T1-L: where solver threads rely on worker resourceLimits, a process whose heap setting disables them
 * (or whose limit cannot be confirmed) must REFUSE to start solver threads, not merely record it. The root calls
 * this before createIsolatedSolvers; there is no override.
 */
export function requireSolverLimits(c: StartupChecks): void { if (!c.ok) throw new StartupRefusal(c.findings); }
/** Records whether Agent 3's per-thread limit (declared 256 MB) is enforced in THIS process. Spawns one tiny thread. */
/**
 * Findings for the limits the root passes to solver threads (Agent 6 OD-T1 condition 3, Agent 5 V-A7-1): an old
 * AND an explicit young generation, and old + young + stack within the declared reasoning peak.
 */
export function solverLimitFindings(l: Partial<ThreadLimits> | undefined, declaredPeakMB = 256): string[] {
  const f: string[] = [];
  if (l?.maxOldGenerationSizeMb === undefined) f.push('solver threads have no old-generation limit');
  if (l?.maxYoungGenerationSizeMb === undefined) f.push('solver threads have no explicit young-generation limit (default 48 MB on Node 22, 192 MB on Node 24)');
  const total = (l?.maxOldGenerationSizeMb ?? 0) + (l?.maxYoungGenerationSizeMb ?? 0) + (l?.stackSizeMb ?? 4);
  if (f.length === 0 && total > declaredPeakMB) f.push(`solver thread limits ${total} MB exceed the declared reasoning peak ${declaredPeakMB} MB`);
  return f;
}
/**
 * Agent 6 OD-T1-P: the allocation probe can retain up to PROBE_CAP_MB, so it is an intensive step. It is skipped
 * when the heap flag alone already refuses solver threads, and, given the governor, it runs as an admitted stage
 * (peak PROBE_PEAK_MB) like any other; without a governor it is not run and solver threads are refused. A refusal is
 * a finding: fail closed, no retry. The root calls this once the
 * governor is ready. `heapFlag` is injectable for tests only.
 */
export async function startupChecks(o: { solverHeapMB?: number; probe?: (mb: number) => Promise<HeapLimitProbe>; solverLimits?: Partial<ThreadLimits>; gov?: Governor; heapFlag?: boolean; readout?: (l: ThreadLimits) => Promise<number> } = {}): Promise<StartupChecks> {
  const flag = o.heapFlag ?? processHasHeapFlag();
  let solverHeap: HeapLimitProbe | null = null;
  const findings: string[] = [];
  // Agent 5 U-H1: enforcement is decided by a bounded allocation probe (32 MB request, 160 MB cap), not by
  // heap_size_limit, whose overhead differs by Node version (+48 MB on 22, +192 MB on 24 for an enforced limit).
  if (flag) findings.push('the process sets --max-old-space-size or --max-heap-size (command line or NODE_OPTIONS): worker heap limits are ignored');
  else {
    // Agent 6 OD-T1-Y: with solverLimits, a thread started with exactly those limits must read old + young. A
    // process-wide --max-semi-space-size overrides the young generation (the allocation probe cannot see it: the
    // old generation still bounds retained data). Run in the same admitted stage; no allocation.
    const l = o.solverLimits;
    const readable = l !== undefined && solverLimitFindings(l).length === 0;
    let readMB: number | 'failed' | null = null;
    const run = async () => {
      const h = await (o.probe ?? heapLimitProbe)(o.solverHeapMB ?? 256);
      if (readable) { try { readMB = await (o.readout ?? limitsReadout)(l as ThreadLimits); } catch { readMB = 'failed'; } }
      return h;
    };
    // Agent 6: the governor is required, not optional. Without one, the probe (an intensive step) is not run and
    // solver threads are refused: a root cannot reach an ungoverned probe by leaving `gov` out.
    if (o.gov === undefined) findings.push('no governor given: the startup probe is an intensive step and was not run');
    else {
      try { solverHeap = await o.gov.stage('startup-probe', { peakMB: PROBE_PEAK_MB }, run); }
      catch (e) { findings.push(e instanceof ResourceRefusal ? `solver heap limit probe not admitted (${e.message})` : 'solver heap limit could not be probed'); }
    }
    const want = readable ? l!.maxOldGenerationSizeMb! + l!.maxYoungGenerationSizeMb! : 0;
    if (readMB === 'failed') findings.push('solver thread limits could not be read');
    else if (typeof readMB === 'number' && readMB > want) findings.push(`a solver thread with old ${l!.maxOldGenerationSizeMb} + young ${l!.maxYoungGenerationSizeMb} MB reads a ${readMB} MB heap limit: a process-wide V8 setting (e.g. --max-semi-space-size) overrides the thread limits`);
  }
  if (solverHeap !== null && !solverHeap.enforced) findings.push(`solver thread heap limit not enforced (a ${solverHeap.requestedMB} MB thread retained ${solverHeap.reachedMB ?? '?'} MB without running out of memory; heap_size_limit ${solverHeap.effectiveMB} MB)`);
  if ('solverLimits' in o) findings.push(...solverLimitFindings(o.solverLimits));
  return { processHeapFlag: flag, solverHeap, findings, ok: findings.length === 0 && !flag && solverHeap?.enforced === true };
}

// ---------------------------------------------------------------------------------------------------------------
// Gates (pure): pass/fail of RT-WINDOWS-ACCEPTANCE steps from run records
// ---------------------------------------------------------------------------------------------------------------
export interface Gate { readonly step: string; readonly pass: boolean; readonly failures: readonly string[] }
const gate = (step: string, failures: string[]): Gate => ({ step, pass: failures.length === 0, failures });
const started = (s: RunStage) => s.outcome !== 'refused';

/** W-A1(a): 30 or more readings with paging measured as a rate, the first stage admitted. */
export function gateWA1a(r: RunRecord): Gate {
  const f: string[] = [];
  // 30 s at 1 Hz of readings with paging measured as a Windows rate (a reading before the first counter row is
  // recorded as unmeasured; the governor's own window already required 30 s of good readings to admit).
  if (r.readings.rate < POLICY.settleSeconds) f.push(`${r.readings.rate} measured-rate readings < ${POLICY.settleSeconds}`);
  if (r.readings.cumulative > 0) f.push('cumulative paging readings: not the Windows rate source');
  if (r.pagingUnobservedAck) f.push('paging acknowledgement used: not a measurement');
  if (r.stages.length === 0 || !started(r.stages[0]!)) f.push('first stage not admitted');
  if (r.stages.some((s) => s.retries !== 0)) f.push('retries recorded');
  return gate('W-A1(a)', f);
}
/** W-A1(b): with the strictness hook, refused before ANY stage starts, with a reason; no retry. */
export function gateWA1b(r: RunRecord): Gate {
  const f: string[] = [];
  if (r.strictness === null) f.push('strictness hook not recorded');
  if (r.stages.length === 0) f.push('no admission decision recorded');
  if (r.stages.some(started)) f.push(`a stage started: ${r.stages.filter(started).map((s) => s.stage).join(', ')}`);
  if (r.stages.some((s) => s.outcome === 'refused' && (s.reason === null || s.reason === ''))) f.push('refusal without a reason');
  const names = r.stages.map((s) => s.stage);
  if (new Set(names).size !== names.length) f.push('a stage was attempted twice (retry)');
  return gate('W-A1(b)', f);
}
/** W-A2: root readings against Get-Counter, paired per second. */
export function gateWA2(root: readonly Reading[], counter: readonly { availableMB: number; pagesInPerSec: number }[], cost: { cpuPercent: number; workingSetMB: number }): Gate {
  const f: string[] = [];
  if (root.length === 0 || root.length !== counter.length) f.push(`unpaired series (${root.length} vs ${counter.length})`);
  root.forEach((r, i) => {
    const c = counter[i]; if (c === undefined) return;
    if (!Number.isFinite(r.availableMB) || r.paging === null) { f.push(`#${i} root reading not measured`); return; }
    if (Math.abs(r.availableMB - c.availableMB) > 50) f.push(`#${i} available differs by ${Math.round(Math.abs(r.availableMB - c.availableMB))} MB`);
    if ((r.paging.in > 0) !== (c.pagesInPerSec > 0)) f.push(`#${i} paging zero/non-zero disagrees`);
  });
  if (cost.cpuPercent > 1) f.push(`monitor CPU ${cost.cpuPercent}% > 1%`);
  if (cost.workingSetMB > 15) f.push(`monitor working set ${cost.workingSetMB} MB > 15 MB`);
  return gate('W-A2', f.slice(0, 20));
}
/** W-A3: the stage is stopped within 2 sampling intervals + 250 ms of the trigger; cleanup confirmed; nothing later starts. */
export function gateWA3(r: RunRecord, triggerAtMs: number, intervalMs: number = POLICY.sampleMs): Gate {
  const f: string[] = [];
  const i = r.stages.findIndex(started);
  const s = r.stages[i];
  if (s === undefined) return gate('W-A3', ['no stage started']);
  if (s.outcome !== 'resource-stop') f.push(`first stage outcome ${s.outcome}, not resource-stop`);
  if (s.reason === null) f.push('stop without a reason');
  const latency = s.startMs + s.ms - triggerAtMs;
  if (!(latency <= 2 * intervalMs + 250)) f.push(`stopped ${Math.round(latency)} ms after the trigger > ${2 * intervalMs + 250} ms`);
  if (s.released.some((x) => !x.ok)) f.push('stage cleanup not confirmed');
  const later = r.stages.slice(i + 1);
  if (later.some(started)) f.push('a later stage started');
  if (r.stages.some((x) => x.retries !== 0)) f.push('retries recorded');
  return gate('W-A3', f);
}
/** W-A9: ten jobs complete, or the first resource stop ends the series with nothing started afterwards. */
export function gateWA9(runs: readonly RunRecord[], startAvailableMB: number, endAvailableMB: number, expected = 10): Gate {
  const f: string[] = [];
  const stopAt = runs.findIndex((r) => r.stages.some((s) => s.outcome === 'resource-stop'));
  if (stopAt === -1) {
    if (runs.length !== expected) f.push(`${runs.length} of ${expected} jobs recorded`);
    runs.forEach((r, i) => { if (r.stages.some((s) => s.outcome === 'failed')) f.push(`job ${i + 1} has a failed stage`); });
  } else if (runs.slice(stopAt + 1).some((r) => r.stages.some(started))) f.push(`a job started after the resource stop in job ${stopAt + 1} (retry)`);
  if (Math.abs(endAvailableMB - startAvailableMB) > 50) f.push(`available memory moved ${Math.round(endAvailableMB - startAvailableMB)} MB over the series`);
  return gate('W-A9', f);
}
/** W-A4 precondition from the startup checks (the per-thread limit must be in force). */
export function gateWA4Startup(c: StartupChecks): Gate {
  return gate('W-A4 (startup)', c.ok ? [] : [...c.findings]);
}
