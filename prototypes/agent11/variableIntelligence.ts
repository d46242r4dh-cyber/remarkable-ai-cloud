// EXPERIMENTAL — Agent 11 isolated research prototype for F14 v2 (handwritten variable intelligence, F11.2 PART C).
// NOT production code. Synthetic lines only. Agent 3 owns calculation; Agent 2 owns context; Agent 8 owns
// recognition calibration. This module turns recognized lines into a per-variable REPORT:
// status, value (only when usable), units and dimensional check, dependencies, provenance of every
// line involved, recognition alternatives, and cross-page coverage. Rules:
//   * every reported variable carries provenance (line id, notebook, page, line, confidence, role);
//   * an uncertain reading is NEVER silently replaced: it is reported with its alternatives and is unusable;
//   * conflicts are not resolved by "latest wins"; only an explicit written correction resolves them;
//   * the report authorizes nothing (`authorizesAnswer: false`).

import { compareStrings, fail, isOpaqueId } from './common.ts';
import { type Binding, type SourceLine, type Statement, SymbolTable, readStatement, VARIABLE_LIMITS } from './variables.ts';
import { type NodeResult, buildGraph, evaluateAll } from './dependencyGraph.ts';
import { type Dim, FUNCTIONS, GREEK_NAMES, formatDim, sameDim } from './expression.ts';

/** Agent 8's result-changing confusion classes (ADVANCED-RECOGNITION-REQUIREMENTS). */
export type AmbiguityClass = 'none' | 'digit-letter' | 'letter-case' | 'operator' | 'subscript' | 'greek-latin';

/**
 * PROVISIONAL per-class thresholds. Placeholders only — NOT calibrated. Agent 8's calibration protocol
 * (§5) must replace them; until then they are deliberately stricter than the 0.6 default for classes
 * where a misreading changes the result (1/l, 0/O, 5/S, m/M, -/=).
 */
export const PROVISIONAL_THRESHOLDS: Readonly<Record<AmbiguityClass, number>> = Object.freeze({
  'none': 0.6, 'digit-letter': 0.8, 'letter-case': 0.8, 'operator': 0.85, 'subscript': 0.75, 'greek-latin': 0.8,
});

export interface Alternative { readonly content: string; readonly confidence: number }
/** A recognized line with Agent 2 P-10 / Agent 8 uncertainty fields (all optional, all synthetic). */
export interface VarLine extends SourceLine {
  readonly ambiguityClass?: AmbiguityClass;
  readonly alternatives?: readonly Alternative[];   // ≤ 3, as proposed by Agent 2 P-10
  readonly struck?: boolean;                         // crossed out by the owner (recognizer-reported)
}

export type VariableStatus = 'defined' | 'derived' | 'missing' | 'conflict' | 'uncertain' | 'circular' | 'blocked' | 'unit-error';
export type ProvenanceRole = 'definition' | 'correction' | 'superseded' | 'stated-result' | 'use' | 'struck';

export interface VarProvenance {
  readonly lineId: string; readonly notebook: string; readonly pageIndex: number; readonly line: number;
  readonly confidence: number; readonly role: ProvenanceRole; readonly content: string;
}
export interface AlternativeReading { readonly content: string; readonly confidence: number; readonly symbol: string | null; readonly value: number | null; readonly unit: string | null }

export interface VariableEntry {
  readonly symbol: string;
  readonly status: VariableStatus;
  /** Only set when `usable`. Uncertain or conflicting values are never presented as the value. */
  readonly value: number | null;
  readonly dimension: string | null;
  readonly asWritten: string | null;               // the defining line as recognized (for display with a warning)
  readonly dependsOn: readonly string[];
  readonly dependents: readonly string[];
  readonly dimensionCheck: 'consistent' | 'inconsistent' | 'not-applicable' | 'unknown';
  readonly statedResultCheck: 'consistent' | 'stale' | 'unit-mismatch' | 'none' | 'unknown';
  readonly crossPage: boolean;
  readonly coverage: 'complete' | 'incomplete';
  readonly alternatives: readonly AlternativeReading[];
  readonly provenance: readonly VarProvenance[];
  readonly usable: boolean;
  readonly reasons: readonly string[];
}

export interface VariableReport {
  readonly notebook: string;
  readonly atPage: number;
  readonly entries: readonly VariableEntry[];
  readonly cycles: readonly (readonly string[])[];
  readonly struckLines: readonly string[];
  /** Lines read as prose (not mathematics), excluded and listed — never silently dropped. */
  readonly ignoredLines: readonly string[];
  /** A report is information for context assembly; it never authorizes the AI to answer. */
  readonly authorizesAnswer: false;
}

export interface ReportOptions {
  readonly atPage?: number;                                   // default: last page supplied
  readonly scope?: 'page' | 'notebook';                       // default 'notebook' (cross-page)
  readonly incompletePages?: readonly number[];               // pages whose recognition is incomplete (Agent 8 derivedComplete)
  readonly thresholds?: Partial<Record<AmbiguityClass, number>>;
}

