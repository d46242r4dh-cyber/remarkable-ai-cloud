// Agent 8 (R8.4 Part E): SYNTHETIC raster-evaluation regions (geometric font, invented content) and the DPI report.
// Every number in the report is computed from synthetic outlines with the evaluation rasterizer; none is a measurement
// of the owner's laptop, of Windows.Data.Pdf or of any recognizer.

import { renderText } from '../strokes/render.ts';
import type { TruthStroke } from '../vector/fixtures.ts';
import { PAGE_H, PAGE_W, type P2 } from '../vector/outline.ts';
import { DPIS, pageGeometry, scoreRegion, windowOf, type RegionRasterScore } from './rasterEval.ts';

export const RASTER_NOTICE = 'SYNTHETIC rasterization comparison (Agent 8, R8.4 Part E). Geometric font and invented shapes; evaluation rasterizer only. Not a measurement of any device, renderer or recognizer.';

export type RasterCategory = 'thin-strokes' | 'small-symbols' | 'superscripts' | 'subscripts' | 'fraction-bars' | 'greek-letters' | 'diagram-labels' | 'cropped-regions' | 'low-contrast';

export interface RasterRegion {
  readonly id: string;
  readonly category: RasterCategory;
  readonly description: string;
  readonly strokes: readonly TruthStroke[];
  /** Ink grey level 0 (black) .. 255 (white). E2 ink was black; other pens/colours are unverified. */
  readonly inkGrey: number;
  /** Crop window override (points), for the cropped-region case. */
  readonly crop?: { x0: number; y0: number; x1: number; y1: number };
}

const K = PAGE_W / 1404;
function text(t: string, x: number, base: number, cap: number, width: number): TruthStroke[] {
  const r = renderText(t, x / K, base / K, { capHeight: cap / K });
  return r.strokes.map((s, i) => ({ centre: s.points.map((p) => [Math.round(p.x * K * 1000) / 1000, Math.round(p.y * K * 1000) / 1000] as P2), width, role: 'ink', drawingOrder: i, label: t }));
}
const line = (pts: P2[], width: number, label: string): TruthStroke => ({ centre: pts, width, role: 'ink', drawingOrder: 0, label });
/** A Greek-alpha-like loop with a tail (the font has no Greek), about `size` pt high. */
function alpha(x: number, y: number, size: number, width: number): TruthStroke {
  const pts: P2[] = Array.from({ length: 25 }, (_, i) => { const t = 0.3 + (i / 24) * 2 * Math.PI; return [x + size * 0.45 * (1 + Math.cos(t)), y + size * 0.5 * (1 + Math.sin(t))] as P2; });
  return line([...pts, [x + size * 1.1, y + size * 1.05]], width, 'alpha-like');
}

export const RASTER_REGIONS: readonly RasterRegion[] = [
  { id: 'rs-01', category: 'thin-strokes', description: 'word at 0.3 pt pen width', strokes: text('mint', 60, 100, 12, 0.3), inkGrey: 0 },
  { id: 'rs-02', category: 'thin-strokes', description: 'word at 0.5 pt pen width', strokes: text('mint', 60, 130, 12, 0.5), inkGrey: 0 },
  { id: 'rs-03', category: 'small-symbols', description: '+ - = < > at 5 pt', strokes: text('+-=<>', 60, 160, 5, 0.6), inkGrey: 0 },
  { id: 'rs-04', category: 'superscripts', description: 'exponent 2 at 5 pt, 1.5 pt from its base x', strokes: [...text('x', 60, 200, 10, 0.7), ...text('2', 68.5, 193, 5, 0.6)], inkGrey: 0 },
  { id: 'rs-05', category: 'subscripts', description: 'subscript n at 5 pt beside a', strokes: [...text('a', 60, 230, 10, 0.7), ...text('n', 68, 233, 5, 0.6)], inkGrey: 0 },
  { id: 'rs-06', category: 'fraction-bars', description: 'fraction bar 0.5 pt thick between 1 and 2, 2 pt gaps', strokes: [...text('1', 64, 258, 8, 0.6), line([[60, 260], [74, 260]], 0.5, 'bar'), ...text('2', 64, 270, 8, 0.6)], inkGrey: 0 },
  { id: 'rs-07', category: 'greek-letters', description: 'alpha-like symbol at 6 pt next to a 6 pt a (confusable pair)', strokes: [alpha(60, 290, 6, 0.6), ...text('a', 70, 296, 6, 0.6)], inkGrey: 0 },
  { id: 'rs-08', category: 'diagram-labels', description: 'diagram label F_N at 6 pt next to an arrow', strokes: [line([[60, 330], [90, 330], [86, 327], [90, 330], [86, 333]], 0.6, 'arrow'), ...text('FN', 92, 333, 6, 0.5)], inkGrey: 0 },
  { id: 'rs-09', category: 'cropped-regions', description: 'word cut by a crop window at its middle (must be reported as cut, mapped exactly)', strokes: text('edge', 60, 370, 12, 0.8), inkGrey: 0, crop: { x0: 70, y0: 355, x1: 120, y1: 375 } },
  { id: 'rs-10', category: 'low-contrast', description: 'grey ink (level 160) at 0.5 pt (pencil- or highlighter-like; unverified on the device)', strokes: text('grey', 60, 410, 12, 0.5), inkGrey: 160 },
  { id: 'rs-11', category: 'low-contrast', description: 'light ink (level 200) at 1.0 pt', strokes: text('light', 60, 440, 12, 1.0), inkGrey: 200 },
];

