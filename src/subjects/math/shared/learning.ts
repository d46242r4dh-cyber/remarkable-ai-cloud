// Agent 3: learning signals for the adaptive-learning layer (Agent 4). A pure function of
// one ScientificResult: subject and topic, an estimated difficulty, prerequisites, the
// misconceptions and reasoning errors found, whether the result was verified, practice
// topics, how many hints exist, a confidence level and the limitations. No memory, no
// storage, no scheduling: Agent 4 decides what to do with the signal.
import type { Subject } from '../../../contracts/index.ts';
import type { ErrorKind, ScientificResult } from './result.ts';
import { evidenceOf } from './evidence.ts';
import type { EvidenceCategory, EvidenceLabel } from './evidence.ts';
import { parseUnit, sameDim } from '../../physics/units.ts';
import type { Dim } from '../../physics/units.ts';

/**
 * 2 (Batch 3): adds evidenceCategory, errorClasses, difficultyBasis, learnerAbility and hintLadder. All version 1 fields are unchanged.
 * P3 (still version 2, additive only): adds evidenceLabel and the optional workSteps; misconceptions and reasoningErrors
 * are capped at the documented 12 (errorClasses still counts every finding).
 */
export const LEARNING_SIGNAL_VERSION = 2;

export type Difficulty = 'introductory' | 'core' | 'advanced';

export interface LearningSignal {
  readonly signalVersion: typeof LEARNING_SIGNAL_VERSION;
  readonly subject: Subject;
  readonly topic: string;
  /** The engine's task label, for example 'quadratic-equation' or 'projectile'. */
  readonly subtopic: string;
  readonly difficulty: Difficulty;
  readonly prerequisites: readonly string[];
  /** The result was computed and checked deterministically (never true for curated text). */
  readonly verifiedResult: boolean;
  readonly outcome: 'solved' | 'work-correct' | 'work-incorrect' | 'work-unverifiable' | 'explained' | 'not-answered';
  readonly misconceptions: readonly { readonly issue: string; readonly confidence: 'certain' | 'likely' }[];
  readonly reasoningErrors: readonly { readonly kind: ErrorKind; readonly step: number; readonly confidence: 'certain' | 'likely'; readonly verified: boolean }[];
  readonly practiceTopics: readonly string[];
  readonly hintsAvailable: number;
  /** How much Agent 4 should rely on this signal. */
  readonly confidence: 'high' | 'medium' | 'low';
  readonly limitations: readonly string[];
  /** Fine-grained verification status (exact, checked, approximate, curated, failed, …). */
  readonly evidenceCategory: EvidenceCategory;
  /** Errors grouped for Agent 4: reasoning (method), calculation, terminology, misconception. */
  readonly errorClasses: { readonly reasoning: number; readonly calculation: number; readonly terminology: number; readonly misconception: number };
  /** Difficulty is always a rule-based estimate of the task, never a measure of the learner. */
  readonly difficultyBasis: 'rule-based';
  /** This module never measures ability; Agent 4 owns any learner model. */
  readonly learnerAbility: 'not-measured';
  /** Hints in order of increasing help. No hint states the final answer: hints that would are removed (see hintLadder). */
  readonly hintLadder: readonly { readonly level: number; readonly text: string }[];
  /** P3: the evidence label beside the category ('verified-exact', 'verified-checked', 'numerically-consistent', 'failed', 'unverified', …). */
  readonly evidenceLabel: EvidenceLabel;
  /** P3: the student's lines judged right, judged wrong, and not judged (unreadable or outside what is checked). Absent when no work was checked. */
  readonly workSteps?: { readonly right: number; readonly wrong: number; readonly unjudged: number };
}

/** The documented limit on listed errors and misconceptions (CONTRACT_PROPOSALS.md: "At most 6 practice topics and 12 errors."). */
export const MAX_LISTED_ERRORS = 12;

interface TopicInfo { readonly topic: string; readonly difficulty: Difficulty; readonly prerequisites: readonly string[]; readonly practice: readonly string[] }
const T = (topic: string, difficulty: Difficulty, prerequisites: string[], practice: string[]): TopicInfo => Object.freeze({ topic, difficulty, prerequisites: Object.freeze(prerequisites), practice: Object.freeze(practice) });

