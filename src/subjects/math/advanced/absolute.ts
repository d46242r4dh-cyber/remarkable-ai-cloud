// Agent 3 Batch 4: absolute-value equations and inequalities written with abs(…).
// Method: split |A| into the cases A ≥ 0 (|A| = A) and A < 0 (|A| = −A), solve each polynomial
// equation exactly, and keep only candidates that satisfy the ORIGINAL equation (the case
// condition and the sign of the other side can reject candidates: extraneous solutions).
// Inequalities use the exact critical values of every case and test one value in each interval of
// the original inequality. Handwritten bar notation |…| is NOT read here: a vertical stroke is easily
// confused with 1, l or I, and Agent 9's invariant expects it to be refused until it is coordinated.
import { UnsupportedError } from '../shared/limits.ts';
import type { Budget } from '../shared/limits.ts';
import { baseResult } from '../shared/result.ts';
import type { ScientificResult, Step } from '../shared/result.ts';
import { validateDiagram } from '../shared/graphs.ts';
import type { Node } from '../parser.ts';
import { printNode } from '../parser.ts';
import { polyFromNode, polySub, printPoly, variablesOf } from '../polynomial.ts';
import type { AdvancedCapability, AdvancedInput } from './common.ts';
import { fnum, parseExpr, concept, studentClaim, substitutionCheck } from './common.ts';
import { realRoots, claimRoots } from './algebra.ts';
import type { Root } from './algebra.ts';

type Mutable = ReturnType<typeof baseResult>;
type Op = '<' | '>' | '≤' | '≥';

const countAbs = (n: Node): number => (n.t === 'fn' && n.name === 'abs' ? 1 + countAbs(n.a) : n.t === 'bin' ? countAbs(n.a) + countAbs(n.b) : 'a' in n ? countAbs((n as { a: Node }).a) : 0);

/** Replace the single abs(A) by s·A (s = ±1). */
function replaceAbs(n: Node, s: 1 | -1): Node {
  if (n.t === 'fn' && n.name === 'abs') return s === 1 ? n.a : { t: 'neg', a: n.a };
  if (n.t === 'bin') return { ...n, a: replaceAbs(n.a, s), b: replaceAbs(n.b, s) };
  if ('a' in n) return { ...(n as object), a: replaceAbs((n as { a: Node }).a, s) } as Node;
  return n;
}
const absInner = (n: Node): Node | null => (n.t === 'fn' && n.name === 'abs' ? n.a : n.t === 'bin' ? absInner(n.a) ?? absInner(n.b) : 'a' in n ? absInner((n as { a: Node }).a) : null);

function body(line: string): string {
  const t = line.includes(':') ? line.slice(line.lastIndexOf(':') + 1) : line;
  return t.replace(/^\s*(solve|find|for which values of [a-z] is|when is)\b\s*/gi, '').replace(/^\s*(the\s+)?(equation|inequality)\s+/i, '').replace(/[?.]\s*$/, '').trim();
}

const holds = (y: number, o: Op) => (o === '<' ? y < 0 : o === '>' ? y > 0 : o === '≤' ? y <= 0 : y >= 0);
const EPS = 1e-9;

function oneVar(nodes: readonly Node[], budget: Budget): string {
  const vs = new Set<string>();
  for (const n of nodes) for (const v of variablesOf(polyFromNode(replaceAbs(n, 1), budget))) vs.add(v);
  if (vs.size !== 1) throw new UnsupportedError('unsupported', 'Absolute-value equations are supported in exactly one variable.');
  return [...vs][0]!;
}

