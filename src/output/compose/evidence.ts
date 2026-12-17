// Evidence labels (P1d, section G): what a reader may rely on, per section.
//
// The shared contract tags a section only as 'engine', 'course-material' or
// 'general-knowledge', with one document-level `verified` flag. Before P1d every
// engine section was labelled "Verified by the calculation engine", even when
// the solver reported verified: false, its own check failed, or it returned no
// result. This adapter derives a precise label from what the solver actually
// returned, without changing the contract:
//
//   engine-verified    the document is verified and no check failed
//   engine-unverified  calculated by deterministic rules, but not verified
//   check-failed       a verification in the document did not pass (never "confirmed")
//   no-result          unsupported or needs clarification: nothing was invented
//   undefined-result   the operation is undefined (no value is shown as an answer)
//   curated            a deterministic solver's curated reference (not AI, not verified)
//   course-material / general-knowledge / standard-hint   as before
//
// Headings recognized here are Agent 3's published renderer headings; anything
// else from the engine falls back to engine-verified / engine-unverified on the
// document flag. Model sections are always 'general-knowledge' with a role prefix
// (ai/response.ts), so they cannot claim any engine or curated label.
import type { AnswerDocument, AnswerSection } from '../../contracts/index.ts';

export type EvidenceKind =
  | 'engine-verified' | 'engine-unverified' | 'check-failed' | 'no-result' | 'undefined-result'
  | 'curated' | 'course-material' | 'general-knowledge' | 'standard-hint';

export interface Evidence {
  readonly kind: EvidenceKind;
  readonly label: string;
  /** The section states rounded or approximate values (labelled, never hidden). */
  readonly approximate: boolean;
}

/** Heading prefix the chatbot gives a solver's curated (non-AI) reference sections. */
export const CURATED_HEADING = 'Reference (curated)';
const STANDARD_HINT = 'Hint (standard)';

export const EVIDENCE_LABELS: Readonly<Record<EvidenceKind, string>> = {
  'engine-verified': 'Verified by the calculation engine',
  'engine-unverified': 'Calculated by the engine\'s rules; not verified',
  'check-failed': 'The engine\'s check did NOT pass: this result is not confirmed',
  'no-result': 'Calculation engine: no result (nothing was invented)',
  'undefined-result': 'Calculation engine: undefined (no value exists)',
  'curated': 'Curated reference (not AI-generated, not your course material, not verified)',
  'course-material': 'From your course material',
  'general-knowledge': 'General knowledge (AI-generated, not verified)',
  'standard-hint': 'Standard study hint (the same for every question of this kind)',
};

const NO_RESULT = /^(Not supported|Needs clarification)\b/;
const UNDEFINED = /^Undefined\b/;
const VERIFICATION = /^Verification\b/;
const APPROXIMATE = /≈|\bApproximately\b|\bapprox(?:imate(?:ly)?)?\b|\brounded\b|\b\d+ s\.?f\.?\b|significant figures/i;

/** True when a verification section in the document reports a failed check. */
export function hasFailedCheck(sections: readonly AnswerSection[]): boolean {
  return sections.some((s) => s.source === 'engine' && VERIFICATION.test(s.heading) && s.text.split(/\r?\n/).some(failedLine));
}
/**
 * P1e (Agent 6 S6-G14): ANY line of a verification section that reports a failure, with any of the
 * usual markers (✗ ✘ × ❌, "FAILED", "check failed", "does not hold", "≠" after a check), withdraws
 * "verified". Failing closed: a misread line costs the strong label, never grants it.
 */
function failedLine(line: string): boolean {
  const t = line.trim();
  if (t.length === 0) return false;
  if (/^[✗✘×❌✕]/.test(t)) return true;
  if (/^✓/.test(t)) return /\b(?:check\s+)?failed\b/i.test(t);
  return /\bfail(?:ed|s|ure)?\b|\bdoes\s+not\s+(?:hold|satisfy|check)\b|≠/i.test(t);
}

export interface EvidenceContext { readonly verified: boolean; readonly failedCheck: boolean }

export function evidenceContext(doc: Pick<AnswerDocument, 'sections' | 'verified'>): EvidenceContext {
  const failedCheck = hasFailedCheck(doc.sections);
  return { verified: doc.verified && !failedCheck, failedCheck };
}

export function sectionEvidence(s: AnswerSection, ctx: EvidenceContext): Evidence {
  const approximate = APPROXIMATE.test(s.text) || (s.latex ?? []).some((l) => /\\approx|≈/.test(l));
  const kind = kindOf(s, ctx);
  const base = EVIDENCE_LABELS[kind];
  const label = approximate && (kind === 'engine-verified' || kind === 'engine-unverified') ? `${base} · includes rounded or approximate values` : base;
  return { kind, label, approximate };
}

function kindOf(s: AnswerSection, ctx: EvidenceContext): EvidenceKind {
  if (s.heading.startsWith(STANDARD_HINT)) return 'standard-hint';
  if (s.source === 'course-material') return 'course-material';
  if (s.source === 'general-knowledge') return s.heading.startsWith(CURATED_HEADING) ? 'curated' : 'general-knowledge';
  // Engine sections.
  if (NO_RESULT.test(s.heading)) return 'no-result';
  if (UNDEFINED.test(s.heading)) return 'undefined-result';
  if (ctx.failedCheck) return 'check-failed';
  return ctx.verified ? 'engine-verified' : 'engine-unverified';
}
