// EXPERIMENTAL — Agent 11 isolated research prototype for annotated page copies (F11.2 PART F).
// NOT production code, NOT a renderer. Synthetic pages only. Computes WHERE generated content could
// go on a COPY of a page without covering handwriting, and what must overflow to continuation pages.
// The original notebook is never modified (`originalModified: false`). Combining the overlay with an
// exported page image/PDF is out of scope: Agent 2's writer has no image/XObject embedding today.
//
// Algorithm: occupancy grid (6 pt cells) of padded handwriting boxes + the question; 2-D prefix sums
// give O(1) "is this rectangle free?" checks; items are placed in reading order, preferring space
// below the question, then the free right column, then any free area; text splits across spots by
// whole lines; equations, graphs and diagrams are atomic; the rest goes to continuation pages.

import { fail, fnv1a, isOpaqueId, SVG_NAMESPACE } from './common.ts';

export const ANNOTATION_LIMITS = Object.freeze({
  cell: 6, inkPadding: 6, margin: 24, maxInkBoxes: 2_000, maxItems: 40, maxTextChars: 6_000,
  maxContinuationPages: 8, minWidth: 120, textSize: 9, lineHeight: 12, minTextLines: 3,
});
export const GENERATED_STYLE = Object.freeze({ ink: 0.35, frameInk: 0.35, dash: true, tag: 'Generated' });

export interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export interface SyntheticPage {
  readonly notebook: string; readonly pageKey: string; readonly pageIndex: number;
  readonly width: number; readonly height: number;     // points
  readonly ink: readonly Box[];                        // handwriting bounding boxes (synthetic recognition output)
  readonly question: Box;                              // region the ANSWER request refers to
}
export type ResponseItem =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'equation'; readonly text: string }
  | { readonly kind: 'graph'; readonly title: string }
  | { readonly kind: 'diagram'; readonly title: string };

export interface Placement {
  readonly item: number; readonly part: number;
  readonly page: number;                // 0 = the annotated copy of the original page; 1.. = continuation pages
  readonly box: Box;
  readonly lines: readonly string[];    // text content (text/equation) or title (graph/diagram)
}
export type APrim =
  | { readonly t: 'rect'; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly ink: number; readonly dash: boolean }
  | { readonly t: 'line'; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number; readonly ink: number; readonly dash: boolean }
  | { readonly t: 'text'; readonly x: number; readonly y: number; readonly size: number; readonly ink: number; readonly text: string };

export interface AnnotatedCopy {
  readonly form: 'annotated-v1';
  readonly requestId: string;
  readonly source: { readonly notebook: string; readonly pageKey: string; readonly pageIndex: number };
  readonly pageSize: { readonly width: number; readonly height: number };
  readonly placements: readonly Placement[];
  readonly continuationPages: number;
  readonly markerPlaced: boolean;       // a "continued on" marker could be placed near the question
  readonly overlay: readonly (readonly APrim[])[];   // generated drawing per output page (handwriting not included)
  readonly originalModified: false;
}

const r1 = (n: number): number => Math.round(n * 10) / 10;
const charW = (size: number): number => size * 0.52;

/** Greedy word wrap with hard breaks for over-long words. */
export function wrap(text: string, width: number, size = ANNOTATION_LIMITS.textSize): string[] {
  const max = Math.max(1, Math.floor(width / charW(size)));
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let cur = '';
    for (let word of para.split(/\s+/).filter((w) => w !== '')) {
      while (word.length > max) { if (cur !== '') { out.push(cur); cur = ''; } out.push(word.slice(0, max)); word = word.slice(max); }
      if (cur === '') cur = word; else if (cur.length + 1 + word.length <= max) cur += ' ' + word; else { out.push(cur); cur = word; }
    }
    out.push(cur);
  }
  return out;
}

