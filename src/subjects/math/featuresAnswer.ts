// Agent 3 (P2): the student's answer to a features question ("Find the vertex and intercepts of
// y = x^2 + 1", then "vertex (0, 1); axis of symmetry x = 0; …"). Each feature the student writes is
// compared with the one worked out from the question alone, and a feature the question asks for that the
// answer leaves out is pointed out. Before, the points in the answer were read as a new question: "the
// slope of the line through (0, 1) and (0, 2)" was answered and labelled verified-exact, and a right
// answer was refused ("The two points are the same").
// A decimal is right at the precision written; anything that cannot be read is left unjudged, never
// guessed. Pure text processing and arithmetic: no I/O.
import type { Budget } from './shared/limits.ts';
import type { ErrorFinding, ScientificResult } from './shared/result.ts';
import type { QuestionLine } from './shared/request.ts';
import { fnum, parseExpr, parseStmt } from './advanced/common.ts';
import { polyFromNode, polySub, polyScale, polyEquals } from './polynomial.ts';
import { div, isZero } from './rational.ts';

type Feature = 'vertex' | 'axis' | 'opens' | 'y-intercept' | 'x-intercepts' | 'slope' | 'equation';
interface Item { readonly feature: Feature; readonly value: string; readonly text: string; readonly keyword: boolean }
export interface FeaturesCandidate { readonly from: number; readonly text: string; readonly items: readonly Item[] }

const KEYWORDS: readonly (readonly [Feature, string])[] = [
  ['vertex', String.raw`vertex`],
  ['axis', String.raw`axis(?:\s+of\s+symmetry)?|aos`],
  ['opens', String.raw`opens|direction(?:\s+of\s+opening)?`],
  ['y-intercept', String.raw`y[-\s]?int(?:ercept)?s?`],
  ['x-intercepts', String.raw`x[-\s]?int(?:ercept)?s?|zeros|roots`],
  ['slope', String.raw`slope|gradient`],
  ['equation', String.raw`equation(?:\s+of\s+the\s+line)?`],
];
const KEY = new RegExp(String.raw`(?<![\w-])(?:${KEYWORDS.map(([, p]) => `(${p})`).join('|')})(?![\w-])`, 'gi');
const PREFIX = /^\s*(?:(?:my\s+)?answer(?:\s+is)?|i\s+got|ans)\s*[:=]?\s*/i;
const MAX_ITEMS = 12;
const MAX_TEXT = 400;

/** The features written on one line ("vertex (0, 1); opens up"), or null when the line is anything else. */
function itemsOf(line: string): Item[] | null {
  const out: Item[] = [];
  for (const raw of line.replace(PREFIX, '').split(';')) {
    const seg = raw.trim().replace(/^the\s+/i, '');
    if (seg.length === 0) continue;
    const marks = [...seg.matchAll(KEY)];
    if (marks.length === 0) {
      // A bare equation of a line ("slope 2; y = 2x + 1") is the line's equation.
      if (!/^[xy]\s*=/.test(seg)) return null;
      out.push({ feature: 'equation', value: seg, text: seg, keyword: false });
      continue;
    }
    if (marks[0]!.index !== 0) return null;
    marks.forEach((mk, i) => {
      const end = i + 1 < marks.length ? marks[i + 1]!.index : seg.length;
      const feature = KEYWORDS[mk.slice(1).findIndex((g) => g !== undefined)]![0];
      const text = seg.slice(mk.index, end).replace(/[\s,]+(?:and)?[\s,]*$/i, '').trim();
      const value = seg.slice(mk.index + mk[0].length, end).replace(/^\s*(?:[:=≈]|\bis\b|\bare\b|\bat\b)?\s*/i, '').replace(/[\s,.]+(?:and)?[\s,.]*$/i, '').replace(/[\s.]+$/, '').trim();
      out.push({ feature, value, text, keyword: true });
    });
  }
  return out.length === 0 ? null : out;
}

