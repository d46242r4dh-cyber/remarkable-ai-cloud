// E3b: minimal recognition adapter, PageExtraction -> handwriting engine -> RecognitionResult.
//
// Pure and engine-agnostic: no process, file or network access. The engine (for
// example the Windows ink recognizer driven by development tooling) is supplied
// by the caller. The shared contract src/contracts/recognition.ts (owner: Agent 2)
// is used as-is and is not modified; every result is checked with its validator.
//
// Structure comes from geometry (E3a segmentation); symbols come only from the
// engine. Nothing is corrected, completed or guessed: an empty engine answer
// stays empty, alternatives are kept, and ink that is not recognized (crossed
// out, written over, not reconstructed) is listed, never silently dropped.
//
// Measured on the synthetic corpus (scripts/e3b/inkAccuracy.ts): the engine reads
// whole runs best (language context), but sometimes merges words across a measured
// gap and then drops a symbol ("is 7" read as "is"). So runs of several measured
// words are also read word by word, and a merged reading is replaced only when the
// separate readings keep all of its characters (composeRecognition, splitMerged).
// Choosing among the engine's alternatives is opt-in ('math-context') and noted.

import { isRecognitionResult, type RecognitionResult, type RecognizedBlock } from '../contracts/recognition.ts';
import type { PageExtraction } from '../extraction/pageExtraction.ts';

export type Box = readonly [number, number, number, number];

/** One engine call: the ink of these units, in estimated writing order (PlanOptions.strokeOrder). */
export interface InkJob { readonly id: string; readonly units: readonly number[] }

export type Part =
  /** words: one job per measured word of the run (wordFallback), read separately only where the engine merged words. */
  | { readonly kind: 'run'; readonly job: string; readonly words?: readonly string[] }
  | { readonly kind: 'script'; readonly position: 'superscript' | 'subscript'; readonly job: string }
  | { readonly kind: 'fraction'; readonly numerator: string; readonly denominator: string };

export interface LinePlan {
  readonly line: number;
  readonly region: number;
  readonly bbox: Box;
  /** 'math' when segmentation found mathematical structure on the line. */
  readonly mode: 'text' | 'math';
  readonly parts: readonly Part[];
  readonly excluded: {
    readonly crossedOutWords: readonly number[];
    /** Earlier ink of a written-over correction (the later ink is recognized). */
    readonly writtenOverUnits: readonly number[];
    /** Ink without a reconstructed centre-line: the engine cannot be given it. */
    readonly unreconstructedUnits: readonly number[];
  };
}

export interface RecognitionPlan {
  readonly pageIndex: number;
  readonly strokeOrder: StrokeOrderDecision;
  readonly jobs: readonly InkJob[];
  readonly lines: readonly LinePlan[];
  readonly diagrams: ReadonlyArray<{ readonly region: number; readonly kind: string; readonly bbox: Box }>;
}

/** An engine's answer for one word: ranked candidates (best first; UNTRUSTED text) and the job strokes it used. */
export interface EngineWord { readonly candidates: readonly string[]; readonly strokes: readonly number[] }
export type EngineOutput = ReadonlyMap<string, readonly EngineWord[]>;

/** Any handwriting engine: one stroke list per job (points in DIPs, x0 y0 x1 y1 ...). */
export interface HandwritingEngine {
  recognize(jobs: ReadonlyArray<{ readonly id: string; readonly strokes: readonly (readonly number[])[] }>): Promise<EngineOutput>;
}

type Page = PageExtraction;

/** Lines are read as whole runs, split only at 2D structure (fractions, scripts). */
export interface PlanOptions {
  /** Default true: also give the engine each measured word of a multi-word run on its own (see ComposeOptions.splitMerged). */
  readonly wordFallback?: boolean;
  /**
   * Order of the strokes inside each engine job; online recognizers depend on it (E3c-R).
   * - 'auto' (default): estimate the page's writing order from the PDF drawing order. When
   *   drawing order runs against reading order (lines top to bottom, strokes left to right),
   *   the PDF lists strokes newest first, and the order is reversed (see estimateWritingOrder).
   * - 'drawing': PDF drawing order (the E3b/E3c behaviour).
   * - 'reverse-drawing': always reversed.
   * - 'left-to-right': by left edge (no temporal information; measurement only).
   */
  readonly strokeOrder?: 'auto' | 'drawing' | 'reverse-drawing' | 'left-to-right';
}

