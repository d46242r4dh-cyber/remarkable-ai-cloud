// Agent 3: functions and their graphs: lines (slope, intercepts), quadratics (vertex,
// axis, intercepts) and bounded graph sampling that splits at undefined points.
import { LIMITS, LimitError, ScienceDomainError, UnsupportedError } from './shared/limits.ts';
import type { Budget } from './shared/limits.ts';
import type { GraphData, KeyPoint, Series } from './shared/graphs.ts';
import { validateGraph } from './shared/graphs.ts';
import type { Step } from './shared/result.ts';
import { Q, ZERO, ONE, add, sub, mul, div, neg, eq, isZero, sign, formatRational, toNumber, fromNumber } from './rational.ts';
import type { Rational } from './rational.ts';
import type { Node } from './parser.ts';
import { printNode, parseStatement } from './parser.ts';
import { polyFromNode, polySub, variablesOf, totalDegree, constantOf, printPoly, polyFromUni, uniCoefficients, degreeIn } from './polynomial.ts';
import type { Poly } from './polynomial.ts';
import { evaluate, exact, toNum } from './evaluate.ts';
import { quadraticRoots } from './solve.ts';

export interface LineFeatures {
  readonly slope: string;
  readonly yIntercept: string;
  readonly xIntercept: string;
  readonly equation: string;
  readonly steps: readonly Step[];
  readonly slopeValue?: Rational;
  readonly interceptValue?: Rational;
  /** The x-intercept as a value (also the x of a vertical line); absent when there is none or every point is one. */
  readonly xInterceptValue?: Rational;
}

const pt = (x: Rational, y: Rational): string => `(${formatRational(x)}, ${formatRational(y)})`;
function coef(p: Poly, v: string): Rational { return p.get(`${v}^1`)?.c ?? ZERO; }

/** Features of a straight line given as an equation in x and y. */
export function lineFeatures(e: { lhs: Node; rhs: Node }, budget: Budget): LineFeatures {
  const P = polySub(polyFromNode(e.lhs, budget), polyFromNode(e.rhs, budget));
  const vars = variablesOf(P);
  if (vars.some((v) => v !== 'x' && v !== 'y') || totalDegree(P) !== 1) throw new UnsupportedError('unsupported', 'This is not the equation of a straight line in x and y.');
  const A = coef(P, 'x'); const B = coef(P, 'y'); const C = constantOf(P);
  const steps: Step[] = [{ text: 'Write the equation in the form Ax + By + C = 0.', math: `${printPoly(P, ['x', 'y'])} = 0` }];
  if (isZero(B)) {
    const xv = div(neg(C), A);
    steps.push({ text: 'There is no y term, so every point has the same x value: the line is vertical and its slope is undefined.' });
    return { slope: 'undefined (vertical line)', yIntercept: isZero(xv) ? 'every point (the line is the y-axis)' : 'none (vertical line)', xIntercept: pt(xv, ZERO), equation: `x = ${formatRational(xv)}`, steps, xInterceptValue: xv };
  }
  const m = div(neg(A), B); const b = div(neg(C), B);
  const equation = `y = ${printPoly(polyFromUni([b, m], 'x'))}`;
  steps.push({ text: 'Solve for y to get slope-intercept form y = mx + b.', math: equation });
  steps.push({ text: `The slope m is the coefficient of x: m = ${formatRational(m)}. The y-intercept is b = ${formatRational(b)}.` });
  let xInt: string; let xIntV: Rational | undefined;
  if (isZero(m)) xInt = isZero(b) ? 'every point (the line is the x-axis)' : 'none (horizontal line)';
  else { const xv = div(neg(b), m); xIntV = xv; xInt = pt(xv, ZERO); steps.push({ text: `x-intercept: set y = 0, so 0 = ${printPoly(polyFromUni([b, m], 'x'))}, giving x = ${formatRational(xv)}.` }); }
  return { slope: formatRational(m), yIntercept: pt(ZERO, b), xIntercept: xInt, equation, steps, slopeValue: m, interceptValue: b, ...(xIntV === undefined ? {} : { xInterceptValue: xIntV }) };
}

// ---------- independent checks (label audit) ----------
// Each check substitutes the stated values into the ORIGINAL equation with the tree evaluator, a
// separate path from the polynomial algebra that produced them. Values are exact rationals, so a
// check either agrees exactly or fails. null: the check could not be run (no label is claimed).

export interface Check { readonly passed: boolean; readonly detail: string }

