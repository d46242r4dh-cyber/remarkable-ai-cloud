// EXPERIMENTAL — Agent 11 isolated research prototype for F15 v3 (F11.3 PART H): annotated page-copy PLANNING over
// typed page regions, multiple questions, multi-page sources and imported PDF pages, plus a PROPOSED background-page
// import interface for Agent 2. NOT a renderer and NOT an exporter: no physical export, no upload, no file writes.
// Wraps F11.2 `layoutAnnotatedCopy` (preserved). An annotated copy is a NEW, bridge-generated document; it is never
// native editable notebook content and never modifies the original page.

import { compareStrings, fail, fnv1a, isOpaqueId } from './common.ts';
import { type AnnotatedCopy, type APrim, type Box, type Placement, type ResponseItem, ANNOTATION_LIMITS, GENERATED_STYLE, layoutAnnotatedCopy } from './annotatedCopy.ts';

// ---------------- coordinates ----------------

/** PDF-style affine matrix: x' = a x + c y + e, y' = b x + d y + f (y grows downwards in both spaces here). */
export interface Transform { readonly a: number; readonly b: number; readonly c: number; readonly d: number; readonly e: number; readonly f: number }
export type Rotation = 0 | 90 | 180 | 270;
export interface SourceGeometry {
  readonly width: number; readonly height: number;      // source units (as exported: pt or px — Agent 1 reports which)
  readonly units: 'pt' | 'px';
  readonly rotation: Rotation;                          // page /Rotate (imported PDF) or device orientation, clockwise
  readonly crop?: Box;                                  // visible area in source units (PDF CropBox); default whole page
}
export interface OutputPage { readonly width: number; readonly height: number }

export const apply = (t: Transform, x: number, y: number): readonly [number, number] => [t.a * x + t.c * y + t.e, t.b * x + t.d * y + t.f];
export function invert(t: Transform): Transform {
  const det = t.a * t.d - t.b * t.c;
  if (Math.abs(det) < 1e-12) fail('INVALID_INPUT', 'singular transform');
  return { a: t.d / det, b: -t.b / det, c: -t.c / det, d: t.a / det, e: (t.c * t.f - t.d * t.e) / det, f: (t.b * t.e - t.a * t.f) / det };
}
const compose = (m: Transform, n: Transform): Transform => ({ a: n.a * m.a + n.c * m.b, b: n.b * m.a + n.d * m.b, c: n.a * m.c + n.c * m.d, d: n.b * m.c + n.d * m.d, e: n.a * m.e + n.c * m.f + n.e, f: n.b * m.e + n.d * m.f + n.f });

/**
 * Source → output transform: crop, rotate (clockwise), then scale uniformly to fit and centre (letterbox).
 * Aspect ratio is always preserved; nothing is stretched. Returns the scale for minimum-size checks.
 */