class Grid {
  readonly cols: number; readonly rows: number;
  private readonly occ: Uint8Array; private sum: Int32Array;
  constructor(width: number, height: number) {
    this.cols = Math.ceil(width / ANNOTATION_LIMITS.cell); this.rows = Math.ceil(height / ANNOTATION_LIMITS.cell);
    this.occ = new Uint8Array(this.cols * this.rows); this.sum = new Int32Array((this.cols + 1) * (this.rows + 1));
  }
  mark(b: Box, pad = 0): void {
    const c = ANNOTATION_LIMITS.cell;
    const x0 = Math.max(0, Math.floor((b.x - pad) / c)), y0 = Math.max(0, Math.floor((b.y - pad) / c));
    const x1 = Math.min(this.cols, Math.ceil((b.x + b.w + pad) / c)), y1 = Math.min(this.rows, Math.ceil((b.y + b.h + pad) / c));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.occ[y * this.cols + x] = 1;
    this.rebuild();
  }
  private rebuild(): void {
    const W = this.cols + 1;
    this.sum = new Int32Array(W * (this.rows + 1));
    for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++) this.sum[(y + 1) * W + x + 1] = this.occ[y * this.cols + x]! + this.sum[y * W + x + 1]! + this.sum[(y + 1) * W + x]! - this.sum[y * W + x]!;
  }
  /** Free in cell units [cx, cx+cw) × [cy, cy+ch). */
  free(cx: number, cy: number, cw: number, ch: number): boolean {
    if (cx < 0 || cy < 0 || cx + cw > this.cols || cy + ch > this.rows) return false;
    const W = this.cols + 1;
    return this.sum[(cy + ch) * W + cx + cw]! - this.sum[cy * W + cx + cw]! - this.sum[(cy + ch) * W + cx]! + this.sum[cy * W + cx]! === 0;
  }
}

interface Spot { cx: number; cy: number; cw: number; ch: number }

