// Standard PDF fonts (no embedding, no dependency): Helvetica family, Courier and Symbol.
// Text is encoded as WinAnsi; Greek letters and mathematical symbols go to the Symbol font.
// Widths are from the standard Adobe font metrics (ASCII range); other characters use an
// average width, which only makes line wrapping slightly conservative.

export type FontId = 'regular' | 'bold' | 'italic' | 'mono' | 'symbol';

export const FONT_NAMES: Readonly<Record<FontId, string>> = {
  regular: 'Helvetica', bold: 'Helvetica-Bold', italic: 'Helvetica-Oblique', mono: 'Courier', symbol: 'Symbol',
};
export const FONT_RESOURCES: Readonly<Record<FontId, string>> = { regular: 'F1', bold: 'F2', italic: 'F3', mono: 'F4', symbol: 'F5' };

// Widths for codes 32..126, per 1000 em.
const HELVETICA = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const HELVETICA_BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];

// Symbol font widths (Adobe AFM) for the codes used in SYMBOL_CODES; others use 640.
export const SYMBOL_WIDTHS: Readonly<Record<number, number>> = {
  0x61: 631, 0x62: 549, 0x67: 411, 0x64: 494, 0x65: 439, 0x7a: 494, 0x68: 603, 0x71: 521, 0x69: 329, 0x6b: 549, 0x6c: 549, 0x6d: 576,
  0x6e: 521, 0x78: 493, 0x6f: 549, 0x70: 549, 0x72: 549, 0x73: 603, 0x74: 439, 0x75: 576, 0x66: 521, 0x63: 549, 0x79: 686, 0x77: 686, 0x6a: 603,
  0x47: 603, 0x44: 612, 0x51: 741, 0x4c: 686, 0x58: 645, 0x50: 768, 0x53: 592, 0x46: 763, 0x59: 795, 0x57: 768,
  0xa3: 549, 0xb3: 549, 0xa5: 713, 0xac: 987, 0xad: 603, 0xae: 987, 0xaf: 603, 0xab: 1042, 0xb5: 713, 0xb6: 494, 0xb9: 549, 0xba: 549,
  0xbb: 549, 0xd1: 713, 0xd6: 549, 0xd7: 250, 0xd9: 603, 0xda: 603, 0xdb: 1042, 0xde: 987, 0xdc: 987, 0xe5: 713, 0xd5: 823, 0xf2: 274,
  0xce: 713, 0xcf: 713, 0xc7: 768, 0xc8: 768, 0xcc: 713, 0xcd: 713, 0xc9: 713, 0x22: 713, 0x24: 549, 0xd0: 768, 0xa2: 247, 0xb2: 411,
  0x2d: 549, 0xc6: 823, 0x5e: 658, 0x5c: 863, 0x7e: 549,
};

/**
 * Symbol-font codes drawn as vector paths instead of glyphs (P1c). Common viewers substitute a
 * font for the non-embedded Symbol font; with OpenSymbol (poppler's usual substitute on Linux)
 * code 0x44 (Delta) renders blank. Verified with pdftoppm and pdftocairo 24.02: of all codes in
 * SYMBOL_CODES only Delta was missing. A vector Delta does not depend on any font.
 */
export const VECTOR_SYMBOL_CODES: ReadonlySet<number> = new Set([0x44]);

/** Width of one encoded byte in a font, per 1000 em. */
export function charWidth(font: FontId, code: number): number {
  if (font === 'mono') return 600;
  if (font === 'symbol') return SYMBOL_WIDTHS[code] ?? 640;
  const table = font === 'bold' ? HELVETICA_BOLD : HELVETICA; // oblique shares regular metrics
  return code >= 32 && code <= 126 ? table[code - 32]! : 600;
}

const WIN_ANSI_EXTRA: Readonly<Record<string, number>> = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e,
  '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f,
};

/** Symbol-font codes for Greek letters and mathematical symbols. */
export const SYMBOL_CODES: Readonly<Record<string, number>> = {
  'α': 0x61, 'β': 0x62, 'γ': 0x67, 'δ': 0x64, 'ε': 0x65, 'ζ': 0x7a, 'η': 0x68, 'θ': 0x71, 'ι': 0x69, 'κ': 0x6b, 'λ': 0x6c, 'μ': 0x6d,
  'ν': 0x6e, 'ξ': 0x78, 'ο': 0x6f, 'π': 0x70, 'ρ': 0x72, 'σ': 0x73, 'τ': 0x74, 'υ': 0x75, 'φ': 0x66, 'χ': 0x63, 'ψ': 0x79, 'ω': 0x77, 'ϕ': 0x6a,
  'Γ': 0x47, 'Δ': 0x44, 'Θ': 0x51, 'Λ': 0x4c, 'Ξ': 0x58, 'Π': 0x50, 'Σ': 0x53, 'Φ': 0x46, 'Ψ': 0x59, 'Ω': 0x57, '∆': 0x44,
  '≤': 0xa3, '≥': 0xb3, '∞': 0xa5, '←': 0xac, '↑': 0xad, '→': 0xae, '↓': 0xaf, '↔': 0xab, '∝': 0xb5, '∂': 0xb6, '≠': 0xb9, '≡': 0xba,
  '≈': 0xbb, '∇': 0xd1, '√': 0xd6, '⋅': 0xd7, '∧': 0xd9, '∨': 0xda, '⇔': 0xdb, '⇒': 0xde, '⇐': 0xdc, '∑': 0xe5, '∏': 0xd5, '∫': 0xf2,
  '∈': 0xce, '∉': 0xcf, '∩': 0xc7, '∪': 0xc8, '⊂': 0xcc, '⊆': 0xcd, '⊃': 0xc9, '∀': 0x22, '∃': 0x24, '∠': 0xd0, '′': 0xa2, '″': 0xb2,
  '−': 0x2d, '∅': 0xc6, '⊥': 0x5e, '∴': 0x5c, '∼': 0x7e,
};

/** WinAnsi byte for a character, or null if it is not encodable. */
export function winAnsi(ch: string): number | null {
  const c = ch.codePointAt(0)!;
  if ((c >= 32 && c <= 126) || (c >= 0xa0 && c <= 0xff)) return c;
  return WIN_ANSI_EXTRA[ch] ?? null;
}

export interface EncodedRun { readonly font: FontId; readonly bytes: string }

/**
 * Splits text into runs of one font. Characters that neither WinAnsi nor Symbol can show become
 * '?' (visible, never silently dropped). Bytes are a binary string (one char per byte).
 */
export function encodeText(text: string, font: Exclude<FontId, 'symbol'>): EncodedRun[] {
  const runs: EncodedRun[] = [];
  const push = (f: FontId, b: number) => {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.font === f) runs[runs.length - 1] = { font: f, bytes: last.bytes + String.fromCharCode(b) };
    else runs.push({ font: f, bytes: String.fromCharCode(b) });
  };
  for (const ch of text) {
    if (ch === '\t') { push(font, 32); continue; }
    const w = ch === '−' ? null : winAnsi(ch);
    if (w !== null) { push(font, w); continue; }
    const s = SYMBOL_CODES[ch];
    if (s !== undefined) { push('symbol', s); continue; }
    push(font, 0x3f);
  }
  return runs;
}

export function runWidth(run: EncodedRun, size: number): number {
  let w = 0;
  for (let i = 0; i < run.bytes.length; i++) w += charWidth(run.font, run.bytes.charCodeAt(i));
  return (w / 1000) * size;
}
