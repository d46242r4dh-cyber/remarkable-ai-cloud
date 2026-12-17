// Agent 3: trigonometric equations and identity checks.
// Equations: polynomial equations in one of sin/cos/tan of a single linear argument (with the
// Pythagorean substitution when sin and cos both appear), solved on a stated interval in degrees
// or radians; exact special angles where possible; every solution substituted back and the
// interval scanned for missed roots. Identities: numerical evidence at many points, or a
// definite counterexample. A numerical check is labelled as evidence, never as a proof.
import { UnsupportedError, ScienceDomainError } from '../shared/limits.ts';
import type { Budget } from '../shared/limits.ts';
import { baseResult } from '../shared/result.ts';
import type { ScientificResult, Step } from '../shared/result.ts';
import { validateGraph } from '../shared/graphs.ts';
import type { GraphData } from '../shared/graphs.ts';
import type { Node } from '../parser.ts';
import { printNode } from '../parser.ts';
import { Q, formatRational, div, sub, isZero } from '../rational.ts';
import type { Rational } from '../rational.ts';
import { polyFromNode, polySub, polyAdd, polyMul, polyConst, polyVar, polyPow, variablesOf, printPoly, degreeIn } from '../polynomial.ts';
import type { Poly } from '../polynomial.ts';
import type { AdvancedCapability, AdvancedInput, ClaimValue } from './common.ts';
import { fnum, parseExpr, approx, concept, studentClaim, NO_SOLUTION, writtenTolerance } from './common.ts';
import { realRoots } from './algebra.ts';

type Mutable = ReturnType<typeof baseResult>;
type Trig = 'sin' | 'cos' | 'tan';
const TRIG = new Set<string>(['sin', 'cos', 'tan']);
const MAX_SOLUTIONS = 48;

// ---------- text ----------

/** sin^2 x → (sin(x))^2, sin 2x → sin(2x), sin2x → sin(2x). */
export function normalizeTrig(s: string): string {
  return s
    .replace(/\\(sin|cos|tan)\b/g, '$1')
    .replace(/(sin|cos|tan)\s*\^\s*\{?(\d)\}?\s*\(([^()]*)\)/g, '($1($3))^$2')
    .replace(/(sin|cos|tan)\s*\^\s*\{?(\d)\}?\s*(\d*\s*(?:[a-z]|θ|theta))\b/g, '($1($3))^$2')
    .replace(/(sin|cos|tan)\s+(\d+(?:\.\d+)?\s*(?:[a-z]|θ)\b)/g, '$1($2)')
    .replace(/(sin|cos|tan)(\d+(?:[a-z]|θ))\b/g, '$1($2)');
}

interface Interval { lo: number; hi: number; loIn: boolean; hiIn: boolean; degrees: boolean; stated: boolean; text: string }

const angleValue = (t: string) => { const n = parseExpr(t.replace(/°/g, '').replace(/2π|2pi/g, '2*pi')); return fnum(n, new Map()); };

