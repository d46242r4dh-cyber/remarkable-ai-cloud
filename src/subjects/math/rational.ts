// Agent 3: exact rational numbers on BigInt with magnitude limits. Pure; no eval.
import { LIMITS, LimitError, ScienceDomainError } from './shared/limits.ts';

export interface Rational { readonly n: bigint; readonly d: bigint }

function abs(x: bigint): bigint { return x < 0n ? -x : x; }
function gcd(a: bigint, b: bigint): bigint {
  a = abs(a); b = abs(b);
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}
function digits(x: bigint): number { return abs(x).toString().length; }

/** Construct a normalized rational (lowest terms, positive denominator). */
export function Q(n: bigint, d: bigint = 1n): Rational {
  if (d === 0n) throw new ScienceDomainError('division-by-zero', 'Division by zero is undefined.');
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d);
  const r = g > 1n ? { n: n / g, d: d / g } : { n, d };
  if (digits(r.n) > LIMITS.maxDigits || digits(r.d) > LIMITS.maxDigits) {
    throw new LimitError('maxDigits', 'A number in this calculation is larger than the safety limit allows.');
  }
  return Object.freeze(r);
}

export const ZERO = Q(0n);
export const ONE = Q(1n);

export function fromInt(n: number): Rational {
  if (!Number.isSafeInteger(n)) throw new LimitError('maxDigits', 'Integer outside the supported range.');
  return Q(BigInt(n));
}
export function add(a: Rational, b: Rational): Rational { return Q(a.n * b.d + b.n * a.d, a.d * b.d); }
export function sub(a: Rational, b: Rational): Rational { return Q(a.n * b.d - b.n * a.d, a.d * b.d); }
export function mul(a: Rational, b: Rational): Rational { return Q(a.n * b.n, a.d * b.d); }
export function div(a: Rational, b: Rational): Rational {
  if (b.n === 0n) throw new ScienceDomainError('division-by-zero', 'Division by zero is undefined.');
  return Q(a.n * b.d, a.d * b.n);
}
export function neg(a: Rational): Rational { return Q(-a.n, a.d); }
export function isZero(a: Rational): boolean { return a.n === 0n; }
export function isInteger(a: Rational): boolean { return a.d === 1n; }
export function sign(a: Rational): -1 | 0 | 1 { return a.n < 0n ? -1 : a.n > 0n ? 1 : 0; }
export function cmp(a: Rational, b: Rational): -1 | 0 | 1 { return sign(sub(a, b)); }
export function eq(a: Rational, b: Rational): boolean { return a.n === b.n && a.d === b.d; }
export function absQ(a: Rational): Rational { return a.n < 0n ? neg(a) : a; }

/** Integer power with a bounded exponent. */
export function pow(a: Rational, e: number): Rational {
  if (!Number.isInteger(e) || Math.abs(e) > LIMITS.maxExponent) {
    throw new LimitError('maxExponent', `Exponents larger than ${LIMITS.maxExponent} are outside the supported range.`);
  }
  if (e < 0) {
    if (a.n === 0n) throw new ScienceDomainError('division-by-zero', 'Zero raised to a negative power is undefined (division by zero).');
    return pow(Q(a.d, a.n), -e);
  }
  // Estimate size before computing to avoid huge intermediate BigInts.
  if (Math.max(digits(a.n), digits(a.d)) * e > LIMITS.maxDigits + 2) {
    throw new LimitError('maxDigits', 'The result of this power is larger than the safety limit allows.');
  }
  return Q(a.n ** BigInt(e), a.d ** BigInt(e));
}

export function toNumber(a: Rational): number { return Number(a.n) / Number(a.d); }

/** Exact rational from a decimal string such as "-12.75" or "3". */
export function fromDecimalString(s: string): Rational {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (m === null) throw new ScienceDomainError('not-a-number', 'Not a decimal number.');
  const frac = m[3] ?? '';
  if (m[2]!.length + frac.length > LIMITS.maxDigits) throw new LimitError('maxDigits', 'Number has too many digits.');
  const n = BigInt(m[2]! + frac) * (m[1] === '-' ? -1n : 1n);
  return Q(n, 10n ** BigInt(frac.length));
}

/** Exact rational from a finite JavaScript number (via its shortest decimal form). */
export function fromNumber(x: number): Rational {
  if (!Number.isFinite(x)) throw new ScienceDomainError('not-finite', 'Not a finite number.');
  const s = x.toString();
  if (/e/i.test(s)) {
    const [mant, ex] = s.split(/e/i) as [string, string];
    const base = fromDecimalString(mant.replace('+', ''));
    return mul(base, pow(Q(10n), Number(ex)));
  }
  return fromDecimalString(s);
}

/** "3", "-5/6". */
export function formatRational(a: Rational): string {
  return a.d === 1n ? a.n.toString() : `${a.n}/${a.d}`;
}

/** True when the decimal expansion terminates (denominator only has factors 2 and 5). */
export function terminates(a: Rational): boolean {
  let d = a.d;
  while (d % 2n === 0n) d /= 2n;
  while (d % 5n === 0n) d /= 5n;
  return d === 1n;
}

/** Decimal string; exact when the expansion terminates within maxPlaces, otherwise truncated and marked with "…". */
export function toDecimalString(a: Rational, maxPlaces = 12): string {
  const negative = a.n < 0n;
  let n = abs(a.n);
  const intPart = n / a.d;
  n %= a.d;
  let out = intPart.toString();
  if (n !== 0n) {
    let frac = '';
    let places = 0;
    while (n !== 0n && places < maxPlaces) { n *= 10n; frac += (n / a.d).toString(); n %= a.d; places++; }
    out += `.${frac}${n !== 0n ? '…' : ''}`;
  }
  return (negative && out !== '0' ? '-' : '') + out;
}

/** Round half away from zero to `places` decimals, as a decimal string. */
export function roundDecimal(a: Rational, places: number): string {
  const f = 10n ** BigInt(places);
  const scaled = a.n * f;
  const q = scaled / a.d;
  const r = abs(scaled % a.d) * 2n;
  const rounded = r >= a.d ? q + (scaled < 0n ? -1n : 1n) : q;
  return toDecimalString(Q(rounded, f), places);
}
