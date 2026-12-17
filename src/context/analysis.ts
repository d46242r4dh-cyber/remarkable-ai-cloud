// Context intelligence (Agent 2, P1c, section F). Pure, bounded and conservative. It reads the
// extracted question and context (untrusted data) and reports:
//   - definitions of variables and quantities (value, unit, provenance), and redefinitions;
//   - student working (equation lines), corrections and crossed-out content;
//   - multi-part questions, references to earlier pages, diagrams and earlier results;
//   - mixed subjects and ambiguous question boundaries;
//   - whether a clarification is needed because uncertainty could MATERIALLY change the answer.
// It never fills in missing values: anything not written in the notes stays unknown.
//
// P1d (section F) additions, all reported as data or as the single clarification, never resolved
// silently:
//   - explicit corrections: a correction that WRITES a value for a symbol resolves that symbol's
//     conflict, and the corrected value is the one summarized (with the superseded values named);
//     a correction that names a symbol without a value resolves nothing;
//   - several objects: subscripted symbols (m_1, m_A) plus a bare symbol in the question that is
//     not itself defined → one focused clarification ("which m?");
//   - symbols used in the question's formulas with no value anywhere are listed (never invented);
//   - units carried through simple products and quotients in the working are dimension-checked;
//     a mismatch is reported as a possible error (data for the model and for check-my-work);
//   - question type (calculation, explanation, process, definition, proof, check-work) and the
//     relevance of each surrounding note (shares a symbol, a subject or a key term with the question).
import type { AnswerRequest, RecognizedBlock, Subject } from '../contracts/index.ts';
import type { ExtractedContext } from './extract.ts';
import { classifySubject } from './subject.ts';
import type { Dimension } from '../output/compose/figures/units.ts';
import { parseUnit, sameDimension } from '../output/compose/figures/units.ts';

export type Provenance = 'question' | 'page' | 'earlier-page' | 'course-material';

export interface Definition {
  readonly symbol: string;
  readonly value: string;
  readonly unit: string | null;
  readonly source: Provenance;
  readonly confidence: number;
  /** Written in an explicit correction line (P1d). */
  readonly corrected?: boolean;
}

export type QuestionType = 'calculation' | 'explanation' | 'process' | 'definition' | 'proof' | 'check-work' | 'other';

export type ReferenceKind = 'previous-page' | 'diagram' | 'earlier-result' | 'earlier-question';
export interface Reference { readonly kind: ReferenceKind; readonly resolved: boolean }

export type ClarificationReason =
  | { readonly type: 'uncertain-reading'; readonly material: true }
  | { readonly type: 'conflicting-definitions'; readonly symbol: string }
  | { readonly type: 'unresolved-reference'; readonly kind: ReferenceKind }
  | { readonly type: 'incomplete-question' }
  | { readonly type: 'ambiguous-boundary' }
  /** P1d: several objects carry the symbol (m_1, m_2) and the question uses it bare. */
  | { readonly type: 'ambiguous-symbol'; readonly symbol: string; readonly candidates: readonly string[] };

export interface ContextAnalysis {
  readonly definitions: readonly Definition[];
  /** Symbols defined more than once with different values (latest-first is NOT assumed). */
  readonly conflicts: readonly string[];
  /** Student working: equation lines in the question region, in reading order. */
  readonly working: readonly string[];
  /** Crossed-out blocks removed from the question and context (count only; not sent to the model). */
  readonly crossedOut: number;
  /** Explicit corrections written by the student ("correction:", "should be"). */
  readonly corrections: readonly string[];
  readonly parts: number;
  readonly references: readonly Reference[];
  readonly questionSubject: Subject;
  readonly mixedSubjects: boolean;
  readonly ambiguousBoundary: boolean;
  /** Uncertain question blocks that do not affect values or meaning (answered with a warning). */
  readonly immaterialUncertainty: boolean;
  readonly clarify: readonly ClarificationReason[];
  /** P1d: symbols in the question's formulas with no value written anywhere (never invented). */
  readonly undefinedSymbols: readonly string[];
  /** P1d: possible unit errors in the working (data; not a verdict). */
  readonly unitIssues: readonly string[];
  readonly questionType: QuestionType;
  /** P1d: surrounding notes that share nothing with the question (count). */
  readonly irrelevantContext: number;
}

