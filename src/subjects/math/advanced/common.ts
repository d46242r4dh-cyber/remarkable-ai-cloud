// Agent 3: shared helpers for the advanced mathematics capabilities (Batch 2): a bounded
// floating-point evaluator of syntax trees (for verification only), tree simplification for
// display, text helpers, and the capability interface used by advanced/index.ts.
import type { StudyMode } from '../../../contracts/index.ts';
import { LIMITS, ScienceDomainError, UnsupportedError } from '../shared/limits.ts';
import type { Budget } from '../shared/limits.ts';
import type { ScientificResult, Concept } from '../shared/result.ts';
import type { QuestionLine } from '../shared/request.ts';
import { normalizeMathText } from '../latex.ts';
import { parseExpression, parseStatement, printNode } from '../parser.ts';
import type { Node, Statement } from '../parser.ts';
import { Q, fromNumber, formatRational, isInteger, toNumber } from '../rational.ts';
import type { Rational } from '../rational.ts';
import { polyFromNode, printPoly } from '../polynomial.ts';
import { evaluate, vsub } from '../evaluate.ts';
import type { Value } from '../evaluate.ts';
import { isZero as isZeroQ } from '../rational.ts';

export interface AdvancedInput {
  readonly lines: readonly QuestionLine[];
  readonly text: string;
  readonly lower: string;
  readonly mode: StudyMode;
}

/** An advanced capability. `analyze` returns null to decline (the core engine then tries). */
export interface AdvancedCapability {
  readonly id: string;
  readonly topic: string;
  /** Cheap, pure test on the lower-case text. */
  readonly matches: (lower: string) => boolean;
  readonly analyze: (input: AdvancedInput, budget: Budget) => ScientificResult | null;
}

// ---------- numeric evaluation (verification only) ----------

export type NumFn = (x: number) => number;

/** Evaluate a tree in floating point. Unknown variables give NaN; never throws on domain errors. */
export function fnum(n: Node, vars: ReadonlyMap<string, number>, fns?: ReadonlyMap<string, NumFn>): number {
  switch (n.t) {
    case 'num': return toNumber(n.v);
    case 'var': return vars.get(n.name) ?? Number.NaN;
    case 'const': return n.name === 'pi' ? Math.PI : Math.E;
    case 'neg': return -fnum(n.a, vars, fns);
    case 'pct': return fnum(n.a, vars, fns) / 100;
    case 'deg': return (fnum(n.a, vars, fns) * Math.PI) / 180;
    case 'call': { const f = fns?.get(n.name); return f === undefined ? Number.NaN : f(fnum(n.a, vars, fns)); }
    case 'fn': {
      const a = fnum(n.a, vars, fns);
      switch (n.name) {
        case 'sqrt': return a < 0 ? Number.NaN : Math.sqrt(a);
        case 'sin': return Math.sin(a);
        case 'cos': return Math.cos(a);
        case 'tan': return Math.abs(Math.cos(a)) < 1e-12 ? Number.NaN : Math.tan(a);
        case 'asin': return Math.asin(a);
        case 'acos': return Math.acos(a);
        case 'atan': return Math.atan(a);
        case 'abs': return Math.abs(a);
        case 'ln': return a <= 0 ? Number.NaN : Math.log(a);
        case 'log': return a <= 0 ? Number.NaN : Math.log10(a);
      }
      return Number.NaN;
    }
    case 'bin': {
      const a = fnum(n.a, vars, fns); const b = fnum(n.b, vars, fns);
      switch (n.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return b === 0 ? Number.NaN : a / b;
        case '^': {
          // Real odd roots of negative numbers: (-8)^(1/3) = -2.
          const e = n.b.t === 'num' ? n.b.v : n.b.t === 'bin' && n.b.op === '/' && n.b.a.t === 'num' && n.b.b.t === 'num' ? { n: n.b.a.v.n * n.b.b.v.d, d: n.b.a.v.d * n.b.b.v.n } : null;
          if (a < 0 && e !== null && e.d % 2n !== 0n && e.d !== 1n) { const m = Math.pow(-a, b); return e.n % 2n === 0n ? m : -m; }
          return Math.pow(a, b);
        }
      }
    }
  }
}

