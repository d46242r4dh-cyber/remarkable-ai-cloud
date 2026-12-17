// Agent 7 P7.2: runs ONE stability workload or ONE recovery scenario in a dedicated child process
// (started by resilience/run.ts with --expose-gc and --max-old-space-size=512) and prints one JSON line.
// Usage: node --expose-gc benchmarks/agent7/resilience/child.ts <stability|recovery> <id> [--events=N] [--quick] [--a1=..] ...

import { createHash } from 'node:crypto';
import { handleCount, handles, heapLimitMB, liveBytes, median, round, rssPeakMB, settle, slope, gcAvailable } from './lib.ts';
import { RECOVERY, STABILITY, type Roots } from './workloads.ts';

const MB = 1024 * 1024;
const mb = (b: number): number => round(b / MB, 3);
const digest = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 16);
const errClass = (e: unknown): string => { const x = e as { code?: unknown; name?: unknown; message?: unknown }; return `threw:${typeof x?.code === 'string' ? x.code : typeof x?.name === 'string' ? x.name : 'error'}`; };

async function stability(id: string, roots: Roots, events: number, budgetMs: number): Promise<object> {
  const w = STABILITY.find((x) => x.id === id);
  if (w === undefined) throw new Error(`unknown workload ${id}`);
  if (w.needs.some((k) => roots[k] === undefined)) return { id, skipped: `needs ${w.needs.join(',')}` };
  const beforeSetup = await settle();
  const run = await w.setup(roots);
  const afterSetup = await settle();
  const store = (): number => run.storeBytes?.() ?? 0;
  const warm = Math.min(50, Math.max(5, Math.round(events / 20)));
  for (let i = 0; i < warm; i++) await run.step(i);
  const initial = await settle();
  const store0 = store();
  const h0 = handles();
  const state0 = await run.state?.();
  const checkpoints: { events: number; settledMB: number; storeMB: number; exclStoreMB: number; ms: number }[] = [];
  let peak = initial, done = 0;
  const per = Math.max(1, Math.floor(events / 10));
  const t0 = performance.now();
  const lat: number[][] = [];
  for (let c = 0; c < 10 && done < events; c++) {
    const ls: number[] = [];
    for (let j = 0; j < per && done < events; j++) {
      const s = performance.now();
      await run.step(warm + done);
      ls.push(performance.now() - s);
      done++;
      const b = liveBytes(); if (b > peak) peak = b;
    }
    lat.push(ls);
    const settled = await settle();
    checkpoints.push({ events: done, settledMB: mb(settled), storeMB: mb(store()), exclStoreMB: mb(settled - store()), ms: round(performance.now() - t0, 1) });
    if (performance.now() - t0 > budgetMs) break;
  }
  const final = await settle();
  await new Promise((r) => setImmediate(r));
  const h1 = handles();
  const state1 = await run.state?.();
  const xs = [0, ...checkpoints.map((c) => c.events)];
  const ys = [mb(initial), ...checkpoints.map((c) => c.settledMB)];
  const yx = [mb(initial - store0), ...checkpoints.map((c) => c.exclStoreMB)];
  const slopeMBper1000 = round(slope(xs, ys) * 1000, 3);
  const slopeExclStoreMBper1000 = round(slope(xs, yx) * 1000, 3);
  const retainedMB = mb(final - initial);
  const storeDeltaMB = mb(store() - store0);
  const retainedExclStoreMB = round(retainedMB - storeDeltaMB, 3);
  const scale = 1000 / Math.max(1, done);
  const handleDelta = handleCount(h1) - handleCount(h0);
  // C-13 (unchanged threshold): retained growth ≤ 10 MB per 1,000 events (process memory; store contents excluded and reported separately), no handle growth.
  const projectedRetainedPer1000 = round(Math.max(retainedExclStoreMB, 0) * scale, 3);
  const pass = projectedRetainedPer1000 <= 10 && slopeExclStoreMBper1000 <= 10 && handleDelta <= 0;
  return {
    id, title: w.title, covers: w.covers, control: w.control ?? null, eventsPlanned: events, eventsDone: done, warmupEvents: warm,
    memoryMB: { beforeSetup: mb(beforeSetup), afterSetup: mb(afterSetup), initial: mb(initial), peakUnsettled: mb(peak), final: mb(final), gcHeadroom: mb(peak - final), retained: retainedMB, storeDelta: storeDeltaMB, retainedExclStore: retainedExclStoreMB },
    slopeMBper1000, slopeExclStoreMBper1000, projectedRetainedPer1000,
    latencyMs: { firstDecileMedian: round(median(lat[0] ?? []), 3), lastDecileMedian: round(median(lat[lat.length - 1] ?? []), 3) },
    storeGrowthBytesPerEvent: round((store() - store0) / Math.max(1, done), 1),
    state: { start: state0 ?? null, end: state1 ?? null }, handles: { start: h0, end: h1, delta: handleDelta },
    checkpoints, rssPeakMB: rssPeakMB(), heapLimitMB: heapLimitMB(), gcExposed: gcAvailable(), wallMs: round(performance.now() - t0, 0),
    verdict: pass ? 'pass' : 'fail',
  };
}

