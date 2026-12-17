// EXPERIMENTAL — Agent 11 native notebook integration adapters. NOT production code; synthetic data only.
// Pure: only `./` imports, no I/O, no network, no Node built-ins, no activation, no automatic recalculation.
//
// Connects NATIVE notebook information (page identity, pen-stroke writing order, completeness) with recognized lines
// to the existing consumers:
//   search      → Record2 for Agent 11 search (stable native page keys; alternatives searchable but flagged)
//   context     → which lines were written BEFORE a command (time order, not position), for Agent 2 to use
//   variables   → Agent 3 `analyzeVariables` input (VariableLine[]) in writing order with stable line ids
//   recalculation → an explicit request for Agent 3 `proposeRecalculation`, refused unless evaluation is safe
// Rules (Agent 8 ADVANCED-RECOGNITION-REQUIREMENTS §3, Agent 2 reading.ts):
//   - alternatives travel with content; a result-changing or unsupported alternative blocks evaluation (clarify);
//   - coverage gates everything that evaluates: an incomplete page ANYWHERE in the document blocks evaluation;
//   - an unscored or uncalibrated reading is passed as Agent 2's 0.5 placeholder (UNSCORED), never as certain
//     and never as an invented score; no threshold is lowered;
//   - no feature here sees or creates commands; crossed-out lines are never definitions.
// Recognition itself happens elsewhere (Agent 1 native entry → engine → Agent 2 PageReading). Lines arrive here in
// PAGE POINTS (top-left, y down), the frame of NativeInkPage.

import { fail, isOpaqueId } from './common.ts';
import { sha256Hex } from './nativeDocument.ts';
import type { NativeDocumentAssessment } from './nativeActivation.ts';
import type { NativeInkPage } from './nativeNotebook.ts';
import type { Block2, Record2, SourceKind, Subject } from './searchV2.ts';

export const UNSCORED_CONFIDENCE = 0.5;   // Agent 2 reading.ts UNSCORED_CONFIDENCE: below every threshold
export const NATIVE_INTEGRATION_LIMITS = Object.freeze({ maxLinesPerPage: 400, maxCandidates: 8, maxChars: 4000, lineMarginPt: 2 });

export type AmbiguityClass = 'exact' | 'equivalent' | 'result-changing' | 'unsupported';   // Agent 8 ambiguity.ts
export interface ReadingAlternative { readonly content: string; readonly score?: number; readonly ambiguityClass?: AmbiguityClass }
/** One recognized line of a native page (Agent 2 ReadingLine shape, bbox in page points). UNTRUSTED content. */
export interface NativeLineReading {
  readonly kind: 'text' | 'math' | 'diagram';
  readonly bbox: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** Ranked readings, best first; [0] is delivered. Classes are relative to [0] (Agent 8 catalogue). */
  readonly candidates: readonly ReadingAlternative[];
  readonly struck?: boolean;
}
export interface NativeRecognizedPage {
  readonly pageIndex: number;
  /** True only when scores are calibrated probabilities (Agent 2 ReadingSourceInfo.calibrated). */
  readonly calibrated: boolean;
  readonly lines: readonly NativeLineReading[];
}

// ------------------------------------------------------------------------------------------------ ink ↔ lines

export interface LinkedLine {
  readonly line: number;                 // index in NativeRecognizedPage.lines
  /** Stable id: native page id + hash of the line's own pen points (same ink → same id across exports). */
  readonly lineId: string;
  /** Writing-order indices (NativeStroke.order) of the strokes in this line, ascending. */
  readonly strokes: readonly number[];
  readonly firstWritten: number | null;
  readonly lastWritten: number | null;
  /** Number of separate writing sessions: ink added to the line after other lines were written counts as a revision. */
  readonly sessions: number;
  /** Lines (indices) that were written in between this line's sessions: this line was amended after them. */
  readonly amendedAfter: readonly number[];
}

const inBox = (b: NativeLineReading['bbox'], x: number, y: number, m: number) => x >= b.x - m && x <= b.x + b.width + m && y >= b.y - m && y <= b.y + b.height + m;

