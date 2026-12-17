// E3e: synthetic reMarkable native files for tests and dry runs. Writes a version 6 page file
// (.rm) and a ZIP archive (.rmdoc) in the layout that src/extraction/nativeNotebook.ts reads
// (sources are listed there). Generated data only: no real notebook, no real identifiers.
import zlib from 'node:zlib';
import { RM2_SCREEN } from '../../src/extraction/nativeAlignment.ts';
import type { TruthStroke } from './syntheticHandwriting.ts';

export interface SynthPoint { readonly x: number; readonly y: number; readonly speed?: number; readonly width?: number; readonly direction?: number; readonly pressure?: number }
export interface SynthStroke { readonly points: readonly SynthPoint[]; readonly tool?: number; readonly color?: number }

export interface RmOptions {
  readonly pointVersion?: 1 | 2;
  /** Order in which the blocks are written (stroke indices). The sequence order stays the list order. */
  readonly blockOrder?: readonly number[];
  /** Strokes written as tombstone blocks (erased whole). */
  readonly tombstones?: readonly number[];
  /** Strokes written with a non-zero deleted length (erased). */
  readonly deleted?: readonly number[];
  /** Layer of each stroke (default 0). */
  readonly layerOf?: (i: number) => number;
  /** Overrides the left neighbour of a stroke (stroke index, or null for the start). */
  readonly leftOf?: (i: number) => number | null | undefined;
  /** Sets the right neighbour of a stroke (stroke index; default the end). */
  readonly rightOf?: (i: number) => number | undefined;
  /** Author id of a stroke's item id (default 1). */
  readonly authorOf?: (i: number) => number;
  /** Adds a scene tree block, an author block, a root text block and one unknown block type. */
  readonly extraBlocks?: boolean;
}

const T_BYTE4 = 0x4, T_BYTE8 = 0x8, T_LENGTH4 = 0xc, T_ID = 0xf;

class Writer {
  readonly out: number[] = [];
  u8(v: number) { this.out.push(v & 0xff); return this; }
  u16(v: number) { const b = Buffer.alloc(2); b.writeUInt16LE(v); this.out.push(...b); return this; }
  u32(v: number) { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); this.out.push(...b); return this; }
  f32(v: number) { const b = Buffer.alloc(4); b.writeFloatLE(v); this.out.push(...b); return this; }
  f64(v: number) { const b = Buffer.alloc(8); b.writeDoubleLE(v); this.out.push(...b); return this; }
  varuint(v: number) { while (v >= 0x80) { this.out.push((v % 128) | 0x80); v = Math.floor(v / 128); } this.out.push(v); return this; }
  tag(index: number, type: number) { return this.varuint(index * 16 + type); }
  crdt(a: number, b: number) { return this.u8(a).varuint(b); }
  bytes(b: ArrayLike<number>) { for (let i = 0; i < b.length; i++) this.out.push(b[i]!); return this; }
}

const block = (type: number, version: number, content: number[]) => new Writer().u32(content.length).u8(0).u8(1).u8(version).u8(type).bytes(content).out;

/** A version 6 page file. Stroke i gets item id (author, 100 + i); its left neighbour is the previous stroke of its layer. */
export function rmV6(strokes: readonly SynthStroke[], opts: RmOptions = {}): Uint8Array {
  const pv = opts.pointVersion ?? 2;
  const author = (i: number) => opts.authorOf?.(i) ?? 1;
  const layerOf = opts.layerOf ?? (() => 0);
  const prevInLayer = new Map<number, number>();
  const blocks = strokes.map((s, i) => {
    const layer = layerOf(i);
    const override = opts.leftOf?.(i);
    const left = override !== undefined ? override : (prevInLayer.get(layer) ?? null);
    prevInLayer.set(layer, i);
    const tomb = opts.tombstones?.includes(i) ?? false;
    const c = new Writer();
    c.tag(1, T_ID).crdt(0, 11 + layer);
    const right = opts.rightOf?.(i);
    c.tag(2, T_ID).crdt(author(i), 100 + i);
    c.tag(3, T_ID).crdt(left === null ? 0 : author(left), left === null ? 0 : 100 + left);
    c.tag(4, T_ID).crdt(right === undefined ? 0 : author(right), right === undefined ? 0 : 100 + right);
    c.tag(5, T_BYTE4).u32(opts.deleted?.includes(i) ? 1 : 0);
    if (!tomb) {
      const pts = new Writer();
      for (const p of s.points) {
        pts.f32(p.x).f32(p.y);
        if (pv === 1) pts.f32((p.speed ?? 0) / 4).f32(((p.direction ?? 0) * 2 * Math.PI) / 255).f32((p.width ?? 0) / 4).f32((p.pressure ?? 0) / 255);
        else pts.u16(p.speed ?? 0).u16(p.width ?? 0).u8(p.direction ?? 0).u8(p.pressure ?? 0);
      }
      const v = new Writer().u8(3);
      v.tag(1, T_BYTE4).u32(s.tool ?? 2).tag(2, T_BYTE4).u32(s.color ?? 0).tag(3, T_BYTE8).f64(2).tag(4, T_BYTE4).f32(0);
      v.tag(5, T_LENGTH4).u32(pts.out.length).bytes(pts.out);
      v.tag(6, T_ID).crdt(0, 1);
      c.tag(6, T_LENGTH4).u32(v.out.length).bytes(v.out);
    }
    return block(tomb ? 0x08 : 0x05, pv, c.out);
  });
  const header = Buffer.from('reMarkable .lines file, version=6'.padEnd(43, ' '), 'latin1');
  const out: number[] = [...header];
  if (opts.extraBlocks) {
    out.push(...block(0x09, 1, [1, 2, 3]), ...block(0x01, 1, new Writer().tag(1, T_ID).crdt(0, 11).out), ...block(0x07, 1, [0, 0]), ...block(0x0b, 1, [9]));
  }
  for (const i of opts.blockOrder ?? strokes.map((_, k) => k)) out.push(...blocks[i]!);
  return Uint8Array.from(out);
}

