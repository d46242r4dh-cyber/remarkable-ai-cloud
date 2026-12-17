// Agent 8 (R8.2 Part D): dependency-free grayscale rasterizer and image encoders. Pure.
// Renders SYNTHETIC strokes (program-generated, not human handwriting) into page images with
// templates, stroke widths, contrast, rotation, cropping, erasure and noise, so image-based
// recognizers and preprocessing can be exercised with deterministic inputs.
// 0 = black ink, 255 = white paper.
import type { SynthStroke } from './render.ts';
import { prng } from './render.ts';

export interface Gray { readonly width: number; readonly height: number; readonly data: Uint8Array }

export const MAX_PIXELS = 4_000_000;

export function blank(width: number, height: number, value = 255): Gray {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 || width * height > MAX_PIXELS) throw new RangeError('image size out of bounds');
  return { width, height, data: new Uint8Array(width * height).fill(value) };
}

export type TemplateKind = 'none' | 'lined' | 'grid' | 'dots';
export interface TemplateSpec { readonly kind: TemplateKind; readonly spacing: number; readonly gray: number; readonly offset?: number }

/** Template value at a pixel (paper colour where there is no template mark). */
export function templateValue(t: TemplateSpec, x: number, y: number, paper = 255): number {
  if (t.kind === 'none') return paper;
  const off = t.offset ?? 0;
  const onRow = ((y - off) % t.spacing + t.spacing) % t.spacing === 0;
  const onCol = ((x - off) % t.spacing + t.spacing) % t.spacing === 0;
  if (t.kind === 'lined') return onRow ? t.gray : paper;
  if (t.kind === 'grid') return onRow || onCol ? t.gray : paper;
  return onRow && onCol ? t.gray : paper;
}

export function paperWithTemplate(width: number, height: number, t: TemplateSpec, paper = 255): Gray {
  const img = blank(width, height, paper);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) img.data[y * width + x] = templateValue(t, x, y, paper);
  return img;
}

export interface InkStyle {
  /** Pen width in output pixels. */
  readonly width: number;
  /** Ink grey level (0 = black). Darker always wins where marks overlap. */
  readonly ink: number;
  /** Page-to-image scale (0.5 renders a 1404-wide page into 702 pixels). */
  readonly scale: number;
}

/** Stamp a disk along every stroke segment. Deterministic, no anti-aliasing. */
export function drawStrokes(img: Gray, strokes: readonly SynthStroke[], s: InkStyle): void {
  const r = Math.max(0.5, s.width / 2), r2 = r * r;
  const stamp = (cx: number, cy: number) => {
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(img.width - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(img.height - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r2) { const i = y * img.width + x; if (img.data[i]! > s.ink) img.data[i] = s.ink; }
    }
  };
  for (const st of strokes) {
    const pts = st.points.map((p) => [p.x * s.scale, p.y * s.scale] as const);
    if (pts.length === 1) stamp(pts[0]![0], pts[0]![1]);
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1]!, [bx, by] = pts[k]!;
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.5));
      for (let i = 0; i <= n; i++) stamp(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n);
    }
  }
}

/** Erase along strokes (eraser tool): restores the template/paper underneath, like the tablet eraser. */
export function erase(img: Gray, path: readonly SynthStroke[], s: InkStyle, t: TemplateSpec, paper = 255): void {
  const mask = blank(img.width, img.height, 255);
  drawStrokes(mask, path, { ...s, ink: 0 });
  for (let i = 0; i < mask.data.length; i++) if (mask.data[i] === 0) img.data[i] = templateValue(t, i % img.width, Math.floor(i / img.width), paper);
}

/** Rotate the whole image about its centre (nearest neighbour; corners filled with paper). */
export function rotate(img: Gray, degrees: number, paper = 255): Gray {
  const out = blank(img.width, img.height, paper);
  const a = (-degrees * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const cx = (img.width - 1) / 2, cy = (img.height - 1) / 2;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const sx = Math.round(c * (x - cx) - s * (y - cy) + cx), sy = Math.round(s * (x - cx) + c * (y - cy) + cy);
    if (sx >= 0 && sy >= 0 && sx < img.width && sy < img.height) out.data[y * img.width + x] = img.data[sy * img.width + sx]!;
  }
  return out;
}

