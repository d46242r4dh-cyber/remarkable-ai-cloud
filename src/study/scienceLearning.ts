// Subject learning features for batch 5 parts D (mathematics), E (physics) and F (biology), Agent 4.
//
// Rules this module keeps:
// - Correctness always comes from somewhere else: the Agent 3 solver for mathematics and physics,
//   an answer key or a person for biology. Nothing here solves a problem or checks an answer's
//   academic accuracy; it classifies, explains and proposes practice.
// - Only confirmed findings count (solver errors that are verified or certain). Suspected findings
//   are reported for review and never counted as a demonstrated weakness.
// - No physical model is ever reported as verified. A setup is at best "consistent": consistent
//   units and stated assumptions do not prove a model right.
// - Biology skills stay separate: factual recall, process sequencing, diagram labelling,
//   conceptual explanation and scientific comparison are never merged into one score.
// - Synthetic examples only. Process sequences below are development examples, not verified
//   academic content; an owner-supplied curriculum replaces them.

import { invalid, tooMany } from './errors.ts';
import type { ErrorCategory } from './masteryProfile.ts';
import type { BiologyMark, BiologyQuestion, BiologyResponse, SolverErrorKind } from './subjectIntelligence.ts';
import { markBiology, parseUnit, validateSolverSignal } from './subjectIntelligence.ts';

const LIMITS = { attempts: 500, parameters: 30, assumptions: 20, controls: 20, idChars: 64, terms: 12 } as const;
const ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const isId = (v: unknown): v is string => typeof v === 'string' && ID.test(v);

// ---------------------------------------------------------------- mathematics (D)

export type MathsMistakeKind = 'conceptual' | 'procedural' | 'arithmetic' | 'notation';
export const MATHS_MISTAKE_KINDS: readonly MathsMistakeKind[] = ['conceptual', 'procedural', 'arithmetic', 'notation'];

/**
 * How Agent 3's error kinds map to the four mathematics mistake kinds. `null`: the kind says the
 * answer is wrong but not why, so it is sent for review rather than guessed.
 */
export const MATHS_KIND_OF: Readonly<Record<SolverErrorKind, MathsMistakeKind | null>> = {
  arithmetic: 'arithmetic', sign: 'arithmetic',
  'order-of-operations': 'procedural', 'algebraic-transformation': 'procedural', 'one-sided-operation': 'procedural', 'missing-variable': 'procedural', 'missing-step': 'procedural',
  'invalid-operation': 'conceptual', misconception: 'conceptual', domain: 'conceptual', formula: 'conceptual',
  'significant-figures': 'notation', unit: 'notation', terminology: 'notation',
  'final-answer': null, 'inconsistent-data': null,
};

/** Agent 3 mistake patterns (solver @ 81bf1bb) and the kind each one demonstrates. */
export type SolverMistakePattern = 'distribution' | 'exponent-rule' | 'power-of-sum' | 'invalid-cancellation';
export const PATTERN_KIND: Readonly<Record<SolverMistakePattern, MathsMistakeKind>> = {
  distribution: 'procedural', 'exponent-rule': 'conceptual', 'power-of-sum': 'conceptual', 'invalid-cancellation': 'conceptual',
};

export interface MathsMistake {
  readonly kind: MathsMistakeKind;
  /** 1-based step from the solver; 0 = the whole answer. */
  readonly step: number;
  readonly from: SolverErrorKind | SolverMistakePattern;
  /** Only confirmed mistakes count as evidence. */
  readonly confirmed: boolean;
}

export interface MathsClassification {
  readonly mistakes: readonly MathsMistake[];
  readonly counts: Readonly<Record<MathsMistakeKind, number>>;
  /** The confirmed kind with most mistakes (ties: conceptual first), or null. */
  readonly primary: MathsMistakeKind | null;
  readonly review: boolean;
  readonly explanations: readonly string[];
  readonly correctnessFrom: 'agent-3-solver';
}

