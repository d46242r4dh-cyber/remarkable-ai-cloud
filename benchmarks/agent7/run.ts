// Agent 7 benchmark runner. Dependency-free. Synthetic data only. Sequential: one child process at a time.
//
//   node benchmarks/agent7/run.ts                       # reference workload models (self-contained)
//   node benchmarks/agent7/run.ts --quick               # smoke run (few iterations)
//   node benchmarks/agent7/run.ts --suite=probe --a2=<checkout> --a3=<checkout> --a4=<checkout> [--a1=<checkout>]
//   node benchmarks/agent7/run.ts --only=m05            # scenarios whose id starts with m05
//   node benchmarks/agent7/run.ts --suite=dense         # P7.2 Part D dense-notebook change-detection alternatives
//   node benchmarks/agent7/run.ts --write               # also write results/ (JSON + Markdown)
//
// Probes import other agents' code READ-ONLY from a separate checkout (e.g. a git worktree of their branch).
// Execution limits: per-scenario child with --max-old-space-size, wall-clock timeout, iteration budget,
// and the owner's general resource policy (lib/resourcePolicy.ts: 300 MB floor, 30 s stability, settled paging,
// floor + the child's declared peak before each step, no automatic retries). P7.3 Part B.
// Never contacts a device, a network host or a model.

import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { POLICY, checkBetweenSteps, childHeapFromArgs, childPeakMB, envLabel, preflight, settleFromArgs } from './lib/resourcePolicy.ts';
import { MODEL_SCENARIOS } from './scenarios/model.ts';
import { loadProbeScenarios, type ProbeRoots } from './probes/index.ts';
import { DENSE_SCENARIOS } from './scenarios/dense.ts';
import { scalingExponent } from './lib/measure.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const CHILD_HEAP_MB = childHeapFromArgs(process.argv);
const CHILD_TIMEOUT_MS = 120_000;

interface Row { id: string; kind: string; size: number; sizeUnit: string; error?: string; wallMs?: { median: number; p95: number }; cpuMsMean?: number; maxRssPeakMB?: number; heapDeltaMBMedian?: number; retainedHeapMB?: number; outputBytes?: number | null; iterations?: number; stoppedByBudget?: boolean; peakAfterIteration?: { arrayBuffersMB: number }; afterSetup?: { rssMB: number } }

const freeMB = (): number => Math.round(os.freemem() / 1048576);

