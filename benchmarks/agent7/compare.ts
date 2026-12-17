// Agent 7: compare two result sets (same scenarios, same machine, same session ideally).
//   node benchmarks/agent7/compare.ts results/cloud-probe-p71-rerun.json results/cloud-probe-p72.json [--out=results/compare-p71-p72]
// Reports absolute and relative median differences, peak-RSS differences, output size and digest equality.
// "Changed" requires |relative| ≥ 25 % AND |absolute| ≥ 1 ms (noise floor for this container); otherwise "same".

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

interface Row { id: string; size: number; sizeUnit: string; error?: string; wallMs?: { median: number; p95: number }; maxRssPeakMB?: number; outputBytes?: number | null; outputDigest?: string | null }
interface Result { generatedAt: string; env: Record<string, unknown>; probeHeads?: Record<string, string>; rows: Row[] }

const HERE = dirname(fileURLToPath(import.meta.url));
const REL = 0.25, ABS_MS = 1;

export interface Diff { id: string; size: number; unit: string; before: string; after: string; absMs: number | null; rel: number | null; rssDeltaMB: number | null; output: 'same' | 'size-changed' | 'digest-changed' | 'n/a'; verdict: 'faster' | 'slower' | 'same' | 'fixed-error' | 'new-error' | 'still-error' | 'added' | 'removed' }

export function compare(a: Result, b: Result): Diff[] {
  const key = (r: Row): string => `${r.id}@${r.size}`;
  const am = new Map(a.rows.map((r) => [key(r), r])), bm = new Map(b.rows.map((r) => [key(r), r]));
  const keys = [...new Set([...am.keys(), ...bm.keys()])];
  return keys.map((k) => {
    const x = am.get(k), y = bm.get(k);
    const base = { id: (x ?? y)!.id, size: (x ?? y)!.size, unit: (x ?? y)!.sizeUnit };
    const fmt = (r: Row | undefined): string => r === undefined ? '—' : r.error !== undefined ? `ERROR: ${r.error}` : String(r.wallMs!.median);
    if (x === undefined) return { ...base, before: '—', after: fmt(y), absMs: null, rel: null, rssDeltaMB: null, output: 'n/a', verdict: 'added' };
    if (y === undefined) return { ...base, before: fmt(x), after: '—', absMs: null, rel: null, rssDeltaMB: null, output: 'n/a', verdict: 'removed' };
    if (x.error !== undefined || y.error !== undefined) {
      const verdict = x.error !== undefined && y.error !== undefined ? 'still-error' : x.error !== undefined ? 'fixed-error' : 'new-error';
      return { ...base, before: fmt(x), after: fmt(y), absMs: null, rel: null, rssDeltaMB: null, output: 'n/a', verdict };
    }
    const absMs = Math.round((y.wallMs!.median - x.wallMs!.median) * 1000) / 1000;
    const rel = x.wallMs!.median > 0 ? Math.round((absMs / x.wallMs!.median) * 1000) / 1000 : null;
    const changed = rel !== null && Math.abs(rel) >= REL && Math.abs(absMs) >= ABS_MS;
    const output = x.outputDigest == null || y.outputDigest == null ? (x.outputBytes === y.outputBytes ? 'same' : 'size-changed')
      : x.outputDigest === y.outputDigest ? 'same' : x.outputBytes === y.outputBytes ? 'digest-changed' : 'size-changed';
    return { ...base, before: fmt(x), after: fmt(y), absMs, rel, rssDeltaMB: Math.round(((y.maxRssPeakMB ?? 0) - (x.maxRssPeakMB ?? 0)) * 100) / 100, output, verdict: !changed ? 'same' : absMs < 0 ? 'faster' : 'slower' };
  });
}

function main(): number {
  const args = process.argv.slice(2);
  const files = args.filter((x) => !x.startsWith('--'));
  if (files.length !== 2) { console.error('usage: compare.ts <before.json> <after.json> [--out=<prefix>]'); return 2; }
  const [a, b] = files.map((f) => JSON.parse(readFileSync(resolve(HERE, f), 'utf8')) as Result);
  const diffs = compare(a!, b!);
  const out = args.find((x) => x.startsWith('--out='))?.slice(6);
  const lines = [
    `# Comparison: ${files[0]} → ${files[1]}`, '',
    `Before heads: ${JSON.stringify(a!.probeHeads ?? {})}`, `After heads: ${JSON.stringify(b!.probeHeads ?? {})}`, '',
    `Noise rule: a change needs |relative| ≥ ${REL * 100} % and |absolute| ≥ ${ABS_MS} ms. Output: SHA-256 digest of the first iteration's output (same = identical result).`, '',
    '| Scenario | Size | Before median ms | After median ms | Δ ms | Δ % | Δ peak RSS MB | Output | Verdict |', '|---|---:|---:|---:|---:|---:|---:|---|---|',
    ...diffs.map((d) => `| ${d.id} | ${d.size} | ${d.before} | ${d.after} | ${d.absMs ?? ''} | ${d.rel === null ? '' : `${Math.round(d.rel * 100)} %`} | ${d.rssDeltaMB ?? ''} | ${d.output} | ${d.verdict} |`), '',
  ];
  console.log(lines.join('\n'));
  if (out !== undefined) {
    writeFileSync(join(HERE, `${out}.md`), lines.join('\n'));
    writeFileSync(join(HERE, `${out}.json`), `${JSON.stringify(diffs, null, 1)}\n`);
  }
  return 0;
}

if (import.meta.main) process.exitCode = main();
