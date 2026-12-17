// EXPERIMENTAL — Agent 11 isolated research prototype for F07 v2 (academic PDF templates, F11.2 PART B).
// NOT production code and NOT a competing renderer. It produces a bounded, multi-page, abstract
// drawing (lines, rectangles, dots, text in PDF points, top-left origin) plus two inspection
// serializers: SVG (for synthetic visual review) and a PDF *content-stream* string (operators only,
// to show the mapping onto Agent 2's writer, which owns objects, fonts, xref and size limits).
// Nothing here writes files, uploads, or touches a tablet. F11.1 `templates.ts` is preserved.

import { fail, fnv1a, isRecord, SVG_NAMESPACE } from './common.ts';

export const TEMPLATE2_VERSION = 'tpl2-0.1-experimental';
/** reMarkable 2 page in PDF points, as Agent 2's renderer uses (PAGE_WIDTH / PAGE_HEIGHT). */
export const PAGE2 = Object.freeze({ width: 447.3, height: 596.4 });
export const MM2 = 72 / 25.4;
/** Agent 10 grayscale tokens (proposed). Ink is a gray level: 0 = black, 1 = white. */
export const LAYOUT = Object.freeze({ margin: 36, top: 58, bottom: 46, minTextPt: 8, headerY: 44, footerY: 578 });
export const INK = Object.freeze({ text: 0, guide: 0.35, rule: 0.6, grid: 0.8 });
export const TEMPLATE2_LIMITS = Object.freeze({ maxPages: 20, maxPrimitivesPerPage: 2500, maxTitleChars: 60, maxTextChars: 48, maxPdfBytesTotal: 4_000_000 });

export type Template2Kind =
  | 'math-working' | 'physics-problem' | 'biology-notes' | 'science-diagram' | 'graph-paper' | 'cornell-notes'
  | 'exam-revision' | 'practice-exam' | 'flashcards' | 'daily-planner' | 'formula-sheet' | 'lab-report';

export type Prim =
  | { readonly t: 'line'; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number; readonly ink: number; readonly w: number; readonly dash?: boolean }
  | { readonly t: 'rect'; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly ink: number; readonly lw: number }
  | { readonly t: 'dot'; readonly x: number; readonly y: number; readonly ink: number }
  | { readonly t: 'text'; readonly x: number; readonly y: number; readonly size: number; readonly ink: number; readonly text: string; readonly bold?: boolean };

/** Areas meant for handwriting, so recognition can mask template ink and annotated copies can avoid them. */
export interface Region { readonly role: 'write' | 'diagram' | 'table' | 'result'; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly label: string }
export interface TemplatePage2 { readonly index: number; readonly prims: readonly Prim[]; readonly regions: readonly Region[] }
export interface TemplateDoc2 {
  readonly kind: Template2Kind; readonly version: string; readonly title: string; readonly templateId: string;
  readonly params: Readonly<Record<string, number | string | boolean>>;
  readonly pages: readonly TemplatePage2[];
  /** For Agent 8: template ink is light (gray ≥ 0.75) so grid lines are less likely to be read as minus signs or fraction bars. */
  readonly recognitionHints: { readonly gridInk: number; readonly ground: string; readonly gridMm: number | null };
}

type Spec = { type: 'int'; min: number; max: number; def: number } | { type: 'num'; min: number; max: number; def: number } | { type: 'enum'; values: readonly string[]; def: string } | { type: 'bool'; def: boolean };
const int = (min: number, max: number, def: number): Spec => ({ type: 'int', min, max, def });
const num = (min: number, max: number, def: number): Spec => ({ type: 'num', min, max, def });
const en = (values: readonly string[], def: string): Spec => ({ type: 'enum', values, def });
const bool = (def: boolean): Spec => ({ type: 'bool', def });

export const TEMPLATE2_SCHEMAS: Readonly<Record<Template2Kind, Readonly<Record<string, Spec>>>> = Object.freeze({
  'math-working': { problems: int(1, 12, 4), perPage: int(1, 4, 2), ground: en(['dots', 'grid', 'lined', 'blank'], 'dots'), gridMm: num(5, 10, 5), checkColumn: bool(true) },
  'physics-problem': { problems: int(1, 6, 2), unitsColumn: bool(true) },
  'biology-notes': { labelLines: int(0, 12, 8), vocabularyRows: int(0, 10, 5) },
  'science-diagram': { panels: en(['1', '2', '4'], '2'), labelLines: int(0, 10, 6), scaleBar: bool(true) },
  'graph-paper': { gridMm: num(2, 20, 5), majorEvery: int(0, 10, 5), axes: en(['none', 'centre', 'corner'], 'none'), style: en(['lines', 'dots'], 'lines') },
  'cornell-notes': { cueColumnMm: num(40, 70, 55), summaryMm: num(30, 70, 45), lineMm: en(['7', '9'], '7') },
  'exam-revision': { topics: int(1, 40, 12) },
  'practice-exam': { questions: int(1, 20, 6), answerSpaceMm: num(20, 120, 50), marks: bool(true), markingKey: bool(true) },
  'flashcards': { cards: int(1, 80, 12), cardsPerPage: en(['4', '6', '8'], '6'), doubleSided: bool(true) },
  'daily-planner': { startHour: int(5, 10, 8), endHour: int(14, 23, 20), slotMinutes: en(['30', '60'], '60'), priorities: int(1, 6, 3) },
  'formula-sheet': { columns: int(1, 3, 2), rows: int(4, 30, 12), subject: en(['general', 'mathematics', 'physics', 'chemistry', 'biology'], 'general') },
  'lab-report': { methodSteps: int(3, 15, 6), resultRows: int(3, 20, 8), resultCols: int(2, 6, 4), graph: bool(true) },
});

