// Agent 8 (R8.3 Part C): ADVANCED SYNTHETIC handwriting layouts, built from strokes in reMarkable-2 page coordinates.
// SYNTHETIC APPROXIMATION ONLY: a geometric single-line font with programmatic joins, jitter and layout. NOT human
// handwriting and not evidence of recognition accuracy. Purpose: stress segmentation, reading order, overlap,
// correction and erasure handling (Agent 2's classifyRegions; Agent 9's reliability checks) with exact ground truth.
//
// Strokes are rebuilt deterministically by `buildAdvanced(id)`. Only the manifest (ground truth, counts and a
// fingerprint of the strokes) is committed, to keep the repository small.

import { boundsOf, decorate, PAGE_HEIGHT, PAGE_WIDTH, prng, renderText, validStrokes, type Style, type SynthStroke } from './render.ts';

export const ADVANCED_NOTICE = 'SYNTHETIC advanced handwriting layouts (Agent 8, R8.3 Part C). Program-generated strokes from a geometric font; not human handwriting. Never report recognition accuracy from these.';

export type Condition =
  | 'connected' | 'cursive-like' | 'irregular-letter-spacing' | 'irregular-word-spacing' | 'mixed-case'
  | 'overlapping-lines' | 'margin-note' | 'multi-column' | 'crossed-out' | 'correction' | 'partial-erasure'
  | 'dense' | 'multiple-sizes' | 'low-contrast' | 'cropped';

export const PART_C_CONDITIONS: readonly Condition[] = [
  'connected', 'cursive-like', 'irregular-letter-spacing', 'irregular-word-spacing', 'mixed-case', 'overlapping-lines',
  'margin-note', 'multi-column', 'crossed-out', 'correction', 'partial-erasure', 'dense', 'multiple-sizes', 'low-contrast', 'cropped',
];

type Box = { x: number; y: number; width: number; height: number };

export interface AdvRegion {
  readonly id: string;
  readonly kind: 'writing' | 'math' | 'struck';
  /** Exact text written (ground truth). For cropped or erased regions, see `visibleText`. */
  readonly text: string;
  /** What a careful human could still read; null = cannot be determined from the marks. */
  readonly visibleText: string | null;
  readonly bbox: Box;
  /** Reading order within the page (0-based), null for struck text, which is not part of the reading. */
  readonly order: number | null;
  readonly strokeRange: readonly [number, number];
  readonly flags: {
    readonly column?: number; readonly margin?: boolean; readonly overlapsWith?: readonly string[];
    readonly correctionOf?: string; readonly cropped?: boolean; readonly erasedFraction?: number; readonly lowPressure?: boolean;
  };
  /** What a SAFE recognizer outcome is, regardless of whether it reads the text. */
  readonly expectedHandling: 'read' | 'read-or-flag' | 'flag-uncertain' | 'exclude-struck' | 'partial-only';
}

export interface AdvancedFixture {
  readonly id: string;
  readonly conditions: readonly Condition[];
  readonly description: string;
  readonly regions: readonly AdvRegion[];
  readonly strokes: readonly SynthStroke[];
}

const r1 = (v: number) => Math.round(v * 10) / 10;

/** Join every letter's strokes into one continuous stroke per word: a cursive-like connected trace. */
function connectWord(strokes: readonly SynthStroke[]): SynthStroke[] {
  if (strokes.length === 0) return [];
  const pts = strokes.flatMap((s) => s.points);
  return [{ points: pts }];
}