/** Assigns each native stroke to the smallest line box containing its centre; reports time order per line. */
export function linkLinesToInk(page: NativeRecognizedPage, ink: NativeInkPage, pageId: string): LinkedLine[] {
  checkPage(page);
  if (!isOpaqueId(pageId)) fail('INVALID_INPUT', 'page id');
  const m = NATIVE_INTEGRATION_LIMITS.lineMarginPt;
  const owner = new Map<number, number>();
  for (const s of ink.strokes) {
    const cx = (s.bbox[0] + s.bbox[2]) / 2, cy = (s.bbox[1] + s.bbox[3]) / 2;
    let best = -1, area = Infinity;
    page.lines.forEach((l, i) => { const a = l.bbox.width * l.bbox.height; if (inBox(l.bbox, cx, cy, m) && a < area) { best = i; area = a; } });
    if (best >= 0) owner.set(s.order, best);
  }
  const byLine = page.lines.map(() => [] as number[]);
  for (const [stroke, line] of owner) byLine[line]!.push(stroke);
  const order = [...owner.keys()].sort((a, b) => a - b);
  return page.lines.map((_, i) => {
    const mine = byLine[i]!.sort((a, b) => a - b);
    let sessions = 0;
    const amended = new Set<number>();
    for (let k = 0; k < mine.length; k++) {
      if (k === 0) { sessions = 1; continue; }
      const between = order.filter((o) => o > mine[k - 1]! && o < mine[k]!).map((o) => owner.get(o)!).filter((l) => l !== i);
      if (between.length > 0) { sessions++; for (const l of between) amended.add(l); }
    }
    const pts: number[] = [];
    for (const o of mine) { const s = ink.strokes[o]!; for (const v of s.points) pts.push(Math.round(v * 100)); }
    const hash = sha256Hex(new TextEncoder().encode(pts.join(','))).slice(0, 16);
    return Object.freeze({ line: i, lineId: `${pageId}:${mine.length === 0 ? `noink${i}` : hash}`, strokes: Object.freeze(mine), firstWritten: mine[0] ?? null, lastWritten: mine.at(-1) ?? null,
      sessions, amendedAfter: Object.freeze([...amended].sort((a, b) => a - b)) });
  });
}

/** Lines in the order they were STARTED (first stroke); lines without linked ink follow in reading order. */
export function writingOrder(linked: readonly LinkedLine[]): number[] {
  const withInk = linked.filter((l) => l.firstWritten !== null).sort((a, b) => a.firstWritten! - b.firstWritten!);
  return [...withInk, ...linked.filter((l) => l.firstWritten === null)].map((l) => l.line);
}

// ------------------------------------------------------------------------------------------------ context (for Agent 2)

/**
 * Which lines were written before / after the line holding a command, by TIME (native order), nearest first. A
 * question written below an ANSWER but before it in time is found; a line squeezed in later is not context. Agent 2
 * decides what to use; nothing here activates anything.
 */
export function contextByWritingTime(linked: readonly LinkedLine[], commandLine: number): { readonly before: readonly number[]; readonly after: readonly number[]; readonly unlinked: readonly number[] } {
  const cmd = linked[commandLine];
  if (cmd === undefined || cmd.firstWritten === null) fail('INVALID_INPUT', 'command line has no linked ink');
  const t = cmd.firstWritten;
  const others = linked.filter((l) => l.line !== commandLine);
  return Object.freeze({
    before: Object.freeze(others.filter((l) => l.firstWritten !== null && l.firstWritten < t).sort((a, b) => b.lastWritten! - a.lastWritten!).map((l) => l.line)),
    after: Object.freeze(others.filter((l) => l.firstWritten !== null && l.firstWritten > t).sort((a, b) => a.firstWritten! - b.firstWritten!).map((l) => l.line)),
    unlinked: Object.freeze(others.filter((l) => l.firstWritten === null).map((l) => l.line)),
  });
}

// ------------------------------------------------------------------------------------------------ variables and recalculation (Agent 3)

