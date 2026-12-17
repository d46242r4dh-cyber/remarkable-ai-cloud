// Agent 3 (R9-M11): a student's values written under a system ("x = 2, y = 3") are a candidate
// answer, never more equations. Merging them turned a wrong answer into a 4-equation system with
// "no solution", shown with the engine's evidence. The system is solved from the question's
// lines alone, and the candidate is checked by exact substitution into every equation.
// A trailing assignment is read as an answer only when the question's own equations already form a
// system the engine solved with at least as many equations as unknowns; otherwise ("x + y = 5" then
// "x = 3", or a third equation "z = 2") it stays part of the system.
// Pure text processing and exact rational arithmetic; nothing is evaluated outside the parser.
import type { Budget } from './shared/limits.ts';
import type { ErrorFinding, ScientificResult } from './shared/result.ts';
import type { QuestionLine } from './shared/request.ts';
import { normalizeMathText } from './latex.ts';
import { parseExpression, printNode } from './parser.ts';
import type { Node } from './parser.ts';
import { evaluate } from './evaluate.ts';
import type { Value } from './evaluate.ts';
import { Q, fromDecimalString, formatRational, sub, isZero } from './rational.ts';
import type { Rational } from './rational.ts';
import { splitEquations } from './advanced/algebra.ts';

export interface SystemCandidate {
  /** Index of the first answer line: lines before it are the question. */
  readonly from: number;
  readonly text: string;
  readonly values: ReadonlyMap<string, Rational>;
}

const PREFIX = /^\s*(?:my answer(?: is)?|answer|i got|ans|so|therefore|thus|hence)\s*[:=,]?\s*/i;
const ASSIGNMENT = /^([A-Za-z])\s*=\s*(-?\d+(?:\.\d+)?(?:\s*\/\s*\d+)?)$/;
const SYSTEM_TASKS = /^(linear-system|system|nonlinear-system)$/;

function rational(s: string): Rational {
  const [a, b] = s.replace(/\s+/g, '').split('/') as [string, string | undefined];
  const n = fromDecimalString(a);
  return b === undefined ? n : Q(n.n, n.d * BigInt(b));
}

/** "x = 2, y = 3" (also with "and", ";", a leading "My answer:"); null unless every part is variable = number. */
function assignments(text: string): Map<string, Rational> | null {
  const body = normalizeMathText(text.replace(PREFIX, '')).replace(/\.\s*$/, '').trim();
  const parts = body.split(/\s*(?:,|;|\band\b)\s*/).filter((p) => p.length > 0);
  if (parts.length === 0 || parts.length > 8) return null;
  const out = new Map<string, Rational>();
  for (const p of parts) {
    const m = ASSIGNMENT.exec(p.trim());
    if (m === null || out.has(m[1]!)) return null;
    out.set(m[1]!, rational(m[2]!));
  }
  return out;
}

/** The trailing lines that only give values to letters, read together as one candidate answer. */
export function systemCandidate(lines: readonly QuestionLine[]): SystemCandidate | null {
  let from = lines.length;
  const values = new Map<string, Rational>();
  while (from > 1) {
    const a = assignments(lines[from - 1]!.text);
    if (a === null) break;
    for (const [k, v] of a) { if (values.has(k)) return null; values.set(k, v); }
    from -= 1;
  }
  if (from === lines.length || values.size === 0) return null;
  return { from, text: lines.slice(from).map((l) => l.text.trim()).join('; '), values };
}

interface Eq { readonly text: string; readonly lhs: Node; readonly rhs: Node }

function variables(n: Node, out: Set<string>): Set<string> {
  if (n.t === 'var') out.add(n.name);
  if (n.t === 'bin') { variables(n.a, out); variables(n.b, out); } else if ('a' in n) variables(n.a, out);
  return out;
}

/** Both sides with every letter replaced by its exact value; null when not exactly decidable. */
function sides(e: Eq, values: ReadonlyMap<string, Rational>, budget: Budget): [Rational, Rational] | null {
  try {
    const ctx = { budget, vars: new Map([...values].map(([k, q]) => [k, { kind: 'exact', q } as Value])) };
    const l = evaluate(e.lhs, ctx); const r = evaluate(e.rhs, ctx);
    return l.kind === 'exact' && r.kind === 'exact' ? [l.q, r.q] : null;
  } catch { return null; }
}

const listValues = (v: ReadonlyMap<string, Rational>) => [...v].map(([k, q]) => `${k} = ${formatRational(q)}`).join(', ');

