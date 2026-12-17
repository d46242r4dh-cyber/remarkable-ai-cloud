// E3c-R: recognition experiments on the ONE authorized E2 PDF, scored against the owner's
// saved independent transcription (owner authorization, 2026-12-15).
//
//   node scripts/e3c/investigate.ts <reference run folder> <transcription.json>
//
// One variable at a time, all scored with the comparison page's own scorer (SCORING_JS):
//   reconstruction  E3c outline fits only (as in the E3c run) | E3c-R default: raster skeletons
//                   where outline fits fail | skeletons for every outline unit (measurement only)
//   stroke order    PDF drawing order (as in the E3c run) | estimated writing order
//                   (PlanOptions.strokeOrder 'auto', from geometry only) | left to right
//   pipeline        the E3c composition (strict and recommended), unchanged
//   whole line      the line's ink as ONE engine job, read as text (no maths split)
//   checks          every stroke's points reversed; coordinates doubled
//   outlines        the PDF outline rings themselves as strokes (no reconstruction)
//   image OCR       Windows.Media.Ocr on images rendered from the PDF vectors: each line
//                   cropped, and the whole page (OCR lines assigned to the transcribed lines
//                   by vertical overlap)
//
// Rules: one ink recognizer process and one OCR process, each after a 30 s stability check;
// sequential; no retries; stop below 300 MB available. The tablet gate must be closed.
// The transcription is read, never modified, and never used to choose an output: it is
// only the yardstick. "Best among engine alternatives" is a diagnostic upper bound only.
//
// Privacy: the terminal shows NUMBERS ONLY (accuracies, counts, timings, memory). The text of
// every variant goes to a new private folder beside the data folder
// (<LocalAppData>\reMarkableAIBridge\recognition\e3cr-<stamp>\), never to the terminal.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { BridgeError } from '../../src/errors.ts';
import { PHYSICAL_EXPERIMENTS_ENABLED } from '../../src/safety/networkGuard.ts';
import { productionDataRoot } from '../../src/storage/snapshotStore.ts';
import { extractNotebook, type PageExtraction } from '../../src/extraction/pageExtraction.ts';
import { openPdf } from '../../src/extraction/pdfDocument.ts';
import { extractPageVectors } from '../../src/extraction/vectorContent.ts';
import { renderPage } from '../../src/extraction/render.ts';
import { composeRecognition, jobStrokes, planRecognition, type EngineOutput, type EngineWord, type RecognitionPlan, type StrokeOrderDecision } from '../../src/recognition/inkRecognition.ts';
import { windowsInkEngine } from '../e3b/windowsInkEngine.ts';
import { MEMORY_FLOOR_MB, nodePeakMb, observeStability, runWinRt } from '../e3b/winrtBridge.ts';
import { SCORING_JS } from './reviewPage.ts';
import { Stop, folderState, readTranscription, snapshotInput } from './privateInput.ts';

const say = (s: string) => console.log(s);
const availableMb = () => os.freemem() / 1048576;
const DIP = 96 / 72;
const LINE_DPIS = [150, 200, 300] as const;
const PAGE_DPIS = [200, 300] as const;
type Recon = 'e3c' | 'default' | 'always';
const RECONS: readonly Recon[] = ['e3c', 'default', 'always'];
const RECON_OPTION: Record<Recon, boolean | 'always'> = { e3c: false, default: true, always: 'always' };
const RECON_LABEL: Record<Recon, string> = { e3c: 'E3c outline fits', default: 'E3c-R skeleton fallback', always: 'skeleton everywhere' };
type Order = 'drawing' | 'auto' | 'left-to-right';
const ORDER_LABEL: Record<Order, string> = { drawing: 'drawing order', auto: 'writing order', 'left-to-right': 'left to right' };
/** Pipeline runs: [reconstruction, stroke order]. The first is the E3c run exactly. */
const PIPELINES: ReadonlyArray<readonly [Recon, Order]> = [['e3c', 'drawing'], ['e3c', 'auto'], ['default', 'drawing'], ['default', 'auto'], ['always', 'auto']];
/** Whole-line runs: [reconstruction, stroke order, transform]. */
type Transform = 'none' | 'reverse-points' | 'x2';
const WHOLE_LINES: ReadonlyArray<readonly [Recon, Order, Transform]> = [
  ['e3c', 'drawing', 'none'], ['e3c', 'auto', 'none'],
  ['default', 'drawing', 'none'], ['default', 'auto', 'none'], ['default', 'left-to-right', 'none'],
  ['default', 'auto', 'reverse-points'], ['default', 'auto', 'x2'],
  ['always', 'auto', 'none'],
];
const TRANSFORM_LABEL: Record<Transform, string> = { none: '', 'reverse-points': ', points reversed', x2: ', coordinates x2' };

