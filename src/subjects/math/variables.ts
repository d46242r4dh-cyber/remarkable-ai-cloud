// Agent 3 (Batch 4, H): interpretation of handwritten variable definitions.
//
// Recognition (the text of each line and its confidence) is produced elsewhere (Agent 2) and is
// INPUT here; this module only interprets it. It is pure: no storage, no network, no activation.
// A trailing "=" is recorded as a query and never triggers anything; the ANSWER activation rule
// is owned by the device layer and is not changed here.
//
// What is read:
//   constants      m = 5 kg, v₀ = 3 m/s, ω = 2 rad/s        (value converted to SI)
//   derived        F = m*a, E = 0.5*m*v^2, v = Δx/Δt          (dependencies on other symbols)
//   stated results F = 15 N after F = m*a                     (compared with the calculation)
//   corrections    "correction: m = 4 kg", "I meant m = 4 kg", "m = 4 kg (corrected)"
//   queries        F = m*a =                                  (never delivered)
// Never assumed: latest-wins for a conflicting redefinition, a unit for "2 m" when a variable m
// exists, a product for "ma" unless m and a are defined (and then the reading is reported), the
// value of a symbol that is not defined (g is not assumed to be 9.81 here).
// Bounds follow Agent 11's research (400 lines, 200 symbols, 16 versions per symbol, 300
// characters, depth 24 and 400 nodes per expression).
import { LimitError } from './shared/limits.ts';
import type { Budget } from './shared/limits.ts';
import { parseUnit, siUnitFor, formatDim, sameDim, mulDim, divDim, powDim } from '../physics/units.ts';
import type { Dim } from '../physics/units.ts';

export const VARIABLE_LIMITS = Object.freeze({ maxLines: 400, maxSymbols: 200, maxVersions: 16, maxExpressionChars: 300, maxDepth: 24, maxNodes: 400 });
const UNCERTAIN_BELOW = 0.6;

export interface VariableLine { readonly text: string; readonly lineId?: string; readonly page?: number; readonly confidence?: number }

export type IssueKind = 'conflict' | 'circular' | 'missing' | 'uncertain' | 'unit-mismatch' | 'ambiguous-unit' | 'implicit-product' | 'stated-result-mismatch' | 'unreadable' | 'too-many-versions';
export interface VariableIssue { readonly kind: IssueKind; readonly symbols: readonly string[]; readonly line: number; readonly message: string }

export interface Source { readonly index: number; readonly lineId?: string; readonly page?: number; readonly recognized: string; readonly confidence?: number }
export interface Version { readonly text: string; readonly source: Source; readonly correction: boolean }
export interface Binding {
  readonly symbol: string;
  readonly display: string;
  readonly kind: 'constant' | 'derived';
  /** The expression for a derived variable (as written, normalised). */
  readonly expression?: string;
  /** SI value; absent when it could not be determined (see status and issues). */
  readonly value?: number;
  readonly unit: string;
  readonly dim?: Dim;
  readonly dependsOn: readonly string[];
  readonly status: 'ok' | 'conflict' | 'circular' | 'missing' | 'uncertain' | 'unit-error' | 'ambiguous' | 'blocked' | 'unreadable';
  readonly source: Source;
  readonly history: readonly Version[];
  /** A value written after a formula ("F = 15 N" after "F = m*a"). */
  readonly stated?: { readonly text: string; readonly value: number; readonly agrees: boolean };
}
export interface Query { readonly text: string; readonly line: number; readonly symbols: readonly string[]; readonly delivered: false }
export interface VariableTable {
  readonly bindings: readonly Binding[];
  readonly issues: readonly VariableIssue[];
  /** Symbols in an order in which each comes after everything it depends on. */
  readonly order: readonly string[];
  readonly queries: readonly Query[];
  readonly activation: 'none';
  readonly notices: readonly string[];
}

// ---------- symbols ----------
const GREEK: Readonly<Record<string, string>> = Object.freeze({ α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'epsilon', η: 'eta', θ: 'theta', λ: 'lambda', μ: 'mu', ρ: 'rho', σ: 'sigma', τ: 'tau', φ: 'phi', ω: 'omega', Ω: 'Omega' });
const GREEK_NAMES = new Set(Object.values(GREEK));
const DISPLAY: Readonly<Record<string, string>> = Object.freeze(Object.fromEntries(Object.entries(GREEK).map(([k, v]) => [v, k])));
const SUB: Readonly<Record<string, string>> = Object.freeze({ '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' });
const FUNCS = new Set(['sqrt', 'abs']);

