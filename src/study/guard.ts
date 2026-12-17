// Answer-leak guard (Agent 4, batch 2).
//
// Layered, conservative and fail-closed. It REDUCES the risk that a response in a non-revealing
// mode gives the answer away; it cannot prove that no paraphrase or indirect explanation lets
// a learner infer the answer (see README §Limitations). The layers:
//
// 1. Structured roles. Every section carries a role. Roles come from the proposed optional
//    `AnswerSection.role` field when a producer sets it, else from the heading convention.
//    An unrecognised role value is treated as 'final-answer' (fail closed). In a non-revealing
//    plan only 'hint' and 'check' sections are eligible at all.
// 2. Text screening of every eligible section (`screenHint`):
//    a. normalized final-answer text and right-hand sides of '=' (as before);
//    b. numeric equivalence: any number in the hint that equals a number of the final answer
//       (4, 4.0, 8/2, 4e0, "four") and does not already appear in the question;
//    c. assignment of an unknown ("x = …", "x is −3", "x equals");
//    c2. intermediate results: numbers produced by worked steps (for example the 8 in
//        "2x = 8") that are not in the question, which would let the learner finish in one move;
//    d. revealing phrases ("the answer is", "you get", "which gives", "so x =");
//    e. hints longer than a conservative bound.
//    In engine and template text (never provider text), the number word of a closed list of fixed
//    phrasings ("one side … the other", "one step at a time", "the two sides") is not counted in
//    b, c2 and the strict unexplained-number rule, unless its value is a result of the solution or
//    the hint states the unknown or the answer (`hintNumbers`).
// 3. Provider output (LLM hints) is all-or-nothing: if any line fails, all are discarded.
// 4. In hint-only mode without a known final answer, provider hints cannot be screened, so
//    only built-in templates and engine-marked hints are used.

import type { AnswerSection } from '../contracts/index.ts';
import { parseNumber } from './assess.ts';
import { normalizeForCompare } from './text.ts';

export type SectionRole = 'final-answer' | 'hint' | 'step' | 'check' | 'explanation';
export const SECTION_ROLES: readonly SectionRole[] = ['final-answer', 'hint', 'step', 'check', 'explanation'];

/** AnswerSection plus the proposed optional role (contract proposal 2). */
export type RoledSection = AnswerSection & { readonly role?: SectionRole };

/** Role of a section: explicit role if present (unknown values fail closed), else the heading convention. */
export function roleOf(section: AnswerSection): SectionRole {
  const explicit = (section as { role?: unknown }).role;
  if (explicit !== undefined) return SECTION_ROLES.includes(explicit as SectionRole) ? explicit as SectionRole : 'final-answer';
  const h = section.heading.trim().toLowerCase();
  if (/^(final answer|answer|result|solution)\b/.test(h)) return 'final-answer';
  if (/^hints?\b/.test(h)) return 'hint';
  if (/^step\b/.test(h)) return 'step';
  if (/^(check|error|verification|where to look)\b/.test(h)) return 'check';
  return 'explanation';
}

export interface GuardContext {
  /** Normalized final-answer strings and right-hand sides. */
  readonly fingerprints: readonly string[];
  /** Numeric values appearing in the final answer. */
  readonly answerNumbers: readonly number[];
  /** Variables assigned in the final answer (for example 'x'). */
  readonly unknowns: readonly string[];
  /** Numeric values produced by worked steps (intermediate results). */
  readonly stepNumbers: readonly number[];
  /** Numbers already present in the question (allowed in hints). */
  readonly questionNumbers: readonly number[];
  /**
   * Values the solution states as results: every number of a final-answer section other than worked steps, and the
   * numbers right of '=' in worked steps and step sections. A number word in a fixed phrasing still counts as a value
   * when its value is one of these (D-28, `hintNumbers`).
   */
  readonly resultNumbers: readonly number[];
  /** True when a final answer is known, so screening is meaningful. */
  readonly hasAnswer: boolean;
}