function gitHead(root: string): string {
  const r = spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8', shell: false, timeout: 10_000 });
  return r.status === 0 ? r.stdout.trim() : 'unknown';
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const opt = (name: string): string | undefined => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const suite = opt('suite') ?? 'model';
  const only = opt('only');
  const quick = args.includes('--quick');
  const tag = opt('tag');
  if (tag !== undefined && !/^[a-z0-9-]{1,32}$/.test(tag)) { console.error('invalid --tag'); return 2; }
  const write = args.includes('--write');
  const roots: ProbeRoots = {};
  for (const k of ['a1', 'a2', 'a3', 'a4'] as const) { const v = opt(k); if (v !== undefined) roots[k] = v; }

  const pre = await preflight(childPeakMB(CHILD_HEAP_MB), settleFromArgs(args));
  if (!pre.ok) { console.error(`refusing to start: ${pre.reason}`); return 2; }

  const probes = await loadProbeScenarios(roots);
  const scenarios = (suite === 'dense' ? [...DENSE_SCENARIOS] : [...(suite === 'probe' ? [] : MODEL_SCENARIOS), ...(suite === 'model' ? [] : probes.scenarios)])
    .filter((s) => only === undefined || s.id.startsWith(only));
  const passRoots = Object.entries(roots).map(([k, v]) => `--${k}=${v}`);
  const rows: Row[] = [];
  const t0 = Date.now();
  for (const sc of scenarios) {
    for (const size of sc.sizes) {
      const step = checkBetweenSteps(childPeakMB(CHILD_HEAP_MB));
      if (!step.ok) { console.error(step.reason); return 3; }
      const r = spawnSync(process.execPath, ['--expose-gc', `--max-old-space-size=${CHILD_HEAP_MB}`, join(HERE, 'worker.ts'), sc.id, String(size), ...(quick ? ['--quick'] : []), ...passRoots],
        { encoding: 'utf8', shell: false, timeout: CHILD_TIMEOUT_MS, maxBuffer: 1 << 20 });
      const line = (r.stdout ?? '').trim().split('\n').pop() ?? '';
      let row: Row;
      try { row = { ...(JSON.parse(line) as Row), id: sc.id, kind: sc.kind, size, sizeUnit: sc.sizeUnit }; }
      catch { row = { id: sc.id, kind: sc.kind, size, sizeUnit: sc.sizeUnit, error: r.error !== undefined ? `child: ${r.error.message}` : /heap out of memory/i.test(r.stderr ?? '') ? `heap limit exceeded (child --max-old-space-size=${CHILD_HEAP_MB})` : `child exit ${r.status} signal ${r.signal}` }; }
      rows.push(row);
      const msg = row.error !== undefined ? `ERROR ${row.error}` : `median ${row.wallMs!.median} ms  p95 ${row.wallMs!.p95} ms  cpu ${row.cpuMsMean} ms  peakRSS ${row.maxRssPeakMB} MB  out ${row.outputBytes ?? '-'}`;
      console.log(`${sc.id.padEnd(36)} ${String(size).padStart(7)}  ${msg}`);
    }
  }

  const env = {
    ...envLabel(),
    totalMemMB: Math.round(os.totalmem() / 1048576), freeMemAtStartMB: freeMB(), childHeapLimitMB: CHILD_HEAP_MB, resourcePolicy: { ...POLICY, preflight: pre }, quick,
    note: 'Cloud container measurement. NOT a Windows laptop measurement.',
  };
  const probeHeads = Object.fromEntries(Object.entries(roots).map(([k, v]) => [k, gitHead(v)]));
  const scaling = [...new Set(rows.map((r) => r.id))].map((id) => {
    const pts = rows.filter((r) => r.id === id && r.error === undefined).map((r) => ({ size: r.size, ms: r.wallMs!.median }));
    return { id, exponent: scalingExponent(pts) };
  });
  const failures = rows.filter((r) => r.error !== undefined).length;
  console.log(`\n${rows.length} runs, ${failures} failures, ${Math.round((Date.now() - t0) / 1000)} s. Unavailable probes: ${probes.unavailable.length}`);
  for (const u of probes.unavailable) console.log(`  unavailable: ${u}`);

  if (write) {
    const dir = join(HERE, 'results');
    mkdirSync(dir, { recursive: true });
    const name = `cloud-${suite}${quick ? '-quick' : ''}${tag !== undefined ? `-${tag}` : ''}`;
    writeFileSync(join(dir, `${name}.json`), `${JSON.stringify({ generatedAt: new Date().toISOString(), env, probeHeads, unavailable: probes.unavailable, rows, scaling }, null, 1)}\n`);
    const md = [
      `# Agent 7 benchmark results: ${name}`, '',
      `Generated ${new Date().toISOString()} by \`node benchmarks/agent7/run.ts --suite=${suite}${quick ? ' --quick' : ''} --write${tag !== undefined ? ` --tag=${tag}` : ''}\`.`, '',
      `**Environment (cloud container, not the Windows laptop):** Node ${env.node}, ${env.platform}/${env.arch}, ${env.logicalCpus} logical CPUs, ${env.totalMemGB} GB RAM. Child heap limit ${CHILD_HEAP_MB} MB.`, '',
      Object.keys(probeHeads).length > 0 ? `**Probed checkouts (read-only):** ${Object.entries(probeHeads).map(([k, v]) => `${k} @ \`${v.slice(0, 12)}\``).join(', ')}` : '', '',
      '| Scenario | Size | Unit | Median ms | p95 ms | CPU ms | Peak RSS MB | Heap Δ MB | Output bytes | Iter |',
      '|---|---:|---|---:|---:|---:|---:|---:|---:|---:|',
      ...rows.map((r) => r.error !== undefined ? `| ${r.id} | ${r.size} | ${r.sizeUnit} | ERROR: ${r.error} | | | | | | |` :
        `| ${r.id} | ${r.size} | ${r.sizeUnit} | ${r.wallMs!.median} | ${r.wallMs!.p95} | ${r.cpuMsMean} | ${r.maxRssPeakMB} | ${r.heapDeltaMBMedian} | ${r.outputBytes ?? ''} | ${r.iterations}${r.stoppedByBudget === true ? '*' : ''} |`),
      '', '`*` stopped by the iteration time budget.', '',
      '**Scaling exponent** (log-log slope of median time between smallest and largest size; ≈1 linear, ≈2 quadratic):', '',
      ...scaling.filter((s) => s.exponent !== null).map((s) => `- ${s.id}: ${s.exponent}`), '',
    ].join('\n');
    writeFileSync(join(dir, `${name}.md`), md);
    console.log(`wrote results/${name}.json and .md`);
  }
  return failures === 0 ? 0 : 1;
}

process.exitCode = await main();
