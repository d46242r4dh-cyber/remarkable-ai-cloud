// EXPERIMENTAL — Agent 11 native notebook interpretation (native-format milestone). NOT production code; synthetic data only.
// Pure: only `./` imports, no I/O, no network, no Node built-ins, no activation.
//
// Interprets files that Agent 1 retrieves (Agent 1 owns retrieval; Agent 6 owns the security review):
//   1. `.rm` page files, format "reMarkable .lines file, version=6" (firmware 3.x): pen strokes with their points.
//   2. `.content` page lists (which page id is which page, in which order, from which PDF page).
//   3. `.rmdoc` entry names (a ZIP made by the tablet; unzipping is Agent 1's, with Agent 6's limits).
// and converts native strokes into Agent 1's page space (PDF points, top-left origin, y down) so that Agent 1's
// existing pipeline (segmentation → planRecognition → engine) can read TRUE pen paths. No recognition happens here.
//
// FORMAT EVIDENCE (no official specification exists; see docs/agent11/NATIVE-NOTEBOOK-COMPATIBILITY.md):
//   block and point layout: rmscene 0.8.0 (MIT, community reader), read as data only; frame and units: rmc 0.3.0.
//   Nothing here has been checked against a file from the owner's tablet. Agent 1's E3e retrieval is the check.
//
// Errors carry fixed codes and fixed texts only: never page content, ids or offsets.

import { fail, isRecord } from './common.ts';

// ------------------------------------------------------------------------------------------------ limits and constants

export const RM_V6_HEADER = 'reMarkable .lines file, version=6'.padEnd(43, ' ');
export const RM_LIMITS = Object.freeze({
  maxBytes: 16 * 1024 * 1024,
  maxBlocks: 200_000,
  maxLines: 50_000,
  maxPointsPerLine: 50_000,
  /** Per page. Each point becomes a JS object (about 200 bytes once converted to ink): 500k ≈ 100 MB, inside the
   *  owner's 300 MB RAM floor (Agent 6 S9-NR2, measured). */
  maxPoints: 500_000,
  maxFieldsPerBlock: 4_096,
  maxDepth: 4,
});
/** Default screen frame (community evidence, rmc 0.3.0): x from −702 to +702 (origin at the horizontal centre), y 0..1872, 226 dpi. */
export const RM_FRAME = Object.freeze({ widthPx: 1404, heightPx: 1872, dpi: 226, xOrigin: 'centre' as const });
/** Pen ids (rmscene `Pen`). Erasers are not ink. Highlighters are kept apart from writing. */
const TOOLS: Readonly<Record<number, string>> = Object.freeze({
  0: 'paintbrush', 12: 'paintbrush', 1: 'pencil', 14: 'pencil', 2: 'ballpoint', 15: 'ballpoint', 3: 'marker', 16: 'marker',
  4: 'fineliner', 17: 'fineliner', 5: 'highlighter', 18: 'highlighter', 6: 'eraser', 8: 'erase-area',
  7: 'mechanical-pencil', 13: 'mechanical-pencil', 21: 'calligraphy', 23: 'shader',
});
export type PenKind = 'writing' | 'highlighter' | 'eraser' | 'unknown';
function penKind(tool: number): PenKind {
  const t = TOOLS[tool];
  if (t === undefined) return 'unknown';
  if (t === 'eraser' || t === 'erase-area') return 'eraser';
  if (t === 'highlighter' || t === 'shader') return 'highlighter';
  return 'writing';
}

// ------------------------------------------------------------------------------------------------ bounded reader

const BAD = (what: string): never => fail('RM_FORMAT', `unreadable .rm page (${what})`);
const TT = Object.freeze({ ID: 0xf, LEN4: 0xc, B8: 0x8, B4: 0x4, B1: 0x1 });

interface Cursor { pos: number; readonly end: number }
interface Field { readonly index: number; readonly type: number; readonly at: number; readonly len: number; readonly id?: string; readonly num?: number }

function u8(b: Uint8Array, c: Cursor): number { if (c.pos + 1 > c.end) BAD('truncated'); return b[c.pos++]!; }
function u32(dv: DataView, c: Cursor): number { if (c.pos + 4 > c.end) BAD('truncated'); const v = dv.getUint32(c.pos, true); c.pos += 4; return v; }
function varuint(b: Uint8Array, c: Cursor): number {
  let v = 0, mul = 1;
  for (let i = 0; i < 8; i++) {
    const x = u8(b, c);
    v += (x & 0x7f) * mul;
    if ((x & 0x80) === 0) { if (!Number.isSafeInteger(v)) BAD('integer'); return v; }
    mul *= 128;
  }
  return BAD('integer');
}
function crdtId(b: Uint8Array, c: Cursor): string { const a = u8(b, c), n = varuint(b, c); if (n >= 2 ** 44) BAD('item id'); return `${a}:${n}`; }

