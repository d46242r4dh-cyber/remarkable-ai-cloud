// Agent 3 (Batch 4, I): recalculation PROPOSALS for Agent 11's live-recalculation workflow.
//
// Given the handwritten lines and one changed definition, this lists which derived variables
// would change, from what to what, and through which dependencies. It is a pure function of its
// inputs: it never modifies a notebook, never stores anything, never activates the AI and never
// delivers an update. Whether and how a proposal is shown or applied is decided elsewhere
// (Agents 11, 10 and the project owner).
//
// A proposal is blocked (no values proposed) when the changed lines would contain a conflict,
// a circular dependency, a unit error, a missing or uncertain value, or when the change alters
// the unit of the changed variable (every formula using it would change meaning).
import type { Budget } from './shared/limits.ts';
import { analyzeVariables } from './variables.ts';
import type { VariableLine, VariableIssue, Binding } from './variables.ts';
import { sameDim } from '../physics/units.ts';

export interface Change { readonly symbol: string; readonly text: string }
export interface ProposedChange { readonly symbol: string; readonly display: string; readonly from: number; readonly to: number; readonly unit: string; readonly because: readonly string[] }
export interface RecalculationProposal {
  readonly kind: 'proposal';
  readonly status: 'proposed' | 'no-change' | 'blocked';
  readonly changes: readonly ProposedChange[];
  readonly reasons: readonly string[];
  readonly issues: readonly VariableIssue[];
  readonly modifiesNotebook: false;
  readonly delivers: false;
  readonly activates: false;
}

const BLOCKING = new Set(['conflict', 'circular', 'missing', 'uncertain', 'unit-mismatch', 'ambiguous-unit', 'unreadable', 'stated-result-mismatch']);

function result(status: RecalculationProposal['status'], changes: ProposedChange[], reasons: string[], issues: readonly VariableIssue[]): RecalculationProposal {
  return Object.freeze({ kind: 'proposal' as const, status, changes: Object.freeze(changes), reasons: Object.freeze(reasons), issues: Object.freeze([...issues]), modifiesNotebook: false as const, delivers: false as const, activates: false as const });
}

/** Path of dependencies from `from` to `to` (excluding `to`), or null. */
function pathTo(bindings: ReadonlyMap<string, Binding>, from: string, to: string): string[] | null {
  const prev = new Map<string, string>(); const queue = [from]; const seen = new Set([from]);
  const users = (s: string) => [...bindings.values()].filter((b) => b.dependsOn.includes(s)).map((b) => b.symbol);
  while (queue.length > 0) {
    const s = queue.shift()!;
    if (s === to) { const path: string[] = []; let x = prev.get(to); while (x !== undefined) { path.unshift(x); x = prev.get(x); } return path; }
    for (const u of users(s)) if (!seen.has(u)) { seen.add(u); prev.set(u, s); queue.push(u); }
  }
  return null;
}

export function proposeRecalculation(input: readonly (string | VariableLine)[], change: Change, budget?: Budget): RecalculationProposal {
  const lines: VariableLine[] = input.map((l) => (typeof l === 'string' ? { text: l } : { ...l }));
  const before = analyzeVariables(lines, budget);
  const b0 = new Map(before.bindings.map((b) => [b.symbol, b]));
  const target = before.bindings.find((b) => b.symbol === change.symbol || b.display === change.symbol);
  if (target === undefined) return result('blocked', [], [`${change.symbol} is not defined in these lines, so there is nothing to recalculate.`], []);
  const probe = analyzeVariables([change.text], budget);
  if (probe.bindings.length !== 1 || probe.bindings[0]!.symbol !== target.symbol) return result('blocked', [], [`The new text must define ${target.display} (for example “${target.display} = …”).`], probe.issues);
  const after = analyzeVariables(lines.map((l, i) => (i === target.source.index ? { ...l, text: change.text } : l)), budget);
  const blocking = after.issues.filter((i) => BLOCKING.has(i.kind));
  if (blocking.length > 0) return result('blocked', [], ['The change would leave the definitions inconsistent, so no new values are proposed.', ...blocking.map((i) => i.message)], blocking);
  const b1 = new Map(after.bindings.map((b) => [b.symbol, b]));
  const t1 = b1.get(target.symbol)!;
  if (target.dim !== undefined && t1.dim !== undefined && !sameDim(target.dim, t1.dim)) return result('blocked', [], [`The change alters the unit of ${target.display} from ${target.unit || 'none'} to ${t1.unit || 'none'}; every formula that uses it would change meaning. No values are proposed.`], []);
  const changes: ProposedChange[] = [];
  for (const s of after.order) {
    if (s === target.symbol) continue;
    const old = b0.get(s); const now = b1.get(s);
    if (old?.value === undefined || now?.value === undefined) continue;
    if (Math.abs(old.value - now.value) <= 1e-12 * Math.max(1, Math.abs(old.value))) continue;
    const because = pathTo(b1, target.symbol, s) ?? [target.symbol];
    changes.push(Object.freeze({ symbol: s, display: now.display, from: old.value, to: now.value, unit: now.unit, because: Object.freeze(because) }));
  }
  return result(changes.length === 0 ? 'no-change' : 'proposed', changes, ['Proposal only: nothing in the notebook is changed and nothing is delivered.'], []);
}
