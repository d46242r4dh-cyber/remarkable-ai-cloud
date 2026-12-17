// Study-mode policy (Agent 2, P1c section E): decides what a response may show for each study
// mode, keeps hidden answers out of everything that is delivered or stored, and composes practice
// papers and their answer keys as SEPARATE documents.
//
// Agent 4 owns tutoring content and the StudyService; this module only adapts its outputs and the
// chatbot's to the delivery rules. Nothing here persists learning data.
//
// Guarantees (tested):
// - hint-only and check-my-work responses contain no section that states the solution, and no
//   hint, warning, title or figure that leaks a withheld answer value or equation;
// - a hint that cannot be validated is replaced by a conservative, deterministic hint;
// - the full solution is shown only when the mode authorizes it, never under a lock;
// - a practice paper never contains answers or explanations; its answer key is composed only on a
//   separate, authorized request, never while an exam lock is active.
import type { AnswerDocument, AnswerRequest, AnswerSection, PracticeExam, StudyMode, Subject } from '../contracts/index.ts';
import type { ComposeOptions, ComposedResponse } from '../output/compose/index.ts';
import { STANDARD_HINT_HEADING, composeAnswerKey } from '../output/compose/index.ts';
import { ROLE_PREFIX } from './response.ts';
import type { SectionRole } from './prompt.ts';

// ---------------------------------------------------------------------------------------------
// Roles and authorization.

/** The role of a section, from its heading prefix (set by the response parser) or its source. */
export function sectionRole(s: AnswerSection): SectionRole | 'engine' {
  return s.source === 'engine' ? 'engine' : headingRole(s);
}

/** The role named by a section's heading prefix alone (used for presentation, never for hiding). */
export function headingRole(s: AnswerSection): SectionRole {
  const h = s.heading.trim().toLowerCase();
  for (const [role, prefix] of Object.entries(ROLE_PREFIX) as [SectionRole, string][]) {
    if (h === prefix.toLowerCase() || h.startsWith(prefix.toLowerCase() + ' ') || h.startsWith(prefix.toLowerCase() + ' —') || h.startsWith(prefix.toLowerCase() + ':')) return role;
  }
  if (/^(result|solution|final answer)\b/.test(h)) return 'answer';
  return 'explanation';
}

/** What a mode may reveal. */
export type Reveal = 'full' | 'hints' | 'feedback' | 'guided';

export interface SolutionAuthorization {
  readonly reveal: Reveal;
  readonly fullSolution: boolean;
  readonly reason: string;
}

export interface LockState { readonly locked: boolean; readonly examActive: boolean }

/**
 * True only for an explicit, well-formed "unlocked, no exam" state: both flags present and exactly
 * false (#15, Codex 2 §2). A missing, partial or malformed state from a JS boundary is restricted.
 */
export function isUnrestricted(lock: unknown): boolean {
  if (typeof lock !== 'object' || lock === null) return false;
  const l = lock as Partial<Record<keyof LockState, unknown>>;
  return l.locked === false && l.examActive === false;
}

/** Whether the full solution may be shown for this request. Fails closed under any lock or a malformed state. */
export function authorizeSolution(request: Pick<AnswerRequest, 'mode' | 'hintsFirst'>, lock: LockState, hasHints: boolean): SolutionAuthorization {
  if (!isUnrestricted(lock)) return { reveal: 'hints', fullSolution: false, reason: 'locked' };
  switch (request.mode) {
    case 'hint': return { reveal: 'hints', fullSolution: false, reason: 'hint-only mode' };
    case 'check-my-work': return { reveal: 'feedback', fullSolution: false, reason: 'work-checking mode' };
    case 'tutor': return { reveal: 'guided', fullSolution: false, reason: 'tutoring mode' };
    case 'adaptive':
      if (request.hintsFirst && hasHints) return { reveal: 'hints', fullSolution: false, reason: 'hints first' };
      return { reveal: 'full', fullSolution: true, reason: 'adaptive' };
    case 'instant': case 'full-explanation': case 'exam-preparation':
      return { reveal: 'full', fullSolution: true, reason: request.mode };
  }
}

// ---------------------------------------------------------------------------------------------
// Leak guard.

/** Normal form for comparing maths in prose and LaTeX: lower case, no spaces, plain operators. */
export function normalizeForLeak(s: string): string {
  let t = String(s).toLowerCase();
  // P1e (Agent 5 D-30): one form for radicals: \sqrt{2}, √2, √(2) and sqrt(2) all become sqrt(2).
  for (let i = 0; i < 3; i++) t = t.replace(/\\sqrt\s*\[([^\]]*)\]\s*\{([^{}]*)\}/g, 'root$1($2)').replace(/\\sqrt\s*\{([^{}]*)\}/g, 'sqrt($1)');
  t = t.replace(/\\sqrt\s*(\d+(?:\.\d+)?|[a-z])/g, 'sqrt($1)').replace(/√\s*(\d+(?:\.\d+)?|[a-z]|\([^()]*\))/g, (_m, a: string) => `sqrt(${a.replace(/^\((.*)\)$/, '$1')})`)
    .replace(/\bsqrt\s+\(/g, 'sqrt(').replace(/\\pi\b|π/g, 'pi');
  for (let i = 0; i < 4; i++) t = t.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '($1)/($2)');
  t = t.replace(/\\(left|right|displaystyle|,|;|:|!|quad|qquad)/g, '').replace(/\\(times|cdot)/g, '*').replace(/[×·]/g, '*')
    .replace(/[−–]/g, '-').replace(/\\text\{([^{}]*)\}|\\mathrm\{([^{}]*)\}/g, '$1$2').replace(/[$\s{}]/g, '');
  for (let i = 0; i < 4; i++) t = t.replace(/\((-?[\w.]+(?:\/-?[\w.]+)?)\)/g, '$1');
  return t;
}

