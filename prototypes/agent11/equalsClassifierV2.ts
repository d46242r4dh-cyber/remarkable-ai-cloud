// EXPERIMENTAL — Agent 11 isolated research prototype for F12 v2 (equals detection, F11.2 PART D).
// NOT production code. Synthetic lines only. Extends F11.1 `equalsClassifier.ts` (preserved) with
// comparisons, approximations, chemical equations, scientific notation, crossed-out and repeated
// equals signs. Recognition and authorization stay strictly separate:
//   classifyLineV2()          -> what the line IS (never activates: `activates: false`)
//   decideEqualsAssistanceV2() -> whether anything may happen; ANSWER remains the authorized trigger.
// A future, owner-approved automatic mode would use its own activation kind 'EQUALS' and ledger
// namespace (Agent 5 I5), never ANSWER's. Under the current policy it can never succeed.

import { fail } from './common.ts';
import { type EqualsCategory, classifyLine, EQUALS_CONFIDENCE_THRESHOLD } from './equalsClassifier.ts';

export type EqualsCategoryV2 = EqualsCategory
  | 'comparison'          // x < 3, a ≥ b, x ≠ 0, 3 < 4 <=
  | 'approximation'       // π ≈ 3.14
  | 'chemical-equation'   // 2H2 + O2 → 2H2O, N2 + 3H2 ⇌ 2NH3, 2H2 + O2 = 2H2O
  | 'struck'              // the line or its "=" is crossed out
  | 'repeated-equals';    // "3 + 4 = =", "3 + 4 ==": malformed; never a request

export type Notation = 'scientific-notation' | 'chemical' | 'latex' | 'units' | 'x-as-times';

export interface EqualsLineV2 {
  readonly content: string;                        // UNTRUSTED
  readonly confidence: number;
  readonly equalsAlternatives?: readonly string[]; // recognizer alternatives for the "=" glyph
  readonly struck?: boolean;                       // whole line crossed out
  readonly equalsStruck?: boolean;                 // only the "=" glyph crossed out
  readonly operatorAmbiguity?: boolean;            // Agent 8 class 'operator' ("-" vs "=")
}

export interface EqualsClassificationV2 {
  readonly hasEquals: boolean;
  readonly category: EqualsCategoryV2;
  readonly lhs: string | null;
  readonly rhs: string | null;
  readonly complete: boolean;                      // for chemical equations: both sides present
  readonly notation: readonly Notation[];
  readonly reasons: readonly string[];
  readonly activates: false;
}

const MAX_LINE = 300;
const ARROWS = /→|⟶|⇌|⇄|⟷|<=>|<->|->|\\rightarrow|\\to\b|\\rightleftharpoons/;
const SPECIES = /^\s*\d*\s*(?:\(?[A-Z][a-z]?\d*\)?\d*)+(?:\^?\{?\d*[+-]\}?)?\s*(?:\((?:s|l|g|aq)\))?\s*$/;
const SCI = /\d(?:\.\d+)?\s*(?:×|\\times|\*|·|\bx\b)\s*10\s*\^\s*\{?\s*[-−]?\d+\s*\}?|\d(?:\.\d+)?[eE][+-]?\d+/;

/** With an arrow, any species list counts. `strict` (a plain "="): "A = B" is algebra, not chemistry, so a
 *  digit, a multi-element species or a state symbol is required. */
function isChemicalSide(side: string, strict = false): boolean {
  const terms = side.split(/\s\+\s|\s*\+\s*(?=\d*[A-Z])/).map((t) => t.trim()).filter((t) => t !== '');
  return terms.length > 0 && terms.every((t) => SPECIES.test(t) && /[A-Z]/.test(t)) && (!strict || /[A-Z][a-z]?\d|[A-Z][a-z]?[A-Z]|\d[A-Z]|\((?:s|l|g|aq)\)/.test(side.replace(/\s/g, '')));
}

