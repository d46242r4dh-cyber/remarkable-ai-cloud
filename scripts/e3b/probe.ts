// E3b step 2: can the Windows built-in APIs be called? (SYNTHETIC ONLY; nothing written.)
// Usage: node scripts/e3b/probe.ts
import zlib from 'node:zlib';
import { observeStability, runWinRt, nodePeakMb } from './winrtBridge.ts';
import { PageBuilder, buildHandwritingPdf } from '../../tests/fixtures/syntheticHandwriting.ts';
import { openPdf } from '../../src/extraction/pdfDocument.ts';
import { extractPageVectors } from '../../src/extraction/vectorContent.ts';
import { renderPage } from '../../src/extraction/render.ts';

const DIP = 96 / 72;
const b = new PageBuilder();
const r = b.region('text');
const l1 = b.newLine();
b.text('lot oz ice', 40, 80, 24, r, { line: l1 });
const l2 = b.newLine();
b.text('zoo 12 tax', 40, 140, 24, r, { line: l2 });
const { pdf } = buildHandwritingPdf([{ builder: b }]);

const jobs = [l1, l2].map((line) => ({
  id: `line-${line}`,
  strokes: b.truth.strokes.filter((s) => s.line === line).map((s) => {
    const pts = s.centreline.length === 1 ? [s.centreline[0]!, [s.centreline[0]![0] + 0.4, s.centreline[0]![1] + 0.4] as const] : s.centreline;
    return pts.flatMap(([x, y]) => [Number((x * DIP).toFixed(2)), Number((y * DIP).toFixed(2))]);
  }),
}));
const doc = openPdf(pdf);
const img = renderPage(extractPageVectors(doc, doc.pages[0]!), { dpi: 300 });

const stable = await observeStability(30);
console.log(`stability 30 s: available ${stable.minMb.toFixed(0)}-${stable.maxMb.toFixed(0)} MB, max timer lag ${stable.maxLagMs.toFixed(0)} ms`);
const run = await runWinRt({
  // (deadline 60 s: the earlier combined run hung past 120 s)
  probe: true,
  ocrLang: 'en-US',
  ink: { jobs },
  pdf: { data: pdf.toString('base64'), renders: [{ page: 0, width: img.width, height: img.height, ocr: true, pixels: false }] },
  ocr: { images: [{ id: 'ours-300dpi', width: img.width, height: img.height, gray8Deflate: zlib.deflateRawSync(img.pixels).toString('base64') }] },
}, { timeoutMs: 60_000 });
const o = run.result;
console.log(JSON.stringify({ ok: o.ok, stage: o.stage, error: o.error, env: o.env, ocrLanguages: o.ocrLanguages, ocrMaxImageDimension: o.ocrMaxImageDimension, inkRecognizers: o.inkRecognizers, comRecognizers: o.comRecognizers }, null, 1));
for (const j of o.ink?.jobs ?? []) console.log(`ink ${j.id} (${j.ms} ms):`, j.words.map((w: { candidates: string[]; strokes: number[] }) => `${w.candidates.slice(0, 3).join('|')} [strokes ${w.strokes.join(',')}]`).join('  '));
if (o.pdf) console.log(`Windows.Data.Pdf: load ${o.pdf.loadMs} ms, display scale ${o.pdf.displayScale} (calibration ${o.pdf.calibrationMs} ms)`);
for (const p of o.pdf?.renders ?? []) console.log(`Windows.Data.Pdf page ${p.page}: ${p.width}x${p.height} (${p.sizeDip.map((v: number) => v.toFixed(1)).join('x')} DIP) render ${p.renderMs} ms; OCR ${p.ocr.ms} ms:`, JSON.stringify(p.ocr.lines.map((l: { text: string }) => l.text)));
for (const i of o.ocr?.images ?? []) console.log(`OCR ${i.id} (${i.ms} ms):`, JSON.stringify(i.lines.map((l: { text: string }) => l.text)));
console.log(`PowerShell: exit ${run.exit}; total ${o.totalMs} ms, peak working set ${o.peakWorkingSetMB} MB; wall ${run.wallMs.toFixed(0)} ms; min available during run ${run.minAvailableMb.toFixed(0)} MB; node peak RSS ${nodePeakMb().toFixed(0)} MB`);