/** True when two expressions agree (relative tolerance) at every sample point where both are defined; needs ≥ 3 defined points. */
const BASE_SAMPLES: readonly number[] = [-2.7, -1.3, -0.4, 0.6, 1.7, 2.9, 3.6];
/** Wider candidates, used when the base samples miss the domain (S6-F05: √(x − 20) needs x ≥ 20). */
const WIDE_SAMPLES: readonly number[] = Array.from({ length: 24 }, (_, k) => 1.37 * 1.55 ** k).flatMap((x) => [x, -x, x + 0.41, -x - 0.41]);

/** Up to 7 sample points where every node is finite: the base set first, then wider candidates. */
export function domainSamples(nodes: readonly Node[], v: string, base: readonly number[] = BASE_SAMPLES): number[] {
  const ok = (x: number) => nodes.every((n) => Number.isFinite(fnum(n, new Map([[v, x]]))));
  const out = base.filter(ok);
  if (out.length >= 3) return out;
  for (const x of WIDE_SAMPLES) { if (out.length >= 7) break; if (ok(x) && !out.includes(x)) out.push(x); }
  return out;
}

/** Numerical agreement with the domain searched: true, false, or null when fewer than 3 points are defined. */
export function agreeOnDomain(a: Node, b: Node, v: string): boolean | null {
  const xs = domainSamples([a, b], v);
  if (xs.length < 3) return null;
  return agreeNumerically(a, b, v, xs);
}

export function agreeNumerically(a: Node, b: Node, v: string, samples: readonly number[] = BASE_SAMPLES, constOffset = false): boolean {
  let defined = 0; let offset: number | null = null;
  for (const x of samples) {
    const m = new Map([[v, x]]);
    const ya = fnum(a, m); const yb = fnum(b, m);
    if (!Number.isFinite(ya) || !Number.isFinite(yb)) continue;
    defined++;
    const d = ya - yb;
    if (constOffset) { if (offset === null) { offset = d; continue; } if (Math.abs(d - offset) > 1e-7 * Math.max(1, Math.abs(ya), Math.abs(yb))) return false; }
    else if (Math.abs(d) > 1e-7 * Math.max(1, Math.abs(ya), Math.abs(yb))) return false;
  }
  return defined >= 3;
}

// ---------- tree construction and simplification for display ----------

export const num = (q: Rational): Node => (q.n < 0n ? { t: 'neg', a: { t: 'num', v: Q(-q.n, q.d), text: formatRational(Q(-q.n, q.d)) } } : { t: 'num', v: q, text: formatRational(q) });
export const int = (k: number): Node => num(Q(BigInt(k)));
export const bin = (op: '+' | '-' | '*' | '/' | '^', a: Node, b: Node): Node => ({ t: 'bin', op, a, b });

function numOf(n: Node): Rational | null {
  if (n.t === 'num') return n.v;
  if (n.t === 'neg' && n.a.t === 'num') return Q(-n.a.v.n, n.a.v.d);
  return null;
}
const isQ = (n: Node, k: number) => { const q = numOf(n); return q !== null && q.d === 1n && q.n === BigInt(k); };