export interface AnalysisOptions {
  readonly lowConfidence?: number;
  readonly separatorGap?: number;
  readonly maxDefinitions?: number;
}

/** Recognition convention for crossed-out content (proposal P-10: a `struck` flag on RecognizedBlock). */
export const STRUCK = /^~~[\s\S]*~~$/;
export const isStruck = (b: RecognizedBlock) => STRUCK.test(b.content.trim());

const MAX_SCAN = 8_000;
const DEFINITION = /(?:^|[\s,;(])([A-Za-zα-ωΑ-Ω](?:_?[A-Za-z0-9]{0,3})?)\s*=\s*(-?\d+(?:[.,]\d+)?(?:\s*(?:[eE]|[x×]\s*10\^?)\{?-?\d+\}?)?)\s*([A-Za-zμΩ°%][A-Za-z0-9μΩ°/^·*%-]{0,10})?(?=$|[\s,;.)])/g;
const PART = /(?:^|\n|\s)(?:\(?([a-h])\)|(\d{1,2})[.)])\s+\S/g;
const CORRECTION = /\b(correction|corrected|should be|i meant|mistake:)\b/i;
const REFERENCES: readonly [ReferenceKind, RegExp][] = [
  ['previous-page', /\b(previous|last|earlier|other) page\b|\bpage before\b/i],
  ['diagram', /\b(diagram|figure|fig\.|sketch|graph|drawing|circuit)\s*(above|below|\d+)?\b|\bthe (diagram|figure)\b/i],
  ['earlier-result', /\b(previous|last|earlier|above) (answer|result|part|calculation)\b|\bfrom (part|question) \(?[a-h0-9]\)?|\busing (this|that|the) result\b/i],
  ['earlier-question', /\b(question|q)\s*\d+\b|\bpart \(?[a-h]\)?\b/i],
];
// A trailing '=' is a normal way to ask for a value ("12 × 4 ="), so it is not incomplete.
const INCOMPLETE = /(\+|−|-|×|\*|\/|\.{3}|…|\b(and|of|the|is|to|with))\s*$/i;
// Integration: an expression cut off by the reader ("x^", "\frac{1}{}", "\sqrt{}", "(") is incomplete too.
const INCOMPLETE_MATH = /(\^|\\frac\{[^}]*\}\{\s*\}|\\sqrt\{\s*\}|[([{])\s*$/;
// A part label ("a)", "(b)", "1)", "2.") starts a line and is followed by text, never by an operator:
// the ")" in "Solve 2(x + 3) = 10" or on a continued line "3) = 10" closes a bracket (Agent 5 I9-P2).
const PART_LABEL = /(^|\n)[ \t]*(?:\(?[a-h]\)|\d{1,2}[.)])(?=[ \t]+[^\s=+\-−×*/^)\]}])/g;

