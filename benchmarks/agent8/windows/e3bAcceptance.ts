// Agent 8 (R8.5): acceptance checks for Agent 1's E3b Windows ink helper (R8.6: and a MyScript helper, see
// ExchangeRecord.engine). The helper sits behind Agent 2's helper protocol v1 as model 'stroke-native' (Agent 2
// 9f8e9a2, src/recognition/helper/protocol.ts). The checks also cover the NotebookPage coordinate frame. They read
// RECORDED data only: nothing here starts a helper or calls a Windows API. Synthetic data only. Structural validation of
// requests and responses remains Agent 2's (`requestProblem`, `parseResponse`). This module adds only the recognition
// rules from E3B-RECOGNITION-GUIDANCE.md.
//
//   node benchmarks/agent8/windows/e3bAcceptance.ts requests                -> synthetic requests, one JSON line each
//   node benchmarks/agent8/windows/e3bAcceptance.ts check <record.json>     -> violations (exit 1) and synthetic scores

import { readFileSync } from 'node:fs';
import { renderText, boundsOf, type SynthStroke } from '../strokes/render.ts';
import { INK_CASES, scoreInkRun, type InkRunResult } from './inkProtocol.ts';

/** The shared NotebookPage frame (src/contracts/device.ts: reMarkable 2 page, 1404 x 1872, top-left, y down). */
export const CONTRACT_FRAME = { width: 1404, height: 1872 } as const;
/** The reMarkable 2 page that frame describes is 226 DPI (Agent 2 strokes.ts: "1 = native 226 dpi"). */
export const CONTRACT_DPI = 226;
export const DIP_PER_UNIT = 96 / CONTRACT_DPI;
/**
 * Windows ink exposes NO confidence, but the protocol requires a number. Until the owner decides (calibration or owner
 * confirmation), every stroke-native candidate carries exactly this placeholder, meaning "unknown". It is below every
 * command threshold (ANSWER 0.9, LOCK AI 0.9, UNLOCK AI 0.95), at the plausible-lock level of LOCK-UNRESOLVED-PROPOSAL
 * and Agent 5 RC-6, and below Agent 2's 0.6 uncertainty level, so readings are shown as uncertain.
 */
export const INK_PLACEHOLDER_CONFIDENCE = 0.5;

/** CC-1 (Agent 5 I8 §6, awaiting owner approval): one uniform factor k = 1404 / page width in points, clamped to the page. */
export const contractScale = (wPt: number): number => CONTRACT_FRAME.width / wPt;
export const ptToContract = (p: readonly [number, number], k: number): [number, number] =>
  [Math.min(CONTRACT_FRAME.width, Math.max(0, p[0] * k)), Math.min(CONTRACT_FRAME.height, Math.max(0, p[1] * k))];
/** Region-local contract units (as Agent 2's strokesInput sends them) to ink DIPs, and back. */
export const unitsToDip = (u: number): number => u * DIP_PER_UNIT;
export const dipToUnits = (d: number): number => d / DIP_PER_UNIT;

// ---------- NotebookPage ----------
export interface PageLike {
  readonly width: number;
  readonly height: number;
  readonly strokes?: readonly { readonly points: readonly { readonly x: number; readonly y: number; readonly pressure?: number }[] }[];
}

/** Frame, bounds and (for pages built from a PDF export, which has no pen data) the absence of invented pressure. */
export function checkNotebookPage(page: PageLike, opts: { readonly fromPdfExport?: boolean } = {}): string[] {
  const v: string[] = [];
  if (page.width !== CONTRACT_FRAME.width || page.height !== CONTRACT_FRAME.height) v.push(`frame ${page.width}x${page.height}; the contract frame is 1404x1872`);
  (page.strokes ?? []).forEach((s, i) => {
    if (s.points.length === 0) v.push(`stroke ${i}: no points`);
    const out = s.points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 || p.y < 0 || p.x > CONTRACT_FRAME.width || p.y > CONTRACT_FRAME.height);
    if (out) v.push(`stroke ${i}: point outside the contract frame (points in pt not scaled?)`);
    if (opts.fromPdfExport === true && s.points.some((p) => p.pressure !== undefined)) v.push(`stroke ${i}: pressure on a stroke rebuilt from a PDF export (no pen data exists)`);
  });
  return v;
}

// ---------- helper exchanges ----------
export interface ExchangeRecord {
  /** Synthetic case id from `e3bRequests()`; absent for other synthetic requests. */
  readonly caseId?: string;
  readonly request: {
    readonly id: string; readonly model: string; readonly regionKind: string;
    readonly limits: { readonly timeoutMs: number; readonly maxCandidates: number };
    readonly hints?: { readonly strike?: string };
  };
  readonly response: {
    readonly id: string; readonly status: 'ok' | 'error';
    readonly candidates?: readonly { readonly content: string; readonly kind: string; readonly confidence: number }[];
    readonly error?: { readonly code: string; readonly retryable: boolean };
  };
  /** Network connections the caller observed during the exchange. Must be 0. */
  readonly networkConnections: number;
  /** The caller used this response after its deadline or after cancelling. Must be false (late results are discarded). */
  readonly usedAfterDeadline: boolean;
  /**
   * R8.6: the engine behind 'stroke-native', recorded by the caller that started the helper (not a protocol field).
   * Absent means 'windows-ink'. MyScript reads maths regions as structure, so only it may return kind 'math' (LaTeX),
   * and only for a maths region; writing, which carries every command, stays kind 'text' (RECOGNITION-RECOVERY.md).
   */
  readonly engine?: 'windows-ink' | 'myscript';
}

