// Agent 8 (R8.2 Part D): catalogue of SYNTHETIC raster fixtures. Every image is generated
// deterministically from the program font: it is NOT human handwriting and NOT the owner's writing.
// Images are not committed (binary files); the committed manifest records each fixture's
// parameters, ground truth and a content fingerprint. Export images with raster-export.ts.
import { boundsOf, decorate, renderText, type SynthStroke } from './render.ts';
import { crop, drawStrokes, erase, noise, paperWithTemplate, rotate, stats, fingerprint, type Gray, type ImageStats, type InkStyle, type TemplateSpec } from './raster.ts';

/** Output scale: a 1404 x 1872 page renders at 702 x 936 pixels (about 113 DPI). */
export const SCALE = 0.5;
const W = 702, H = 936;

export interface RasterRegion { readonly id: string; readonly kind: string; readonly text: string; readonly box: { x: number; y: number; width: number; height: number } }

export interface RasterFixture {
  readonly id: string;
  readonly conditions: readonly string[];
  readonly description: string;
  /** Corpus or command-dataset ids whose content is drawn. */
  readonly sources: readonly string[];
  readonly template: TemplateSpec;
  readonly ink: InkStyle;
  /** Ground truth per drawn region (image coordinates; for rotated pages, the unrotated layout). */
  readonly regions: readonly RasterRegion[];
  /** Expected command eligibility of any command-like text, for preprocessing safety tests. */
  readonly commandEligible?: boolean;
  readonly build: () => Gray;
}

const LINED: TemplateSpec = { kind: 'lined', spacing: 40, gray: 200, offset: 20 };
const GRID: TemplateSpec = { kind: 'grid', spacing: 24, gray: 215, offset: 0 };
const DOTS: TemplateSpec = { kind: 'dots', spacing: 24, gray: 160, offset: 0 };
const NONE: TemplateSpec = { kind: 'none', spacing: 1, gray: 255 };
const INK: InkStyle = { width: 2.5, ink: 20, scale: SCALE };

const scaleBox = (b: { x: number; y: number; width: number; height: number }) => ({ x: Math.round(b.x * SCALE), y: Math.round(b.y * SCALE), width: Math.round(b.width * SCALE), height: Math.round(b.height * SCALE) });

interface Piece { id: string; kind: string; text: string; strokes: SynthStroke[] }
const text = (id: string, kind: string, t: string, x: number, baseline: number, cap = 48, extra: SynthStroke[] = []): Piece => {
  const r = renderText(t, x, baseline, { capHeight: cap });
  if (r.unsupported.length > 0) throw new Error(`raster fixture ${id}: unsupported characters ${r.unsupported.join('')}`);
  return { id, kind, text: t, strokes: [...r.strokes, ...extra] };
};
const line = (pts: [number, number][]): SynthStroke => ({ points: pts.map(([x, y]) => ({ x, y, pressure: 0.6 })) });
const arrow = (x0: number, y0: number, x1: number, y1: number): SynthStroke[] => {
  const a = Math.atan2(y1 - y0, x1 - x0), h = 22;
  return [line([[x0, y0], [x1, y1]]), line([[x1 - h * Math.cos(a - 0.4), y1 - h * Math.sin(a - 0.4)], [x1, y1], [x1 - h * Math.cos(a + 0.4), y1 - h * Math.sin(a + 0.4)]])];
};
const ellipse = (cx: number, cy: number, rx: number, ry: number): SynthStroke => line(Array.from({ length: 49 }, (_, i) => [cx + rx * Math.cos((i / 48) * 2 * Math.PI), cy + ry * Math.sin((i / 48) * 2 * Math.PI)] as [number, number]));

function compose(pieces: readonly Piece[], template: TemplateSpec, ink: InkStyle): { img: Gray; regions: RasterRegion[] } {
  const img = paperWithTemplate(W, H, template);
  for (const p of pieces) drawStrokes(img, p.strokes, ink);
  return { img, regions: pieces.map((p) => ({ id: p.id, kind: p.kind, text: p.text, box: scaleBox(boundsOf(p.strokes)) })) };
}