/** Task label → taxonomy entry, first match wins. */
const TAXONOMY: readonly (readonly [Subject | '*', RegExp, TopicInfo])[] = [
  ['mathematics', /^(arithmetic|fractions|percent)/, T('Number and arithmetic', 'introductory', ['order of operations'], ['fractions', 'order of operations'])],
  ['mathematics', /^(simplif|expand|factor|polynomial)/, T('Algebraic manipulation', 'core', ['arithmetic', 'order of operations'], ['expanding brackets', 'factorising'])],
  ['mathematics', /^linear-(equation|system)|^equation/, T('Linear equations and systems', 'core', ['algebraic manipulation'], ['solving linear equations', 'substitution and elimination'])],
  ['mathematics', /^quadratic|^vertex/, T('Quadratics', 'core', ['factorising', 'linear equations'], ['factorising quadratics', 'quadratic formula', 'completing the square'])],
  ['mathematics', /^(rational|radical|inequality|nonlinear-system)/, T('Equations with restrictions', 'advanced', ['factorising', 'quadratics'], ['domain restrictions', 'checking for extraneous roots', 'sign charts'])],
  ['mathematics', /^(exponential|logarithm)/, T('Exponentials and logarithms', 'advanced', ['index laws', 'linear equations'], ['laws of logarithms', 'solving exponential equations'])],
  ['mathematics', /^trigonometric/, T('Trigonometry', 'advanced', ['special angles', 'quadratics'], ['unit circle values', 'solving trigonometric equations in an interval', 'identities'])],
  ['mathematics', /^(function|composition|inverse|domain|transformation|piecewise|intersection|graph-features|line|slope|two-point)/, T('Functions and graphs', 'core', ['substitution', 'linear equations'], ['function notation', 'domain and range', 'transformations'])],
  ['mathematics', /^sequence/, T('Sequences and series', 'core', ['linear equations', 'index laws'], ['arithmetic and geometric sequences', 'sum formulas'])],
  ['mathematics', /^(statistics|probability|event|binomial|combinations|permutations|factorial)/, T('Probability and statistics', 'core', ['fractions', 'percentages'], ['measures of centre and spread', 'counting principles', 'probability rules'])],
  ['mathematics', /^(vector|matrix|determinant|transpose|dot|cross|unit-vector)/, T('Vectors and matrices', 'advanced', ['coordinates', 'Pythagoras'], ['vector components', 'matrix multiplication', 'determinants'])],
  ['mathematics', /^(derivative|integral|definite|limit|tangent|stationary)/, T('Introductory calculus', 'advanced', ['functions', 'index laws', 'gradient of a line'], ['differentiation rules', 'stationary points', 'integration as area'])],
  ['physics', /^projectile/, T('Projectile motion', 'advanced', ['kinematics equations', 'resolving vectors'], ['resolving velocity', 'time of flight', 'range from a height'])],
  ['physics', /^incline/, T('Forces on inclines', 'advanced', ['Newton’s second law', 'resolving vectors', 'friction'], ['resolving weight on a slope', 'static and kinetic friction'])],
  ['physics', /^internal-resistance/, T('Electric circuits', 'advanced', ['Ohm’s law', 'series circuits'], ['emf and terminal p.d.', 'internal resistance', 'power in circuits'])],
  ['physics', /^circuit/, T('Electric circuits', 'core', ['Ohm’s law'], ['series and parallel resistance', 'Kirchhoff’s laws'])],
  ['physics', /^vector/, T('Vectors', 'core', ['trigonometry (sin, cos, tan)', 'Pythagoras'], ['resolving vectors', 'resultants', 'bearings'])],
  ['physics', /kinematics/, T('Kinematics', 'core', ['rearranging formulas', 'SI units'], ['equations of motion', 'motion graphs'])],
  ['physics', /dynamics|friction/, T('Forces and Newton’s laws', 'core', ['kinematics', 'SI units'], ['free-body diagrams', 'Newton’s second law'])],
  ['physics', /energy|power|momentum/, T('Energy and momentum', 'core', ['rearranging formulas'], ['conservation of energy', 'conservation of momentum'])],
  ['physics', /circular|gravitation|rotation/, T('Circular motion and gravitation', 'advanced', ['Newton’s second law', 'kinematics'], ['centripetal force', 'inverse-square law', 'torque'])],
  ['physics', /electricity|electrostatics/, T('Electricity and fields', 'core', ['rearranging formulas', 'powers of ten'], ['Ohm’s law', 'Coulomb’s law', 'field strength'])],
  ['physics', /waves|optics/, T('Waves and optics', 'core', ['rearranging formulas', 'trigonometry'], ['wave equation', 'Snell’s law', 'thin lens equation'])],
  ['physics', /thermal/, T('Thermal physics', 'core', ['rearranging formulas'], ['specific heat capacity', 'latent heat'])],
  ['physics', /unit-conversion/, T('Units and measurement', 'introductory', ['powers of ten'], ['SI unit conversions', 'significant figures'])],
  ['physics', /inconsistent-data|missing-variable|physics-problem|extraction/, T('Problem set-up', 'core', ['identifying knowns and unknowns'], ['listing knowns with units', 'choosing a formula'])],
  ['biology', /punnett|x-linked|hardy|genetics/, T('Genetics and inheritance', 'core', ['meiosis', 'genes and alleles', 'fractions and probability'], ['Punnett squares', 'sex-linked inheritance', 'Hardy–Weinberg'])],
  ['biology', /process|cause-effect/, T('Biological processes', 'core', ['cell structure'], ['sequencing stages', 'cause-and-effect explanations'])],
  ['biology', /comparison/, T('Comparing structures and processes', 'core', ['key terminology'], ['comparison tables'])],
  ['biology', /structure-diagram/, T('Structures and diagrams', 'introductory', ['cell structure'], ['labelled diagrams'])],
  ['biology', /misconception-check/, T('Scientific explanations', 'core', ['key terminology'], ['correcting misconceptions', 'precise scientific terms'])],
  ['*', /.*/, T('General', 'core', [], [])],
];