function readInterval(text: string, degreesHint: boolean): Interval {
  const t = text.replace(/≤|<=|⩽/g, '≤').replace(/θ|theta/g, 'x');
  const a = /(-?\d*\s*(?:π|pi)(?:\s*\/\s*\d+)?|-?\d+(?:\.\d+)?\s*°?)\s*(≤|<)\s*[a-z]\s*(≤|<)\s*(-?\d*\s*(?:π|pi)(?:\s*\/\s*\d+)?|-?\d+(?:\.\d+)?\s*°?)/.exec(t);
  const b = /([[(])\s*(-?\d*\s*(?:π|pi)(?:\/\d+)?|-?\d+(?:\.\d+)?°?)\s*,\s*(-?\d*\s*(?:π|pi)(?:\/\d+)?|-?\d+(?:\.\d+)?°?)\s*([\])])/.exec(t);
  const c = /between\s+(-?\d*\s*(?:π|pi)|-?\d+(?:\.\d+)?\s*°?)\s+and\s+(-?\d*\s*(?:π|pi)|-?\d+(?:\.\d+)?\s*°?)/.exec(t);
  let lo: string; let hi: string; let loIn: boolean; let hiIn: boolean;
  if (a !== null) { lo = a[1]!; hi = a[4]!; loIn = a[2] === '≤'; hiIn = a[3] === '≤'; }
  else if (b !== null) { lo = b[2]!; hi = b[3]!; loIn = b[1] === '['; hiIn = b[4] === ']'; }
  else if (c !== null) { lo = c[1]!; hi = c[2]!; loIn = true; hiIn = true; }
  else {
    const radians = !degreesHint && /π|pi|radian/.test(text);
    return { lo: 0, hi: radians ? 2 * Math.PI : 360, loIn: true, hiIn: false, degrees: !radians, stated: false, text: radians ? '0 ≤ x < 2π' : '0° ≤ x < 360°' };
  }
  const radians = /π|pi/.test(lo + hi) || /radian/.test(text);
  const toNum = (s: string) => (radians ? angleValue(s.replace(/(\d)\s*(π|pi)/, '$1*pi')) : angleValue(s));
  const L = toNum(lo); const H = toNum(hi);
  if (!(Number.isFinite(L) && Number.isFinite(H)) || H <= L) throw new UnsupportedError('unsupported', 'The interval could not be read (it must be lower ≤ x ≤ upper).');
  const loD = radians ? (L * 180) / Math.PI : L; const hiD = radians ? (H * 180) / Math.PI : H;
  if (hiD - loD > 3600) throw new UnsupportedError('unsupported', 'Intervals wider than 10 full turns are not supported.');
  return { lo: L, hi: H, loIn, hiIn, degrees: !radians, stated: true, text: `${lo.trim()} ${loIn ? '≤' : '<'} x ${hiIn ? '≤' : '<'} ${hi.trim()}` };
}

// ---------- trees ----------

function trigCalls(n: Node, out: { name: Trig; arg: Node }[] = []): { name: Trig; arg: Node }[] {
  if (n.t === 'fn' && TRIG.has(n.name)) out.push({ name: n.name as Trig, arg: n.a });
  if (n.t === 'bin') { trigCalls(n.a, out); trigCalls(n.b, out); } else if ('a' in n && n.t !== 'num') trigCalls(n.a, out);
  if (out.length > 16) throw new UnsupportedError('unsupported', 'Too many trigonometric terms.');
  return out;
}

function varsIn(n: Node, out = new Set<string>()): Set<string> {
  if (n.t === 'var') out.add(n.name);
  if (n.t === 'bin') { varsIn(n.a, out); varsIn(n.b, out); } else if ('a' in n && n.t !== 'num') varsIn(n.a, out);
  return out;
}

/** Replace trig(arg) by placeholder variables. */
function replaceTrig(n: Node, map: ReadonlyMap<Trig, string>): Node {
  if (n.t === 'fn' && TRIG.has(n.name)) return { t: 'var', name: map.get(n.name as Trig)! };
  if (n.t === 'bin') return { ...n, a: replaceTrig(n.a, map), b: replaceTrig(n.b, map) };
  if (n.t === 'neg' || n.t === 'fn' || n.t === 'pct' || n.t === 'deg') return { ...n, a: replaceTrig(n.a, map) } as Node;
  return n;
}

/** Evaluate with trig in degrees (degree mode) or radians. */
function evalMode(n: Node, v: string, x: number, degrees: boolean): number {
  const toRad = (t: Node): Node => {
    if (t.t === 'fn' && TRIG.has(t.name)) return { t: 'fn', name: t.name, a: { t: 'bin', op: '*', a: toRad(t.a), b: { t: 'num', v: Q(1n, 180n), text: '1/180' } } } as Node;
    if (t.t === 'bin') return { ...t, a: toRad(t.a), b: toRad(t.b) };
    if (t.t === 'neg' || t.t === 'fn') return { ...t, a: toRad(t.a) } as Node;
    return t;
  };
  if (!degrees) return fnum(n, new Map([[v, x]]));
  // sin(a·π/180): multiply by π via a const node
  const withPi = (t: Node): Node => {
    if (t.t === 'fn' && TRIG.has(t.name)) return { t: 'fn', name: t.name, a: { t: 'bin', op: '*', a: { t: 'bin', op: '*', a: withPi(t.a), b: { t: 'const', name: 'pi' } }, b: { t: 'num', v: Q(1n, 180n), text: '1/180' } } } as Node;
    if (t.t === 'bin') return { ...t, a: withPi(t.a), b: withPi(t.b) };
    if (t.t === 'neg' || t.t === 'fn') return { ...t, a: withPi(t.a) } as Node;
    return t;
  };
  void toRad;
  return fnum(withPi(n), new Map([[v, x]]));
}