const KIND_TEXT: Readonly<Record<MathsMistakeKind, string>> = {
  conceptual: 'a conceptual mistake (an idea or rule was misunderstood)',
  procedural: 'a procedural mistake (a valid method was carried out incorrectly or a step was skipped)',
  arithmetic: 'an arithmetic slip (the method was right, a calculation was not)',
  notation: 'a notation issue (how the answer was written, not the mathematics itself)',
};

/** Classifies a solver-checked mathematics attempt into the four mistake kinds. */
export function classifyMathsWork(signalIn: unknown, patterns: readonly SolverMistakePattern[] = []): MathsClassification {
  const signal = validateSolverSignal(signalIn);
  // Well-formed patterns this version does not know (Agent 3 bdbf998 added 'term-moved-without-sign-change',
  // 'incorrect-differentiation' and 'incorrect-integration') are not classified, and the attempt goes to review.
  if (!Array.isArray(patterns) || patterns.length > 10 || !patterns.every((p) => typeof p === 'string' && /^[a-z][a-z-]{0,59}$/.test(p))) throw invalid('patterns');
  const known = patterns.filter((p) => Object.hasOwn(PATTERN_KIND, p));
  const mistakes: MathsMistake[] = [];
  const explanations: string[] = [];
  let review = signal.outcome === 'work-unverifiable';
  if (known.length < patterns.length) { review = true; explanations.push('The solver reported a mistake pattern that is not classified here; it was not counted. Review it yourself.'); }
  for (const r of signal.reasoningErrors) {
    const kind = MATHS_KIND_OF[r.kind];
    if (kind === null) { review = true; continue; }
    mistakes.push({ kind, step: r.step, from: r.kind, confirmed: r.verified || r.confidence === 'certain' });
  }
  for (const p of known) mistakes.push({ kind: PATTERN_KIND[p], step: 0, from: p, confirmed: true });
  const counts = { conceptual: 0, procedural: 0, arithmetic: 0, notation: 0 };
  for (const m of mistakes) if (m.confirmed) counts[m.kind]++;
  const primary = MATHS_MISTAKE_KINDS.reduce<MathsMistakeKind | null>((best, k) => counts[k] > 0 && (best === null || counts[k] > counts[best]) ? k : best, null);
  const correct = signal.outcome === 'solved' || signal.outcome === 'work-correct';
  if (correct && mistakes.some((m) => m.confirmed)) { review = true; explanations.push('The result was marked correct but confirmed mistakes were reported; a person should check this attempt.'); }
  if (!correct && primary === null && signal.outcome !== 'not-answered') { review = true; explanations.push('The answer is wrong but the cause is unclear; review it yourself.'); }
  if (primary !== null) explanations.push(`Mostly ${KIND_TEXT[primary]}.`);
  if (mistakes.some((m) => !m.confirmed)) explanations.push('Some possible mistakes are only suspected; they are not counted until confirmed.');
  return { mistakes, counts, primary, review, explanations, correctnessFrom: 'agent-3-solver' };
}

export interface MathsAttemptRecord { readonly topicId: string; readonly classification: MathsClassification }

export type MathsPracticeFormat =
  | 'contrast-examples' | 'complete-the-steps' | 'estimate-then-check' | 'rewrite-in-notation'
  | 'justify-each-line' | 'find-a-counterexample' | 'state-each-operation' | 'define-variables-and-interpret';

export interface MathsPracticeProposal {
  readonly topicId: string;
  readonly kind: MathsMistakeKind;
  /** demonstrated: at least two confirmed mistakes of this kind; emerging: one (gather more evidence first). */
  readonly strength: 'demonstrated' | 'emerging';
  readonly confirmedMistakes: number;
  readonly formats: readonly MathsPracticeFormat[];
  readonly reason: string;
  readonly correctnessFrom: 'agent-3-solver';
}

