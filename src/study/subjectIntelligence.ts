// Subject study intelligence (Agent 4, batch 4 parts D, E, F).
//
// Correctness is never decided here for mathematics or physics calculations: it comes from Agent 3's
// solver (`SolverLearningSignal`, a structural mirror of its proposed LearningSignal, validated
// strictly and failing closed on any unknown version or field value). This module only CLASSIFIES
// authoritative results into learning evidence (error categories, catalogued misconceptions) and
// chooses targeted practice. It is not a solver and computes no answers.
//
//   D  mathematics: workflows per topic, solver-signal → evidence, misconception catalogue and practice
//   E  physics: conceptual vs arithmetic vs unit vs formula-selection errors, unit dimension checks
//      (dimensions of the STATED unit only; values are judged by the solver), graph interpretation
//   F  biology: recall, sequencing and diagram labels are marked against a key; written explanations
//      and comparisons only get PROPOSED marks and always go to human review. Uncertain recall
//      (possible spelling variants, extra wording) goes to review as well.
//
// Free text from a solver or a learner is never stored as a misconception: only catalogue ids are.

import type { Subject } from '../contracts/index.ts';
import type { Curriculum } from './curriculum.ts';
import { invalid, tooMany } from './errors.ts';
import type { ErrorCategory, EvidenceItem } from './masteryProfile.ts';
import { normalizeForCompare, similarity } from './text.ts';

// ---------------------------------------------------------------- Agent 3 signal (structural mirror)

export type SolverErrorKind =
  | 'arithmetic' | 'order-of-operations' | 'sign' | 'algebraic-transformation' | 'one-sided-operation' | 'invalid-operation'
  | 'formula' | 'unit' | 'missing-variable' | 'final-answer' | 'misconception' | 'significant-figures' | 'missing-step'
  | 'domain' | 'terminology' | 'inconsistent-data';

export type SolverOutcome = 'solved' | 'work-correct' | 'work-incorrect' | 'work-unverifiable' | 'explained' | 'not-answered';

export type SolverEvidenceCategory = 'exact' | 'checked' | 'approximate' | 'numerical-evidence' | 'rule-based' | 'domain-undefined' | 'curated' | 'suspected' | 'failed' | 'unverified' | 'unsupported';
export const SOLVER_EVIDENCE_CATEGORIES: readonly SolverEvidenceCategory[] = ['exact', 'checked', 'approximate', 'numerical-evidence', 'rule-based', 'domain-undefined', 'curated', 'suspected', 'failed', 'unverified', 'unsupported'];
/** Categories in which a correct result has been independently confirmed (Agent 3 evidence.ts). */
const CONFIRMING: ReadonlySet<SolverEvidenceCategory> = new Set(['exact', 'checked', 'rule-based']);

/** Version 2 fields (Agent 3 learning.ts @ 81bf1bb, LEARNING_SIGNAL_VERSION = 2). Version 1 fields are unchanged. */
export interface SolverSignalV2Fields {
  readonly prerequisites: readonly string[];
  readonly verifiedResult: boolean;
  readonly practiceTopics: readonly string[];
  readonly hintsAvailable: number;
  readonly confidence: 'high' | 'medium' | 'low';
  readonly limitations: readonly string[];
  readonly evidenceCategory: SolverEvidenceCategory;
  readonly errorClasses: { readonly reasoning: number; readonly calculation: number; readonly terminology: number; readonly misconception: number };
  readonly difficultyBasis: 'rule-based';
  readonly learnerAbility: 'not-measured';
  readonly hintLadder: readonly { readonly level: number; readonly text: string }[];
}

export interface SolverLearningSignal {
  readonly signalVersion: 1 | 2;
  readonly subject: Subject;
  readonly topic: string;
  readonly subtopic?: string;
  readonly difficulty: 'introductory' | 'core' | 'advanced';
  readonly outcome: SolverOutcome;
  readonly misconceptions: readonly { readonly issue: string; readonly confidence: 'certain' | 'likely' }[];
  readonly reasoningErrors: readonly { readonly kind: SolverErrorKind; readonly step: number; readonly confidence: 'certain' | 'likely'; readonly verified: boolean }[];
}

/** How each solver error kind maps to a learning error category (documented, reviewable). */
export const SOLVER_ERROR_CATEGORY: Readonly<Record<SolverErrorKind, ErrorCategory>> = {
  arithmetic: 'calculation', sign: 'calculation', 'significant-figures': 'notation',
  'order-of-operations': 'procedural', 'algebraic-transformation': 'procedural', 'one-sided-operation': 'procedural', 'missing-variable': 'procedural', 'missing-step': 'missing-step',
  'invalid-operation': 'conceptual', misconception: 'conceptual', domain: 'conceptual',
  formula: 'formula-selection', unit: 'unit', terminology: 'terminology',
  'final-answer': 'unknown', 'inconsistent-data': 'unknown',
};