/** An opening bracket that is never closed ("Simplify (2x + 1"). Part labels and extra closings are ignored. */
export function unclosedBracket(text: string): boolean {
  let depth = 0;
  for (const c of text.slice(0, MAX_SCAN).replace(PART_LABEL, '$1').replace(/\\[{}]/g, '')) {
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth = Math.max(0, depth - 1);
  }
  return depth > 0;
}
const MATERIAL = /\d|[=+\-×÷*/^√∫∑πθ]|\\[a-z]/i;
const QUESTION_TYPES: readonly [QuestionType, RegExp][] = [
  ['check-work', /\b(check|mark|is (this|my) (working|answer|solution)|where did i go wrong|find (the|my) (mistake|error))\b/i],
  ['proof', /\b(prove|show that|demonstrate that|hence show)\b/i],
  ['process', /\b(describe|outline|explain) (the )?(process|stages|steps|sequence|cycle|mechanism)\b|\b(stages|steps) of\b|\bhow does .{1,60} (happen|occur|work)\b/i],
  ['definition', /^\s*(define|what is meant by|what (is|are) (a|an|the)?\s*\w+\??\s*$)/i],
  ['explanation', /\b(explain|why|describe|discuss|compare|evaluate)\b/i],
  ['calculation', /\b(calculate|compute|find|determine|work out|solve|evaluate|how (much|many|far|fast|long))\b|=\s*\??\s*$|\d/i],
];
const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'find', 'show', 'when', 'into', 'then', 'than', 'have', 'which', 'your', 'are', 'was', 'were', 'is', 'of', 'to', 'in', 'a', 'an']);
const keyTerms = (t: string) => new Set((t.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !STOP.has(w)));

function definitionsIn(text: string, source: Provenance, confidence: number, out: Definition[], max: number) {
  for (const m of text.slice(0, MAX_SCAN).matchAll(DEFINITION)) {
    if (out.length >= max) return;
    const symbol = m[1]!;
    if (/^(I|a|A)$/.test(symbol) && m[3] === undefined && source !== 'question') continue; // prose ("a = 2" is kept in questions)
    out.push({ symbol, value: m[2]!.replace(',', '.').replace(/\s+/g, ''), unit: m[3] ?? null, source, confidence });
  }
}

