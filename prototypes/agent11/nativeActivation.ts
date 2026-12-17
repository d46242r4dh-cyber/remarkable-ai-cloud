// EXPERIMENTAL — Agent 11 native-page activation gate. NOT production code; synthetic data only.
// Pure: only `./` imports, no I/O, no network, no Node built-ins.
//
// Rule: an incomplete, corrupt or unsupported native page can NEVER produce a confident command activation.
//   - Agent 2's detector stays the SINGLE gate for recognizing commands; this gate can only REMOVE events after it.
//     It never creates an event and never raises or lowers a confidence.
//   - A page that could not be read completely may hide a LOCK AI (typed text, unknown blocks, unread layers, a
//     scrolled region). So if ANY page of the document is not complete, ANSWER is suspended and UNLOCK AI is refused
//     for the WHOLE document ("suspend answering when a possible LOCK AI cannot be validated").
//   - A page the document lists but whose page file is absent is MISSING (content unknown), never blank: it suspends
//     ANSWER and UNLOCK AI like any other incomplete page (O-N1).
//   - LOCK AI is always passed on: locking is the safe direction, and the lock wins.
// Reasons are fixed codes with page positions only: never content, ids or offsets.

import { fail, PrototypeError } from './common.ts';
import { nativeToPageInk, parseRmV6, FRAME_226DPI, type NativeInkPage, type PageFrame, type RmPageV6 } from './nativeNotebook.ts';
import { RMDOC_LIMITS, type NativeDocument } from './nativeDocument.ts';

/**
 * - complete:   a page file was read in full (`blank` true when it holds no ink: a CONFIRMED blank page)
 * - incomplete: read, but something on it was not interpreted or its geometry is unverified
 * - unreadable: a page file exists but was refused
 * - missing:    the document lists the page but the archive has NO page file for it. Its content is UNKNOWN: it is
 *               never assumed blank (O-N1, owner decision; reconsider only after the controlled retrieval shows that
 *               the tablet writes a page file for every page with ink, acceptance check A4)
 */
export type NativePageStatus = 'complete' | 'incomplete' | 'unreadable' | 'missing';
export interface NativePageAssessment {
  readonly index: number;
  readonly pageId: string;
  readonly status: NativePageStatus;
  /** True only for a page file that was read completely and holds no ink. Never true for a missing page. */
  readonly blank: boolean;
  /** Fixed codes: parser integrity reasons, 'outside-default-frame', or the refusal code of an unreadable page. */
  readonly reasons: readonly string[];
  readonly strokes: number;
  /** Parsed page and its ink in page points (null when unreadable or without ink). Callers must not log them. */
  readonly page: RmPageV6 | null;
  readonly ink: NativeInkPage | null;
}
export interface NativeDocumentAssessment {
  readonly documentId: string;
  readonly sha256: string;
  readonly pages: readonly NativePageAssessment[];
  readonly complete: boolean;
}

/** Parses every page of a document that has ink; a page that fails to parse is 'unreadable', never dropped. */
export function assessNativeDocument(doc: NativeDocument, frame: PageFrame = FRAME_226DPI, limits: { readonly maxDocumentPoints: number; readonly maxDocumentLines: number; readonly maxDocumentBlocks: number } = RMDOC_LIMITS): NativeDocumentAssessment {
  // One budget for the whole document (memory floor): a page that would exceed it is unreadable, never cut short.
  let pointsLeft = limits.maxDocumentPoints, linesLeft = limits.maxDocumentLines, blocksLeft = limits.maxDocumentBlocks;
  const pages = doc.pages.map((p): NativePageAssessment => {
    if (p.rm === null) return Object.freeze({ index: p.index, pageId: p.pageId, status: 'missing' as const, blank: false, reasons: Object.freeze(['no-page-file']), strokes: 0, page: null, ink: null });
    let page: RmPageV6;
    try { page = parseRmV6(p.rm, { maxPoints: pointsLeft, maxLines: linesLeft, maxBlocks: blocksLeft }); } catch (e) {
      const code = e instanceof PrototypeError ? e.code : 'UNEXPECTED';
      if (code === 'TOO_LARGE') pointsLeft = linesLeft = blocksLeft = 0;   // budget spent: later pages build nothing either
      return Object.freeze({ index: p.index, pageId: p.pageId, status: 'unreadable' as const, blank: false, reasons: Object.freeze([code]), strokes: 0, page: null, ink: null });
    }
    pointsLeft -= page.lines.reduce((n, l) => n + l.points.length, 0);
    linesLeft -= page.lines.length;
    blocksLeft -= page.blocks;
    const ink = nativeToPageInk(page, frame);
    const complete = ink.complete;
    // Blank only when nothing at all is on the page: no ink, no excluded lines (erasers, highlighters, unknown tools).
    const blank = complete && page.lines.length === 0;
    return Object.freeze({ index: p.index, pageId: p.pageId, status: complete ? 'complete' as const : 'incomplete' as const, blank, reasons: ink.cautions, strokes: ink.strokes.length, page, ink });
  });
  const extra = doc.content.unrecognized > 0;   // page-list entries that could not be read: some page may be missing
  return Object.freeze({ documentId: doc.documentId, sha256: doc.sha256, pages: Object.freeze(pages), complete: !extra && pages.every((p) => p.status === 'complete') });
}