const SUBJECTS: readonly Subject[] = ['mathematics', 'physics', 'biology', 'general'];
const OUTCOMES: readonly SolverOutcome[] = ['solved', 'work-correct', 'work-incorrect', 'work-unverifiable', 'explained', 'not-answered'];
// signalMisconceptions: Agent 3's biology checker reports one per statement, up to 24 (bdbf998).
const LIMITS = { signalErrors: 50, signalMisconceptions: 50, issueChars: 300, response: 2_000, keyTerms: 50, sequence: 20, labels: 30, markPoints: 20 } as const;

/** Validates an Agent 3 learning signal (v1 or v2); throws INVALID_INPUT on anything malformed or forged. */
export function validateSolverSignal(s: unknown): SolverLearningSignal { return validateSignal(s); }

function validateSignal(s: unknown): SolverLearningSignal {
  if (typeof s !== 'object' || s === null) throw invalid('signal');
  const r = s as Record<string, unknown>;
  if (r.signalVersion !== 1 && r.signalVersion !== 2) throw invalid('signal.signalVersion');
  if (!SUBJECTS.includes(r.subject as Subject)) throw invalid('signal.subject');
  if (!OUTCOMES.includes(r.outcome as SolverOutcome)) throw invalid('signal.outcome');
  if (!['introductory', 'core', 'advanced'].includes(r.difficulty as string)) throw invalid('signal.difficulty');
  if (!Array.isArray(r.reasoningErrors) || !Array.isArray(r.misconceptions)) throw invalid('signal.lists');
  if (r.reasoningErrors.length > LIMITS.signalErrors) throw tooMany('signal.reasoningErrors', LIMITS.signalErrors);
  if (r.misconceptions.length > LIMITS.signalMisconceptions) throw tooMany('signal.misconceptions', LIMITS.signalMisconceptions);
  for (const e of r.reasoningErrors as Record<string, unknown>[]) {
    // Batch 4 L: own keys only (no prototype names such as "toString"); the step is a bounded
    // integer because it is written into learner-facing text.
    if (typeof e !== 'object' || e === null || typeof e.kind !== 'string' || !Object.hasOwn(SOLVER_ERROR_CATEGORY, e.kind) || !['certain', 'likely'].includes(e.confidence as string) || typeof e.verified !== 'boolean') throw invalid('signal.reasoningErrors');
    if (!Number.isSafeInteger(e.step) || (e.step as number) < 0 || (e.step as number) > 1_000) throw invalid('signal.reasoningErrors.step');
  }
  for (const m of r.misconceptions as Record<string, unknown>[]) {
    if (typeof m !== 'object' || m === null || typeof m.issue !== 'string' || m.issue.length > LIMITS.issueChars || !['certain', 'likely'].includes(m.confidence as string)) throw invalid('signal.misconceptions');
  }
  if (r.signalVersion === 2) validateV2(r);
  return s as SolverLearningSignal;
}

const strList = (v: unknown, max: number) => Array.isArray(v) && v.length <= max && v.every((x) => typeof x === 'string' && x.length <= LIMITS.issueChars);
const count = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= 1_000;

/**
 * Version 2 checks. A signal that claims to measure the learner (`learnerAbility` other than
 * 'not-measured') or a non-rule-based difficulty is refused: Agent 3 never measures ability, so such
 * a signal is forged or from an incompatible producer.
 */
function validateV2(r: Record<string, unknown>): void {
  if (typeof r.verifiedResult !== 'boolean') throw invalid('signal.verifiedResult');
  if (!strList(r.prerequisites, 30) || !strList(r.practiceTopics, 30) || !strList(r.limitations, 30)) throw invalid('signal.lists');
  if (!count(r.hintsAvailable)) throw invalid('signal.hintsAvailable');
  if (!['high', 'medium', 'low'].includes(r.confidence as string)) throw invalid('signal.confidence');
  if (typeof r.evidenceCategory !== 'string' || !SOLVER_EVIDENCE_CATEGORIES.includes(r.evidenceCategory as SolverEvidenceCategory)) throw invalid('signal.evidenceCategory');
  const ec = r.errorClasses as Record<string, unknown> | null;
  if (typeof ec !== 'object' || ec === null || !['reasoning', 'calculation', 'terminology', 'misconception'].every((k) => count(ec[k]))) throw invalid('signal.errorClasses');
  if (r.difficultyBasis !== 'rule-based') throw invalid('signal.difficultyBasis');
  if (r.learnerAbility !== 'not-measured') throw invalid('signal.learnerAbility');
  if (!Array.isArray(r.hintLadder) || r.hintLadder.length > 10 || !r.hintLadder.every((h) => typeof h === 'object' && h !== null && count((h as Record<string, unknown>).level) && typeof (h as Record<string, unknown>).text === 'string')) throw invalid('signal.hintLadder');
}