/** All tagged fields between c.pos and c.end (one level). Unknown tag types are refused. */
function fields(b: Uint8Array, dv: DataView, c: Cursor): Field[] {
  const out: Field[] = [];
  while (c.pos < c.end) {
    if (out.length >= RM_LIMITS.maxFieldsPerBlock) BAD('fields');
    const tag = varuint(b, c), index = Math.floor(tag / 16), type = tag & 0xf, at = c.pos;
    if (type === TT.ID) { const id = crdtId(b, c); out.push({ index, type, at, len: c.pos - at, id }); continue; }
    const len = type === TT.B1 ? 1 : type === TT.B4 ? 4 : type === TT.B8 ? 8 : type === TT.LEN4 ? -1 : BAD('tag type');
    if (len === -1) {
      const n = u32(dv, c);
      if (c.pos + n > c.end) BAD('subblock');
      out.push({ index, type, at: c.pos, len: n });
      c.pos += n;
      continue;
    }
    if (c.pos + len > c.end) BAD('truncated');
    const num = len === 1 ? b[c.pos]! : len === 4 ? dv.getUint32(c.pos, true) : dv.getFloat64(c.pos, true);
    out.push({ index, type, at, len, num });
    c.pos += len;
  }
  return out;
}
const get = (fs: readonly Field[], index: number, type: number): Field | undefined => fs.find((f) => f.index === index && f.type === type);

// ------------------------------------------------------------------------------------------------ .rm v6 page

export interface NativePoint {
  /** Screen units (see RM_FRAME). */
  readonly x: number;
  readonly y: number;
  /** Pressure 0..1 (v2: byte / 255; v1: float). */
  readonly pressure: number;
  /** Raw encoded values (units differ by point version; v1 is rescaled to the v2 scale as rmscene does). */
  readonly speed: number;
  readonly direction: number;
  readonly width: number;
}
export interface NativeLine {
  readonly item: string;        // CRDT id "author:counter" (an identifier, not a time)
  readonly parent: string;      // group (layer) node id
  readonly left: string;
  readonly right: string;
  readonly tool: number;
  readonly toolName: string;
  readonly penKind: PenKind;
  readonly colour: number;
  readonly thicknessScale: number;
  readonly pointVersion: 1 | 2;
  readonly points: readonly NativePoint[];
  /** Position among the live line blocks in the file (NOT writing order). */
  readonly fileOrder: number;
}
export interface RmPageV6 {
  readonly format: 'rm-v6';
  /** Live lines in sequence order: layers in tree order, then each layer's CRDT sequence (see `order`). */
  readonly lines: readonly NativeLine[];
  readonly layers: readonly string[];
  /**
   * `ties`: how many times two or more items were ready together (concurrent inserts at one position). Their relative
   * order then rests on the id tie-break convention, not on the file: writing order is uncertain for those items.
   */
  readonly order: { readonly basis: 'crdt-sequence'; readonly complete: boolean; readonly ties: number };
  /** Items present as deletions (tombstones or deleted_length > 0): erased ink is NOT kept, only counted. */
  readonly deletedItems: number;
  /** What was seen but not interpreted, by kind (typed text, highlights, anchored groups, unknown blocks). */
  readonly unsupported: Readonly<Record<string, number>>;
  readonly blocks: number;
  /**
   * First-class completeness. `complete` is true only when EVERY block was read and interpreted and the stroke order is
   * fully determined. Anything unread (typed text, highlights, anchored groups, unknown blocks or line versions, lines
   * outside layers, an incomplete order) makes it false, with fixed reason codes. An incomplete page must never yield
   * an automatic command (see nativeActivation.ts).
   */
  readonly integrity: { readonly complete: boolean; readonly reasons: readonly string[] };
}

interface ItemHead { parent: string; item: string; left: string; right: string; deleted: number; value: Field | undefined }
function itemHead(fs: readonly Field[]): ItemHead {
  const id = (i: number) => get(fs, i, TT.ID)?.id ?? BAD('item ids');
  return { parent: id(1), item: id(2), left: id(3), right: id(4), deleted: get(fs, 5, TT.B4)?.num ?? BAD('item'), value: get(fs, 6, TT.LEN4) };
}

function readPoints(b: Uint8Array, dv: DataView, f: Field, version: 1 | 2, budget: { left: number }): NativePoint[] {
  const size = version === 1 ? 24 : 14;
  if (f.len % size !== 0) BAD('point data');
  const n = f.len / size;
  if (n > RM_LIMITS.maxPointsPerLine || n > budget.left) fail('TOO_LARGE', 'too many points');
  budget.left -= n;
  const out: NativePoint[] = [];
  for (let i = 0, p = f.at; i < n; i++, p += size) {
    const x = dv.getFloat32(p, true), y = dv.getFloat32(p + 4, true);
    let speed: number, direction: number, width: number, pressure: number;
    if (version === 1) {
      speed = dv.getFloat32(p + 8, true) * 4;
      direction = (255 * dv.getFloat32(p + 12, true)) / (Math.PI * 2);
      width = Math.round(dv.getFloat32(p + 16, true) * 4);
      pressure = dv.getFloat32(p + 20, true);
    } else {
      speed = dv.getUint16(p + 8, true);
      width = dv.getUint16(p + 10, true);
      direction = b[p + 12]!;
      pressure = b[p + 13]! / 255;
    }
    if (![x, y, speed, direction, width, pressure].every(Number.isFinite)) BAD('point value');
    out.push(Object.freeze({ x, y, pressure: Math.min(1, Math.max(0, pressure)), speed, direction, width }));
  }
  return out;
}

