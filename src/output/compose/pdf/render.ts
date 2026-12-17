// Dependency-free PDF renderer for composed responses (Agent 2, P1b). INTERIM delivery format:
// a new, separate document; native inline answers remain the permanent goal (F15).
// - Page size follows the reMarkable 2 screen proportions (1404 x 1872 px at 226 dpi).
// - Standard fonts only (nothing embedded), grayscale (e-ink), uncompressed, deterministic
//   (no timestamps or random ids: the same response always renders to the same bytes, which
//   keeps retried uploads identical).
// - No actions, links, scripts, forms, attachments or external references of any kind.
// - Every string is escaped; content streams are pure ASCII.
import type { ComposedBlock, ComposedResponse } from '../compose.ts';
import type { EncodedRun, FontId } from './fonts.ts';
import { FONT_NAMES, FONT_RESOURCES, VECTOR_SYMBOL_CODES, encodeText, runWidth } from './fonts.ts';
import { vectorGlyph } from './glyphs.ts';
import type { MathLine } from './mathLayout.ts';
import { layoutMath } from './mathLayout.ts';
import { linearizeLatex } from './mathText.ts';
import { commandLine, commandSkeleton } from '../commandSafety.ts';
import { plotAsFigure } from '../figures/adapter.ts';
import type { Dash, DrawItem } from '../figures/draw.ts';
import { drawFigure } from '../figures/draw.ts';
import type { FigureCheck } from '../figures/spec.ts';

export const PAGE_WIDTH = 447.3;
export const PAGE_HEIGHT = 596.4;
const MARGIN_X = 34;
const TOP = PAGE_HEIGHT - 40;
const BOTTOM = 46;
const CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN_X;
export const MAX_PAGES = 40;
export const MAX_PDF_BYTES = 4_000_000;

interface Seg { readonly run: EncodedRun; readonly size: number; readonly rise: number; readonly width: number }

/** PDF string literal for a binary string; output is ASCII only. */
export function pdfString(bytes: string): string {
  let s = '(';
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes.charCodeAt(i);
    if (c === 0x28 || c === 0x29 || c === 0x5c) s += '\\' + bytes[i];
    else if (c < 32 || c > 126) s += '\\' + c.toString(8).padStart(3, '0');
    else s += bytes[i];
  }
  return s + ')';
}
/**
 * PDF number syntax has no exponent, NaN or Infinity (S6-H01). Figures validate their values
 * upstream; this is the last guard: non-finite becomes 0 and coordinates are clamped to ±1e6.
 */
const num = (n: number) => {
  const v = Number.isFinite(n) ? Math.max(-1e6, Math.min(1e6, n)) : 0;
  const r = Math.round(v * 100) / 100;
  return (Object.is(r, -0) ? 0 : r).toString();
};

function segs(text: string, font: Exclude<FontId, 'symbol'>, size: number, rise = 0): Seg[] {
  return encodeText(text, font).map((run) => ({ run, size, rise, width: runWidth(run, size) }));
}
const width = (ss: readonly Seg[]) => ss.reduce((w, s) => w + s.width, 0);

/**
 * Greedy word wrap. Over-long words are split by characters.
 * P1f (Agent 6 S6-E07f): a wrapped line must never read as an activation command on its own
 * ("… and then write" / "ANSWER"). Such a line takes the last word of the line above
 * ("write ANSWER"), so the command word is drawn only inside its sentence.
 */
