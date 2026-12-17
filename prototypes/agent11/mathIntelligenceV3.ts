// EXPERIMENTAL — Agent 11 isolated research prototype for F14/F12 v3 (F11.3 PARTS E and F).
// NOT production code. Synthetic lines only. Agent 3 owns calculation (this module never replaces its engine);
// Agent 2 owns recognition and context; Agent 8 owns calibration. Wraps the preserved F11.2 modules.
//
// PART E — variable intelligence v3 (`analyzeVariablesV3`):
//   * notation pre-normalization: scientific notation (×10^n, \times 10^{n}, x 10^n), Greek letters with subscripts
//     (θ_0), Δ-quantities (Δt → Delta_t), Hz, π as a disclosed built-in constant, letter+digit identifiers;
//   * EVERY input line is accounted for (used / prose / struck / unsupported-notation / domain / unparsed) — the v2
//     report dropped unparsed lines (vectors, θ_0) silently; v3 never does;
//   * vectors are recognized and reported as unsupported for scalar evaluation (never evaluated as magnitudes);
//   * domain restrictions ("x > 0", "0 < p ≤ 1", "x ≠ 0") checked against values;
//   * conflicting definitions produce a CLARIFICATION with every candidate and its provenance — never a choice;
//   * ambiguous letter+digit tokens ("c2": c_2 or c^2?) are a clarification unless a definition disambiguates;
//   * equation systems (R9-X02) are reported as systems, not as conflicting definitions;
//   * uncertainty is classified MATERIAL (some reading changes the target) or NON-MATERIAL (every reading gives the
//     same target value, or the target does not depend on it); only non-material uncertainty lets a value through,
//     always with a disclosure (Agent 8 S8-O1: never use a reading with an unresolved result-changing alternative).
// PART F — equals detection v3 (`classifyDerivation`, `decideEqualsV3`):
//   * multi-line derivations ("= …" continuation lines), trailing equals at the end of a derivation;
//   * origin: printed / imported / generated lines are recognized but can never be the request; historical lines
//     (ink older than the current activation epoch) are never eligible for automatic help;
//   * recognition stays separate from authorization: ANSWER remains the only authorized trigger.

import { compareStrings, fail, fnv1a } from './common.ts';
import { buildVariableReport, type ReportOptions, type VarLine, type VariableEntry, type VariableReport } from './variableIntelligence.ts';
import { readStatement } from './variables.ts';
import { freeVariables, parseExpression, parseUnit } from './expression.ts';
import { classifyLineV2, decideEqualsAssistanceV2, type EqualsClassificationV2, type EqualsDecisionV2, type EqualsLineV2, type EqualsPolicyV2 } from './equalsClassifierV2.ts';

// =====================================================================================================
// PART E — notation
// =====================================================================================================

export type NotationTagV3 = 'scientific-notation' | 'greek' | 'subscript' | 'delta' | 'unit-hz' | 'vector' | 'fraction' | 'multi-character' | 'digit-suffix' | 'builtin-constant' | 'domain-declaration';