/** How the strokes of every job were ordered, and on what evidence. */
export interface StrokeOrderDecision {
  readonly used: 'drawing' | 'reverse-drawing' | 'left-to-right';
  readonly requested: NonNullable<PlanOptions['strokeOrder']>;
  /** Kendall tau between drawing order and reading order over the page's strokes, or null when there are fewer than 3. */
  readonly tau: number | null;
  readonly strokes: number;
}

/** |tau| at or above which 'auto' trusts the drawing order's direction. */
export const WRITING_ORDER_MIN_TAU = 0.3;
const MAX_ORDER_STROKES = 3000;

/**
 * Estimates whether the PDF draws strokes in writing order or newest first, from geometry
 * only: Kendall tau between the PDF drawing order of the page's strokes (shapes) and their
 * reading order (line by line, top to bottom by line top, then by left edge). Strongly
 * negative: newest first. Never uses any recognized or expected text.
 */
export function estimateWritingOrder(page: Page): { tau: number | null; strokes: number } {
  const lineTop = new Map<number, number>();
  for (const r of page.regions) for (const l of r.lines) lineTop.set(l.id, l.bbox[1]);
  const lineRank = new Map([...lineTop.entries()].sort((a, b) => a[1] - b[1]).map(([id], i) => [id, i]));
  const unitLine = new Map<number, number>();
  for (const r of page.regions) for (const l of r.lines) for (const w of l.words) for (const g of page.words[w]!.groups) for (const u of page.groups[g]!.units) unitLine.set(u, lineRank.get(l.id)!);
  const shapes = new Map<number, { order: number; line: number; x: number }>();
  for (const u of page.units) {
    const line = unitLine.get(u.id);
    if (line === undefined) continue;
    const s = shapes.get(u.drawingOrder);
    if (s === undefined) shapes.set(u.drawingOrder, { order: u.drawingOrder, line, x: u.bbox[0] });
    else { s.line = Math.min(s.line, line); s.x = Math.min(s.x, u.bbox[0]); }
  }
  const list = [...shapes.values()].slice(0, MAX_ORDER_STROKES);
  if (list.length < 3) return { tau: null, strokes: list.length };
  let concordant = 0, discordant = 0;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!, b = list[j]!;
      const reading = a.line !== b.line ? Math.sign(a.line - b.line) : Math.sign(a.x - b.x);
      const s = Math.sign(a.order - b.order) * reading;
      if (s > 0) concordant++; else if (s < 0) discordant++;
    }
  }
  return { tau: concordant + discordant === 0 ? null : (concordant - discordant) / (concordant + discordant), strokes: list.length };
}

