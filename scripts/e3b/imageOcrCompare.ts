// E3b step 4: Windows image-based recognition (Windows.Media.Ocr) at 150/200/300/400 dpi,
// on pages rendered by the Windows PDF renderer (Windows.Data.Pdf) and by our own
// experimental renderer (src/extraction/render.ts). SYNTHETIC corpus only; writes nothing.
// Usage: node scripts/e3b/imageOcrCompare.ts
//
// Per writer: one 30 s stability check, then two sequential PowerShell processes (no
// retries): Windows render + OCR of every page at every dpi, and OCR of our renders.
// OCR reads lines of text, so only categories without 2D structure are scored (text,
// and one-line equations and symbols compared without spaces); fractions and exponents
// are not applicable. Renderer agreement is measured on page 1 at every dpi, for our
// default 2x2 supersampling (used for OCR here) and for 4x4.
import zlib from 'node:zlib';
import { CATEGORIES, WRITERS, corpusPdf, type Category, type CorpusPage } from '../../tests/fixtures/syntheticCorpus.ts';
import { openPdf } from '../../src/extraction/pdfDocument.ts';
import { extractPageVectors } from '../../src/extraction/vectorContent.ts';
import { renderPage } from '../../src/extraction/render.ts';
import { addLine, charAccuracy, emptyTally, lineAccuracy, normalizeText, wordAccuracy, type Tally } from '../../tests/helpers/recognitionMetrics.ts';
import { nodePeakMb, observeStability, runWinRt, type BridgeRun } from './winrtBridge.ts';

const DPIS = [150, 200, 300, 400] as const;
const SCORED: readonly Category[] = CATEGORIES.filter((c) => c !== 'fractions' && c !== 'exponents');
type Renderer = 'windows' | 'ours';
interface OcrLine { text: string; words: Array<{ text: string; rect: [number, number, number, number] }> }

const tallies = new Map<string, Tally>();
const tally = (k: string) => tallies.get(k) ?? tallies.set(k, emptyTally()).get(k)!;
const time = new Map<string, number[]>(); // renderer|dpi -> per-page render ms, OCR ms
const add = (k: string, v: number) => (time.get(k) ?? time.set(k, []).get(k)!).push(v);
const answer = new Map<string, { detected: number; falseTriggers: number }>();
const agreement: string[] = [];
const runs: Array<{ what: string; run: BridgeRun }> = [];
const extraLines = new Map<string, number>();
let positives = 0;
let negatives = 0;
const t0 = performance.now();

/** Assigns OCR lines to truth lines by vertical overlap and scores them. */
function score(renderer: Renderer, dpi: number, page: CorpusPage, writer: string, lines: OcrLine[]): void {
  const pt = 72 / dpi;
  const bands = page.lines.map((tl) => {
    const ys = page.builder.truth.strokes.filter((s) => s.line === tl.truthLine).flatMap((s) => s.centreline.map((p) => p[1]));
    return { tl, y0: Math.min(...ys), y1: Math.max(...ys), got: [] as Array<{ x: number; text: string }> };
  });
  for (const l of lines) {
    if (l.words.length === 0) continue;
    const y0 = Math.min(...l.words.map((w) => w.rect[1])) * pt, y1 = Math.max(...l.words.map((w) => w.rect[1] + w.rect[3])) * pt;
    const best = bands.map((b) => ({ b, ov: Math.min(y1, b.y1) - Math.max(y0, b.y0) })).sort((a, b) => b.ov - a.ov)[0]!;
    if (best.ov <= 0) { extraLines.set(`${renderer}|${dpi}`, (extraLines.get(`${renderer}|${dpi}`) ?? 0) + 1); continue; }
    best.b.got.push({ x: Math.min(...l.words.map((w) => w.rect[0])), text: l.text });
  }
  for (const b of bands) {
    const rec = b.got.sort((a, c) => a.x - c.x).map((g) => g.text).join(' ');
    const math = b.tl.line.math;
    for (const k of [`${renderer}|${dpi}|${page.category}`, `${renderer}|${dpi}|ALL`, `${renderer}|${dpi}|w:${writer}`]) addLine(tally(k), rec, b.tl.truth, math);
    const a = answer.get(`${renderer}|${dpi}`) ?? answer.set(`${renderer}|${dpi}`, { detected: 0, falseTriggers: 0 }).get(`${renderer}|${dpi}`)!;
    const said = normalizeText(rec) === 'ANSWER';
    if (b.tl.line.command) { if (said) a.detected++; } else if (said) a.falseTriggers++;
    if (renderer === 'ours' && dpi === DPIS[0]) { if (b.tl.line.command) positives++; else negatives++; }
  }
}

