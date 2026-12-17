// EXPERIMENTAL — Agent 11 integration adapters (integration-readiness pass). NOT production code; synthetic data only.
// Pure: only `./` imports, no I/O, no network, no activation. Nothing here activates the AI: ANSWER stays the only trigger.
//
// Connects existing Agent 11 components to the real interfaces of Agents 1, 2 and 5 WITHOUT changing any of them:
//   1. RecognitionResult (shared contract, src/contracts/recognition.ts, owner Agent 2) → search records (F06).
//   2. TemplateDoc3 → arguments for Agent 2's `writePdf(contents, title, sizes)` (F07; no competing renderer).
//   3. Agent 1 E3a `PageExtraction` (schema a1-002-draft-1, proposal) → annotated-copy source page (F15).
//   4. Annotated-copy plan → Agent 2 `OverlayPage[]` for `renderOverlayPdf` (F15 interim form, no background).
// The `*Like` types are structural mirrors; tests check them against the real modules.

import { fail, isOpaqueId } from './common.ts';
import type { Block2, Record2, SourceKind, Subject } from './searchV2.ts';
import type { SearchServiceV3 } from './searchV3.ts';
import { toPdfContent, PAGE2, type TemplateDoc2 } from './templatesV2.ts';
import { rendererCompatibility, type TemplateDoc3, type TemplatePage3 } from './templatesV3.ts';
import { mapBox, pageTransform, type AnnotatedPlanV3, type OutputPage, type RegionKind, type RegionV3, type SourcePageV3 } from './annotatedCopyV3.ts';
import type { APrim, Box } from './annotatedCopy.ts';

// ---------------------------------------------------------------- 1. recognition → search

export interface BBoxLike { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
export interface RecognizedBlockLike { readonly kind: 'text' | 'math' | 'diagram'; readonly content: string; readonly confidence: number; readonly bbox: BBoxLike }
export interface RecognitionResultLike { readonly snapshot: string; readonly pageIndex: number; readonly blocks: readonly RecognizedBlockLike[] }

/** Identity and metadata supplied by the caller (Agent 1 export metadata, Agent 5 P3 identity, Agent 2 subject). */
export interface PageMeta {
  readonly notebook: string;           // opaque notebook key
  readonly pageKey: string;            // Agent 5 HMAC page key; 'unidentified' is refused (fail closed)
  readonly date: string;               // YYYY-MM-DD
  readonly source: SourceKind;
  readonly subject: Subject;
  readonly topics?: readonly string[];
}

export const RECOGNITION_ADAPTER_LIMITS = Object.freeze({ maxBlocks: 2_000, maxBlockChars: 4_000 });

/**
 * One recognized page → one search record. Diagram descriptions are not indexed (they are model descriptions,
 * not the student's words). Block content stays UNTRUSTED data; it is only tokenised, never interpreted.
 */
export function recognitionToRecord(r: RecognitionResultLike, meta: PageMeta): { readonly record: Record2; readonly skippedDiagrams: number; readonly truncated: number } {
  if (!isOpaqueId(meta.notebook) || !isOpaqueId(meta.pageKey) || meta.pageKey === 'unidentified') fail('INVALID_INPUT', 'page identity missing: not indexed');
  if (!isOpaqueId(r.snapshot) || !Number.isSafeInteger(r.pageIndex) || r.pageIndex < 0) fail('INVALID_INPUT', 'invalid recognition result');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) fail('INVALID_INPUT', 'date must be YYYY-MM-DD');
  if (r.blocks.length > RECOGNITION_ADAPTER_LIMITS.maxBlocks) fail('INVALID_INPUT', 'too many blocks');
  const blocks: Block2[] = [];
  let skippedDiagrams = 0, truncated = 0;
  for (const b of r.blocks) {
    if (b.kind === 'diagram') { skippedDiagrams++; continue; }
    if (!(b.confidence >= 0 && b.confidence <= 1)) fail('INVALID_INPUT', 'confidence out of range');
    const content = b.content.length > RECOGNITION_ADAPTER_LIMITS.maxBlockChars ? (truncated++, b.content.slice(0, RECOGNITION_ADAPTER_LIMITS.maxBlockChars)) : b.content;
    if (content.trim() === '') continue;
    blocks.push({ kind: b.kind, content, confidence: b.confidence });
  }
  const record: Record2 = { notebook: meta.notebook, pageKey: meta.pageKey, pageIndex: r.pageIndex, snapshot: r.snapshot, date: meta.date, source: meta.source, subject: meta.subject, topics: [...(meta.topics ?? [])], blocks };
  return { record, skippedDiagrams, truncated };
}

