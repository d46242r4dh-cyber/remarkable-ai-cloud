// Agent 3 (Batch 3): bounded limits of one variable.
//
// Supported, in this order:
//   1. Rational functions P(x)/Q(x) (and polynomials) at a finite point, exactly:
//      direct substitution; factor-and-cancel of (x − a) for 0/0 (removable discontinuity);
//      one-sided infinite limits from the multiplicity of (x − a) in the denominator.
//   2. Rational functions as x → ±∞, by comparing degrees (leading coefficients).
//   3. A short table of standard limits at 0 (sin x / x, tan x / x, (1 − cos x)/x,
//      (1 − cos x)/x², (eˣ − 1)/x, ln(1 + x)/x), recognised only when the expression agrees
//      with the table entry at every sample point.
//   4. Any other expression at a finite point by direct substitution, only when the function
//      is defined at the point and on both sides near it (continuity evidence).
// Every result is then checked numerically by approaching the point from the side(s) asked.
// Anything else (oscillating limits, L'Hôpital beyond the table, |x|/x, sequences of limits)
// is refused rather than guessed. No value is ever given for a limit that does not exist.
import { LIMITS, LimitError, UnsupportedError } from '../shared/limits.ts';
import type { Budget } from '../shared/limits.ts';
import { baseResult } from '../shared/result.ts';
import type { ErrorFinding, ScientificResult, Step } from '../shared/result.ts';
import type { Node } from '../parser.ts';
import { Q, sub, div, isZero, toNumber, formatRational, eq, cmp, ZERO } from '../rational.ts';
import type { Rational } from '../rational.ts';
import { polyFromNode, polyFromUni, polyDivide, polyEval, uniCoefficients, printPoly, variablesOf, polyIsZero } from '../polynomial.ts';
import type { Poly } from '../polynomial.ts';
import type { AdvancedCapability, AdvancedInput } from './common.ts';
import { evaluate, exact, formatValue } from '../evaluate.ts';
import { fnum, agreeNumerically, parseExpr, parseExactNumber, approx, concept, answerClaim } from './common.ts';

type Mutable = ReturnType<typeof baseResult>;
type Side = 'both' | 'left' | 'right';
type Target = { kind: 'finite'; a: Rational } | { kind: 'inf'; sign: 1 | -1 };
/** A limit value: a finite exact number, ±∞, or does-not-exist (one-sided limits differ). */
type LimitValue = { kind: 'finite'; q: Rational } | { kind: 'inf'; sign: 1 | -1 } | { kind: 'dne'; left: LimitValue; right: LimitValue };

const fq = formatRational;
const MAGNITUDE = LIMITS.maxMagnitude.toExponential(0).replace('e+', ' × 10^');
const MAX_CANCEL = 8;
const H = [1e-2, 1e-3, 1e-4, 1e-5] as const;
const BIG = [1e2, 1e3, 1e4, 1e5] as const;

export interface LimitRequest { readonly expr: string; readonly v: string; readonly target: Target; readonly side: Side }

// S6-F16: scientific notation ("1e3", "2.5e3") is part of the number, never silently dropped.
const TARGET = String.raw`(-?\s*(?:\d+(?:\.\d+)?(?:[eE][+-]?\d+|\/\d+)?|∞|inf(?:inity)?)|[+-]\s*(?:∞|inf(?:inity)?))`;
// S6-F20: "-" is escaped (inside [+⁺-⁻] it was a range, so "x -> 0-" was read as two-sided). At the
// end of "limit of f as x -> a-", a sign followed by a number or bracket starts a new term
// ("x -> 3 - 1"), so it is not a side mark. In "lim x -> a- f", where the expression follows, only
// a sign written against the number and followed by a space or bracket is one ("lim x -> 0- 1/x").
const SIDE = String.raw`(\^?\s*[+⁺\-⁻](?!\s*[\d(.]))?`;
const SIDE_LEAD = String.raw`(\^?[+\-](?=\s|[)}])|\^?\s*[⁺⁻])?`;

