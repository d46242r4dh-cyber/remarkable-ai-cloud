// Agent 7 P7.3 Part D: re-verification of Agent 2's open items on Agent 2's latest code (synthetic only).
//   H-1  bitmap base64: Agent 2's pure-JS encoder vs Buffer (identical output; time) and request validation cost.
//   S-4  abandoned generation: a provider that IGNORES abort keeps running; does handle() return promptly,
//        is the chatbot timer cleared, and is the late result discarded (no response, no upload)?
//   U-1  unchanged page: re-handling identical pages must produce no new answer and no upload.
// Usage (from the repository root):
//   node --expose-gc benchmarks/agent7/a2/remediation.ts --a2=<checkout> [--write] [--tag=p73]
// Evidence: cloud container [M]; never laptop evidence.

import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { a2Pipe } from '../resilience/a2pipe.ts';
import { envLabel } from '../lib/resourcePolicy.ts';

type M = Record<string, any>;
const HERE = dirname(fileURLToPath(import.meta.url));
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const timers = () => process.getActiveResourcesInfo().filter((x) => x === 'Timeout').length;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function base64Check(root: string): Promise<M> {
  const P = await import(pathToFileURL(join(root, 'src', 'recognition', 'helper', 'protocol.ts')).href);
  let s = 12345; const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s >>> 24; };
  let mismatches = 0, cases = 0;
  for (let n = 0; n < 64; n++) { const b = Uint8Array.from({ length: n }, rnd); cases++; if (P.base64(b) !== Buffer.from(b).toString('base64')) mismatches++; }
  for (const n of [1000, 65537, 256 * 256, 1024 * 1024 + 1]) { const b = Uint8Array.from({ length: n }, rnd); cases++; if (P.base64(b) !== Buffer.from(b).toString('base64')) mismatches++; }
  const rows: M[] = [];
  for (const side of [256, 1024, 2048]) {
    const px = Uint8Array.from({ length: side * side }, rnd);
    const tJs: number[] = [], tBuf: number[] = [], tEnc: number[] = [];
    let same = true;
    for (let i = 0; i < 5; i++) {
      let t = performance.now(); const a = P.base64(px); tJs.push(performance.now() - t);
      t = performance.now(); const b = Buffer.from(px.buffer, px.byteOffset, px.byteLength).toString('base64'); tBuf.push(performance.now() - t);
      if (a !== b) same = false;
      const req = { protocol: P.PROTOCOL_VERSION, id: 'r1', op: 'recognize', input: { kind: 'bitmap', width: side, height: side, encoding: 'gray8-base64', data: b } };
      t = performance.now();
      try { P.encodeRequest(req); } catch { /* shape may differ by version: timing of validation still recorded */ }
      tEnc.push(performance.now() - t);
    }
    rows.push({ side, pureJsMs: r3(med(tJs)), bufferMs: r3(med(tBuf)), identical: same, encodeRequestMs: r3(med(tEnc)) });
  }
  return { cases, mismatches, rows };
}

async function abandoned(root: string, ignoreMs: number, abortAfterMs: number): Promise<M> {
  const pipe = await a2Pipe(root, { timeoutMs: 2_000 });
  await pipe.ask(0); // warm, one normal answer delivered
  const uploads0 = pipe.uploads();
  const responses0 = (await pipe.store.keys('activation')).filter((k: string) => k.startsWith('resp-')).length;
  let lateAt = -1, abortAt = -1;
  const ctl = new AbortController();
  pipe.faults.llm = 'ignore'; pipe.faults.ignoreMs = ignoreMs;
  pipe.faults.onLlm = () => { setTimeout(() => { abortAt = performance.now(); ctl.abort(); }, abortAfterMs); };
  pipe.faults.onLate = () => { lateAt = performance.now(); };
  const t0 = performance.now();
  const r = await pipe.ask(1, ctl.signal);
  const returnedAt = performance.now();
  const timersAtReturn = timers();
  await sleep(ignoreMs + 200); // let the ignoring provider finish
  const responses1 = (await pipe.store.keys('activation')).filter((k: string) => k.startsWith('resp-')).length;
  pipe.faults.llm = 'ok'; pipe.faults.onLlm = null; pipe.faults.onLate = null;
  return {
    ignoreMs, abortAfterMs, flow: r.flow, outcomes: r.outcomes,
    returnAfterAbortMs: r3(returnedAt - abortAt), totalMs: r3(returnedAt - t0),
    providerFinishedAfterReturnMs: lateAt < 0 ? null : r3(lateAt - returnedAt),
    timersPendingAtReturn: timersAtReturn, timersNote: 'includes the harness stub provider own sleep timer (1); 0 after it finishes means the chatbot timer was cleared',
    timersPendingAfterLate: timers(),
    lateResultStored: responses1 > responses0, uploadsAfterLate: pipe.uploads() - uploads0,
  };
}

async function unchanged(root: string): Promise<M> {
  const pipe = await a2Pipe(root, { timeoutMs: 2_000 });
  await pipe.ask(0);
  const u0 = pipe.uploads(), rec0 = pipe.recognitions();
  const rows: M[] = [];
  for (let i = 0; i < 5; i++) { const t = performance.now(); const r = await pipe.again(); rows.push({ ...r, ms: r3(performance.now() - t) }); }
  return { repeats: rows.length, newResponses: rows.reduce((a, r) => a + r.responses, 0), uploads: pipe.uploads() - u0, recognitions: pipe.recognitions() - rec0,
    medianMs: r3(med(rows.map((r) => r.ms))), flows: [...new Set(rows.map((r) => `${r.flow}|${r.outcomes}`))] };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const root = args.find((a) => a.startsWith('--a2='))?.slice(5);
  if (!root) throw new Error('--a2=<checkout> required');
  const b64 = await base64Check(root);
  const ab: M[] = [];
  for (const [ignoreMs, abortAfterMs] of [[1_500, 100], [4_000, 100]] as const) ab.push(await abandoned(root, ignoreMs, abortAfterMs));
  const un = await unchanged(root);
  const out = { generatedAt: new Date().toISOString(), a2: spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim(),
    env: { ...envLabel(), note: 'Cloud container, synthetic data. NOT a laptop measurement.' },
    base64: b64, abandonedGeneration: ab, unchanged: un };
  console.log(JSON.stringify(out, null, 1));
  if (args.includes('--write')) {
    const tag = args.find((a) => a.startsWith('--tag='))?.slice(6);
    if (tag !== undefined && !/^[a-z0-9-]{1,32}$/.test(tag)) throw new Error('invalid --tag');
    const dir = join(HERE, '..', 'results'); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `a2-remediation${tag ? `-${tag}` : ''}.json`), `${JSON.stringify(out, null, 1)}\n`);
  }
}
if (import.meta.main) await main();