const NUMBER = /-?\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?/g;
const numbers = (norm: string) => new Set(norm.match(NUMBER) ?? []);

// P1d (Agent 5 D-25): numbers are compared as VALUES, so 0.5, 1/2, \frac{1}{2}, 4.0 and 4, and
// 9.0×10^5, 9.0e5 and 900000 are the same fact. Works on normalizeForLeak output.
const VALUE = /(-?\d+(?:\.\d+)?)(?:\*10\^\(?(-?\d+)\)?|e(-?\d+)|\/(\d+(?:\.\d+)?)(?!\d|\.\d))?/g;
function valueKey(m: RegExpMatchArray): string | null {
  let v = Number(m[1]);
  if (m[2] !== undefined) v *= 10 ** Number(m[2]);
  else if (m[3] !== undefined) v *= 10 ** Number(m[3]);
  else if (m[4] !== undefined) { const d = Number(m[4]); if (d === 0) return null; v /= d; }
  return Number.isFinite(v) ? String(Number(v.toPrecision(12))) : null;
}
/** Canonical value keys of every number in normalized text. */
function valueKeys(norm: string): Set<string> {
  const out = new Set<string>();
  for (const m of norm.matchAll(VALUE)) { const k = valueKey(m); if (k !== null) out.add(k); }
  return out;
}
/**
 * P1d (Agent 5 D-28): statements of a value, as canonical `name=value` keys. Covers "x = 3",
 * "3 = x", "x is 3", "x equals 3" and "x becomes 3", with any equivalent number form.
 */