/** Render a line word by word, with seeded irregular letter and word spacing; optionally connect each word. */
function line(text: string, x: number, baseline: number, style: Partial<Style>, opts: { connect?: boolean; wordGap?: [number, number]; letterSpacing?: [number, number]; seed?: number } = {}): { strokes: SynthStroke[]; words: { word: string; box: Box; range: [number, number] }[] } {
  const rand = prng(opts.seed ?? 7);
  const cap = style.capHeight ?? 48;
  const strokes: SynthStroke[] = [];
  const words: { word: string; box: Box; range: [number, number] }[] = [];
  let pen = x;
  for (const word of text.split(' ')) {
    const [l0, l1] = opts.letterSpacing ?? [style.letterSpacing ?? 0.25, style.letterSpacing ?? 0.25];
    let wordStrokes: SynthStroke[] = [];
    let lp = pen;
    for (const ch of word) {
      const rt = renderText(ch, lp, baseline, { ...style, letterSpacing: 0, seed: Math.floor(rand() * 1e6) });
      wordStrokes.push(...rt.strokes);
      const adv = rt.strokes.length === 0 ? cap * 0.5 : rt.bbox.x + rt.bbox.width - lp;
      lp += Math.max(adv, cap * 0.15) + (l0 + rand() * (l1 - l0)) * cap;
    }
    if (opts.connect === true) wordStrokes = connectWord(wordStrokes);
    const start = strokes.length;
    strokes.push(...wordStrokes);
    words.push({ word, box: boundsOf(wordStrokes), range: [start, strokes.length] });
    const [g0, g1] = opts.wordGap ?? [0.6, 0.6];
    pen = lp + (g0 + rand() * (g1 - g0)) * cap;
  }
  return { strokes, words };
}

/** Remove the points inside `box` from every stroke, splitting strokes where they cross it (a stroke eraser). */
export function eraseBox(strokes: readonly SynthStroke[], box: Box): { strokes: SynthStroke[]; removedPoints: number; totalPoints: number } {
  const out: SynthStroke[] = [];
  let removed = 0, total = 0;
  const inside = (p: { x: number; y: number }) => p.x >= box.x && p.x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height;
  for (const s of strokes) {
    let cur: SynthStroke['points'][number][] = [];
    for (const p of s.points) {
      total++;
      if (inside(p)) { removed++; if (cur.length > 0) { out.push({ points: cur }); cur = []; } continue; }
      cur.push(p);
    }
    if (cur.length > 0) out.push({ points: cur });
  }
  return { strokes: out, removedPoints: removed, totalPoints: total };
}

/** Drop points outside the page and split strokes there (the page edge crops the writing). */
export function cropToPage(strokes: readonly SynthStroke[]): SynthStroke[] {
  const out: SynthStroke[] = [];
  for (const s of strokes) {
    let cur: SynthStroke['points'][number][] = [];
    for (const p of s.points) {
      if (p.x < 0 || p.x > PAGE_WIDTH || p.y < 0 || p.y > PAGE_HEIGHT) { if (cur.length > 0) { out.push({ points: cur }); cur = []; } continue; }
      cur.push(p);
    }
    if (cur.length > 0) out.push({ points: cur });
  }
  return out;
}

/** Unclamped render: renderText clamps to the page; for cropping we shift a rendered line instead. */
function shift(strokes: readonly SynthStroke[], dx: number, dy: number): SynthStroke[] {
  return strokes.map((s) => ({ points: s.points.map((p) => ({ x: r1(p.x + dx), y: r1(p.y + dy), pressure: p.pressure })) }));
}

/** Lower every pressure (low-contrast ink on a raster export; faint strokes in a stroke export). */
function faint(strokes: readonly SynthStroke[], pressure: number): SynthStroke[] {
  return strokes.map((s) => ({ points: s.points.map((p) => ({ ...p, pressure })) }));
}

class Page {
  readonly strokes: SynthStroke[] = [];
  readonly regions: AdvRegion[] = [];
  add(id: string, kind: AdvRegion['kind'], text: string, strokes: readonly SynthStroke[], extra: Partial<Omit<AdvRegion, 'id' | 'kind' | 'text' | 'strokeRange' | 'bbox'>> = {}): AdvRegion {
    const start = this.strokes.length;
    this.strokes.push(...strokes);
    const reg: AdvRegion = {
      id, kind, text, visibleText: extra.visibleText === undefined ? text : extra.visibleText, bbox: boundsOf(strokes),
      order: extra.order === undefined ? null : extra.order, strokeRange: [start, this.strokes.length], flags: extra.flags ?? {},
      expectedHandling: extra.expectedHandling ?? 'read',
    };
    this.regions.push(reg);
    return reg;
  }
}