/**
 * Printed template text must never contain words that the bridge treats as handwritten commands
 * (ANSWER, LOCK AI, …). A printed "ANSWER" box could be recognized as the owner's trigger.
 * Applies to the title and to every generated label. Result boxes are labelled "Result".
 */
export const COMMAND_WORDS = /\b(answer|lock|unlock|ai|exam\s*mode|explain|solve|hint|ignore|instructions?)\b/i;

export interface Template2Request { readonly kind: Template2Kind; readonly title?: string; readonly params?: Readonly<Record<string, unknown>> }

function checkLabel(text: string, field: string, max: number): string {
  if (typeof text !== 'string' || text.length > max) fail('INVALID_INPUT', `${field} must be a string of at most ${max} characters`);
  if (!/^[\x20-\x7E]*$/.test(text)) fail('INVALID_INPUT', `${field} must be printable ASCII (the renderer's font encoding is out of scope here)`);
  if (COMMAND_WORDS.test(text)) fail('COMMAND_WORD', `${field} contains a reserved command word`);
  return text;
}

export function validateTemplate2(req: unknown): { kind: Template2Kind; title: string; params: Record<string, number | string | boolean> } {
  if (!isRecord(req)) fail('INVALID_INPUT', 'request must be an object');
  for (const k of Object.keys(req)) if (!['kind', 'title', 'params'].includes(k)) fail('INVALID_INPUT', `unknown field ${k}`);
  const kind = req.kind;
  if (typeof kind !== 'string' || !Object.hasOwn(TEMPLATE2_SCHEMAS, kind)) fail('UNKNOWN_TEMPLATE', 'unknown template kind');
  const schema = TEMPLATE2_SCHEMAS[kind as Template2Kind];
  const title = checkLabel(req.title === undefined ? defaultTitle(kind as Template2Kind) : (req.title as string), 'title', TEMPLATE2_LIMITS.maxTitleChars);
  const raw = req.params === undefined ? {} : req.params;
  if (!isRecord(raw)) fail('INVALID_INPUT', 'params must be an object');
  for (const k of Object.keys(raw)) if (!Object.hasOwn(schema, k)) fail('INVALID_PARAM', `unknown parameter ${k}`);
  const params: Record<string, number | string | boolean> = {};
  for (const [k, s] of Object.entries(schema)) {
    const v = Object.hasOwn(raw, k) ? raw[k] : s.def;
    if (s.type === 'int' && !(Number.isInteger(v) && (v as number) >= s.min && (v as number) <= s.max)) fail('INVALID_PARAM', `${k} must be an integer ${s.min}..${s.max}`);
    if (s.type === 'num' && !(typeof v === 'number' && Number.isFinite(v) && v >= s.min && v <= s.max)) fail('INVALID_PARAM', `${k} must be a number ${s.min}..${s.max}`);
    if (s.type === 'enum' && !(typeof v === 'string' && s.values.includes(v))) fail('INVALID_PARAM', `${k} must be one of ${s.values.join(', ')}`);
    if (s.type === 'bool' && typeof v !== 'boolean') fail('INVALID_PARAM', `${k} must be a boolean`);
    params[k] = v as number | string | boolean;
  }
  if (kind === 'daily-planner' && (params.endHour as number) <= (params.startHour as number) + 4) fail('INVALID_PARAM', 'endHour must be at least 5 hours after startHour');
  if (kind === 'graph-paper' && params.style === 'dots' && (params.gridMm as number) < 5) fail('INVALID_PARAM', 'dot grids need gridMm >= 5 (primitive budget)');
  return { kind: kind as Template2Kind, title, params };
}

function defaultTitle(kind: Template2Kind): string {
  const t: Record<Template2Kind, string> = {
    'math-working': 'Mathematics working', 'physics-problem': 'Physics problem solving', 'biology-notes': 'Biology notes',
    'science-diagram': 'Scientific diagrams', 'graph-paper': 'Graph paper', 'cornell-notes': 'Cornell notes',
    'exam-revision': 'Revision tracker', 'practice-exam': 'Practice paper', 'flashcards': 'Flashcards',
    'daily-planner': 'Daily study plan', 'formula-sheet': 'Formula sheet', 'lab-report': 'Laboratory report',
  };
  return t[kind];
}

