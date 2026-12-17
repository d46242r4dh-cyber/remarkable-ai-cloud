// Agent 7 finding (cloud [M], Node v22.23.5): a worker's resourceLimits.maxOldGenerationSizeMb is SILENTLY IGNORED
// when the process runs with --max-old-space-size (on the command line or in NODE_OPTIONS): the process-wide V8
// flag wins. With the flag, a worker asked for 32 MB reports heap_size_limit 8,240 MB and a bounded allocation
// reaches 192 MB without ERR_WORKER_OUT_OF_MEMORY; without it, 80 MB and the thread ends as expected.
//
// heapLimitProbe() decides by ALLOCATION, not by heap_size_limit (Agent 5 U-H1): Node 24 reports heap_size_limit
// = request + 160-192 MB for an enforced worker (Node 22: +48), so a fixed slack misreads an enforced limit as
// "not enforced" on one version and could pass an unenforced one on another. The probe starts one thread with a
// SMALL limit (32 MB) and retains ~4 MB JS arrays up to a hard cap (160 MB). Enforced = the thread ends with
// ERR_WORKER_OUT_OF_MEMORY before the cap; reaching the cap = not enforced. heap_size_limit is kept as information.
// Bounded: at most capMB + one chunk is allocated, in one thread, once at startup; the thread is terminated after.
// The host owns worker creation (Agent 3: production code may not import node:worker_threads), so this is for
// Agent 1's composition root.
import { Worker } from 'node:worker_threads';

export interface HeapLimitProbe {
  readonly requestedMB: number;
  /** heap_size_limit the thread reports (information only: version-dependent young-generation overhead). */
  readonly effectiveMB: number;
  readonly enforced: boolean;
  readonly processFlag: boolean;
  readonly method?: 'allocation';
  /** Retained MB the thread reached before it ended (enforced) or stopped at the cap (not enforced). */
  readonly reachedMB?: number;
  readonly capMB?: number;
}

/** Probe request and allocation cap (Agent 5 U-H1). The cap must stay well above request + young generation. */
export const PROBE_REQUEST_MB = 32;
export const PROBE_CAP_MB = 160;
/** Declared peak for admitting the probe through the governor (Agent 6 OD-T1-P): the cap, one chunk, thread overhead. */
export const PROBE_PEAK_MB = PROBE_CAP_MB + 16;
const CHUNK_MB = 4;

const PROBE = `
const { parentPort, workerData } = process.getBuiltinModule('node:worker_threads'); // works whether the thread evaluates as CommonJS or ESM
parentPort.postMessage({ t: 'limit', bytes: process.getBuiltinModule('node:v8').getHeapStatistics().heap_size_limit });
const keep = [];
for (let mb = 0; mb < workerData.capMB; mb += ${CHUNK_MB}) {
  keep.push(new Array(${CHUNK_MB} * 131072).fill(mb + 0.5));
  parentPort.postMessage({ t: 'at', mb: mb + ${CHUNK_MB} });
}
parentPort.postMessage({ t: 'cap', mb: workerData.capMB });
`;

export function processHasHeapFlag(execArgv: readonly string[] = process.execArgv, nodeOptions: string | undefined = process.env.NODE_OPTIONS): boolean {
  // --max-heap-size too (Agent 6: the probe caught it, the pattern did not name it).
  return [...execArgv, ...(nodeOptions ?? '').split(/\s+/)].some((a) => /^--max[-_](old[-_]space|heap)[-_]size(=|$)/.test(a));
}

export type ThreadLimits = { readonly maxOldGenerationSizeMb: number; readonly maxYoungGenerationSizeMb?: number; readonly stackSizeMb?: number };
export interface LimitsProbe { readonly effectiveMB: number; readonly enforced: boolean; readonly reachedMB: number; readonly capMB: number }

/** One bounded allocation thread with the given limits: enforced = ERR_WORKER_OUT_OF_MEMORY before the cap. */
export function limitsProbe(limits: ThreadLimits, capMB: number, timeoutMs = 5_000): Promise<LimitsProbe> {
  return new Promise((resolve, reject) => {
    let effectiveMB = -1, reachedMB = 0, done = false;
    const w = new Worker(PROBE, { eval: true, workerData: { capMB }, resourceLimits: { ...limits } });
    const finish = (enforced: boolean | null, err?: unknown) => {
      if (done) return; done = true;
      clearTimeout(timer);
      void w.terminate();
      if (enforced === null || effectiveMB < 0) { reject(err ?? new Error('heap limit probe gave no answer')); return; }
      resolve({ effectiveMB, enforced, reachedMB, capMB });
    };
    const timer = setTimeout(() => finish(null, new Error('heap limit probe did not answer')), timeoutMs);
    w.on('message', (m: { t: string; bytes?: number; mb?: number }) => {
      if (m.t === 'limit') effectiveMB = Math.round(m.bytes! / 1048576);
      else if (m.t === 'at') reachedMB = m.mb!;
      else if (m.t === 'cap') { reachedMB = m.mb!; finish(false); }
    });
    w.once('error', (e: NodeJS.ErrnoException) => finish(e?.code === 'ERR_WORKER_OUT_OF_MEMORY' ? true : null, e));
    w.once('exit', () => finish(null, new Error('heap limit probe thread exited without an answer')));
  });
}

/**
 * heap_size_limit (MB) of a thread started with exactly these limits; nothing is allocated (Agent 6 OD-T1-Y). A
 * process-wide --max-semi-space-size (or any other V8 setting) that overrides the thread's young generation shows
 * here as a limit above old + young: 64/48 reads 112 MB, but 448 MB under --max-semi-space-size=128 [M].
 */
export function limitsReadout(limits: ThreadLimits, timeoutMs = 5_000): Promise<number> {
  return new Promise((resolve, reject) => {
    const w = new Worker(`process.getBuiltinModule('node:worker_threads').parentPort.postMessage(process.getBuiltinModule('node:v8').getHeapStatistics().heap_size_limit)`, { eval: true, resourceLimits: { ...limits } });
    const timer = setTimeout(() => { void w.terminate(); reject(new Error('limits readout did not answer')); }, timeoutMs);
    w.once('message', (bytes: number) => { clearTimeout(timer); void w.terminate(); resolve(Math.round(bytes / 1048576)); });
    w.once('error', (e) => { clearTimeout(timer); reject(e); });
  });
}

/**
 * Is a worker's resourceLimits.maxOldGenerationSizeMb enforced in THIS process? `requestedMB` above the probe size
 * is accepted for compatibility but the probe always uses min(requestedMB, PROBE_REQUEST_MB): V8 applies the
 * setting the same way for every size, and a small request keeps the allocation bounded.
 */
export async function heapLimitProbe(requestedMB: number = PROBE_REQUEST_MB, timeoutMs = 5_000, capMB = PROBE_CAP_MB): Promise<HeapLimitProbe> {
  const req = Math.min(requestedMB, PROBE_REQUEST_MB);
  if (!(capMB >= req * 4)) throw new RangeError(`probe cap ${capMB} MB too small for a ${req} MB request`);
  const r = await limitsProbe({ maxOldGenerationSizeMb: req }, capMB, timeoutMs);
  return { requestedMB: req, effectiveMB: r.effectiveMB, enforced: r.enforced, processFlag: processHasHeapFlag(), method: 'allocation', reachedMB: r.reachedMB, capMB };
}
