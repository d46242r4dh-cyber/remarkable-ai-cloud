// E3b: recognition accuracy against synthetic ground truth. Strict: no case folding,
// no symbol mapping. Math is compared without whitespace (insignificant in LaTeX).

export function levenshtein<T>(a: readonly T[], b: readonly T[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur.push(Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    prev = cur;
  }
  return prev[b.length]!;
}

export function lcsLength<T>(a: readonly T[], b: readonly T[]): number {
  let prev = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = [0];
    for (let j = 1; j <= b.length; j++) cur.push(a[i - 1] === b[j - 1] ? prev[j - 1]! + 1 : Math.max(prev[j]!, cur[j - 1]!));
    prev = cur;
  }
  return prev[b.length]!;
}

export const normalizeText = (s: string) => s.trim().replace(/\s+/g, ' ');
export const normalizeMath = (s: string) => s.replace(/\s+/g, '');

export interface Tally {
  chars: number;
  charErrors: number;
  words: number;
  wordsCorrect: number;
  lines: number;
  linesExact: number;
}
export const emptyTally = (): Tally => ({ chars: 0, charErrors: 0, words: 0, wordsCorrect: 0, lines: 0, linesExact: 0 });

/** Adds one line. Text: characters include single spaces; words = truth words found in order (LCS). Math: no whitespace, no word count. */
export function addLine(t: Tally, recognized: string, truth: string, math: boolean): boolean {
  const r = math ? normalizeMath(recognized) : normalizeText(recognized);
  const g = math ? normalizeMath(truth) : normalizeText(truth);
  t.chars += [...g].length;
  t.charErrors += levenshtein([...r], [...g]);
  if (!math) {
    const gw = g.split(' ').filter(Boolean);
    t.words += gw.length;
    t.wordsCorrect += lcsLength(r.split(' ').filter(Boolean), gw);
  }
  t.lines++;
  const exact = r === g;
  if (exact) t.linesExact++;
  return exact;
}

/** 1 - character error rate, floored at 0 (insertions can exceed the truth length). */
export const charAccuracy = (t: Tally) => (t.chars === 0 ? NaN : Math.max(0, 1 - t.charErrors / t.chars));
export const wordAccuracy = (t: Tally) => (t.words === 0 ? NaN : t.wordsCorrect / t.words);
export const lineAccuracy = (t: Tally) => (t.lines === 0 ? NaN : t.linesExact / t.lines);