export function classifyLineV2(line: EqualsLineV2): EqualsClassificationV2 {
  if (typeof line.content !== 'string') fail('INVALID_INPUT', 'content must be a string');
  if (!(typeof line.confidence === 'number' && line.confidence >= 0 && line.confidence <= 1)) fail('INVALID_INPUT', 'confidence must be in [0, 1]');
  const base = { lhs: null, rhs: null, complete: false, activates: false as const };
  const raw = line.content.trim();
  const notation: Notation[] = [];
  if (raw.length > MAX_LINE) return { ...base, hasEquals: raw.includes('='), category: 'ambiguous', notation, reasons: ['line too long for the prototype bound'] };
  const hasEquals = /=|≈|≤|≥|≠/.test(raw);
  if (line.struck === true) return { ...base, hasEquals, category: 'struck', notation, reasons: ['line crossed out by the owner'] };
  if (line.equalsStruck === true) return { ...base, hasEquals, category: 'struck', notation, reasons: ['equals sign crossed out by the owner'] };
  if (/\\[a-zA-Z]+/.test(raw)) notation.push('latex');

  // Chemistry first: arrows, or "=" between species. Never treated as arithmetic.
  const arrow = ARROWS.exec(raw);
  if (arrow !== null || (/=/.test(raw) && !/==/.test(raw) && raw.split('=').length === 2 && isChemicalSide(raw.split('=')[0]!, true))) {
    const sep = arrow !== null ? arrow[0] : '=';
    const [l, r = ''] = raw.split(sep).map((s) => s.trim()) as [string, string?];
    const strict = arrow === null;
    if (isChemicalSide(l, strict) && (r === '' || r === '?' || isChemicalSide(r, strict))) {
      notation.push('chemical');
      const complete = r !== '' && r !== '?';
      return { ...base, hasEquals: true, category: 'chemical-equation', lhs: l, rhs: r, complete, notation, reasons: complete ? ['reaction written in full'] : ['reaction without products: a request only if ANSWER is written'] };
    }
  }

  // Repeated equals: "= =", "==", "=  =" at the end or doubled anywhere.
  if (/=\s*=/.test(raw)) return { ...base, hasEquals: true, category: 'repeated-equals', notation, reasons: ['doubled equals sign: malformed (Agent 3 refuses "= =")'] };

  if (SCI.test(raw)) notation.push('scientific-notation');
  // ASCII arrows that were not chemistry (limits, mappings) must not look like comparisons.
  let text = raw.replace(/<=>|<->|->/g, ' → ');
  if (/(\d)\s*\bx\b\s*10\s*\^/.test(text)) { text = text.replace(/(\d)\s*\bx\b\s*(10\s*\^)/g, '$1*$2'); notation.push('x-as-times'); }
  text = text.replace(/10\s*\^\s*\{\s*([-−]?\d+)\s*\}/g, '10^($1)').replace(/10\s*\^\s*([-−]\d+)/g, '10^($1)').replace(/−/g, '-');

  // Low confidence or operator ambiguity before any further reading.
  const reasons: string[] = [];
  if (!(line.confidence >= EQUALS_CONFIDENCE_THRESHOLD)) reasons.push(`line confidence ${line.confidence} below ${EQUALS_CONFIDENCE_THRESHOLD}`);
  if ((line.equalsAlternatives ?? []).some((a) => a !== '=')) reasons.push('recognizer offered a non-"=" alternative for the glyph');
  if (line.operatorAmbiguity === true && hasEquals) reasons.push('operator ambiguity ("-" vs "=") reported by recognition');
  if (reasons.length > 0 && hasEquals) return { ...base, hasEquals, category: 'ambiguous', notation, reasons };

  if (/≈|\\approx/.test(text)) {
    const [l, r = ''] = text.split(/≈|\\approx/).map((s) => s.trim()) as [string, string?];
    return { ...base, hasEquals: true, category: 'approximation', lhs: l, rhs: r, notation, reasons: r === '' ? ['trailing approximation sign'] : [] };
  }
  if (/<=|>=|[<>≤≥≠]|!=|\\(leq|geq|neq|lt|gt)\b/.test(text)) {
    const parts = text.split(/<=|>=|!=|[<>≤≥≠]|\\(?:leq|geq|neq|lt|gt)\b/).map((s) => (s ?? '').trim());
    return { ...base, hasEquals: true, category: 'comparison', lhs: parts[0] ?? null, rhs: parts[parts.length - 1] ?? null, notation, reasons: ['inequality or comparison: a relation, not a request for a value'] };
  }
  if (/\b(kg|m\/s|N|J|mol|Pa|W|s)\b/.test(text) && /\d/.test(text)) notation.push('units');

  const v1 = classifyLine({ content: text, confidence: line.confidence, ...(line.equalsAlternatives ? { equalsAlternatives: line.equalsAlternatives } : {}) });
  return { ...base, hasEquals: v1.hasEquals, category: v1.category, lhs: v1.lhs, rhs: v1.rhs, notation, reasons: v1.reasons };
}

