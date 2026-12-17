// Agent 3: exact-first numerical evaluation of the restricted syntax tree.
// Values stay exact (rationals and simplified square-root surds) wherever practical;
// anything else becomes an explicitly marked approximation. Undefined operations throw
// ScienceDomainError; nothing is ever guessed.
import { LIMITS, LimitError, ScienceDomainError, UnsupportedError } from './shared/limits.ts';
import type { Budget } from './shared/limits.ts';
import { Q, ONE, ZERO, add as qadd, sub as qsub, mul as qmul, div as qdiv, pow as qpow, neg as qneg, isZero, isInteger, sign, toNumber, formatRational, fromNumber, eq } from './rational.ts';
import type { Rational } from './rational.ts';
import type { Node } from './parser.ts';
import { printNode } from './parser.ts';

/** exact: a rational; surd: coef·√rad with rad > 1 square-free (as far as checked); approx: a float. */
export type Value =
  | { readonly kind: 'exact'; readonly q: Rational }
  | { readonly kind: 'surd'; readonly coef: Rational; readonly rad: bigint }
  | { readonly kind: 'approx'; readonly x: number };

export interface UserFunction { readonly param: string; readonly body: Node }

export interface EvalContext {
  readonly budget: Budget;
  readonly vars?: ReadonlyMap<string, Value>;
  readonly functions?: ReadonlyMap<string, UserFunction>;
  /** Approximation and assumption notices are appended here. */
  readonly notices?: Set<string>;
}

export const exact = (q: Rational): Value => ({ kind: 'exact', q });
const approx = (x: number): Value => {
  if (!Number.isFinite(x)) throw new ScienceDomainError('not-finite', 'The result is not a finite real number.');
  if (Math.abs(x) > LIMITS.maxMagnitude) throw new LimitError('maxMagnitude', 'The result is larger than the supported numerical range.');
  return { kind: 'approx', x };
};

// ---------- radicals ----------

export function isqrt(n: bigint): bigint {
  if (n < 0n) throw new ScienceDomainError('not-real', 'Square root of a negative number.');
  if (n < 2n) return n;
  let x = BigInt(Math.floor(Math.sqrt(Number(n))));
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x && x * x <= n && (x + 1n) * (x + 1n) > n) return x;
    x = y < 1n ? 1n : y;
  }
}

/** √r = coef·√rad, with square factors extracted (trial division up to 10⁴, then a perfect-square check). */
export function simplifySqrt(r: Rational): { coef: Rational; rad: bigint } {
  if (sign(r) < 0) throw new ScienceDomainError('not-real', 'The square root of a negative number is not a real number.');
  let n = r.n * r.d;
  let k = 1n;
  for (let p = 2n; p <= 10_000n && p * p <= n; p++) {
    while (n % (p * p) === 0n) { n /= p * p; k *= p; }
  }
  const s = isqrt(n);
  if (s * s === n) { k *= s; n = 1n; }
  return { coef: Q(k, r.d), rad: n };
}

function sqrtValue(v: Value): Value {
  if (v.kind === 'exact') {
    if (sign(v.q) < 0) throw new ScienceDomainError('not-real', 'The square root of a negative number is not a real number.');
    const s = simplifySqrt(v.q);
    return s.rad === 1n ? exact(s.coef) : { kind: 'surd', coef: s.coef, rad: s.rad };
  }
  const x = toNum(v);
  if (x < 0) throw new ScienceDomainError('not-real', 'The square root of a negative number is not a real number.');
  return approx(Math.sqrt(x));
}

export function toNum(v: Value): number {
  if (v.kind === 'exact') return toNumber(v.q);
  if (v.kind === 'surd') return toNumber(v.coef) * Math.sqrt(Number(v.rad));
  return v.x;
}

function normSurd(coef: Rational, rad: bigint): Value {
  if (isZero(coef)) return exact(ZERO);
  if (rad === 1n) return exact(coef);
  return { kind: 'surd', coef, rad };
}