/** Indexes a notebook export's recognition results. Pages of notebooks that are not opted in are refused (counted), never indexed. */
export function indexRecognition(svc: SearchServiceV3, results: readonly RecognitionResultLike[], metaFor: (r: RecognitionResultLike) => PageMeta): { readonly added: number; readonly updated: number; readonly unchanged: number; readonly refused: number } {
  let added = 0, updated = 0, unchanged = 0, refused = 0;
  for (const r of results) {
    let rec: Record2;
    try { rec = recognitionToRecord(r, metaFor(r)).record; } catch { refused++; continue; }
    let s: 'added' | 'updated' | 'unchanged';
    try { s = svc.upsert(rec); } catch { refused++; continue; }      // e.g. notebook not opted in: that page only
    if (s === 'added') added++; else if (s === 'updated') updated++; else unchanged++;
  }
  return { added, updated, unchanged, refused };
}

// ---------------------------------------------------------------- 2. templates → Agent 2 writePdf

export interface WritePdfArgs { readonly contents: readonly string[]; readonly title: string; readonly sizes: readonly { readonly width: number; readonly height: number }[] }

/**
 * Content streams for Agent 2's `writePdf` (fonts F1 regular and F2 bold, which Agent 2's writer defines).
 * Refuses documents outside Agent 2's renderer limits instead of producing a PDF Agent 2 would not.
 */
export function templateToWritePdfArgs(doc: TemplateDoc3): WritePdfArgs {
  const asV2 = { pages: doc.pages.map((p, index) => ({ index, prims: p.prims, regions: p.regions })) } as unknown as TemplateDoc2;
  const contents = doc.pages.map((_, i) => toPdfContent(asV2, i));
  const compat = rendererCompatibility(doc, contents.reduce((n, c) => n + c.length, 0));
  if (!compat.compatible) fail('INVALID_INPUT', `template outside Agent 2 renderer limits: ${compat.issues.join('; ')}`);
  return { contents, title: doc.title, sizes: doc.pages.map(() => ({ width: PAGE2.width, height: PAGE2.height })) };
}

// ---------------------------------------------------------------- 3. Agent 1 E3a extraction → annotated-copy source page

type A1Box = readonly [number, number, number, number];   // [x0, y0, x1, y1], pt, top-left origin
export interface PageExtractionLike {
  readonly schema: string;
  readonly pageIndex: number;
  readonly size: { readonly width: number; readonly height: number; readonly unit: string; readonly origin: string; readonly yAxis: string };
  readonly status: 'ok' | 'partial' | 'unsupported';
  readonly regions: readonly { readonly id: number; readonly kind: string; readonly bbox: A1Box; readonly confidence: number }[];
  readonly words: readonly { readonly id: number; readonly bbox: A1Box; readonly crossedOut: boolean }[];
}

export const A1_EXTRACTION_SCHEMA = 'a1-002-draft-1';
/** Agent 1 region kinds → planner kinds. Unknown or new kinds are treated as uncertain (largest keep-out). */
const A1_KIND: Readonly<Record<string, RegionKind>> = Object.freeze({ text: 'handwriting', math: 'handwriting', mixed: 'handwriting', highlight: 'handwriting', diagram: 'diagram', graph: 'graph', unknown: 'uncertain' });
export const A1_UNCERTAIN_BELOW = 0.5;