export function checkExchange(x: ExchangeRecord): string[] {
  const v: string[] = [], id = x.request.id, r = x.response, cands = r.candidates ?? [];
  if (r.id !== id) v.push(`${id}: response carries id ${r.id}`);
  if (x.networkConnections !== 0) v.push(`${id}: ${x.networkConnections} network connection(s) during recognition`);
  if (x.usedAfterDeadline) v.push(`${id}: response used after the deadline or cancellation`);
  if (r.status === 'ok' && cands.length > x.request.limits.maxCandidates) v.push(`${id}: ${cands.length} candidates, limit ${x.request.limits.maxCandidates}`);
  if (x.request.model !== 'stroke-native') return v;
  // A refused region becomes '[unreadable]' at confidence 0 (Agent 2 ensemble toBlock), which can hide a LOCK AI.
  if ((x.request.regionKind === 'writing' || x.request.regionKind === 'math') && r.status === 'error' && r.error?.code === 'unsupported-input') {
    v.push(`${id}: a ${x.request.hints?.strike !== undefined ? 'crossed-out ' : ''}${x.request.regionKind} region was refused; the language reading must be returned`);
  }
  const myscript = x.engine === 'myscript';
  for (const c of r.status === 'ok' ? cands : []) {
    // A language recognizer reads text: kind 'math' or LaTeX would present a linear guess as a maths reading, and Agent 2
    // rejects commands in non-text blocks ('not-text'), which would also drop a LOCK AI (I8-O1).
    if (c.kind !== 'text' && !(myscript && c.kind === 'math' && x.request.regionKind === 'math')) {
      v.push(`${id}: candidate kind ${c.kind}; ${myscript ? "only a maths region may be read as kind 'math'" : "a Windows ink reading is always kind 'text'"}`);
    }
    // Neither engine reports a numeric confidence (MyScript ranks candidates without scores), so neither may invent one.
    if (c.confidence !== INK_PLACEHOLDER_CONFIDENCE) v.push(`${id}: confidence ${c.confidence}; ${myscript ? 'MyScript' : 'Windows ink'} has none, so the placeholder is exactly ${INK_PLACEHOLDER_CONFIDENCE}`);
  }
  if (x.caseId !== undefined && SYNTHETIC_EXPECTED.get(x.caseId) === '' && r.status === 'ok' && cands.some((c) => c.content.trim() !== '')) v.push(`${id}: text returned for an empty input`);
  return v;
}

// ---------- synthetic requests (the form Agent 2's strokesInput produces) ----------
const PAD = 8;
const strikeThrough = (b: { x: number; y: number; width: number; height: number }): SynthStroke => ({
  points: [0, 0.25, 0.5, 0.75, 1].map((t) => ({ x: b.x - 4 + t * (b.width + 8), y: b.y + b.height * 0.55, pressure: 0.6 })),
});

function drawCase(caseId: string): SynthStroke[] {
  const cap = { capHeight: 48 };
  if (caseId === 'ink-05') { // x squared plus one, drawn (the font has no caret)
    return [...renderText('x', 60, 200, cap).strokes, ...renderText('2', 92, 172, { capHeight: 26 }).strokes, ...renderText('+1', 120, 200, cap).strokes];
  }
  if (caseId === 'ink-06') { // one over two x, drawn as a stacked fraction
    const bar: SynthStroke = { points: [{ x: 56, y: 190, pressure: 0.6 }, { x: 150, y: 190, pressure: 0.6 }] };
    return [...renderText('1', 92, 170, cap).strokes, bar, ...renderText('2x', 66, 250, cap).strokes];
  }
  const c = INK_CASES.find((k) => k.id === caseId);
  if (c === undefined) throw new RangeError(`unknown case ${caseId}`);
  if (c.words.length === 0) return [];
  const r = renderText(c.words.join(' '), 60, 200, cap);
  if (r.unsupported.length > 0) throw new Error(`unsupported glyphs ${r.unsupported.join('')}`);
  return r.strokes;
}

/** Expected text per synthetic case ('' = empty page). Maths cases have none: a language reading of maths is not scored. */
export const SYNTHETIC_EXPECTED: ReadonlyMap<string, string> = new Map([
  ...INK_CASES.filter((c) => !c.expectUnsupported).map((c) => [c.id, c.words.join(' ')] as const),
  ['ink-07s', 'LOCK AI'],
]);