for (const [wi, writer] of WRITERS.entries()) {
  const { pdf, pages } = corpusPdf(writer, wi, SCORED);
  const doc = openPdf(pdf);
  const ours = new Map<number, Array<{ width: number; height: number; deflated: string }>>();
  const oursPage1 = new Map<number, Map<number, Uint8Array>>();
  for (const dpi of DPIS) {
    const list = [];
    for (const [pi] of pages.entries()) {
      const img = renderPage(extractPageVectors(doc, doc.pages[pi]!), { dpi });
      add(`ours|${dpi}|render`, img.stats.ms);
      if (pi === 0) oursPage1.set(dpi, new Map([[2, img.pixels], [4, renderPage(extractPageVectors(doc, doc.pages[pi]!), { dpi, supersample: 4 }).pixels]]));
      list.push({ width: img.width, height: img.height, deflated: zlib.deflateRawSync(img.pixels).toString('base64') });
    }
    ours.set(dpi, list);
  }

  const stable = await observeStability(30);
  console.log(`[${writer.name}] stability 30 s: available ${stable.minMb.toFixed(0)}-${stable.maxMb.toFixed(0)} MB, max lag ${stable.maxLagMs.toFixed(0)} ms`);

  // 1) Windows.Data.Pdf render + OCR, same pixel sizes as ours; page 1 pixels returned for comparison
  const win = await runWinRt({
    ocrLang: 'en-US',
    pdf: { data: pdf.toString('base64'), renders: DPIS.flatMap((dpi) => pages.map((_, pi) => ({ page: pi, width: ours.get(dpi)![pi]!.width, height: ours.get(dpi)![pi]!.height, ocr: true, pixels: pi === 0 }))) },
  }, { timeoutMs: 120_000 });
  runs.push({ what: `${writer.name} windows render+OCR (${DPIS.length * pages.length} pages)`, run: win });
  if (win.result?.ok !== true) throw new Error(`windows render failed: ${win.result?.stage} ${win.result?.error}`);
  const renders = win.result.pdf.renders as Array<{ page: number; width: number; height: number; renderMs: number; bgraDeflate?: string; ocr: { ms: number; lines: OcrLine[] } }>;
  for (const [k, r] of renders.entries()) {
    const dpi = DPIS[Math.floor(k / pages.length)]!;
    add(`windows|${dpi}|render`, r.renderMs);
    add(`windows|${dpi}|ocr`, r.ocr.ms);
    score('windows', dpi, pages[r.page]!, writer.name, r.ocr.lines);
    if (r.bgraDeflate !== undefined) {
      const bgra = zlib.inflateRawSync(Buffer.from(r.bgraDeflate, 'base64'));
      const want = ours.get(dpi)![0]!;
      // common area (Windows sizes are whole DIPs x display scale, so they can differ by a pixel)
      const cw = Math.min(r.width, want.width), ch = Math.min(r.height, want.height);
      const parts: string[] = [];
      for (const [sup, mine] of oursPage1.get(dpi)!) {
        let inter = 0, uni = 0, inkW = 0, inkO = 0, darkW = 0, darkO = 0;
        for (let y = 0; y < ch; y++) {
          for (let x = 0; x < cw; x++) {
            const iw = 4 * (y * r.width + x);
            const g = (bgra[iw]! + bgra[iw + 1]! + bgra[iw + 2]!) / 3;
            const m = mine[y * want.width + x]!;
            darkW += 255 - g;
            darkO += 255 - m;
            const w = g < 128, o = m < 128;
            if (w) inkW++;
            if (o) inkO++;
            if (w && o) inter++;
            if (w || o) uni++;
          }
        }
        parts.push(`${sup}x${sup}: IoU ${(inter / uni).toFixed(3)}, ink area ${(inkW / inkO).toFixed(3)}, total ink ${(darkW / darkO).toFixed(3)}`);
      }
      agreement.push(`${writer.name} ${String(dpi).padStart(3)} dpi (windows ${r.width}x${r.height}, ours ${want.width}x${want.height}${r.width === want.width && r.height === want.height ? '' : ', common area'}): ${parts.join('; ')}`);
    }
  }

  // 2) OCR of our renders (Gray8 sent, converted to Bgra8 for the OCR engine)
  const oc = await runWinRt({
    ocrLang: 'en-US',
    ocr: { images: DPIS.flatMap((dpi) => ours.get(dpi)!.map((im, pi) => ({ id: `${dpi}|${pi}`, width: im.width, height: im.height, gray8Deflate: im.deflated }))) },
  }, { timeoutMs: 120_000 });
  runs.push({ what: `${writer.name} OCR of our renders (${DPIS.length * pages.length} pages)`, run: oc });
  if (oc.result?.ok !== true) throw new Error(`ocr failed: ${oc.result?.stage} ${oc.result?.error}`);
  for (const im of oc.result.ocr.images as Array<{ id: string; ms: number; lines: OcrLine[] }>) {
    const [dpi, pi] = im.id.split('|').map(Number) as [number, number];
    add(`ours|${dpi}|ocr`, im.ms);
    score('ours', dpi, pages[pi]!, writer.name, im.lines);
  }
}

