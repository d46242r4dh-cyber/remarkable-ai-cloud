// Agent 7 P7.2 Part I: OFFLINE analyzer for the qwen2.5:1.5b measurement plan (docs/agent7/P72-LLM-MEASUREMENT-PLAN.md).
// It runs no model, contacts no server and reads only a JSON-lines file that Agent 1 records on the laptop
// (one line per run; schema below). It applies the UNCHANGED acceptance criteria W-3, W-4, W-5, W-8, W-9, W-10.
//
//   node benchmarks/agent7/llm/analyze.ts <records.jsonl> [--out=<file.md>]
//
// Record schema (durations from Ollama's response are nanoseconds, exactly as Ollama reports them):
//   { cell: string,                      // e.g. "C2-warm-1500-512" (plan §3)
//     state: 'cold' | 'warm-cache' | 'resident',
//     numCtx: number, promptTokensTarget: number, numPredict: number, processor: string,   // `ollama ps` PROCESSOR column
//     ollama: { load_duration, prompt_eval_count, prompt_eval_duration, eval_count, eval_duration, total_duration },
//     availMB: { before, min, after },   // system available memory, sampled every 250 ms
//     vramMB: { before, peak, after },   // nvidia-smi memory.used
//     ollamaPeakMB?: number,             // Ollama process peak working set
//     parse: 'ok' | 'repaired' | 'failed', conformance?: boolean,   // A2 validator outcome
//     unload?: { ms: number, availMBAfter: number, vramMBAfter: number } }

import { readFileSync, writeFileSync } from 'node:fs';

export interface RunRecord {
  cell: string; state: 'cold' | 'warm-cache' | 'resident'; numCtx: number; promptTokensTarget: number; numPredict: number; processor: string;
  ollama: { load_duration: number; prompt_eval_count: number; prompt_eval_duration: number; eval_count: number; eval_duration: number; total_duration: number };
  availMB: { before: number; min: number; after: number }; vramMB: { before: number; peak: number; after: number };
  ollamaPeakMB?: number; parse: 'ok' | 'repaired' | 'failed'; conformance?: boolean;
  unload?: { ms: number; availMBAfter: number; vramMBAfter: number };
  /** Optional: floor + this run's expected peak, declared before the run (stricter than the general floor). */
  requiredMB?: number;
}

/**
 * Acceptance thresholds are unchanged (PERFORMANCE-ACCEPTANCE-CRITERIA.md, laptop W-criteria).
 * The general safety policy is the owner's (P7.3 Part B): 300 MB floor to start and to stop. It supersedes the
 * general 1,000 MB start / 500 MB stop rules. A run may also declare `requiredMB` (floor + its own expected peak):
 * the stricter rule wins. W-4 is an acceptance criterion, not the safety rule, and is unchanged.
 */
export const CRITERIA = Object.freeze({
  startAvailMB: 300, // owner general policy (P7.3 B): ≥ 300 MB available before testing
  stopAvailMB: 300,  // owner general policy: stop below 300 MB
  w3IdleWithModelAvailMB: 3_000,
  w4MinAvailMB: 1_000,
  w5PeakVramMB: 3_200,
  w8ColdLoadS: 10,
  w9WarmMedianS: 8, w9WarmP95S: 12,
  w10TokensPerS: 50,
  minRunsPerCell: 5,
});

const NS = 1e9;
const q = (xs: number[], p: number): number => { if (xs.length === 0) return NaN; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]!; };
const r2 = (x: number): number => Math.round(x * 100) / 100;

export function validate(r: unknown, line: number): RunRecord {
  const o = r as RunRecord;
  const num = (x: unknown, f: string): void => { if (typeof x !== 'number' || !Number.isFinite(x) || x < 0) throw new Error(`line ${line}: ${f} must be a non-negative number`); };
  if (typeof o !== 'object' || o === null || typeof o.cell !== 'string' || !['cold', 'warm-cache', 'resident'].includes(o.state)) throw new Error(`line ${line}: cell/state`);
  for (const f of ['load_duration', 'prompt_eval_count', 'prompt_eval_duration', 'eval_count', 'eval_duration', 'total_duration'] as const) num(o.ollama?.[f], `ollama.${f}`);
  for (const f of ['before', 'min', 'after'] as const) num(o.availMB?.[f], `availMB.${f}`);
  for (const f of ['before', 'peak', 'after'] as const) num(o.vramMB?.[f], `vramMB.${f}`);
  if (!['ok', 'repaired', 'failed'].includes(o.parse)) throw new Error(`line ${line}: parse`);
  if (o.requiredMB !== undefined) num(o.requiredMB, 'requiredMB');
  return o;
}

