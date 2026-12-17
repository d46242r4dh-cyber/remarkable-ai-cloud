// Overlay page primitives (Agent 2, P1e section G; handoff from Agent 11 ANNOTATED-PAGE-COPIES §4).
// Agent 11's prototype lays out generated content around handwriting boxes; this draws such a
// layout with Agent 2's renderer: rectangles, lines and single-line text in points with a TOP-LEFT
// origin, in two visual styles. It is EXPERIMENTAL and does not import a page background (that
// needs an owner decision: a PDF page import or an image is a new capability). Nothing here is
// uploaded or wired into delivery. Out-of-page geometry is refused, never clipped.

import { encodeText, runWidth } from './fonts.ts';
import { pdfString, writePdf, MAX_PAGES } from './render.ts';

/** The "generated content" style token proposed by Agent 11 (gray 0.35, dashed frame). */
export const GENERATED_STYLE = Object.freeze({ gray: 0.35, dash: [3, 2] as const, lineWidth: 0.6 });
/** Handwriting placeholders (schematic boxes in the interim alternative): light solid outline. */
export const HANDWRITING_STYLE = Object.freeze({ gray: 0.75, dash: [] as const, lineWidth: 0.5 });

export type OverlayStyle = 'generated' | 'handwriting';
export type OverlayItem =
  | { readonly kind: 'rect'; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly style: OverlayStyle }
  | { readonly kind: 'line'; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number; readonly style: OverlayStyle }
  | { readonly kind: 'text'; readonly x: number; readonly y: number; readonly text: string; readonly size: number; readonly style: OverlayStyle };

export interface OverlayPage {
  readonly width: number;
  readonly height: number;
  readonly items: readonly OverlayItem[];
  /** Provenance footer, e.g. "Annotated copy, original unchanged." (single line). */
  readonly footer: string;
}

export const OVERLAY_LIMITS = Object.freeze({ minWidth: 200, maxWidth: 1200, minHeight: 200, maxHeight: 1600, maxItems: 2_000, maxText: 300, minSize: 4, maxSize: 36 });

/** Width in points of one line of text in the regular font (replaces a 0.52 × size estimate). */
export function measureText(text: string, size: number): number {
  return encodeText(String(text), 'regular').reduce((w, r) => w + runWidth(r, size), 0);
}

const n2 = (v: number) => (Math.round(v * 100) / 100).toString();
const finite = (...v: number[]) => v.every((x) => Number.isFinite(x));

/** Problems that would make a page unsafe to draw (empty when valid). */
export function overlayProblems(page: OverlayPage): string[] {
  const L = OVERLAY_LIMITS, out: string[] = [];
  if (!finite(page.width, page.height) || page.width < L.minWidth || page.width > L.maxWidth || page.height < L.minHeight || page.height > L.maxHeight) out.push('page size out of range');
  if (page.items.length > L.maxItems) out.push('too many items');
  const inside = (x: number, y: number) => finite(x, y) && x >= 0 && y >= 0 && x <= page.width && y <= page.height;
  page.items.forEach((it, i) => {
    if (it.kind === 'rect' && (!(it.w > 0 && it.h > 0) || !inside(it.x, it.y) || !inside(it.x + it.w, it.y + it.h))) out.push(`item ${i + 1}: rectangle outside the page`);
    if (it.kind === 'line' && (!inside(it.x1, it.y1) || !inside(it.x2, it.y2))) out.push(`item ${i + 1}: line outside the page`);
    if (it.kind === 'text') {
      if (!(it.size >= L.minSize && it.size <= L.maxSize) || it.text.length > L.maxText || /[\r\n]/.test(it.text)) out.push(`item ${i + 1}: text size, length or line break not allowed`);
      else if (!inside(it.x, it.y) || !inside(it.x + measureText(it.text, it.size), it.y + it.size)) out.push(`item ${i + 1}: text runs outside the page`);
    }
  });
  if (/[\r\n]/.test(page.footer) || page.footer.length > 200) out.push('footer must be one line of at most 200 characters');
  else if (24 + measureText(page.footer, 7) > page.width - 24) out.push('footer is wider than the page');
  return out;
}

function pageOps(page: OverlayPage): string {
  const ops: string[] = [];
  const style = (s: OverlayStyle) => (s === 'generated' ? GENERATED_STYLE : HANDWRITING_STYLE);
  const Y = (y: number) => page.height - y; // top-left origin → PDF bottom-left
  for (const it of page.items) {
    const st = style(it.style);
    if (it.kind === 'rect') ops.push(`q ${n2(st.lineWidth)} w ${st.gray} G [${st.dash.join(' ')}] 0 d ${n2(it.x)} ${n2(Y(it.y + it.h))} ${n2(it.w)} ${n2(it.h)} re S Q`);
    else if (it.kind === 'line') ops.push(`q ${n2(st.lineWidth)} w ${st.gray} G [${st.dash.join(' ')}] 0 d ${n2(it.x1)} ${n2(Y(it.y1))} m ${n2(it.x2)} ${n2(Y(it.y2))} l S Q`);
    else {
      const runs = encodeText(it.text, 'regular');
      let line = `BT ${st.gray} g ${n2(it.x)} ${n2(Y(it.y + it.size * 0.8))} Td`;
      for (const r of runs) line += ` /${r.font === 'symbol' ? 'F5' : 'F1'} ${n2(it.size)} Tf ${pdfString(r.bytes)} Tj`;
      ops.push(line + ' ET');
    }
  }
  const footer = encodeText(page.footer, 'italic');
  let f = `BT 0.35 g 24 14 Td`;
  for (const r of footer) f += ` /${r.font === 'symbol' ? 'F5' : 'F3'} 7 Tf ${pdfString(r.bytes)} Tj`;
  ops.push(f + ' ET');
  return ops.join('\n');
}

/**
 * Draws overlay pages (each with its own size). Throws RangeError listing the problems if any page
 * is invalid: geometry outside the page is refused, never clipped. Deterministic.
 */
export function renderOverlayPdf(pages: readonly OverlayPage[], title: string): Uint8Array {
  if (pages.length === 0 || pages.length > MAX_PAGES) throw new RangeError('overlay: 1 to MAX_PAGES pages');
  const problems = pages.flatMap((p, i) => overlayProblems(p).map((x) => `page ${i + 1}: ${x}`));
  if (problems.length > 0) throw new RangeError(`overlay refused: ${problems.slice(0, 5).join('; ')}`);
  return writePdf(pages.map(pageOps), title, pages.map((p) => ({ width: p.width, height: p.height })));
}