const CALCULATION: ReadonlySet<ErrorKind> = new Set<ErrorKind>(['arithmetic', 'sign', 'order-of-operations', 'significant-figures', 'unit', 'final-answer']);

// ---------- answer leaks (Batch 4, J) ----------
// A hint must not state the answer in ANY form: the same value as a decimal, fraction,
// percentage, unicode fraction, number word or scientific notation; the value rounded; or the
// value in another unit of the same quantity. Values 0, 1 and 2 are so common in method hints
// ("divide by 2") that they count only when the hint states them as a result ("x = 2",
// "the answer is 2", "x equals two").

interface Mention { readonly v: number; readonly sig: number; readonly si?: number; readonly dim?: Dim; readonly at: number; readonly end: number; readonly raw: string }

const WORDS: Readonly<Record<string, number>> = Object.freeze({ zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 });
const FRACTION_WORDS: readonly (readonly [RegExp, number])[] = [
  [/\b(?:one|a) half\b|\bhalf\b/, 0.5], [/\btwo thirds\b/, 2 / 3], [/\b(?:one|a) third\b/, 1 / 3], [/\bthree quarters\b|\bthree fourths\b/, 0.75], [/\b(?:one|a) quarter\b|\b(?:one|a) fourth\b/, 0.25],
];
const UNICODE_FRACTIONS: Readonly<Record<string, number>> = Object.freeze({ '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅕': 0.2, '⅛': 0.125 });
const NUM = /(minus |negative |−|-)?(\d+(?:\.\d+)?|\.\d+)(?:\s*\/\s*(\d+(?:\.\d+)?))?(?:\s*(?:×|x|\*)\s*10\s*\^\s*\(?([-−]?\d+)\)?|[eE]([-+]?\d+))?(\s*%)?/g;

function sigOfDigits(d: string): number {
  const t = d.replace(/^[-−]/, '').replace('.', '').replace(/^0+/, '');
  return Math.max(1, (d.includes('.') ? t : t.replace(/0+$/, '')).length);
}

/**
 * S6-G15: full-width signs ("ｘ＝４") and digits of any script ("٤") as ASCII. Unicode encodes every
 * decimal digit in a run of ten from 0 to 9, so a digit's value is its distance from the run start.
 */
function foldDigits(text: string): string {
  return text.replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/\u3000/g, ' ')
    .replace(/\p{Nd}/gu, (c) => {
      if (c >= '0' && c <= '9') return c;
      let cp = c.codePointAt(0)!; let k = 0;
      while (k < 60 && /\p{Nd}/u.test(String.fromCodePoint(cp - 1))) { cp--; k++; }
      return String(k % 10);
    });
}