/** Small-denominator rational approximation (for exact angle arithmetic), or null. */
function rationalize(x: number, maxDen = 720): Rational | null {
  for (let d = 1; d <= maxDen; d++) { const n = Math.round(x * d); if (Math.abs(x * d - n) < 1e-9 * Math.max(1, Math.abs(x * d))) return Q(BigInt(n), BigInt(d)); }
  return null;
}

// ---------- equations ----------

interface Sol { x: number; deg: number; exact: Rational | null }

function fmtAngle(s: Sol, degrees: boolean): string {
  if (s.exact === null) return degrees ? `${approx(s.deg, 5)}°` : approx((s.deg * Math.PI) / 180, 5);
  if (degrees) return `${formatRational(s.exact)}°`;
  const r = div(s.exact, Q(180n));
  if (isZero(r)) return '0';
  const n = r.n; const d = r.d;
  const num = n === 1n ? 'π' : n === -1n ? '-π' : `${n}π`;
  return d === 1n ? num : `${num}/${d}`;
}

function baseAngles(name: Trig, u: number): number[] {
  if (name === 'tan') return [(Math.atan(u) * 180) / Math.PI];
  if (Math.abs(u) > 1 + 1e-12) return [];
  const uu = Math.max(-1, Math.min(1, u));
  return name === 'sin' ? [(Math.asin(uu) * 180) / Math.PI] : [(Math.acos(uu) * 180) / Math.PI];
}

/**
 * R3: the angles in a claim written ONLY as values of v: degrees ("30°, 150"), multiples of π
 * ("5π/6", "pi/6", "((5)/(6))pi"), or decimals; "no solutions" is the empty list. Anything else is
 * null, so the claim is reported as not checked, never guessed. Before, "5π/6" was read as the two
 * values 5 and π/6 (a correct answer marked wrong), and "x_1 = 30" as the values 1 and 30.
 */
export function angleClaimValues(claim: string, v: string, degrees: boolean): ClaimValue[] | null {
  const t = claim.trim().replace(/\.$/, '').replace(/(\d)\s*(?:degrees?|deg)\b/gi, '$1°').replace(/(\d|π|pi)\s*(?:radians?|rad)\b/gi, '$1');
  if (NO_SOLUTION.test(t)) return [];
  const name = `(?:${v === 'theta' ? 'θ|theta' : `${v}|θ|theta`})(?:_?\\{?\\d{1,2}\\}?)?\\s*[=≈]\\s*`;
  const out: ClaimValue[] = [];
  for (const part of t.split(/\s*(?:,|;|\bor\b|\band\b)\s*/i)) {
    const one = /^(-?)(\d+(?:\.\d+)?)?(?:\/(\d+))?(π|pi)?(?:\/(\d+))?(°)?$/i.exec(part.replace(new RegExp(`^${name}`, 'i'), '').replace(/[()\s]/g, ''));
    if (one === null) return null;
    const [, sign, a, b, pi, c, deg] = one;
    if ((a === undefined && pi === undefined) || (b !== undefined && c !== undefined) || (pi !== undefined && deg !== undefined) || (pi === undefined && c !== undefined)) return null;
    const scale = (pi === undefined ? 1 : Math.PI) / (b === undefined ? 1 : Number(b)) / (c === undefined ? 1 : Number(c));
    const x = (sign === '-' ? -1 : 1) * (a === undefined ? 1 : Number(a)) * scale;
    // Degrees to 1 d.p. or radians to 3 s.f. are the usual precision; a decimal written to fewer places is taken as rounded there.
    out.push({ x, tol: Math.max(degrees ? 0.051 : 0.0011, a === undefined ? 0 : writtenTolerance(a) * scale) });
  }
  return out.length > 0 && out.every((c) => Number.isFinite(c.x)) ? out : null;
}