function equationTask(input: AdvancedInput, lt: string, rt: string, budget: Budget): ScientificResult {
  let lhs = parseExpr(lt); let rhs = parseExpr(rt);
  if (countAbs(lhs) + countAbs(rhs) !== 1) throw new UnsupportedError('unsupported', 'Only equations with exactly one absolute value are supported.');
  if (countAbs(lhs) === 0) [lhs, rhs] = [rhs, lhs];
  const v = oneVar([lhs, rhs], budget);
  const inner = absInner(lhs)!;
  const steps: Step[] = [{ text: 'Split into the two cases of the absolute value.', math: `${printNode(inner)} ≥ 0: |${printNode(inner)}| = ${printNode(inner)};  ${printNode(inner)} < 0: |${printNode(inner)}| = -(${printNode(inner)})` }];
  const cands: Root[] = [];
  for (const s of [1, -1] as const) {
    const p = polySub(polyFromNode(replaceAbs(lhs, s), budget), polyFromNode(rhs, budget));
    const roots = variablesOf(p).length === 0 ? [] : realRoots(p, v, budget);
    steps.push({ text: `Case ${s === 1 ? '1' : '2'}: ${s === 1 ? 'replace' : 'replace'} |${printNode(inner)}| by ${s === 1 ? printNode(inner) : `-(${printNode(inner)})`}.`, math: `${printPoly(p, [v])} = 0 → ${roots.length === 0 ? 'no solution in this case' : roots.map((r) => `${v} = ${r.text}`).join(' or ')}` });
    for (const r of roots) if (!cands.some((c) => Math.abs(c.x - r.x) < 1e-12)) cands.push(r);
  }
  const value = (x: number) => fnum(lhs, new Map([[v, x]])) - fnum(rhs, new Map([[v, x]]));
  const satisfies = (x: number) => { const d = value(x); return Number.isFinite(d) && Math.abs(d) <= EPS * Math.max(1, Math.abs(fnum(rhs, new Map([[v, x]])))); };
  const good = cands.filter((c) => satisfies(c.x)).sort((a, b) => a.x - b.x);
  const bad = cands.filter((c) => !satisfies(c.x));
  steps.push({ text: 'Check every candidate in the ORIGINAL equation (a case can produce a value that does not belong to it).', math: cands.length === 0 ? 'no candidates' : cands.map((c) => `${v} = ${c.text}: ${satisfies(c.x) ? '✓' : '✗ extraneous'}`).join('; '), checked: true });
  const r: Mutable = baseResult('mathematics', 'absolute-value-equation');
  r.interpretation = `Solve ${printNode(lhs)} = ${printNode(rhs)}`;
  r.steps = steps;
  r.answer = { text: good.length === 0 ? 'no solution' : good.map((c) => `${v} = ${c.text}`).join(' or ') };
  // Independent check: every reported solution satisfies the original equation, and a scan of the
  // original equation finds no sign change between them that the case analysis missed.
  const scanOk = (() => {
    let prev = value(-1000); for (let i = 1; i <= 4000; i++) { const x = -1000 + i * 0.5; const y = value(x); if (Number.isFinite(prev) && Number.isFinite(y) && prev * y < 0 && !good.some((g) => g.x > x - 0.5 - 1e-9 && g.x < x + 1e-9)) return false; prev = y; } return true;
  })();
  const sub = substitutionCheck(lhs, rhs, v, cands, (c) => good.some((g) => g.x === c.x), budget);
  const ok = sub.passed && good.every((c) => satisfies(c.x)) && scanOk;
  r.verification = { method: `${sub.method}, and a sign-change scan for missed solutions`, passed: ok, detail: `${good.length === 0 ? 'no candidate satisfies the original equation' : 'each solution satisfies the original equation'}; no sign change of the two sides' difference was found away from the solutions on [-1000, 1000] (scan step 0.5) ${ok ? '✓' : '✗'}` };
  if (bad.length > 0) r.notices = [`Extraneous candidate${bad.length > 1 ? 's' : ''} rejected: ${bad.map((c) => `${v} = ${c.text}`).join(', ')} (does not satisfy the original equation).`];
  if (rhs.t === 'num' && rhs.v.n < 0n && countAbs(rhs) === 0 && lhs.t === 'fn') r.notices = [...r.notices, 'An absolute value is never negative, so it cannot equal a negative number.'];
  r.concepts = [concept('Absolute value', '|A| is the distance of A from 0: |A| = A when A ≥ 0 and |A| = −A when A < 0. It is never negative.')];
  r.hints = ['Isolate the absolute value first.', 'Write two cases: the inside equals the other side, or the inside equals its negative.', 'Check every answer in the original equation.'];
  r.examTips = ['Do not forget the negative case.', 'If the other side contains the variable, some candidates may be extraneous.'];
  return claimRoots(r, input, good, v);
}