/** R9-M11 pattern: the trailing lines that are only features are the student's answer, not more question. */
export function featuresCandidate(lines: readonly QuestionLine[]): FeaturesCandidate | null {
  let from = lines.length;
  const items: Item[] = [];
  while (from > 1) {
    const t = lines[from - 1]!.text;
    if (t.length > MAX_TEXT) return null;
    const it = itemsOf(t);
    if (it === null) break;
    items.unshift(...it);
    from -= 1;
  }
  if (from === lines.length || items.length > MAX_ITEMS || !items.some((i) => i.keyword)) return null;
  return { from, text: lines.slice(from).map((l) => l.text.trim()).join('; '), items };
}

// ---------- values ----------

interface Num { readonly x: number; readonly tol: number }
/** A number written exactly or as a decimal; a decimal is taken as rounded at its last written place. */
function numberOf(s: string): Num | null {
  const t = s.trim();
  if (t.length === 0 || t.length > 40 || /[=<>≈]/.test(t)) return null;
  let x: number;
  try { x = fnum(parseExpr(t), new Map()); } catch { return null; }
  if (!Number.isFinite(x)) return null;
  const places = Math.max(0, ...[...t.matchAll(/\d\.(\d+)/g)].map((d) => d[1]!.length));
  return { x, tol: places > 0 ? 0.5 * 10 ** -places + 1e-9 : 1e-9 * Math.max(1, Math.abs(x)) };
}
const near = (student: Num, exact: Num): boolean => Math.abs(student.x - exact.x) <= student.tol + 1e-9 * Math.max(1, Math.abs(exact.x));

/** "(a, b)" split at its top-level comma. */
function pointOf(s: string): [Num, Num] | null {
  const t = s.trim();
  if (!t.startsWith('(') || !t.endsWith(')')) return null;
  const body = t.slice(1, -1);
  let depth = 0; let at = -1;
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) { if (at >= 0) return null; at = i; }
  }
  if (at < 0) return null;
  const a = numberOf(body.slice(0, at)); const b = numberOf(body.slice(at + 1));
  return a === null || b === null ? null : [a, b];
}
const NONE = /^(?:none|no\b.*|there (?:are|is) none|∅)/i;
/** Values of x (or of y, for the y-intercept) written as "(a, 0)", "x = a" or "a"; [] for "none". */
function valuesOf(s: string, axis: 'x' | 'y'): Num[] | null {
  const t = s.trim();
  if (NONE.test(t)) return [];
  const parts = t.split(/\s*(?:\band\b|\bor\b|;|,(?![^(]*\)))\s*/i).filter((p) => p.length > 0);
  if (parts.length === 0 || parts.length > 6) return null;
  const out: Num[] = [];
  for (const p of parts) {
    const pt = pointOf(p);
    if (pt !== null) {
      // The other coordinate of an intercept is 0.
      const [on, off] = axis === 'x' ? pt : [pt[1], pt[0]];
      if (Math.abs(off.x) > off.tol) return null;
      out.push(on);
      continue;
    }
    const body = p.replace(new RegExp(`^${axis}\\s*=\\s*`, 'i'), '');
    const pm = /^±\s*/.test(body);
    const v = numberOf(body.replace(/^±\s*/, ''));
    if (v === null) return null;
    out.push(v);
    if (pm && v.x !== 0) out.push({ x: -v.x, tol: v.tol });
  }
  return out;
}
/** Two lists of values agree when each written value matches a different exact one. */
function sameValues(student: readonly Num[], exact: readonly Num[]): boolean {
  if (student.length !== exact.length) return false;
  const used = new Set<number>();
  return student.every((s) => {
    const i = exact.findIndex((e, k) => !used.has(k) && near(s, e));
    if (i < 0) return false;
    used.add(i);
    return true;
  });
}
/** Two equations of the same line: one is a non-zero multiple of the other. */
function sameLine(student: string, exact: string, budget: Budget): boolean | null {
  try {
    const a = parseStmt(student); const b = parseStmt(exact);
    if (a.kind !== 'equation' || b.kind !== 'equation') return null;
    const P = polySub(polyFromNode(a.lhs, budget), polyFromNode(a.rhs, budget));
    const R = polySub(polyFromNode(b.lhs, budget), polyFromNode(b.rhs, budget));
    const [key, t] = [...R].find(([, u]) => !isZero(u.c)) ?? [];
    if (key === undefined || t === undefined) return null;
    const p = P.get(key);
    const same = p !== undefined && !isZero(p.c) && polyEquals(P, polyScale(R, div(p.c, t.c)));
    // A rounded coefficient ("y = -0.67x + 2") is not judged exactly.
    return same ? true : /\d\.\d/.test(student) ? null : false;
  } catch { return null; }
}

