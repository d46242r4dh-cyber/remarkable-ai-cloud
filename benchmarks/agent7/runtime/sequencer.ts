// Agent 7 runtime: sequential workload execution under the owner's resource policy.
//
//   - one stage at a time, in order; never two heavy stages together;
//   - before each stage: available >= 300 MB floor + the stage's declared peak (the run itself begins with the
//     30 s stability preflight, which the caller performs once and passes in as `admitted`);
//   - during each stage: the continuous monitor (memoryMonitor.ts) aborts the stage below the floor or on paging;
//   - after each stage: its cleanup runs ALWAYS (success, failure, cancellation, resource stop);
//   - a resource stop or a failure ends the run; there is NO automatic retry; later stages are not started;
//   - optional stages (e.g. local AI reasoning) can be skipped instead of stopping the run, when the caller
//     marks them `skipWhenNoRoom` (Level 3 deterministic fallback, pending owner decision K-D1).
// Independently testable: the reading source and the stages are injected.
import { POLICY, type PreflightResult } from '../lib/resourcePolicy.ts';
import { startMonitor, type ReadingSource } from './memoryMonitor.ts';

export interface Stage<C> {
  readonly name: string;
  /** Declared peak (MB) of this stage: what it may add on top of the current usage. */
  readonly declaredPeakMB: number;
  readonly run: (ctx: C, signal: AbortSignal) => Promise<C>;
  /** Releases whatever the stage holds (unload a model, kill a process). Always awaited; must not throw. */
  readonly cleanup?: (ctx: C) => Promise<void>;
  /** If there is not enough memory to start, skip this stage (reported) instead of ending the run. */
  readonly skipWhenNoRoom?: boolean;
}

export type StageOutcome = 'done' | 'skipped-no-room' | 'refused-no-room' | 'resource-stop' | 'cancelled' | 'failed' | 'not-started';
export interface StageReport { readonly name: string; readonly outcome: StageOutcome; readonly ms: number; readonly availableAtStartMB: number | null; readonly minAvailableMB: number | null; readonly detail?: string }
export interface RunReport<C> { readonly ok: boolean; readonly ctx: C; readonly stages: readonly StageReport[]; readonly retries: 0 }

export interface SequenceOptions {
  readonly source: ReadingSource;
  /** The run's preflight result (30 s window). A run that was not admitted never starts a stage. */
  readonly admitted: Pick<PreflightResult, 'ok' | 'reason' | 'pagingUnobservedAck'>;
  readonly signal?: AbortSignal;
  readonly floorMB?: number;
  readonly monitorIntervalMs?: number;
}

export async function runSequence<C>(stages: readonly Stage<C>[], initial: C, o: SequenceOptions): Promise<RunReport<C>> {
  const floor = o.floorMB ?? POLICY.floorMB;
  const reports: StageReport[] = [];
  let ctx = initial;
  const rest = (from: number, why: string) => { for (const s of stages.slice(from)) reports.push({ name: s.name, outcome: 'not-started', ms: 0, availableAtStartMB: null, minAvailableMB: null, detail: why }); };
  if (!o.admitted.ok) { rest(0, `run not admitted: ${o.admitted.reason}`); return { ok: false, ctx, stages: reports, retries: 0 }; }
  for (let i = 0; i < stages.length; i++) {
    const s = stages[i]!;
    if (o.signal?.aborted) { rest(i, 'cancelled before start'); return { ok: false, ctx, stages: reports, retries: 0 }; }
    const now = await o.source();
    const need = floor + Math.max(0, s.declaredPeakMB);
    if (!(now.availableMB >= need)) {
      const detail = `available ${now.availableMB} MB < ${need} MB (floor ${floor} + declared ${s.declaredPeakMB})`;
      if (s.skipWhenNoRoom) { reports.push({ name: s.name, outcome: 'skipped-no-room', ms: 0, availableAtStartMB: now.availableMB, minAvailableMB: null, detail }); continue; }
      reports.push({ name: s.name, outcome: 'refused-no-room', ms: 0, availableAtStartMB: now.availableMB, minAvailableMB: null, detail });
      rest(i + 1, 'run stopped'); return { ok: false, ctx, stages: reports, retries: 0 };
    }
    const mon = startMonitor({ source: o.source, floorMB: floor, intervalMs: o.monitorIntervalMs, pagingUnobservedAck: o.admitted.pagingUnobservedAck });
    const combined = o.signal ? AbortSignal.any([o.signal, mon.signal]) : mon.signal;
    const t0 = performance.now();
    let outcome: StageOutcome = 'done', detail: string | undefined;
    try {
      // Race the stage against the abort so a stage that ignores its signal cannot hold the run; its cleanup
      // still runs below and must release what the stage holds (kill a process, unload a model).
      ctx = await Promise.race([
        s.run(ctx, combined),
        new Promise<never>((_, reject) => { if (combined.aborted) reject(combined.reason); combined.addEventListener('abort', () => reject(combined.reason), { once: true }); }),
      ]);
    } catch (e) {
      if (mon.stopped !== null) { outcome = 'resource-stop'; detail = mon.stopped.reason; }
      else if (o.signal?.aborted) { outcome = 'cancelled'; detail = 'caller cancelled'; }
      else { outcome = 'failed'; detail = String((e as Error)?.name ?? 'Error'); }
    } finally {
      mon.close();
      if (s.cleanup) { try { await s.cleanup(ctx); } catch { detail = `${detail ?? ''}${detail ? '; ' : ''}cleanup failed`; } }
    }
    reports.push({ name: s.name, outcome, ms: Math.round((performance.now() - t0) * 10) / 10, availableAtStartMB: now.availableMB, minAvailableMB: Number.isFinite(mon.minAvailableMB) ? mon.minAvailableMB : null, detail });
    if (outcome !== 'done') { rest(i + 1, 'run stopped'); return { ok: false, ctx, stages: reports, retries: 0 }; }
  }
  return { ok: true, ctx, stages: reports, retries: 0 };
}
