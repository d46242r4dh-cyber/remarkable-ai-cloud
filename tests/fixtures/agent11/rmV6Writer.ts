// EXPERIMENTAL — Agent 11 synthetic `.rm` v6 page writer (test fixture). Synthetic data only.
// Builds page bytes IN MEMORY from the community-documented v6 layout (rmscene 0.8.0, read as data) so that the native
// reader can be tested without any tablet file. No `.rm` file is ever written to disk or committed.
// It covers what the reader interprets: header, scene tree, layers (group items), lines with v1 or v2 points,
// deletions (deleted_length and tombstone blocks), anchored tree nodes, typed text and unknown blocks.

export interface WPoint { x: number; y: number; pressure?: number; speed?: number; direction?: number; width?: number }
export interface WLine { tool?: number; colour?: number; thickness?: number; points: readonly WPoint[]; deleted?: boolean;
  /** Sequence left neighbour: index of an earlier line in the same layer, or -1 for the start (default: the previous line). Two lines with the same left neighbour are concurrent inserts (a tie). */
  seqLeft?: number }
export interface WLayer { lines: readonly WLine[] }
export interface WPage {
  layers: readonly WLayer[];
  pointVersion?: 1 | 2;
  /** Write line blocks in this permutation of their sequence positions (file order ≠ sequence order). */
  fileOrder?: readonly number[];
  /** true: layer 1's tree node carries field 7 only. 'reference': fields 7-10 typed as the reference reader writes them
   * (LWW id, LWW byte, LWW float, LWW float). */
  anchoredLayer?: boolean | 'reference';
  /** Tree nodes also carry a label (field 2, LWW string "Layer N") and visibility (field 3, LWW bool), as the reference
   * reader's format defines a layer node. Default: field 1 only. */
  layerLabels?: boolean;
  /** Tree nodes carry this extra field index (an ID-typed field), which no reader interprets. */
  extraNodeField?: number;
  typedText?: boolean;
  unknownBlock?: boolean;
  /** Adds one unknown block (0x2a) with this many filler bytes (size tests; the page is then incomplete). */
  padBytes?: number;
  /** Adds this many deleted-item markers (0x08 blocks) in layer 1, all anchored at the sequence start (concurrent). */
  tombstones?: number;
  /** Sequence links of each line point to the line written before it (`left`), as the tablet appends. */
}

class W {
  bytes: number[] = [];
  u8(v: number) { this.bytes.push(v & 0xff); }
  u16(v: number) { this.u8(v); this.u8(v >> 8); }
  u32(v: number) { for (let i = 0; i < 4; i++) this.u8(Math.floor(v / 256 ** i)); }
  f32(v: number) { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, v, true); this.bytes.push(...b); }
  f64(v: number) { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v, true); this.bytes.push(...b); }
  varuint(v: number) { do { let x = v % 128; v = Math.floor(v / 128); if (v > 0) x |= 0x80; this.u8(x); } while (v > 0); }
  tag(index: number, type: number) { this.varuint(index * 16 + type); }
  id(index: number, a: number, b: number) { this.tag(index, 0xf); this.u8(a); this.varuint(b); }
  int(index: number, v: number) { this.tag(index, 0x4); this.u32(v); }
  dbl(index: number, v: number) { this.tag(index, 0x8); this.f64(v); }
  sub(index: number, body: W) { this.tag(index, 0xc); this.u32(body.bytes.length); this.bytes.push(...body.bytes); }
}
const HEADER = 'reMarkable .lines file, version=6'.padEnd(43, ' ');

function block(out: W, type: number, version: number, body: W) {
  out.u32(body.bytes.length); out.u8(0); out.u8(1); out.u8(version); out.u8(type); out.bytes.push(...body.bytes);
}
function itemHead(w: W, parent: [number, number], item: [number, number], left: [number, number], right: [number, number], deletedLength: number) {
  w.id(1, ...parent); w.id(2, ...item); w.id(3, ...left); w.id(4, ...right); w.int(5, deletedLength);
}