export function crop(img: Gray, x: number, y: number, width: number, height: number): Gray {
  const out = blank(width, height, 255);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const sx = x + i, sy = y + j;
    if (sx >= 0 && sy >= 0 && sx < img.width && sy < img.height) out.data[j * width + i] = img.data[sy * img.width + sx]!;
  }
  return out;
}

/** Seeded salt-and-pepper noise on a fraction of pixels. */
export function noise(img: Gray, fraction: number, seed: number): void {
  const rand = prng(seed);
  for (let i = 0; i < img.data.length; i++) if (rand() < fraction) img.data[i] = rand() < 0.5 ? 0 : 255;
}

export interface ImageStats { readonly darkPixels: number; readonly meanIntensity: number; readonly minIntensity: number; readonly maxIntensity: number }

export function stats(img: Gray, darkBelow = 128): ImageStats {
  let dark = 0, sum = 0, min = 255, max = 0;
  for (const v of img.data) { if (v < darkBelow) dark++; sum += v; if (v < min) min = v; if (v > max) max = v; }
  return { darkPixels: dark, meanIntensity: Math.round((sum / img.data.length) * 1000) / 1000, minIntensity: min, maxIntensity: max };
}

/** FNV-1a 64-bit over the pixel data plus dimensions (content fingerprint, not a security hash). */
export function fingerprint(img: Gray): string {
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n, mask = 0xffffffffffffffffn;
  const feed = (b: number) => { h ^= BigInt(b & 0xff); h = (h * prime) & mask; };
  for (const b of [img.width, img.width >> 8, img.width >> 16, img.height, img.height >> 8, img.height >> 16]) feed(b);
  for (const v of img.data) feed(v);
  return h.toString(16).padStart(16, '0');
}

// ---------------------------------------------------------------------------------------------
// Encoders (no zlib needed: PNG uses uncompressed "stored" deflate blocks)

export function toPGM(img: Gray): Uint8Array {
  const header = new TextEncoder().encode(`P5\n# SYNTHETIC program-generated image (Agent 8). Not human handwriting.\n${img.width} ${img.height}\n255\n`);
  const out = new Uint8Array(header.length + img.data.length);
  out.set(header, 0); out.set(img.data, header.length);
  return out;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function adler32(bytes: Uint8Array): number {
  let a = 1, b = 0;
  for (const x of bytes) { a = (a + x) % 65521; b = (b + a) % 65521; }
  return ((b << 16) | a) >>> 0;
}
const u32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];

export function toPNG(img: Gray): Uint8Array {
  const raw = new Uint8Array((img.width + 1) * img.height);
  for (let y = 0; y < img.height; y++) { raw[y * (img.width + 1)] = 0; raw.set(img.data.subarray(y * img.width, (y + 1) * img.width), y * (img.width + 1) + 1); }
  const blocks: number[] = [0x78, 0x01];
  for (let off = 0; off < raw.length || off === 0; off += 65535) {
    const len = Math.min(65535, raw.length - off), last = off + len >= raw.length ? 1 : 0;
    blocks.push(last, len & 0xff, len >> 8, ~len & 0xff, (~len >> 8) & 0xff);
    for (let i = 0; i < len; i++) blocks.push(raw[off + i]!);
    if (raw.length === 0) break;
  }
  blocks.push(...u32(adler32(raw)));
  const chunk = (type: string, data: ArrayLike<number>) => {
    const td = new Uint8Array(4 + data.length);
    td.set([...type].map((c) => c.charCodeAt(0)), 0); td.set(data as ArrayLike<number>, 4);
    return [...u32(data.length), ...td, ...u32(crc32(td))];
  };
  const ihdr = [...u32(img.width), ...u32(img.height), 8, 0, 0, 0, 0];
  const text = [...new TextEncoder().encode('Comment\0SYNTHETIC program-generated image (Agent 8). Not human handwriting.')];
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', ihdr), ...chunk('tEXt', text), ...chunk('IDAT', blocks), ...chunk('IEND', [])]);
}
