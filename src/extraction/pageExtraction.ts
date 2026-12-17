// E3a: end-to-end page extraction (proposal A1-002 "PageExtraction"; NOT a shared
// contract). Pure: takes PDF bytes, returns JSON-serializable data; writes
// nothing, sends nothing, calls no model. Pages are processed one at a time.
//
// Output carries geometry, structure, confidence and provenance only. It
// contains NO text from the PDF (no metadata, no strings), no recognized
// characters (there is no recognition in E3a), and states what is
// reconstructed and what is unavailable. Coordinates: points, page space
// (top-left origin, y down, rotation applied).

import { openPdf, type PdfLimits } from './pdfDocument.ts';
import { extractPageVectors, type ContentLimits } from './vectorContent.ts';
import { analyzeInk, type INK_LIMITS } from './strokes.ts';
import { segment, type SEGMENTATION_LIMITS } from './segmentation.ts';
import { encodePng, renderPage } from './render.ts';
import type { BBoxPt } from './vectorContent.ts';

export const PAGE_EXTRACTION_SCHEMA = 'a1-002-draft-1';

export interface ExtractionOptions {
  readonly pdfLimits?: Partial<PdfLimits>;
  readonly contentLimits?: Partial<ContentLimits>;
  readonly inkLimits?: Partial<typeof INK_LIMITS>;
  readonly segmentationLimits?: Partial<typeof SEGMENTATION_LIMITS>;
  /** Render each non-empty region to a greyscale PNG at this resolution (omit: no images). */
  readonly regionImageDpi?: number;
  /** Decimal places kept for coordinates in the output (default 2). */
  readonly precision?: number;
  /**
   * Measurement only (E3c): called after each stage with its duration in milliseconds;
   * pageIndex is null for opening the document. Does not change the output.
   */
  readonly onStage?: (stage: ExtractionStage, pageIndex: number | null, ms: number) => void;
  /** Stroke reconstruction: raster skeletons where outline fits fail (default true; see AnalyzeOptions.skeleton). */
  readonly skeleton?: boolean | 'always';
}

/** pdf: parse the document; vectors: page content to outlines; reconstruction: centre-lines; segmentation: structure; output: result object (and region images). */
export type ExtractionStage = 'pdf' | 'vectors' | 'reconstruction' | 'segmentation' | 'output';

type Box = [number, number, number, number];
export interface ExtractedRegion {
  readonly id: number;
  readonly kind: string;
  readonly bbox: Box;
  readonly confidence: number;
  readonly lines: ReadonlyArray<{ readonly id: number; readonly kind: string; readonly bbox: Box; readonly baseline: number; readonly words: readonly number[] }>;
  readonly units: readonly number[];
  readonly image: { readonly dpi: number; readonly width: number; readonly height: number; readonly origin: [number, number]; readonly png: Buffer } | null;
}
export interface PageExtraction {
  readonly schema: typeof PAGE_EXTRACTION_SCHEMA;
  readonly pageIndex: number;
  readonly size: { readonly width: number; readonly height: number; readonly unit: 'pt'; readonly origin: 'top-left'; readonly yAxis: 'down' };
  readonly status: 'ok' | 'partial' | 'unsupported';
  readonly unsupported: readonly string[];
  readonly symbolHeight: number;
  readonly units: ReadonlyArray<{
    readonly id: number; readonly kind: string; readonly bbox: Box; readonly width: number;
    readonly centreline: number[] | null; readonly closed: boolean;
    readonly reconstruction: string; readonly iou: number | null;
    readonly drawingOrder: number; readonly source: { readonly shape: number; readonly subpaths: readonly number[] };
  }>;
  readonly groups: ReadonlyArray<{ readonly id: number; readonly units: readonly number[]; readonly bbox: Box; readonly structure: string | null; readonly role: string; readonly attachedTo: number | null; readonly children: readonly number[] }>;
  readonly words: ReadonlyArray<{ readonly id: number; readonly line: number; readonly bbox: Box; readonly groups: readonly number[]; readonly kind: string; readonly cues: readonly string[]; readonly confidence: number; readonly crossedOut: boolean; readonly overwritten: boolean }>;
  readonly regions: readonly ExtractedRegion[];
  readonly strikes: ReadonlyArray<{ readonly unit: number; readonly kind: string; readonly covers: readonly number[]; readonly confidence: number }>;
  readonly corrections: ReadonlyArray<{ readonly group: number; readonly earlier: readonly number[]; readonly later: readonly number[]; readonly basis: string; readonly confidence: number }>;
  readonly notes: readonly string[];
  readonly provenance: {
    readonly geometry: 'vector-outlines-from-pdf';
    readonly centrelines: 'reconstructed';
    readonly penPoints: 'unavailable'; readonly timing: 'unavailable'; readonly pressure: 'unavailable'; readonly penOrder: 'unavailable';
    readonly recognition: 'none';
  };
}
export interface NotebookExtraction {
  readonly schema: typeof PAGE_EXTRACTION_SCHEMA;
  readonly pageCount: number;
  readonly orphanPageObjects: number;
  readonly warnings: readonly string[];
}

