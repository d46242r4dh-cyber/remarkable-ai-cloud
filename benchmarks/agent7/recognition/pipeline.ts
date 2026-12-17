// Agent 7 RH (recognition hardware feasibility): host-side cost of Agent 1's recognition path, without any engine.
//
//   node --expose-gc benchmarks/agent7/recognition/pipeline.ts --a1=<checkout> [--write] [--tag=x] [--settle=30]
//
// Read-only import of Agent 1's code at a checkout. Synthetic data only: Agent 1's own E3b corpus
// (tests/fixtures/syntheticCorpus.ts, 8 category pages per writer) plus the dense E3a page builder.
// No recognizer, model, Windows API, tablet or network is used. The "engine" is Agent 1's ground-truth
// helper (tests/helpers/truthEngine.ts), so recognition itself costs ~0 here: what is measured is everything
// the bridge does around a recognizer.
//
// Per page it records:
//   - extraction stage times (Agent 1's onStage hook): pdf, vectors, reconstruction, segmentation, output;
//   - planning: jobs, strokes and points handed to the engine, and the JSON bytes of that hand-off
//     (the stdin payload of a recognizer process);
//   - composition time;
//   - heap after the page (gc'd) and the process peak RSS.
// The reconstruction stage is what a native pen-stroke source (.rm strokes, Agent 1 E3e) would remove.
// Cloud container measurement. NOT a laptop measurement.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { POLICY, checkBetweenSteps, envLabel, preflight, settleFromArgs } from '../lib/resourcePolicy.ts';

type M = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const args = process.argv.slice(2);
const arg = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const TAG = ((t) => { if (t !== undefined && !/^[a-z0-9-]{1,32}$/.test(t)) throw new Error('invalid --tag'); return t ? `-${t}` : ''; })(arg('tag'));
const MB = 1_048_576;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const gc = (): void => { (globalThis as { gc?: () => void }).gc?.(); };
const heapMB = () => { const m = process.memoryUsage(); return r3((m.heapUsed + m.external + m.arrayBuffers) / MB); };
const rssPeakMB = () => r3(process.resourceUsage().maxRSS / 1024);
const PEAK_MB = 400; // declared: one page at a time, 512 MB heap cap is never approached (measured < 60 MB)

async function load(root: string): Promise<M> {
  const imp = (p: string) => import(pathToFileURL(join(root, p)).href);
  const [px, rec, corpus, truth, fx] = await Promise.all([
    imp('src/extraction/pageExtraction.ts'), imp('src/recognition/inkRecognition.ts'),
    imp('tests/fixtures/syntheticCorpus.ts'), imp('tests/helpers/truthEngine.ts'), imp('tests/fixtures/syntheticHandwriting.ts')]);
  return { ...px, ...rec, ...corpus, ...truth, ...fx };
}

interface Row {
  source: string; page: string; skeleton: string;
  stagesMs: Record<string, number>; extractMs: number;
  units: number; jobs: number; engineStrokes: number; enginePoints: number; payloadBytes: number;
  planMs: number; composeMs: number; lines: number; heapAfterMB: number; error?: string;
}

function runPdf(A: M, source: string, pdf: Uint8Array, truths: readonly M[] | null, skeleton: boolean | 'always'): Row[] {
  const rows: Row[] = [];
  const stages = new Map<number, Record<string, number>>();
  const pages: M[] = [];
  try {
    A.extractNotebook(pdf, (p: M) => { pages.push(p); }, {
      skeleton,
      onStage: (s: string, i: number | null, ms: number) => {
        const k = i ?? -1; const o = stages.get(k) ?? {}; o[s] = r3((o[s] ?? 0) + ms); stages.set(k, o);
      },
    });
  } catch (e) {
    return [{ source, page: '*', skeleton: String(skeleton), stagesMs: {}, extractMs: 0, units: 0, jobs: 0, engineStrokes: 0, enginePoints: 0, payloadBytes: 0, planMs: 0, composeMs: 0, lines: 0, heapAfterMB: heapMB(), error: (e as Error).message.slice(0, 80) }];
  }
  pages.forEach((page, i) => {
    const st = stages.get(i) ?? {};
    const t0 = performance.now();
    const plan = A.planRecognition(page, {});
    const planMs = performance.now() - t0;
    const jobs = plan.jobs.map((j: M) => ({ id: j.id, strokes: A.jobStrokes(page, j) }));
    const engineStrokes = jobs.reduce((s: number, j: M) => s + j.strokes.length, 0);
    const enginePoints = jobs.reduce((s: number, j: M) => s + j.strokes.reduce((t: number, k: number[]) => t + k.length / 2, 0), 0);
    const payloadBytes = Buffer.byteLength(JSON.stringify(jobs));
    let composeMs = 0, lines = 0;
    if (truths !== null) {
      const out = A.truthEngineOutput(page, truths[i], plan.jobs);
      const t1 = performance.now();
      const c = A.composeRecognition(page, plan, out, { snapshot: 'synthetic-snapshot' });
      composeMs = performance.now() - t1;
      lines = c.lines.length;
    }
    gc();
    rows.push({
      source, page: String(i), skeleton: String(skeleton), stagesMs: st,
      extractMs: r3(Object.values(st).reduce((s, v) => s + v, 0)),
      units: page.units.length, jobs: plan.jobs.length, engineStrokes, enginePoints: Math.round(enginePoints), payloadBytes,
      planMs: r3(planMs), composeMs: r3(composeMs), lines, heapAfterMB: heapMB(),
    });
  });
  return rows;
}