export interface ZipFile { readonly name: string; readonly data: Uint8Array; readonly method?: 0 | 8; readonly flags?: number; readonly corruptCrc?: boolean; readonly declaredSize?: number }

/** A plain ZIP archive (no ZIP64), stored or deflated per file. */
export function zip(files: readonly ZipFile[]): Uint8Array {
  const local: number[] = [], central: number[] = [];
  for (const f of files) {
    const method = f.method ?? 8;
    const body = method === 8 ? zlib.deflateRawSync(f.data) : Buffer.from(f.data);
    const crc = (zlib.crc32(f.data) ^ (f.corruptCrc ? 1 : 0)) >>> 0;
    const name = Buffer.from(f.name, 'utf8');
    const size = f.declaredSize ?? f.data.length;
    const offset = local.length;
    const h = new Writer().u32(0x04034b50).u16(20).u16(f.flags ?? 0).u16(method).u16(0).u16(0).u32(crc).u32(body.length).u32(size).u16(name.length).u16(0).bytes(name).bytes(body);
    local.push(...h.out);
    central.push(...new Writer().u32(0x02014b50).u16(20).u16(20).u16(f.flags ?? 0).u16(method).u16(0).u16(0).u32(crc).u32(body.length).u32(size)
      .u16(name.length).u16(0).u16(0).u16(0).u16(0).u32(0).u32(offset).bytes(name).out);
  }
  const end = new Writer().u32(0x06054b50).u16(0).u16(0).u16(files.length).u16(files.length).u32(central.length).u32(local.length).u16(0).out;
  return Uint8Array.from([...local, ...central, ...end]);
}

export interface RmdocPage { readonly id: string; readonly strokes?: readonly SynthStroke[]; readonly rm?: RmOptions; readonly deleted?: boolean; readonly idx?: string }

/** An .rmdoc: <doc>.content (cPages, or a version 1 page list), <doc>.metadata and one .rm per page with strokes. */
export function rmdoc(docId: string, pages: readonly RmdocPage[], opts: { readonly content?: 'cpages' | 'pages' | 'none'; readonly method?: 0 | 8 } = {}): Uint8Array {
  const kind = opts.content ?? 'cpages';
  const content = kind === 'cpages'
    ? { cPages: { pages: pages.map((p, i) => ({ id: p.id, idx: { timestamp: '1:2', value: p.idx ?? `b${String.fromCharCode(97 + i)}` }, ...(p.deleted ? { deleted: { timestamp: '1:3', value: 1 } } : {}) })) }, fileType: 'notebook', formatVersion: 2, orientation: 'portrait' }
    : kind === 'pages' ? { pages: pages.filter((p) => !p.deleted).map((p) => p.id), fileType: 'notebook', formatVersion: 1 } : { fileType: 'notebook' };
  const enc = (o: unknown) => Uint8Array.from(Buffer.from(JSON.stringify(o), 'utf8'));
  const files: ZipFile[] = [
    { name: `${docId}.content`, data: enc(content), method: opts.method },
    { name: `${docId}.metadata`, data: enc({ visibleName: 'Synthetic', type: 'DocumentType', parent: '' }), method: opts.method },
  ];
  for (const p of pages) if (p.strokes !== undefined) files.push({ name: `${docId}/${p.id}.rm`, data: rmV6(p.strokes, p.rm), method: opts.method });
  return zip(files);
}

/**
 * Native strokes from the synthetic writer's true centre-lines, in writing order, with the
 * device convention that the alignment tests must recover: x centred on the page, both axes in
 * device pixels. Points are resampled about every 2 device pixels, like pen samples. A dot
 * becomes a two-point stroke.
 */
export function nativeFromTruth(strokes: readonly TruthStroke[], pageWidthPt: number): SynthStroke[] {
  const s = pageWidthPt / RM2_SCREEN.width;
  return strokes.map((t) => {
    const pts = t.centreline.map(([x, y]) => [x / s - RM2_SCREEN.width / 2, y / s] as const);
    const dense: Array<readonly [number, number]> = [pts[0]!];
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1]!, [x1, y1] = pts[i]!;
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2));
      for (let k = 1; k <= n; k++) dense.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
    }
    if (dense.length === 1) dense.push([dense[0]![0] + 0.5, dense[0]![1] + 0.5]);
    return { points: dense.map(([x, y], i) => ({ x, y, speed: 40, width: Math.round((t.width / s) * 4), direction: 0, pressure: 120 + (i % 40) })) };
  });
}
