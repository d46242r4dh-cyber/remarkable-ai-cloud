// Solution authorization (Agent 4, batch 3 part A).
//
// Architecture, in order:
//   1. DECIDE. `decideAuthorization` fixes, before any learner-facing output exists, whether
//      this response may carry the solution: 'full', 'hints-first' (not yet) or 'hint-only'
//      (never in this mode or under an exam restriction). Only an explicit boolean
//      `solutionRequested === true` from the caller can request a solution; nothing is ever
//      inferred from recognised (untrusted) note text.
//   2. PROTECT. Answer-bearing solver material is converted into a `ProtectedSolution`, an
//      internal object (final answers, intermediate results, unknowns, question numbers). It is
//      never part of any learner-facing type and is not serialisable through these APIs.
//   3. RELEASE. Every candidate learner section passes `releaseSections`, which applies a field
//      WHITELIST (heading, text, latex, plots, source, role) to every level, so tables, captions,
//      metadata, findings, `why`/`correction` and any unknown field never leave. Without full
//      authorization:
//        - only hint/check roles are eligible; missing or unknown roles fail closed;
//        - plots (graphs, diagram data) are always stripped: a graph can disclose a result and
//          cannot be screened reliably;
//        - headings of external sections are replaced by controlled headings;
//        - every remaining text and LaTeX field is screened by `screenStrict`;
//        - provider (LLM) sections may not contain mathematical content at all.
//   4. SCREEN (defence in depth, not a guarantee). `screenStrict` extends the batch 2 guard with
//      evaluated expressions (sqrt(16), √16, 2^2, 8/2, "8 divided by 2"), unexplained numbers in
//      external text (any number not already in the question), value assignments and more
//      revealing phrases. Anything it cannot establish as safe is withheld.
//
// Pure and deterministic. No I/O, no clock.

import type { AnswerSection } from '../contracts/index.ts';
import type { GuardContext, RoledSection, ScreenReason, SectionRole } from './guard.ts';
import { buildGuardContext, canonical, hintNumbers, numbersIn, roleOf, screenHint } from './guard.ts';
import type { TutorPlan, TutoringMode } from './modes.ts';
import { MODE_POLICIES } from './modes.ts';

export type AuthorizationLevel = 'hint-only' | 'hints-first' | 'full';
export type AuthorizationReason = 'mode' | 'explicit-request' | 'attempts' | 'exam-restriction' | 'not-yet';

/** The decision taken before output is built (mirrors contract proposal item 14). */
export interface SolutionAuthorization {
  readonly level: AuthorizationLevel;
  readonly reason: AuthorizationReason;
  readonly grantedBy: 'policy';
  readonly mode: TutoringMode;
}

export interface AuthorizationInput {
  readonly plan: TutorPlan;
  /** The exam state from the caller (Agent 2's lock reader). Only `false` (no exam) can release a solution: an omitted, null or non-boolean state is treated as an exam (fails closed, Agent 6 S9-X1). */
  readonly examRestricted?: boolean;
  /** Only `true` counts as an explicit request. */
  readonly solutionRequested?: unknown;
}

/** Step 1: the explicit decision. Fail closed: anything unexpected yields no solution. */
export function decideAuthorization(input: AuthorizationInput): SolutionAuthorization {
  const mode = input.plan.mode;
  const policy = MODE_POLICIES[mode];
  if (input.examRestricted !== false) return { level: 'hint-only', reason: 'exam-restriction', grantedBy: 'policy', mode };
  if (policy === undefined || mode === 'hint' || policy.reveal === 'never') return { level: 'hint-only', reason: 'mode', grantedBy: 'policy', mode };
  if (input.plan.revealAnswer !== true) return { level: 'hints-first', reason: 'not-yet', grantedBy: 'policy', mode };
  const reason: AuthorizationReason = policy.reveal === 'always' ? 'mode' : input.solutionRequested === true ? 'explicit-request' : 'attempts';
  return { level: 'full', reason, grantedBy: 'policy', mode };
}

/**
 * Authorization for a guided-session turn: full only when the turn reveals, the mode allows and the caller states
 * there is no exam (`examRestricted === false`; anything else fails closed, Agent 6 S9-X1).
 */
export function sessionAuthorization(mode: TutoringMode, revealing: boolean, examRestricted?: boolean): SolutionAuthorization {
  if (examRestricted !== false) return { level: 'hint-only', reason: 'exam-restriction', grantedBy: 'policy', mode };
  if (mode === 'hint' || MODE_POLICIES[mode]?.reveal === 'never') return { level: 'hint-only', reason: 'mode', grantedBy: 'policy', mode };
  if (!revealing) return { level: 'hints-first', reason: 'not-yet', grantedBy: 'policy', mode };
  return { level: 'full', reason: MODE_POLICIES[mode].reveal === 'always' ? 'mode' : 'explicit-request', grantedBy: 'policy', mode };
}