function wrapWords(words: readonly { text: string; font: Exclude<FontId, 'symbol'>; size: number; rise?: number }[], maxWidth: number): Seg[][] {
  interface Word { readonly text: string; readonly segs: Seg[]; readonly space: Seg }
  const lines: Word[][] = [];
  let line: Word[] = [];
  let w = 0;
  const flush = () => { if (line.length > 0) lines.push(line); line = []; w = 0; };
  for (const word of words) {
    const space = segs(' ', word.font, word.size)[0]!;
    let text = word.text;
    let ws = segs(text, word.font, word.size, word.rise ?? 0);
    let ww = width(ws);
    if (ww > maxWidth) {
      // Split an over-long word into chunks that fit.
      flush();
      let chunk = '';
      for (const ch of word.text) {
        if (width(segs(chunk + ch, word.font, word.size)) > maxWidth && chunk.length > 0) { lines.push([{ text: chunk, segs: segs(chunk, word.font, word.size), space }]); chunk = ''; }
        chunk += ch;
      }
      text = chunk; ws = segs(chunk, word.font, word.size); ww = width(ws);
    }
    if (line.length > 0 && w + space.width + ww > maxWidth) flush();
    if (line.length > 0) w += space.width;
    line.push({ text, segs: ws, space }); w += ww;
  }
  flush();
  const reads = (l: readonly Word[]) => commandLine(l.map((x) => x.text).join(' ')) !== null;
  for (let i = 1; i < lines.length; i++) {
    // Bounded: each move shortens the line above, which keeps at least one word.
    while (reads(lines[i]!) && lines[i - 1]!.length > 1) lines[i]!.unshift(lines[i - 1]!.pop()!);
  }
  return lines.map((l) => l.flatMap((x, k) => (k > 0 ? [x.space, ...x.segs] : x.segs)));
}

function wrapText(text: string, font: Exclude<FontId, 'symbol'>, size: number, maxWidth: number): Seg[][] {
  const out: Seg[][] = [];
  for (const para of text.split('\n')) {
    const words = para.split(' ').filter((x) => x.length > 0).map((t) => ({ text: t, font, size }));
    const lines = wrapWords(words, maxWidth);
    out.push(...(lines.length > 0 ? lines : [[]]));
  }
  return out;
}

function mathLines(latex: string, size: number, maxWidth: number): Seg[][] {
  const words: { text: string; font: 'regular'; size: number; rise: number }[] = [];
  for (const r of linearizeLatex(latex)) {
    const s = r.script === 'base' ? size : size * 0.7;
    const rise = r.script === 'sup' ? size * 0.38 : r.script === 'sub' ? -size * 0.18 : 0;
    const parts = r.script === 'base' ? r.text.split(' ') : [r.text.replace(/ /g, '')];
    parts.forEach((t, idx) => {
      if (t.length === 0) return;
      // Scripts attach to the previous token (no space before them); marked with a NUL prefix.
      if (r.script !== 'base' && words.length > 0 && idx === 0) {
        words.push({ text: '\u0000' + t, font: 'regular', size: s, rise });
      } else {
        words.push({ text: t, font: 'regular', size: s, rise });
      }
    });
  }
  // Merge attached scripts into their base token so wrapping never separates them.
  const lines: Seg[][] = [];
  let w = 0;
  const groups: Seg[][] = [];
  for (const wd of words) {
    const attached = wd.text.startsWith('\u0000');
    const ss = segs(attached ? wd.text.slice(1) : wd.text, wd.font, wd.size, wd.rise);
    if (attached && groups.length > 0) groups[groups.length - 1]!.push(...ss);
    else groups.push(ss);
  }
  // Group texts come from the same tokens, so a line's text can be judged (S6-E07f, as in wrapWords).
  const texts: string[] = [];
  for (const wd of words) {
    if (wd.text.startsWith('\u0000') && texts.length > 0) texts[texts.length - 1] += wd.text.slice(1);
    else texts.push(wd.text);
  }
  const space = segs(' ', 'regular', size)[0]!;
  const byLine: number[][] = [];
  let cur: number[] = [];
  for (const [k, g] of groups.entries()) {
    const gw = width(g);
    if (cur.length > 0 && w + space.width + gw > maxWidth) { byLine.push(cur); cur = []; w = 0; }
    if (cur.length > 0) w += space.width;
    cur.push(k); w += gw;
  }
  if (cur.length > 0) byLine.push(cur);
  const reads = (l: readonly number[]) => commandLine(l.map((k) => texts[k]).join(' ')) !== null;
  for (let i = 1; i < byLine.length; i++) {
    while (reads(byLine[i]!) && byLine[i - 1]!.length > 1) byLine[i]!.unshift(byLine[i - 1]!.pop()!);
  }
  for (const l of byLine) lines.push(l.flatMap((k, j) => (j > 0 ? [space, ...groups[k]!] : groups[k]!)));
  return lines;
}

