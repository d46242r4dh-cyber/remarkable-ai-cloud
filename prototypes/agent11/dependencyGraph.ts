// EXPERIMENTAL — Agent 11 isolated research prototype for F14 / F16 (dependency graphs and
// bounded incremental recalculation). NOT production code; NOT a solver; NEVER delivers answers.
//
// Demonstrates (PART P items 8-10):
//   * expression dependency graphs built from a SymbolTable's active definitions;
//   * circular-dependency detection (Tarjan SCC, deterministic);
//   * topological recalculation order (Kahn, ties broken by name);
//   * change detection between two snapshots of the same page (line identity, not position);
//   * bounded incremental recalculation of only the affected descendants;
//   * unit-consistency checks and stale-result marking;
//   * a versioned RecalculationProposal that is *only a proposal*: `decideRecalculation`
//     refuses delivery unless every policy condition holds, and under the current project
//     policy (autoRecalculate=false, ANSWER authoritative) it is always refused.

import { compareStrings, fail } from './common.ts';
import { type Dim, type Node, DIMENSIONLESS, addDim, formatDim, sameDim, scaleDim } from './expression.ts';
import type { Binding, SymbolTable } from './variables.ts';

export const GRAPH_LIMITS = Object.freeze({ maxNodes: 200, maxEdges: 1_000, maxRecalcNodes: 64, maxOperations: 20_000 });

export interface Quantity { readonly value: number; readonly dim: Dim }

/** Pluggable numeric evaluation. Production would delegate to Agent 3's engine via SubjectSolver. */
export interface Evaluator {
  evaluate(expr: Node, env: ReadonlyMap<string, Quantity>, budget: { ops: number }): Quantity;
}

export class EvaluationError extends Error {
  readonly code: 'UNDEFINED' | 'UNIT_MISMATCH' | 'DOMAIN' | 'BUDGET';
  constructor(code: EvaluationError['code'], message: string) { super(message); this.code = code; }
}

/**
 * Tiny bounded demonstration evaluator (floating point, SI units). It exists only so the graph
 * mechanics can be tested; it is intentionally limited (no symbolic algebra, no solving).
 */
export const demoEvaluator: Evaluator = {
  evaluate(expr, env, budget) {
    const go = (n: Node): Quantity => {
      if (--budget.ops < 0) throw new EvaluationError('BUDGET', 'operation budget exhausted');
      switch (n.t) {
        case 'num': return { value: n.value, dim: DIMENSIONLESS };
        case 'var': {
          const q = env.get(n.name);
          if (q === undefined) {
            if (n.name === 'pi') return { value: Math.PI, dim: DIMENSIONLESS };
            throw new EvaluationError('UNDEFINED', `${n.name} has no value`);
          }
          return q;
        }
        case 'neg': { const a = go(n.arg); return { value: -a.value, dim: a.dim }; }
        case 'call': {
          const a = go(n.arg);
          if (n.fn === 'sqrt') { if (a.value < 0) throw new EvaluationError('DOMAIN', 'sqrt of a negative'); return { value: Math.sqrt(a.value), dim: scaleDim(a.dim, 0.5) }; }
          if (n.fn === 'abs') return { value: Math.abs(a.value), dim: a.dim };
          if (!sameDim(a.dim, DIMENSIONLESS)) throw new EvaluationError('UNIT_MISMATCH', `${n.fn} needs a dimensionless argument`);
          const f = ({ sin: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, log: Math.log10, exp: Math.exp } as Record<string, (x: number) => number>)[n.fn];
          if (f === undefined) throw new EvaluationError('DOMAIN', `unsupported function ${n.fn}`);
          return { value: f(a.value), dim: DIMENSIONLESS };
        }
        case 'bin': {
          const a = go(n.left), b = go(n.right);
          switch (n.op) {
            case '+': case '-':
              if (!sameDim(a.dim, b.dim)) throw new EvaluationError('UNIT_MISMATCH', `cannot ${n.op === '+' ? 'add' : 'subtract'} ${formatDim(a.dim)} and ${formatDim(b.dim)}`);
              return { value: n.op === '+' ? a.value + b.value : a.value - b.value, dim: a.dim };
            case '*': return { value: a.value * b.value, dim: addDim(a.dim, b.dim) };
            case '/': if (b.value === 0) throw new EvaluationError('DOMAIN', 'division by zero'); return { value: a.value / b.value, dim: addDim(a.dim, b.dim, -1) };
            case '^':
              if (!sameDim(b.dim, DIMENSIONLESS)) throw new EvaluationError('UNIT_MISMATCH', 'exponent must be dimensionless');
              return { value: a.value ** b.value, dim: scaleDim(a.dim, b.value) };
          }
        }
      }
    };
    const out = go(expr);
    if (!Number.isFinite(out.value)) throw new EvaluationError('DOMAIN', 'non-finite result');
    return out;
  },
};