// ---------------------------------------------------------------- step 2: protected material

const PROTECTED = new WeakSet<object>();

/** Internal answer-bearing data. Opaque to callers; only `releaseSections` reads it. */
export interface ProtectedSolution { readonly __protected: true }
interface ProtectedData extends ProtectedSolution { readonly guard: GuardContext; readonly sensitive: readonly number[] }

export function protectSolution(solverSections: readonly AnswerSection[], questionText: string): ProtectedSolution {
  const guard = buildGuardContext(solverSections, questionText);
  // Every number produced by the solution (answers, steps, explanations) that is not given in the question.
  const produced = solverSections.filter((s) => roleOf(s) !== 'hint' && roleOf(s) !== 'check')
    .flatMap((s) => [s.text, ...(s.latex ?? [])].flatMap((t) => numbersIn(t)));
  // D-28: final-answer values stay protected even when they also appear in the question or are
  // 0 or 1. Step and other produced values that the question already states are not secrets.
  const sensitive = [...guard.answerNumbers, ...[...guard.stepNumbers, ...produced].filter((n) => !guard.questionNumbers.some((q) => same(q, n)))];
  const p: ProtectedData = { __protected: true, guard, sensitive };
  PROTECTED.add(p);
  // Not enumerable through JSON: callers get an opaque handle.
  Object.defineProperty(p, 'toJSON', { value: () => ({ protected: true }), enumerable: false });
  return p;
}

function data(p: ProtectedSolution): ProtectedData {
  if (!PROTECTED.has(p)) throw new TypeError('not a protected solution');
  return p as ProtectedData;
}

// ---------------------------------------------------------------- step 4: strict screening

const same = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-9);
const NUM = String.raw`(-?\d+(?:\.\d+)?)`;
const WORD_OPS: Readonly<Record<string, (a: number, b: number) => number | null>> = {
  'plus': (a, b) => a + b, 'add': (a, b) => a + b, 'minus': (a, b) => a - b, 'times': (a, b) => a * b, 'multiplied by': (a, b) => a * b,
  'divided by': (a, b) => (b === 0 ? null : a / b), 'over': (a, b) => (b === 0 ? null : a / b),
};

/** Values of simple expressions written in a text (bounded, no general evaluation). */
export function expressionValues(text: string): number[] {
  const t = canonical(text).toLowerCase().replace(/−/g, '-').replace(/\*\*/g, '^').replace(/[×·]/g, '*').replace(/÷/g, '/').slice(0, 2_000);
  const out: number[] = [];
  const push = (v: number | null) => { if (v !== null && Number.isFinite(v) && Math.abs(v) < 1e12) out.push(v); };
  for (const m of t.matchAll(new RegExp(String.raw`(?:√|\\sqrt\s*\{?|sqrt\s*\(?|square root of\s*)\s*${NUM}`, 'g'))) push(Number(m[1]) >= 0 ? Math.sqrt(Number(m[1])) : null);
  for (const m of t.matchAll(new RegExp(String.raw`(?:∛|cube root of\s*|cbrt\s*\(?)\s*${NUM}`, 'g'))) push(Math.cbrt(Number(m[1])));
  for (const m of t.matchAll(new RegExp(String.raw`${NUM}\s*\^\s*\(?\s*${NUM}(?:\s*/\s*${NUM})?\s*\)?`, 'g'))) {
    const e = m[3] === undefined ? Number(m[2]) : Number(m[2]) / Number(m[3]);
    if (Math.abs(e) <= 12) push(Math.pow(Number(m[1]), e));
  }
  for (const m of t.matchAll(new RegExp(String.raw`${NUM}\s*([+*/-])\s*${NUM}`, 'g'))) {
    const a = Number(m[1]), b = Number(m[3]);
    push(m[2] === '+' ? a + b : m[2] === '-' ? a - b : m[2] === '*' ? a * b : b === 0 ? null : a / b);
  }
  for (const m of t.matchAll(new RegExp(String.raw`${NUM}\s+(plus|add|minus|times|multiplied by|divided by|over)\s+${NUM}`, 'g'))) push(WORD_OPS[m[2]!]!(Number(m[1]), Number(m[3])));
  for (const m of t.matchAll(new RegExp(String.raw`(half|twice|double|triple) (?:of )?${NUM}`, 'g'))) push(Number(m[2]) * ({ half: 0.5, twice: 2, double: 2, triple: 3 } as Record<string, number>)[m[1]!]!);
  for (const m of t.matchAll(new RegExp(String.raw`${NUM}\s*(squared|cubed)`, 'g'))) push(Math.pow(Number(m[1]), m[2] === 'squared' ? 2 : 3));
  return out;
}