/** PDF operators for one line of text segments with its baseline at (x, y). */
function textOps(x: number, y: number, line: readonly Seg[], gray = 0): string[] {
  const out: string[] = [];
  if (line.length === 0) return out;
  const vector = line.some((s) => s.run.font === 'symbol' && [...s.run.bytes].some((c) => VECTOR_SYMBOL_CODES.has(c.charCodeAt(0))));
  if (!vector) {
    let op = `BT ${num(gray)} g ${num(x)} ${num(y)} Td`;
    for (const s of line) op += ` /${FONT_RESOURCES[s.run.font]} ${num(s.size)} Tf ${num(s.rise)} Ts ${pdfString(s.run.bytes)} Tj`;
    out.push(op + ' ET');
    return out;
  }
  // A line with a vector glyph: each piece is placed explicitly, vector glyphs drawn as paths.
  let cx = x;
  for (const s of line) {
    let piece = '';
    const flush = () => {
      if (piece.length === 0) return;
      const run = { font: s.run.font, bytes: piece };
      out.push(`BT ${num(gray)} g ${num(cx)} ${num(y + s.rise)} Td /${FONT_RESOURCES[s.run.font]} ${num(s.size)} Tf ${pdfString(piece)} Tj ET`);
      cx += runWidth(run, s.size);
      piece = '';
    };
    for (const c of s.run.bytes) {
      const code = c.charCodeAt(0);
      if (s.run.font === 'symbol' && VECTOR_SYMBOL_CODES.has(code)) {
        flush();
        out.push(vectorGlyph(code, cx, y + s.rise, s.size, gray));
        cx += runWidth({ font: 'symbol', bytes: c }, s.size);
      } else piece += c;
    }
    flush();
  }
  return out;
}

/** PDF operators for one laid-out maths line with its baseline at (x, y). */
function mathOps(x: number, y: number, line: MathLine): string {
  const parts: string[] = [];
  // All characters of a line go in one text object, positioned by relative moves, so text
  // extraction reads the expression in order and the stream stays compact.
  const text = line.ops.filter((o) => o.k === 'text');
  if (text.length > 0) {
    let t = 'BT 0 g', px = 0, py = 0, font = '', size = -1;
    for (const o of text) {
      const ax = x + o.x, ay = y + o.y;
      t += ` ${num(ax - px)} ${num(ay - py)} Td`;
      px = ax; py = ay;
      if (o.font !== font || o.size !== size) { t += ` /${FONT_RESOURCES[o.font]} ${num(o.size)} Tf`; font = o.font; size = o.size; }
      t += ` ${pdfString(o.bytes)} Tj`;
    }
    parts.push(t + ' ET');
  }
  for (const o of line.ops) {
    switch (o.k) {
      case 'text': break;
      case 'glyph': parts.push(vectorGlyph(o.code, x + o.x, y + o.y, o.size)); break;
      case 'rule': parts.push(`0 g ${num(x + o.x)} ${num(y + o.y)} ${num(Math.max(0.1, o.w))} ${num(Math.max(0.3, o.h))} re f`); break;
      case 'path': parts.push(`q 0 G ${num(Math.max(0.3, o.width))} w 1 J 1 j ${o.pts.map(([px, py], i) => `${num(x + px)} ${num(y + py)} ${i === 0 ? 'm' : 'l'}`).join(' ')}${o.closed === true ? ' h' : ''} S Q`); break;
    }
  }
  return parts.join('\n');
}

class Layout {
  readonly pages: string[][] = [[]];
  y = TOP;
  truncated = false;
  private get ops() { return this.pages[this.pages.length - 1]!; }