/**
 * Builds the planner's source page from an Agent 1 extraction. Fails closed on an unknown schema, a non-point or
 * non-top-left coordinate system, or an unsupported page. A 'partial' page adds a whole-page uncertain region, so
 * no response is ever placed over content the extractor could not read.
 */
export function extractionToSourcePage(p: PageExtractionLike, ids: { readonly notebook: string; readonly pageKey: string; readonly revision: string }): SourcePageV3 {
  if (p.schema !== A1_EXTRACTION_SCHEMA) fail('INVALID_INPUT', `unsupported extraction schema ${String(p.schema).slice(0, 40)}`);
  if (p.size.unit !== 'pt' || p.size.origin !== 'top-left' || p.size.yAxis !== 'down') fail('INVALID_INPUT', 'unsupported coordinate system');
  if (p.status === 'unsupported') fail('INVALID_INPUT', 'page could not be extracted');
  if (!(p.size.width > 0 && p.size.height > 0)) fail('INVALID_INPUT', 'invalid page size');
  const box = (b: A1Box): Box => ({ x: b[0], y: b[1], w: Math.max(0.1, b[2] - b[0]), h: Math.max(0.1, b[3] - b[1]) });
  const regions: RegionV3[] = p.regions.map((r) => ({ id: `r${r.id}`, kind: r.confidence < A1_UNCERTAIN_BELOW ? 'uncertain' : (A1_KIND[r.kind] ?? 'uncertain'), box: box(r.bbox) }));
  for (const w of p.words) if (w.crossedOut) regions.push({ id: `s${w.id}`, kind: 'struck', box: box(w.bbox) });
  if (p.status === 'partial') regions.push({ id: 'partial', kind: 'uncertain', box: { x: 0, y: 0, w: p.size.width, h: p.size.height } });
  return { notebook: ids.notebook, pageKey: ids.pageKey, pageIndex: p.pageIndex, revision: ids.revision, sourceKind: 'native-strokes', geometry: { width: p.size.width, height: p.size.height, units: 'pt', rotation: 0 }, regions };
}