/** CRDT sequence order (Kahn's algorithm, ties broken by id through a heap), as rmscene 0.8.0 orders a sequence. */
function sequenceOrder(items: readonly { item: string; left: string; right: string }[]): { ids: string[]; complete: boolean; ties: number } {
  const known = new Set(items.map((i) => i.item));
  if (known.size !== items.length) BAD('duplicate item');
  const START = '<start>', END = '<end>';
  const indeg = new Map<string, number>([[START, 0], [END, 0]]);
  const next = new Map<string, string[]>();
  const edge = (a: string, z: string) => { let n = next.get(a); if (n === undefined) next.set(a, (n = [])); n.push(z); indeg.set(z, (indeg.get(z) ?? 0) + 1); };
  for (const it of items) {
    edge(known.has(it.left) ? it.left : START, it.item);
    edge(it.item, known.has(it.right) ? it.right : END);
  }
  const rank = (s: string): number => {
    if (s === START) return -1;
    if (s === END) return Number.MAX_SAFE_INTEGER;
    const [p1, p2] = s.split(':');
    return Number(p1) * 2 ** 44 + Number(p2); // part1 is one byte; part2 < 2^44 keeps this exact
  };
  const heap: [number, string][] = [];
  let knownInHeap = 0;   // O(1) tie detection (a full heap scan per step was quadratic: Agent 6 S9-NR2c)
  const push = (s: string) => {
    if (known.has(s)) knownInHeap++;
    heap.push([rank(s), s]);
    for (let i = heap.length - 1; i > 0;) { const j = (i - 1) >> 1; if (heap[j]![0] <= heap[i]![0]) break; [heap[i], heap[j]] = [heap[j]!, heap[i]!]; i = j; }
  };
  const pop = (): string => {
    const top = heap[0]!, last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m]!, heap[i]!]; i = m;
      }
    }
    return top[1];
  };
  for (const [k, d] of indeg) if (d === 0) push(k);
  const out: string[] = [], placed = new Set<string>();
  let ties = 0;
  while (heap.length > 0) {
    if (knownInHeap > 1) ties++;
    const n = pop();
    if (known.has(n)) knownInHeap--;
    if (known.has(n)) { out.push(n); placed.add(n); }
    for (const z of next.get(n) ?? []) { const d = indeg.get(z)! - 1; indeg.set(z, d); if (d === 0) push(z); }
  }
  const complete = out.length === known.size;
  if (!complete) for (const it of [...items].sort((a, z) => rank(a.item) - rank(z.item))) if (!placed.has(it.item)) out.push(it.item);
  return { ids: out, complete, ties };
}

