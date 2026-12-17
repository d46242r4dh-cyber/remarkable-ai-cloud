// E3b synthetic recognition corpus (SYNTHETIC ONLY). Eight categories of eight lines,
// written by three synthetic "writers" (neat, slanted, rough). Each line has a known
// truth string: plain text, or LaTeX for maths (\frac{n}{d}, x^{2}, x_{1}).
// These glyphs come from one generator: results say nothing about real handwriting.
import { E3B_REVISED_GLYPHS, PageBuilder, buildHandwritingPdf } from './syntheticHandwriting.ts';

export type Seg = string | { readonly sup: string } | { readonly sub: string } | { readonly frac: readonly [string, string] };
export interface CorpusLine { readonly segs: readonly Seg[]; readonly math: boolean; readonly command?: boolean }
export type Category = 'letters-words' | 'numbers' | 'questions' | 'equations' | 'fractions' | 'exponents' | 'symbols' | 'answer-command';

const text = (...lines: string[]): CorpusLine[] => lines.map((s) => ({ segs: [s], math: false }));
const math = (...lines: Seg[][]): CorpusLine[] => lines.map((segs) => ({ segs, math: true }));

export const CORPUS: Readonly<Record<Category, readonly CorpusLine[]>> = {
  'letters-words': text('the quick brown fox', 'jumps over the lazy dog', 'hello world', 'physics and chemistry', 'velocity of a ball', 'graph the data', 'algebra is fun', 'my homework'),
  numbers: text('123', '4567', '89 2026', '305 71', '960', '48 16', '2048', '7 13 29'),
  questions: text('what is x?', 'solve for x', 'find the area', 'how fast is it?', 'why is the sky blue?', 'what is 3 + 4?', 'is this right?', 'how many moles?'),
  equations: math(['x + 1 = 7'], ['2x - 3 = 5'], ['3 + 4 = 7'], ['12 / 4 = 3'], ['(x + 2) = 9'], ['y = 3x + 2'], ['a + b = c'], ['5 - x = 1']),
  fractions: math([{ frac: ['3', '4'] }], [{ frac: ['12', '4'] }, ' = 3'], [{ frac: ['x', '2'] }, ' = 5'], ['y = ', { frac: ['1', '2'] }], [{ frac: ['a', 'b'] }, ' + 1'], [{ frac: ['7', '9'] }], ['2 + ', { frac: ['5', '6'] }], [{ frac: ['10', '3'] }, ' = x']),
  exponents: math(['x', { sup: '2' }, ' + 1 = 10'], ['2', { sup: '3' }, ' = 8'], ['a', { sup: '2' }, ' + b', { sup: '2' }, ' = c', { sup: '2' }], ['y = x', { sup: '2' }, ' - 4'], ['x', { sub: '1' }, ' + x', { sub: '2' }, ' = 5'], ['e', { sup: 'x' }], ['10', { sup: '6' }], ['n', { sup: '2' }, ' + n']),
  symbols: math(['x < 5'], ['a > b'], ['(3 + 4) / 7 = 1'], ['x - y = 2'], ['4 + 4 = 8'], ['9 - 6 = 3'], ['(a + b) = c'], ['p > q']),
  'answer-command': [
    ...['ANSWER', 'ANSWER', 'ANSWER', 'ANSWER'].map((s) => ({ segs: [s], math: false, command: true })),
    ...text('answer', 'SWAN', 'the ANSWER is 7', 'ANSWERS'),
  ],
};
export const CATEGORIES = Object.keys(CORPUS) as Category[];

export interface Writer { readonly name: string; readonly slant: number; readonly jitter: number }
export const WRITERS: readonly Writer[] = [
  { name: 'neat', slant: 0, jitter: 0 },
  { name: 'slanted', slant: 0.18, jitter: 0.3 },
  { name: 'rough', slant: 0.3, jitter: 1.0 },
];

/** Truth: the text itself, or LaTeX with whitespace kept as written (compare without whitespace). */
export function truthOf(line: CorpusLine): string {
  return line.segs.map((s) => (typeof s === 'string' ? s : 'sup' in s ? `^{${s.sup}}` : 'sub' in s ? `_{${s.sub}}` : `\\frac{${s.frac[0]}}{${s.frac[1]}}`)).join('');
}

/**
 * Draws one line (proportions as in syntheticLayouts.ts, except that scripts start a small
 * gap after their base: touching scripts merge with the base, a known limitation reported
 * separately). Returns the truth line id.
 */
export function drawLine(b: PageBuilder, line: CorpusLine, x0: number, baseline: number, size: number, region: number, writer: Writer, seed: number): number {
  const id = b.newLine();
  const w = size * 0.07;
  let x = x0;
  let k = seed;
  const opt = (extra: object = {}) => ({ line: id, slant: writer.slant, jitter: writer.jitter, seed: k++, ...extra });
  for (const s of line.segs) {
    if (typeof s === 'string') x = b.text(s, x, baseline, size, region, opt());
    else if ('sup' in s) x = b.text(s.sup, x + size * 0.03, baseline - size * 0.45, size * 0.55, region, opt({ role: 'superscript', width: w * 0.8 })) + size * 0.08;
    else if ('sub' in s) x = b.text(s.sub, x + size * 0.03, baseline + size * 0.3, size * 0.55, region, opt({ role: 'subscript', width: w * 0.8 })) + size * 0.08;
    else {
      const barY = baseline - size * 0.4;
      const nEnd = b.text(s.frac[0], x + size * 0.15, barY - size * 0.25, size * 0.8, region, opt({ role: 'numerator' }));
      const dEnd = b.text(s.frac[1], x + size * 0.15, barY + size * 0.85, size * 0.8, region, opt({ role: 'denominator' }));
      const end = Math.max(nEnd, dEnd);
      b.free([[x, barY], [end, barY]], w, 'fraction-bar', region, id);
      x = end + size * 0.3;
    }
  }
  return id;
}

export interface CorpusPage { readonly category: Category; readonly builder: PageBuilder; readonly lines: ReadonlyArray<{ readonly truthLine: number; readonly line: CorpusLine; readonly truth: string }> }

/** One PDF per writer: one page per category, eight lines each (size 22 pt, 62 pt apart). Curved parentheses unless e3aParentheses. */
export function corpusPdf(writer: Writer, writerIndex: number, categories: readonly Category[] = CATEGORIES, opts: { readonly e3aParentheses?: boolean } = {}): { pdf: Buffer; pages: CorpusPage[] } {
  const pages = categories.map((category) => {
    const ci = CATEGORIES.indexOf(category); // seeds depend on the category, not on the list passed in
    const b = new PageBuilder(445, 594, opts.e3aParentheses ? {} : E3B_REVISED_GLYPHS);
    const region = b.region(CORPUS[category][0]!.math ? 'math' : 'text');
    const lines = CORPUS[category].map((line, li) => ({
      truthLine: drawLine(b, line, 30, 60 + li * 62, 22, region, writer, writerIndex * 1000 + ci * 100 + li * 10),
      line,
      truth: truthOf(line),
    }));
    return { category, builder: b, lines };
  });
  return { pdf: buildHandwritingPdf(pages.map((p) => ({ builder: p.builder }))).pdf, pages };
}