interface Tally { chars: number; charErrors: number; words: number; wordsCorrect: number; lines: number; linesExact: number }
interface Scorer {
  scoreRun(data: unknown, tr: unknown): { runs: Record<'strict' | 'recommended', { tallies: Record<string, Tally> }>; perLine: Record<string, Record<'strict' | 'recommended', { exact: boolean; charErrors: number; chars: number }>> };
  charAccuracy(t: Tally): number; wordAccuracy(t: Tally): number;
  levenshtein(a: readonly string[], b: readonly string[]): number;
  readableMath(s: string): string; normalizeText(s: string): string; stripCrossedOut(s: string): string; isMath(c: string): boolean;
}
interface RefLine { key: string; number: number; mode: 'text' | 'math'; guess: string; crossedOut: number; strict: { content: string; command: string | null; possibleCommand: boolean } }

const pct = (x: number) => (Number.isNaN(x) ? '   n/a' : `${(100 * x).toFixed(1).padStart(5)}%`);
const minX = (s: readonly number[]) => { let m = Infinity; for (let i = 0; i < s.length; i += 2) m = Math.min(m, s[i]!); return m; };

/** Every unit the pipeline gives the engine for a line (all its part jobs), as one set. */
function planLineUnits(plan: RecognitionPlan, line: number): number[] {
  const lp = plan.lines.find((l) => l.line === line);
  if (lp === undefined) return [];
  const jobIds = lp.parts.flatMap((p) => (p.kind === 'fraction' ? [p.numerator, p.denominator] : [p.job]));
  const ids = new Set<number>();
  for (const id of jobIds) for (const u of plan.jobs.find((j) => j.id === id)?.units ?? []) ids.add(u);
  return [...ids];
}
/** Same rule as the planner's job order (PlanOptions.strokeOrder), for one whole-line job. */
function ordered(page: PageExtraction, units: readonly number[], used: StrokeOrderDecision['used']): number[] {
  const by = new Map(page.units.map((u) => [u.id, u]));
  return [...units].sort((a, b) => {
    const A = by.get(a)!, B = by.get(b)!;
    if (used === 'left-to-right') return A.bbox[0] - B.bbox[0] || a - b;
    const d = A.drawingOrder - B.drawingOrder;
    return (used === 'reverse-drawing' ? -d : d) || a - b;
  });
}
function textOf(words: readonly EngineWord[] | undefined, strokes: readonly (readonly number[])[]): { top: string; words: string[][] } {
  const ws = [...(words ?? [])].sort((a, b) => Math.min(...a.strokes.map((i) => minX(strokes[i] ?? []))) - Math.min(...b.strokes.map((i) => minX(strokes[i] ?? []))));
  return { top: ws.map((w) => w.candidates[0] ?? '').join(' '), words: ws.map((w) => [...w.candidates]) };
}