export interface NativeActivationPolicy {
  readonly answer: 'allowed' | 'suspended';
  readonly unlock: 'allowed' | 'refused';
  readonly lock: 'honoured';
  /** e.g. ['page-1:typed-text', 'page-3:RM_FORMAT', 'content:unrecognized-pages'] */
  readonly reasons: readonly string[];
}

export function nativeActivationPolicy(a: NativeDocumentAssessment): NativeActivationPolicy {
  const reasons: string[] = [];
  for (const p of a.pages) for (const r of p.status === 'complete' ? [] : p.reasons.length > 0 ? p.reasons : ['incomplete']) reasons.push(`page-${p.index}:${r}`);
  if (a.pages.every((p) => p.status === 'complete') && !a.complete) reasons.push('content:unrecognized-pages');
  const ok = reasons.length === 0;
  return Object.freeze({ answer: ok ? 'allowed' as const : 'suspended' as const, unlock: ok ? 'allowed' as const : 'refused' as const, lock: 'honoured' as const, reasons: Object.freeze(reasons) });
}

/** The shared ActivationEvent, structurally (src/contracts/recognition.ts; nothing imported). */
export interface ActivationEventLike { readonly kind: 'ANSWER' | 'LOCK_AI' | 'UNLOCK_AI'; readonly pageIndex: number; readonly confidence: number }

/**
 * Applies the policy to events ALREADY produced by Agent 2's detector. Events are passed on unchanged or withheld;
 * an ANSWER or UNLOCK AI on a page the assessment does not know is withheld too.
 */
export function gateNativeActivations<E extends ActivationEventLike>(events: readonly E[], a: NativeDocumentAssessment, policy = nativeActivationPolicy(a)): {
  readonly passed: readonly E[]; readonly withheld: readonly { readonly event: E; readonly reason: string }[];
} {
  if (!Array.isArray(events)) fail('INVALID_INPUT', 'events expected');
  const known = new Map(a.pages.map((p) => [p.index, p.status]));
  const passed: E[] = [], withheld: { event: E; reason: string }[] = [];
  for (const e of events) {
    if (e.kind === 'LOCK_AI') { passed.push(e); continue; }
    const status = known.get(e.pageIndex);
    if (status === undefined) withheld.push({ event: e, reason: 'unknown-page' });
    else if (e.kind === 'ANSWER' && policy.answer !== 'allowed') withheld.push({ event: e, reason: 'answer-suspended:document-incomplete' });
    else if (e.kind === 'UNLOCK_AI' && policy.unlock !== 'allowed') withheld.push({ event: e, reason: 'unlock-refused:document-incomplete' });
    else if (e.kind !== 'ANSWER' && e.kind !== 'UNLOCK_AI') withheld.push({ event: e, reason: 'unknown-kind' });
    else passed.push(e);
  }
  return Object.freeze({ passed: Object.freeze(passed), withheld: Object.freeze(withheld.map((w) => Object.freeze(w))) });
}