function statedValues(text: string): Set<string> {
  const t = String(text).replace(/\b([a-z][a-z0-9_]*)\s+(?:is|equals|becomes|will\s+be)\s+(?=[-−–]?\d)/gi, '$1 = ')
    // Keep word boundaries ("then x = 3" must name x, not "thenx"); none around operators.
    .replace(/\s+/g, '|');
  const n = normalizeForLeak(t).replace(/\|*([=+*/^-])\|*/g, '$1');
  const out = new Set<string>();
  for (const m of n.matchAll(/(?<![a-z0-9_.])([a-z][a-z0-9_]*)=((?:-?\d+(?:\.\d+)?)(?:\*10\^\(?-?\d+\)?|e-?\d+|\/\d+(?:\.\d+)?(?!\d|\.\d))?)(?!\d|\.\d)/g)) {
    const k = valueKey([...m[2]!.matchAll(VALUE)][0]!);
    if (k !== null) out.add(`${m[1]}=${k}`);
  }
  for (const m of n.matchAll(/(?<![a-z0-9_.*^/])(-?\d+(?:\.\d+)?)=([a-z][a-z0-9_]*)(?![a-z0-9_(])/g)) {
    const k = valueKey([...m[1]!.matchAll(VALUE)][0]!);
    if (k !== null) out.add(`${m[2]}=${k}`);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// P1e (section F): deterministic equivalences used ONLY when comparing visible text with withheld
// facts (never by the structural hint rule, so "two sides" or "three steps" stay acceptable).
// This is bounded normalization, not paraphrase detection.

const UNITS_WORDS: Readonly<Record<string, number>> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS_WORDS: Readonly<Record<string, number>> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const NUMBER_WORD = `(?:${[...Object.keys(UNITS_WORDS), ...Object.keys(TENS_WORDS), 'hundred', 'thousand', 'million', 'point', 'and', 'minus', 'negative', 'a\\s+half', 'half'].join('|')})`;
const NUMBER_PHRASE = new RegExp(`\\b(is|equals|equal\\s+to|be|becomes|gives|get|gets|got|makes|was|of|=|to)(\\s+)((?:${NUMBER_WORD})(?:[\\s-]+${NUMBER_WORD})*)\\b`, 'gi');
/** "four", "twenty-five", "one hundred and twenty", "two point five", "minus three", "three and a half". */
export function wordsToNumber(phrase: string): number | null {
  const w = phrase.toLowerCase().replace(/a\s+half/g, 'half').split(/[\s-]+/).filter((x) => x.length > 0 && x !== 'and');
  if (w.length === 0) return null;
  // "one half" and "a half" are 0.5; "three and a half" is 3.5.
  if (w.length === 2 && w[0] === 'one' && w[1] === 'half') return 0.5;
  let sign = 1, i = 0;
  if (w[0] === 'minus' || w[0] === 'negative') { sign = -1; i = 1; }
  let total = 0, cur = 0, any = false, frac = '';
  for (; i < w.length; i++) {
    const x = w[i]!;
    if (x === 'point') { for (i++; i < w.length && UNITS_WORDS[w[i]!] !== undefined && UNITS_WORDS[w[i]!]! < 10; i++) frac += String(UNITS_WORDS[w[i]!]); break; }
    if (x === 'half') { cur += 0.5; any = true; continue; }
    if (UNITS_WORDS[x] !== undefined) { cur += UNITS_WORDS[x]!; any = true; } else if (TENS_WORDS[x] !== undefined) { cur += TENS_WORDS[x]!; any = true; } else if (x === 'hundred') { cur = (cur || 1) * 100; any = true; } else if (x === 'thousand' || x === 'million') { total += (cur || 1) * (x === 'thousand' ? 1000 : 1e6); cur = 0; any = true; } else return null;
  }
  if (!any) return null;
  const v = (total + cur + (frac.length > 0 ? Number(`0.${frac}`) : 0)) * sign;
  return Number.isFinite(v) ? v : null;
}
/** Number words in value position ("x is four", "you get twelve") written as digits. */
// P1f (section M): radicals and fractions written in words, compared as their values.
const FRACTION_WORDS: Readonly<Record<string, number>> = { halves: 2, third: 3, thirds: 3, quarter: 4, quarters: 4, fourth: 4, fourths: 4, fifth: 5, fifths: 5, sixth: 6, sixths: 6, seventh: 7, sevenths: 7, eighth: 8, eighths: 8, ninth: 9, ninths: 9, tenth: 10, tenths: 10 };
const SMALL_WORD = `(?:a|an|\\d+|${Object.keys(UNITS_WORDS).join('|')})`;
const FRACTION_PHRASE = new RegExp(`\\b(${SMALL_WORD})[\\s-]+(${Object.keys(FRACTION_WORDS).join('|')})\\b`, 'gi');
const RADICAL_PHRASE = new RegExp(`\\b(?:(?:the\\s+)?square\\s+root\\s+of|(?<!(?:cube|fourth|nth)\\s)root)\\s+(\\d+(?:\\.\\d+)?|(?:${NUMBER_WORD})(?:[\\s-]+${NUMBER_WORD})*)\\b`, 'gi');
// P1f (Agent 6 S6-G15): a value written in words straight after "=" ("x = four", "x=FOUR"), and
// lists of single number words in value position ("the roots are two and three"), each word
// converted on its own (never summed).
const SINGLE_WORD = `(?:${[...Object.keys(UNITS_WORDS), ...Object.keys(TENS_WORDS)].join('|')})`;
const AFTER_EQUALS = new RegExp(`=(\\s*)((?:${NUMBER_WORD})(?:[\\s-]+${NUMBER_WORD})*)\\b`, 'gi');
const WORD_LIST = new RegExp(`\\b(are|is|be|were|equal|equals)(\\s+)(${SINGLE_WORD}(?:\\s*(?:,|\\band\\b|\\bor\\b)\\s*${SINGLE_WORD})+)\\b`, 'gi');
function radicalAndFractionWords(text: string): string {
  return String(text).normalize('NFKC')
    .replace(WORD_LIST, (_m, verb: string, sp: string, list: string) => `${verb}${sp}${list.replace(new RegExp(SINGLE_WORD, 'gi'), (w) => String(UNITS_WORDS[w.toLowerCase()] ?? TENS_WORDS[w.toLowerCase()]))}`)
    .replace(AFTER_EQUALS, (m, sp: string, phrase: string) => { const v = wordsToNumber(phrase); return v === null ? m : `=${sp}${v}`; })
    .replace(RADICAL_PHRASE, (m, n: string) => { const v = /^\d/.test(n) ? Number(n) : wordsToNumber(n); return v === null || !(v >= 0) ? m : `sqrt(${v})`; })
    .replace(FRACTION_PHRASE, (m, num: string, den: string) => {
      const a = /^an?$/i.test(num) ? 1 : /^\d/.test(num) ? Number(num) : UNITS_WORDS[num.toLowerCase()];
      const b = FRACTION_WORDS[den.toLowerCase()];
      // "one half" style only when the denominator word agrees in number ("three quarters", "a third").
      if (a === undefined || b === undefined || a <= 0 || a >= 20) return m;
      return String(Number((a / b).toPrecision(12)));
    });
}
function numberWordsAsDigits(text: string): string {
  return radicalAndFractionWords(String(text)).replace(NUMBER_PHRASE, (m, verb: string, sp: string, phrase: string) => {
    const v = wordsToNumber(phrase);
    return v === null ? m : `${verb}${sp}${v}`;
  });
}

const SI_PREFIX: Readonly<Record<string, number>> = { G: 1e9, M: 1e6, k: 1e3, c: 1e-2, m: 1e-3, µ: 1e-6, μ: 1e-6, u: 1e-6, n: 1e-9 };
const SI_QUANTITY = /(-?\d+(?:\.\d+)?)(?:\s*(?:[×x*]|\\times)\s*10\s*\^\s*\{?\s*(-?\d+)\s*\}?|e(-?\d+))?\s*(G|M|k|c|m|µ|μ|u|n)?(J|W|N|Pa|V|A|Hz|g|L|m|s|Ω|ohm|mol|C)\b/g;
const isPowerOfTen = (v: number) => v > 0 && Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9;
/** Base-unit values of SI quantities ("900 kJ" → 900000, "0.9 MJ" → 900000); powers of ten are skipped (conversion factors). */
function siBaseKeys(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of String(text).matchAll(SI_QUANTITY)) {
    let v = Number(m[1]);
    if (m[2] !== undefined) v *= 10 ** Number(m[2]); else if (m[3] !== undefined) v *= 10 ** Number(m[3]);
    if (m[4] !== undefined) v *= SI_PREFIX[m[4]] ?? 1;
    const k = Number(v.toPrecision(12));
    if (Number.isFinite(k) && !isPowerOfTen(Math.abs(k))) out.add(String(k));
  }
  return out;
}
/** Percentages also as fractions ("25%" → 0.25) and fractions of one as percentages. */
function percentKeys(norm: string): Set<string> {
  const out = new Set<string>();
  for (const m of norm.matchAll(/(-?\d+(?:\.\d+)?)(?:%|percent|\\%)/g)) out.add(String(Number((Number(m[1]) / 100).toPrecision(12))));
  return out;
}
/** Every comparable value key in `text`: plain values, percentages and SI base values. */
function comparableKeys(text: string): Set<string> {
  const n = normalizeForLeak(text);
  return new Set([...valueKeys(n), ...percentKeys(n), ...siBaseKeys(text)]);
}
/** Radical and π expressions ("sqrt2", "root3(x)", "2pi") as written after normalizeForLeak. */
const SYMBOLIC = /(?:-?\d+(?:\.\d+)?\*?)?(?:sqrt|root\d+)(?:\d+(?:\.\d+)?|[a-z]|\([^()]*\))|-?\d+(?:\.\d+)?\*?pi(?![a-z])/g;
function symbolicTerms(norm: string): Set<string> {
  return new Set([...norm.matchAll(SYMBOLIC)].map((m) => m[0].replace(/\*/g, '')));
}
function symbolValue(sym: string): number | null {
  const m = /^(-?\d+(?:\.\d+)?)?(?:sqrt(\d+(?:\.\d+)?)|root(\d+)\((\d+(?:\.\d+)?)\)|pi)$/.exec(sym);
  if (m === null) return null;
  const c = m[1] === undefined ? 1 : Number(m[1]);
  if (m[2] !== undefined) return c * Math.sqrt(Number(m[2]));
  if (m[3] !== undefined) return c * Number(m[4]) ** (1 / Number(m[3]));
  return c * Math.PI;
}
/** Decimal numbers that are roundings of an irrational or long value ("1.414" for √2, "2.60" for 2.598). */
function roundedMatch(norm: string, values: readonly string[]): string | null {
  for (const m of norm.matchAll(/(?<![\d.])(-?\d+)\.(\d+)(?!\d|\.\d)/g)) { // P1f: a sentence-final period still ends the number
    const dp = m[2]!.length, h = Number(m[0]);
    if (m[0].replace(/^-?0*\.?0*/, '').replace('.', '').length < 3) continue; // at least 3 significant digits
    for (const v of values) {
      const x = Number(v);
      if (!Number.isFinite(x) || x === h) continue;
      if (Math.abs(Number(x.toFixed(dp)) - h) < 10 ** -(dp + 3)) return v;
    }
  }
  return null;
}
const OPTION_LINE = /(?:^|\n|\s)\(?([A-E])[).]\s+\S/g;
const ANSWER_LETTER = /^\s*(?:the\s+(?:correct\s+)?(?:answer|option|choice)\s+is\s+)?(?:option|choice)?\s*\(?([A-E])\)?(?:[.)]|\s|$)/;
function optionLetters(question: string): string[] { return [...new Set([...String(question).matchAll(OPTION_LINE)].map((m) => m[1]!))]; }
function referencedOptions(text: string): Set<string> {
  const t = String(text);
  const out = new Set<string>();
  for (const m of t.matchAll(/\b(?:options?|choices?|answers?)\s+\(?([A-E])\)?(?:\s*(?:,|and|or)\s*\(?([A-E])\)?)?(?:\s*(?:,|and|or)\s*\(?([A-E])\)?)?(?:\s*(?:,|and|or)\s*\(?([A-E])\)?)?/gi)) for (const g of m.slice(1)) if (g !== undefined) out.add(g.toUpperCase());
  for (const m of t.matchAll(/\(([A-E])\)|(?<![\w(])([A-E])\)/g)) out.add((m[1] ?? m[2])!);
  for (const m of t.matchAll(/(?<![\w'])([A-E])(?=\s*(?:,|\band\b|\bor\b|\.|;|$))/g)) out.add(m[1]!);
  return out;
}

/** P1e (E): `name=value` statements in a text, values in canonical form ("x = 0.5" and "x is 1/2" agree). */
export function resultStatements(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const s of statedValues(numberWordsAsDigits(text))) { const i = s.indexOf('='); if (!out.has(s.slice(0, i))) out.set(s.slice(0, i), s.slice(i + 1)); }
  return out;
}

export interface AnswerFacts {
  /** `name=value` statements by withheld sections (canonical values), absent from the question. */
  readonly equations: readonly string[];
  /** Result values (canonical) of withheld answer and engine sections, absent from the question. */
  readonly values: readonly string[];
  /** Short textual answers (for example a term in biology), absent from the question. */
  readonly phrases: readonly string[];
  /** P1e: radical and π results in normal form ("sqrt2", "3pi"), absent from the question. */
  readonly symbols?: readonly string[];
  /** P1e: the withheld multiple-choice letter and the question's other option letters. */
  readonly choice?: { readonly answer: string; readonly others: readonly string[] };
}

export function answerFacts(withheld: readonly AnswerSection[], question: string): AnswerFacts {
  const q = normalizeForLeak(question);
  const qValues = valueKeys(q);
  const qStated = statedValues(question);
  const equations = new Set<string>(), values = new Set<string>(), phrases = new Set<string>(), symbols = new Set<string>();
  const qSymbols = symbolicTerms(q);
  const qKeys = comparableKeys(question);
  const options = optionLetters(question);
  let choice: AnswerFacts['choice'];
  for (const s of withheld) {
    const role = sectionRole(s);
    if (role === 'answer' && options.length >= 2) {
      const letter = ANSWER_LETTER.exec(s.text)?.[1];
      if (letter !== undefined && options.includes(letter)) choice = { answer: letter, others: options.filter((o) => o !== letter) };
    }
    for (const piece of [s.text, ...(s.latex ?? [])]) {
      // Statements are protected even when the value also occurs in the question, or is 0 or 1
      // (D-28): only the statement itself, as written in the question, is not a leak.
      for (const eq of statedValues(piece)) {
        if (qStated.has(eq)) continue;
        equations.add(eq);
        const v = eq.slice(eq.indexOf('=') + 1);
        if (!qValues.has(v) && v !== '0' && v !== '1') values.add(v);
      }
      if (role === 'answer' || role === 'engine') {
        for (const v of valueKeys(normalizeForLeak(piece))) if (!qValues.has(v) && v !== '0' && v !== '1' && v !== '-1') values.add(v);
        // P1e: SI base values and percentages of results, and radical or π results with their decimal value.
        for (const v of [...siBaseKeys(piece), ...percentKeys(normalizeForLeak(piece))]) if (!qKeys.has(v) && v !== '0' && v !== '1' && v !== '-1') values.add(v);
        for (const sym of symbolicTerms(normalizeForLeak(piece))) {
          if (qSymbols.has(sym)) continue;
          symbols.add(sym);
          const x = symbolValue(sym);
          if (x !== null) values.add(String(Number(x.toPrecision(12))));
        }
      }
    }
    if (role === 'answer' && s.text.trim().length > 0 && s.text.trim().length <= 80) {
      const p = normalizeForLeak(s.text.replace(/^\s*(the\s+)?answer\s*(is|:)?\s*/i, '').replace(/[.!]+$/, ''));
      if (p.length >= 4 && !q.includes(p)) phrases.add(p);
    }
  }
  return { equations: [...equations], values: [...values], phrases: [...phrases], ...(symbols.size > 0 ? { symbols: [...symbols] } : {}), ...(choice === undefined ? {} : { choice }) };
}

/** Facts from `facts` that `text` reveals. */
export function findLeaks(text: string, facts: AnswerFacts): string[] {
  // P1e: number words in value position are compared as digits ("x is four").
  const digits = numberWordsAsDigits(text);
  const n = normalizeForLeak(digits);
  const found: string[] = [];
  const stated = statedValues(digits);
  for (const e of facts.equations) if (stated.has(e)) found.push(e);
  const vals = comparableKeys(digits);
  for (const v of facts.values) if (vals.has(v)) found.push(v);
  for (const p of facts.phrases) if (n.includes(p)) found.push(p);
  const syms = symbolicTerms(n);
  for (const sym of facts.symbols ?? []) if (syms.has(sym)) found.push(sym);
  const rounded = roundedMatch(n, facts.values);
  if (rounded !== null) found.push(`~${rounded}`);
  if (facts.choice !== undefined) {
    const refs = referencedOptions(text);
    // Naming the withheld option, or ruling out every other option, reveals it.
    if (refs.has(facts.choice.answer) || (facts.choice.others.length > 0 && facts.choice.others.every((o) => refs.has(o)))) found.push(`option-${facts.choice.answer}`);
  }
  return found;
}

// ---------------------------------------------------------------------------------------------
// Controlled hint structure (P1d, section I).
//
// The leak guard above compares visible text with facts from WITHHELD sections. When the model
// returns only hints there is nothing withheld to compare with, so a hint such as "x = 4" would
// pass. In guided modes a hint therefore has a controlled structure: it may name a strategy and
// quote the question, but it may not introduce a value, state a result equation or announce the
// answer. This is a structural rule, not paraphrase detection: a hint that describes the answer in
// words without a value (for example a biology term) is caught only by the withheld-fact guard.

/** Small integers that structure a method ("both sides", "square", "step 1") rather than reveal a result. */
const STRUCTURAL = new Set(['0', '1', '2', '-1']);
/** `x=<numeric expression with an operator>`: a result computed from the question's values. */
const RESULT_EQUATION = /(?:^|[^a-z0-9_\\])([a-z](?:_\w+)?)=([-\d.()]+(?:[*/+^±-][-\d.()]+)+)(?![\w.])/g;
const ANNOUNCES = /\b(the|your)\s+(final\s+)?(answer|solution)\s+(is|are|=|will\s+be)\b|\bthe\s+(final\s+)?result\s+(is|=)\s+-?\d|\bso\s+[a-z]\s+(is|equals)\s+-?\d/i;
/** Lower case with spaces around operators removed, but word boundaries kept ("check x=4"). */
function equationForm(s: string): string {
  return String(s).toLowerCase().replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/\s*([=+*/^±÷-])\s*/g, '$1').replace(/[$]/g, '');
}

export type HintProblem = 'new-value' | 'states-result' | 'announces-answer';

/** Why a hint breaks the controlled structure, or null when it describes only a method. */
export function hintProblem(text: string, question: string): HintProblem | null {
  if (ANNOUNCES.test(text)) return 'announces-answer';
  const q = normalizeForLeak(question);
  // List numbering ("1.", "2)") structures the hint and is not a value.
  const n = normalizeForLeak(String(text).replace(/(^|\n)\s*\d{1,2}[.)]\s/g, '$1'));
  const qe = equationForm(question), ne = equationForm(String(text).replace(/(^|\n)\s*\d{1,2}[.)]\s/g, '$1'));
  for (const m of ne.matchAll(RESULT_EQUATION)) if (!qe.includes(m[0].replace(/^[^a-z]/, ''))) return 'states-result';
  // A value for one of the question's unknowns ("x = 4"), even if 4 appears elsewhere in the question.
  const unknowns = new Set([...qe.matchAll(/(?<![a-z])([a-z])(?![a-z])/g)].map((m) => m[1]!));
  for (const m of ne.matchAll(/(?<![a-z0-9_])([a-z])=(-?[\d.]+(?:\/[\d.]+)?)(?![\w.])/g)) {
    if (unknowns.has(m[1]!) && !qe.includes(m[0])) return 'states-result';
  }
  // Signs are compared loosely ("add 7" quotes the "- 7" of the question).
  const qAbs = new Set([...numbers(q)].map((v) => v.replace(/^-/, '')));
  for (const v of numbers(n)) if (!qAbs.has(v.replace(/^-/, '')) && !STRUCTURAL.has(v)) return 'new-value';
  return null;
}

// ---------------------------------------------------------------------------------------------
// Conservative deterministic hints.

/** Heading prefix of standard hints: the composer labels them as standard, not AI-generated. */
export { STANDARD_HINT_HEADING };

const SUBJECT_HINTS: Readonly<Record<Subject, readonly string[]>> = {
  mathematics: ['Write down what you are asked to find and the equation or expression you start from.', 'Decide which operation undoes each step, and do the same to both sides.', 'When you have a result, substitute it back to check it.'],
  physics: ['List the known quantities with their units, and the quantity you need.', 'Choose the relation that links the known quantities to the unknown one.', 'Check that the units of your result make sense.'],
  biology: ['Identify the process or structure the question is about.', 'Recall its definition, then apply it to the situation described.'],
  general: ['Identify exactly what the question asks.', 'Break it into smaller parts and answer each in turn.'],
};
const CHECK_HINTS: Readonly<Record<Subject, readonly string[]>> = {
  mathematics: ['Check each line: does it follow from the line before?', 'Substitute your final result into the original equation to test it.'],
  physics: ['Check each line for the correct relation and consistent units.', 'Estimate whether the size of your result is reasonable.'],
  biology: ['Compare each statement with the definitions in your notes.', 'Check that each cause is linked to its effect.'],
  general: ['Re-read the question and check that every part has been answered.', 'Check each statement against your notes.'],
};

export function standardHint(subject: Subject, reveal: Reveal): AnswerSection {
  const lines = reveal === 'feedback' ? CHECK_HINTS[subject] : SUBJECT_HINTS[subject];
  return { heading: `${STANDARD_HINT_HEADING} — ${reveal === 'feedback' ? 'Checking your work' : 'A starting point'}`, text: lines.map((l, i) => `${i + 1}. ${l}`).join('\n\n'), source: 'general-knowledge' };
}

// ---------------------------------------------------------------------------------------------
// Policy.

const VISIBLE: Readonly<Record<Reveal, ReadonlySet<SectionRole | 'engine'>>> = {
  full: new Set(['answer', 'engine', 'hint', 'step', 'explanation', 'check', 'note', 'clarify', 'unsupported']),
  hints: new Set(['hint', 'clarify', 'unsupported']),
  feedback: new Set(['check', 'hint', 'clarify', 'unsupported']),
  guided: new Set(['hint', 'step', 'clarify', 'unsupported']),
};

export interface StudyPolicyResult {
  /** The document to compose: only what may be shown. */
  readonly doc: AnswerDocument;
  readonly authorization: SolutionAuthorization;
  readonly withheld: number;
  /** Visible items replaced or removed because they revealed a withheld answer. */
  readonly leaksBlocked: number;
  readonly standardHintUsed: boolean;
}

export const LEAK_WARNING = 'A generated hint was replaced because it revealed the answer.';
export const WITHHELD_WARNING_REPLACEMENT = 'A note from the solver was left out because it would reveal the answer.';

/** Steps renumbered in order ("Step 1 — …"), for step-by-step presentation. */
export function numberSteps(sections: readonly AnswerSection[]): AnswerSection[] {
  let n = 0;
  return sections.map((s) => {
    if (headingRole(s) !== 'step') return s;
    n += 1;
    const rest = s.heading.replace(/^step\s*\d*\s*(—|:|-)?\s*/i, '').trim();
    return { ...s, heading: rest.length > 0 ? `Step ${n} — ${rest}` : `Step ${n}` };
  });
}

/**
 * Applies the study mode to a document. `lock` is the lock state at composition time; under any
 * lock nothing beyond hints is ever shown (the flow abandons locked responses anyway).
 */
export function applyStudyPolicy(doc: AnswerDocument, lock: LockState, subject: Subject = doc.request.subject): StudyPolicyResult {
  const roles = doc.sections.map(sectionRole);
  const auth = authorizeSolution(doc.request, lock, roles.includes('hint'));
  if (auth.fullSolution) {
    const sections = doc.request.mode === 'full-explanation' || doc.request.detail === 'detailed' ? numberSteps(doc.sections) : [...doc.sections];
    return { doc: { ...doc, sections }, authorization: auth, withheld: 0, leaksBlocked: 0, standardHintUsed: false };
  }
  const allowed = VISIBLE[auth.reveal];
  let shown: AnswerSection[] = [];
  const withheld: AnswerSection[] = [];
  let stepsShown = 0;
  doc.sections.forEach((s, i) => {
    const role = roles[i]!;
    // Guided tutoring reveals at most one step at a time.
    const ok = allowed.has(role) && !(role === 'step' && stepsShown >= 1);
    if (ok) { shown.push(s); if (role === 'step') stepsShown += 1; } else withheld.push(s);
  });
  const question = doc.request.question.map((b) => b.content).join('\n');
  const facts = answerFacts(withheld, question);
  let leaks = 0;
  // P1f (Agent 9 R9-L02): only a withheld RESULT counts as known. Restated givens ("m = 5" from the
  // engine's data section, whose values are the question's own) are not a result: counting them
  // switched off the new-value rule, so a hint stating the withheld "F = 10 N" was shown.
  const givenValues = comparableKeys(question);
  const known = facts.values.length + facts.phrases.length + (facts.symbols?.length ?? 0) > 0
    || facts.equations.some((e) => !givenValues.has(e.slice(e.indexOf('=') + 1)));
  // Visible sections keep only text and LaTeX that do not leak; figures and plots are dropped,
  // because a drawing cannot be checked for what it reveals.
  shown = shown.flatMap((s) => {
    const role = sectionRole(s);
    const body = [s.heading, s.text, ...(s.latex ?? [])].join('\n');
    const problem = hintProblem(body, question);
    // A new value is refused only when no withheld answer is known (Agent 5 D-19 class); when one
    // is known, the precise fact match decides, so "Divide 14 by 7" is kept beside a withheld 4.
    const structural = problem !== null && !(problem === 'new-value' && known);
    // P1f (R9-L02): a hint that STATES a value ("F = 10 N", "the net force is 10 N") that is not one
    // of the question's own values is a stated result, whatever else is known. Method hints that
    // only use numbers ("divide 14 by 7") are not statements and stay allowed.
    const statesNewValue = [...resultStatements(body).values()].some((v) => !givenValues.has(v) && !STRUCTURAL.has(v));
    const leaked = findLeaks(body, facts).length > 0
      // P1d (I): generated hints, and work-checking notes (Agent 5 #16c), keep the controlled
      // structure (standard hints are fixed text).
      || ((role === 'hint' || role === 'check') && !s.heading.startsWith(STANDARD_HINT_HEADING) && (structural || statesNewValue))
      // P1d (Agent 5 D-24): clarifications and unsupported notes are screened too. They may quote
      // or ask about values, but never state a result or announce the answer.
      || ((role === 'clarify' || role === 'unsupported') && (problem === 'states-result' || problem === 'announces-answer'));
    if (leaked) { leaks += 1; withheld.push(s); return []; }
    const clean: AnswerSection = { heading: s.heading, text: s.text, source: s.source, ...(s.latex === undefined ? {} : { latex: s.latex }) };
    return [clean];
  });
  let standard = false;
  if (!shown.some((s) => { const r = sectionRole(s); return r === 'hint' || r === 'check' || r === 'step' || r === 'clarify' || r === 'unsupported'; })) {
    shown.push(standardHint(subject, auth.reveal));
    standard = true;
  }
  // Warnings are metadata: any that would reveal a withheld answer is replaced.
  const warnings = doc.warnings.map((w) => (findLeaks(w, facts).length > 0 ? (leaks += 1, WITHHELD_WARNING_REPLACEMENT) : w));
  if (leaks > 0) warnings.push(LEAK_WARNING);
  if (standard) warnings.push('A standard hint is shown because no generated hint could be shown safely.');
  return {
    // A guarded document is never marked verified: what remains is not the engine's result.
    doc: { ...doc, sections: shown, warnings: [...new Set(warnings)], verified: false },
    authorization: auth, withheld: withheld.length, leaksBlocked: leaks, standardHintUsed: standard,
  };
}

// ---------------------------------------------------------------------------------------------
// Practice papers and answer keys.

export interface AnswerKeyRequest {
  /** Request key of the practice paper the key belongs to. */
  readonly paperRequestKey: string;
  /** Request key of this answer-key request: must differ from the paper's (a separate request). */
  readonly requestKey: string;
  readonly lock: LockState;
  /** The student explicitly asked for the answer key (never implied by asking for a paper). */
  readonly explicitRequest: boolean;
}

export type AnswerKeyDecision = { readonly ok: true } | { readonly ok: false; readonly reason: 'locked' | 'exam-active' | 'not-requested' | 'same-request' | 'empty' };

/** Longest request key accepted (ledger keys are 'act-v2-' and a SHA-256: 71 characters). */
const MAX_REQUEST_KEY = 128;
const requestKeyOk = (k: unknown): boolean => typeof k === 'string' && k.trim().length > 0 && k.length <= MAX_REQUEST_KEY;

/**
 * Fails closed (#15, Codex 2 §2): the key is released only for an explicit, well-formed unlocked state
 * with no exam, an explicit request (exactly true) and two different, well-formed request keys. A
 * missing or partial lock state is "locked", never "no exam".
 */
export function authorizeAnswerKey(exam: PracticeExam, req: AnswerKeyRequest): AnswerKeyDecision {
  const lock: unknown = req?.lock;
  if (typeof lock === 'object' && lock !== null && (lock as { examActive?: unknown }).examActive === true) return { ok: false, reason: 'exam-active' };
  if (!isUnrestricted(lock)) return { ok: false, reason: 'locked' };
  if (req.explicitRequest !== true) return { ok: false, reason: 'not-requested' };
  if (!requestKeyOk(req.paperRequestKey) || !requestKeyOk(req.requestKey)) return { ok: false, reason: 'not-requested' };
  if (req.requestKey === req.paperRequestKey) return { ok: false, reason: 'same-request' };
  if (!Array.isArray(exam?.questions) || exam.questions.length === 0) return { ok: false, reason: 'empty' };
  return { ok: true };
}

/** Topics for a practice paper from the recognized request text (bounded; never executed). */
export function practiceTopics(request: Pick<AnswerRequest, 'question'>): string[] {
  const text = request.question.map((b) => b.content).join('\n').replace(/^\s*(practice|exam|test)\s*(paper|exam|questions?)?\s*(on|about|for)?\s*:?\s*/i, '');
  return [...new Set(text.split(/[\n,;]+/).map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => t.length > 0 && t.length <= 60))].slice(0, 5);
}