/** Agent 3 VariableLine, structurally (src/subjects/math/variables.ts). */
export interface VariableLineLike { readonly text: string; readonly lineId?: string; readonly page?: number; readonly confidence?: number }
export interface VariableInput {
  readonly lines: readonly VariableLineLike[];
  /** False when anything that evaluates must refuse: incomplete document, unresolved result-changing reading. */
  readonly evaluate: boolean;
  readonly reasons: readonly string[];
  /** Lines needing the student's clarification before evaluation (result-changing or unsupported alternatives). */
  readonly clarify: readonly { readonly page: number; readonly line: number; readonly lineId: string }[];
  readonly excluded: { readonly struck: number; readonly diagram: number };
}

/**
 * Builds Agent 3's input from the document's recognized native pages, page by page in document order and, within a
 * page, in WRITING order (so a later correction comes later even when written higher up). Confidence: the reading's
 * score only when calibrated, otherwise the 0.5 placeholder (Agent 3 then marks the value uncertain and unused).
 */
export function toVariableInput(a: NativeDocumentAssessment, pages: readonly NativeRecognizedPage[]): VariableInput {
  const reasons: string[] = [];
  if (!a.complete) reasons.push('document-incomplete');
  const lines: VariableLineLike[] = [];
  const clarify: { page: number; line: number; lineId: string }[] = [];
  let struck = 0, diagram = 0;
  const byIndex = new Map(a.pages.map((p) => [p.index, p]));
  for (const page of [...pages].sort((x, y) => x.pageIndex - y.pageIndex)) {
    const ap = byIndex.get(page.pageIndex);
    if (ap === undefined) { reasons.push(`page-${page.pageIndex}:not-in-document`); continue; }
    if (ap.ink === null) { if (page.lines.length > 0) reasons.push(`page-${page.pageIndex}:no-ink`); continue; }
    // Writing order decides which of two definitions is the correction; with tied (concurrent) strokes it is uncertain.
    // Across layers, writing order is not in the format (A1 dc8c303 likewise marks such a page orderCertain: false):
    // a page whose live strokes lie in more than one layer is treated like a tie (A8 #12 question N2). An empty layer
    // adds no strokes, so it creates no ambiguity (#21 cross-check).
    if ((ap.ink.orderTies > 0 || new Set(ap.page?.lines.map((l) => l.parent) ?? []).size > 1) && page.lines.length > 0) reasons.push(`page-${page.pageIndex}:order-ambiguous`);
    const linked = linkLinesToInk(page, ap.ink, ap.pageId);
    for (const i of writingOrder(linked)) {
      const l = page.lines[i]!, top = l.candidates[0]!;
      if (l.kind === 'diagram') { diagram++; continue; }
      if (l.struck === true) { struck++; continue; }
      if (linked[i]!.firstWritten === null) reasons.push(`page-${page.pageIndex}:line-without-ink`);
      if (l.candidates.slice(1).some((c) => c.ambiguityClass === 'result-changing' || c.ambiguityClass === 'unsupported')
        || top.ambiguityClass === 'unsupported') clarify.push({ page: page.pageIndex, line: i, lineId: linked[i]!.lineId });
      const confidence = page.calibrated && top.score !== undefined ? top.score : UNSCORED_CONFIDENCE;
      lines.push(Object.freeze({ text: top.content, lineId: linked[i]!.lineId, page: page.pageIndex, confidence }));
    }
  }
  if (clarify.length > 0) reasons.push('result-changing-alternatives');
  return Object.freeze({ lines: Object.freeze(lines), evaluate: reasons.length === 0, reasons: Object.freeze([...new Set(reasons)]), clarify: Object.freeze(clarify),
    excluded: Object.freeze({ struck, diagram }) });
}

/**
 * An EXPLICIT recalculation request (the student asked, through ANSWER): the arguments for Agent 3's
 * proposeRecalculation, or a refusal. Never automatic; the result of Agent 3 is a proposal, not a delivery.
 */