// ---------------------------------------------------------------- misconception catalogue

export interface MisconceptionEntry {
  /** Stable id `<topicId>:m<n>`; the only thing ever stored. */
  readonly id: string;
  readonly topicId: string;
  readonly subject: Subject;
  readonly description: string;
  readonly category: ErrorCategory;
}

/** Catalogue built from the curriculum's own (labelled) misconceptions. */
export function misconceptionCatalogue(curriculum: Curriculum): readonly MisconceptionEntry[] {
  const out: MisconceptionEntry[] = [];
  for (const id of [...curriculum.topicIds()].sort()) {
    const info = curriculum.topic(id)!;
    (info.topic.misconceptions ?? []).forEach((description, i) => {
      const unitLike = /\bunit|degrees and radians|different units/i.test(description);
      out.push({ id: `${id}:m${i + 1}`, topicId: id, subject: info.subject, description, category: unitLike ? 'unit' : 'conceptual' });
    });
  }
  return out;
}

/** Matches untrusted misconception text to a catalogue entry of the same topic, or null. */
export function matchMisconception(catalogue: readonly MisconceptionEntry[], topicId: string, issue: string): MisconceptionEntry | null {
  const n = normalizeForCompare(issue.slice(0, LIMITS.issueChars));
  if (n.length < 4) return null;
  let best: { e: MisconceptionEntry; s: number } | null = null;
  for (const e of catalogue) {
    if (e.topicId !== topicId) continue;
    const d = normalizeForCompare(e.description);
    const s = d === n || d.includes(n) || n.includes(d) ? 1 : similarity(d, n);
    if (s >= 0.5 && (best === null || s > best.s)) best = { e, s };
  }
  return best?.e ?? null;
}

export interface SignalEvidence {
  /** null when the signal is not evidence about ability (unverifiable, explained or not answered). */
  readonly evidence: EvidenceItem | null;
  /** Human-review notes (unverifiable work, uncatalogued misconceptions). */
  readonly review: readonly string[];
  /** What was left out and why (non-authoritative errors, "likely" misconceptions). */
  readonly ignored: readonly string[];
  readonly misconception: MisconceptionEntry | null;
  /** Where the evidence came from and how far it can be trusted (batch 5). */
  readonly provenance: SignalProvenance;
}

export interface SignalProvenance {
  readonly source: 'agent-3-solver';
  readonly signalVersion: 1 | 2;
  /** v2 only: the solver's own verification status. */
  readonly evidenceCategory?: SolverEvidenceCategory;
  readonly verifiedResult?: boolean;
  readonly solverConfidence?: 'high' | 'medium' | 'low';
  /** v2 only: the solver's stated limitations and model assumptions, kept with the evidence. */
  readonly limitations: readonly string[];
}

const DIFFICULTY = { introductory: 2, core: 3, advanced: 4 } as const;

/**
 * Agent 3 solver signal → learning evidence. Only verified or certain errors classify the attempt;
 * only certain misconceptions that match the catalogue are recorded (by id). Unknown signal versions
 * and malformed values throw (fail closed).
 */