const MORE_REVEALING = /\b(to (get|obtain|find that|reach)|you('ll| will)? (reach|arrive at|have)|equal to|comes? (out )?to|results? in|leaves? you with|works out (to|as)|turns out (to be)?|becomes|is exactly)\b/i;
const ASSIGNS_VALUE = /(^|[^\p{L}])[a-z]\s*(=|≈|is|equals)\s*[-(]?\s*[\d√\\]/iu;
const MATH_CONTENT = /[\d=^√∫∑\\]|\b(sqrt|frac|log|sin|cos|tan)\b/i;

export type StrictReason = ScreenReason | 'expression-value' | 'unexplained-number' | 'assigns-value' | 'provider-math' | 'revealing-phrase-strict' | 'role-not-eligible' | 'unsupported-field';
export type Origin = 'template' | 'solver' | 'provider';

/**
 * Strict text screen. Templates are wording owned by this module (fixed text, structural numbers
 * such as "step 2 of 3" only), so they get the base guard plus expression checks. External
 * text (solver, provider) must not introduce any number absent from the question.
 */
export function screenStrict(text: string, solution: ProtectedSolution, origin: Origin): StrictReason | null {
  const p = data(solution);
  // Fixed phrasings ("one side … the other") are read as wording only in engine and template text, never in model text.
  const phrasings = origin !== 'provider';
  const base = screenHint(text, p.guard, { phrasings });
  if (base !== null) return base;
  if (assignsAnswer(text, p.guard.answerNumbers)) return 'assigns-value';
  const values = [...expressionValues(text), ...romanValues(text)];
  if (values.some((v) => p.sensitive.some((s) => same(v, s)))) return 'expression-value';
  if (origin === 'template') return null;
  if (origin === 'provider' && MATH_CONTENT.test(canonical(text))) return 'provider-math';
  if (ASSIGNS_VALUE.test(canonical(text))) return 'assigns-value';
  if (MORE_REVEALING.test(canonical(text))) return 'revealing-phrase-strict';
  const q = p.guard.questionNumbers;
  if ([...hintNumbers(text, p.guard, phrasings), ...values].some((n) => !q.some((x) => same(x, n)))) return 'unexplained-number';
  return null;
}

/**
 * D-28: a sentence that gives the unknown (or "the answer", "the result", "it") a final-answer
 * value, written as digits, a number word or a Roman numeral, is withheld for every origin, even
 * when that value also appears in the question (for example "3x = 0" → "x is zero").
 */
export function assignsAnswer(text: string, answers: readonly number[]): boolean {
  if (answers.length === 0) return false;
  const t = canonical(text);
  const re = /(?:^|[^\p{L}])(?:[a-z]|the (?:unknown|answer|result|value|solution)|it)\s*(?:=|≈|is|equals|must be|should be|comes to|becomes)\s*(-?[\p{L}\d.,/\s]{1,24}?)(?=$|[.;,!?)]|\s(?:and|so|because|since|which|in)\b)/giu;
  for (const m of t.matchAll(re)) {
    const vals = [...numbersIn(m[1]!), ...romanValues(`x is ${m[1]!}`)];
    if (vals.some((v) => answers.some((a) => same(a, v)))) return true;
  }
  return false;
}

/**
 * Roman-numeral values (S6-G09c, "x is V"). Counted only in an assignment position or when the
 * text mentions Roman numerals, so the pronoun "I" in ordinary prose is not read as 1.
 */
export function romanValues(text: string): number[] {
  const t = canonical(text);
  const out: number[] = [];
  const mentionsRoman = /\broman\b/i.test(t);
  const assigned = /(?:^|[^\p{L}])(?:[a-z]|value|answer|result|unknown)\s*(?:=|is|equals|be)\s*([IVXLCDM]{1,10})\b/giu;
  for (const m of t.matchAll(assigned)) { const v = romanToNumber(m[1]!); if (v !== null) out.push(v); }
  if (mentionsRoman) for (const m of t.matchAll(/\b([IVXLCDM]{1,10})\b/g)) { const v = romanToNumber(m[1]!); if (v !== null) out.push(v); }
  return out;
}

function romanToNumber(r: string): number | null {
  if (!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(r) || r.length === 0) return null;
  const v: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let n = 0;
  for (let i = 0; i < r.length; i++) { const a = v[r[i]!]!, b = v[r[i + 1] ?? ''] ?? 0; n += a < b ? -a : a; }
  return n;
}

// ---------------------------------------------------------------- step 3: release

export interface Candidate { readonly section: AnswerSection | RoledSection; readonly origin: Origin }

export interface ReleaseResult {
  readonly sections: readonly RoledSection[];
  readonly withheld: number;
  /** Fields removed from released sections (plots, unknown fields). */
  readonly strippedFields: number;
  readonly reasons: readonly StrictReason[];
}

const ELIGIBLE_ROLES: readonly SectionRole[] = ['hint', 'check'];
const SOURCES: readonly string[] = ['engine', 'course-material', 'general-knowledge'];
const ALLOWED_KEYS = new Set(['heading', 'text', 'latex', 'plots', 'source', 'role']);

function validPlots(v: unknown): AnswerSection['plots'] | undefined {
  if (!Array.isArray(v) || v.length > 10) return undefined;
  const out: { title: string; series: { label: string; points: [number, number][] }[] }[] = [];
  for (const p of v) {
    const r = (p ?? {}) as Record<string, unknown>;
    if (typeof r.title !== 'string' || r.title.length > 200 || !Array.isArray(r.series) || r.series.length > 10) return undefined;
    const series: { label: string; points: [number, number][] }[] = [];
    for (const s of r.series) {
      const x = (s ?? {}) as Record<string, unknown>;
      if (typeof x.label !== 'string' || x.label.length > 200 || !Array.isArray(x.points) || x.points.length > 2_000) return undefined;
      if (!x.points.every((pt) => Array.isArray(pt) && pt.length === 2 && pt.every((n) => typeof n === 'number' && Number.isFinite(n)))) return undefined;
      series.push({ label: x.label, points: (x.points as [number, number][]).map(([a, b]) => [a, b]) });
    }
    out.push({ title: r.title, series });
  }
  return out;
}

/**
 * Step 3: the only path from candidate sections to learner-facing output. Applies the field
 * whitelist at every level; without full authorization applies roles, stripping and strict
 * screening as described at the top of this file.
 */
export function releaseSections(candidates: readonly Candidate[], authorization: SolutionAuthorization, solution: ProtectedSolution): ReleaseResult {
  data(solution);
  const out: RoledSection[] = [];
  const reasons: StrictReason[] = [];
  let withheld = 0, stripped = 0, hintNo = 0, checkNo = 0;
  const withhold = (r: StrictReason) => { withheld++; reasons.push(r); };
  for (const { section: s, origin } of candidates) {
    if (typeof s !== 'object' || s === null || typeof s.heading !== 'string' || typeof s.text !== 'string' || !SOURCES.includes(s.source)) { withhold('unsupported-field'); continue; }
    const extra = Object.keys(s).filter((k) => !ALLOWED_KEYS.has(k));
    stripped += extra.length;
    const role = roleOf(s);
    if (authorization.level === 'full') {
      const plots = s.plots === undefined ? undefined : validPlots(s.plots);
      if (s.plots !== undefined && plots === undefined) stripped++;
      const latex = Array.isArray(s.latex) ? s.latex.filter((l): l is string => typeof l === 'string') : undefined;
      out.push({ heading: s.heading, text: s.text, source: s.source, role, ...(latex === undefined ? {} : { latex }), ...(plots === undefined ? {} : { plots }) });
      continue;
    }
    // Owned template wording (next-step prompts, follow-ups, prerequisites) is guidance by
    // construction unless it claims an answer or step role; external sections need hint/check.
    const eligible = origin === 'template' ? role !== 'final-answer' && role !== 'step' : ELIGIBLE_ROLES.includes(role);
    if (!eligible) { withhold('role-not-eligible'); continue; }
    if (s.plots !== undefined) stripped++;
    // External headings are never released (replaced below), so only text and LaTeX are screened.
    const fields = [s.text, ...(Array.isArray(s.latex) ? s.latex : [])];
    if (Array.isArray(s.latex) && origin === 'provider') { withhold('provider-math'); continue; }
    if (!fields.every((f) => typeof f === 'string')) { withhold('unsupported-field'); continue; }
    const fail = fields.map((f) => (f.trim().length === 0 && f !== s.text ? null : screenStrict(f, solution, origin))).find((r) => r !== null);
    if (fail !== undefined && fail !== null) { withhold(fail); continue; }
    // Controlled heading for external sections; template headings are owned wording.
    const heading = origin === 'template' ? s.heading : role === 'check' ? `Check${++checkNo > 1 ? ` ${checkNo}` : ''}` : `Hint ${++hintNo}`;
    const latex = Array.isArray(s.latex) && s.latex.length > 0 ? { latex: [...s.latex] } : {};
    out.push({ heading, text: s.text, source: s.source, role, ...latex });
  }
  return { sections: out, withheld, strippedFields: stripped, reasons };
}

/** Learner-facing warning for stripped graph/table material, or null. */
export function strippedWarning(r: ReleaseResult, authorization: SolutionAuthorization): string | null {
  if (r.strippedFields === 0) return null;
  return authorization.level === 'full' ? 'Some unsupported section fields were removed.' : 'Graphs, tables and other extra material are shown only together with the full solution.';
}