function exactAtPoint(n: Node, vars: Readonly<Record<string, Rational>>, budget: Budget): Rational | null {
  try {
    const v = evaluate(n, { budget, vars: new Map(Object.entries(vars).map(([k, q]) => [k, exact(q)])) });
    return v.kind === 'exact' ? v.q : null;
  } catch (e) { if (e instanceof ScienceDomainError || e instanceof UnsupportedError) return null; throw e; }
}

/** Points on the stated line satisfy the original equation (two points fix a line; the x-intercept too). */
export function checkLine(e: { lhs: Node; rhs: Node }, f: LineFeatures, budget: Budget): Check | null {
  const pts: [Rational, Rational][] = f.slopeValue === undefined
    ? (f.xInterceptValue === undefined ? [] : [[f.xInterceptValue, ZERO], [f.xInterceptValue, ONE]])
    : [[ZERO, f.interceptValue!], [ONE, add(f.slopeValue, f.interceptValue!)], ...(f.xInterceptValue === undefined ? [] : [[f.xInterceptValue, ZERO] as [Rational, Rational]])];
  if (pts.length === 0) return null;
  let ok = true;
  for (const [x, y] of pts) {
    const l = exactAtPoint(e.lhs, { x, y }, budget); const r = exactAtPoint(e.rhs, { x, y }, budget);
    if (l === null || r === null) return null;
    ok &&= eq(l, r);
  }
  return { passed: ok, detail: `${pts.map(([x, y]) => pt(x, y)).join(', ')} ${ok ? 'all satisfy' : 'do NOT all satisfy'} ${printNode(e.lhs)} = ${printNode(e.rhs)}${ok ? ' ✓' : ''}` };
}

/** Both given points satisfy the stated equation of the line (read back from its printed text). */
export function checkTwoPoints(p1: readonly [Rational, Rational], p2: readonly [Rational, Rational], equation: string, budget: Budget): Check | null {
  let st;
  try { st = parseStatement(equation); } catch { return null; }
  if (st.kind !== 'equation') return null;
  let ok = true;
  for (const [x, y] of [p1, p2]) {
    const l = exactAtPoint(st.lhs, { x, y }, budget); const r = exactAtPoint(st.rhs, { x, y }, budget);
    if (l === null || r === null) return null;
    ok &&= eq(l, r);
  }
  return { passed: ok, detail: `${pt(p1[0], p1[1])} and ${pt(p2[0], p2[1])} ${ok ? 'both satisfy' : 'do NOT both satisfy'} ${equation}${ok ? ' ✓' : ''}` };
}

/**
 * The stated features of y = f(x) agree with f itself: f(h) = k, f(h − 1) = f(h + 1), f(h ± 1) lies
 * on the side the parabola opens to, f(0) = c, and each x-intercept gives 0. Irrational intercepts
 * p ± s√r are checked by their sum and product against coefficients read from f(−1), f(0), f(1);
 * "no x-intercepts" by the vertex lying on the side the parabola opens to.
 */
export function checkQuadratic(f: Node, a: Rational, b: Rational, c: Rational, vertex: readonly [Rational, Rational], budget: Budget): Check | null {
  const y = (x: Rational) => exactAtPoint(f, { x }, budget);
  const [h, k] = vertex;
  const y0 = y(ZERO); const y1 = y(ONE); const ym1 = y(neg(ONE)); const yh = y(h); const yl = y(sub(h, ONE)); const yr = y(add(h, ONE));
  if (y0 === null || y1 === null || ym1 === null || yh === null || yl === null || yr === null) return null;
  const A = sub(div(add(y1, ym1), Q(2n)), y0); const B = div(sub(y1, ym1), Q(2n));
  if (isZero(A)) return { passed: false, detail: 'f is not quadratic when evaluated directly ✗' };
  const fails: string[] = [];
  if (!eq(yh, k)) fails.push(`f(${formatRational(h)}) = ${formatRational(yh)}, not ${formatRational(k)}`);
  if (!eq(yl, yr)) fails.push(`f is not symmetric about x = ${formatRational(h)}`);
  if (isZero(sub(yr, k)) || sign(sub(yr, k)) !== sign(a)) fails.push('the vertex is not the stated minimum or maximum');
  if (!eq(y0, c)) fails.push(`f(0) = ${formatRational(y0)}, not ${formatRational(c)}`);
  const roots = quadraticRoots(a, b, c).roots;
  if (roots.length === 0 && (isZero(k) || sign(k) !== sign(A))) fails.push('the graph does reach the x-axis');
  for (const rt of roots) {
    if (rt.kind === 'rational') { const v = y(rt.q); if (v === null) return null; if (!isZero(v)) fails.push(`f(${formatRational(rt.q)}) = ${formatRational(v)}, not 0`); }
    else if (!eq(mul(Q(2n), rt.p), div(neg(B), A)) || !eq(sub(mul(rt.p, rt.p), mul(mul(rt.s, rt.s), Q(rt.rad))), div(y0, A))) fails.push('the sum or product of the irrational x-intercepts does not match f');
  }
  if (fails.length > 0) return { passed: false, detail: `${fails.join('; ')} ✗` };
  return { passed: true, detail: `y(${formatRational(h)}) = ${formatRational(k)} (vertex); y(${formatRational(sub(h, ONE))}) = y(${formatRational(add(h, ONE))}) (axis x = ${formatRational(h)}); y(0) = ${formatRational(c)}; ${roots.length === 0 ? 'the vertex lies on the side the parabola opens to, so there is no x-intercept' : 'each x-intercept gives y = 0'} ✓` };
}

