// E3e: recognition from the ORIGINAL pen strokes of a notebook (its native .rmdoc archive),
// scored against the owner's unchanged transcription, beside the PDF reconstruction of the
// same page. Pure apart from the engine it is given: no file, network or tablet access.
//
// Variants, all from one engine call:
//   native  | whole line | pen order      the strokes as written, one job per transcribed line
//   native  | whole line | left to right  the same strokes sorted by left edge (order check)
//   PDF     | pipeline (writing order)     the current pipeline on reconstructed strokes
//   PDF     | whole line | skeleton everywhere | left to right   the best E3c-R variant
//
// Native strokes are placed on the PDF page by evidence (nativeAlignment.ts) and linked to the
// transcribed lines through the PDF segmentation. The transcription is never changed, and no
// correction is derived from it: it is used for scoring only.
import vm from 'node:vm';
import { extractNotebook, type PageExtraction } from '../../src/extraction/pageExtraction.ts';
import { openPdf } from '../../src/extraction/pdfDocument.ts';
import { extractPageVectors } from '../../src/extraction/vectorContent.ts';
import { readNativeNotebook, type NativeStroke } from '../../src/extraction/nativeNotebook.ts';
import { kendallTau, lineOfUnits, placeNativeStrokes, toPage } from '../../src/extraction/nativeAlignment.ts';
import { composeRecognition, jobStrokes, planRecognition, type EngineOutput, type EngineWord, type HandwritingEngine } from '../../src/recognition/inkRecognition.ts';
import { SCORING_JS } from '../e3c/reviewPage.ts';
import type { Transcription } from '../e3c/privateInput.ts';

export const DIP = 96 / 72;
/** Below this share of native points inside PDF ink, the strokes are not scored (no reliable line link). */
export const MIN_HIT_RATE = 0.6;

export interface RefLine { key: string; number: number; mode: 'text' | 'math'; guess: string; crossedOut: number; strict: { content: string; command: string | null; possibleCommand: boolean } }
interface Tally { chars: number; charErrors: number; words: number; wordsCorrect: number; lines: number; linesExact: number }
interface Scorer {
  scoreRun(data: unknown, tr: unknown): { runs: Record<'strict' | 'recommended', { tallies: Record<string, Tally> }>; perLine: Record<string, Record<'strict' | 'recommended', { exact: boolean; charErrors: number; chars: number }>> };
  charAccuracy(t: Tally): number; wordAccuracy(t: Tally): number; isMath(c: string): boolean;
}

export class ValidationStop extends Error {}

export interface VariantResult {
  readonly name: string;
  readonly chars: number; readonly words: number; readonly linesExact: number; readonly lines: number;
  /** Character accuracy over lines categorised as text, and as mathematics (NaN when there are none). */
  readonly textChars: number; readonly mathChars: number;
  readonly perLine: readonly number[];
}

export interface PageEvidence {
  readonly placement: string; readonly hitRate: number; readonly runnerUp: number;
  readonly inkStrokes: number; readonly matched: number; readonly unitsCovered: number; readonly units: number;
  /** Kendall tau of the native stroke order against reading order (line, then left edge) and against the PDF's drawing order. */
  readonly tauReading: number | null; readonly tauPdfDrawing: number | null;
}

export interface NativeEvidence {
  readonly pages: { readonly native: number; readonly pdf: number; readonly order: string };
  readonly points: number;
  readonly finite: boolean;
  readonly strokesWithPressureVariation: number; readonly meanPressure: number;
  readonly speedNonZero: number; readonly directionNonZero: number;
  readonly erasedItems: number; readonly eraserStrokes: number; readonly highlighterStrokes: number;
  readonly pointVersions: readonly number[];
  readonly perPage: readonly PageEvidence[];
  readonly sameLines: boolean;
}

export interface NativeValidation {
  readonly evidence: NativeEvidence;
  readonly variants: readonly VariantResult[];
  /** PRIVATE: recognized text per variant and line. Never print, share or sync. */
  readonly texts: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly jobs: number;
}