export function layoutAnnotatedCopy(page: SyntheticPage, items: readonly ResponseItem[], requestKey: string): AnnotatedCopy {
  const L = ANNOTATION_LIMITS;
  if (!isOpaqueId(page.notebook) || !isOpaqueId(page.pageKey) || !isOpaqueId(requestKey)) fail('INVALID_INPUT', 'identifiers must be opaque ids');
  if (!(page.width >= 200 && page.width <= 1200 && page.height >= 200 && page.height <= 1600)) fail('INVALID_INPUT', 'unsupported page size');
  if (page.ink.length > L.maxInkBoxes) fail('LIMIT_EXCEEDED', 'too many ink boxes');
  if (items.length === 0 || items.length > L.maxItems) fail('INVALID_INPUT', 'between 1 and 40 response items');
  const okBox = (b: Box): boolean => [b.x, b.y, b.w, b.h].every(Number.isFinite) && b.w >= 0 && b.h >= 0 && b.x >= 0 && b.y >= 0 && b.x + b.w <= page.width && b.y + b.h <= page.height;
  if (!okBox(page.question) || !page.ink.every(okBox)) fail('INVALID_INPUT', 'boxes must lie inside the page');
  let chars = 0;
  for (const it of items) {
    const s = it.kind === 'text' || it.kind === 'equation' ? it.text : it.title;
    if (typeof s !== 'string') fail('INVALID_INPUT', 'item text must be a string');
    chars += s.length;
  }
  if (chars > L.maxTextChars) fail('LIMIT_EXCEEDED', 'response text too long for an annotated copy');

  const c = L.cell;
  const contentW = Math.floor((page.width - 2 * L.margin) / c) * c - c;   // snapped to whole free cells
  const grids: Grid[] = [];
  const newGrid = (): Grid => {
    const g = new Grid(page.width, page.height);
    g.mark({ x: 0, y: 0, w: page.width, h: L.margin + 12 });                       // header band
    g.mark({ x: 0, y: page.height - L.margin - 12, w: page.width, h: L.margin + 12 }); // footer band
    g.mark({ x: 0, y: 0, w: L.margin, h: page.height }); g.mark({ x: page.width - L.margin, y: 0, w: L.margin, h: page.height });
    grids.push(g); return g;
  };
  const g0 = newGrid();
  for (const b of page.ink) g0.mark(b, L.inkPadding);
  g0.mark(page.question, L.inkPadding);

  const q = page.question;
  const prefer = (s: Spot, pageNo: number): number => {
    if (pageNo > 0) return s.cy * 1000 + s.cx;              // continuation: reading order
    const x = s.cx * c, y = s.cy * c;
    const below = y >= q.y + q.h ? 0 : 5000;                 // prefer space after the question
    return below + Math.abs(y - (q.y + q.h)) + 0.5 * Math.abs(x - q.x);
  };
  /** Best free spot of at least (w × h) points on a page grid. */
  const find = (g: Grid, w: number, h: number, pageNo: number, after: { page: number; y: number }): Spot | null => {
    const cw = Math.ceil(w / c), ch = Math.ceil(h / c);
    let best: Spot | null = null, bestScore = Infinity;
    for (let cy = 0; cy + ch <= g.rows; cy++) {
      if (pageNo === after.page && cy * c < after.y) continue;   // keep reading order on a page
      for (let cx = 0; cx + cw <= g.cols; cx++) {
        if (!g.free(cx, cy, cw, ch)) continue;
        const s = { cx, cy, cw, ch }, sc = prefer(s, pageNo);
        if (sc < bestScore) { best = s; bestScore = sc; }
      }
    }
    return best;
  };
  const extendDown = (g: Grid, s: Spot): number => { let ch = s.ch; while (g.free(s.cx, s.cy + ch, s.cw, 1)) ch++; return ch; };

  const placements: Placement[] = [];
  let cursor = { page: 0, y: 0 };
  const widths = [contentW, Math.min(contentW, 240), L.minWidth];
  const placeAtom = (i: number, lines: string[], w: number, h: number): void => {
    for (let p = cursor.page; ; p++) {
      if (p >= grids.length) { if (grids.length - 1 >= L.maxContinuationPages) fail('TOO_LONG', 'response needs more continuation pages than allowed'); newGrid(); }
      const s = find(grids[p]!, w, h, p, cursor);
      if (s !== null) {
        const box = { x: s.cx * c, y: s.cy * c, w: s.cw * c, h: s.ch * c };
        grids[p]!.mark(box, 4); placements.push({ item: i, part: 0, page: p, box, lines });
        cursor = { page: p, y: box.y + box.h + c }; return;
      }
    }
  };

  items.forEach((it, i) => {
    if (it.kind === 'graph' || it.kind === 'diagram') { placeAtom(i, [it.title], 200, 140); return; }
    if (it.kind === 'equation') {
      const w = Math.min(contentW, Math.max(L.minWidth, it.text.length * charW(11) + 16));
      if (it.text.length * charW(11) + 16 > contentW) fail('INVALID_INPUT', 'equation wider than the page; Agent 2 must break it');
      placeAtom(i, [it.text], w, 30); return;
    }
    // Text: split by whole lines across free spots; widest workable width first.
    let remaining: string[] | null = null, part = 0;
    while (remaining === null || remaining.length > 0) {
      let placed = false;
      for (let p = cursor.page; p < grids.length && !placed; p++) {
        for (const w of widths) {
          const lines = remaining ?? wrap(it.text, w - 12);
          const need = Math.min(lines.length, L.minTextLines) * L.lineHeight + 16;
          const s = find(grids[p]!, w, need, p, cursor);
          if (s === null) continue;
          const ch = extendDown(grids[p]!, s);
          const fit = Math.max(1, Math.floor((ch * c - 16) / L.lineHeight));
          const reflowed = remaining === null ? lines : wrap(remaining.join(' '), w - 12);   // re-wrap the rest at this width
          const take = reflowed.slice(0, fit);
          const box = { x: s.cx * c, y: s.cy * c, w: s.cw * c, h: Math.ceil((take.length * L.lineHeight + 16) / c) * c };
          grids[p]!.mark(box, 4); placements.push({ item: i, part: part++, page: p, box, lines: take });
          cursor = { page: p, y: box.y + box.h + c };
          remaining = reflowed.slice(take.length); placed = true; break;
        }
      }
      if (!placed) { if (grids.length - 1 >= L.maxContinuationPages) fail('TOO_LONG', 'response needs more continuation pages than allowed'); newGrid(); cursor = { page: grids.length - 1, y: 0 }; }
    }
  });

  // "Continued" marker near the question when anything went to a continuation page.
  const continuationPages = grids.length - 1;
  let markerPlaced = true;
  const overlay: APrim[][] = grids.map(() => []);
  if (continuationPages > 0) {
    const s = find(g0, 116, 18, 0, { page: -1, y: 0 });
    markerPlaced = s !== null;
    if (s !== null) {
      const b = { x: s.cx * c, y: s.cy * c };
      overlay[0]!.push({ t: 'rect', x: b.x, y: b.y, w: 116, h: 18, ink: GENERATED_STYLE.frameInk, dash: true });
      overlay[0]!.push({ t: 'text', x: b.x + 4, y: b.y + 12, size: 8, ink: GENERATED_STYLE.ink, text: `Generated: see p. ${page.pageIndex + 1}a` });
    }
  }
  const requestId = `ann-${fnv1a(`${requestKey}|form:annotated-v1`)}`;
  for (const pl of placements) {
    const o = overlay[pl.page]!, b = pl.box;
    o.push({ t: 'rect', x: b.x, y: b.y, w: b.w, h: b.h, ink: GENERATED_STYLE.frameInk, dash: true });
    o.push({ t: 'text', x: b.x + 4, y: b.y + 10, size: 8, ink: GENERATED_STYLE.ink, text: pl.part === 0 ? GENERATED_STYLE.tag : `${GENERATED_STYLE.tag} (cont.)` });
    const items0 = items[pl.item]!;
    if (items0.kind === 'graph' || items0.kind === 'diagram') {
      const ax = b.x + 24, ay = b.y + b.h - 18;
      o.push({ t: 'line', x1: ax, y1: b.y + 18, x2: ax, y2: ay, ink: GENERATED_STYLE.ink, dash: false });
      o.push({ t: 'line', x1: ax, y1: ay, x2: b.x + b.w - 10, y2: ay, ink: GENERATED_STYLE.ink, dash: false });
      o.push({ t: 'text', x: b.x + 30, y: b.y + 24, size: 8, ink: GENERATED_STYLE.ink, text: `${items0.kind}: ${pl.lines[0]!.slice(0, 40)}` });
    } else {
      const size = items0.kind === 'equation' ? 11 : L.textSize;
      pl.lines.forEach((ln, k) => o.push({ t: 'text', x: b.x + 6, y: b.y + 22 + k * L.lineHeight, size, ink: GENERATED_STYLE.ink, text: ln }));
    }
    if (pl.page === 0 && pl.item === 0 && pl.part === 0) {
      // Leader line from the question to the first generated box.
      o.push({ t: 'line', x1: r1(q.x + q.w), y1: r1(q.y + q.h / 2), x2: b.x, y2: b.y + 8, ink: GENERATED_STYLE.frameInk, dash: true });
    }
  }
  overlay.forEach((o, p) => {
    if (p > 0) o.push({ t: 'text', x: L.margin, y: L.margin + 4, size: 10, ink: 0, text: `Continuation ${p} of page ${page.pageIndex + 1} (generated content only)` });
    o.push({ t: 'text', x: L.margin, y: page.height - L.margin + 4, size: 8, ink: 0.6, text: `Annotated copy, original unchanged. Source p.${page.pageIndex + 1}; request ${requestId}` });
  });
  return Object.freeze({
    form: 'annotated-v1' as const, requestId, source: { notebook: page.notebook, pageKey: page.pageKey, pageIndex: page.pageIndex },
    pageSize: { width: page.width, height: page.height }, placements: Object.freeze(placements), continuationPages, markerPlaced,
    overlay: Object.freeze(overlay.map((o) => Object.freeze(o))), originalModified: false as const,
  });
}