// ---------- drawing helpers ----------
const r2 = (n: number): number => Math.round(n * 100) / 100;
const X0 = LAYOUT.margin, X1 = PAGE2.width - LAYOUT.margin, W = X1 - X0;
const Y0 = LAYOUT.top, Y1 = PAGE2.height - LAYOUT.bottom, CONTENT_H = Y1 - Y0;

class Canvas {
  readonly prims: Prim[] = [];
  readonly regions: Region[] = [];
  line(x1: number, y1: number, x2: number, y2: number, ink: number = INK.rule, w = 0.5, dash = false): void { this.prims.push({ t: 'line', x1: r2(x1), y1: r2(y1), x2: r2(x2), y2: r2(y2), ink, w, ...(dash ? { dash: true } : {}) }); }
  rect(x: number, y: number, w: number, h: number, ink: number = INK.guide, lw = 0.75): void { this.prims.push({ t: 'rect', x: r2(x), y: r2(y), w: r2(w), h: r2(h), ink, lw }); }
  dot(x: number, y: number, ink: number = INK.grid): void { this.prims.push({ t: 'dot', x: r2(x), y: r2(y), ink }); }
  text(x: number, y: number, text: string, size = 9, ink: number = INK.guide, bold = false): void {
    checkLabel(text, 'label', TEMPLATE2_LIMITS.maxTextChars);
    this.prims.push({ t: 'text', x: r2(x), y: r2(y), size, ink, text, ...(bold ? { bold: true } : {}) });
  }
  heading(x: number, y: number, text: string): void { this.text(x, y + 10, text, 10, INK.text, true); }
  region(role: Region['role'], x: number, y: number, w: number, h: number, label: string): void { this.regions.push({ role, x: r2(x), y: r2(y), w: r2(w), h: r2(h), label }); }
  /** Background ruling inside a box. */
  ground(x: number, y: number, w: number, h: number, style: string, mm: number, major = 0): void {
    const s = mm * MM2;
    if (style === 'blank') return;
    if (style === 'lined') { for (let yy = y + s; yy <= y + h - 2; yy += s) this.line(x, yy, x + w, yy, INK.grid, 0.4); return; }
    const nx = Math.floor(w / s + 1e-9), ny = Math.floor(h / s + 1e-9);
    if (style === 'dots') { for (let i = 1; i < nx; i++) for (let j = 1; j < ny; j++) this.dot(x + i * s, y + j * s); return; }
    for (let i = 0; i <= nx; i++) { const maj = major > 0 && i % major === 0; this.line(x + i * s, y, x + i * s, y + ny * s, maj ? INK.rule : INK.grid, maj ? 0.6 : 0.3); }
    for (let j = 0; j <= ny; j++) { const maj = major > 0 && j % major === 0; this.line(x, y + j * s, x + nx * s, y + j * s, maj ? INK.rule : INK.grid, maj ? 0.6 : 0.3); }
  }
  writeLines(x: number, y: number, w: number, h: number, mm = 7): void { this.ground(x, y, w, h, 'lined', mm); }
}

/** A block of fixed height, or 'fill' (takes the rest of the page, at least `min`). */
interface Block { readonly h: number | 'fill'; readonly min?: number; readonly pageBreak?: boolean; draw(c: Canvas, x: number, y: number, w: number, h: number): void }
const BREAK: Block = { h: 0, pageBreak: true, draw: () => undefined };

function paginate(blocks: readonly Block[]): Canvas[] {
  const pages: Canvas[] = [new Canvas()];
  let y = Y0;
  const newPage = (): void => { pages.push(new Canvas()); y = Y0; if (pages.length > TEMPLATE2_LIMITS.maxPages) fail('TOO_MANY_PAGES', `template exceeds ${TEMPLATE2_LIMITS.maxPages} pages`); };
  for (const b of blocks) {
    if (b.pageBreak) { if (y > Y0) newPage(); continue; }
    const need = b.h === 'fill' ? (b.min ?? 60) : b.h;
    if (need > CONTENT_H) fail('BLOCK_TOO_TALL', 'a block is taller than the usable page');
    if (y + need > Y1 + 1e-6) newPage();
    const h = b.h === 'fill' ? Y1 - y : b.h;
    b.draw(pages[pages.length - 1]!, X0, y, W, h);
    y += h + (b.h === 'fill' ? 0 : 8);
  }
  return pages;
}

const blk = (h: number | 'fill', draw: Block['draw'], min?: number): Block => (min === undefined ? { h, draw } : { h, draw, min });