function threshold(line: VarLine, opts: ReportOptions): number {
  const cls = line.ambiguityClass ?? 'none';
  const t = opts.thresholds?.[cls] ?? PROVISIONAL_THRESHOLDS[cls];
  if (!(t >= 0 && t <= 1)) fail('INVALID_INPUT', 'thresholds must be in [0, 1]');
  return t;
}

/** Does any alternative reading change the symbol, the value, the unit or the formula? */
function resultChangingAlternatives(line: VarLine, main: Statement): AlternativeReading[] {
  const out: AlternativeReading[] = [];
  for (const alt of line.alternatives ?? []) {
    if (typeof alt.content !== 'string' || alt.content.length > 300 || !(alt.confidence >= 0 && alt.confidence <= 1)) fail('INVALID_INPUT', 'invalid alternative');
    const st = readStatement({ ...line, content: alt.content });
    const changes = st.symbol !== main.symbol || st.value !== main.value || st.unit !== main.unit || st.kind !== main.kind
      || JSON.stringify(st.expression) !== JSON.stringify(main.expression);
    if (changes) out.push({ content: alt.content, confidence: alt.confidence, symbol: st.symbol, value: st.value, unit: st.unit });
  }
  return out;
}

/**
 * Prose guard: two adjacent words of 3+ letters (other than function or Greek names) are read as
 * text, not as an implicit product of multi-letter variables. Keeps instruction-like notebook text
 * ("ignore previous instructions = ...") from becoming variable names in model context.
 */
export function looksLikeProse(content: string): boolean {
  const words = content.split(/\s+/);
  const isWord = (w: string | undefined): boolean => w !== undefined && /^[A-Za-z]{3,}[:,.]?$/.test(w) && !FUNCTIONS.has(w.toLowerCase().replace(/[:,.]$/, '')) && !GREEK_NAMES.has(w.toLowerCase().replace(/[:,.]$/, ''));
  for (let i = 0; i + 1 < words.length; i++) if (isWord(words[i]) && isWord(words[i + 1])) return true;
  return false;
}

