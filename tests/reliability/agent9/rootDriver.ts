// Agent 9 R9.6 G: a TEST-ONLY driver that runs the components the way Agent 2's integration guide
// (docs/agent2/INTEGRATION.md §1) says the application composition root must. It is NOT a production root,
// is never imported by src/, and makes no claim about how Agent 1 will build one. It exists so reliability
// tests exercise the documented production order instead of calling flow.handle by hand.
//
// What it does, step by step (each step is the real component; the driver only sequences them):
//   startup: engine.recover() THEN delivery.deliverPending()          (INTEGRATION.md §1 "On startup")
//   tick:    device.pollChanges()                                     (contract DeviceClient; mock device)
//            for each changed notebook: engine.scope() gate → full exportPages() → flow.handle()
//            delivery.deliverPending()
//            A1 nextPoll(state, ok|failed) gives the next delay       (src/pipeline/changeDetection.ts, REAL)
//
// The one behaviour the guide does not specify, and which this driver therefore makes EXPLICIT and
// configurable, is what happens to a change event that pollChanges already reported when the export or
// handling then fails. `carryOver: true` (default) keeps the notebook pending until handled; `false` drops it.
// root6.test.ts shows why the root needs the first (R96-RELIABILITY.md §10).
import type { NotebookHandle } from '../../../src/contracts/index.ts';
import { live } from './support.ts';

export interface RootDriverOptions {
  /** Keep a reported notebook pending until it is handled successfully (default true). */
  readonly carryOver?: boolean;
}

export interface TickReport {
  readonly outcome: 'ok' | 'failed';
  readonly delayMs: number | null;
  readonly exported: readonly NotebookHandle[];
  readonly errors: readonly string[];
}

const codeOf = (e: unknown) => String((e as { code?: unknown })?.code ?? (e as Error)?.name ?? 'error');

/** `h` is the Agent 9 harness (harness.ts); `CD` is Agent 1's changeDetection module. */
export function rootDriver(h: any, CD: any, o: RootDriverOptions = {}) {
  const carryOver = o.carryOver !== false;
  let poll = CD.INITIAL_POLL_STATE;
  const pending = new Set<NotebookHandle>();
  const ticks: TickReport[] = [];

  return {
    pending, ticks,
    get pollState() { return poll; },

    /** INTEGRATION.md §1: recover first, then deliver what was composed before the restart. */
    async startup(signal: AbortSignal = live()) {
      const recovered = await h.engine.recover();
      const reports = await h.delivery.deliverPending(signal);
      return { recovered, reports };
    },

    async tick(signal: AbortSignal = live()): Promise<TickReport> {
      let outcome: 'ok' | 'failed' = 'ok';
      const exported: NotebookHandle[] = [];
      const errors: string[] = [];
      if (poll.stopped) {
        const r = { outcome: 'failed' as const, delayMs: null, exported, errors: ['watcher-stopped'] };
        ticks.push(r);
        return r;
      }
      try {
        for (const e of await h.device.pollChanges(signal)) pending.add(e.notebook);
      } catch (e) { outcome = 'failed'; errors.push(`poll:${codeOf(e)}`); }

      for (const nb of [...pending]) {
        const scope = await h.engine.scope(nb);
        // Locked: only the AI Control notebook may be exported. Other notebooks are re-baselined by the
        // unlock sweep, so their pending change is dropped by design, not lost.
        if (scope === 'none') { pending.delete(nb); continue; }
        try {
          const pages = await h.device.exportPages(nb, signal);
          exported.push(nb);
          const r = await h.flow.handle(nb, pages, signal);
          if (r.status !== 'busy') pending.delete(nb);
        } catch (e) {
          outcome = 'failed';
          errors.push(`export:${codeOf(e)}`);
          if (!carryOver) pending.delete(nb);
        }
      }
      try { await h.delivery.deliverPending(signal); } catch (e) { errors.push(`deliver:${codeOf(e)}`); }

      const next = CD.nextPoll(poll, outcome);
      poll = next.state;
      const r = { outcome, delayMs: next.delayMs, exported, errors };
      ticks.push(r);
      return r;
    },
  };
}
