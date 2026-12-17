// Agent 8 (R8.3 Part I): recognition ROUTE design per exported page, from a sanitized PdfObservation.
// A design for Agents 1 and 2, not production code. It assumes nothing about the real export format: every decision
// is driven by observed structure, and anything unexpected fails closed (page coverage incomplete).

import type { PageObservation, PdfObservation } from './pdfInspect.ts';

export type Route =
  | 'strokes-from-vector'   // reconstruct strokes from vector paths, then the stroke recognizers (preferred if paths are pen strokes)
  | 'raster-ocr'            // rasterized page: image recognizers only
  | 'vector-and-raster'     // both present: route each region by provenance
  | 'blank'                 // nothing to recognize: processed, zero regions
  | 'fail-closed';          // cannot be trusted: page coverage FAILED

export interface PageRoute {
  readonly index: number;
  readonly route: Route;
  /** Text-layer content is never ink: it can never carry a command and is marked as printed or embedded text. */
  readonly textLayer: 'none' | 'present-not-ink';
  /** Rotation to undo before recognition (page /Rotate), recorded in provenance. */
  readonly undoRotate: number;
  /** Scale from PDF points to the 1404 x 1872 page frame, or null when the aspect ratio is unexpected. */
  readonly scale: number | null;
  readonly flags: readonly ('unexpected-dimensions' | 'rotated-page' | 'text-layer' | 'problems' | 'unverified-structure')[];
  /**
   * R8.4: whether the page matches the ONE structure physically verified in E2 (filled vector outlines, straight
   * segments, no text, no images, 445 x 594 pt, rotation 0). Anything else (other notebook types, imported PDFs,
   * other firmware, pens, layers) is 'unverified': still recognized, but never ANSWER/UNLOCK-eligible until verified.
   */
  readonly structure: 'matches-e2' | 'unverified';
  readonly commandEligible: boolean;
}

/** R8.4: the E2 observation (Agent 1 at 000d61e; one synthetic one-page notebook). Counts are NOT a profile. */
export const E2_EVIDENCE = Object.freeze({
  pdfVersion: '1.7', pages: 1, size: [445, 594] as const, tracedPaths: 80, lineSegments: 1227, filledShapes: 33,
  images: 0, fonts: 0, textLayer: false, penTiming: 'unavailable', pressure: 'unavailable', strokeOrder: 'unavailable',
  orphanPageObjects: 1, ownerVisualMatch: true,
});
/** Tolerance on the page size in points (rounding of the device's page frame). */
export const E2_SIZE_TOLERANCE_PT = 0.5;

/** Structural profile check for one page. Counts of paths are content-dependent and are deliberately not compared. */
export function matchesE2Structure(p: PageObservation): boolean {
  const s = p.shape;
  return p.pageClass === 'vector-only' && p.problems.length === 0 && p.rotate === 0 && p.size !== null
    && Math.abs(p.size[0] - E2_EVIDENCE.size[0]) <= E2_SIZE_TOLERANCE_PT && Math.abs(p.size[1] - E2_EVIDENCE.size[1]) <= E2_SIZE_TOLERANCE_PT
    && p.ops.text === 0 && p.ops.image === 0 && p.ops.inlineImage === 0
    && s.curves === 0 && s.rects === 0 && s.strokes === 0 && s.fillStrokes === 0 && s.fills + s.evenOddFills > 0 && s.lineSegments > 0;
}

export const RM_PAGE = Object.freeze({ width: 1404, height: 1872 });
const ASPECT = RM_PAGE.width / RM_PAGE.height;

