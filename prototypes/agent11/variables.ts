// EXPERIMENTAL — Agent 11 isolated research prototype for F14 (handwritten variables).
// NOT production code. Synthetic lines only. Builds a scoped symbol table with provenance,
// versions, conflicts and uncertainty from recognized lines such as:
//     m = 5 kg      a = 3 m/s²      F = ma
// It does not solve anything: Agent 3 owns calculation. It records *what was written* and how
// statements relate, which is the input a dependency graph (dependencyGraph.ts) needs.

import { compareStrings, fail, isOpaqueId } from './common.ts';
import { type Dim, type Node, DIMENSIONLESS, freeVariables, normalize, parseExpression, parseUnit } from './expression.ts';

export const VARIABLE_LIMITS = Object.freeze({ maxLines: 400, maxSymbols: 200, maxVersionsPerSymbol: 16 });
export const VARIABLE_CONFIDENCE_THRESHOLD = 0.6; // aligned with Agent 2's material-uncertainty threshold

/** One recognized line (synthetic). Content is UNTRUSTED data. */
export interface SourceLine {
  readonly id: string;           // opaque, stable line identity (e.g. page key + region digest)
  readonly notebook: string;     // opaque notebook key
  readonly pageIndex: number;    // ordering only
  readonly line: number;         // ordering within the page
  readonly content: string;
  readonly confidence: number;
}

export type StatementKind = 'constant' | 'formula' | 'stated-result' | 'query' | 'equation' | 'expression' | 'unparsed';

export interface Statement {
  readonly line: SourceLine;
  readonly kind: StatementKind;
  readonly symbol: string | null;
  readonly expression: Node | null;
  readonly value: number | null;          // SI-scaled numeric literal for constants / stated results
  readonly unit: string | null;           // as written
  readonly dim: Dim | null;
  readonly dependsOn: readonly string[];
  readonly notes: readonly string[];
  readonly uncertain: boolean;
  readonly correction: boolean;           // written as an explicit correction ("correction: m = 8 kg")
}

export interface Binding {
  readonly symbol: string;
  readonly version: number;               // 1, 2, ... per symbol within its scope
  readonly statement: Statement;
  readonly scope: string;                 // `${notebook}#p${pageIndex}` or `${notebook}#nb`
}

export interface SymbolIssue {
  readonly symbol: string;
  readonly kind: 'conflict' | 'uncertain' | 'unit-unknown' | 'undefined-reference' | 'stale-stated-result';
  readonly lines: readonly string[];
  readonly detail: string;
}

export type ScopePolicy = 'page' | 'notebook';

const CORRECTION = /^\s*(correction\s*:|i meant\s+|should be\s+)/i;
const QUANTITY = /^\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s*([A-Za-z][A-Za-z0-9^\-*/²³ ]*)?\s*$/;