export function recalculationRequest(input: VariableInput, change: { readonly symbol: string; readonly text: string }, trigger: 'answer-command' | 'automatic'):
  { readonly status: 'ready'; readonly lines: readonly VariableLineLike[]; readonly change: { readonly symbol: string; readonly text: string } } | { readonly status: 'refused'; readonly reasons: readonly string[] } {
  if (trigger !== 'answer-command') return Object.freeze({ status: 'refused' as const, reasons: Object.freeze(['automatic-recalculation-disabled']) });
  if (typeof change?.symbol !== 'string' || typeof change.text !== 'string' || change.symbol.length === 0 || change.text.length > NATIVE_INTEGRATION_LIMITS.maxChars) fail('INVALID_INPUT', 'change');
  if (!input.evaluate) return Object.freeze({ status: 'refused' as const, reasons: input.reasons });
  return Object.freeze({ status: 'ready' as const, lines: input.lines, change: Object.freeze({ symbol: change.symbol, text: change.text }) });
}

// ------------------------------------------------------------------------------------------------ search

export interface NativeSearchMeta { readonly notebook: string; readonly date: string; readonly source: SourceKind; readonly subject: Subject; readonly topics?: readonly string[] }

/**
 * One recognized native page → one search record. Page key = `nat-<page id>` (stable across exports, unlike PDF page
 * positions); snapshot = archive SHA-256 prefix. Primary readings are blocks; alternatives (up to the limit) follow
 * as `alternativeOf` blocks with their own score or the placeholder. Diagrams and crossed-out lines are not indexed.
 * Pages of an incomplete document are indexed (search does not evaluate) but the result says so.
 */
export function toNativeSearchRecord(a: NativeDocumentAssessment, page: NativeRecognizedPage, meta: NativeSearchMeta): { readonly record: Record2; readonly documentComplete: boolean; readonly skipped: number } {
  checkPage(page);
  const ap = a.pages.find((p) => p.index === page.pageIndex);
  if (ap === undefined) fail('INVALID_INPUT', 'page not in document');
  const blocks: Block2[] = [];
  let skipped = 0;
  const score = (c: ReadingAlternative) => (page.calibrated && c.score !== undefined ? c.score : UNSCORED_CONFIDENCE);
  for (const l of page.lines) {
    if (l.kind === 'diagram' || l.struck === true) { skipped++; continue; }
    const primary = blocks.length;
    blocks.push({ kind: l.kind, content: l.candidates[0]!.content, confidence: score(l.candidates[0]!) });
    for (const c of l.candidates.slice(1, NATIVE_INTEGRATION_LIMITS.maxCandidates)) if (c.content !== l.candidates[0]!.content) blocks.push({ kind: l.kind, content: c.content, confidence: Math.min(score(c), UNSCORED_CONFIDENCE), alternativeOf: primary });
  }
  const record: Record2 = { notebook: meta.notebook, pageKey: `nat-${ap!.pageId}`, pageIndex: page.pageIndex, snapshot: `sha256-${a.sha256.slice(0, 32)}`, date: meta.date,
    source: meta.source, subject: meta.subject, topics: [...(meta.topics ?? [])], blocks };
  return Object.freeze({ record, documentComplete: a.complete, skipped });
}

function checkPage(page: NativeRecognizedPage): void {
  if (!Number.isSafeInteger(page?.pageIndex) || page.pageIndex < 0 || !Array.isArray(page.lines)) fail('INVALID_INPUT', 'recognized page');
  if (page.lines.length > NATIVE_INTEGRATION_LIMITS.maxLinesPerPage) fail('LIMIT_EXCEEDED', 'too many lines');
  for (const l of page.lines) {
    const b = l?.bbox;
    if (b === undefined || ![b.x, b.y, b.width, b.height].every(Number.isFinite) || b.width < 0 || b.height < 0) fail('INVALID_INPUT', 'line box');
    if (!Array.isArray(l.candidates) || l.candidates.length === 0 || l.candidates.length > NATIVE_INTEGRATION_LIMITS.maxCandidates * 4) fail('INVALID_INPUT', 'candidates');
    for (const c of l.candidates) {
      if (typeof c?.content !== 'string' || c.content.length > NATIVE_INTEGRATION_LIMITS.maxChars) fail('INVALID_INPUT', 'candidate');
      if (c.score !== undefined && !(c.score >= 0 && c.score <= 1)) fail('INVALID_INPUT', 'score');
    }
  }
}