export function routePage(p: PageObservation): PageRoute {
  const flags: PageRoute['flags'][number][] = [];
  const textLayer = p.ops.text > 0 ? 'present-not-ink' : 'none';
  if (textLayer !== 'none') flags.push('text-layer');
  if (p.problems.length > 0) flags.push('problems');
  const rot = p.rotate ?? 0;
  if (rot !== 0) flags.push('rotated-page');
  let scale: number | null = null;
  if (p.size !== null) {
    // Content (and stroke) coordinates live in the MediaBox frame; /Rotate is a display transform. Scale from the
    // MediaBox as given; the rotation is recorded separately so the reading orientation can be restored.
    const [w, h] = p.size;
    if (Math.abs(w / h - ASPECT) / ASPECT <= 0.01) scale = RM_PAGE.width / w;
    else flags.push('unexpected-dimensions');
  }
  const fail = p.pageClass === 'unreadable' || p.size === null || p.rotate === null || p.problems.some((x) => x !== 'count-mismatch');
  let route: Route;
  if (fail) route = 'fail-closed';
  else switch (p.pageClass) {
    case 'vector-only': route = 'strokes-from-vector'; break;
    case 'raster-only': route = 'raster-ocr'; break;
    case 'mixed': route = p.ops.path > 0 && p.ops.image + p.ops.inlineImage > 0 ? 'vector-and-raster' : p.ops.path > 0 ? 'strokes-from-vector' : 'raster-ocr'; break;
    case 'text-only': route = 'blank'; break; // printed text only: no ink to recognize; the text layer is recorded as not-ink
    default: route = 'blank';
  }
  // Commands may come only from ink on a page whose geometry is understood. Unexpected dimensions and page rotation
  // are not themselves disqualifying for LOCK (never blocked), but ANSWER/UNLOCK eligibility requires a known frame.
  // Conservative until Agent 1's E2 observations show how the device encodes page orientation: a rotated page is
  // recognized, but its commands are not eligible for ANSWER/UNLOCK.
  // R8.4: E2 verified exactly one structure. Pages of any other structure are recognized (a LOCK found there is still
  // honoured by activation policy) but are not ANSWER/UNLOCK-eligible until that structure is physically verified.
  const structure = matchesE2Structure(p) ? 'matches-e2' : 'unverified';
  if (structure === 'unverified') flags.push('unverified-structure');
  const commandEligible = route !== 'fail-closed' && route !== 'blank' && scale !== null && rot === 0 && structure === 'matches-e2';
  return { index: p.index, route, textLayer, undoRotate: rot, scale, flags, structure, commandEligible };
}

export interface DocumentRoute {
  readonly pages: readonly PageRoute[];
  readonly coverageComplete: boolean;
  readonly reasons: readonly string[];
  /** R8.4: document-level facts NOT covered by E2 evidence (multi-page export, no orphan observed, fonts/images present). */
  readonly unverified: readonly string[];
}

export function routeDocument(o: PdfObservation, expectedPages: number | null): DocumentRoute {
  const pages = o.pages.map(routePage);
  const reasons: string[] = [];
  if (o.pageCount === 0) reasons.push('no pages');
  if (expectedPages !== null && o.pageCount !== expectedPages) reasons.push(`expected ${expectedPages} pages, observed ${o.pageCount}`);
  if (o.declaredCount !== null && o.declaredCount !== o.pageCount) reasons.push('declared page count differs from the page tree');
  for (const p of pages) if (p.route === 'fail-closed') reasons.push(`page ${p.index}: fail-closed`);
  // Orphaned /Page objects are expected (E2 had one) and never counted as pages; they are not a coverage failure.
  const docProblems = o.problems.filter((x) => x !== 'count-mismatch' && !o.pages.some((p) => p.problems.includes(x)));
  for (const x of docProblems) reasons.push(`document: ${x}`);
  const unverified: string[] = [];
  if (o.pageCount > 1) unverified.push('multi-page export (E2 verified one page only)');
  if (o.version !== E2_EVIDENCE.pdfVersion) unverified.push(`PDF version ${o.version ?? 'unknown'} (E2: ${E2_EVIDENCE.pdfVersion})`);
  if (o.fontObjects > 0 || o.imageObjects > 0) unverified.push('fonts or images present (E2: none)');
  if (pages.some((p) => p.structure === 'unverified')) unverified.push('page structure differs from E2');
  return { pages, coverageComplete: reasons.length === 0, reasons, unverified };
}