export interface GraphNode {
  readonly symbol: string;
  readonly binding: Binding;
  readonly inputs: readonly string[];   // symbols this node depends on
}

export interface DependencyGraph {
  readonly version: number;
  readonly nodes: ReadonlyMap<string, GraphNode>;
  readonly dependents: ReadonlyMap<string, readonly string[]>;
  readonly cycles: readonly (readonly string[])[];
  /** Topological order of acyclic nodes; nodes in or downstream of cycles are excluded. */
  readonly order: readonly string[];
  readonly blocked: readonly string[];
}

export function buildGraph(table: SymbolTable, pageIndex: number, version = 1): DependencyGraph {
  const defs = table.activeDefinitions(pageIndex);
  if (defs.length > GRAPH_LIMITS.maxNodes) fail('LIMIT_EXCEEDED', 'too many nodes');
  const nodes = new Map<string, GraphNode>();
  let edges = 0;
  for (const b of defs) {
    const inputs = b.statement.kind === 'formula' ? [...b.statement.dependsOn] : [];
    edges += inputs.length;
    nodes.set(b.symbol, { symbol: b.symbol, binding: b, inputs });
  }
  if (edges > GRAPH_LIMITS.maxEdges) fail('LIMIT_EXCEEDED', 'too many edges');
  const dependents = new Map<string, string[]>();
  for (const n of nodes.values()) for (const i of n.inputs) {
    const list = dependents.get(i) ?? [];
    list.push(n.symbol);
    dependents.set(i, list.sort(compareStrings));
  }
  const cycles = findCycles(nodes);
  const inCycle = new Set(cycles.flat());
  // Everything downstream of a cycle is blocked too.
  const blocked = new Set<string>(inCycle);
  const stack = [...inCycle];
  while (stack.length > 0) {
    const s = stack.pop()!;
    for (const d of dependents.get(s) ?? []) if (!blocked.has(d)) { blocked.add(d); stack.push(d); }
  }
  const order = topoOrder(nodes, blocked);
  return { version, nodes, dependents, cycles, order, blocked: [...blocked].sort(compareStrings) };
}

/** Tarjan's strongly connected components; returns components of size > 1 and self-loops. */
export function findCycles(nodes: ReadonlyMap<string, GraphNode>): string[][] {
  let index = 0;
  const idx = new Map<string, number>(), low = new Map<string, number>(), onStack = new Set<string>();
  const stack: string[] = [];
  const out: string[][] = [];
  const names = [...nodes.keys()].sort(compareStrings);
  const visit = (v: string): void => {
    idx.set(v, index); low.set(v, index); index++;
    stack.push(v); onStack.add(v);
    for (const w of [...(nodes.get(v)?.inputs ?? [])].sort(compareStrings)) {
      if (!nodes.has(w)) continue;
      if (!idx.has(w)) { visit(w); low.set(v, Math.min(low.get(v)!, low.get(w)!)); }
      else if (onStack.has(w)) low.set(v, Math.min(low.get(v)!, idx.get(w)!));
    }
    if (low.get(v) === idx.get(v)) {
      const comp: string[] = [];
      let w: string;
      do { w = stack.pop()!; onStack.delete(w); comp.push(w); } while (w !== v);
      const selfLoop = comp.length === 1 && (nodes.get(v)?.inputs ?? []).includes(v);
      if (comp.length > 1 || selfLoop) out.push(comp.sort(compareStrings));
    }
  };
  for (const n of names) if (!idx.has(n)) visit(n);  // recursion depth ≤ maxNodes (200)
  return out.sort((a, b) => compareStrings(a[0]!, b[0]!));
}

function topoOrder(nodes: ReadonlyMap<string, GraphNode>, blocked: ReadonlySet<string>): string[] {
  const indeg = new Map<string, number>();
  for (const n of nodes.values()) if (!blocked.has(n.symbol)) indeg.set(n.symbol, n.inputs.filter((i) => nodes.has(i) && !blocked.has(i)).length);
  const ready = [...indeg].filter(([, d]) => d === 0).map(([s]) => s).sort(compareStrings);
  const out: string[] = [];
  while (ready.length > 0) {
    const s = ready.shift()!;
    out.push(s);
    for (const n of nodes.values()) {
      if (blocked.has(n.symbol) || !n.inputs.includes(s)) continue;
      const d = indeg.get(n.symbol)! - 1;
      indeg.set(n.symbol, d);
      if (d === 0) { ready.push(n.symbol); ready.sort(compareStrings); }
    }
  }
  return out;
}

export interface NodeResult {
  readonly symbol: string;
  readonly status: 'ok' | 'error' | 'blocked-cycle' | 'blocked-uncertain' | 'blocked-conflict' | 'not-recomputed-budget';
  readonly value: Quantity | null;
  readonly detail: string | null;
}

