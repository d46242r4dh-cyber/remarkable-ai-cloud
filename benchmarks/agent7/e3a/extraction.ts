// Agent 7 P7.3 Part C: resource evaluation of Agent 1's E3a PDF extraction (read-only import from a checkout).
//
//   node benchmarks/agent7/e3a/extraction.ts --a1=<checkout> [--write] [--tag=x] [--settle=30] [--only=<id>]
//
// Synthetic data only: pages are built with Agent 1's own fixture builder (tests/fixtures/syntheticHandwriting.ts).
// One child process per experiment, sequential, owner resource policy (lib/resourcePolicy.ts). Nothing of
// Agent 1's is modified. No Windows API, no recognizer, no model.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { POLICY, checkBetweenSteps, childPeakMB, envLabel, preflight, settleFromArgs } from '../lib/resourcePolicy.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
type M = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const MB = 1_048_576;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const gc = (): void => { (globalThis as { gc?: () => void }).gc?.(); };
const rssPeakMB = () => r3(process.resourceUsage().maxRSS / 1024);
const heapMB = () => { const m = process.memoryUsage(); return r3((m.heapUsed + m.external + m.arrayBuffers) / MB); };

const EXPERIMENTS: { id: string; heapMB: number }[] = [
  { id: 'page-kinds', heapMB: 512 },
  { id: 'ink-equivalence', heapMB: 512 },
  { id: 'ink-variant', heapMB: 512 },
  { id: 'dpi-sweep-dense', heapMB: 512 },
  { id: 'pages-5', heapMB: 512 }, { id: 'pages-20', heapMB: 512 }, { id: 'pages-60', heapMB: 512 }, { id: 'pages-200', heapMB: 512 },
  { id: 'hold-all-20', heapMB: 512 },
  { id: 'content-digest', heapMB: 512 },
  { id: 'cancellation', heapMB: 512 },
  { id: 'adversarial', heapMB: 512 },
];