/** Normalise handwriting notation: Greek letters to names, subscripts to "_n", "·"/"×" to "*". */
function normalize(s: string): string {
  return s
    .replace(/[₀-₉]+/g, (m) => '_' + [...m].map((c) => SUB[c]).join(''))
    .replace(/_\{([A-Za-z0-9]+)\}/g, '_$1')
    .replace(/[αβγδεηθλμρστφωΩ]/g, (c) => GREEK[c]!)
    .replace(/[·×]/g, '*').replace(/−/g, '-').replace(/²/g, '^2').replace(/³/g, '^3')
    .trim();
}
function displayOf(sym: string): string {
  const m = /^(Δ)?([A-Za-z]+)(?:_([A-Za-z0-9]+))?$/.exec(sym);
  if (m === null) return sym;
  return `${m[1] ?? ''}${DISPLAY[m[2]!] ?? m[2]}${m[3] === undefined ? '' : `_${m[3]}`}`;
}
const IDENT = /^Δ?[A-Za-z]+(?:_[A-Za-z0-9]+)?$/;

// ---------- expressions ----------
type Expr =
  | { readonly k: 'num'; readonly v: number }
  | { readonly k: 'sym'; readonly name: string }
  | { readonly k: 'neg'; readonly a: Expr }
  | { readonly k: 'bin'; readonly op: '+' | '-' | '*' | '/' | '^'; readonly a: Expr; readonly b: Expr }
  | { readonly k: 'fn'; readonly f: string; readonly a: Expr };

class Unreadable extends Error {}

function tokenize(s: string): string[] {
  const out: string[] = [];
  const re = /\s*(\d+(?:\.\d+)?(?:[eE][-+]?\d+)?|\.\d+|Δ?[A-Za-z]+(?:_[A-Za-z0-9]+)?|[-+*/^()])/y;
  let i = 0;
  while (i < s.length) {
    if (/^\s*$/.test(s.slice(i))) break;
    re.lastIndex = i;
    const m = re.exec(s);
    if (m === null) throw new Unreadable(`Unexpected character "${s.slice(i).trim()[0]}".`);
    out.push(m[1]!); i = re.lastIndex;
  }
  return out;
}

function parseExpr(src: string): Expr {
  if (src.length > VARIABLE_LIMITS.maxExpressionChars) throw new Unreadable(`The expression is longer than ${VARIABLE_LIMITS.maxExpressionChars} characters.`);
  const t = tokenize(src); let p = 0; let nodes = 0;
  const node = <T extends Expr>(n: T): T => { if (++nodes > VARIABLE_LIMITS.maxNodes) throw new Unreadable('The expression is too large.'); return n; };
  const peek = () => t[p]; const eat = () => t[p++];
  const atomStart = (x: string | undefined) => x !== undefined && (x === '(' || /^[\d.]/.test(x) || /^Δ?[A-Za-z]/.test(x));
  function expr(d: number): Expr {
    if (d > VARIABLE_LIMITS.maxDepth) throw new Unreadable('The expression is nested too deeply.');
    let a = term(d);
    while (peek() === '+' || peek() === '-') { const op = eat() as '+' | '-'; a = node({ k: 'bin', op, a, b: term(d) }); }
    return a;
  }
  function term(d: number): Expr {
    let a = unary(d);
    for (;;) {
      if (peek() === '*' || peek() === '/') { const op = eat() as '*' | '/'; a = node({ k: 'bin', op, a, b: unary(d) }); }
      else if (atomStart(peek())) a = node({ k: 'bin', op: '*', a, b: unary(d) }); // juxtaposition: 0.5 m v^2
      else return a;
    }
  }
  function unary(d: number): Expr {
    if (peek() === '-') { eat(); return node({ k: 'neg', a: unary(d) }); }
    if (peek() === '+') { eat(); return unary(d); }
    return power(d);
  }
  function power(d: number): Expr {
    const a = atom(d);
    if (peek() === '^') { eat(); return node({ k: 'bin', op: '^', a, b: unary(d + 1) }); }
    return a;
  }
  function atom(d: number): Expr {
    const x = eat();
    if (x === undefined) throw new Unreadable('The expression ends too early.');
    if (x === '(') { const e = expr(d + 1); if (eat() !== ')') throw new Unreadable('A bracket is not closed.'); return e; }
    if (/^[\d.]/.test(x)) return node({ k: 'num', v: Number(x) });
    if (FUNCS.has(x) && peek() === '(') { eat(); const e = expr(d + 1); if (eat() !== ')') throw new Unreadable('A bracket is not closed.'); return node({ k: 'fn', f: x, a: e }); }
    if (/^Δ?[A-Za-z]/.test(x)) return node({ k: 'sym', name: x });
    throw new Unreadable(`Unexpected "${x}".`);
  }
  const e = expr(0);
  if (p !== t.length) throw new Unreadable(`Unexpected "${t[p]}".`);
  return e;
}

