// Agent 7: runs ONE scenario at ONE size inside a dedicated child process and prints one JSON line.
// Started by run.ts with --expose-gc and --max-old-space-size. Not meant to be run by hand (it works, though).
// Usage: node --expose-gc benchmarks/agent7/worker.ts <scenarioId> <size> [--quick] [--a1=..] [--a2=..] [--a3=..] [--a4=..]

import { measure, maxRssMB, snapshot, heapLimitMB, hasGc } from './lib/measure.ts';
import { MODEL_SCENARIOS, type Scenario } from './scenarios/model.ts';
import { loadProbeScenarios, type ProbeRoots } from './probes/index.ts';
import { DENSE_SCENARIOS } from './scenarios/dense.ts';

async function main(): Promise<void> {
  const [id, sizeArg, ...rest] = process.argv.slice(2);
  const quick = rest.includes('--quick');
  const roots: ProbeRoots = {};
  for (const r of rest) { const m = /^--(a[1-4])=(.+)$/.exec(r); if (m !== null) roots[m[1] as keyof ProbeRoots] = m[2]!; }
  const size = Number(sizeArg);
  const all: Scenario[] = [...MODEL_SCENARIOS, ...DENSE_SCENARIOS, ...(await loadProbeScenarios(roots)).scenarios];
  const sc = all.find((s) => s.id === id);
  if (sc === undefined || !Number.isFinite(size)) throw new Error(`unknown scenario or size: ${id} ${sizeArg}`);
  const rssStart = maxRssMB();
  const fn = await sc.setup(size);
  const afterSetup = snapshot();
  const iterations = quick ? Math.min(3, sc.iterations ?? 15) : sc.iterations ?? 15;
  const m = await measure(fn, { warmup: quick ? 1 : 2, iterations, budgetMs: quick ? 5_000 : 20_000 });
  process.stdout.write(`${JSON.stringify({
    id: sc.id, kind: sc.kind, size, sizeUnit: sc.sizeUnit, gcExposed: hasGc(), heapLimitMB: heapLimitMB(),
    maxRssStartMB: rssStart, afterSetup, maxRssPeakMB: maxRssMB(), ...m,
  })}\n`);
}

main().catch((e: unknown) => {
  process.stdout.write(`${JSON.stringify({ error: e instanceof Error ? e.message.slice(0, 300) : 'unknown error' })}\n`);
  process.exitCode = 1;
});