/** Question region from the recognized question blocks (Agent 2 `extractContext().question`), in source units. */
export function questionBoxFromBlocks(blocks: readonly RecognizedBlockLike[]): Box {
  if (blocks.length === 0) fail('INVALID_INPUT', 'no question blocks');
  const x0 = Math.min(...blocks.map((b) => b.bbox.x)), y0 = Math.min(...blocks.map((b) => b.bbox.y));
  const x1 = Math.max(...blocks.map((b) => b.bbox.x + b.bbox.width)), y1 = Math.max(...blocks.map((b) => b.bbox.y + b.bbox.height));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// ---------------------------------------------------------------- 3b. printed template ink is never handwriting

/** Agent 1 extraction fields used to separate printed template ink from handwriting. */
export interface InkExtractionLike extends PageExtractionLike {
  readonly units: readonly { readonly id: number; readonly bbox: A1Box }[];
  readonly groups: readonly { readonly id: number; readonly units: readonly number[] }[];
  readonly regions: readonly { readonly id: number; readonly kind: string; readonly bbox: A1Box; readonly confidence: number; readonly units: readonly number[] }[];
  readonly words: readonly { readonly id: number; readonly bbox: A1Box; readonly crossedOut: boolean; readonly groups: readonly number[] }[];
}

export const TEMPLATE_INK_TOLERANCE = 1.5;   // pt
const DOT_SIZE_TOL = 0.15, DOT_POS_TOL = 0.3;

function primMatches(q: TemplatePage3['prims'][number], b: A1Box, tol: number): boolean {
  const inside = (x0: number, y0: number, x1: number, y1: number) => b[0] >= x0 - tol && b[1] >= y0 - tol && b[2] <= x1 + tol && b[3] <= y1 + tol;
  const near = (x0: number, y0: number, x1: number, y1: number) => Math.abs(b[0] - x0) <= tol && Math.abs(b[1] - y0) <= tol && Math.abs(b[2] - x1) <= tol && Math.abs(b[3] - y1) <= tol;
  if (q.t === 'line') {
    // inside the printed line AND as long as it: a short stroke on a rule (fraction bar, minus, underline) is kept
    const len = Math.hypot(q.x2 - q.x1, q.y2 - q.y1), span = Math.max(b[2] - b[0], b[3] - b[1]);
    return inside(Math.min(q.x1, q.x2) - q.w / 2, Math.min(q.y1, q.y2) - q.w / 2, Math.max(q.x1, q.x2) + q.w / 2, Math.max(q.y1, q.y2) + q.w / 2) && span >= 0.9 * len - 2 * tol;
  }
  // printed dots are exact 1.2 pt squares: a handwritten dot (decimal point) near a grid dot is kept
  if (q.t === 'dot') return Math.abs(b[2] - b[0] - 1.2) <= DOT_SIZE_TOL && Math.abs(b[3] - b[1] - 1.2) <= DOT_SIZE_TOL && Math.abs((b[0] + b[2]) / 2 - q.x) <= DOT_POS_TOL && Math.abs((b[1] + b[3]) / 2 - q.y) <= DOT_POS_TOL;
  if (q.t === 'rect') return near(q.x - q.lw / 2, q.y - q.lw / 2, q.x + q.w + q.lw / 2, q.y + q.h + q.lw / 2) || near(q.x, q.y, q.x + q.w, q.y + q.h);
  return false;
}

/**
 * Removes the ink of a bridge-generated template page from an Agent 1 extraction (integration finding: E3a reads
 * template rules, grids and boxes as ink units). A unit is template ink only if it lies inside a printed LINE and spans
 * at least 90% of its length, matches a printed DOT's exact size and centre, or coincides with a printed RECT outline.
 * Handwriting inside a box, across a rule, short strokes on a rule and dots near grid dots are kept.
 * Regions and words left with no handwriting are dropped. The page must be the template page the notebook page was
 * created from (matched by printed page id and layout digest by the caller).
 */
export function withoutTemplateInk<T extends InkExtractionLike>(p: T, tpl: TemplatePage3, tol = TEMPLATE_INK_TOLERANCE): T & { readonly templateUnitsRemoved: number } {
  const isTemplate = (b: A1Box): boolean => tpl.prims.some((q) => primMatches(q, b, tol));
  const removed = new Set(p.units.filter((u) => isTemplate(u.bbox)).map((u) => u.id));
  const groupGone = new Set(p.groups.filter((g) => g.units.length > 0 && g.units.every((u) => removed.has(u))).map((g) => g.id));
  return {
    ...p,
    units: p.units.filter((u) => !removed.has(u.id)),
    regions: p.regions.filter((r) => !r.units.every((u) => removed.has(u))),   // a region with no ink left is dropped
    words: p.words.filter((w) => !(w.groups.length > 0 && w.groups.every((g) => groupGone.has(g)))),
    templateUnitsRemoved: removed.size,
  };
}

/**
 * Which bridge template page (if any) a notebook page was written on: the candidate whose printed line/rect/dot
 * primitives are present in the ink at the highest share, at least `min`; ties go to the candidate with more
 * primitives (the more specific layout). `null` → no template ink is removed.
 */
export function matchTemplatePage(p: InkExtractionLike, candidates: readonly TemplatePage3[], min = 0.9, tol = TEMPLATE_INK_TOLERANCE): TemplatePage3 | null {
  let best: { tpl: TemplatePage3; share: number; n: number } | null = null;
  for (const tpl of candidates) {
    const prims = tpl.prims.filter((q) => q.t !== 'text');
    if (prims.length === 0) continue;
    const found = prims.filter((q) => p.units.some((u) => primMatches(q, u.bbox, tol))).length;
    const share = found / prims.length;
    if (share >= min && (best === null || share > best.share || (share === best.share && prims.length > best.n))) best = { tpl, share, n: prims.length };
  }
  return best?.tpl ?? null;
}

// ---------------------------------------------------------------- 4. plan → Agent 2 overlay pages

export type OverlayStyleLike = 'generated' | 'handwriting';
export type OverlayItemLike =
  | { readonly kind: 'rect'; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly style: OverlayStyleLike }
  | { readonly kind: 'line'; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number; readonly style: OverlayStyleLike }
  | { readonly kind: 'text'; readonly x: number; readonly y: number; readonly text: string; readonly size: number; readonly style: OverlayStyleLike };
export interface OverlayPageLike { readonly width: number; readonly height: number; readonly items: readonly OverlayItemLike[]; readonly footer: string }

/** Agent 2 overlay text: y is the TOP of the line (baseline at y + 0.8·size); Agent 11 primitives use the baseline. */
const BASELINE = 0.8;
export const OVERLAY_TEXT_MAX = 300;
const FOOTER = /^Annotated copy, original unchanged\./;

/**
 * Converts a plan to Agent 2 overlay pages. Agent 2 cannot import page backgrounds yet, so the source page's
 * recognized regions are drawn as light 'handwriting' placeholders (Agent 2's interim alternative) and the footer
 * says so. All generated content uses the 'generated' style. Coordinates are clamped to the page. With Agent 2's
 * `measureText` as `measure`, generated text wider than the page is REFUSED (never truncated); only the footer is shortened.
 */
export function planToOverlayPages(plan: AnnotatedPlanV3, sources: readonly SourcePageV3[], out: OutputPage, measure?: (text: string, size: number) => number): OverlayPageLike[] {
  const clampX = (v: number) => Math.min(out.width, Math.max(0, v)), clampY = (v: number) => Math.min(out.height, Math.max(0, v));
  return plan.pages.map((pg) => {
    const items: OverlayItemLike[] = [];
    let footer = 'Annotated copy, original unchanged. Generated content; not native notebook ink.';
    if (pg.kind === 'annotated-source' && pg.source !== null) {
      const src = sources.find((s) => s.pageKey === pg.source!.pageKey && s.pageIndex === pg.source!.pageIndex);
      if (src === undefined) fail('INVALID_INPUT', 'plan refers to a source page that was not supplied');
      const g = pageTransform(src.geometry, out);
      for (const r of src.regions) {
        const b = mapBox(g.t, r.box, g.visible);
        if (b !== null && b.w > 0 && b.h > 0) items.push({ kind: 'rect', x: b.x, y: b.y, w: Math.min(b.w, out.width - b.x), h: Math.min(b.h, out.height - b.y), style: 'handwriting' });
      }
    }
    for (const p of pg.overlay as readonly APrim[]) {
      if (p.t === 'rect') {
        const x = clampX(p.x), y = clampY(p.y), w = clampX(p.x + p.w) - x, h = clampY(p.y + p.h) - y;
        if (w > 0 && h > 0) items.push({ kind: 'rect', x, y, w, h, style: 'generated' });
      } else if (p.t === 'line') items.push({ kind: 'line', x1: clampX(p.x1), y1: clampY(p.y1), x2: clampX(p.x2), y2: clampY(p.y2), style: 'generated' });
      else {
        const text = p.text.replace(/[\r\n]+/g, ' ').slice(0, OVERLAY_TEXT_MAX);
        if (FOOTER.test(text)) { footer = text.slice(0, 200); continue; }
        const x = clampX(p.x), y = clampY(p.y - BASELINE * p.size);
        if (measure !== undefined && x + measure(text, p.size) > out.width) fail('INVALID_INPUT', 'generated text wider than the page: refused, never truncated');
        items.push({ kind: 'text', x, y: Math.min(y, out.height - p.size), text, size: p.size, style: 'generated' });
      }
    }
    return { width: out.width, height: out.height, items, footer: measure === undefined ? footer : fit(footer, 7, out.width - 48, measure) };
  });
}

function fit(text: string, size: number, room: number, measure?: (t: string, s: number) => number): string {
  if (measure === undefined || measure(text, size) <= room) return text;
  let t = text;
  while (t.length > 1 && measure(`${t}…`, size) > room) t = t.slice(0, -1);
  return `${t}…`;
}