/** Parses one v6 `.rm` page. Refuses anything structurally wrong; counts (never guesses) what it does not interpret. */
export function parseRmV6(bytes: Uint8Array, opts: { readonly maxPoints?: number; readonly maxLines?: number; readonly maxBlocks?: number } = {}): RmPageV6 {
  const cap = (own: number, given: number | undefined) => Math.max(0, Math.min(own, given ?? own));
  const maxLines = cap(RM_LIMITS.maxLines, opts.maxLines), maxBlocks = cap(RM_LIMITS.maxBlocks, opts.maxBlocks);
  if (!(bytes instanceof Uint8Array)) fail('INVALID_INPUT', 'bytes expected');
  if (bytes.length > RM_LIMITS.maxBytes) fail('TOO_LARGE', '.rm page too large');
  if (bytes.length < 43) BAD('header');
  for (let i = 0; i < 43; i++) if (bytes[i] !== RM_V6_HEADER.charCodeAt(i)) BAD('header');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const top: Cursor = { pos: 43, end: bytes.length };
  const unsupported: Record<string, number> = {};
  const note = (k: string) => { unsupported[k] = (unsupported[k] ?? 0) + 1; };
  const lines: NativeLine[] = [];
  /** Every sequence item (live or deleted) with its parent: deleted items stay in the CRDT chain and anchor their neighbours. */
  const seq: { item: string; left: string; right: string; parent: string; deleted: boolean; node: string | null }[] = [];
  const budget = { left: cap(RM_LIMITS.maxPoints, opts.maxPoints) };
  // Pre-scan of the block headers only (no objects built): a page over the block or line budget is refused before any
  // allocation, so a refused page costs no memory (Agent 6 S9-NR2b). Malformed framing is left to the full pass.
  for (let p = 43, n = 0, lineBlocks = 0; p + 8 <= bytes.length; ) {
    if (++n > maxBlocks) fail('TOO_LARGE', 'too many blocks');
    if (bytes[p + 7] === 0x05 && ++lineBlocks > maxLines) fail('TOO_LARGE', 'too many lines');
    p += 8 + dv.getUint32(p, true);
  }
  let blocks = 0, deletedItems = 0;
  while (top.pos < top.end) {
    if (++blocks > maxBlocks) fail('TOO_LARGE', 'too many blocks');
    const len = u32(dv, top);
    u8(bytes, top);
    const minV = u8(bytes, top), curV = u8(bytes, top), type = u8(bytes, top);
    if (minV > curV) BAD('block version');
    const c: Cursor = { pos: top.pos, end: top.pos + len };
    if (c.end > top.end) BAD('block length');
    top.pos = c.end;
    switch (type) {
      case 0x05: case 0x04: case 0x08: {
        const head = itemHead(fields(bytes, dv, c));
        const deleted = type === 0x08 || head.deleted > 0 || head.value === undefined;
        if (deleted) deletedItems++;
        const entry = { item: head.item, left: head.left, right: head.right, parent: head.parent, deleted, node: null as string | null };
        seq.push(entry);
        if (deleted || head.value === undefined) break;
        const v: Cursor = { pos: head.value.at, end: head.value.at + head.value.len };
        const itemType = u8(bytes, v);
        const vf = fields(bytes, dv, v);
        if (type === 0x04) {
          if (itemType !== 2) BAD('group item');
          entry.node = get(vf, 2, TT.ID)?.id ?? BAD('group node');
          break;
        }
        if (itemType !== 3) BAD('line item');
        if (curV !== 1 && curV !== 2) { note('line-version-unknown'); break; }
        if (lines.length >= maxLines) fail('TOO_LARGE', 'too many lines');
        const tool = get(vf, 1, TT.B4)?.num ?? BAD('line tool');
        const pts = get(vf, 5, TT.LEN4) ?? BAD('line points');
        lines.push({
          item: head.item, parent: head.parent, left: head.left, right: head.right,
          tool, toolName: TOOLS[tool] ?? 'unknown', penKind: penKind(tool), colour: get(vf, 2, TT.B4)?.num ?? 0,
          thicknessScale: get(vf, 3, TT.B8)?.num ?? 1, pointVersion: curV, points: Object.freeze(readPoints(bytes, dv, pts, curV, budget)),
          fileOrder: lines.length,
        });
        break;
      }
      case 0x02: { // tree node (a group's properties); anchors (fields 7..10) offset its contents
        const fs = fields(bytes, dv, c);
        if (fs.some((f) => f.index >= 7 && f.index <= 10)) note('anchored-group');
        // Only 1-3 (id, label, visibility) and the anchors are known; any other field is uninterpreted (fail closed, as A1 dc8c303).
        if (fs.some((f) => f.index < 1 || (f.index > 3 && (f.index < 7 || f.index > 10)))) note('tree-node-field');
        break;
      }
      case 0x03: note('highlight-glyph'); break;
      case 0x06: case 0x07: note('typed-text'); break;
      case 0x00: case 0x01: case 0x09: case 0x0a: case 0x0d: break; // migration, scene tree, authors, page info, scene info
      default: note(`block-0x${type.toString(16).padStart(2, '0')}`);
    }
  }
  // Layers: groups under the root (0:1), in sequence order; lines: per layer, in sequence order. Deleted items take part
  // in ordering (they anchor neighbours) and are then dropped.
  const groupItems = new Set(seq.filter((e) => e.node !== null).map((e) => e.item));
  const rootSeq = seq.filter((e) => e.parent === '0:1');
  const layerOrder = sequenceOrder(rootSeq);
  const byItem = new Map(rootSeq.map((e) => [e.item, e]));
  const layers = layerOrder.ids.map((id) => byItem.get(id)!).filter((e) => !e.deleted && e.node !== null).map((e) => e.node!);
  let complete = layerOrder.complete, ties = layerOrder.ties;
  const ordered: NativeLine[] = [];
  const lineById = new Map(lines.map((l) => [l.item, l]));
  const layerSet = new Set(layers);
  const parents = [...layers, ...new Set(lines.map((l) => l.parent).filter((p) => !layerSet.has(p)))];
  const byParent = new Map<string, typeof seq>();
  for (const e of seq) if (!groupItems.has(e.item)) { let g = byParent.get(e.parent); if (g === undefined) byParent.set(e.parent, (g = [])); g.push(e); }
  for (const parent of parents) {
    const order = sequenceOrder(byParent.get(parent) ?? []);
    complete &&= order.complete;
    ties += order.ties;
    for (const id of order.ids) { const l = lineById.get(id); if (l !== undefined && l.parent === parent) ordered.push(Object.freeze(l)); }
  }
  if (parents.length > layers.length) note('lines-outside-layers');
  const reasons = Object.keys(unsupported).sort();
  if (!complete) reasons.push('order-incomplete');
  return Object.freeze({
    format: 'rm-v6' as const, lines: Object.freeze(ordered), layers: Object.freeze(layers),
    order: Object.freeze({ basis: 'crdt-sequence' as const, complete, ties }), deletedItems, unsupported: Object.freeze(unsupported), blocks,
    integrity: Object.freeze({ complete: reasons.length === 0, reasons: Object.freeze(reasons) }),
  });
}

// ------------------------------------------------------------------------------------------------ into Agent 1's page space

/** Agent 1's page frame in PDF points. The E2 export page was 445 × 594 pt (k = 445 / 1404, Agent 8 CC-1). */
export interface PageFrame { readonly widthPt: number; readonly heightPt: number }
export const FRAME_226DPI: PageFrame = Object.freeze({ widthPt: (RM_FRAME.widthPx * 72) / RM_FRAME.dpi, heightPt: (RM_FRAME.heightPx * 72) / RM_FRAME.dpi });