const UNIT_WORDS: Readonly<Record<string, number>> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS_WORDS: Readonly<Record<string, number>> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALE_WORDS: Readonly<Record<string, number>> = { hundred: 100, thousand: 1000 };
/** Denominators of fraction words; they are values only after a count ("a third", "three quarters"). */
const FRACTION_WORDS: Readonly<Record<string, number>> = { half: 2, halves: 2, third: 3, thirds: 3, quarter: 4, quarters: 4, fourth: 4, fourths: 4, fifth: 5, fifths: 5, sixth: 6, sixths: 6, eighth: 8, eighths: 8, tenth: 10, tenths: 10 };
/** Fraction words that are values on their own. "third", "fourth" and the like are not: "the third line" is an ordinal. */
const LONE_FRACTIONS: Readonly<Record<string, number>> = { half: 0.5, quarter: 0.25 };
const lookup = (table: Readonly<Record<string, number>>, w: string | undefined): number | undefined => (w !== undefined && Object.hasOwn(table, w) ? table[w] : undefined);

/**
 * Values written in words: every number word on its own, compounds ("forty-seven", "a hundred",
 * "two hundred and five") and fractions ("a third", "two thirds", "three quarters"). More values only
 * make screening stricter. Not covered: scales inside scales ("one thousand two hundred").
 */
function wordValues(text: string): number[] {
  const w = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const out: number[] = [];
  /** Below a hundred, from index k: tens with an optional unit, or a unit. */
  const small = (k: number): [number, number] | null => {
    const tens = lookup(TENS_WORDS, w[k]);
    if (tens !== undefined) { const u = lookup(UNIT_WORDS, w[k + 1]); return u !== undefined && u > 0 && u < 10 ? [tens + u, k + 2] : [tens, k + 1]; }
    const unit = lookup(UNIT_WORDS, w[k]);
    return unit === undefined ? null : [unit, k + 1];
  };
  for (let i = 0; i < w.length; i++) {
    const single = lookup(UNIT_WORDS, w[i]) ?? lookup(TENS_WORDS, w[i]) ?? lookup(SCALE_WORDS, w[i]) ?? lookup(LONE_FRACTIONS, w[i]);
    if (single !== undefined) out.push(single);
    const article = (w[i] === 'a' || w[i] === 'an') && (lookup(SCALE_WORDS, w[i + 1]) !== undefined || lookup(FRACTION_WORDS, w[i + 1]) !== undefined);
    const head = article ? [1, i + 1] as [number, number] : small(i);
    if (head === null) continue;
    let [value, next] = head;
    const scale = lookup(SCALE_WORDS, w[next]);
    if (scale !== undefined) {
      value *= scale;
      next++;
      const rest = small(w[next] === 'and' ? next + 1 : next);
      if (rest !== null && rest[0] < scale && lookup(SCALE_WORDS, w[rest[1]]) === undefined) [value, next] = [value + rest[0], rest[1]];
    }
    const denominator = lookup(FRACTION_WORDS, w[next]);
    if (denominator !== undefined) out.push(value / denominator);
    else if (next - i > 1) out.push(value);
  }
  return out;
}

const DECIMAL_DIGIT = /\p{Nd}/u;
/**
 * ASCII value of a decimal digit of any script (S6-G15b: "x = \u0664"). NFKC folds full-width and
 * mathematical digits but not Arabic-Indic, Devanagari, Thai and the other scripts. Unicode encodes
 * each script's digits as a contiguous run 0\u20139 (adjacent runs only in whole sets of ten), so the
 * value is the offset from the start of the run, modulo 10.
 */
function asciiDigit(d: string): string {
  const cp = d.codePointAt(0)!;
  let start = cp;
  while (cp - start < 100 && DECIMAL_DIGIT.test(String.fromCodePoint(start - 1))) start--;
  return String((cp - start) % 10);
}

/** Canonical form for screening: NFKC (full-width digits, ligatures), every script's digits as ASCII, no zero-width or soft-hyphen characters. */
export function canonical(text: string): string {
  return text.normalize('NFKC').replace(/[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]/g, '').replace(/\p{Nd}/gu, (d) => (d >= '0' && d <= '9' ? d : asciiDigit(d)));
}

/** All numeric values in a text: integers, decimals, fractions, scientific notation, number words. */
export function numbersIn(text: string): number[] {
  const out: number[] = [];
  const t = canonical(text).replace(/−/g, '-').replace(/\\frac\{(-?\d+(?:\.\d+)?)\}\{(\d+(?:\.\d+)?)\}/g, '$1/$2');
  for (const m of t.matchAll(/-?\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?(?:e[-+]?\d+)?/gi)) {
    const p = parseNumber(m[0].replace(/\s+/g, ''));
    if (p !== null) out.push(p.value);
  }
  out.push(...wordValues(t));
  return out;
}

