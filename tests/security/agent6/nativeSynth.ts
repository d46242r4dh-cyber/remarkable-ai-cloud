// Agent 6: independent synthetic `.rm` v6 pages and `.rmdoc` archives for hostile-input tests. Synthetic data only.
// Built in memory from the community-documented v6 layout. It shares no code with any reader under test or with
// another agent's fixtures; nothing is written to the repository.
import zlib from 'node:zlib';

export const SYN_DOC = '00000000-0000-4000-8000-00000000a6d0';
export const synPageId = (i: number) => `00000000-0000-4000-8000-${(0xa6000000 + i).toString(16).padStart(12, '0')}`;

/** Growable byte buffer (multi-megabyte pages are built quickly). */
class Buf {
  b = new Uint8Array(1 << 16);
  n = 0;
  private room(k: number) { if (this.n + k > this.b.length) { const x = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); x.set(this.b.subarray(0, this.n)); this.b = x; } }
  u8(v: number) { this.room(1); this.b[this.n++] = v & 0xff; }
  u16(v: number) { this.u8(v); this.u8(v >> 8); }
  u32(v: number) { this.room(4); new DataView(this.b.buffer).setUint32(this.n, v >>> 0, true); this.n += 4; }
  f32(v: number) { this.room(4); new DataView(this.b.buffer).setFloat32(this.n, v, true); this.n += 4; }
  f64(v: number) { this.room(8); new DataView(this.b.buffer).setFloat64(this.n, v, true); this.n += 8; }
  bytes(x: Uint8Array) { this.room(x.length); this.b.set(x, this.n); this.n += x.length; }
  varuint(v: number) { do { let x = v % 128; v = Math.floor(v / 128); if (v > 0) x |= 0x80; this.u8(x); } while (v > 0); }
  tag(index: number, type: number) { this.varuint(index * 16 + type); }
  id(index: number, a: number, b: number) { this.tag(index, 0xf); this.u8(a); this.varuint(b); }
  int(index: number, v: number) { this.tag(index, 0x4); this.u32(v); }
  dbl(index: number, v: number) { this.tag(index, 0x8); this.f64(v); }
  sub(index: number, body: Buf) { this.tag(index, 0xc); this.u32(body.n); this.bytes(body.out()); }
  out() { return this.b.subarray(0, this.n); }
}
type Id = readonly [number, number];
const START: Id = [0, 0];
const ROOT: Id = [0, 1];
const LAYER: Id = [0, 11];

function block(out: Buf, type: number, version: number, body: Buf) { out.u32(body.n); out.u8(0); out.u8(1); out.u8(version); out.u8(type); out.bytes(body.out()); }
function head(w: Buf, parent: Id, item: Id, left: Id, right: Id, deletedLength: number) {
  w.id(1, ...parent); w.id(2, ...item); w.id(3, ...left); w.id(4, ...right); w.int(5, deletedLength);
}

export interface SynPage {
  /** Live strokes in one layer, each of `points` points. */
  strokes?: number;
  points?: number;
  /** Deleted-item markers (tombstone blocks) in the page's root sequence. */
  tombstones?: number;
  /** true: every item names the sequence start as its left neighbour (concurrent inserts); false: each follows the previous one, as the tablet appends. */
  concurrent?: boolean;
  /** Bytes of one block type the reader does not interpret (padding that a reader keeps but never builds into objects). */
  unknownBytes?: number;
}

