// Agent 5 (I4) reference fixture for package P5 and owner decision D6: verification kinds.
// Test-only specification aid.

/** What was actually checked. Several may apply to one result. */
export type CheckKind =
  | 'exact-arithmetic'       // deterministic exact arithmetic (integers, rationals) recomputed
  | 'independent-symbolic'   // an independent symbolic method agrees (e.g. substitution back, second algorithm)
  | 'numerical-consistency'  // selected numeric samples agree; NOT a proof
  | 'domain'                 // domain/validity conditions checked (division by zero, log of negative …)
  | 'units'                  // dimensional analysis passed
  | 'approximate';           // the result itself is a floating-point approximation

export interface Check { readonly kind: CheckKind; readonly passed: boolean; readonly detail?: string }

export type VerificationLabel =
  | 'verified-exact'          // exact deterministic arithmetic, all applicable checks passed
  | 'verified-symbolic'       // independent symbolic verification, all applicable checks passed
  | 'numerically-consistent'  // only numeric agreement: never called "verified"
  | 'approximate'             // approximate result, checks passed
  | 'failed'                  // some check failed
  | 'unverified';             // nothing checked

export interface Verification { readonly label: VerificationLabel; readonly checks: readonly Check[]; readonly fullyVerified: boolean }

export function verificationOf(checks: readonly Check[]): Verification {
  const has = (k: CheckKind) => checks.some((c) => c.kind === k && c.passed);
  if (checks.length === 0) return { label: 'unverified', checks, fullyVerified: false };
  if (checks.some((c) => !c.passed)) return { label: 'failed', checks, fullyVerified: false };
  let label: VerificationLabel;
  if (has('approximate')) label = 'approximate';
  else if (has('exact-arithmetic')) label = 'verified-exact';
  else if (has('independent-symbolic')) label = 'verified-symbolic';
  else if (has('numerical-consistency')) label = 'numerically-consistent';
  else label = 'unverified'; // domain or unit checks alone do not verify a value
  return { label, checks, fullyVerified: label === 'verified-exact' || label === 'verified-symbolic' };
}

/** The student's work is judged separately from the engine's result (fixes the D-18 ambiguity). */
export interface StudentWorkCheck { readonly correct: boolean; readonly firstErrorLine?: number }

/** Exact rational arithmetic used by the reference: a/b + c/d etc. with bigint. */
export interface Rational { readonly n: bigint; readonly d: bigint }
const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b));
export function rat(n: bigint, d: bigint = 1n): Rational {
  if (d === 0n) throw new RangeError('division by zero');
  const s = d < 0n ? -1n : 1n; const g = gcd(n, d) || 1n;
  return { n: (s * n) / g, d: (s * d) / g };
}
export const add = (a: Rational, b: Rational) => rat(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Rational, b: Rational) => rat(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Rational, b: Rational) => rat(a.n * b.n, a.d * b.d);
export const div = (a: Rational, b: Rational) => rat(a.n * b.d, a.d * b.n);
export const show = (r: Rational) => (r.d === 1n ? `${r.n}` : `${r.n}/${r.d}`);

/**
 * Evaluates `a op b op c …` with + - * / over integers and simple fractions `p/q` as written,
 * with standard precedence. A single trailing '=' is accepted (F12 / D-07) and only marks the
 * request as an evaluation; it never activates anything by itself.
 */
export function evaluateExact(input: string): { readonly value: Rational; readonly trailingEquals: boolean } | { readonly error: string } {
  let s = input.replace(/\s+/g, '');
  let trailingEquals = false;
  if (s.endsWith('=')) { trailingEquals = true; s = s.slice(0, -1); }
  if (s.length === 0 || s.includes('=')) return { error: 'not an expression' };
  const tokens = s.match(/\d+|[-+*/×÷]/g);
  if (tokens === null || tokens.join('') !== s) return { error: 'unsupported characters' };
  const nums: Rational[] = []; const ops: string[] = [];
  const prec = (o: string) => (o === '+' || o === '-' ? 1 : 2);
  const apply = () => {
    const b = nums.pop()!; const a = nums.pop()!; const o = ops.pop()!;
    nums.push(o === '+' ? add(a, b) : o === '-' ? sub(a, b) : o === '*' || o === '×' ? mul(a, b) : div(a, b));
  };
  let expectNum = true;
  try {
    for (const t of tokens) {
      if (/^\d+$/.test(t)) { if (!expectNum) return { error: 'syntax' }; nums.push(rat(BigInt(t))); expectNum = false; continue; }
      if (expectNum) return { error: 'syntax' };
      while (ops.length > 0 && prec(ops[ops.length - 1]!) >= prec(t)) apply();
      ops.push(t); expectNum = true;
    }
    if (expectNum) return { error: 'expression ends unexpectedly' };
    while (ops.length > 0) apply();
  } catch (e) { return { error: (e as Error).message }; }
  return { value: nums[0]!, trailingEquals };
}