/** Read the request. Exported for tests; throws UnsupportedError for anything else. */
export function parseLimitRequest(text: string): LimitRequest {
  const t = text.replace(/→|->|⟶/g, ' -> ').replace(/\s+/g, ' ').trim().replace(/[?.]\s*$/, '');
  let expr: string | null = null; let v: string | null = null; let tgt: string | null = null; let sideMark = '';
  // "limit of EXPR as x approaches A" / "as x -> A" / "as x tends to A"
  let m = new RegExp(String.raw`lim(?:it)?\s*(?:of)?\s+(.+?)\s*,?\s+as\s+([a-z])\s*(?:->|approaches|tends to|goes to)\s*${TARGET}\s*${SIDE}(.*)$`, 'i').exec(t);
  if (m !== null) { expr = m[1]!; v = m[2]!; tgt = m[3]!; sideMark = m[4] ?? ''; }
  else {
    // "lim_{x -> A} EXPR", "lim x -> A EXPR", "lim (x -> A) EXPR"
    m = new RegExp(String.raw`lim\s*_?\s*[({]?\s*([a-z])\s*->\s*${TARGET}${SIDE_LEAD}\s*[)}]?\s*(?:of\s+)?(.+)$`, 'i').exec(t);
    if (m !== null) { v = m[1]!; tgt = m[2]!; sideMark = m[3] ?? ''; expr = m[4]!; }
  }
  if (expr === null || v === null || tgt === null) throw new UnsupportedError('ambiguous', 'Write the limit as "limit of (expression) as x approaches a" or "lim x→a (expression)". The point a must be a number or ±infinity.');
  const rest = t.toLowerCase();
  let side: Side = 'both';
  if (/[+⁺]/.test(sideMark) || /from the right|from above|right-hand|right hand/.test(rest)) side = 'right';
  if (/[-⁻]/.test(sideMark) || /from the left|from below|left-hand|left hand/.test(rest)) side = side === 'right' ? 'both' : 'left';
  const tg = tgt.replace(/\s+/g, '').toLowerCase();
  let target: Target;
  if (/∞|inf/.test(tg)) target = { kind: 'inf', sign: tg.startsWith('-') ? -1 : 1 };
  else {
    const sci = /^(-?\d+(?:\.\d+)?)e([+-]?\d+)$/.exec(tg);
    if (sci !== null) {
      const k = Number(sci[2]);
      if (Math.abs(k) > 12) throw new UnsupportedError('unsupported', 'The point the variable approaches is outside the supported magnitude (10^±12).');
      const m = parseExactNumber(sci[1]!);
      target = { kind: 'finite', a: k >= 0 ? Q(m.n * 10n ** BigInt(k), m.d) : Q(m.n, m.d * 10n ** BigInt(-k)) };
    } else target = { kind: 'finite', a: parseExactNumber(tg) };
    // S6-F13 residual: the documented magnitude limit applies to the point as written in full.
    if (Math.abs(toNumber(target.a)) > LIMITS.maxMagnitude) throw new LimitError('maxMagnitude', `The point the variable approaches is beyond the supported magnitude (${MAGNITUDE}), so no value is given.`);
  }
  if (target.kind === 'inf' && side !== 'both') side = 'both';
  expr = expr.replace(/\s*,?\s*(?:from the (?:left|right)|from (?:above|below)|(?:left|right)[- ]hand).*$/i, '').trim();
  if (expr.length === 0 || expr.length > 200) throw new UnsupportedError('unsupported', 'The expression in the limit is missing or too long (at most 200 characters).');
  return { expr, v: v.toLowerCase(), target, side };
}

// ---------- rational functions ----------

function asRational(n: Node, v: string, budget: Budget): { p: Poly; q: Poly } | null {
  const only = (p: Poly) => variablesOf(p).every((x) => x === v);
  try {
    if (n.t === 'bin' && n.op === '/') {
      const p = polyFromNode(n.a, budget); const q = polyFromNode(n.b, budget);
      if (polyIsZero(q)) return null;
      return only(p) && only(q) ? { p, q } : null;
    }
    const p = polyFromNode(n, budget);
    return only(p) ? { p, q: polyFromUni([Q(1n)], v) } : null;
  } catch { return null; }
}

const at = (p: Poly, v: string, a: Rational) => polyEval(p, new Map([[v, a]]));
const sgn = (q: Rational): 1 | -1 | 0 => (isZero(q) ? 0 : cmp(q, ZERO) > 0 ? 1 : -1);
const degreeOf = (p: Poly, v: string) => { const c = uniCoefficients(p, v); let d = c.length - 1; while (d > 0 && isZero(c[d]!)) d--; return d; };
const leading = (p: Poly, v: string) => uniCoefficients(p, v)[degreeOf(p, v)] ?? ZERO;

