// Agent 3: the mathematics engine. Reads the recognized question, decides which supported
// task it is, runs the deterministic algorithms and returns a ScientificResult. Anything
// outside the documented subset (README.md) becomes an explicit unsupported result.
import type { StudyMode } from '../../contracts/index.ts';
import { LIMITS, LimitError, ScienceDomainError, UnsupportedError } from './shared/limits.ts';
import type { Budget } from './shared/limits.ts';
import type { ScientificResult, Step } from './shared/result.ts';
import { baseResult, unsupportedResult } from './shared/result.ts';
import type { QuestionLine } from './shared/request.ts';
import { normalizeMathText } from './latex.ts';
import { parseStatement, parseExpression, printNode } from './parser.ts';
import type { Node, Statement } from './parser.ts';
import { evaluate, formatValue, arithmeticSteps, approximate, toNum, exact } from './evaluate.ts';
import type { Value, UserFunction } from './evaluate.ts';
import { Q, eq, formatRational, toDecimalString, isInteger, terminates, fromDecimalString } from './rational.ts';
import type { Rational } from './rational.ts';
import { polyFromNode, printPoly, polyEval, polyEquals, polyDivide, polyMul, polyAdd, variablesOf, uniCoefficients, degreeIn } from './polynomial.ts';
import { factorPolynomial } from './factor.ts';
import { solveEquation, solveSystem, formatRoots } from './solve.ts';
import { lineFeatures, slopeThroughPoints, quadraticFeatures, graphExpression, checkLine, checkQuadratic, checkTwoPoints } from './functions.ts';
import type { Check } from './functions.ts';
import { checkWork, peelRestrictions, restrictionNote, wrongRestriction } from './check.ts';
import { parseFinalAnswer, checkFinalAnswer } from './answers.ts';
import type { FinalAnswer } from './answers.ts';
import { conceptsFor, EXAM_TIPS } from './concepts.ts';
import type { MathTask } from './concepts.ts';
import { futureCapabilityFor } from './extensions.ts';
import { analyzeAdvanced } from './advanced/index.ts';
import { systemCandidate, checkSystemCandidate } from './systemAnswer.ts';
import { featuresCandidate, checkFeaturesCandidate } from './featuresAnswer.ts';
import { exactRecheck } from './recheck.ts';

type Mutable = ReturnType<typeof baseResult>;

const INSTRUCTION_WORDS = new Set([
  'please', 'solve', 'simplify', 'expand', 'factor', 'factorise', 'factorize', 'fully', 'evaluate', 'calculate', 'compute', 'find',
  'work', 'out', 'graph', 'plot', 'sketch', 'check', 'verify', 'what', "what's", 'is', 'the', 'value', 'of', 'determine', 'and',
  'slope', 'gradient', 'intercepts', 'intercept', 'x-intercept', 'y-intercept', 'x-intercepts', 'y-intercepts', 'vertex', 'line', 'equation', 'equations', 'system',
  'show', 'my', 'this', 'answer', 'correct', 'right', 'axis', 'symmetry', 'roots', 'zeros', 'function', 'quadratic', 'linear',
  'following', 'expression', 'give', 'exact', 'write', 'in', 'form', 'it', 'to', 'all', 'real', 'solutions', 'how', 'do', 'i', 'you', 'can',
]);

/** Words that never change what is asked: they may be stripped from the ends of a line (R9-M10). */
const FILLER_WORDS = new Set([
  'simultaneous', 'explain', 'that', 'exactly', 'completely', 'algebraically', 'simplest', 'lowest', 'terms', 'showing', 'your',
  'working', 'steps', 'step', 'therefore', 'thus', 'hence', 'so', 'then', 'final', 'finally', 'first', 'next', 'now', 'we', 'get',
  'gives', 'got', 'think', 'using', 'method', 'question', 'problem', 'below', 'above', 'given', 'statement', 'whether', 'if', 'true',
  'let', 'when', 'where',
]);

interface Intent {
  solve: boolean; simplify: boolean; factor: boolean; graph: boolean; slope: boolean; vertex: boolean; check: boolean; system: boolean;
  target?: string;
}