  ensure(height: number): boolean {
    if (this.y - height >= BOTTOM) return true;
    if (this.pages.length >= MAX_PAGES) { this.truncated = true; return false; }
    this.pages.push([]);
    this.y = TOP - 14; // room for the running header
    return true;
  }
  text(x: number, line: readonly Seg[], gray = 0) { this.ops.push(...textOps(x, this.y, line, gray)); }
  /** Draws one laid-out maths line with its baseline at the current y. */
  math(x: number, line: MathLine) { this.ops.push(mathOps(x, this.y, line)); }
  lines(lines: readonly Seg[][], x: number, lineHeight: number, gray = 0, bar = false): boolean {
    for (const l of lines) {
      if (!this.ensure(lineHeight)) return false;
      this.y -= lineHeight;
      if (bar) this.ops.push(`0.6 G 1.2 w ${num(x - 7)} ${num(this.y - 3)} m ${num(x - 7)} ${num(this.y + lineHeight - 3)} l S`);
      this.text(x, l, gray);
    }
    return true;
  }
  raw(op: string) { this.ops.push(op); }
  mark(): LayoutMark { return { pages: this.pages.length, ops: this.ops.length, y: this.y, truncated: this.truncated }; }
  /** The operators added since the mark, page by page. */
  since(m: LayoutMark): string[][] { return this.pages.slice(m.pages - 1).map((p, i) => (i === 0 ? p.slice(m.ops) : p)); }
  restore(m: LayoutMark) {
    this.pages.length = m.pages;
    this.ops.length = m.ops;
    this.y = m.y; this.truncated = m.truncated;
  }
}
interface LayoutMark { readonly pages: number; readonly ops: number; readonly y: number; readonly truncated: boolean }

const unescapePdf = (s: string) => s.replace(/\\([0-7]{1,3}|.)/g, (_, e: string) => (/^[0-7]/.test(e) ? String.fromCharCode(parseInt(e, 8)) : e));
/**
 * P1f (Agent 6 S6-E07g, E07h): the text drawn on each baseline, read back from the operators the
 * way a PDF text layer groups them. Two groupings are checked, because readers differ:
 *   - in drawing order, a new line at every move to another baseline (Td with a vertical step);
 *   - every run on the same absolute baseline (text position plus rise) of a page, in order.
 */
export function drawnBaselines(pages: readonly (readonly string[])[]): string[] {
  const out: string[] = [];
  for (const ops of pages) {
    let seq = '', x = 0, y = 0, rise = 0;
    const byY = new Map<string, string>();
    for (const t of ops.join('\n').matchAll(/\bBT\b|(-?[\d.]+) (-?[\d.]+) Td|(-?[\d.]+) Ts|\(((?:\\[0-7]{1,3}|\\.|[^\\)])*)\)\s*Tj/g)) {
      if (t[0] === 'BT') { x = 0; y = 0; rise = 0; continue; }
      if (t[1] !== undefined) {
        const dy = Number(t[2]);
        x += Number(t[1]); y += dy;
        if (dy !== 0) { out.push(seq); seq = ''; }
        continue;
      }
      if (t[3] !== undefined) { rise = Number(t[3]); continue; }
      const text = unescapePdf(t[4] ?? '');
      seq += text;
      const key = (y + rise).toFixed(1);
      byY.set(key, (byY.get(key) ?? '') + text);
    }
    out.push(seq, ...byY.values());
  }
  return out.filter((l) => l.trim() !== '');
}
const drawsCommand = (pages: readonly (readonly string[])[]) => drawnBaselines(pages).some((l) => commandLine(l) !== null);

