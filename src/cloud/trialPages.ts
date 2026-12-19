// The test pages for the trial of pages written into a notebook (see trial.ts). Each page is
// written a slightly different way, so that one look at the tablet tells which ways it opens.
// Page B is written exactly as a real reply is; the others each differ from it in one thing.
import type { PageEditor } from 'rmapi-js';
import { drawLine, typeParagraphs, type TabletPageOptions } from './typedPage.ts';
import { replyParagraphs } from '../live/render.ts';
import type { TextParagraph } from '../live/usb.ts';
import type { TrialKind } from './trial.ts';

export interface TrialPage {
  readonly kind: TrialKind;
  /** Draws or types the page, and says how it is finished (see asTabletPage). */
  readonly write: (editor: PageEditor) => TabletPageOptions;
}

const TICK = 'If you can read this, draw a tick on this page.';
const text = (...lines: string[]): TextParagraph[] => lines.map((t) => ({ style: 'text', text: t }));
const typed = (paragraphs: readonly TextParagraph[]) => (editor: PageEditor): TabletPageOptions => ({ text: typeParagraphs(editor, paragraphs) });

/** Capital letters as lines on a grid 4 wide and 6 high, for the drawn page. */
const GLYPHS: Record<string, readonly (readonly (readonly [number, number])[])[]> = {
  P: [[[0, 6], [0, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]]],
  A: [[[0, 6], [2, 0], [4, 6]], [[1, 4], [3, 4]]],
  G: [[[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 3], [2, 3]]],
  E: [[[4, 0], [0, 0], [0, 6], [4, 6]], [[0, 3], [3, 3]]],
  // A tick.
  '+': [[[0, 3], [1.5, 6], [5, 0]]],
};

/** The lines of `word`, in screen pixels, with a point at least every `step` pixels as a pen leaves them. */
export function wordLines(word: string, left: number, top: number, unit: number, step = 8): [number, number][][] {
  const out: [number, number][][] = [];
  [...word].forEach((ch, i) => {
    for (const line of GLYPHS[ch] ?? []) {
      const pts: [number, number][] = [];
      line.forEach(([gx, gy], k) => {
        const x = left + (i * 5.5 + gx) * unit;
        const y = top + gy * unit;
        const prev = pts[pts.length - 1];
        if (k > 0 && prev) {
          const n = Math.max(1, Math.ceil(Math.hypot(x - prev[0], y - prev[1]) / step));
          for (let s = 1; s < n; s++) pts.push([prev[0] + (x - prev[0]) * s / n, prev[1] + (y - prev[1]) * s / n]);
        }
        pts.push([x, y]);
      });
      out.push(pts);
    }
  });
  return out;
}

export const TRIAL_PAGES: readonly TrialPage[] = [
  // A: plain typed text.
  { kind: 'plain', write: typed(text('Test page A', 'Plain typed text from the AI bridge.', TICK)) },
  // B: a reply exactly as the bridge would write one.
  {
    kind: 'reply',
    write: typed(replyParagraphs('Test page B: AI reply', '35x + 45 = 0', [
      { type: 'heading', text: 'Steps' },
      { type: 'paragraph', text: 'Subtract 45 from both sides: 35x = -45.' },
      { type: 'paragraph', text: 'Divide both sides by 35: x = -45/35 = -9/7.' },
      { type: 'heading', text: 'Answer' },
      { type: 'paragraph', text: 'x = -9/7' },
      { type: 'paragraph', text: TICK },
    ])),
  },
  // C: as the cloud library itself writes a page, with only the writer number made small.
  {
    kind: 'library',
    write: (editor) => {
      typeParagraphs(editor, [{ style: 'heading', text: 'Test page C' }, ...text('Typed text, stored a second way.', TICK)]);
      return { writer: 2 };
    },
  },
  // D: a long reply with the signs replies use.
  {
    kind: 'long',
    write: typed([
      { style: 'heading', text: 'Test page D' },
      ...text(
        'x² − 5x + 6 = 0',
        '(x − 2)(x − 3) = 0, so x = 2 or x = 3.',
        'Check: 2² − 5·2 + 6 = 0 ✓ and 3² − 5·3 + 6 = 0 ✓',
        'More signs: √16 = 4, π ≈ 3.14, ½ + ¼ = ¾, a ≤ b, a ≠ c, θ = 45°, x₁ + x₂ = 5, 2 × 3 ÷ 6 = 1, y → ∞.',
        'A long paragraph, to see how the tablet wraps it. A quadratic equation has the form ax² + bx + c = 0. To solve it by factoring, look for two numbers that multiply to c and add up to b. Here the numbers are −2 and −3, because (−2) × (−3) = 6 and (−2) + (−3) = −5. Each factor gives one solution: set it to zero and solve for x. When no such numbers exist, use the quadratic formula instead, which always works. Always put the solutions back into the first equation to check them, as done above.',
        TICK,
      ),
    ]),
  },
  // E: nothing typed, only drawn lines (the words PAGE E and a tick).
  {
    kind: 'drawn',
    write: (editor) => {
      for (const line of wordLines('PAGE E +', -480, 300, 22)) drawLine(editor, line);
      return {};
    },
  },
  // F: plain typed text as older tablet software stores it.
  {
    kind: 'older',
    write: (editor) => ({ text: typeParagraphs(editor, text('Test page F', 'Plain typed text, stored a third way.', TICK)), plainWidth: true }),
  },
];