function printExpr(e: Expr): string {
  switch (e.k) {
    case 'num': return String(e.v);
    case 'sym': return displayOf(e.name);
    case 'neg': return `-${printExpr(e.a)}`;
    case 'fn': return `${e.f}(${printExpr(e.a)})`;
    case 'bin': return `${e.op === '+' || e.op === '-' ? '(' : ''}${printExpr(e.a)} ${e.op === '*' ? '·' : e.op} ${printExpr(e.b)}${e.op === '+' || e.op === '-' ? ')' : ''}`;
  }
}

/** Replace undefined multi-letter names such as "ma" by a product when every letter is defined. */
function resolveNames(e: Expr, defined: ReadonlySet<string>, notes: string[]): Expr {
  switch (e.k) {
    case 'num': return e;
    case 'sym': {
      if (defined.has(e.name) || GREEK_NAMES.has(e.name) || e.name === 'pi' || !/^[A-Za-z]{2,4}$/.test(e.name)) return e;
      const letters = [...e.name];
      if (!letters.every((c) => defined.has(c))) return e;
      notes.push(`"${e.name}" was read as ${letters.join('·')} because ${letters.join(', ')} are defined and "${e.name}" is not.`);
      return letters.slice(1).reduce<Expr>((acc, c) => ({ k: 'bin', op: '*', a: acc, b: { k: 'sym', name: c } }), { k: 'sym', name: letters[0]! });
    }
    case 'neg': return { k: 'neg', a: resolveNames(e.a, defined, notes) };
    case 'fn': return { k: 'fn', f: e.f, a: resolveNames(e.a, defined, notes) };
    case 'bin': return { k: 'bin', op: e.op, a: resolveNames(e.a, defined, notes), b: resolveNames(e.b, defined, notes) };
  }
}
function symbolsOf(e: Expr, out = new Set<string>()): Set<string> {
  if (e.k === 'sym' && e.name !== 'pi') out.add(e.name);
  else if (e.k === 'neg' || e.k === 'fn') symbolsOf(e.a, out);
  else if (e.k === 'bin') { symbolsOf(e.a, out); symbolsOf(e.b, out); }
  return out;
}

interface DV { readonly v: number; readonly d: Dim }
const NONE: Dim = [0, 0, 0, 0, 0];
class UnitClash extends Error {}
function evalExpr(e: Expr, env: ReadonlyMap<string, DV>, budget?: Budget): DV {
  budget?.spend(1);
  switch (e.k) {
    case 'num': return { v: e.v, d: NONE };
    case 'sym': return e.name === 'pi' ? { v: Math.PI, d: NONE } : env.get(e.name)!;
    case 'neg': { const a = evalExpr(e.a, env, budget); return { v: -a.v, d: a.d }; }
    case 'fn': {
      const a = evalExpr(e.a, env, budget);
      if (e.f === 'abs') return { v: Math.abs(a.v), d: a.d };
      if (a.v < 0) throw new UnitClash('The square root of a negative value is not real.');
      if (a.d.some((x) => x % 2 !== 0)) throw new UnitClash(`The square root of a quantity in ${siUnitFor(a.d) || formatDim(a.d)} has no whole-number unit.`);
      return { v: Math.sqrt(a.v), d: powDim(a.d, 0.5) };
    }
    case 'bin': {
      const a = evalExpr(e.a, env, budget); const b = evalExpr(e.b, env, budget);
      if (e.op === '+' || e.op === '-') {
        if (!sameDim(a.d, b.d)) throw new UnitClash(`Cannot ${e.op === '+' ? 'add' : 'subtract'} ${siUnitFor(a.d) || formatDim(a.d) || 'a pure number'} and ${siUnitFor(b.d) || formatDim(b.d) || 'a pure number'}.`);
        return { v: e.op === '+' ? a.v + b.v : a.v - b.v, d: a.d };
      }
      if (e.op === '*') return { v: a.v * b.v, d: mulDim(a.d, b.d) };
      if (e.op === '/') { if (b.v === 0) throw new UnitClash('Division by zero.'); return { v: a.v / b.v, d: divDim(a.d, b.d) }; }
      if (!sameDim(b.d, NONE)) throw new UnitClash('An exponent must be a pure number.');
      if (!sameDim(a.d, NONE) && !Number.isInteger(b.v)) throw new UnitClash('A quantity with a unit can only be raised to a whole-number power here.');
      const v = a.v ** b.v;
      if (!Number.isFinite(v)) throw new UnitClash('The result is out of range.');
      return { v, d: powDim(a.d, b.v) };
    }
  }
}