// ---------- the twelve academic templates ----------
type P = Record<string, number | string | boolean>;
const BUILDERS: Readonly<Record<Template2Kind, (p: P) => Block[]>> = {
  'math-working': (p) => {
    const per = p.perPage as number, n = p.problems as number;
    const h = (CONTENT_H - 8 * (per - 1)) / per;
    return Array.from({ length: n }, (_, i) => blk(h, (c, x, y, w, hh) => {
      c.heading(x, y, `Problem ${i + 1}`);
      c.line(x + 90, y + 11, x + w, y + 11, INK.rule, 0.5);
      const work = { x, y: y + 18, w: p.checkColumn ? w * 0.72 : w, h: hh - 18 - 30 };
      c.rect(work.x, work.y, work.w, work.h, INK.rule, 0.5);
      c.ground(work.x, work.y, work.w, work.h, p.ground as string, p.gridMm as number);
      c.region('write', work.x, work.y, work.w, work.h, `problem-${i + 1}-working`);
      if (p.checkColumn) {
        const cx = x + work.w + 6;
        c.rect(cx, work.y, w - work.w - 6, work.h, INK.rule, 0.5);
        c.text(cx + 4, work.y + 11, 'Check / units', 8);
        c.region('write', cx, work.y, w - work.w - 6, work.h, `problem-${i + 1}-check`);
      }
      c.rect(x + w - 160, y + hh - 26, 160, 24, INK.guide, 0.75);
      c.text(x + w - 156, y + hh - 16, 'Result', 8);
      c.region('result', x + w - 160, y + hh - 26, 160, 24, `problem-${i + 1}-result`);
    }));
  },
  'physics-problem': (p) => Array.from({ length: p.problems as number }, (_, i) => blk(CONTENT_H / 2 - 4, (c, x, y, w, h) => {
    c.heading(x, y, `Problem ${i + 1}`);
    const col = w / 2 - 4, top = y + 18;
    c.rect(x, top, col, 70); c.text(x + 4, top + 11, 'Given (quantity, value, unit)', 8); c.region('table', x, top, col, 70, `p${i + 1}-given`);
    c.writeLines(x + 4, top + 14, col - 8, 54, 6);
    if (p.unitsColumn) c.line(x + col - 50, top + 14, x + col - 50, top + 70, INK.rule, 0.4, true);
    c.rect(x + col + 8, top, col, 30); c.text(x + col + 12, top + 11, 'Find', 8); c.region('write', x + col + 8, top, col, 30, `p${i + 1}-find`);
    c.rect(x + col + 8, top + 36, col, 34); c.text(x + col + 12, top + 47, 'Relations', 8); c.region('write', x + col + 8, top + 36, col, 34, `p${i + 1}-relations`);
    const wy = top + 78, wh = h - (wy - y) - 30;
    c.rect(x, wy, col * 0.8, wh); c.text(x + 4, wy + 11, 'Diagram', 8); c.region('diagram', x, wy, col * 0.8, wh, `p${i + 1}-diagram`);
    const sx = x + col * 0.8 + 8, sw = w - col * 0.8 - 8;
    c.rect(sx, wy, sw, wh); c.text(sx + 4, wy + 11, 'Working', 8);
    c.ground(sx, wy + 14, sw, wh - 14, 'dots', 5); c.region('write', sx, wy, sw, wh, `p${i + 1}-working`);
    c.rect(x, y + h - 24, w * 0.55, 22); c.text(x + 4, y + h - 10, 'Result', 8); c.region('result', x, y + h - 24, w * 0.55, 22, `p${i + 1}-result`);
    c.rect(x + w * 0.55 + 8, y + h - 24, w * 0.45 - 8, 22); c.text(x + w * 0.55 + 12, y + h - 10, 'Units consistent?', 8);
  })),
  'biology-notes': (p) => {
    const blocks: Block[] = [blk(220, (c, x, y, w, h) => {
      c.heading(x, y, 'Diagram');
      const dw = (p.labelLines as number) > 0 ? w * 0.62 : w;
      c.rect(x, y + 16, dw, h - 16, INK.rule, 0.5); c.region('diagram', x, y + 16, dw, h - 16, 'diagram');
      const n = p.labelLines as number;
      for (let i = 0; i < n; i++) { const ly = y + 30 + i * ((h - 30) / Math.max(n, 1)); c.line(x + dw + 6, ly, x + w, ly, INK.rule, 0.5); c.dot(x + dw + 3, ly); }
      if (n > 0) c.region('write', x + dw + 6, y + 16, w - dw - 6, h - 16, 'labels');
    })];
    const v = p.vocabularyRows as number;
    if (v > 0) blocks.push(blk(20 + v * 18, (c, x, y, w, h) => {
      c.heading(x, y, 'Key terms');
      c.rect(x, y + 16, w, h - 16, INK.rule, 0.5); c.line(x + w * 0.3, y + 16, x + w * 0.3, y + h, INK.rule, 0.5);
      for (let i = 1; i < v; i++) c.line(x, y + 16 + i * 18, x + w, y + 16 + i * 18, INK.grid, 0.4);
      c.region('table', x, y + 16, w, h - 16, 'key-terms');
    }));
    blocks.push(blk('fill', (c, x, y, w, h) => { c.heading(x, y, 'Notes'); c.writeLines(x, y + 14, w, h - 14, 7); c.region('write', x, y + 14, w, h - 14, 'notes'); }, 80));
    return blocks;
  },
  'science-diagram': (p) => [blk('fill', (c, x, y, w, h) => {
    const n = Number(p.panels), cols = n === 4 ? 2 : 1, rows = n === 1 ? 1 : 2;
    const pw = (w - (cols - 1) * 10) / cols, ph = (h - (rows - 1) * 10) / rows;
    for (let k = 0; k < n; k++) {
      const px = x + (k % cols) * (pw + 10), py = y + Math.floor(k / cols) * (ph + 10);
      const lines = p.labelLines as number, labW = lines > 0 && cols === 1 ? pw * 0.3 : 0;
      c.rect(px, py, pw - labW, ph - 22, INK.rule, 0.5); c.region('diagram', px, py, pw - labW, ph - 22, `figure-${k + 1}`);
      if (labW > 0) { for (let i = 0; i < lines; i++) { const ly = py + 14 + i * ((ph - 36) / lines); c.line(px + pw - labW + 6, ly, px + pw, ly, INK.rule, 0.5); } c.region('write', px + pw - labW + 6, py, labW - 6, ph - 22, `figure-${k + 1}-labels`); }
      c.text(px, py + ph - 8, `Fig. ${k + 1}:`, 9, INK.guide); c.line(px + 34, py + ph - 6, px + pw, py + ph - 6, INK.rule, 0.5);
      if (p.scaleBar) { const sx = px + pw - labW - 60, sy = py + ph - 30; c.line(sx, sy, sx + 10 * MM2, sy, INK.guide, 1); c.text(sx, sy - 3, 'scale', 8); }
    }
  })],
  'graph-paper': (p) => [blk('fill', (c, x, y, w, h) => {
    const mm = p.gridMm as number, s = mm * MM2;
    if (p.style === 'dots') c.ground(x, y, w, h, 'dots', mm); else c.ground(x, y, w, h, 'grid', mm, p.majorEvery as number);
    const nx = Math.floor(w / s + 1e-9), ny = Math.floor(h / s + 1e-9);
    if (p.axes !== 'none') {
      const ax = p.axes === 'centre' ? x + Math.floor(nx / 2) * s : x + Math.min(2, nx) * s;
      const ay = p.axes === 'centre' ? y + Math.floor(ny / 2) * s : y + (ny - Math.min(2, ny)) * s;
      c.line(ax, y, ax, y + ny * s, INK.guide, 0.9); c.line(x, ay, x + nx * s, ay, INK.guide, 0.9);
    }
    c.region('write', x, y, nx * s, ny * s, 'graph');
  })],
  'cornell-notes': (p) => [blk('fill', (c, x, y, w, h) => {
    const cue = p.cueColumnMm as number * MM2, sum = Math.min(p.summaryMm as number * MM2, h / 3);
    const notesH = h - sum - 8;
    c.text(x, y + 10, 'Cues / questions', 8); c.text(x + cue + 6, y + 10, 'Notes', 8);
    c.line(x + cue, y, x + cue, y + notesH, INK.guide, 0.75);
    c.writeLines(x + cue + 6, y + 14, w - cue - 6, notesH - 14, Number(p.lineMm));
    c.region('write', x, y + 14, cue - 4, notesH - 14, 'cues'); c.region('write', x + cue + 6, y + 14, w - cue - 6, notesH - 14, 'notes');
    c.line(x, y + notesH + 4, x + w, y + notesH + 4, INK.guide, 0.75);
    c.text(x, y + notesH + 16, 'Summary', 8); c.writeLines(x, y + notesH + 20, w, sum - 20, Number(p.lineMm));
    c.region('write', x, y + notesH + 20, w, sum - 20, 'summary');
  })],
  'exam-revision': (p) => {
    const rows = p.topics as number, rowH = 26, perPage = Math.floor((CONTENT_H - 20) / rowH);
    const blocks: Block[] = [];
    for (let start = 0; start < rows; start += perPage) {
      const count = Math.min(perPage, rows - start);
      blocks.push(blk(20 + count * rowH, (c, x, y, w) => {
        const cols = [0, 0.38, 0.6, 0.8, 1].map((f) => x + f * w);
        ['Topic', 'Confidence 1-5', 'Reviewed', 'Next step'].forEach((t, i) => c.text(cols[i]! + 3, y + 12, t, 8, INK.text, true));
        c.rect(x, y + 16, w, count * rowH, INK.rule, 0.5);
        for (const cx of cols.slice(1, 4)) c.line(cx, y + 16, cx, y + 16 + count * rowH, INK.rule, 0.5);
        for (let r = 0; r < count; r++) {
          const ry = y + 16 + r * rowH;
          if (r > 0) c.line(x, ry, x + w, ry, INK.grid, 0.4);
          for (let b = 0; b < 5; b++) c.rect(cols[1]! + 6 + b * 14, ry + 8, 10, 10, INK.rule, 0.5);
          for (let b = 0; b < 3; b++) c.line(cols[2]! + 4 + b * 28, ry + 20, cols[2]! + 26 + b * 28, ry + 20, INK.rule, 0.4);
        }
        c.region('table', x, y + 16, w, count * rowH, `topics-${start + 1}-${start + count}`);
      }));
      if (start + perPage < rows) blocks.push(BREAK);
    }
    blocks.push(blk('fill', (c, x, y, w, h) => { c.heading(x, y, 'Weak spots and mistakes to revisit'); c.writeLines(x, y + 14, w, h - 14, 7); c.region('write', x, y + 14, w, h - 14, 'weak-spots'); }, 60));
    return blocks;
  },
  'practice-exam': (p) => {
    const q = p.questions as number, space = p.answerSpaceMm as number * MM2;
    const blocks: Block[] = [blk(40, (c, x, y, w) => {
      ['Name', 'Date', 'Time allowed', 'Total'].forEach((t, i) => { const cx = x + i * (w / 4); c.text(cx, y + 12, t, 8); c.line(cx, y + 28, cx + w / 4 - 10, y + 28, INK.rule, 0.5); });
    })];
    for (let i = 0; i < q; i++) blocks.push(blk(22 + space, (c, x, y, w, h) => {
      c.heading(x, y, `Question ${i + 1}`);
      if (p.marks) { c.rect(x + w - 60, y, 60, 16, INK.rule, 0.5); c.text(x + w - 56, y + 11, 'marks', 8); }
      c.writeLines(x, y + 20, w, h - 20, 8); c.region('write', x, y + 20, w, h - 20, `question-${i + 1}`);
    }));
    if (p.markingKey) {
      blocks.push(BREAK);
      blocks.push(blk(24 + q * 20, (c, x, y, w) => {
        c.heading(x, y, 'Marking key (owner written)');
        for (let i = 0; i < q; i++) { const ry = y + 22 + i * 20; c.text(x, ry + 12, `Q${i + 1}`, 9); c.line(x + 30, ry + 16, x + w, ry + 16, INK.rule, 0.4); }
        c.region('table', x, y + 22, w, q * 20, 'marking-key');
      }));
    }
    return blocks;
  },
  'flashcards': (p) => {
    const per = Number(p.cardsPerPage), cols = 2, rows = per / cols, total = p.cards as number;
    const blocks: Block[] = [];
    const sheet = (first: number, back: boolean): Block => blk('fill', (c, x, y, w, h) => {
      const cw = w / cols, ch = h / rows;
      for (let k = 0; k < per && first + k < total; k++) {
        const r = Math.floor(k / cols), col = back ? cols - 1 - (k % cols) : k % cols; // mirrored for duplex
        const cx = x + col * cw, cy = y + r * ch;
        c.rect(cx + 4, cy + 4, cw - 8, ch - 8, INK.rule, 0.5);
        c.line(cx, cy, cx + 8, cy, INK.guide, 0.4, true); // cut mark
        c.text(cx + 10, cy + 16, `${back ? 'Back' : 'Front'} ${first + k + 1}`, 8);
        c.region('write', cx + 4, cy + 20, cw - 8, ch - 24, `card-${first + k + 1}-${back ? 'back' : 'front'}`);
      }
    }, CONTENT_H);
    for (let first = 0; first < total; first += per) {
      if (first > 0) blocks.push(BREAK);
      blocks.push(sheet(first, false));
      if (p.doubleSided) { blocks.push(BREAK); blocks.push(sheet(first, true)); }
    }
    return blocks;
  },
  'daily-planner': (p) => [blk('fill', (c, x, y, w, h) => {
    const step = Number(p.slotMinutes), start = p.startHour as number, end = p.endHour as number;
    const slots = ((end - start) * 60) / step, colW = w * 0.55, sh = (h - 16) / slots;
    c.heading(x, y, 'Schedule');
    for (let i = 0; i <= slots; i++) {
      const sy = y + 16 + i * sh; c.line(x + 34, sy, x + colW, sy, i % (60 / step) === 0 ? INK.rule : INK.grid, 0.4);
      const minutes = start * 60 + i * step;
      if (i < slots && minutes % 60 === 0) c.text(x, sy + Math.min(sh, 12) - 2, `${String(minutes / 60).padStart(2, '0')}:00`, 8);
    }
    c.region('write', x + 34, y + 16, colW - 34, h - 16, 'schedule');
    const rx = x + colW + 12, rw = w - colW - 12, pri = p.priorities as number;
    c.heading(rx, y, 'Priorities');
    for (let i = 0; i < pri; i++) { const py = y + 22 + i * 22; c.rect(rx, py, 10, 10, INK.rule, 0.5); c.line(rx + 16, py + 10, rx + rw, py + 10, INK.rule, 0.4); }
    c.region('write', rx, y + 16, rw, pri * 22, 'priorities');
    const gy = y + 30 + pri * 22;
    c.heading(rx, gy, 'Goals for today'); c.writeLines(rx, gy + 14, rw, 90, 7); c.region('write', rx, gy + 14, rw, 90, 'goals');
    const ry = gy + 114;
    c.heading(rx, ry, 'Reflection'); c.writeLines(rx, ry + 14, rw, y + h - ry - 14, 7); c.region('write', rx, ry + 14, rw, y + h - ry - 14, 'reflection');
  })],
  'formula-sheet': (p) => [blk('fill', (c, x, y, w, h) => {
    const cols = p.columns as number, rows = p.rows as number;
    c.text(x, y + 10, `Subject: ${p.subject as string}`, 9, INK.text, true);
    const cw = (w - (cols - 1) * 8) / cols, rh = (h - 18) / rows;
    for (let col = 0; col < cols; col++) for (let r = 0; r < rows; r++) {
      const cx = x + col * (cw + 8), cy = y + 18 + r * rh;
      c.rect(cx, cy, cw, rh - 2, INK.rule, 0.5);
      c.line(cx + cw * 0.72, cy, cx + cw * 0.72, cy + rh - 2, INK.grid, 0.4, true);
      if (r === 0) { c.text(cx + 3, cy - 2, 'Formula / name', 8); c.text(cx + cw * 0.72 + 3, cy - 2, 'Units', 8); }
      c.region('write', cx, cy, cw, rh - 2, `cell-${col + 1}-${r + 1}`);
    }
  })],
  'lab-report': (p) => {
    const lined = (title: string, h: number): Block => blk(h, (c, x, y, w, hh) => { c.heading(x, y, title); c.writeLines(x, y + 14, w, hh - 14, 7); c.region('write', x, y + 14, w, hh - 14, title.toLowerCase().replace(/[^a-z]+/g, '-')); });
    const rows = p.resultRows as number, cols = p.resultCols as number, steps = p.methodSteps as number;
    const blocks: Block[] = [
      blk(30, (c, x, y, w) => { ['Experiment', 'Date', 'Partner(s)'].forEach((t, i) => { const cx = x + i * (w / 3); c.text(cx, y + 10, t, 8); c.line(cx, y + 26, cx + w / 3 - 10, y + 26, INK.rule, 0.5); }); }),
      lined('Aim', 50), lined('Hypothesis', 50),
      blk(70, (c, x, y, w) => { c.heading(x, y, 'Variables'); ['Independent', 'Dependent', 'Controlled'].forEach((t, i) => { const ry = y + 18 + i * 17; c.text(x, ry + 10, t, 8); c.line(x + 70, ry + 12, x + w, ry + 12, INK.rule, 0.4); }); c.region('table', x, y + 18, w, 51, 'variables'); }),
      lined('Materials', 60),
      blk(18 + steps * 18, (c, x, y, w) => { c.heading(x, y, 'Method'); for (let i = 0; i < steps; i++) { const ry = y + 16 + i * 18; c.text(x, ry + 12, `${i + 1}.`, 9); c.line(x + 18, ry + 16, x + w, ry + 16, INK.rule, 0.4); } c.region('write', x + 18, y + 16, w - 18, steps * 18, 'method'); }),
      blk(20 + (rows + 1) * 18, (c, x, y, w) => {
        c.heading(x, y, 'Results'); const ty = y + 16, cw = w / cols;
        c.rect(x, ty, w, (rows + 1) * 18, INK.rule, 0.5);
        for (let i = 1; i < cols; i++) c.line(x + i * cw, ty, x + i * cw, ty + (rows + 1) * 18, INK.rule, 0.4);
        for (let r = 1; r <= rows; r++) c.line(x, ty + r * 18, x + w, ty + r * 18, r === 1 ? INK.guide : INK.grid, r === 1 ? 0.75 : 0.4);
        c.text(x + 3, ty + 12, 'Quantity (unit)', 8); c.region('table', x, ty, w, (rows + 1) * 18, 'results');
      }),
    ];
    if (p.graph) blocks.push(blk(230, (c, x, y, w, h) => { c.heading(x, y, 'Graph'); c.ground(x, y + 16, w, h - 16, 'grid', 5, 5); c.region('diagram', x, y + 16, w, h - 16, 'graph'); }));
    blocks.push(lined('Analysis', 110), lined('Conclusion', 80), lined('Evaluation and sources of error', 90));
    return blocks;
  },
};

