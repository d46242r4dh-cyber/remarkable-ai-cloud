// E3b step 3: Windows handwriting recognition accuracy on the SYNTHETIC corpus.
// Usage: node scripts/e3b/inkAccuracy.ts [--e3a-parentheses]   (writes nothing; results to stdout)
//
// Per synthetic writer: one 30 s stability check, then two sequential Windows ink
// recognizer processes (no retries), both with whole-run jobs plus one job per measured
// word (word fallback):
//   reconstructed strokes  (the real pipeline)
//   ground-truth strokes   (the recognizer on the fixture's true centre-lines)
// Outputs are composed several ways (strict top-1 with or without splitting merged
// words, and the opt-in 'math-context' selection, which picks only among the engine's
// own candidates and notes every change). A "truth engine" that returns the exact
// characters gives the structural ceiling, so segmentation errors are not blamed on
// the recognizer.
// Strict comparison: no case folding, no symbol mapping; math compared without spaces.
import { CATEGORIES, WRITERS, corpusPdf, type Category } from '../../tests/fixtures/syntheticCorpus.ts';
import { extractNotebook, type PageExtraction } from '../../src/extraction/pageExtraction.ts';
import { composeRecognition, jobStrokes, planRecognition, type ComposedPage, type EngineOutput, type InkJob, type RecognitionPlan, type Selection } from '../../src/recognition/inkRecognition.ts';
import { truthEngineOutput } from '../../tests/helpers/truthEngine.ts';
import { addLine, charAccuracy, emptyTally, lineAccuracy, normalizeMath, normalizeText, wordAccuracy, type Tally } from '../../tests/helpers/recognitionMetrics.ts';
import { windowsInkEngine } from './windowsInkEngine.ts';
import { nodePeakMb, observeStability } from './winrtBridge.ts';

type Run = 'recon-fallback' | 'truth-fallback';
interface Variant { readonly key: string; readonly label: string; readonly run: Run | 'truth-engine'; readonly selection: Selection; readonly splitMerged: boolean }
const VARIANTS: readonly Variant[] = [
  { key: 'A', label: 'reconstructed strokes, whole-line jobs, strict top-1', run: 'recon-fallback', selection: 'top1', splitMerged: false },
  { key: 'C', label: 'reconstructed strokes, whole-line jobs, merged words read separately, strict top-1', run: 'recon-fallback', selection: 'top1', splitMerged: true },
  { key: 'D', label: 'as C plus math-context selection (recommended)', run: 'recon-fallback', selection: 'math-context', splitMerged: true },
  { key: 'E', label: 'ground-truth strokes, whole-line jobs, strict top-1', run: 'truth-fallback', selection: 'top1', splitMerged: false },
  { key: 'F', label: 'ground-truth strokes, as D', run: 'truth-fallback', selection: 'math-context', splitMerged: true },
  { key: 'T', label: 'truth engine: exact characters through our segmentation (structural ceiling)', run: 'truth-engine', selection: 'top1', splitMerged: false },
];
const e3aParentheses = process.argv.includes('--e3a-parentheses');
const DIP = 96 / 72;
const tallies = new Map<string, Tally>();
const tally = (k: string) => tallies.get(k) ?? tallies.set(k, emptyTally()).get(k)!;
const answer = new Map<string, { detected: number; possible: number; falseTriggers: number }>();
let positives = 0;
let negatives = 0;
const examples = new Map<string, string[]>();
const audit = new Map<string, { changes: number; helped: string[]; harmed: string[] }>([['split (C vs A)', { changes: 0, helped: [], harmed: [] }], ['math-context (D vs C)', { changes: 0, helped: [], harmed: [] }]]);
const engine = windowsInkEngine({ prefer: 'English (US)' });
const t0 = performance.now();

