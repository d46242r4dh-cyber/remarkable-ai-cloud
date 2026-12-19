// Pages the bridge writes into a notebook, made to look like the pages a tablet writes itself.
//
// Why this exists: the cloud library gives every program a writer number from 2 to 255 (223 for
// this bridge on its owner's account) and writes it into each id of a page as one byte. Tablets
// number the writers of a page 1, 2, 3. A reMarkable 2 on software 3.30 answered "Unable to
// view page" to three typed pages written as 223, although other readers opened them. Compared
// byte for byte with tablet-written pages, those pages differed in the writer number and in the
// text counts of the page info (left at 0). So a page is first written with the library, and
// then its writer is renumbered and the counts are filled in, as a tablet would have them.
// A drawn line also gets the time stamp field every tablet-written line carries.
import { Page, ParagraphStyle, Pen, blocks as wire } from 'rmapi-js';
import type { PageEditor, PageView } from 'rmapi-js';
import type { TextParagraph } from '../live/usb.ts';

/** The tablet the pages are laid out for (reMarkable 2). */
export const MODEL = 'RM110' as const;

/** One line of text per paragraph: a line break inside a paragraph becomes a space. */
export function pageText(paragraphs: readonly TextParagraph[]): string {
  return paragraphs.map((p) => p.text.replace(/\n/g, ' ')).join('\n');
}

/** Types the paragraphs into a page without typed text, and returns the text as the page holds it. */
export function typeParagraphs(editor: PageEditor, paragraphs: readonly TextParagraph[]): string {
  const text = editor.textOrCreate(MODEL);
  const body = pageText(paragraphs);
  text.insert(0, body);
  let at = 0;
  for (const p of paragraphs) {
    text.setParagraphStyle(at, p.style === 'heading' ? ParagraphStyle.Heading : p.style === 'bold' ? ParagraphStyle.Bold : ParagraphStyle.Plain);
    at += p.text.length + 1;
  }
  return body;
}

/**
 * A line drawn with the fineliner through the points, each [x, y] in screen pixels with x from
 * the middle of the page. Pen, size, width and pressure are what a tablet stores for its
 * medium fineliner (width in quarters of a pixel, pressure out of 255).
 */
export function drawLine(editor: PageEditor, points: readonly (readonly [number, number])[]): void {
  const data = new Float32Array(points.length * 6);
  // x, y, speed, width, direction, pressure
  points.forEach(([x, y], i) => data.set([x, y, 2, 16, 0, 200], i * 6));
  editor.drawingLayer().addStroke({ pen: Pen.Fineliner2, color: 0, thicknessScale: 2, points: data });
}

export interface TabletPageOptions {
  /** The number the page's one writer gets (a tablet's own pages have 1). */
  readonly writer?: number;
  /** The typed text, to fill in the page's text counts; left out, the counts stay as they are. */
  readonly text?: string;
  /** Leave out the stamped copy of the text box's width, which pages of older tablet software do not have. */
  readonly plainWidth?: boolean;
}

/**
 * A copy of the page with its one writer renumbered (to 1 unless told otherwise) and the text
 * counts filled in. Throws for a page it must not touch: one with several writers, or with a
 * block this version of the library does not read (an id inside it could not be renumbered).
 */
export function asTabletPage(page: PageView, o: TabletPageOptions = {}): Page {
  const writer = o.writer ?? 1;
  if (!Number.isInteger(writer) || writer < 1 || writer > 127) throw new Error('the writer number must be from 1 to 127');
  const held = page.toBlocks();
  const tables = held.blocks.filter((b) => b.body.type === 'authorIds');
  const rows = tables.length === 1 && tables[0]!.body.type === 'authorIds' ? tables[0]!.body.value : [];
  if (rows.length !== 1) throw new Error('the page does not have exactly one writer');
  for (const b of held.blocks) {
    if (b.body.type === 'unparsed' || b.tail.length > 0) throw new Error('the page has a block this version does not read');
  }
  renumber(held.blocks, rows[0]!.author, writer);
  for (const b of held.blocks) {
    if (b.body.type === 'pageInfo' && o.text !== undefined) {
      // As a tablet counts them: one more than the characters, and the lines.
      b.body.value.textCharsCount = o.text.length + 1;
      b.body.value.textLinesCount = o.text.split('\n').length;
    }
    if (b.body.type === 'rootText' && o.plainWidth) delete b.body.value.stampedWidth;
    // Every line a tablet draws carries this time stamp; the library leaves it out.
    if (b.body.type === 'stroke' && b.body.value.item.value) b.body.value.item.value.timestampId ??= { author: 0, counter: 1n };
  }
  return Page.fromBlocks(held);
}

/** The writer numbers a page's table lists. */
export function writerNumbers(page: PageView): number[] {
  const out: number[] = [];
  for (const b of page.toBlocks().blocks) if (b.body.type === 'authorIds') for (const row of b.body.value) out.push(row.author);
  return out;
}

/** Changes the writer number `from` to `to` in every id and in the writer table. */
function renumber(value: unknown, from: number, to: number): void {
  if (Array.isArray(value)) { for (const v of value) renumber(v, from, to); return; }
  if (value === null || typeof value !== 'object' || ArrayBuffer.isView(value)) return;
  const o = value as Record<string, unknown>;
  // An id ({ author, counter }) or a row of the writer table ({ uuid, author }).
  if (o['author'] === from && (typeof o['counter'] === 'bigint' || o['uuid'] instanceof Uint8Array)) o['author'] = to;
  for (const v of Object.values(o)) renumber(v, from, to);
}
