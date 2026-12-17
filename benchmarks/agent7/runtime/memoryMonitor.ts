// Agent 7 runtime: continuous memory monitoring DURING a step (outstanding requirement PIR-2), and a parser
// for Windows paging counters (PIR-1). Independently testable: the readings source is injected.
//
// Owner policy: stop below 300 MB available, or on instability; no automatic retry. The preflight
// (lib/resourcePolicy.ts) admits a step; this monitor watches it while it runs and aborts it the moment a
// reading breaks the rule. Paging is "settled" only when measured: an unmeasured reading stops the step unless
// the run carries the recorded owner acknowledgement (--paging-unobserved-ack).
import { availableMB as nodeAvailableMB, pagingCounters, POLICY } from '../lib/resourcePolicy.ts';

export interface Reading {
  readonly availableMB: number;
  /** Cumulative pages swapped in/out (Linux pswpin/pswpout) or a per-second rate (Windows); null = not measured. */
  readonly paging: { readonly in: number; readonly out: number; readonly kind: 'cumulative' | 'rate' } | null;
}
export type ReadingSource = () => Reading | Promise<Reading>;

export interface MonitorOptions {
  readonly source: ReadingSource;
  readonly floorMB?: number;
  /** Sampling period (default POLICY.sampleMs = 1 s; a step on the laptop may use 250 ms). */
  readonly intervalMs?: number;
  /** Recorded owner acknowledgement that paging cannot be measured (S6-H07). */
  readonly pagingUnobservedAck?: boolean;
  /** Pages per second treated as sustained paging when the source reports a rate (default 0: any paging). */
  readonly maxPagesPerSecond?: number;
  /** Consecutive paging readings that count as instability (default 2: one isolated sample is tolerated). */
  readonly pagingSamples?: number;
}

export interface MonitorStop { readonly reason: string; readonly reading: Reading; readonly atMs: number }
export interface Monitor {
  /** Aborted (reason: an Error named ResourceStopError) when a rule is broken. */
  readonly signal: AbortSignal;
  readonly samples: number;
  readonly minAvailableMB: number;
  readonly stopped: MonitorStop | null;
  /** Stops sampling (idempotent). Does not abort the signal. */
  close(): void;
}

/** Evaluates one reading against the rules; pure. `prev` is the previous cumulative paging reading. */
export function judge(r: Reading, prev: Reading | null, o: { floorMB: number; pagingUnobservedAck: boolean; maxPagesPerSecond: number }): string | null {
  if (!Number.isFinite(r.availableMB)) return 'available memory not measurable';
  if (r.availableMB < o.floorMB) return `available ${r.availableMB} MB < ${o.floorMB} MB floor`;
  if (r.paging === null) return o.pagingUnobservedAck ? null : 'paging not measured (not settled)';
  if (r.paging.kind === 'rate') return r.paging.in > o.maxPagesPerSecond ? `paging ${r.paging.in} pages/s in` : null;
  if (prev?.paging && prev.paging.kind === 'cumulative') {
    const din = r.paging.in - prev.paging.in, dout = r.paging.out - prev.paging.out;
    if (din > 0 || dout > 0) return `paging ${din} in, ${dout} out since the last sample`;
  }
  return null;
}

export function startMonitor(o: MonitorOptions): Monitor {
  const floorMB = o.floorMB ?? POLICY.floorMB;
  const rules = { floorMB, pagingUnobservedAck: o.pagingUnobservedAck ?? false, maxPagesPerSecond: o.maxPagesPerSecond ?? 0 };
  const need = Math.max(1, o.pagingSamples ?? 2);
  const ac = new AbortController();
  const t0 = performance.now();
  let samples = 0, minMB = Infinity, prev: Reading | null = null, pagingRun = 0;
  let stopped: MonitorStop | null = null;
  let closed = false, busy = false;
  const stop = (reason: string, reading: Reading) => {
    if (stopped !== null) return;
    stopped = { reason, reading, atMs: performance.now() - t0 };
    ac.abort(Object.assign(new Error(`resource stop: ${reason}`), { name: 'ResourceStopError' }));
    close();
  };
  const tick = async () => {
    if (closed || busy) return;
    busy = true;
    try {
      let r: Reading;
      try { r = await o.source(); } catch { r = { availableMB: NaN, paging: null }; }
      samples++; if (Number.isFinite(r.availableMB)) minMB = Math.min(minMB, r.availableMB);
      const why = judge(r, prev, rules);
      if (why !== null && why.startsWith('paging ') ) { pagingRun++; if (pagingRun >= need) stop(why, r); }
      else if (why !== null) stop(why, r);
      else pagingRun = 0;
      prev = r;
    } finally { busy = false; }
  };
  const timer = setInterval(() => { void tick(); }, o.intervalMs ?? POLICY.sampleMs);
  const close = () => { if (!closed) { closed = true; clearInterval(timer); } };
  void tick();
  return {
    signal: ac.signal,
    get samples() { return samples; },
    get minAvailableMB() { return minMB; },
    get stopped() { return stopped; },
    close,
  };
}

/** Linux / cloud source: os.freemem() and /proc/vmstat (cumulative). On Windows paging is null (see below). */
export const nodeSource: ReadingSource = () => {
  const p = pagingCounters();
  return { availableMB: nodeAvailableMB(), paging: p === null ? null : { in: p.in, out: p.out, kind: 'cumulative' } };
};

/**
 * PIR-1, Windows: parses one sample of
 *   typeperf "\Memory\Available MBytes" "\Memory\Pages Input/sec" -sc 1
 * (CSV: a header line, then "timestamp","available","pagesInPerSec"). Pure; NOT executed here. Running
 * typeperf from the production bridge needs Agent 6's review of the child_process exception (as for Agent 1's
 * PowerShell recognizer) and the owner's approval. Returns null when the output is not exactly one sample.
 */
export function parseTypeperf(csv: string): Reading | null {
  const lines = csv.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('"'));
  if (lines.length !== 2) return null;
  const head = lines[0]!.split('","').map((s) => s.replace(/"/g, ''));
  const row = lines[1]!.split('","').map((s) => s.replace(/"/g, ''));
  if (head.length !== 3 || row.length !== 3) return null;
  if (!/Available MBytes$/i.test(head[1]!) || !/Pages Input\/sec$/i.test(head[2]!)) return null;
  const avail = Number(row[1]), pin = Number(row[2]);
  if (!Number.isFinite(avail) || !Number.isFinite(pin) || avail < 0 || pin < 0) return null;
  return { availableMB: Math.round(avail), paging: { in: pin, out: 0, kind: 'rate' } };
}
export const TYPEPERF_ARGS: readonly string[] = Object.freeze(['\\Memory\\Available MBytes', '\\Memory\\Pages Input/sec', '-sc', '1']);