const KIND_FORMATS: Readonly<Record<MathsMistakeKind, readonly MathsPracticeFormat[]>> = {
  conceptual: ['contrast-examples'], procedural: ['complete-the-steps'], arithmetic: ['estimate-then-check'], notation: ['rewrite-in-notation'],
};
/** Topic-specific formats for proofs, derivations and word problems (synthetic mx. topics). */
const TOPIC_FORMATS: Readonly<Record<string, readonly MathsPracticeFormat[]>> = {
  'mx.proofs': ['justify-each-line', 'find-a-counterexample'],
  'mx.derivations': ['state-each-operation'],
  'mx.multi-step': ['state-each-operation'],
  'mx.word-problems': ['define-variables-and-interpret'],
};

/** Proposes targeted practice from demonstrated weaknesses only; at most `max` proposals. */
export function mathsPracticeProposals(records: readonly MathsAttemptRecord[], max = 5): readonly MathsPracticeProposal[] {
  if (!Array.isArray(records)) throw invalid('records');
  if (records.length > LIMITS.attempts) throw tooMany('records', LIMITS.attempts);
  if (!Number.isSafeInteger(max) || max < 1 || max > 20) throw invalid('max');
  const tally = new Map<string, number>();
  for (const r of records) {
    if (!isId(r.topicId)) throw invalid('records.topicId');
    for (const m of r.classification.mistakes) if (m.confirmed) tally.set(`${r.topicId}\u0000${m.kind}`, (tally.get(`${r.topicId}\u0000${m.kind}`) ?? 0) + 1);
  }
  const out: MathsPracticeProposal[] = [];
  for (const [key, n] of tally) {
    const [topicId, kind] = key.split('\u0000') as [string, MathsMistakeKind];
    const formats = [...KIND_FORMATS[kind], ...(Object.hasOwn(TOPIC_FORMATS, topicId) ? TOPIC_FORMATS[topicId]! : [])];
    const strength = n >= 2 ? 'demonstrated' : 'emerging';
    out.push({
      topicId, kind, strength, confirmedMistakes: n, formats: [...new Set(formats)], correctnessFrom: 'agent-3-solver',
      reason: strength === 'demonstrated'
        ? `${n} confirmed attempts showed ${KIND_TEXT[kind]} in this topic.`
        : `One confirmed attempt showed ${KIND_TEXT[kind]}; one more short check will show whether it is a pattern.`,
    });
  }
  const rank = (p: MathsPracticeProposal) => (p.strength === 'demonstrated' ? 1000 : 0) + p.confirmedMistakes * 10 + (3 - MATHS_MISTAKE_KINDS.indexOf(p.kind));
  return out.sort((a, b) => rank(b) - rank(a) || a.topicId.localeCompare(b.topicId)).slice(0, max);
}

// ---------------------------------------------------------------- physics (E)

export type ResistanceStatement = 'stated-present' | 'stated-absent' | 'unspecified';
export type PhysicsAssumption = 'no-friction' | 'friction-included' | 'no-drag' | 'drag-included' | 'constant-acceleration' | 'g-9.81' | 'ohmic-resistors' | 'ideal-wires' | 'isolated-system';
export const PHYSICS_ASSUMPTIONS: readonly PhysicsAssumption[] = ['no-friction', 'friction-included', 'no-drag', 'drag-included', 'constant-acceleration', 'g-9.81', 'ohmic-resistors', 'ideal-wires', 'isolated-system'];

export interface PhysicsParameter { readonly unit: string }
export interface PhysicsSetup {
  /** Opaque parameter id → the unit the question expects for it. */
  readonly required: Readonly<Record<string, string>>;
  /** Opaque parameter id → the unit as given or written. */
  readonly given: Readonly<Record<string, PhysicsParameter>>;
  readonly friction: ResistanceStatement;
  readonly drag: ResistanceStatement;
  readonly learnerAssumptions: readonly PhysicsAssumption[];
  /** Assumptions the question itself states (Agent 3 lists g = 9.81, no air resistance, constant acceleration, ohmic resistors). */
  readonly statedAssumptions?: readonly PhysicsAssumption[];
  /** Opaque relationship ids from the solver. */
  readonly expectedFormula?: string;
  readonly usedFormula?: string;
}