/** Evaluate every acyclic node in order (full calculation; used for the baseline). */
export function evaluateAll(graph: DependencyGraph, table: SymbolTable, evaluator: Evaluator = demoEvaluator): Map<string, NodeResult> {
  return evaluateNodes(graph, table, graph.order, new Map(), evaluator, { ops: GRAPH_LIMITS.maxOperations });
}

function evaluateNodes(graph: DependencyGraph, table: SymbolTable, symbols: readonly string[], prior: ReadonlyMap<string, NodeResult>,
  evaluator: Evaluator, budget: { ops: number }): Map<string, NodeResult> {
  const results = new Map<string, NodeResult>(prior);
  for (const s of graph.blocked) results.set(s, { symbol: s, status: 'blocked-cycle', value: null, detail: 'part of or downstream of a circular dependency' });
  for (const s of symbols) {
    const node = graph.nodes.get(s)!;
    const st = node.binding.statement;
    if (st.uncertain) { results.set(s, { symbol: s, status: 'blocked-uncertain', value: null, detail: 'uncertain recognition' }); continue; }
    if (table.hasConflict(s)) { results.set(s, { symbol: s, status: 'blocked-conflict', value: null, detail: 'conflicting definitions need clarification' }); continue; }
    const badInput = node.inputs.find((i) => results.has(i) && results.get(i)!.status !== 'ok');
    if (badInput !== undefined) { results.set(s, { symbol: s, status: 'error', value: null, detail: `input ${badInput} unavailable` }); continue; }
    try {
      if (st.kind === 'constant') {
        if (st.value === null || st.dim === null) throw new EvaluationError('UNDEFINED', 'constant without a usable unit');
        results.set(s, { symbol: s, status: 'ok', value: { value: st.value, dim: st.dim }, detail: null });
      } else {
        const env = new Map<string, Quantity>();
        for (const i of node.inputs) { const r = results.get(i); if (r?.value != null) env.set(i, r.value); }
        results.set(s, { symbol: s, status: 'ok', value: evaluator.evaluate(st.expression!, env, budget), detail: null });
      }
    } catch (e) {
      if (e instanceof EvaluationError && e.code === 'BUDGET') { results.set(s, { symbol: s, status: 'not-recomputed-budget', value: null, detail: e.message }); break; }
      results.set(s, { symbol: s, status: 'error', value: null, detail: e instanceof Error ? e.message : 'error' });
    }
  }
  return results;
}

/** Symbols whose definition changed between two snapshots (matched by symbol, compared by content). */
export function changedSymbols(before: DependencyGraph, after: DependencyGraph): string[] {
  const out = new Set<string>();
  for (const [s, n] of after.nodes) {
    const old = before.nodes.get(s);
    if (old === undefined) { out.add(s); continue; }
    const a = old.binding.statement, b = n.binding.statement;
    if (a.kind !== b.kind || a.value !== b.value || a.unit !== b.unit || JSON.stringify(a.expression) !== JSON.stringify(b.expression)) out.add(s);
  }
  for (const s of before.nodes.keys()) if (!after.nodes.has(s)) out.add(s);
  return [...out].sort(compareStrings);
}

/** All transitive dependents of the changed symbols, in topological order. */
export function affectedSymbols(graph: DependencyGraph, changed: readonly string[]): string[] {
  const seen = new Set<string>();
  const stack = [...changed];
  while (stack.length > 0) {
    const s = stack.pop()!;
    for (const d of graph.dependents.get(s) ?? []) if (!seen.has(d)) { seen.add(d); stack.push(d); }
  }
  for (const c of changed) if (graph.nodes.has(c)) seen.add(c);
  return graph.order.filter((s) => seen.has(s));
}

export interface StaleResult {
  readonly symbol: string;
  readonly writtenLine: string;           // line id of the stated result, e.g. "F = 15 N"
  readonly written: Quantity | null;
  readonly computed: Quantity | null;
  readonly status: 'stale' | 'consistent' | 'unit-mismatch' | 'unknown';
}

export interface RecalculationProposal {
  readonly graphVersion: number;
  readonly basedOnVersion: number;
  readonly changed: readonly string[];
  readonly recomputed: readonly string[];
  readonly results: readonly NodeResult[];
  readonly staleResults: readonly StaleResult[];
  readonly budgetExhausted: boolean;
  /** A proposal is never an answer. Delivery is decided separately and refused by default. */
  readonly delivered: false;
}

/**
 * Bounded incremental recalculation: re-evaluates only the changed symbols and their dependents,
 * reusing baseline results for everything else, and compares written results with the new values.
 */