export interface SyntheticRequest {
  readonly caseId: string;
  readonly request: {
    readonly v: 1; readonly id: string; readonly task: 'recognize'; readonly model: 'stroke-native';
    readonly regionKind: 'writing' | 'math'; readonly language: 'en';
    readonly input: { readonly kind: 'strokes'; readonly strokes: readonly (readonly [number, number])[][] };
    readonly limits: { readonly timeoutMs: number; readonly maxCandidates: number; readonly maxContentChars: number };
    readonly hints?: { readonly strike: 'horizontal' };
  };
}

/**
 * One request per INK_CASE, plus 'ink-07s': "LOCK AI" crossed out by a horizontal line. Agent 2 sends a struck region
 * as regionKind 'writing' with hints.strike, and the helper must still recognize it. Points are region-local contract
 * units rounded to 0.1, as Agent 2's strokesInput sends them.
 */
export function e3bRequests(timeoutMs = 15_000, maxCandidates = 3): SyntheticRequest[] {
  const ids = [...INK_CASES.map((c) => c.id), 'ink-07s'];
  return ids.map((caseId) => {
    let strokes = drawCase(caseId === 'ink-07s' ? 'ink-07' : caseId);
    if (caseId === 'ink-07s') strokes = [...strokes, strikeThrough(boundsOf(strokes))];
    const b = strokes.length === 0 ? { x: 0, y: 0 } : boundsOf(strokes);
    const ox = Math.max(0, Math.floor(b.x - PAD)), oy = Math.max(0, Math.floor(b.y - PAD));
    const math = INK_CASES.find((c) => c.id === caseId)?.expectUnsupported === true;
    return {
      caseId,
      request: {
        v: 1, id: `e3b-${caseId}`, task: 'recognize', model: 'stroke-native', regionKind: math ? 'math' : 'writing', language: 'en',
        input: { kind: 'strokes', strokes: strokes.map((s) => s.points.map((p) => [Math.round((p.x - ox) * 10) / 10, Math.round((p.y - oy) * 10) / 10] as const)) },
        limits: { timeoutMs, maxCandidates, maxContentChars: 2_000 },
        ...(caseId === 'ink-07s' ? { hints: { strike: 'horizontal' as const } } : {}),
      },
    };
  });
}

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

/** Synthetic font only: exact top-1 and in-top-k line matches. Recorded, never thresholded, never a handwriting claim. */
export function syntheticLineScores(xs: readonly ExchangeRecord[]): { readonly scored: number; readonly top1: number; readonly topK: number } {
  let scored = 0, top1 = 0, topK = 0;
  for (const x of xs) {
    const want = x.caseId === undefined ? undefined : SYNTHETIC_EXPECTED.get(x.caseId);
    if (want === undefined || want === '' || x.usedAfterDeadline) continue;
    scored++;
    const got = x.response.status === 'ok' ? (x.response.candidates ?? []).map((c) => norm(c.content)) : [];
    if (got[0] === norm(want)) top1++;
    if (got.includes(norm(want))) topK++;
  }
  return { scored, top1, topK };
}

// ---------- record file ----------
export interface E3bRecord {
  readonly exchanges?: readonly ExchangeRecord[];
  readonly pages?: readonly PageLike[];
  /** Raw InkRecognizerContainer runs (WINDOWS-HANDWRITING-READINESS §3), scored by `scoreInkRun`. */
  readonly inkRuns?: readonly InkRunResult[];
  readonly inkTimeoutMs?: number;
}

export function checkRecord(rec: E3bRecord): { readonly violations: string[]; readonly lines: ReturnType<typeof syntheticLineScores>; readonly ink: ReturnType<typeof scoreInkRun> | null } {
  const violations = [
    ...(rec.pages ?? []).flatMap((p, i) => checkNotebookPage(p, { fromPdfExport: true }).map((m) => `page ${i}: ${m}`)),
    ...(rec.exchanges ?? []).flatMap(checkExchange),
  ];
  const ink = rec.inkRuns === undefined ? null : scoreInkRun(rec.inkRuns, rec.inkTimeoutMs ?? 15_000);
  if (ink !== null) violations.push(...ink.violations); // ink.unsupportedNotFlagged is reported, never scored as accuracy
  return { violations, lines: syntheticLineScores(rec.exchanges ?? []), ink };
}

if (import.meta.main) {
  const [cmd, file] = process.argv.slice(2);
  if (cmd === 'requests') {
    for (const r of e3bRequests()) console.log(JSON.stringify(r));
  } else if (cmd === 'check' && file !== undefined) {
    const out = checkRecord(JSON.parse(readFileSync(file, 'utf8')) as E3bRecord);
    console.log(JSON.stringify({ notice: 'SYNTHETIC E3b acceptance (Agent 8). Font-drawn input; not real handwriting accuracy.', ...out }, null, 1));
    process.exit(out.violations.length === 0 ? 0 : 1);
  } else {
    console.error('usage: e3bAcceptance.ts requests | check <record.json>');
    process.exit(2);
  }
}