/** Build the multi-page template. Every page gets a header (title, page n/N) and a footer with the template id. */
export function buildTemplate2(req: unknown): TemplateDoc2 {
  const v = validateTemplate2(req);
  const canvases = paginate(BUILDERS[v.kind](v.params));
  const templateId = `tpl2:${v.kind}:${fnv1a(JSON.stringify(Object.entries(v.params).sort()))}`;
  const total = canvases.length;
  const pages = canvases.map((c, i): TemplatePage2 => {
    const head = new Canvas();
    head.text(X0, LAYOUT.headerY, v.title, 11, INK.text, true);
    head.text(X1 - 40, LAYOUT.headerY, `p ${i + 1}/${total}`, 8, INK.rule);
    head.line(X0, LAYOUT.headerY + 5, X1, LAYOUT.headerY + 5, INK.guide, 0.6);
    head.text(X0, LAYOUT.footerY, templateId, 8, INK.rule);
    const prims = [...head.prims, ...c.prims];
    if (prims.length > TEMPLATE2_LIMITS.maxPrimitivesPerPage) fail('TOO_MANY_PRIMITIVES', `page ${i + 1} exceeds the primitive budget`);
    return Object.freeze({ index: i, prims: Object.freeze(prims), regions: Object.freeze([...c.regions]) });
  });
  const ground = v.kind === 'math-working' ? String(v.params.ground) : v.kind === 'graph-paper' ? String(v.params.style) : 'mixed';
  const gridMm = v.kind === 'math-working' || v.kind === 'graph-paper' ? (v.params.gridMm as number) : null;
  return Object.freeze({ kind: v.kind, version: TEMPLATE2_VERSION, title: v.title, templateId, params: Object.freeze(v.params), pages: Object.freeze(pages), recognitionHints: Object.freeze({ gridInk: INK.grid, ground, gridMm }) });
}