export type PhysicsFindingKind = 'incorrect-assumption' | 'unstated-assumption' | 'incorrect-formula' | 'missing-parameter' | 'contradictory-units' | 'unrecognised-unit';
export interface PhysicsFinding { readonly kind: PhysicsFindingKind; readonly subject: string; readonly detail: string }

export interface PhysicsSetupAssessment {
  /** Never 'verified': the best a setup can be is consistent with what the question states. */
  readonly status: 'consistent' | 'needs-review' | 'cannot-assess';
  readonly modelVerified: false;
  readonly findings: readonly PhysicsFinding[];
  readonly errors: readonly ErrorCategory[];
  readonly notes: readonly string[];
}

const RESIST = [
  { name: 'friction', none: 'no-friction', some: 'friction-included' },
  { name: 'drag', none: 'no-drag', some: 'drag-included' },
] as const;

function checkSetup(s: PhysicsSetup): void {
  if (typeof s !== 'object' || s === null) throw invalid('setup');
  for (const f of ['required', 'given'] as const) if (typeof s[f] !== 'object' || s[f] === null || Array.isArray(s[f])) throw invalid(`setup.${f}`);
  if (Object.keys(s.required).length > LIMITS.parameters || Object.keys(s.given).length > LIMITS.parameters) throw tooMany('setup.parameters', LIMITS.parameters);
  for (const k of [...Object.keys(s.required), ...Object.keys(s.given)]) if (!isId(k)) throw invalid('setup.parameter');
  for (const r of ['friction', 'drag'] as const) if (!['stated-present', 'stated-absent', 'unspecified'].includes(s[r])) throw invalid(`setup.${r}`);
  for (const list of [s.learnerAssumptions, s.statedAssumptions ?? []]) {
    if (!Array.isArray(list) || list.length > LIMITS.assumptions || !list.every((a) => PHYSICS_ASSUMPTIONS.includes(a))) throw invalid('setup.assumptions');
  }
  for (const f of [s.expectedFormula, s.usedFormula]) if (f !== undefined && !isId(f)) throw invalid('setup.formula');
}

/**
 * Separates a wrong assumption (the physical model) from a wrong formula (the relationship chosen
 * within that model), and handles friction, drag, missing parameters and contradictory units.
 */
