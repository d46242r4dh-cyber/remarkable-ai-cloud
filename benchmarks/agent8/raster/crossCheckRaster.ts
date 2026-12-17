// Agent 8 (R8.5): runs the R8.4 raster regions through ANOTHER agent's PDF parser and rasterizer (Agent 1's E3a
// `renderPage`), imported from an isolated scratch worktree given on the command line. Nothing there is modified.
//   git worktree add --detach <scratch>/wt-a1 origin/agent1/b1-b2-preparation
//   node benchmarks/agent8/raster/crossCheckRaster.ts <scratch>/wt-a1/src/extraction
// Scores use the same pass rule as RASTERIZATION-ACCEPTANCE (ink-relative continuity >= 0.98 and no merge or split
// against the 600 DPI reference). Synthetic regions only; prints numbers only.
//
// The synthetic PDFs carry BLACK ink, so the low-contrast regions (rs-10, rs-11) are not applicable here: criterion R6
// (no fixed 128 threshold on grey ink) applies to colour-preserving renderers such as Windows.Data.Pdf.
//
// Geometry: each stroke is written as its EXACT ink (one disc per centre-line point and one quad per segment, one
// orientation, nonzero fill), so the PDF holds the same ink as the reference. The E2-style single even-odd outline
// from `outlineOf` self-overlaps at sharp turns (rs-07 tail, rs-08 arrowhead); the even-odd rule then leaves holes IN
// THE PDF, which every correct renderer reproduces (Agent 8's own rasterizer included). Those holes are a synthetic
// fixture artefact and must not be counted against a renderer.

import { RASTER_REGIONS, PASS_CONTINUITY } from './fixtures.ts';
import { DPIS, REFERENCE_DPI, adaptiveThreshold, centrelineContinuity, rasterComponents, rasterizeInk, windowOf, type Raster, type Window } from './rasterEval.ts';
import { outlinePdf, type P2 } from '../vector/outline.ts';
import type { TruthStroke } from '../vector/fixtures.ts';

/** The fields of Agent 1's GreyImage that scoring needs (0 = ink, 255 = paper; pixel i starts at origin + i / scale). */
export interface ExternalGrey { readonly width: number; readonly height: number; readonly dpi: number; readonly originX: number; readonly originY: number; readonly pixels: Uint8Array }

export function fromGreyImage(img: ExternalGrey): Raster {
  const scale = img.dpi / 72;
  const ink = new Float32Array(img.width * img.height);
  for (let i = 0; i < ink.length; i++) ink[i] = (255 - img.pixels[i]!) / 255;
  const win: Window = { x0: img.originX, y0: img.originY, x1: img.originX + img.width / scale, y1: img.originY + img.height / scale };
  return { w: img.width, h: img.height, scale, win, ink };
}

export interface ExternalRasterScore {
  readonly dpi: number;
  readonly continuityAdaptive: number;
  readonly components: { readonly raster: number; readonly reference600: number };
  /** The image starts at the requested crop origin (the page-to-pixel mapping is then exact by construction). */
  readonly originOk: boolean;
  readonly passes: boolean;
}

/** Scores an externally rendered black-ink image of `strokes` against the 600 DPI reference, as in RASTERIZATION-ACCEPTANCE. */
export function scoreExternal(strokes: readonly TruthStroke[], img: ExternalGrey, win: Window): ExternalRasterScore {
  const r = fromGreyImage(img), t = adaptiveThreshold(0);
  const continuityAdaptive = centrelineContinuity(r, strokes, 0, t);
  const components = { raster: rasterComponents(r, 0, t), reference600: rasterComponents(rasterizeInk(strokes, REFERENCE_DPI, win), 0, t) };
  const originOk = Math.abs(img.originX - Math.max(0, win.x0)) < 1e-9 && Math.abs(img.originY - Math.max(0, win.y0)) < 1e-9;
  return { dpi: img.dpi, continuityAdaptive, components, originOk, passes: continuityAdaptive >= PASS_CONTINUITY && components.raster === components.reference600 && originOk };
}

const signedArea = (r: readonly P2[]) => r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]!; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

/** The exact ink of one stroke as convex pieces (a disc per point, a quad per segment), all with ONE orientation. */
export function capsuleRings(centre: readonly P2[], width: number, discSteps = 16): P2[][] {
  const h = width / 2, rings: P2[][] = [];
  for (const [x, y] of centre) rings.push(Array.from({ length: discSteps }, (_, k) => { const a = (2 * Math.PI * k) / discSteps; return [x + h * Math.cos(a), y + h * Math.sin(a)] as P2; }));
  for (let i = 1; i < centre.length; i++) {
    const a = centre[i - 1]!, b = centre[i]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-9) continue;
    const nx = (-(b[1] - a[1]) / L) * h, ny = ((b[0] - a[0]) / L) * h;
    rings.push([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]);
  }
  return rings.map((r) => (signedArea(r) < 0 ? r.reverse() : r));
}

/** One region as a synthetic PDF of exact black ink (nonzero fill, one shape per stroke). In memory only. */
export const regionPdf = (strokes: readonly TruthStroke[]): Uint8Array => outlinePdf([{ shapes: strokes.map((s) => capsuleRings(s.centre, s.width)), fill: 'f' }]);

if (import.meta.main) {
  const dir = process.argv[2];
  if (dir === undefined) { console.error('usage: crossCheckRaster.ts <worktree>/src/extraction'); process.exit(2); }
  const { openPdf } = await import(`${dir}/pdfDocument.ts`);
  const { extractPageVectors } = await import(`${dir}/vectorContent.ts`);
  const { renderPage } = await import(`${dir}/render.ts`);
  const rows: unknown[] = [];
  for (const region of RASTER_REGIONS) {
    if (region.inkGrey !== 0) { rows.push({ id: region.id, category: region.category, notApplicable: 'black-ink synthetic PDF; R6 applies to colour-preserving renderers' }); continue; }
    const win = region.crop ?? windowOf(region.strokes);
    const doc = openPdf(regionPdf(region.strokes));
    const vectors = extractPageVectors(doc, doc.pages[0]);
    for (const supersample of [1, 2]) {
      const scores = DPIS.map((dpi) => scoreExternal(region.strokes, renderPage(vectors, { dpi, crop: win, supersample }), win));
      const lowest = scores.find((s) => s.passes)?.dpi ?? null;
      rows.push({ id: region.id, category: region.category, supersample, lowestPassingDpi: lowest,
        byDpi: scores.map((s) => ({ dpi: s.dpi, continuity: +s.continuityAdaptive.toFixed(3), components: s.components, originOk: s.originOk, passes: s.passes })) });
    }
  }
  console.log(JSON.stringify(rows, null, 1));
}
