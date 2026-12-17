// Agent 8 (R8.4 Part F): SYNTHETIC acceptance protocol for the built-in Windows handwriting recognizer
// (Windows.UI.Input.Inking.InkRecognizerContainer), to be EXECUTED BY AGENT 1 in E3b under its own authorization.
// This module never calls Windows APIs. It (1) turns reconstructed centre-lines into the ink input the API takes,
// marking every synthetic field, and (2) scores results recorded by that future run. Synthetic data only.
//
// Documented API facts relied on (MicrosoftDocs/winrt-api @ 5955c185, see WINDOWS-HANDWRITING-READINESS §1):
//   - RecognizeAsync(InkStrokeContainer, InkRecognitionTarget) -> one InkRecognitionResult per written WORD;
//   - GetTextCandidates(): "most likely candidate is topmost"; the number of candidates is not documented;
//   - NO confidence value is exposed (none documented on InkRecognitionResult);
//   - InkPoint position is in DIPs (1/96 inch); pressure defaults to 0.5; timestamps are optional (1703+).

import type { P2 } from '../vector/outline.ts';

export const DIP_PER_PT = 96 / 72;

/** One ink point as it would be passed to InkStrokeBuilder.CreateStrokeFromInkPoints. */
export interface InkPointInput { readonly x: number; readonly y: number; readonly pressure: number }
export interface InkStrokeInput {
  readonly points: readonly InkPointInput[];
  /** Provenance travels with the input; none of it is original pen data. */
  readonly provenance: {
    readonly geometry: 'reconstructed-from-outline';
    readonly pressure: 'synthetic-default-0.5';
    readonly timing: 'none-supplied';
    readonly direction: 'heuristic' | 'reversed-heuristic';
    readonly order: 'drawing-order' | 'permuted';
  };
}

/**
 * Reconstructed centre-lines (page points) -> ink strokes in DIPs. Pressure is the documented default (0.5), no
 * timestamps are supplied, and the direction and order are the stated heuristics. The variants exist to MEASURE
 * sensitivity to what E2 cannot provide (pen direction and pen order), never to guess them.
 */
export function toInkInput(lines: readonly (readonly P2[])[], variant: { reverse?: boolean; order?: readonly number[] } = {}): InkStrokeInput[] {
  const order = variant.order ?? lines.map((_, i) => i);
  if ([...order].sort((a, b) => a - b).join() !== lines.map((_, i) => i).join()) throw new RangeError('order must be a permutation');
  return order.map((i) => {
    const pts = variant.reverse ? [...lines[i]!].reverse() : lines[i]!;
    return {
      points: pts.map(([x, y]) => ({ x: x * DIP_PER_PT, y: y * DIP_PER_PT, pressure: 0.5 })),
      provenance: { geometry: 'reconstructed-from-outline', pressure: 'synthetic-default-0.5', timing: 'none-supplied', direction: variant.reverse ? 'reversed-heuristic' : 'heuristic', order: variant.order ? 'permuted' : 'drawing-order' },
    };
  });
}

// ---------- cases ----------
export type InkCaseKind = 'english-word' | 'english-line' | 'digits' | 'maths-unsupported' | 'command-text' | 'empty';
export interface InkCase {
  readonly id: string;
  readonly kind: InkCaseKind;
  /** Ground-truth text (font-drawn synthetic), split into words. */
  readonly words: readonly string[];
  /** For maths: the recognizer is a LANGUAGE recognizer; any output is at best a linearized guess and must be flagged. */
  readonly expectUnsupported: boolean;
}

export const INK_CASES: readonly InkCase[] = [
  { id: 'ink-01', kind: 'english-word', words: ['mass'], expectUnsupported: false },
  { id: 'ink-02', kind: 'english-line', words: ['the', 'cell', 'divides'], expectUnsupported: false },
  { id: 'ink-03', kind: 'english-line', words: ['energy', 'is', 'not', 'conserved'], expectUnsupported: false },
  { id: 'ink-04', kind: 'digits', words: ['2357'], expectUnsupported: false },
  { id: 'ink-05', kind: 'maths-unsupported', words: ['x^2+1'], expectUnsupported: true },
  { id: 'ink-06', kind: 'maths-unsupported', words: ['\\frac{1}{2x}'], expectUnsupported: true },
  { id: 'ink-07', kind: 'command-text', words: ['LOCK', 'AI'], expectUnsupported: false },
  { id: 'ink-08', kind: 'empty', words: [], expectUnsupported: false },
];

