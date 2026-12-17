// E3a: experimental page rasterizer for the supported vector subset
// (SYNTHETIC development only). Not a replacement for a mature PDF renderer:
// no text, images, shadings, patterns, blend modes or clipping (all recorded
// as unsupported by vectorContent.ts and simply not drawn here).
//
// Output: 8-bit greyscale, white background (255), ink darker; correct page
// proportions; configurable resolution; optional crop to a page-space box.
// Each shape is rasterized inside its own bounding box only, so memory is one
// page image plus one small shape buffer at a time. Pure; no I/O.

import zlib from 'node:zlib';
import { checkView, coverage, RASTER_LIMITS } from './raster.ts';
import { inflate } from './strokes.ts';
import { extractPageVectors, type BBoxPt, type PageVectors } from './vectorContent.ts';
import type { PdfDocument } from './pdfDocument.ts';

export const MIN_DPI = 24;
export const MAX_DPI = 600;

export interface RenderOptions {
  readonly dpi: number;
  /** Page-space box (points, top-left origin) to render instead of the whole page. */
  readonly crop?: BBoxPt;
  /** Samples per pixel side (1..4); 1 = no anti-aliasing. */
  readonly supersample?: number;
  /** "black": all ink black (default, for recognition); "luminance": ink colour as grey. */
  readonly mode?: 'black' | 'luminance';
  /** Lower-only pixel limit for this image. */
  readonly maxPixels?: number;
}

export interface GreyImage {
  readonly width: number;
  readonly height: number;
  readonly dpi: number;
  /** Page-space position of the image's top-left corner (points). */
  readonly originX: number;
  readonly originY: number;
  /** Row-major, 0 = black ink, 255 = white paper. */
  readonly pixels: Uint8Array;
  readonly stats: { readonly shapesDrawn: number; readonly shapesSkipped: number; readonly inkPixels: number; readonly ms: number };
}

export function renderPage(page: PageVectors, opts: RenderOptions): GreyImage {
  const t0 = performance.now();
  if (!(opts.dpi >= MIN_DPI && opts.dpi <= MAX_DPI)) throw new RangeError('dpi');
  const scale = opts.dpi / 72;
  const sub = opts.supersample ?? 2;
  if (!Number.isInteger(sub) || sub < 1 || sub > RASTER_LIMITS.maxSupersample) throw new RangeError('supersample');
  const crop = opts.crop ?? { x0: 0, y0: 0, x1: page.width, y1: page.height };
  if (!(crop.x1 > crop.x0 && crop.y1 > crop.y0)) throw new RangeError('crop');
  const x0 = Math.max(0, crop.x0), y0 = Math.max(0, crop.y0);
  const x1 = Math.min(page.width, crop.x1), y1 = Math.min(page.height, crop.y1);
  if (!(x1 > x0 && y1 > y0)) throw new RangeError('crop outside page');
  const width = Math.max(1, Math.round((x1 - x0) * scale));
  const height = Math.max(1, Math.round((y1 - y0) * scale));
  const maxPixels = Math.min(opts.maxPixels ?? RASTER_LIMITS.maxPixels, RASTER_LIMITS.maxPixels);
  const view = { x0, y0, scale, width, height };
  checkView(view, maxPixels); // pixel limit, before any allocation
  const out = new Uint8Array(width * height).fill(255);
  let drawn = 0, skipped = 0;
  for (const shape of page.shapes) {
    const pad = shape.lineWidth / 2 + 1 / scale;
    const bx0 = Math.max(x0, shape.bbox.x0 - pad), by0 = Math.max(y0, shape.bbox.y0 - pad);
    const bx1 = Math.min(x1, shape.bbox.x1 + pad), by1 = Math.min(y1, shape.bbox.y1 + pad);
    if (!(bx1 > bx0 && by1 > by0)) { skipped++; continue; }
    // the shape's window, aligned to the page pixel grid
    const px0 = Math.max(0, Math.floor((bx0 - x0) * scale)), py0 = Math.max(0, Math.floor((by0 - y0) * scale));
    const px1 = Math.min(width, Math.ceil((bx1 - x0) * scale)), py1 = Math.min(height, Math.ceil((by1 - y0) * scale));
    if (px1 <= px0 || py1 <= py0) { skipped++; continue; }
    const w = { x0: x0 + px0 / scale, y0: y0 + py0 / scale, scale, width: px1 - px0, height: py1 - py0 };
    const layers: Array<{ cov: Uint8Array; alpha: number; lum: number }> = [];
    const lum = (c: { r: number; g: number; b: number } | null) => (opts.mode === 'luminance' && c !== null ? 0.299 * c.r + 0.587 * c.g + 0.114 * c.b : 0);
    if (shape.paint !== 'stroke') layers.push({ cov: coverage(shape.subpaths, shape.fillRule, w, sub), alpha: shape.fillAlpha, lum: lum(shape.fillColor) });
    if (shape.paint !== 'fill' && shape.lineWidth > 0) {
      const pieces = shape.subpaths.flatMap((p, k) => inflate(p, shape.lineWidth, shape.closed[k]!));
      layers.push({ cov: coverage(pieces, 'nonzero', w, sub), alpha: shape.strokeAlpha, lum: lum(shape.strokeColor) });
    }
    for (const layer of layers) {
      const target = layer.lum * 255;
      for (let yy = 0; yy < w.height; yy++) {
        const src = yy * w.width;
        const dst = (py0 + yy) * width + px0;
        for (let xx = 0; xx < w.width; xx++) {
          const c = layer.cov[src + xx]!;
          if (c === 0) continue;
          const a = (c / 255) * layer.alpha;
          out[dst + xx] = Math.round(out[dst + xx]! * (1 - a) + target * a);
        }
      }
    }
    drawn++;
  }
  let ink = 0;
  for (let i = 0; i < out.length; i++) if (out[i]! < 128) ink++;
  return Object.freeze({ width, height, dpi: opts.dpi, originX: x0, originY: y0, pixels: out, stats: Object.freeze({ shapesDrawn: drawn, shapesSkipped: skipped, inkPixels: ink, ms: performance.now() - t0 }) });
}

/**
 * Sequential page processing: extracts and renders ONE page at a time and
 * hands it to `onPage` before the next page is touched. Nothing is retained
 * between pages by this function.
 */
export function renderPagesSequentially(doc: PdfDocument, opts: RenderOptions, onPage: (pageIndex: number, image: GreyImage, vectors: PageVectors) => void): number {
  let n = 0;
  for (const page of doc.pages) {
    const vectors = extractPageVectors(doc, page);
    onPage(page.index, renderPage(vectors, opts), vectors);
    n++;
  }
  return n;
}

/** Minimal greyscale PNG encoder (8-bit, no interlace) using built-in zlib. Pure: returns bytes, writes nothing. */
export function encodePng(img: Pick<GreyImage, 'width' | 'height' | 'pixels'>): Buffer {
  const { width, height, pixels } = img;
  if (pixels.length !== width * height) throw new RangeError('pixels');
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width + 1)] = 0; // filter: none
    raw.set(pixels.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // greyscale
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