const ALPHA = 'oceltxvwznuasr0123457';
function densePdf(A: M, lines: number, seed: number): Uint8Array {
  const b = new A.PageBuilder();
  const r = A.rng(seed);
  const g = b.region('text');
  for (let l = 0; l < lines; l++) {
    let s = '';
    for (let w = 0; w < 7; w++) { const len = 2 + Math.floor(r() * 5); for (let k = 0; k < len; k++) s += ALPHA[Math.floor(r() * ALPHA.length)]; s += ' '; }
    b.newLine(); b.text(s.trim(), 12, 20 + l * 19, 12, g, { seed: seed + l, jitter: 0.5 });
  }
  return A.buildHandwritingPdf([{ builder: b }]).pdf;
}

async function main(): Promise<number> {
  const root = arg('a1');
  if (root === undefined) { console.error('--a1=<checkout> required'); return 2; }
  const pre = await preflight(PEAK_MB, settleFromArgs(args));
  if (!pre.ok) { console.error(`resource policy: ${pre.reason}`); return 3; }
  const A = await load(root);
  const rows: Row[] = [];
  for (const skeleton of [true, false] as const) {
    for (let wi = 0; wi < 2; wi++) {
      const c = checkBetweenSteps(PEAK_MB); if (!c.ok) { console.error(c.reason); break; }
      const { pdf, pages } = A.corpusPdf(A.WRITERS[wi], wi);
      // Agent 1's truth engine needs the page truth; corpusPdf pages carry the builder whose truth() gives it.
      const truths = pages.map((p: M) => p.builder.truth);
      rows.push(...runPdf(A, `corpus-${A.WRITERS[wi].name}`, pdf, truths.every((t: M) => t) ? truths : null, skeleton));
    }
    const c = checkBetweenSteps(PEAK_MB); if (!c.ok) { console.error(c.reason); break; }
    try { rows.push(...runPdf(A, 'dense-text-30-lines', densePdf(A, 30, 7), null, skeleton)); }
    catch (e) { rows.push({ source: 'dense-text-30-lines', page: '*', skeleton: String(skeleton), stagesMs: {}, extractMs: 0, units: 0, jobs: 0, engineStrokes: 0, enginePoints: 0, payloadBytes: 0, planMs: 0, composeMs: 0, lines: 0, heapAfterMB: heapMB(), error: (e as Error).message.slice(0, 80) }); }
  }
  const out = { generatedAt: new Date().toISOString(), env: { ...envLabel(), note: 'Cloud container, synthetic pages, no recognizer. NOT a laptop measurement.' }, resourcePolicy: { ...POLICY, preflight: pre }, rssPeakMB: rssPeakMB(), rows };
  for (const r of rows) console.log(`${r.source.padEnd(22)} p${r.page.padEnd(2)} skel=${r.skeleton.padEnd(5)} ${r.error ?? `extract ${r.extractMs} ms (recon ${r.stagesMs.reconstruction ?? 0}) jobs ${r.jobs} pts ${r.enginePoints} payload ${r.payloadBytes} B plan ${r.planMs} compose ${r.composeMs} heap ${r.heapAfterMB}`}`);
  console.log(`peak RSS ${out.rssPeakMB} MB`);
  if (args.includes('--write')) {
    const dir = join(import.meta.dirname, '..', 'results');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `recognition-pipeline${TAG}.json`), JSON.stringify(out, null, 1) + '\n');
    console.log(`wrote results/recognition-pipeline${TAG}.json`);
  }
  return 0;
}
process.exitCode = await main();
