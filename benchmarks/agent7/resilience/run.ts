// Agent 7 P7.2 runner for C-13 (repeated-workload stability) and C-14 (resource recovery after errors).
// Dependency-free, synthetic, sequential (one child process at a time), bounded.
//
//   node benchmarks/agent7/resilience/run.ts --suite=stability --a1=<checkout> --a2=.. --a3=.. --a4=.. [--write] [--tag=x]
//   node benchmarks/agent7/resilience/run.ts --suite=recovery  --a2=.. --a3=.. --a4=.. [--write]
//   options: --quick (200 events / 10 cycles), --only=<id prefix>, --events=N (≤ 5000), --cycles=N (≤ 500)
//
// Limits: child --max-old-space-size=512 (or --child-heap=128..512) and --expose-gc, 180 s wall timeout per child, 90 s event budget per
// stability workload, the owner's general resource policy (lib/resourcePolicy.ts; P7.3 Part B).
// Other agents' code is imported read-only from detached checkouts. No device, network or model.

import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { POLICY, checkBetweenSteps, childHeapFromArgs, childPeakMB, envLabel, preflight, settleFromArgs } from '../lib/resourcePolicy.ts';
const CHILD_HEAP_MB = childHeapFromArgs(process.argv);
import { RECOVERY, STABILITY } from './workloads.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const freeMB = (): number => Math.round(os.freemem() / 1048576);
const gitHead = (root: string): string => { const r = spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8', shell: false, timeout: 10_000 }); return r.status === 0 ? r.stdout.trim() : 'unknown'; };

type Row = Record<string, any>;

function mdStability(rows: Row[]): string[] {
  return [
    '| Workload | Events | Initial MB | Peak (unsettled) MB | Final MB | Retained MB | Store Δ MB | Retained excl. store MB | Slope MB/1000 (excl. store) | Store B/event | Latency first→last decile ms | Handles Δ | Verdict |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---|',
    ...rows.map((r) => r.error !== undefined || r.skipped !== undefined ? `| ${r.id} | ${r.error ?? r.skipped} |||||||||||` :
      `| ${r.id}${r.control !== null ? ` (control, expect ${r.control})` : ''} | ${r.eventsDone} | ${r.memoryMB.initial} | ${r.memoryMB.peakUnsettled} | ${r.memoryMB.final} | ${r.memoryMB.retained} | ${r.memoryMB.storeDelta} | ${r.memoryMB.retainedExclStore} | ${r.slopeExclStoreMBper1000} | ${r.storeGrowthBytesPerEvent} | ${r.latencyMs.firstDecileMedian} → ${r.latencyMs.lastDecileMedian} | ${r.handles.delta} | **${r.verdict}** |`),
    '', '**Application state at start → end** (accumulation check):', '',
    ...rows.filter((r) => r.state?.end != null).map((r) => `- ${r.id}: ${JSON.stringify(r.state.start)} → ${JSON.stringify(r.state.end)}`),
  ];
}

function mdRecovery(rows: Row[]): string[] {
  return [
    '| Scenario | Failure | Cycles | Fault outcomes | Fault ms median / max | Later valid: mismatches / errors | Valid latency before → after ms | Retained excl. store MB | Store Δ MB | Handles Δ | Dropped work collected | Verdict |',
    '|---|---|---:|---|---|---|---|---:|---:|---:|---|---|',
    ...rows.map((r) => r.error !== undefined || r.skipped !== undefined ? `| ${r.id} | ${r.error ?? r.skipped} ||||||||||` :
      `| ${r.id} | ${r.failure} | ${r.cycles} | ${Object.entries(r.faultOutcomes).map(([k, v]) => `${k} ×${v}`).join('; ')} | ${r.faultMs.median} / ${r.faultMs.max} | ${r.laterValid.mismatches} / ${r.laterValid.errors} | ${r.validLatencyMs.beforeMedian} → ${r.validLatencyMs.afterMedian} | ${r.memoryMB.retainedExclStore} | ${r.memoryMB.storeDelta} | ${r.handles.delta} | ${r.droppedWork === null ? '—' : `${r.droppedWork.collected}/${r.droppedWork.dropped}`} | **${r.verdict}** |`),
    '', '**Application state at start → end:**', '',
    ...rows.filter((r) => r.state?.end != null).map((r) => `- ${r.id}: ${JSON.stringify(r.state.start)} → ${JSON.stringify(r.state.end)}`),
  ];
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const opt = (n: string): string | undefined => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
  const suite = opt('suite') ?? 'stability';
  if (suite !== 'stability' && suite !== 'recovery') { console.error('--suite must be stability or recovery'); return 2; }
  const tag = opt('tag');
  if (tag !== undefined && !/^[a-z0-9-]{1,32}$/.test(tag)) { console.error('invalid --tag'); return 2; }
  const quick = args.includes('--quick');
  const only = opt('only');
  const pass = args.filter((a) => /^--(a[1-4]|events|cycles)=/.test(a) || a === '--quick');
  const roots = Object.fromEntries((['a1', 'a2', 'a3', 'a4'] as const).flatMap((k) => { const v = opt(k); return v === undefined ? [] : [[k, v]]; }));
  const pre = await preflight(childPeakMB(CHILD_HEAP_MB), settleFromArgs(args));
  if (!pre.ok) { console.error(`refusing to start: ${pre.reason}`); return 2; }
  const ids = (suite === 'stability' ? STABILITY : RECOVERY).map((x) => x.id).filter((id) => only === undefined || id.startsWith(only));
  const rows: Row[] = [];
  const t0 = Date.now();
  for (const id of ids) {
    const step = checkBetweenSteps(childPeakMB(CHILD_HEAP_MB));
    if (!step.ok) { console.error(step.reason); return 3; }
    const r = spawnSync(process.execPath, ['--expose-gc', `--max-old-space-size=${CHILD_HEAP_MB}`, join(HERE, 'child.ts'), suite, id, ...pass], { encoding: 'utf8', shell: false, timeout: 180_000, maxBuffer: 1 << 20 });
    const line = (r.stdout ?? '').trim().split('\n').pop() ?? '';
    let row: Row;
    try { row = JSON.parse(line) as Row; } catch { row = { id, error: r.error !== undefined ? `child: ${r.error.message}` : /heap out of memory/i.test(r.stderr ?? '') ? `heap limit exceeded (${CHILD_HEAP_MB} MB)` : `child exit ${r.status} signal ${r.signal} (stderr not recorded)` }; }
    if (row.id === undefined) row.id = id;
    rows.push(row);
    console.log(`${id.padEnd(30)} ${row.error ?? row.skipped ?? `${row.verdict}  retainedExclStore ${row.memoryMB.retainedExclStore} MB  handlesΔ ${row.handles.delta}`}`);
  }
  const env = { ...envLabel(), childHeapLimitMB: CHILD_HEAP_MB, quick, note: 'Cloud container measurement. NOT a Windows laptop measurement.' };
  const heads = Object.fromEntries(Object.entries(roots).map(([k, v]) => [k, gitHead(v)]));
  const bad = rows.filter((r) => r.error !== undefined || (r.verdict === 'fail' && r.control !== 'fail') || (r.control === 'fail' && r.verdict !== 'fail') || (r.control === 'pass' && r.verdict !== 'pass')).length;
  console.log(`\n${rows.length} runs, ${bad} not as expected, ${Math.round((Date.now() - t0) / 1000)} s`);
  if (args.includes('--write')) {
    const dir = join(HERE, '..', 'results');
    mkdirSync(dir, { recursive: true });
    const name = `resilience-${suite}${quick ? '-quick' : ''}${tag !== undefined ? `-${tag}` : ''}`;
    writeFileSync(join(dir, `${name}.json`), `${JSON.stringify({ generatedAt: new Date().toISOString(), env, heads, rows }, null, 1)}\n`);
    writeFileSync(join(dir, `${name}.md`), [
      `# Agent 7 ${suite === 'stability' ? 'C-13 repeated-workload stability' : 'C-14 resource recovery after errors'}: ${name}`, '',
      `Generated ${new Date().toISOString()} by \`node benchmarks/agent7/resilience/run.ts --suite=${suite}${quick ? ' --quick' : ''} --write\`.`, '',
      `**Environment (cloud container, not the Windows laptop):** Node ${env.node}, ${env.platform}/${env.arch}, ${env.logicalCpus} logical CPUs, ${env.totalMemGB} GB RAM. Child heap limit ${CHILD_HEAP_MB} MB, \`--expose-gc\`.`, '',
      `**Checkouts (read-only):** ${Object.entries(heads).map(([k, v]) => `${k} @ \`${v.slice(0, 12)}\``).join(', ')}`, '',
      'Memory: *settled* = heapUsed + external after forced full GC; *peak (unsettled)* includes garbage not yet collected; *retained* = final − initial (settled); *store* = synthetic in-memory PrivateStore contents (on disk in production), reported separately. See docs/agent7/P72-STABILITY-RECOVERY.md.', '',
      ...(suite === 'stability' ? mdStability(rows) : mdRecovery(rows)), '',
    ].join('\n'));
    console.log(`wrote results/${name}.json and .md`);
  }
  return bad === 0 ? 0 : 1;
}

process.exitCode = await main();