export function pageTransform(src: SourceGeometry, out: OutputPage): { readonly t: Transform; readonly scale: number; readonly visible: Box } {
  if (![src.width, src.height, out.width, out.height].every((v) => Number.isFinite(v) && v > 0 && v <= 20_000)) fail('INVALID_INPUT', 'invalid page geometry');
  if (![0, 90, 180, 270].includes(src.rotation)) fail('INVALID_INPUT', 'rotation must be 0, 90, 180 or 270');
  const crop = src.crop ?? { x: 0, y: 0, w: src.width, h: src.height };
  if (crop.w <= 0 || crop.h <= 0 || crop.x < 0 || crop.y < 0 || crop.x + crop.w > src.width + 1e-9 || crop.y + crop.h > src.height + 1e-9) fail('INVALID_INPUT', 'crop outside the page');
  const toCrop: Transform = { a: 1, b: 0, c: 0, d: 1, e: -crop.x, f: -crop.y };
  const W = crop.w, H = crop.h;
  const rot: Transform = src.rotation === 0 ? { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
    : src.rotation === 90 ? { a: 0, b: 1, c: -1, d: 0, e: H, f: 0 }
      : src.rotation === 180 ? { a: -1, b: 0, c: 0, d: -1, e: W, f: H }
        : { a: 0, b: -1, c: 1, d: 0, e: 0, f: W };
  const rw = src.rotation % 180 === 0 ? W : H, rh = src.rotation % 180 === 0 ? H : W;
  const scale = Math.min(out.width / rw, out.height / rh);
  const fit: Transform = { a: scale, b: 0, c: 0, d: scale, e: (out.width - rw * scale) / 2, f: (out.height - rh * scale) / 2 };
  const t = compose(compose(toCrop, rot), fit);
  return { t, scale, visible: { x: fit.e, y: fit.f, w: rw * scale, h: rh * scale } };
}

/** Axis-aligned output box of a source box (all four corners), or null when entirely outside the visible area. */
export function mapBox(t: Transform, b: Box, visible: Box): Box | null {
  const pts = [apply(t, b.x, b.y), apply(t, b.x + b.w, b.y), apply(t, b.x, b.y + b.h), apply(t, b.x + b.w, b.y + b.h)];
  const x0 = Math.max(visible.x, Math.min(...pts.map((p) => p[0]))), x1 = Math.min(visible.x + visible.w, Math.max(...pts.map((p) => p[0])));
  const y0 = Math.max(visible.y, Math.min(...pts.map((p) => p[1]))), y1 = Math.min(visible.y + visible.h, Math.max(...pts.map((p) => p[1])));
  return x1 <= x0 || y1 <= y0 ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// ---------------- source pages and regions ----------------

export type RegionKind = 'handwriting' | 'diagram' | 'graph' | 'table' | 'printed' | 'imported-content' | 'uncertain' | 'struck' | 'column';
export interface RegionV3 { readonly id: string; readonly kind: RegionKind; readonly box: Box }
export interface SourcePageV3 {
  readonly notebook: string; readonly pageKey: string; readonly pageIndex: number;
  readonly revision: string;                            // source snapshot the regions were recognized from
  readonly sourceKind: 'native-strokes' | 'imported-pdf';
  readonly geometry: SourceGeometry;
  readonly regions: readonly RegionV3[];
}
export interface QuestionV3 { readonly questionId: string; readonly sourcePage: number; readonly box: Box; readonly items: readonly ResponseItem[]; readonly ledgerKey: string }

/** Extra keep-out padding (output points) per region kind, on top of v2's 6 pt ink padding. */
export const KEEP_OUT: Readonly<Record<RegionKind, number>> = Object.freeze({ handwriting: 0, printed: 0, 'imported-content': 0, struck: 0, diagram: 6, graph: 6, table: 6, uncertain: 12, column: 0 });

// ---------------- proposed background import interface (Agent 2) ----------------

/**
 * PROPOSAL for Agent 2's renderer (not implemented by Agent 11; Agent 2 currently has no image/XObject/background
 * support — F11.3 refresh C-6). One request per source page used as a background of an annotated copy.
 */
export interface BackgroundImportRequest {
  readonly version: 'bg-import-0.1-proposal';
  readonly source: { readonly notebook: string; readonly pageKey: string; readonly pageIndex: number; readonly revision: string; readonly kind: SourcePageV3['sourceKind'] };
  readonly backgroundRef: string;           // digest of (pageKey, revision): the renderer fetches the exported page itself
  readonly geometry: SourceGeometry;
  readonly output: OutputPage;
  readonly transform: Transform;            // source → output, already including crop, rotation and fit
  readonly clip: Box;                       // output-space clip rectangle (visible area)
  readonly opacity: 1;                      // background is reproduced faithfully; generated overlay is distinguished instead
  readonly mustFailClosedIfRevisionDiffers: true;   // renderer refuses if the exported page's revision ≠ `revision`
}

// ---------------- plan ----------------

export interface OutputPageV3 {
  readonly outIndex: number; readonly pageId: string;
  readonly kind: 'annotated-source' | 'continuation';
  readonly source: { readonly pageKey: string; readonly pageIndex: number; readonly revision: string } | null;
  readonly background: BackgroundImportRequest | null;
  readonly overlay: readonly APrim[];
}
export interface QuestionPlan { readonly questionId: string; readonly requestId: string; readonly placements: readonly (Placement & { readonly outIndex: number })[]; readonly continuationPages: number; readonly markerPlaced: boolean }
export interface AnnotatedPlanV3 {
  readonly copyId: string; readonly form: 'annotated-v1';
  readonly origin: 'bridge-generated'; readonly nativeEditable: false; readonly originalModified: false;
  readonly pages: readonly OutputPageV3[]; readonly questions: readonly QuestionPlan[];
  readonly unreadRegions: readonly { readonly pageKey: string; readonly regionId: string }[];
  readonly rendererStatus: 'needs-background-support';
  readonly fallback: { readonly form: 'response-pages'; readonly pages: number; readonly citation: string };
}

const pad = (b: Box, p: number, page: OutputPage): Box => {
  const x = Math.max(0, b.x - p), y = Math.max(0, b.y - p);
  return { x, y, w: Math.min(page.width, b.x + b.w + p) - x, h: Math.min(page.height, b.y + b.h + p) - y };
};
const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Plans an annotated copy: every source page used is reproduced as a background (by reference), each question's
 * response is laid out around ALL recognized content (diagrams/graphs/tables/uncertain regions get extra keep-out),
 * restricted to the question's column on multi-column pages, without overlapping earlier questions' responses, and
 * overflowing into shared continuation pages. Unread (uncertain) regions are outlined and labelled, never silently
 * treated as read (Agent 9 R9-X04).
 */
export function planAnnotatedCopyV3(pages: readonly SourcePageV3[], questions: readonly QuestionV3[], out: OutputPage): AnnotatedPlanV3 {
  if (pages.length === 0 || pages.length > 8) fail('INVALID_INPUT', 'between 1 and 8 source pages');
  if (questions.length === 0 || questions.length > 8) fail('INVALID_INPUT', 'between 1 and 8 questions');
  for (const p of pages) if (!isOpaqueId(p.notebook) || !isOpaqueId(p.pageKey) || !isOpaqueId(p.revision) || p.regions.length > ANNOTATION_LIMITS.maxInkBoxes || !p.regions.every((r) => isOpaqueId(r.id))) fail('INVALID_INPUT', 'invalid source page');
  for (const q of questions) if (!isOpaqueId(q.questionId) || !isOpaqueId(q.ledgerKey) || !Number.isInteger(q.sourcePage) || q.sourcePage < 0 || q.sourcePage >= pages.length) fail('INVALID_INPUT', 'invalid question');
  if (new Set(questions.map((q) => q.questionId)).size !== questions.length) fail('INVALID_INPUT', 'duplicate question id');

  const geo = pages.map((p) => pageTransform(p.geometry, out));
  const mapped = pages.map((p, i) => p.regions.map((r) => ({ r, box: mapBox(geo[i]!.t, r.box, geo[i]!.visible) })).filter((x): x is { r: RegionV3; box: Box } => x.box !== null));
  const copyId = `ac3-${fnv1a(JSON.stringify([pages.map((p) => [p.pageKey, p.revision]), questions.map((q) => [q.questionId, q.ledgerKey])]))}`;
  const occupiedExtra: Box[][] = pages.map(() => []);           // earlier questions' placements on source pages
  const continuation: { overlay: APrim[] }[] = [];
  const overlays: APrim[][] = pages.map(() => []);
  const qPlans: QuestionPlan[] = [];
  const unread: { pageKey: string; regionId: string }[] = [];

  // unread-region outlines (generated style), on the annotated copies only
  pages.forEach((p, i) => {
    for (const { r, box } of mapped[i]!) if (r.kind === 'uncertain') {
      unread.push({ pageKey: p.pageKey, regionId: r.id });
      overlays[i]!.push({ t: 'rect', x: box.x - 2, y: box.y - 2, w: box.w + 4, h: box.h + 4, ink: GENERATED_STYLE.frameInk, dash: true });
      if (box.y - 12 > ANNOTATION_LIMITS.margin) overlays[i]!.push({ t: 'text', x: box.x, y: box.y - 4, size: 7, ink: GENERATED_STYLE.ink, text: 'Generated: not read' });
    }
  });

  for (const q of questions) {
    const i = q.sourcePage;
    const qBox = mapBox(geo[i]!.t, q.box, geo[i]!.visible);
    if (qBox === null) fail('INVALID_INPUT', `question ${q.questionId} is outside the visible page`);
    const ink: Box[] = [];
    for (const { r, box } of mapped[i]!) if (r.kind !== 'column') ink.push(pad(box, KEEP_OUT[r.kind], out));
    // multi-column: keep the response in the question's column (other columns are reserved for their own content)
    const cols = mapped[i]!.filter((x) => x.r.kind === 'column').map((x) => x.box);
    if (cols.length >= 2) { const home = cols.find((cb) => overlaps(cb, qBox)); for (const cb of cols) if (cb !== home) ink.push(cb); }
    // letterbox bands outside the visible source area are free; occupied: earlier responses
    ink.push(...occupiedExtra[i]!);
    const clean = ink.map((b) => pad(b, 0, out)).filter((b) => b.w > 0 && b.h > 0);
    const copy: AnnotatedCopy = layoutAnnotatedCopy({ notebook: pages[i]!.notebook, pageKey: pages[i]!.pageKey, pageIndex: pages[i]!.pageIndex, width: out.width, height: out.height, ink: clean, question: qBox }, q.items, q.ledgerKey);
    const base = continuation.length;
    const placements = copy.placements.map((pl) => ({ ...pl, outIndex: pl.page === 0 ? i : pages.length + base + pl.page - 1 }));
    for (const pl of copy.placements) if (pl.page === 0) occupiedExtra[i]!.push(pl.box);
    overlays[i]!.push(...(copy.overlay[0] ?? []));
    for (let k = 1; k <= copy.continuationPages; k++) continuation.push({ overlay: [...(copy.overlay[k] ?? [])] });
    qPlans.push({ questionId: q.questionId, requestId: copy.requestId, placements, continuationPages: copy.continuationPages, markerPlaced: copy.markerPlaced });
  }

  const outPages: OutputPageV3[] = [
    ...pages.map((p, i): OutputPageV3 => ({
      outIndex: i, pageId: `${copyId}/o${i + 1}`, kind: 'annotated-source', source: { pageKey: p.pageKey, pageIndex: p.pageIndex, revision: p.revision },
      background: { version: 'bg-import-0.1-proposal', source: { notebook: p.notebook, pageKey: p.pageKey, pageIndex: p.pageIndex, revision: p.revision, kind: p.sourceKind },
        backgroundRef: `bg-${fnv1a(`${p.pageKey}|${p.revision}`)}`, geometry: p.geometry, output: out, transform: geo[i]!.t, clip: geo[i]!.visible, opacity: 1, mustFailClosedIfRevisionDiffers: true },
      overlay: Object.freeze(overlays[i]!),
    })),
    ...continuation.map((c, k): OutputPageV3 => ({ outIndex: pages.length + k, pageId: `${copyId}/o${pages.length + k + 1}`, kind: 'continuation', source: null, background: null, overlay: Object.freeze(c.overlay) })),
  ];
  // fallback while backgrounds are unsupported: response-only pages that cite the source page and question
  const fallbackPages = qPlans.reduce((n, qp) => n + Math.max(1, Math.ceil(qp.placements.length / 6)), 0);
  return Object.freeze({
    copyId, form: 'annotated-v1', origin: 'bridge-generated', nativeEditable: false, originalModified: false,
    pages: Object.freeze(outPages), questions: Object.freeze(qPlans), unreadRegions: Object.freeze(unread.sort((a, b) => compareStrings(a.regionId, b.regionId))),
    rendererStatus: 'needs-background-support',
    fallback: { form: 'response-pages', pages: fallbackPages, citation: `Responses to ${questions.length} question(s) on notebook page(s) ${[...new Set(questions.map((q) => pages[q.sourcePage]!.pageIndex + 1))].join(', ')}` },
  });
}