const minX = (s: readonly number[]) => { let m = Infinity; for (let i = 0; i < s.length; i += 2) m = Math.min(m, s[i]!); return m; };
function textOf(words: readonly EngineWord[] | undefined, strokes: readonly (readonly number[])[]): string {
  const ws = [...(words ?? [])].sort((a, b) => Math.min(...a.strokes.map((i) => minX(strokes[i] ?? []))) - Math.min(...b.strokes.map((i) => minX(strokes[i] ?? []))));
  return ws.map((w) => w.candidates[0] ?? '').join(' ');
}
const lineUnits = (page: PageExtraction) => {
  const out = new Map<number, number[]>();
  for (const r of page.regions) for (const l of r.lines) for (const w of l.words) for (const g of page.words[w]!.groups) for (const u of page.groups[g]!.units) (out.get(l.id) ?? out.set(l.id, []).get(l.id)!).push(u);
  return out;
};
const lineKeys = (pages: readonly PageExtraction[]) => pages.flatMap((p) => p.regions.flatMap((r) => r.lines.map((l) => `p${p.pageIndex}-l${l.id}`))).sort();

/** Native stroke to engine stroke: page points by the placement, then DIPs; a single point gets a tiny second one. */
function engineStroke(s: NativeStroke, place: Parameters<typeof toPage>[0]): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.xy.length; i += 2) {
    const [x, y] = toPage(place, s.xy[i]!, s.xy[i + 1]!);
    out.push(Math.round(x * DIP * 100) / 100, Math.round(y * DIP * 100) / 100);
  }
  if (out.length === 2) out.push(out[0]! + 0.5, out[1]! + 0.5);
  return out;
}