function trigEquationTask(input: AdvancedInput, eqText: string, budget: Budget): ScientificResult | null {
  const degreesHint = eqText.includes('°') || /degree/.test(input.lower);
  const [lt, rt, ...rest] = eqText.split('=');
  if (rt === undefined || rest.length > 0) return null;
  const strip = (s: string) => (degreesHint ? s.replace(/°/g, '') : s);
  const L = parseExpr(strip(lt!)); const R = parseExpr(strip(rt));
  const calls = [...trigCalls(L), ...trigCalls(R)];
  if (calls.length === 0) return null;
  const vars = new Set([...varsIn(L), ...varsIn(R)]);
  if (vars.size !== 1) return vars.size === 0 ? null : (() => { throw new UnsupportedError('unsupported', 'Only trigonometric equations in one variable are supported.'); })();
  const v = [...vars][0]!;
  const argText = new Set(calls.map((c) => printNode(c.arg)));
  if (argText.size > 1) throw new UnsupportedError('unsupported', `Trigonometric functions of different arguments (${[...argText].join(', ')}) are not supported; rewrite with an identity (for example a double-angle formula) first.`);
  const arg = calls[0]!.arg;
  const interval = readInterval(input.text, degreesHint);
  const degrees = interval.degrees;
  // arg = k·v + c (c in the angle unit of the mode)
  const at = (x: number) => fnum(arg, new Map([[v, x]]));
  const c0 = at(0); const k = at(1) - c0;
  if (!Number.isFinite(c0) || Math.abs(at(2) - c0 - 2 * k) > 1e-9 || Math.abs(k) < 1e-12) throw new UnsupportedError('unsupported', 'The angle inside the trigonometric function must be linear in the variable (for example 2x + 30°).');
  const cDeg = degrees ? c0 : (c0 * 180) / Math.PI;
  const kQ = rationalize(k, 12); const cQ = rationalize(cDeg, 12);
  // Placeholders and polynomial in the trig values.
  const names = [...new Set(calls.map((c) => c.name))];
  const ph = new Map<Trig, string>(); const free = ['s', 'c', 't', 'u', 'w'].filter((p) => p !== v);
  for (const n of names) ph.set(n, free.shift()!);
  let P: Poly;
  let numericRoot: number | null = null;
  try { P = polySub(polyFromNode(replaceTrig(L, ph), budget), polyFromNode(replaceTrig(R, ph), budget)); } catch {
    // Constants such as √3/2: accept a single trig function appearing linearly, solved numerically.
    const G = (val: number) => { const m = new Map<string, number>([[ph.get(names[0]!)!, val]]); return fnum(replaceTrig(L, ph), m) - fnum(replaceTrig(R, ph), m); };
    const g0 = G(0); const g1 = G(1); const g2 = G(2);
    if (names.length !== 1 || ![g0, g1, g2].every(Number.isFinite) || Math.abs(g2 - 2 * g1 + g0) > 1e-9 || Math.abs(g1 - g0) < 1e-12) throw new UnsupportedError('unsupported', 'Only polynomial equations in sin, cos or tan (for example 2sin²x − sin x − 1 = 0) are supported.');
    numericRoot = -g0 / (g1 - g0);
    P = polyVar(ph.get(names[0]!)!);
  }
  if (variablesOf(P).includes(v)) throw new UnsupportedError('unsupported', `${v} appears outside the trigonometric functions; such equations need numerical methods and are not supported.`);
  const steps: Step[] = [];
  const argT = printNode(arg);
  let fn: Trig; let poly: Poly;
  const pv = variablesOf(P);
  if (pv.length === 0) return null;
  if (pv.length === 1) { fn = [...ph].find(([, p]) => p === pv[0])![0]; poly = P; }
  else {
    if (names.includes('tan')) throw new UnsupportedError('unsupported', 'Equations mixing tan with sin or cos are not supported; write tan as sin/cos first.');
    const s = ph.get('sin')!; const c = ph.get('cos')!;
    const evenIn = (w: string) => [...P.values()].every((t) => (t.mono.find(([x]) => x === w)?.[1] ?? 0) % 2 === 0);
    if (degreeIn(P, s) === 1 && degreeIn(P, c) === 1 && P.size === 2 && [...P.values()].every((t) => t.mono.length === 1)) {
      // a·sin + b·cos = 0  →  tan = −b/a
      const a = [...P.values()].find((t) => t.mono[0]![0] === s)!.c; const b = [...P.values()].find((t) => t.mono[0]![0] === c)!.c;
      steps.push({ text: `Divide both sides by cos(${argT}) (cos(${argT}) = 0 does not satisfy the equation here).`, math: `tan(${argT}) = ${formatRational(div(Q(-b.n, b.d), a))}` });
      fn = 'tan'; poly = polySub(polyVar('t'), polyConst(div(Q(-b.n, b.d), a)));
      ph.set('tan', 't');
    } else if (evenIn(s)) {
      steps.push({ text: `Use sin²(${argT}) = 1 − cos²(${argT}) to write everything in terms of cos(${argT}).`, math: '' });
      fn = 'cos'; poly = substituteSquare(P, s, c, budget);
    } else if (evenIn(c)) {
      steps.push({ text: `Use cos²(${argT}) = 1 − sin²(${argT}) to write everything in terms of sin(${argT}).`, math: '' });
      fn = 'sin'; poly = substituteSquare(P, c, s, budget);
    } else throw new UnsupportedError('unsupported', 'This combination of sin and cos cannot be reduced to one function with the supported identities.');
  }
  const u = ph.get(fn)!;
  if (degreeIn(poly, u) > 4) throw new UnsupportedError('unsupported', 'Polynomials of degree above 4 in a trigonometric function are not supported.');
  const fnT = `${fn}(${argT})`;
  const shown = printPoly(poly, [u]).replaceAll(u, fnT);
  steps.push(numericRoot !== null ? { text: `Rearrange for ${fnT}.`, math: `${fnT} = ${specialText(numericRoot) ?? approx(numericRoot)}` } : { text: degreeIn(poly, u) === 1 ? `Rearrange for ${fnT}.` : `Treat it as a polynomial equation in ${fnT}.`, math: `${shown} = 0` });
  const roots = numericRoot === null ? realRoots(poly, u, budget) : [{ x: numericRoot, text: specialText(numericRoot) ?? approx(numericRoot), exact: null }];
  if (roots.length === 0) steps.push({ text: `The polynomial in ${fnT} has no real roots.`, math: '' });
  const sols: Sol[] = [];
  const period = fn === 'tan' ? 180 : 360;
  const loD = degrees ? interval.lo : (interval.lo * 180) / Math.PI; const hiD = degrees ? interval.hi : (interval.hi * 180) / Math.PI;
  for (const r of roots) {
    if (fn !== 'tan' && Math.abs(r.x) > 1 + 1e-12) { steps.push({ text: `${fnT} = ${r.text} has no solution, because ${fn} always lies between −1 and 1.`, math: '' }); continue; }
    const alpha = baseAngles(fn, r.x)[0]!;
    const special = Math.abs(alpha / 15 - Math.round(alpha / 15)) < 1e-9;
    const alphaQ = special ? Q(BigInt(Math.round(alpha))) : null;
    const gen = fn === 'sin' ? [alpha, 180 - alpha] : fn === 'cos' ? [alpha, -alpha] : [alpha];
    steps.push({ text: `${fnT} = ${r.text}: the principal angle is ${special ? `${Math.round(alpha)}°` : `${approx(alpha, 5)}°`}${degrees ? '' : ` = ${fmtAngle({ x: 0, deg: alpha, exact: alphaQ }, false)}`}.`, math: `${argT} = ${gen.map((g) => `${special ? Math.round(g) : approx(g, 5)}°`).join(' or ')} + ${period}°n` });
    const thetaLo = Math.min(k * (degrees ? loD : interval.lo) + (degrees ? c0 : c0), k * (degrees ? hiD : interval.hi) + c0);
    const thetaHi = Math.max(k * (degrees ? loD : interval.lo) + c0, k * (degrees ? hiD : interval.hi) + c0);
    const tLoD = degrees ? thetaLo : (thetaLo * 180) / Math.PI; const tHiD = degrees ? thetaHi : (thetaHi * 180) / Math.PI;
    for (const g of gen) {
      for (let n = Math.floor((tLoD - g) / period) - 1; n <= Math.ceil((tHiD - g) / period) + 1; n++) {
        const thetaD = g + n * period;
        const kD = degrees ? k : k; // x-units: degrees → x in degrees; radians → x in radians
        const xDeg = degrees ? (thetaD - cDeg) / kD : (thetaD - cDeg) / kD; // in degrees either way (k is unitless)
        const xNative = degrees ? xDeg : (xDeg * Math.PI) / 180;
        const inLo = xNative > interval.lo + 1e-9 || (interval.loIn && Math.abs(xNative - interval.lo) < 1e-9);
        const inHi = xNative < interval.hi - 1e-9 || (interval.hiIn && Math.abs(xNative - interval.hi) < 1e-9);
        if (!(inLo && inHi)) continue;
        if (sols.some((s) => Math.abs(s.deg - xDeg) < 1e-7)) continue;
        const exact = alphaQ !== null && kQ !== null && cQ !== null ? div(sub(Q(BigInt(Math.round(thetaD))), cQ), kQ) : null;
        sols.push({ x: xNative, deg: xDeg, exact });
        if (sols.length > MAX_SOLUTIONS) throw new UnsupportedError('unsupported', 'The equation has too many solutions in this interval to list.');
      }
    }
  }
  sols.sort((a, b) => a.x - b.x);
  const g = (x: number) => evalMode(L, v, x, degrees) - evalMode(R, v, x, degrees);
  // Substitution check and a scan for missed sign changes.
  const subOk = sols.every((s) => Math.abs(g(s.x)) < 1e-7);
  let scanOk = true;
  const N = 3600; const step = (interval.hi - interval.lo) / N;
  for (let i = 0; i < N; i++) {
    const x0 = interval.lo + i * step; const x1 = x0 + step;
    const y0 = g(x0); const y1 = g(x1);
    if (Number.isFinite(y0) && Number.isFinite(y1) && y0 * y1 < 0 && Math.abs(y0 - y1) < 1) {
      if (!sols.some((s) => s.x >= x0 - step && s.x <= x1 + step)) scanOk = false;
    }
  }
  const vd = v === 'theta' ? 'θ' : v;
  const list = sols.map((s) => `${vd} = ${fmtAngle(s, degrees)}`);
  steps.push({ text: `Solve for ${vd} and keep the solutions in ${interval.text.replace(/\bx\b/, vd)}.`, math: list.length === 0 ? 'no solutions in the interval' : list.join(', '), checked: true });
  const r: Mutable = baseResult('mathematics', 'trigonometric-equation');
  r.interpretation = `Solve ${printNode(L)} = ${printNode(R)} for ${interval.text.replace(/\bx\b/, vd)}${degrees ? ' (degrees)' : ' (radians)'}`.replace(/theta/g, 'θ');
  r.steps = steps;
  r.answer = { text: list.length === 0 ? `no solutions for ${interval.text.replace(/\bx\b/, vd)}` : list.join(', '), approximate: sols.some((s) => s.exact === null) || undefined };
  r.verification = { method: 'Substitution and interval scan', passed: subOk && scanOk, detail: subOk && scanOk ? `every solution satisfies the equation and a scan of ${interval.text} found no others` : 'the scan of the interval disagrees with the solution list' };
  r.notices = interval.stated ? [] : [`No interval was given, so solutions in ${interval.text} are listed (${degrees ? 'degrees' : 'radians'}). State an interval if you need a different range.`];
  r.concepts = [concept('Trigonometric equation', 'Find the principal angle, then use symmetry (sin: 180° − α; cos: −α; tan: period 180°) and add whole periods to list every solution in the interval.'), concept('CAST / unit circle', 'The sign of sin, cos and tan in each quadrant tells you where the other solutions lie.')];
  r.hints = [`Rearrange to get ${fn}(…) on its own (or factor a quadratic in ${fn}).`, 'Find the principal angle, then the second angle from symmetry.', 'Add or subtract full periods to find every solution in the interval.'];
  r.examTips = ['If the angle is kx, widen the interval to k times its size before dividing by k.', 'Check the requested units (degrees or radians).'];
  r.graphs = trigGraph(L, R, v, interval, sols);
  // R3: the "Answer:" line, or else a last line written only as values of the variable, is the student's answer.
  const last = input.lines.length >= 2 ? input.lines[input.lines.length - 1]!.text.trim() : '';
  const claim = studentClaim(input.lines) ?? (last !== '' && angleClaimValues(last, v, degrees) !== null ? last : null);
  if (claim !== null) {
    const vals = angleClaimValues(claim, v, degrees);
    const ours = sols.map((s) => s.x);
    const missing = vals === null ? [] : ours.filter((x) => !vals.some((c) => Math.abs(c.x - x) <= c.tol));
    const extra = vals === null ? [] : vals.filter((c) => !ours.some((x) => Math.abs(c.x - x) <= c.tol));
    r.status = 'checked';
    r.work = vals === null ? { status: 'unverifiable', findings: [], checkedSteps: [{ line: claim, ok: null }] }
      : missing.length === 0 && extra.length === 0
      ? { status: 'correct', findings: [], checkedSteps: [{ line: claim, ok: true }] }
      : { status: 'incorrect', checkedSteps: [{ line: claim, ok: false }], findings: [{ kind: missing.length > 0 && extra.length === 0 ? 'missing-step' : 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue: missing.length > 0 && extra.length === 0 ? `${missing.length} solution${missing.length > 1 ? 's are' : ' is'} missing.` : 'Your list of solutions does not match.', why: missing.length > 0 ? 'Trigonometric equations usually have more than one solution in a full turn: use the symmetry of the graph and add whole periods.' : 'At least one of your values does not satisfy the equation in the given interval.', correction: r.answer.text, hint: 'Sketch the graph over the interval and count the intersections.' }] };
  }
  return Object.freeze(r);
}