function detectIntent(text: string): Intent {
  const t = text.toLowerCase();
  // R3: "find x" / "find the value of x" names the letter too (before, "Find x" with 2y + 1 = 7 gave
  // "y = 3", verified). "a" followed by a word is the article ("find a value of x").
  const found = /\b(?:find|work out|calculate|determine)\s+(?:the values? of\s+)?([a-z])\b(?!\s*(?:[(=^+\-*/,]|and\b|or\b))(\s+[a-z]{2,})?/.exec(t);
  const target = /\bsolve\b[^\n]*?\bfor\s+([a-z])\b/.exec(t)?.[1] ?? /\bmake\s+([a-z])\s+the subject\b/.exec(t)?.[1]
    ?? (found !== null && !(found[1] === 'a' && found[2] !== undefined) ? found[1] : undefined);
  return {
    solve: /\b(solve|find\s+[a-z]\b(?!\s*\()|roots|zeros|solutions)\b/.test(t), simplify: /\b(simplify|expand|collect)\b/.test(t),
    factor: /\bfactor(i[sz]e)?\b/.test(t), graph: /\b(graph|plot|sketch)\b/.test(t), slope: /\b(slope|gradient|intercepts?)\b/.test(t),
    vertex: /\b(vertex|axis of symmetry|turning point)\b/.test(t), check: /\b(check|verify|is (this|it|my \w+) (right|correct)|mark my)\b/.test(t),
    system: /\bsystem\b|\bsimultaneous\b/.test(t), ...(target === undefined ? {} : { target }),
  };
}

/**
 * A trailing "=" ("1/2 + 1/3 =", "7 - 10 = ?") is a request to evaluate what is written before
 * it (Agent 5 D-07, R9-M06). It is read only inside a solver request that was already made; it
 * activates nothing by itself. Only a single final "=" with something before it is removed.
 */
export function stripTrailingEquals(t: string): string {
  const m = /^(.*?[^=<>!\s].*?)\s*=\s*\?*\s*$/.exec(t);
  if (m === null || m[1]!.includes('=')) return t;
  return m[1]!;
}

/** A maths block that starts with an instruction ("solve 3x - 5 = 7", "\\text{simplify} 2x + 3x"). */
const LEADING_INSTRUCTION = /^(?:please\s+)?(?:solve|simplify|expand|factor|factori[sz]e|evaluate|calculate|compute|find|work|determine|check|verify|graph|plot|sketch|show|write|give)\b/i;

/** "15% of 80" is 15% × 80, in a text line or a maths block. */
const percentOf = (t: string) => t.replace(/(\d+(?:\.\d+)?)\s*%\s*of\s+/gi, '$1% * ');

/** Strip instruction words around the mathematics in a text line. */
function extractMath(line: QuestionLine): string {
  // I8-F1 (Agent 5): a recogniser may return "solve 3x - 5 = 7" as ONE maths block. A maths block
  // that starts with an instruction word is read like a text line, so the instruction is
  // understood; any other maths block is kept exactly as written.
  if (line.kind === 'math' && !LEADING_INSTRUCTION.test(normalizeMathText(line.text).trim())) return percentOf(stripTrailingEquals(normalizeMathText(line.text)));
  // R9-M07: an angle written with the word "degree(s)" is in degrees, exactly like "°".
  let t = normalizeMathText(line.text.replace(/(\d+(?:\.\d+)?)\s*(?:degrees?|deg)\b(?!\s*(?:celsius|c\b|fahrenheit|f\b))/gi, '$1°'));
  if (t.includes(':')) t = t.slice(t.lastIndexOf(':') + 1);
  t = t.replace(/[?!]+\s*$/, '').replace(/\.\s*$/, '');
  t = stripTrailingEquals(t);
  t = percentOf(t);
  t = t.replace(/\s+for\s+[a-z]\s*$/i, '').replace(/\s+make\s+[a-z]\s+the subject\s*$/i, '');
  // P2: "the x- and y-intercepts of …" names two features; read as words, never as "x minus".
  t = t.replace(/\b([xy])-\s*(?:and|&)\s*([xy])-intercepts?\b/gi, '$1-intercepts and $2-intercepts');
  const toks = t.trim().split(/\s+/);
  // R9-M10 root cause: only words known not to change the meaning are stripped from the ends of a
  // line. Any other word ("squared", "factorial", "radians", "minutes", "standard form") is kept, so
  // the line is refused instead of being answered for the bare number.
  const isWord = (w: string) => /^[A-Za-z'-]+$/.test(w) && (INSTRUCTION_WORDS.has(w.toLowerCase()) || FILLER_WORDS.has(w.toLowerCase()));
  while (toks.length > 0 && isWord(toks[0]!)) toks.shift();
  while (toks.length > 0 && isWord(toks[toks.length - 1]!)) toks.pop();
  return toks.join(' ');
}

interface Stmt { readonly line: number; readonly text: string; readonly st: Statement; readonly end?: number }

/** A value given to one letter on a line of its own ("x = 4"). */
const isGivenValue = (s: Stmt): boolean => s.st.kind === 'equation' && s.st.lhs.t === 'var' && !hasVar(s.st.rhs) && s.end === undefined;
const firstPartOf = (s: Stmt): Node => (s.st.kind === 'equation' ? s.st.lhs : s.st.kind === 'chain' ? s.st.parts[0]! : s.st.expr);

/** Index of the statement a line starting with "=" (line index i) continues; -1 for none. */
function continuedStatement(stmts: readonly Stmt[], i: number): number {
  const open = stmts.findIndex((s) => s.end === i);
  if (open >= 0) return open;
  const last = stmts.length - 1;
  if (last < 0 || stmts[last]!.line !== i) return -1;
  let k = last;
  while (k > 0 && isGivenValue(stmts[k]!) && stmts[k]!.line === (stmts[k - 1]!.end ?? stmts[k - 1]!.line) + 1) k -= 1;
  return k < last && stmts[k]!.st.kind === 'expression' ? k : last;
}

/** The statement with known values put in for its letters, and its text printed again. */
function fillValues(s: Stmt, vars: ReadonlyMap<string, Value>): Stmt {
  const st: Statement = s.st.kind === 'expression' ? { kind: 'expression', expr: substitute(s.st.expr, vars) }
    : s.st.kind === 'equation' ? { ...s.st, lhs: substitute(s.st.lhs, vars), rhs: substitute(s.st.rhs, vars) }
      : { ...s.st, parts: s.st.parts.map((p) => substitute(p, vars)) };
  const text = st.kind === 'expression' ? printNode(st.expr) : st.kind === 'equation' ? `${printNode(st.lhs)} = ${printNode(st.rhs)}` : st.parts.map(printNode).join(' = ');
  return { ...s, st, text };
}

// P2 (student work): a line of working that only describes the next step ("Subtract 3 from both
// sides", "Divide both sides by 2", "Expand the brackets", "-3 both sides", "÷2") holds no equation.
// It is read as a description and skipped, so the equations around it are checked as usual; before,
// it made the work unverifiable, or ("Divide both sides by 2") the whole question was refused. A
// description in brackets after an equation ("2x = 4 (subtract 3)") is read the same way. Only a
// verb from this list, then only these words, a number or one term ("2x"), make a description:
// "Simplify 3(x + 2)" stays a question.
const STEP_VERB = String.raw`(add|plus|subtract|take\s+away|minus|multiply|times|divide|expand|factori[sz]e|factor|simplify|collect|combine|rearrange|move|cancel|isolate|distribute|cross[-\s]?multiply|take\s+the\s+square\s+root\s+of|square\s+root|square)`;
const STEP_WORD = String.raw`(?:the|both|each|sides?|from|to|by|on|of|off|like|terms?|brackets?|parenthes[ie]s|everything|out|over|across|and|then|it|them|${STEP_VERB}|-?\d+(?:\.\d+)?(?:\/\d+)?|-?\d*[a-z](?:\^\d)?)`;
const STEP_TEXT = new RegExp(String.raw`^\s*(?:(?:then|next|now|step\s*\d+\s*[:.)]?)\s+)?${STEP_VERB}((?:\s+${STEP_WORD})*)\s*\.?\s*$`, 'i');
const STEP_SIGN = /^\s*(?:([-+−×÷*/])\s*(\d+(?:\.\d+)?)\s*(?:(?:from|to|on)\s+)?(?:both\s+sides|each\s+side)|([×÷*/])\s*(\d+(?:\.\d+)?))\s*\.?\s*$/i;
const STEP_NOTE = /\s+[([]\s*([^()[\]]+?)\s*[)\]]\s*$/;
const STEP_OPS: Readonly<Record<string, '+' | '-' | '*' | '/'>> = { add: '+', plus: '+', subtract: '-', 'take away': '-', minus: '-', multiply: '*', times: '*', divide: '/', '+': '+', '-': '-', '−': '-', '×': '*', '*': '*', '÷': '/', '/': '/' };

interface StepNote { readonly line: number; readonly text: string; readonly op: '+' | '-' | '*' | '/' | null; readonly by: Node | null; readonly annotated: boolean }

/** The step a description names, when it is one; null for anything else. */
function stepDescription(text: string, line: number, annotated: boolean): StepNote | null {
  const t = normalizeMathText(text).trim();
  const sign = STEP_SIGN.exec(t);
  if (sign !== null) return { line, text: text.trim(), op: STEP_OPS[sign[1] ?? sign[3]!] ?? null, by: parseExpression(sign[2] ?? sign[4]!), annotated };
  const m = STEP_TEXT.exec(t);
  if (m === null) return null;
  const terms = (m[2] ?? '').trim().split(/\s+/).filter((w) => /^-?\d+(?:\.\d+)?(?:\/\d+)?$|^-?\d*[a-z](?:\^\d)?$/i.test(w) && !/^a$/i.test(w));
  const op = STEP_OPS[m[1]!.toLowerCase().replace(/\s+/g, ' ')] ?? null;
  let by: Node | null = null;
  try { by = op !== null && terms.length === 1 ? parseExpression(terms[0]!) : null; } catch (e) { if (!(e instanceof UnsupportedError || e instanceof LimitError)) throw e; }
  return { line, text: text.trim(), op: by === null ? null : op, by, annotated };
}

/** Whether a described step gives the next equation from the previous one; null when not decidable. */
function stepGives(s: StepNote, from: Extract<Statement, { kind: 'equation' }>, to: Extract<Statement, { kind: 'equation' }>, budget: Budget): boolean | null {
  if (s.op === null || s.by === null) return null;
  const apply = (n: Node): Node => ({ t: 'bin', op: s.op!, a: n, b: s.by! });
  try {
    const same = (a: Node, b: Node) => polyEquals(polyFromNode(a, budget), polyFromNode(b, budget));
    const l = apply(from.lhs); const r = apply(from.rhs);
    return (same(l, to.lhs) && same(r, to.rhs)) || (same(l, to.rhs) && same(r, to.lhs));
  } catch (e) { if (e instanceof UnsupportedError || e instanceof LimitError || e instanceof ScienceDomainError) return null; throw e; }
}

function substitute(n: Node, vars: ReadonlyMap<string, Value>): Node {
  if (n.t === 'var') {
    const v = vars.get(n.name);
    if (v === undefined || v.kind !== 'exact') return n;
    const abs = v.q.n < 0n ? Q(-v.q.n, v.q.d) : v.q;
    const num: Node = { t: 'num', v: abs, text: formatRational(abs) };
    const lit: Node = v.q.n < 0n ? { t: 'neg', a: num } : num;
    return isInteger(v.q) && v.q.n >= 0n ? lit : lit; // brackets are added by the printer where needed
  }
  if (n.t === 'bin') return { ...n, a: substitute(n.a, vars), b: substitute(n.b, vars) };
  if ('a' in n) return { ...n, a: substitute(n.a, vars) } as Node;
  return n;
}

function contains(n: Node, pred: (x: Node) => boolean): boolean {
  if (pred(n)) return true;
  if ('a' in n && contains(n.a, pred)) return true;
  return n.t === 'bin' && contains(n.b, pred);
}
const hasVar = (n: Node) => contains(n, (x) => x.t === 'var');

function floatEval(n: Node, vars: ReadonlyMap<string, number>): number {
  switch (n.t) {
    case 'num': return Number(n.text.includes('/') ? Number(n.v.n) / Number(n.v.d) : n.text);
    case 'var': return vars.get(n.name) ?? Number.NaN;
    case 'const': return n.name === 'pi' ? Math.PI : Math.E;
    case 'neg': return -floatEval(n.a, vars);
    case 'pct': return floatEval(n.a, vars) / 100;
    case 'deg': return floatEval(n.a, vars);
    case 'call': return Number.NaN;
    case 'fn': {
      const isDeg = n.a.t === 'deg';
      const a = floatEval(n.a, vars) * (isDeg ? Math.PI / 180 : 1);
      const f: Record<string, (x: number) => number> = { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, abs: Math.abs, ln: Math.log, log: Math.log10 };
      return f[n.name]!(a);
    }
    case 'bin': {
      const a = floatEval(n.a, vars); const b = floatEval(n.b, vars);
      return n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '*' ? a * b : n.op === '/' ? a / b : Math.pow(a, b);
    }
  }
}

/** R5: 1/2 = 0.5 is exact and is given as `decimal`; only a recurring decimal or a surd is approximate. */
function answerDecimal(v: Value): { approximate?: string; decimal?: string } {
  if (v.kind === 'exact') {
    if (isInteger(v.q)) return {};
    return terminates(v.q) ? { decimal: toDecimalString(v.q) } : { approximate: toDecimalString(v.q, 6) };
  }
  if (v.kind === 'surd') return { approximate: approximate(v) };
  return {};
}

function finish(r: Mutable, task: MathTask, extras: string[] = []): ScientificResult {
  r.task = task;
  if (r.concepts.length === 0) r.concepts = conceptsFor(task, extras);
  if (r.examTips.length === 0) r.examTips = EXAM_TIPS[task];
  r.steps = r.steps.slice(0, LIMITS.maxSteps);
  return Object.freeze(r);
}

// ---------- tasks ----------

function arithmetic(r: Mutable, node: Node, ctx: Ctx, budget: Budget): ScientificResult {
  const notices = new Set<string>();
  const sub = substitute(node, ctx.vars);
  const steps: Step[] = [];
  const used = [...ctx.vars].filter(([k]) => contains(node, (x) => x.t === 'var' && x.name === k));
  if (sub !== node && used.length > 0) steps.push({ text: `Substitute the known values (${used.map(([k, v]) => `${k} = ${formatValue(v)}`).join(', ')}).`, math: printNode(sub) });
  const v = evaluate(sub, { budget, notices, vars: ctx.vars, functions: ctx.functions });
  steps.push(...arithmeticSteps(sub, budget).map((s) => ({ text: s.text, math: s.result, checked: true })));
  const fl = floatEval(sub, new Map([...ctx.vars].map(([k, x]) => [k, toNum(x)])));
  const agree = Number.isFinite(fl) && Math.abs(fl - toNum(v)) <= 1e-9 * Math.max(1, Math.abs(fl));
  r.answer = { text: formatValue(v), ...answerDecimal(v) };
  r.steps = steps;
  r.notices = [...notices];
  // S6-F22: an exact result is backed by an exact check where one applies; a floating-point
  // recomputation alone is reported as the numerical check it is.
  const same = exactRecheck(sub, v, budget);
  r.verification = same === null
    ? { method: 'Independent floating-point recomputation', passed: agree, detail: agree ? `the decimal value ${Number(fl.toPrecision(10))} agrees with the exact result` : 'the recomputation did not agree' }
    : { method: 'Independent exact recomputation', passed: same && agree, detail: same ? `a separate exact recomputation (values kept as c·√r) gives the same value, compared exactly; the decimal value ${Number(fl.toPrecision(10))} also agrees` : 'a separate exact recomputation gives a different value' };
  const first = steps.find((s) => s.text.includes(': '))?.text;
  const firstPart = first === undefined ? undefined : /: (.*?) = /.exec(first)?.[1];
  r.hints = ['Work in this order: brackets, exponents, then × and ÷ (left to right), then + and − (left to right).', ...(firstPart === undefined ? [] : [`Start with ${firstPart}.`]), 'Write one operation per line so you can check each result.'];
  const task: MathTask = contains(node, (x) => x.t === 'fn' && ['sin', 'cos', 'tan'].includes(x.name)) ? 'trigonometry' : contains(node, (x) => x.t === 'pct') ? 'percent' : 'arithmetic';
  const extras = [contains(node, (x) => x.t === 'bin' && x.op === '/') ? 'fractions' : '', contains(node, (x) => x.t === 'fn' && x.name === 'sqrt') ? 'roots' : '', contains(node, (x) => x.t === 'bin' && x.op === '^') ? 'exponents' : '', contains(node, (x) => x.t === 'neg') ? 'negatives' : ''].filter((s) => s !== '');
  return finish(r, task, task === 'arithmetic' ? extras : ['order', ...extras]);
}

function sampleCheck(node: Node, poly: ReturnType<typeof polyFromNode>, budget: Budget): boolean {
  const vars = variablesOf(poly);
  for (const val of [2, -3, 5]) {
    const m = new Map(vars.map((v, i) => [v, Q(BigInt(val + i))] as const));
    const a = evaluate(node, { budget, vars: new Map([...m].map(([k, q]) => [k, exact(q)])) });
    if (a.kind !== 'exact' || formatRational(a.q) !== formatRational(polyEval(poly, m))) return false;
  }
  return true;
}

function simplify(r: Mutable, node: Node, budget: Budget, order: string[]): ScientificResult {
  const p = polyFromNode(node, budget);
  const out = printPoly(p, order);
  const steps: Step[] = [];
  if (contains(node, (x) => x.t === 'bin' && ((x.op === '*' && [x.a, x.b].some((y) => y.t === 'bin' && (y.op === '+' || y.op === '-'))) || (x.op === '^' && x.a.t === 'bin')))) {
    steps.push({ text: 'Expand the brackets: multiply every term inside by the factor outside (distributive property).' });
  }
  steps.push({ text: 'Collect like terms (same variables with the same powers) and write terms from highest to lowest degree.', math: out, checked: true });
  if (out === printNode(node)) r.notices = ['The expression is already in simplest form.'];
  const ok = sampleCheck(node, p, budget);
  r.answer = { text: out };
  r.steps = steps;
  r.verification = { method: 'Substitution of sample values', passed: ok, detail: ok ? 'the original and simplified expressions agree at three test points' : 'the expressions disagree at a test point' };
  r.hints = ['Expand any brackets first.', 'Group the like terms: same letters with the same powers.', 'Add or subtract only the coefficients of like terms.'];
  return finish(r, 'simplify');
}

function factor(r: Mutable, node: Node, budget: Budget): ScientificResult {
  const p = polyFromNode(node, budget);
  const f = factorPolynomial(p, budget);
  r.answer = { text: f.text };
  r.steps = f.steps.map((t) => ({ text: t }));
  r.verification = { method: 'Expansion of the factors', passed: f.verified, detail: f.verified ? `expanding ${f.text} gives ${printPoly(p)}` : 'expansion did not match' };
  if (!f.complete) r.notices = ['Part of this polynomial could not be factored with the supported methods; it may still factor further.'];
  const vars = variablesOf(p);
  r.hints = ['First take out the greatest common factor of all the terms.'];
  if (vars.length === 1 && degreeIn(p, vars[0]!) === 2) {
    const [c, b, a] = uniCoefficients(p, vars[0]!) as [Rational, Rational, Rational];
    r.hints.push(`Look for two numbers that multiply to a·c = ${formatRational(Q(a.n * c.n * (a.d * c.d > 0n ? 1n : 1n), a.d * c.d))} and add to b = ${formatRational(b)}.`);
  }
  r.hints.push('Check your factors by expanding them again.');
  return finish(r, 'factor');
}

function solve(r: Mutable, st: { lhs: Node; rhs: Node }, budget: Budget, ctx: Ctx, target: string | undefined, graph: boolean): ScientificResult {
  const s = solveEquation(st.lhs, st.rhs, budget, target, ctx.vars);
  // R3: no root found exactly is not an answer: before, this was "solved" with "no exact real solutions found".
  if (!s.complete && s.roots.length === 0) throw new UnsupportedError('unsupported', `${s.notices.find((n) => /no rational roots/.test(n)) ?? 'The solutions could not be found exactly.'} Supported: linear and quadratic equations, and polynomial equations whose factors are linear or quadratic with rational coefficients.`);
  const task: MathTask = s.kind === 'quadratic' ? 'quadratic-equation' : s.kind === 'polynomial' ? 'polynomial-equation' : s.kind === 'literal' ? 'literal-equation' : 'linear-equation';
  const answerText = formatRoots(s);
  const approx = s.notices.filter((n) => /approximately/.test(n));
  r.answer = { text: answerText, ...(approx.length > 0 ? { approximate: approx.map((n) => n.replace(/^.*approximately /, '').replace(/\.$/, '')).join('; ') } : {}) };
  r.steps = s.steps;
  r.alternatives = s.alternatives;
  r.verification = { method: s.kind === 'literal' ? 'Substitution back into the equation' : 'Substitution into the original equation', passed: s.verified, detail: s.verification };
  r.notices = [...s.notices.filter((n) => !/approximately/.test(n)), ...s.restrictions.map((x) => `Restriction: ${x}.`), ...(s.complete ? [] : ['Not every solution could be found exactly with the supported methods.'])];
  if (task === 'linear-equation') r.hints = ['Think of the equation as a balance: whatever you do to one side, do to the other.', ...s.steps.filter((x) => !/Expand/.test(x.text)).map((x) => x.text)];
  else if (task === 'quadratic-equation') {
    const fact = s.alternatives.some((a) => /formula/i.test(a.method));
    r.hints = ['Rearrange into the form ax² + bx + c = 0.', 'Identify a, b and c and compute the discriminant b² − 4ac: it tells you how many real solutions there are.', fact ? 'This one factors: look for two numbers that multiply to a·c and add to b.' : 'The discriminant is not a perfect square, so use the quadratic formula and simplify the square root.'];
  } else if (task === 'literal-equation') r.hints = ['Treat the other letters as if they were numbers.', `Move every term containing ${s.variable} to one side and everything else to the other.`, `Then divide by whatever multiplies ${s.variable}.`];
  else r.hints = ['Bring every term to one side of the equation, so that nothing is left on the other side.', 'Try small whole numbers (factors of the constant term) to find a root r; then (x − r) is a factor.', 'Divide by that factor and solve the remaining quadratic.'];
  if (graph && s.variable === 'x' && s.kind !== 'literal') {
    try { r.graphs = [graphExpression({ t: 'bin', op: '-', a: st.lhs, b: st.rhs }, 'x', budget)]; } catch (e) { if (!(e instanceof UnsupportedError || e instanceof ScienceDomainError || e instanceof LimitError)) throw e; }
  }
  return finish(r, task);
}

function system(r: Mutable, eqs: { lhs: Node; rhs: Node }[], budget: Budget): ScientificResult {
  const s = solveSystem(eqs, budget);
  r.answer = { text: s.text };
  r.steps = s.steps;
  r.alternatives = s.alternatives;
  r.verification = { method: s.method, passed: s.verified, detail: s.verification };
  r.hints = ['Choose one variable to eliminate.', 'Multiply one or both equations so that variable has equal (or opposite) coefficients, then subtract (or add) the equations.', 'Solve for the remaining variable and substitute back.'];
  return finish(r, 'system');
}

function divide(r: Mutable, a: Node, b: Node, budget: Budget): ScientificResult {
  const A = polyFromNode(a, budget); const B = polyFromNode(b, budget);
  const vars = [...new Set([...variablesOf(A), ...variablesOf(B)])];
  if (vars.length !== 1) throw new UnsupportedError('unsupported', 'Polynomial division is supported for polynomials in one variable.');
  const v = vars[0]!;
  const d = polyDivide(A, B, v, budget);
  const back = polyAdd(polyMul(B, d.quotient, budget), d.remainder);
  const ok = polyEquals(back, A);
  r.answer = { text: `quotient ${printPoly(d.quotient)}, remainder ${printPoly(d.remainder)}${printPoly(d.remainder) === '0' ? `, so (${printPoly(A)}) ÷ (${printPoly(B)}) = ${printPoly(d.quotient)}` : ''}` };
  r.steps = [
    { text: 'Write both polynomials in descending powers, including missing powers with 0 coefficients.' },
    { text: 'Repeatedly divide the leading term of what is left by the leading term of the divisor, multiply back and subtract.' },
    { text: `Quotient: ${printPoly(d.quotient)}; remainder: ${printPoly(d.remainder)}.`, checked: true },
  ];
  r.verification = { method: 'Divisor × quotient + remainder = dividend', passed: ok, detail: `(${printPoly(B)})(${printPoly(d.quotient)}) + ${printPoly(d.remainder)} = ${printPoly(back)}` };
  r.hints = ['Divide the leading term of the dividend by the leading term of the divisor.', 'Multiply the whole divisor by that result and subtract.', 'Repeat until the remainder has a lower degree than the divisor.'];
  return finish(r, 'polynomial-division');
}

/** Records an independent check; when it could not be run, no check (and so no "verified" label) is claimed. */
function setCheck(r: Mutable, method: string, c: Check | null): void {
  if (c === null) { r.notices = [...r.notices, 'No independent check could be run for this result, so it is not labelled verified.']; return; }
  r.verification = { method, passed: c.passed, detail: c.detail };
}

function lineOrQuadratic(r: Mutable, st: { lhs: Node; rhs: Node }, budget: Budget): ScientificResult | null {
  const explicitY = st.lhs.t === 'var' && st.lhs.name === 'y' && !contains(st.rhs, (x) => x.t === 'var' && x.name === 'y');
  if (explicitY) {
    let p;
    try { p = polyFromNode(st.rhs, budget); } catch (e) { if (e instanceof UnsupportedError) p = null; else throw e; }
    if (p !== null && variablesOf(p).every((x) => x === 'x') && degreeIn(p, 'x') === 2) {
      const [c, b, a] = uniCoefficients(p, 'x') as [Rational, Rational, Rational];
      const q = quadraticFeatures(a, b, c);
      r.answer = { text: `vertex ${q.vertex}; axis of symmetry ${q.axis}; opens ${q.opens}; y-intercept ${q.yIntercept}; x-intercepts ${q.xIntercepts.length === 0 ? 'none' : q.xIntercepts.join(' and ')}` };
      r.steps = q.steps;
      r.graphs = [graphExpression(st.rhs, 'x', budget)];
      setCheck(r, 'Substitution into the original function: vertex, axis, y-intercept and x-intercepts', checkQuadratic(st.rhs, a, b, c, q.vertexValue, budget));
      r.hints = ['The axis of symmetry is x = −b/(2a).', 'Substitute that x-value to find the y-coordinate of the vertex.', 'Set x = 0 for the y-intercept and y = 0 for the x-intercepts.'];
      return finish(r, 'quadratic-features');
    }
  }
  let f;
  try { f = lineFeatures(st, budget); } catch (e) { if (e instanceof UnsupportedError) return null; throw e; }
  r.answer = { text: `slope ${f.slope}; y-intercept ${f.yIntercept}; x-intercept ${f.xIntercept}; equation ${f.equation}` };
  r.steps = f.steps;
  if (f.slopeValue !== undefined) {
    const rhs = parseExpression(f.equation.replace(/^y = /, ''));
    r.graphs = [graphExpression(rhs, 'x', budget)];
  }
  setCheck(r, 'Substitution into the original equation: two points of the stated line and its x-intercept', checkLine(st, f, budget));
  r.hints = ['Rearrange the equation to y = mx + b.', 'The slope is the number multiplying x; b is the y-intercept.', 'For the x-intercept, set y = 0 and solve for x.'];
  return finish(r, 'line-features');
}

// ---------- entry ----------

interface Ctx { vars: Map<string, Value>; functions: Map<string, UserFunction> }

const FN_DEF = /^([fgh])\s*\(\s*([a-z])\s*\)\s*=\s*(.+)$/;
const VAR_DEF = /^(?:let\s+)?([a-zA-Z])\s*=\s*([^=]+)$/;
const POINT = /\(\s*(-?\d+(?:\.\d+)?(?:\/\d+)?)\s*,\s*(-?\d+(?:\.\d+)?(?:\/\d+)?)\s*\)/g;

function parseNumberText(s: string): Rational {
  const [a, b] = s.split('/') as [string, string | undefined];
  const n = fromDecimalString(a);
  return b === undefined ? n : Q(n.n * 1n, n.d * BigInt(b));
}

export interface MathAnalysisInput { readonly lines: readonly QuestionLine[]; readonly context: readonly QuestionLine[]; readonly mode: StudyMode }

// R3 (Agent 11 variable values): values given in the same line as a one-line question ("Evaluate 2x + 3
// when x = 4", "If x = 3, evaluate x^2 + 1") are put on lines of their own, where the given-value rules
// apply: every variable needs a value, and an unused or repeated value is asked about. Only numbers are
// taken as values; anything else ("where v = 3t") is left as it was.
const GIVEN_ONE = '[A-Za-z]\\s*=\\s*-?\\s*\\d+(?:\\.\\d+)?(?:\\s*\\/\\s*\\d+)?';
const GIVENS = `${GIVEN_ONE}(?:\\s*(?:,|;|\\band\\b)\\s*${GIVEN_ONE})*`;
const TRAILING_GIVEN = new RegExp(`^(.*?\\S)\\s*,?\\s+(?:when|where|if|given(?:\\s+that)?)\\s+(${GIVENS})\\s*[.?]?\\s*$`, 'i');
const LEADING_GIVEN = new RegExp(`^\\s*(?:if|when|given(?:\\s+that)?)\\s+(${GIVENS})\\s*,\\s*(.+)$`, 'i');
function splitGivenClause(lines: readonly QuestionLine[]): QuestionLine[] | null {
  if (lines.length !== 1) return null;
  const l = lines[0]!;
  const lead = LEADING_GIVEN.exec(l.text);
  const trail = lead === null ? TRAILING_GIVEN.exec(l.text) : null;
  const question = lead !== null ? lead[2] : trail?.[1];
  const givens = lead !== null ? lead[1] : trail?.[2];
  if (question === undefined || givens === undefined) return null;
  return [{ ...l, text: question }, ...givens.split(/\s*(?:,|;|\band\b)\s*/i).map((g) => ({ ...l, text: g.trim() }))];
}

// P2: a function's rule in the same sentence as the question ("If f(x) = 2x + 1, find f(3)", "f(x) = 2x + 1,
// find f(3)", "Find f(3) if f(x) = 2x + 1") is put on a line of its own above the question, where function
// notation is read. Before, the whole line was refused. Only the first line is split; the lines under it
// (the student's answer) are kept.
const FN_RULE = String.raw`[fgh]\s*\(\s*[a-z]\s*\)\s*=\s*[^,;]+?`;
const FN_RULES = String.raw`${FN_RULE}(?:\s*(?:,|\band\b)\s*${FN_RULE})*`;
// Only asks the lines below answer: a value of the function ("find f(3)", "f(g(2))", "f(2) + f(3)"), its
// inverse, or "solve f(x) = 7". Other asks ("find the vertex", "solve f(x) = 7") are left refused rather than answered with a graph.
const FN_ASK = String.raw`(?:(?:find|evaluate|calculate|determine|work out|what is)\b(?=[^=]*(?:\b[fgh]\s*(?:\(|\^\s*\(?-1|⁻¹)|\binverse\b))[^=]*|solve\s+[fgh]\s*\(\s*[a-z]\s*\)\s*=\s*-?\s*\d+(?:\.\d+)?(?:\s*\/\s*\d+)?\s*\.?)`;
const LEADING_RULE = new RegExp(String.raw`^\s*(?:(?:if|given(?:\s+that)?|let|for|suppose|consider)\s+)?(${FN_RULES})\s*(?:[,;:]|\.\s)\s*(?:then\s+)?(${FN_ASK})$`, 'i');
const TRAILING_RULE = new RegExp(String.raw`^\s*(${FN_ASK}?)\s*,?\s+(?:if|when|where|given(?:\s+that)?|for)\s+(${FN_RULES})\s*[.?]?\s*$`, 'i');
function splitFunctionClause(lines: readonly QuestionLine[]): QuestionLine[] | null {
  const l = lines[0];
  if (l === undefined) return null;
  const lead = LEADING_RULE.exec(l.text);
  const trail = lead === null ? TRAILING_RULE.exec(l.text) : null;
  const rules = lead?.[1] ?? trail?.[2];
  const ask = lead?.[2] ?? trail?.[1];
  if (rules === undefined || ask === undefined) return null;
  const each = rules.split(/\s*(?:,|\band\b)\s*(?=[fgh]\s*\(\s*[a-z]\s*\)\s*=)/i).map((r) => r.trim().replace(/[.]$/, ''));
  return [...each.map((r) => ({ ...l, text: r })), { ...l, text: ask.trim() }, ...lines.slice(1)];
}

// P2 (given values): a line that only lists values or equations ("a = 2, b = 5", "when a = 2 and
// b = 5", "x + 2y = 7, x - y = 1") beside a line with an expression to evaluate is put one to a line,
// where the given-value rules (and the expression-beside-a-system rule) apply. Before, the list was
// solved as a system and the expression dropped: "Evaluate 2a + 3b" then "a = 2, b = 5" was answered
// "a = 2, b = 5", labelled verified. A list beside no expression (a system to solve) is left as it is.
const LIST_LEAD = /^\s*(?:if|when|where|given(?:\s+that)?)\s+/i;
const LIST_SPLIT = /\s*(?:,(?![^(]*\))|;|\band\b)\s*/i;
const ASSIGNED = /^([A-Za-z])\s*=\s*-?\s*\d+(?:\.\d+)?(?:\s*\/\s*\d+)?$/;
function listedEquations(l: QuestionLine): string[] | null {
  const parts = normalizeMathText(l.text).replace(LIST_LEAD, '').replace(/[.?]\s*$/, '').trim().split(LIST_SPLIT).map((p) => p.trim());
  if (parts.length < 2 || parts.length > LIMITS.maxSystemSize) return null;
  for (const p of parts) {
    if (p.split('=').length !== 2) return null;
    try { if (parseStatement(p).kind !== 'equation') return null; } catch (e) { if (e instanceof UnsupportedError || e instanceof LimitError) return null; throw e; }
  }
  return parts;
}
function splitListedLines(lines: readonly QuestionLine[], intent: Intent): QuestionLine[] | null {
  if (lines.length < 2) return null;
  const lists = lines.map(listedEquations);
  // Values for different letters are split. Under a request to solve or factor, values for ONE letter
  // ("x = 2, x = 3") are an answer set, written "x = 2 or x = 3" so it is read as one (before: "no
  // solution"; split, the last value was solved: "x = 3"); otherwise a repeated letter is asked about.
  // An equation list is split only for an expression to evaluate, never for one to simplify or graph.
  const answerSet = intent.solve || intent.factor;
  const usable = lists.map((p) => {
    if (p === null) return null;
    if (!p.every((x) => ASSIGNED.test(x))) return intent.simplify || intent.factor || intent.graph || intent.system ? null : p;
    const letters = new Set(p.map((x) => ASSIGNED.exec(x)![1]!));
    if (letters.size === p.length || !answerSet) return p;
    return letters.size === 1 ? [p.join(' or ')] : null;
  });
  if (usable.every((p) => p === null)) return null;
  const letters = new Set(usable.flatMap((p) => p ?? []).flatMap((p) => p.match(/[A-Za-z]/g) ?? []));
  const expression = lines.some((l, i) => {
    if (lists[i] !== null) return false;
    const t = extractMathSafe(l);
    if (t.length === 0 || t.includes('=')) return false;
    try { return collectVars(parseExpression(t)).some((v) => letters.has(v)); } catch (e) { if (e instanceof UnsupportedError || e instanceof LimitError) return false; throw e; }
  });
  return expression ? lines.flatMap((l, i) => (usable[i] === null ? [l] : usable[i]!.map((p) => ({ ...l, text: p })))) : null;
}

export function analyzeMath(input: MathAnalysisInput, budget: Budget): ScientificResult {
  // R9-M11: trailing "x = 2, y = 3" under a system is the student's answer, not more equations.
  const cand = systemCandidate(input.lines);
  if (cand !== null) {
    const question = input.lines.slice(0, cand.from);
    let base: ScientificResult | null = null;
    try { base = analyzeMath({ ...input, lines: question }, budget); } catch (e) { if (!(e instanceof UnsupportedError || e instanceof LimitError || e instanceof ScienceDomainError)) throw e; }
    const checked = base === null ? null : checkSystemCandidate(base, question, cand, budget);
    if (checked !== null) return checked;
  }
  // P2: trailing "vertex (0, 1); y-intercept (0, 2)" under a features question is the student's answer.
  const feat = featuresCandidate(input.lines);
  if (feat !== null) {
    const question = input.lines.slice(0, feat.from);
    let base: ScientificResult | null = null;
    try { base = analyzeMath({ ...input, lines: question }, budget); } catch (e) { if (!(e instanceof UnsupportedError || e instanceof LimitError || e instanceof ScienceDomainError)) throw e; }
    const checked = base === null ? null : checkFeaturesCandidate(base, question, feat, budget);
    if (checked !== null) return checked;
  }
  const fullText = input.lines.map((l) => l.text).join('\n');
  const listed = splitListedLines(input.lines, detectIntent(fullText));
  if (listed !== null) return analyzeMath({ ...input, lines: listed }, budget);
  let advanced: ScientificResult | null;
  try { advanced = analyzeAdvanced({ lines: input.lines, text: fullText, lower: fullText.toLowerCase(), mode: input.mode }, budget); }
  catch (e) {
    // P2: a module that refuses a one-line question with a function's rule in it is given the rule and
    // the question on lines of their own (see splitFunctionClause).
    const ruled = e instanceof UnsupportedError ? splitFunctionClause(input.lines) : null;
    if (ruled !== null) return analyzeMath({ ...input, lines: ruled }, budget);
    throw e;
  }
  if (advanced !== null) return advanced;
  const split = splitGivenClause(input.lines);
  if (split !== null) return analyzeMath({ ...input, lines: split }, budget);
  const ruled = splitFunctionClause(input.lines);
  if (ruled !== null) return analyzeMath({ ...input, lines: ruled }, budget);
  const future = futureCapabilityFor(fullText);
  if (future !== null) return unsupportedResult('mathematics', 'unsupported', future, 'future-capability');
  // P2: descriptions of steps in the working (see stepDescription) are set aside before the rest is read.
  const described = new Map<number, StepNote>();
  const annotated = new Map<number, { note: StepNote; text: string }>();
  input.lines.forEach((l, i) => {
    if (i === 0) return;
    const whole = stepDescription(l.text, i + 1, false);
    if (whole !== null) { described.set(i, whole); return; }
    const tail = l.text.includes('=') ? STEP_NOTE.exec(l.text) : null;
    const note = tail === null ? null : stepDescription(tail[1]!, i + 1, true);
    if (tail !== null && note !== null) annotated.set(i, { note, text: l.text.slice(0, tail.index) });
  });
  const readText = input.lines.flatMap((l, i) => (described.has(i) ? [] : [annotated.get(i)?.text ?? l.text])).join('\n');
  const intent = detectIntent(readText);
  const ctx: Ctx = { vars: new Map(), functions: new Map() };

  // Variables defined in the surrounding notebook context (F14).
  for (const c of input.context) {
    try {
      const m = VAR_DEF.exec(normalizeMathText(c.text).trim());
      if (m === null) continue;
      const v = evaluate(parseExpression(m[2]!), { budget });
      ctx.vars.set(m[1]!, v);
    } catch (e) { if (!(e instanceof UnsupportedError || e instanceof LimitError || e instanceof ScienceDomainError)) throw e; }
  }

  // Two points: slope through them. P2: never for points of a parabola ("vertex (0, 1); y-intercept
  // (0, 2)" is a list of its features, not a line through two of them).
  const pts = [...fullText.matchAll(POINT)];
  if (intent.slope && !intent.vertex && pts.length === 2) {
    const p1 = [parseNumberText(pts[0]![1]!), parseNumberText(pts[0]![2]!)] as const;
    const p2 = [parseNumberText(pts[1]![1]!), parseNumberText(pts[1]![2]!)] as const;
    const s = slopeThroughPoints(p1, p2);
    const r = baseResult('mathematics', 'two-point-slope');
    r.interpretation = `Slope of the line through (${formatRational(p1[0])}, ${formatRational(p1[1])}) and (${formatRational(p2[0])}, ${formatRational(p2[1])})`;
    r.answer = { text: `slope ${s.slope}; ${s.equation}` };
    r.steps = s.steps;
    setCheck(r, 'Exact substitution of both points into the stated line equation', s.slope.startsWith('undefined') ? (eq(p1[0], p2[0]) ? { passed: true, detail: `both points have x = ${formatRational(p1[0])} ✓` } : { passed: false, detail: 'the points do not share an x value ✗' }) : checkTwoPoints(p1, p2, s.equation, budget));
    r.hints = ['Slope = change in y ÷ change in x.', 'Subtract the coordinates in the same order on top and bottom.', 'Use one point and the slope in y = mx + b to find b.'];
    return finish(r, 'two-point-slope');
  }

  // "Divide A by B".
  // S6-F11: only short text can be a "divide … by …" request; long check-my-work text must not
  // hit the 600-character notation limit here and be refused as a whole.
  const div = readText.length > 400 ? null : /\bdivide\s+(?!(?:both|each)\s+sides?\b)(.+?)\s+by\s+(.+?)\s*[.?]?\s*$/i.exec(normalizeMathText(readText.replace(/\n/g, ' ')));
  if (div !== null) {
    const a = parseExpression(div[1]!); const b = parseExpression(div[2]!);
    if (hasVar(a) || hasVar(b)) {
      const r = baseResult('mathematics', 'polynomial-division');
      r.interpretation = `Divide ${printNode(a)} by ${printNode(b)}`;
      return divide(r, a, b, budget);
    }
  }

  // A final answer line written as a set of values ("x = 2 or x = 4") is read separately (R9-M01/M02).
  let finalAnswer: { line: number; ans: FinalAnswer } | null = null;
  if (input.lines.length >= 2) {
    const lastIdx = input.lines.length - 1;
    const fa = parseFinalAnswer(extractMathSafe(input.lines[lastIdx]!) || input.lines[lastIdx]!.text);
    if (fa !== null && fa.values.length >= 2) finalAnswer = { line: lastIdx + 1, ans: fa };
  }
  // Parse every line that contains mathematics.
  const stmts: Stmt[] = [];
  const unreadable: { line: number; error: UnsupportedError | LimitError }[] = [];
  const fnNames = new Set<string>();
  for (const l of input.lines) { const m = FN_DEF.exec(extractMathSafe(l)); if (m !== null) fnNames.add(m[1]!); }
  // P2: a value of a function asked for ("Find f(3)") with no rule for it on the page is asked about. It
  // is never read as a product (before, "Find f(3)" could be simplified to "3f").
  const askedCall = /\b(?:find|evaluate|calculate|work out|what is|determine)\s+(?:the value of\s+)?([fgh])\s*\(/i.exec(fullTextOf(input.lines));
  if (askedCall !== null && !fnNames.has(askedCall[1]!.toLowerCase()) && !new RegExp(String.raw`\b${askedCall[1]!.toLowerCase()}\s*\(\s*[a-z]\s*\)\s*=`, 'i').test(fullTextOf(input.lines))) throw new UnsupportedError('ambiguous', `${askedCall[1]!.toLowerCase()} is not defined on this page, so ${askedCall[1]!.toLowerCase()}(…) has no value yet. Write its rule on the line above, for example "${askedCall[1]!.toLowerCase()}(x) = 2x + 1", and write ANSWER again.`);
  // S6-F24: a restriction written after a result ("x + 1, x ≠ 1") is read, not left unreadable.
  const stated: { v: string; value: string }[] = [];
  // P2: only a restriction in the student's work can be wrong: one on the first of several lines is the
  // question's own condition ("Simplify (x² − 1)/(x − 1) for x ≠ 1").
  const statedInWork: { v: string; value: string }[] = [];
  input.lines.forEach((l, i) => {
    if (finalAnswer !== null && i + 1 === finalAnswer.line) return;
    if (described.has(i)) return;
    let text: string;
    try { text = extractMath(annotated.has(i) ? { ...l, text: annotated.get(i)!.text } : l); } catch (e) { if (e instanceof UnsupportedError || e instanceof LimitError) { unreadable.push({ line: i + 1, error: e }); return; } throw e; }
    const peeled = peelRestrictions(text);
    if (peeled.stated.length > 0) { stated.push(...peeled.stated); if (i > 0 || input.lines.length === 1) statedInWork.push(...peeled.stated); text = peeled.text; }
    if (text.length === 0) return;
    const fm = FN_DEF.exec(text);
    const known = fm === null ? undefined : ctx.functions.get(fm[1]!);
    if (fm !== null && known !== undefined) {
      // P2: "f(x) = 7" under the rule of f is an equation to solve with the rule (2x + 1 = 7). Before, it
      // replaced the rule and "f(x) = 7" was graphed. A second rule for the same letter is asked about.
      let rhs: Node | null = null;
      try { rhs = parseExpression(fm[3]!); } catch (e) { if (e instanceof UnsupportedError || e instanceof LimitError) { unreadable.push({ line: i + 1, error: e }); return; } throw e; }
      if (fm[2] === known.param && printNode(rhs) === printNode(known.body)) return; // the same rule written again
      if (fm[2] !== known.param || collectVars(rhs).length > 0) throw new UnsupportedError('ambiguous', `${fm[1]} is defined twice (${fm[1]}(${known.param}) = ${printNode(known.body)} and ${text}). Use another letter for the second function, or write the equation to solve, for example ${printNode(known.body)} = ${printNode(rhs)}.`);
      stmts.push({ line: i + 1, text: `${printNode(known.body)} = ${printNode(rhs)}`, st: { kind: 'equation', lhs: known.body, rhs } });
      return;
    }
    if (fm !== null) {
      try { ctx.functions.set(fm[1]!, { param: fm[2]!, body: parseExpression(fm[3]!) }); stmts.push({ line: i + 1, text, st: { kind: 'equation', lhs: { t: 'call', name: fm[1]!, a: { t: 'var', name: fm[2]! } }, rhs: parseExpression(fm[3]!) } }); }
      catch (e) { if (e instanceof UnsupportedError || e instanceof LimitError) unreadable.push({ line: i + 1, error: e }); else throw e; }
      return;
    }
    // R3: a line that starts with "=" continues the statement on the line above ("= 9/12 + 2/12").
    // P2: directly under values given on their own lines it continues the expression above them
    // ("Evaluate x + y", "x = 2", "y = 3", "= 5"), never the last value ("y = 3 = 5").
    const at = continuedStatement(stmts, i);
    const prev = stmts[at];
    if (text.trimStart().startsWith('=') && prev !== undefined) {
      const joined = `${prev.text} ${text.trim()}`;
      try { stmts[at] = { line: prev.line, end: i + 1, text: joined, st: parseStatement(joined, { functions: fnNames }) }; }
      catch (e) { if (e instanceof UnsupportedError || e instanceof LimitError) unreadable.push({ line: i + 1, error: e }); else throw e; }
      return;
    }
    try { stmts.push({ line: i + 1, text, st: parseStatement(text, { functions: fnNames }) }); }
    catch (e) { if (e instanceof UnsupportedError || e instanceof LimitError) unreadable.push({ line: i + 1, error: e }); else throw e; }
  });

  if (stmts.length === 0) {
    const first = unreadable[0]?.error;
    if (first instanceof UnsupportedError && first.kind === 'ambiguous') return unsupportedResult('mathematics', 'ambiguous', first.message, 'parse');
    if (first instanceof LimitError) return unsupportedResult('mathematics', 'unsupported', first.message, 'parse');
    // Batch 4: handwritten bars |…| are not read (a vertical stroke is easily confused with 1, l or I).
    if (/\|[^|]+\|/.test(fullText)) return unsupportedResult('mathematics', 'unsupported', 'Absolute-value bars |…| are not read from handwriting, because a vertical stroke is easily confused with 1, l or I. Write the absolute value as abs(…), for example "Solve abs(x - 2) = 5".', 'parse');
    return unsupportedResult('mathematics', 'unsupported', `No mathematical expression could be read${first === undefined ? '' : ` (${first.message.replace(/\.$/, '')})`}. Supported: arithmetic, fractions, percentages, powers and roots, algebraic simplification, factoring, linear and quadratic equations, systems of linear equations, functions, slope and intercepts, basic trigonometry and graphs.`, 'parse');
  }

  const r = baseResult('mathematics', 'unknown');
  // P2: only "f(x) = …" (a letter in the brackets) defines a function; "f(3) = 7" is a value of f to check.
  const fnDefs = stmts.filter((s) => s.st.kind === 'equation' && s.st.lhs.t === 'call' && s.st.lhs.a.t === 'var');
  let rest = stmts.filter((s) => !fnDefs.includes(s));
  // P2e: a question line that could not be read, with only the student's value or answer under it, is
  // refused; the value is never answered as itself. A line that only gives a value of a letter
  // ("x = 8") is an answer too: solving or checking it as working would present the student's answer
  // as the answer to the unread question ("Solve |x - 3| = 5" / "x = 8" was answered "x = 8", verified;
  // with "x = -2" under it, the correct second root was marked as a wrong step). Checked here, before
  // the working is read, and again below once the lines are settled.
  const firstLine = Math.min(...stmts.map((s) => s.line));
  const unreadQuestion = unreadable.find((u) => u.line < firstLine);
  const plainValue = (s: Stmt) => s.st.kind === 'expression' && /^\s*-?\s*\d+(?:\.\d+)?(?:\s*\/\s*\d+)?\s*$/.test(s.text);
  const refuseUnderUnread = (lines: readonly Stmt[]): void => {
    if (unreadQuestion === undefined || lines.length === 0 || fnDefs.length > 0 || !(lines.every(plainValue) || lines.every(isGivenValue))) return;
    const what = lines.every(plainValue) ? 'value' : 'answer';
    throw new UnsupportedError('unsupported', `Line ${unreadQuestion.line} could not be read (${unreadQuestion.error.message.replace(/\.$/, '')}), so the ${what} under it (${lines.map((x) => x.text.trim()).join(', ')}) is neither ${what === 'value' ? 'answered' : 'solved'} nor checked. Write the question with its mathematics, for example ${what === 'value' ? '"Evaluate 5!" or "Find 7C3"' : '"Solve abs(x - 3) = 5"'}.`);
  };
  refuseUnderUnread(rest);
  // P2: the parts of a statement, the calls of defined functions in a part, and a statement with every
  // call worked out with its function's rule (null when a function is not defined or cannot be used).
  const partsOf = (x: Stmt): Node[] => (x.st.kind === 'expression' ? [x.st.expr] : x.st.kind === 'equation' ? [x.st.lhs, x.st.rhs] : [...x.st.parts]);
  const callsIn = (n: Node): Node[] => (n.t === 'call' ? [n] : n.t === 'bin' ? [...callsIn(n.a), ...callsIn(n.b)] : 'a' in n ? callsIn(n.a as Node) : []);
  const inlinedOrNull = (x: Stmt): string | null => {
    const parts = partsOf(x);
    if (!parts.some((p) => callsIn(p).length > 0)) return x.text;
    try { return parts.map((p) => printNode(inlineCalls(p, ctx, budget))).join(' = '); } catch (e) { if (e instanceof UnsupportedError || e instanceof LimitError || e instanceof ScienceDomainError) return null; throw e; }
  };
  const inlinable = (xs: readonly Stmt[]): boolean => ctx.functions.size > 0 && xs.every((x) => inlinedOrNull(x) !== null);
  const withCallsInlined = (x: Stmt): string => inlinedOrNull(x) ?? x.text;
  const varsIn = (s: Stmt) => new Set((s.st.kind === 'expression' ? [s.st.expr] : s.st.kind === 'equation' ? [s.st.lhs, s.st.rhs] : s.st.parts).flatMap((n) => collectVars(n)));
  const describe = (s: Stmt) => (s.st.kind === 'expression' ? printNode(s.st.expr) : s.st.kind === 'equation' ? `${printNode(s.st.lhs)} = ${printNode(s.st.rhs)}` : s.st.parts.map(printNode).join(' = '));

  // R3 (Agent 11 variable values): values given on their own lines ("x = 4") for the variables of
  // ONE expression to evaluate are substituted. Before, the last line was taken as the question,
  // so "Evaluate 2x + 3" then "x = 4" was answered "x = 4" and labelled verified.
  // P2: lines under the expression that state its value ("x + y = 5", "2(2) + 3(5) = 19", "19", or
  // "= 5" continuing it) are the student's working: the values are put into every line, which is then
  // checked as arithmetic below. Before, the values and the working were solved as a system
  // ("x = 2, y = 3", labelled verified), and a wrong value gave "no solution". "Find x + 3" asks for a
  // value too: only "solve", roots or a letter named alone ("find x") ask to solve.
  const given = rest.filter((s) => s.st.kind === 'equation' && s.st.lhs.t === 'var' && !hasVar(s.st.rhs));
  const tasks = rest.filter((s) => !given.includes(s));
  const names = given.map((g) => ((g.st as Extract<Statement, { kind: 'equation' }>).lhs as Extract<Node, { t: 'var' }>).name);
  const solveAsked = /\b(?:solve|roots|zeros|solutions)\b/i.test(fullText) || intent.target !== undefined;
  const asked = tasks[0];
  const askedExpr = asked === undefined ? undefined : asked.st.kind === 'expression' ? asked.st.expr : asked.end !== undefined ? firstPartOf(asked) : undefined;
  const working = tasks.slice(1);
  const valueLine = (s: Stmt) => asked !== undefined && s.line > asked.line && [...varsIn(s)].every((v) => names.includes(v));
  let filledNote: string | null = null;
  if (given.length > 0 && asked !== undefined && askedExpr !== undefined && hasVar(askedExpr) && working.every(valueLine) && finalAnswer === null && !solveAsked && !intent.system) {
    const e = askedExpr;
    const used = new Set(collectVars(e));
    const twice = names.find((n, k) => names.indexOf(n) !== k);
    if (twice !== undefined) throw new UnsupportedError('ambiguous', `Two values are given for ${twice}. Write the one you mean and write ANSWER again.`);
    const unused = names.filter((n) => !used.has(n));
    if (unused.length > 0) throw new UnsupportedError('ambiguous', `A value is given for ${unused.join(' and ')}, but ${printNode(e)} does not contain ${unused.length === 1 ? 'it' : 'them'}. Check the question and write ANSWER again.`);
    const missing = [...varsIn(asked)].filter((v) => !names.includes(v) && !ctx.vars.has(v));
    if (missing.length > 0) throw new UnsupportedError('ambiguous', `A value is given for ${names.join(' and ')}, but not for ${missing.join(' and ')}. Write the value of ${missing.join(' and ')}, or ask to simplify the expression.`);
    for (const g of given) {
      const eqn = g.st as Extract<Statement, { kind: 'equation' }>;
      ctx.vars.set((eqn.lhs as Extract<Node, { t: 'var' }>).name, evaluate(eqn.rhs, { budget }));
    }
    if (asked.st.kind === 'expression' && working.length === 0) rest = tasks;
    else {
      rest = tasks.map((s) => fillValues(s, ctx.vars));
      filledNote = `The given values (${given.map(describe).join(', ')}) were put into each line of working before it was checked.`;
    }
  }

  // P2: an expression asked for beside a system ("Find x + y", then x + 2y = 7 and x − y = 1) is
  // evaluated at the system's solution, and working under it is checked with that solution put in.
  // Before, the system's solution was the answer and the expression was dropped ("x = 3, y = 2",
  // labelled verified); "Find xy" above the system was read as the claim xy = x + 2y.
  const lone = rest.filter((s) => s.st.kind === 'expression' && hasVar(s.st.expr));
  const sq = lone[0];
  if (filledNote === null && lone.length === 1 && sq !== undefined && sq.st.kind === 'expression' && sq.st.expr.t !== 'var' && fnDefs.length === 0 && finalAnswer === null && !intent.system && !intent.simplify && !intent.factor && !intent.graph) {
    const e = sq.st.expr;
    const eText = printNode(e);
    const sqWork = rest.filter((s) => s !== sq && s.line > sq.line && (varsIn(s).size === 0 || printNode(firstPartOf(s)) === eText));
    const eqs = rest.filter((s) => s !== sq && !sqWork.includes(s));
    const sysVars = new Set(eqs.flatMap((s) => [...varsIn(s)]));
    if (eqs.length >= 2 && eqs.every((s) => s.st.kind === 'equation') && sysVars.size >= 2 && collectVars(e).every((v) => sysVars.has(v))) {
      let sol: ReturnType<typeof solveSystem> | null = null;
      try { sol = solveSystem(eqs.map((s) => s.st as Extract<Statement, { kind: 'equation' }>), budget); } catch (err) { if (!(err instanceof UnsupportedError)) throw err; }
      if (sol !== null) {
        if (sol.status !== 'unique') throw new UnsupportedError('ambiguous', `${sol.status === 'none' ? 'These equations have no common solution' : 'These equations do not fix a single value for each letter'}, so ${eText} has no single value from them. Check the equations and write ANSWER again.`);
        const vals = new Map([...sol.values].map(([k, q]) => [k, exact(q)] as const));
        if (sqWork.length === 0) {
          const v = evaluate(e, { budget, vars: vals });
          r.interpretation = `Solve the system:\n${eqs.map(describe).join('\n')}\nthen evaluate ${eText} at its solution`;
          r.steps = [...sol.steps, { text: `The solution of the system: ${sol.text}.`, checked: sol.verified }, { text: `Substitute it into ${eText}.`, math: `${printNode(substitute(e, vals))} = ${formatValue(v)}`, checked: true }];
          r.answer = { text: `${eText} = ${formatValue(v)}`, ...answerDecimal(v) };
          r.verification = { method: sol.method, passed: sol.verified, detail: `${sol.verification}; ${eText} was then evaluated exactly at that solution` };
          r.hints = ['Solve the system first: choose one variable to eliminate.', 'Substitute back to find the other variable.', 'Put both values into the expression you were asked for.'];
          return finish(r, 'system');
        }
        for (const [k, v] of vals) ctx.vars.set(k, v);
        rest = [sq, ...sqWork].map((s) => fillValues(s, vals));
        filledNote = eqs.every((s) => s.st.kind === 'equation' && s.st.lhs.t === 'var' && !hasVar(s.st.rhs))
          ? `The given values (${eqs.map(describe).join(', ')}) were put into each line of working before it was checked.`
          : `The solution of the system (${sol.text}) was put into each line of working before it was checked.`;
      }
    }
  }

  // R3: the question on the first line and the student's line under it. "Evaluate 3/4 + 1/6" then
  // "3/4 + 1/6 = 4/10" (or "9/12 + 2/12 = 11/24", or just "4/10") is a claim about the question.
  // Before, the last line was solved as a new equation: "no solution" or "x = 0", labelled verified.
  let claimed = false;
  const q0 = rest[0];
  if (q0 !== undefined && q0.st.kind === 'expression' && rest.length >= 2 && (fnDefs.length === 0 || inlinable(rest)) && finalAnswer === null && (!intent.solve || filledNote !== null) && !intent.system && !intent.graph) {
    const qExpr = q0.st.expr;
    const qVars = new Set(collectVars(qExpr));
    const firstPart = (x: Stmt) => (x.st.kind === 'equation' ? x.st.lhs : x.st.kind === 'chain' ? x.st.parts[0]! : x.st.expr);
    const plainValue = (x: Stmt) => x.st.kind === 'expression' && /^\s*-?\s*\d+(?:\.\d+)?(?:\s*\/\s*\d+)?\s*$/.test(x.text);
    const claimLike = (x: Stmt) => ((x.st.kind === 'equation' || x.st.kind === 'chain') && firstPart(x).t !== 'var' && [...varsIn(x)].every((v) => qVars.has(v)))
      || (qVars.size === 0 && plainValue(x));
    const claims = rest.slice(1);
    if (claims.every(claimLike) && (claims.length === 1 || claims.every((x) => x.st.kind !== 'expression'))) {
      const first = claims[0]!;
      const same = first.st.kind !== 'expression' && printNode(firstPart(first)) === printNode(qExpr);
      const text = same ? first.text : `${q0.text} = ${first.text}`;
      rest = [{ line: first.line, text, st: same ? first.st : parseStatement(text, { functions: fnNames }) }, ...claims.slice(1)];
      claimed = true;
    }
  }
  const equations = rest.filter((s) => s.st.kind === 'equation') as (Stmt & { st: Extract<Statement, { kind: 'equation' }> })[];

  // Student work: several equation/chain lines in one variable, a continuation chain, or a numeric claim.
  const allVars = new Set(rest.flatMap((s) => [...varsIn(s)]));
  const continuation = input.lines.some((l) => /^\s*=/.test(l.text));
  const numericClaim = rest.length >= 1 && rest.every((s) => s.st.kind !== 'expression' && varsIn(s).size === 0);
  // "Simplify / expand / factor A = B" is a claim that A simplifies to B (R9-M03), not an equation to solve.
  const simplifyClaim = (intent.simplify || intent.factor) && !intent.solve && rest.length === 1 && rest[0]!.st.kind === 'equation';
  const lastStmt = rest[rest.length - 1];
  const singleFinal = rest.length >= 2 && lastStmt !== undefined && lastStmt.line === input.lines.length && lastStmt.st.kind === 'equation' ? parseFinalAnswer(lastStmt.text) : null;
  const answerLine = finalAnswer !== null && rest.length >= 1 && rest[0]!.st.kind === 'equation' && !intent.system;
  // Batch 4 (new A3 finding): several expression lines ("Expand 3(x + 4)" then "3x + 4") are worked steps.
  // Before, the LAST line was treated as the question, so a wrong expansion was simplified and shown as the answer.
  const expressionSteps = rest.length >= 2 && rest.every((s) => s.st.kind === 'expression') && !rest.some((s) => s.st.kind === 'expression' && contains(s.st.expr, (x) => x.t === 'call'));
  const isWork = !intent.system && (claimed || expressionSteps || answerLine || simplifyClaim || continuation || numericClaim || (rest.length >= 2 && rest.every((s) => s.st.kind !== 'expression') && allVars.size <= 1) || (intent.check && rest.length >= 1 && !(rest.length === 1 && rest[0]!.st.kind === 'expression')));
  if (isWork && (fnDefs.length === 0 || inlinable(rest))) {
    // R3: a last line of decimals ("x = 0.33") is a rounded final answer, checked against the equation's
    // solutions at the precision written, not as an exact step (before: "calculated incorrectly").
    const decimalFinal = singleFinal !== null && rest[0]!.st.kind === 'equation' && singleFinal.values.every((x) => /^-?\s*\d+\.\d+$/.test(x.text.trim()));
    // P2: values of defined functions ("f(3)") are worked out with the rule before the lines are checked;
    // the student's own lines are shown in the results.
    const checkedRest = decimalFinal ? rest.slice(0, -1) : rest;
    const lines = checkedRest.map((s) => withCallsInlined(s));
    const shownAs = new Map(checkedRest.map((s, i) => [lines[i]!, s.text] as const));
    const callsUsed = [...new Set(checkedRest.flatMap((s) => partsOf(s).flatMap((p) => callsIn(p).map(printNode))))];
    const callNote = callsUsed.length === 0 ? [] : [`${callsUsed.join(', ')} ${callsUsed.length === 1 ? 'was' : 'were'} worked out with the rule ${fnDefs.map(describe).join(' and ')} before the working was checked.`];
    const w0raw = (lines.length >= 2 || !answerLine) && !(decimalFinal && lines.length < 2) ? checkWork(lines, budget, intent.simplify || simplifyClaim || expressionSteps || (claimed && allVars.size > 0) ? 'simplify' : intent.solve ? 'solve' : undefined) : { status: 'correct' as const, findings: [], checkedSteps: [], notes: [], mode: 'equation-steps' as const };
    const w0 = shownAs.size === 0 || callsUsed.length === 0 ? w0raw : { ...w0raw, checkedSteps: w0raw.checkedSteps.map((c) => ({ ...c, line: shownAs.get(c.line) ?? c.line })), findings: w0raw.findings.map((f) => ({ ...f, stepText: shownAs.get(f.stepText) ?? f.stepText })) };
    // The final answer (a value set, or a last "x = c" line) is checked against the original equation.
    const first0 = rest[0]!;
    const fin = finalAnswer ?? (singleFinal !== null && w0.findings.length === 0 && first0.st.kind === 'equation' && first0 !== lastStmt ? { line: lastStmt!.line, ans: singleFinal } : null);
    const finCheck = fin !== null && first0.st.kind === 'equation' ? checkFinalAnswer(first0.st.lhs, first0.st.rhs, fin.ans, fin.line, budget) : null;
    const extra = finCheck?.findings ?? [];
    // R3: a final answer checked against an equation that could not be solved completely is never "correct".
    const finalUnchecked = ((finalAnswer !== null || decimalFinal) && finCheck?.checked !== true) || (finCheck !== null && finCheck.checked && !finCheck.complete && extra.length === 0);
    const finalLineText = finalAnswer !== null ? input.lines[finalAnswer.line - 1]!.text : decimalFinal ? lastStmt!.text : null;
    const status: typeof w0.status = w0.findings.length + extra.length > 0 ? 'incorrect' : unreadable.length > 0 || finalUnchecked ? 'unverifiable' : w0.status;
    // P2: a last "x = c" line the steps could not judge ("x = √2") is marked wrong when its own check found an error.
    const judged = finalLineText === null && fin !== null && extra.length > 0 ? w0.checkedSteps.map((c, i) => (i === w0.checkedSteps.length - 1 && c.ok === null ? { ...c, ok: false } : c)) : w0.checkedSteps;
    const w = { ...w0, status, findings: [...w0.findings, ...extra], checkedSteps: [...judged, ...(finalLineText !== null ? [{ line: finalLineText, ok: finCheck?.checked === true && finCheck.complete ? extra.length === 0 : extra.length > 0 ? false : null }] : [])] };
    r.status = 'checked';
    r.interpretation = `Your work:\n${[...rest.map(describe), ...(finalAnswer !== null ? [`${finalAnswer.ans.variable} = ${finalAnswer.ans.values.map((x) => x.text).join(' or ')}`] : [])].join('\n')}`;
    const restriction = w.status === 'correct' && w0.lost !== undefined ? restrictionNote(w0.lost, stated) : null;
    // P2: a wrongly stated restriction makes the work incorrect; the line that states it is marked wrong.
    const wrongR = w.status === 'correct' && w0.domain !== undefined ? wrongRestriction(w0.domain, statedInWork) : undefined;
    const badRestriction = wrongR === undefined ? null : { ...wrongR, step: w.checkedSteps.length };
    const condition = restriction === null ? {} : { condition: restriction.condition };
    r.work = badRestriction === null
      ? { status: w.status, findings: w.findings, checkedSteps: w.checkedSteps, ...condition }
      : { status: 'incorrect', findings: [...w.findings, badRestriction], checkedSteps: w.checkedSteps.map((c, i) => (i === w.checkedSteps.length - 1 ? { ...c, ok: false } : c)), ...condition };
    // P2: a described step that does not give the next equation is pointed out (the equations are checked as they are).
    const stepMismatch = [...described.values(), ...[...annotated.values()].map((a) => a.note)].flatMap((sn) => {
      const from = [...stmts].reverse().find((x) => (x.end ?? x.line) < sn.line);
      const to = sn.annotated ? stmts.find((x) => x.line === sn.line) : stmts.find((x) => x.line > sn.line);
      if (from === undefined || to === undefined || from.st.kind !== 'equation' || to.st.kind !== 'equation' || w.checkedSteps.find((c) => c.line === to.text)?.ok !== true) return [];
      return stepGives(sn, from.st, to.st, budget) === false ? [`Line ${sn.line} says "${sn.text}", but that does not give ${sn.annotated ? to.text : `line ${to.line} (${to.text})`} from line ${from.line} (${from.text}). The equations themselves were checked.`] : [];
    });
    r.notices = [...(filledNote === null ? [] : [filledNote]), ...callNote, ...stepMismatch, ...(restriction === null ? [] : [restriction.note]), ...w.notes, ...(finCheck?.notes ?? []), ...unreadable.map((u) => `Line ${u.line} could not be read: ${u.error.message}`)];
    r.hints = [...r.work.findings.map((f) => f.hint), ...(r.work.findings.length === 0 && w.status !== 'correct' ? ['Write each step on its own line with an equals sign so it can be checked.'] : [])];
    // The correct solution, shown only in modes that allow it.
    try {
      const first = rest[0]!;
      if (w.mode === 'equation-steps' && first.st.kind === 'equation') {
        const s = solveEquation(first.st.lhs, first.st.rhs, budget);
        r.answer = { text: formatRoots(s) }; r.steps = s.steps;
        r.verification = { method: 'Substitution into the original equation', passed: s.verified, detail: s.verification };
      } else if (w.mode === 'arithmetic') {
        const parts = first.st.kind === 'expression' ? [first.st.expr] : first.st.kind === 'equation' ? [first.st.lhs] : [first.st.parts[0]!];
        // P2: a value of a defined function ("f(3)") is worked out with its rule.
        const worked = callsIn(parts[0]!).length > 0 ? inlineCalls(parts[0]!, ctx, budget) : parts[0]!;
        const v = evaluate(worked, { budget });
        r.answer = { text: `${printNode(parts[0]!)} = ${formatValue(v)}` };
        r.steps = arithmeticSteps(worked, budget).map((s) => ({ text: s.text, math: s.result }));
      } else if (w.mode === 'simplification') {
        const n = first.st.kind === 'chain' ? first.st.parts[0]! : first.st.kind === 'equation' ? first.st.lhs : first.st.expr;
        r.answer = { text: `${printNode(n)} = ${printPoly(polyFromNode(n, budget))}` };
      }
    } catch (e) { if (!(e instanceof UnsupportedError || e instanceof LimitError || e instanceof ScienceDomainError)) throw e; }
    return finish(r, 'check-work', w.mode === 'arithmetic' ? ['order'] : w.mode === 'simplification' ? ['distributive', 'likeTerms'] : []);
  }

  // Systems of linear equations.
  if (equations.length >= 2 && allVars.size >= 2) {
    r.interpretation = `Solve the system:\n${equations.map(describe).join('\n')}`;
    return system(r, equations.map((e) => e.st), budget);
  }

  // P2: a question line that could not be read, above only a plain value ("How many ways can 5 people
  // be arranged in a line?" then "25") or a value of a letter, is refused (see refuseUnderUnread),
  // checked again now that the lines are settled. Any other line under it is answered as written, and
  // the unread question is named in a notice.
  refuseUnderUnread(rest);
  const unreadNote = unreadQuestion === undefined ? null : `Line ${unreadQuestion.line} could not be read: ${unreadQuestion.error.message} Only the mathematics written below it was worked out; it was not checked against that question.`;
  const target = rest[rest.length - 1] ?? fnDefs[fnDefs.length - 1]!;
  // A function definition alone (graph it) or a call to evaluate.
  if (target.st.kind === 'equation' && target.st.lhs.t === 'call' && target.st.lhs.a.t === 'var') {
    const fd = target.st;
    const fn = (fd.lhs as Extract<Node, { t: 'call' }>);
    const v = (fn.a as Extract<Node, { t: 'var' }>).name;
    r.interpretation = `${fn.name}(${v}) = ${printNode(fd.rhs)}`;
    r.graphs = [graphExpression(fd.rhs, v, budget, undefined, `${fn.name}(${v})`)];
    r.answer = { text: `Graph data for ${fn.name}(${v}) = ${printNode(fd.rhs)} (see the graph section)` };
    r.steps = [{ text: `Evaluate ${fn.name}(${v}) at evenly spaced values of ${v} and plot the points; undefined points are left as gaps.` }];
    r.hints = [`Make a table of values for ${v} and ${fn.name}(${v}).`, 'Plot the points and join them smoothly.'];
    return finish(r, 'graph', ['functions']);
  }
  if (target.st.kind === 'expression' && contains(target.st.expr, (x) => x.t === 'call')) {
    const call = findCall(target.st.expr)!;
    const f = ctx.functions.get(call.name);
    if (f === undefined) throw new UnsupportedError('unsupported', `The function ${call.name} is not defined on this page.`);
    r.interpretation = `${call.name}(${f.param}) = ${printNode(f.body)}; evaluate ${printNode(target.st.expr)}`;
    const argV = evaluate(call.a, { budget, vars: ctx.vars });
    const inlined = inlineCalls(target.st.expr, ctx, budget);
    const res = { ...arithmetic(baseResult('mathematics', 'function-evaluation'), inlined, ctx, budget) } as Mutable;
    res.interpretation = r.interpretation;
    res.steps = [{ text: `Substitute ${f.param} = ${formatValue(argV)} into ${call.name}(${f.param}) = ${printNode(f.body)}.`, math: printNode(inlined) }, ...res.steps];
    res.hints = [`Replace every ${f.param} in the rule with ${formatValue(argV)} (in brackets).`, 'Then follow the order of operations.'];
    res.concepts = [];
    res.examTips = [];
    return finish(res, 'function-evaluation');
  }

  if (target.st.kind === 'chain') {
    // A chain written as a question is treated as work to check.
    const w = checkWork([target.text], budget, 'simplify');
    r.status = 'checked'; r.interpretation = describe(target);
    r.work = { status: w.status, findings: w.findings, checkedSteps: w.checkedSteps }; r.notices = [...w.notes];
    r.hints = w.findings.map((f) => f.hint);
    return finish(r, 'check-work');
  }

  if (target.st.kind === 'expression') {
    const e = target.st.expr;
    const freeVars = collectVars(e).filter((v) => !ctx.vars.has(v));
    if (freeVars.length === 0) {
      r.interpretation = `Evaluate ${printNode(e)}`;
      const done = arithmetic(r, e, ctx, budget);
      return unreadNote === null ? done : Object.freeze({ ...done, notices: [...done.notices, unreadNote] });
    }
    // R9-M09: "Solve" needs an equation. An expression with no equals sign has nothing to solve;
    // asking is safer than assuming "= 0" or silently simplifying.
    if (intent.solve && !intent.simplify && !intent.factor && !intent.expand && !intent.graph) {
      throw new UnsupportedError('ambiguous', `"Solve" needs an equation, but ${printNode(e)} has no equals sign. Did you mean ${printNode(e)} = 0? Write the whole equation, or ask to simplify or factor the expression.`);
    }
    const order = collectVars(e);
    if (intent.graph && freeVars.length === 1) {
      r.interpretation = `Graph y = ${printNode(e)}`;
      const eq: { lhs: Node; rhs: Node } = { lhs: { t: 'var', name: 'y' }, rhs: e };
      const lq = freeVars[0] === 'x' ? lineOrQuadratic(r, eq, budget) : null;
      if (lq !== null) return lq;
      r.graphs = [graphExpression(e, freeVars[0]!, budget)];
      r.answer = { text: `Graph data for y = ${printNode(e)} (see the graph section)` };
      r.steps = [{ text: 'Evaluate the expression at evenly spaced values and plot the points; undefined points are left as gaps.' }];
      return finish(r, 'graph', ['functions']);
    }
    if (intent.factor) { r.interpretation = `Factor ${printNode(e)}`; return factor(r, e, budget); }
    r.interpretation = `Simplify ${printNode(e)}`;
    return simplify(r, e, budget, order);
  }

  // A single equation.
  const st = target.st;
  if ((intent.graph || intent.slope || intent.vertex) && collectVars(st.lhs).concat(collectVars(st.rhs)).every((v) => v === 'x' || v === 'y')) {
    r.interpretation = `${intent.graph ? 'Graph' : 'Analyse'} ${printNode(st.lhs)} = ${printNode(st.rhs)}`;
    const lq = lineOrQuadratic(r, st, budget);
    if (lq !== null) return lq;
    if (intent.graph && st.lhs.t === 'var' && st.lhs.name === 'y' && collectVars(st.rhs).every((v) => v === 'x')) {
      r.graphs = [graphExpression(st.rhs, 'x', budget)];
      r.answer = { text: `Graph data for y = ${printNode(st.rhs)} (see the graph section)` };
      r.steps = [{ text: 'Evaluate the expression at evenly spaced values of x and plot the points; undefined points are left as gaps.' }];
      r.hints = ['Make a table of values.', 'Look for values of x where the expression is undefined (for example division by zero).'];
      return finish(r, 'graph', ['functions', 'domain']);
    }
  }
  if (intent.target !== undefined && !varsIn(target).has(intent.target)) {
    throw new UnsupportedError('ambiguous', `The question asks for ${intent.target}, but ${printNode(st.lhs)} = ${printNode(st.rhs)} does not contain ${intent.target}. Check the letters, and write ANSWER again.`);
  }
  r.interpretation = `Solve ${printNode(st.lhs)} = ${printNode(st.rhs)}${intent.target === undefined ? '' : ` for ${intent.target}`}`;
  return solve(r, st, budget, ctx, intent.target, intent.graph);
}

/** Replace calls f(a) by the function body with the parameter substituted (bounded depth). */
function inlineCalls(n: Node, ctx: Ctx, budget: Budget, depth = 0): Node {
  if (depth > 8) throw new LimitError('maxDepth', 'Function definitions are nested too deeply.');
  budget.spend();
  if (n.t === 'call') {
    const f = ctx.functions.get(n.name);
    if (f === undefined) throw new UnsupportedError('unsupported', `The function ${n.name} is not defined.`);
    const arg = evaluate(inlineCalls(n.a, ctx, budget, depth + 1), { budget, vars: ctx.vars });
    return inlineCalls(substitute(f.body, new Map([[f.param, arg]])), ctx, budget, depth + 1);
  }
  if (n.t === 'bin') return { ...n, a: inlineCalls(n.a, ctx, budget, depth), b: inlineCalls(n.b, ctx, budget, depth) };
  if ('a' in n) return { ...n, a: inlineCalls(n.a, ctx, budget, depth) } as Node;
  return n;
}

const fullTextOf = (lines: readonly QuestionLine[]): string => lines.map((l) => l.text).join('\n');
function extractMathSafe(l: QuestionLine): string { try { return extractMath(l); } catch { return ''; } }

function collectVars(n: Node): string[] {
  const out: string[] = [];
  const walk = (x: Node) => { if (x.t === 'var') { if (!out.includes(x.name)) out.push(x.name); return; } if ('a' in x) walk(x.a); if (x.t === 'bin') walk(x.b); };
  walk(n);
  return out;
}

function findCall(n: Node): Extract<Node, { t: 'call' }> | null {
  if (n.t === 'call') return n;
  if ('a' in n) { const f = findCall(n.a); if (f !== null) return f; }
  return n.t === 'bin' ? findCall(n.b) : null;
}