const COMMAND_NAMES = ['ANSWER', 'ANSVVER', 'UNLOCKAI', 'UNLOCKAL'];
/** A word that could be part of a command line on its own (ANSWER, UNLOCK, AI, punctuation, …). */
const commandPart = (w: string) => { const k = commandSkeleton(w); return COMMAND_NAMES.some((c) => c.includes(k)); };
/** Joins every possible command part to the word before it with a no-break space, so the wrap keeps them together. */
function bindCommandWords(text: string): string {
  return text.split('\n').map((para) => {
    const words = para.split(' ').filter((w) => w.length > 0);
    const out: string[] = [];
    for (const w of words) {
      if (out.length > 0 && commandPart(w)) out[out.length - 1] += '\u00A0' + w;
      else out.push(w);
    }
    // A paragraph that starts with a command part: the first word takes the second.
    if (out.length > 1 && commandPart(out[0]!.split('\u00A0')[0]!)) out.splice(0, 2, out[0] + '\u00A0' + out[1]);
    return out.join(' ');
  }).join('\n');
}
/** The block redrawn with command words bound to their neighbours; maths is shown as written. */
function boundVariant(b: ComposedBlock): ComposedBlock | null {
  switch (b.type) {
    case 'heading': case 'paragraph': case 'notice': return { ...b, text: bindCommandWords(b.text) };
    case 'source': return { ...b, label: bindCommandWords(b.label) };
    case 'latex': return { type: 'paragraph', text: bindCommandWords(`Maths shown as written: ${b.latex}`) };
    case 'transcript': return { ...b, lines: b.lines.map((l) => ({ ...l, text: bindCommandWords(l.text) })) };
    default: return null;
  }
}
const WITHHELD: ComposedBlock = { type: 'notice', text: 'Part of this response is not shown: its layout would have drawn a command word on a line of its own.' };
/**
 * Renders one block and checks what was drawn. If a baseline reads as an activation command, the
 * block is redrawn with command words bound to their neighbours; if that still draws one, it is
 * replaced by a notice (fail closed). Generated documents are never activation input; this is the
 * output-side check behind the defuser (commandSafety.ts) and the wrap guard.
 */
function renderChecked(L: Layout, b: ComposedBlock) {
  for (const candidate of [b, boundVariant(b), WITHHELD]) {
    if (candidate === null) continue;
    const m = L.mark();
    renderBlock(L, candidate);
    if (!drawsCommand(L.since(m))) return;
    L.restore(m);
  }
}

const DASH_ARRAYS: Readonly<Record<Dash, string>> = { solid: '[] 0', dashed: '[4 2] 0', dotted: '[1 2] 0', 'dash-dot': '[6 2 1 2] 0' };
const BEZIER = 0.5523;

/** PDF operators for one figure primitive in figure-local coordinates. */
function drawItemOps(it: DrawItem): string {
  switch (it.k) {
    case 'path': {
      if (it.pts.length === 0) return '';
      const pts = it.pts.map(([x, y], i) => `${num(x)} ${num(y)} ${i === 0 ? 'm' : 'l'}`).join(' ') + (it.closed === true ? ' h' : '');
      const fill = it.fill === undefined ? '' : `${num(it.fill)} g `;
      return `q ${fill}${num(it.gray ?? 0)} G ${num(Math.max(0.2, it.width))} w ${DASH_ARRAYS[it.dash ?? 'solid']} d 1 J 1 j ${pts} ${it.fill === undefined ? 'S' : 'B'} Q`;
    }
    case 'circle': {
      const { cx, cy, r } = it, k = r * BEZIER;
      const path = `${num(cx + r)} ${num(cy)} m ${num(cx + r)} ${num(cy + k)} ${num(cx + k)} ${num(cy + r)} ${num(cx)} ${num(cy + r)} c ${num(cx - k)} ${num(cy + r)} ${num(cx - r)} ${num(cy + k)} ${num(cx - r)} ${num(cy)} c `
        + `${num(cx - r)} ${num(cy - k)} ${num(cx - k)} ${num(cy - r)} ${num(cx)} ${num(cy - r)} c ${num(cx + k)} ${num(cy - r)} ${num(cx + r)} ${num(cy - k)} ${num(cx + r)} ${num(cy)} c h`;
      return `q ${it.fill === undefined ? '' : `${num(it.fill)} g `}0 G ${num(Math.max(0.2, it.width))} w ${path} ${it.fill === undefined ? 'S' : 'B'} Q`;
    }
    case 'text': return textOps(it.x, it.y, segs(it.text, it.font, it.size), it.gray ?? 0).join('\n');
    case 'math': {
      const line = layoutMath(it.latex, it.size, 10_000).lines[0];
      return line === undefined ? '' : mathOps(it.x, it.y, line);
    }
  }
}

/** Largest part height that fits on a page below a figure title. */
const MAX_FIGURE_HEIGHT = TOP - 14 - BOTTOM - 40;