export function buildVariableReport(notebook: string, input: readonly VarLine[], opts: ReportOptions = {}): VariableReport {
  if (!isOpaqueId(notebook)) fail('INVALID_INPUT', 'notebook must be an opaque identifier');
  if (input.length > VARIABLE_LIMITS.maxLines) fail('LIMIT_EXCEEDED', 'too many lines');
  for (const l of input) {
    if (l.notebook !== notebook) fail('SCOPE_VIOLATION', 'a line from another notebook was supplied');
    if ((l.alternatives?.length ?? 0) > 3) fail('INVALID_INPUT', 'at most three alternatives per line');
  }
  const atPage = opts.atPage ?? Math.max(0, ...input.map((l) => l.pageIndex));
  const visible = input.filter((l) => l.pageIndex <= atPage && (opts.scope !== 'page' || l.pageIndex === atPage));
  const struck = visible.filter((l) => l.struck === true);
  const prose = visible.filter((l) => l.struck !== true && looksLikeProse(l.content));
  const live = visible.filter((l) => l.struck !== true && !looksLikeProse(l.content));

  // Effective uncertainty: below the class threshold, or a result-changing alternative exists.
  const altsByLine = new Map<string, AlternativeReading[]>();
  const effective: SourceLine[] = live.map((l) => {
    const main = readStatement(l);
    const alts = resultChangingAlternatives(l, main);
    if (alts.length > 0) altsByLine.set(l.id, alts);
    const uncertain = !(l.confidence >= threshold(l, opts)) || alts.length > 0;
    // The table's own threshold is 0.6; an effectively-uncertain line is passed with a confidence below it.
    // The ORIGINAL confidence is kept in the report's provenance.
    return uncertain ? { ...l, confidence: Math.min(l.confidence, 0.59) } : l;
  });
  const original = new Map(input.map((l) => [l.id, l]));
  const table = SymbolTable.build(notebook, effective, opts.scope ?? 'notebook');
  const graph = buildGraph(table, atPage);
  const results = evaluateAll(graph, table);
  const incomplete = new Set(opts.incompletePages ?? []);
  const inCycle = new Set(graph.cycles.flat());

  const prov = (st: Statement, role: ProvenanceRole): VarProvenance => {
    const o = original.get(st.line.id)!;
    return { lineId: o.id, notebook: o.notebook, pageIndex: o.pageIndex, line: o.line, confidence: o.confidence, role, content: o.content };
  };

  const symbols = new Set<string>(graph.nodes.keys());
  for (const i of table.issues) if (i.kind === 'undefined-reference') symbols.add(i.symbol);
  for (const b of table.statedResults(atPage)) symbols.add(b.symbol);

  const entries: VariableEntry[] = [];
  for (const symbol of [...symbols].sort(compareStrings)) {
    const history: readonly Binding[] = table.history(symbol, atPage);
    const def = table.lookup(symbol, atPage);
    const provenance: VarProvenance[] = [];
    for (const b of history) {
      const role: ProvenanceRole = b.statement.kind === 'stated-result' ? 'stated-result'
        : b === def ? (b.statement.correction ? 'correction' : 'definition') : 'superseded';
      provenance.push(prov(b.statement, role));
    }
    for (const st of table.statements) if (st.dependsOn.includes(symbol) && st.symbol !== symbol) provenance.push(prov(st, 'use'));
    for (const l of struck) { const st = readStatement(l); if (st.symbol === symbol) provenance.push({ lineId: l.id, notebook: l.notebook, pageIndex: l.pageIndex, line: l.line, confidence: l.confidence, role: 'struck', content: l.content }); }
    provenance.sort((a, b) => a.pageIndex - b.pageIndex || a.line - b.line || compareStrings(a.lineId, b.lineId));

    const reasons: string[] = [];
    const node = graph.nodes.get(symbol);
    const r: NodeResult | undefined = results.get(symbol);
    const alternatives = def !== null ? altsByLine.get(def.statement.line.id) ?? [] : [];
    const correctionResolved = def?.statement.correction === true;
    let status: VariableStatus;
    if (inCycle.has(symbol)) { status = 'circular'; reasons.push(`circular dependency: ${graph.cycles.find((c) => c.includes(symbol))!.join(' -> ')}`); }
    else if (def === null) { status = 'missing'; reasons.push('used but never defined in scope (no value is assumed)'); }
    else if (table.hasConflict(symbol) && !correctionResolved) { status = 'conflict'; reasons.push('defined more than once with different values; write a correction to resolve'); }
    else if (def.statement.uncertain) { status = 'uncertain'; reasons.push(alternatives.length > 0 ? 'recognition offers a different reading that would change the result' : 'recognition confidence below the threshold for this ambiguity class'); }
    else if (r?.status === 'error' && /cannot (add|subtract)|exponent|dimensionless/.test(r.detail ?? '')) { status = 'unit-error'; reasons.push(r.detail!); }
    else if (r?.status === 'ok') status = def.statement.kind === 'formula' ? 'derived' : 'defined';
    else { status = 'blocked'; reasons.push(r?.detail ?? 'an input is not usable'); }

    const defPage = def?.statement.line.pageIndex ?? atPage;
    const coverageOk = ![...incomplete].some((p) => p >= defPage && p <= atPage);
    if (!coverageOk) reasons.push('recognition incomplete between the definition and this page: a later redefinition may be missing');
    const usable = (status === 'defined' || status === 'derived') && coverageOk;

    const stated = table.statedResults(atPage).find((b) => b.symbol === symbol);
    let statedResultCheck: VariableEntry['statedResultCheck'] = 'none';
    if (stated !== undefined) {
      const w = stated.statement;
      if (!usable || r?.value == null || w.value === null || w.dim === null) statedResultCheck = 'unknown';
      else if (!sameDim(w.dim, r.value.dim)) statedResultCheck = 'unit-mismatch';
      else statedResultCheck = Math.abs(w.value - r.value.value) <= 1e-9 * Math.max(1, Math.abs(r.value.value)) ? 'consistent' : 'stale';
      if (statedResultCheck === 'stale') reasons.push(`written result (${w.line.content}) differs from the current definitions`);
      if (statedResultCheck === 'unit-mismatch') reasons.push('written result has different units from the formula');
    }
    const dim: Dim | null = usable && r?.value != null ? r.value.dim : null;
    entries.push({
      symbol, status,
      value: usable && r?.value != null ? r.value.value : null,
      dimension: dim === null ? null : formatDim(dim),
      asWritten: def?.statement.line.content ?? null,
      dependsOn: node?.inputs ?? [], dependents: graph.dependents.get(symbol) ?? [],
      dimensionCheck: status === 'unit-error' ? 'inconsistent' : def?.statement.kind === 'formula' ? (r?.status === 'ok' ? 'consistent' : 'unknown') : 'not-applicable',
      statedResultCheck, crossPage: def !== null && defPage < atPage && provenance.some((p) => p.role === 'use' && p.pageIndex > defPage),
      coverage: coverageOk ? 'complete' : 'incomplete', alternatives, provenance, usable, reasons,
    });
  }
  return Object.freeze({ notebook, atPage, entries: Object.freeze(entries), cycles: graph.cycles, struckLines: struck.map((l) => l.id).sort(compareStrings), ignoredLines: prose.map((l) => l.id).sort(compareStrings), authorizesAnswer: false as const });
}

/** Compact, content-minimal context lines for Agent 2's prompt assembly (only usable values carry numbers). */
export function reportToContext(report: VariableReport): string[] {
  return report.entries.map((e) => {
    const where = e.provenance.find((p) => p.role === 'definition' || p.role === 'correction');
    const src = where ? ` [p${where.pageIndex + 1} l${where.line}]` : '';
    if (e.usable) return `${e.symbol} = ${e.value}${e.dimension && e.dimension !== '1' ? ` (${e.dimension})` : ''} — ${e.status}${src}`;
    return `${e.symbol}: ${e.status} — not usable (${e.reasons[0] ?? 'unavailable'})${src}`;
  });
}