export function vadd(a: Value, b: Value): Value {
  if (a.kind === 'exact' && b.kind === 'exact') return exact(qadd(a.q, b.q));
  if (a.kind === 'surd' && b.kind === 'surd' && a.rad === b.rad) return normSurd(qadd(a.coef, b.coef), a.rad);
  if (a.kind === 'exact' && isZero(a.q)) return b;
  if (b.kind === 'exact' && isZero(b.q)) return a;
  return approx(toNum(a) + toNum(b));
}
export function vneg(a: Value): Value {
  if (a.kind === 'exact') return exact(qneg(a.q));
  if (a.kind === 'surd') return { kind: 'surd', coef: qneg(a.coef), rad: a.rad };
  return approx(-a.x);
}
export function vsub(a: Value, b: Value): Value { return vadd(a, vneg(b)); }
export function vmul(a: Value, b: Value): Value {
  if (a.kind === 'exact' && b.kind === 'exact') return exact(qmul(a.q, b.q));
  if (a.kind === 'exact' && b.kind === 'surd') return normSurd(qmul(a.q, b.coef), b.rad);
  if (a.kind === 'surd' && b.kind === 'exact') return normSurd(qmul(a.coef, b.q), a.rad);
  if (a.kind === 'surd' && b.kind === 'surd') {
    const s = simplifySqrt(Q(a.rad * b.rad));
    return normSurd(qmul(qmul(a.coef, b.coef), s.coef), s.rad);
  }
  return approx(toNum(a) * toNum(b));
}
export function vdiv(a: Value, b: Value): Value {
  if (isZeroValue(b)) throw new ScienceDomainError('division-by-zero', 'Division by zero is undefined.');
  if (b.kind === 'exact') {
    if (a.kind === 'exact') return exact(qdiv(a.q, b.q));
    if (a.kind === 'surd') return normSurd(qdiv(a.coef, b.q), a.rad);
  }
  if (b.kind === 'surd' && (a.kind === 'exact' || a.kind === 'surd')) {
    // a / (c·√r) = a·√r / (c·r)
    return vmul(a, normSurd(qdiv(ONE, qmul(b.coef, Q(b.rad))), b.rad));
  }
  return approx(toNum(a) / toNum(b));
}
function isZeroValue(v: Value): boolean { return v.kind === 'exact' ? isZero(v.q) : v.kind === 'surd' ? isZero(v.coef) : v.x === 0; }

/** The exact integer d-th root of n ≥ 0, or null when n is not a perfect d-th power. */
function intRoot(n: bigint, d: number): bigint | null {
  if (n < 0n || n > 2n ** 52n) return null;
  if (n === 0n || n === 1n) return n;
  const guess = Math.round(Number(n) ** (1 / d));
  for (const c of [guess - 1, guess, guess + 1]) if (c >= 0 && BigInt(c) ** BigInt(d) === n) return BigInt(c);
  return null;
}

export function vpow(base: Value, e: Value): Value {
  const b0 = isZeroValue(base);
  if (e.kind === 'exact') {
    if (b0 && sign(e.q) === 0) throw new ScienceDomainError('indeterminate', '0⁰ is indeterminate (undefined).');
    if (b0 && sign(e.q) < 0) throw new ScienceDomainError('division-by-zero', 'Zero raised to a negative power is undefined (division by zero).');
    if (isInteger(e.q)) {
      if (e.q.n > BigInt(LIMITS.maxExponent) || e.q.n < -BigInt(LIMITS.maxExponent)) throw new LimitError('maxExponent', 'The exponent is larger than the supported limit.');
      const k = Number(e.q.n);
      if (base.kind === 'exact') return exact(qpow(base.q, k));
      if (base.kind === 'surd') {
        // (c√r)^k = c^k · r^(k/2)
        const ck = qpow(base.coef, k);
        const rHalf = qpow(Q(base.rad), Math.trunc(k / 2));
        return k % 2 === 0 ? exact(qmul(ck, rHalf)) : vmul(exact(qmul(ck, rHalf)), { kind: 'surd', coef: ONE, rad: base.rad });
      }
    } else if (e.q.d === 2n && base.kind === 'exact') {
      return vpow(sqrtValue(base), exact(Q(e.q.n)));
    } else if (base.kind === 'exact' && e.q.d <= 12n) {
      // Exact rational root of a perfect power (R9-M05): 8^(1/3) = 2, 27^(2/3) = 9, (8/27)^(1/3) = 2/3.
      const d = Number(e.q.d);
      const rn = intRoot(base.q.n < 0n ? -base.q.n : base.q.n, d); const rd = intRoot(base.q.d, d);
      // A negative base keeps the existing convention: a fractional power of a negative number is not real here.
      if (rn !== null && rd !== null && base.q.n >= 0n) return vpow(exact(Q(rn, rd)), exact(Q(e.q.n)));
    }
  }
  const x = toNum(base);
  const y = toNum(e);
  if (x < 0 && !(e.kind === 'exact' && isInteger(e.q))) {
    throw new ScienceDomainError('not-real', 'A negative number raised to a fractional power is not a real number here.');
  }
  return approx(Math.pow(x, y));
}