/** The paper's questions without answers or explanations (structural; nothing else is copied). */
export function paperQuestions(exam: PracticeExam): { readonly prompt: string; readonly topic: string; readonly difficulty: number }[] {
  return exam.questions.map((q) => ({ prompt: q.prompt, topic: q.topic, difficulty: q.difficulty }));
}

/** Answers that a paper's text would reveal (an answer that is not already part of its prompt). */
export function paperLeaks(exam: PracticeExam, paperText: string): number {
  const n = normalizeForLeak(paperText);
  let leaks = 0;
  for (const q of exam.questions) {
    const a = normalizeForLeak(q.answer);
    if (a.length >= 2 && !normalizeForLeak(q.prompt).includes(a) && n.includes(a)) leaks += 1;
  }
  return leaks;
}

export type { StudyMode };

/** Composes a practice paper's answer key only when `authorizeAnswerKey` allows it. */
export function answerKeyFor(exam: PracticeExam, req: AnswerKeyRequest, options: Omit<ComposeOptions, 'requestKey'> & { readonly pageIndex: number }): { readonly ok: true; readonly response: ComposedResponse } | Extract<AnswerKeyDecision, { ok: false }> {
  const decision = authorizeAnswerKey(exam, req);
  if (!decision.ok) return decision;
  return { ok: true, response: composeAnswerKey(exam.title, exam.questions, { ...options, requestKey: req.requestKey }) };
}