const SPECIAL: readonly [number, string][] = [[0, '0'], [0.5, '1/2'], [Math.SQRT2 / 2, '√2/2'], [Math.sqrt(3) / 2, '√3/2'], [1, '1'], [Math.sqrt(3), '√3'], [Math.sqrt(3) / 3, '√3/3']];
function specialText(u: number): string | null {
  for (const [val, t] of SPECIAL) { if (Math.abs(u - val) < 1e-12) return t; if (val !== 0 && Math.abs(u + val) < 1e-12) return `-${t}`; }
  return null;
}

function substituteSquare(P: Poly, from: string, to: string, budget: Budget): Poly {
  let out: Poly = new Map();
  const one = polyConst(Q(1n));
  for (const t of P.values()) {
    let term: Poly = polyConst(t.c);
    for (const [w, e] of t.mono) {
      if (w === from) term = polyMul(term, polyPow(polySub(one, polyPow(polyVar(to), 2, budget)), e / 2, budget), budget);
      else term = polyMul(term, polyPow(polyVar(w), e, budget), budget);
    }
    out = polyAdd(out, term);
  }
  return out;
}

function trigGraph(L: Node, R: Node, v: string, iv: Interval, sols: readonly Sol[]): GraphData[] {
  try {
    const N = 181;
    const pts = (n: Node) => { const out: [number, number][] = []; for (let i = 0; i < N; i++) { const x = iv.lo + ((iv.hi - iv.lo) * i) / (N - 1); const y = evalMode(n, v, x, iv.degrees); if (Number.isFinite(y) && Math.abs(y) <= 10) out.push([x, y]); } return out; };
    const a = pts(L); const b = pts(R);
    if (a.length === 0 || b.length === 0) return [];
    const ys = [...a, ...b].map((p) => p[1]);
    return [validateGraph({ kind: 'function', title: `y = ${printNode(L)} and y = ${printNode(R)}`, x: { label: v, unit: iv.degrees ? '°' : 'rad', min: iv.lo, max: iv.hi }, y: { label: 'y', min: Math.min(...ys, -1), max: Math.max(...ys, 1) }, series: [{ label: `y = ${printNode(L)}`, points: a }, { label: `y = ${printNode(R)}`, points: b }], keyPoints: sols.slice(0, 20).map((s) => ({ label: `${v} = ${fmtAngle(s, iv.degrees)}`, x: s.x, y: evalMode(L, v, s.x, iv.degrees) })) })];
  } catch { return []; }
}