// ---------- trigonometry ----------

const SPECIAL_SIN: ReadonlyMap<number, Value> = new Map<number, Value>([
  [0, exact(ZERO)], [30, exact(Q(1n, 2n))], [45, { kind: 'surd', coef: Q(1n, 2n), rad: 2n }],
  [60, { kind: 'surd', coef: Q(1n, 2n), rad: 3n }], [90, exact(ONE)],
]);

function sinDegrees(a: Rational): Value | null {
  if (!isInteger(a)) return null;
  let d = Number(((a.n % 360n) + 360n) % 360n);
  let negative = false;
  if (d > 180) { d -= 180; negative = true; }
  const ref = d > 90 ? 180 - d : d;
  const v = SPECIAL_SIN.get(ref);
  if (v === undefined) return null;
  return negative ? vneg(v) : v;
}

/** If n is structurally k·π (k rational), returns k. */
function piMultiple(n: Node): Rational | null {
  if (n.t === 'const' && n.name === 'pi') return ONE;
  if (n.t === 'neg') { const k = piMultiple(n.a); return k === null ? null : qneg(k); }
  if (n.t === 'bin' && n.op === '*') {
    if (n.a.t === 'num') { const k = piMultiple(n.b); return k === null ? null : qmul(n.a.v, k); }
    if (n.b.t === 'num') { const k = piMultiple(n.a); return k === null ? null : qmul(n.b.v, k); }
  }
  if (n.t === 'bin' && n.op === '/' && n.b.t === 'num' && !isZero(n.b.v)) {
    const k = piMultiple(n.a);
    return k === null ? null : qdiv(k, n.b.v);
  }
  return null;
}

function trig(name: 'sin' | 'cos' | 'tan', arg: Node, ctx: EvalContext): Value {
  let degrees: Rational | null = null;
  let radians: number;
  if (arg.t === 'deg') {
    const v = ev(arg.a, ctx, 0);
    if (v.kind === 'exact') degrees = v.q;
    radians = toNum(v) * Math.PI / 180;
  } else {
    const k = piMultiple(arg);
    if (k !== null) degrees = qmul(k, Q(180n));
    const v = ev(arg, ctx, 0);
    if (k === null && !(v.kind === 'exact' && isZero(v.q))) ctx.notices?.add('Angles without a degree sign (°) are interpreted in radians.');
    if (v.kind === 'exact' && isZero(v.q)) degrees = ZERO;
    radians = toNum(v);
  }
  if (degrees !== null) {
    const s = sinDegrees(degrees);
    const c = sinDegrees(qadd(degrees, Q(90n)));
    if (s !== null && c !== null) {
      if (name === 'sin') return s;
      if (name === 'cos') return c;
      if (isZeroValue(c)) throw new ScienceDomainError('undefined-tangent', `tan is undefined at ${formatRational(degrees)}° (cos = 0).`);
      return vdiv(s, c);
    }
  }
  ctx.notices?.add('Trigonometric values for non-special angles are decimal approximations.');
  if (name === 'tan' && Math.abs(Math.cos(radians)) < 1e-12) throw new ScienceDomainError('undefined-tangent', 'tan is undefined where cos = 0.');
  return approx(name === 'sin' ? Math.sin(radians) : name === 'cos' ? Math.cos(radians) : Math.tan(radians));
}

// ---------- evaluation ----------

const MAX_CALL_DEPTH = 8;