async function recovery(id: string, roots: Roots, cycles: number): Promise<object> {
  const sc = RECOVERY.find((x) => x.id === id);
  if (sc === undefined) throw new Error(`unknown scenario ${id}`);
  if (sc.needs.some((k) => roots[k] === undefined)) return { id, skipped: `needs ${sc.needs.join(',')}` };
  const run = await sc.setup(roots);
  const store = (): number => run.storeBytes?.() ?? 0;
  const doFault = async (i: number): Promise<{ cls: string; ms: number }> => { const s = performance.now(); let cls: string; try { cls = await run.fault(i); } catch (e) { cls = errClass(e); } return { cls, ms: performance.now() - s }; };
  // Warm-up: both the valid path and the error path once-only costs (lazy tables, JIT) happen here.
  for (let i = 0; i < 5; i++) { await run.valid(i); await doFault(i); }
  const ref = run.normalize(await run.valid(10));
  const lat0: number[] = [];
  for (let i = 0; i < 10; i++) { const s = performance.now(); await run.valid(20 + i); lat0.push(performance.now() - s); }
  if ((run.quiesceMs ?? 0) > 0) await new Promise((r) => setTimeout(r, Math.min(run.quiesceMs!, 5_000)));
  const initial = await settle();
  const store0 = store();
  const h0 = handles();
  const state0 = await run.state?.();
  const classes: Record<string, number> = {};
  const faultMs: number[] = [];
  let validMismatch = 0, validErrors = 0, peak = initial, unexpected = 0;
  let firstMismatch: string | null = null;
  for (let c = 0; c < cycles; c++) {
    const f = await doFault(100 + c);
    classes[f.cls] = (classes[f.cls] ?? 0) + 1; faultMs.push(f.ms);
    if (!run.expected.test(f.cls)) unexpected++;
    try { const v = run.normalize(await run.valid(1000 + c)); if (v !== ref) { validMismatch++; firstMismatch ??= v.slice(0, 200); } } catch (e) { validErrors++; firstMismatch ??= errClass(e); }
    const b = liveBytes(); if (b > peak) peak = b;
  }
  const lat1: number[] = [];
  for (let i = 0; i < 10; i++) { const s = performance.now(); await run.valid(5000 + i); lat1.push(performance.now() - s); }
  const hTransient = handles();
  if ((run.quiesceMs ?? 0) > 0) await new Promise((r) => setTimeout(r, Math.min(run.quiesceMs!, 5_000)));
  const final = await settle();
  await new Promise((r) => setImmediate(r));
  const h1 = handles();
  const state1 = await run.state?.();
  const refs = run.dropped?.() ?? [];
  const collected = refs.filter((r) => r.deref() === undefined).length;
  const retainedMB = mb(final - initial), storeDeltaMB = mb(store() - store0);
  const retainedExclStoreMB = round(retainedMB - storeDeltaMB, 3);
  const handleDelta = handleCount(h1) - handleCount(h0);
  // C-14 (unchanged threshold): after the injected failures, retained heap within ±5 MB and 0 additional handles;
  // Agent 7 additions: every later valid workload gives the reference output; dropped work becomes collectable.
  const pass = Math.abs(retainedExclStoreMB) <= 5 && handleDelta <= 0 && validMismatch === 0 && validErrors === 0 && collected === refs.length;
  return {
    id, title: sc.title, failure: sc.failure, cycles,
    faultOutcomes: classes, unexpectedFaultOutcomes: unexpected,
    faultMs: { median: round(median(faultMs), 3), max: round(Math.max(...faultMs), 3) },
    laterValid: { referenceDigest: digest(ref), mismatches: validMismatch, errors: validErrors, firstMismatch },
    validLatencyMs: { beforeMedian: round(median(lat0), 3), afterMedian: round(median(lat1), 3) },
    memoryMB: { initial: mb(initial), peakUnsettled: mb(peak), final: mb(final), retained: retainedMB, storeDelta: storeDeltaMB, retainedExclStore: retainedExclStoreMB },
    handles: { start: h0, beforeQuiesce: hTransient, quiesceMs: run.quiesceMs ?? 0, end: h1, delta: handleDelta },
    droppedWork: refs.length === 0 ? null : { dropped: refs.length, collected },
    state: { start: state0 ?? null, end: state1 ?? null },
    rssPeakMB: rssPeakMB(), heapLimitMB: heapLimitMB(),
    verdict: pass ? (unexpected === 0 ? 'pass' : 'pass-resources (fault outcome differs from expected: see faultOutcomes)') : 'fail',
  };
}

async function main(): Promise<void> {
  const [kind, id, ...rest] = process.argv.slice(2);
  const roots: Roots = {};
  let events = 1000, cycles = 50;
  const quick = rest.includes('--quick');
  for (const r of rest) {
    const m = /^--(a[1-4])=(.+)$/.exec(r); if (m !== null) roots[m[1] as keyof Roots] = m[2]!;
    const e = /^--events=(\d+)$/.exec(r); if (e !== null) events = Math.min(5000, Number(e[1]));
    const c = /^--cycles=(\d+)$/.exec(r); if (c !== null) cycles = Math.min(500, Number(c[1]));
  }
  if (quick) { events = Math.min(events, 200); cycles = Math.min(cycles, 10); }
  const out = kind === 'stability' ? await stability(id!, roots, events, quick ? 20_000 : 90_000) : kind === 'recovery' ? await recovery(id!, roots, cycles) : (() => { throw new Error('kind must be stability|recovery'); })();
  process.stdout.write(`${JSON.stringify(out)}\n`);
  process.exit(0); // r09 deliberately leaves never-settling work behind; do not wait for it.
}

main().catch((e: unknown) => { process.stdout.write(`${JSON.stringify({ error: e instanceof Error ? e.message.slice(0, 300) : 'unknown error' })}\n`); process.exit(1); });