function rationalAtPoint(p0: Poly, q0: Poly, v: string, a: Rational, side: Side, steps: Step[], budget: Budget): { value: LimitValue; method: string } {
  let p = p0; let q = q0;
  const lin = polyFromUni([sub(ZERO, a), Q(1n)], v);
  const pa = at(p, v, a); const qa = at(q, v, a);
  steps.push({ text: `Substitute ${v} = ${fq(a)} directly.`, math: `numerator → ${fq(pa)}, denominator → ${fq(qa)}` });
  if (!isZero(qa)) return { value: { kind: 'finite', q: div(pa, qa) }, method: 'direct substitution' };
  let method = 'direct substitution';
  if (isZero(pa)) {
    steps.push({ text: `This gives 0/0, an indeterminate form, so (${v} − ${fq(a)}) is a factor of both the numerator and the denominator.` });
    let k = 0;
    while (k < MAX_CANCEL && isZero(at(p, v, a)) && isZero(at(q, v, a))) {
      const dp = polyDivide(p, lin, v, budget); const dq = polyDivide(q, lin, v, budget);
      if (!polyIsZero(dp.remainder) || !polyIsZero(dq.remainder)) break;
      p = dp.quotient; q = dq.quotient; k++;
    }
    if (k === 0 || (isZero(at(p, v, a)) && isZero(at(q, v, a)))) throw new UnsupportedError('unsupported', 'This 0/0 limit could not be resolved by cancelling common factors.');
    steps.push({ text: `Cancel the common factor${k > 1 ? ` (${v} − ${fq(a)})^${k}` : ` (${v} − ${fq(a)})`} (allowed because ${v} ≠ ${fq(a)} while ${v} approaches ${fq(a)}).`, math: `(${printPoly(p)}) / (${printPoly(q)})` });
    method = 'factor and cancel';
    const pa2 = at(p, v, a); const qa2 = at(q, v, a);
    if (!isZero(qa2)) {
      steps.push({ text: `Now substitute ${v} = ${fq(a)}.`, math: `${fq(pa2)} / ${fq(qa2)} = ${fq(div(pa2, qa2))}` });
      return { value: { kind: 'finite', q: div(pa2, qa2) }, method };
    }
  }
  // Non-zero over zero: an infinite one-sided limit. Find the multiplicity of (x − a) in q.
  let m = 0; let r = q;
  while (m < MAX_CANCEL && isZero(at(r, v, a))) { const d = polyDivide(r, lin, v, budget); if (!polyIsZero(d.remainder)) break; r = d.quotient; m++; }
  const s = sgn(div(at(p, v, a), at(r, v, a)));
  if (s === 0 || m === 0) throw new UnsupportedError('unsupported', 'The behaviour near this point could not be determined exactly.');
  const right: LimitValue = { kind: 'inf', sign: s };
  const left: LimitValue = { kind: 'inf', sign: (m % 2 === 0 ? s : -s) as 1 | -1 };
  steps.push({ text: `The numerator approaches a non-zero number and the denominator approaches 0, so the function grows without bound (a vertical asymptote at ${v} = ${fq(a)}).` });
  steps.push({ text: `(${v} − ${fq(a)}) appears ${m === 1 ? 'once' : `${m} times`} in the denominator, so the sign ${m % 2 === 0 ? 'is the same on both sides' : 'changes across the point'}.`, math: `left: ${show(left)}, right: ${show(right)}` });
  method = 'sign analysis near a vertical asymptote';
  if (side === 'left') return { value: left, method };
  if (side === 'right') return { value: right, method };
  return { value: left.kind === 'inf' && right.kind === 'inf' && left.sign === right.sign ? right : { kind: 'dne', left, right }, method };
}

function rationalAtInfinity(p: Poly, q: Poly, v: string, sign: 1 | -1, steps: Step[]): LimitValue {
  const dp = degreeOf(p, v); const dq = degreeOf(q, v);
  const lp = leading(p, v); const lq = leading(q, v);
  steps.push({ text: 'Compare the degrees of the numerator and the denominator (only the highest powers matter for large |x|).', math: `degree ${dp} over degree ${dq}` });
  if (isZero(lp)) return { kind: 'finite', q: ZERO };
  if (dp < dq) { steps.push({ text: 'The denominator has the higher degree, so the fraction approaches 0 (horizontal asymptote y = 0).' }); return { kind: 'finite', q: ZERO }; }
  if (dp === dq) { const L = div(lp, lq); steps.push({ text: 'Equal degrees: the limit is the ratio of the leading coefficients (horizontal asymptote).', math: `${fq(lp)} / ${fq(lq)} = ${fq(L)}` }); return { kind: 'finite', q: L }; }
  const s = (sgn(div(lp, lq)) * ((dp - dq) % 2 === 0 ? 1 : sign)) as 1 | -1;
  steps.push({ text: 'The numerator has the higher degree, so the function grows without bound; its sign comes from the leading terms.' });
  return { kind: 'inf', sign: s };
}