export function evidenceFromSolverSignal(signalIn: unknown, ctx: { readonly topicId: string; readonly at: string; readonly hintsUsed: number; readonly activity: EvidenceItem['activity']; readonly catalogue: readonly MisconceptionEntry[] }): SignalEvidence {
  const s = validateSignal(signalIn);
  const v2 = s.signalVersion === 2 ? (s as unknown as SolverSignalV2Fields) : null;
  const provenance: SignalProvenance = {
    source: 'agent-3-solver', signalVersion: s.signalVersion, limitations: v2?.limitations.slice(0, 10) ?? [],
    ...(v2 === null ? {} : { evidenceCategory: v2.evidenceCategory, verifiedResult: v2.verifiedResult, solverConfidence: v2.confidence }),
  };
  const review: string[] = [];
  const ignored: string[] = [];
  const none = (extra: Partial<Pick<SignalEvidence, 'review' | 'ignored'>>): SignalEvidence => ({ evidence: null, review: extra.review ?? review, ignored: extra.ignored ?? ignored, misconception: null, provenance });
  if (s.outcome === 'work-unverifiable') return none({ review: ['The solver could not verify this work; check it yourself or ask your teacher.'] });
  if (s.outcome === 'explained' || s.outcome === 'not-answered') return none({ ignored: [`Outcome "${s.outcome}" is not evidence about ability.`] });
  // Agent 3 reports 'solved' when no student work was checked (learning.ts @ bdbf998: work undefined):
  // the solver answering a question says nothing about the student.
  if (s.outcome === 'solved') return none({ ignored: ['The solver answered the question itself; that is not evidence about the student\'s own work.'] });
  const correct = s.outcome === 'work-correct';
  // Forged or contradictory signals (batch 5 A): never evidence, always review.
  if (correct && s.reasoningErrors.some((e) => e.verified || e.confidence === 'certain')) return none({ review: ['The solver reported a correct result together with confirmed errors; this needs checking, so it was not counted.'] });
  if (v2 !== null) {
    if (v2.confidence === 'low') return none({ review: ['The solver marked this signal as low confidence; it was not counted.'] });
    if (correct && (!v2.verifiedResult || !CONFIRMING.has(v2.evidenceCategory))) return none({ review: [`The result was not independently confirmed (${v2.evidenceCategory}); it was not counted as a success.`] });
    if (v2.evidenceCategory === 'unsupported' || v2.evidenceCategory === 'curated') return none({ ignored: [`A "${v2.evidenceCategory}" result is not evidence about ability.`] });
    // A wording match (Agent 3 'suspected') is a possible mistake, not a proven one; correct work
    // checked the same way ('curated') is not counted either, so neither side is.
    if (!correct && v2.evidenceCategory === 'suspected') return none({ review: ['The solver\'s finding is a wording match, not proven wrong; check it against your notes. It was not counted.'] });
  }
  const errors = new Set<ErrorCategory>();
  for (const e of s.reasoningErrors) {
    if (e.verified || e.confidence === 'certain') errors.add(SOLVER_ERROR_CATEGORY[e.kind]);
    else ignored.push(`Step ${e.step}: "${e.kind}" was only "likely" and unverified, so it is not counted.`);
  }
  let misconception: MisconceptionEntry | null = null;
  for (const m of s.misconceptions) {
    if (m.confidence !== 'certain') { ignored.push('A "likely" misconception was not recorded.'); continue; }
    const hit = matchMisconception(ctx.catalogue, ctx.topicId, m.issue);
    if (hit === null) review.push('The solver reported a misconception that is not in the catalogue; it was not recorded.');
    else if (misconception === null) misconception = hit;
  }
  const evidence: EvidenceItem = {
    topicId: ctx.topicId, ...(s.subtopic !== undefined && /^[A-Za-z0-9_.:-]{1,80}$/.test(s.subtopic) ? { subtopic: s.subtopic } : {}),
    at: ctx.at, outcome: correct ? 'correct' : 'incorrect', hintsUsed: ctx.hintsUsed, difficulty: DIFFICULTY[s.difficulty], activity: ctx.activity,
    ...(correct || errors.size === 0 ? {} : { errors: [...errors].sort() }),
    ...(correct || misconception === null ? {} : { misconception: misconception.id }),
    // A version 1 signal cannot say whether a correct result was verified: counted for review only.
    source: 'solver-signal', certainty: v2 === null && correct ? 'uncertain' : 'confirmed',
  };
  if (v2 === null && correct) review.push('A version 1 solver signal does not say whether this result was verified; it is kept for review, not counted.');
  return { evidence, review, ignored, misconception: correct ? null : misconception, provenance };
}

export interface TargetedPractice {
  readonly misconceptionId: string;
  readonly topicId: string;
  readonly focus: string;
  readonly activities: readonly ('contrast-example' | 'error-spotting' | 'independent-check')[];
  readonly correctnessFrom: CorrectnessSource;
}

/** Targeted practice plan for a catalogued misconception (guidance only; no solutions). */
export function practiceForMisconception(entry: MisconceptionEntry): TargetedPractice {
  return {
    misconceptionId: entry.id, topicId: entry.topicId,
    focus: `Questions where "${entry.description}" would lead to a wrong answer: compare a correct and an incorrect approach, spot the error, then try one independently.`,
    activities: ['contrast-example', 'error-spotting', 'independent-check'],
    correctnessFrom: entry.subject === 'biology' ? 'answer-key' : 'agent-3-solver',
  };
}