for (const [wi, writer] of WRITERS.entries()) {
  const { pdf, pages } = corpusPdf(writer, wi, CATEGORIES, { e3aParentheses });
  const extracted: PageExtraction[] = [];
  extractNotebook(pdf, (p) => extracted.push(p));
  const plans = extracted.map((p) => planRecognition(p, { wordFallback: true }));
  const truthStrokes = (page: PageExtraction, job: InkJob) => job.units.map((u) => {
    const t = pages[page.pageIndex]!.builder.truth.strokes[page.units[u]!.source.shape]!;
    const pts = t.centreline.flatMap(([x, y]) => [Math.round(x * DIP * 100) / 100, Math.round(y * DIP * 100) / 100]);
    if (pts.length === 2) pts.push(pts[0]! + 0.5, pts[1]! + 0.5);
    if (t.closed) pts.push(pts[0]!, pts[1]!);
    return pts;
  });
  const jobsOf = (plans: RecognitionPlan[], strokes: (page: PageExtraction, job: InkJob) => number[][]) =>
    extracted.flatMap((page, pi) => plans[pi]!.jobs.filter((j) => j.units.length > 0).map((j) => ({ id: j.id, strokes: strokes(page, j) })));

  const stable = await observeStability(30);
  console.log(`[${writer.name}] stability 30 s: available ${stable.minMb.toFixed(0)}-${stable.maxMb.toFixed(0)} MB, max lag ${stable.maxLagMs.toFixed(0)} ms`);
  const outputs = new Map<Run, EngineOutput>();
  outputs.set('recon-fallback', await engine.recognize(jobsOf(plans, jobStrokes)));
  outputs.set('truth-fallback', await engine.recognize(jobsOf(plans, truthStrokes)));

  for (const [pi, page] of extracted.entries()) {
    const cp = pages[pi]!;
    const truth = cp.builder.truth;
    const composed = new Map<string, { plan: RecognitionPlan; page: ComposedPage }>();
    for (const v of VARIANTS) {
      const plan = plans[pi]!;
      const out = v.run === 'truth-engine' ? truthEngineOutput(page, truth, plan.jobs) : outputs.get(v.run)!;
      composed.set(v.key, { plan, page: composeRecognition(page, plan, out, { snapshot: 'synthetic', selection: v.selection, splitMerged: v.splitMerged }) });
    }
    for (const tl of cp.lines) {
      const exactBy = new Map<string, boolean>();
      const recBy = new Map<string, string>();
      for (const v of VARIANTS) {
        const { plan, page: c } = composed.get(v.key)!;
        // plan lines whose ink is mostly this truth line, left to right
        const mine = new Set(plan.lines.filter((l) => {
          const votes = plan.jobs.filter((j) => j.id.startsWith(`p${page.pageIndex}-l${l.line}-`)).flatMap((j) => j.units).map((u) => truth.strokes[page.units[u]!.source.shape]!.line);
          return votes.length > 0 && votes.filter((x) => x === tl.truthLine).length * 2 > votes.length;
        }).map((l) => l.line));
        const cl = c.lines.filter((l) => mine.has(l.line)).sort((a, b) => a.bbox[0] - b.bbox[0]);
        const rec = cl.map((l) => (l.command ? 'ANSWER' : l.content)).join(tl.line.math ? '' : ' ');
        for (const key of [`${v.key}|${cp.category}`, `${v.key}|ALL`, `${v.key}|w:${writer.name}`]) addLine(tally(key), rec, tl.truth, tl.line.math);
        const exact = tl.line.math ? normalizeMath(rec) === normalizeMath(tl.truth) : normalizeText(rec) === normalizeText(tl.truth);
        exactBy.set(v.key, exact);
        recBy.set(v.key, rec);
        if (v.key === 'C') audit.get('split (C vs A)')!.changes += cl.reduce((n, l) => n + l.notes.filter((x) => x.startsWith('engine read')).length, 0);
        if (v.key === 'D') audit.get('math-context (D vs C)')!.changes += cl.reduce((n, l) => n + l.notes.filter((x) => x.startsWith('math-context')).length, 0);
        const a = answer.get(v.key) ?? answer.set(v.key, { detected: 0, possible: 0, falseTriggers: 0 }).get(v.key)!;
        const triggered = cl.some((l) => l.command === 'ANSWER');
        if (tl.line.command) { if (triggered) a.detected++; else if (cl.some((l) => l.possibleCommand)) a.possible++; }
        else if (triggered) a.falseTriggers++;
      }
      if (tl.line.command) positives++; else negatives++;
      const show = `${writer.name}: ${JSON.stringify(tl.truth)}`;
      for (const [name, [before, after]] of [['split (C vs A)', ['A', 'C']], ['math-context (D vs C)', ['C', 'D']]] as const) {
        const a = audit.get(name)!;
        if (exactBy.get(before) === true && exactBy.get(after) === false) a.harmed.push(`${show} -> ${JSON.stringify(recBy.get(after))}`);
        if (exactBy.get(before) === false && exactBy.get(after) === true) a.helped.push(`${show}: ${JSON.stringify(recBy.get(before))} -> exact`);
      }
      for (const k of ['A', 'D']) {
        if (exactBy.get(k)) continue;
        const ex = examples.get(`${k}|${cp.category}`) ?? examples.set(`${k}|${cp.category}`, []).get(`${k}|${cp.category}`)!;
        if (ex.length < 3) ex.push(`${show} -> ${JSON.stringify(recBy.get(k))}${exactBy.get('T') ? '' : ' [structural: segmentation]'}`);
      }
    }
  }
}