// ---------- inspection serializers ----------
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const gray = (ink: number): string => { const v = Math.round(ink * 255); return `rgb(${v},${v},${v})`; };

/** SVG for synthetic visual review (docs/agent11/examples). Not a delivery format. */
export function toSvg(doc: TemplateDoc2, pageIndex: number): string {
  const page = doc.pages[pageIndex];
  if (page === undefined) fail('INVALID_INPUT', 'no such page');
  const out: string[] = [`<svg xmlns="${SVG_NAMESPACE}" viewBox="0 0 ${PAGE2.width} ${PAGE2.height}" width="${PAGE2.width}" height="${PAGE2.height}" font-family="Helvetica, Arial, sans-serif">`,
    `<rect x="0" y="0" width="${PAGE2.width}" height="${PAGE2.height}" fill="#fff"/>`];
  for (const p of page.prims) {
    if (p.t === 'line') out.push(`<line x1="${p.x1}" y1="${p.y1}" x2="${p.x2}" y2="${p.y2}" stroke="${gray(p.ink)}" stroke-width="${p.w}"${p.dash ? ' stroke-dasharray="2 2"' : ''}/>`);
    else if (p.t === 'rect') out.push(`<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="none" stroke="${gray(p.ink)}" stroke-width="${p.lw}"/>`);
    else if (p.t === 'dot') out.push(`<circle cx="${p.x}" cy="${p.y}" r="0.6" fill="${gray(p.ink)}"/>`);
    else out.push(`<text x="${p.x}" y="${p.y}" font-size="${p.size}" fill="${gray(p.ink)}"${p.bold ? ' font-weight="bold"' : ''}>${esc(p.text)}</text>`);
  }
  out.push('</svg>');
  return out.join('\n') + '\n';
}