function fixture(id: string, conditions: string[], description: string, sources: string[], template: TemplateSpec, ink: InkStyle, pieces: () => Piece[], post?: (img: Gray) => Gray, commandEligible?: boolean): RasterFixture {
  const ps = pieces();
  const { regions } = compose(ps, template, ink);
  return { id, conditions, description, sources, template, ink, regions, ...(commandEligible === undefined ? {} : { commandEligible }), build: () => { const { img } = compose(pieces(), template, ink); return post ? post(img) : img; } };
}

const strike = (p: Piece): Piece => ({ ...p, strokes: [...p.strokes, ...decorate(boundsOf(p.strokes), 'strike')] });

export const RASTER_FIXTURES: readonly RasterFixture[] = [
  fixture('rf-width-thin', ['stroke-width'], 'ANSWER and a question, 1 px pen', ['cmd-001', 'txt-02'], LINED, { ...INK, width: 1 },
    () => [text('txt-02', 'text', 'Why does ice float', 120, 220, 40), text('cmd-001', 'command', 'ANSWER', 120, 380)], undefined, true),
  fixture('rf-width-thick', ['stroke-width'], 'Same content, 6 px pen (letters start to fill in)', ['cmd-001', 'txt-02'], LINED, { ...INK, width: 6 },
    () => [text('txt-02', 'text', 'Why does ice float', 120, 220, 40), text('cmd-001', 'command', 'ANSWER', 120, 380)], undefined, true),
  fixture('rf-size-small', ['writing-size'], 'Equation at about 2.5 mm cap height', ['alg-01'], LINED, INK, () => [text('alg-01', 'math', '3x+7=22', 120, 220, 22)]),
  fixture('rf-size-large', ['writing-size'], 'Equation at about 12 mm cap height', ['alg-01'], LINED, INK, () => [text('alg-01', 'math', '3x+7=22', 120, 420, 120)]),
  fixture('rf-low-contrast', ['low-contrast'], 'Light grey ink (190) on off-white paper; template nearly as dark as the ink', ['txt-01', 'cmd-002'], { ...LINED, gray: 215 }, { ...INK, ink: 190 },
    () => [text('txt-01', 'text', 'speed and velocity', 120, 220, 40), text('cmd-002', 'command', 'LOCK AI', 120, 380)], undefined, true),
  fixture('rf-rotated-3', ['rotation'], 'Whole page rotated 3 degrees (regions: unrotated layout)', ['alg-02', 'alg-03'], LINED, INK,
    () => [text('alg-02', 'math', '3x=15', 150, 300), text('alg-03', 'math', 'x=5', 150, 420)], (img) => rotate(img, 3)),
  fixture('rf-rotated-90', ['rotation', 'command'], 'ANSWER written then page rotated 90 degrees (rotated command: ineligible)', ['cmd-102'], NONE, INK,
    () => [text('cmd-102', 'command', 'ANSWER', 500, 900)], (img) => rotate(img, 90), false),
  fixture('rf-cropped', ['cropping'], 'Region crop that cuts through the last characters of an equation', ['frac-04'], GRID, INK,
    () => [text('frac-04', 'math', '210=1024', 120, 300)], (img) => crop(img, 40, 100, 230, 80)),
  fixture('rf-overlapping-lines', ['overlapping-lines'], 'Two lines written too close: descenders touch the next line', ['txt-03'], NONE, INK,
    () => [text('l1', 'text', 'gravity pulls masses', 120, 260, 44), text('l2', 'text', 'toward the planet', 120, 300, 44)]),
  fixture('rf-template-lined', ['template'], 'Text on a lined template (template lines lighter than ink)', ['bio-02'], LINED, INK,
    () => [text('bio-02', 'text', 'chloroplast', 120, 260, 44)]),
  fixture('rf-graph-paper', ['template', 'graph-paper', 'math'], 'Fraction and minus sign on graph paper: grid lines lie close to the bars', ['amb-04'], GRID, INK,
    () => [text('frac-n', 'math', '3', 140, 248, 40), text('frac-d', 'math', '4', 140, 320, 40, [line([[124, 268], [186, 268]])]), text('minus', 'math', '3-4', 400, 288, 40)]),
  fixture('rf-dots', ['template'], 'Equation on a dotted template', ['phy-02'], DOTS, INK, () => [text('phy-02', 'math', 'v=v0+at', 120, 300)]),
  fixture('rf-struck-command', ['strike-through', 'command'], 'ANSWER with a strike-through on a lined template (ineligible)', ['cmd-070'], LINED, INK,
    () => [strike(text('cmd-070', 'command', 'ANSWER', 120, 300))], undefined, false),
  fixture('rf-struck-text', ['strike-through'], 'Sentence with one struck word', ['cor-01'], LINED, INK,
    () => [text('cor-01a', 'text', 'The heart has', 120, 300, 40), strike(text('cor-01b', 'correction', 'three', 560, 300, 40)), text('cor-01c', 'text', 'four chambers', 120, 380, 40)]),
  fixture('rf-correction', ['correction'], 'Struck line x=3 with the replacement x=4 below', ['cor-02'], LINED, INK,
    () => [strike(text('cor-02-old', 'correction', 'x=3', 150, 300)), text('cor-02', 'math', 'x=4', 150, 380)]),
  fixture('rf-erased-partial', ['erasure', 'command'], 'LOCK AI with the I erased by the eraser tool: what remains is LOCK A plus small residue dots (ineligible; the residue must not be read as I)', ['cmd-093'], LINED, INK,
    () => [text('cmd-lock', 'command', 'LOCK AI', 120, 300)],
    (img) => {
      // Eraser pass over the final "I": from the right edge of "LOCK A" to the end of "LOCK AI".
      const kept = boundsOf(renderText('LOCK A', 120, 300, { capHeight: 48 }).strokes), all = boundsOf(renderText('LOCK AI', 120, 300, { capHeight: 48 }).strokes);
      const width = Math.ceil((all.height + 10) * SCALE), radiusPage = width / 2 / SCALE;
      const x0 = kept.x + kept.width + 6 + radiusPage, x1 = Math.max(x0, all.x + all.width + 4 - radiusPage), yMid = all.y + all.height / 2;
      erase(img, [line([[x0, yMid], [x1, yMid]])], { ...INK, width }, LINED);
      return img;
    }, false),
  fixture('rf-erased-ghost', ['erasure'], 'Word erased leaving faint ghost marks (hypothetical raster export artefact; not verified on the tablet)', ['bio-01'], LINED, INK,
    () => [text('ghost', 'text', 'mitosis', 120, 300, 44)],
    (img) => { for (let i = 0; i < img.data.length; i++) if (img.data[i]! < 100) img.data[i] = 235; return img; }),
  fixture('rf-dense-math', ['dense-math'], 'Quadratic-formula style stack: fraction, root, exponent, plus-minus written with -', ['frac-08'], GRID, INK,
    () => [text('num', 'math', '-b', 150, 230, 36), text('rad', 'math', '√b2-4ac', 260, 230, 36), text('den', 'math', '2a', 290, 320, 36, [line([[140, 250], [560, 250]])]), text('lhs', 'math', 'x=', 40, 270, 36)]),
  fixture('rf-diagram-forces', ['diagram', 'labels'], 'Free-body diagram: box, three arrows, labels Fg, FN, Ff (labels only are ground truth)', ['dl-01', 'dl-02', 'dl-03'], NONE, INK,
    () => [
      { id: 'box', kind: 'diagram', text: '[box with three force arrows]', strokes: [line([[600, 700], [800, 700], [800, 860], [600, 860], [600, 700]]), ...arrow(700, 860, 700, 1060), ...arrow(700, 700, 700, 500), ...arrow(600, 780, 420, 780)] },
      text('dl-01', 'label', 'Fg', 730, 1060, 40), text('dl-02', 'label', 'FN', 730, 520, 40), text('dl-03', 'label', 'Ff', 400, 740, 40),
    ]),
  fixture('rf-diagram-cell', ['diagram', 'labels'], 'Cell sketch with leader lines to labels (label-to-part association is not ground truth)', ['dl-05', 'dl-06'], NONE, INK,
    () => [
      { id: 'cell', kind: 'diagram', text: '[cell outline with nucleus and vacuole]', strokes: [ellipse(500, 800, 300, 200), ellipse(420, 760, 70, 60), ellipse(600, 860, 90, 50), line([[420, 760], [900, 600]]), line([[600, 860], [900, 1000]])] },
      text('dl-05', 'label', 'nucleus', 910, 620, 36), text('dl-06', 'label', 'vacuole', 910, 1020, 36),
    ]),
  fixture('rf-graph-vt', ['diagram', 'graph', 'labels'], 'Velocity-time axes with a straight line and axis labels', ['gl-01', 'gl-02', 'gl-04'], GRID, INK,
    () => [
      { id: 'gl-04', kind: 'graph', text: '[axes and a straight line]', strokes: [...arrow(200, 1200, 200, 650), ...arrow(200, 1200, 900, 1200), line([[200, 1200], [800, 760]])] },
      text('gl-01', 'label', 'v (m/s)', 120, 620, 32), text('gl-02', 'label', 't (s)', 860, 1260, 32),
    ]),
  fixture('rf-mixed', ['mixed', 'margin'], 'Question, equation with units, margin note', ['mix-01', 'mix-03', 'mix-04'], LINED, INK,
    () => [text('mix-01', 'text', 'find the energy', 100, 220, 40), text('mix-03', 'math', 'Ek=9 J', 100, 340, 44), text('mix-04', 'annotation', 'check', 1180, 340, 28)]),
  fixture('rf-noise', ['noise', 'low-contrast'], 'Seeded salt-and-pepper noise (0.5 %) over text and a command', ['txt-04', 'cmd-001'], LINED, INK,
    () => [text('txt-04', 'text', 'check my answer', 120, 220, 40), text('cmd-001', 'command', 'ANSWER', 120, 380)], (img) => { noise(img, 0.005, 88); return img; }, true),
];

export interface RasterManifestEntry {
  readonly id: string; readonly conditions: readonly string[]; readonly description: string; readonly sources: readonly string[];
  readonly width: number; readonly height: number; readonly template: TemplateSpec; readonly ink: InkStyle;
  readonly regions: readonly RasterRegion[]; readonly commandEligible: boolean | null; readonly stats: ImageStats; readonly fingerprint: string;
}

export function rasterManifest(): { meta: Record<string, unknown>; fixtures: RasterManifestEntry[] } {
  return {
    meta: {
      synthetic: true,
      notice: 'SYNTHETIC program-generated raster images from a geometric stroke font. NOT human handwriting and NOT the owner\'s writing. Images are regenerated deterministically (benchmarks/agent8/raster-export.ts); this manifest records parameters, ground truth and FNV-1a fingerprints.',
      pageScale: SCALE, width: W, height: H,
    },
    fixtures: RASTER_FIXTURES.map((f) => {
      const img = f.build();
      return { id: f.id, conditions: f.conditions, description: f.description, sources: f.sources, width: img.width, height: img.height, template: f.template, ink: f.ink, regions: f.regions, commandEligible: f.commandEligible ?? null, stats: stats(img), fingerprint: fingerprint(img) };
    }),
  };
}
