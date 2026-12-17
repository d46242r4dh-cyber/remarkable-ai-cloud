// Agent 3: functions. Composition (with the composite's domain), inverses (layer-by-layer
// undoing, linear-fractional formula, completing the square with a stated domain restriction,
// verified by f(f⁻¹(x)) = x), domain and range, transformations a·f(b(x − h)) + k, piecewise
// functions (evaluation, continuity, graph), intersections of two graphs, and key features of
// polynomial and rational graphs (intercepts, turning points, asymptotes, holes).
import { LIMITS, UnsupportedError, ScienceDomainError } from '../shared/limits.ts';
import type { Budget } from '../shared/limits.ts';
import { baseResult } from '../shared/result.ts';
import type { ScientificResult, Step } from '../shared/result.ts';
import { validateGraph } from '../shared/graphs.ts';
import type { GraphData, KeyPoint, GuideLine } from '../shared/graphs.ts';
import type { Node } from '../parser.ts';
import { printNode, parseExpression } from '../parser.ts';
import { normalizeMathText } from '../latex.ts';
import { exactRecheck } from '../recheck.ts';
import type { Check } from '../functions.ts';
import { Q, add, sub, mul, div, eq, isZero, toNumber, formatRational, ONE, ZERO, neg as qneg, cmp, absQ } from '../rational.ts';
import type { Rational } from '../rational.ts';
import { polyFromNode, polySub, polyMul, polyDivide, printPoly, uniCoefficients, polyFromUni, variablesOf, degreeIn, isConstant, constantOf, polyEval, polyIsZero } from '../polynomial.ts';
import type { Poly } from '../polynomial.ts';
import { evaluate, exact, formatValue, toNum } from '../evaluate.ts';
import type { Value } from '../evaluate.ts';
import { solveEquation } from '../solve.ts';
import { graphExpression } from '../functions.ts';
import type { AdvancedCapability, AdvancedInput } from './common.ts';
import { fnum, parseExpr, approx, concept, studentClaim, pretty, bin, num, int, parseExactNumber } from './common.ts';
import { ratFrom, realRoots, polyGcd } from './algebra.ts';
import type { Root } from './algebra.ts';

type Mutable = ReturnType<typeof baseResult>;
const fq = formatRational;
const MAX_DEFS = 4;
const MAX_PIECES = 6;

// ---------- reading definitions ----------

interface Piece { readonly expr: Node; readonly cond: Cond[]; readonly text: string; readonly condText: string }
interface Cond { readonly op: '<' | '≤' | '>' | '≥' | '='; readonly at: Rational }
interface Def { readonly name: string; readonly v: string; readonly body: Node | null; readonly pieces: Piece[] | null; readonly text: string; readonly restriction: Cond | null }