export interface NativeStroke {
  /** Writing order on the page (0-based), from the CRDT sequence. */
  readonly order: number;
  readonly penKind: PenKind;
  readonly toolName: string;
  /** Centre-line in page points, top-left origin, y down: x0 y0 x1 y1 … in PEN order (first point = pen down). */
  readonly points: Float64Array;
  readonly pressure: Float64Array;
  /** Median pen width in points (approximate: encoded width / 4 screen units). */
  readonly widthPt: number;
  readonly bbox: readonly [number, number, number, number];
  /** True when any point lies outside the default screen frame (scrolled or extended page): the transform is unverified there. */
  readonly outsideFrame: boolean;
  readonly provenance: {
    readonly geometry: 'native-pen-points';
    readonly penOrder: 'crdt-sequence';
    readonly direction: 'original';
    readonly pressure: 'original';
    readonly timing: 'unavailable';
    readonly source: { readonly layer: string; readonly item: string };
  };
}
export interface NativeInkPage {
  readonly frame: PageFrame;
  readonly strokes: readonly NativeStroke[];
  /** Erasers are not ink; highlighters are reported but excluded unless asked for. */
  readonly excluded: { readonly eraser: number; readonly highlighter: number; readonly unknownTool: number; readonly empty: number };
  readonly orderComplete: boolean;
  /** Concurrent-insert ties in the stroke order (RmPageV6.order.ties): writing order is uncertain when > 0. */
  readonly orderTies: number;
  /** Anything that makes the page's ink incomplete or its geometry uncertain (e.g. 'anchored-group', 'typed-text'). */
  readonly cautions: readonly string[];
  /** True only when the page is complete (RmPageV6.integrity) AND its geometry is within the verified frame. */
  readonly complete: boolean;
}

export function nativeToPageInk(page: RmPageV6, frame: PageFrame = FRAME_226DPI, opts: { readonly includeHighlighter?: boolean } = {}): NativeInkPage {
  if (!(frame.widthPt > 0 && frame.heightPt > 0)) fail('INVALID_INPUT', 'page frame');
  const k = frame.widthPt / RM_FRAME.widthPx, half = RM_FRAME.widthPx / 2;
  const excluded = { eraser: 0, highlighter: 0, unknownTool: 0, empty: 0 };
  const strokes: NativeStroke[] = [];
  for (const l of page.lines) {
    if (l.penKind === 'eraser') { excluded.eraser++; continue; }
    if (l.penKind === 'unknown') { excluded.unknownTool++; continue; }
    if (l.penKind === 'highlighter' && opts.includeHighlighter !== true) { excluded.highlighter++; continue; }
    if (l.points.length === 0) { excluded.empty++; continue; }
    const pts = new Float64Array(l.points.length * 2), pr = new Float64Array(l.points.length);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, outside = false;
    l.points.forEach((p, i) => {
      const x = (p.x + half) * k, y = p.y * k;
      pts[2 * i] = x; pts[2 * i + 1] = y; pr[i] = p.pressure;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      if (p.x < -half || p.x > half || p.y < 0 || p.y > RM_FRAME.heightPx) outside = true;
    });
    const widths = l.points.map((p) => p.width).sort((a, b) => a - b);
    const widthPt = (widths[widths.length >> 1]! / 4) * k * l.thicknessScale;
    strokes.push(Object.freeze({
      order: strokes.length, penKind: l.penKind, toolName: l.toolName, points: pts, pressure: pr, widthPt,
      bbox: Object.freeze([x0 - widthPt / 2, y0 - widthPt / 2, x1 + widthPt / 2, y1 + widthPt / 2] as [number, number, number, number]),
      outsideFrame: outside,
      provenance: Object.freeze({ geometry: 'native-pen-points' as const, penOrder: 'crdt-sequence' as const, direction: 'original' as const,
        pressure: 'original' as const, timing: 'unavailable' as const, source: Object.freeze({ layer: l.parent, item: l.item }) }),
    }));
  }
  const cautions = [...page.integrity.reasons];
  if (strokes.some((s) => s.outsideFrame)) cautions.push('outside-default-frame');
  return Object.freeze({ frame, strokes: Object.freeze(strokes), excluded: Object.freeze(excluded), orderComplete: page.order.complete, orderTies: page.order.ties, cautions: Object.freeze(cautions), complete: cautions.length === 0 });
}

const DIP_PER_PT = 96 / 72;
/** Engine input in Agent 1's form (HandwritingEngine: DIPs, x0 y0 x1 y1 …), pen order and direction kept. Same rounding as Agent 1's jobStrokes. */
export function nativeEngineStrokes(strokes: readonly NativeStroke[]): number[][] {
  return strokes.map((s) => {
    const out = Array.from(s.points, (v) => Math.round(v * DIP_PER_PT * 100) / 100);
    if (out.length === 2) out.push(out[0]! + 0.5, out[1]! + 0.5); // a dot: minimal two-point stroke, as Agent 1 does
    return out;
  });
}

// ------------------------------------------------------------------------------------------------ E3e check: native vs PDF of the same page

/**
 * For Agent 1's E3e run on the SAME notebook exported as PDF and as .rmdoc: compares native stroke boxes with E3a unit
 * boxes and returns aggregate numbers only (no coordinates, no content). Confirms or refutes the frame transform.
 */