/** Whether the student's feature agrees with the exact one; null when either cannot be read. */
function agrees(feature: Feature, student: string, exact: string, budget: Budget): boolean | null {
  switch (feature) {
    case 'vertex': {
      const s = pointOf(student); const e = pointOf(exact);
      return s === null || e === null ? null : near(s[0], e[0]) && near(s[1], e[1]);
    }
    case 'axis': {
      const s = numberOf(student.replace(/^x\s*=\s*/i, '')); const e = numberOf(exact.replace(/^x\s*=\s*/i, ''));
      return s === null || e === null ? null : near(s, e);
    }
    case 'opens': {
      const dir = (t: string): 'up' | 'down' | null => (/^(?:up|upwards?|concave up)\b/i.test(t) ? 'up' : /^(?:down|downwards?|concave down)\b/i.test(t) ? 'down' : null);
      const s = dir(student); const e = dir(exact);
      return s === null || e === null ? null : s === e;
    }
    case 'y-intercept': case 'x-intercepts': {
      // "every point (the line is the x-axis)" is not judged.
      if (/^every point/i.test(exact)) return null;
      const axis = feature === 'y-intercept' ? 'y' : 'x';
      const s = valuesOf(student, axis); const e = valuesOf(exact.replace(/\s*\((?:vertical|horizontal) line\)$/i, ''), axis);
      return s === null || e === null ? null : sameValues(s, e);
    }
    case 'slope': {
      const undefinedSlope = (t: string) => /^undefined\b/i.test(t);
      if (undefinedSlope(exact) || undefinedSlope(student)) return undefinedSlope(exact) === undefinedSlope(student) ? true : numberOf(student) === null && !undefinedSlope(student) ? null : false;
      const s = numberOf(student); const e = numberOf(exact);
      return s === null || e === null ? null : near(s, e);
    }
    case 'equation': return sameLine(student, exact, budget);
  }
}

const NAMES: Readonly<Record<Feature, string>> = { vertex: 'vertex', axis: 'axis of symmetry', opens: 'direction of opening', 'y-intercept': 'y-intercept', 'x-intercepts': 'x-intercepts', slope: 'slope', equation: 'equation of the line' };
const WHY: Readonly<Record<Feature, string>> = {
  vertex: 'The vertex is on the axis of symmetry x = −b/(2a); its y-coordinate is the value of the function there.',
  axis: 'The axis of symmetry of y = ax² + bx + c is x = −b/(2a).',
  opens: 'A parabola opens upward when the x² coefficient is positive and downward when it is negative.',
  'y-intercept': 'The y-intercept is the point where x = 0.',
  'x-intercepts': 'The x-intercepts are the points where y = 0.',
  slope: 'The slope is the change in y divided by the change in x: the coefficient of x in y = mx + b.',
  equation: 'Every point of the line must satisfy its equation.',
};
const HINTS: Readonly<Record<Feature, string>> = {
  vertex: 'Find x = −b/(2a) first, then substitute it into the function.',
  axis: 'Use x = −b/(2a).',
  opens: 'Look at the sign of the x² coefficient.',
  'y-intercept': 'Set x = 0 in the equation.',
  'x-intercepts': 'Set y = 0 and solve for x.',
  slope: 'Rearrange the equation to y = mx + b, or use (y₂ − y₁)/(x₂ − x₁).',
  equation: 'Substitute a point of the line into your equation: does it fit?',
};
const FEATURE_TASKS = /^(quadratic-features|line-features|two-point-slope)$/;