export function assessPhysicsSetup(s: PhysicsSetup): PhysicsSetupAssessment {
  checkSetup(s);
  const findings: PhysicsFinding[] = [];
  const notes: string[] = [];
  const assumed = new Set(s.learnerAssumptions);
  const stated = new Set(s.statedAssumptions ?? []);
  for (const r of RESIST) {
    const st = s[r.name];
    if (st === 'stated-present' && assumed.has(r.none)) findings.push({ kind: 'incorrect-assumption', subject: r.name, detail: `The question includes ${r.name}, but the working assumes there is none.` });
    if (st === 'stated-absent' && assumed.has(r.some)) findings.push({ kind: 'incorrect-assumption', subject: r.name, detail: `The question says to ignore ${r.name}, but the working includes it.` });
    if (st === 'unspecified' && assumed.has(r.none) && !stated.has(r.none)) findings.push({ kind: 'unstated-assumption', subject: r.name, detail: `The question does not say whether to include ${r.name}; ignoring it is a reasonable assumption, but it should be stated.` });
  }
  if (s.drag === 'stated-present' && assumed.has('constant-acceleration')) {
    findings.push({ kind: 'incorrect-assumption', subject: 'constant-acceleration', detail: 'With drag the acceleration changes with speed, so the constant-acceleration equations do not apply.' });
  }
  for (const a of assumed) {
    if (stated.has(a) || a === 'friction-included' || a === 'drag-included' || a === 'no-friction' || a === 'no-drag') continue;
    if (a === 'constant-acceleration' && s.drag === 'stated-present') continue;
    findings.push({ kind: 'unstated-assumption', subject: a, detail: 'The working relies on an assumption the question does not state; say so in the answer.' });
  }
  for (const [id, unit] of Object.entries(s.required)) {
    const g = Object.hasOwn(s.given, id) ? s.given[id]! : null;
    if (g === null) { findings.push({ kind: 'missing-parameter', subject: id, detail: 'A quantity the solution needs is not given; it cannot be completed without it (or an assumption about it).' }); continue; }
    const e = parseUnit(unit);
    const u = typeof g.unit === 'string' ? parseUnit(g.unit) : null;
    if (e === null || u === null) { findings.push({ kind: 'unrecognised-unit', subject: id, detail: 'A unit could not be recognised; check it yourself.' }); continue; }
    if (e.dims.some((d, i) => d !== u.dims[i])) findings.push({ kind: 'contradictory-units', subject: id, detail: 'The unit given measures a different quantity from the one this parameter needs.' });
    else if (Math.abs(Math.log10(e.scale / u.scale)) > 1e-9) notes.push(`Parameter ${id} needs converting before use (same quantity, different unit).`);
  }
  const wrongAssumption = findings.some((f) => f.kind === 'incorrect-assumption');
  if (s.expectedFormula !== undefined && s.usedFormula !== undefined && s.expectedFormula !== s.usedFormula) {
    if (wrongAssumption) notes.push('The relationship used differs from the expected one, which follows from the incorrect assumption; fix the assumption first.');
    else findings.push({ kind: 'incorrect-formula', subject: s.usedFormula, detail: 'The assumptions are right but a different relationship was used from the one this situation needs.' });
  }
  const errors = new Set<ErrorCategory>();
  for (const f of findings) {
    if (f.kind === 'incorrect-assumption') errors.add('conceptual');
    if (f.kind === 'incorrect-formula') errors.add('formula-selection');
    if (f.kind === 'contradictory-units') errors.add('unit');
  }
  const blocked = findings.some((f) => f.kind === 'missing-parameter' || f.kind === 'contradictory-units' || f.kind === 'unrecognised-unit');
  const status = blocked ? 'cannot-assess' : findings.length > 0 ? 'needs-review' : 'consistent';
  notes.push('Consistent units and assumptions do not prove the model is right; the result still needs the solver or a person.');
  return { status, modelVerified: false, findings, errors: [...errors].sort(), notes };
}

/** Checks that all terms share one dimension. Consistent dimensions never prove an equation right. */
export function dimensionalCheck(terms: readonly string[]): { readonly consistent: boolean | null; readonly unrecognised: readonly number[]; readonly note: string } {
  if (!Array.isArray(terms) || terms.length < 2 || terms.length > LIMITS.terms) throw invalid('terms');
  const parsed = terms.map((t) => typeof t === 'string' ? parseUnit(t) : null);
  const unrecognised = parsed.flatMap((p, i) => p === null ? [i] : []);
  if (unrecognised.length > 0) return { consistent: null, unrecognised, note: 'Some units could not be recognised; check them yourself.' };
  const first = parsed[0]!.dims;
  const consistent = parsed.every((p) => p!.dims.every((d, i) => d === first[i]));
  return { consistent, unrecognised, note: consistent ? 'Dimensionally consistent. This is necessary but not sufficient: dimensionless factors (such as 1/2) cannot be checked this way.' : 'Dimensionally inconsistent: terms with different dimensions cannot be added or equated.' };
}