/**
 * Extracts every page in order and hands each result to `onPage` before the
 * next page is read (nothing is kept between pages). Throws BridgeError
 * (PDF_INVALID / TOO_LARGE, fixed messages and tokens) on refusal.
 */
export function extractNotebook(pdf: Uint8Array, onPage: (page: PageExtraction) => void, opts: ExtractionOptions = {}): NotebookExtraction {
  const timed = <T>(stage: ExtractionStage, pageIndex: number | null, f: () => T): T => {
    if (opts.onStage === undefined) return f();
    const t0 = performance.now();
    const value = f();
    opts.onStage(stage, pageIndex, performance.now() - t0);
    return value;
  };
  const doc = timed('pdf', null, () => openPdf(pdf, { limits: opts.pdfLimits ?? {} }));
  const p = Math.max(0, Math.min(6, opts.precision ?? 2));
  const r = (n: number) => Number(n.toFixed(p));
  const bx = (b: BBoxPt): Box => [r(b.x0), r(b.y0), r(b.x1), r(b.y1)];
  for (const page of doc.pages) {
    const vectors = timed('vectors', page.index, () => extractPageVectors(doc, page, opts.contentLimits ?? {}));
    const ink = timed('reconstruction', page.index, () => analyzeInk(vectors, { limits: opts.inkLimits ?? {}, skeleton: opts.skeleton ?? true }));
    const seg = timed('segmentation', page.index, () => segment(ink, { limits: opts.segmentationLimits ?? {} }));
    const regionImage = (b: BBoxPt) => {
      if (opts.regionImageDpi === undefined) return null;
      const pad = Math.max(2, seg.symbolHeight * 0.25);
      const img = renderPage(vectors, { dpi: opts.regionImageDpi, crop: { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad } });
      return Object.freeze({ dpi: img.dpi, width: img.width, height: img.height, origin: [r(img.originX), r(img.originY)] as [number, number], png: encodePng(img) });
    };
    onPage(timed('output', page.index, () => Object.freeze({
      schema: PAGE_EXTRACTION_SCHEMA,
      pageIndex: page.index,
      size: Object.freeze({ width: r(vectors.width), height: r(vectors.height), unit: 'pt' as const, origin: 'top-left' as const, yAxis: 'down' as const }),
      status: vectors.status,
      unsupported: vectors.unsupported,
      symbolHeight: r(seg.symbolHeight),
      units: ink.units.map((u) => Object.freeze({
        id: u.id, kind: u.kind, bbox: bx(u.bbox), width: r(u.width.median),
        centreline: u.centreline === null ? null : Array.from(u.centreline, r), closed: u.closed,
        reconstruction: u.quality.status, iou: u.quality.iou === null ? null : r(u.quality.iou),
        drawingOrder: u.provenance.drawingOrder, source: Object.freeze({ shape: u.shapeIndex, subpaths: u.subpaths }),
      })),
      groups: seg.groups.map((g) => Object.freeze({ id: g.id, units: g.units, bbox: bx(g.bbox), structure: g.structure, role: g.role, attachedTo: g.attachedTo, children: g.children })),
      words: seg.words.map((w) => Object.freeze({ id: w.id, line: w.line, bbox: bx(w.bbox), groups: w.groups, kind: w.kind, cues: w.cues, confidence: w.confidence, crossedOut: w.crossedOut, overwritten: w.overwritten })),
      regions: seg.regions.map((reg) => Object.freeze({
        id: reg.id, kind: reg.kind, bbox: bx(reg.bbox), confidence: reg.confidence,
        lines: reg.lines.map((l) => { const L = seg.lines[l]!; return Object.freeze({ id: L.id, kind: L.kind, bbox: bx(L.bbox), baseline: r(L.baseline), words: L.words }); }),
        units: reg.units,
        image: regionImage(reg.bbox),
      })),
      strikes: seg.strikes,
      corrections: seg.corrections,
      notes: seg.notes,
      provenance: Object.freeze({ geometry: 'vector-outlines-from-pdf' as const, centrelines: 'reconstructed' as const, penPoints: 'unavailable' as const, timing: 'unavailable' as const, pressure: 'unavailable' as const, penOrder: 'unavailable' as const, recognition: 'none' as const }),
    })));
  }
  return Object.freeze({ schema: PAGE_EXTRACTION_SCHEMA, pageCount: doc.pages.length, orphanPageObjects: doc.orphanPageObjects, warnings: doc.warnings });
}