async function main(): Promise<void> {
  const tStart = performance.now();
  let stage = 'checks';
  let partial: string | null = null;
  try {
    const [refDir, trFile] = process.argv.slice(2);
    if (refDir === undefined || trFile === undefined) throw new Stop('usage: node scripts/e3c/investigate.ts <reference run folder> <transcription.json>');
    say('E3c-R recognition experiments: the single authorized E2 PDF, on this PC only; numbers only');
    if (PHYSICAL_EXPERIMENTS_ENABLED) throw new Stop('the tablet gate is open; refusing to run');
    if (availableMb() < MEMORY_FLOOR_MB) throw new Stop(`available memory ${availableMb().toFixed(0)} MB is below the ${MEMORY_FLOOR_MB} MB floor; nothing processed`);
    const dataRoot = productionDataRoot();
    const before = folderState(dataRoot);
    const input = snapshotInput();
    const tr = readTranscription(trFile, input.sha256);
    let ref: { inputSha256: string; run: string; lines: RefLine[] };
    try { ref = JSON.parse(fs.readFileSync(path.join(refDir, 'review-data.json'), 'utf8')); } catch { throw new Stop('reference run: review-data.json not readable'); }
    if (ref.inputSha256 !== input.sha256) throw new Stop('reference run: made from a different PDF');
    if (tr.run !== ref.run) throw new Stop('transcription: made for a different run than the reference');
    say(`input: 1 snapshot, manifest valid; transcription: ${Object.keys(tr.lines).length} lines, matches the PDF and the reference run (contents not shown)`);
    const ctx: Record<string, unknown> = {};
    vm.runInNewContext(`${SCORING_JS};this.E3C = E3C;`, ctx);
    const E = ctx.E3C as Scorer;

    // 1. extraction with each reconstruction; the lines must be those the owner transcribed
    stage = 'extraction';
    const doc = openPdf(input.bytes);
    const vectors = doc.pages.map((p) => extractPageVectors(doc, p));
    const ext = {} as Record<Recon, PageExtraction[]>;
    const extMs = {} as Record<Recon, number>;
    for (const r of RECONS) {
      const t = performance.now();
      const pages: PageExtraction[] = [];
      extractNotebook(input.bytes, (p) => pages.push(p), { skeleton: RECON_OPTION[r] });
      extMs[r] = performance.now() - t;
      ext[r] = pages;
    }
    const planOf = new Map<string, { S: RecognitionPlan[]; R: RecognitionPlan[] }>();
    const plans = (r: Recon, o: Order) => {
      const k = `${r}/${o}`;
      let p = planOf.get(k);
      if (p === undefined) {
        p = { S: ext[r].map((pg) => planRecognition(pg, { wordFallback: false, strokeOrder: o })), R: ext[r].map((pg) => planRecognition(pg, { wordFallback: true, strokeOrder: o })) };
        planOf.set(k, p);
      }
      return p;
    };
    const lineSig = (r: Recon) => plans(r, 'drawing').S.flatMap((pl, pi) => pl.lines.map((l) => `p${ext[r][pi]!.pageIndex}-l${l.line}:${l.bbox.map((v) => Math.round(v * 2)).join(',')}`)).join('|');
    const refKeys = ref.lines.map((l) => l.key).join('|');
    const e3cKeys = plans('e3c', 'drawing').S.flatMap((pl, pi) => pl.lines.map((l) => `p${ext.e3c[pi]!.pageIndex}-l${l.line}`)).join('|');
    if (e3cKeys !== refKeys) throw new Stop('the E3c reconstruction no longer gives the reference run\'s lines; transcription cannot be applied');
    const sameLines: Record<Recon, boolean> = { e3c: true, default: lineSig('default') === lineSig('e3c'), always: lineSig('always') === lineSig('e3c') };
    for (const r of RECONS) {
      const area = (pi: number, u: PageExtraction['units'][number]) => { const s = vectors[pi]!.shapes[u.source.shape]!; let a = 0; u.source.subpaths.forEach((k, i) => { const g = s.subpaths[k]!; let s2 = 0; const m = g.length / 2; for (let j = 0; j < m; j++) { const n = (j + 1) % m; s2 += g[2 * j]! * g[2 * n + 1]! - g[2 * n]! * g[2 * j + 1]!; } a += (i === 0 ? 1 : -1) * Math.abs(s2) / 2; }); return Math.max(0, a); };
      let all = 0, none = 0, iouA = 0, iouW = 0;
      const st: Record<string, number> = {};
      ext[r].forEach((p, pi) => p.units.forEach((u) => { const a = area(pi, u); all += a; st[u.reconstruction] = (st[u.reconstruction] ?? 0) + 1; if (u.centreline === null) none += a; else if (u.iou !== null) { iouA += u.iou * a; iouW += a; } }));
      const writtenOver = ext[r].reduce((n, p) => n + p.corrections.reduce((m, c) => m + c.earlier.length, 0), 0);
      say(`reconstruction ${RECON_LABEL[r]}: extraction ${extMs[r].toFixed(0)} ms; units ${Object.values(st).reduce((a, b) => a + b, 0)}: ${Object.entries(st).map(([k, v]) => `${k} ${v}`).join(', ')}; ink area without centre-line ${(100 * none / Math.max(1e-9, all)).toFixed(1)}%; area-weighted IoU ${(iouA / Math.max(1e-9, iouW)).toFixed(2)}; written-over units ${writtenOver}; same lines as the transcribed run: ${sameLines[r] ? 'yes' : 'NO'}`);
    }
    const decision = plans('default', 'auto').S.map((p) => p.strokeOrder);
    say(`writing-order estimate (geometry only): ${decision.map((d) => `page ${d.strokes} strokes, Kendall tau of drawing order vs reading order ${d.tau === null ? 'n/a' : d.tau.toFixed(2)} -> ${d.used}`).join('; ')}`);

    // 2. engine jobs for every variant, in one process
    stage = 'jobs';
    const jobs: { id: string; strokes: number[][] }[] = [];
    const strokesOf = new Map<string, number[][]>();
    // A job without ink is never sent (the recognizer rejects an empty stroke container),
    // exactly as realRecognition.ts does; it reads as no answer.
    const add = (id: string, strokes: number[][]) => { strokesOf.set(id, strokes); if (strokes.length > 0) jobs.push({ id, strokes }); };
    for (const [r, o] of PIPELINES) {
      if (!sameLines[r]) continue;
      ext[r].forEach((page, pi) => { for (const m of ['S', 'R'] as const) for (const j of plans(r, o)[m][pi]!.jobs) add(`${r}/${o}|${m}|${pi}|${j.id}`, jobStrokes(page, j).map((s) => [...s])); });
    }
    for (const [r, o, t] of WHOLE_LINES) {
      if (!sameLines[r]) continue;
      ext[r].forEach((page, pi) => {
        const plan = plans(r, o).S[pi]!;
        for (const lp of plan.lines) {
          let strokes = jobStrokes(page, { id: 'line', units: ordered(page, planLineUnits(plan, lp.line), plan.strokeOrder.used) }).map((s) => [...s]);
          if (t === 'reverse-points') strokes = strokes.map((s) => { const o2: number[] = []; for (let i = s.length - 2; i >= 0; i -= 2) o2.push(s[i]!, s[i + 1]!); return o2; });
          if (t === 'x2') strokes = strokes.map((s) => s.map((v) => v * 2));
          add(`${r}/${o}/${t}|L|${pi}|${lp.line}`, strokes);
        }
      });
    }
    ext.e3c.forEach((page, pi) => {
      const plan = plans('e3c', 'auto').S[pi]!;
      const unitById = new Map(page.units.map((u) => [u.id, u]));
      for (const lp of plan.lines) {
        const units = new Set<number>();
        for (const reg of page.regions) for (const L of reg.lines) if (L.id === lp.line) for (const w of L.words) for (const g of page.words[w]!.groups) for (const u of page.groups[g]!.units) units.add(u);
        const strokes: number[][] = [];
        for (const id of ordered(page, [...units], plan.strokeOrder.used)) {
          const u = unitById.get(id)!;
          const shape = vectors[pi]!.shapes[u.source.shape]!;
          for (const k of u.source.subpaths) {
            const ring = shape.subpaths[k]!;
            if (ring.length < 4) { strokes.push([ring[0]! * DIP, ring[1]! * DIP, ring[0]! * DIP + 0.5, ring[1]! * DIP + 0.5]); continue; }
            const s = Array.from(ring, (v) => Math.round(v * DIP * 100) / 100);
            s.push(s[0]!, s[1]!);
            strokes.push(s);
          }
        }
        add(`outline/auto/none|L|${pi}|${lp.line}`, strokes);
      }
    });

    // 3. one ink recognizer process
    stage = 'ink recognition';
    const s1 = await observeStability(30);
    say(`stability 30 s before ink recognition: ${s1.minMb.toFixed(0)}-${s1.maxMb.toFixed(0)} MB available, timer lag ${s1.maxLagMs.toFixed(0)} ms`);
    const engine = windowsInkEngine({ prefer: 'English (US)', timeoutMs: 300_000 });
    const out = await engine.recognize(jobs);
    const er = engine.runs[0]!;
    say(`ink recognition: ${er.jobs} jobs in one process; wall ${er.wallMs.toFixed(0)} ms, recognizer ${er.inkMs.toFixed(0)} ms; peak working set ${er.peakWorkingSetMb.toFixed(1)} MB; min available ${er.minAvailableMb.toFixed(0)} MB; exit ${er.exit}`);
    const sub = (prefix: string): EngineOutput => new Map([...out].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v]));

    // 4. image OCR: each transcribed line cropped, and the whole page, rendered from the vectors
    stage = 'ocr';
    const images: { id: string; width: number; height: number; gray8Deflate: string }[] = [];
    const pageImage = new Map<string, { originY: number; dpi: number }>();
    let renderMs = 0;
    const base = plans('e3c', 'drawing').S;
    base.forEach((pl, pi) => {
      for (const lp of pl.lines) {
        const [x0, y0, x1, y1] = lp.bbox;
        const pad = Math.max(4, 0.35 * (y1 - y0));
        for (const dpi of LINE_DPIS) {
          const t = performance.now();
          const img = renderPage(vectors[pi]!, { dpi, supersample: 4, crop: { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad } });
          renderMs += performance.now() - t;
          images.push({ id: `line|${dpi}|${pi}|${lp.line}`, width: img.width, height: img.height, gray8Deflate: zlib.deflateRawSync(img.pixels).toString('base64') });
        }
      }
      for (const dpi of PAGE_DPIS) {
        const t = performance.now();
        const img = renderPage(vectors[pi]!, { dpi, supersample: 4 });
        renderMs += performance.now() - t;
        pageImage.set(`page|${dpi}|${pi}`, { originY: img.originY, dpi });
        images.push({ id: `page|${dpi}|${pi}`, width: img.width, height: img.height, gray8Deflate: zlib.deflateRawSync(img.pixels).toString('base64') });
      }
    });
    const s2 = await observeStability(30);
    say(`stability 30 s before OCR: ${s2.minMb.toFixed(0)}-${s2.maxMb.toFixed(0)} MB available, timer lag ${s2.maxLagMs.toFixed(0)} ms`);
    const oc = await runWinRt({ ocrLang: 'en-US', ocr: { images } }, { timeoutMs: 180_000 });
    if (oc.result?.ok !== true) throw new Stop('OCR: the Windows OCR process did not complete (details not shown)');
    type OcrLine = { text: string; words: Array<{ text: string; rect: number[] }> };
    const ocrLines = new Map<string, OcrLine[]>();
    let ocrMs = 0;
    for (const im of oc.result.ocr.images as Array<{ id: string; ms: number; lines: OcrLine[] }>) { ocrLines.set(im.id, im.lines); ocrMs += im.ms; }
    say(`image OCR: ${images.length} images (line crops at ${LINE_DPIS.join('/')} dpi, whole page at ${PAGE_DPIS.join('/')} dpi; rendered from the vectors in ${renderMs.toFixed(0)} ms); OCR ${ocrMs.toFixed(0)} ms; process wall ${oc.wallMs.toFixed(0)} ms; peak working set ${Number(oc.result.peakWorkingSetMB).toFixed(1)} MB; exit ${oc.exit}`);

    // 5. score every variant with the page's own scorer
    stage = 'scoring';
    interface Row { name: string; content: Map<string, string>; command?: Map<string, string | null>; oracle?: Map<string, string[][]> }
    const rows: Row[] = [];
    const keyOf = (pi: number, line: number) => `p${ext.e3c[pi]!.pageIndex}-l${line}`;
    for (const [r, o] of PIPELINES) {
      if (!sameLines[r]) continue;
      for (const [m, sel, split] of [['S', 'top1', false], ['R', 'math-context', true]] as const) {
        const content = new Map<string, string>(), command = new Map<string, string | null>();
        ext[r].forEach((page, pi) => {
          const c = composeRecognition(page, plans(r, o)[m][pi]!, sub(`${r}/${o}|${m}|${pi}|`), { snapshot: input.snapshot, selection: sel, splitMerged: split });
          for (const l of c.lines) { content.set(keyOf(pi, l.line), l.content); command.set(keyOf(pi, l.line), l.command); }
        });
        rows.push({ name: `${RECON_LABEL[r]} | ${ORDER_LABEL[o]} | pipeline ${m === 'S' ? 'strict' : 'recommended'}`, content, command });
      }
    }
    const wholeLineRow = (name: string, prefix: string) => {
      const content = new Map<string, string>(), oracle = new Map<string, string[][]>();
      base.forEach((pl, pi) => {
        for (const lp of pl.lines) {
          const id = `${prefix}|L|${pi}|${lp.line}`;
          const t = textOf(out.get(id), strokesOf.get(id) ?? []);
          content.set(keyOf(pi, lp.line), t.top); oracle.set(keyOf(pi, lp.line), t.words);
        }
      });
      rows.push({ name, content, oracle });
    };
    for (const [r, o, t] of WHOLE_LINES) if (sameLines[r]) wholeLineRow(`${RECON_LABEL[r]} | ${ORDER_LABEL[o]} | whole line${TRANSFORM_LABEL[t]}`, `${r}/${o}/${t}`);
    wholeLineRow('outline rings as strokes | writing order | whole line', 'outline/auto/none');
    for (const dpi of LINE_DPIS) {
      const content = new Map<string, string>();
      base.forEach((pl, pi) => { for (const lp of pl.lines) content.set(keyOf(pi, lp.line), (ocrLines.get(`line|${dpi}|${pi}|${lp.line}`) ?? []).map((l) => l.text).join(' ')); });
      rows.push({ name: `image OCR | line crops ${dpi} dpi`, content });
    }
    let unassignedOcr = 0;
    for (const dpi of PAGE_DPIS) {
      const content = new Map<string, string>();
      base.forEach((pl, pi) => {
        const im = pageImage.get(`page|${dpi}|${pi}`)!;
        const got = new Map<number, Array<{ x: number; text: string }>>();
        for (const l of ocrLines.get(`page|${dpi}|${pi}`) ?? []) {
          const ys = l.words.flatMap((w) => [w.rect[1]!, w.rect[1]! + w.rect[3]!]);
          if (ys.length === 0) continue;
          const top = im.originY + Math.min(...ys) * 72 / dpi, bottom = im.originY + Math.max(...ys) * 72 / dpi;
          let best = -1, bestOverlap = 0;
          for (const lp of pl.lines) { const ov = Math.min(bottom, lp.bbox[3]) - Math.max(top, lp.bbox[1]); if (ov > bestOverlap) { bestOverlap = ov; best = lp.line; } }
          if (best < 0) { unassignedOcr++; continue; }
          (got.get(best) ?? got.set(best, []).get(best)!).push({ x: Math.min(...l.words.map((w) => w.rect[0]!)), text: l.text });
        }
        for (const lp of pl.lines) content.set(keyOf(pi, lp.line), (got.get(lp.line) ?? []).sort((a, b) => a.x - b.x).map((g) => g.text).join(' '));
      });
      rows.push({ name: `image OCR | whole page ${dpi} dpi`, content });
    }
    const categoryOf = (l: RefLine) => { const c = tr.lines[l.key]?.category; return typeof c === 'string' ? c : l.guess; };
    const truthForm = (l: RefLine) => {
      const t = tr.lines[l.key]?.truth;
      const raw = E.stripCrossedOut(typeof t === 'string' ? t : '');
      const math = E.isMath(categoryOf(l)) || l.mode === 'math';
      return { math, form: math ? E.readableMath(raw) : E.normalizeText(raw) };
    };
    const oracleAcc = (row: Row): number => {
      if (row.oracle === undefined) return NaN;
      let chars = 0, errs = 0;
      for (const l of ref.lines) {
        const { math, form } = truthForm(l);
        const g = Array.from(form);
        const cands = row.oracle.get(l.key) ?? [];
        const formOf = (s: string) => Array.from(math ? E.readableMath(s) : E.normalizeText(s));
        let best = Infinity, combos = 1;
        for (const c of cands) combos *= Math.max(1, c.length);
        if (combos > 5000) best = E.levenshtein(formOf(row.content.get(l.key) ?? ''), g);
        else {
          const pick = (i: number, acc: string[]): void => {
            if (i === cands.length) { best = Math.min(best, E.levenshtein(formOf(acc.join(' ')), g)); return; }
            for (const c of cands[i]!.length > 0 ? cands[i]! : ['']) pick(i + 1, [...acc, c]);
          };
          pick(0, []);
        }
        chars += g.length; errs += best;
      }
      return chars === 0 ? NaN : Math.max(0, 1 - errs / chars);
    };
    say('');
    say(`${'variant'.padEnd(72)}  chars   words  lines  per line (chars)         best among engine alternatives (diagnostic)`);
    const results: Array<{ name: string; chars: number; words: number; linesExact: number; lines: number; perLine: number[]; oracleChars: number }> = [];
    for (const row of rows) {
      const data = { lines: ref.lines.map((l) => { const side = { content: row.content.get(l.key) ?? '', command: row.command?.get(l.key) ?? null, possibleCommand: false }; return { key: l.key, number: l.number, mode: l.mode, guess: l.guess, crossedOut: l.crossedOut, strict: side, recommended: side }; }) };
      const s = E.scoreRun(data, tr);
      const t = s.runs.strict.tallies.ALL!;
      const perLine = ref.lines.map((l) => { const p = s.perLine[l.key]?.strict; return p === undefined || p.chars === 0 ? NaN : Math.max(0, 1 - p.charErrors / p.chars); });
      const o = oracleAcc(row);
      results.push({ name: row.name, chars: E.charAccuracy(t), words: E.wordAccuracy(t), linesExact: t.linesExact, lines: t.lines, perLine, oracleChars: o });
      say(`${row.name.padEnd(72)} ${pct(E.charAccuracy(t))} ${pct(E.wordAccuracy(t))}  ${t.linesExact}/${t.lines}   ${perLine.map((x) => pct(x).trim()).join(' | ').padEnd(25)} ${Number.isNaN(o) ? '' : pct(o)}`);
    }
    const baseline = rows[0]!;
    const reproduced = ref.lines.every((l) => (baseline.content.get(l.key) ?? '') === l.strict.content);
    say('');
    say(`baseline check: "${baseline.name}" reproduces the scored E3c run's output exactly: ${reproduced ? 'yes' : 'NO'}`);
    say(`whole-page OCR lines outside every transcribed line (not scored): ${unassignedOcr}`);

    // 6. private outputs
    stage = 'outputs';
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const run = `e3cr-${stamp}`;
    partial = path.win32.join(input.outRoot, `${run}.partial`);
    fs.mkdirSync(partial);
    const write = (name: string, v: unknown) => fs.writeFileSync(path.win32.join(partial!, name), JSON.stringify(v, null, 1), { flag: 'wx' });
    write('experiments.json', { schema: 'e3cr-experiments-1', referenceRun: ref.run, inputSha256: input.sha256, note: 'PRIVATE: recognized text of every variant. Never share, upload or sync.', variants: rows.map((r) => ({ name: r.name, lines: Object.fromEntries(ref.lines.map((l) => [l.key, { text: r.content.get(l.key) ?? '', alternatives: r.oracle?.get(l.key) ?? null }])) })) });
    write('metrics.json', { schema: 'e3cr-metrics-1', results, sameLines, strokeOrder: decision, timings: { extractionMs: extMs, ink: er, renderMs, ocrMs, ocrWallMs: oc.wallMs }, stability: [s1, s2], nodePeakMb: nodePeakMb() });
    fs.renameSync(partial, path.win32.join(input.outRoot, run));
    partial = null;
    const after = folderState(dataRoot);
    say(`private outputs: 2 files in %LOCALAPPDATA%\\reMarkableAIBridge\\recognition\\${run}`);
    say(`private data folder unchanged: ${before === after ? 'yes' : 'NO'}; node peak RSS ${nodePeakMb().toFixed(0)} MB; total wall ${((performance.now() - tStart) / 1000).toFixed(1)} s`);
  } catch (e) {
    const detail = e instanceof BridgeError ? `${e.code}: ${e.message} ${JSON.stringify(e.details)}`
      : e instanceof Stop ? e.message : `${(e as Error)?.name ?? 'error'} (details not shown)`;
    say(`STOPPED at ${stage}: ${detail}`);
    if (partial !== null) { try { fs.writeFileSync(path.win32.join(partial, 'error.txt'), `${stage}\n${(e as Error)?.stack ?? ''}`); } catch { /* best effort */ } }
    process.exitCode = 1;
  }
}

await main();