// ---------- identities ----------

const SAMPLES_DEG = [30, 45, 60, 20, 10, 70, 110, 135, 200, 250, 300, 330, 17, 83, 161];

function identityTask(input: AdvancedInput, eqText: string): ScientificResult | null {
  const [lt, rt, ...rest] = eqText.split('=');
  if (rt === undefined || rest.length > 0) return null;
  const degrees = eqText.includes('°');
  const strip = (s: string) => (degrees ? s.replace(/°/g, '') : s);
  const L = parseExpr(strip(lt!)); const R = parseExpr(strip(rt));
  if (trigCalls(L).length + trigCalls(R).length === 0) return null;
  const vars = new Set([...varsIn(L), ...varsIn(R)]);
  if (vars.size !== 1) throw new UnsupportedError('unsupported', 'Identity checks are supported for one variable.');
  const v = [...vars][0]!;
  let agree = 0; let counter: { x: number; l: number; r: number } | null = null;
  for (const xd of SAMPLES_DEG) {
    const x = degrees ? xd : (xd * Math.PI) / 180;
    const l = evalMode(L, v, x, degrees); const rr = evalMode(R, v, x, degrees);
    if (!Number.isFinite(l) || !Number.isFinite(rr)) continue;
    if (Math.abs(l - rr) <= 1e-9 * Math.max(1, Math.abs(l), Math.abs(rr))) agree++;
    else if (counter === null) counter = { x: xd, l, r: rr };
  }
  const r: Mutable = baseResult('mathematics', 'trigonometric-identity');
  r.interpretation = `Is ${printNode(L)} = ${printNode(R)} true for every ${v} where both sides are defined?`;
  const text = `${printNode(L)} ${printNode(R)}`;
  const strategies: string[] = [];
  if (/tan/.test(text)) strategies.push('Write tan as sin/cos.');
  if (/\^2/.test(text)) strategies.push('Use sin² + cos² = 1 (or 1 + tan² = 1/cos²).');
  if (/\(2/.test(text)) strategies.push('Use a double-angle formula: sin 2A = 2 sin A cos A, cos 2A = cos²A − sin²A.');
  if (/\//.test(text)) strategies.push('Combine fractions over a common denominator.');
  strategies.push('Start from the more complicated side and simplify it until it matches the other side.');
  if (counter !== null) {
    r.status = 'solved';
    r.steps = [{ text: `Substitute ${v} = ${counter.x}°${degrees ? '' : ` (${fmtAngle({ x: 0, deg: counter.x, exact: Q(BigInt(counter.x)) }, false)})`}.`, math: `left side ≈ ${approx(counter.l)}, right side ≈ ${approx(counter.r)}`, checked: true }];
    r.answer = { text: `Not an identity: it fails at ${v} = ${degrees ? `${counter.x}°` : fmtAngle({ x: 0, deg: counter.x, exact: Q(BigInt(counter.x)) }, false)}` };
    r.verification = { method: 'Counterexample', passed: true, detail: 'one value where the two sides differ is enough to disprove an identity' };
    r.hints = ['Try substituting a simple angle such as 30° into both sides.'];
  } else if (agree >= 8) {
    r.status = 'checked';
    r.steps = [
      { text: `Evaluate both sides at ${agree} different angles.`, math: `both sides agree at every test value (to 9 significant figures)`, checked: true },
      { text: 'Suggested proof strategy.', math: strategies.join(' ') },
    ];
    r.answer = { text: `Numerically consistent with an identity (agrees at ${agree} test angles). This is strong evidence, not a proof — a proof needs algebraic steps.` };
    r.verification = { method: 'Numerical evidence', passed: true, detail: `agreement at ${agree} test angles; not a formal proof` };
    r.notices = ['A numerical check cannot prove an identity. Use the suggested strategy to write an algebraic proof.'];
    r.hints = strategies;
  } else throw new ScienceDomainError('domain', 'The two sides are undefined at too many test values to judge.');
  r.concepts = [concept('Identity', 'An equation true for every value where both sides are defined. One counterexample disproves it; numerical agreement only supports it.')];
  r.examTips = ['In a proof, work on one side only — do not treat the identity as an equation to solve.'];
  return Object.freeze(r);
}

// ---------- capability ----------

function bodyOf(line: string): string {
  const t = line.includes(':') ? line.slice(line.lastIndexOf(':') + 1) : line;
  return t
    .replace(/^\s*(solve|find|prove|show|verify|check|is)\b\s*(that\s+)?(the\s+)?(equation\s+)?/i, '')
    .replace(/(?:\s*,|\s+(?:for|where|when|on|in|over)\b)\s*(\(|\[|-?\d+\s*°?\s*(≤|<=|<)|-?\d*\s*(π|pi)\s*(≤|<=|<)|between|the interval).*$/i, '')
    .replace(/\s+(an|is an|is this an)\s+identity\s*\??\s*$/i, '')
    .replace(/[?.]\s*$/, '').trim();
}

export const TRIGONOMETRY: AdvancedCapability = Object.freeze({
  id: 'trigonometry', topic: 'trigonometry',
  matches: (l: string) => /(sin|cos|tan)(\s*[(^]|\s+[\dθa-z]|\d)/.test(l) && /=/.test(l),
  analyze: (input: AdvancedInput, budget: Budget) => {
    const first = normalizeTrig(input.text.split('\n')[0]!);
    const body = bodyOf(first);
    if (!body.includes('=')) return null;
    if (/\b(prove|show that|verify|identity)\b/i.test(first)) return identityTask(input, body);
    return trigEquationTask(input, body, budget);
  },
});