// ---------------------------------------------------------------- workflows (D, E, F)

export type CorrectnessSource = 'agent-3-solver' | 'answer-key' | 'human-review';
export interface WorkflowStage { readonly stage: string; readonly activity: EvidenceItem['activity']; readonly purpose: string; readonly correctnessFrom: CorrectnessSource }

const WORKFLOWS: Readonly<Record<Subject, readonly WorkflowStage[]>> = {
  mathematics: [
    { stage: 'recall-method', activity: 'flashcard', purpose: 'Recall the definitions and the method before using them.', correctnessFrom: 'answer-key' },
    { stage: 'worked-example', activity: 'tutor', purpose: 'Follow a worked example with hints; the final answer stays protected.', correctnessFrom: 'agent-3-solver' },
    { stage: 'guided-practice', activity: 'practice', purpose: 'Practise with hints available.', correctnessFrom: 'agent-3-solver' },
    { stage: 'independent-practice', activity: 'practice', purpose: 'Answer without hints to gather evidence.', correctnessFrom: 'agent-3-solver' },
    { stage: 'multi-step', activity: 'mixed-practice', purpose: 'Combine steps and check each one.', correctnessFrom: 'agent-3-solver' },
    { stage: 'error-review', activity: 'check-my-work', purpose: 'Check your own work and classify any mistakes.', correctnessFrom: 'agent-3-solver' },
  ],
  physics: [
    { stage: 'quantities-and-units', activity: 'flashcard', purpose: 'Recall quantities, symbols and SI units.', correctnessFrom: 'answer-key' },
    { stage: 'formula-selection', activity: 'practice', purpose: 'Choose the right relationship before calculating.', correctnessFrom: 'agent-3-solver' },
    { stage: 'calculation', activity: 'practice', purpose: 'Calculate with units carried through every line.', correctnessFrom: 'agent-3-solver' },
    { stage: 'graph-interpretation', activity: 'practice', purpose: 'Read gradients and areas, not just values.', correctnessFrom: 'agent-3-solver' },
    { stage: 'multi-step', activity: 'mixed-practice', purpose: 'Combine principles across topics.', correctnessFrom: 'agent-3-solver' },
    { stage: 'error-review', activity: 'check-my-work', purpose: 'Separate unit, formula, arithmetic and conceptual mistakes.', correctnessFrom: 'agent-3-solver' },
  ],
  biology: [
    { stage: 'terminology-recall', activity: 'flashcard', purpose: 'Recall key terms exactly.', correctnessFrom: 'answer-key' },
    { stage: 'sequencing', activity: 'practice', purpose: 'Put processes in order.', correctnessFrom: 'answer-key' },
    { stage: 'diagram-labelling', activity: 'practice', purpose: 'Label and interpret diagrams.', correctnessFrom: 'answer-key' },
    { stage: 'explanation', activity: 'practice', purpose: 'Explain processes in your own words; marks are proposed and checked by you.', correctnessFrom: 'human-review' },
    { stage: 'comparison', activity: 'practice', purpose: 'Compare related structures or processes; marks are proposed and checked by you.', correctnessFrom: 'human-review' },
    { stage: 'mixed', activity: 'mixed-practice', purpose: 'Mix recall, explanation and diagrams across topics.', correctnessFrom: 'human-review' },
  ],
  general: [
    { stage: 'recall', activity: 'flashcard', purpose: 'Recall key ideas.', correctnessFrom: 'answer-key' },
    { stage: 'explanation', activity: 'practice', purpose: 'Explain in your own words; checked by you.', correctnessFrom: 'human-review' },
  ],
};

export interface StudyWorkflow { readonly topicId: string; readonly subject: Subject; readonly title: string; readonly stages: readonly WorkflowStage[]; readonly misconceptions: readonly MisconceptionEntry[] }

/** The study workflow for a topic, with the topic's catalogued misconceptions. */
export function studyWorkflow(curriculum: Curriculum, topicId: string): StudyWorkflow {
  const info = curriculum.topic(topicId);
  if (info === undefined) throw invalid('topicId');
  return { topicId, subject: info.subject, title: info.topic.title, stages: WORKFLOWS[info.subject], misconceptions: misconceptionCatalogue(curriculum).filter((m) => m.topicId === topicId) };
}

// ---------------------------------------------------------------- physics (E)

/** Exponents of kg, m, s, A, K, mol, cd and a scale factor to SI. */
export interface UnitDimensions { readonly dims: readonly number[]; readonly scale: number }

