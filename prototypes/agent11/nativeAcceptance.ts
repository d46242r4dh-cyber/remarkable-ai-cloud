// EXPERIMENTAL — Agent 11 native-format acceptance checks for the controlled tablet retrieval (E3e). Synthetic only.
// Pure: only `./` imports, no I/O, no network, no Node built-ins.
//
// The owner writes the SYNTHETIC protocol notebook below on the tablet (no private content); Agent 1 retrieves it
// (two .rmdoc exports and one PDF) under the owner's approval. These checks turn every format assumption of
// NATIVE-NOTEBOOK-COMPATIBILITY.md into a measured pass/fail. The report holds NUMBERS, BOOLEANS and FIXED CODES only:
// no ids, names, coordinates, text or bytes, so it can be shared.

import { fail } from './common.ts';
import { alignNativeToUnits, type NativeStroke, type PageFrame } from './nativeNotebook.ts';
import { sha256Hex, type NativeDocument } from './nativeDocument.ts';
import { assessNativeDocument, nativeActivationPolicy, type NativeDocumentAssessment } from './nativeActivation.ts';
import { identifyNativeTemplates, templateRegionsOnNativePage, type RegisteredTemplate } from './nativeTemplates.ts';

/** What the owner is asked to write (fineliner, any colour). Mirrored in docs/agent11/NATIVE-ACCEPTANCE-PROTOCOL.md. */
export const NATIVE_ACCEPTANCE_PROTOCOL = Object.freeze({
  pages: 4,
  page1: { template: 'Blank', bars: 5, then: 'one horizontal bar drawn right to left, below the bars' },
  page2: { template: 'Lined', bars: 3, erase: 'erase the middle bar completely with the eraser' },
  page3: { template: 'Blank', typed: 'type one word with the keyboard', bars: 1 },
  page4: { template: 'Blank', empty: true },
  exports: 'two .rmdoc exports without any change in between, and one PDF export',
  templateDocument: 'optional: import a bridge-generated template PDF; on its first page draw one stroke from the top-left to the bottom-right corner of the first write box',
});

