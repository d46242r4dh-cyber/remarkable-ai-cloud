// Agent 7 P7.3 Part L: bounded adversarial checks (with Agent 9) that complement the E3a adversarial suite
// (`e3a/extraction.ts`, PDFs at 10x) and the A11 / storage / A3 limit checks: declared limits, then 10x where safe.
// Over-limit inputs must be refused EARLY (time and heap before refusal are recorded).
//   A. Agent 2 recognition-helper protocol at 10x (bitmap size, payload, strokes, points, response size, candidates)
//   B. Agent 4 deck additions at 10x the card limit
//   C. Repeated activation, cancellation and restart through Agent 2's public flow (a2pipe): exactly-once
//      delivery, no duplicate after restart, bounded memory and store growth.
//
//   node --expose-gc benchmarks/agent7/adversarial/run.ts --a2=<A2 checkout> --a4=<A4 checkout> [--write] [--tag=p73]
// Synthetic only; cloud [M]; one process, owner-policy preflight with a declared peak.

import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { POLICY, checkBetweenSteps, preflight, settleFromArgs } from '../lib/resourcePolicy.ts';
import { importFrom, settle, slope } from '../resilience/lib.ts';
import { a2Pipe } from '../resilience/a2pipe.ts';

type M = Record<string, any>;
const HERE = dirname(fileURLToPath(import.meta.url));
const MB = 1024 * 1024;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const PEAK_MB = 600;

async function timed(name: string, fn: () => unknown | Promise<unknown>): Promise<M> {
  const h0 = process.memoryUsage().heapUsed; const t = performance.now(); let outcome = 'accepted';
  try { const r = await fn(); if (typeof r === 'string') outcome = r; } catch (e: any) { outcome = `refused:${e?.code ?? e?.name ?? 'error'}`; }
  return { name, outcome, ms: r3(performance.now() - t), heapDeltaMB: r3((process.memoryUsage().heapUsed - h0) / MB) };
}

async function helper(root: string): Promise<M[]> {
  const P = await importFrom<M>(root, 'src/recognition/helper/protocol.ts');
  const L = P.HELPER_LIMITS;
  const req = (input: M) => ({ v: P.PROTOCOL_VERSION, id: 'adv1', task: 'recognize', model: 'trocr-handwritten', regionKind: 'writing', language: 'en', input, limits: { timeoutMs: 5_000, maxCandidates: 3, maxContentChars: 500 } });
  const prob = (r: M) => P.requestProblem(r) ?? 'accepted';
  const rows: M[] = [];
  const side = 2048, okData = Buffer.alloc(side * side, 7).toString('base64');
  rows.push(await timed('bitmap 2048x2048 (at limit, control)', () => prob(req({ kind: 'bitmap', width: side, height: side, encoding: 'gray8-base64', data: okData }))));
  rows.push(await timed('bitmap 20480x20480 declared (10x side), no pixel data allocated', () => prob(req({ kind: 'bitmap', width: 20480, height: 20480, encoding: 'gray8-base64', data: '' }))));
  // inputs are built BEFORE timing, so only the validator's own work is measured
  const big10 = req({ kind: 'bitmap', width: side, height: side, encoding: 'gray8-base64', data: okData.repeat(10) });
  rows.push(await timed('bitmap 2048x2048 with 10x payload (56 MB base64)', () => prob(big10)));
  rows.push(await timed('encodeRequest of the 10x payload', () => { P.encodeRequest(big10); }));
  const manyStrokes = req({ kind: 'strokes', strokes: Array.from({ length: L.maxStrokes * 10 }, () => [[0, 0], [1, 1]]) });
  rows.push(await timed(`strokes ${L.maxStrokes * 10} (10x maxStrokes)`, () => prob(manyStrokes)));
  const manyPoints = req({ kind: 'strokes', strokes: Array.from({ length: 50 }, () => Array.from({ length: (L.maxPoints * 10) / 50 }, (_, i) => [i, i])) });
  rows.push(await timed(`points ${L.maxPoints * 10} in 50 strokes (10x maxPoints)`, () => prob(manyPoints)));
  const big = JSON.stringify({ v: P.PROTOCOL_VERSION, id: 'adv1', ok: true, candidates: [{ content: 'x'.repeat(L.maxResponseBytes * 10), confidence: 0.5 }] });
  rows.push(await timed(`response line ${(big.length / MB).toFixed(1)} MB (10x maxResponseBytes)`, () => { P.parseResponse(big, 'adv1'); }));
  const many = JSON.stringify({ v: P.PROTOCOL_VERSION, id: 'adv1', ok: true, candidates: Array.from({ length: L.maxCandidates * 10 }, () => ({ content: 'a', confidence: 0.5 })) });
  rows.push(await timed(`response with ${L.maxCandidates * 10} candidates (10x)`, () => { P.parseResponse(many, 'adv1'); }));
  return rows;
}

