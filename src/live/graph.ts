// Live bridge: figures in replies. The AI never draws points itself:
// - a "graph" block names functions of x and a range ("y = x^2 - 4; y = 2x + 1; x from -5 to 5");
//   the bridge parses them with Agent 3's restricted parser and computes every point here;
// - a "figure" block is a JSON figure spec (free-body, vectors, circuit, Punnett square, process,
//   table, motion graph) checked by Agent 2's validator; an invalid spec is not drawn, and the
//   reply says why instead.
import { parseExpression } from '../subjects/math/parser.ts';
import type { Node } from '../subjects/math/parser.ts';
import { validateFigure } from '../output/compose/figures/spec.ts';
import type { FigureCheck, Point } from '../output/compose/figures/spec.ts';

const SAMPLES = 400;

function num(n: Node, x: number, depth = 0): number {
  if (depth > 200) return NaN;
  switch (n.t) {
    case 'num': return Number(n.text);
    case 'var': return n.name === 'x' ? x : NaN;
    case 'const': return n.name === 'pi' ? Math.PI : Math.E;
    case 'neg': return -num(n.a, x, depth + 1);
    case 'pct': return num(n.a, x, depth + 1) / 100;
    case 'deg': return num(n.a, x, depth + 1) * Math.PI / 180;
    case 'call': return NaN;
    case 'fn': {
      const a = num(n.a, x, depth + 1);
      switch (n.name) {
        case 'sqrt': return Math.sqrt(a);
        case 'sin': return Math.sin(a);
        case 'cos': return Math.cos(a);
        case 'tan': return Math.tan(a);
        case 'asin': return Math.asin(a);
        case 'acos': return Math.acos(a);
        case 'atan': return Math.atan(a);
        case 'abs': return Math.abs(a);
        case 'ln': return Math.log(a);
        case 'log': return Math.log10(a);
      }
      return NaN;
    }
    case 'bin': {
      const a = num(n.a, x, depth + 1), b = num(n.b, x, depth + 1);
      switch (n.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return a / b;
        case '^': return Math.pow(a, b);
      }
    }
  }
  return NaN;
}

export interface GraphSpec { readonly functions: readonly { label: string; expr: string }[]; readonly xMin: number; readonly xMax: number }

/** Reads "y = x^2 - 4; y = 2x + 1; x from -5 to 5". Unknown parts are ignored, never guessed. */
export function parseGraphSpec(text: string): GraphSpec | { error: string } {
  let xMin = -10, xMax = 10;
  const functions: { label: string; expr: string }[] = [];
  for (const raw of text.split(/[;\n]/).map((s) => s.trim()).filter(Boolean)) {
    const range = /^x\s*(?:from|in|:)?\s*\[?\s*(-?\d+(?:\.\d+)?)\s*(?:to|,|\.\.)\s*(-?\d+(?:\.\d+)?)\s*\]?$/i.exec(raw);
    if (range) { xMin = Number(range[1]); xMax = Number(range[2]); continue; }
    const fn = /^(?:y|[a-z]\s*\(\s*x\s*\))\s*=\s*(.+)$/i.exec(raw);
    const expr = (fn ? fn[1]! : raw).trim();
    functions.push({ label: fn ? raw.replace(/\s+/g, ' ').slice(0, 48) : `y = ${expr}`.slice(0, 48), expr });
  }
  if (!(xMin < xMax) || xMax - xMin > 1e6) return { error: 'the x range is not valid' };
  if (functions.length === 0) return { error: 'no function to draw' };
  return { functions: functions.slice(0, 4), xMin, xMax };
}

/** Computes the points of each function. Breaks a curve where it jumps (e.g. 1/x) instead of joining across. */
export function graphFigure(title: string, text: string): FigureCheck {
  const spec = parseGraphSpec(text);
  if ('error' in spec) return { ok: false, kind: 'graph', title, problems: [spec.error] };
  const series: { label: string; points: Point[] }[] = [];
  const problems: string[] = [];
  for (const f of spec.functions) {
    let node: Node;
    try { node = parseExpression(f.expr.replace(/·|×/g, '*')); } catch { problems.push(`could not read "${f.expr}"`); continue; }
    const ys: (number | null)[] = [];
    const xs: number[] = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const x = spec.xMin + (spec.xMax - spec.xMin) * i / SAMPLES;
      const y = num(node, x);
      xs.push(x);
      ys.push(Number.isFinite(y) && Math.abs(y) < 1e6 ? y : null);
    }
    const finite = ys.filter((y): y is number => y !== null).sort((a, b) => a - b);
    if (finite.length < 2) { problems.push(`"${f.expr}" has no real values in this range`); continue; }
    // Clip far outliers (near asymptotes) to keep the curve readable.
    const lo = finite[Math.floor(finite.length * 0.02)]!, hi = finite[Math.ceil(finite.length * 0.98) - 1]!;
    const span = Math.max(hi - lo, 1e-9);
    let run: Point[] = [];
    let first = true;
    const flush = () => { if (run.length > 1) { series.push({ label: first ? f.label : `${f.label} (cont.)`, points: run }); first = false; } run = []; };
    for (let i = 0; i < xs.length; i++) {
      const y = ys[i];
      if (y === null || y < lo - span || y > hi + span) { flush(); continue; }
      const prev = run[run.length - 1];
      if (prev && Math.abs(y - prev[1]) > span) flush();
      run.push([Number(xs[i]!.toFixed(6)), Number(y.toFixed(6))]);
    }
    flush();
  }
  if (series.length === 0) return { ok: false, kind: 'graph', title, problems: problems.length ? problems : ['nothing to draw'] };
  const check = validateFigure({ kind: 'graph', title, x: { label: 'x' }, y: { label: 'y' }, series: series.slice(0, 4) });
  return check.ok && problems.length > 0 ? { ...check, notes: [...check.notes, ...problems] } : check;
}

/** A JSON figure spec from the AI, validated; never drawn when invalid. */
export function specFigure(text: string): FigureCheck {
  let spec: unknown;
  try { spec = JSON.parse(text); } catch { return { ok: false, kind: 'unknown', title: 'Figure', problems: ['the figure description is not valid JSON'] }; }
  return validateFigure(spec);
}