/** Slope and line equation through two points. */
export function slopeThroughPoints(p1: readonly [Rational, Rational], p2: readonly [Rational, Rational]): { slope: string; equation: string; steps: Step[] } {
  const [x1, y1] = p1; const [x2, y2] = p2;
  const dx = sub(x2, x1); const dy = sub(y2, y1);
  if (isZero(dx)) {
    if (isZero(dy)) throw new UnsupportedError('ambiguous', 'The two points are the same, so they do not determine a line.');
    return { slope: 'undefined (vertical line)', equation: `x = ${formatRational(x1)}`, steps: [{ text: `Both points have x = ${formatRational(x1)}, so the line is vertical and its slope is undefined (division by zero).` }] };
  }
  const m = div(dy, dx); const b = sub(y1, mul(m, x1));
  const equation = `y = ${printPoly(polyFromUni([b, m], 'x'))}`;
  return {
    slope: formatRational(m), equation,
    steps: [
      { text: `Slope m = (y₂ - y₁)/(x₂ - x₁) = (${formatRational(y2)} - ${formatRational(y1)})/(${formatRational(x2)} - ${formatRational(x1)}) = ${formatRational(dy)}/${formatRational(dx)} = ${formatRational(m)}.`, checked: true },
      { text: `Find b from y = mx + b with ${pt(x1, y1)}: b = ${formatRational(y1)} - (${formatRational(m)})(${formatRational(x1)}) = ${formatRational(b)}.`, checked: true },
      { text: 'Write the equation.', math: equation },
    ],
  };
}

export interface QuadraticFeatures {
  readonly vertex: string; readonly axis: string; readonly opens: 'upward' | 'downward';
  readonly yIntercept: string; readonly xIntercepts: readonly string[];
  readonly vertexValue: readonly [Rational, Rational];
  readonly steps: readonly Step[];
}

export function quadraticFeatures(a: Rational, b: Rational, c: Rational): QuadraticFeatures {
  const h = div(neg(b), mul(Q(2n), a));
  const k = add(mul(mul(a, h), h), add(mul(b, h), c));
  const q = quadraticRoots(a, b, c);
  const xs = q.roots.flatMap((r) => {
    if (r.kind === 'rational') return [pt(r.q, ZERO)];
    const s = `${formatRational(r.s) === '1' ? '' : formatRational(r.s)}√${r.rad}`;
    // P2: "(-√2, 0)", never "(0 - √2, 0)".
    if (isZero(r.p)) return [`(-${s}, 0)`, `(${s}, 0)`];
    return [`(${formatRational(r.p)} - ${s}, 0)`, `(${formatRational(r.p)} + ${s}, 0)`];
  });
  return {
    vertex: pt(h, k), axis: `x = ${formatRational(h)}`, opens: sign(a) > 0 ? 'upward' : 'downward', yIntercept: pt(ZERO, c), xIntercepts: xs, vertexValue: [h, k],
    steps: [
      { text: `Axis of symmetry: x = -b/(2a) = ${formatRational(h)}.`, checked: true },
      { text: `Vertex: substitute x = ${formatRational(h)} to get y = ${formatRational(k)}, so the vertex is ${pt(h, k)}.`, checked: true },
      { text: `a = ${formatRational(a)} is ${sign(a) > 0 ? 'positive, so the parabola opens upward (the vertex is a minimum)' : 'negative, so the parabola opens downward (the vertex is a maximum)'}.` },
      { text: `y-intercept: set x = 0 to get ${pt(ZERO, c)}.` },
      { text: xs.length === 0 ? 'The discriminant is negative, so the graph does not cross the x-axis.' : `x-intercepts: ${xs.join(' and ')}.` },
    ],
  };
}

