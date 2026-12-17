// Agent 8 recognition benchmark: text metrics. Pure: no Node built-ins, no imports outside lib/.
// Evaluation utility only. It is NOT a recognizer and makes no accuracy claim by itself.

/** Levenshtein distance over arbitrary token arrays (substitution, insertion, deletion cost 1). */
export function editDistance<T>(a: readonly T[], b: readonly T[]): number {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array<number>(b.length + 1);
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length]!;
}

/** Edit operations aligned from reference to hypothesis (used for error classification). */
export interface EditOp { readonly op: 'sub' | 'ins' | 'del'; readonly ref?: string; readonly hyp?: string }

export function alignOps(a: readonly string[], b: readonly string[]): EditOp[] {
  const n = a.length, m = b.length;
  const d: number[][] = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  const ops: EditOp[] = [];
  let i = n, j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i]![j] === d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)) {
      if (a[i - 1] !== b[j - 1]) ops.push({ op: 'sub', ref: a[i - 1]!, hyp: b[j - 1]! });
      i--; j--;
    } else if (i > 0 && d[i]![j] === d[i - 1]![j]! + 1) { ops.push({ op: 'del', ref: a[i - 1]! }); i--; }
    else { ops.push({ op: 'ins', hyp: b[j - 1]! }); j--; }
  }
  return ops.reverse();
}

/**
 * Text normalization levels.
 * - 'strict': Unicode NFC only. Case, punctuation and spacing all count. Used for commands.
 * - 'standard': NFKC, collapse whitespace, trim. Case and punctuation still count.
 * - 'lenient': standard + lowercase + strip punctuation. Reported separately, never as the headline.
 */
export type TextNormalization = 'strict' | 'standard' | 'lenient';

export function normalizeText(s: string, level: TextNormalization): string {
  if (level === 'strict') return s.normalize('NFC');
  const std = s.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (level === 'standard') return std;
  return std.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
}

/** Character error rate = edits / reference characters. Not clamped: insertions can push it above 1. */
export function cer(reference: string, hypothesis: string, level: TextNormalization = 'standard'): number {
  const r = [...normalizeText(reference, level)], h = [...normalizeText(hypothesis, level)];
  if (r.length === 0) return h.length === 0 ? 0 : 1;
  return editDistance(r, h) / r.length;
}

export function words(s: string, level: TextNormalization = 'standard'): string[] {
  return normalizeText(s, level).split(' ').filter((w) => w.length > 0);
}

/** Word error rate = word edits / reference words. Not clamped. */
export function wer(reference: string, hypothesis: string, level: TextNormalization = 'standard'): number {
  const r = words(reference, level), h = words(hypothesis, level);
  if (r.length === 0) return h.length === 0 ? 0 : 1;
  return editDistance(r, h) / r.length;
}

/** Visually confusable character pairs in handwriting (unordered). Used only to classify errors. */
export const CONFUSABLE_CHARS: readonly (readonly [string, string])[] = [
  ['0', 'O'], ['0', 'o'], ['O', 'o'], ['1', 'l'], ['1', 'I'], ['l', 'I'], ['1', '7'], ['5', 'S'], ['5', 's'],
  ['2', 'z'], ['2', 'Z'], ['z', 'Z'], ['6', 'b'], ['9', 'g'], ['9', 'q'], ['8', 'B'], ['u', 'v'], ['n', 'h'],
  ['x', '×'], ['x', 'X'], ['c', 'C'], ['s', 'S'], ['k', 'K'], ['p', 'P'], ['w', 'W'], ['v', 'V'],
  ['-', '–'], ['-', '−'], ['.', ','], ['.', '·'], ['t', '+'], ['(', 'C'], ['|', '1'], ['|', 'l'],
  ['α', 'a'], ['β', 'B'], ['ν', 'v'], ['ρ', 'p'], ['ω', 'w'], ['μ', 'u'], ['τ', 't'], ['θ', '0'],
];

export function isConfusable(a: string, b: string): boolean {
  return CONFUSABLE_CHARS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}