export async function validateNative(
  input: { readonly pdf: Uint8Array; readonly archive: Uint8Array; readonly ref: { readonly lines: readonly RefLine[] }; readonly tr: Transcription },
  engine: HandwritingEngine,
): Promise<NativeValidation> {
  const ctx: Record<string, unknown> = {};
  vm.runInNewContext(`${SCORING_JS};this.E3C = E3C;`, ctx);
  const E = ctx.E3C as Scorer;

  // 1. inputs: the archive, the PDF extracted twice (the reference segmentation, and skeleton everywhere)
  const notebook = readNativeNotebook(input.archive);
  const doc = openPdf(input.pdf);
  const vectors = doc.pages.map((p) => extractPageVectors(doc, p));
  const base: PageExtraction[] = [], always: PageExtraction[] = [], current: PageExtraction[] = [];
  extractNotebook(input.pdf, (p) => base.push(p), { skeleton: false });
  extractNotebook(input.pdf, (p) => always.push(p), { skeleton: 'always' });
  extractNotebook(input.pdf, (p) => current.push(p));
  const refKeys = input.ref.lines.map((l) => l.key).sort();
  if (JSON.stringify(lineKeys(base)) !== JSON.stringify(refKeys)) throw new ValidationStop('the PDF segmentation does not give the transcribed lines');
  const sameLines = JSON.stringify(lineKeys(always)) === JSON.stringify(refKeys) && JSON.stringify(lineKeys(current)) === JSON.stringify(refKeys);
  if (notebook.pages.length !== base.length) throw new ValidationStop(`page count differs: native ${notebook.pages.length}, PDF ${base.length}`);
  // O-N1 / S9-NR3: a missing or partly read page is never scored as an empty one.
  if (!notebook.complete) {
    const missing = notebook.pages.filter((p) => p.status === 'missing').length, incomplete = notebook.pages.filter((p) => p.status === 'incomplete').length;
    throw new ValidationStop(`the native file is not complete (${missing} missing, ${incomplete} incomplete page(s)${notebook.pageOrder === 'file-names' ? ', no page order' : ''}); nothing scored`);
  }
  // A11 X3: every score below depends on pen order, which is not established across layers.
  const orderUncertain = notebook.pages.filter((p) => p.page !== null && !p.page.orderCertain).length;
  if (orderUncertain > 0) throw new ValidationStop(`stroke order is uncertain on ${orderUncertain} page(s) with more than one layer; nothing scored`);

  // 2. placement and evidence, page by page
  const perPage: PageEvidence[] = [];
  const nativeByLine = new Map<string, number[][]>();
  const nativeL2R = new Map<string, number[][]>();
  let points = 0, finite = true, pressureVaried = 0, pressureSum = 0, pressureN = 0, speedNZ = 0, dirNZ = 0, erased = 0, erasers = 0, highlighters = 0;
  const versions = new Set<number>();
  base.forEach((page, pi) => {
    const np = notebook.pages[pi]!.page;
    const strokes = np?.strokes ?? [];
    if (np !== null) { erased += np.stats.deletedItems; for (const v of np.stats.pointVersions) versions.add(v); }
    for (const s of strokes) {
      if (s.kind === 'eraser' || s.kind === 'erase-area') erasers++;
      if (s.kind === 'highlighter') highlighters++;
      points += s.xy.length / 2;
      for (const v of s.xy) if (!Number.isFinite(v)) finite = false;
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < s.pressure.length; i++) { const p = s.pressure[i]!; lo = Math.min(lo, p); hi = Math.max(hi, p); pressureSum += p; pressureN++; if (s.speed[i]! !== 0) speedNZ++; if (s.direction[i]! !== 0) dirNZ++; }
      if (hi > lo) pressureVaried++;
    }
    const results = placeNativeStrokes(page, vectors[pi]!, strokes);
    const best = results[0];
    const ink = strokes.filter((s) => s.kind === 'ink').length;
    if (best === undefined || ink === 0) {
      perPage.push({ placement: 'none', hitRate: 0, runnerUp: 0, inkStrokes: ink, matched: 0, unitsCovered: 0, units: page.units.length, tauReading: null, tauPdfDrawing: null });
      return;
    }
    const lineOf = lineOfUnits(page);
    const unitById = new Map(page.units.map((u) => [u.id, u]));
    const lineRank = new Map<number, number>();
    [...page.regions.flatMap((r) => r.lines)].sort((a, b) => a.bbox[1] - b.bbox[1]).forEach((l, i) => lineRank.set(l.id, i));
    const matched = best.matches.filter((m) => m.unit !== null);
    const order: number[] = [], reading: number[] = [], drawing: number[] = [];
    for (const m of matched) {
      const u = unitById.get(m.unit!)!;
      order.push(m.stroke);
      reading.push((lineRank.get(lineOf.get(u.id) ?? -1) ?? 1e6) * 1e6 + u.bbox[0]);
      drawing.push(u.drawingOrder);
    }
    perPage.push({
      placement: best.placement.method, hitRate: best.hitRate, runnerUp: results[1]?.hitRate ?? 0,
      inkStrokes: ink, matched: matched.length, unitsCovered: new Set(matched.map((m) => m.unit)).size, units: page.units.length,
      tauReading: kendallTau(order, reading), tauPdfDrawing: kendallTau(order, drawing),
    });
    if (best.hitRate < MIN_HIT_RATE) return;
    for (const m of matched) {
      const line = lineOf.get(m.unit!);
      if (line === undefined) continue;
      const key = `p${page.pageIndex}-l${line}`;
      (nativeByLine.get(key) ?? nativeByLine.set(key, []).get(key)!).push(engineStroke(strokes[m.stroke]!, best.placement));
    }
  });
  for (const [k, list] of nativeByLine) nativeL2R.set(k, [...list].sort((a, b) => minX(a) - minX(b)));
  if (!perPage.some((p) => p.hitRate >= MIN_HIT_RATE)) {
    throw new ValidationStop(`native strokes do not line up with the PDF (best share of points inside PDF ink ${Math.max(0, ...perPage.map((p) => p.hitRate)).toFixed(2)})`);
  }

  // 3. engine jobs, one call
  const jobs: { id: string; strokes: number[][] }[] = [];
  const strokesOf = new Map<string, number[][]>();
  const add = (id: string, strokes: number[][]) => { strokesOf.set(id, strokes); if (strokes.length > 0) jobs.push({ id, strokes }); };
  for (const l of input.ref.lines) {
    add(`native-pen|${l.key}`, nativeByLine.get(l.key) ?? []);
    add(`native-l2r|${l.key}`, nativeL2R.get(l.key) ?? []);
  }
  const plans = current.map((p) => planRecognition(p, { strokeOrder: 'auto' }));
  if (sameLines) {
    current.forEach((page, pi) => { for (const j of plans[pi]!.jobs) add(`pdf-pipe|${pi}|${j.id}`, jobStrokes(page, j).map((s) => [...s])); });
    always.forEach((page) => {
      const units = lineUnits(page);
      const byId = new Map(page.units.map((u) => [u.id, u]));
      for (const [line, us] of units) {
        const sorted = [...us].sort((a, b) => byId.get(a)!.bbox[0] - byId.get(b)!.bbox[0] || a - b);
        add(`pdf-l2r|p${page.pageIndex}-l${line}`, jobStrokes(page, { id: 'line', units: sorted } as Parameters<typeof jobStrokes>[1]).map((s) => [...s]));
      }
    });
  }
  const out: EngineOutput = await engine.recognize(jobs);

  // 4. texts per variant and line
  const texts: Record<string, Record<string, string>> = {};
  const whole = (name: string, prefix: string) => {
    texts[name] = Object.fromEntries(input.ref.lines.map((l) => { const id = `${prefix}|${l.key}`; return [l.key, textOf(out.get(id), strokesOf.get(id) ?? [])]; }));
  };
  whole('native | whole line | pen order', 'native-pen');
  whole('native | whole line | left to right', 'native-l2r');
  if (sameLines) {
    const pipe: Record<string, string> = {};
    current.forEach((page, pi) => {
      const sub: EngineOutput = new Map([...out].filter(([k]) => k.startsWith(`pdf-pipe|${pi}|`)).map(([k, v]) => [k.slice(`pdf-pipe|${pi}|`.length), v]));
      for (const l of composeRecognition(page, plans[pi]!, sub, { snapshot: 'e3e', selection: 'top1', splitMerged: false }).lines) pipe[`p${page.pageIndex}-l${l.line}`] = l.content;
    });
    texts['PDF reconstruction | pipeline, writing order'] = pipe;
    whole('PDF reconstruction | whole line | skeleton everywhere, left to right', 'pdf-l2r');
  }

  // 5. scores: the comparison page's own scorer, text and mathematics separately
  const categoryOf = (l: RefLine) => { const c = input.tr.lines[l.key]?.category; return typeof c === 'string' ? c : l.guess; };
  const variants: VariantResult[] = Object.entries(texts).map(([name, content]) => {
    const data = { lines: input.ref.lines.map((l) => { const side = { content: content[l.key] ?? '', command: null, possibleCommand: false }; return { key: l.key, number: l.number, mode: l.mode, guess: l.guess, crossedOut: l.crossedOut, strict: side, recommended: side }; }) };
    const s = E.scoreRun(data, input.tr);
    const t = s.runs.strict.tallies.ALL!;
    const split = { text: { c: 0, e: 0 }, math: { c: 0, e: 0 } };
    const perLine = input.ref.lines.map((l) => {
      const p = s.perLine[l.key]?.strict;
      if (p === undefined || p.chars === 0) return NaN;
      const side = E.isMath(categoryOf(l)) || l.mode === 'math' ? split.math : split.text;
      side.c += p.chars; side.e += Math.min(p.charErrors, p.chars);
      return Math.max(0, 1 - p.charErrors / p.chars);
    });
    const acc = (x: { c: number; e: number }) => (x.c === 0 ? NaN : Math.max(0, 1 - x.e / x.c));
    return Object.freeze({ name, chars: E.charAccuracy(t), words: E.wordAccuracy(t), linesExact: t.linesExact, lines: t.lines, textChars: acc(split.text), mathChars: acc(split.math), perLine });
  });

  return Object.freeze({
    evidence: Object.freeze({
      pages: { native: notebook.pages.length, pdf: base.length, order: notebook.pageOrder },
      points, finite, strokesWithPressureVariation: pressureVaried, meanPressure: pressureN === 0 ? NaN : pressureSum / pressureN,
      speedNonZero: speedNZ, directionNonZero: dirNZ, erasedItems: erased, eraserStrokes: erasers, highlighterStrokes: highlighters,
      pointVersions: [...versions].sort(), perPage, sameLines,
    }),
    variants,
    texts,
    jobs: jobs.length,
  });
}
