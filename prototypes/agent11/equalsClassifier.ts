// EXPERIMENTAL — Agent 11 isolated research prototype for F12 (equals-sign detection).
// NOT production code. Synthetic lines only. Agent 2 owns activation; Agent 3 owns solving.
//
// Separates three responsibilities that must never be merged:
//   1. RECOGNIZE an "=" as mathematical content           -> classifyLine().hasEquals
//   2. RECOGNIZE a complete expression awaiting a result   -> classifyLine().category
//   3. AUTHORIZE the AI to compute it                      -> decideEqualsAssistance()
// Under the current policy (autoEqualsSign=false; ANSWER authoritative) step 3 is granted only
// through an explicit ANSWER activation that already exists; an "=" alone never activates anything.

import { fail } from './common.ts';
import { parseExpression } from './expression.ts';

export type EqualsCategory =
  | 'no-equals'              // no "=" at all
  | 'trailing-complete'      // "3 + 4 =", "\frac{1}{2} + \frac{1}{3} =": complete LHS, empty RHS
  | 'trailing-incomplete'    // "3 + =", "(2 + 5 =": LHS cannot be read as a complete expression
  | 'assignment'             // "m = 5 kg", "F = ma": a definition (F14), not a request
  | 'equation'               // "2x + 3 = 7": relation with content on both sides
  | 'intermediate-step'      // "= 4 + 3" continuation line inside worked steps
  | 'chain'                  // "2 + 3 = 5 = 10/2": several "=" on one line
  | 'query'                  // "x = ?": an explicit unknown marker
  | 'ambiguous';             // low confidence, or a stroke that may not be an "=" at all

export interface EqualsLine {
  readonly content: string;      // UNTRUSTED recognized text or LaTeX
  readonly confidence: number;   // overall line confidence
  /** Optional recognizer alternatives for the "=" glyph (e.g. "-" or "≈"), per Agent 8 uncertainty fields. */
  readonly equalsAlternatives?: readonly string[];
}

export interface EqualsClassification {
  readonly hasEquals: boolean;
  readonly category: EqualsCategory;
  readonly lhs: string | null;
  readonly rhs: string | null;
  readonly reasons: readonly string[];
  /** Always false: classification is not authorization. */
  readonly activates: false;
}

export const EQUALS_CONFIDENCE_THRESHOLD = 0.85; // conservative: below this the line is 'ambiguous'
const MAX_LINE = 300;

export function classifyLine(line: EqualsLine): EqualsClassification {
  if (typeof line.content !== 'string') fail('INVALID_INPUT', 'content must be a string');
  const reasons: string[] = [];
  const text = line.content.replace(/\\[,;!]|\\quad/g, ' ').trim();
  const base = { lhs: null, rhs: null, activates: false as const };
  if (text.length > MAX_LINE) return { ...base, hasEquals: text.includes('='), category: 'ambiguous', reasons: ['line too long for the prototype bound'] };
  const count = (text.match(/=/g) ?? []).length;
  if (count === 0) return { ...base, hasEquals: false, category: 'no-equals', reasons: [] };
  if (!(line.confidence >= EQUALS_CONFIDENCE_THRESHOLD)) reasons.push(`line confidence ${line.confidence} below ${EQUALS_CONFIDENCE_THRESHOLD}`);
  if ((line.equalsAlternatives ?? []).some((a) => a !== '=')) reasons.push('recognizer offered a non-"=" alternative for the glyph');
  if (reasons.length > 0) return { ...base, hasEquals: true, category: 'ambiguous', reasons };
  if (/[<>≤≥≠≈]|\\(leq|geq|neq|approx)/.test(text)) return { ...base, hasEquals: true, category: 'equation', reasons: ['relation symbol other than "=" present'] };
  if (count > 1) return { ...base, hasEquals: true, category: 'chain', reasons: ['several "=" on one line'] };
  const [lhsRaw, rhsRaw] = text.split('=') as [string, string];
  const lhs = lhsRaw.trim(), rhs = rhsRaw.trim();
  if (lhs === '') return { ...base, hasEquals: true, category: 'intermediate-step', lhs: null, rhs, reasons: ['line starts with "=": continuation of earlier work'] };
  if (rhs === '?' ) return { ...base, hasEquals: true, category: 'query', lhs, rhs, reasons: [] };
  const lhsIsSymbol = /^([A-Za-z](?:_[A-Za-z0-9]+)?|\\?[A-Za-z]+)$/.test(lhs) && !/^\d/.test(lhs);
  if (rhs === '') {
    try {
      parseExpression(lhs);
      if (lhsIsSymbol) return { ...base, hasEquals: true, category: 'query', lhs, rhs, reasons: ['single symbol before "=": asks for its value'] };
      return { ...base, hasEquals: true, category: 'trailing-complete', lhs, rhs, reasons: [] };
    } catch (e) {
      return { ...base, hasEquals: true, category: 'trailing-incomplete', lhs, rhs, reasons: [e instanceof Error ? e.message : 'incomplete'] };
    }
  }
  if (lhsIsSymbol) return { ...base, hasEquals: true, category: 'assignment', lhs, rhs, reasons: [] };
  return { ...base, hasEquals: true, category: 'equation', lhs, rhs, reasons: [] };
}

/** Policy inputs for step 3 (authorization). Every field is required: nothing defaults to "allowed". */
export interface EqualsPolicyContext {
  /** An ANSWER activation event already accepted by Agent 2's engine for this region. */
  readonly explicitAnswerActivation: boolean;
  /** PREFERENCES smartMath.autoEqualsSign (default false). */
  readonly autoEqualsEnabled: boolean;
  /** Separate owner approval of F12 automatic mode (does not exist today). */
  readonly ownerApprovedAutomaticMode: boolean;
  readonly locked: boolean;
  readonly examMode: boolean;
  readonly recognitionComplete: boolean;
  readonly ledgerKeyReserved: boolean;
}

export type EqualsDecision =
  | { readonly assist: true; readonly via: 'answer-command' | 'opt-in-automatic' }
  | { readonly assist: false; readonly reasons: readonly string[] };

export function decideEqualsAssistance(c: EqualsClassification, p: EqualsPolicyContext): EqualsDecision {
  const reasons: string[] = [];
  if (p.locked) reasons.push('AI is locked');
  if (p.examMode) reasons.push('exam restrictions active');
  if (!p.recognitionComplete) reasons.push('recognition coverage incomplete');
  if (!p.ledgerKeyReserved) reasons.push('no ledger reservation');
  if (c.category === 'ambiguous' || c.category === 'trailing-incomplete') reasons.push(`line is ${c.category}`);
  if (p.explicitAnswerActivation) {
    return reasons.length > 0 ? { assist: false, reasons } : { assist: true, via: 'answer-command' };
  }
  // Without ANSWER: only a separately approved, opt-in automatic mode could ever qualify, and
  // only for a trailing-complete expression. The current policy never reaches this branch's success.
  if (!(p.autoEqualsEnabled && p.ownerApprovedAutomaticMode)) reasons.push('automatic equals-sign assistance is disabled; ANSWER is required');
  if (c.category !== 'trailing-complete') reasons.push(`category ${c.category} is never eligible for automatic assistance`);
  return reasons.length > 0 ? { assist: false, reasons } : { assist: true, via: 'opt-in-automatic' };
}

export const CURRENT_EQUALS_POLICY = Object.freeze({ autoEqualsEnabled: false, ownerApprovedAutomaticMode: false });