const QUANTITIES: readonly { readonly name: string; readonly dims: readonly number[] }[] = [
  { name: 'displacement', dims: [0, 1, 0, 0, 0, 0, 0] }, { name: 'velocity', dims: [0, 1, -1, 0, 0, 0, 0] },
  { name: 'acceleration', dims: [0, 1, -2, 0, 0, 0, 0] }, { name: 'force', dims: [1, 1, -2, 0, 0, 0, 0] },
  { name: 'momentum', dims: [1, 1, -1, 0, 0, 0, 0] }, { name: 'energy', dims: [1, 2, -2, 0, 0, 0, 0] },
  { name: 'power', dims: [1, 2, -3, 0, 0, 0, 0] }, { name: 'charge', dims: [0, 0, 1, 1, 0, 0, 0] },
  { name: 'current', dims: [0, 0, 0, 1, 0, 0, 0] }, { name: 'potential-difference', dims: [1, 2, -3, -1, 0, 0, 0] },
  { name: 'resistance', dims: [1, 2, -3, -2, 0, 0, 0] }, { name: 'time', dims: [0, 0, 1, 0, 0, 0, 0] },
  { name: 'frequency', dims: [0, 0, -1, 0, 0, 0, 0] }, { name: 'mass', dims: [1, 0, 0, 0, 0, 0, 0] },
];
const quantityOf = (dims: readonly number[]) => QUANTITIES.find((q) => q.dims.every((d, i) => d === dims[i]))?.name ?? null;

export type GraphFeature = 'value' | 'gradient' | 'area';
export interface GraphReading { readonly xUnit: string; readonly yUnit: string; readonly feature: GraphFeature; readonly claimedQuantity: string }
export interface GraphAssessment {
  readonly featureQuantity: string | null;
  readonly status: 'consistent' | 'inconsistent' | 'review';
  readonly misconception: 'value-for-gradient' | 'value-for-area' | null;
  readonly note: string;
}

/** The quantity a graph feature represents from its axis units, or null when unknown or unrecognised. */
export function graphFeatureQuantity(xUnit: string, yUnit: string, feature: GraphFeature): string | null {
  if (!['value', 'gradient', 'area'].includes(feature)) throw invalid('feature');
  const x = parseUnit(xUnit);
  const y = parseUnit(yUnit);
  if (x === null || y === null) return null;
  return quantityOf(feature === 'value' ? y.dims : y.dims.map((d, i) => d + (feature === 'gradient' ? -1 : 1) * x.dims[i]!));
}

/** Checks what a graph feature represents from the axis units (gradient = y/x, area = y·x). */
export function assessGraphReading(r: GraphReading): GraphAssessment {
  if (typeof r !== 'object' || r === null || !['value', 'gradient', 'area'].includes(r.feature) || typeof r.claimedQuantity !== 'string' || r.claimedQuantity.length > LIMITS.idChars) throw invalid('reading');
  const x = parseUnit(r.xUnit);
  const y = parseUnit(r.yUnit);
  if (x === null || y === null) return { featureQuantity: null, status: 'review', misconception: null, note: 'An axis unit could not be recognised; check it yourself.' };
  const dimsOf = (f: GraphFeature) => f === 'value' ? y.dims : y.dims.map((d, i) => d + (f === 'gradient' ? -1 : 1) * x.dims[i]!);
  const q = quantityOf(dimsOf(r.feature));
  if (q === null) return { featureQuantity: null, status: 'review', misconception: null, note: 'The feature does not correspond to a quantity this check knows; check it yourself.' };
  if (q === r.claimedQuantity) return { featureQuantity: q, status: 'consistent', misconception: null, note: 'The quantity matches the axis units. The numerical reading itself is not checked here.' };
  const misconception = r.feature === 'gradient' && quantityOf(y.dims) === r.claimedQuantity ? 'value-for-gradient' : r.feature === 'area' && quantityOf(y.dims) === r.claimedQuantity ? 'value-for-area' : null;
  return { featureQuantity: q, status: 'inconsistent', misconception, note: misconception === null ? `From the axis units this feature is ${q}.` : `This reads the value of the graph instead of its ${r.feature}; the ${r.feature} here is ${q}.` };
}