// ---------------------------------------------------------------- synthetic pages (Agent 1's builder)
const ALPHA = 'oceltxvwznuasr0123457';
const OPS = '+-=';
async function load(root: string): Promise<M> {
  const imp = (p: string) => import(pathToFileURL(join(root, p)).href);
  const [doc, vec, ink, render, fx, raster] = await Promise.all([
    imp('src/extraction/pdfDocument.ts'), imp('src/extraction/vectorContent.ts'), imp('src/extraction/strokes.ts'),
    imp('src/extraction/render.ts'), imp('tests/fixtures/syntheticHandwriting.ts'), imp('src/extraction/raster.ts')]);
  return { ...doc, ...vec, ...ink, ...render, ...fx, ...raster };
}
function words(r: () => number, n: number): string {
  let s = '';
  for (let i = 0; i < n; i++) { const len = 2 + Math.floor(r() * 5); for (let k = 0; k < len; k++) s += ALPHA[Math.floor(r() * ALPHA.length)]; s += i % 3 === 2 ? ` ${OPS[Math.floor(r() * OPS.length)]} ` : ' '; }
  return s.trim();
}
/** kind: text-light | text-dense | text-xdense | math-dense | diagram-small | diagram | mixed */
function buildPage(A: M, kind: string, seed: number): M {
  const b = new A.PageBuilder();
  const r = A.rng(seed);
  if (kind === 'text-light') { const g = b.region('text'); for (let l = 0; l < 5; l++) { b.newLine(); b.text(words(r, 4), 20, 50 + l * 30, 16, g, { seed: seed + l, jitter: 0.6 }); } }
  if (kind === 'text-dense' || kind === 'mixed' || kind === 'text-xdense') {
    const g = b.region('text');
    const lines = kind === 'mixed' ? 10 : kind === 'text-xdense' ? 48 : 30;
    const step = kind === 'text-xdense' ? 12 : 19, size = kind === 'text-xdense' ? 9 : 12;
    for (let l = 0; l < lines; l++) { b.newLine(); b.text(words(r, kind === 'text-xdense' ? 10 : 7), 12, 20 + l * step, size, g, { seed: seed + l, jitter: 0.5 }); }
  }
  if (kind === 'math-dense' || kind === 'mixed') {
    const g = b.region('math');
    const rows = kind === 'mixed' ? 4 : 12;
    const y0 = kind === 'mixed' ? 230 : 40;
    for (let l = 0; l < rows; l++) {
      const line = b.newLine(); const base = y0 + l * 44;
      let x = b.text(words(r, 2), 15, base, 14, g, { seed: seed * 7 + l, line });
      x = b.text('2', x + 1, base - 8, 8, g, { role: 'superscript', seed: l, line }); // exponent
      x = b.text(' = ', x, base, 14, g, { line });
      const num = b.text(words(r, 1), x + 4, base - 12, 11, g, { role: 'numerator', seed: l + 1, line });
      b.free([[x, base - 5], [Math.max(num, x + 40) + 4, base - 5]], 1, 'fraction-bar', g, line);
      b.text(words(r, 1), x + 4, base + 9, 11, g, { role: 'denominator', seed: l + 2, line });
      b.text(words(r, 3), Math.max(num, x + 40) + 12, base, 14, g, { seed: l + 3, line });
    }
  }
  if (kind === 'diagram' || kind === 'mixed' || kind === 'diagram-small') {
    const g = b.region('diagram');
    const small = kind !== 'diagram';
    const y0 = small ? 420 : 40, h = small ? 160 : 520;
    b.free([[30, y0 + h], [420, y0 + h]], 1.2, 'graph', g); b.free([[30, y0], [30, y0 + h]], 1.2, 'graph', g);
    const curves = small ? (kind === 'mixed' ? 8 : 4) : 40;
    for (let c = 0; c < curves; c++) { // long smooth curves (plots), 300 points each
      const pts: [number, number][] = []; const ph = r() * 6, amp = 10 + r() * (h / 3), mid = y0 + h / 2 + (r() - 0.5) * h / 3;
      for (let k = 0; k < 300; k++) pts.push([30 + k * 1.3, mid + amp * Math.sin(ph + k / 25)]);
      b.free(pts, 0.9, 'diagram', g);
    }
    const circles = small ? (kind === 'mixed' ? 10 : 6) : 60;
    for (let c = 0; c < circles; c++) { // closed shapes (64 points)
      const cx = 50 + r() * 350, cy = y0 + r() * h, rad = 4 + r() * 25; const pts: [number, number][] = [];
      for (let k = 0; k < 64; k++) pts.push([cx + rad * Math.cos((k / 64) * 2 * Math.PI), cy + rad * Math.sin((k / 64) * 2 * Math.PI)]);
      b.free(pts, 0.8, 'diagram', g, -1, true);
    }
  }
  return b;
}
function pdfOf(A: M, kinds: string[], seed = 1): { pdf: Uint8Array; strokes: number } {
  const pages = kinds.map((k, i) => ({ builder: buildPage(A, k, seed + i * 101) }));
  const { pdf } = A.buildHandwritingPdf(pages);
  return { pdf, strokes: pages.reduce((s, p) => s + p.builder.truth.strokes.length, 0) };
}
const time = <T>(f: () => T): [T, number] => { const t = performance.now(); const v = f(); return [v, r3(performance.now() - t)]; };