function ev(n: Node, ctx: EvalContext, calls: number): Value {
  ctx.budget.spend();
  switch (n.t) {
    case 'num': return exact(n.v);
    case 'var': {
      const v = ctx.vars?.get(n.name);
      if (v === undefined) throw new UnsupportedError('unsupported', `The value of ${n.name} is not known.`);
      return v;
    }
    case 'const':
      ctx.notices?.add(n.name === 'pi' ? 'π is irrational: the decimal value shown is an approximation.' : 'e is irrational: the decimal value shown is an approximation.');
      return approx(n.name === 'pi' ? Math.PI : Math.E);
    case 'neg': return vneg(ev(n.a, ctx, calls));
    case 'pct': return vdiv(ev(n.a, ctx, calls), exact(Q(100n)));
    case 'deg': return ev(n.a, ctx, calls);
    case 'bin': {
      const a = ev(n.a, ctx, calls);
      const b = ev(n.b, ctx, calls);
      switch (n.op) {
        case '+': return vadd(a, b);
        case '-': return vsub(a, b);
        case '*': return vmul(a, b);
        case '/': return vdiv(a, b);
        case '^': return vpow(a, b);
      }
    }
    // falls through (unreachable)
    case 'call': {
      if (n.t !== 'call') break;
      const f = ctx.functions?.get(n.name);
      if (f === undefined) throw new UnsupportedError('unsupported', `The function ${n.name} is not defined.`);
      if (calls >= MAX_CALL_DEPTH) throw new LimitError('maxDepth', 'Function definitions are nested too deeply.');
      const arg = ev(n.a, ctx, calls);
      const vars = new Map(ctx.vars ?? []);
      vars.set(f.param, arg);
      return ev(f.body, { ...ctx, vars }, calls + 1);
    }
    case 'fn': {
      if (n.name === 'sin' || n.name === 'cos' || n.name === 'tan') return trig(n.name, n.a, ctx);
      const a = ev(n.a, ctx, calls);
      switch (n.name) {
        case 'sqrt': return sqrtValue(a);
        case 'abs': return a.kind === 'exact' ? exact(sign(a.q) < 0 ? qneg(a.q) : a.q) : a.kind === 'surd' ? normSurd(sign(a.coef) < 0 ? qneg(a.coef) : a.coef, a.rad) : approx(Math.abs(a.x));
        case 'ln': {
          const x = toNum(a);
          if (x <= 0) throw new ScienceDomainError('log-domain', 'The logarithm is only defined for positive numbers.');
          if (a.kind === 'exact' && eq(a.q, ONE)) return exact(ZERO);
          // R9-M05 adjacent: ln(e) = 1 and ln(e^k) = k exactly, for an exact rational k.
          if (n.a.t === 'const' && n.a.name === 'e') return exact(ONE);
          if (n.a.t === 'bin' && n.a.op === '^' && n.a.a.t === 'const' && n.a.a.name === 'e') {
            const k = ev(n.a.b, ctx, calls);
            if (k.kind === 'exact') return exact(k.q);
          }
          ctx.notices?.add('Logarithm values are decimal approximations unless exact.');
          return approx(Math.log(x));
        }
        case 'log': {
          const x = toNum(a);
          if (x <= 0) throw new ScienceDomainError('log-domain', 'The logarithm is only defined for positive numbers.');
          if (a.kind === 'exact') {
            for (let k = -LIMITS.maxExponent; k <= LIMITS.maxExponent; k++) if (eq(a.q, qpow(Q(10n), k))) return exact(Q(BigInt(k)));
          }
          ctx.notices?.add('Logarithm values are decimal approximations unless exact.');
          return approx(Math.log10(x));
        }
        case 'asin': case 'acos': case 'atan': {
          const x = toNum(a);
          if (n.name !== 'atan' && (x < -1 || x > 1)) throw new ScienceDomainError('inverse-trig-domain', `${n.name} is only defined for values from -1 to 1.`);
          const r = n.name === 'asin' ? Math.asin(x) : n.name === 'acos' ? Math.acos(x) : Math.atan(x);
          ctx.notices?.add(`Inverse trigonometric results are in radians (${n.name}(${formatValue(a)}) ≈ ${roundTo(r * 180 / Math.PI, 6)}°).`);
          return approx(r);
        }
      }
    }
  }
  throw new UnsupportedError('unsupported', 'This expression is not supported.');
}

export function evaluate(n: Node, ctx: EvalContext): Value { return ev(n, ctx, 0); }

function roundTo(x: number, sig: number): string { return Number(x.toPrecision(sig)).toString(); }