const BASE: Readonly<Record<string, readonly number[]>> = {
  g: [1, 0, 0, 0, 0, 0, 0], m: [0, 1, 0, 0, 0, 0, 0], s: [0, 0, 1, 0, 0, 0, 0], A: [0, 0, 0, 1, 0, 0, 0], K: [0, 0, 0, 0, 1, 0, 0], mol: [0, 0, 0, 0, 0, 1, 0], cd: [0, 0, 0, 0, 0, 0, 1],
  N: [1, 1, -2, 0, 0, 0, 0], J: [1, 2, -2, 0, 0, 0, 0], W: [1, 2, -3, 0, 0, 0, 0], Pa: [1, -1, -2, 0, 0, 0, 0], C: [0, 0, 1, 1, 0, 0, 0], V: [1, 2, -3, -1, 0, 0, 0],
  'Ω': [1, 2, -3, -2, 0, 0, 0], ohm: [1, 2, -3, -2, 0, 0, 0], Hz: [0, 0, -1, 0, 0, 0, 0], h: [0, 0, 1, 0, 0, 0, 0], min: [0, 0, 1, 0, 0, 0, 0],
};
const BASE_SCALE: Readonly<Record<string, number>> = { g: 1e-3, h: 3600, min: 60 };
const PREFIX: Readonly<Record<string, number>> = { k: 1e3, M: 1e6, G: 1e9, c: 1e-2, m: 1e-3, u: 1e-6, 'μ': 1e-6, 'µ': 1e-6, n: 1e-9 };

function symbol(sym: string): UnitDimensions | null {
  // Own keys only: "toString" or "constructor" are not units (batch 4 L).
  const has = (o: object, k: string) => Object.hasOwn(o, k);
  if (has(BASE, sym)) return { dims: BASE[sym]!, scale: has(BASE_SCALE, sym) ? BASE_SCALE[sym]! : 1 };
  const p = [...sym][0]!;
  const rest = sym.slice(p.length);
  if (has(PREFIX, p) && has(BASE, rest)) return { dims: BASE[rest]!, scale: PREFIX[p]! * (has(BASE_SCALE, rest) ? BASE_SCALE[rest]! : 1) };
  return null;
}

/** Parses a stated unit such as "m/s^2", "kg m s^-2", "kN·m" or "km/h"; null when unrecognised. */
export function parseUnit(text: string): UnitDimensions | null {
  const src = text.trim().replace(/²/g, '^2').replace(/³/g, '^3').replace(/[·*]/g, ' ');
  if (src.length === 0 || src.length > 40) return null;
  let dims = [0, 0, 0, 0, 0, 0, 0];
  let scale = 1;
  const parts = src.split('/');
  if (parts.length > 2) return null;
  for (const [pi, part] of parts.entries()) {
    for (const tok of part.trim().split(/\s+/).filter((x) => x.length > 0)) {
      const m = /^([A-Za-zΩμµ]+)(?:\^?(-?\d))?$/.exec(tok);
      if (m === null) return null;
      const u = symbol(m[1]!);
      if (u === null) return null;
      const exp = (m[2] === undefined ? 1 : Number(m[2])) * (pi === 1 ? -1 : 1);
      dims = dims.map((d, i) => d + u.dims[i]! * exp);
      scale *= u.scale ** exp;
    }
  }
  return { dims, scale };
}

export interface PhysicsAttempt {
  readonly signal?: SolverLearningSignal;
  readonly expectedUnit?: string;
  readonly statedUnit?: string;
  /** Opaque ids of the relationship the question needs and the one the learner used. */
  readonly expectedFormula?: string;
  readonly usedFormula?: string;
  /** From the solver: the number would be right in the expected unit (a conversion slip). */
  readonly valueRightAfterConversion?: boolean;
}

export interface PhysicsClassification { readonly categories: readonly ErrorCategory[]; readonly explanations: readonly string[]; readonly review: boolean }