export function alignNativeToUnits(strokes: readonly NativeStroke[], units: readonly { readonly bbox: readonly [number, number, number, number] }[]): {
  readonly strokes: number; readonly units: number; readonly matchedShare: number; readonly medianIou: number; readonly medianDx: number; readonly medianDy: number; readonly scale: number | null;
} {
  const iou = (a: readonly number[], b: readonly number[]) => {
    const w = Math.max(0, Math.min(a[2]!, b[2]!) - Math.max(a[0]!, b[0]!)), h = Math.max(0, Math.min(a[3]!, b[3]!) - Math.max(a[1]!, b[1]!));
    const u = (a[2]! - a[0]!) * (a[3]! - a[1]!) + (b[2]! - b[0]!) * (b[3]! - b[1]!) - w * h;
    return u > 0 ? (w * h) / u : 0;
  };
  const med = (v: number[]) => (v.length === 0 ? 0 : v.sort((a, b) => a - b)[v.length >> 1]!);
  const ious: number[] = [], dx: number[] = [], dy: number[] = [], sc: number[] = [];
  for (const s of strokes) {
    let best = 0, bu: readonly number[] | null = null;
    for (const u of units) { const v = iou(s.bbox, u.bbox); if (v > best) { best = v; bu = u.bbox; } }
    ious.push(best);
    if (bu !== null && best >= 0.5) {
      dx.push((bu[0]! + bu[2]!) / 2 - (s.bbox[0] + s.bbox[2]) / 2);
      dy.push((bu[1]! + bu[3]!) / 2 - (s.bbox[1] + s.bbox[3]) / 2);
      const span = Math.max(s.bbox[2] - s.bbox[0], s.bbox[3] - s.bbox[1]);
      if (span > 5) sc.push(Math.max(bu[2]! - bu[0]!, bu[3]! - bu[1]!) / span);
    }
  }
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return Object.freeze({ strokes: strokes.length, units: units.length, matchedShare: r(strokes.length ? dx.length / strokes.length : 0), medianIou: r(med(ious)), medianDx: r(med(dx)), medianDy: r(med(dy)), scale: sc.length ? r(med(sc)) : null });
}

// ------------------------------------------------------------------------------------------------ .content and .rmdoc names

export interface NativePageRef {
  readonly id: string;
  readonly index: number;
  readonly template: string | null;
  /** 0-based page of the document's PDF this page shows, or null (a notebook page or an inserted page). */
  readonly sourcePdfPage: number | null;
}
export interface ContentPages {
  readonly schema: 'cPages' | 'legacy-pages';
  readonly pages: readonly NativePageRef[];
  readonly deletedPages: number;
  /** Ids of pages the list marks deleted (their .rm files may remain in an archive; they are never read). */
  readonly deletedPageIds: readonly string[];
  readonly orderBasis: 'idx-value' | 'array-order';
  /** Field names are community-reported and UNVERIFIED (see the compatibility document); anything unexpected is counted. */
  readonly unrecognized: number;
}
const PAGE_ID = /^[A-Za-z0-9-]{1,64}$/;
const MAX_CONTENT_PAGES = 2000;

/** Reads the page list of a `.content` JSON value (already parsed by the caller, with its own size limit). */
export function interpretContent(json: unknown): ContentPages {
  if (!isRecord(json)) fail('INVALID_INPUT', '.content must be an object');
  const lww = (v: unknown): unknown => (isRecord(v) && 'value' in v ? v.value : undefined);
  if (isRecord(json.cPages) && Array.isArray(json.cPages.pages)) {
    const raw = json.cPages.pages as unknown[];
    if (raw.length > MAX_CONTENT_PAGES) fail('TOO_LARGE', 'too many pages');
    let unrecognized = 0, deletedPages = 0;
    const deletedPageIds: string[] = [];
    const live: { id: string; idx: string | null; template: string | null; redir: number | null; pos: number }[] = [];
    raw.forEach((p, pos) => {
      if (!isRecord(p) || typeof p.id !== 'string' || !PAGE_ID.test(p.id)) { unrecognized++; return; }
      if (p.deleted !== undefined && lww(p.deleted) !== undefined && lww(p.deleted) !== 0 && lww(p.deleted) !== false) { deletedPages++; deletedPageIds.push(p.id); return; }
      const idx = lww(p.idx), tpl = lww(p.template), redir = lww(p.redir);
      live.push({ id: p.id, idx: typeof idx === 'string' && idx.length <= 64 ? idx : null, template: typeof tpl === 'string' && tpl.length <= 128 ? tpl : null,
        redir: Number.isSafeInteger(redir) && (redir as number) >= 0 ? (redir as number) : null, pos });
    });
    const byIdx = live.every((p) => p.idx !== null);
    if (byIdx) live.sort((a, z) => (a.idx! < z.idx! ? -1 : a.idx! > z.idx! ? 1 : a.pos - z.pos));
    if (new Set(live.map((p) => p.id)).size !== live.length) fail('INVALID_INPUT', 'duplicate page id');
    return Object.freeze({ schema: 'cPages' as const, orderBasis: byIdx ? 'idx-value' as const : 'array-order' as const, deletedPages, deletedPageIds: Object.freeze(deletedPageIds), unrecognized,
      pages: Object.freeze(live.map((p, index) => Object.freeze({ id: p.id, index, template: p.template, sourcePdfPage: p.redir }))) });
  }
  if (Array.isArray(json.pages)) {
    const raw = json.pages as unknown[];
    if (raw.length > MAX_CONTENT_PAGES) fail('TOO_LARGE', 'too many pages');
    const ids = raw.filter((p): p is string => typeof p === 'string' && PAGE_ID.test(p));
    if (new Set(ids).size !== ids.length) fail('INVALID_INPUT', 'duplicate page id');
    return Object.freeze({ schema: 'legacy-pages' as const, orderBasis: 'array-order' as const, deletedPages: 0, deletedPageIds: Object.freeze([]), unrecognized: raw.length - ids.length,
      pages: Object.freeze(ids.map((id, index) => Object.freeze({ id, index, template: null, sourcePdfPage: null }))) });
  }
  return fail('INVALID_INPUT', 'no page list in .content');
}