export function planRecognition(page: Page, opts: PlanOptions = {}): RecognitionPlan {
  const jobs: InkJob[] = [];
  const lines: LinePlan[] = [];
  const unitById = new Map(page.units.map((u) => [u.id, u]));
  const group = (id: number) => page.groups[id]!;
  const writtenOver = new Set(page.corrections.flatMap((c) => c.earlier));
  const usable = (u: number) => !writtenOver.has(u) && (unitById.get(u)?.centreline ?? null) !== null;
  const requested = opts.strokeOrder ?? 'auto';
  const est = requested === 'auto' ? estimateWritingOrder(page) : { tau: null, strokes: 0 };
  const used: StrokeOrderDecision['used'] = requested === 'auto'
    ? (est.tau !== null && est.tau <= -WRITING_ORDER_MIN_TAU ? 'reverse-drawing' : 'drawing')
    : requested;
  const strokeOrder: StrokeOrderDecision = Object.freeze({ used, requested, tau: est.tau, strokes: est.strokes });
  const byOrder = (a: number, b: number): number => {
    const A = unitById.get(a)!, B = unitById.get(b)!;
    if (used === 'left-to-right') return A.bbox[0] - B.bbox[0] || a - b;
    const d = A.drawingOrder - B.drawingOrder;
    return (used === 'reverse-drawing' ? -d : d) || a - b; // units of one stroke keep their order
  };

  for (const region of page.regions) {
    for (const line of region.lines) {
      const crossedOutWords: number[] = [];
      const allUnits: number[] = [];
      const top: number[] = [];
      for (const w of line.words) {
        const word = page.words[w]!;
        if (word.crossedOut) { crossedOutWords.push(w); continue; }
        for (const g of word.groups) { top.push(g); allUnits.push(...group(g).units); }
      }
      top.sort((a, b) => group(a).bbox[0] - group(b).bbox[0]);
      const wordOfGroup = new Map(line.words.flatMap((w) => page.words[w]!.groups.map((g) => [g, w] as const)));
      const twoD = top.some((g) => group(g).structure === 'fraction' || group(g).role === 'superscript' || group(g).role === 'subscript');
      const mode: LinePlan['mode'] = twoD || line.kind === 'math' ? 'math' : 'text';
      const parts: Part[] = [];
      const addJob = (units: readonly number[]): string => {
        const id = `p${page.pageIndex}-l${line.id}-j${jobs.length}`;
        jobs.push(Object.freeze({ id, units: Object.freeze([...units].filter(usable).sort(byOrder)) }));
        return id;
      };
      const runPart = (groups: readonly number[]): Part => {
        const job = addJob(groups.flatMap((g) => [...group(g).units]));
        if (opts.wordFallback === false) return { kind: 'run', job };
        const byWord = new Map<number, number[]>();
        for (const g of groups) { const w = wordOfGroup.get(g) ?? -1 - g; (byWord.get(w) ?? byWord.set(w, []).get(w)!).push(...group(g).units); }
        return byWord.size < 2 ? { kind: 'run', job } : { kind: 'run', job, words: Object.freeze([...byWord.values()].map((u) => addJob(u))) };
      };
      if (!twoD) {
        if (allUnits.length > 0) parts.push(runPart(top));
      } else {
        let run: number[] = [];
        const flush = () => { if (run.length > 0) { parts.push(runPart(run)); run = []; } };
        for (const g of top) {
          const G = group(g);
          if (G.structure === 'fraction') {
            flush();
            const side = (role: string) => G.children.filter((c) => group(c).role === role).flatMap((c) => [...group(c).units]);
            parts.push({ kind: 'fraction', numerator: addJob(side('numerator')), denominator: addJob(side('denominator')) });
          } else if (G.role === 'superscript' || G.role === 'subscript') {
            flush();
            parts.push({ kind: 'script', position: G.role, job: addJob(G.units) });
          } else {
            run.push(g);
          }
        }
        flush();
      }
      lines.push(Object.freeze({
        line: line.id, region: region.id, bbox: line.bbox, mode, parts: Object.freeze(parts),
        excluded: Object.freeze({
          crossedOutWords: Object.freeze(crossedOutWords),
          writtenOverUnits: Object.freeze(allUnits.filter((u) => writtenOver.has(u))),
          unreconstructedUnits: Object.freeze(allUnits.filter((u) => !writtenOver.has(u) && (unitById.get(u)?.centreline ?? null) === null)),
        }),
      }));
    }
  }
  const diagrams = page.regions.filter((r) => r.kind === 'diagram' || r.kind === 'graph').map((r) => Object.freeze({ region: r.id, kind: r.kind, bbox: r.bbox }));
  return Object.freeze({ pageIndex: page.pageIndex, strokeOrder, jobs: Object.freeze(jobs), lines: Object.freeze(lines), diagrams: Object.freeze(diagrams) });
}

const DIP_PER_PT = 96 / 72;

/** Engine input for a job: reconstructed centre-lines in DIPs; a dot becomes a minimal two-point stroke. */
export function jobStrokes(page: Page, job: InkJob): number[][] {
  const unitById = new Map(page.units.map((u) => [u.id, u]));
  return job.units.map((id) => {
    const c = unitById.get(id)!.centreline!;
    const pts = c.map((v) => Math.round(v * DIP_PER_PT * 100) / 100);
    if (pts.length === 2) pts.push(pts[0]! + 0.5, pts[1]! + 0.5);
    if (unitById.get(id)!.closed && pts.length >= 4) pts.push(pts[0]!, pts[1]!);
    return pts;
  });
}

