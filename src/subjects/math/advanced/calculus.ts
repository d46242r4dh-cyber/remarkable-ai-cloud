// Agent 3: introductory calculus. Differentiation by the standard rules (power, sum,
// product, quotient, chain; sin, cos, tan, ln, log, e^u, a^u, √, asin, atan), integration
// from a fixed table (polynomials, 1/x, sin/cos/e^ of a linear argument), exact definite
// integrals of polynomials, tangent lines and stationary points of polynomials, and (P2) second,
// third and fourth derivatives, each checked against the one before it.
// Every result is verified numerically (derivative by central differences, integral by
// differentiating the antiderivative). Anything outside the table is reported unsupported.
import { LIMITS, LimitError, ScienceDomainError, UnsupportedError } from '../shared/limits.ts';
import type { Budget } from '../shared/limits.ts';
import { baseResult } from '../shared/result.ts';
import type { ErrorFinding, ScientificResult, Step } from '../shared/result.ts';
import { validateGraph } from '../shared/graphs.ts';
import type { Node } from '../parser.ts';
import { printNode } from '../parser.ts';
import { Q, add, sub, mul, div as qdiv, formatRational, isZero, toNumber, cmp, ZERO, ONE, neg as negQ, absQ, sign as signQ, eq as eqQ, pow as powQ } from '../rational.ts';
import type { Rational } from '../rational.ts';
import { polyFromNode, uniCoefficients, polyFromUni, printPoly, variablesOf, isConstant, polyAdd, polySub, polyMul, polyScale, polyPow, polyNeg, polyDivide, polyIsZero, polyConst, polyVar, degreeIn } from '../polynomial.ts';
import type { Poly } from '../polynomial.ts';
import { factorPolynomial } from '../factor.ts';
import { solveEquation, formatRoots } from '../solve.ts';
import { graphExpression } from '../functions.ts';
import { evaluate, exact, toNum } from '../evaluate.ts';
import type { AdvancedCapability, AdvancedInput } from './common.ts';
import { fnum, agreeNumerically, agreeOnDomain, domainSamples, tidy, pretty, polish, bin, int, num, parseExpr, parseExactNumber, approx, concept, studentClaim, CLAIM_LINE, writtenTolerance, EXACT_TOLERANCE } from './common.ts';
import type { ClaimValue } from './common.ts';

type Mutable = ReturnType<typeof baseResult>;

const has = (n: Node, v: string): boolean => n.t === 'var' ? n.name === v : n.t === 'bin' ? has(n.a, v) || has(n.b, v) : 'a' in n ? has(n.a, v) : false;

interface DiffCtx { readonly v: string; readonly rules: Set<string>; readonly budget: Budget }

/** Symbolic derivative of n with respect to ctx.v. */
export function derivative(n: Node, ctx: DiffCtx): Node {
  ctx.budget.spend(1);
  const d = (x: Node) => derivative(x, ctx);
  if (!has(n, ctx.v)) { if (n.t !== 'num' && n.t !== 'const') ctx.rules.add('constant'); return int(0); }
  switch (n.t) {
    case 'var': ctx.rules.add('power'); return int(1);
    case 'neg': return { t: 'neg', a: d(n.a) };
    case 'pct': return bin('/', d(n.a), int(100));
    case 'deg': throw new UnsupportedError('unsupported', 'Derivatives of trigonometric functions need the angle in radians, not degrees.');
    case 'call': throw new UnsupportedError('unsupported', `Write the rule for ${n.name}(…) out in full to differentiate it.`);
    case 'bin': {
      const { a, b } = n;
      if (n.op === '+' || n.op === '-') { ctx.rules.add('sum'); return bin(n.op, d(a), d(b)); }
      if (n.op === '*') {
        if (!has(a, ctx.v)) { ctx.rules.add('constant-multiple'); return bin('*', a, d(b)); }
        if (!has(b, ctx.v)) { ctx.rules.add('constant-multiple'); return bin('*', b, d(a)); }
        ctx.rules.add('product'); return bin('+', bin('*', d(a), b), bin('*', a, d(b)));
      }
      if (n.op === '/') {
        if (!has(b, ctx.v)) { ctx.rules.add('constant-multiple'); return bin('/', d(a), b); }
        ctx.rules.add('quotient'); return bin('/', bin('-', bin('*', d(a), b), bin('*', a, d(b))), bin('^', b, int(2)));
      }
      // power
      if (!has(b, ctx.v)) {
        ctx.rules.add('power'); if (a.t !== 'var') ctx.rules.add('chain');
        return bin('*', bin('*', b, bin('^', a, tidy(bin('-', b, int(1))))), d(a));
      }
      if (!has(a, ctx.v)) {
        ctx.rules.add('exponential'); if (b.t !== 'var') ctx.rules.add('chain');
        const lnA: Node = a.t === 'const' && a.name === 'e' ? int(1) : { t: 'fn', name: 'ln', a };
        return bin('*', bin('*', n, lnA), d(b));
      }
      throw new UnsupportedError('unsupported', 'Variable bases with variable exponents (such as x^x) need logarithmic differentiation, which is not supported.');
    }
    case 'fn': {
      const u = n.a; const du = d(u);
      if (u.t !== 'var') ctx.rules.add('chain');
      const chain = (outer: Node) => bin('*', outer, du);
      switch (n.name) {
        case 'sin': ctx.rules.add('trig'); return chain({ t: 'fn', name: 'cos', a: u });
        case 'cos': ctx.rules.add('trig'); return chain({ t: 'neg', a: { t: 'fn', name: 'sin', a: u } });
        case 'tan': ctx.rules.add('trig'); return chain(bin('/', int(1), bin('^', { t: 'fn', name: 'cos', a: u }, int(2))));
        case 'ln': ctx.rules.add('log'); return bin('/', du, u);
        case 'log': ctx.rules.add('log'); return bin('/', du, bin('*', u, { t: 'fn', name: 'ln', a: int(10) }));
        case 'sqrt': ctx.rules.add('power'); return bin('/', du, bin('*', int(2), n));
        case 'asin': ctx.rules.add('inverse-trig'); return bin('/', du, { t: 'fn', name: 'sqrt', a: bin('-', int(1), bin('^', u, int(2))) });
        case 'atan': ctx.rules.add('inverse-trig'); return bin('/', du, bin('+', int(1), bin('^', u, int(2))));
        case 'abs': return bin('*', bin('/', u, n), du);
        default: throw new UnsupportedError('unsupported', `Differentiating ${n.name}(…) is not supported.`);
      }
    }
    default: return int(0);
  }
}

const RULE_TEXT: Readonly<Record<string, string>> = {
  power: 'Power rule: d/dx xⁿ = n·xⁿ⁻¹.', sum: 'Sum rule: differentiate term by term.', 'constant-multiple': 'Constant multiple rule: constants stay as factors.',
  constant: 'The derivative of a constant is 0.', product: 'Product rule: (uv)′ = u′v + uv′.', quotient: 'Quotient rule: (u/v)′ = (u′v − uv′)/v².',
  chain: 'Chain rule: differentiate the outer function, then multiply by the derivative of the inside.', trig: 'd/dx sin x = cos x, d/dx cos x = −sin x, d/dx tan x = 1/cos²x (x in radians).',
  log: 'd/dx ln x = 1/x (and log₁₀ x = ln x / ln 10).', exponential: 'd/dx eˣ = eˣ; d/dx aˣ = aˣ·ln a.', 'inverse-trig': 'd/dx asin x = 1/√(1 − x²); d/dx atan x = 1/(1 + x²).',
};

function centralCheck(f: Node, df: Node, v: string): boolean {
  let defined = 0;
  for (const x of domainSamples([f, df], v, [-1.7, -0.6, 0.35, 0.8, 1.45, 2.3, 3.1]).map((x) => x)) {
    const h = 1e-5;
    const m = (t: number) => new Map([[v, t]]);
    const y1 = fnum(f, m(x + h)); const y0 = fnum(f, m(x - h)); const dy = fnum(df, m(x));
    if (![y1, y0, dy].every(Number.isFinite)) continue;
    const est = (y1 - y0) / (2 * h);
    if (Math.abs(est - dy) > 1e-4 * Math.max(1, Math.abs(dy))) return false;
    defined++;
  }
  return defined >= 3;
}

// ---------- integration ----------

interface Integral { readonly F: Node; readonly steps: Step[]; readonly poly: boolean }

function terms(n: Node): { sign: 1 | -1; node: Node }[] {
  if (n.t === 'bin' && (n.op === '+' || n.op === '-')) {
    const right = terms(n.b).map((t) => ({ sign: (n.op === '-' ? -t.sign : t.sign) as 1 | -1, node: t.node }));
    return [...terms(n.a), ...right];
  }
  if (n.t === 'neg') return terms(n.a).map((t) => ({ sign: -t.sign as 1 | -1, node: t.node }));
  return [{ sign: 1, node: n }];
}

/** Linear coefficients (a, b) of a·v + b, or null. */
function linear(n: Node, v: string, budget: Budget): [Rational, Rational] | null {
  try {
    const p = polyFromNode(n, budget);
    if (variablesOf(p).some((x) => x !== v)) return null;
    const c = uniCoefficients(p, v);
    if (c.length > 2 || c.length < 2 || isZero(c[1]!)) return null;
    return [c[1]!, c[0]!];
  } catch { return null; }
}

/** Split k·g into a constant rational k and g. */
function constFactor(n: Node, v: string, budget: Budget): [Rational, Node] {
  if (n.t === 'bin' && n.op === '*') {
    if (!has(n.a, v)) { try { const p = polyFromNode(n.a, budget); if (isConstant(p)) return [p.get('')?.c ?? ZERO, n.b]; } catch { /* fallthrough */ } }
    if (!has(n.b, v)) { try { const p = polyFromNode(n.b, budget); if (isConstant(p)) return [p.get('')?.c ?? ZERO, n.a]; } catch { /* fallthrough */ } }
  }
  if (n.t === 'bin' && n.op === '/' && !has(n.b, v)) {
    try { const p = polyFromNode(n.b, budget); if (isConstant(p)) { const [k, g] = constFactor(n.a, v, budget); return [qdiv(k, p.get('')!.c), g]; } } catch { /* fallthrough */ }
  }
  return [Q(1n), n];
}

function integrateTerm(n: Node, v: string, budget: Budget, steps: Step[]): Node {
  budget.spend(4);
  // Polynomial term.
  try {
    const p = polyFromNode(n, budget);
    if (variablesOf(p).every((x) => x === v)) {
      const c = uniCoefficients(p, v);
      const out = c.map((ci, i) => qdiv(ci, Q(BigInt(i + 1))));
      steps.push({ text: `∫ ${printPoly(p)} d${v}: raise each power by 1 and divide by the new power.`, math: printPoly(polyFromUni([ZERO, ...out], v)) });
      return { t: 'bin', op: '*', a: int(1), b: polyNode(polyFromUni([ZERO, ...out], v), budget) };
    }
  } catch { /* not a polynomial term */ }
  const [k, g] = constFactor(n, v, budget);
  const kN = num(k);
  // k / (a v + b)
  if (g.t === 'bin' && g.op === '/' && !has(g.a, v)) {
    const top = polyFromNode(g.a, budget);
    const lin = linear(g.b, v, budget);
    if (isConstant(top) && lin !== null) {
      const coef = qdiv(mul(k, top.get('')?.c ?? ZERO), lin[0]);
      steps.push({ text: `∫ 1/(a${v} + b) d${v} = (1/a)·ln|a${v} + b|.` });
      return bin('*', num(coef), { t: 'fn', name: 'ln', a: { t: 'fn', name: 'abs', a: g.b } });
    }
  }
  if (g.t === 'fn' && (g.name === 'sin' || g.name === 'cos')) {
    const lin = linear(g.a, v, budget);
    if (lin !== null) {
      const coef = qdiv(k, lin[0]);
      steps.push({ text: g.name === 'sin' ? `∫ sin(a${v} + b) d${v} = −(1/a)·cos(a${v} + b).` : `∫ cos(a${v} + b) d${v} = (1/a)·sin(a${v} + b).` });
      return g.name === 'sin' ? bin('*', num(Q(-coef.n, coef.d)), { t: 'fn', name: 'cos', a: g.a }) : bin('*', num(coef), { t: 'fn', name: 'sin', a: g.a });
    }
  }
  if (g.t === 'bin' && g.op === '^' && g.a.t === 'const' && g.a.name === 'e') {
    const lin = linear(g.b, v, budget);
    if (lin !== null) { steps.push({ text: `∫ e^(a${v} + b) d${v} = (1/a)·e^(a${v} + b).` }); return bin('*', num(qdiv(k, lin[0])), g); }
  }
  void kN;
  throw new UnsupportedError('unsupported', `The integral of ${printNode(n)} is outside the supported table (polynomials, 1/(ax + b), sin, cos and e^ of a linear expression). No answer was invented.`);
}