export interface RmdocLayout {
  readonly docId: string;
  /** page id → entry name of its .rm file (pages without ink have no .rm file). */
  readonly rmFiles: ReadonlyMap<string, string>;
  readonly hasContent: boolean;
  readonly hasMetadata: boolean;
  readonly backgroundPdf: boolean;
  /** Entries that are allowed but not interpreted (page metadata JSON, thumbnails, .pagedata, …): counted only. */
  readonly other: number;
}
const DOC_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_ENTRIES = 5000;

/**
 * Checks the entry NAMES of an .rmdoc archive (Agent 1 lists them from the ZIP directory before extracting anything) and
 * maps pages to their .rm files. Refuses traversal, absolute or backslash paths, case-only duplicates, a second document
 * and unknown shapes. Sizes and compression ratios are Agent 1's and Agent 6's checks (ZIP layer).
 */
export function interpretRmdocEntries(names: readonly string[]): RmdocLayout {
  if (!Array.isArray(names) || names.length === 0) fail('INVALID_INPUT', 'no entries');
  if (names.length > MAX_ENTRIES) fail('TOO_LARGE', 'too many entries');
  const seen = new Set<string>();
  let docId: string | null = null, other = 0, hasContent = false, hasMetadata = false, backgroundPdf = false;
  const rmFiles = new Map<string, string>();
  const doc = (id: string) => { if (!DOC_ID.test(id)) fail('INVALID_INPUT', 'entry name'); if (docId !== null && docId !== id) fail('INVALID_INPUT', 'more than one document'); docId = id; };
  for (const n of names) {
    if (typeof n !== 'string' || n.length === 0 || n.length > 200 || n.includes('\\') || n.startsWith('/') || n.split('/').some((s) => s === '..' || s === '.' || s === '')) fail('INVALID_INPUT', 'entry name');
    const low = n.toLowerCase();
    if (seen.has(low)) fail('INVALID_INPUT', 'duplicate entry');
    seen.add(low);
    const parts = n.split('/');
    if (parts.length === 1) {
      const m = /^([^.]+)\.(content|metadata|pagedata|pdf|epub|local)$/.exec(n);
      if (m === null) fail('INVALID_INPUT', 'entry name');
      doc(m[1]!);
      if (m[2] === 'content') hasContent = true; else if (m[2] === 'metadata') hasMetadata = true; else if (m[2] === 'pdf') backgroundPdf = true; else other++;
      continue;
    }
    if (parts.length !== 2) fail('INVALID_INPUT', 'entry name');
    const base = parts[0]!.replace(/\.(thumbnails|highlights|textconversion)$/, '');
    doc(base);
    const rm = /^([A-Za-z0-9-]{1,64})\.rm$/.exec(parts[1]!);
    if (rm !== null && base === parts[0]) { rmFiles.set(rm[1]!, n); continue; }
    if (/^[A-Za-z0-9-]{1,64}(-metadata\.json|\.json|\.png|\.jpg)$/.test(parts[1]!)) { other++; continue; }
    fail('INVALID_INPUT', 'entry name');
  }
  return Object.freeze({ docId: docId!, rmFiles, hasContent, hasMetadata, backgroundPdf, other });
}

// ------------------------------------------------------------------------------------------------ bridge to Agent 1 (no Agent 1 change)

/** A pen stroke no longer than its own width is a dot: centre and radius (points), else null. */
export function dotOf(s: NativeStroke): { readonly x: number; readonly y: number; readonly r: number } | null {
  const ext = Math.max(s.bbox[2] - s.bbox[0], s.bbox[3] - s.bbox[1]) - s.widthPt;
  if (ext > s.widthPt) return null;
  return { x: (s.bbox[0] + s.bbox[2]) / 2, y: (s.bbox[1] + s.bbox[3]) / 2, r: (Math.max(0, ext) + s.widthPt) / 2 };
}
/** A closed 16-sided ring approximating a disc (flat x0 y0 x1 y1 …). */
export function dotRing(x: number, y: number, r: number): Float64Array {
  const out = new Float64Array(32);
  for (let i = 0; i < 16; i++) { out[2 * i] = x + r * Math.cos((i * Math.PI) / 8); out[2 * i + 1] = y + r * Math.sin((i * Math.PI) / 8); }
  return out;
}

/**
 * Native strokes as Agent 1's PageVectors (vectorContent.ts, structural copy, no import): one STROKED shape per pen
 * stroke, in writing order. Agent 1's unchanged analyzeInk takes stroked paths as exact centre-lines (method 'path'),
 * so segmentation and planning run on true pen geometry. analyzeInk re-orients each path by its heuristic; use
 * restoreNativeDirection afterwards, or (Agent 1's minimal change) skip `orient` for native shapes.
 */