// S6-G15b: a square root in symbols, TeX, words or as a half power ("√2", "\\sqrt{2}", "the square
// root of two", "root two", "2^(1/2)", "2^0.5"), with an optional coefficient ("3√2"). Its value is
// the root, and the radicand inside it is not a separate value. A cube or other root is not matched.
const RADICAND = `(\\d+(?:\\.\\d+)?(?!\\d|\\.\\d)|(?:${Object.keys(WORDS).join('|')})\\b)`;
// S6-G15c: the coefficient may be digits or a number word, before √, \sqrt, "root" or "the
// square root of", with an optional "times" or ×: "3 times the square root of two" is 3√2.
const COEFFICIENT = `(?:(\\d+(?:\\.\\d+)?|(?:${Object.keys(WORDS).join('|')})\\b)\\s*(?:(?:times\\b|×|\\*|·)\\s*)?(?=(?:the\\s+)?(?:√|\\\\sqrt|\\bsqrt\\b|square\\s+root\\s+of\\b|root\\b)))?`;
const RADICAL = new RegExp(`${COEFFICIENT}(?:√|\\\\sqrt|\\bsqrt\\b|\\b(?:the\\s+)?square\\s+root\\s+of\\b|(?<!\\b(?:cube|fourth|fifth|nth|n-th)\\s+)\\broot\\b)\\s*(?:\\{\\s*${RADICAND}\\s*\\}|\\(\\s*${RADICAND}\\s*\\)|${RADICAND})`, 'gi');
const HALF_POWER = /(\d+(?:\.\d+)?)\s*(?:\^|\*\*)\s*(?:\(\s*1\s*\/\s*2\s*\)|0?\.5(?!\d)|½)/g;
const wordOrNumber = (t: string) => (/^\d/.test(t) ? Number(t) : WORDS[t.toLowerCase()]!);