function figureBlock(L: Layout, check: FigureCheck) {
  if (!check.ok) {
    // Never draw a guess: say what was wrong instead.
    const lines = wrapText(`Figure not drawn (${check.title}): ${check.problems.slice(0, 4).join('; ')}${check.problems.length > 4 ? '; …' : ''}.`, 'italic', 8, CONTENT_WIDTH - 10);
    L.y -= 3;
    L.lines(lines, MARGIN_X + 10, 10.5, 0.3, true);
    L.y -= 5;
    return;
  }
  const drawn = drawFigure(check.figure, CONTENT_WIDTH);
  const titleLines = wrapText(check.figure.title, 'bold', 9.5, CONTENT_WIDTH);
  const scaleOf = (h: number) => Math.min(1, MAX_FIGURE_HEIGHT / h);
  const first = drawn.parts[0];
  L.y -= 4;
  if (first !== undefined && !L.ensure(titleLines.length * 12 + first.height * scaleOf(first.height) + 6)) return;
  if (!L.lines(titleLines, MARGIN_X, 12)) return;
  L.y -= 4;
  for (const part of drawn.parts) {
    const k = scaleOf(part.height), h = part.height * k;
    if (!L.ensure(h + 4)) return;
    const x = MARGIN_X + (CONTENT_WIDTH - part.width * k) / 2, y = L.y - h;
    L.raw([`q ${num(k)} 0 0 ${num(k)} ${num(x)} ${num(y)} cm`, ...part.items.map(drawItemOps).filter((o) => o !== ''), 'Q'].join('\n'));
    L.y = y - 4;
  }
  const notes = [...check.notes, ...drawn.notes];
  for (const n of notes) L.lines(wrapText(n, 'italic', 7.5, CONTENT_WIDTH), MARGIN_X, 10, 0.35);
  L.y -= 4;
}

const MATH_SIZE = 11.5;
const MATH_INDENT = 20;

/** Typeset maths in 2-D; unsupported notation is named under it; linear fallback if needed. */
function latexBlock(L: Layout, latex: string) {
  const maxWidth = CONTENT_WIDTH - MATH_INDENT - 4;
  const laid = layoutMath(latex, MATH_SIZE, maxWidth);
  if (laid.fallback || laid.lines.length === 0) {
    L.lines(mathLines(latex, MATH_SIZE, CONTENT_WIDTH - 24), MARGIN_X + MATH_INDENT, 17);
  } else {
    L.y -= 2;
    for (const line of laid.lines) {
      // Each line is kept whole on one page (never split or clipped at the page edge).
      const h = line.ascent + line.descent + 5;
      if (!L.ensure(h)) return;
      L.y -= line.ascent + 2;
      L.math(MARGIN_X + MATH_INDENT, line);
      L.y -= line.descent + 3;
    }
  }
  if (laid.unsupported.length > 0) {
    const names = laid.unsupported.slice(0, 6).map((n) => '\\' + n).join(', ');
    L.lines(wrapText(`Notation not typeset (shown as written): ${names}`, 'italic', 7.5, CONTENT_WIDTH - MATH_INDENT), MARGIN_X + MATH_INDENT, 10, 0.35);
  }
  L.y -= 3;
}

function renderBlock(L: Layout, b: ComposedBlock) {
  switch (b.type) {
    case 'heading': {
      const lines = wrapText(b.text, 'bold', 12, CONTENT_WIDTH);
      L.y -= 8;
      // Keep a heading with at least two following lines.
      L.ensure(lines.length * 16 + 30);
      L.lines(lines, MARGIN_X, 16);
      return;
    }
    case 'source': L.lines(wrapText(b.label, 'italic', 8, CONTENT_WIDTH), MARGIN_X, 11, 0.35); return;
    case 'paragraph': L.lines(wrapText(b.text, 'regular', 10.5, CONTENT_WIDTH), MARGIN_X, 14.5); L.y -= 4; return;
    case 'latex': latexBlock(L, b.latex); return;
    case 'notice': L.y -= 3; L.lines(wrapText(b.text, 'italic', 8.5, CONTENT_WIDTH - 10), MARGIN_X + 10, 11.5, 0.3, true); L.y -= 5; return;
    case 'transcript':
      for (const l of b.lines) {
        const text = l.uncertain ? `${l.text}  [?]` : l.text;
        L.lines(wrapText(text, l.kind === 'math' ? 'regular' : 'mono', 9.5, CONTENT_WIDTH - 12), MARGIN_X + 12, 13, 0.15, true);
      }
      L.y -= 4;
      return;
    case 'plot': figureBlock(L, plotAsFigure(b.plot)); return;
    case 'figure': figureBlock(L, b.figure); return;
  }
}