/** Line item ids are 1:(100 + global index); layer node ids are 0:(11 + layer index), as the tablet numbers "Layer 1". */
export function writeRmV6(page: WPage): Uint8Array {
  const v = page.pointVersion ?? 2;
  const out = new W();
  for (const ch of HEADER) out.u8(ch.charCodeAt(0));
  block(out, 0x09, 1, new W()); // author ids (body not interpreted)
  block(out, 0x00, 1, new W()); // migration info
  block(out, 0x0a, 1, new W()); // page info
  // Layers: tree node + group item under the root (0:1).
  let prevGroup: [number, number] = [0, 0];
  page.layers.forEach((_, li) => {
    const node: [number, number] = [0, 11 + li];
    const tn = new W(); tn.id(1, ...node);
    if (page.layerLabels === true) {
      const lab = new W(); lab.id(1, 0, 2); const str = new W(); const t = `Layer ${li + 1}`; str.varuint(t.length); str.u8(1); for (const ch of t) str.u8(ch.charCodeAt(0)); lab.sub(2, str); tn.sub(2, lab);
      const vis = new W(); vis.id(1, 0, 3); vis.tag(2, 0x1); vis.u8(1); tn.sub(3, vis);
    }
    if (page.anchoredLayer === true && li === 0) { const a = new W(); a.id(1, 0, 1); a.id(2, 0, 5); tn.sub(7, a); }
    if (page.anchoredLayer === 'reference' && li === 0) {
      const lww = (index: number, put: (w: W) => void) => { const w = new W(); w.id(1, 0, 4); put(w); tn.sub(index, w); };
      lww(7, (w) => w.id(2, 1, 50)); lww(8, (w) => { w.tag(2, 0x1); w.u8(1); }); lww(9, (w) => { w.tag(2, 0x4); w.f32(0.5); }); lww(10, (w) => { w.tag(2, 0x4); w.f32(120); });
    }
    if (page.extraNodeField !== undefined) tn.id(page.extraNodeField, 0, 6);
    block(out, 0x01, 1, (() => { const t = new W(); t.id(1, ...node); return t; })());
    block(out, 0x02, 1, tn);
    const g = new W(); const item: [number, number] = [0, 20 + li];
    itemHead(g, [0, 1], item, prevGroup, [0, 0], 0);
    const val = new W(); val.u8(2); val.id(2, ...node); g.sub(6, val);
    block(out, 0x04, 1, g);
    prevGroup = item;
  });
  // Lines: sequence-linked within each layer; written in `fileOrder`.
  const blocks: W[] = [];
  let n = 0;
  page.layers.forEach((layer, li) => {
    let prev: [number, number] = [0, 0];
    const ids: [number, number][] = [];
    for (const line of layer.lines) {
      const item: [number, number] = [1, 100 + n++];
      const b = new W();
      const left: [number, number] = line.seqLeft === undefined ? prev : line.seqLeft < 0 ? [0, 0] : ids[line.seqLeft]!;
      ids.push(item);
      itemHead(b, [0, 11 + li], item, left, [0, 0], line.deleted === true ? 1 : 0);
      if (line.deleted !== true) {
        const val = new W(); val.u8(3);
        val.int(1, line.tool ?? 17); val.int(2, line.colour ?? 0); val.dbl(3, line.thickness ?? 2);
        val.tag(4, 0x4); val.f32(0);
        const pts = new W();
        for (const p of line.points) {
          pts.f32(p.x); pts.f32(p.y);
          if (v === 2) { pts.u16(p.speed ?? 10); pts.u16(p.width ?? 8); pts.u8(p.direction ?? 0); pts.u8(Math.round((p.pressure ?? 0.5) * 255)); }
          else { pts.f32((p.speed ?? 10) / 4); pts.f32(((p.direction ?? 0) * 2 * Math.PI) / 255); pts.f32((p.width ?? 8) / 4); pts.f32(p.pressure ?? 0.5); }
        }
        val.sub(5, pts);
        val.id(6, 0, 1);
        b.sub(6, val);
      }
      blocks.push(b);
      prev = item;
    }
  });
  const order = page.fileOrder ?? blocks.map((_, i) => i);
  for (const i of order) block(out, 0x05, v, blocks[i]!);
  for (let i = 0; i < (page.tombstones ?? 0); i++) { const t = new W(); itemHead(t, [0, 11], [2, 10 + i], [0, 0], [0, 0], 1); block(out, 0x08, 1, t); }
  if (page.typedText === true) block(out, 0x07, 1, new W());
  if (page.unknownBlock === true) { const u = new W(); u.u8(1); u.u8(2); u.u8(3); block(out, 0x2a, 1, u); }
  const body = Uint8Array.from(out.bytes);
  if (!(page.padBytes! > 0)) return body;
  const pad = new Uint8Array(body.length + 8 + page.padBytes!);
  pad.set(body); new DataView(pad.buffer).setUint32(body.length, page.padBytes!, true);
  pad.set([0, 1, 1, 0x2a], body.length + 4);
  for (let i = body.length + 8; i < pad.length; i += 256) pad[i] = (i * 2654435761) >>> 24;   // compressible, under the ratio limit
  return pad;
}

/** Converts Agent 1's PageBuilder truth strokes (points, top-left page space) to tablet screen units for a given page width. */
export function truthToScreen(strokes: readonly { centreline: ArrayLike<number> | readonly (readonly [number, number])[]; width?: number }[], pageWidthPt: number): WLine[] {
  const k = 1404 / pageWidthPt;
  const THICKNESS = 2; // pen thickness scale written for every line; encoded width = width(px) × 4 / thickness
  return strokes.map((s) => {
    const c = s.centreline as ArrayLike<number> & { [i: number]: unknown };
    const pts: WPoint[] = [];
    if (c.length > 0 && Array.isArray(c[0])) for (const p of s.centreline as readonly (readonly [number, number])[]) pts.push({ x: p[0] * k - 702, y: p[1] * k });
    else for (let i = 0; i + 1 < c.length; i += 2) pts.push({ x: (c[i] as number) * k - 702, y: (c[i + 1] as number) * k });
    const width = Math.max(1, Math.round(((s.width ?? 1.68) * k * 4) / THICKNESS));
    return { thickness: THICKNESS, points: pts.map((p) => ({ ...p, width })) };
  });
}