/**
 * The base result (the system solved from the question lines) with the candidate checked.
 * Null when the base is not a system the engine solved, or the candidate is not an answer to it.
 */
export function checkSystemCandidate(base: ScientificResult, question: readonly QuestionLine[], cand: SystemCandidate, budget: Budget): ScientificResult | null {
  if (base.status !== 'solved' || !SYSTEM_TASKS.test(base.task) || base.answer === undefined) return null;
  let eqs: Eq[];
  try {
    eqs = splitEquations(question.map((l) => normalizeMathText(l.text)).join('\n')).map((t) => {
      const [l, r, ...x] = t.split('=');
      if (r === undefined || x.length > 0) throw new Error('not one equation');
      return { text: t.trim(), lhs: parseExpression(l!), rhs: parseExpression(r) };
    });
  } catch { return null; }
  if (eqs.length < 2) return null;
  const vars = new Set<string>();
  for (const e of eqs) { variables(e.lhs, vars); variables(e.rhs, vars); }
  if ([...cand.values.keys()].some((k) => !vars.has(k))) return null;
  // Fewer equations than unknowns: the trailing line completes the system ("z = 2" as its third equation).
  if (eqs.length < vars.size) return null;
  // The engine's solution sets, when it states them as values ("x = 3, y = 1"; nonlinear: "… or …").
  const answer = base.answer.text;
  const none = /^no (real )?solution/i.test(answer);
  const sets = none || /infinitely many/i.test(answer) ? [] : answer.split(';')[0]!.split(/\s+or\s+/).map(assignments);
  const unique = sets.length === 1 && sets[0] !== null ? sets[0] : null;
  const missing = [...vars].filter((v) => !cand.values.has(v)).sort();
  const findings: ErrorFinding[] = [];
  const finding = (issue: string, why: string, hint: string): ErrorFinding => ({ kind: 'final-answer', step: 0, stepText: cand.text, confidence: 'certain', issue, why, correction: answer, hint });
  let status: 'correct' | 'incorrect' | 'unverifiable';
  if (missing.length === 0) {
    const checked = eqs.map((e) => ({ e, s: sides(e, cand.values, budget) }));
    if (checked.some((c) => c.s === null)) status = 'unverifiable';
    else {
      const bad = checked.find((c) => !isZero(sub(c.s![0], c.s![1])));
      if (bad !== undefined) {
        status = 'incorrect';
        findings.push(finding(`With ${listValues(cand.values)}, the equation ${bad.e.text} becomes ${formatRational(bad.s![0])} = ${formatRational(bad.s![1])}, which is false.`, 'A solution of a system must make every equation true at the same time.', `Substitute your values into ${printNode(bad.e.lhs)} = ${printNode(bad.e.rhs)}.`));
      } else if (unique !== null) status = 'correct';
      else {
        status = 'incorrect';
        findings.push(finding('These values satisfy every equation, but the system has other solutions as well.', 'The answer must give every solution of the system.', 'Is there more than one pair of values that works?'));
      }
    }
  } else if (none) {
    status = 'incorrect';
    findings.push(finding(`The system has no solution, so no values of ${[...vars].sort().join(' and ')} work.`, 'The equations contradict each other.', 'Combine the equations: what do you get?'));
  } else if (unique !== null) {
    status = 'incorrect';
    const wrong = [...cand.values].filter(([k, q]) => unique.get(k) === undefined || !isZero(sub(unique.get(k)!, q)));
    findings.push(wrong.length > 0
      ? finding(`${wrong.map(([k, q]) => `${k} = ${formatRational(q)}`).join(', ')} is not part of the solution.`, 'Substituting back into the original equations shows the value does not fit.', 'Check your elimination step and substitute back into both equations.')
      : finding(`The value of ${missing.join(' and ')} is missing.`, 'A system is solved only when every unknown has a value.', `Substitute your value into one of the equations to find ${missing.join(' and ')}.`));
  } else status = 'unverifiable';
  const r = {
    ...base,
    status: 'checked' as const,
    interpretation: `${base.interpretation ?? ''}\nYour answer: ${cand.text} (checked by exact substitution into each equation of the question).`.trim(),
    work: { status, findings, checkedSteps: [{ line: cand.text, ok: status === 'unverifiable' ? null : status === 'correct' }] },
    hints: findings.length > 0 ? [findings[0]!.hint, ...base.hints] : base.hints,
  };
  return Object.freeze(r);
}