// ---------------------------------------------------------------- experiments (child)
async function child(id: string, root: string): Promise<M> {
  const A = await load(root);
  gc(); const heap0 = heapMB();
  if (id === 'page-kinds') {
    const rows: M[] = [];
    for (const kind of ['text-light', 'text-dense', 'text-xdense', 'math-dense', 'diagram-small', 'diagram', 'mixed']) {
      const { pdf, strokes } = pdfOf(A, [kind]);
      gc(); const h0 = heapMB();
      try {
      const [doc, tOpen] = time(() => A.openPdf(pdf));
      const [v, tExtract] = time(() => A.extractPageVectors(doc, doc.pages[0]));
      const hAfterExtract = heapMB();
      const [ink, tInk] = time(() => A.analyzeInk(v));
      const hAfterInk = heapMB();
      const [img, tRender] = time(() => A.renderPage(v, { dpi: 200, supersample: 2 }));
      rows.push({ kind, strokes, pdfBytes: pdf.length, shapes: v.shapes.length, segments: v.stats.segments, units: ink.units.length,
        reconstructed: ink.stats.reconstructed, uncertain: ink.stats.uncertain, openMs: tOpen, extractMs: tExtract, inkMs: tInk, render200Ms: tRender,
        heapAfterExtractMB: r3(hAfterExtract - h0), heapAfterInkMB: r3(hAfterInk - h0), imageMB: r3(img.pixels.length / MB) });
      } catch (e) {
        const doc = A.openPdf(pdf); const v = A.extractPageVectors(doc, doc.pages[0]);
        const [img, tRender] = time(() => A.renderPage(v, { dpi: 200, supersample: 2 }));
        rows.push({ kind, strokes, pdfBytes: pdf.length, shapes: v.shapes.length, segments: v.stats.segments, inkRefused: `${(e as M).code}:${(e as M).details?.limit}`, render200Ms: tRender, imageMB: r3(img.pixels.length / MB) });
      }
    }
    return { rows, rssPeakMB: rssPeakMB() };
  }
  if (id === 'ink-equivalence' || id === 'ink-variant') {
    const { buildVariant } = await import('./inkVariant.ts');
    const built = buildVariant(root);
    const V = await import(built.url);
    const Vp = await import(buildVariant(root, ['pairs']).url);
    const ser = (x: M) => JSON.stringify(x, (k, v) => (k === 'pairChecks' ? undefined : ArrayBuffer.isView(v) ? Array.from(v as Float64Array) : v));
    const rows: M[] = [];
    const kinds = id === 'ink-equivalence' ? ['text-light', 'text-dense', 'math-dense', 'diagram-small', 'mixed'] : ['text-dense', 'text-xdense', 'diagram', 'mixed'];
    const seeds = id === 'ink-equivalence' ? 12 : 3;
    let compared = 0, identical = 0, crossingsCompared = 0;
    for (const kind of kinds) for (let sd = 1; sd <= seeds; sd++) {
      const { pdf } = pdfOf(A, [kind], sd * 31);
      const doc = A.openPdf(pdf); const v = A.extractPageVectors(doc, doc.pages[0]);
      let a: M = null, aErr: string | null = null, ta = 0;
      try { [a, ta] = time(() => A.analyzeInk(v)); } catch (e) { aErr = `${(e as M).code}:${(e as M).details?.limit}`; }
      let b: M = null, bErr: string | null = null, tb = 0;
      try { [b, tb] = time(() => V.analyzeInk(v)); } catch (e) { bErr = `${(e as M).code}:${(e as M).details?.limit}`; }
      let c: M = null, cErr: string | null = null, tc = 0;
      try { [c, tc] = time(() => Vp.analyzeInk(v)); } catch (e) { cErr = `${(e as M).code}:${(e as M).details?.limit}`; }
      const same = a !== null && b !== null ? ser(a) === ser(b) && (c === null || ser(a) === ser(c)) : null;
      if (same !== null) { compared++; if (same) identical++; crossingsCompared += a.crossings.length; }
      rows.push({ kind, seed: sd * 31, segments: v.stats.segments, a1: aErr ?? { ms: ta, pairChecks: a.stats.pairChecks, units: a.units.length, crossings: a.crossings.length, components: a.components.length, regions: a.regions.length },
        pairsOnly: cErr ?? { ms: tc, pairChecks: c.stats.pairChecks },
        variant: bErr ?? { ms: tb, pairChecks: b.stats.pairChecks, units: b.units.length, crossings: b.crossings.length, components: b.components.length, regions: b.regions.length }, identicalOutput: same });
    }
    return { a1StrokesSha256: built.sourceSha256, compared, identical, crossingsCompared, rows, rssPeakMB: rssPeakMB() };
  }
  if (id === 'dpi-sweep-dense') {
    const rows: M[] = [];
    for (const kind of ['text-dense', 'diagram']) {
      const { pdf } = pdfOf(A, [kind]);
      const doc = A.openPdf(pdf); const v = A.extractPageVectors(doc, doc.pages[0]);
      for (const dpi of [96, 150, 200, 300, 400]) for (const ss of [1, 2]) {
        gc(); const h0 = heapMB(); const rss0 = process.memoryUsage().rss;
        const ts: number[] = []; let img: M = null;
        for (let i = 0; i < 3; i++) { img = null; gc(); const [x, t] = time(() => A.renderPage(v, { dpi, supersample: ss })); img = x; ts.push(t); }
        ts.sort((a, b) => a - b);
        const png = time(() => A.encodePng(img));
        rows.push({ kind, dpi, supersample: ss, width: img.width, height: img.height, imageMB: r3(img.pixels.length / MB), renderMsMedian: ts[1],
          heapHeldMB: r3(heapMB() - h0), rssDeltaMB: r3((process.memoryUsage().rss - rss0) / MB), pngBytes: png[0].length, pngMs: png[1] });
      }
    }
    return { rows, rssPeakMB: rssPeakMB() };
  }
  if (id.startsWith('pages-') || id.startsWith('hold-all-')) {
    const n = Number(id.split('-').pop());
    const kinds = Array.from({ length: n }, (_, i) => (['text-dense', 'math-dense', 'mixed', 'diagram'] as const)[i % 4]);
    const [built, tBuild] = time(() => pdfOf(A, kinds));
    gc(); const h0 = heapMB(); const rss0 = rssPeakMB();
    const per: number[] = []; let decoded = 0; let maxHeld = 0;
    const held: M[] = [];
    let error: string | null = null;
    const t0 = performance.now();
    try {
      const doc = A.openPdf(built.pdf);
      if (id.startsWith('pages-')) {
        let last = performance.now();
        A.renderPagesSequentially(doc, { dpi: 200, supersample: 2 }, (_i: number, img: M, v: M) => {
          decoded += v.stats.segments; maxHeld = Math.max(maxHeld, heapMB() - h0);
          const now = performance.now(); per.push(now - last); last = now; void img;
        });
      } else {
        for (const p of doc.pages) { const v = A.extractPageVectors(doc, p); held.push({ v, img: A.renderPage(v, { dpi: 200, supersample: 2 }) }); maxHeld = Math.max(maxHeld, heapMB() - h0); }
      }
    } catch (e) { error = (e as M).code ? `${(e as M).code}: ${(e as M).message}` : String(e); }
    const total = r3(performance.now() - t0);
    per.sort((a, b) => a - b);
    return { pages: n, pdfBytes: built.pdf.length, strokes: built.strokes, buildMs: tBuild, error, totalMs: total, perPageMsMedian: per.length ? r3(per[per.length >> 1]!) : null,
      perPageMsMax: per.length ? r3(per[per.length - 1]!) : null, maxHeapAboveStartMB: r3(maxHeld), heldPages: held.length, segments: decoded,
      rssPeakMB: rssPeakMB(), rssPeakBeforeRunMB: rss0 };
  }
  if (id === 'content-digest') {
    // Exact change detection at the PDF layer: digest each page's decoded content streams + page dict facts.
    // Compared with full extraction, on 20 pages; semantics checked on edit / reorder / copy / delete.
    const kinds = Array.from({ length: 20 }, (_, i) => (['text-dense', 'math-dense', 'mixed', 'diagram'] as const)[i % 4]);
    const pages = kinds.map((k, i) => ({ builder: buildPage(A, k, 1 + i * 101) }));
    const base = A.buildHandwritingPdf(pages).pdf as Uint8Array;
    const digestPages = (pdf: Uint8Array): string[] => {
      const doc = A.openPdf(pdf);
      return doc.pages.map((p: M) => {
        const h = createHash('sha256');
        // page facts that change rendering, then the decoded content (openPdf already decoded it: PdfPage.content)
        h.update(JSON.stringify([p.mediaBox, p.cropBox, p.rotate]));
        h.update(p.content);
        return h.digest('hex').slice(0, 32);
      });
    };
    const viaExtraction = (pdf: Uint8Array): string[] => {
      const doc = A.openPdf(pdf);
      return doc.pages.map((p: M) => { const v = A.extractPageVectors(doc, p); const h = createHash('sha256'); for (const s of v.shapes) for (const sp of s.subpaths) h.update(new Uint8Array(sp.buffer, sp.byteOffset, sp.byteLength)); return h.digest('hex').slice(0, 32); });
    };
    const api = Object.keys(A).filter((k) => /content|stream/i.test(k));
    const docKeys = Object.keys(A.openPdf(base));
    const [dExtract, tExtract] = time(() => viaExtraction(base));
    let dContent: string[] | null = null, tContent: number | null = null, contentError: string | null = null;
    try { [dContent, tContent] = time(() => digestPages(base));  }
    catch (e) { contentError = String(e); }
    // semantics, with the extraction digest (exact geometry)
    const edited = pages.map((p, i) => (i === 7 ? { builder: buildPage(A, kinds[7]!, 999) } : p));
    const dEdit = viaExtraction(A.buildHandwritingPdf(edited).pdf);
    const reordered = [...pages]; [reordered[3], reordered[4]] = [reordered[4]!, reordered[3]!];
    const dReorder = viaExtraction(A.buildHandwritingPdf(reordered).pdf);
    const copied = [...pages, pages[2]!];
    const dCopy = viaExtraction(A.buildHandwritingPdf(copied).pdf);
    const deleted = pages.filter((_, i) => i !== 11);
    const dDelete = viaExtraction(A.buildHandwritingPdf(deleted).pdf);
    const dEditC = digestPages(A.buildHandwritingPdf(edited).pdf), dReorderC = digestPages(A.buildHandwritingPdf(reordered).pdf);
    const changed = (a: string[], b: string[]) => b.map((d, i) => (a[i] === d ? null : i)).filter((x) => x !== null);
    const multiset = (a: string[]) => new Set(a);
    return { pages: 20, pdfBytes: base.length, extractionDigestMs: tExtract, contentDigestMs: tContent, contentError, exportedApi: api, docKeys,
      semantics: {
        editPage7: { changedByIndex: changed(dExtract, dEdit), contentDigestChangedByIndex: dContent ? changed(dContent, dEditC) : null },
        reorderContentDigest: dContent ? { changedByIndex: changed(dContent, dReorderC) } : null,
        contentDigestAgreesWithExtraction: dContent ? dContent.map((_, i) => i).every((i) => (dContent![i] === dContent![0]) === (dExtract[i] === dExtract[0])) : null,
        reorder3and4: { changedByIndex: changed(dExtract, dReorder), sameMultiset: [...multiset(dExtract)].every((d) => multiset(dReorder).has(d)) },
        copyPage2ToEnd: { newPages: dCopy.length - dExtract.length, copyEqualsOriginal: dCopy[20] === dExtract[2] },
        deletePage11: { pages: dDelete.length, removedDigestAbsent: !dDelete.includes(dExtract[11]!) },
      }, rssPeakMB: rssPeakMB() };
  }
  if (id === 'cancellation') {
    // The E3a API is synchronous and takes no AbortSignal. The only stop points are page boundaries
    // (renderPagesSequentially's callback). Cancellation latency is therefore bounded by one page's work.
    const kinds = Array.from({ length: 8 }, (_, i) => (['text-dense', 'diagram'] as const)[i % 2]);
    const { pdf } = pdfOf(A, kinds);
    const rows: M[] = [];
    for (const dpi of [200, 300, 400]) {
      const doc = A.openPdf(pdf);
      let cancelAt = 0; let stopped = 0; let pagesDone = 0; const per: number[] = [];
      const t0 = performance.now(); let last = t0;
      try {
        A.renderPagesSequentially(doc, { dpi, supersample: 2 }, () => {
          const now = performance.now(); per.push(now - last); last = now; pagesDone++;
          if (pagesDone === 3) cancelAt = now; // cancellation requested while page 3 finishes; observed at the next boundary
          if (cancelAt && pagesDone === 4) { stopped = now; throw Object.assign(new Error('cancelled'), { code: 'CANCELLED' }); }
        });
      } catch (e) { if ((e as M).code !== 'CANCELLED') throw e; }
      gc();
      rows.push({ dpi, pagesDone, observedLatencyMs: r3(stopped - cancelAt), worstPageMs: r3(Math.max(...per)), heapAfterCancelAboveStartMB: r3(heapMB() - heap0) });
    }
    return { rows, apiTakesSignal: /signal/i.test(String(A.renderPagesSequentially)), rssPeakMB: rssPeakMB() };
  }
  if (id === 'adversarial') {
    const cases: M[] = [];
    const run = (name: string, make: () => Uint8Array | (() => unknown), op: 'open' | 'extract' | 'ink' | 'render' | 'thunk' = 'open', opts: M = {}) => {
      let input: M; try { input = make(); } catch (e) { cases.push({ name, buildError: String(e).slice(0, 120) }); return; }
      gc(); const h0 = heapMB(); const rss0 = process.memoryUsage().rss; const t = performance.now();
      let outcome = 'accepted';
      try {
        if (op === 'thunk') (input as () => unknown)();
        else {
          const doc = A.openPdf(input, opts);
          if (op !== 'open') for (const p of doc.pages) { const v = A.extractPageVectors(doc, p); if (op === 'ink') A.analyzeInk(v); if (op === 'render') A.renderPage(v, { dpi: 600, supersample: 4 }); }
        }
      } catch (e) { outcome = (e as M).code ? `${(e as M).code}${(e as M).details?.limit ? `:${(e as M).details.limit}` : ''} ${String((e as M).message).slice(0, 60)}` : String(e).slice(0, 100); }
      cases.push({ name, inputBytes: typeof input === 'function' ? null : (input as Uint8Array).length, outcome, ms: r3(performance.now() - t), heapHeldMB: r3(heapMB() - h0), rssDeltaMB: r3((process.memoryUsage().rss - rss0) / MB) });
    };
    const good = pdfOf(A, ['text-dense']).pdf;
    const latin = (b: Uint8Array) => Buffer.from(b).toString('latin1');
    const from = (s: string) => new Uint8Array(Buffer.from(s, 'latin1'));
    run('valid dense page (control)', () => good, 'extract');
    run('truncated to 50%', () => good.subarray(0, good.length >> 1));
    run('truncated to header', () => good.subarray(0, 20));
    run('no header', () => good.subarray(9));
    run('random bytes 1 MB', () => { const r = A.rng(7); const b = new Uint8Array(MB); for (let i = 0; i < b.length; i++) b[i] = Math.floor(r() * 256); b.set(from('%PDF-1.7\n')); return b; });
    run('file at 10x maxFileBytes (160 MB) refused before parsing', () => new Uint8Array(160 * MB));
    // decompression bomb: one content stream that inflates to 64 MB of zeros (8x maxStreamDecodedBytes)
    run('flate bomb 64 MB', () => {
      const zlib = require0('node:zlib'); const bomb = zlib.deflateSync(Buffer.alloc(64 * MB, 0x20), { level: 9 });
      const objs = [{ num: 1, body: '<</Type/Catalog/Pages 2 0 R>>' }, { num: 2, body: '<</Type/Pages/Count 1/Kids[3 0 R]>>' },
        { num: 3, body: '<</Type/Page/Parent 2 0 R/MediaBox[0 0 445 594]/Contents 4 0 R/Resources<<>>>>' }, { num: 4, body: '<</Filter/FlateDecode>>', stream: bomb }];
      return A.assemblePdf(objs, '<</Root 1 0 R/Size 5>>');
    }, 'extract');
    const pagesTree = (n: number, side = 445) => {
      const kids = Array.from({ length: n }, (_, i) => 4 + i);
      const objs: M[] = [{ num: 1, body: '<</Type/Catalog/Pages 2 0 R>>' }, { num: 2, body: `<</Type/Pages/Count ${n}/Kids[${kids.map((k) => `${k} 0 R`).join(' ')}]>>` }, { num: 3, body: '<<>>', stream: new Uint8Array(Buffer.from('0 0 m 1 1 l S')) }];
      for (const k of kids) objs.push({ num: k, body: `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${side} ${side}]/Contents 3 0 R/Resources<<>>>>` });
      return A.assemblePdf(objs, `<</Root 1 0 R/Size ${4 + n}>>`);
    };
    run('5,000 pages (10x maxPages)', () => pagesTree(5000));
    run('page side 144,000 pt (10x maxPageSidePt)', () => pagesTree(1, 144_000));
    run('page side 14,400 pt at 600 dpi (pixel limit before allocation)', () => pagesTree(1, 14_400), 'render');
    const deep = (d: number) => from(`%PDF-1.7\n1 0 obj\n${'['.repeat(d)}${']'.repeat(d)}\nendobj\ntrailer\n<</Root 1 0 R>>\n%%EOF\n`);
    run('array nesting 320 (10x MAX_NESTING)', () => deep(320));
    const opsPage = (ops: number, perPath: number) => {
      let s = ''; for (let i = 0; i < ops / perPath; i++) { s += `${i % 400} ${i % 500} m `; for (let k = 1; k < perPath; k++) s += `${(i + k) % 400} ${(i * k) % 500} l `; s += 'f\n'; }
      const zlib = require0('node:zlib'); const stream = zlib.deflateSync(Buffer.from(s, 'latin1'));
      return A.assemblePdf([{ num: 1, body: '<</Type/Catalog/Pages 2 0 R>>' }, { num: 2, body: '<</Type/Pages/Count 1/Kids[3 0 R]>>' },
        { num: 3, body: '<</Type/Page/Parent 2 0 R/MediaBox[0 0 445 594]/Contents 4 0 R/Resources<<>>>>' }, { num: 4, body: '<</Filter/FlateDecode>>', stream }], '<</Root 1 0 R/Size 5>>');
    };
    run('2.2 M path points (1.1x maxPoints) on one page', () => opsPage(2_200_000, 100), 'extract');
    run('one path of 25,000 points (1.25x maxRingPoints) through ink analysis', () => opsPage(25_000, 25_000), 'ink');
    run('one path of 200,000 points (10x maxRingPoints) through ink analysis', () => opsPage(200_000, 200_000), 'ink');
    run('60,000 tiny shapes (1.2x maxUnits) through ink analysis', () => opsPage(180_000, 3), 'ink');
    run('render at 601 dpi refused', () => () => A.renderPage({ pageIndex: 0, width: 100, height: 100, shapes: [], stats: {} }, { dpi: 601 }), 'thunk');
    run('caller limit raise is clamped (maxPages: 10x)', () => () => { const L = A.effectiveLimits({ maxPages: 5000 }); if (L.maxPages !== A.PDF_LIMITS.maxPages) throw new Error(`not clamped: ${L.maxPages}`); throw Object.assign(new Error('clamped'), { code: 'CLAMPED' }); }, 'thunk');
    void latin;
    return { cases, rssPeakMB: rssPeakMB() };
  }
  throw new Error(`unknown experiment ${id}`);
}
function require0(m: string): M { return (globalThis as M).process.getBuiltinModule(m); }