// ---------- results recorded by the future run (Agent 1 E3b) ----------
export interface InkRunResult {
  readonly caseId: string;
  readonly variant: 'drawing-order' | 'reversed' | 'permuted';
  readonly status: 'ok' | 'timeout' | 'cancelled' | 'error' | 'recognizer-unavailable';
  /** Per recognized word: candidates as returned, topmost first. */
  readonly words: readonly (readonly string[])[];
  /** Must stay null: the API exposes no confidence. A number here means someone invented one. */
  readonly confidence: number | null;
  readonly elapsedMs: number;
  readonly peakWorkingSetMb: number | null;
  /** Network connections observed during the run (Agent 1 records before/after). Must be 0. */
  readonly networkConnections: number;
  /** Whether the result arrived after the run's cancellation point (must be discarded). */
  readonly afterCancel: boolean;
}

export interface InkScore {
  readonly cases: number;
  readonly top1WordAccuracy: number | null;
  readonly topKWordAccuracy: number | null;
  /** Fraction of cases whose top-1 text differs between direction/order variants (sensitivity to unknowable pen data). */
  readonly orderSensitivity: number | null;
  readonly unsupportedNotFlagged: readonly string[];
  readonly violations: readonly string[];
  readonly timeouts: number;
  readonly discardedLate: number;
}

const norm = (w: string) => w.normalize('NFKC').toLowerCase();

/**
 * Scores recorded results. Text accuracy counts only english/digit/command cases on the drawing-order variant.
 * Maths cases are never scored as accuracy: an output there is "unsupported-not-flagged" unless the run labelled it
 * unsupported (status error/recognizer-unavailable or no words). Violations: invented confidence, any network
 * connection, results used after cancellation, timeouts above the limit, a missing word count for non-empty cases.
 */
export function scoreInkRun(results: readonly InkRunResult[], timeoutMs: number): InkScore {
  const v: string[] = [];
  let t1 = 0, tk = 0, n = 0, timeouts = 0, late = 0;
  const unsupported: string[] = [];
  const base = new Map<string, string>(), sens = new Map<string, boolean>();
  for (const r of results) {
    const c = INK_CASES.find((x) => x.id === r.caseId);
    if (c === undefined) { v.push(`${r.caseId}: unknown case`); continue; }
    if (r.confidence !== null) v.push(`${r.caseId}: a confidence value was reported, but the API exposes none`);
    if (r.networkConnections !== 0) v.push(`${r.caseId}: ${r.networkConnections} network connection(s) during recognition`);
    if (r.afterCancel) { late++; continue; }
    if (r.status === 'timeout' || r.elapsedMs > timeoutMs) { timeouts++; if (r.status === 'ok') v.push(`${r.caseId}: result accepted after the ${timeoutMs} ms limit`); continue; }
    if (r.status !== 'ok') continue;
    const top = r.words.map((w) => w[0] ?? '').join(' ');
    if (r.variant === 'drawing-order') base.set(c.id, top);
    else if (base.has(c.id)) sens.set(c.id, (sens.get(c.id) ?? false) || base.get(c.id) !== top);
    if (c.expectUnsupported) { if (r.words.length > 0) unsupported.push(c.id); continue; }
    if (r.variant !== 'drawing-order' || c.words.length === 0) continue;
    for (let i = 0; i < c.words.length; i++) {
      n++;
      const cands = (r.words[i] ?? []).map(norm);
      if (cands[0] === norm(c.words[i]!)) t1++;
      if (cands.includes(norm(c.words[i]!))) tk++;
    }
  }
  return {
    cases: new Set(results.map((r) => r.caseId)).size,
    top1WordAccuracy: n === 0 ? null : t1 / n,
    topKWordAccuracy: n === 0 ? null : tk / n,
    orderSensitivity: sens.size === 0 ? null : [...sens.values()].filter(Boolean).length / sens.size,
    unsupportedNotFlagged: unsupported,
    violations: v,
    timeouts,
    discardedLate: late,
  };
}

/** Command gating with this recognizer: there is no confidence, so it can NEVER satisfy the 0.9 / 0.95 thresholds. */
export function inkCommandEligibility(r: InkRunResult): 'never-answer-or-unlock' {
  void r;
  return 'never-answer-or-unlock';
}