// ---------- standard limits (at 0 only) ----------

const STANDARD: readonly { form: string; value: Rational; name: string }[] = [
  { form: 'sin(X)/X', value: Q(1n), name: 'sin x / x → 1' },
  { form: 'X/sin(X)', value: Q(1n), name: 'x / sin x → 1' },
  { form: 'tan(X)/X', value: Q(1n), name: 'tan x / x → 1' },
  { form: '(1-cos(X))/X', value: ZERO, name: '(1 − cos x)/x → 0' },
  { form: '(1-cos(X))/X^2', value: Q(1n, 2n), name: '(1 − cos x)/x² → 1/2' },
  { form: '(e^X-1)/X', value: Q(1n), name: '(eˣ − 1)/x → 1' },
  { form: 'ln(1+X)/X', value: Q(1n), name: 'ln(1 + x)/x → 1' },
];
const NEAR0 = [-0.9, -0.5, -0.3, -0.1, -0.03, 0.02, 0.07, 0.2, 0.4, 0.8] as const;

function standardLimit(n: Node, v: string): { value: Rational; name: string } | null {
  for (const s of STANDARD) {
    const tmpl = parseExpr(s.form.replace(/X/g, v));
    if (agreeNumerically(n, tmpl, v, NEAR0)) return s;
  }
  return null;
}

// ---------- numerical check ----------

function show(L: LimitValue): string {
  if (L.kind === 'finite') return fq(L.q);
  if (L.kind === 'inf') return L.sign > 0 ? '+∞' : '−∞';
  return 'does not exist';
}

function approachCheck(n: Node, v: string, target: Target, side: Side, L: LimitValue): { passed: boolean; detail: string } {
  const f = (x: number) => fnum(n, new Map([[v, x]]));
  const sides: ('left' | 'right')[] = target.kind === 'inf' ? ['right'] : side === 'both' ? ['left', 'right'] : [side];
  const parts: string[] = []; let passed = true;
  for (const sd of sides) {
    const want = L.kind === 'dne' ? (sd === 'left' ? L.left : L.right) : L;
    const xs = target.kind === 'inf' ? BIG.map((b) => target.sign * b) : H.map((h) => toNumber(target.a) + (sd === 'left' ? -h : h));
    const ys = xs.map(f);
    if (!ys.every(Number.isFinite)) { passed = false; parts.push(`${sd}: undefined near the point`); continue; }
    if (want.kind === 'finite') {
      const Lx = toNumber(want.q); const errs = ys.map((y) => Math.abs(y - Lx));
      const ok = errs[errs.length - 1]! <= 1e-3 * Math.max(1, Math.abs(Lx)) && errs[errs.length - 1]! <= errs[0]! + 1e-12;
      passed &&= ok;
    } else if (want.kind === 'inf') {
      const ok = ys.every((y) => Math.sign(y) === want.sign) && Math.abs(ys[ys.length - 1]!) > Math.abs(ys[0]!) * 10;
      passed &&= ok;
    }
    parts.push(`${target.kind === 'inf' ? `${v} = ${xs.map((x) => approx(x, 2)).join(', ')}` : `${sd}`}: ${ys.map((y) => approx(y, 6)).join(', ')}`);
  }
  return { passed, detail: parts.join('; ') };
}

// ---------- claims ----------