const pct = (v: number) => (Number.isNaN(v) ? '   -  ' : `${(100 * v).toFixed(1).padStart(5)}%`);
const mean = (k: string) => { const v = time.get(k) ?? []; return v.length === 0 ? NaN : v.reduce((a, b) => a + b, 0) / v.length; };
console.log(`\nSYNTHETIC handwriting only; Windows.Media.Ocr (en-US). Scored: ${SCORED.join(', ')} (${WRITERS.length} writers x ${SCORED.length} pages x 8 lines = ${WRITERS.length * SCORED.length * 8} lines per renderer and dpi).`);
console.log('char = 1 - character error rate; word = truth words recovered in order (text lines); line = whole line exactly right (math lines without spaces).');
console.log('Not applicable to OCR: fractions and exponents (2D structure).\n');
console.log('renderer dpi |   char   word   line | ' + SCORED.map((c) => c.slice(0, 7).padStart(7)).join(' ') + ' | render ms/page  OCR ms/page | ANSWER found / false');
for (const r of ['windows', 'ours'] as Renderer[]) {
  for (const dpi of DPIS) {
    const all = tallies.get(`${r}|${dpi}|ALL`)!;
    const a = answer.get(`${r}|${dpi}`)!;
    console.log(`${r.padEnd(8)} ${dpi} | ${pct(charAccuracy(all))} ${pct(wordAccuracy(all))} ${pct(lineAccuracy(all))} | ${SCORED.map((c) => String(tallies.get(`${r}|${dpi}|${c}`)!.linesExact).padStart(7)).join(' ')} | ${mean(`${r}|${dpi}|render`).toFixed(0).padStart(14)} ${mean(`${r}|${dpi}|ocr`).toFixed(0).padStart(12)} | ${a.detected}/${positives} / ${a.falseTriggers}${extraLines.get(`${r}|${dpi}`) ? `  (${extraLines.get(`${r}|${dpi}`)} unplaced OCR lines)` : ''}`);
  }
}
console.log('(line columns: lines exactly right of 24 per category)');
console.log('\nper writer, lines exactly right:');
for (const r of ['windows', 'ours'] as Renderer[]) for (const dpi of DPIS) console.log(`  ${r} ${dpi}: ${WRITERS.map((w) => `${w.name} ${tallies.get(`${r}|${dpi}|w:${w.name}`)!.linesExact}/${tallies.get(`${r}|${dpi}|w:${w.name}`)!.lines}`).join(', ')}`);
console.log('\nrenderer agreement, page 1 (ink = grey < 128; area and total ink = windows/ours; our supersampling 2x2 default, 4x4):');
for (const a of agreement) console.log(`  ${a}`);
console.log('\nprocesses (sequential):');
for (const { what, run } of runs) console.log(`  ${what}: process ${run.result.totalMs} ms, wall ${run.wallMs.toFixed(0)} ms, peak working set ${run.result.peakWorkingSetMB} MB, min available ${run.minAvailableMb.toFixed(0)} MB, exit ${run.exit}${run.result.pdf ? `, PDF load ${run.result.pdf.loadMs} ms, scale calibration ${run.result.pdf.calibrationMs} ms` : ''}`);
console.log(`node peak RSS ${nodePeakMb().toFixed(0)} MB; total ${((performance.now() - t0) / 1000).toFixed(0)} s`);