export function analyze(records: readonly RunRecord[]): { cells: Record<string, unknown>[]; violations: string[] } {
  const by = new Map<string, RunRecord[]>();
  for (const r of records) { const k = `${r.cell}|${r.state}`; by.set(k, [...(by.get(k) ?? []), r]); }
  const cells: Record<string, unknown>[] = [];
  const violations: string[] = [];
  for (const [k, rs] of [...by].sort()) {
    const [cell, state] = k.split('|') as [string, RunRecord['state']];
    const total = rs.map((r) => r.ollama.total_duration / NS);
    const load = rs.map((r) => r.ollama.load_duration / NS);
    const decode = rs.filter((r) => r.ollama.eval_duration > 0).map((r) => r.ollama.eval_count / (r.ollama.eval_duration / NS));
    const prefill = rs.filter((r) => r.ollama.prompt_eval_duration > 0).map((r) => r.ollama.prompt_eval_count / (r.ollama.prompt_eval_duration / NS));
    const minAvail = Math.min(...rs.map((r) => r.availMB.min));
    const peakVram = Math.max(...rs.map((r) => r.vramMB.peak));
    const parseOk = rs.filter((r) => r.parse === 'ok').length, repaired = rs.filter((r) => r.parse === 'repaired').length, failed = rs.filter((r) => r.parse === 'failed').length;
    const conf = rs.filter((r) => r.conformance !== undefined);
    const cpuFallback = rs.filter((r) => !/100% GPU/i.test(r.processor)).length;
    const row = {
      cell, state, runs: rs.length, numCtx: rs[0]!.numCtx, promptTokensTarget: rs[0]!.promptTokensTarget, numPredict: rs[0]!.numPredict,
      totalMedianS: r2(q(total, 0.5)), totalP95S: r2(q(total, 0.95)), loadMedianS: r2(q(load, 0.5)),
      prefillTokPerS: r2(q(prefill, 0.5)), decodeTokPerS: r2(q(decode, 0.5)), promptTokensMedian: q(rs.map((r) => r.ollama.prompt_eval_count), 0.5),
      outputTokensMedian: q(rs.map((r) => r.ollama.eval_count), 0.5), minAvailMB: minAvail, peakVramMB: peakVram,
      parse: { ok: parseOk, repaired, failed }, conformanceRate: conf.length === 0 ? null : r2(conf.filter((r) => r.conformance).length / conf.length),
      notFullyOnGpu: cpuFallback,
      unloadMedianMs: rs.some((r) => r.unload) ? q(rs.filter((r) => r.unload).map((r) => r.unload!.ms), 0.5) : null,
    };
    cells.push(row);
    const v = (msg: string): void => { violations.push(`${cell} (${state}): ${msg}`); };
    if (rs.length < CRITERIA.minRunsPerCell) v(`only ${rs.length} runs (< ${CRITERIA.minRunsPerCell}); not conclusive`);
    if (rs.some((r) => r.availMB.before < Math.max(CRITERIA.startAvailMB, r.requiredMB ?? 0))) v(`a run started below its start rule (general floor ${CRITERIA.startAvailMB} MB, or the run's declared requiredMB if larger); discard it`);
    if (minAvail < CRITERIA.w4MinAvailMB) v(`W-4: available memory fell to ${minAvail} MB (< ${CRITERIA.w4MinAvailMB})${minAvail < CRITERIA.stopAvailMB ? `; below the ${CRITERIA.stopAvailMB} MB stop rule` : ''}`);
    if (peakVram > CRITERIA.w5PeakVramMB) v(`W-5: peak VRAM ${peakVram} MB (> ${CRITERIA.w5PeakVramMB})`);
    if (state === 'cold' && q(load, 0.5) > CRITERIA.w8ColdLoadS) v(`W-8: cold load median ${r2(q(load, 0.5))} s (> ${CRITERIA.w8ColdLoadS})`);
    if (state === 'resident' && Math.abs(rs[0]!.promptTokensTarget - 1_500) <= 300 && rs[0]!.numPredict <= 512) {
      if (q(total, 0.5) > CRITERIA.w9WarmMedianS || q(total, 0.95) > CRITERIA.w9WarmP95S) v(`W-9: warm total ${r2(q(total, 0.5))} s median / ${r2(q(total, 0.95))} s p95 (targets ${CRITERIA.w9WarmMedianS} / ${CRITERIA.w9WarmP95S})`);
    }
    if (cpuFallback === 0 && decode.length > 0 && q(decode, 0.5) < CRITERIA.w10TokensPerS) v(`W-10: decode ${r2(q(decode, 0.5))} tokens/s on the GPU (< ${CRITERIA.w10TokensPerS})`);
    if (cpuFallback > 0) v(`${cpuFallback} run(s) not fully on the GPU (\`ollama ps\`); report separately as CPU fallback, not as W-10 evidence`);
  }
  return { cells, violations };
}

function main(): void {
  const file = process.argv[2];
  if (file === undefined || file.startsWith('--')) { console.error('usage: analyze.ts <records.jsonl> [--out=<file.md>]'); process.exit(2); }
  const records = readFileSync(file, 'utf8').split('\n').map((l, i) => [l.trim(), i + 1] as const).filter(([l]) => l.length > 0).map(([l, i]) => validate(JSON.parse(l), i));
  const { cells, violations } = analyze(records);
  const md = ['# qwen2.5:1.5b measurement analysis', '', `${records.length} runs from \`${file.split(/[\\/]/).pop()}\`. Acceptance thresholds unchanged (W-3, W-4, W-5, W-8, W-9, W-10); owner general policy: start ≥ 300 MB (or the run's requiredMB), stop < 300 MB.`, '',
    '| Cell | State | Runs | ctx | Prompt tok | Out tok | Total median / p95 s | Load s | Prefill tok/s | Decode tok/s | Min avail MB | Peak VRAM MB | Parse ok / repaired / failed | Conformance | Not 100 % GPU |', '|---|---|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|---|---:|---:|',
    ...cells.map((c: any) => `| ${c.cell} | ${c.state} | ${c.runs} | ${c.numCtx} | ${c.promptTokensMedian} | ${c.outputTokensMedian} | ${c.totalMedianS} / ${c.totalP95S} | ${c.loadMedianS} | ${c.prefillTokPerS} | ${c.decodeTokPerS} | ${c.minAvailMB} | ${c.peakVramMB} | ${c.parse.ok} / ${c.parse.repaired} / ${c.parse.failed} | ${c.conformanceRate ?? '—'} | ${c.notFullyOnGpu} |`),
    '', '## Criteria findings', '', ...(violations.length === 0 ? ['None.'] : violations.map((v) => `- ${v}`)), ''].join('\n');
  const out = process.argv.find((a) => a.startsWith('--out='))?.slice(6);
  if (out !== undefined) writeFileSync(out, md); else console.log(md);
}

if (import.meta.main) main();