function readClaim(s: string): LimitValue | 'dne' | null {
  const t = s.replace(/^.*=\s*/, '').trim().toLowerCase();
  if (/does not exist|\bdne\b|no limit/.test(t)) return 'dne';
  if (/^[+]?\s*(∞|inf(inity)?)$/.test(t)) return { kind: 'inf', sign: 1 };
  if (/^[-−]\s*(∞|inf(inity)?)$/.test(t)) return { kind: 'inf', sign: -1 };
  try { return { kind: 'finite', q: parseExactNumber(t.replace(/−/g, '-')) }; } catch { return null; }
}
function sameValue(a: LimitValue | 'dne', b: LimitValue): boolean {
  if (a === 'dne') return b.kind === 'dne';
  if (a.kind === 'finite') return b.kind === 'finite' && eq(a.q, b.q);
  if (a.kind === 'inf') return b.kind === 'inf' && a.sign === b.sign;
  return false;
}

// ---------- task ----------

function limitTask(input: AdvancedInput, budget: Budget): ScientificResult {
  const req = parseLimitRequest(input.lines[0]?.text ?? input.text);
  let n: Node;
  try { n = parseExpr(req.expr); } catch { throw new UnsupportedError('ambiguous', `The expression "${req.expr.slice(0, 40)}" could not be read. Use explicit operators and brackets, e.g. (x^2 - 4)/(x - 2).`); }
  budget.spend(20);
  const r: Mutable = baseResult('mathematics', 'limit');
  const pointText = req.target.kind === 'inf' ? (req.target.sign > 0 ? '+∞' : '−∞') : `${fq(req.target.a)}${req.side === 'left' ? '⁻' : req.side === 'right' ? '⁺' : ''}`;
  r.interpretation = `lim ${req.v}→${pointText} of ${req.expr}${req.side === 'both' || req.target.kind === 'inf' ? '' : ` (${req.side}-hand limit)`}`;
  const steps: Step[] = [];
  let L: LimitValue; let method: string;
  const rat = asRational(n, req.v, budget);
  if (rat !== null && req.target.kind === 'finite') ({ value: L, method } = rationalAtPoint(rat.p, rat.q, req.v, req.target.a, req.side, steps, budget));
  else if (rat !== null && req.target.kind === 'inf') { L = rationalAtInfinity(rat.p, rat.q, req.v, req.target.sign, steps); method = 'comparison of degrees'; }
  else if (req.target.kind === 'inf') throw new UnsupportedError('unsupported', 'Limits at infinity are supported for polynomials and rational functions only.');
  else {
    const a = toNumber(req.target.a);
    const std = isZero(req.target.a) ? standardLimit(n, req.v) : null;
    if (std !== null) {
      L = { kind: 'finite', q: std.value }; method = 'standard limit';
      steps.push({ text: `Direct substitution gives 0/0, an indeterminate form.` }, { text: `This is a standard limit: ${std.name}.`, math: `= ${fq(std.value)}` });
    } else {
      const f = (x: number) => fnum(n, new Map([[req.v, x]]));
      const fa = f(a);
      const near = [-1e-6, 1e-6].map((h) => f(a + h));
      if (!Number.isFinite(fa) || !near.every((y) => Number.isFinite(y) && Math.abs(y - fa) <= 1e-4 * Math.max(1, Math.abs(fa)))) {
        throw new UnsupportedError('unsupported', 'This limit cannot be determined reliably by the supported methods (direct substitution, factor-and-cancel for rational functions, standard limits at 0, and degree comparison at infinity). No value is given.');
      }
      let ex: ReturnType<typeof evaluate> | null = null;
      try { ex = evaluate(n, { budget, vars: new Map([[req.v, exact(req.target.a)]]) }); } catch { ex = null; }
      const q = ex !== null && ex.kind === 'exact' ? ex.q : null;
      const surd = ex !== null && ex.kind === 'surd' ? formatValue(ex) : null;
      steps.push({ text: `The function is defined and continuous at ${req.v} = ${fq(req.target.a)}, so substitute directly.`, math: q === null ? `≈ ${approx(fa, 10)}` : `= ${fq(q)}` });
      method = 'direct substitution (continuity)';
      if (q === null && surd !== null) {
        L = { kind: 'finite', q: ZERO };
        r.answer = { text: `lim = ${surd}`, approximate: `${approx(fa, 10)} (decimal approximation)` };
        steps[steps.length - 1] = { ...steps[steps.length - 1]!, math: `= ${surd}` };
      } else if (q === null) {
        L = { kind: 'finite', q: ZERO };
        r.answer = { text: `lim ≈ ${approx(fa, 10)} (decimal approximation; the exact form was not computed)`, approximate: `${approx(fa, 10)} (decimal approximation)` };
      } else L = { kind: 'finite', q };
    }
  }
  r.steps = steps;
  // S6-F13 residual: a finite limit beyond the documented magnitude is refused, as for integrals.
  const finiteValue = L.kind === 'finite' && r.answer === undefined ? toNumber(L.q) : r.answer?.approximate !== undefined ? Number.parseFloat(r.answer.approximate) : 0;
  if (!(Math.abs(finiteValue) <= LIMITS.maxMagnitude)) throw new LimitError('maxMagnitude', `The value of the limit is too large: it is beyond the supported magnitude (${MAGNITUDE}), so no value is given.`);
  if (r.answer === undefined) {
    r.answer = L.kind === 'dne'
      ? { text: `The limit does not exist: the left-hand limit is ${show(L.left)} and the right-hand limit is ${show(L.right)}.` }
      : L.kind === 'inf' ? { text: `lim = ${show(L)} (the function grows without bound; the limit is not a finite number)` }
      : { text: `lim = ${fq(L.q)}` };
  }
  const check = r.answer.approximate !== undefined ? { passed: true, detail: 'f(a − 10⁻⁶), f(a) and f(a + 10⁻⁶) agree to 10⁻⁴ relative (continuity evidence)' } : approachCheck(n, req.v, req.target, req.side, L);
  r.verification = { method: `Numerical approach ${req.target.kind === 'inf' ? 'to infinity' : req.side === 'both' ? 'from both sides' : `from the ${req.side}`} (${req.target.kind === 'inf' ? '|x| = 10²…10⁵' : 'h = 10⁻²…10⁻⁵'}); found by ${method}`, passed: check.passed, detail: check.detail };
  r.concepts = [concept('Limit', `lim f(x) as x → a is the value f(x) gets close to as x gets close to a (x never equals a).`)];
  if (method === 'factor and cancel') r.concepts.push(concept('Removable discontinuity', 'When a common factor cancels, the graph has a hole at that point; the limit still exists.'));
  if (L.kind === 'inf' || L.kind === 'dne') r.concepts.push(concept('Vertical asymptote', 'Where the denominator is 0 and the numerator is not, the function grows without bound.'));
  r.hints = [
    `Try substituting ${req.v} = ${req.target.kind === 'inf' ? 'a very large number' : fq(req.target.a)} first. What do you get?`,
    rat !== null && req.target.kind === 'finite' ? 'If you get 0/0, factor the numerator and the denominator and cancel the common factor.' : rat !== null ? 'Divide every term by the highest power of x in the denominator.' : 'If you get 0/0, compare with a standard limit such as sin x / x.',
  ];
  if (req.side === 'both' && req.target.kind === 'finite') r.notices.push('This is a two-sided limit: it exists only if the left-hand and right-hand limits agree.');
  // P2: in check-my-work the last line is the student's limit when it is only a value, ±∞ or DNE.
  const last = input.lines.length >= 2 ? input.lines[input.lines.length - 1]!.text.trim() : '';
  const claim = answerClaim(input) ?? (input.mode === 'check-my-work' && /^(?:[^=]{0,60}=\s*)?(?:[-+−]?\s*(?:∞|infinity)|dne|does not exist)\s*\.?$/i.test(last) ? last : null);
  if (claim !== null) {
    const c = readClaim(claim);
    r.status = 'checked';
    if (c === null || r.answer.approximate !== undefined) r.work = { status: 'unverifiable', findings: [], checkedSteps: [{ line: claim, ok: null }] };
    else if (sameValue(c, L)) r.work = { status: 'correct', findings: [], checkedSteps: [{ line: claim, ok: true }] };
    else {
      const f: ErrorFinding = { kind: 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue: 'Your value of the limit is incorrect.', why: L.kind === 'dne' ? 'The left-hand and right-hand limits are different.' : `Using ${method} gives a different value.`, correction: r.answer.text, hint: r.hints[1]! };
      r.work = { status: 'incorrect', findings: [f], checkedSteps: [{ line: claim, ok: false }] };
    }
  }
  return Object.freeze(r);
}

export const LIMITS_CAPABILITY: AdvancedCapability = Object.freeze({
  id: 'limits', topic: 'calculus',
  matches: (l: string) => /\blim(it)?\b|\blim_/.test(l) && !/\b(sequence|series|speed limit|limiting factor|limiting reagent)\b/.test(l),
  analyze: (input: AdvancedInput, budget: Budget) => limitTask(input, budget),
});