/** "7", "5/6", "2√3", "√2/2", "≈ 6.28319". */
export function formatValue(v: Value): string {
  if (v.kind === 'exact') return formatRational(v.q);
  if (v.kind === 'approx') return `≈ ${roundTo(v.x, 10)}`;
  const negative = sign(v.coef) < 0;
  const c = negative ? qneg(v.coef) : v.coef;
  const num = c.n === 1n ? `√${v.rad}` : `${c.n}√${v.rad}`;
  return `${negative ? '-' : ''}${num}${c.d === 1n ? '' : `/${c.d}`}`;
}

/** A decimal approximation of any value, for display beside exact results. */
export function approximate(v: Value, sig = 6): string { return roundTo(toNum(v), sig); }

export function valueEquals(a: Value, b: Value, relTol = 1e-9): boolean {
  if (a.kind === 'exact' && b.kind === 'exact') return eq(a.q, b.q);
  if (a.kind === 'surd' && b.kind === 'surd') return a.rad === b.rad && eq(a.coef, b.coef);
  const x = toNum(a); const y = toNum(b);
  return Math.abs(x - y) <= relTol * Math.max(1, Math.abs(x), Math.abs(y));
}

// ---------- step-by-step arithmetic ----------

export interface ArithmeticStep { readonly text: string; readonly result: string }

function literal(q: Rational): Node {
  const abs = sign(q) < 0 ? qneg(q) : q;
  const num: Node = { t: 'num', v: abs, text: formatRational(abs) };
  return sign(q) < 0 ? { t: 'neg', a: num } : num;
}
function literalValue(n: Node): Rational | null {
  if (n.t === 'num') return n.v;
  if (n.t === 'neg' && n.a.t === 'num') return qneg(n.a.v);
  return null;
}
function nodePrec(n: Node): number {
  if (n.t === 'bin') return n.op === '+' || n.op === '-' ? 1 : n.op === '^' ? 4 : 2;
  return n.t === 'neg' ? 3 : 5;
}
function minPrec(parent: Node, side: 'a' | 'b'): number {
  if (parent.t === 'neg' || parent.t === 'pct' || parent.t === 'deg') return 5;
  if (parent.t !== 'bin') return 99; // function arguments are always bracketed
  switch (parent.op) {
    case '+': case '-': return side === 'a' ? 1 : 2;
    case '*': return side === 'a' ? 2 : 3;
    case '/': return side === 'a' ? 2 : 4;
    case '^': return 5;
  }
}
const OP_WORD: Readonly<Record<string, string>> = { '+': 'Add', '-': 'Subtract', '*': 'Multiply', '/': 'Divide', '^': 'Evaluate the power' };

interface Reduction { readonly node: Node; readonly text: string }

function reduceOnce(n: Node, inBrackets: boolean, hasAddSub: boolean, ctx: EvalContext): Reduction | null {
  if (literalValue(n) !== null) return null;
  const kids: ('a' | 'b')[] = n.t === 'bin' ? ['a', 'b'] : 'a' in n ? ['a'] : [];
  for (const side of kids) {
    const child = (n as Record<string, unknown>)[side] as Node;
    const r = reduceOnce(child, inBrackets || nodePrec(child) < minPrec(n, side), hasAddSub, ctx);
    if (r !== null) return { node: { ...n, [side]: r.node } as Node, text: r.text };
  }
  if (!kids.every((s) => literalValue((n as Record<string, unknown>)[s] as Node) !== null)) return null;
  const v = evaluate(n, ctx);
  if (v.kind !== 'exact') return null;
  let shown = `${printNode(n)} = ${formatRational(v.q)}`;
  let why: string;
  // R3: adding or subtracting fractions shows the common denominator ("3/4 + 1/6 = 9/12 + 2/12 = 11/12").
  // R5: only whole numbers and written fractions; decimals are not rewritten as fractions.
  const written = (x: Node) => x.t === 'num' && /^\d+(?:\/\d+)?$/.test(x.text);
  const common = n.t === 'bin' && (n.op === '+' || n.op === '-') && n.a.t === 'num' && n.b.t === 'num' && written(n.a) && written(n.b) && n.a.v.d !== n.b.v.d ? commonDenominator(n.a.v, n.b.v) : null;
  if (common !== null && n.t === 'bin' && n.a.t === 'num' && n.b.t === 'num') {
    shown = `${printNode(n)} = ${common.a} ${n.op} ${common.b} = ${formatRational(v.q)}`;
    const whole = !n.a.text.includes('/') ? n.a.text : !n.b.text.includes('/') ? n.b.text : null;
    const how = whole === null ? `Rewrite both fractions over the common denominator ${common.d}` : `Write ${whole} as a fraction with denominator ${common.d}`;
    why = `${inBrackets ? 'Work inside the brackets first. ' : ''}${how}, then ${n.op === '+' ? 'add' : 'subtract'} the numerators.`;
  } else if (inBrackets) why = 'Work inside the brackets first.';
  else if (n.t === 'bin' && n.op === '^') why = 'Exponents come before multiplication, division, addition and subtraction.';
  else if (n.t === 'bin' && (n.op === '*' || n.op === '/')) why = hasAddSub ? 'Multiplication and division come before addition and subtraction (left to right).' : 'Multiply and divide from left to right.';
  else if (n.t === 'bin') why = 'Add and subtract from left to right.';
  else if (n.t === 'fn' && n.name === 'sqrt') why = 'Evaluate the square root.';
  else if (n.t === 'pct') why = 'A percentage means "out of 100".';
  else why = 'Evaluate.';
  const verb = n.t === 'bin' ? `${OP_WORD[n.op]}: ` : '';
  return { node: literal(v.q), text: `${verb}${shown}. ${why}` };
}