// ---------------------------------------------------------------- experimental reasoning (E, F)

export interface ExperimentPlan {
  readonly independent?: string;
  readonly dependent?: string;
  readonly controls: readonly string[];
  readonly repeats: number;
  readonly values: number;
  readonly uncertaintyStated: boolean;
  readonly hasControlGroup?: boolean;
}
export type ExperimentCheck = 'independent-variable' | 'dependent-variable' | 'distinct-variables' | 'controlled-variables' | 'repeats' | 'range-of-values' | 'uncertainty' | 'control-group';
export interface ExperimentReview { readonly met: readonly ExperimentCheck[]; readonly missing: readonly ExperimentCheck[]; readonly notes: readonly string[]; readonly final: false }

/** Structural checklist for an experiment plan. The scientific quality of a plan is always for a person to judge. */
export function reviewExperimentPlan(p: ExperimentPlan, subject: 'physics' | 'biology'): ExperimentReview {
  if (typeof p !== 'object' || p === null || !Array.isArray(p.controls) || p.controls.length > LIMITS.controls) throw invalid('plan');
  if (!Number.isSafeInteger(p.repeats) || p.repeats < 0 || p.repeats > 1000 || !Number.isSafeInteger(p.values) || p.values < 0 || p.values > 1000) throw invalid('plan.counts');
  if (subject !== 'physics' && subject !== 'biology') throw invalid('subject');
  const named = (v: unknown) => typeof v === 'string' && v.trim().length > 0 && v.length <= 200;
  const checks: [ExperimentCheck, boolean][] = [
    ['independent-variable', named(p.independent)],
    ['dependent-variable', named(p.dependent)],
    ['distinct-variables', named(p.independent) && named(p.dependent) && p.independent!.trim().toLowerCase() !== p.dependent!.trim().toLowerCase()],
    ['controlled-variables', p.controls.filter(named).length > 0],
    ['repeats', p.repeats >= 3],
    ['range-of-values', p.values >= 5],
    ['uncertainty', p.uncertaintyStated === true],
  ];
  if (subject === 'biology') checks.push(['control-group', p.hasControlGroup === true]);
  const notes = ['Repeats reduce random error but do not remove systematic error.', 'This checklist is structural; whether the plan answers the question is for you or a teacher to judge.'];
  return { met: checks.filter(([, ok]) => ok).map(([c]) => c), missing: checks.filter(([, ok]) => !ok).map(([c]) => c), notes, final: false };
}

// ---------------------------------------------------------------- biology (F)

export type BiologySkill = 'factual-recall' | 'process-sequencing' | 'diagram-labelling' | 'conceptual-explanation' | 'scientific-comparison';
export const BIOLOGY_SKILLS: readonly BiologySkill[] = ['factual-recall', 'process-sequencing', 'diagram-labelling', 'conceptual-explanation', 'scientific-comparison'];

export function skillOf(q: BiologyQuestion): BiologySkill {
  switch (q.kind) {
    case 'recall': return 'factual-recall';
    case 'sequence': return 'process-sequencing';
    case 'diagram': return 'diagram-labelling';
    case 'explain': return 'conceptual-explanation';
    case 'compare': return 'scientific-comparison';
    default: throw invalid('question.kind');
  }
}

/** Who decides the mark for each skill. Explanations and comparisons are always a person's decision. */
export const BIOLOGY_GRADING: Readonly<Record<BiologySkill, 'answer-key' | 'human-review'>> = {
  'factual-recall': 'answer-key', 'process-sequencing': 'answer-key', 'diagram-labelling': 'answer-key',
  'conceptual-explanation': 'human-review', 'scientific-comparison': 'human-review',
};