/** Light algebraic clean-up: constant folding, 0/1 identities, double negation. Bounded by tree size. */
export function tidy(n: Node, depth = 0): Node {
  if (depth > LIMITS.maxDepth * 2) return n;
  if (n.t === 'neg') {
    const a = tidy(n.a, depth + 1);
    if (a.t === 'neg') return a.a;
    const q = numOf(a); if (q !== null) return num(Q(-q.n, q.d));
    return { t: 'neg', a };
  }
  if (n.t === 'fn' || n.t === 'call' || n.t === 'pct' || n.t === 'deg') return { ...n, a: tidy(n.a, depth + 1) } as Node;
  if (n.t !== 'bin') return n;
  const a = tidy(n.a, depth + 1); const b = tidy(n.b, depth + 1);
  const qa = numOf(a); const qb = numOf(b);
  switch (n.op) {
    case '+':
      if (isQ(a, 0)) return b; if (isQ(b, 0)) return a;
      if (qa && qb) return num(Q(qa.n * qb.d + qb.n * qa.d, qa.d * qb.d));
      if (b.t === 'neg') return { t: 'bin', op: '-', a, b: b.a };
      return bin('+', a, b);
    case '-':
      if (isQ(b, 0)) return a; if (isQ(a, 0)) return tidy({ t: 'neg', a: b }, depth + 1);
      if (qa && qb) return num(Q(qa.n * qb.d - qb.n * qa.d, qa.d * qb.d));
      if (b.t === 'neg') return bin('+', a, b.a);
      return bin('-', a, b);
    case '*':
      if (isQ(a, 0) || isQ(b, 0)) return int(0);
      if (isQ(a, 1)) return b; if (isQ(b, 1)) return a;
      if (isQ(a, -1)) return tidy({ t: 'neg', a: b }, depth + 1);
      if (qa && qb) return num(Q(qa.n * qb.n, qa.d * qb.d));
      if (qb && !qa) return tidy(bin('*', b, a), depth + 1);
      if (a.t === 'neg') return tidy({ t: 'neg', a: bin('*', a.a, b) }, depth + 1);
      return bin('*', a, b);
    case '/':
      if (isQ(b, 1)) return a; if (isQ(a, 0) && !isQ(b, 0)) return int(0);
      if (qa && qb && qb.n !== 0n) return num(Q(qa.n * qb.d, qa.d * qb.n));
      return bin('/', a, b);
    case '^':
      if (isQ(b, 0)) return int(1); if (isQ(b, 1)) return a;
      return bin('^', a, b);
  }
}

/** The tidiest printable form: polynomial normal form when possible, otherwise the tidied tree. */
export function pretty(n: Node, budget: Budget, order?: readonly string[]): string {
  return polish(prettyRaw(tidy(n), budget, order));
}

function prettyRaw(t: Node, budget: Budget, order?: readonly string[]): string {
  try { return printPoly(polyFromNode(t, budget), order); } catch { /* not a polynomial */ }
  if (t.t === 'bin' && t.op === '/') {
    const a = prettyRaw(t.a, budget, order); const b = prettyRaw(t.b, budget, order);
    const wrapIf = (s: string) => (/^[-]?[\w.√π^()]+$/.test(s) && !/[+]|\s-\s/.test(s) ? s : `(${s})`);
    // S6-F17: a denominator must be a single atom to go unbracketed; "1/2√(x)" would read as (1/2)√x.
    return `${wrapIf(a)}/${singleAtom(b) ? b : `(${b})`}`;
  }
  return printNode(t);
}

/** A number, a single letter, or one function application such as √(x + 1) or sin(x). */
function singleAtom(s: string): boolean {
  if (/^(\d+(\.\d+)?|[a-zA-Zπ])$/.test(s)) return true;
  const m = /^(√|[a-z]+)\((.*)\)$/.exec(s);
  if (m === null) return false;
  let d = 0;
  for (const ch of m[2]!) { if (ch === '(') d++; else if (ch === ')') { d--; if (d < 0) return false; } }
  return d === 0;
}