function polyNode(p: ReturnType<typeof polyFromNode>, budget: Budget): Node {
  // Rebuild a tree from the printed polynomial so it can be evaluated and printed uniformly.
  return parseExpr(printPoly(p).replace(/\)([a-z])/g, ')*$1'));
}

export function integrate(n: Node, v: string, budget: Budget): Integral {
  const steps: Step[] = [];
  const ts = terms(n);
  if (ts.length > LIMITS.maxTerms) throw new UnsupportedError('unsupported', 'Too many terms to integrate.');
  if (ts.length > 1) steps.push({ text: 'Integrate term by term (sum rule).' });
  let F: Node | null = null;
  let poly = true;
  try { const p = polyFromNode(n, budget); poly = variablesOf(p).every((x) => x === v); } catch { poly = false; }
  if (poly) {
    F = integrateTerm(n, v, budget, steps);
  } else {
    for (const t of ts) {
      const it = integrateTerm(t.node, v, budget, steps);
      const signed = t.sign === 1 ? it : ({ t: 'neg', a: it } as Node);
      F = F === null ? signed : bin('+', F, signed);
    }
  }
  return { F: tidy(F!), steps, poly };
}

// ---------- derivative notation ----------

/** A stationary-point question uses the second derivative only to classify the points; P2: so does
 *  "the second derivative test". */