// ---------------- authorization (separate) ----------------

export interface EqualsPolicyV2 {
  /** An ANSWER activation event already accepted by Agent 2's engine covering this line. */
  readonly explicitAnswerActivation: boolean;
  readonly autoEqualsEnabled: boolean;            // PREFERENCES smartMath.autoEqualsSign (default false)
  readonly ownerApprovedAutomaticMode: boolean;   // separate owner approval (does not exist)
  readonly locked: boolean;
  readonly examMode: boolean;
  readonly lockEpochAtDetection: number;
  readonly lockEpochNow: number;
  readonly recognitionComplete: boolean;
  readonly ledgerKeyReserved: boolean;
}

export type EqualsDecisionV2 =
  | { readonly assist: true; readonly activationKind: 'ANSWER' | 'EQUALS'; readonly ledgerNamespace: 'answer' | 'equals' }
  | { readonly assist: false; readonly reasons: readonly string[] };

/** Categories that are never eligible for *automatic* help, whatever the settings. */
export const NEVER_AUTOMATIC: ReadonlySet<EqualsCategoryV2> = new Set<EqualsCategoryV2>([
  'no-equals', 'trailing-incomplete', 'assignment', 'equation', 'intermediate-step', 'chain', 'query', 'ambiguous',
  'comparison', 'approximation', 'chemical-equation', 'struck', 'repeated-equals',
]);

export function decideEqualsAssistanceV2(c: EqualsClassificationV2, p: EqualsPolicyV2): EqualsDecisionV2 {
  const reasons: string[] = [];
  if (p.locked) reasons.push('AI is locked');
  if (p.examMode) reasons.push('exam restrictions active');
  if (p.lockEpochAtDetection !== p.lockEpochNow) reasons.push('lock epoch changed since detection');
  if (!p.recognitionComplete) reasons.push('recognition coverage incomplete');
  if (!p.ledgerKeyReserved) reasons.push('no ledger reservation');
  if (c.category === 'struck') reasons.push('crossed-out content is never processed');
  if (p.explicitAnswerActivation) {
    // ANSWER is authoritative; the classification only shapes the request (e.g. ambiguous -> clarification).
    if (c.category === 'ambiguous' || c.category === 'trailing-incomplete' || c.category === 'repeated-equals') reasons.push(`line is ${c.category}: ask the owner to clarify`);
    return reasons.length > 0 ? { assist: false, reasons } : { assist: true, activationKind: 'ANSWER', ledgerNamespace: 'answer' };
  }
  if (!(p.autoEqualsEnabled && p.ownerApprovedAutomaticMode)) reasons.push('automatic equals-sign assistance is disabled; ANSWER is required');
  if (NEVER_AUTOMATIC.has(c.category)) reasons.push(`category ${c.category} is never eligible for automatic assistance`);
  return reasons.length > 0 ? { assist: false, reasons } : { assist: true, activationKind: 'EQUALS', ledgerNamespace: 'equals' };
}

export const CURRENT_EQUALS_POLICY_V2 = Object.freeze({ autoEqualsEnabled: false, ownerApprovedAutomaticMode: false });