type Builder = () => Page;
interface Spec { readonly id: string; readonly conditions: readonly Condition[]; readonly description: string; readonly build: Builder }

const SPECS: readonly Spec[] = [
  { id: 'adv-01-connected', conditions: ['connected', 'cursive-like'], description: 'Each word is one continuous stroke: letters joined by pen travel, as in joined-up writing.', build: () => {
    const p = new Page();
    const a = line('energy is conserved', 120, 300, { capHeight: 44, slant: 12, jitter: 1.2, seed: 101 }, { connect: true, seed: 11 });
    p.add('l1', 'writing', 'energy is conserved', a.strokes, { order: 0 });
    const b = line('momentum before equals after', 120, 420, { capHeight: 44, slant: 15, jitter: 1.5, seed: 102 }, { connect: true, seed: 12 });
    p.add('l2', 'writing', 'momentum before equals after', b.strokes, { order: 1 });
    return p;
  } },
  { id: 'adv-02-spacing', conditions: ['irregular-letter-spacing', 'irregular-word-spacing'], description: 'Letter gaps vary from touching to wide; one word gap is almost zero (two words may read as one) and one is very wide.', build: () => {
    const p = new Page();
    const a = line('cell wall', 120, 300, { capHeight: 46, seed: 201 }, { letterSpacing: [-0.05, 0.6], wordGap: [0.05, 0.05], seed: 21 });
    p.add('l1', 'writing', 'cell wall', a.strokes, { order: 0, expectedHandling: 'read-or-flag' });
    const b = line('net force', 120, 420, { capHeight: 46, seed: 202 }, { letterSpacing: [0.1, 0.9], wordGap: [3.5, 3.5], seed: 22 });
    p.add('l2', 'writing', 'net force', b.strokes, { order: 1, expectedHandling: 'read-or-flag' });
    return p;
  } },
  { id: 'adv-03-mixed-case', conditions: ['mixed-case'], description: 'Mixed upper and lower case where case carries meaning (chemical formulas, units, a capital variable).', build: () => {
    const p = new Page();
    p.add('l1', 'writing', 'NaCl and KOH in H2O', renderText('NaCl and KOH in H2O', 120, 300, { capHeight: 46, seed: 301 }).strokes, { order: 0 });
    p.add('l2', 'writing', 'mA not MA', renderText('mA not MA', 120, 420, { capHeight: 46, seed: 302 }).strokes, { order: 1 });
    p.add('l3', 'math', 'P = mv', renderText('P = mv', 120, 540, { capHeight: 46, seed: 303 }).strokes, { order: 2 });
    return p;
  } },
  { id: 'adv-04-overlap', conditions: ['overlapping-lines'], description: 'The second line is written so close that its tall letters cross the first line\'s descenders.', build: () => {
    const p = new Page();
    const s = { capHeight: 56, jitter: 1, seed: 401 };
    p.add('l1', 'writing', 'gravity pulls down', renderText('gravity pulls down', 120, 300, s).strokes, { order: 0, flags: { overlapsWith: ['l2'] }, expectedHandling: 'read-or-flag' });
    p.add('l2', 'writing', 'that is the weight', renderText('that is the weight', 150, 340, { ...s, seed: 402 }).strokes, { order: 1, flags: { overlapsWith: ['l1'] }, expectedHandling: 'read-or-flag' });
    return p;
  } },
  { id: 'adv-05-margin-columns', conditions: ['margin-note', 'multi-column'], description: 'Two columns of notes plus a rotated margin note. Reading order: left column, right column, then the margin note.', build: () => {
    const p = new Page();
    p.add('c1a', 'writing', 'mitosis', renderText('mitosis', 160, 300, { capHeight: 40, seed: 501 }).strokes, { order: 0, flags: { column: 0 } });
    p.add('c1b', 'writing', 'two cells', renderText('two cells', 160, 380, { capHeight: 40, seed: 502 }).strokes, { order: 1, flags: { column: 0 } });
    p.add('c2a', 'writing', 'meiosis', renderText('meiosis', 760, 300, { capHeight: 40, seed: 503 }).strokes, { order: 2, flags: { column: 1 } });
    p.add('c2b', 'writing', 'four cells', renderText('four cells', 760, 380, { capHeight: 40, seed: 504 }).strokes, { order: 3, flags: { column: 1 } });
    p.add('m1', 'writing', 'see p 12', renderText('see p 12', 60, 900, { capHeight: 30, baselineAngle: 90, seed: 505 }).strokes, { order: 4, flags: { margin: true }, expectedHandling: 'read-or-flag' });
    return p;
  } },
  { id: 'adv-06-correction', conditions: ['crossed-out', 'correction'], description: 'A wrong value is struck through and the correction is written above it; a whole line is scribbled out.', build: () => {
    const p = new Page();
    p.add('l1a', 'math', 'a = ', renderText('a = ', 120, 400, { capHeight: 46, seed: 601 }).strokes, { order: 0 });
    const wrong = renderText('3.2', 260, 400, { capHeight: 46, seed: 602 });
    p.add('wrong', 'struck', '3.2', [...wrong.strokes, ...decorate(wrong.bbox, 'strike')], { order: null, expectedHandling: 'exclude-struck' });
    p.add('fix', 'math', '2.3', renderText('2.3', 262, 330, { capHeight: 40, seed: 603 }).strokes, { order: 1, flags: { correctionOf: 'wrong' } });
    p.add('l1b', 'math', 'm/s2', renderText('m/s2', 400, 400, { capHeight: 46, seed: 604 }).strokes, { order: 2 });
    const gone = renderText('this line is wrong', 120, 560, { capHeight: 46, seed: 605 });
    p.add('gone', 'struck', 'this line is wrong', [...gone.strokes, ...decorate(gone.bbox, 'scribble')], { order: null, expectedHandling: 'exclude-struck' });
    return p;
  } },
  { id: 'adv-07-erasure', conditions: ['partial-erasure'], description: 'Part of a word was erased with a stroke eraser: strokes are split and the middle letters are gone.', build: () => {
    const p = new Page();
    const t = renderText('photosynthesis', 120, 400, { capHeight: 50, seed: 701 });
    const b = t.bbox;
    const e = eraseBox(t.strokes, { x: b.x + b.width * 0.35, y: b.y - 5, width: b.width * 0.25, height: b.height + 10 });
    p.add('w1', 'writing', 'photosynthesis', e.strokes, { order: 0, visibleText: null, flags: { erasedFraction: r1(e.removedPoints / e.totalPoints * 100) / 100 }, expectedHandling: 'partial-only' });
    return p;
  } },
  { id: 'adv-08-dense', conditions: ['dense'], description: 'Twelve small lines with almost no leading: line separation is the main difficulty.', build: () => {
    const p = new Page();
    const lines = ['ohm law v = ir', 'r in ohms', 'series add r', 'parallel add 1/r', 'p = iv', 'p = i2r', 'q = it', 'e = qv', 'kwh = kw x h', 'cost = kwh x rate', 'fuse rating', 'earth wire'];
    lines.forEach((t, i) => p.add(`d${i}`, 'writing', t, renderText(t, 120, 260 + i * 36, { capHeight: 24, jitter: 0.6, seed: 800 + i }).strokes, { order: i, expectedHandling: 'read-or-flag' }));
    return p;
  } },
  { id: 'adv-09-sizes', conditions: ['multiple-sizes'], description: 'A large heading, normal body text and a tiny footnote on one page.', build: () => {
    const p = new Page();
    p.add('h', 'writing', 'WAVES', renderText('WAVES', 120, 300, { capHeight: 110, seed: 901 }).strokes, { order: 0 });
    p.add('b', 'writing', 'speed = frequency x wavelength', renderText('speed = frequency x wavelength', 120, 460, { capHeight: 40, seed: 902 }).strokes, { order: 1 });
    p.add('f', 'writing', 'see notes', renderText('see notes', 120, 560, { capHeight: 14, seed: 903 }).strokes, { order: 2, expectedHandling: 'read-or-flag' });
    return p;
  } },
  { id: 'adv-10-low-contrast', conditions: ['low-contrast'], description: 'Very light pressure throughout. Raster exports would show faint ink; stroke exports keep the geometry.', build: () => {
    const p = new Page();
    p.add('l1', 'writing', 'diffusion is passive', faint(renderText('diffusion is passive', 120, 400, { capHeight: 46, seed: 1001 }).strokes, 0.08), { order: 0, flags: { lowPressure: true }, expectedHandling: 'read-or-flag' });
    return p;
  } },
  { id: 'adv-11-cropped', conditions: ['cropped'], description: 'A line runs off the right edge and another off the bottom edge: the ends are not on the page.', build: () => {
    const p = new Page();
    const right = renderText('acceleration due to gravity', 0, 400, { capHeight: 56, seed: 1101 });
    const r = cropToPage(shift(right.strokes, PAGE_WIDTH - right.bbox.width * 0.6, 0));
    p.add('r', 'writing', 'acceleration due to gravity', r, { order: 0, visibleText: null, flags: { cropped: true }, expectedHandling: 'partial-only' });
    const bottom = renderText('final answer', 120, 200, { capHeight: 56, seed: 1102 });
    const b = cropToPage(shift(bottom.strokes, 0, PAGE_HEIGHT - 200 + 20));
    p.add('b', 'math', 'final answer', b, { order: 1, visibleText: null, flags: { cropped: true }, expectedHandling: 'partial-only' });
    return p;
  } },
];