const same = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-9);

export function buildGuardContext(sections: readonly AnswerSection[], questionText = ''): GuardContext {
  const finals = sections.filter((s) => roleOf(s) === 'final-answer');
  const fingerprints = new Set<string>();
  const numbers: number[] = [];
  const unknowns = new Set<string>();
  for (const s of finals) {
    for (const raw of [s.text, ...(s.latex ?? [])]) {
      for (const line of raw.split(/\n|;|,(?=\s*[a-z]\s*=)/i)) {
        const n = normalizeForCompare(line.replace(/\\[a-z]+/gi, ' '));
        if (n.length > 0) fingerprints.add(n);
        const rhs = n.split('=').pop()!.trim();
        if (rhs.length > 0) fingerprints.add(rhs);
        const lhs = /^\s*([a-z])\s*=/i.exec(line);
        if (lhs !== null) unknowns.add(lhs[1]!.toLowerCase());
      }
      numbers.push(...numbersIn(raw));
    }
  }
  const stepNumbers = sections.filter((s) => roleOf(s) === 'step').flatMap((s) => [s.text, ...(s.latex ?? [])].flatMap((raw) => {
    // Only results (right-hand sides), not the operands copied from the question.
    const rhs = raw.split('=').slice(1).join(' ');
    return numbersIn(rhs);
  }));
  // Results: the answer itself (any final-answer section that is not a worked solution, so an unknown heading counts
  // whole) and, in worked solutions, what each line states right of '='. Step numbering and prose are not results.
  const resultNumbers = [...stepNumbers, ...finals.flatMap((s) => [s.text, ...(s.latex ?? [])].flatMap((raw) => (WORKED_HEADING.test(s.heading.trim())
    ? raw.split('\n').flatMap((line) => (line.includes('=') ? numbersIn(line.slice(line.indexOf('=') + 1)) : []))
    : numbersIn(raw))))];
  return {
    stepNumbers,
    fingerprints: [...fingerprints].filter((f) => !/^(the|answer|result|final|solution)$/.test(f)),
    answerNumbers: numbers,
    unknowns: [...unknowns],
    questionNumbers: numbersIn(questionText),
    resultNumbers,
    hasAnswer: finals.length > 0,
  };
}

/** Headings of a worked solution (Agent 3's "Solution steps"), as opposed to the answer itself. */
const WORKED_HEADING = /^(solution steps|steps|working|worked solution|method)\b/i;

// Number words in a closed list of fixed phrasings are not values (Agent 3's hint wording, production readiness batch).
// Each pattern captures the number word. Nouns are closed lists where a counting phrase could otherwise match
// ("one box is aa, one box is AA", "there is one aa of each square" stay values).
const PAIR = /\b(one) (?:side|parent|equation|end)(?:'s)?\b(?!\s+(?:is|are|was|were|has|have|contains|holds|shows|gives|equals)\b)[^.;:!?]*?\bthe other(?:'s)?(?![a-z])(?!\s+(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|[a-z]+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)\b)(?!\s*\d)/dg;
const AT_A_TIME = /\b(one)(?: [a-z]+)? at a time\b/dg;
const OF_EACH = /\b(one) (?:allele|copy|chromosome|gene) of each\b/dg;
const CHOICE = /\b(?:choose|pick|select) (one)(?: (?:variable|unknown|equation|term|side|method)\b| to (?!(?:zero|one|two|three|four|five|six|seven|eight|nine|ten)\b)[a-z]+)/dg;
const TWO_SIDES = /\bthe (two) sides\b/dg;
const PHRASINGS: readonly RegExp[] = [PAIR, AT_A_TIME, OF_EACH, CHOICE, TWO_SIDES];
/** A hint that states the unknown or the answer gets no phrasing reading: every number word counts. */
const CLAIMS = /(?:^|[^\p{L}])(?:[a-z]|the (?:unknown|answer|result|value|solution)|it)\s*(?:=|≈|is|equals|must be|should be|comes to|becomes)(?![\p{L}])/iu;