/** SVG for synthetic review: handwriting drawn as black scribbles, generated content as gray dashed frames. */
export function annotatedToSvg(page: SyntheticPage, copy: AnnotatedCopy, outPage: number): string {
  const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const gray = (k: number): string => { const v = Math.round(k * 255); return `rgb(${v},${v},${v})`; };
  const out = [`<svg xmlns="${SVG_NAMESPACE}" viewBox="0 0 ${page.width} ${page.height}" width="${page.width}" height="${page.height}" font-family="Helvetica, Arial, sans-serif">`,
    `<rect x="0" y="0" width="${page.width}" height="${page.height}" fill="#fff" stroke="#999"/>`];
  if (outPage === 0) {
    for (const b of [...page.ink, page.question]) {
      const pts: string[] = [];
      for (let y = b.y + 3; y < b.y + b.h; y += 9) for (let x = b.x; x <= b.x + b.w; x += 8) pts.push(`${r1(x)},${r1(y + ((x / 8) % 2 === 0 ? -2 : 2))}`);
      if (pts.length > 1) out.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="#000" stroke-width="1.1"/>`);
    }
  }
  for (const p of copy.overlay[outPage] ?? []) {
    if (p.t === 'rect') out.push(`<rect x="${r1(p.x)}" y="${r1(p.y)}" width="${r1(p.w)}" height="${r1(p.h)}" fill="none" stroke="${gray(p.ink)}" stroke-width="0.8"${p.dash ? ' stroke-dasharray="3 2"' : ''}/>`);
    else if (p.t === 'line') out.push(`<line x1="${r1(p.x1)}" y1="${r1(p.y1)}" x2="${r1(p.x2)}" y2="${r1(p.y2)}" stroke="${gray(p.ink)}" stroke-width="0.8"${p.dash ? ' stroke-dasharray="3 2"' : ''}/>`);
    else out.push(`<text x="${r1(p.x)}" y="${r1(p.y)}" font-size="${p.size}" fill="${gray(p.ink)}">${esc(p.text)}</text>`);
  }
  out.push('</svg>');
  return out.join('\n') + '\n';
}