/** One v6 page: header, author/migration/page-info blocks, one layer, then strokes, tombstones and padding. */
export function synPage(spec: SynPage): Uint8Array {
  const out = new Buf();
  for (const ch of 'reMarkable .lines file, version=6'.padEnd(43, ' ')) out.u8(ch.charCodeAt(0));
  block(out, 0x09, 1, new Buf()); block(out, 0x00, 1, new Buf()); block(out, 0x0a, 1, new Buf());
  const tn = new Buf(); tn.id(1, ...LAYER);
  block(out, 0x01, 1, tn); block(out, 0x02, 1, tn);
  const g = new Buf(); const groupItem: Id = [0, 20];
  head(g, ROOT, groupItem, START, START, 0);
  const gv = new Buf(); gv.u8(2); gv.id(2, ...LAYER); g.sub(6, gv);
  block(out, 0x04, 1, g);
  const pts = Math.max(1, spec.points ?? 1);
  const pointBody = new Buf();
  // Fractional coordinates, as a pen produces: a reader holds them as full numbers, not small integers.
  for (let i = 0; i < pts; i++) { pointBody.f32(100.25 + (i % 500) * 0.5); pointBody.f32(200.75 + (i % 7) * 0.25); pointBody.u16(10); pointBody.u16(8); pointBody.u8(0); pointBody.u8(128); }
  let prev: Id = START;
  for (let i = 0; i < (spec.strokes ?? 0); i++) {
    const item: Id = [1, 100 + i];
    const b = new Buf();
    head(b, LAYER, item, spec.concurrent === true ? START : prev, START, 0);
    const v = new Buf(); v.u8(3);
    v.int(1, 17); v.int(2, 0); v.dbl(3, 2); v.tag(4, 0x4); v.f32(0);
    v.sub(5, pointBody); v.id(6, 0, 1);
    b.sub(6, v);
    block(out, 0x05, 2, b);
    prev = item;
  }
  prev = groupItem;
  for (let i = 0; i < (spec.tombstones ?? 0); i++) {
    const item: Id = [2, 100 + i];
    const b = new Buf();
    head(b, ROOT, item, spec.concurrent === true ? START : prev, START, 1);
    block(out, 0x08, 1, b);
    prev = item;
  }
  if ((spec.unknownBytes ?? 0) > 0) { const u = new Buf(); u.bytes(sparseBytes(spec.unknownBytes!, 50, 7)); block(out, 0x2a, 1, u); }
  return out.out().slice();
}

/** Deflated zip archive (no data descriptors, no zip64). */
export function synZip(files: readonly { name: string; data: Uint8Array }[]): Uint8Array {
  const parts: Buffer[] = [], central: Buffer[] = [];
  let off = 0;
  for (const f of files) {
    const body = zlib.deflateRawSync(f.data, { level: 6 }), name = Buffer.from(f.name), crc = zlib.crc32(f.data) >>> 0;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(f.data.length, 22); h.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(f.data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, name, body); central.push(c, name);
    off += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...parts, cd, e]));
}

/** A notebook archive: `.content` listing the pages in order, `.metadata`, the pages, and any extra entries. */
export function synRmdoc(pages: readonly Uint8Array[], extra: readonly { name: string; data: Uint8Array }[] = [], doc = SYN_DOC): Uint8Array {
  const ids = pages.map((_, i) => synPageId(i));
  const content = { cPages: { pages: ids.map((id, i) => ({ id, idx: { timestamp: '1:2', value: `b${String(i).padStart(4, '0')}` } })) }, fileType: 'notebook', formatVersion: 2 };
  const enc = new TextEncoder();
  return synZip([
    { name: `${doc}.content`, data: enc.encode(JSON.stringify(content)) },
    { name: `${doc}.metadata`, data: enc.encode('{}') },
    ...pages.map((data, i) => ({ name: `${doc}/${ids[i]}.rm`, data })),
    ...extra.map((x) => ({ name: x.name.replace('{doc}', doc), data: x.data })),
  ]);
}

/** Bytes that deflate at roughly `ratio`:1 (sparse pseudo-random bytes in zeros): large once inflated, small to download. */
export function sparseBytes(size: number, ratio: number, seed = 1): Uint8Array {
  const out = new Uint8Array(size);
  let s = seed >>> 0;
  const every = Math.max(1, Math.floor(ratio / 4));
  for (let i = 0; i < size; i += every) { s = (s * 1103515245 + 12345) >>> 0; out[i] = s >>> 24; }
  return out;
}