const CLASSIFY = /\b(?:stationary|turning|critical)\s+points?\b|\bclassify\b|\bnature\b|\bsecond[- ]derivative\s+test\b/i;
/** Prime or Leibniz notation for a derivative (routing only; see derivativeNotation and derivativeOrders). */
const NOTATION = /\\[dt]?frac\s*\{\s*d\s*[a-z^}]|(?<![a-z])[a-z]\s*(?:['′]+|″|‴|⁗|⁽[¹²³⁴⁵⁶⁷⁸⁹]⁾)\s*\(\s*(?:[a-z]|-?\d[\d./]*)\s*\)|(?<!['‘’"a-z])y\s*(?:['′]+|″|‴|⁗)|\bd\s*(?:\^?\s*[({]?\s*[2-9]\s*[)}]?|[²³⁴⁵⁶⁷⁸⁹])\s*[a-z]?\s*\/\s*d/;
/** A line that defines the function: f(x) = …, y = … */
const DEFINITION = /^\s*(?:[A-Za-z]\s*\(\s*[a-z]\s*\)|y)\s*=/;
/** A line that asks for something, as opposed to a line of the student's working. */
const REQUEST_VERB = /\b(?:find|evaluate|calculate|determine|work out|what is|state|give|differentiate|show|use|hence|write down)\b/i;

// P2: second, third and fourth derivatives. Before, every higher derivative was refused (and before
// that, "the second derivative of x^3" was answered with the FIRST derivative). Each differentiation
// is checked against the one before it, so the last is checked against the function itself.
const MAX_ORDER = 4;
const ORDINAL_NAME = ['', 'first', 'second', 'third', 'fourth'] as const;
const ORDER_SUPPORT = 'Only first, second, third and fourth derivatives are supported: an nth (general) derivative, or one of order five or more, is not answered.';
const ORDER_WORDS: Readonly<Record<string, number>> = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4 };
const SUPERSCRIPT_DIGIT: Readonly<Record<string, string>> = { '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
/** "the second derivative", "the first and second derivatives", "the 2nd-order derivative". */
const ORDINALS = /\b((?:(?:first|second|third|fourth|1st|2nd|3rd|4th)\s*(?:,\s*(?:and\s+)?|and\s+|&\s*))*(?:first|second|third|fourth|1st|2nd|3rd|4th))(?:[- ]order)?\s+derivatives?\b/gi;
/** "the derivative of the derivative of x^3" (before, read as "the derivative of x^3"). */
const NESTED = /\b(?:derivative\s+of\s+(?:the\s+)?){2,}/gi;
/** "Differentiate x^3 twice": the count after the expression, at the end of the sentence (in
 *  "differentiate three times x^2" the words are part of the expression, so it is not read as an order). */
const TIMES = /\bdifferentiat\w*\b[^\n]*?\S\s+(twice|thrice|two\s+times|three\s+times|four\s+times)(?=[ \t]*[.?!]?[ \t]*$)/gim;
const BEYOND = /\b(?:nth|n-th|higher|fifth|sixth|seventh|eighth|ninth|tenth|(?:[5-9]|\d{2,})(?:st|nd|rd|th))(?:[- ]order)?\s+derivatives?\b|\bdifferentiat\w*\b[^\n]*?\S\s+(?:five|six|seven|eight|nine|ten|n)\s+times(?=[ \t]*[.?!]?[ \t]*$)|[A-Za-z]\s*⁽\s*ⁿ\s*⁾/im;
const PRIMES = String.raw`(?:['′″‴⁗]\s*){1,8}`;
/** f″(x), f'''(2), f⁽⁴⁾(x): a function letter, primes (or a raised order) and the argument. */
const PRIMED_CALL = new RegExp(String.raw`(?<![A-Za-z])([A-Za-z])\s*(${PRIMES}|⁽\s*[¹²³⁴⁵⁶⁷⁸⁹]\s*⁾\s*)\(\s*([a-z]|-?\d+(?:\.\d+)?(?:\/\d+)?)\s*\)`, 'g');
/** y″ or y'' with no argument. */
const PRIMED_Y = new RegExp(String.raw`(?<!['‘’"A-Za-z])y\s*(${PRIMES})(?![\s'′″‴⁗]*\()`, 'g');
/** d²y/dx², d^2y/dx^2, d2y/dx2, d²/dx²: the order on top is required (dy/dx is a first derivative);
 *  a digit as an order touches its d or dx, so "dx 2x" is not read as dx². */
const LEIBNIZ = /(?<![A-Za-z])d\s*(\^\s*[({]?\s*[1-9]\s*[)}]?|[¹²³⁴⁵⁶⁷⁸⁹]|[1-9](?![\d.]))\s*([a-z])?\s*\/\s*(?:\(\s*d\s*([a-z])\s*\)|d\s*([a-z]))(\s*\^\s*[({]?\s*[1-9]\s*[)}]?|\s*[¹²³⁴⁵⁶⁷⁸⁹]|[1-9](?![\d.]))?/g;
/** \frac{d^{2}y}{dx^{2}} and the operator \frac{d^{2}}{dx^{2}}. */
const LATEX_LEIBNIZ = /\\[dt]?frac\s*\{\s*d\s*\^\s*\{?\s*([1-9])\s*\}?\s*([a-z])?\s*\}\s*\{\s*d\s*([a-z])\s*(?:\^\s*\{?\s*([1-9])\s*\}?)?\s*\}/g;
/** dy/dx, d/dx or \frac{dy}{dx} beside a higher derivative ("dy/dx and d²y/dx²"). */
const FIRST_LEIBNIZ = /(?<![A-Za-z])d\s*[a-z]?\s*\/\s*d\s*[a-z](?![a-z]|\s*\^|\s*[¹²³⁴⁵⁶⁷⁸⁹]|[1-9])|\\[dt]?frac\s*\{\s*d\s*[a-z]?\s*\}\s*\{\s*d\s*[a-z]\s*\}/;
/** Notation for a higher derivative that none of the forms above reads: refused, as before. */
const UNREAD_HIGHER = /[A-Za-z]\s*(?:['′]\s*){2,}|[A-Za-z]\s*[″‴⁗]|\\[dt]?frac\s*\{\s*d\s*\^/;

const markOrder = (m: string | undefined): number => { const d = m === undefined ? undefined : /[1-9¹²³⁴⁵⁶⁷⁸⁹]/.exec(m)?.[0]; return d === undefined ? 1 : Number(SUPERSCRIPT_DIGIT[d] ?? d); };
function primeOrder(run: string): number {
  const sup = /[¹²³⁴⁵⁶⁷⁸⁹]/.exec(run);
  if (sup !== null) return Number(SUPERSCRIPT_DIGIT[sup[0]]);
  let n = 0;
  for (const ch of run) n += ch === '″' ? 2 : ch === '‴' ? 3 : ch === '⁗' ? 4 : ch === "'" || ch === '′' ? 1 : 0;
  return n;
}
const plainLatexLeibniz = (t: string): string => t.replace(LATEX_LEIBNIZ, (_m, n: string, y: string | undefined, x: string, m: string | undefined) => ` d^${n}${y ?? ''}/d${x}^${m ?? '1'} `);

/**
 * The derivative orders a text names: in words ("the second derivative", "differentiate x^3 twice"),
 * primes (f″(x), y''), a raised order (f⁽⁴⁾(x)) or Leibniz notation (d²y/dx², \frac{d^{2}y}{dx^{2}}).
 * An nth derivative, an order above four, Leibniz notation whose two orders differ, and higher-derivative
 * notation that cannot be read are refused.
 */
function derivativeOrders(text: string): Set<number> {
  if (BEYOND.test(text)) throw new UnsupportedError('unsupported', ORDER_SUPPORT);
  const t = plainLatexLeibniz(text);
  const out = new Set<number>();
  for (const m of t.matchAll(LEIBNIZ)) {
    const top = markOrder(m[1]); const bottom = markOrder(m[5]);
    if (top !== bottom) throw new UnsupportedError('ambiguous', `In “${m[0].trim()}” the order on top (${top}) and the order underneath (${bottom}) differ, so the derivative meant is unclear. Write both the same, for example d²y/dx² for the second derivative.`);
    out.add(top);
  }
  for (const m of t.matchAll(PRIMED_CALL)) out.add(primeOrder(m[2]!));
  for (const m of t.matchAll(PRIMED_Y)) out.add(primeOrder(m[1]!));
  for (const m of t.matchAll(ORDINALS)) for (const w of m[1]!.toLowerCase().match(/first|second|third|fourth|1st|2nd|3rd|4th/g) ?? []) out.add(ORDER_WORDS[w]!);
  for (const m of t.matchAll(NESTED)) out.add((m[0].match(/derivative/gi) ?? []).length);
  for (const m of t.matchAll(TIMES)) out.add(/twice|two/i.test(m[1]!) ? 2 : /thrice|three/i.test(m[1]!) ? 3 : 4);
  if ([...out].some((n) => n > MAX_ORDER || n < 1)) throw new UnsupportedError('unsupported', ORDER_SUPPORT);
  if (out.size > 0 && Math.max(...out) >= 2 && FIRST_LEIBNIZ.test(t.replace(LEIBNIZ, ' '))) out.add(1);
  if ((out.size === 0 || Math.max(...out) < 2) && UNREAD_HIGHER.test(t.replace(PRIMED_CALL, ' ').replace(PRIMED_Y, ' '))) {
    throw new UnsupportedError('unsupported', 'This looks like a second or higher derivative, but the notation could not be read. Write it as f″(x), d²y/dx², or “the second derivative of …”.');
  }
  return out;
}

/** Higher-derivative notation in the words the request parser reads; the order is read by derivativeOrders. */
function higherNotation(text: string): string {
  return plainLatexLeibniz(text)
    .replace(LEIBNIZ, (_m, _top: string, y: string | undefined, x1: string | undefined, x2: string | undefined) => ` d${y ?? ''}/d${x1 ?? x2} `)
    .replace(PRIMED_CALL, (_m, _f: string, _run: string, arg: string) => /^[a-z]$/.test(arg) ? ` d/d${arg} ` : ` derivative at ${arg} `)
    .replace(PRIMED_Y, ' dy/dx ')
    .replace(NESTED, ' derivative of ')
    .replace(ORDINALS, ' derivative ')
    .replace(TIMES, (m: string, w: string) => m.slice(0, m.length - w.length));
}

/** "dy/dx and d²y/dx²", "f′(2) and f″(2)": one request, so the parser is not left with a stray "and". */
const LIST_JOIN = /(\bd[a-z]?\/d[a-z]|\bderivatives?(?:\s+at\s+-?\d+(?:\.\d+)?(?:\/\d+)?)?)\s*(?:,\s*(?:and\s+)?|\band\s+|&\s*)(?=d[a-z]?\/d[a-z]|derivatives?\b)/gi;
const POINT_NUMBER = String.raw`-?\d+(?:\.\d+)?(?:\/\d+)?(?![\w^(.])`;
/** "at x = 2", "at the points x = 1 and x = 2", "at x = 1, at x = 2". */
const AT_POINT = new RegExp(String.raw`\bat\s+(?:the points?\s+)?(?:x\s*=\s*)?(${POINT_NUMBER})((?:\s*(?:,\s*(?:and\s+)?|and\s+)(?:at\s+)?(?:x\s*=\s*)?${POINT_NUMBER})*)`, 'gi');
const MAX_POINTS = 4;
/** Every point named with "at": "f′(1) and f′(2)" asks for both (before, only the first was answered). */
function pointsIn(t: string): Rational[] {
  const out: Rational[] = [];
  for (const m of t.replace(LIST_JOIN, '$1 ').matchAll(AT_POINT)) {
    for (const x of [m[1]!, ...(m[2]!.match(new RegExp(POINT_NUMBER, 'g')) ?? [])]) { const q = parseExactNumber(x); if (!out.some((a) => cmp(a, q) === 0)) out.push(q); }
  }
  if (out.length > MAX_POINTS) throw new UnsupportedError('unsupported', `At most ${MAX_POINTS} points can be asked for in one question.`);
  return out;
}

/** The student's claimed answer line, chosen as finishWithClaim chooses it, or null. */
function claimText(input: AdvancedInput): string | null {
  const last = input.lines.length >= 2 ? input.lines[input.lines.length - 1]!.text.trim() : '';
  return studentClaim(input.lines) ?? (input.mode === 'check-my-work' && last.length > 0 && !/\b(differentiate|integrate|derivative|integral|find)\b/i.test(last) ? last : null);
}

/** The lines that state the question: in check-my-work, the first line and the request lines after it,
 *  up to the first line of working (an equation that asks nothing). An "answer: …" line is never the question. */
function questionText(input: AdvancedInput): string {
  const out = [input.lines[0]?.text ?? ''];
  for (const l of input.lines.slice(1)) {
    if (CLAIM_LINE.test(l.text)) continue;
    if (input.mode === 'check-my-work' && !REQUEST_VERB.test(l.text) && l.text.includes('=')) break;
    out.push(l.text);
  }
  return out.join('\n');
}

/** Prime and Leibniz notation for a FIRST derivative, rewritten in the words this module reads. */
function derivativeNotation(t: string): string {
  return t
    .replace(/\\[dt]?frac\s*\{\s*d\s*\}\s*\{\s*d\s*([a-z])\s*\}/g, ' d/d$1 ')
    .replace(/\\[dt]?frac\s*\{\s*d\s*([a-z])\s*\}\s*\{\s*d\s*([a-z])\s*\}/g, ' d$1/d$2 ')
    .replace(/(?<![A-Za-z])[A-Za-z]\s*['′]\s*\(\s*(-?\d+(?:\.\d+)?(?:\/\d+)?)\s*\)/g, ' derivative at $1 ')
    .replace(/(?<![A-Za-z])[A-Za-z]\s*['′]\s*\(\s*([a-z])\s*\)/g, ' d/d$1 ')
    .replace(/(?<!['‘’"A-Za-z])y\s*['′](?!['′])/g, ' dy/dx ');
}

/**
 * The request line: the first line, or, when it names no function ("Find f′(x)"), the first line
 * after it that defines one, placed before the request.
 */
function parseFirstLine(text: string, lower: string, kind: 'diff' | 'int'): Parsed {
  const lines = text.split('\n');
  let p: Parsed;
  try { p = parseRequest(lines[0]!, lower, kind); } catch (e) {
    const def = lines.slice(1).find((l) => DEFINITION.test(l));
    if (!(e instanceof UnsupportedError) || def === undefined || DEFINITION.test(lines[0]!)) throw e;
    return parseRequest(`${def} ${lines[0]!}`, lower, kind);
  }
  // P2: "f(x) = x^2" with "Find the tangent line at x = 1" below it: the point is on the request line.
  // Before, it was dropped, and only f′(x) was given, as if the tangent had not been asked for.
  if (DEFINITION.test(lines[0]!) && p.ats.length === 0) {
    const req = lines.slice(1).find((l) => REQUEST_VERB.test(l) && !DEFINITION.test(l));
    if (req !== undefined) { const ats = pointsIn(kind === 'diff' ? derivativeNotation(req) : req); if (ats.length > 0) return { ...p, ats }; }
  }
  return p;
}

// ---------- parsing the request ----------

const STRIP = /\b(find|the|first|second|derivative|derivatives|differentiate|integrate|integral|indefinite|definite|antiderivative|evaluate|calculate|of|with respect to [a-z]|w\.?r\.?t\.? [a-z]|please|work out|determine|compute|show|function|f'\(x\)|d[a-z]\/d[a-z]|d\/d[a-z])\b/gi;

function variableOf(expr: Node, lower: string): string {
  const wrt = /(?:with respect to|w\.?r\.?t\.?|d\/d)\s*([a-z])\b/.exec(lower)?.[1] ?? /\bd([a-z])\s*$/.exec(lower.trim())?.[1];
  const vars = new Set<string>();
  const walk = (n: Node) => { if (n.t === 'var') vars.add(n.name); else if (n.t === 'bin') { walk(n.a); walk(n.b); } else if ('a' in n) walk(n.a); };
  walk(expr);
  if (wrt !== undefined) return wrt;
  if (vars.size === 1) return [...vars][0]!;
  if (vars.has('x')) return 'x';
  if (vars.size === 0) return 'x';
  throw new UnsupportedError('ambiguous', `The expression has several variables (${[...vars].join(', ')}). Say which one to use, for example “with respect to x”.`);
}

interface Parsed { expr: Node; v: string; lo?: Rational; hi?: Rational; ats: readonly Rational[]; name: string }

function parseRequest(text: string, lower: string, kind: 'diff' | 'int'): Parsed {
  let t = (kind === 'diff' ? derivativeNotation(text).replace(LIST_JOIN, '$1 ') : text).replace(/\n/g, ' ');
  let lo: Rational | undefined; let hi: Rational | undefined;
  const range = /\b(?:from|between)\s+(?:x\s*=\s*)?(-?\d+(?:\.\d+)?(?:\/\d+)?)\s+(?:to|and)\s+(?:x\s*=\s*)?(-?\d+(?:\.\d+)?(?:\/\d+)?)/i.exec(t);
  if (range !== null) { lo = parseExactNumber(range[1]!); hi = parseExactNumber(range[2]!); t = t.replace(range[0], ' '); }
  const ats = pointsIn(t);
  t = t.replace(AT_POINT, ' ');
  t = t.replace(/\b(tangent( line)?|stationary points?|turning points?|critical points?|maximum|minimum|maxima|minima|and classify( them)?|classify|equation|line|points?)\b/gi, ' ');
  t = t.replace(/∫/g, ' ').replace(/\s+d([a-z])\s*[.?]?\s*$/, ' ');
  // P2: "f′(x) = 3x^2" or "dy/dx = 3x^2" states a derivative; it does not ask for one. Before, the
  // right side was differentiated and answered as x′(x) = 6x ("x" taken from "d/dx").
  if (kind === 'diff' && /(?:\bd[a-z]?\/d[a-z]|\bderivatives?)\s*=/i.test(t)) throw new UnsupportedError('ambiguous', 'This line states a derivative (such as f′(x) = …) but not the function it comes from. Write the function on its own line, for example f(x) = x^3, and ask for its derivative.');
  let name = 'f';
  const eqm = /(?<![A-Za-z/])([A-Za-z])(?:\(([a-z])\))?\s*=\s*(.+)$/.exec(t);
  let body: string;
  if (eqm !== null) { name = eqm[1]!; body = eqm[3]!; } else body = t;
  body = body.includes(':') ? body.slice(body.lastIndexOf(':') + 1) : body;
  // P2: "f(x) = x^4 + x. Find the derivative." leaves "x^4 + x.  ." once the request words are
  // stripped: every trailing full stop goes (before, only the last did, and the question was refused).
  body = body.replace(STRIP, ' ').replace(/[?]/g, ' ').replace(/(?:\s*\.)+\s*$/, '').replace(/\s+d([a-z])\s*$/, ' ').trim();
  if (body.length === 0) throw new UnsupportedError('ambiguous', `Write the function to ${kind === 'diff' ? 'differentiate' : 'integrate'}, for example “differentiate x^3 + 2x”.`);
  const expr = parseExpr(body);
  return { expr, v: variableOf(expr, lower), name, ats, ...(lo === undefined ? {} : { lo }), ...(hi === undefined ? {} : { hi }) };
}

// ---------- tasks ----------

function differentiateTask(input: AdvancedInput, budget: Budget): ScientificResult {
  const p = parseFirstLine(input.text, derivativeNotation(input.lower), 'diff');
  const rules = new Set<string>();
  const raw = derivative(p.expr, { v: p.v, rules, budget });
  const df = tidy(raw);
  const shown = pretty(df, budget, [p.v]);
  const r: Mutable = baseResult('mathematics', 'derivative');
  r.interpretation = `Differentiate ${p.name === 'y' ? 'y' : `${p.name}(${p.v})`} = ${printNode(p.expr)} with respect to ${p.v}`;
  const lhs = p.name === 'y' ? `dy/d${p.v}` : `${p.name}′(${p.v})`;
  // S6-F17: check the formula as printed, not only the internal tree, so a display error
  // cannot pass behind a correct internal derivative.
  let printedNode: Node | null = null;
  try { printedNode = parseExpr(shown.replace(/√/g, 'sqrt')); } catch { printedNode = null; }
  const printedOk = printedNode === null ? null : agreeOnDomain(printedNode, df, p.v);
  const ok = centralCheck(p.expr, df, p.v) && printedOk !== false;
  const steps: Step[] = [...rules].map((k) => ({ text: RULE_TEXT[k]! }));
  steps.push({ text: 'Apply the rules and simplify.', math: `${lhs} = ${shown}`, checked: ok });
  r.steps = steps;
  r.answer = { text: `${lhs} = ${shown}` };
  r.verification = { method: 'Numerical check by central differences', passed: ok, detail: (ok ? 'the derivative matches (f(x + h) − f(x − h))/2h at several sample points' : printedOk === false ? 'the printed formula does not match the computed derivative' : 'the numerical check could not confirm the result') + (printedOk === null ? '; the printed form could not be re-read for a second check' : '; the printed formula was re-read and agrees') };
  r.concepts = [concept('Derivative', 'The derivative gives the instantaneous rate of change: the slope of the tangent to the graph at each point.'), ...[...rules].slice(0, 3).map((k) => concept(k.replace('-', ' '), RULE_TEXT[k]!))];
  r.hints = ['Split the function into terms and identify the rule each term needs.', rules.has('chain') ? 'There is a function inside another function: use the chain rule.' : rules.has('product') ? 'Two factors that both contain the variable are multiplied: use the product rule.' : 'Use the power rule on each power of the variable.', 'Simplify, then check the sign of every term.'];
  r.examTips = ['Write the rule you use before applying it.', 'Simplify the final derivative and keep exact values.'];
  if (p.ats.length > 1 && /tangent/.test(input.lower)) throw new UnsupportedError('unsupported', 'A tangent line is found at one point at a time: ask for the tangent at each point separately.');
  for (const at of p.ats) {
    const x0 = toNumber(at);
    // S6-F18, S6-F09 and S6-F13 residuals: "undefined" only for a real domain failure found by exact
    // evaluation (a pole such as x^(-1) at 0), never for a floating-point overflow or ∞ − ∞; a
    // value beyond the documented magnitude limit is refused, as for definite integrals.
    if (Math.abs(x0) > LIMITS.maxMagnitude) throw new LimitError('maxMagnitude', `The point ${p.v} = ${formatRational(at)} is too large: it is beyond the supported magnitude (${MAGNITUDE}), so no value is given.`);
    const Y = valueAt(p.expr, p.v, at, budget); const S = valueAt(df, p.v, at, budget);
    if (Y.kind === 'undefined' || S.kind === 'undefined') {
      r.notices = [...r.notices, `The function or its derivative is undefined at ${p.v} = ${formatRational(at)}.`];
    } else if (Y.kind === 'too-large' || S.kind === 'too-large') {
      throw new LimitError('maxMagnitude', `The value of the function or its derivative at ${p.v} = ${formatRational(at)} is too large: it is beyond the supported magnitude (${MAGNITUDE}), so no value is given.`);
    } else if (Y.kind === 'not-computable' || S.kind === 'not-computable') {
      r.notices = [...r.notices, `The value at ${p.v} = ${formatRational(at)} could not be computed within the supported limits (an intermediate power or value is too large), so it is not given.`];
    } else {
      const y0 = Y.x; const slope = S.x;
      const exactSlope = S.q; const exactY = Y.q;
      const sTxt = exactSlope === null ? `≈ ${approx(slope)}` : formatRational(exactSlope);
      const yTxt = exactY === null ? `≈ ${approx(y0)}` : formatRational(exactY);
      let line = '';
      if (exactSlope !== null && exactY !== null) {
        const b = sub(exactY, mul(exactSlope, at));
        line = `y = ${printPoly(polyFromUni([b, exactSlope], 'x'))}`;
      } else line = `y ≈ ${approx(slope)}x + ${approx(y0 - slope * x0)}`;
      steps.push({ text: `Substitute ${p.v} = ${formatRational(at)} into the derivative to get the slope of the tangent.`, math: `${lhs.replace(`(${p.v})`, `(${formatRational(at)})`)} = ${sTxt}` });
      if (/tangent/.test(input.lower)) {
        steps.push({ text: `The point of contact is (${formatRational(at)}, ${yTxt}). Use y − y₁ = m(x − x₁).`, math: line });
        r.answer = { text: `${r.answer.text}; tangent at ${p.v} = ${formatRational(at)}: ${line}` };
        r.task = 'tangent-line';
      } else r.answer = { text: `${r.answer.text}; at ${p.v} = ${formatRational(at)} the slope is ${sTxt}` };
    }
  }
  if (/stationary|turning|critical|maxim|minim|second[- ]derivative test/.test(input.lower)) stationary(r, p, df, budget);
  r.graphs = safeGraphs(p.expr, df, p.v, budget);
  return finishWithClaim(r, input, (claim) => derivativeClaim(claim, [p.expr, df], 1, p, budget));
}

const MAGNITUDE = LIMITS.maxMagnitude.toExponential(0).replace('e+', ' × 10^');
/** A value at a point: exact where possible; "undefined" only for a real domain failure. */
type AtPoint = { kind: 'value'; q: Rational | null; x: number } | { kind: 'undefined' } | { kind: 'too-large' } | { kind: 'not-computable' };
const DOMAIN_FAILURES = new Set(['division-by-zero', 'not-real', 'log-domain', 'indeterminate', 'undefined-tangent', 'inverse-trig-domain']);
function valueAt(n: Node, v: string, at: Rational, budget: Budget): AtPoint {
  const big = (x: number) => !(Math.abs(x) <= LIMITS.maxMagnitude);
  const q = tryExactAt(n, v, at, budget);
  if (q !== null) return big(toNumber(q)) ? { kind: 'too-large' } : { kind: 'value', q, x: toNumber(q) };
  try {
    // The exact evaluator decides whether the point is in the domain; the value is shown as before
    // (exact for polynomials, otherwise a decimal), so printed results do not change form.
    const x = toNum(evaluate(n, { budget, vars: new Map([[v, exact(at)]]) }));
    return big(x) ? { kind: 'too-large' } : { kind: 'value', q: null, x };
  } catch (e) {
    if (e instanceof ScienceDomainError && DOMAIN_FAILURES.has(e.reason)) return { kind: 'undefined' };
    if (e instanceof LimitError && e.limit === 'maxMagnitude') return { kind: 'too-large' };
    const beyondExact = (e instanceof LimitError && (e.limit === 'maxExponent' || e.limit === 'maxDigits')) || e instanceof ScienceDomainError;
    if (!beyondExact && !(e instanceof UnsupportedError)) throw e;
  }
  // Beyond the exact evaluator (a large power, or a function it does not support): floating point.
  // An overflow to ±∞ is "too large"; NaN (∞ − ∞, ∞ ÷ ∞) is never taken as proof that the function
  // is undefined: the value is only "not computable" here.
  const x = fnum(n, new Map([[v, toNumber(at)]]));
  return Number.isNaN(x) ? { kind: 'not-computable' } : big(x) ? { kind: 'too-large' } : { kind: 'value', q: null, x };
}

function tryExactAt(n: Node, v: string, at: Rational, budget: Budget): Rational | null {
  try {
    const p = polyFromNode(n, budget);
    if (variablesOf(p).some((x) => x !== v)) return null;
    return uniCoefficients(p, v).reduceRight((acc, c) => add(mul(acc, at), c), ZERO);
  } catch { return null; }
}

function stationary(r: Mutable, p: Parsed, df: Node, budget: Budget): void {
  let poly;
  try { poly = polyFromNode(df, budget); } catch { r.notices = [...r.notices, 'Stationary points are found only for polynomial functions.']; return; }
  const s = solveEquation(df, int(0), budget, p.v);
  const roots: Rational[] = [];
  for (const g of s.roots) if (g.kind === 'rational') roots.push(g.q);
  const d2 = tidy(derivative(df, { v: p.v, rules: new Set(), budget }));
  const lines: string[] = [];
  for (const x0 of roots.slice(0, 8)) {
    const y = tryExactAt(p.expr, p.v, x0, budget); const c = tryExactAt(d2, p.v, x0, budget);
    const kind = c === null ? 'unknown' : cmp(c, ZERO) > 0 ? 'local minimum' : cmp(c, ZERO) < 0 ? 'local maximum' : 'second-derivative test inconclusive';
    lines.push(`(${formatRational(x0)}, ${y === null ? '?' : formatRational(y)}) — ${kind}`);
  }
  const irrational = s.roots.some((g) => g.kind !== 'rational');
  r.steps = [...r.steps, { text: `Stationary points: solve ${printPoly(poly, [p.v])} = 0.`, math: formatRoots(s) }, { text: 'Classify with the second derivative: f″ > 0 minimum, f″ < 0 maximum.', math: `f″(${p.v}) = ${pretty(d2, budget, [p.v])}` }];
  if (lines.length > 0) r.answer = { text: `${r.answer!.text}; stationary points: ${lines.join('; ')}` };
  else r.answer = { text: `${r.answer!.text}; stationary points: ${formatRoots(s)}` };
  if (irrational) r.notices = [...r.notices, 'Some stationary points are irrational; they are given exactly above and were not classified.'];
  r.task = 'stationary-points';
}

function substVar(n: Node, name: string, by: Node): Node {
  if (n.t === 'var') return n.name === name ? by : n;
  if (n.t === 'bin') return { ...n, a: substVar(n.a, name, by), b: substVar(n.b, name, by) };
  if ('a' in n) return { ...(n as object), a: substVar((n as { a: Node }).a, name, by) } as Node;
  return n;
}

/** Batch 4 (D): common differentiation mistakes applied to f, each with its explanation. */
function derivativeMistakes(f: Node, v: string, budget: Budget): { node: Node; issue: string; why: string; hint: string }[] {
  const d = (x: Node) => tidy(derivative(x, { v, rules: new Set(), budget }));
  const out: { node: Node; issue: string; why: string; hint: string }[] = [];
  out.push({ node: f, issue: 'This is the original function, not its derivative.', why: 'The derivative is a new function giving the gradient.', hint: 'Apply a differentiation rule to each term.' });
  try { polyFromNode(f, budget); out.push({ node: bin('*', { t: 'var', name: v }, d(f)), issue: 'The power was brought down, but the exponent was not reduced by 1.', why: 'Power rule: d/dx xⁿ = n·xⁿ⁻¹ — multiply by n AND lower the power by one.', hint: 'After bringing the power down, what should the new exponent be?' }); } catch { /* not a polynomial */ }
  if (f.t === 'bin' && (f.op === '*' || f.op === '/') && has(f.a, v) && has(f.b, v)) {
    out.push({ node: bin(f.op, d(f.a), d(f.b)), issue: f.op === '*' ? 'The derivatives of the two factors were multiplied.' : 'The derivative of the numerator was divided by the derivative of the denominator.', why: f.op === '*' ? 'Product rule: (uv)′ = u′v + uv′, not u′v′.' : 'Quotient rule: (u/v)′ = (u′v − uv′)/v², not u′/v′.', hint: f.op === '*' ? 'Which rule applies to a product of two functions of x?' : 'Which rule applies to a quotient of two functions of x?' });
  }
  const U = '__u';
  if (f.t === 'bin' && f.op === '^' && f.a.t !== 'var' && has(f.a, v) && !has(f.b, v)) {
    out.push({ node: substVar(tidy(derivative(bin('^', { t: 'var', name: U }, f.b), { v: U, rules: new Set(), budget })), U, f.a), issue: 'The chain rule was not applied: the derivative of the inside was not multiplied in.', why: 'Chain rule: d/dx g(h(x)) = g′(h(x))·h′(x).', hint: 'What is the derivative of the expression inside the brackets?' });
  }
  if (f.t === 'fn' && f.a.t !== 'var' && has(f.a, v)) {
    out.push({ node: substVar(tidy(derivative({ ...f, a: { t: 'var', name: U } } as Node, { v: U, rules: new Set(), budget })), U, f.a), issue: 'The chain rule was not applied: the derivative of the inside was not multiplied in.', why: 'Chain rule: d/dx g(h(x)) = g′(h(x))·h′(x).', hint: 'What is the derivative of the expression inside the function?' });
  }
  return out;
}

function compareDerivative(claim: string, df: Node, v: string, budget: Budget, f?: Node): ErrorFinding | null | 'ok' {
  const rhs = claim.includes('=') ? claim.slice(claim.lastIndexOf('=') + 1) : claim;
  let c: Node; try { c = parseExpr(rhs); } catch { return null; }
  const agree = agreeOnDomain(c, df, v);
  if (agree === null) return null; // too few points where both are defined: not checkable, never "wrong"
  if (agree) return 'ok';
  if (f !== undefined) {
    let ms: ReturnType<typeof derivativeMistakes> = [];
    try { ms = derivativeMistakes(f, v, budget); } catch { ms = []; }
    for (const m of ms) if (agreeOnDomain(c, m.node, v) === true) return { kind: 'formula', pattern: 'incorrect-differentiation', step: 0, stepText: claim, confidence: 'likely', issue: m.issue, why: `${m.why} At sample values of ${v} your expression and the derivative differ.`, correction: pretty(df, budget, [v]), hint: m.hint };
  }
  const signFlip = agreeOnDomain(c, { t: 'neg', a: df }, v) === true;
  return { kind: signFlip ? 'sign' : 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue: signFlip ? 'Your derivative has the opposite sign.' : 'Your derivative does not match the correct derivative.', why: `At sample values of ${v} your expression and the derivative differ.`, correction: pretty(df, budget, [v]), hint: signFlip ? 'Check the sign when differentiating cos or a subtracted term.' : 'Differentiate one term at a time and check which rule each term needs.' };
}

const PRIME_MARK = ['', '′', '″', '‴', '⁽⁴⁾'] as const;
const LEIBNIZ_MARK = ['', '', '²', '³', '⁴'] as const;
/** f″(x), d²y/dx²; at a point, f″(2) (for y the point is written after the value, see valueText). */
function derivName(name: string, v: string, k: number, at?: Rational): string {
  if (name === 'y') return k === 1 ? `dy/d${v}` : `d${LEIBNIZ_MARK[k]}y/d${v}${LEIBNIZ_MARK[k]}`;
  return `${name}${PRIME_MARK[k]}(${at === undefined ? v : formatRational(at)})`;
}
/** "f″(2) = 48", "d²y/dx² = 48 at x = 2"; an inexact value is written with ≈. */
function valueText(name: string, v: string, k: number, at: Rational, value: { q: Rational | null; x: number }): string {
  const val = value.q === null ? `≈ ${approx(value.x)}` : `= ${formatRational(value.q)}`;
  return name === 'y' ? `${derivName(name, v, k)} ${val} at ${v} = ${formatRational(at)}` : `${derivName(name, v, k, at)} ${val}`;
}
/** "derivative" for a first derivative on its own, "second derivative" and so on. */
const derivWord = (k: number, n: number): string => k === 0 ? 'function' : k === 1 && n <= 1 ? 'derivative' : `${ORDINAL_NAME[k]} derivative`;

/** P2: the point the left side of a claim names: f′(2) = …, f″(2) = …, "dy/dx at x = 2 = …". */
function claimPoint(lhs: string): Rational | null {
  const m = new RegExp(String.raw`(?<![A-Za-z])[A-Za-z]\s*(?:${PRIMES}|⁽\s*[¹²³⁴⁵⁶⁷⁸⁹]\s*⁾\s*)\(\s*(-?\d+(?:\.\d+)?(?:\/\d+)?)\s*\)`).exec(lhs) ?? /\bat\s+(?:[a-z]\s*=\s*)?(-?\d+(?:\.\d+)?(?:\/\d+)?)/i.exec(lhs);
  if (m === null) return null;
  try { return parseExactNumber(m[1]!); } catch { return null; }
}
/** A claimed value written as one number; a decimal is taken as rounded at its last written place. */
function claimNumber(rhs: string): ClaimValue | null {
  const m = /^\s*[≈~]?\s*(-?\s*\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?\s*\.?\s*$/.exec(rhs);
  if (m === null) return null;
  const top = m[1]!.replace(/\s+/g, '');
  return m[2] === undefined ? { x: Number(top), tol: writtenTolerance(top) } : { x: Number(top) / Number(m[2]), tol: EXACT_TOLERANCE };
}

/**
 * Batch 4 (D) and P2: a student's derivative, or the value of a derivative at a point, checked against
 * chain[n] (chain[0] is the function, chain[k] its kth derivative). P2: a value is compared with the
 * derivative's value at the point (before, "f′(2) = 32" for f(x) = x^4 was compared with the function
 * 4x^3 and marked wrong although it is right).
 */
function derivativeClaim(claim: string, chain: readonly Node[], n: number, p: Parsed, budget: Budget): ErrorFinding | null | 'ok' {
  const eq = claim.lastIndexOf('=');
  const lhs = eq < 0 ? '' : claim.slice(0, eq); const rhs = eq < 0 ? claim : claim.slice(eq + 1);
  const value = claimNumber(rhs);
  const point = claimPoint(lhs) ?? (value !== null && p.ats.length === 1 ? p.ats[0]! : null);
  if (point !== null) return valueClaim(claim, rhs, value, chain, n, p, point, budget);
  if (value !== null && p.ats.length > 1) return null; // a value, but for which of the points asked for: not checkable
  if (n === 1 && chain.length === 2) return compareDerivative(claim, chain[1]!, p.v, budget, chain[0]);
  return compareHigher(claim, rhs, chain, n, p, budget);
}

function valueClaim(claim: string, rhs: string, value: ClaimValue | null, chain: readonly Node[], n: number, p: Parsed, at: Rational, budget: Budget): ErrorFinding | null | 'ok' {
  let c = value;
  if (c === null) {
    try { const e = parseExpr(rhs); const x = has(e, p.v) ? NaN : fnum(e, new Map()); if (Number.isFinite(x)) c = { x, tol: 1e-9 * Math.max(1, Math.abs(x)) }; } catch { c = null; }
  }
  if (c === null) return null;
  const vals = chain.map((g) => valueAt(g, p.v, at, budget));
  const target = vals[n]!;
  if (target.kind !== 'value') return null;
  const near = (x: number) => Math.abs(c.x - x) <= c.tol;
  if (near(target.x)) return 'ok';
  const where = `${p.v} = ${formatRational(at)}`;
  const correction = valueText(p.name, p.v, n, at, target);
  for (let k = 0; k < chain.length; k++) {
    const w = vals[k]!;
    if (k === n || w.kind !== 'value' || !near(w.x)) continue;
    return { kind: 'formula', pattern: 'incorrect-differentiation', step: 0, stepText: claim, confidence: 'likely', issue: k === 0 ? `This is the value of the function at ${where}, not of its ${derivWord(n, n)}.` : `This is the value of the ${derivWord(k, n)} at ${where}, not of the ${derivWord(n, n)}.`, why: k < n ? `Differentiate ${k === 0 ? 'the function' : `the ${derivWord(k, n)}`} first, then substitute ${where}.` : `The question asks for the ${derivWord(n, n)}.`, correction, hint: k < n ? 'Which function should the value be substituted into?' : 'Stop at the derivative the question asks for.' };
  }
  if (target.x !== 0 && near(-target.x)) return { kind: 'sign', step: 0, stepText: claim, confidence: 'certain', issue: `Your value of the ${derivWord(n, n)} at ${where} has the opposite sign.`, why: `Substituting ${where} into ${derivName(p.name, p.v, n)} = ${pretty(chain[n]!, budget, [p.v])} gives the opposite sign.`, correction, hint: 'Check the sign of each term as you substitute.' };
  return { kind: 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue: `Your value of the ${derivWord(n, n)} at ${where} is incorrect.`, why: `Substituting ${where} into ${derivName(p.name, p.v, n)} = ${pretty(chain[n]!, budget, [p.v])} gives a different value.`, correction, hint: n === 1 ? 'Differentiate first, then substitute the value.' : 'Find each derivative in turn, then substitute the value into the last.' };
}

/** A claimed second, third or fourth derivative, written as a function. */
function compareHigher(claim: string, rhs: string, chain: readonly Node[], n: number, p: Parsed, budget: Budget): ErrorFinding | null | 'ok' {
  let c: Node; try { c = parseExpr(rhs); } catch { return null; }
  const target = chain[n]!;
  const agree = agreeOnDomain(c, target, p.v);
  if (agree === null) return null; // too few points where both are defined: not checkable, never "wrong"
  if (agree) return 'ok';
  const correction = pretty(target, budget, [p.v]);
  for (let k = 0; k < chain.length; k++) {
    if (k === n || agreeOnDomain(c, chain[k]!, p.v) !== true) continue;
    return { kind: 'formula', pattern: 'incorrect-differentiation', step: 0, stepText: claim, confidence: 'likely', issue: k === 0 ? `This is the original function, not its ${derivWord(n, n)}.` : `This is the ${derivWord(k, n)}, not the ${derivWord(n, n)}.`, why: k < n ? `The ${derivWord(n, n)} comes from differentiating the ${derivWord(k, n)} ${n - k === 1 ? 'again' : 'repeatedly, until you reach it'}.` : `The question asks for the ${derivWord(n, n)}.`, correction, hint: k < n ? 'Differentiate your answer again.' : 'Stop at the derivative the question asks for.' };
  }
  let ms: ReturnType<typeof derivativeMistakes> = [];
  try { ms = derivativeMistakes(chain[n - 1]!, p.v, budget).slice(1); } catch { ms = []; }
  for (const m of ms) if (agreeOnDomain(c, m.node, p.v) === true) return { kind: 'formula', pattern: 'incorrect-differentiation', step: 0, stepText: claim, confidence: 'likely', issue: m.issue, why: `${m.why} At sample values of ${p.v} your expression and the ${derivWord(n, n)} differ.`, correction, hint: m.hint };
  const signFlip = agreeOnDomain(c, { t: 'neg', a: target }, p.v) === true;
  return { kind: signFlip ? 'sign' : 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue: signFlip ? `Your ${derivWord(n, n)} has the opposite sign.` : `Your ${derivWord(n, n)} does not match the correct one.`, why: `At sample values of ${p.v} your expression and the ${derivWord(n, n)} differ.`, correction, hint: signFlip ? 'Check the sign at each differentiation.' : 'Differentiate one step at a time, and check each derivative before differentiating again.' };
}

/** A term of a sum: an exact coefficient times factors. */
interface Term { readonly c: Rational; readonly factors: readonly Node[] }
/** Above this many terms a product of sums is left unexpanded. */
const MAX_EXPANDED_TERMS = 48;

/** A constant exponent: 2, −2, 3/2, −(1/2); otherwise null. */
function constExp(n: Node): Rational | null {
  if (n.t === 'num') return n.v;
  if (n.t === 'neg') { const a = constExp(n.a); return a === null ? null : negQ(a); }
  if (n.t === 'bin' && n.op === '/' && n.a.t === 'num' && n.b.t === 'num' && !isZero(n.b.v)) return qdiv(n.a.v, n.b.v);
  return null;
}
/** A factor as base^k with k a whole number (k = 1 when it is not a whole power); (x²)² is x⁴. */
function wholePower(f: Node): { base: Node; k: bigint } {
  if (f.t === 'bin' && f.op === '^') { const e = constExp(f.b); if (e !== null && e.d === 1n) { const inner = wholePower(f.a); return { base: inner.base, k: inner.k * e.n }; } }
  return { base: f, k: 1n };
}

/**
 * P2: a derivative taken more than once, written as a sum of terms with like terms and constant
 * factors collected (2(2(−sin 2x)) → −4sin(2x); eˣ + (eˣ + x·eˣ) → 2eˣ + x·eˣ; 2(1/x) + x(−1/x²) → 1/x).
 * Products are expanded over sums and a factor repeated in a term, or divided by, becomes one whole
 * power. Each derivative is still checked numerically against the one before it.
 */
function collect(n: Node, budget: Budget, depth = 0): Node {
  const merged: Term[] = []; const keys: string[] = [];
  for (const t of termsOf(n, budget, depth).map(mergePowers)) {
    const key = t.factors.map((f) => printNode(f)).sort().join('·');
    const i = keys.indexOf(key);
    if (i < 0) { keys.push(key); merged.push(t); } else merged[i] = { c: add(merged[i]!.c, t.c), factors: merged[i]!.factors };
  }
  let out: Node | null = null;
  for (const t of merged) {
    if (isZero(t.c)) continue;
    out = out === null ? termNode(t.c, t.factors) : bin(signQ(t.c) < 0 ? '-' : '+', out, termNode(absQ(t.c), t.factors));
  }
  return out ?? int(0);
}

/** c·∏factors, with negative powers below a fraction bar and the sign on the coefficient or the first factor. */
function termNode(c: Rational, factors: readonly Node[]): Node {
  const up: Node[] = []; const down: Node[] = [];
  for (const f of factors) { const { base, k } = wholePower(f); if (k < 0n) down.push(k === -1n ? base : bin('^', base, num(Q(-k)))); else up.push(f); }
  const prod = (xs: readonly Node[]) => xs.reduce<Node | null>((a, f) => (a === null ? f : bin('*', a, f)), null);
  const signed = (k: Rational, xs: readonly Node[]): Node => {
    if (xs.length === 0) return num(k);
    if (eqQ(k, ONE)) return prod(xs)!;
    if (eqQ(k, negQ(ONE))) return prod([{ t: 'neg', a: xs[0]! }, ...xs.slice(1)])!;
    return prod([num(k), ...xs])!;
  };
  if (down.length === 0) return signed(c, up);
  return bin('/', signed(Q(c.n), up), prod([...(c.d === 1n ? [] : [num(Q(c.d))]), ...down])!);
}

function scale(ts: readonly Term[], k: Rational): Term[] { return ts.map((t) => ({ c: mul(t.c, k), factors: t.factors })); }
const invert = (g: Node): Node => { const { base, k } = wholePower(g); return bin('^', base, num(Q(-k))); };

/** The terms of n: coefficients times factors that are not sums, products, quotients or negations. */
function termsOf(x: Node, budget: Budget, depth: number): Term[] {
  budget.spend(1);
  if (depth > LIMITS.maxDepth) return [{ c: ONE, factors: [x] }];
  if (x.t === 'num') return [{ c: x.v, factors: [] }];
  if (x.t === 'neg') return scale(termsOf(x.a, budget, depth + 1), negQ(ONE));
  if (x.t === 'bin' && (x.op === '+' || x.op === '-')) {
    const b = termsOf(x.b, budget, depth + 1);
    return [...termsOf(x.a, budget, depth + 1), ...(x.op === '-' ? scale(b, negQ(ONE)) : b)];
  }
  if (x.t === 'bin' && x.op === '*') {
    const a = termsOf(x.a, budget, depth + 1); const b = termsOf(x.b, budget, depth + 1);
    if (a.length * b.length > MAX_EXPANDED_TERMS) return [{ c: ONE, factors: [bin('*', collect(x.a, budget, depth + 1), collect(x.b, budget, depth + 1))] }];
    return a.flatMap((s) => b.map((t) => ({ c: mul(s.c, t.c), factors: [...s.factors, ...t.factors] })));
  }
  if (x.t === 'bin' && x.op === '/') {
    // A single term below the bar divides each term above it: its factors become negative powers.
    const den = termsOf(x.b, budget, depth + 1).map(mergePowers);
    if (den.length === 1 && !isZero(den[0]!.c)) { const d = den[0]!; return termsOf(x.a, budget, depth + 1).map((t) => ({ c: qdiv(t.c, d.c), factors: [...t.factors, ...d.factors.map(invert)] })); }
    return [{ c: ONE, factors: [bin('/', collect(x.a, budget, depth + 1), collect(x.b, budget, depth + 1))] }];
  }
  if (x.t === 'bin') return [{ c: ONE, factors: [bin(x.op, collect(x.a, budget, depth + 1), collect(x.b, budget, depth + 1))] }];
  if (x.t === 'fn') return [{ c: ONE, factors: [{ ...x, a: collect(x.a, budget, depth + 1) }] }];
  return [{ c: ONE, factors: [x] }];
}

/** x·x → x², x·x⁻² → x⁻¹, x·x⁻¹ → 1: whole powers of the same base added. */
function mergePowers(t: Term): Term {
  const bases: Node[] = []; const keys: string[] = []; const powers: bigint[] = [];
  for (const f of t.factors) {
    const { base, k } = wholePower(f);
    const key = printNode(base);
    const i = keys.indexOf(key);
    if (i < 0) { keys.push(key); bases.push(base); powers.push(k); } else powers[i] = powers[i]! + k;
  }
  const factors: Node[] = [];
  bases.forEach((b, i) => { const k = powers[i]!; if (k !== 0n) factors.push(k === 1n ? b : bin('^', b, num(Q(k)))); });
  return { c: t.c, factors };
}

/** The printed form of a collected derivative: the polynomial normal form when it is one. */
function showCollected(n: Node, budget: Budget, v: string): string {
  try { return printPoly(polyFromNode(n, budget), [v]); } catch { /* not a polynomial */ }
  return polish(printNode(n));
}

// ---------- exact forms for derivatives taken more than once (P2) ----------

/** Σ c·vʳ with rational r (1/x, √x, x^(3/2), 3/x²), keyed by the exponent. */
type PowerSum = Map<string, { readonly r: Rational; readonly c: Rational }>;
const MAX_FORM_TERMS = 24;
const MAX_FORM_DEGREE = 24;

function psAdd(a: PowerSum, b: PowerSum, k: Rational = ONE): PowerSum {
  const out: PowerSum = new Map(a);
  for (const [key, t] of b) { const c = add(out.get(key)?.c ?? ZERO, mul(k, t.c)); if (isZero(c)) out.delete(key); else out.set(key, { r: t.r, c }); }
  return out;
}
function psMul(a: PowerSum, b: PowerSum, budget: Budget): PowerSum | null {
  if (a.size * b.size > MAX_FORM_TERMS * 2) return null;
  let out: PowerSum = new Map();
  for (const s of a.values()) for (const t of b.values()) { budget.spend(1); const r = add(s.r, t.r); out = psAdd(out, new Map([[formatRational(r), { r, c: mul(s.c, t.c) }]])); }
  return out.size > MAX_FORM_TERMS ? null : out;
}
const psSingle = (r: Rational, c: Rational = ONE): PowerSum => (isZero(c) ? new Map() : new Map([[formatRational(r), { r, c }]]));

/** n as a sum of powers of v, or null. A fractional power applies only to v itself, never to v²
 *  (√(x²) is |x|, not x). */
function powerSumOf(n: Node, v: string, budget: Budget, depth = 0): PowerSum | null {
  budget.spend(1);
  if (depth > LIMITS.maxDepth) return null;
  const sub1 = (x: Node) => powerSumOf(x, v, budget, depth + 1);
  switch (n.t) {
    case 'num': return psSingle(ZERO, n.v);
    case 'var': return n.name === v ? psSingle(ONE) : null;
    case 'neg': { const a = sub1(n.a); return a === null ? null : psAdd(new Map(), a, Q(-1n)); }
    case 'fn': return n.name === 'sqrt' && n.a.t === 'var' && n.a.name === v ? psSingle(Q(1n, 2n)) : null;
    case 'bin': {
      const a = sub1(n.a); if (a === null) return null;
      if (n.op === '+' || n.op === '-') { const b = sub1(n.b); return b === null ? null : psAdd(a, b, n.op === '-' ? Q(-1n) : ONE); }
      if (n.op === '*') { const b = sub1(n.b); return b === null ? null : psMul(a, b, budget); }
      if (n.op === '/') {
        const b = sub1(n.b); if (b === null || b.size !== 1) return null;
        const t = [...b.values()][0]!; return psMul(a, psSingle(negQ(t.r), qdiv(ONE, t.c)), budget);
      }
      if (n.op === '^') {
        const e = constExp(n.b);
        if (e === null) return null;
        if (e.d !== 1n) { const t = a.size === 1 ? [...a.values()][0]! : null; return t !== null && eqQ(t.r, ONE) && eqQ(t.c, ONE) ? psSingle(e) : null; }
        const k = Number(e.n);
        if (a.size === 1) { const t = [...a.values()][0]!; if (isZero(t.c) && k < 0) return null; return Math.abs(k) > MAX_FORM_DEGREE ? null : psSingle(mul(t.r, e), powQ(t.c, k)); }
        if (k < 0 || k > 8) return null;
        let out: PowerSum | null = psSingle(ZERO);
        for (let i = 0; i < k && out !== null; i++) out = psMul(out, a, budget);
        return out;
      }
      return null;
    }
    default: return null;
  }
}

function psDerivative(a: PowerSum): PowerSum {
  const out: PowerSum = new Map();
  for (const t of a.values()) { if (isZero(t.r)) continue; const r = sub(t.r, ONE); out.set(formatRational(r), { r, c: mul(t.c, t.r) }); }
  return out;
}

const sortedTerms = (a: PowerSum) => [...a.values()].sort((s, t) => cmp(t.r, s.r));
function psNode(a: PowerSum, v: string): Node {
  let out: Node | null = null;
  for (const t of sortedTerms(a)) {
    const x: Node = { t: 'var', name: v };
    const pw: Node | null = isZero(t.r) ? null : eqQ(t.r, ONE) ? x : bin('^', x, num(t.r));
    const term = pw === null ? num(absQ(t.c)) : eqQ(absQ(t.c), ONE) ? pw : bin('*', num(absQ(t.c)), pw);
    out = out === null ? (signQ(t.c) < 0 ? { t: 'neg', a: term } : term) : bin(signQ(t.c) < 0 ? '-' : '+', out, term);
  }
  return out ?? int(0);
}

/** 2/x³, −1/(4x^(3/2)), 3x^(1/2): a negative power is written as a quotient. */
function psText(a: PowerSum, v: string): string {
  const pw = (r: Rational) => (eqQ(r, ONE) ? v : r.d === 1n ? `${v}^${formatRational(r)}` : `${v}^(${formatRational(r)})`);
  const parts = sortedTerms(a).map((t) => {
    const c = absQ(t.c); const sign = signQ(t.c) < 0 ? '-' : '+';
    if (isZero(t.r)) return { sign, text: formatRational(c) };
    if (signQ(t.r) > 0) return { sign, text: `${eqQ(c, ONE) ? '' : c.d === 1n ? formatRational(c) : `(${formatRational(c)})`}${pw(t.r)}` };
    const den = c.d === 1n ? pw(negQ(t.r)) : `(${formatRational(Q(c.d))}${pw(negQ(t.r))})`;
    return { sign, text: `${formatRational(Q(c.n))}/${den}` };
  });
  if (parts.length === 0) return '0';
  return parts.map((p, i) => (i === 0 ? (p.sign === '-' ? `-${p.text}` : p.text) : ` ${p.sign} ${p.text}`)).join('');
}

/** P/Q: a ratio of polynomials in v alone, or null. */
function ratioOf(n: Node, v: string, budget: Budget, depth = 0): { P: Poly; Q: Poly } | null {
  budget.spend(1);
  if (depth > LIMITS.maxDepth) return null;
  const r = (x: Node) => ratioOf(x, v, budget, depth + 1);
  const ok = (P: Poly, Qp: Poly) => (degreeIn(P, v) > MAX_FORM_DEGREE || degreeIn(Qp, v) > MAX_FORM_DEGREE || polyIsZero(Qp) ? null : { P, Q: Qp });
  switch (n.t) {
    case 'num': return { P: polyConst(n.v), Q: polyConst(ONE) };
    case 'var': return n.name === v ? { P: polyVar(v), Q: polyConst(ONE) } : null;
    case 'neg': { const a = r(n.a); return a === null ? null : { P: polyNeg(a.P), Q: a.Q }; }
    case 'bin': {
      const a = r(n.a); if (a === null) return null;
      if (n.op === '^') {
        const e = constExp(n.b);
        if (e === null || e.d !== 1n || e.n > 8n || e.n < -8n) return null;
        const k = Number(e.n);
        return k >= 0 ? ok(polyPow(a.P, k, budget), polyPow(a.Q, k, budget)) : ok(polyPow(a.Q, -k, budget), polyPow(a.P, -k, budget));
      }
      const b = r(n.b); if (b === null) return null;
      if (n.op === '+' || n.op === '-') { const x = polyMul(a.P, b.Q, budget); const y = polyMul(b.P, a.Q, budget); return ok(n.op === '+' ? polyAdd(x, y) : polySub(x, y), polyMul(a.Q, b.Q, budget)); }
      if (n.op === '*') return ok(polyMul(a.P, b.P, budget), polyMul(a.Q, b.Q, budget));
      if (n.op === '/') return ok(polyMul(a.P, b.Q, budget), polyMul(a.Q, b.P, budget));
      return null;
    }
    default: return null;
  }
}

interface RatioForm { readonly N: Poly; readonly den: readonly { readonly g: Poly; readonly e: number }[] }
const polyD = (p: Poly, v: string): Poly => polyFromUni(uniCoefficients(p, v).slice(1).map((c, i) => mul(c, Q(BigInt(i + 1)))), v);
function cancelCommon(f: RatioForm, v: string, budget: Budget): RatioForm {
  let N = f.N; const den = f.den.map((d) => ({ ...d }));
  for (const d of den) {
    while (d.e > 0 && !polyIsZero(N)) { const q = polyDivide(N, d.g, v, budget); if (!polyIsZero(q.remainder)) break; N = q.quotient; d.e--; }
  }
  return { N, den: den.filter((d) => d.e > 0) };
}
/** (N/∏gᵢ^eᵢ)′ = (N′·G − N·Σ eᵢ·gᵢ′·G/gᵢ) / ∏gᵢ^(eᵢ+1), with G = ∏gᵢ; then common factors cancelled. */
function ratioDerivative(f: RatioForm, v: string, budget: Budget): RatioForm {
  const G = f.den.reduce((acc, d) => polyMul(acc, d.g, budget), polyConst(ONE));
  let M = polyMul(polyD(f.N, v), G, budget);
  for (const d of f.den) M = polySub(M, polyScale(polyMul(f.N, polyMul(polyD(d.g, v), polyDivide(G, d.g, v, budget).quotient, budget), budget), Q(BigInt(d.e))));
  return cancelCommon({ N: M, den: f.den.map((d) => ({ g: d.g, e: d.e + 1 })) }, v, budget);
}
/** A rational function with its denominator in factors, or null (a polynomial, or not a ratio). */
function ratioForm(n: Node, v: string, budget: Budget): RatioForm | null {
  const r = ratioOf(n, v, budget);
  if (r === null || variablesOf(r.P).some((x) => x !== v) || variablesOf(r.Q).some((x) => x !== v) || degreeIn(r.Q, v) < 1) return null;
  const fz = factorPolynomial(r.Q, budget);
  const den: { g: Poly; e: number }[] = [];
  let lead = ONE;
  if (fz.verified) {
    lead = fz.constant;
    for (const [x, e] of fz.monomial) if (x === v && e > 0) den.push({ g: polyVar(v), e });
    for (const f of fz.factors) den.push({ g: f.poly, e: f.multiplicity });
  } else den.push({ g: r.Q, e: 1 });
  if (isZero(lead)) return null;
  return cancelCommon({ N: polyScale(r.P, qdiv(ONE, lead)), den }, v, budget);
}
const sumLike = (s: string) => /\s[+-]\s/.test(s);
function ratioText(f: RatioForm, v: string): string {
  const top = printPoly(f.N, [v]);
  if (f.den.length === 0) return top;
  const parts = [...f.den].sort((a, b) => degreeIn(a.g, v) - degreeIn(b.g, v)).map((d) => { const g = printPoly(d.g, [v]); const base = sumLike(g) || /^-|^\d/.test(g) ? `(${g})` : g; return d.e === 1 ? base : `${base}^${d.e}`; });
  const den = parts.length === 1 && !/^\(.*\)$/.test(parts[0]!) && parts[0]!.includes('^') ? parts[0]! : parts.length === 1 ? parts[0]! : `(${parts.join('')})`;
  return `${sumLike(top) ? `(${top})` : top}/${den}`;
}
function ratioNode(f: RatioForm, v: string, budget: Budget): Node {
  const den = f.den.reduce<Node | null>((acc, d) => { const g = polyNode(d.g, budget); const t = d.e === 1 ? g : bin('^', g, int(d.e)); return acc === null ? t : bin('*', acc, t); }, null);
  const top = polyNode(f.N, budget);
  return den === null ? top : bin('/', top, den);
}

/**
 * The derivatives up to `top` in an exact form, when f is a sum of powers of v that is not a polynomial
 * (printed with negative powers as quotients) or a rational function (denominator kept in factors and
 * common factors cancelled): (1/x)″ = 2/x³, ((x² + 1)/(x − 1))″ = 4/(x − 1)³. Otherwise null.
 */
function exactChain(f: Node, v: string, top: number, budget: Budget): { nodes: Node[]; texts: string[] } | null {
  try {
    const ps = powerSumOf(f, v, budget);
    if (ps !== null && [...ps.values()].some((t) => t.r.d !== 1n || signQ(t.r) < 0)) {
      const forms = [ps]; for (let k = 1; k <= top; k++) forms.push(psDerivative(forms[k - 1]!));
      return { nodes: forms.map((x) => psNode(x, v)), texts: forms.map((x) => psText(x, v)) };
    }
    const rf = ratioForm(f, v, budget);
    if (rf !== null && rf.den.length > 0) {
      const forms = [rf]; for (let k = 1; k <= top; k++) forms.push(ratioDerivative(forms[k - 1]!, v, budget));
      return { nodes: forms.map((x) => ratioNode(x, v, budget)), texts: forms.map((x) => ratioText(x, v)) };
    }
  } catch (e) { if (!(e instanceof UnsupportedError || e instanceof ScienceDomainError || (e instanceof LimitError && e.limit !== 'maxMillis' && e.limit !== 'maxOperations'))) throw e; }
  return null;
}

/**
 * P2: second, third and fourth derivatives (and the first beside them: "find f′(x) and f″(x)"). Each
 * differentiation is checked numerically against the one before it, and each printed formula is re-read.
 * `asked` are the orders the question asks for; `claimOrder` is the order the student's line names.
 */
function higherDerivativeTask(input: AdvancedInput, budget: Budget, asked: readonly number[], claimOrder: number | null): ScientificResult {
  if (/\btangent|\bnormal line/.test(input.lower)) throw new UnsupportedError('unsupported', 'A tangent line uses the first derivative, so a tangent found from a second or higher derivative is not answered. Ask for the tangent to the function itself.');
  if (/\b(?:inflect\w*|concav\w*|increasing|decreasing|maxim\w*|minim\w*)\b/.test(input.lower)) throw new UnsupportedError('unsupported', 'Points of inflection, concavity, and maximum or minimum points found with a second or higher derivative are not supported yet. To classify stationary points, ask to find and classify them; the derivative itself can be asked for on its own.');
  const p = parseFirstLine(higherNotation(input.text), derivativeNotation(higherNotation(input.lower)), 'diff');
  const top = Math.max(...asked, claimOrder ?? 0);
  const rules = new Set<string>();
  const chain: Node[] = [p.expr];
  for (let k = 1; k <= top; k++) chain.push(collect(tidy(derivative(chain[k - 1]!, { v: p.v, rules, budget })), budget));
  const shown = chain.map((d, k) => (k === 0 ? pretty(d, budget, [p.v]) : showCollected(d, budget, p.v)));
  // Sums of powers and rational functions: an exact, simplified form of each derivative instead.
  const exactForms = exactChain(p.expr, p.v, top, budget);
  if (exactForms !== null) for (let k = 1; k <= top; k++) { chain[k] = exactForms.nodes[k]!; shown[k] = exactForms.texts[k]!; }
  const checks = chain.slice(1).map((d, i) => centralCheck(chain[i]!, d, p.v));
  // S6-F17: check each formula as printed, not only the internal tree.
  const printed = asked.map((k) => { try { return agreeOnDomain(parseExpr(shown[k]!.replace(/√/g, 'sqrt')), chain[k]!, p.v); } catch { return null; } });
  const ok = checks.every(Boolean) && printed.every((x) => x !== false);
  const highest = Math.max(...asked);
  const r: Mutable = baseResult('mathematics', highest >= 2 ? 'derivative-higher' : 'derivative');
  const words = asked.map((k) => ORDINAL_NAME[k]);
  const list = words.length === 1 ? words[0]! : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]!}`;
  r.interpretation = `Find the ${list} derivative${asked.length > 1 ? 's' : ''} of ${p.name === 'y' ? 'y' : `${p.name}(${p.v})`} = ${printNode(p.expr)} with respect to ${p.v}`;
  const steps: Step[] = [...rules].map((k) => ({ text: RULE_TEXT[k]! }));
  for (let k = 1; k <= top; k++) steps.push({ text: k === 1 ? 'Differentiate the function.' : `Differentiate the ${ORDINAL_NAME[k - 1]} derivative.`, math: `${derivName(p.name, p.v, k)} = ${shown[k]!}`, checked: checks[k - 1]! });
  const parts = asked.map((k) => `${derivName(p.name, p.v, k)} = ${shown[k]!}`);
  for (const at of p.ats) {
    if (Math.abs(toNumber(at)) > LIMITS.maxMagnitude) throw new LimitError('maxMagnitude', `The point ${p.v} = ${formatRational(at)} is too large: it is beyond the supported magnitude (${MAGNITUDE}), so no value is given.`);
    for (const k of asked) {
      const V = valueAt(chain[k]!, p.v, at, budget);
      if (V.kind === 'too-large') throw new LimitError('maxMagnitude', `The value of the ${derivWord(k, highest)} at ${p.v} = ${formatRational(at)} is too large: it is beyond the supported magnitude (${MAGNITUDE}), so no value is given.`);
      if (V.kind === 'undefined') { r.notices = [...r.notices, `The ${derivWord(k, highest)} is undefined at ${p.v} = ${formatRational(at)}.`]; continue; }
      if (V.kind === 'not-computable') { r.notices = [...r.notices, `The value of the ${derivWord(k, highest)} at ${p.v} = ${formatRational(at)} could not be computed within the supported limits, so it is not given.`]; continue; }
      const text = valueText(p.name, p.v, k, at, V);
      steps.push({ text: `Substitute ${p.v} = ${formatRational(at)} into the ${derivWord(k, highest)}.`, math: text });
      parts.push(text);
    }
  }
  r.steps = steps;
  r.answer = { text: parts.join('; ') };
  r.verification = { method: 'Numerical check by central differences', passed: ok, detail: (ok ? 'each derivative matches (g(x + h) − g(x − h))/2h of the one before it at several sample points' : printed.includes(false) ? 'a printed formula does not match the computed derivative' : 'the numerical check could not confirm every differentiation') + (printed.includes(null) ? '; a printed form could not be re-read for a second check' : '; the printed formulas were re-read and agree') };
  r.concepts = [concept('Higher derivatives', 'The second derivative is the derivative of the first derivative; each further derivative differentiates the one before it.'), concept('Concavity', 'Where the second derivative is positive the graph is concave up (its slope increases); where it is negative the graph is concave down.'), ...[...rules].slice(0, 2).map((k) => concept(k.replace('-', ' '), RULE_TEXT[k]!))];
  r.hints = ['Start with the first derivative, using the rule each term needs.', 'Differentiate that result again to get the next derivative.', 'Simplify after each differentiation and check the sign of every term.'];
  r.examTips = ['Write each derivative on its own line before differentiating again.', 'Simplify each derivative before differentiating it, and keep exact values.'];
  // The student's line is checked as the derivative it names when the question asks for that one;
  // otherwise against the highest one asked for ("f′(x) = 3x^2" under "find f″(x)" is not finished).
  const n = claimOrder !== null && asked.includes(claimOrder) ? claimOrder : highest;
  return finishWithClaim(r, input, (claim) => derivativeClaim(claim, chain, n, p, budget));
}


/**
 * Real points in [a, b] where a denominator of the integrand is zero (S6-F04). Returns the
 * points and whether the integral certainly diverges: the integrand is a ratio of polynomials
 * and the numerator is non-zero there (a pole of order ≥ 1 is not integrable).
 */
function polesIn(expr: Node, v: string, a: number, b: number, budget: Budget): { at: string[]; divergent: boolean } {
  const dens: Node[] = [];
  const walk = (n: Node) => { if (n.t === 'bin') { if (n.op === '/') dens.push(n.b); walk(n.a); walk(n.b); } else if ('a' in n) walk(n.a); };
  walk(expr);
  const at: string[] = []; let rationalPole = false;
  const lo = Math.min(a, b); const hi = Math.max(a, b);
  for (const d of dens.slice(0, 6)) {
    let roots: { x: number; text: string }[] = [];
    try {
      const P = polyFromNode(d, budget);
      if (isConstant(P) || variablesOf(P).some((x) => x !== v)) continue;
      const s = solveEquation(d, int(0), budget, v);
      for (const g of s.roots) {
        if (g.kind === 'rational') roots.push({ x: toNumber(g.q), text: formatRational(g.q) });
        else { const dd = toNumber(g.s) * Math.sqrt(Number(g.rad)); roots.push({ x: toNumber(g.p) - dd, text: `${formatRational(g.p)} − ${formatRational(g.s)}√${g.rad}` }, { x: toNumber(g.p) + dd, text: `${formatRational(g.p)} + ${formatRational(g.s)}√${g.rad}` }); }
      }
    } catch { continue; }
    for (const r of roots) if (r.x >= lo - 1e-12 && r.x <= hi + 1e-12) {
      at.push(`${v} = ${r.text}`);
      if (expr.t === 'bin' && expr.op === '/' && expr.b === d) {
        try { const P = polyFromNode(expr.a, budget); const nv = fnum(expr.a, new Map([[v, r.x]])); if (variablesOf(P).every((x) => x === v) && Math.abs(nv) > 1e-9) rationalPole = true; } catch { /* not polynomial */ }
      }
    }
  }
  return { at: [...new Set(at)], divergent: rationalPole };
}

function integrateTask(input: AdvancedInput, budget: Budget): ScientificResult {
  const p = parseRequest(input.text.split('\n')[0]!, input.lower, 'int');
  if (p.lo !== undefined && p.hi !== undefined) {
    // S6-F04: an integrand undefined at a point of [a, b] makes the integral improper. A pole of a
    // rational function there diverges; any other singularity is refused. No number is given.
    const poles = polesIn(p.expr, p.v, toNumber(p.lo), toNumber(p.hi), budget);
    if (poles.at.length > 0) {
      if (poles.divergent) throw new UnsupportedError('unsupported', `This integral diverges: the integrand ${printNode(p.expr)} is undefined at ${poles.at.join(' and ')}, which lies in the interval [${formatRational(p.lo)}, ${formatRational(p.hi)}], and near that point it grows like 1/(${p.v} − c)ⁿ with n ≥ 1, which is not integrable. No numerical value exists, so none is given.`);
      throw new UnsupportedError('unsupported', `The integrand is undefined at ${poles.at.join(' and ')}, inside the interval, so this is an improper integral, which is not supported. No numerical value is given.`);
    }
  }
  const I = integrate(p.expr, p.v, budget);
  const Fs = pretty(I.F, budget, [p.v]);
  const r: Mutable = baseResult('mathematics', 'integral');
  const dF = tidy(derivative(I.F, { v: p.v, rules: new Set(), budget }));
  const ok = agreeNumerically(dF, p.expr, p.v);
  r.steps = [...I.steps];
  r.concepts = [concept('Antiderivative', 'An antiderivative F of f satisfies F′ = f. Indefinite integrals include a constant C because constants differentiate to 0.'), concept('Definite integral', 'The definite integral from a to b equals F(b) − F(a): the signed area between the graph and the x-axis.')];
  r.hints = ['Integrate one term at a time.', 'For xⁿ: add 1 to the power and divide by the new power (n ≠ −1).', 'Check by differentiating your answer.'];
  r.examTips = ['Always add + C to an indefinite integral.', 'For definite integrals, show F(b) − F(a) with the substitution.'];
  if (p.lo !== undefined && p.hi !== undefined) {
    r.task = 'definite-integral';
    r.interpretation = `Evaluate ∫ from ${formatRational(p.lo)} to ${formatRational(p.hi)} of ${printNode(p.expr)} d${p.v}`;
    const a = toNumber(p.lo); const b = toNumber(p.hi);
    // Refuse improper integrals: the integrand must be finite on [a, b].
    for (let i = 0; i <= 200; i++) { const x = a + ((b - a) * i) / 200; if (!Number.isFinite(fnum(p.expr, new Map([[p.v, x]])))) throw new UnsupportedError('unsupported', `The function is undefined at ${p.v} ≈ ${approx(x, 4)} inside the interval, so this is an improper integral, which is not supported.`); }
    let valueText: string; let exactVal: Rational | null = null;
    if (I.poly) {
      const Fa = tryExactAt(I.F, p.v, p.lo, budget); const Fb = tryExactAt(I.F, p.v, p.hi, budget);
      if (Fa !== null && Fb !== null) exactVal = sub(Fb, Fa);
    }
    const Fa = fnum(I.F, new Map([[p.v, a]])); const Fb = fnum(I.F, new Map([[p.v, b]]));
    const val = Fb - Fa;
    // S6-F13: the documented magnitude limit applies to calculus too.
    if (Math.max(Math.abs(a), Math.abs(b)) > LIMITS.maxMagnitude || !(Math.abs(val) <= LIMITS.maxMagnitude)) throw new LimitError('maxMagnitude', `The limits of integration or the value of the integral exceed the supported magnitude (${LIMITS.maxMagnitude.toExponential(0).replace('e+', ' × 10^')}), so no value is given.`);
    valueText = exactVal === null ? `≈ ${approx(val)}` : formatRational(exactVal);
    // Simpson's rule as an independent check.
    const n = 200; const h = (b - a) / n; let s = fnum(p.expr, new Map([[p.v, a]])) + fnum(p.expr, new Map([[p.v, b]]));
    for (let i = 1; i < n; i++) s += (i % 2 === 1 ? 4 : 2) * fnum(p.expr, new Map([[p.v, a + i * h]]));
    const simpson = (s * h) / 3;
    const ok2 = Math.abs(simpson - val) <= 1e-6 * Math.max(1, Math.abs(val));
    r.steps.push({ text: 'Find an antiderivative.', math: `F(${p.v}) = ${Fs}` }, { text: `Evaluate F(${formatRational(p.hi)}) − F(${formatRational(p.lo)}).`, math: `= ${valueText}`, checked: ok2 });
    if (!ok2) throw new UnsupportedError('unsupported', `The antiderivative gives ${valueText}, but an independent numerical integration (Simpson’s rule) gives ${approx(simpson, 8)}. The two disagree, so the integral may be improper or outside the supported subset; no value is given.`);
    r.answer = { text: `${valueText}`, ...(exactVal === null ? { approximate: `${approx(val, 8)} (rounded)` } : {}) };
    r.verification = { method: 'Differentiation of the antiderivative and Simpson’s rule', passed: ok && ok2, detail: `F′ = f at sample points; Simpson’s rule (n = 200) gives ${approx(simpson, 8)}` };
    if (val < 0) r.notices = ['The result is negative: more of the area lies below the x-axis than above it on this interval.'];
    return finishWithClaim(r, input, (claim) => {
      try { const c = parseExactNumber(claim.replace(/^.*=\s*/, '')); return Math.abs(toNumber(c) - val) <= 1e-9 * Math.max(1, Math.abs(val)) ? 'ok' : { kind: Math.abs(toNumber(c) + val) <= 1e-9 * Math.max(1, Math.abs(val)) ? 'sign' : 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue: 'Your value of the integral is incorrect.', why: `F(b) − F(a) = ${valueText}.`, correction: valueText, hint: 'Check the antiderivative, then substitute the upper limit first and subtract the lower.' }; } catch { return null; }
    });
  }
  r.interpretation = `Find ∫ ${printNode(p.expr)} d${p.v}`;
  r.answer = { text: `∫ ${printNode(p.expr)} d${p.v} = ${Fs} + C` };
  r.steps.push({ text: 'Add the constant of integration.', math: `${Fs} + C`, checked: ok });
  r.verification = { method: 'Differentiation of the result', passed: ok, detail: ok ? `d/d${p.v} (${Fs}) equals the integrand at sample points` : 'differentiating the result did not give the integrand' };
  return finishWithClaim(r, input, (claim) => {
    const rhs = claim.replace(/^.*=\s*/, '');
    const hasC = /\+\s*c\s*$/i.test(rhs);
    let c: Node; try { c = parseExpr(rhs.replace(/\+\s*c\s*$/i, '')); } catch { return null; }
    if (agreeNumerically(c, I.F, p.v, undefined, true)) {
      return hasC ? 'ok' : { kind: 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue: 'The constant of integration is missing.', why: 'Every antiderivative differs by a constant, so an indefinite integral must include + C.', correction: `${Fs} + C`, hint: 'What is the derivative of any constant?' };
    }
    // Batch 4 (D): diagnose the cause when a known mistake explains the answer exactly.
    try {
      const dIntegrand = tidy(derivative(p.expr, { v: p.v, rules: new Set(), budget }));
      if (agreeNumerically(c, dIntegrand, p.v)) return { kind: 'formula', pattern: 'incorrect-integration', step: 0, stepText: claim, confidence: 'likely', issue: 'The integrand was differentiated instead of integrated.', why: 'Integration reverses differentiation: the answer must differentiate back to the integrand.', correction: `${Fs} + C`, hint: 'Integrating xⁿ raises the power by one. Did the power go up or down?' };
      const dc = tidy(derivative(c, { v: p.v, rules: new Set(), budget }));
      const ratios = [0.7, 1.3, 2.1].map((x) => { const m = new Map([[p.v, x]]); return fnum(dc, m) / fnum(p.expr, m); });
      if (ratios.every((k) => Number.isFinite(k) && Math.abs(k - ratios[0]!) < 1e-9 * Math.max(1, Math.abs(ratios[0]!))) && Math.abs(ratios[0]! - 1) > 1e-9 && Math.abs(ratios[0]!) > 1e-9) {
        return { kind: 'arithmetic', pattern: 'incorrect-integration', step: 0, stepText: claim, confidence: 'likely', issue: `The coefficient is wrong: your answer differentiates to ${Number(ratios[0]!.toPrecision(6))} times the integrand.`, why: 'When integrating xⁿ, divide by the NEW power n + 1 (and keep any constant factor).', correction: `${Fs} + C`, hint: 'After raising the power by one, divide by the new power.' };
      }
    } catch { /* diagnosis only */ }
    return { kind: 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue: 'Differentiating your answer does not give the integrand.', why: 'An antiderivative must differentiate back to the original function.', correction: `${Fs} + C`, hint: 'Differentiate your answer to check it.' };
  });
}

function safeGraphs(f: Node, df: Node, v: string, budget: Budget) {
  try {
    const g1 = graphExpression(f, v, budget, [-5, 5], 'f');
    const g2 = graphExpression(df, v, budget, [-5, 5], "f′");
    return [validateGraph({ ...g1, title: 'Function and derivative', series: [...g1.series.map((s) => ({ ...s, label: `f: ${s.label}` })), ...g2.series.map((s) => ({ ...s, label: `f′: ${s.label}` }))].slice(0, 6), keyPoints: g1.keyPoints })];
  } catch { return []; }
}

/** Attach a check of the student's claimed answer, if one is written. */
function finishWithClaim(r: Mutable, input: AdvancedInput, check: (claim: string) => ErrorFinding | null | 'ok'): ScientificResult {
  // Batch 4 (D): in check-my-work mode, the last line under the question is the student's answer.
  const claim = claimText(input);
  if (claim !== null) {
    const res = check(claim);
    if (res === null) r.work = { status: 'unverifiable', findings: [], checkedSteps: [{ line: claim, ok: null }] };
    else if (res === 'ok') r.work = { status: 'correct', findings: [], checkedSteps: [{ line: claim, ok: true }] };
    else { r.work = { status: 'incorrect', findings: [res], checkedSteps: [{ line: claim, ok: false }] }; r.hints = [res.hint, ...r.hints]; }
    r.status = 'checked';
  }
  r.steps = r.steps.slice(0, LIMITS.maxSteps);
  return Object.freeze(r);
}

export const CALCULUS: AdvancedCapability = Object.freeze({
  id: 'calculus', topic: 'calculus',
  matches: (l: string) => /\b(derivative|differentiate|d\/d[a-z]|dy\/dx|integrate|integral|antiderivative|tangent line|stationary point|turning point|critical point)|∫/.test(l) || NOTATION.test(l),
  analyze: (input: AdvancedInput, budget: Budget) => {
    if (/\b(partial|implicit|differential equation|series expansion|taylor)\b/.test(input.lower)) throw new UnsupportedError('unsupported', 'Partial and implicit derivatives, differential equations and series expansions are not supported. Supported: derivatives by the standard rules, tangent lines, stationary points of polynomials, and integrals from the basic table.');
    if (/\b(integrate|integral|antiderivative)\b|∫/.test(input.lower)) return integrateTask(input, budget);
    // P2: the orders named anywhere (an unsupported order anywhere is refused), then those the
    // question itself asks for and the one the student's line names.
    const all = derivativeOrders(input.text);
    if (all.size === 0 || Math.max(...all) < 2 || CLASSIFY.test(input.text)) return differentiateTask(input, budget);
    const question = questionText(input);
    const claim = claimText(input);
    const claimLhs = claim === null || !claim.includes('=') ? '' : claim.slice(0, claim.lastIndexOf('='));
    const claimOrders = derivativeOrders(claimLhs);
    const claimOrder = claimOrders.size === 0 ? null : Math.max(...claimOrders);
    let asked = [...derivativeOrders(question)];
    if (asked.length === 0) asked = /\b(?:derivative|differentiat\w*)\b|\bd[a-z]?\/d[a-z]\b/i.test(question) || claimOrder === null ? [1] : [claimOrder];
    return higherDerivativeTask(input, budget, asked.sort((a, b) => a - b), claimOrder);
  },
});

export { bin, num };