/** Distinguishes conceptual, arithmetic, unit and formula-selection errors for a physics attempt. */
export function classifyPhysicsAttempt(a: PhysicsAttempt): PhysicsClassification {
  const cats = new Set<ErrorCategory>();
  const why: string[] = [];
  let review = false;
  const signal = a.signal === undefined ? undefined : validateSignal(a.signal);
  if (a.expectedFormula !== undefined && a.usedFormula !== undefined && a.expectedFormula !== a.usedFormula) {
    cats.add('formula-selection');
    why.push('A different relationship was used from the one this situation needs (formula selection).');
  }
  if (a.expectedUnit !== undefined && a.statedUnit !== undefined) {
    const e = parseUnit(a.expectedUnit);
    const s = parseUnit(a.statedUnit);
    if (e === null || s === null) { review = true; why.push('A unit could not be recognised; check it yourself.'); }
    else if (e.dims.some((d, i) => d !== s.dims[i])) {
      cats.add('unit');
      why.push('The stated unit measures a different quantity (dimension mismatch), which often points to the wrong quantity or formula.');
    } else if (Math.abs(Math.log10(e.scale / s.scale)) > 1e-9 && a.valueRightAfterConversion === true) {
      cats.add('unit');
      why.push('The value is right but in a different unit of the same quantity (a conversion slip, not a conceptual error).');
    }
  }
  if (signal !== undefined) {
    for (const r of signal.reasoningErrors) if (r.verified || r.confidence === 'certain') cats.add(SOLVER_ERROR_CATEGORY[r.kind]);
    if (cats.has('calculation') && cats.size === 1) why.push('The method and units are right; the arithmetic slipped.');
    if (cats.has('conceptual')) why.push('The solver found a conceptual error in the reasoning.');
    const correct = signal.outcome === 'solved' || signal.outcome === 'work-correct';
    if (!correct && cats.size === 0) { cats.add('unknown'); review = true; why.push('The answer is wrong but the cause is unclear; review it yourself.'); }
    if (signal.outcome === 'work-unverifiable') { review = true; }
  }
  cats.delete('unknown');
  return { categories: [...cats].sort(), explanations: why, review };
}

// ---------------------------------------------------------------- biology (F)

export type BiologyQuestion =
  | { readonly kind: 'recall'; readonly id: string; readonly accepted: readonly string[]; readonly marks: number }
  | { readonly kind: 'sequence'; readonly id: string; readonly order: readonly string[]; readonly marks: number }
  | { readonly kind: 'diagram'; readonly id: string; readonly labels: Readonly<Record<string, readonly string[]>> }
  | { readonly kind: 'explain' | 'compare'; readonly id: string; readonly markPoints: readonly { readonly id: string; readonly accepted: readonly string[] }[]; readonly marks: number };

export type BiologyResponse = string | readonly string[] | Readonly<Record<string, string>>;

export interface BiologyMark {
  readonly status: 'correct' | 'partially-correct' | 'incorrect' | 'review-required';
  readonly proposedMarks: number;
  readonly maxMarks: number;
  /** false: a person must confirm the mark ("Check this yourself"). */
  readonly final: boolean;
  readonly errors: readonly ErrorCategory[];
  readonly notes: readonly string[];
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 3) return 99;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}

type TermMatch = 'exact' | 'near' | 'none';
function termMatch(response: string, accepted: readonly string[]): TermMatch {
  const r = normalizeForCompare(response.slice(0, LIMITS.response));
  const acc = accepted.slice(0, LIMITS.keyTerms).map(normalizeForCompare).filter((x) => x.length > 0);
  if (acc.includes(r)) return 'exact';
  if (r.length >= 4 && acc.some((a) => a.length >= 5 && editDistance(r, a) <= 2)) return 'near';
  if (acc.some((a) => r.includes(a) || (r.length >= 4 && a.includes(r)))) return 'near';
  return 'none';
}

/** Length of the longest increasing subsequence (how much of the order is right). */
function lis(xs: readonly number[]): number {
  const tails: number[] = [];
  for (const x of xs) { let i = 0; while (i < tails.length && tails[i]! < x) i++; tails[i] = x; }
  return tails.length;
}

const CHECK = 'Check this yourself.';

