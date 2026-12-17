// Agent 3: structured verification evidence (Batch 3 section F; Agent 6 S6-F15; Agent 5 I4 P5).
// Every result gets a machine-readable category, a label in Agent 5's P5 vocabulary (plus one
// proposed value, 'verified-checked'), the checks that ran, their tolerances and assumptions,
// and the uncertainty that remains. `verified` is true only for an exact result or one whose
// independent check ran and agreed; approximations, numerical evidence, rule-based domain
// outcomes, curated knowledge, suspected findings and failed checks are never "verified".
// Pure function of the result; nothing is recomputed here.
import type { ErrorFinding, ScientificResult } from './result.ts';

/**
 * A finding matched on wording alone: a statement in the curated misconception or terminology
 * lists. Nothing was computed, so it is suspected, not proven. A misconception found by comparing
 * the student's value with the engine's calculation (a recognised wrong path, such as 70 N for
 * 30 N east plus 40 N north) is a proven mistake whose stated cause is the likely part.
 */
export const wordingOnly = (f: Pick<ErrorFinding, 'kind'>, r: Pick<ScientificResult, 'provenance'>): boolean =>
  (f.kind === 'misconception' || f.kind === 'terminology') && r.provenance !== 'deterministic-engine';

export type EvidenceCategory =
  | 'exact'               // exact symbolic/rational result, confirmed by an independent exact check
  | 'checked'             // numerical result confirmed by an independent relationship (physics substitution, Kirchhoff, …)
  | 'approximate'         // a rounded decimal value; the check confirms the approximation only
  | 'numerical-evidence'  // sampled agreement only (identity tests): evidence, not proof
  | 'rule-based'          // follows deterministically from a stated model (Mendelian inheritance, Hardy–Weinberg)
  | 'domain-undefined'    // the operation is undefined (division by zero, log of a negative number)
  | 'curated'             // stored reference text, not independently verified
  | 'suspected'           // a pattern-matched finding (misconception, terminology)
  | 'failed'              // a check ran and disagreed
  | 'unverified'          // an answer with no independent check
  | 'unsupported';        // refused or ambiguous: no answer

/** Agent 5 I4 P5 labels; 'verified-checked' is an Agent 3 proposal for numeric results with an independent check. */
export type EvidenceLabel = 'verified-exact' | 'verified-symbolic' | 'verified-checked' | 'numerically-consistent' | 'approximate' | 'failed' | 'unverified';

export interface EvidenceCheck {
  /** What was checked. */
  readonly what: string;
  /** The relationship or method used. */
  readonly method: string;
  readonly passed: boolean;
  /** Agent 5 P5 check kind. */
  readonly kind: 'exact-arithmetic' | 'independent-symbolic' | 'numerical-consistency' | 'domain' | 'units' | 'approximate' | 'rule';
  /** Numerical tolerance, when the comparison was not exact. */
  readonly tolerance?: string;
  readonly detail: string;
}

export interface Evidence {
  readonly category: EvidenceCategory;
  readonly label: EvidenceLabel;
  readonly verified: boolean;
  readonly checks: readonly EvidenceCheck[];
  readonly assumptions: readonly string[];
  readonly uncertainty: readonly string[];
}

const NUMERIC = /numerical evidence|sample values|substitution of sample values|central differences|simpson|differentiation of the (result|antiderivative)|floating|partial sums|interval scan|test values/i;
const EXACT = /exact|substitution into|completing the square|expansion of the factors|divisor ×|transpose|recurrence|direct generation|multiplication|entry-by-entry|independent elimination|recomputation$|count check|sum check|all probabilities|relation to combinations|check against the given|perpendicularity|symmetry|length check|range (check|argument)|convergence condition|counterexample|exponent comparison/i;
const RULE_TASKS = /^(punnett-cross|x-linked-cross|hardy-weinberg|dihybrid|monohybrid)/;

export const isVerifiedLabel = (l: EvidenceLabel): boolean => l === 'verified-exact' || l === 'verified-symbolic' || l === 'verified-checked';

function checkKind(method: string, subject: string): EvidenceCheck['kind'] {
  // S6-F22: a floating-point recomputation is a numerical check (with a tolerance), never
  // "exact-arithmetic", even when the result it confirms was computed exactly.
  if (NUMERIC.test(method)) return 'numerical-consistency';
  if (subject === 'physics') return /dimension|unit|conversion/i.test(method) && !/substitution|newton|kirchhoff|recomputed|reconstruct|energy/i.test(method) ? 'units' : 'numerical-consistency';
  if (EXACT.test(method)) return 'exact-arithmetic';
  return 'numerical-consistency';
}