/** Sample y = f(var) into bounded graph data, splitting at undefined or unbounded points. */
export function graphExpression(f: Node, v: string, budget: Budget, range?: readonly [number, number], fname = 'y'): GraphData {
  const keyPoints: KeyPoint[] = [];
  let lo = range?.[0] ?? -10; let hi = range?.[1] ?? 10;
  try {
    const P = polyFromNode(f, budget);
    if (variablesOf(P).every((x) => x === v) && degreeIn(P, v) <= 2) {
      const [c = ZERO, b = ZERO, a = ZERO] = uniCoefficients(P, v);
      keyPoints.push({ label: `${v === 'x' ? 'y' : fname}-intercept`, x: 0, y: toNumber(c) });
      if (!isZero(a)) {
        const qf = quadraticFeatures(a, b, c);
        keyPoints.push({ label: `vertex ${qf.vertex}`, x: toNumber(qf.vertexValue[0]), y: toNumber(qf.vertexValue[1]) });
        for (const r of quadraticRoots(a, b, c).roots) {
          if (r.kind === 'rational') keyPoints.push({ label: `x-intercept (${formatRational(r.q)}, 0)`, x: toNumber(r.q), y: 0 });
          else { const d = toNumber(r.s) * Math.sqrt(Number(r.rad)); keyPoints.push({ label: 'x-intercept', x: toNumber(r.p) - d, y: 0 }, { label: 'x-intercept', x: toNumber(r.p) + d, y: 0 }); }
        }
      } else if (!isZero(b)) keyPoints.push({ label: 'x-intercept', x: toNumber(div(neg(c), b)), y: 0 });
    }
  } catch (e) { if (!(e instanceof UnsupportedError)) throw e; }
  if (range === undefined) for (const p of keyPoints) { lo = Math.min(lo, Math.floor(p.x - 2)); hi = Math.max(hi, Math.ceil(p.x + 2)); }
  if (hi - lo > 2_000 || !Number.isFinite(lo) || !Number.isFinite(hi)) throw new LimitError('maxMagnitude', 'The graph range is too wide.');
  const n = LIMITS.maxGraphPoints;
  const qlo = fromNumber(lo); const span = sub(fromNumber(hi), qlo);
  // S6-F03: values that exist but lie far above or below the window are not "no real values".
  // First clip relative to the x-range (keeps asymptotes readable); if that removes every
  // point, sample again without that clip, bounded by a fixed magnitude limit.
  let clipped = 0;
  const sample = (yClip: number): Series[] => {
    const out: Series[] = [];
    let cur: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const xq = add(qlo, div(mul(span, Q(BigInt(i))), Q(BigInt(n - 1))));
      let y: number | null = null;
      try {
        const val = evaluate(f, { budget, vars: new Map([[v, exact(xq)]]) });
        y = toNum(val);
        if (Number.isFinite(y) && Math.abs(y) > yClip) { clipped++; y = null; }
        else if (!Number.isFinite(y)) y = null;
      } catch (e) {
        if (!(e instanceof ScienceDomainError) && !(e instanceof LimitError && e.limit === 'maxMagnitude')) throw e;
      }
      if (y === null) { if (cur.length > 0) out.push({ label: `${fname} = ${printNode(f)}`, points: cur }); cur = []; }
      else cur.push([Number(toNumber(xq).toPrecision(12)), Number(y.toPrecision(12))]);
    }
    if (cur.length > 0) out.push({ label: `${fname} = ${printNode(f)}`, points: cur });
    return out;
  };
  let series = sample(50 * (hi - lo));
  if (series.length === 0 && clipped > 0) series = sample(1e9);
  if (series.length === 0 && clipped > 0) throw new LimitError('maxMagnitude', 'The function has real values in this range, but they are too large to plot.');
  if (series.length === 0) throw new ScienceDomainError('no-real-values', 'The function has no real values in the graphed range.');
  const ys = series.flatMap((s) => s.points.map(([, y]) => y));
  let ymin = Math.min(...ys, ...keyPoints.map((p) => p.y)); let ymax = Math.max(...ys, ...keyPoints.map((p) => p.y));
  if (ymin === ymax) { ymin -= 1; ymax += 1; }
  return validateGraph({
    kind: 'function', title: `Graph of ${fname} = ${printNode(f)}`, x: { label: v, min: lo, max: hi }, y: { label: fname, min: ymin, max: ymax },
    series: series.slice(0, LIMITS.maxGraphSeries), keyPoints: keyPoints.filter((p) => p.x >= lo && p.x <= hi).slice(0, 20),
  });
}
