// Agent 10 · readability of response PDFs on the reMarkable 2 display geometry (synthetic documents only).
//
//   node prototypes/agent10/tools/readability-226.mjs <dir-with-pdfs> [--png]
//
// Each PDF in <dir> (produced by Agent 2's renderResponsePdf, for example by integration-layouts.mjs) is measured:
//   1. From the PDF itself: page size, every text run's size and fill ink. Sizes are converted to device pixels at
//      226 dpi (1 pt = 3.14 px) with Helvetica's x-height (0.523 em). Checked against the design system:
//      text ≥ 8 pt, text ink ≤ 0.35 (GRAYSCALE-DESIGN-SYSTEM.md §1, §4; ACCESSIBILITY-STANDARDS.md).
//   2. Inks after quantization to 16 grey levels (the panel's level count): which inks collapse into one level.
//   3. Rasterized with pdftoppm to the panel raster (1404 × 1872, i.e. 226 dpi), grayscale: raster size and ink in the outer 12 px
//      (≈ 4 pt) of each page, which would mean text running off the page.
// Limits: pdftoppm's anti-aliased raster is not the tablet's own renderer or panel waveform; this is a geometric and
// tonal check, not a physical test (physical tests are in PHYSICAL-ACCEPTANCE-PACK-UX10.3.md). Writes
// readability-226.json into <dir>; with --png also keeps one PNG per page for visual inspection.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const args = process.argv.slice(2);
const dir = resolve(args.find((a) => !a.startsWith('--')) ?? '.');
const PNG = args.includes('--png');
const DPI = 226, PX = DPI / 72, XH = 0.523, EDGE = 12;
const MIN_PT = 8, MAX_TEXT_INK = 0.35;
const level = (v) => Math.round(v * 15);

function textRuns(raw) {
  const runs = [];
  let fill = 0;
  // Walk operators in order; text runs are BT … ET blocks of "/Fn size Tf … (s) Tj".
  const re = /BT([\s\S]*?)ET|([0-9.]+) g\b/g;
  for (let m; (m = re.exec(raw));) {
    if (m[2] !== undefined) { fill = Number(m[2]); continue; }
    const body = m[1];
    const g = [...body.matchAll(/([0-9.]+) g\b/g)].pop();
    if (g) fill = Number(g[1]);
    const size = [...body.matchAll(/\/F\d+ ([0-9.]+) Tf/g)].map((x) => Number(x[1]));
    const text = [...body.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)].map((x) => x[1].replace(/\\(\d{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8))).replace(/\\(.)/g, '$1')).join('');
    if (size.length) runs.push({ size: Math.min(...size), ink: fill, text: text.trim().slice(0, 60) });
  }
  return runs;
}

function readPgm(path) {
  const b = readFileSync(path);
  // P5 <w> <h> <max>\n<bytes>
  let i = 0; const tok = [];
  while (tok.length < 4) {
    while (b[i] === 0x20 || b[i] === 0x0a || b[i] === 0x0d || b[i] === 0x09) i++;
    if (b[i] === 0x23) { while (b[i] !== 0x0a) i++; continue; }
    let s = ''; while (b[i] > 0x20) s += String.fromCharCode(b[i++]);
    tok.push(s);
  }
  return { w: Number(tok[1]), h: Number(tok[2]), px: b.subarray(i + 1) };
}

const report = [];
for (const f of readdirSync(dir).filter((n) => n.endsWith('.pdf')).sort()) {
  const path = join(dir, f);
  const raw = readFileSync(path).toString('latin1');
  const box = /\/MediaBox\s*\[\s*0 0 ([0-9.]+) ([0-9.]+)\s*\]/.exec(raw);
  const runs = textRuns(raw);
  const strokes = [...raw.matchAll(/([0-9.]+) G\b/g)].map((m) => Number(m[1]));
  const inks = [...new Set([...runs.map((r) => r.ink), ...strokes])].sort((a, b) => a - b);
  const collapsed = [];
  for (let i = 1; i < inks.length; i++) if (level(inks[i]) === level(inks[i - 1])) collapsed.push([inks[i - 1], inks[i]]);
  const small = runs.filter((r) => r.size < MIN_PT);
  const light = runs.filter((r) => r.ink > MAX_TEXT_INK);
  const minPt = Math.min(...runs.map((r) => r.size));

  const tmp = mkdtempSync(join(tmpdir(), 'a10-226-'));
  // 447.3 pt × 226/72 = 1404.03 px, which pdftoppm -r rounds up to 1405: scale to the panel's exact raster instead.
  const PANEL = ['-scale-to-x', '1404', '-scale-to-y', '1872'];
  execFileSync('pdftoppm', [...PANEL, '-gray', path, join(tmp, 'p')]);
  const pages = readdirSync(tmp).filter((n) => n.endsWith('.pgm')).sort().map((n, idx) => {
    const { w, h, px } = readPgm(join(tmp, n));
    let edgeInk = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x >= EDGE && x < w - EDGE && y >= EDGE && y < h - EDGE) continue;
      if (px[y * w + x] < 128) edgeInk++;
    }
    if (PNG) execFileSync('pdftoppm', [...PANEL, '-gray', '-png', '-f', String(idx + 1), '-l', String(idx + 1), path, join(dir, `${f.replace(/\.pdf$/, '')}-226`)]);
    return { w, h, edgeInkPx: edgeInk };
  });
  rmSync(tmp, { recursive: true, force: true });

  const r = {
    file: f,
    pageSizePt: box ? [Number(box[1]), Number(box[2])] : null,
    pages: pages.length,
    raster: pages.map((p) => `${p.w}×${p.h}`),
    rasterIsPanel: pages.every((p) => p.w === 1404 && p.h === 1872),
    minTextPt: minPt, minTextPx: +(minPt * PX).toFixed(1), minXHeightPx: +(minPt * PX * XH).toFixed(1),
    textBelow8pt: small.length, textBelow8ptSamples: [...new Set(small.map((s) => `${s.size} pt: ${s.text}`))].slice(0, 3),
    textLighterThan035: light.length, lightSamples: [...new Set(light.map((s) => `${s.ink}: ${s.text}`))].slice(0, 3),
    inks, inkLevels16: inks.map(level), inksCollapsedAt16: collapsed,
    edgeInkPx: pages.reduce((n, p) => n + p.edgeInkPx, 0),
  };
  report.push(r);
}
writeFileSync(join(dir, 'readability-226.json'), JSON.stringify(report, null, 2));
for (const r of report) {
  const issues = [];
  if (!r.rasterIsPanel) issues.push(`raster ${r.raster.join(', ')}`);
  if (r.textBelow8pt) issues.push(`${r.textBelow8pt} run(s) < 8 pt (${r.textBelow8ptSamples[0]})`);
  if (r.textLighterThan035) issues.push(`${r.textLighterThan035} run(s) lighter than 0.35 (${r.lightSamples[0]})`);
  if (r.inksCollapsedAt16.length) issues.push(`inks ${r.inksCollapsedAt16.map((p) => p.join('/')).join(', ')} share one of 16 levels`);
  if (r.edgeInkPx) issues.push(`${r.edgeInkPx} ink px at the page edge`);
  console.log(`${r.file.padEnd(34)} ${r.pages}p min ${r.minTextPt} pt = ${r.minTextPx} px (x-height ${r.minXHeightPx} px)  ${issues.length ? issues.join('; ') : 'no issues'}`);
}
console.log(`${report.length} documents; ${report.filter((r) => r.rasterIsPanel).length} at 1404×1872`);