function inequalityTask(input: AdvancedInput, lt: string, op: Op, rt: string, budget: Budget): ScientificResult {
  const lhs = parseExpr(lt); const rhs = parseExpr(rt);
  if (countAbs(lhs) + countAbs(rhs) !== 1) throw new UnsupportedError('unsupported', 'Only inequalities with exactly one absolute value are supported.');
  const v = oneVar([lhs, rhs], budget);
  const inner = absInner(countAbs(lhs) === 1 ? lhs : rhs)!;
  // Critical values: where the inside is 0 and where each case's two sides are equal.
  const crit: Root[] = [];
  const add = (rs: Root[]) => { for (const r of rs) if (!crit.some((c) => Math.abs(c.x - r.x) < 1e-12)) crit.push(r); };
  const innerP = polyFromNode(inner, budget);
  if (variablesOf(innerP).length > 0) add(realRoots(innerP, v, budget));
  for (const s of [1, -1] as const) { const p = polySub(polyFromNode(replaceAbs(lhs, s), budget), polyFromNode(replaceAbs(rhs, s), budget)); if (variablesOf(p).length > 0) add(realRoots(p, v, budget)); }
  crit.sort((a, b) => a.x - b.x);
  const f = (x: number) => fnum(lhs, new Map([[v, x]])) - fnum(rhs, new Map([[v, x]]));
  const sat = (x: number) => { const y = f(x); return Number.isFinite(y) && holds(Math.abs(y) < EPS ? 0 : y, op); };
  // Intervals and points in order: (-∞, c1), c1, (c1, c2), ..., (ck, ∞).
  type Seg = { lo: number; hi: number; loText: string; hiText: string; loIn: boolean; hiIn: boolean };
  const pieces: { kind: 'open' | 'point'; lo: number; hi: number; loText: string; hiText: string; test: number; ok: boolean }[] = [];
  const edges = [{ x: -Infinity, text: '-∞' }, ...crit.map((c) => ({ x: c.x, text: c.text })), { x: Infinity, text: '∞' }];
  for (let i = 0; i + 1 < edges.length; i++) {
    const a = edges[i]!; const b = edges[i + 1]!;
    const t = a.x === -Infinity ? (b.x === Infinity ? 0 : b.x - 1) : b.x === Infinity ? a.x + 1 : (a.x + b.x) / 2;
    pieces.push({ kind: 'open', lo: a.x, hi: b.x, loText: a.text, hiText: b.text, test: t, ok: sat(t) });
    if (b.x !== Infinity) pieces.push({ kind: 'point', lo: b.x, hi: b.x, loText: b.text, hiText: b.text, test: b.x, ok: sat(b.x) });
  }
  // Pieces are consecutive, so a satisfied piece extends the current segment exactly when the piece
  // before it was also satisfied.
  const segs: Seg[] = [];
  let prevOk = false;
  for (const p of pieces) {
    if (p.ok && prevOk) { const last = segs[segs.length - 1]!; last.hi = p.hi; last.hiText = p.hiText; last.hiIn = p.kind === 'point'; }
    else if (p.ok) segs.push({ lo: p.lo, hi: p.hi, loText: p.loText, hiText: p.hiText, loIn: p.kind === 'point', hiIn: p.kind === 'point' });
    prevOk = p.ok;
  }
  const interval = segs.length === 0 ? 'no real solution' : segs.length === 1 && segs[0]!.lo === -Infinity && segs[0]!.hi === Infinity ? `all real numbers (${v} ∈ ℝ)` : segs.map((p) => (p.lo === p.hi ? `{${p.loText}}` : `${p.loIn ? '[' : '('}${p.loText}, ${p.hiText}${p.hiIn ? ']' : ')'}`)).join(' ∪ ');
  const inSet = (x: number) => segs.some((p) => (x > p.lo || (p.loIn && x === p.lo)) && (x < p.hi || (p.hiIn && x === p.hi)));
  // Independent check: compare the set with the original inequality at many sample points.
  let ok = true;
  for (let i = 0; i <= 400; i++) { const x = -50 + i * 0.25 + 0.0371; if (sat(x) !== inSet(x)) { ok = false; break; } }
  for (const c of crit) if (sat(c.x) !== inSet(c.x)) ok = false;
  const r: Mutable = baseResult('mathematics', 'absolute-value-inequality');
  r.interpretation = `Solve ${printNode(lhs)} ${op} ${printNode(rhs)}`;
  r.steps = [
    { text: 'Find the critical values: where the inside of the absolute value is 0, and where the two sides are equal in each case.', math: crit.length === 0 ? 'none' : crit.map((c) => `${v} = ${c.text}`).join(', ') },
    { text: 'Test one value in each interval, and each critical value, in the original inequality.', math: pieces.map((p) => `${p.kind === 'point' ? `${v} = ${p.loText}` : `(${p.loText}, ${p.hiText})`}: ${p.ok ? '✓' : '✗'}`).join('; '), checked: true },
    { text: 'Combine the intervals that satisfy it.', math: interval },
  ];
  r.answer = { text: segs.length === 0 ? 'no real solution' : `${v} ∈ ${interval}` };
  r.verification = { method: 'Test values in the original inequality', passed: ok, detail: ok ? 'the solution set agrees with the original inequality at 401 sample points and at every critical value ✓' : 'a sample point disagrees with the solution set' };
  r.concepts = [concept('Absolute-value inequality', '|A| < B means −B < A < B; |A| > B means A < −B or A > B (for B > 0).')];
  r.hints = ['Where is the inside of the absolute value zero?', 'Rewrite |A| < B as −B < A < B, or |A| > B as A < −B or A > B.', 'Test a value from each interval in the original inequality.'];
  r.examTips = ['"Less than" gives one interval (an "and" statement); "greater than" gives two pieces (an "or" statement).'];
  if (pieces.length > 1) r.diagrams = [validateDiagram({ kind: 'table', title: 'Sign test', columns: ['interval or value', 'test value', 'satisfies?'], rows: pieces.map((p) => [p.kind === 'point' ? `${v} = ${p.loText}` : `(${p.loText}, ${p.hiText})`, String(Number(p.test.toPrecision(6))), p.ok ? 'yes' : 'no']) })];
  const claim = studentClaim(input.lines);
  if (claim !== null) { r.status = 'checked'; r.work = { status: 'unverifiable', findings: [], checkedSteps: [{ line: claim, ok: null }] }; r.notices = [...r.notices, 'Your written answer could not be compared automatically; compare it with the interval above.']; }
  return Object.freeze(r);
}

export const ABSOLUTE: AdvancedCapability = Object.freeze({
  id: 'absolute-value', topic: 'algebra',
  matches: (l: string) => /(?:^|[^a-z])abs\s*\(/.test(l),
  analyze: (input: AdvancedInput, budget: Budget) => {
    const b = body(input.text.split('\n')[0]!);
    const m = /^(.*?)(<=|>=|≤|≥|<|>)(.*)$/.exec(b);
    if (m !== null) {
      if (/(<=|>=|≤|≥|<|>)/.test(m[3]!)) throw new UnsupportedError('unsupported', 'Compound (double) inequalities are not supported; split them into two inequalities.');
      const op = (m[2] === '<=' ? '≤' : m[2] === '>=' ? '≥' : m[2]) as Op;
      return inequalityTask(input, m[1]!, op, m[3]!, budget);
    }
    const parts = b.split('=');
    if (parts.length !== 2) return null;
    return equationTask(input, parts[0]!, parts[1]!, budget);
  },
});