/** The features the question asks for ("the vertex and intercepts": vertex, y-intercept, x-intercepts). */
function asked(question: string): Set<Feature> {
  const q = question.toLowerCase();
  const s = new Set<Feature>();
  if (/\bvertex\b/.test(q)) s.add('vertex');
  if (/\baxis\b/.test(q)) s.add('axis');
  if (/\b(?:direction|opens?)\b/.test(q)) s.add('opens');
  const both = /(?<![xy][-\s]?)\bintercepts\b/.test(q) || /\b[xy][-\s]?\s*(?:and|&)\s*[xy][-\s]?intercepts?\b/.test(q);
  if (both || /\by[-\s]?intercepts?\b/.test(q)) s.add('y-intercept');
  if (both || /\bx[-\s]?intercepts?\b/.test(q)) s.add('x-intercepts');
  if (/\b(?:slope|gradient)\b/.test(q)) s.add('slope');
  if (/\b(?:find|write|determine|give|state)\s+(?:the\s+|an\s+)?equation\b/.test(q)) s.add('equation');
  return s;
}

export function checkFeaturesCandidate(base: ScientificResult, question: readonly QuestionLine[], cand: FeaturesCandidate, budget: Budget): ScientificResult | null {
  if (base.status !== 'solved' || !FEATURE_TASKS.test(base.task) || base.answer === undefined) return null;
  const exact = itemsOf(base.answer.text);
  if (exact === null) return null;
  const expected = new Map(exact.map((i) => [i.feature, i] as const));
  const judged = cand.items.map((i) => {
    const e = expected.get(i.feature);
    return { item: i, exact: e, ok: e === undefined ? null : agrees(i.feature, i.value, e.value, budget) };
  });
  // Nothing written could be compared: not a features answer to this question.
  if (judged.every((j) => j.exact === undefined)) return null;
  const findings: ErrorFinding[] = judged.filter((j) => j.ok === false).map((j) => ({
    kind: 'final-answer', step: 0, stepText: j.item.text, confidence: 'certain',
    issue: `Your ${NAMES[j.item.feature]}, ${j.item.value}, is not right.`, why: WHY[j.item.feature], correction: j.exact!.text, hint: HINTS[j.item.feature],
  }));
  const written = new Set(cand.items.map((i) => i.feature));
  const missing = [...asked(question.map((l) => l.text).join('\n'))].filter((f) => expected.has(f) && !written.has(f));
  for (const f of missing) {
    findings.push({ kind: 'final-answer', step: 0, stepText: cand.text, confidence: 'certain', issue: `Your answer does not give the ${NAMES[f]}, which the question asks for.`, why: WHY[f], correction: expected.get(f)!.text, hint: HINTS[f] });
  }
  const unjudged = judged.filter((j) => j.ok === null).map((j) => j.item.text);
  const status = findings.length > 0 ? 'incorrect' as const : unjudged.length > 0 ? 'unverifiable' as const : 'correct' as const;
  return Object.freeze({
    ...base,
    status: 'checked' as const,
    interpretation: `${base.interpretation ?? ''}\nYour answer: ${cand.text} (each feature compared with the features worked out from the question).`.trim(),
    work: { status, findings, checkedSteps: judged.map((j) => ({ line: j.item.text, ok: j.ok })) },
    notices: [...base.notices, ...(unjudged.length === 0 ? [] : [`Not checked: ${unjudged.join('; ')} (not read as a feature of this question).`])],
    hints: findings.length > 0 ? [findings[0]!.hint, ...base.hints] : base.hints,
  });
}