const GREEK_CHARS: Readonly<Record<string, string>> = Object.freeze({
  'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'ε': 'epsilon', 'ζ': 'zeta', 'η': 'eta', 'θ': 'theta', 'κ': 'kappa', 'λ': 'lambda',
  'μ': 'mu', 'ν': 'nu', 'ξ': 'xi', 'ρ': 'rho', 'σ': 'sigma', 'τ': 'tau', 'φ': 'phi', 'χ': 'chi', 'ψ': 'psi', 'ω': 'omega',
  'Γ': 'Gamma', 'Θ': 'Theta', 'Λ': 'Lambda', 'Σ': 'Sigma', 'Φ': 'Phi', 'Ψ': 'Psi', 'Ω': 'Omega', 'π': 'pi',
});
const SCI_V3 = /(\d+(?:\.\d+)?)\s*(?:\\times|×|\\cdot|·|\*|x)\s*10\s*\^\s*\{?\s*([-−]?\d+)\s*\}?/g;
const VECTOR = /\\(?:vec|hat|overrightarrow|mathbf|boldsymbol)\s*\{|\\(?:vec|hat)\s+[A-Za-z]/;
const DOMAIN = /^\s*(?:(-?\d+(?:\.\d+)?)\s*(<|<=|≤)\s*)?([A-Za-z][A-Za-z0-9_]*)\s*(<|<=|≤|>|>=|≥|≠|!=)\s*(-?\d+(?:\.\d+)?)\s*$/;

export interface DomainConstraint { readonly symbol: string; readonly lower: { readonly v: number; readonly strict: boolean } | null; readonly upper: { readonly v: number; readonly strict: boolean } | null; readonly not: number | null; readonly lineId: string }

export interface NormalizedLineV3 {
  readonly line: VarLine;
  readonly content: string;
  readonly tags: readonly NotationTagV3[];
  readonly unsupported: string | null;
  readonly domain: DomainConstraint | null;
  readonly digitSuffix: readonly string[];   // tokens like "c2" whose reading needs a definition to disambiguate
}

function parseDomain(content: string, lineId: string): DomainConstraint | null {
  const m = DOMAIN.exec(content.replace(/\\(?:le|leq)\b/g, '≤').replace(/\\(?:ge|geq)\b/g, '≥').replace(/\\(?:ne|neq)\b/g, '≠'));
  if (m === null) return null;
  const sym = m[3]!, op = m[4]!, v = Number(m[5]);
  let lower: DomainConstraint['lower'] = null, upper: DomainConstraint['upper'] = null, not: number | null = null;
  if (m[1] !== undefined) lower = { v: Number(m[1]), strict: m[2] === '<' };
  if (op === '<' || op === '<=' || op === '≤') upper = { v, strict: op === '<' };
  else if (op === '>' || op === '>=' || op === '≥') { if (lower !== null) return null; lower = { v, strict: op === '>' }; }
  else not = v;
  return { symbol: sym, lower, upper, not, lineId };
}

/** Rewrites notation the v2 reader cannot handle into equivalent v2 syntax, tagging every rewrite. */
export function normalizeNotationV3(line: VarLine): NormalizedLineV3 {
  if (typeof line.content !== 'string' || line.content.length > 300) fail('INVALID_INPUT', 'line content must be ≤ 300 characters');
  const tags = new Set<NotationTagV3>();
  let s = line.content;
  if (VECTOR.test(s)) return { line, content: s, tags: ['vector'], unsupported: 'vector notation: scalar evaluation would be wrong; magnitude/components must be written explicitly', domain: null, digitSuffix: [] };
  const dom = parseDomain(s, line.id);
  if (dom !== null) return { line, content: s, tags: ['domain-declaration'], unsupported: null, domain: dom, digitSuffix: [] };
  if (SCI_V3.test(s)) { tags.add('scientific-notation'); s = s.replace(SCI_V3, (_m, a: string, b: string) => `${a}e${b.replace('−', '-')}`); }
  SCI_V3.lastIndex = 0;
  s = s.replace(/\\(?:Delta)\s*([A-Za-z])(?![A-Za-z])|Δ\s*([A-Za-z])(?![A-Za-z])/g, (_m, a?: string, b?: string) => { tags.add('delta'); return `Delta_${a ?? b}`; });
  s = [...s].map((ch) => { const g = GREEK_CHARS[ch]; if (g !== undefined) { tags.add('greek'); return g; } return ch; }).join('');
  if (/\\(alpha|beta|gamma|theta|lambda|mu|omega|phi|rho|sigma|tau|pi)\b/.test(s)) tags.add('greek');
  if (/\bHz\b/.test(s)) { tags.add('unit-hz'); s = s.replace(/\bHz\b/g, 's^-1'); }
  if (/_\{?[A-Za-z0-9]+\}?/.test(s)) tags.add('subscript');
  if (/\\frac|\d\s*\/\s*\d/.test(s)) tags.add('fraction');
  if (/\b[A-Za-z]{2,}(?:_[A-Za-z0-9]+)?\b/.test(s.replace(/\\[A-Za-z]+/g, ''))) tags.add('multi-character');
  // letter+digit identifiers: "x0 = …" on the left is a subscript by convention; elsewhere it is ambiguous
  const digitSuffix: string[] = [];
  const eq = s.indexOf('=');
  if (eq > 0) {
    const lhs = s.slice(0, eq), rhs = s.slice(eq + 1);
    const lhs2 = lhs.replace(/^(\s*)([A-Za-z]{1,3})(\d{1,2})(\s*)$/, (_m, p: string, l: string, d: string, q: string) => { tags.add('digit-suffix'); return `${p}${l}_${d}${q}`; });
    rhs.replace(/(?<![A-Za-z0-9_.^])([A-Za-z]{1,3})(\d{1,2})(?![A-Za-z0-9_])/g, (m) => { digitSuffix.push(m); return m; });
    // "2 pi f": a coefficient followed by symbols that are not a unit is a product, not "2 [pi f]" (v2 misread)
    const rhs2 = rhs.replace(/^(\s*-?\d+(?:\.\d+)?(?:e-?\d+)?)\s+([A-Za-z\\].*?)\s*$/, (m, num: string, rest: string) => (parseUnit(rest) === null ? `${num} * ${rest}` : m));
    s = lhs2 + '=' + rhs2;
  }
  return { line, content: s, tags: [...tags].sort() as NotationTagV3[], unsupported: null, domain: null, digitSuffix };
}

// =====================================================================================================
// PART E — analysis
// =====================================================================================================

export type LineDisposition = 'used' | 'prose' | 'struck' | 'unsupported-notation' | 'domain-declaration' | 'ambiguous-token' | 'unparsed' | 'equation-system';
export interface LineAccount { readonly lineId: string; readonly disposition: LineDisposition; readonly tags: readonly NotationTagV3[]; readonly note: string | null }

export interface Candidate { readonly value: number | null; readonly unit: string | null; readonly lineId: string; readonly pageIndex: number; readonly line: number; readonly content: string }
export interface Clarification {
  readonly kind: 'conflicting-definitions' | 'ambiguous-token' | 'material-uncertainty' | 'missing-value' | 'circular' | 'domain-violation' | 'unsupported-notation';
  readonly symbol: string | null;
  readonly question: string;
  readonly candidates: readonly Candidate[];   // every candidate, unranked by recency — the owner decides
  readonly lineIds: readonly string[];
}
export interface UncertaintyAssessment {
  readonly lineId: string; readonly symbol: string | null; readonly materiality: 'material' | 'non-material' | 'unknown';
  readonly readings: readonly { readonly content: string; readonly targetValue: number | null }[];
  readonly target: string | null; readonly note: string;
}
export interface TargetResult { readonly symbol: string; readonly value: number | null; readonly usable: boolean; readonly disclosures: readonly string[]; readonly blockedBy: readonly string[] }
export interface EquationSystem { readonly lineIds: readonly string[]; readonly unknowns: readonly string[]; readonly note: string }

export interface VariableAnalysisV3 {
  readonly base: VariableReport;                 // the preserved v2 report over normalized lines
  readonly accounting: readonly LineAccount[];   // one entry per input line, in input order
  readonly domains: readonly DomainConstraint[];
  readonly domainViolations: readonly string[];
  readonly clarifications: readonly Clarification[];
  readonly uncertainties: readonly UncertaintyAssessment[];
  readonly systems: readonly EquationSystem[];
  readonly target: TargetResult | null;
  readonly builtins: readonly string[];
  readonly authorizesAnswer: false;
}

export interface AnalysisOptionsV3 extends ReportOptions { readonly target?: string }

const BUILTINS: Readonly<Record<string, number>> = Object.freeze({ pi: Math.PI });
const near = (a: number | null, b: number | null): boolean => a !== null && b !== null && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

function entryOf(r: VariableReport, sym: string): VariableEntry | undefined { return r.entries.find((e) => e.symbol === sym); }

function prepared(lines: readonly VarLine[], target?: string): { norm: NormalizedLineV3[]; pass: VarLine[]; builtins: string[] } {
  const norm = lines.map(normalizeNotationV3);
  const pass: VarLine[] = [];
  for (const n of norm) if (n.unsupported === null && n.domain === null && n.digitSuffix.length === 0) pass.push({ ...n.line, content: n.content });
  // built-in constants only when used and not defined by the owner (disclosed, with synthetic provenance)
  const defined = new Set(pass.map((l) => readStatement(l).symbol).filter((x): x is string => x !== null));
  const used = new Set<string>();
  for (const l of pass) { try { const st = readStatement(l); if (st.expression) for (const v of freeVariables(st.expression)) used.add(v); } catch { /* unparsed */ } }
  if (target !== undefined) used.add(target);
  const builtins: string[] = [];
  for (const [name, value] of Object.entries(BUILTINS)) if (used.has(name) && !defined.has(name)) {
    builtins.push(name);
    pass.unshift({ id: `builtin_${name}`, notebook: lines[0]?.notebook ?? 'nb_builtin', pageIndex: 0, line: 0, content: `${name} = ${value}`, confidence: 1 });
  }
  return { norm, pass, builtins };
}

/** Value of `target` when line `lineId` is read as `content` with full confidence (for materiality only). */
function targetUnderReading(notebook: string, pass: readonly VarLine[], lineId: string, content: string, target: string, opts: ReportOptions): number | null {
  const lines = pass.map((l) => (l.id === lineId ? { id: l.id, notebook: l.notebook, pageIndex: l.pageIndex, line: l.line, content, confidence: 1 } : l));
  const e = entryOf(buildVariableReport(notebook, lines, opts), target);
  return e !== undefined && e.usable ? e.value : null;
}

export function analyzeVariablesV3(notebook: string, lines: readonly VarLine[], opts: AnalysisOptionsV3 = {}): VariableAnalysisV3 {
  const { norm, pass, builtins } = prepared(lines, opts.target);
  const base = buildVariableReport(notebook, pass, opts);
  const clarifications: Clarification[] = [];
  const domains = norm.filter((n) => n.domain !== null).map((n) => n.domain!);

  // ---- accounting: every input line, nothing silent ----
  const usedIds = new Set<string>();
  for (const e of base.entries) for (const p of e.provenance) usedIds.add(p.lineId);
  const systemLines: VarLine[] = [];
  const accounting: LineAccount[] = norm.map((n): LineAccount => {
    const id = n.line.id;
    if (n.unsupported !== null) {
      clarifications.push({ kind: 'unsupported-notation', symbol: null, question: `Line uses vector notation (${n.line.content}). Write the magnitude or components to use it in a calculation.`, candidates: [], lineIds: [id] });
      return { lineId: id, disposition: 'unsupported-notation', tags: n.tags, note: n.unsupported };
    }
    if (n.domain !== null) return { lineId: id, disposition: 'domain-declaration', tags: n.tags, note: `restricts ${n.domain.symbol}` };
    if (n.digitSuffix.length > 0) return { lineId: id, disposition: 'ambiguous-token', tags: n.tags, note: `ambiguous: ${n.digitSuffix.join(', ')}` };
    if (base.struckLines.includes(id)) return { lineId: id, disposition: 'struck', tags: n.tags, note: null };
    if (base.ignoredLines.includes(id)) return { lineId: id, disposition: 'prose', tags: n.tags, note: 'read as text, not mathematics' };
    const st = readStatement({ ...n.line, content: n.content });
    if (st.kind !== 'equation' && usedIds.has(id)) return { lineId: id, disposition: 'used', tags: n.tags, note: null };
    if (st.kind === 'equation') { systemLines.push({ ...n.line, content: n.content }); return { lineId: id, disposition: 'equation-system', tags: n.tags, note: 'equation with unknowns (solve with Agent 3); not a definition' }; }
    return { lineId: id, disposition: 'unparsed', tags: n.tags, note: st.notes.join('; ') || 'not understood' };
  });

  // ---- ambiguous letter+digit tokens: disambiguated only by an explicit definition ----
  const definedSyms = new Set(base.entries.filter((e) => e.provenance.some((p) => p.role === 'definition' || p.role === 'correction')).map((e) => e.symbol));
  for (const n of norm) for (const tok of n.digitSuffix) {
    const m = /^([A-Za-z]{1,3})(\d{1,2})$/.exec(tok)!;
    const sub = `${m[1]}_${m[2]}`;
    const options = [sub, `${m[1]}^${m[2]}`, `${m[1]} × ${m[2]}`];
    clarifications.push({ kind: 'ambiguous-token', symbol: tok, question: `Does "${tok}" mean ${options.join(', ')}?${definedSyms.has(sub) ? ` (${sub} is defined)` : ''}${definedSyms.has(m[1]!) ? ` (${m[1]} is defined)` : ''}`, candidates: [], lineIds: [n.line.id] });
  }

  // ---- equation systems (R9-X02): unknowns shared by equations, reported, never "conflicts" ----
  const systems: EquationSystem[] = [];
  if (systemLines.length > 0) {
    const unknowns = new Set<string>();
    for (const l of systemLines) { const st = readStatement(l); for (const v of st.dependsOn) unknowns.add(v); try { const p = parseExpression(l.content.split('=')[0]!).ast; for (const v of freeVariables(p)) unknowns.add(v); } catch { /* ignore */ } }
    systems.push({ lineIds: systemLines.map((l) => l.id), unknowns: [...unknowns].sort(compareStrings), note: 'Simultaneous equations: a system to solve (Agent 3), not conflicting definitions.' });
  }

  // ---- conflicts: every candidate, never a choice ----
  for (const e of base.entries) if (e.status === 'conflict' || e.reasons.some((r) => r.startsWith('conflicting definitions'))) {
    const cands: Candidate[] = e.provenance.filter((p) => p.role === 'definition' || p.role === 'correction' || p.role === 'superseded').map((p) => {
      const st = readStatement({ id: p.lineId, notebook: p.notebook, pageIndex: p.pageIndex, line: p.line, content: p.content, confidence: p.confidence });
      return { value: st.value, unit: st.unit, lineId: p.lineId, pageIndex: p.pageIndex, line: p.line, content: p.content };
    });
    clarifications.push({ kind: 'conflicting-definitions', symbol: e.symbol, question: `${e.symbol} is defined ${cands.length} different ways. Which one applies (or write "correction: ${e.symbol} = …")?`, candidates: cands, lineIds: cands.map((c) => c.lineId) });
  }
  for (const e of base.entries) {
    if (e.status === 'missing' && systems.some((sy) => sy.unknowns.includes(e.symbol))) continue;   // reported as a system
    if (e.status === 'missing') clarifications.push({ kind: 'missing-value', symbol: e.symbol, question: `${e.symbol} is used but never given a value. What is it?`, candidates: [], lineIds: e.provenance.map((p) => p.lineId) });
    if (e.status === 'circular') clarifications.push({ kind: 'circular', symbol: e.symbol, question: `${e.symbol} depends on itself (${e.reasons.join('; ')}). Which definition is the given value?`, candidates: [], lineIds: e.provenance.map((p) => p.lineId) });
  }

  // ---- domain restrictions ----
  const domainViolations: string[] = [];
  for (const d of domains) {
    const e = entryOf(base, d.symbol);
    if (e === undefined || !e.usable || e.value === null) continue;
    const v = e.value;
    const bad = (d.lower !== null && (d.lower.strict ? !(v > d.lower.v) : !(v >= d.lower.v))) || (d.upper !== null && (d.upper.strict ? !(v < d.upper.v) : !(v <= d.upper.v))) || (d.not !== null && v === d.not);
    if (bad) { domainViolations.push(d.symbol); clarifications.push({ kind: 'domain-violation', symbol: d.symbol, question: `${d.symbol} = ${v} violates the stated restriction. Which is wrong: the value or the restriction?`, candidates: [], lineIds: [d.lineId, ...e.provenance.map((p) => p.lineId)] }); }
  }

  // ---- uncertainty: material vs non-material relative to the target ----
  const uncertainties: UncertaintyAssessment[] = [];
  const target = opts.target;
  for (const e of base.entries) if (e.status === 'uncertain') {
    const prov = e.provenance.find((p) => p.role === 'definition' || p.role === 'correction') ?? e.provenance[0];
    if (prov === undefined) continue;
    const src = pass.find((l) => l.id === prov.lineId);
    if (target === undefined || src === undefined) { uncertainties.push({ lineId: prov.lineId, symbol: e.symbol, materiality: 'unknown', readings: [], target: target ?? null, note: 'no target given: treated as material' }); continue; }
    const readingTexts = [src.content, ...(src as VarLine).alternatives?.map((a) => a.content) ?? []];
    const readings = readingTexts.map((content) => ({ content, targetValue: targetUnderReading(notebook, pass, src.id, content, target, opts) }));
    const allSame = readings.every((r) => near(r.targetValue, readings[0]!.targetValue));
    const dependsOnIt = e.symbol === target || entryOf(base, target)?.dependsOn.includes(e.symbol) === true || transitive(base, target).has(e.symbol);
    const materiality = !dependsOnIt ? 'non-material' : allSame && readings[0]!.targetValue !== null ? 'non-material' : 'material';
    uncertainties.push({ lineId: src.id, symbol: e.symbol, materiality, readings, target, note: !dependsOnIt ? `${target} does not depend on ${e.symbol}` : materiality === 'material' ? 'readings give different results' : 'every reading gives the same result' });
    if (materiality === 'material') clarifications.push({ kind: 'material-uncertainty', symbol: e.symbol, question: `The reading of ${e.symbol} changes ${target}. Which is written: ${readingTexts.map((t) => `"${t}"`).join(' or ')}?`, candidates: readings.map((r) => ({ value: r.targetValue, unit: null, lineId: src.id, pageIndex: src.pageIndex, line: src.line, content: r.content })), lineIds: [src.id] });
  }

  // ---- target result ----
  let targetResult: TargetResult | null = null;
  if (target !== undefined) {
    const e = entryOf(base, target);
    const deps = transitive(base, target);
    const blockedBy: string[] = [];
    const disclosures: string[] = [];
    for (const c of clarifications) if (c.symbol !== null && (c.symbol === target || deps.has(c.symbol)) && c.kind !== 'material-uncertainty') blockedBy.push(`${c.kind}:${c.symbol}`);
    // an unsupported or ambiguous line blocks the target only if it defines the target or one of its inputs
    for (const c of clarifications) if (c.kind === 'ambiguous-token' || c.kind === 'unsupported-notation') {
      for (const id of c.lineIds) {
        const src = norm.find((x) => x.line.id === id);
        const defines = src === undefined ? null : definedSymbolOf(src);
        if (defines === null || defines === target || deps.has(defines)) blockedBy.push(`${c.kind}:${c.symbol ?? id}`);
      }
    }
    for (const sy of systems) if (sy.unknowns.includes(target) || sy.unknowns.some((u) => deps.has(u))) blockedBy.push(`equation-system:${sy.unknowns.join(',')}`);
    for (const u of uncertainties) if (u.materiality === 'material' || u.materiality === 'unknown') blockedBy.push(`material-uncertainty:${u.symbol}`);
    let value: number | null = e?.usable === true ? e.value : null;
    if (value === null && blockedBy.length === 0) {
      const nonMat = uncertainties.filter((u) => u.materiality === 'non-material' && (u.symbol === target || deps.has(u.symbol ?? '')));
      if (nonMat.length > 0 && nonMat.every((u) => u.readings[0]?.targetValue !== null)) {
        value = nonMat[0]!.readings[0]!.targetValue;
        for (const u of nonMat) disclosures.push(`${u.symbol}: recognition uncertain (${u.readings.map((r) => `"${r.content}"`).join(' / ')}) but every reading gives ${target} = ${value}`);
      }
    }
    for (const b of builtins) if (deps.has(b)) disclosures.push(`${b} used as the built-in constant ${BUILTINS[b]}`);
    if (e === undefined && value === null && blockedBy.length === 0) blockedBy.push(`missing-value:${target}`);
    if (value === null && blockedBy.length === 0) blockedBy.push(...(e?.reasons ?? ['not computable']).map((r) => `blocked:${r}`));
    targetResult = { symbol: target, value: blockedBy.length === 0 ? value : null, usable: blockedBy.length === 0 && value !== null, disclosures, blockedBy: [...new Set(blockedBy)].sort() };
  }

  return Object.freeze({ base, accounting: Object.freeze(accounting), domains, domainViolations, clarifications: Object.freeze(clarifications), uncertainties, systems, target: targetResult, builtins, authorizesAnswer: false as const });
}

/** The symbol a line defines (vector base letter for vector lines), or null when unknown (then it blocks). */
function definedSymbolOf(n: NormalizedLineV3): string | null {
  const v = /\\(?:vec|hat|overrightarrow|mathbf|boldsymbol)\s*\{?\s*([A-Za-z]+)/.exec(n.line.content);
  if (n.unsupported !== null) return v?.[1] ?? null;
  const lhs = n.content.split('=')[0]?.trim() ?? '';
  return /^[A-Za-z][A-Za-z0-9_]*$/.test(lhs) ? lhs : null;
}

function transitive(r: VariableReport, sym: string): Set<string> {
  const out = new Set<string>();
  const stack = [sym];
  while (stack.length > 0) { const s = stack.pop()!; for (const d of entryOf(r, s)?.dependsOn ?? []) if (!out.has(d)) { out.add(d); stack.push(d); } }
  return out;
}

// =====================================================================================================
// PART F — equals detection v3
// =====================================================================================================

export type LineOrigin = 'handwritten' | 'printed' | 'imported' | 'generated';
export interface EqualsLineV3 extends EqualsLineV2 {
  readonly lineId: string;
  readonly origin: LineOrigin;
  readonly inkEpoch: number;          // activation epoch in which this ink first appeared (recognizer/ledger supplied)
}
export interface DerivationStep { readonly lineId: string; readonly classification: EqualsClassificationV2; readonly continuation: boolean }
export interface Derivation {
  readonly lineIds: readonly string[];
  readonly steps: readonly DerivationStep[];
  readonly trailingEquals: boolean;    // the derivation ends with an open "="
  readonly finalExpression: string | null;
  readonly mixedOrigin: boolean;
  readonly note: string;
}

/**
 * Groups lines into derivations: a line beginning with "=" (or ≈) continues the previous line's expression.
 * Recognition only: a derivation is never evaluated here (Agent 3) and never activates anything.
 */
export function classifyDerivation(lines: readonly EqualsLineV3[]): Derivation[] {
  const out: Derivation[] = [];
  let cur: DerivationStep[] = [];
  let curLines: EqualsLineV3[] = [];
  const flush = (): void => {
    if (cur.length === 0) return;
    const last = curLines[curLines.length - 1]!;
    const trailing = /=\s*$/.test(last.content.trim()) && !/==\s*$/.test(last.content.trim());
    const fin = trailing ? null : (last.content.split('=').pop() ?? '').trim() || null;
    out.push({ lineIds: curLines.map((l) => l.lineId), steps: cur, trailingEquals: trailing, finalExpression: fin, mixedOrigin: new Set(curLines.map((l) => l.origin)).size > 1,
      note: cur.length > 1 ? `multi-line derivation of ${cur.length} lines` : 'single line' });
    cur = []; curLines = [];
  };
  for (const l of lines) {
    const t = l.content.trim();
    const continuation = /^(=|≈|\\approx)/.test(t) && cur.length > 0;
    if (!continuation) flush();
    const content = continuation ? `${curLines[curLines.length - 1]!.content.split('=')[0]!.trim()} ${t}` : t;
    const classification = classifyLineV2({ ...l, content: continuation && content.trim().endsWith('=') ? content : content });
    cur.push({ lineId: l.lineId, classification, continuation });
    curLines.push(l);
  }
  flush();
  return out;
}

export interface EqualsContextV3 extends EqualsPolicyV2 { readonly activationEpoch: number }
export interface EqualsDecisionV3 { readonly decision: EqualsDecisionV2; readonly recognizedAs: EqualsClassificationV2['category']; readonly requestEligible: boolean; readonly reasons: readonly string[] }

/**
 * Authorization stays separate from recognition. Printed, imported or generated content is recognized (and may be
 * context under ANSWER) but can never be the request; historical ink (older than the current activation epoch) is
 * never eligible for automatic help. Under the current policy only ANSWER can authorize.
 */
export function decideEqualsV3(line: EqualsLineV3, ctx: EqualsContextV3): EqualsDecisionV3 {
  const c = classifyLineV2(line);
  const extra: string[] = [];
  if (line.origin !== 'handwritten') extra.push(`${line.origin} content is never the request (context only)`);
  const historical = line.inkEpoch < ctx.activationEpoch;
  if (historical && !ctx.explicitAnswerActivation) extra.push('historical expression: never eligible for automatic help');
  const d = decideEqualsAssistanceV2(c, ctx);
  const reasons = [...(d.assist ? [] : d.reasons), ...extra];
  const decision: EqualsDecisionV2 = extra.length > 0 ? { assist: false, reasons } : d;
  return { decision, recognizedAs: c.category, requestEligible: line.origin === 'handwritten', reasons: decision.assist ? [] : reasons };
}

/** Content digest of a line used for source revisions (Part G). */
export function lineDigest(l: { readonly content: string; readonly confidence: number; readonly struck?: boolean }): string {
  return fnv1a(`${l.content}|${l.confidence}|${l.struck === true ? 1 : 0}`);
}