export interface ComposedLine {
  readonly line: number;
  readonly region: number;
  readonly bbox: Box;
  readonly mode: 'text' | 'math';
  /** Text, or LaTeX for math (structure from geometry, symbols from the engine). */
  readonly content: string;
  /** Per slot (run, script, numerator, denominator), the engine's ranked candidates for each word read (top first). */
  readonly candidates: ReadonlyArray<ReadonlyArray<readonly string[]>>;
  /** 'ANSWER' only when the whole line is one word whose TOP candidate is exactly "ANSWER". */
  readonly command: 'ANSWER' | null;
  /** ANSWER appears only among alternatives (never triggers). */
  readonly possibleCommand: boolean;
  readonly confidence: number;
  readonly notes: readonly string[];
}

export interface ComposedPage {
  readonly result: RecognitionResult;
  readonly lines: readonly ComposedLine[];
  readonly commands: ReadonlyArray<{ readonly kind: 'ANSWER'; readonly line: number; readonly bbox: Box; readonly units: readonly number[] }>;
}

/** Engine-given confidence is not available from the Windows ink recognizer: these are fixed, documented values. */
export const CONFIDENCE = Object.freeze({ unscored: 0.5, withExclusions: 0.3, diagram: 0.3 });

const LATEX_SPECIAL = /[\\{}^_#$%&~]/g;
const escapeLatex = (s: string) => s.replace(LATEX_SPECIAL, (c) => (c === '\\' ? '\\textbackslash{}' : c === '~' ? '\\textasciitilde{}' : c === '^' ? '\\textasciicircum{}' : `\\${c}`));

/**
 * How a candidate is chosen for each recognized word.
 * - 'top1' (default): always the engine's first candidate. Nothing is changed.
 * - 'math-context' (opt-in, math lines only, every change listed in the line's notes), choosing
 *   ONLY among the engine's own candidates:
 *   R1 a punctuation-only first candidate (, . ! ' and similar) gives way to the first
 *      candidate containing a letter or digit;
 *   R2 a single UPPERCASE letter whose lowercase form the engine also offers becomes
 *      lowercase when its ink is clearly shorter than digits recognized at the same scale
 *      on the line (height ratio below 0.75; scripts compared with scripts, fraction parts
 *      with fraction parts). Never the other way: lowercase letters with ascenders are as
 *      tall as digits. No digit reference, no change.
 */
export type Selection = 'top1' | 'math-context';
const PUNCTUATION_ONLY = /^[\s,.'`!•°·:;"\u2018\u2019\u201c\u201d]+$/u;

export interface ComposeOptions {
  readonly snapshot: string;
  readonly selection?: Selection;
  /**
   * Default true. Where a plan run has per-word jobs and the engine read two or more
   * measured words (separated by a measured gap) as one word, that reading is replaced
   * by the engine's readings of each word on its own, ONLY if those readings keep every
   * character of the in-context reading in order (top candidates, spaces ignored). So a
   * split never changes a recognized character: it restores the measured spaces, and
   * symbols the in-context reading dropped ("=5" read as "5"). Each split is noted.
   * Otherwise the in-context reading is kept.
   */
  readonly splitMerged?: boolean;
}

interface Read { readonly w: EngineWord; readonly job: string }
/** True when every character of a appears in b in the same order. */
function isSubsequence(a: string, b: string): boolean {
  let i = 0;
  for (const ch of b) if (i < a.length && ch === a[i]) i++;
  return i === a.length;
}
interface Slot { readonly kind: 'run' | 'superscript' | 'subscript' | 'numerator' | 'denominator'; readonly reads: readonly Read[] }

export function composeRecognition(page: Page, plan: RecognitionPlan, output: EngineOutput, ctx: ComposeOptions): ComposedPage {
  const unitById = new Map(page.units.map((u) => [u.id, u]));
  const jobById = new Map(plan.jobs.map((j) => [j.id, j]));
  const readsOf = (jobId: string): Read[] => {
    const job = jobById.get(jobId)!;
    const left = (w: EngineWord) => Math.min(...w.strokes.map((s) => unitById.get(job.units[s]!)?.bbox[0] ?? Infinity));
    return [...(output.get(jobId) ?? [])].sort((a, b) => left(a) - left(b)).map((w) => ({ w, job: jobId }));
  };
  const inkHeight = (r: Read): number => {
    const job = jobById.get(r.job)!;
    const ys = r.w.strokes.flatMap((k) => { const b = unitById.get(job.units[k]!)?.bbox; return b === undefined ? [] : [b[1], b[3]]; });
    return ys.length > 0 ? Math.max(...ys) - Math.min(...ys) : 0;
  };

  /** A run's readings: the whole-run reading, except where the engine merged measured words. */
  const runReads = (part: Extract<Part, { kind: 'run' }>, notes: string[]): Read[] => {
    const reads = readsOf(part.job);
    if (ctx.splitMerged === false || part.words === undefined || part.words.length < 2) return reads;
    const units = jobById.get(part.job)!.units;
    const owner = new Map<number, number>();
    part.words.forEach((wj, i) => { for (const u of jobById.get(wj)!.units) owner.set(u, i); });
    const sets = reads.map((r) => new Set(r.w.strokes.map((s) => owner.get(units[s]!)).filter((i): i is number => i !== undefined)));
    const parent = reads.map((_, i) => i);
    const find = (i: number): number => { while (parent[i] !== i) i = parent[i]!; return i; };
    for (let i = 0; i < reads.length; i++) for (let j = i + 1; j < reads.length; j++) if ([...sets[i]!].some((x) => sets[j]!.has(x))) parent[find(j)] = find(i);
    const clusters = new Map<number, number[]>();
    reads.forEach((_, i) => { const r = find(i); (clusters.get(r) ?? clusters.set(r, []).get(r)!).push(i); });
    const out: Read[] = [];
    for (const members of [...clusters.values()].sort((a, b) => a[0]! - b[0]!)) {
      const measured = [...new Set(members.flatMap((i) => [...sets[i]!]))].sort((a, b) => a - b);
      const separate = measured.map((i) => readsOf(part.words![i]!));
      const inContext = members.map((i) => reads[i]!.w.candidates[0] ?? '').join('').replace(/\s+/gu, '');
      const alone = separate.flat().map((r) => r.w.candidates[0] ?? '').join('').replace(/\s+/gu, '');
      if (measured.length >= 2 && separate.every((r) => r.length > 0) && isSubsequence(inContext, alone)) {
        notes.push(`engine read ${measured.length} measured words as ${members.length === 1 ? 'one word' : `${members.length} words`} ("${inContext}"); read separately as "${separate.map((r) => r.map((x) => x.w.candidates[0] ?? '').join(' ')).join(' ')}"${alone.length > inContext.length ? `, ${alone.length - inContext.length} dropped symbol(s) recovered` : ', spaces restored'}`);
        out.push(...separate.flat());
      } else {
        out.push(...members.map((i) => reads[i]!));
      }
    }
    return out;
  };

  const lines: ComposedLine[] = [];
  const commands: Array<ComposedPage['commands'][number]> = [];
  const blocks: RecognizedBlock[] = [];
  const toBBox = (b: Box) => ({ x: Math.max(0, b[0]), y: Math.max(0, b[1]), width: Math.max(0, b[2] - Math.max(0, b[0])), height: Math.max(0, b[3] - Math.max(0, b[1])) });

  for (const lp of plan.lines) {
    const notes: string[] = [];
    const slots: Slot[] = lp.parts.flatMap((part): Slot[] =>
      part.kind === 'run' ? [{ kind: 'run', reads: runReads(part, notes) }]
        : part.kind === 'script' ? [{ kind: part.position, reads: readsOf(part.job) }]
          : [{ kind: 'numerator', reads: readsOf(part.numerator) }, { kind: 'denominator', reads: readsOf(part.denominator) }]);

    // candidate choice: strict top-1 unless the opt-in math-context selection applies
    const text = new Map<Read, string>();
    for (const s of slots) for (const r of s.reads) text.set(r, r.w.candidates[0] ?? '');
    if (ctx.selection === 'math-context' && lp.mode === 'math') {
      const cls = (k: Slot['kind']) => (k === 'run' ? 'base' : k === 'numerator' || k === 'denominator' ? 'fraction' : 'script');
      const items = slots.flatMap((s) => s.reads.map((r) => ({ r, cls: cls(s.kind), height: inkHeight(r) })));
      for (const it of items) {
        const first = text.get(it.r)!;
        const alt = PUNCTUATION_ONLY.test(first) ? it.r.w.candidates.find((c) => /[\p{L}\p{N}]/u.test(c)) : undefined;
        if (alt !== undefined) { text.set(it.r, alt); notes.push(`math-context R1 "${first}" -> "${alt}"`); }
      }
      for (const it of items) {
        const upper = text.get(it.r)!;
        if (!/^\p{Lu}$/u.test(upper) || upper.toLowerCase() === upper || !it.r.w.candidates.includes(upper.toLowerCase()) || it.height <= 0) continue;
        const ref = items.filter((d) => d.cls === it.cls && /^\p{N}+$/u.test(text.get(d.r)!) && d.height > 0).map((d) => d.height).sort((a, b) => a - b);
        const ratio = ref.length > 0 ? it.height / ref[Math.floor(ref.length / 2)]! : NaN;
        if (ratio < 0.75) { text.set(it.r, upper.toLowerCase()); notes.push(`math-context R2 "${upper}" -> "${upper.toLowerCase()}" (height ratio ${ratio.toFixed(2)})`); }
      }
    }
    const words = (s: Slot) => s.reads.map((r) => text.get(r)!);

    let content = '';
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i]!;
      if (lp.mode === 'text') { content += (content === '' ? '' : ' ') + words(s).join(' '); continue; }
      if (s.kind === 'run') content += escapeLatex(words(s).join(' '));
      else if (s.kind === 'superscript' || s.kind === 'subscript') content += `${s.kind === 'superscript' ? '^' : '_'}{${escapeLatex(words(s).join(''))}}`;
      else if (s.kind === 'numerator') content += `\\frac{${escapeLatex(words(s).join(' '))}}{${escapeLatex(words(slots[++i]!).join(' '))}}`;
    }
    if (lp.excluded.crossedOutWords.length > 0) notes.push('crossed-out words not recognized');
    if (lp.excluded.writtenOverUnits.length > 0) notes.push('earlier ink of a written-over correction not recognized');
    if (lp.excluded.unreconstructedUnits.length > 0) notes.push('ink without a reconstructed centre-line not recognized');
    if (slots.some((s) => words(s).join('') === '')) notes.push('engine returned nothing for part of the line');
    const candidates = slots.map((s) => s.reads.map((r) => [...r.w.candidates]));
    const only = lp.mode === 'text' && slots.length === 1 ? slots[0]!.reads : [];
    const command = only.length === 1 && only[0]!.w.candidates[0] === 'ANSWER' && lp.excluded.crossedOutWords.length === 0 ? 'ANSWER' as const : null;
    const possibleCommand = command === null && candidates.some((p) => p.some((c) => c.includes('ANSWER')));
    const confidence = notes.length > 0 ? CONFIDENCE.withExclusions : CONFIDENCE.unscored;
    lines.push(Object.freeze({ line: lp.line, region: lp.region, bbox: lp.bbox, mode: lp.mode, content, candidates: Object.freeze(candidates), command, possibleCommand, confidence, notes: Object.freeze(notes) }));
    if (command !== null) {
      commands.push(Object.freeze({ kind: 'ANSWER', line: lp.line, bbox: lp.bbox, units: jobById.get(only[0]!.job)!.units }));
    } else if (content !== '') {
      blocks.push({ kind: lp.mode, content, confidence, bbox: toBBox(lp.bbox) });
    }
  }
  for (const d of plan.diagrams) blocks.push({ kind: 'diagram', content: '', confidence: CONFIDENCE.diagram, bbox: toBBox(d.bbox) });
  const result: RecognitionResult = { snapshot: ctx.snapshot, pageIndex: page.pageIndex, blocks };
  if (!isRecognitionResult(result)) throw new Error('composed result does not satisfy the shared RecognitionResult contract');
  return Object.freeze({ result, lines: Object.freeze(lines), commands: Object.freeze(commands) });
}

/** Convenience: plan, call the engine once for the page, compose. */
export async function recognizePage(page: Page, engine: HandwritingEngine, opts: ComposeOptions & PlanOptions): Promise<ComposedPage & { readonly plan: RecognitionPlan }> {
  const plan = planRecognition(page, opts);
  const output = await engine.recognize(plan.jobs.filter((j) => j.units.length > 0).map((j) => ({ id: j.id, strokes: jobStrokes(page, j) })));
  return Object.freeze({ ...composeRecognition(page, plan, output, opts), plan });
}