export function proposeRecalculation(
  beforeTable: SymbolTable, afterTable: SymbolTable, pageIndex: number, evaluator: Evaluator = demoEvaluator,
): RecalculationProposal {
  const before = buildGraph(beforeTable, pageIndex, 1);
  const after = buildGraph(afterTable, pageIndex, 2);
  const baseline = evaluateAll(before, beforeTable, evaluator);
  const changed = changedSymbols(before, after);
  const affected = affectedSymbols(after, changed);
  const budgetExhausted = affected.length > GRAPH_LIMITS.maxRecalcNodes;
  const toRun = affected.slice(0, GRAPH_LIMITS.maxRecalcNodes);
  const prior = new Map<string, NodeResult>();
  for (const [s, r] of baseline) if (!affected.includes(s) && after.nodes.has(s)) prior.set(s, r);
  const results = evaluateNodes(after, afterTable, toRun, prior, evaluator, { ops: GRAPH_LIMITS.maxOperations });
  for (const s of affected.slice(GRAPH_LIMITS.maxRecalcNodes)) results.set(s, { symbol: s, status: 'not-recomputed-budget', value: null, detail: 'recalculation node budget exceeded' });
  const stale: StaleResult[] = [];
  for (const b of afterTable.statedResults(pageIndex)) {
    const computed = results.get(b.symbol);
    const st = b.statement;
    const written = st.value !== null && st.dim !== null ? { value: st.value, dim: st.dim } : null;
    let status: StaleResult['status'] = 'unknown';
    if (written !== null && computed?.status === 'ok' && computed.value !== null) {
      if (!sameDim(written.dim, computed.value.dim)) status = 'unit-mismatch';
      else status = Math.abs(written.value - computed.value.value) <= 1e-9 * Math.max(1, Math.abs(computed.value.value)) ? 'consistent' : 'stale';
    }
    stale.push({ symbol: b.symbol, writtenLine: st.line.id, written, computed: computed?.value ?? null, status });
  }
  return {
    graphVersion: after.version, basedOnVersion: before.version, changed, recomputed: toRun,
    results: [...results.values()].filter((r) => affected.includes(r.symbol) || r.status !== 'ok').sort((a, b) => compareStrings(a.symbol, b.symbol)),
    staleResults: stale, budgetExhausted, delivered: false,
  };
}

/** Everything that must hold before a recalculation could ever be *shown* to the user. */
export interface RecalculationPolicyContext {
  readonly autoRecalculateEnabled: boolean;      // PREFERENCES smartMath.autoRecalculate (default false)
  readonly ownerApprovedFeature: boolean;        // separate owner approval of F16 automatic mode
  readonly explicitActivation: boolean;          // an ANSWER (or future approved command) covers this page
  readonly locked: boolean;
  readonly examMode: boolean;
  readonly lockEpochAtDetection: number;
  readonly lockEpochNow: number;
  readonly recognitionComplete: boolean;         // every page of the batch recognized (S6-D01)
  readonly uncertainInputs: boolean;
  readonly ledgerKeyReserved: boolean;           // duplicate prevention for this recalculation identity
  readonly withinResourceBudget: boolean;
}

export type RecalculationDecision =
  | { readonly allowed: true; readonly via: 'explicit-activation' | 'opt-in-automatic' }
  | { readonly allowed: false; readonly reasons: readonly string[] };

export function decideRecalculation(p: RecalculationProposal, c: RecalculationPolicyContext): RecalculationDecision {
  const reasons: string[] = [];
  if (c.locked) reasons.push('AI is locked');
  if (c.examMode) reasons.push('exam restrictions active');
  if (c.lockEpochAtDetection !== c.lockEpochNow) reasons.push('lock epoch changed since detection');
  if (!c.recognitionComplete) reasons.push('recognition coverage incomplete');
  if (c.uncertainInputs || p.results.some((r) => r.status === 'blocked-uncertain')) reasons.push('uncertain recognition in inputs');
  if (p.results.some((r) => r.status === 'blocked-conflict' || r.status === 'blocked-cycle')) reasons.push('conflicting or circular definitions');
  if (p.budgetExhausted || !c.withinResourceBudget) reasons.push('resource budget exceeded');
  if (!c.ledgerKeyReserved) reasons.push('no ledger reservation (duplicate prevention)');
  const automatic = c.autoRecalculateEnabled && c.ownerApprovedFeature;
  if (!c.explicitActivation && !automatic) reasons.push('no explicit activation and automatic recalculation is disabled');
  if (reasons.length > 0) return { allowed: false, reasons };
  return { allowed: true, via: c.explicitActivation ? 'explicit-activation' : 'opt-in-automatic' };
}

/** The current project policy (PREFERENCES.md): automatic recalculation off, nothing approved. */
export const CURRENT_POLICY_DEFAULTS = Object.freeze({ autoRecalculateEnabled: false, ownerApprovedFeature: false });