/** The text with the number words of fixed phrasings blanked, for the values that are not results. */
function withoutPhrasings(text: string, blank: { readonly one: boolean; readonly two: boolean }): string {
  const t = text.toLowerCase().replace(/[‘’ʼ`´]/g, "'");
  // UTF-16 code units, the same units as the match indices; only the ASCII letters of "one" and "two" are replaced.
  const out = t.split('');
  for (const re of PHRASINGS) {
    for (const m of t.matchAll(re)) {
      const word = m[1] as 'one' | 'two';
      const span = m.indices?.[1];
      if (span === undefined || !blank[word]) continue;
      for (let i = span[0]; i < span[1]; i++) out[i] = ' ';
    }
  }
  return out.join('');
}

/**
 * Numbers in a hint for the answer, intermediate-result and unexplained-number rules. With `phrasings` (engine and
 * template text only, never model text), the number word of a fixed phrasing ("whatever you do to one side, do to the
 * other", "one allele of each gene", "one step at a time", "choose one variable", "the two sides") is not counted,
 * unless the hint makes a claim about the unknown or the answer, or that value (1 or 2) is a result of the solution.
 */
export function hintNumbers(text: string, ctx: GuardContext, phrasings: boolean): number[] {
  const t = canonical(text);
  if (!phrasings || CLAIMS.test(t)) return numbersIn(t);
  const results = ctx.resultNumbers ?? [...ctx.answerNumbers, ...ctx.stepNumbers];
  return numbersIn(withoutPhrasings(t, { one: !results.some((r) => same(r, 1)), two: !results.some((r) => same(r, 2)) }));
}

const REVEAL_PHRASES = /\b(the (final )?(answer|result|solution) (is|was|equals|=|comes out)|you (should |will )?(get|obtain|end up with)|which gives|giving|this gives|so [a-z] (=|is|equals)|therefore [a-z]|hence [a-z]|the value (of [a-z] )?is)\b/i;
export const MAX_HINT_CHARS = 300;

export type ScreenReason = 'answer-text' | 'answer-number' | 'intermediate-result' | 'assigns-unknown' | 'revealing-phrase' | 'too-long' | 'empty';

/** Text layer: does the text contain a normalized final-answer form? */
export function matchesFingerprint(text: string, fingerprints: readonly string[]): boolean {
  const n = ` ${normalizeForCompare(canonical(text).replace(/\\[a-z]+/gi, ' ')).replace(/\s*=\s*/g, ' = ')} `;
  for (const f of fingerprints) {
    const spaced = f.replace(/\s*=\s*/g, ' = ').replace(/\s+/g, ' ').trim();
    if (spaced.length <= 2) {
      if (new RegExp(`(=|\\bis|\\bequals) ${spaced.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(n)) return true;
    } else if (n.includes(` ${spaced} `) || n.includes(` ${spaced}.`)) return true;
  }
  return false;
}

/**
 * Screens one hint. Returns the first reason it fails, or null when it passes. `phrasings` is for engine and template
 * text only (see `hintNumbers`); model (provider) text is always screened without it.
 */
export function screenHint(text: string, ctx: GuardContext, options: { readonly phrasings?: boolean } = {}): ScreenReason | null {
  const t = canonical(text).trim();
  if (t.length === 0) return 'empty';
  if (t.length > MAX_HINT_CHARS) return 'too-long';
  if (REVEAL_PHRASES.test(t)) return 'revealing-phrase';
  if (matchesFingerprint(t, ctx.fingerprints)) return 'answer-text';
  const fresh = ctx.answerNumbers.filter((a) => !ctx.questionNumbers.some((q) => same(q, a)));
  const inHint = hintNumbers(t, ctx, options.phrasings === true);
  if (fresh.length > 0 && inHint.some((x) => fresh.some((a) => same(x, a)))) return 'answer-number';
  const freshSteps = (ctx.stepNumbers ?? []).filter((a) => !ctx.questionNumbers.some((q) => same(q, a)));
  if (freshSteps.length > 0 && inHint.some((x) => freshSteps.some((a) => same(x, a)))) return 'intermediate-result';
  for (const u of ctx.unknowns) {
    if (new RegExp(`(^|[^\\p{L}])${u}\\s*(=|is\\b|equals\\b)\\s*[-−(]?\\s*[\\d√\\\\]`, 'iu').test(t)) return 'assigns-unknown';
  }
  return null;
}

/** Back-compatible boolean form. */
export function leaks(text: string, ctx: GuardContext): boolean {
  return screenHint(text, ctx) !== null;
}