/** Display clean-ups: fraction coefficients in brackets, integer coefficients juxtaposed. */
export function polish(s: string): string {
  return s
    .replace(/(^|[\s(+−-])(\d+\/\d+)(?=[a-zA-Z√(πe])/g, '$1($2)')
    .replace(/(^|[\s(+−-])(\d+\/\d+) × (?=[a-zA-Zπ√(])/g, '$1($2)')
    .replace(/(^|[\s(+−-])(\d+) × (?=[a-zA-Zπ√(])/g, '$1$2')
    .replace(/ln\(\|([^|()]+)\|\)/g, 'ln|$1|');
}

// ---------- text helpers ----------

/** Text after the last ':' or after a leading instruction phrase. */
export function afterInstruction(text: string, words: RegExp): string {
  let t = text.includes(':') ? text.slice(text.lastIndexOf(':') + 1) : text;
  t = t.replace(words, ' ');
  return t.replace(/[?]+\s*$/, '').replace(/\.\s*$/, '').trim();
}

export function parseExpr(s: string): Node { return parseExpression(normalizeMathText(s)); }
export function parseStmt(s: string): Statement { return parseStatement(normalizeMathText(s)); }

/** Parse a decimal or fraction literal exactly ("3", "-2.5", "3/4"). */
export function parseExactNumber(s: string): Rational {
  const t = s.trim();
  if (!/^-?\d+(\.\d+)?(\/\d+)?$/.test(t) || t.length > 30) throw new UnsupportedError('unsupported', `"${t.slice(0, 20)}" is not a number.`);
  if (t.includes('/')) { const [p, q] = t.split('/'); const n = fromNumberString(p!); const d = BigInt(q!); if (d === 0n) throw new ScienceDomainError('division-by-zero', 'Division by zero is undefined.'); return Q(n.n, n.d * d); }
  return fromNumberString(t);
}
function fromNumberString(t: string): Rational {
  const neg = t.startsWith('-'); const u = neg ? t.slice(1) : t;
  const [w, f = ''] = u.split('.');
  const r = Q(BigInt(w! + f) * (neg ? -1n : 1n), 10n ** BigInt(f.length));
  return r;
}

export const fmtQ = formatRational;
export const qInt = (q: Rational) => isInteger(q);
export const qFromNumber = fromNumber;

/** Round for display, marking the value as approximate. */
export function approx(x: number, sig = 6): string {
  if (!Number.isFinite(x)) return 'undefined';
  if (x === 0) return '0';
  const r = Number(x.toPrecision(sig));
  return Math.abs(r) >= 1e-4 && Math.abs(r) < 1e9 ? String(r) : r.toExponential(sig - 1);
}

export function concept(name: string, text: string): Concept { return { name, text }; }

/** The student's own claimed answer, if a line says "answer: …", "my answer …" or "= …" after the question. */
/** A line that gives the student's own answer: "answer: …", "my answer is …", "I got …". */
export const CLAIM_LINE = /^\s*(?:my answer(?: is)?|answer|i got|ans)\s*[:=]?\s*(.+)$/i;
export function studentClaim(lines: readonly QuestionLine[]): string | null {
  for (const l of lines.slice(1)) {
    const m = CLAIM_LINE.exec(l.text);
    if (m !== null) return m[1]!.trim();
  }
  return null;
}

/**
 * P2: the student's answer to an evaluation: an "answer: …" line, or, in check-my-work, a last line
 * that is only a value ("20", "-4", "1/2") or ends "= value" ("5! = 120", "(2 + 4 + 6)/3 = 4", "= 10").
 * A line of working that does not end in a value ("5!/(2!3!)") is never taken as the answer. Before,
 * only "answer: …" lines were read, so "Evaluate 5C2" then "20" was not marked wrong.
 */
const VALUE_ONLY = /^\s*(?:[^=]{0,60}=\s*){0,3}-?\s*\d+(?:\.\d+)?(?:\s*\/\s*\d+)?\s*\.?\s*$/; // P2: "P = 5/16 = 0.3125" too
export function answerClaim(input: { readonly lines: readonly QuestionLine[]; readonly mode: StudyMode }): string | null {
  const claim = studentClaim(input.lines);
  if (claim !== null || input.mode !== 'check-my-work' || input.lines.length < 2) return claim;
  const last = input.lines[input.lines.length - 1]!.text.trim();
  return VALUE_ONLY.test(last) ? last : null;
}

const VALUE = '-?\\s*\\d+(?:\\.\\d+)?(?:\\s*\\/\\s*\\d+)?';
/** A claim of "no solution". */
export const NO_SOLUTION = /^no (?:real )?solutions?\.?$/i;

/** A value read from the student's answer, and how far it may be from the exact value: a decimal is
 *  taken as rounded at its last written place ("2.56" ± 0.005); an integer or a fraction is exact. */
export interface ClaimValue { readonly x: number; readonly tol: number }
export const EXACT_TOLERANCE = 1e-6;
/** Half a unit in the last decimal place of a written number, or EXACT_TOLERANCE for an integer. */
export const writtenTolerance = (num: string): number => { const d = /\.(\d+)$/.exec(num.trim()); return d === null ? EXACT_TOLERANCE : 0.5 * 10 ** -d[1]!.length + 1e-9; };

/**
 * R3: the values in a claim written ONLY as values of v ("x = 2 or x = -1", "2, -1", "x = 1/2").
 * Every value is read. Anything else is null (unverifiable), never guessed: before, only numbers
 * written after "=" were read, so "x = 2 or -1" was read as {2} and marked correct.
 */
export function claimValues(claim: string, v: string): ClaimValue[] | null {
  const t = claim.trim().replace(/\.$/, '');
  const one = `(?:${v}\\s*[=≈]\\s*)?${VALUE}`;
  if (!new RegExp(`^${one}(?:\\s*(?:,|;|or|and)\\s*${one})*$`, 'i').test(t)) return exactClaimValues(t, v);
  return [...t.matchAll(new RegExp(VALUE, 'g'))].map((m) => { const [p, q] = m[0].replace(/\s+/g, '').split('/'); return { x: Number(p) / (q === undefined ? 1 : Number(q)), tol: q === undefined ? writtenTolerance(p!) : EXACT_TOLERANCE }; });
}

/**
 * P2: values written exactly with e, π, roots, logarithms or powers ("x = e^2", "x = ln(5)",
 * "x = ±√2"). Each must be a constant: a letter other than e or π, a "≈", or anything that does not
 * evaluate to a finite number makes the whole claim null (unverifiable), never a guess. Before, such
 * answers were not read, so "Solve ln(x) = 2" then "x = e^3" was not marked wrong.
 */
const MAX_EXACT_VALUES = 6;
const constantOnly = (n: Node): boolean => n.t === 'var' || n.t === 'call' ? false : n.t === 'bin' ? constantOnly(n.a) && constantOnly(n.b) : 'a' in n ? constantOnly(n.a) : true;
function exactClaimValues(t: string, v: string): ClaimValue[] | null {
  const parts = t.split(/\s*(?:,|;|\bor\b|\band\b)\s*/i).filter((p) => p.length > 0);
  if (parts.length === 0 || parts.length > MAX_EXACT_VALUES) return null;
  const out: ClaimValue[] = [];
  for (const raw of parts) {
    const p = raw.replace(new RegExp(`^${v}\\s*=\\s*`), '').trim();
    const pm = /^±\s*/.test(p);
    const body = p.replace(/^±\s*/, '');
    if (body.length === 0 || body.length > 60 || /[=≈<>]/.test(body)) return null;
    let node: Node;
    try { node = parseExpr(body); } catch { return null; }
    if (!constantOnly(node)) return null;
    const x = fnum(node, new Map());
    if (!Number.isFinite(x)) return null;
    const tol = 1e-9 * Math.max(1, Math.abs(x));
    out.push({ x, tol });
    if (pm && x !== 0) out.push({ x: -x, tol });
  }
  return out.length > MAX_EXACT_VALUES ? null : out;
}

/** R3: a last line written only as values of v (or "no solution") is the student's final answer. */
export function finalValuesLine(lines: readonly QuestionLine[], v: string): string | null {
  if (lines.length < 2) return null;
  const t = lines[lines.length - 1]!.text.trim();
  return NO_SOLUTION.test(t) || claimValues(t, v) !== null ? t : null;
}

/**
 * Batch 4: exact substitution check. Evaluates both sides with the variable set to an exact rational
 * value using the exact evaluator. Returns true/false when the comparison is exact, or null when it
 * cannot be decided exactly (approximate values, surd mixtures, undefined operations).
 */
export function exactlySatisfies(lhs: Node, rhs: Node, v: string, q: Rational | null, budget: Budget): boolean | null {
  if (q === null) return null;
  try {
    const ctx = { budget, vars: new Map([[v, { kind: 'exact', q } as Value]]) };
    const d = vsub(evaluate(lhs, ctx), evaluate(rhs, ctx));
    if (d.kind === 'exact') return isZeroQ(d.q);
    if (d.kind === 'surd') return isZeroQ(d.coef);
    return null;
  } catch { return false; }
}

/**
 * Batch 4: the verification of candidate roots by substitution. Each candidate is decided exactly
 * when possible; the method names floating point when any decision was not exact, so the evidence
 * label never claims an exact check that was not performed.
 */
export function substitutionCheck(lhs: Node, rhs: Node, v: string, cands: readonly { x: number; exact: Rational | null }[], accepted: (c: { x: number }) => boolean, budget: Budget): { method: string; passed: boolean } {
  let allExact = true; let agree = true;
  for (const c of cands) {
    const e = exactlySatisfies(lhs, rhs, v, c.exact, budget);
    if (e === null) { allExact = false; continue; }
    if (e !== accepted(c)) agree = false;
  }
  return { method: allExact ? 'Exact substitution of every candidate into the original equation' : 'Substitution into the original equation in floating point (relative tolerance 1e-9)', passed: agree };
}