/** The evidence for a result. */
export function evidenceOf(r: ScientificResult): Evidence {
  const assumptions = r.notices.filter((n) => /^Assumption|assum|taken as|is used as|Sign convention/i.test(n)).slice(0, 8);
  const uncertainty: string[] = [];
  const checks: EvidenceCheck[] = [];
  // The answer itself is approximate when it is written with ≈ (an exact answer may carry a decimal beside it).
  const approxAnswer = r.answer !== undefined && /≈/.test(r.answer.text);
  if (r.verification !== undefined) {
    const kind = checkKind(r.verification.method, r.subject);
    checks.push({
      what: r.answer !== undefined ? `the answer (${r.answer.text.slice(0, 80)})` : 'the result',
      method: r.verification.method,
      passed: r.verification.passed,
      kind,
      ...(kind === 'numerical-consistency' || r.subject === 'physics' || /floating/i.test(r.verification.method) ? { tolerance: r.subject === 'physics' ? 'relative residual ≤ 1e-9 before rounding; the shown value is rounded to the stated significant figures' : /floating/i.test(r.verification.method) ? 'floating-point recomputation agrees with the exact value to a relative 1e-9' : 'relative difference ≤ 1e-7 at the sampled points' } : {}),
      detail: r.verification.detail.slice(0, 300),
    });
  }
  if (r.work !== undefined) {
    const certain = r.work.findings.filter((f) => f.confidence === 'certain' && f.kind !== 'misconception' && f.kind !== 'terminology').length;
    checks.push({ what: 'the student work', method: 'line-by-line comparison with exact recomputation', passed: r.work.status === 'correct', kind: r.subject === 'biology' ? 'rule' : 'exact-arithmetic', detail: `${r.work.status}; ${r.work.findings.length} finding(s), ${certain} proven` });
  }
  const done = (category: EvidenceCategory, label: EvidenceLabel): Evidence => Object.freeze({ category, label, verified: isVerifiedLabel(label), checks: Object.freeze(checks), assumptions: Object.freeze(assumptions), uncertainty: Object.freeze(uncertainty) });

  if (r.status === 'unsupported' || r.status === 'ambiguous') { uncertainty.push('No answer was produced.'); return done('unsupported', 'unverified'); }
  if (r.status === 'undefined') {
    checks.push({ what: 'the domain of the operation', method: 'domain rule', passed: true, kind: 'domain', detail: (r.reason ?? 'undefined').slice(0, 200) });
    uncertainty.push('A rule-based domain outcome: the operation is undefined, so there is no value to verify.');
    return done('domain-undefined', 'unverified');
  }
  if (r.verification?.passed === false) { uncertainty.push('The independent check disagreed with the result; treat it as unconfirmed.'); return done('failed', 'failed'); }
  if (r.work !== undefined && r.work.findings.length > 0 && r.work.findings.every((f) => wordingOnly(f, r))) {
    uncertainty.push('Pattern-matched findings: the wording matches a known misconception; the statement was not proven wrong.');
    return done('suspected', 'unverified');
  }
  if (r.work !== undefined && r.work.status === 'unverifiable') { uncertainty.push('Part of the work could not be read or checked.'); return done('unverified', 'unverified'); }
  // S6-F19 (Agent 6 C-S3-5): any failed check withdraws "verified". A mistake in the student's work
  // is a check that ran and disagreed; the engine's own check is still reported as the first check.
  if (r.work !== undefined && r.work.status === 'incorrect') {
    const proven = r.work.findings.some((f) => f.confidence === 'certain' && f.kind !== 'misconception' && f.kind !== 'terminology');
    uncertainty.push(proven
      ? 'The student\'s work failed the check: a mistake was proven by exact recomputation. The engine\'s own answer was checked separately (the first check).'
      : 'The student\'s work does not match the engine\'s result; the stated cause is a best explanation, not proven.');
    return done('failed', proven ? 'failed' : 'unverified');
  }
  if (r.provenance === 'curated-knowledge') {
    uncertainty.push('Curated reference text written for this project at a general secondary-school level; it has not been reviewed by a teacher and matching a stored entry is not independent verification.');
    return done('curated', 'unverified');
  }
  if (r.verification === undefined) { uncertainty.push('No independent check was run.'); return done('unverified', 'unverified'); }
  if (RULE_TASKS.test(r.task)) {
    checks[0] = { ...checks[0]!, kind: 'rule' };
    uncertainty.push('Exact under the stated inheritance model (independent assortment, equal gamete chances, no linkage unless stated); real offspring counts vary by chance.');
    return done('rule-based', 'verified-exact');
  }
  const kind = checks[0]!.kind;
  if (/numerical evidence/i.test(r.verification.method) || /identity/.test(r.task)) {
    uncertainty.push('Numerical evidence at sample points is not a proof.');
    return done('numerical-evidence', 'numerically-consistent');
  }
  if (approxAnswer) {
    uncertainty.push('The value shown is a rounded decimal approximation.');
    return done('approximate', 'approximate');
  }
  if (r.subject === 'physics') {
    uncertainty.push('The value is rounded to the significant figures of the data; it depends on the stated assumptions and on reading each given value correctly.');
    return done('checked', 'verified-checked');
  }
  if (kind === 'numerical-consistency') {
    uncertainty.push('The result was obtained by exact rules, but the independent check compares values at sample points only.');
    return done('checked', 'numerically-consistent');
  }
  return done('exact', 'verified-exact');
}

