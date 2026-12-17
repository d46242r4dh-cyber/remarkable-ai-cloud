// Vector glyphs (Agent 2, P1c): font-independent drawings for symbols that common viewers fail to
// show from the non-embedded Symbol font (see VECTOR_SYMBOL_CODES). Pure; returns PDF operators.

import { FONT_RESOURCES, SYMBOL_WIDTHS } from './fonts.ts';

const n = (v: number) => (Math.round(v * 100) / 100).toString();

/** Polylines in em units (x right, y up from the baseline); closed shapes repeat no point. */
const SHAPES: Readonly<Record<number, { readonly lines: readonly (readonly [number, number])[][]; readonly closed: boolean; readonly stroke: number; readonly unicode: number; readonly width: number }>> = {
  // Delta: an upright triangle with the Symbol font's proportions (width 612/1000 em).
  0x44: { lines: [[[0.035, 0], [0.577, 0], [0.306, 0.674]]], closed: true, stroke: 0.075, unicode: 0x0394, width: 0.612 },
};

export function hasVectorGlyph(code: number): boolean { return code in SHAPES; }

/** PDF operators drawing one vector glyph at (x, y) baseline in `size` points, in gray `gray`. */
export function vectorGlyph(code: number, x: number, y: number, size: number, gray = 0): string {
  const shape = SHAPES[code];
  if (shape === undefined) return '';
  const inset = shape.stroke / 2;
  // ActualText keeps the character for text extraction, search and screen readers.
  const actual = shape.unicode.toString(16).toUpperCase().padStart(4, '0');
  const parts: string[] = [`/Span << /ActualText <FEFF${actual}> >> BDC q ${n(gray)} G ${n(Math.max(0.3, shape.stroke * size))} w 0 J 0 j`];
  for (const line of shape.lines) {
    // Inset by half the stroke so the ink stays inside the glyph box.
    const pts = line.map(([px, py]) => [x + (px + (px < 0.3 ? inset : px > 0.32 ? -inset : 0)) * size, y + (py + (py === 0 ? inset : -inset)) * size] as const);
    parts.push(pts.map(([px, py], i) => `${n(px)} ${n(py)} ${i === 0 ? 'm' : 'l'}`).join(' ') + (shape.closed ? ' h S' : ' S'));
  }
  // P1d: viewers that ignore ActualText on vector content (poppler's pdftotext, verified) lose the
  // character. An INVISIBLE copy of the Symbol-font glyph (text render mode 3: neither filled nor
  // stroked) at the same place gives them the character too; viewers that honour ActualText use
  // the span's text instead. Inside q/Q, so the render mode does not leak.
  const advance = (SYMBOL_WIDTHS[code] ?? 640) / 1000;
  parts.push(`BT 3 Tr /${FONT_RESOURCES.symbol} ${n(size)} Tf ${n(x)} ${n(y)} Td ${n(100 * (shape.width / advance))} Tz (${String.fromCharCode(code)}) Tj ET`);
  parts.push('Q EMC');
  return parts.join(' ');
}