/** Classifies one line. Never throws on untrusted content: unparseable lines become 'unparsed'. */
export function readStatement(line: SourceLine, known: ReadonlySet<string> = new Set()): Statement {
  const base = { line, symbol: null, expression: null, value: null, unit: null, dim: null, dependsOn: [] as string[], notes: [] as string[] };
  const uncertain = !(line.confidence >= VARIABLE_CONFIDENCE_THRESHOLD);
  const correction = CORRECTION.test(line.content);
  const text = line.content.replace(CORRECTION, '').trim();
  const parts = text.split('=');
  try {
    if (parts.length === 1) {
      const { ast, notes } = parseExpression(text, { known });
      return { ...base, kind: 'expression', expression: ast, dependsOn: [...freeVariables(ast)].sort(compareStrings), notes, uncertain, correction };
    }
    if (parts.length !== 2) return { ...base, kind: 'unparsed', notes: ['more than one "=" on a line (chain): handled by the equals classifier'], uncertain, correction };
    // F11.2 fix: canonicalize the left side exactly as the parser normalizes the right side, so that
    // "θ = 0.5" binds `theta` (used by "sin(θ)") and "v_{0}" binds `v_0`.
    const lhs = normalize(parts[0]!).trim();
    const rhs = parts[1]!.trim();
    const lhsIsSymbol = /^([A-Za-z]+(?:_[A-Za-z0-9]+)?|[α-ωΑ-Ω])$/.test(lhs);
    if (rhs === '' || rhs === '?') {
      return { ...base, kind: 'query', symbol: lhsIsSymbol ? lhs : null, notes: ['value requested; never answered without explicit activation'], uncertain, correction };
    }
    const q = QUANTITY.exec(rhs);
    const unitCandidate = q?.[2]?.trim() ?? '';
    // "2 p" after p was defined, or "2 m" when m is a defined symbol: the letters could be a unit or a
    // symbol. Defined symbols win and the reading is reported (never silent); unknown letters that are
    // not units are read as symbols too.
    const readAsProduct = q !== null && unitCandidate !== '' && /^[A-Za-z_0-9 ]+$/.test(unitCandidate) &&
      ([...unitCandidate.replace(/\s+/g, '')].every((ch) => known.has(ch)) || known.has(unitCandidate) ||
        (parseUnit(unitCandidate) === null && /^[A-Za-z](?:_[A-Za-z0-9]+)?$/.test(unitCandidate)));
    if (lhsIsSymbol && q !== null && !readAsProduct) {
      const unitText = unitCandidate;
      const unit = unitText === '' ? { dim: DIMENSIONLESS, factor: 1 } : parseUnit(unitText);
      const notes: string[] = [];
      if (unit === null) notes.push(`unit "${unitText}" not recognized by the prototype table`);
      return {
        ...base, kind: known.has(`${lhs}:formula`) ? 'stated-result' : 'constant', symbol: lhs,
        value: unit === null ? null : Number(q[1]) * unit.factor, unit: unitText === '' ? null : unitText,
        dim: unit === null ? null : unit.dim, notes, uncertain, correction,
      };
    }
    if (lhsIsSymbol) {
      const { ast, notes } = parseExpression(rhs, { known });
      if (readAsProduct) notes.push(`read "${unitCandidate}" as a symbol, not a unit`);
      const deps = [...freeVariables(ast)].sort(compareStrings);
      if (deps.includes(lhs)) notes.push('symbol appears on both sides: treated as an equation, not a definition');
      return deps.includes(lhs)
        ? { ...base, kind: 'equation', expression: ast, dependsOn: deps, notes, uncertain, correction }
        : { ...base, kind: 'formula', symbol: lhs, expression: ast, dependsOn: deps, notes, uncertain, correction };
    }
    const l = parseExpression(lhs, { known });
    const r = parseExpression(rhs, { known });
    const deps = [...new Set([...freeVariables(l.ast), ...freeVariables(r.ast)])].sort(compareStrings);
    return { ...base, kind: 'equation', dependsOn: deps, notes: [...l.notes, ...r.notes], uncertain, correction };
  } catch (e) {
    return { ...base, kind: 'unparsed', notes: [e instanceof Error ? e.message : 'unparsed'], uncertain, correction };
  }
}

/**
 * Scoped symbol table. Lines are processed in (pageIndex, line) order. Lookups only see
 * definitions written *before* the use (no forward references), in the same page or, with
 * the 'notebook' policy, earlier pages of the same notebook. Never across notebooks.
 */
export class SymbolTable {
  private readonly bindings = new Map<string, Binding[]>();   // key: scope|symbol
  readonly statements: Statement[] = [];
  readonly issues: SymbolIssue[] = [];
  readonly policy: ScopePolicy;
  readonly notebook: string;

  constructor(notebook: string, policy: ScopePolicy = 'page') {
    if (!isOpaqueId(notebook)) fail('INVALID_INPUT', 'notebook must be an opaque identifier');
    this.notebook = notebook;
    this.policy = policy;
  }

  static build(notebook: string, lines: readonly SourceLine[], policy: ScopePolicy = 'page'): SymbolTable {
    if (lines.length > VARIABLE_LIMITS.maxLines) fail('LIMIT_EXCEEDED', 'too many lines');
    const t = new SymbolTable(notebook, policy);
    const ordered = [...lines].sort((a, b) => a.pageIndex - b.pageIndex || a.line - b.line || compareStrings(a.id, b.id));
    for (const l of ordered) {
      if (l.notebook !== notebook) fail('SCOPE_VIOLATION', 'a line from another notebook was supplied');
      t.add(l);
    }
    return t;
  }

  private scopeOf(pageIndex: number): string {
    return this.policy === 'notebook' ? `${this.notebook}#nb` : `${this.notebook}#p${pageIndex}`;
  }

  /** Symbols visible at a page, for the parser's implicit-product decision. */
  private knownAt(pageIndex: number): Set<string> {
    const out = new Set<string>();
    const scope = this.scopeOf(pageIndex);
    for (const [key, list] of this.bindings) {
      if (!key.startsWith(`${scope}|`)) continue;
      const last = list[list.length - 1]!;
      out.add(last.symbol);
      if (last.statement.kind === 'formula') out.add(`${last.symbol}:formula`);
    }
    return out;
  }