const pct = (v: number) => (Number.isNaN(v) ? '   -  ' : `${(100 * v).toFixed(1).padStart(5)}%`);
console.log(`\nSYNTHETIC handwriting only; Windows ink recognizer (WinRT InkRecognizerContainer, English (US)); ${e3aParentheses ? 'E3a parentheses' : 'curved parentheses'}`);
console.log(`8 lines x 8 categories x ${WRITERS.length} writers = ${8 * 8 * WRITERS.length} lines per variant. Not real-handwriting accuracy.`);
console.log('char = 1 - character error rate; word = truth words recovered in order (text lines only); line = whole line / equation exactly right.\n');
for (const v of VARIANTS) {
  if (v.key !== 'A' && v.key !== 'D' && v.key !== 'T') continue;
  console.log(`== ${v.key}: ${v.label}`);
  console.log('category         |  char  |  word  |  line/equation');
  for (const c of [...CATEGORIES, 'ALL' as Category]) {
    const t = tallies.get(`${v.key}|${c}`)!;
    console.log(`${c.padEnd(16)} | ${pct(charAccuracy(t))} | ${pct(wordAccuracy(t))} | ${pct(lineAccuracy(t))} (${t.linesExact}/${t.lines})`);
  }
  console.log('');
}
console.log('== all variants: lines exactly right per category (of 24), and overall');
console.log(`variant | ${CATEGORIES.map((c) => c.slice(0, 7).padStart(7)).join(' ')} |   char   word   line | ${WRITERS.map((w) => w.name).join('/')}`);
for (const v of VARIANTS) {
  const all = tallies.get(`${v.key}|ALL`)!;
  console.log(`   ${v.key}    | ${CATEGORIES.map((c) => String(tallies.get(`${v.key}|${c}`)!.linesExact).padStart(7)).join(' ')} | ${pct(charAccuracy(all))} ${pct(wordAccuracy(all))} ${pct(lineAccuracy(all))} | ${WRITERS.map((w) => tallies.get(`${v.key}|w:${w.name}`)!.linesExact).join('/')}`);
}
for (const v of VARIANTS) console.log(`   ${v.key} = ${v.label}`);
console.log(`\nANSWER command (top candidate exactly "ANSWER", alone on its line): ${positives} positives, ${negatives} negatives`);
for (const v of VARIANTS) { const a = answer.get(v.key)!; console.log(`  ${v.key}: detected ${a.detected}/${positives}; only among alternatives ${a.possible}; false triggers ${a.falseTriggers}/${negatives}`); }
for (const [name, a] of audit) {
  console.log(`\n${name}: ${a.changes} changes noted; lines made exact ${a.helped.length}; exact lines broken ${a.harmed.length}`);
  for (const h of a.helped) console.log(`  FIXED  ${h}`);
  for (const h of a.harmed) console.log(`  BROKEN ${h}`);
}
console.log('\nerror examples (A strict baseline, D recommended; first 3 per category):');
for (const [k, v] of [...examples].sort()) console.log(`  ${k}:\n    ${v.join('\n    ')}`);
console.log('\nengine runs (one PowerShell process each, sequential):');
for (const r of engine.runs) console.log(`  jobs ${String(r.jobs).padStart(3)}, ink ${r.inkMs} ms (${(r.inkMs / r.jobs).toFixed(0)} ms/job), process ${r.processMs} ms, wall ${r.wallMs.toFixed(0)} ms, peak working set ${r.peakWorkingSetMb} MB, min available ${r.minAvailableMb.toFixed(0)} MB, exit ${r.exit}`);
console.log(`recognizer: ${[...new Set(engine.runs.map((r) => r.recognizer))].join(', ')}`);
console.log(`node peak RSS ${nodePeakMb().toFixed(0)} MB; total ${((performance.now() - t0) / 1000).toFixed(0)} s`);