/** Proposed synthetic pass rule for a region at a DPI: ink-relative continuity ≥ 0.98 and no merge/split vs 600 DPI. */
export const PASS_CONTINUITY = 0.98;
export const passes = (s: RegionRasterScore) => s.continuityAdaptive >= PASS_CONTINUITY && s.components.raster === s.components.reference600;
/** Lowest DPI from which the region passes at every higher listed DPI too, or null. */
export function lowestPassingDpi(scores: readonly RegionRasterScore[]): number | null {
  for (let i = 0; i < scores.length; i++) if (scores.slice(i).every(passes)) return scores[i]!.dpi;
  return null;
}

export function regionScores(r: RasterRegion): RegionRasterScore[] {
  return DPIS.map((d) => scoreRegion(r.strokes, d, r.inkGrey, r.crop ?? windowOf(r.strokes)));
}

/** Markdown report: page geometry and memory per DPI, then per-region results per DPI. */
export function rasterReport(): string {
  const L: string[] = ['# Rasterization comparison (SYNTHETIC)', '', RASTER_NOTICE, '',
    `Page: E2 size ${PAGE_W} x ${PAGE_H} pt. Ink threshold: grey < 128. Continuity: fraction of centre-line samples on ink pixels, with the fixed threshold (grey < 128) and with an ink-relative threshold (midway between paper and ink). Components: 8-connected ink components (ink-relative threshold) at this DPI vs a 600 DPI reference of the same outlines; a difference means strokes merged or split by resolution. Resolution metrics use the TRUE ink (union of pen-width capsules); "outline vs ink IoU" measures how faithfully an even-odd filled outline (E2 encoding) reproduces that ink at this DPI.`, '',
    '## Page geometry and bitmap memory per page', '', '| DPI | px | MP | 8-bit grey | RGBA | 4x4 supersample buffer | aspect error |', '|---|---|---|---|---|---|---|'];
  const mb = (b: number) => `${(b / 1048576).toFixed(1)} MB`;
  for (const d of DPIS) { const g = pageGeometry(d); L.push(`| ${d} | ${g.widthPx} x ${g.heightPx} | ${g.megapixels.toFixed(2)} | ${mb(g.bytesGray8)} | ${mb(g.bytesRgba)} | ${mb(g.bytesGray8Super4)} | ${(g.aspectError * 100).toFixed(3)} % |`); }
  L.push('', '## Regions', '', '| Region | Category | DPI | continuity (fixed / ink-relative) | components (this DPI / 600 ref) | outline vs ink IoU | height px | thinnest stroke px | mapping error pt |', '|---|---|---|---|---|---|---|---|---|');
  for (const r of RASTER_REGIONS) for (const s of regionScores(r)) {
    L.push(`| ${r.id} | ${r.category} | ${s.dpi} | ${s.continuity.toFixed(3)} / ${s.continuityAdaptive.toFixed(3)} | ${s.components.raster}/${s.components.reference600} | ${s.outlineVsInkIoU.toFixed(3)} | ${s.heightPx.toFixed(1)} | ${s.minStrokePx.toFixed(2)} | ${s.mappingErrPt.toExponential(1)} |`);
  }
  L.push('', `## Lowest passing DPI per region (ink-relative continuity ≥ ${PASS_CONTINUITY} and components equal to the 600 DPI reference, at that DPI and every higher one)`, '', '| Region | Category | Lowest passing DPI | Fixed threshold (grey < 128) ever passes? |', '|---|---|---|---|');
  for (const r of RASTER_REGIONS) {
    const sc = regionScores(r);
    const fixed = sc.some((x) => x.continuity >= PASS_CONTINUITY);
    L.push(`| ${r.id} | ${r.category} | ${lowestPassingDpi(sc) ?? 'none of 96-400'} | ${fixed ? 'yes' : '**no**'} |`);
  }
  L.push('', 'Region descriptions:', '', ...RASTER_REGIONS.map((r) => `- ${r.id}: ${r.description}`), '');
  return L.join('\n');
}