const DEF = /(?:^|[\s,;:(])([a-h])\s*\(\s*([a-z])\s*\)\s*=\s*/g;

function parseCond(s: string, v: string): Cond[] {
  const t = s.replace(/<=|⩽/g, '≤').replace(/>=|⩾/g, '≥').replace(/\s+/g, '');
  const N = String.raw`(-?\d+(?:\.\d+)?(?:\/\d+)?)`;
  const dbl = new RegExp(`^${N}(<|≤)${v}(<|≤)${N}$`).exec(t);
  if (dbl !== null) return [{ op: dbl[2] === '<' ? '>' : '≥', at: parseExactNumber(dbl[1]!) }, { op: dbl[3] as '<' | '≤', at: parseExactNumber(dbl[4]!) }];
  const one = new RegExp(`^${v}(<|≤|>|≥|=)${N}$`).exec(t);
  if (one !== null) return [{ op: one[1] as Cond['op'], at: parseExactNumber(one[2]!) }];
  const rev = new RegExp(`^${N}(<|≤|>|≥)${v}$`).exec(t);
  if (rev !== null) return [{ op: ({ '<': '>', '≤': '≥', '>': '<', '≥': '≤' } as const)[rev[2] as '<'], at: parseExactNumber(rev[1]!) }];
  throw new UnsupportedError('unsupported', `The condition "${s.trim().slice(0, 30)}" could not be read (use forms such as x < 1, x ≥ 1 or 0 ≤ x < 2).`);
}

const holds = (c: Cond, x: Rational) => { const k = cmp(x, c.at); return c.op === '<' ? k < 0 : c.op === '≤' ? k <= 0 : c.op === '>' ? k > 0 : c.op === '≥' ? k >= 0 : k === 0; };
const condText = (cs: readonly Cond[], v: string) => cs.map((c) => `${v} ${c.op} ${fq(c.at)}`).join(' and ');

export function readDefinitions(text: string): Def[] {
  const t = text.replace(/\r/g, '').replace(/−/g, '-').replace(/[⁻][¹]/g, '^-1');
  const marks = [...t.matchAll(DEF)];
  const defs: Def[] = [];
  for (let i = 0; i < marks.length && defs.length < MAX_DEFS; i++) {
    const m = marks[i]!; const start = m.index! + m[0].length;
    let body = t.slice(start, i + 1 < marks.length ? marks[i + 1]!.index : undefined);
    { const ls = body.split('\n'); let keep = 1; while (keep < ls.length && /^\s*[{}]|\b(if|for|when)\b.*[<>≤≥]/.test(ls[keep]!) && !/^\s*(answer|my answer|i got|ans)\b/i.test(ls[keep]!)) keep++; body = ls.slice(0, keep).join('\n'); }
    body = body.replace(/\s*(?:\.\s|[.?]$|\n\s*(?:find|what|determine|evaluate|state|describe|sketch|is|show|work)\b|(?<![{;,])\s+(?:find|what|determine|evaluate|state|describe|sketch|show|work out)\b).*$/is, '');
    const name = m[1]!; const v = m[2]!;
    let restriction: Cond | null = null;
    const pieceLike = /[{}]|\bif\b|\botherwise\b/.test(body) || (body.match(/\bfor\b/g) ?? []).length >= 2 || /\n/.test(body.trim());
    if (pieceLike) {
      const parts = body.replace(/[{}]/g, ';').split(/[;\n]|,(?=\s*[^,]*\b(?:if|for)\b)/).map((s) => s.trim()).filter((s) => s.length > 0);
      const pieces: Piece[] = [];
      for (const p of parts) {
        const pm = /^(.*?)\s*(?:,\s*)?\b(?:if|for|when)\b\s*(.+)$/.exec(p) ?? /^(.*?)\s*,\s*([a-z]\s*[<>≤≥=].*|[-\d./]+\s*[<≤].*)$/.exec(p);
        if (pm === null) { if (/otherwise/.test(p)) throw new UnsupportedError('unsupported', 'Write every piece with an explicit condition (for example "x ≥ 1") instead of "otherwise".'); continue; }
        pieces.push({ expr: parseExpr(pm[1]!.replace(/,$/, '')), cond: parseCond(pm[2]!, v), text: pm[1]!.trim(), condText: pm[2]!.trim() });
      }
      if (pieces.length < 2) throw new UnsupportedError('unsupported', 'A piecewise function needs at least two pieces, each with a condition.');
      if (pieces.length > MAX_PIECES) throw new UnsupportedError('unsupported', `At most ${MAX_PIECES} pieces are supported.`);
      defs.push({ name, v, body: null, pieces, text: body.trim(), restriction: null });
      continue;
    }
    const dm = /^(.*?)\s*(?:,|;)?\s*(?:for|where|with|when)?\s*(?:domain\s*)?([a-z])\s*(≥|>=|>|≤|<=|<)\s*(-?\d+(?:\.\d+)?(?:\/\d+)?)\s*$/.exec(body.trim());
    if (dm !== null && dm[2] === v) { restriction = parseCond(`${v}${dm[3]}${dm[4]}`, v)[0]!; body = dm[1]!; }
    body = body.replace(/[,;]\s*$/, '').trim();
    if (body.length === 0) continue;
    defs.push({ name, v, body: parseExpr(body), pieces: null, text: body, restriction });
  }
  return defs;
}

// ---------- tree helpers ----------

function substitute(n: Node, v: string, by: Node): Node {
  switch (n.t) {
    case 'var': return n.name === v ? by : n;
    case 'bin': return { ...n, a: substitute(n.a, v, by), b: substitute(n.b, v, by) };
    case 'neg': case 'fn': case 'pct': case 'deg': case 'call': return { ...n, a: substitute(n.a, v, by) } as Node;
    default: return n;
  }
}
const count = (n: Node, v: string): number => (n.t === 'var' ? (n.name === v ? 1 : 0) : n.t === 'bin' ? count(n.a, v) + count(n.b, v) : 'a' in n && n.t !== 'num' ? count(n.a, v) : 0);
const isConstNode = (n: Node, v: string) => count(n, v) === 0;
const show = (n: Node, budget: Budget, v: string) => pretty(n, budget, [v]);

function exactAt(n: Node, v: string, x: Rational, budget: Budget): string {
  try { return formatValue(evaluate(n, { budget, vars: new Map<string, Value>([[v, exact(x)]]) })); } catch (e) { if (e instanceof ScienceDomainError) return 'undefined'; throw e; }
}

// ---------- domain ----------

interface Cnd { readonly f: { n: Poly; d: Poly }; readonly type: '>=0' | '>0' | '!=0'; readonly why: string }

function conditions(n: Node, v: string, budget: Budget, out: Cnd[] = []): Cnd[] {
  const rat = (x: Node) => { try { return ratFrom(x, budget); } catch { throw new UnsupportedError('unsupported', 'The domain can be found only when the expressions inside roots, logarithms and denominators are polynomials or fractions of polynomials.'); } };
  if (out.length > 12) throw new UnsupportedError('unsupported', 'Too many domain conditions.');
  switch (n.t) {
    case 'bin':
      conditions(n.a, v, budget, out); conditions(n.b, v, budget, out);
      if (n.op === '/' && !isConstNode(n.b, v)) { const f = rat(n.b); out.push({ f: { n: f.n, d: f.d }, type: '!=0', why: `denominator ${printNode(n.b)} ≠ 0` }); }
      if (n.op === '^' && !isConstNode(n.a, v)) {
        const e = n.b.t === 'num' ? n.b.v : n.b.t === 'neg' && n.b.a.t === 'num' ? qneg(n.b.a.v) : null;
        if (e === null) { if (!isConstNode(n.b, v)) throw new UnsupportedError('unsupported', 'Variable exponents with a variable base are not supported.'); break; }
        if (e.d % 2n === 0n) out.push({ f: rat(n.a), type: e.n < 0n ? '>0' : '>=0', why: `${printNode(n.a)} ${e.n < 0n ? '>' : '≥'} 0 (even root)` });
        else if (e.n < 0n) out.push({ f: rat(n.a), type: '!=0', why: `${printNode(n.a)} ≠ 0 (negative power)` });
      }
      return out;
    case 'fn':
      conditions(n.a, v, budget, out);
      if (isConstNode(n.a, v)) return out;
      if (n.name === 'sqrt') out.push({ f: rat(n.a), type: '>=0', why: `${printNode(n.a)} ≥ 0 (square root)` });
      else if (n.name === 'ln' || n.name === 'log') out.push({ f: rat(n.a), type: '>0', why: `${printNode(n.a)} > 0 (logarithm)` });
      else if (n.name === 'tan' || n.name === 'asin' || n.name === 'acos') throw new UnsupportedError('unsupported', `Domains involving ${n.name} are not supported yet.`);
      return out;
    case 'neg': case 'pct': case 'deg': return conditions(n.a, v, budget, out);
    case 'call': throw new UnsupportedError('unsupported', 'Define every function explicitly before asking for a domain.');
    default: return out;
  }
}

interface Part { lo: number; hi: number; loText: string; hiText: string; loIn: boolean; hiIn: boolean }

const uniEval = (p: Poly, v: string, x: number) => uniCoefficients(p, v).reduceRight((a, c) => a * x + toNumber(c), 0);

/** Intersect all conditions; boundaries come from exact roots. */
function domainParts(cs: readonly Cnd[], v: string, budget: Budget): Part[] {
  const bounds: (Root & { owner: number; pole: boolean })[] = [];
  cs.forEach((c, i) => { for (const r of realRoots(c.f.n, v, budget)) bounds.push({ ...r, owner: i, pole: false }); for (const r of realRoots(c.f.d, v, budget)) bounds.push({ ...r, owner: i, pole: true }); });
  bounds.sort((a, b) => a.x - b.x);
  const pts: { x: number; text: string; roots: (typeof bounds)[number][] }[] = [];
  for (const b of bounds) { const last = pts[pts.length - 1]; if (last !== undefined && Math.abs(last.x - b.x) < 1e-12) last.roots.push(b); else pts.push({ x: b.x, text: b.text, roots: [b] }); }
  const okAt = (x: number, at?: (typeof pts)[number]) => cs.every((c, i) => {
    const own = at?.roots.filter((r) => r.owner === i) ?? [];
    if (own.some((r) => r.pole)) return false;
    if (own.length > 0) return c.type === '>=0';
    const y = uniEval(c.f.n, v, x) / uniEval(c.f.d, v, x);
    if (!Number.isFinite(y)) return false;
    return c.type === '>=0' ? y >= 0 : c.type === '>0' ? y > 0 : y !== 0;
  });
  const parts: Part[] = [];
  const edges = [-Infinity, ...pts.map((p) => p.x), Infinity];
  for (let i = 0; i < edges.length - 1; i++) {
    const lo = edges[i]!; const hi = edges[i + 1]!;
    const mid = lo === -Infinity && hi === Infinity ? 0 : lo === -Infinity ? hi - 1 : hi === Infinity ? lo + 1 : (lo + hi) / 2;
    const loP = i === 0 ? null : pts[i - 1]!; const hiP = i === edges.length - 2 ? null : pts[i]!;
    const loIn = loP !== null && okAt(loP.x, loP);
    if (okAt(mid)) {
      const prev = parts[parts.length - 1];
      if (prev !== undefined && prev.hi === lo && prev.hiIn) { prev.hi = hi; prev.hiText = hiP?.text ?? ''; prev.hiIn = hiP !== null && okAt(hiP.x, hiP); }
      else parts.push({ lo, hi, loText: loP?.text ?? '', hiText: hiP?.text ?? '', loIn, hiIn: hiP !== null && okAt(hiP.x, hiP) });
    } else if (loIn && !parts.some((p) => p.hi === lo && p.hiIn)) parts.push({ lo, hi: lo, loText: loP!.text, hiText: loP!.text, loIn: true, hiIn: true });
  }
  return parts;
}

function partsText(parts: readonly Part[], v: string): { set: string; interval: string } {
  if (parts.length === 0) return { set: 'empty (no real values)', interval: '∅' };
  if (parts.length === 1 && parts[0]!.lo === -Infinity && parts[0]!.hi === Infinity) return { set: `all real numbers`, interval: '(-∞, ∞)' };
  // Whole line minus points.
  if (parts.length > 1 && parts[0]!.lo === -Infinity && parts[parts.length - 1]!.hi === Infinity && parts.every((p, i) => i === 0 || (p.lo === parts[i - 1]!.hi && !p.loIn))) {
    return { set: `all real ${v} except ${parts.slice(1).map((p) => `${v} = ${p.loText}`).join(', ')}`, interval: parts.map((p) => `(${p.lo === -Infinity ? '-∞' : p.loText}, ${p.hi === Infinity ? '∞' : p.hiText})`).join(' ∪ ') };
  }
  const interval = parts.map((p) => (p.lo === p.hi ? `{${p.loText}}` : `${p.loIn ? '[' : '('}${p.lo === -Infinity ? '-∞' : p.loText}, ${p.hi === Infinity ? '∞' : p.hiText}${p.hiIn ? ']' : ')'}`)).join(' ∪ ');
  const set = parts.map((p) => p.lo === p.hi ? `${v} = ${p.loText}` : p.lo === -Infinity ? `${v} ${p.hiIn ? '≤' : '<'} ${p.hiText}` : p.hi === Infinity ? `${v} ${p.loIn ? '≥' : '>'} ${p.loText}` : `${p.loText} ${p.loIn ? '≤' : '<'} ${v} ${p.hiIn ? '≤' : '<'} ${p.hiText}`).join(' or ');
  return { set, interval };
}

/** Range for a few standard families; null when not determined. */
function rangeOf(n: Node, v: string, budget: Budget): { text: string; why: string } | null {
  try {
    const p = polyFromNode(n, budget);
    if (variablesOf(p).every((w) => w === v)) {
      const d = degreeIn(p, v); const c = uniCoefficients(p, v);
      if (d === 0) return { text: `{${fq(constantOf(p))}}`, why: 'a constant function takes one value' };
      if (d % 2 === 1) return { text: '(-∞, ∞)', why: `an odd-degree polynomial takes every real value` };
      if (d === 2) {
        const [cc, b, a] = c as [Rational, Rational, Rational];
        const xv = div(qneg(b), mul(Q(2n), a)); const yv = add(add(mul(a, mul(xv, xv)), mul(b, xv)), cc);
        return a.n > 0n ? { text: `[${fq(yv)}, ∞)`, why: `the parabola opens upward with minimum value ${fq(yv)} at x = ${fq(xv)}` } : { text: `(-∞, ${fq(yv)}]`, why: `the parabola opens downward with maximum value ${fq(yv)} at x = ${fq(xv)}` };
      }
      return null;
    }
  } catch { /* not a polynomial */ }
  // k + a·g(inner) for g ∈ {sqrt, exponential, 1/linear, ln}
  let k = ZERO; let a = ONE; let t = n;
  for (let i = 0; i < 4; i++) {
    if (t.t === 'bin' && (t.op === '+' || t.op === '-') && isConstNode(t.b, v)) { const c = constQ(t.b, budget); if (c === null) return null; k = t.op === '+' ? add(k, c) : sub(k, c); t = t.a; continue; }
    if (t.t === 'bin' && t.op === '+' && isConstNode(t.a, v)) { const c = constQ(t.a, budget); if (c === null) return null; k = add(k, c); t = t.b; continue; }
    if (t.t === 'bin' && t.op === '*' && isConstNode(t.a, v)) { const c = constQ(t.a, budget); if (c === null) return null; a = mul(a, c); t = t.b; continue; }
    if (t.t === 'neg') { a = qneg(a); t = t.a; continue; }
    break;
  }
  const up = a.n > 0n;
  if (t.t === 'fn' && t.name === 'sqrt') return { text: up ? `[${fq(k)}, ∞)` : `(-∞, ${fq(k)}]`, why: `√(…) ≥ 0, so ${up ? 'values start at' : 'values are at most'} ${fq(k)}` };
  if (t.t === 'bin' && t.op === '^' && isConstNode(t.a, v) && !isConstNode(t.b, v)) return { text: up ? `(${fq(k)}, ∞)` : `(-∞, ${fq(k)})`, why: `b^(…) > 0 and never reaches 0, so y = ${fq(k)} is a horizontal asymptote` };
  if (t.t === 'fn' && (t.name === 'ln' || t.name === 'log')) return { text: '(-∞, ∞)', why: 'a logarithm takes every real value' };
  if (t.t === 'bin' && t.op === '/' && isConstNode(t.a, v)) { try { const q = polyFromNode(t.b, budget); if (degreeIn(q, v) === 1) return { text: `all real numbers except ${fq(k)}`, why: `the fraction can never be 0, so y = ${fq(k)} is never reached` }; } catch { return null; } }
  return null;
}
function constQ(n: Node, budget: Budget): Rational | null { try { const p = polyFromNode(n, budget); return isConstant(p) ? constantOf(p) : null; } catch { return null; } }

function domainTask(def: Def, wantRange: boolean, budget: Budget): ScientificResult {
  if (def.body === null) throw new UnsupportedError('unsupported', 'For piecewise functions, the domain is the union of the conditions.');
  const v = def.v;
  const cs = conditions(def.body, v, budget);
  const parts = domainParts(cs, v, budget);
  const t = partsText(parts, v);
  const r: Mutable = baseResult('mathematics', 'domain');
  r.interpretation = `Domain${wantRange ? ' and range' : ''} of ${def.name}(${v}) = ${printNode(def.body)}`;
  r.steps = [
    { text: 'List the restrictions: denominators ≠ 0, expressions under even roots ≥ 0, logarithm arguments > 0.', math: cs.length === 0 ? 'no restrictions' : cs.map((c) => c.why).join('; ') },
    ...(cs.length === 0 ? [] : [{ text: 'Solve each restriction and keep the values that satisfy all of them.', math: `${t.set}` }]),
    { text: 'Domain.', math: `${t.set} — interval notation: ${t.interval}`, checked: true },
  ];
  let answer = `Domain: ${t.set} (${t.interval})`;
  if (wantRange) {
    const rg = rangeOf(def.body, v, budget);
    if (rg === null) { r.notices = ['The range of this function is not determined by the supported methods (standard families only: polynomials of degree ≤ 2 or odd degree, √, exponential, logarithm, reciprocal).']; answer += '; range: not determined'; }
    else { r.steps.push({ text: 'Range.', math: `${rg.text} (${rg.why})`, checked: true }); answer += `; Range: ${rg.text}`; }
  }
  r.answer = { text: answer };
  // Verification: sample points against direct evaluation.
  let ok = true;
  for (const x of [-9.7, -4.4, -2.1, -0.6, 0.35, 1.2, 2.5, 3.9, 6.3, 11.1]) {
    const inside = parts.some((p) => x > p.lo && x < p.hi);
    const defined = Number.isFinite(fnum(def.body, new Map([[v, x]])));
    if (inside !== defined) ok = false;
  }
  r.verification = { method: 'Sample values', passed: ok, detail: ok ? 'the function is defined exactly at the sampled values inside the domain' : 'a sampled value disagrees with the domain' };
  r.concepts = [concept('Domain', 'All input values for which the function gives a real output.'), concept('Range', 'All output values the function actually takes.')];
  r.hints = ['Look for denominators, square roots and logarithms.', 'Write an inequality (or ≠) for each one and solve it.', 'Keep only the values that satisfy every condition.'];
  r.examTips = ['Use a square bracket when an endpoint is included and a round bracket when it is not.'];
  try { r.graphs = [graphExpression(def.body, v, budget, undefined, def.name)]; } catch { /* optional */ }
  return Object.freeze(r);
}

// ---------- composition ----------

function compositionTask(defs: readonly Def[], outer: string, inner: string, argText: string, input: AdvancedInput, budget: Budget): ScientificResult {
  const F = defs.find((d) => d.name === outer); const G = defs.find((d) => d.name === inner);
  if (F === undefined || G === undefined || F.body === null || G.body === null) throw new UnsupportedError('unsupported', `Define both ${outer} and ${inner} (as formulas) before composing them.`);
  const arg = parseExpr(argText);
  const gArg = substitute(G.body, G.v, arg);
  const comp = substitute(F.body, F.v, gArg);
  const v = G.v;
  const r: Mutable = baseResult('mathematics', 'composition');
  r.interpretation = `${outer}(${inner}(${printNode(arg)})) with ${outer}(${F.v}) = ${printNode(F.body)} and ${inner}(${G.v}) = ${printNode(G.body)}`;
  const steps: Step[] = [];
  if (isConstNode(arg, 'x') && isConstNode(arg, v)) {
    const ax = constQ(arg, budget);
    if (ax === null) throw new UnsupportedError('unsupported', 'The input must be a number or the variable.');
    const gv = exactAt(G.body, G.v, ax, budget);
    steps.push({ text: `Work from the inside out: first ${inner}(${fq(ax)}).`, math: `${inner}(${fq(ax)}) = ${gv}` });
    if (gv === 'undefined') throw new ScienceDomainError('domain', `${inner}(${fq(ax)}) is undefined, so ${outer}(${inner}(${fq(ax)})) is undefined.`);
    const val = exactAt(comp, v, ax, budget);
    if (val === 'undefined') throw new ScienceDomainError('domain', `${inner}(${fq(ax)}) = ${gv} is outside the domain of ${outer}.`);
    steps.push({ text: `Then apply ${outer} to that result.`, math: `${outer}(${gv}) = ${val}`, checked: true });
    r.answer = { text: `${outer}(${inner}(${fq(ax)})) = ${val}` };
    const fNum = fnum(F.body, new Map([[F.v, fnum(G.body, new Map([[G.v, toNumber(ax)]]))]]));
    r.verification = { method: 'Floating-point recomputation', passed: Math.abs(fNum - fnum(comp, new Map([[v, toNumber(ax)]]))) < 1e-9 * Math.max(1, Math.abs(fNum)), detail: `≈ ${approx(fNum)}` };
  } else {
    steps.push({ text: `Replace every ${F.v} in ${outer}(${F.v}) by ${inner}(${printNode(arg)}) = ${printNode(gArg)}.`, math: `${outer}(${inner}(${printNode(arg)})) = ${printNode(substitute(F.body, F.v, gArg))}` });
    const simplified = show(comp, budget, v);
    steps.push({ text: 'Simplify.', math: simplified, checked: true });
    r.answer = { text: `${outer}(${inner}(${printNode(arg)})) = ${simplified}` };
    const ok = [-2.3, -0.7, 0.4, 1.6, 2.9].filter((x) => Number.isFinite(fnum(comp, new Map([[v, x]])))).every((x) => {
      const direct = fnum(F.body!, new Map([[F.v, fnum(G.body!, new Map([[G.v, fnum(arg, new Map([[v, x]]))]]))]]));
      return Math.abs(direct - fnum(parseExprSafe(simplified) ?? comp, new Map([[v, x]]))) < 1e-9 * Math.max(1, Math.abs(direct));
    });
    r.verification = { method: 'Sample values', passed: ok, detail: `${outer}(${inner}(${v})) and the simplified form agree at sample points` };
    try {
      const cs = conditions(comp, v, budget);
      if (cs.length > 0) { const t = partsText(domainParts(cs, v, budget), v); steps.push({ text: `Domain of the composite: ${v} must be in the domain of ${inner} and ${inner}(${v}) in the domain of ${outer}.`, math: `${t.set} (${t.interval})` }); r.notices = [`Domain of ${outer}∘${inner}: ${t.set}.`]; }
    } catch { /* domain optional */ }
  }
  r.steps = steps;
  r.concepts = [concept('Composite function', `${outer}(${inner}(x)) means: apply ${inner} first, then ${outer}. In general ${outer}(${inner}(x)) ≠ ${inner}(${outer}(x)).`)];
  r.hints = [`Work from the inside out: find ${inner}(…) first.`, `Substitute the whole of ${inner}(…) wherever ${F.v} appears in ${outer}.`, 'Use brackets when substituting.'];
  r.examTips = ['Keep brackets around the substituted expression to avoid sign errors.'];
  return claimExpression(r, input, comp, v);
}

function parseExprSafe(s: string): Node | null { try { return parseExpr(s.replace(/ln\|([^|]+)\|/g, 'ln(abs($1))')); } catch { return null; } }

function claimExpression(r: Mutable, input: AdvancedInput, correct: Node, v: string): ScientificResult {
  const claim = studentClaim(input.lines);
  if (claim === null) return Object.freeze(r);
  const rhs = claim.includes('=') ? claim.slice(claim.lastIndexOf('=') + 1) : claim;
  const node = parseExprSafe(rhs);
  r.status = 'checked';
  if (node === null) { r.work = { status: 'unverifiable', findings: [], checkedSteps: [{ line: claim, ok: null }] }; return Object.freeze(r); }
  const xs = [-2.3, -0.7, 0.4, 1.6, 2.9, 3.7];
  const usable = xs.filter((x) => Number.isFinite(fnum(correct, new Map([[v, x]]))) && Number.isFinite(fnum(node, new Map([[v, x]]))));
  const same = usable.length >= 3 && usable.every((x) => { const a = fnum(correct, new Map([[v, x]])); return Math.abs(a - fnum(node, new Map([[v, x]]))) < 1e-9 * Math.max(1, Math.abs(a)); });
  r.work = same ? { status: 'correct', findings: [], checkedSteps: [{ line: claim, ok: true }] }
    : { status: 'incorrect', checkedSteps: [{ line: claim, ok: false }], findings: [{ kind: 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue: 'Your expression is not equal to the correct one.', why: `At ${v} = ${usable[0] ?? 1} the two expressions give different values.`, correction: r.answer?.text ?? '', hint: 'Substitute a simple value into both expressions to compare them.' }] };
  return Object.freeze(r);
}

// ---------- inverse ----------

function inverseTask(def: Def, input: AdvancedInput, budget: Budget): ScientificResult {
  if (def.body === null) throw new UnsupportedError('unsupported', 'Inverses of piecewise functions are not supported.');
  const v = def.v; const y: Node = { t: 'var', name: v };
  const steps: Step[] = [{ text: `Write y = ${def.name}(${v}), swap ${v} and y, and solve for y.`, math: `${v} = ${printNode(substitute(def.body, v, { t: 'var', name: 'y' }))}` }];
  let body = def.body;
  const r: Mutable = baseResult('mathematics', 'inverse-function');
  r.interpretation = `Inverse of ${def.name}(${v}) = ${printNode(def.body)}${def.restriction === null ? '' : `, ${v} ${def.restriction.op} ${fq(def.restriction.at)}`}`;
  let inv: Node;
  // Polynomial of degree 2: complete the square (needs a domain restriction).
  let poly: Poly | null = null; try { poly = polyFromNode(body, budget); } catch { /* not polynomial */ }
  if (poly !== null && variablesOf(poly).every((w) => w === v)) {
    const d = degreeIn(poly, v);
    if (d === 0) throw new ScienceDomainError('not-one-to-one', 'A constant function has no inverse.');
    if (d === 2) {
      const [c, b, a] = uniCoefficients(poly, v) as [Rational, Rational, Rational];
      const h = div(qneg(b), mul(Q(2n), a)); const k = sub(c, div(mul(b, b), mul(Q(4n), a)));
      body = bin('+', bin('*', num(a), bin('^', bin('-', y, num(h)), int(2))), num(k));
      steps.push({ text: 'Complete the square.', math: `${def.name}(${v}) = ${fq(a)}(${v} − ${fq(h)})² + ${fq(k)}`.replace('− -', '+ ').replace('+ -', '− ') });
      if (def.restriction === null || !(def.restriction.op === '≥' || def.restriction.op === '>' || def.restriction.op === '≤' || def.restriction.op === '<') || (['≥', '>'].includes(def.restriction.op) ? cmp(def.restriction.at, h) < 0 : cmp(def.restriction.at, h) > 0)) {
        r.status = 'ambiguous';
        r.reason = `${def.name} is not one-to-one on all real numbers (a parabola fails the horizontal-line test), so it has no inverse unless its domain is restricted, for example to ${v} ≥ ${fq(h)} or ${v} ≤ ${fq(h)}.`;
        r.steps = steps; r.hints = ['Draw a horizontal line across the parabola: it meets the graph twice.', `Restrict the domain to one side of the vertex (${v} ≥ ${fq(h)} or ${v} ≤ ${fq(h)}).`];
        r.concepts = [concept('One-to-one', 'A function has an inverse only if each output comes from exactly one input (horizontal-line test).')];
        return Object.freeze(r);
      }
    } else if (d > 2 && d % 2 === 0) throw new ScienceDomainError('not-one-to-one', 'This even-degree polynomial is not one-to-one, so it has no inverse on all real numbers.');
    else if (d > 2 && count(body, v) > 1) throw new UnsupportedError('unsupported', 'Inverses of cubic and higher polynomials are supported only in the form a(x − h)ⁿ + k.');
  }
  if (count(body, v) === 1) inv = peel(body, v, { t: 'var', name: v }, def.restriction, steps, budget);
  else {
    const f = (() => { try { return ratFrom(body, budget); } catch { return null; } })();
    if (f === null || degreeIn(f.n, v) > 1 || degreeIn(f.d, v) > 1) throw new UnsupportedError('unsupported', 'Inverses are supported when the variable appears once, for linear fractions (ax + b)/(cx + d), and for quadratics with a restricted domain.');
    const [b0, a0] = [uniCoefficients(f.n, v)[0] ?? ZERO, uniCoefficients(f.n, v)[1] ?? ZERO];
    const [d0, c0] = [uniCoefficients(f.d, v)[0] ?? ZERO, uniCoefficients(f.d, v)[1] ?? ZERO];
    if (isZero(sub(mul(a0, d0), mul(b0, c0)))) throw new ScienceDomainError('not-one-to-one', 'This function is constant (where defined), so it has no inverse.');
    // x = (a y + b)/(c y + d) → y = (d x − b)/(a − c x)
    inv = c0.n > 0n ? bin('/', bin('-', num(b0), bin('*', num(d0), y)), bin('-', bin('*', num(c0), y), num(a0))) : bin('/', bin('-', bin('*', num(d0), y), num(b0)), bin('-', num(a0), bin('*', num(c0), y)));
    steps.push({ text: 'Multiply out, collect the y-terms on one side and factor out y.', math: `y(${fq(c0)}${v} − ${fq(a0)}) = ${fq(b0)} − ${fq(d0)}${v}` });
    if (!isZero(c0)) r.notices = [`Domain of the inverse: ${v} ≠ ${fq(div(a0, c0))}; range of the inverse: y ≠ ${fq(div(qneg(d0), c0))}.`];
  }
  const invText = show(inv, budget, v);
  steps.push({ text: 'The inverse function.', math: `${def.name}⁻¹(${v}) = ${invText}`, checked: true });
  r.steps = steps;
  r.answer = { text: `${def.name}⁻¹(${v}) = ${invText}` };
  // Verify f(f⁻¹(x)) = x and f⁻¹(f(x)) = x.
  const xs = [-3.3, -1.7, -0.45, 0.35, 1.25, 2.6, 4.1, 5.5, 7.3, 9.8, 12.6];
  let tested = 0; let ok = true;
  for (const x0 of xs) {
    const x = def.restriction === null ? x0 : toNumber(def.restriction.at) + (def.restriction.op === '≥' || def.restriction.op === '>' ? 1 : -1) * (Math.abs(x0) + 0.1);
    const y0 = fnum(def.body, new Map([[v, x]])); if (!Number.isFinite(y0)) continue;
    const back = fnum(inv, new Map([[v, y0]])); if (!Number.isFinite(back)) { ok = false; continue; }
    tested++; if (Math.abs(back - x) > 1e-8 * Math.max(1, Math.abs(x))) ok = false;
  }
  r.verification = { method: `${def.name}⁻¹(${def.name}(${v})) = ${v}`, passed: ok && tested >= 3, detail: ok && tested >= 3 ? `undoing ${def.name} returns the input at ${tested} sample values in its domain ✓` : 'the composition check failed' };
  const rg = rangeOf(def.body, v, budget);
  if (rg !== null && !/^\(-∞, ∞\)$/.test(rg.text)) r.notices = [...r.notices, `Domain of ${def.name}⁻¹ = range of ${def.name}: ${rg.text}.`];
  r.concepts = [concept('Inverse function', `${def.name}⁻¹ undoes ${def.name}: ${def.name}(${def.name}⁻¹(x)) = x. Its graph is the reflection of the graph of ${def.name} in y = x; domain and range swap.`)];
  r.hints = ['Write y = f(x).', 'Swap x and y.', 'Rearrange to make y the subject.'];
  r.examTips = ['State the domain of the inverse (it is the range of the original function).', 'Check by composing: f(f⁻¹(x)) should give x.'];
  return claimExpression(r, input, inv, v);
}

/** Undo one operation at a time (the variable occurs once). */
function peel(n: Node, v: string, acc: Node, restriction: Cond | null, steps: Step[], budget: Budget, depth = 0): Node {
  if (depth > LIMITS.maxDepth) throw new UnsupportedError('unsupported', 'The function is too deeply nested.');
  const say = (text: string, a: Node) => { steps.push({ text, math: `y-part = ${show(a, budget, v)}`.replace('y-part', printNode(n) === v ? 'y' : `${printNode(n).replaceAll(v, 'y')}`) }); return a; };
  const C = (x: Node) => isConstNode(x, v);
  switch (n.t) {
    case 'var': return acc;
    case 'neg': return peel(n.a, v, say('Multiply both sides by −1.', { t: 'neg', a: acc }), restriction, steps, budget, depth + 1);
    case 'bin': {
      const { a, b } = n;
      if (n.op === '+') return C(a) ? peel(b, v, say(`Subtract ${printNode(a)}.`, bin('-', acc, a)), restriction, steps, budget, depth + 1) : peel(a, v, say(`Subtract ${printNode(b)}.`, bin('-', acc, b)), restriction, steps, budget, depth + 1);
      if (n.op === '-') return C(b) ? peel(a, v, say(`Add ${printNode(b)}.`, bin('+', acc, b)), restriction, steps, budget, depth + 1) : peel(b, v, say(`Rearrange: subtract from ${printNode(a)}.`, bin('-', a, acc)), restriction, steps, budget, depth + 1);
      if (n.op === '*') return C(a) ? peel(b, v, say(`Divide by ${printNode(a)}.`, bin('/', acc, a)), restriction, steps, budget, depth + 1) : peel(a, v, say(`Divide by ${printNode(b)}.`, bin('/', acc, b)), restriction, steps, budget, depth + 1);
      if (n.op === '/') return C(b) ? peel(a, v, say(`Multiply by ${printNode(b)}.`, bin('*', acc, b)), restriction, steps, budget, depth + 1) : peel(b, v, say('Take reciprocals.', bin('/', a, acc)), restriction, steps, budget, depth + 1);
      if (n.op === '^') {
        if (C(b)) {
          const e = constQ(b, budget);
          if (e === null || isZero(e)) throw new UnsupportedError('unsupported', 'Unsupported exponent.');
          const evenRoot = e.n % 2n === 0n;
          let root: Node = bin('^', acc, num(div(ONE, e)));
          if (evenRoot) {
            if (restriction === null) throw new ScienceDomainError('not-one-to-one', 'An even power is not one-to-one on all real numbers; restrict the domain (for example x ≥ 0) to find an inverse.');
            const probe = toNumber(restriction.at) + (restriction.op === '≥' || restriction.op === '>' ? 1 : -1);
            const sign = fnum(a, new Map([[v, probe]]));
            if (sign < 0) root = { t: 'neg', a: root };
            if (eq(e, Q(2n))) root = sign < 0 ? { t: 'neg', a: { t: 'fn', name: 'sqrt', a: acc } } : { t: 'fn', name: 'sqrt', a: acc };
            return peel(a, v, say(`Take the ${sign < 0 ? 'negative' : 'positive'} square root (the domain restriction picks the sign).`, root), restriction, steps, budget, depth + 1);
          }
          if (eq(e, Q(-1n))) root = bin('/', int(1), acc);
          return peel(a, v, say(`Raise both sides to the power ${fq(div(ONE, e))}.`, root), restriction, steps, budget, depth + 1);
        }
        if (C(a)) {
          const base = a.t === 'const' && a.name === 'e' ? null : constQ(a, budget);
          const lg: Node = base === null ? { t: 'fn', name: 'ln', a: acc } : eq(base, Q(10n)) ? { t: 'fn', name: 'log', a: acc } : bin('/', { t: 'fn', name: 'ln', a: acc }, { t: 'fn', name: 'ln', a: num(base) });
          return peel(b, v, say(`Take ${base === null ? 'natural logarithms' : `logarithms base ${fq(base)}`}.`, lg), restriction, steps, budget, depth + 1);
        }
      }
      break;
    }
    case 'fn':
      if (n.name === 'sqrt') return peel(n.a, v, say('Square both sides.', bin('^', acc, int(2))), restriction, steps, budget, depth + 1);
      if (n.name === 'ln') return peel(n.a, v, say('Exponentiate: e to the power of both sides.', bin('^', { t: 'const', name: 'e' }, acc)), restriction, steps, budget, depth + 1);
      if (n.name === 'log') return peel(n.a, v, say('Raise 10 to the power of both sides.', bin('^', int(10), acc)), restriction, steps, budget, depth + 1);
      if (n.name === 'abs') throw new ScienceDomainError('not-one-to-one', '|x| is not one-to-one on all real numbers; restrict the domain to find an inverse.');
      throw new UnsupportedError('unsupported', `Inverses involving ${n.name} need a restricted domain and are not supported yet.`);
    default: break;
  }
  throw new UnsupportedError('unsupported', 'This function cannot be inverted with the supported steps.');
}

// ---------- transformations ----------

// Label audit: the parameters are checked by substituting a sample function into the ORIGINAL
// expression and comparing it with a·f(b(x − h)) + k. With a cubic sample both sides are cubics in
// x, so agreeing at four points means they are the same function. The sample is not an odd
// function plus a constant, so a reflection in both axes cannot imitate the stated parameters.
const SAMPLE_F = 't^3 + t^2 + 2t + 1';
const sampleF = (t: Rational) => add(add(add(mul(mul(t, t), t), mul(t, t)), mul(Q(2n), t)), ONE);

export function checkTransformation(rhs: string, p: { readonly a: Rational; readonly b: Rational; readonly h: Rational; readonly k: Rational }, point: readonly [Rational, Rational, Rational, Rational] | null, budget: Budget): Check | null {
  let g: Node; let body: Node;
  try { g = parseExpression(normalizeMathText(rhs), { functions: new Set(['f']) }); body = parseExpression(SAMPLE_F); } catch { return null; }
  const functions = new Map([['f', { param: 't', body }]]);
  const G = (x: Rational): Rational | null => {
    try { const v = evaluate(g, { budget, vars: new Map<string, Value>([['x', exact(x)]]), functions }); return v.kind === 'exact' ? v.q : null; }
    catch (e) { if (e instanceof ScienceDomainError || e instanceof UnsupportedError) return null; throw e; }
  };
  const model = (x: Rational) => add(mul(p.a, sampleF(mul(p.b, sub(x, p.h)))), p.k);
  let ok = true;
  for (const x of [Q(-1n), ZERO, ONE, Q(2n)]) { const v = G(x); if (v === null) return null; ok &&= eq(v, model(x)); }
  if (point !== null) {
    const [px, py, nx, ny] = point; const v = G(nx);
    if (v === null) return null;
    ok &&= eq(v, add(mul(p.a, sampleF(px)), p.k)) && eq(ny, add(mul(p.a, py), p.k));
  }
  return ok
    ? { passed: true, detail: `with the sample function f(t) = t³ + t² + 2t + 1, y = ${rhs.trim()} and ${fq(p.a)}·f(${fq(p.b)}(x − ${fq(p.h)})) + ${fq(p.k)} agree at x = −1, 0, 1 and 2, so the two cubics are the same${point === null ? '' : '; the mapped point lies on the transformed graph'} ✓` }
    : { passed: false, detail: 'the stated parameters do not reproduce the expression ✗' };
}

function transformationTask(text: string, budget: Budget): ScientificResult | null {
  const t = text.replace(/−/g, '-').replace(/\s+/g, ' ');
  const all = [...t.matchAll(/(?:y|g\(x\)|h\(x\))\s*=\s*(-?\s*\d*(?:\.\d+)?(?:\/\d+)?)\s*\*?\s*f\s*\(([^()]+)\)\s*([+-]\s*\d+(?:\.\d+)?(?:\/\d+)?)?/g)];
  const m = all.filter((x) => !(x[1]!.trim() === '' && x[2]!.replace(/\s/g, '') === 'x' && x[3] === undefined)).at(-1) ?? all.at(-1);
  if (m === undefined) return null;
  const aT = m[1]!.replace(/\s/g, ''); const a = aT === '' ? ONE : aT === '-' ? Q(-1n) : parseExactNumber(aT);
  const k = m[3] === undefined ? ZERO : parseExactNumber(m[3].replace(/[\s+]/g, ''));
  const inner = polyFromNode(parseExpr(m[2]!), budget);
  if (variablesOf(inner).some((w) => w !== 'x') || degreeIn(inner, 'x') !== 1) throw new UnsupportedError('unsupported', 'The input of f must be linear in x, such as 2x − 6 or x + 3.');
  const [c, b] = uniCoefficients(inner, 'x') as [Rational, Rational];
  const h = div(qneg(c), b);
  const list: string[] = [];
  const steps: Step[] = [{ text: 'Write the transformation in the form a·f(b(x − h)) + k.', math: `a = ${fq(a)}, b = ${fq(b)}, h = ${fq(h)}, k = ${fq(k)}` }];
  if (!eq(absQ(b), ONE)) list.push(`horizontal stretch by scale factor ${fq(div(ONE, absQ(b)))} (parallel to the x-axis)`);
  if (b.n < 0n) list.push('reflection in the y-axis');
  if (!isZero(h)) list.push(`translation ${cmp(h, ZERO) > 0 ? 'right' : 'left'} by ${fq(absQ(h))}`);
  if (!eq(absQ(a), ONE)) list.push(`vertical stretch by scale factor ${fq(absQ(a))} (parallel to the y-axis)`);
  if (a.n < 0n) list.push('reflection in the x-axis');
  if (!isZero(k)) list.push(`translation ${k.n > 0n ? 'up' : 'down'} by ${fq(absQ(k))}`);
  if (list.length === 0) list.push('no change (identity)');
  steps.push({ text: 'Inside f (affects x, in the opposite way to how it looks): stretches/reflections, then the horizontal translation. Outside f (affects y, as it looks): stretches/reflections, then the vertical translation.', math: list.join('; '), checked: true });
  const r: Mutable = baseResult('mathematics', 'transformation');
  r.interpretation = `Transformations mapping y = f(x) to y = ${m[0].split('=')[1]!.trim()}`;
  const pt = /\(\s*(-?\d+(?:\.\d+)?(?:\/\d+)?)\s*,\s*(-?\d+(?:\.\d+)?(?:\/\d+)?)\s*\)/.exec(text.replace(m[0], ''));
  let ans = list.join(', then ');
  let mapped: [Rational, Rational, Rational, Rational] | null = null;
  if (pt !== null) {
    const px = parseExactNumber(pt[1]!); const py = parseExactNumber(pt[2]!);
    const nx = add(div(px, b), h); const ny = add(mul(a, py), k);
    mapped = [px, py, nx, ny];
    steps.push({ text: 'Map the point: x → x/b + h, y → a·y + k.', math: `(${fq(px)}, ${fq(py)}) → (${fq(nx)}, ${fq(ny)})`, checked: true });
    ans += `. The point (${fq(px)}, ${fq(py)}) maps to (${fq(nx)}, ${fq(ny)})`;
  }
  r.steps = steps;
  r.answer = { text: ans };
  const chk = checkTransformation(m[0].split('=')[1]!, { a, b, h, k }, mapped, budget);
  if (chk === null) r.notices = [...r.notices, 'No independent check could be run for this result, so it is not labelled verified.'];
  else r.verification = { method: 'Exact substitution of a sample function into the original expression', passed: chk.passed, detail: chk.detail };
  r.concepts = [concept('Transformations of graphs', 'y = a·f(b(x − h)) + k: |a| vertical stretch, a < 0 reflect in x-axis; 1/|b| horizontal stretch, b < 0 reflect in y-axis; shift right h and up k.')];
  r.hints = ['Changes inside the bracket act on x and work “backwards”.', 'Changes outside act on y and work as they look.', 'Factor the inside as b(x − h) before reading the shift.'];
  r.examTips = ['f(2x) is a stretch by factor 1/2, not 2.', 'f(x − 3) moves right, not left.'];
  return Object.freeze(r);
}

// ---------- piecewise ----------

function pieceAt(def: Def, x: Rational): Piece[] { return def.pieces!.filter((p) => p.cond.every((c) => holds(c, x))); }

function piecewiseTask(def: Def, text: string, budget: Budget): ScientificResult {
  const v = def.v; const pieces = def.pieces!;
  const r: Mutable = baseResult('mathematics', 'piecewise-function');
  r.interpretation = `${def.name}(${v}) = { ${pieces.map((p) => `${p.text} for ${condText(p.cond, v)}`).join('; ')} }`;
  const steps: Step[] = []; const answers: string[] = []; const used: { expr: Node; x: Rational }[] = [];
  const evals = [...text.matchAll(new RegExp(String.raw`\b${def.name}\s*\(\s*(-?\d+(?:\.\d+)?(?:\/\d+)?)\s*\)`, 'g'))].map((m) => parseExactNumber(m[1]!));
  for (const x of evals.slice(0, 8)) {
    const ps = pieceAt(def, x);
    if (ps.length === 0) { steps.push({ text: `${v} = ${fq(x)} satisfies none of the conditions.`, math: `${def.name}(${fq(x)}) is undefined`, checked: true }); answers.push(`${def.name}(${fq(x)}) undefined`); continue; }
    const vals = [...new Set(ps.map((p) => exactAt(p.expr, v, x, budget)))];
    if (vals.length > 1) { r.status = 'ambiguous'; r.reason = `The conditions overlap at ${v} = ${fq(x)} and give different values (${vals.join(', ')}), so ${def.name} is not a well-defined function there.`; r.steps = steps; return Object.freeze(r); }
    steps.push({ text: `${v} = ${fq(x)} satisfies ${condText(ps[0]!.cond, v)}, so use ${ps[0]!.text}.`, math: `${def.name}(${fq(x)}) = ${vals[0]}`, checked: true });
    answers.push(`${def.name}(${fq(x)}) = ${vals[0]}`);
    used.push({ expr: ps[0]!.expr, x });
  }
  // Continuity at each finite boundary.
  const bounds = [...new Set(pieces.flatMap((p) => p.cond.map((c) => fq(c.at))))].map(parseExactNumber).sort((a, b) => cmp(a, b));
  const wantCont = /continu|jump|break/i.test(text) || evals.length === 0;
  if (wantCont) for (const b of bounds.slice(0, 6)) {
    const eps = (s: number) => toNumber(b) + s * 1e-9;
    const leftP = def.pieces!.find((p) => p.cond.every((c) => { const k = eps(-1); return c.op === '<' ? k < toNumber(c.at) : c.op === '≤' ? k <= toNumber(c.at) : c.op === '>' ? k > toNumber(c.at) : c.op === '≥' ? k >= toNumber(c.at) : false; }));
    const rightP = def.pieces!.find((p) => p.cond.every((c) => { const k = eps(1); return c.op === '<' ? k < toNumber(c.at) : c.op === '≤' ? k <= toNumber(c.at) : c.op === '>' ? k > toNumber(c.at) : c.op === '≥' ? k >= toNumber(c.at) : false; }));
    const atP = pieceAt(def, b);
    const L = leftP === undefined ? null : exactAt(leftP.expr, v, b, budget);
    const R = rightP === undefined ? null : exactAt(rightP.expr, v, b, budget);
    const V = atP.length === 0 ? null : exactAt(atP[0]!.expr, v, b, budget);
    const cont = L !== null && R !== null && V !== null && L === R && R === V && L !== 'undefined';
    for (const q of [leftP, rightP, atP[0]]) if (q !== undefined) used.push({ expr: q.expr, x: b });
    steps.push({ text: `Continuity at ${v} = ${fq(b)}: compare the left-hand limit, the right-hand limit and the value.`, math: `left → ${L ?? 'none'}, right → ${R ?? 'none'}, ${def.name}(${fq(b)}) = ${V ?? 'undefined'} ⇒ ${cont ? 'continuous' : L !== null && R !== null && L !== R ? `jump discontinuity (jump of size ${approx(Math.abs(fnum(parseExpr(L), new Map()) - fnum(parseExpr(R), new Map())))})` : 'discontinuous'}`, checked: true });
    answers.push(`${cont ? 'continuous' : 'not continuous'} at ${v} = ${fq(b)}`);
  }
  r.steps = steps;
  r.answer = { text: answers.join('; ') || 'see the graph' };
  const chk = recheckValues(used, v, budget);
  if (chk === null) r.notices = [...r.notices, 'No independent check could be run for this result, so it is not labelled verified.'];
  else r.verification = chk;
  r.concepts = [concept('Piecewise function', 'Different formulas on different intervals; to evaluate, first find which condition the input satisfies.'), concept('Continuity at a boundary', 'Continuous when the left limit, right limit and function value are all equal.')];
  r.hints = ['Check which condition the input satisfies before substituting.', 'At a boundary, evaluate both neighbouring pieces at the boundary value.'];
  r.examTips = ['On a graph, use a filled dot for an included endpoint and an open dot for an excluded one.'];
  r.graphs = piecewiseGraph(def, bounds);
  return Object.freeze(r);
}

/**
 * Label audit: every value a piecewise answer uses is recomputed by a separate method (exact where
 * the expression allows it, otherwise in floating point and labelled numerical). Values where the
 * piece is undefined are domain outcomes and are not rechecked. null: nothing could be rechecked.
 */
function recheckValues(items: readonly { expr: Node; x: Rational }[], v: string, budget: Budget): { method: string; passed: boolean; detail: string } | null {
  let n = 0; let exactAll = true; let ok = true;
  for (const it of items.slice(0, 24)) {
    let val: Value;
    try { val = evaluate(it.expr, { budget, vars: new Map<string, Value>([[v, exact(it.x)]]) }); } catch (e) { if (e instanceof ScienceDomainError) continue; throw e; }
    n++;
    const re = exactRecheck(it.expr, val, budget, new Map([[v, it.x]]));
    if (re !== null) { ok &&= re; continue; }
    exactAll = false;
    const f = fnum(it.expr, new Map([[v, toNumber(it.x)]]));
    ok &&= Number.isFinite(f) && Math.abs(f - toNum(val)) <= 1e-9 * Math.max(1, Math.abs(f));
  }
  if (n === 0) return null;
  const what = `each of the ${n} value${n === 1 ? '' : 's'} used`;
  return exactAll
    ? { method: 'Independent exact recomputation of each value', passed: ok, detail: ok ? `${what} was recomputed exactly by a separate method and agrees ✓` : 'an independent exact recomputation disagrees ✗' }
    : { method: 'Independent floating-point recomputation of each value', passed: ok, detail: ok ? `${what} was recomputed (in floating point where an exact recomputation was not available) and agrees to a relative 1e-9 ✓` : 'an independent recomputation disagrees ✗' };
}

function piecewiseGraph(def: Def, bounds: readonly Rational[]): GraphData[] {
  try {
    const lo = Math.min(-5, ...bounds.map((b) => toNumber(b) - 3)); const hi = Math.max(5, ...bounds.map((b) => toNumber(b) + 3));
    const series = def.pieces!.slice(0, 6).map((p) => {
      const pts: [number, number][] = [];
      for (let i = 0; i <= 60; i++) { const x = lo + ((hi - lo) * i) / 60; if (!p.cond.every((c) => (c.op === '<' ? x < toNumber(c.at) : c.op === '≤' ? x <= toNumber(c.at) : c.op === '>' ? x > toNumber(c.at) : c.op === '≥' ? x >= toNumber(c.at) : Math.abs(x - toNumber(c.at)) < 1e-12))) continue; const y = fnum(p.expr, new Map([[def.v, x]])); if (Number.isFinite(y) && Math.abs(y) < 1e6) pts.push([x, y]); }
      return { label: `${p.text} for ${condText(p.cond, def.v)}`, points: pts };
    }).filter((s) => s.points.length > 0);
    if (series.length === 0) return [];
    const ys = series.flatMap((s) => s.points.map((p) => p[1]));
    const keyPoints: KeyPoint[] = [];
    for (const b of bounds) for (const p of def.pieces!) { const yb = fnum(p.expr, new Map([[def.v, toNumber(b)]])); if (!Number.isFinite(yb) || !p.cond.some((c) => eq(c.at, b))) continue; keyPoints.push({ label: `${p.cond.some((c) => eq(c.at, b) && (c.op === '≤' || c.op === '≥' || c.op === '=')) ? 'closed' : 'open'} dot (${fq(b)}, ${approx(yb)})`, x: toNumber(b), y: yb }); }
    return [validateGraph({ kind: 'function', title: `${def.name}(${def.v}) (piecewise)`, x: { label: def.v, min: lo, max: hi }, y: { label: `${def.name}(${def.v})`, min: Math.min(...ys), max: Math.max(...ys) === Math.min(...ys) ? Math.max(...ys) + 1 : Math.max(...ys) }, series, keyPoints: keyPoints.slice(0, 20) })];
  } catch { return []; }
}

// ---------- intersections ----------

function intersectionTask(A: Node, B: Node, input: AdvancedInput, budget: Budget): ScientificResult {
  const v = 'x';
  const s = solveEquation(A, B, budget, v);
  const r: Mutable = baseResult('mathematics', 'intersection');
  r.interpretation = `Points where y = ${printNode(A)} and y = ${printNode(B)} meet`;
  const roots: { x: number; xT: string; yT: string; y: number }[] = [];
  for (const g of s.roots) {
    if (g.kind === 'rational') roots.push({ x: toNumber(g.q), xT: fq(g.q), yT: exactAt(A, v, g.q, budget), y: fnum(A, new Map([[v, toNumber(g.q)]])) });
    else { const d = toNumber(g.s) * Math.sqrt(Number(g.rad)); for (const sg of [-1, 1]) { const x = toNumber(g.p) + sg * d; const sr = formatValue({ kind: 'surd', coef: g.s, rad: g.rad }); roots.push({ x, xT: `${isZero(g.p) ? '' : `${fq(g.p)} `}${sg < 0 ? '- ' : isZero(g.p) ? '' : '+ '}${sr}`.trim(), yT: approx(fnum(A, new Map([[v, x]]))), y: fnum(A, new Map([[v, x]])) }); } }
  }
  if (!s.complete) throw new UnsupportedError('unsupported', 'The intersection points cannot all be found exactly with the supported methods.');
  roots.sort((p, q) => p.x - q.x);
  r.steps = [
    { text: 'At an intersection both y-values are equal, so set the expressions equal.', math: `${printNode(A)} = ${printNode(B)}` },
    ...s.steps.slice(0, 6),
    { text: 'Substitute each x-value into either equation to find y.', math: roots.length === 0 ? 'no real solutions: the graphs do not meet' : roots.map((p) => `x = ${p.xT} → y = ${p.yT}`).join('; '), checked: true },
  ];
  r.answer = { text: roots.length === 0 ? 'the graphs do not intersect (no real solutions)' : roots.map((p) => `(${p.xT}, ${p.yT})`).join(' and ') };
  const ok = roots.every((p) => Math.abs(fnum(A, new Map([[v, p.x]])) - fnum(B, new Map([[v, p.x]]))) < 1e-7 * Math.max(1, Math.abs(p.y)));
  r.verification = { method: 'Substitution into both equations', passed: ok, detail: ok ? 'each point lies on both graphs ✓' : 'a point does not lie on both graphs' };
  if (roots.length === 1 && s.roots[0]?.kind === 'rational' && s.roots[0].multiplicity === 2) r.notices = ['A repeated root: the graphs touch (are tangent) at this point rather than crossing.'];
  r.concepts = [concept('Intersection of graphs', 'The x-coordinates of the intersection points are the solutions of f(x) = g(x).')];
  r.hints = ['Set the two expressions equal to each other.', 'Solve the resulting equation.', 'Substitute back to get the y-coordinates.'];
  r.examTips = ['Give both coordinates of each point.'];
  try {
    const lo = Math.min(-6, ...roots.map((p) => Math.floor(p.x) - 2)); const hi = Math.max(6, ...roots.map((p) => Math.ceil(p.x) + 2));
    if (hi - lo <= 400) {
      const pts = (n: Node) => { const out: [number, number][] = []; for (let i = 0; i <= 120; i++) { const x = lo + ((hi - lo) * i) / 120; const y = fnum(n, new Map([[v, x]])); if (Number.isFinite(y) && Math.abs(y) < 1e6) out.push([x, y]); } return out; };
      const a = pts(A); const b = pts(B); const ys = [...a, ...b].map((p) => p[1]);
      if (a.length > 0 && b.length > 0) r.graphs = [validateGraph({ kind: 'function', title: 'Intersection of two graphs', x: { label: 'x', min: lo, max: hi }, y: { label: 'y', min: Math.min(...ys), max: Math.max(...ys) }, series: [{ label: `y = ${printNode(A)}`, points: a }, { label: `y = ${printNode(B)}`, points: b }], keyPoints: roots.slice(0, 10).map((p) => ({ label: `(${p.xT}, ${p.yT})`, x: p.x, y: p.y })) })];
    }
  } catch { /* optional */ }
  const claim = studentClaim(input.lines);
  if (claim !== null) {
    const pts = [...claim.matchAll(/\(\s*(-?\d+(?:\.\d+)?(?:\/\d+)?)\s*,\s*(-?\d+(?:\.\d+)?(?:\/\d+)?)\s*\)/g)].map((m) => [toNumber(parseExactNumber(m[1]!)), toNumber(parseExactNumber(m[2]!))] as const);
    const match = pts.length === roots.length && pts.every(([x, y]) => roots.some((p) => Math.abs(p.x - x) < 1e-6 && Math.abs(p.y - y) < 1e-6));
    const onlyX = pts.length === 0 && /x\s*=/.test(claim);
    r.status = 'checked';
    r.work = match ? { status: 'correct', findings: [], checkedSteps: [{ line: claim, ok: true }] } : { status: onlyX ? 'unverifiable' : 'incorrect', checkedSteps: [{ line: claim, ok: onlyX ? null : false }], findings: onlyX ? [] : [{ kind: 'final-answer', step: 0, stepText: claim, confidence: 'certain', issue: 'Your intersection points do not match.', why: 'Each intersection point must lie on both graphs.', correction: r.answer.text, hint: 'Substitute your points into both equations.' }] };
    if (onlyX) r.notices = [...r.notices, 'Give the intersection as coordinate points (x, y) so they can be checked.'];
  }
  return Object.freeze(r);
}

// ---------- key features (polynomial and rational) ----------

function featuresTask(f: Node, budget: Budget): ScientificResult {
  const v = 'x';
  const R = ratFrom(f, budget);
  if (variablesOf(R.n).concat(variablesOf(R.d)).some((w) => w !== v)) throw new UnsupportedError('unsupported', 'Key features are supported for functions of x only.');
  const g = polyGcd(R.n, R.d, v, budget);
  const N = polyDivide(R.n, g, v, budget).quotient; const D = polyDivide(R.d, g, v, budget).quotient;
  const holesRoots = isConstant(g) ? [] : realRoots(g, v, budget);
  const steps: Step[] = []; const parts: string[] = []; const kp: KeyPoint[] = [];
  const val = (x: number) => uniEval(N, v, x) / uniEval(D, v, x);
  const yInt = uniEval(R.d, v, 0) === 0 ? null : val(0);
  const xInts = realRoots(N, v, budget).filter((r) => Math.abs(uniEval(D, v, r.x)) > 1e-12 && !holesRoots.some((h) => Math.abs(h.x - r.x) < 1e-12));
  steps.push({ text: 'x-intercepts: solve f(x) = 0 (numerator = 0, denominator ≠ 0).', math: xInts.length === 0 ? 'none' : xInts.map((r) => `(${r.text}, 0)`).join(', ') });
  parts.push(`x-intercepts: ${xInts.length === 0 ? 'none' : xInts.map((r) => `(${r.text}, 0)`).join(', ')}`);
  for (const r of xInts) kp.push({ label: `x-intercept (${r.text}, 0)`, x: r.x, y: 0 });
  if (yInt !== null) { const exactY = exactAt(f, v, ZERO, budget); steps.push({ text: 'y-intercept: substitute x = 0.', math: `(0, ${exactY})` }); parts.push(`y-intercept: (0, ${exactY})`); kp.push({ label: `y-intercept (0, ${exactY})`, x: 0, y: yInt }); }
  else { steps.push({ text: 'y-intercept: f(0) is undefined.', math: 'none' }); parts.push('y-intercept: none'); }
  // Turning points: numerator of the derivative N'D − ND'.
  const dU = (p: Poly) => { const c = uniCoefficients(p, v); return polyFromUni(c.slice(1).map((q, i) => mul(q, Q(BigInt(i + 1)))), v); };
  const num = polySub(polyMul(dU(N), D, budget), polyMul(N, dU(D), budget));
  if (!polyIsZero(num) && degreeIn(num, v) <= LIMITS.maxDegree) {
    let crit: Root[] = [];
    try { crit = realRoots(num, v, budget).filter((r) => Math.abs(uniEval(D, v, r.x)) > 1e-12); } catch { steps.push({ text: 'Turning points: the derivative equation cannot be solved exactly with the supported methods.', math: '' }); }
    const tps: string[] = [];
    for (const c of crit) {
      const h = 1e-4 * Math.max(1, Math.abs(c.x));
      const sl = uniEval(num, v, c.x - h) / uniEval(D, v, c.x - h) ** 2; const sr = uniEval(num, v, c.x + h) / uniEval(D, v, c.x + h) ** 2;
      const kind = sl > 0 && sr < 0 ? 'local maximum' : sl < 0 && sr > 0 ? 'local minimum' : 'stationary point of inflection';
      const yT = c.exact !== null ? (() => { const d = polyEval(D, new Map([[v, c.exact!]])); return isZero(d) ? approx(val(c.x)) : fq(div(polyEval(N, new Map([[v, c.exact!]])), d)); })() : approx(val(c.x));
      tps.push(`${kind} at (${c.text}, ${yT})`); kp.push({ label: `${kind} (${c.text}, ${yT})`, x: c.x, y: val(c.x) });
    }
    steps.push({ text: "Turning points: solve f′(x) = 0 and check the sign of f′ on each side.", math: tps.length === 0 ? 'none' : tps.join('; ') });
    parts.push(`turning points: ${tps.length === 0 ? 'none' : tps.join('; ')}`);
  }
  const guides: GuideLine[] = [];
  if (!isConstant(D)) {
    const va = realRoots(D, v, budget);
    for (const a of va.slice(0, 6)) guides.push({ kind: 'vertical-asymptote', label: `x = ${a.text}`, x: a.x });
    steps.push({ text: 'Vertical asymptotes: where the simplified denominator is 0.', math: va.length === 0 ? 'none' : va.map((r) => `x = ${r.text}`).join(', ') });
    parts.push(`vertical asymptotes: ${va.length === 0 ? 'none' : va.map((r) => `x = ${r.text}`).join(', ')}`);
    const dn = degreeIn(N, v); const dd = degreeIn(D, v);
    const lead = (p: Poly) => uniCoefficients(p, v).at(-1)!;
    const ha = dn < dd ? 'y = 0' : dn === dd ? `y = ${fq(div(lead(N), lead(D)))}` : dn === dd + 1 ? `oblique asymptote y = ${printPoly(polyDivide(N, D, v, budget).quotient, [v])}` : 'none (the function grows faster than linearly)';
    if (dn < dd) guides.push({ kind: 'horizontal-asymptote', label: 'y = 0', intercept: 0 });
    else if (dn === dd) guides.push({ kind: 'horizontal-asymptote', label: `y = ${fq(div(lead(N), lead(D)))}`, intercept: toNumber(div(lead(N), lead(D))) });
    else if (dn === dd + 1) { const q = uniCoefficients(polyDivide(N, D, v, budget).quotient, v); guides.push({ kind: 'oblique-asymptote', label: `y = ${printPoly(polyDivide(N, D, v, budget).quotient, [v])}`, slope: toNumber(q[1] ?? ZERO), intercept: toNumber(q[0] ?? ZERO) }); }
    steps.push({ text: 'End behaviour: compare the degrees of numerator and denominator.', math: ha });
    parts.push(`${dn <= dd ? 'horizontal asymptote' : 'end behaviour'}: ${ha}`);
  } else {
    const c = uniCoefficients(N, v); const d = c.length - 1; const a = c[d] ?? ZERO;
    const right = a.n > 0n ? '+∞' : '−∞'; const left = d % 2 === 0 ? right : a.n > 0n ? '−∞' : '+∞';
    steps.push({ text: 'End behaviour from the leading term.', math: `as x → −∞, y → ${left}; as x → +∞, y → ${right}` });
    if (d > 0) parts.push(`end behaviour: y → ${left} as x → −∞ and y → ${right} as x → +∞`);
  }
  if (holesRoots.length > 0) { const hs = holesRoots.filter((h) => Math.abs(uniEval(D, v, h.x)) > 1e-12).map((h) => `(${h.text}, ${approx(val(h.x))})`); if (hs.length > 0) { steps.push({ text: 'Holes: factors that cancel from the numerator and denominator.', math: hs.join(', ') }); parts.push(`hole${hs.length > 1 ? 's' : ''} at ${hs.join(', ')}`); } }
  const r: Mutable = baseResult('mathematics', 'graph-features');
  r.interpretation = `Key features of y = ${printNode(f)}`;
  r.steps = steps; r.answer = { text: parts.join('; ') };
  const ok = xInts.every((x) => Math.abs(val(x.x)) < 1e-9);
  r.verification = { method: 'Substitution', passed: ok, detail: 'each x-intercept gives y = 0 ✓' };
  r.concepts = [concept('Key features', 'Intercepts, turning points, asymptotes and end behaviour together determine the shape of a graph.')];
  r.hints = ['Set y = 0 and x = 0 for the intercepts.', 'Differentiate (or use the vertex) for turning points.', 'For fractions, look where the denominator is zero.'];
  r.examTips = ['Label every intercept and turning point with coordinates on a sketch.'];
  try { const g = graphExpression(f, v, budget); r.graphs = [guides.length === 0 ? g : validateGraph({ ...g, guides })]; } catch { /* optional */ }
  return Object.freeze(r);
}

// ---------- capability ----------

/** Batch 4: a bare expression in x after "domain/range/asymptotes of", or null (a list of numbers is not one). */
function bareExpression(line: string): string | null {
  const m = /\b(?:domain|range|asymptotes?|key features|turning points?|features)\s+(?:and\s+(?:the\s+)?(?:domain|range)\s+)?of\s+(?:the\s+)?(?:function\s+|graph\s+of\s+|curve\s+)?(.+?)\s*[.?]?\s*$/i.exec(line);
  if (m === null) return null;
  const e = m[1]!.trim();
  if (/=/.test(e) || !/\bx\b|\dx|x\s*[\^)+\-*/]|\(x/.test(e) || /^-?\d+(\.\d+)?\s*(,\s*-?\d+(\.\d+)?\s*)+$/.test(e)) return null;
  return e;
}

const FN_WORDS = /inverse|f\s*\^\s*\(?-1|f⁻¹|domain|range|compos|∘|\b[a-h]\s*\(\s*[a-h]\s*\(|transform|stretch|reflect|translat|piecewise|\bif\b.*\b(x|t)\s*[<>≤≥]|continu|intersect|meet|key features|asymptote|turning points? of/;

export const FUNCTIONS: AdvancedCapability = Object.freeze({
  id: 'functions', topic: 'functions',
  matches: (l: string) => FN_WORDS.test(l),
  analyze: (input: AdvancedInput, budget: Budget) => {
    const text = input.text;
    const lower = input.lower;
    if (/transform|stretch|reflect|translat|maps? .*f\(x\) (on)?to/.test(lower) && /f\s*\(/.test(text)) { const t = transformationTask(text, budget); if (t !== null) return t; }
    const defs = readDefinitions(text);
    const comp = /\(\s*([a-h])\s*[∘o]\s*([a-h])\s*\)\s*\(\s*([^()]+?)\s*\)/.exec(text) ?? /\b([a-h])\s*\(\s*([a-h])\s*\(\s*([^()]+?)\s*\)\s*\)/.exec(text);
    if (comp !== null && defs.length > 0) return compositionTask(defs, comp[1]!, comp[2]!, comp[3]!, input, budget);
    const piecewise = defs.find((d) => d.pieces !== null);
    if (piecewise !== undefined) return piecewiseTask(piecewise, text, budget);
    if (/inverse|\^\s*\(?-1|⁻¹/.test(lower)) {
      const d = defs[0] ?? (() => { const m = /y\s*=\s*(.+?)\s*$/.exec(text.split('\n')[0]!); return m === null ? undefined : readDefinitions(`f(x) = ${m[1]}`)[0]; })();
      if (d === undefined) return null;
      return inverseTask(d, input, budget);
    }
    if (/\bdomain\b|\brange\b/.test(lower) && defs.length > 0) return domainTask(defs[0]!, /\brange\b/.test(lower), budget);
    if (/\bdomain\b|\brange\b/.test(lower)) { const m = /y\s*=\s*([^,;\n]+?)\s*[.?]?\s*$/.exec(text.split('\n')[0]!); if (m !== null) return domainTask(readDefinitions(`f(x) = ${m[1]}`)[0]!, /\brange\b/.test(lower), budget); }
    // Batch 4: "the domain of 1/(x − 3)", "the range of x^2 + 1" with a bare expression in x (never a data list).
    const bare = bareExpression(text.split('\n')[0]!);
    if (bare !== null && /\bdomain\b|\brange\b/.test(lower)) return domainTask(readDefinitions(`f(x) = ${bare}`)[0]!, /\brange\b/.test(lower), budget);
    if (bare !== null && /key features|asymptote|turning points? of|sketch the graph of|features of the graph/.test(lower)) return featuresTask(parseExpr(bare), budget);
    if (/intersect|meet|cross/.test(lower)) {
      const ys = [...text.matchAll(/(?:y|[a-h]\(x\))\s*=\s*([^,;\n]+?)(?=\s*(?:,|;|\band\b|\n|$|\.\s|\?)|\s+(?:meet|intersect|cross))/g)].map((m) => m[1]!.replace(/\.$/, ''));
      if (ys.length === 2) return intersectionTask(parseExpr(ys[0]!), parseExpr(ys[1]!), input, budget);
      if (defs.length === 2 && defs.every((d) => d.body !== null)) return intersectionTask(defs[0]!.body!, defs[1]!.body!, input, budget);
      return null;
    }
    if (/key features|asymptote|turning points? of|sketch the graph of|features of the graph/.test(lower)) {
      const m = /(?:y|f\(x\))\s*=\s*([^,;\n]+?)\s*[.?]?\s*$/.exec(text.split('\n')[0]!);
      if (m === null) return null;
      return featuresTask(parseExpr(m[1]!), budget);
    }
    return null;
  },
});
