// Provider-independent stroke processing (Agent 2, P1b). Pure. Prepares vector handwriting
// for any future recognizer:
//   - segmentLines: groups strokes into text lines (line-level recognizers such as TrOCR-style
//     models and formula recognizers work on one line or one region at a time);
//   - rasterize: renders strokes of a region to a grayscale bitmap (offline image models need
//     pixels; the tablet export may provide only strokes).
// No recognition happens here; nothing is guessed.
import type { BBox, Stroke } from '../contracts/index.ts';

export function strokeBounds(strokes: readonly Stroke[]): BBox | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of strokes) for (const p of s.points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
  }
  return minX === Infinity ? null : { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export interface StrokeLine {
  readonly bbox: BBox;
  /** Indexes into the input array, left to right. */
  readonly strokes: readonly number[];
}

/**
 * Groups strokes into lines by vertical overlap of their extents. Strokes whose vertical
 * centre falls within a line's band (expanded by `tolerance` px) join that line.
 */
export function segmentLines(strokes: readonly Stroke[], tolerance = 12): StrokeLine[] {
  const items = strokes.map((s, i) => ({ i, b: strokeBounds([s]) })).filter((x): x is { i: number; b: BBox } => x.b !== null);
  items.sort((a, b) => a.b.y + a.b.height / 2 - (b.b.y + b.b.height / 2));
  const lines: { top: number; bottom: number; members: { i: number; b: BBox }[] }[] = [];
  for (const it of items) {
    const cy = it.b.y + it.b.height / 2;
    const line = lines.find((l) => cy >= l.top - tolerance && cy <= l.bottom + tolerance);
    if (line === undefined) lines.push({ top: it.b.y, bottom: it.b.y + it.b.height, members: [it] });
    else { line.members.push(it); line.top = Math.min(line.top, it.b.y); line.bottom = Math.max(line.bottom, it.b.y + it.b.height); }
  }
  return lines
    .map((l) => {
      const members = [...l.members].sort((a, b) => a.b.x - b.b.x);
      return { bbox: strokeBounds(members.map((m) => strokes[m.i]!))!, strokes: members.map((m) => m.i) };
    })
    .sort((a, b) => a.bbox.y - b.bbox.y);
}

export interface Bitmap {
  readonly width: number;
  readonly height: number;
  /** Row-major grayscale: 255 = paper, 0 = ink. */
  readonly pixels: Uint8Array;
}

export interface RasterOptions {
  /** Pixels per page unit (1 = native 226 dpi). */
  readonly scale?: number;
  /** Pen radius in output pixels. */
  readonly radius?: number;
  readonly padding?: number;
  /** Refuses bitmaps larger than this many pixels (memory bound on an 8 GB machine). */
  readonly maxPixels?: number;
}

/** Renders strokes inside `region` (page coordinates) to a bitmap. */
export function rasterize(strokes: readonly Stroke[], region: BBox, options: RasterOptions = {}): Bitmap {
  const scale = options.scale ?? 0.5;
  const r = Math.max(0, Math.round(options.radius ?? 1));
  const pad = options.padding ?? 8;
  const width = Math.max(1, Math.ceil(region.width * scale) + 2 * pad);
  const height = Math.max(1, Math.ceil(region.height * scale) + 2 * pad);
  if (!(scale > 0) || width * height > (options.maxPixels ?? 8_000_000)) throw new RangeError('raster region too large');
  const pixels = new Uint8Array(width * height).fill(255);
  const dot = (x: number, y: number) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r) continue;
      const px = x + dx, py = y + dy;
      if (px >= 0 && py >= 0 && px < width && py < height) pixels[py * width + px] = 0;
    }
  };
  const tx = (x: number) => Math.round((x - region.x) * scale) + pad;
  const ty = (y: number) => Math.round((y - region.y) * scale) + pad;
  for (const s of strokes) {
    const pts = s.points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (pts.length === 1) dot(tx(pts[0]!.x), ty(pts[0]!.y));
    for (let k = 1; k < pts.length; k++) {
      let x0 = tx(pts[k - 1]!.x), y0 = ty(pts[k - 1]!.y);
      const x1 = tx(pts[k]!.x), y1 = ty(pts[k]!.y);
      // Bresenham line.
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (let guard = 0; guard < 100_000; guard++) {
        dot(x0, y0);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
    }
  }
  return { width, height, pixels };
}