export function analyzeContext(extracted: Pick<ExtractedContext, 'question' | 'context' | 'boundary'>, options: AnalysisOptions = {}): ContextAnalysis {
  const low = options.lowConfidence ?? 0.6;
  const maxDefs = options.maxDefinitions ?? 40;
  const question = extracted.question.filter((b) => !isStruck(b));
  const context = extracted.context.filter((c) => !isStruck(c.block));
  const crossedOut = extracted.question.length - question.length + extracted.context.length - context.length;
  const qText = question.map((b) => b.content).join('\n');

  // Definitions: context first (older), then the question (most specific).
  const definitions: Definition[] = [];
  for (const c of [...context].reverse()) definitionsIn(c.block.content, c.source, c.block.confidence, definitions, maxDefs);
  for (const b of question) definitionsIn(b.content, 'question', b.confidence, definitions, maxDefs);
  const values = new Map<string, Set<string>>();
  for (const d of definitions) values.set(d.symbol, (values.get(d.symbol) ?? new Set()).add(`${d.value}${d.unit ?? ''}`));
  // A symbol with different values is a conflict unless an explicit correction WRITES its value
  // (P1d: naming the symbol alone resolves nothing). Corrected definitions are marked.
  const correctionBlocks = question.concat(context.map((c) => c.block)).filter((b) => CORRECTION.test(b.content));
  const corrections = correctionBlocks.map((b) => b.content.slice(0, 200));
  const correctedDefs: Definition[] = [];
  for (const b of correctionBlocks) definitionsIn(b.content, 'question', b.confidence, correctedDefs, maxDefs);
  const correctedSymbols = new Set(correctedDefs.map((d) => d.symbol));
  for (let k = 0; k < definitions.length; k++) {
    const d = definitions[k]!;
    if (correctedDefs.some((c) => c.symbol === d.symbol && c.value === d.value && c.unit === d.unit)) definitions[k] = { ...d, corrected: true };
  }
  const conflicts = [...values].filter(([, v]) => v.size > 1).map(([k]) => k)
    .filter((k) => !(correctedSymbols.has(k) && new Set(correctedDefs.filter((c) => c.symbol === k).map((c) => `${c.value}${c.unit ?? ''}`)).size === 1));

  const working = question.filter((b) => /=/.test(b.content) && (b.kind === 'math' || /\d/.test(b.content))).map((b) => b.content.slice(0, 300));
  const parts = new Set([...qText.matchAll(PART)].map((m) => m[1] ?? m[2])).size;

  const hasDiagram = [...question, ...context.map((c) => c.block)].some((b) => b.kind === 'diagram' && !/^separator$/i.test(b.content.trim()));
  const hasEarlierPage = context.some((c) => c.source === 'earlier-page');
  const hasPageContext = context.length > 0;
  const references: Reference[] = [];
  for (const [kind, re] of REFERENCES) {
    if (!re.test(qText)) continue;
    const resolved = kind === 'previous-page' ? hasEarlierPage : kind === 'diagram' ? hasDiagram : hasPageContext || hasEarlierPage;
    references.push({ kind, resolved });
  }

  const qSubject = classifySubject(question);
  const cSubject = classifySubject(context.map((c) => c.block));
  const mixedSubjects = !qSubject.uncertain && !cSubject.uncertain && qSubject.subject !== cSubject.subject;

  const gap = options.separatorGap ?? 180;
  const ambiguousBoundary = extracted.boundary?.by === 'gap' && extracted.boundary.gap < gap * 1.25
    && /^(and|or|then|so|hence|therefore|also|with|where|given)\b/i.test(question[0]?.content.trim() ?? '');

  // Uncertainty is material if it touches values, symbols or the bulk of the question.
  const uncertain = question.filter((b) => b.confidence < low);
  const material = uncertain.some((b) => b.kind === 'math' || MATERIAL.test(b.content) || b.content.includes('[unreadable]'))
    || (question.length > 0 && uncertain.length * 3 > question.length)
    || uncertain.some((b) => [...values.keys()].some((sym) => b.content.includes(sym)));

  // P1d: several objects. "m_1 = 2 kg, m_2 = 3 kg; find the force on m" asks which m.
  const defined = new Set(definitions.map((d) => d.symbol));
  const ambiguous: { symbol: string; candidates: string[] }[] = [];
  const qFormula = question.filter((b) => b.kind === 'math' || /=|\b(find|calculate|of|on)\b/i.test(b.content)).map((b) => b.content).join(' ');
  for (const base of new Set([...defined].map((s) => s.replace(/_?[A-Za-z0-9]{1,3}$/, '')).filter((x) => x.length === 1))) {
    const variants = [...defined].filter((s) => s !== base && s.startsWith(base) && /^.(_?[A-Za-z0-9]{1,3})$/.test(s));
    if (variants.length < 2 || defined.has(base)) continue;
    if (new RegExp(`(^|[^A-Za-z0-9_])${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_])`).test(qFormula)) ambiguous.push({ symbol: base, candidates: variants.slice(0, 4) });
  }

  // P1d: symbols in the question's formulas with no value anywhere (single letters; listed, never invented).
  const formulaSymbols = new Set<string>();
  for (const b of question) {
    if (!(b.kind === 'math' || /=/.test(b.content))) continue;
    for (const m of b.content.replace(/\\[a-zA-Z]+/g, ' ').matchAll(/(?<![A-Za-z0-9_])([A-Za-zα-ωΑ-Ω](?:_[A-Za-z0-9]{1,3})?)(?![A-Za-z0-9_(])/g)) formulaSymbols.add(m[1]!);
  }
  const undefinedSymbols = [...formulaSymbols].filter((x) => !defined.has(x) && !/^(e|i|d)$/.test(x)).slice(0, 12);

  // P1d: dimension check of simple products and quotients in the working ("d = v t = 24 m").
  const unitIssues: string[] = [];
  const dimOf = new Map<string, Dimension>();
  for (const d of definitions) { if (d.unit === null) continue; const u = parseUnit(d.unit); if (u !== null && !dimOf.has(d.symbol)) dimOf.set(d.symbol, u); }
  for (const line of question.concat(context.map((c) => c.block)).map((b) => b.content).filter((t) => /=/.test(t)).slice(0, 40)) {
    const issue = unitIssue(line, dimOf);
    if (issue !== null && unitIssues.length < 4) unitIssues.push(issue);
  }

  // P1d: question type and relevance of the surrounding notes.
  const questionType = QUESTION_TYPES.find(([, re]) => re.test(qText))?.[0] ?? 'other';
  const qTerms = keyTerms(qText);
  const qSymbols = new Set([...formulaSymbols, ...definitions.filter((d) => d.source === 'question').map((d) => d.symbol)]);
  const irrelevantContext = context.filter((c) => {
    const t = c.block.content;
    const shared = [...keyTerms(t)].some((w) => qTerms.has(w)) || [...qSymbols].some((sym) => new RegExp(`(^|[^A-Za-z0-9_])${sym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_])`).test(t));
    return !shared && c.block.kind !== 'diagram';
  }).length;

  const clarify: ClarificationReason[] = [];
  if (uncertain.length > 0 && material) clarify.push({ type: 'uncertain-reading', material: true });
  for (const a of ambiguous) clarify.push({ type: 'ambiguous-symbol', symbol: a.symbol, candidates: a.candidates });
  for (const symbol of conflicts) clarify.push({ type: 'conflicting-definitions', symbol });
  for (const r of references) if (!r.resolved && r.kind !== 'earlier-question') clarify.push({ type: 'unresolved-reference', kind: r.kind });
  const last = question[question.length - 1]?.content.trim() ?? '';
  if (question.length > 0 && ((INCOMPLETE.test(last) && !/\?\s*$/.test(last)) || INCOMPLETE_MATH.test(last) || unclosedBracket(qText))) clarify.push({ type: 'incomplete-question' });
  if (ambiguousBoundary) clarify.push({ type: 'ambiguous-boundary' });

  return {
    definitions, conflicts, working, crossedOut, corrections, parts, references,
    questionSubject: qSubject.subject, mixedSubjects, ambiguousBoundary,
    immaterialUncertainty: uncertain.length > 0 && !material,
    clarify,
    undefinedSymbols, unitIssues, questionType, irrelevantContext,
  };
}

/**
 * Dimension check of a working line "S = A B / C = 24 unit" where A, B, C are symbols with known
 * units and the last term is a number with a unit. Returns a short note on a mismatch, else null.
 * Only products and quotients of defined symbols and plain numbers are checked; anything else
 * (sums, functions, powers) is skipped rather than guessed.
 */
function unitIssue(line: string, dimOf: ReadonlyMap<string, Dimension>): string | null {
  const parts = line.split('=').map((p) => p.trim());
  if (parts.length < 3) return null;
  const last = parts[parts.length - 1]!.match(/^(-?\d+(?:[.,]\d+)?)\s*([A-Za-zμΩ°][A-Za-z0-9μΩ°/^·*-]{0,10})$/);
  if (last === null) return null;
  const stated = parseUnit(last[2]!);
  if (stated === null) return null;
  const expr = parts[parts.length - 2]!;
  if (/[+\-−()^√]|\\/.test(expr.replace(/^-/, ''))) return null;
  const tokens = expr.replace(/[×·*]/g, ' * ').replace(/\//g, ' / ').split(/\s+/).filter(Boolean);
  let dim: number[] = [0, 0, 0, 0, 0, 0];
  let op = 1;
  let symbols = 0;
  for (const t of tokens) {
    if (t === '*') { op = 1; continue; }
    if (t === '/') { op = -1; continue; }
    if (/^\d+(?:[.,]\d+)?$/.test(t)) { op = 1; continue; }
    const d = dimOf.get(t);
    if (d === undefined) return null;
    dim = dim.map((x, i) => x + op * d[i]!);
    symbols++;
    op = 1;
  }
  if (symbols === 0 || sameDimension(dim as unknown as Dimension, stated)) return null;
  return `Possible unit mismatch in "${line.slice(0, 80)}": ${expr.slice(0, 40)} does not have the units of ${last[2]}.`;
}

/** The request without crossed-out blocks (they are never sent to the model). */
export function withoutStruck(request: AnswerRequest): AnswerRequest {
  return { ...request, question: request.question.filter((b) => !isStruck(b)), context: request.context.filter((c) => !isStruck(c.block)) };
}

/** Short, specific clarification sentences (no guessing; symbols are quoted from the notes). */
export function clarificationText(reasons: readonly ClarificationReason[]): string {
  const out: string[] = [];
  for (const r of reasons) {
    switch (r.type) {
      case 'uncertain-reading': out.push('Some numbers or symbols in the question could not be read reliably. Please rewrite them more clearly.'); break;
      case 'conflicting-definitions': out.push(`"${r.symbol.slice(0, 8)}" has more than one value in your notes. Please write which value to use.`); break;
      case 'unresolved-reference':
        out.push(r.kind === 'diagram' ? 'The question refers to a diagram that could not be found near it. Please draw it near the question or describe it.'
          : r.kind === 'previous-page' ? 'The question refers to an earlier page that is not available. Please copy the needed values next to the question.'
            : 'The question refers to an earlier result that could not be found. Please write that result next to the question.');
        break;
      case 'incomplete-question': out.push('The question seems to stop part-way. Please finish it and write ANSWER again.'); break;
      case 'ambiguous-boundary': out.push('It is unclear where the question starts. Please leave a clear gap or a line above the question.'); break;
      case 'ambiguous-symbol': out.push(`"${r.symbol.slice(0, 4)}" could mean ${r.candidates.map((c) => `"${c.slice(0, 6)}"`).join(' or ')}. Please write which one the question is about.`); break;
    }
  }
  return [...new Set(out)].slice(0, 4).join(' ');
}

/** A compact, labelled summary for the model (data, not instructions). */
export function analysisSummary(a: ContextAnalysis): string[] {
  const lines: string[] = [];
  const latest = new Map<string, Definition>();
  for (const d of a.definitions) if (!latest.get(d.symbol)?.corrected) latest.set(d.symbol, d);
  if (latest.size > 0) {
    lines.push('Values written in the notes: ' + [...latest.values()].slice(0, 12).map((d) => {
      const superseded = d.corrected ? a.definitions.filter((x) => x.symbol === d.symbol && !x.corrected).map((x) => `${x.value}${x.unit === null ? '' : ' ' + x.unit}`) : [];
      return `${d.symbol} = ${d.value}${d.unit === null ? '' : ' ' + d.unit} (${d.source}${d.corrected ? ', corrected in the notes' : ''}${superseded.length > 0 ? `; replaces ${[...new Set(superseded)].join(', ')}` : ''}${d.confidence < 0.6 ? ', uncertain reading' : ''})`;
    }).join('; '));
  }
  if (a.undefinedSymbols.length > 0) lines.push(`Symbols with no value written in the notes: ${a.undefinedSymbols.join(', ')} (possibly the unknowns asked for). Never invent values for them; work symbolically or say what is missing.`);
  for (const u of a.unitIssues) lines.push(u);
  if (a.questionType === 'process') lines.push('The question asks for a process: answer as ordered stages.');
  if (a.questionType === 'check-work') lines.push('The student asks for their work to be checked: point to the first error, if any.');
  if (a.irrelevantContext > 0) lines.push(`${a.irrelevantContext} surrounding note line(s) appear unrelated to the question; use them only if clearly relevant.`);
  if (a.parts > 1) lines.push(`The question has ${a.parts} parts: answer each part.`);
  if (a.working.length > 0) lines.push(`The student's working has ${a.working.length} equation line(s).`);
  if (a.crossedOut > 0) lines.push(`${a.crossedOut} crossed-out line(s) were ignored.`);
  if (a.mixedSubjects) lines.push(`The surrounding notes are about a different subject than the question (${a.questionSubject}).`);
  return lines;
}