export type CheckStatus = 'pass' | 'fail' | 'not-run';
export interface AcceptanceCheck { readonly id: string; readonly what: string; readonly status: CheckStatus; readonly values: Readonly<Record<string, number | boolean | string>> }
export interface AcceptanceInput {
  /** One or two readings of the protocol notebook (readNativeDocument), first export first. */
  readonly exports: readonly NativeDocument[];
  readonly frame: PageFrame;
  /** Agent 1 E3a unit boxes of page 1 from the PDF export of the same notebook (optional). */
  readonly pdfUnitsPage1?: readonly { readonly bbox: readonly [number, number, number, number] }[];
  readonly templateDocument?: { readonly doc: NativeDocument; readonly registry: readonly RegisteredTemplate[]; readonly toleranceFrac?: number };
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const centreX = (s: NativeStroke) => (s.bbox[0] + s.bbox[2]) / 2;
const first = (s: NativeStroke) => [s.points[0]!, s.points[1]!] as const;
const last = (s: NativeStroke) => [s.points[s.points.length - 2]!, s.points[s.points.length - 1]!] as const;
const inkHash = (strokes: readonly NativeStroke[]) => sha256Hex(new TextEncoder().encode(strokes.map((s) => Array.from(s.points, (v) => Math.round(v * 100)).join(',')).join('|')));

export function evaluateNativeAcceptance(input: AcceptanceInput): { readonly checks: readonly AcceptanceCheck[]; readonly passed: number; readonly failed: number; readonly notRun: number } {
  if (!Array.isArray(input.exports) || input.exports.length < 1 || input.exports.length > 2) fail('INVALID_INPUT', 'one or two exports expected');
  const checks: AcceptanceCheck[] = [];
  const add = (id: string, what: string, ok: boolean | null, values: Record<string, number | boolean | string>) => checks.push(Object.freeze({ id, what, status: ok === null ? 'not-run' : ok ? 'pass' : 'fail', values: Object.freeze(values) }));
  const doc = input.exports[0]!;
  const a: NativeDocumentAssessment = assessNativeDocument(doc, input.frame);
  const P = (i: number) => a.pages[i];
  const strokesOf = (i: number) => P(i)?.ink?.strokes ?? [];

  add('A1', 'archive read by the strict reader (entry names within the allowlist)', true, { pages: doc.pages.length, otherEntries: doc.otherEntries, backgroundPdf: doc.backgroundPdf });
  const versions = a.pages.flatMap((p) => p.page?.lines.map((l) => l.pointVersion) ?? []);
  const unreadable = a.pages.filter((p) => p.status === 'unreadable').length;
  add('A2', 'every page with ink is .rm v6 (point layout counted)', unreadable === 0, { unreadablePages: unreadable, v1Lines: versions.filter((v) => v === 1).length, v2Lines: versions.filter((v) => v === 2).length });
  add('A3', '.content page list read with the expected field names', doc.content.schema === 'cPages' && doc.content.orderBasis === 'idx-value' && doc.content.unrecognized === 0,
    { schema: doc.content.schema, orderBasis: doc.content.orderBasis, unrecognized: doc.content.unrecognized });
  const counts = [0, 1, 2, 3].map((i) => strokesOf(i).length);
  add('A4', 'four pages; page 4 has no ink', doc.pages.length === NATIVE_ACCEPTANCE_PROTOCOL.pages && counts[3] === 0, { pages: doc.pages.length, page4Strokes: counts[3]!, page4HasRm: doc.pages[3]?.rm != null });
  add('A5', 'stroke counts 6 / 2 / 1', counts[0] === 6 && counts[1] === 2 && counts[2] === 1, { page1: counts[0]!, page2: counts[1]!, page3: counts[2]! });
  const p1 = strokesOf(0);
  if (p1.length === 6) {
    const xs = p1.slice(0, 5).map(centreX);
    const increasing = xs.every((x, i) => i === 0 || x > xs[i - 1]!);
    add('A6', 'stored order is writing order (bars left to right, horizontal bar last)', increasing && P(0)!.ink!.orderTies === 0 && Math.abs(p1[5]!.bbox[2] - p1[5]!.bbox[0]) > Math.abs(p1[5]!.bbox[3] - p1[5]!.bbox[1]), { barsInOrder: increasing, orderComplete: P(0)!.ink!.orderComplete, orderTies: P(0)!.ink!.orderTies });
    const down = p1.slice(0, 5).filter((s) => last(s)[1] > first(s)[1]).length;
    const leftward = last(p1[5]!)[0] < first(p1[5]!)[0];
    add('A7', 'pen direction kept (bars top to bottom, last bar right to left)', down === 5 && leftward, { barsTopToBottom: down, lastRightToLeft: leftward });
    const pr = p1.flatMap((s) => Array.from(s.pressure));
    const mean = pr.reduce((x, y) => x + y, 0) / pr.length;
    const sd = Math.sqrt(pr.reduce((x, y) => x + (y - mean) ** 2, 0) / pr.length);
    add('A8', 'pressure present, in range and varying', pr.every((v) => v >= 0 && v <= 1) && sd > 0, { mean: r3(mean), sd: r3(sd), points: pr.length });
  } else {
    for (const [id, what] of [['A6', 'stored order is writing order'], ['A7', 'pen direction kept'], ['A8', 'pressure present']]) add(id!, what!, null, { reason: 'page1-stroke-count' });
  }
  const p2 = strokesOf(1);
  add('A9', 'erased ink is absent; erasers are not ink', p2.length === 2 && (p2.length < 2 || centreX(p2[0]!) < centreX(p2[1]!)),
    { remaining: p2.length, deletedItems: P(1)?.page?.deletedItems ?? 0, eraserLines: P(1)?.ink?.excluded.eraser ?? 0 });
  const tpl = doc.pages[1]?.template ?? null;
  add('A10', 'template named in .content and its ink is not in the strokes', tpl !== null && tpl !== 'Blank' && p2.length === 2, { templateNamed: tpl !== null && tpl !== 'Blank', page2Strokes: p2.length });
  add('A11', 'completeness: pages 1–2 complete, typed text marks page 3 incomplete', P(0)?.status === 'complete' && P(1)?.status === 'complete' && P(2)?.status === 'incomplete' && (P(2)?.reasons.includes('typed-text') ?? false),
    { page1: P(0)?.status ?? 'missing', page2: P(1)?.status ?? 'missing', page3: P(2)?.status ?? 'missing', page3TypedText: P(2)?.reasons.includes('typed-text') ?? false });
  if (input.exports.length === 2) {
    const b = assessNativeDocument(input.exports[1]!, input.frame);
    const sameIds = input.exports[1]!.documentId === doc.documentId && b.pages.length === a.pages.length && b.pages.every((p, i) => p.pageId === a.pages[i]!.pageId);
    const sameInk = b.pages.every((p, i) => inkHash(p.ink?.strokes ?? []) === inkHash(a.pages[i]!.ink?.strokes ?? []));
    add('A12', 'identity stable across exports (document, page ids, ink)', sameIds && sameInk, { sameIds, sameInk, sameArchiveBytes: input.exports[1]!.sha256 === doc.sha256 });
  } else add('A12', 'identity stable across exports', null, { reason: 'one-export' });
  if (input.pdfUnitsPage1 !== undefined && p1.length > 0) {
    const al = alignNativeToUnits(p1, input.pdfUnitsPage1);
    add('A13', 'native frame aligns with the PDF export', al.medianIou > 0.8 && Math.abs(al.medianDx) < 0.5 && Math.abs(al.medianDy) < 0.5 && al.scale !== null && Math.abs(al.scale - 1) < 0.05, { ...al, scale: al.scale ?? -1 });
  } else add('A13', 'native frame aligns with the PDF export', null, { reason: 'no-pdf-units' });
  if (input.templateDocument !== undefined) {
    const t = input.templateDocument;
    const match = identifyNativeTemplates(t.doc, t.registry)[0];
    const ta = assessNativeDocument(t.doc, input.frame);
    const s = ta.pages[0]?.ink?.strokes[0];
    if (match?.kind === 'bridge' && s !== undefined) {
      const box = templateRegionsOnNativePage(match.page, input.frame).regions.find((r) => r.role === 'write');
      const tol = (t.toleranceFrac ?? 0.05) * input.frame.widthPt;
      const ok = box !== undefined && Math.hypot(first(s)[0] - box.x, first(s)[1] - box.y) < tol && Math.hypot(last(s)[0] - (box.x + box.width), last(s)[1] - (box.y + box.height)) < tol;
      add('A14', 'bridge template identified by PDF hash; fit-width geometry holds', ok, { identified: true, writeBox: box !== undefined, cornersWithin: ok });
    } else add('A14', 'bridge template identified by PDF hash', false, { identified: match?.kind === 'bridge', stroke: s !== undefined });
  } else add('A14', 'bridge template geometry', null, { reason: 'no-template-document' });
  const outside = a.pages.filter((p) => p.reasons.includes('outside-default-frame')).length;
  add('A15', 'no ink outside the default frame', outside === 0, { pagesOutside: outside });
  // A16 is the evidence for reconsidering O-N1: how does the tablet store a page the user never wrote on? Until it is
  // known, a listed page without a page file is MISSING (unknown) and suspends ANSWER; it is never taken as blank.
  const p4 = P(3), pol4 = nativeActivationPolicy(a);
  const repr = p4 === undefined ? 'absent' : p4.status === 'missing' ? 'no-page-file' : p4.blank ? 'blank-page-file' : 'page-file-with-content';
  add('A16', 'empty page 4: representation recorded; a missing file suspends ANSWER, a blank file does not', p4 !== undefined && (repr === 'no-page-file' ? pol4.answer === 'suspended' && pol4.reasons.includes('page-3:no-page-file') : repr === 'blank-page-file' && !pol4.reasons.some((r) => r.startsWith('page-3:'))),
    { emptyPageRepresentation: repr, page4Status: p4?.status ?? 'absent', page4Blank: p4?.blank ?? false, answer: pol4.answer });
  return Object.freeze({ checks: Object.freeze(checks), passed: checks.filter((c) => c.status === 'pass').length, failed: checks.filter((c) => c.status === 'fail').length, notRun: checks.filter((c) => c.status === 'not-run').length });
}