// ---------------------------------------------------------------- parent
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const root = args.find((a) => a.startsWith('--a1='))?.slice(5);
  if (root === undefined) throw new Error('--a1=<checkout> required');
  const childId = args.find((a) => a.startsWith('--child='))?.slice(8);
  if (childId !== undefined) { process.stdout.write(`${JSON.stringify(await child(childId, root))}\n`); return; }
  const only = args.find((a) => a.startsWith('--only='))?.slice(7);
  const tag = args.find((a) => a.startsWith('--tag='))?.slice(6);
  if (tag !== undefined && !/^[a-z0-9-]{1,32}$/.test(tag)) throw new Error('invalid --tag');
  const pre = await preflight(childPeakMB(512), settleFromArgs(args));
  if (!pre.ok) { console.error(`refusing to start: ${pre.reason}`); process.exitCode = 2; return; }
  const out: M = {};
  for (const e of EXPERIMENTS.filter((x) => only === undefined || x.id.startsWith(only))) {
    const step = checkBetweenSteps(childPeakMB(e.heapMB));
    if (!step.ok) { out[e.id] = { skipped: step.reason }; break; }
    const r = spawnSync(process.execPath, ['--expose-gc', `--max-old-space-size=${e.heapMB}`, fileURLToPath(import.meta.url), `--a1=${root}`, `--child=${e.id}`], { encoding: 'utf8', timeout: 300_000, maxBuffer: 32 * MB });
    const line = r.stdout.trim().split('\n').pop() ?? '';
    try { out[e.id] = { heapLimitMB: e.heapMB, ...JSON.parse(line) }; }
    catch { out[e.id] = { heapLimitMB: e.heapMB, error: /heap out of memory/i.test(r.stderr) ? `heap limit exceeded (${e.heapMB} MB)` : r.signal ?? `exit ${r.status}` }; }
    console.log(e.id, JSON.stringify(out[e.id]).slice(0, 600));
  }
  if (args.includes('--write')) {
    const head = spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
    const dir = join(HERE, '..', 'results'); mkdirSync(dir, { recursive: true });
    const env = { ...envLabel(), note: 'Cloud container measurement. NOT a Windows laptop measurement.' };
    writeFileSync(join(dir, `e3a-extraction${tag ? `-${tag}` : ''}.json`), `${JSON.stringify({ generatedAt: new Date().toISOString(), a1: head, env, resourcePolicy: { ...POLICY, preflight: pre }, ...out }, null, 1)}\n`);
  }
}
if (import.meta.main) await main();