  add(line: SourceLine): Statement {
    const st = readStatement(line, this.knownAt(line.pageIndex));
    this.statements.push(st);
    if (st.symbol === null || (st.kind !== 'constant' && st.kind !== 'formula' && st.kind !== 'stated-result')) {
      if (st.kind === 'expression' || st.kind === 'equation') this.checkReferences(st);
      return st;
    }
    if (st.uncertain) this.issues.push({ symbol: st.symbol, kind: 'uncertain', lines: [line.id], detail: 'recognition confidence below threshold: binding cannot authorize any result' });
    if (st.unit !== null && st.dim === null) this.issues.push({ symbol: st.symbol, kind: 'unit-unknown', lines: [line.id], detail: `unit "${st.unit}" unknown` });
    if (st.kind === 'stated-result') {
      // "F = 15 N" after "F = ma": a written result of a formula, not a redefinition.
      const key = `${this.scopeOf(line.pageIndex)}|${st.symbol}`;
      const list = this.bindings.get(key) ?? [];
      list.push({ symbol: st.symbol, version: (list[list.length - 1]?.version ?? 0) + 1, statement: st, scope: this.scopeOf(line.pageIndex) });
      this.bindings.set(key, list);
      return st;
    }
    if (st.kind === 'formula') this.checkReferences(st);
    const key = `${this.scopeOf(line.pageIndex)}|${st.symbol}`;
    const list = this.bindings.get(key) ?? [];
    const prev = [...list].reverse().find((b) => b.statement.kind === st.kind || b.statement.kind === 'constant' || b.statement.kind === 'formula');
    if (prev !== undefined && !st.correction && !sameDefinition(prev.statement, st)) {
      this.issues.push({ symbol: st.symbol, kind: 'conflict', lines: [prev.statement.line.id, line.id], detail: 'redefined with a different value or formula; latest-wins is NOT assumed' });
    }
    if (list.length >= VARIABLE_LIMITS.maxVersionsPerSymbol) fail('LIMIT_EXCEEDED', 'too many versions of one symbol');
    if (this.bindings.size >= VARIABLE_LIMITS.maxSymbols && list.length === 0) fail('LIMIT_EXCEEDED', 'too many symbols');
    list.push({ symbol: st.symbol, version: (list[list.length - 1]?.version ?? 0) + 1, statement: st, scope: this.scopeOf(line.pageIndex) });
    this.bindings.set(key, list);
    return st;
  }

  private checkReferences(st: Statement): void {
    for (const dep of st.dependsOn) {
      if (this.lookup(dep, st.line.pageIndex) === null) {
        this.issues.push({ symbol: dep, kind: 'undefined-reference', lines: [st.line.id], detail: 'used before any visible definition in scope' });
      }
    }
  }

  /** Latest visible definition (constant or formula) of a symbol at a page. */
  lookup(symbol: string, pageIndex: number): Binding | null {
    const list = this.bindings.get(`${this.scopeOf(pageIndex)}|${symbol}`);
    if (list === undefined) return null;
    const defs = list.filter((b) => b.statement.kind !== 'stated-result' && b.statement.line.pageIndex <= pageIndex);
    return defs[defs.length - 1] ?? null;
  }

  /** All versions of a symbol in a scope, oldest first (provenance and history). */
  history(symbol: string, pageIndex: number): readonly Binding[] {
    return this.bindings.get(`${this.scopeOf(pageIndex)}|${symbol}`) ?? [];
  }

  /** Active (latest) definitions in one scope, for building a dependency graph. */
  activeDefinitions(pageIndex: number): Binding[] {
    const scope = this.scopeOf(pageIndex);
    const out: Binding[] = [];
    for (const [key, list] of this.bindings) {
      if (!key.startsWith(`${scope}|`)) continue;
      const defs = list.filter((b) => b.statement.kind !== 'stated-result');
      if (defs.length > 0) out.push(defs[defs.length - 1]!);
    }
    return out.sort((a, b) => compareStrings(a.symbol, b.symbol));
  }

  /** Written results ("F = 15 N") in a scope, latest per symbol. */
  statedResults(pageIndex: number): Binding[] {
    const scope = this.scopeOf(pageIndex);
    const out: Binding[] = [];
    for (const [key, list] of this.bindings) {
      if (!key.startsWith(`${scope}|`)) continue;
      const res = list.filter((b) => b.statement.kind === 'stated-result');
      if (res.length > 0) out.push(res[res.length - 1]!);
    }
    return out.sort((a, b) => compareStrings(a.symbol, b.symbol));
  }

  hasConflict(symbol: string): boolean {
    return this.issues.some((i) => i.symbol === symbol && i.kind === 'conflict');
  }
}

function sameDefinition(a: Statement, b: Statement): boolean {
  if (a.kind === 'constant' && b.kind === 'constant') return a.value === b.value && a.unit === b.unit;
  if (a.kind === 'formula' && b.kind === 'formula') return JSON.stringify(a.expression) === JSON.stringify(b.expression);
  return false;
}