/** Lays out the response and writes a complete PDF. Deterministic. */
export function renderResponsePdf(response: ComposedResponse): Uint8Array {
  const L = new Layout();
  L.lines(wrapText(response.title, 'bold', 14, CONTENT_WIDTH), MARGIN_X, 18);
  L.y -= 6;
  for (const b of response.blocks) {
    renderChecked(L, b);
    if (L.truncated) break;
  }
  if (L.truncated) {
    const last = L.pages[L.pages.length - 1]!;
    last.push(`BT 0 g ${num(MARGIN_X)} ${num(BOTTOM - 14)} Td /F3 8 Tf ${pdfString('Response shortened: page limit reached.')} Tj ET`);
  }
  const n = L.pages.length;
  L.pages.forEach((ops, i) => {
    const footer = `Page ${i + 1} of ${n}  -  Interim AI response; your original notes are unchanged.`;
    ops.push(`BT 0.4 g ${num(MARGIN_X)} 24 Td /F1 7 Tf ${pdfString(footer)} Tj ET`);
    if (i > 0) ops.push(`BT 0.4 g ${num(MARGIN_X)} ${num(PAGE_HEIGHT - 26)} Td /F1 7.5 Tf ${pdfString(encodeText(response.title, 'regular').map((r) => r.bytes).join(''))} Tj ET`);
  });
  return writePdf(L.pages.map((ops) => ops.join('\n')), response.title);
}

/** Minimal PDF 1.4 writer: catalog, page tree, five standard fonts, info, pages. */
export function writePdf(contents: readonly string[], title: string, sizes?: readonly { readonly width: number; readonly height: number }[]): Uint8Array {
  const fonts: FontId[] = ['regular', 'bold', 'italic', 'mono', 'symbol'];
  const objs: string[] = [];
  const fontBase = 3, infoId = fontBase + fonts.length, firstPage = infoId + 1;
  const kids = contents.map((_, i) => `${firstPage + i * 2} 0 R`).join(' ');
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${kids}] /Count ${contents.length} >>`;
  fonts.forEach((f, k) => {
    objs[fontBase + k] = f === 'symbol'
      ? `<< /Type /Font /Subtype /Type1 /BaseFont /${FONT_NAMES[f]} >>`
      : `<< /Type /Font /Subtype /Type1 /BaseFont /${FONT_NAMES[f]} /Encoding /WinAnsiEncoding >>`;
  });
  const titleBytes = encodeText(title, 'regular').map((r) => (r.font === 'symbol' ? '?'.repeat(r.bytes.length) : r.bytes)).join('');
  objs[infoId] = `<< /Title ${pdfString(titleBytes)} /Producer (reMarkable AI Bridge interim response renderer) >>`;
  const fontDict = fonts.map((f, k) => `/${FONT_RESOURCES[f]} ${fontBase + k} 0 R`).join(' ');
  contents.forEach((c, i) => {
    const pageId = firstPage + i * 2;
    // P1e: an optional size per page (overlay pages for Agent 11); the response renderer uses the default.
    const size = sizes?.[i] ?? { width: PAGE_WIDTH, height: PAGE_HEIGHT };
    objs[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(size.width)} ${num(size.height)}] /Resources << /Font << ${fontDict} >> >> /Contents ${pageId + 1} 0 R >>`;
    objs[pageId + 1] = `<< /Length ${c.length} >>\nstream\n${c}\nendstream`;
  });

  let out = '%PDF-1.4\n%âãÏÓ\n';
  const offsets: number[] = [];
  for (let id = 1; id < objs.length; id++) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objs[id]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objs.length; id++) out += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  if (out.length > MAX_PDF_BYTES) throw new RangeError('rendered response too large');
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