export function nativeToPageVectors(ink: NativeInkPage, pageIndex: number): {
  pageIndex: number; width: number; height: number; status: 'ok' | 'partial'; unsupported: readonly string[];
  shapes: readonly { index: number; paint: 'stroke' | 'fill'; fillRule: 'nonzero'; subpaths: readonly Float64Array[]; closed: readonly boolean[]; fillColor: { r: number; g: number; b: number } | null; strokeColor: { r: number; g: number; b: number } | null;
    fillAlpha: number; strokeAlpha: number; lineWidth: number; bbox: { x0: number; y0: number; x1: number; y1: number }; segments: number; flattenedCurves: number; clipped: boolean }[];
  stats: Readonly<Record<'operators' | 'shapes' | 'segments' | 'flattenedCurves' | 'textObjects' | 'xobjects' | 'shadings' | 'clips' | 'unknownOperators', number>>;
} {
  if (!Number.isSafeInteger(pageIndex) || pageIndex < 0) fail('INVALID_INPUT', 'page index');
  let segments = 0;
  const shapes = ink.strokes.map((s, index) => {
    const dot = dotOf(s);
    // A dot (i-dot, decimal point) goes in as a filled disc, as the PDF export draws it, so Agent 1 classifies it as a
    // 'dot' unit; as a tiny stroked path it would become a separate symbol (seen: 'ice' read as a superscript cue).
    const pts = dot === null ? s.points : dotRing(dot.x, dot.y, dot.r);
    segments += pts.length / 2 - 1;
    return Object.freeze({ index, paint: dot === null ? 'stroke' as const : 'fill' as const, fillRule: 'nonzero' as const, subpaths: Object.freeze([pts]), closed: Object.freeze([dot !== null]),
      fillColor: dot === null ? null : Object.freeze({ r: 0, g: 0, b: 0 }), strokeColor: dot === null ? Object.freeze({ r: 0, g: 0, b: 0 }) : null, fillAlpha: 1, strokeAlpha: 1,
      lineWidth: dot === null ? s.widthPt : 0,
      bbox: Object.freeze({ x0: s.bbox[0], y0: s.bbox[1], x1: s.bbox[2], y1: s.bbox[3] }), segments: pts.length / 2 - 1, flattenedCurves: 0, clipped: false });
  });
  // 'partial' (Agent 1's own status value) whenever anything on the page was not read or its geometry is unverified.
  return Object.freeze({ pageIndex, width: ink.frame.widthPt, height: ink.frame.heightPt, status: ink.complete ? 'ok' as const : 'partial' as const, unsupported: Object.freeze([...ink.cautions]), shapes: Object.freeze(shapes),
    stats: Object.freeze({ operators: 0, shapes: shapes.length, segments, flattenedCurves: 0, textObjects: 0, xobjects: 0, shadings: 0, clips: 0, unknownOperators: 0 }) });
}

/**
 * Puts the pen direction back on units that Agent 1 built from native strokes (InkUnit.shapeIndex or
 * PageExtraction.units[].source.shape = native stroke order). A unit is restored only when its centre-line equals the
 * native path forwards or backwards (tolerance in points); anything else is reported, never guessed.
 */
export function restoreNativeDirection(
  units: readonly { readonly centreline: ArrayLike<number> | null; readonly shapeIndex?: number; readonly source?: { readonly shape: number } }[],
  ink: NativeInkPage,
  tolerancePt = 0.05,
): { readonly centrelines: readonly (Float64Array | null)[]; readonly kept: number; readonly reversed: number; readonly unmatched: number } {
  let kept = 0, reversed = 0, unmatched = 0;
  const centrelines = units.map((u) => {
    const shape = u.shapeIndex ?? u.source?.shape;
    const c = u.centreline;
    const s = shape === undefined ? undefined : ink.strokes[shape];
    if (c === null || s === undefined) { if (c !== null) unmatched++; return c === null ? null : Float64Array.from(c); }
    const n = s.points.length;
    const same = (rev: boolean) => {
      if (c.length !== n) return false;
      for (let i = 0; i < n; i += 2) {
        const j = rev ? n - 2 - i : i;
        if (Math.abs(c[i]! - s.points[j]!) > tolerancePt || Math.abs(c[i + 1]! - s.points[j + 1]!) > tolerancePt) return false;
      }
      return true;
    };
    const dot = dotOf(s);
    if (dot !== null && c.length >= 2 && Math.hypot(c[0]! - dot.x, c[1]! - dot.y) <= dot.r + tolerancePt) { kept++; return Float64Array.from(s.points); }
    if (same(false)) { kept++; return Float64Array.from(s.points); }
    if (same(true)) { reversed++; return Float64Array.from(s.points); }
    unmatched++;
    return Float64Array.from(c);
  });
  return Object.freeze({ centrelines: Object.freeze(centrelines), kept, reversed, unmatched });
}

// ------------------------------------------------------------------------------------------------ the EXISTING shared contract

/**
 * Native lines as the existing shared `Stroke[]` of `NotebookPage.strokes` (src/contracts/device.ts, unchanged: points in
 * page coordinates of the 1404 × 1872 page, here top-left origin, y down; pressure 0..1). Same selection and order as
 * nativeToPageInk. Agent 2's activation engine (stroke ledger identities) and Agent 1's change detection already read
 * this field, so NO contract change is needed to carry native ink. Structural type; nothing imported.
 */
export function nativeToContractStrokes(page: RmPageV6, opts: { readonly includeHighlighter?: boolean } = {}): { readonly points: readonly { readonly x: number; readonly y: number; readonly pressure: number }[] }[] {
  const half = RM_FRAME.widthPx / 2;
  return page.lines
    .filter((l) => l.points.length > 0 && (l.penKind === 'writing' || (l.penKind === 'highlighter' && opts.includeHighlighter === true)))
    .map((l) => Object.freeze({ points: Object.freeze(l.points.map((p) => Object.freeze({ x: p.x + half, y: p.y, pressure: p.pressure }))) }));
}