// ---------- Batch 4 (B): the nine categories of the Batch 4 evidence contract ----------
/**
 * The nine evidence categories named in the Batch 4 authorization, for Agents 2 and 5 to adopt.
 * A pure mapping from existing results: no shared type changes. "symbolic" is reserved for an
 * independent symbolic check; no engine path emits one today, so nothing is mapped to it.
 */
export const CONTRACT_CATEGORIES = Object.freeze(['exact', 'symbolic', 'independent-numerical', 'approximation', 'curated', 'failed', 'undefined', 'unsupported', 'ambiguity'] as const);
export type ContractCategory = (typeof CONTRACT_CATEGORIES)[number];

/**
 * 'unverified' is NOT one of the nine: an answer that was produced but had no independent check
 * (for example graph data) fits none of them honestly, so it is returned as a proposed tenth
 * category for Agent 5 to decide (mapping it to 'unsupported' would claim no answer was given).
 */
export function contractCategory(r: ScientificResult): { readonly category: ContractCategory | 'unverified'; readonly verified: boolean; readonly note: string } {
  const e = evidenceOf(r);
  const out = (category: ContractCategory | 'unverified', note: string) => Object.freeze({ category, verified: category === 'exact' || category === 'symbolic' ? e.verified : category === 'independent-numerical' ? e.label === 'verified-checked' : false, note });
  if (r.status === 'ambiguous') return out('ambiguity', 'The question can be read in more than one way (or lacks data); clarification is needed. No answer was produced.');
  if (r.status === 'unsupported') return out('unsupported', 'The question is outside what the engine supports. No answer was produced.');
  switch (e.category) {
    case 'failed': return out('failed', 'An independent check ran and disagreed; the result must not be shown as verified.');
    case 'domain-undefined': return out('undefined', 'The operation is undefined (for example division by zero); there is no value.');
    case 'curated': case 'suspected': return out('curated', 'Curated reference content or a pattern-matched finding; not independently verified and not teacher-reviewed.');
    case 'approximate': return out('approximation', 'A rounded decimal value; the check confirms the approximation only.');
    case 'numerical-evidence': return out('independent-numerical', 'Numerical agreement at sample points: evidence, not a proof.');
    case 'checked': return out('independent-numerical', e.label === 'verified-checked' ? 'Confirmed by an independent relationship computed in floating point (tolerance stated); not a symbolic proof.' : 'Agreement in floating point at sample points: not a proof.');
    case 'exact': case 'rule-based': return out(e.label === 'verified-symbolic' ? 'symbolic' : 'exact', e.category === 'rule-based' ? 'Exact under the stated model.' : 'Exact result confirmed by an independent exact check.');
    case 'unverified': return out(r.answer !== undefined && /≈/.test(r.answer.text) ? 'approximation' : 'unverified', 'An answer was produced but no independent check ran; it is not verified. (Not one of the nine categories: a proposed tenth, pending Agent 5.)');
    case 'unsupported': return out('unsupported', 'No answer was produced.');
  }
}