/** Marks a biology answer. Explanations and comparisons are never final. */
export function markBiology(q: BiologyQuestion, response: BiologyResponse): BiologyMark {
  if (typeof q !== 'object' || q === null) throw invalid('question');
  switch (q.kind) {
    case 'recall': {
      if (typeof response !== 'string') throw invalid('response');
      if (normalizeForCompare(response).length === 0) return { status: 'incorrect', proposedMarks: 0, maxMarks: q.marks, final: true, errors: ['recall'], notes: ['No answer given.'] };
      const m = termMatch(response, q.accepted);
      if (m === 'exact') return { status: 'correct', proposedMarks: q.marks, maxMarks: q.marks, final: true, errors: [], notes: [] };
      if (m === 'near') return { status: 'review-required', proposedMarks: q.marks, maxMarks: q.marks, final: false, errors: [], notes: [`Possibly a spelling variant or extra wording around the right term. ${CHECK}`] };
      const words = normalizeForCompare(response).split(' ').length;
      if (words <= 2) return { status: 'incorrect', proposedMarks: 0, maxMarks: q.marks, final: true, errors: ['terminology'], notes: ['Does not match the expected term. If you used an equivalent term, mark it for review.'] };
      return { status: 'review-required', proposedMarks: 0, maxMarks: q.marks, final: false, errors: [], notes: [`A longer answer that may be a correct paraphrase. ${CHECK}`] };
    }
    case 'sequence': {
      const items = typeof response === 'string' ? response.split(/→|->|,|;|\n/).map((x) => x.trim()).filter((x) => x.length > 0) : Array.isArray(response) ? [...response] : null;
      if (items === null || items.length > LIMITS.sequence || q.order.length > LIMITS.sequence) throw invalid('response');
      const idx: number[] = [];
      const notes: string[] = [];
      let uncertain = false;
      for (const it of items) {
        const exact = q.order.findIndex((o) => termMatch(it, [o]) === 'exact');
        const near = exact >= 0 ? exact : q.order.findIndex((o) => termMatch(it, [o]) === 'near');
        if (near < 0) { uncertain = true; notes.push(`"${it.slice(0, 40)}" is not one of the expected stages.`); continue; }
        if (exact < 0) { uncertain = true; notes.push(`"${it.slice(0, 40)}" looks like "${q.order[near]}" (check the spelling).`); }
        idx.push(near);
      }
      const unique = new Set(idx).size === idx.length;
      const inOrder = lis(idx);
      const fraction = q.order.length === 0 ? 0 : (unique ? inOrder : 0) / q.order.length;
      const proposed = Math.floor(q.marks * fraction);
      const complete = idx.length === q.order.length && unique;
      const status = complete && inOrder === q.order.length ? 'correct' : proposed > 0 ? 'partially-correct' : 'incorrect';
      if (!complete) notes.push(`${idx.length} of ${q.order.length} stages recognised.`);
      if (status !== 'correct') notes.push(`${inOrder} of ${q.order.length} stages are in the right relative order.`);
      return { status: uncertain ? 'review-required' : status, proposedMarks: proposed, maxMarks: q.marks, final: !uncertain, errors: status === 'correct' ? [] : ['sequencing'], notes: uncertain ? [...notes, CHECK] : notes };
    }
    case 'diagram': {
      if (typeof response !== 'object' || response === null || Array.isArray(response)) throw invalid('response');
      const labels = Object.keys(q.labels).sort();
      if (labels.length > LIMITS.labels) throw tooMany('labels', LIMITS.labels);
      const r = response as Readonly<Record<string, string>>;
      let exact = 0;
      let near = 0;
      const notes: string[] = [];
      for (const l of labels) {
        const given = typeof r[l] === 'string' ? r[l]! : '';
        const m = given.trim().length === 0 ? 'none' : termMatch(given, q.labels[l]!);
        if (m === 'exact') exact++;
        else if (m === 'near') { near++; notes.push(`Label ${l}: possibly right (spelling or wording). ${CHECK}`); }
        else notes.push(`Label ${l}: not the expected structure.`);
      }
      const status = exact === labels.length ? 'correct' : near > 0 ? 'review-required' : exact > 0 ? 'partially-correct' : 'incorrect';
      return { status, proposedMarks: exact + near, maxMarks: labels.length, final: near === 0, errors: exact === labels.length ? [] : ['diagram'], notes: [`${exact} of ${labels.length} labels match the key exactly.`, ...notes] };
    }
    case 'explain': case 'compare': {
      if (typeof response !== 'string') throw invalid('response');
      if (q.markPoints.length > LIMITS.markPoints) throw tooMany('markPoints', LIMITS.markPoints);
      const r = normalizeForCompare(response.slice(0, LIMITS.response));
      const hit = q.markPoints.filter((p) => p.accepted.some((a) => { const n = normalizeForCompare(a); return n.length > 0 && r.includes(n); }));
      const negated = /\b(not|no|never|doesn t|does not|isn t|cannot)\b/.test(r);
      const notes = [`${hit.length} of ${q.markPoints.length} mark points found by key words (${hit.map((h) => h.id).join(', ') || 'none'}).`, 'Key-word matching cannot judge meaning, so this mark is only a proposal.'];
      if (negated) notes.push('The answer contains a negation; a matched key word may be used in the opposite sense.');
      notes.push(CHECK);
      return { status: 'review-required', proposedMarks: Math.min(q.marks, hit.length), maxMarks: q.marks, final: false, errors: [], notes };
    }
    default: throw invalid('question.kind');
  }
}