async function deck(root: string): Promise<M[]> {
  const C = await importFrom<M>(root, 'src/study/casStorage.ts');
  const touched = { reads: 0, writes: 0 };
  const vs = { limits: { maxValueBytes: 65_536, keyPattern: '^[A-Za-z0-9_.-]{1,128}$', retainedRevisions: 1 },
    async read() { touched.reads++; return { status: 'absent' }; }, async compareAndSet() { touched.writes++; return true; }, async keys() { touched.reads++; return []; } };
  const store = C.createCasLearningStore(vs);
  const cards = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, front: `front ${i}`, back: `back ${i}` }));
  const rows: M[] = [];
  const n = C.CAS_LIMITS.deckCards * 10; const input = cards(n);
  const r = await timed(`addCards ${n} cards (10x deckCards) refused before storage`, () => store.addCards('course_1', input, null as never));
  rows.push({ ...r, storeReads: touched.reads, storeWrites: touched.writes });
  return rows;
}

async function activation(root: string): Promise<M> {
  const pipe = await a2Pipe(root, { timeoutMs: 2_000 });
  const base = await settle();
  const N = 300; let aborted = 0, answered = 0, restarts = 0; const xs: number[] = [], ys: number[] = [];
  for (let i = 1; i <= N; i++) {
    const ctl = new AbortController();
    if (i % 3 === 0) { pipe.faults.llm = 'hang'; pipe.faults.onLlm = () => { setTimeout(() => ctl.abort(), 5); }; } else { pipe.faults.llm = 'ok'; pipe.faults.onLlm = null; }
    const r = await pipe.ask(i, ctl.signal);
    if (r.outcomes.includes('abandoned') || ctl.signal.aborted) aborted++; else if (r.delivery.includes('delivered')) answered++;
    if (i % 50 === 0) {
      pipe.restart(); restarts++;
      // after a restart, re-handling the unchanged page must not produce a second answer
      const again = await pipe.again();
      if (again.responses !== 0) throw new Error(`duplicate after restart at ${i}`);
      xs.push(i); ys.push((await settle() - base) / MB);
    }
  }
  pipe.faults.llm = 'ok'; pipe.faults.onLlm = null;
  const keys = (await pipe.store.keys('activation')).length + (await pipe.store.keys('ledger')).length;
  return { asks: N, cancelledMidGeneration: aborted, answered, uploads: pipe.uploads(), uploadsEqualAnswered: pipe.uploads() === answered, restarts, duplicateAfterRestart: 0,
    heapMB: ys.map(r3), heapSlopeKBPerAsk: r3(slope(xs, ys) * 1024), storeKeys: keys, storeKeysPerAsk: r3(keys / N) };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const a2 = args.find((a) => a.startsWith('--a2='))?.slice(5), a4 = args.find((a) => a.startsWith('--a4='))?.slice(5);
  if (!a2 || !a4) throw new Error('--a2=<checkout> --a4=<checkout> required');
  const pre = await preflight(PEAK_MB, settleFromArgs(args));
  if (!pre.ok) throw new Error(`resource policy: ${pre.reason}`);
  const out: M = { a2: spawnSync('git', ['-C', a2, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim(), a4: spawnSync('git', ['-C', a4, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim() };
  for (const [name, fn] of [['helper', () => helper(a2)], ['deck', () => deck(a4)], ['activation', () => activation(a2)]] as const) {
    const c = checkBetweenSteps(PEAK_MB); if (!c.ok) { out[name] = { stopped: c.reason }; break; }
    out[name] = await (fn as () => Promise<unknown>)();
    console.log(name, JSON.stringify(out[name]));
  }
  if (args.includes('--write')) {
    const tag = args.find((a) => a.startsWith('--tag='))?.slice(6);
    if (tag !== undefined && !/^[a-z0-9-]{1,32}$/.test(tag)) throw new Error('invalid --tag');
    const dir = join(HERE, '..', 'results'); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `adversarial${tag ? `-${tag}` : ''}.json`), `${JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, platform: process.platform, note: 'Cloud, synthetic. NOT a laptop measurement.', resourcePolicy: { ...POLICY, preflight: pre }, ...out }, null, 1)}\n`);
  }
}
if (import.meta.main) await main();