export interface BiologyProcess { readonly id: string; readonly topicId: string; readonly title: string; readonly stages: readonly string[] }

/** SYNTHETIC process sequences for development (topic ids from the extended synthetic curriculum); not verified academic content. */
export const SYNTHETIC_BIOLOGY_PROCESSES: readonly BiologyProcess[] = [
  { id: 'proc.mitosis', topicId: 'bx.mitosis', title: 'Stages of mitosis', stages: ['prophase', 'metaphase', 'anaphase', 'telophase', 'cytokinesis'] },
  { id: 'proc.meiosis', topicId: 'bx.meiosis', title: 'Meiosis outline', stages: ['dna replication', 'crossing over', 'homologous chromosomes separate', 'sister chromatids separate', 'four haploid cells'] },
  { id: 'proc.protein-synthesis', topicId: 'bx.protein-synthesis', title: 'Protein synthesis', stages: ['transcription', 'mrna leaves the nucleus', 'ribosome binds mrna', 'trna brings amino acids', 'polypeptide forms'] },
  { id: 'proc.respiration', topicId: 'bx.respiration', title: 'Aerobic respiration', stages: ['glycolysis', 'link reaction', 'krebs cycle', 'oxidative phosphorylation'] },
  { id: 'proc.photosynthesis', topicId: 'bx.photosynthesis', title: 'Photosynthesis', stages: ['light absorbed by chlorophyll', 'light-dependent reactions', 'calvin cycle'] },
];

/** A sequencing question for a process; the key is the stage order, kept with the question for separate storage. */
export function sequencingQuestion(processId: string, marks?: number): BiologyQuestion & { readonly kind: 'sequence' } {
  const p = SYNTHETIC_BIOLOGY_PROCESSES.find((x) => x.id === processId);
  if (p === undefined) throw invalid('processId');
  const m = marks ?? p.stages.length;
  if (!Number.isSafeInteger(m) || m < 1 || m > 20) throw invalid('marks');
  return { kind: 'sequence', id: `q.${p.id}`, order: p.stages, marks: m };
}

export interface SkillMark { readonly skill: BiologySkill; readonly grading: 'answer-key' | 'human-review'; readonly mark: BiologyMark }

/** Marks a biology answer and keeps its skill. A human-review skill is never final, whatever the key words say. */
export function markBiologySkill(q: BiologyQuestion, response: BiologyResponse): SkillMark {
  const skill = skillOf(q);
  const mark = markBiology(q, response);
  const grading = BIOLOGY_GRADING[skill];
  return { skill, grading, mark: grading === 'human-review' && mark.final ? { ...mark, final: false, status: 'review-required' } : mark };
}

export interface SkillSummary {
  readonly skill: BiologySkill;
  readonly finalMarks: number;
  readonly finalMax: number;
  /** Marks waiting for a person; never included in the score. */
  readonly pendingReview: number;
  readonly status: 'no-evidence' | 'awaiting-review' | 'scored';
}

/** One summary per skill, never merged; review-required answers are counted but not scored. */
export function biologySkillSummary(marks: readonly SkillMark[]): readonly SkillSummary[] {
  if (!Array.isArray(marks) || marks.length > LIMITS.attempts) throw tooMany('marks', LIMITS.attempts);
  return BIOLOGY_SKILLS.map((skill) => {
    const mine = marks.filter((m) => m.skill === skill);
    const fin = mine.filter((m) => m.mark.final);
    const pendingReview = mine.length - fin.length;
    return {
      skill, pendingReview,
      finalMarks: fin.reduce((a, m) => a + m.mark.proposedMarks, 0),
      finalMax: fin.reduce((a, m) => a + m.mark.maxMarks, 0),
      status: mine.length === 0 ? 'no-evidence' : fin.length === 0 ? 'awaiting-review' : 'scored',
    };
  });
}