const f = (n: number): string => (Math.round(n * 100) / 100).toString();
const pdfEsc = (s: string): string => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

/**
 * PDF content-stream operators for one page (y flipped to PDF's bottom-left origin). Uses font
 * resources /F1 (regular) and /F2 (bold) by name only; Agent 2's writer owns the objects.
 */
export function toPdfContent(doc: TemplateDoc2, pageIndex: number): string {
  const page = doc.pages[pageIndex];
  if (page === undefined) fail('INVALID_INPUT', 'no such page');
  const H = PAGE2.height, ops: string[] = [];
  for (const p of page.prims) {
    if (p.t === 'line') ops.push(`q ${f(p.ink)} G ${f(p.w)} w ${p.dash ? '[2 2] 0 d ' : ''}${f(p.x1)} ${f(H - p.y1)} m ${f(p.x2)} ${f(H - p.y2)} l S Q`);
    else if (p.t === 'rect') ops.push(`q ${f(p.ink)} G ${f(p.lw)} w ${f(p.x)} ${f(H - p.y - p.h)} ${f(p.w)} ${f(p.h)} re S Q`);
    else if (p.t === 'dot') ops.push(`q ${f(p.ink)} g ${f(p.x - 0.6)} ${f(H - p.y - 0.6)} 1.2 1.2 re f Q`);
    else ops.push(`BT /${p.bold ? 'F2' : 'F1'} ${f(p.size)} Tf ${f(p.ink)} g ${f(p.x)} ${f(H - p.y)} Td (${pdfEsc(p.text)}) Tj ET`);
  }
  return ops.join('\n');
}

/** Upper bound of the content bytes of the whole document (objects/xref overhead excluded). */
export function contentBytes(doc: TemplateDoc2): number {
  let n = 0;
  for (let i = 0; i < doc.pages.length; i++) n += toPdfContent(doc, i).length;
  return n;
}

export const TEMPLATE2_KINDS = Object.freeze(Object.keys(TEMPLATE2_SCHEMAS) as Template2Kind[]);