/** Numbers mentioned in a text (digits already folded), with their SI value when a unit follows. */
function mentions(text: string): Mention[] {
  const out: Mention[] = [];
  const roots: [number, number][] = [];
  for (const m of text.matchAll(RADICAL)) {
    const n = wordOrNumber(m[2] ?? m[3] ?? m[4]!);
    out.push({ v: (m[1] === undefined ? 1 : wordOrNumber(m[1])) * Math.sqrt(n), sig: 6, at: m.index, end: m.index + m[0].length, raw: m[0] });
    roots.push([m.index, m.index + m[0].length]);
  }
  for (const m of text.matchAll(HALF_POWER)) {
    out.push({ v: Math.sqrt(Number(m[1])), sig: 6, at: m.index, end: m.index + m[0].length, raw: m[0] });
    roots.push([m.index, m.index + m[0].length]);
  }
  const inRoot = (i: number) => roots.some(([a, b]) => i >= a && i < b);
  for (const m of text.matchAll(NUM)) {
    if (out.length >= 40) break;
    if (inRoot(m.index)) continue;
    const neg = m[1] !== undefined; let v = Number(m[2]);
    if (m[3] !== undefined) { const den = Number(m[3]); if (den === 0) continue; v /= den; }
    const exp = m[4] ?? m[5];
    if (exp !== undefined) v *= 10 ** Number(exp.replace('−', '-'));
    if (m[6] !== undefined) v /= 100;
    if (neg) v = -v;
    const end = m.index + m[0].length;
    if (/^[π√(]/.test(text.slice(end, end + 1))) continue; // a coefficient (2π, 3√2, 2(x + 1)), not a stated value
    let si: number | undefined; let dim: Dim | undefined;
    const u = /^\s*([A-Za-zΩμ°][A-Za-z0-9Ωμ°/^²³·]*)/.exec(text.slice(end, end + 16));
    if (u !== null && m[6] === undefined) { try { const pu = parseUnit(u[1]!); si = v * pu.factor; dim = pu.dim; } catch { /* not a unit */ } }
    out.push({ v, sig: m[3] !== undefined ? 6 : sigOfDigits(m[2]!), ...(si === undefined ? {} : { si, dim: dim! }), at: m.index, end, raw: m[0] });
  }
  const low = text.toLowerCase();
  for (const [ch, v] of Object.entries(UNICODE_FRACTIONS)) { const i = text.indexOf(ch); if (i >= 0 && !inRoot(i)) out.push({ v, sig: 6, at: i, end: i + 1, raw: ch }); }
  for (const [re, v] of FRACTION_WORDS) { const m = re.exec(low); if (m !== null) out.push({ v, sig: 6, at: m.index, end: m.index + m[0].length, raw: m[0] }); }
  for (const m of low.matchAll(/\b(minus |negative )?(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\b(?! (half|halves|third|thirds|quarter|quarters|fourth|fourths)\b)/g)) {
    if (inRoot(m.index + (m[1]?.length ?? 0))) continue;
    out.push({ v: (m[1] !== undefined ? -1 : 1) * WORDS[m[2]!]!, sig: 6, at: m.index, end: m.index + m[0].length, raw: m[0] });
  }
  return out;
}

const STATEMENT_BEFORE = /(=|≈|\bis\b|\bequals?\b|\bget\b|\bgives?\b|\bresult\b|\banswer\b|\bsolution\b)\s*(?:about |approximately |roughly |exactly )?$/i;
const STATEMENT_AFTER = /^\s*(?:as|is) the (?:answer|solution|result)\b/i;

function sameValue(a: Mention, h: Mention): boolean {
  const eq = (x: number, y: number) => Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(y));
  const rounded = (x: number, y: number) => h.sig >= 2 && x !== 0 && eq(Number(x.toPrecision(h.sig)), y);
  if (a.dim !== undefined && h.dim !== undefined) return sameDim(a.dim, h.dim) && (eq(h.si!, a.si!) || rounded(a.si!, h.si!));
  return eq(h.v, a.v) || rounded(a.v, h.v);
}

/** The answer values a hint must not state (values already in the question are excluded). */
function answerMentions(r: ScientificResult): Mention[] {
  const known = mentions(foldDigits(`${r.interpretation ?? ''}`));
  return mentions(foldDigits(r.answer?.text ?? '')).filter((a) => !known.some((k) => Math.abs(k.v - a.v) <= 1e-9 * Math.max(1, Math.abs(a.v))));
}

/** True when the hint states one of the answer values in some form. */
function hintLeaksAnswer(hint0: string, answers: readonly Mention[]): boolean {
  const hint = foldDigits(hint0);
  for (const h of mentions(hint)) {
    for (const a of answers) {
      if (!sameValue(a, h)) continue;
      const small = Number.isInteger(a.v) && Math.abs(a.v) <= 2 && (a.dim === undefined || h.dim === undefined);
      if (!small) return true;
      if (STATEMENT_BEFORE.test(hint.slice(Math.max(0, h.at - 30), h.at)) || STATEMENT_AFTER.test(hint.slice(h.end, h.end + 30))) return true;
    }
  }
  return false;
}

/**
 * P3 (defence in depth): the hints a hint section shows while the answer is withheld. A hint that states
 * a value of the answer that the question does not give is left out. Small whole numbers (0, ±1, ±2)
 * are method words here ("set x = 0 for the y-intercept"), so only other values count; the learning
 * ladder (hintLadder) stays stricter. Measured on the corpora (792 answered questions with hints), it
 * changes one question: both hints of "Convert 1 radian to degrees" state 180, and its answer is (180/π)°.
 * The hint section then shows a general hint with no values instead (render.ts).
 */
export function shownHints(r: ScientificResult): readonly string[] {
  const answers = answerMentions(r).filter((a) => !(Number.isInteger(a.v) && Math.abs(a.v) <= 2));
  return r.hints.filter((h) => !hintLeaksAnswer(h, answers));
}

/**
 * Hints in increasing order of help, keeping the engine's order (most general first). A hint
 * that states a value of the final answer (in any equivalent form, see hintLeaksAnswer) that is
 * not already in the question is dropped, so a hint never reveals the answer early. A student
 * who needs more gets the worked solution through the study mode, not through a hint.
 */
export function hintLadder(r: ScientificResult): readonly { readonly level: number; readonly text: string }[] {
  const answers = answerMentions(r);
  return Object.freeze(r.hints.filter((h) => !hintLeaksAnswer(h, answers)).slice(0, 6).map((text, i) => Object.freeze({ level: i + 1, text })));
}

const PRACTICE_FOR_ERROR: Partial<Record<ErrorKind, string>> = {
  arithmetic: 'careful arithmetic and checking by estimation', sign: 'sign rules and choosing a positive direction', 'order-of-operations': 'order of operations',
  'algebraic-transformation': 'inverse operations when rearranging', 'one-sided-operation': 'doing the same to both sides', unit: 'SI units and conversions',
  'significant-figures': 'significant figures', formula: 'choosing and recalling formulas', 'missing-step': 'showing complete working', domain: 'domain restrictions',
  terminology: 'precise scientific vocabulary', misconception: 'the underlying concept behind the misconception', 'inconsistent-data': 'checking given data for consistency',
};

function info(subject: Subject, task: string): TopicInfo {
  return TAXONOMY.find(([s, re]) => (s === '*' || s === subject) && re.test(task))![2];
}

export function learningSignal(r: ScientificResult): LearningSignal {
  const ti = info(r.subject, r.task);
  const findings = r.work?.findings ?? [];
  const verifiedResult = r.provenance === 'deterministic-engine' && (r.status === 'solved' || r.status === 'checked') && r.verification?.passed !== false;
  const outcome: LearningSignal['outcome'] = r.work !== undefined ? (r.work.status === 'correct' ? 'work-correct' : r.work.status === 'incorrect' ? 'work-incorrect' : 'work-unverifiable')
    : r.status === 'solved' ? 'solved' : r.status === 'explained' ? 'explained' : 'not-answered';
  // Difficulty: the topic's level, raised one notch for long chains of reasoning.
  const order: Difficulty[] = ['introductory', 'core', 'advanced'];
  const difficulty = r.steps.length >= 8 && ti.difficulty !== 'advanced' ? order[order.indexOf(ti.difficulty) + 1]! : ti.difficulty;
  const errorPractice = [...new Set(findings.map((f) => PRACTICE_FOR_ERROR[f.kind]).filter((x): x is string => x !== undefined))];
  const limitations: string[] = [];
  if (r.provenance === 'curated-knowledge') limitations.push('Curated reference content: correct use of terms is checked only against a short list of known misconceptions.');
  if (r.status === 'unsupported' || r.status === 'ambiguous' || r.status === 'undefined') limitations.push(`No answer was produced (${r.status}); the signal says nothing about the student’s mastery.`);
  if (r.work?.status === 'unverifiable') limitations.push('Some of the student’s work could not be verified; unverified steps are not evidence of an error.');
  if (findings.some((f) => f.confidence === 'likely')) limitations.push('The cause of at least one error is a best explanation, not proven.');
  if (r.answer?.approximate !== undefined) limitations.push('Some values are approximate.');
  limitations.push('Difficulty is a rule-based estimate from the topic and the number of steps, not a calibrated measure.');
  const confidence: LearningSignal['confidence'] = r.status === 'unsupported' || r.status === 'ambiguous' ? 'low' : r.provenance !== 'deterministic-engine' || r.work?.status === 'unverifiable' || findings.some((f) => f.confidence === 'likely') ? 'medium' : 'high';
  const misconceptionFindings = findings.filter((f) => f.kind === 'misconception' || f.kind === 'terminology');
  const errorFindings = findings.filter((f) => f.kind !== 'misconception' && f.kind !== 'terminology');
  if (misconceptionFindings.length > MAX_LISTED_ERRORS || errorFindings.length > MAX_LISTED_ERRORS) limitations.push(`Only the first ${MAX_LISTED_ERRORS} errors and ${MAX_LISTED_ERRORS} misconceptions are listed; the counts by class include every one.`);
  const evidence = r.evidence ?? evidenceOf(r);
  const steps = r.work?.checkedSteps;
  return Object.freeze({
    signalVersion: LEARNING_SIGNAL_VERSION, subject: r.subject, topic: ti.topic, subtopic: r.task, difficulty,
    prerequisites: ti.prerequisites, verifiedResult, outcome,
    misconceptions: Object.freeze(misconceptionFindings.slice(0, MAX_LISTED_ERRORS).map((f) => Object.freeze({ issue: f.issue, confidence: f.confidence }))),
    reasoningErrors: Object.freeze(errorFindings.slice(0, MAX_LISTED_ERRORS).map((f) => Object.freeze({ kind: f.kind, step: f.step, confidence: f.confidence, verified: f.confidence === 'certain' }))),
    practiceTopics: Object.freeze([...errorPractice, ...(findings.length > 0 || outcome === 'not-answered' ? ti.prerequisites.slice(0, 2) : []), ...ti.practice].filter((x, i, a) => a.indexOf(x) === i).slice(0, 6)),
    hintsAvailable: r.hints.length, confidence, limitations: Object.freeze(limitations),
    evidenceCategory: evidence.category,
    evidenceLabel: evidence.label,
    ...(steps === undefined ? {} : { workSteps: Object.freeze({ right: steps.filter((c) => c.ok === true).length, wrong: steps.filter((c) => c.ok === false).length, unjudged: steps.filter((c) => c.ok === null).length }) }),
    errorClasses: Object.freeze({
      reasoning: findings.filter((f) => !CALCULATION.has(f.kind) && f.kind !== 'terminology' && f.kind !== 'misconception').length,
      calculation: findings.filter((f) => CALCULATION.has(f.kind)).length,
      terminology: findings.filter((f) => f.kind === 'terminology').length,
      misconception: findings.filter((f) => f.kind === 'misconception').length,
    }),
    difficultyBasis: 'rule-based', learnerAbility: 'not-measured', hintLadder: hintLadder(r),
  });
}