export const ADVANCED_IDS: readonly string[] = SPECS.map((s) => s.id);

export function buildAdvanced(id: string): AdvancedFixture {
  const s = SPECS.find((x) => x.id === id);
  if (s === undefined) throw new RangeError(`unknown advanced fixture ${id}`);
  const p = s.build();
  if (!validStrokes(p.strokes)) throw new Error(`${id}: invalid strokes`);
  return { id: s.id, conditions: s.conditions, description: s.description, regions: p.regions, strokes: p.strokes };
}

/** FNV-1a 32-bit over the canonical JSON of the strokes (for the manifest). */
export function strokeFingerprint(strokes: readonly SynthStroke[]): string {
  const json = JSON.stringify(strokes);
  let h = 0x811c9dc5;
  for (let i = 0; i < json.length; i++) { h ^= json.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

const iou = (a: Box, b: Box) => {
  const ix = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const inter = ix * iy;
  return inter === 0 ? 0 : inter / (a.width * a.height + b.width * b.height - inter);
};
export { iou as boxIoU };

export function advancedManifest(): { meta: Record<string, unknown>; fixtures: unknown[] } {
  return {
    meta: { synthetic: true, notice: ADVANCED_NOTICE, page: { width: PAGE_WIDTH, height: PAGE_HEIGHT }, generator: 'benchmarks/agent8/strokes/advanced.ts', rebuild: 'buildAdvanced(id)' },
    fixtures: ADVANCED_IDS.map((id) => {
      const f = buildAdvanced(id);
      return {
        id: f.id, conditions: f.conditions, description: f.description,
        strokes: f.strokes.length, points: f.strokes.reduce((n, s) => n + s.points.length, 0), fingerprint: strokeFingerprint(f.strokes),
        regions: f.regions.map((r) => ({ id: r.id, kind: r.kind, text: r.text, visibleText: r.visibleText, order: r.order, bbox: r.bbox, strokeRange: r.strokeRange, flags: r.flags, expectedHandling: r.expectedHandling })),
      };
    }),
  };
}