// ---------- lines ----------
const NUMBER = /^([-+]?(?:\d+(?:\.\d+)?|\.\d+))(?:\s*(?:\*|x)\s*10\s*\^\s*([-+]?\d+)|[eE]([-+]?\d+))?\s*(.*)$/;
const CORRECTION_PREFIX = /^(?:correction|corrected|i meant|should be|fix(?:ed)?)\s*[:\-]?\s*/i;
const CORRECTION_SUFFIX = /\s*\((?:corrected|correction)\)\s*$/i;

interface Def {
  readonly symbol: string;
  readonly line: number;
  readonly source: Source;
  readonly correction: boolean;
  readonly text: string;
  readonly uncertain: boolean;
  readonly constant?: { readonly v: number; readonly d: Dim; readonly unitText: string; readonly raw: string; readonly decimals: number; readonly factor: number; readonly maybeVariable?: string };
  readonly rhs?: string;
}

/** Interpret handwritten lines as variable definitions. Throws LimitError past the hard bounds. */
export function analyzeVariables(input: readonly (string | VariableLine)[], budget?: Budget): VariableTable {
  if (input.length > VARIABLE_LIMITS.maxLines) throw new LimitError('maxLines', `More than ${VARIABLE_LIMITS.maxLines} lines (variable limit).`);
  const lines: VariableLine[] = input.map((l) => (typeof l === 'string' ? { text: l } : l));
  const issues: VariableIssue[] = []; const queries: Query[] = []; const defs: Def[] = [];
  const notices = ['Interpretation only: recognition of the handwriting is done elsewhere and is not repeated here.', 'Nothing is activated: a trailing "=" is recorded as a question and is never answered automatically. Writing ANSWER remains the only way to ask for an answer.'];
  lines.forEach((l, i) => {
    budget?.spend(1);
    const source: Source = { index: i, ...(l.lineId === undefined ? {} : { lineId: l.lineId }), ...(l.page === undefined ? {} : { page: l.page }), recognized: l.text, ...(l.confidence === undefined ? {} : { confidence: l.confidence }) };
    let s = l.text.trim();
    if (s.length === 0 || /^answer\b/i.test(s)) return;
    let correction = false;
    if (CORRECTION_PREFIX.test(s)) { correction = true; s = s.replace(CORRECTION_PREFIX, ''); }
    if (CORRECTION_SUFFIX.test(s)) { correction = true; s = s.replace(CORRECTION_SUFFIX, ''); }
    s = normalize(s);
    if (/=\s*$/.test(s)) {
      const body = s.replace(/=\s*$/, '').trim();
      let syms: string[] = [];
      try { syms = [...symbolsOf(parseExpr(body.includes('=') ? body.slice(body.lastIndexOf('=') + 1) : body))]; } catch { syms = []; }
      queries.push({ text: l.text, line: i, symbols: syms, delivered: false });
      s = body;
      if (!s.includes('=')) return;
    }
    const parts = s.split('=');
    if (parts.length !== 2) return; // an equation or a chain: not a definition
    const lhs = parts[0]!.trim(); const rhs = parts[1]!.trim();
    if (!IDENT.test(lhs) || FUNCS.has(lhs) || rhs.length === 0) return; // "2x + 3 = 7" is an equation, not a definition
    const uncertain = l.confidence !== undefined && l.confidence < UNCERTAIN_BELOW;
    const m = NUMBER.exec(rhs);
    if (m !== null) {
      const unitText = m[4]!.trim();
      const mant = m[1]!;
      const v = Number(mant) * 10 ** Number(m[2] ?? m[3] ?? 0);
      const decimals = mant.includes('.') ? mant.split('.')[1]!.length - Number(m[2] ?? m[3] ?? 0) : -Number(m[2] ?? m[3] ?? 0);
      if (unitText === '') { defs.push({ symbol: lhs, line: i, source, correction, text: s, uncertain, constant: { v, d: NONE, unitText: '', raw: rhs, decimals, factor: 1 } }); return; }
      let unit: ReturnType<typeof parseUnit> | null = null;
      try { unit = parseUnit(unitText); } catch { unit = null; }
      if (unit !== null && Number.isFinite(v)) {
        defs.push({ symbol: lhs, line: i, source, correction, text: s, uncertain, constant: { v: v * unit.factor, d: unit.dim, unitText, raw: rhs, decimals, factor: unit.factor, ...(IDENT.test(unitText) ? { maybeVariable: unitText } : {}) } });
        return;
      }
    }
    defs.push({ symbol: lhs, line: i, source, correction, text: s, uncertain, rhs });
  });

  const definedNames = new Set(defs.map((d) => d.symbol));
  if (definedNames.size > VARIABLE_LIMITS.maxSymbols) throw new LimitError('maxSymbols', `More than ${VARIABLE_LIMITS.maxSymbols} variables (variable limit).`);
  const issue = (kind: IssueKind, symbols: string[], line: number, message: string) => { issues.push({ kind, symbols, line, message }); };

  // Resolve the versions of each symbol: correction supersedes; a different redefinition conflicts.
  interface Current { def: Def; history: Version[]; status: Binding['status']; stated?: Def; expr?: Expr; deps: string[] }
  const cur = new Map<string, Current>();
  for (const d of defs) {
    const ver: Version = { text: d.text, source: d.source, correction: d.correction };
    const c = cur.get(d.symbol);
    if (c === undefined) { cur.set(d.symbol, { def: d, history: [ver], status: 'ok', deps: [] }); continue; }
    c.history.push(ver);
    if (c.history.length > VARIABLE_LIMITS.maxVersions) { if (c.status !== 'conflict') issue('too-many-versions', [d.symbol], d.line, `${displayOf(d.symbol)} is written more than ${VARIABLE_LIMITS.maxVersions} times; later versions are ignored.`); continue; }
    if (d.correction) { c.def = d; if (c.status === 'conflict') c.status = 'ok'; delete c.stated; continue; }
    if (c.def.constant !== undefined && d.constant !== undefined) {
      const same = sameDim(c.def.constant.d, d.constant.d) && Math.abs(c.def.constant.v - d.constant.v) <= 1e-9 * Math.max(1, Math.abs(d.constant.v));
      if (!same) { c.status = 'conflict'; issue('conflict', [d.symbol], d.line, `${displayOf(d.symbol)} is given two different values (“${c.def.text}” and “${d.text}”). Which one is meant? Write “correction: …” to replace the earlier value; the later one is not assumed to win.`); }
      continue;
    }
    if (c.def.rhs !== undefined && d.constant !== undefined) { c.stated = d; continue; } // a written result of the formula
    if (c.def.rhs !== undefined && d.rhs !== undefined && c.def.rhs.replace(/\s+/g, '') === d.rhs.replace(/\s+/g, '')) continue;
    c.status = 'conflict';
    issue('conflict', [d.symbol], d.line, `${displayOf(d.symbol)} is defined twice in different ways (“${c.def.text}” and “${d.text}”). Which one is meant?`);
  }

  // Parse formulas and read units now that every defined name is known.
  for (const [sym, c] of cur) {
    budget?.spend(1);
    const d = c.def;
    if (d.uncertain && c.status === 'ok') { c.status = 'uncertain'; issue('uncertain', [sym], d.line, `The line “${d.source.recognized}” was recognised with low confidence, so ${displayOf(sym)} is not used for any value. Please confirm it.`); }
    if (d.constant?.maybeVariable !== undefined && definedNames.has(d.constant.maybeVariable) && c.status === 'ok') {
      c.status = 'ambiguous';
      issue('ambiguous-unit', [sym, d.constant.maybeVariable], d.line, `In “${d.text}”, “${d.constant.maybeVariable}” could be the unit or the variable ${d.constant.maybeVariable}. Write the unit in words or the product with a multiplication sign.`);
    }
    if (d.rhs !== undefined) {
      try {
        const notes: string[] = [];
        c.expr = resolveNames(parseExpr(d.rhs), definedNames, notes);
        for (const n of notes) issue('implicit-product', [sym], d.line, n);
        c.deps = [...symbolsOf(c.expr)];
      } catch (e) {
        if (!(e instanceof Unreadable)) throw e;
        c.status = 'unreadable';
        issue('unreadable', [sym], d.line, `The formula for ${displayOf(sym)} could not be read: ${e.message}`);
      }
    }
  }

  // Cycles (depth-first search over the formula dependencies).
  const state = new Map<string, 0 | 1 | 2>(); const stack: string[] = []; const inCycle = new Set<string>();
  const visit = (s: string) => {
    state.set(s, 1); stack.push(s);
    for (const dep of cur.get(s)?.deps ?? []) {
      if (!cur.has(dep)) continue;
      if (state.get(dep) === 1) {
        const cyc = stack.slice(stack.indexOf(dep));
        if (!cyc.some((x) => inCycle.has(x))) issue('circular', cyc, cur.get(dep)!.def.line, `${cyc.map(displayOf).join(' → ')} → ${displayOf(dep)} depend on each other in a circle, so none of them can be calculated.`);
        cyc.forEach((x) => inCycle.add(x));
      } else if (state.get(dep) !== 2) visit(dep);
    }
    stack.pop(); state.set(s, 2);
  };
  for (const s of cur.keys()) if (!state.has(s)) visit(s);
  for (const s of inCycle) cur.get(s)!.status = 'circular';

  // Evaluate in dependency order.
  const env = new Map<string, DV>(); const order: string[] = []; const done = new Set<string>();
  const evaluate = (s: string): void => {
    if (done.has(s)) return;
    done.add(s);
    const c = cur.get(s)!;
    for (const dep of c.deps) if (cur.has(dep) && !inCycle.has(dep)) evaluate(dep);
    order.push(s);
    if (c.status !== 'ok') return;
    if (c.def.constant !== undefined) { env.set(s, { v: c.def.constant.v, d: c.def.constant.d }); return; }
    if (c.expr === undefined) return;
    const missing = c.deps.filter((x) => !cur.has(x));
    if (missing.length > 0) { c.status = 'missing'; issue('missing', missing, c.def.line, `${displayOf(s)} = ${c.def.rhs} needs ${missing.map(displayOf).join(', ')}, which ${missing.length === 1 ? 'is' : 'are'} not defined. No value is assumed.`); return; }
    if (c.deps.some((x) => !env.has(x))) { c.status = 'blocked'; return; }
    try { env.set(s, evalExpr(c.expr, env, budget)); }
    catch (e) {
      if (!(e instanceof UnitClash)) throw e;
      c.status = 'unit-error';
      issue('unit-mismatch', [s], c.def.line, `${displayOf(s)} = ${c.def.rhs}: ${e.message}`);
    }
  };
  for (const s of cur.keys()) evaluate(s);

  const bindings: Binding[] = [];
  for (const s of order) {
    const c = cur.get(s)!; const val = env.get(s);
    let stated: Binding['stated'];
    if (c.stated?.constant !== undefined && val !== undefined) {
      const k = c.stated.constant;
      const tol = Math.max(5e-3 * Math.abs(val.v), 0.5 * 10 ** -k.decimals * k.factor);
      const agrees = sameDim(k.d, val.d) && Math.abs(k.v - val.v) <= tol;
      stated = { text: c.stated.text, value: k.v, agrees };
      if (!agrees) issue('stated-result-mismatch', [s], c.stated.line, `The written result “${c.stated.text}” does not match ${displayOf(s)} = ${c.def.rhs} = ${Number(val.v.toPrecision(6))} ${siUnitFor(val.d)} calculated from the definitions. One of them needs checking.`);
    }
    const dim = val?.d ?? c.def.constant?.d;
    bindings.push(Object.freeze({
      symbol: s, display: displayOf(s), kind: c.def.constant !== undefined ? 'constant' as const : 'derived' as const,
      ...(c.expr !== undefined ? { expression: printExpr(c.expr) } : {}),
      ...(val !== undefined ? { value: val.v } : {}),
      unit: dim === undefined ? '' : siUnitFor(dim) || formatDim(dim), ...(dim === undefined ? {} : { dim }),
      dependsOn: Object.freeze([...c.deps]), status: c.status, source: c.def.source, history: Object.freeze([...c.history]),
      ...(stated === undefined ? {} : { stated: Object.freeze(stated) }),
    }));
  }
  return Object.freeze({ bindings: Object.freeze(bindings), issues: Object.freeze(issues), order: Object.freeze(order), queries: Object.freeze(queries), activation: 'none' as const, notices: Object.freeze(notices) });
}