/** Both fractions written over their lowest common denominator, unsimplified ("9/12", "2/12"). */
function commonDenominator(a: Rational, b: Rational): { a: string; b: string; d: bigint } {
  let x = a.d; let y = b.d;
  while (y !== 0n) [x, y] = [y, x % y];
  const d = (a.d / x) * b.d;
  return { a: `${a.n * (d / a.d)}/${d}`, b: `${b.n * (d / b.d)}/${d}`, d };
}

function containsAddSub(n: Node): boolean {
  if (n.t === 'bin') return n.op === '+' || n.op === '-' || containsAddSub(n.a) || containsAddSub(n.b);
  return false;
}

/** Order-of-operations steps for an exact numerical expression. Stops (returns what it has) at the first non-exact value. */
export function arithmeticSteps(n: Node, budget: Budget): ArithmeticStep[] {
  const steps: ArithmeticStep[] = [];
  let cur = n;
  const ctx: EvalContext = { budget };
  for (let guard = 0; literalValue(cur) === null && steps.length < LIMITS.maxSteps && guard < 4 * LIMITS.maxSteps; guard++) {
    const r = reduceOnce(cur, false, containsAddSub(cur), ctx);
    if (r === null) break;
    const before = printNode(cur);
    cur = r.node;
    // R3: a written fraction becoming a number ("Divide: 3/4 = 3/4") changes nothing on the page.
    if (printNode(cur) === before) continue;
    steps.push({ text: r.text, result: printNode(cur) });
  }
  return steps;
}

/** The value a student gets by ignoring precedence and working strictly left to right (null if not applicable). */
export function leftToRightValue(n: Node): Rational | null {
  const seq: (Node | string)[] = [];
  const flatten = (x: Node, min: number): void => {
    if (x.t === 'bin' && x.op !== '^' && nodePrec(x) >= min) {
      flatten(x.a, minPrec(x, 'a'));
      seq.push(x.op);
      flatten(x.b, minPrec(x, 'b'));
    } else seq.push(x);
  };
  flatten(n, 0);
  try {
    const budget = { spend() {}, remaining: Infinity } as unknown as Budget;
    const val = (x: Node | string): Rational | null => {
      if (typeof x === 'string') return null;
      const v = evaluate(x, { budget });
      return v.kind === 'exact' ? v.q : null;
    };
    let acc = val(seq[0]!);
    for (let i = 1; i + 1 < seq.length && acc !== null; i += 2) {
      const b = val(seq[i + 1]!);
      if (b === null) return null;
      const op = seq[i] as string;
      acc = op === '+' ? qadd(acc, b) : op === '-' ? qsub(acc, b) : op === '*' ? qmul(acc, b) : qdiv(acc, b);
    }
    return acc;
  } catch {
    return null;
  }
}

/** Convert a JavaScript number result back into an exact value when it is an exact decimal. */
export function valueFromNumber(x: number): Value { return exact(fromNumber(x)); }
