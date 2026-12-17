// E3a: SYNTHETIC performance and memory measurement (no real data, no files written).
// Usage: node scripts/e3aSyntheticMeasure.ts
// Builds a dense synthetic page in memory, then measures extraction, ink analysis
// and rendering at 96-400 dpi, one step at a time.
import { openPdf } from '../src/extraction/pdfDocument.ts';
import { extractPageVectors } from '../src/extraction/vectorContent.ts';
import { analyzeInk } from '../src/extraction/strokes.ts';
import { renderPage } from '../src/extraction/render.ts';
import { PageBuilder, buildHandwritingPdf } from '../tests/fixtures/syntheticHandwriting.ts';

const mb = (n: number) => (n / 1024 / 1024).toFixed(1);
const b = new PageBuilder();
const r = b.region('text');
for (let line = 0; line < 20; line++) b.text('lot 12 + x = 7 ozz', 20, 40 + line * 27, 16, r, { seed: line });
const { pdf } = buildHandwritingPdf([{ builder: b }]);
const rss0 = process.memoryUsage().rss;
let t = performance.now();
const doc = openPdf(pdf);
const v = extractPageVectors(doc, doc.pages[0]!);
console.log(`PDF ${pdf.length} bytes; extraction ${(performance.now() - t).toFixed(0)} ms; ${v.shapes.length} shapes, ${v.stats.segments} segments`);
t = performance.now();
const ink = analyzeInk(v);
console.log(`ink analysis ${(performance.now() - t).toFixed(0)} ms; ${ink.units.length} units (${ink.stats.reconstructed} reconstructed, ${ink.stats.uncertain} uncertain), ${ink.components.length} components, ${ink.regions.length} regions`);
const exact = ink.units.reduce((s, u) => s + u.area, 0);
console.log('dpi  | pixels      | image MB | render ms | rss MB | ink-area diff vs vector area (overlaps counted once in pixels)');
for (const dpi of [96, 150, 200, 300, 400]) {
  const img = renderPage(v, { dpi, supersample: 2 });
  const inkArea = img.pixels.reduce((s, p) => s + (255 - p) / 255, 0) * (72 / dpi) ** 2;
  console.log(`${String(dpi).padEnd(4)} | ${`${img.width}x${img.height}`.padEnd(11)} | ${mb(img.pixels.length).padStart(8)} | ${img.stats.ms.toFixed(0).padStart(9)} | ${mb(process.memoryUsage().rss).padStart(6)} | ${(((inkArea - exact) / exact) * 100).toFixed(1)}%`);
}
console.log(`rss growth over the run: ${mb(process.memoryUsage().rss - rss0)} MB`);
