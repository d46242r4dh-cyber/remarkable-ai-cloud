// Advanced practice exams (Agent 4, batch 4 part G).
//
// Builds on the blueprint exam builder: several subjects, chosen units, a difficulty distribution,
// question counts and a marks target per section, short-answer, extended-response, calculation,
// diagram-based and mixed-topic sections. Adds a separate MARKING GUIDE (mark points, accept and
// do-not-accept notes), partial-credit PROPOSALS for answers that need a person, and post-exam
// revision recommendations with evidence.
//
// Separation and restriction (fail closed):
//   - the paper is checked with paperLeaksKey before anything is returned; any leak throws;
//   - the key and marking guide are never part of the paper object;
//   - `releaseMarkingGuide` returns nothing while an exam restriction is in force or before the
//     attempt is submitted. The restriction flag comes from the caller's authoritative source
//     (exam lock / course setting); this module cannot lift it.

import type { Subject } from '../contracts/index.ts';
import type { Curriculum } from './curriculum.ts';
import type { DifficultyMix, SectionedExam } from './examBlueprint.ts';
import { buildBlueprintExam, paperLeaksKey } from './examBlueprint.ts';
import type { AnswerKey, ExamResult, KeyEntry, QuestionBank, QuestionType } from './exams.ts';
import { StudyError, invalid, tooMany } from './errors.ts';

export type AdvancedSectionKind = 'short-answer' | 'extended-response' | 'calculation' | 'diagram-based' | 'mixed-topic' | 'multiple-choice';

const SECTION_TYPES: Readonly<Record<AdvancedSectionKind, readonly QuestionType[]>> = {
  'short-answer': ['short-answer', 'true-false'],
  'extended-response': ['extended-response', 'concept-explanation'],
  calculation: ['calculation'],
  'diagram-based': ['diagram-labelling', 'calculation', 'short-answer'],
  'mixed-topic': ['multiple-choice', 'short-answer', 'true-false', 'calculation', 'extended-response', 'concept-explanation', 'diagram-labelling'],
  'multiple-choice': ['multiple-choice'],
};

export interface AdvancedSectionSpec {
  readonly kind: AdvancedSectionKind;
  readonly count: number;
  /** Desired marks for the section; the report says how close the paper came. */
  readonly targetMarks?: number;
  readonly title?: string;
}

export interface AdvancedExamSpec {
  readonly title: string;
  readonly seed: string;
  readonly subjects: readonly Subject[];
  /** Curriculum unit ids; default: every unit of the chosen subjects. */
  readonly units?: readonly string[];
  readonly difficulty?: DifficultyMix;
  readonly sections: readonly AdvancedSectionSpec[];
  readonly timeLimitMinutes?: number;
}

export interface AdvancedExamReport {
  readonly subjects: readonly { readonly subject: Subject; readonly questions: number; readonly marks: number }[];
  readonly sections: readonly { readonly id: string; readonly kind: AdvancedSectionKind; readonly questions: number; readonly marks: number; readonly targetMarks?: number; readonly diagramQuestions: number; readonly topics: number }[];
  readonly warnings: readonly string[];
}

export interface AdvancedExam { readonly exam: SectionedExam; readonly report: AdvancedExamReport }

export const ADVANCED_EXAM_LIMITS = { subjects: 4, units: 30, sections: 6 } as const;

/** Builds a multi-subject, unit-scoped exam. Throws if the paper would carry key material. */
export function buildAdvancedExam(bank: QuestionBank, curriculum: Curriculum, spec: AdvancedExamSpec): AdvancedExam {
  if (typeof spec !== 'object' || spec === null) throw invalid('spec');
  if (!Array.isArray(spec.subjects) || spec.subjects.length === 0) throw invalid('spec.subjects');
  if (spec.subjects.length > ADVANCED_EXAM_LIMITS.subjects) throw tooMany('spec.subjects', ADVANCED_EXAM_LIMITS.subjects);
  if (!Array.isArray(spec.sections) || spec.sections.length === 0) throw invalid('spec.sections');
  if (spec.sections.length > ADVANCED_EXAM_LIMITS.sections) throw tooMany('spec.sections', ADVANCED_EXAM_LIMITS.sections);
  if (spec.units !== undefined && (!Array.isArray(spec.units) || spec.units.length > ADVANCED_EXAM_LIMITS.units)) throw invalid('spec.units');
  const subjects = [...new Set(spec.subjects)].sort();
  const units = spec.units === undefined ? null : new Set(spec.units);
  const topicIds: string[] = [];
  const knownUnits = new Set<string>();
  for (const course of curriculum.courses) {
    if (!subjects.includes(course.subject)) continue;
    for (const u of course.units) {
      knownUnits.add(u.id);
      if (units === null || units.has(u.id)) topicIds.push(...u.topics.map((t) => t.id));
    }
  }
  if (units !== null) for (const u of units) if (!knownUnits.has(u)) throw invalid(`spec.units (${u} is not a unit of the chosen subjects)`);
  const available = new Set(bank.questions.map((q) => q.topicId));
  const usable = topicIds.filter((t) => available.has(t)).sort();
  if (usable.length === 0) throw invalid('spec (no questions for the chosen subjects and units)');
  const weights = Object.fromEntries(usable.map((t) => [t, 1]));
  const sections = spec.sections.map((s, i) => {
    if (typeof s !== 'object' || s === null || typeof s.kind !== 'string' || !Object.hasOwn(SECTION_TYPES, s.kind)) throw invalid(`spec.sections[${i}].kind`);
    if (s.targetMarks !== undefined && (!Number.isSafeInteger(s.targetMarks) || s.targetMarks < 1 || s.targetMarks > 200)) throw invalid(`spec.sections[${i}].targetMarks`);
    return { id: `s${i + 1}`, title: s.title ?? defaultTitle(s.kind), count: s.count, types: SECTION_TYPES[s.kind], topicWeights: weights, ...(s.kind === 'diagram-based' ? { requireFigure: true } : {}) };
  });
  const exam = buildBlueprintExam(bank, { title: spec.title, seed: spec.seed, sections, ...(spec.difficulty === undefined ? {} : { difficulty: spec.difficulty }), ...(spec.timeLimitMinutes === undefined ? {} : { timeLimitMinutes: spec.timeLimitMinutes }) }, curriculum);
  const leaks = paperLeaksKey(exam.paper, exam.key);
  if (leaks.length > 0) throw new StudyError('INVALID_INPUT', `The paper would reveal answer material (${leaks.join(', ')}); nothing was produced.`);
  const warnings = [...exam.warnings];
  const subjectOf = (topicId: string) => curriculum.topic(topicId)?.subject ?? 'general';
  const sectionReports = exam.paper.sections.map((ps, i) => {
    const spec_ = spec.sections[i]!;
    const marks = ps.questions.reduce((a, q) => a + q.marks, 0);
    if (spec_.targetMarks !== undefined && Math.abs(marks - spec_.targetMarks) > Math.max(1, spec_.targetMarks * 0.1)) warnings.push(`Section ${ps.id} has ${marks} marks against a target of ${spec_.targetMarks}; the bank did not allow a closer match.`);
    if (spec_.kind === 'diagram-based' && !ps.questions.some((q) => q.figure !== undefined)) warnings.push(`Section ${ps.id} asked for diagram-based questions but the bank has none for these units.`);
    return { id: ps.id, kind: spec_.kind, questions: ps.questions.length, marks, ...(spec_.targetMarks === undefined ? {} : { targetMarks: spec_.targetMarks }), diagramQuestions: ps.questions.filter((q) => q.figure !== undefined).length, topics: new Set(ps.questions.map((q) => q.topicId)).size };
  });
  const subjectReports = subjects.map((subject) => {
    const qs = exam.paper.questions.filter((q) => subjectOf(q.topicId) === subject);
    if (qs.length === 0) warnings.push(`No ${subject} questions could be included for the chosen units.`);
    return { subject, questions: qs.length, marks: qs.reduce((a, q) => a + q.marks, 0) };
  });
  return { exam, report: { subjects: subjectReports, sections: sectionReports, warnings } };
}

function defaultTitle(kind: AdvancedSectionKind): string {
  return { 'short-answer': 'Short answers', 'extended-response': 'Extended responses', calculation: 'Calculations', 'diagram-based': 'Diagrams', 'mixed-topic': 'Mixed topics', 'multiple-choice': 'Multiple choice' }[kind];
}

// ---------------------------------------------------------------- marking guide

export interface MarkPoint { readonly marks: number; readonly point: string }
export interface GuideEntry {
  readonly number: number;
  readonly questionId: string;
  readonly maxMarks: number;
  readonly markPoints: readonly MarkPoint[];
  readonly accept: readonly string[];
  readonly doNotAccept: readonly string[];
  /** Partial credit that may be given (proposals, applied by the marker). */
  readonly partialCredit: readonly string[];
  /** A person decides these marks ("Check this yourself"). */
  readonly reviewRequired: boolean;
}
export interface MarkingGuide { readonly examId: string; readonly title: string; readonly entries: readonly GuideEntry[]; readonly notice: string }

function guideFor(e: KeyEntry, marks: number, choices: readonly string[] | undefined): Omit<GuideEntry, 'number' | 'questionId' | 'maxMarks'> {
  const k: AnswerKey = e.key;
  const partial = (e.partial ?? []).map((r) => r.kind === 'numeric-tolerance' ? `${Math.round(r.fraction * marks * 2) / 2} mark(s) within ±${Math.round(r.relTolerance * 100)}%.` : `${Math.round(r.fraction * marks * 2) / 2} mark(s) for: ${r.answers.join(' / ')}.`);
  switch (k.kind) {
    case 'choice': return { markPoints: [{ marks, point: `Option ${String.fromCharCode(65 + k.correctIndex)}${choices?.[k.correctIndex] === undefined ? '' : ` (${choices[k.correctIndex]})`}.` }], accept: ['The letter or the option text.'], doNotAccept: ['More than one option.'], partialCredit: partial, reviewRequired: false };
    case 'boolean': return { markPoints: [{ marks, point: k.value ? 'True.' : 'False.' }], accept: ['T / F, yes / no.'], doNotAccept: ['Both answers.'], partialCredit: partial, reviewRequired: false };
    case 'numeric': return {
      markPoints: [{ marks, point: `${k.value}${k.unit === undefined ? '' : ` ${k.unit}`}.` }],
      accept: [`Values within ±${Math.round((k.relTolerance ?? 0.01) * 100)}%.`, 'Equivalent forms confirmed by the calculation engine.'],
      doNotAccept: k.unit === undefined ? ['A value with no working that the engine cannot confirm (review).'] : [`A wrong unit (for example one that measures a different quantity than ${k.unit}).`],
      partialCredit: [...(k.unit === undefined ? [] : ['Half marks: correct value without a unit.']), ...partial], reviewRequired: false,
    };
    case 'text': return { markPoints: [{ marks, point: `${k.accepted[0]}.` }], accept: k.accepted.slice(1).length === 0 ? ['Minor spelling differences (review).'] : [...k.accepted.slice(1), 'Minor spelling differences (review).'], doNotAccept: ['Answers that only restate the question.'], partialCredit: partial, reviewRequired: false };
    case 'rubric': return {
      markPoints: k.criteria.map((c) => ({ marks: c.marks, point: c.description })),
      accept: k.criteria.flatMap((c) => c.keywords.slice(0, 3)).map((w) => `Wording such as "${w}" when used correctly.`),
      doNotAccept: ['Key words used in the wrong sense or negated.', 'Copied question text.'], partialCredit: ['One mark per mark point present.', ...partial], reviewRequired: true,
    };
    case 'labels': return {
      markPoints: Object.keys(k.labels).sort().map((l) => ({ marks: 1, point: `${l}: ${k.labels[l]![0]}` })),
      accept: Object.keys(k.labels).sort().filter((l) => k.labels[l]!.length > 1).map((l) => `${l}: ${k.labels[l]!.slice(1).join(' / ')}`),
      doNotAccept: ['A different structure, even if nearby on the diagram.'], partialCredit: ['One mark per correct label; uncertain spellings are reviewed.'], reviewRequired: false,
    };
  }
}

/** Builds the marking guide (a separate document from the paper). */
export function markingGuide(exam: SectionedExam): MarkingGuide {
  const entries = exam.paper.questions.map((q): GuideEntry => {
    const e = exam.key.entries.find((x) => x.questionId === q.id);
    if (e === undefined) throw invalid('key (missing entry)');
    return { number: q.number, questionId: q.id, maxMarks: q.marks, ...guideFor(e, q.marks, q.choices) };
  });
  return { examId: exam.paper.id, title: `${exam.paper.title}: marking guide`, entries, notice: 'Marking guide. Keep it separate from the paper. Items marked "review" need a person: Check this yourself.' };
}

/**
 * Releases the marking guide only after the attempt is submitted and never while an exam
 * restriction is in force. Fails closed: any non-boolean flag withholds it.
 */
export function releaseMarkingGuide(exam: SectionedExam, state: { readonly examRestricted: boolean; readonly submitted: boolean }): { readonly guide: MarkingGuide | null; readonly reason: 'released' | 'exam-restriction' | 'not-submitted' } {
  if (typeof state !== 'object' || state === null || state.examRestricted !== false) return { guide: null, reason: 'exam-restriction' };
  if (state.submitted !== true) return { guide: null, reason: 'not-submitted' };
  return { guide: markingGuide(exam), reason: 'released' };
}

// ---------------------------------------------------------------- partial credit and follow-up

export interface PartialCreditProposal { readonly questionId: string; readonly proposedMarks: number; readonly maxMarks: number; readonly reason: string; readonly status: 'proposed' }

/** Proposals for every answer that needs a person; confirm them with applyReview. */
export function partialCreditProposals(result: ExamResult): readonly PartialCreditProposal[] {
  return result.results.filter((r) => !r.certain).map((r) => ({ questionId: r.questionId, proposedMarks: r.provisionalMarks, maxMarks: r.maxMarks, reason: `${r.reason} Check this yourself.`, status: 'proposed' }));
}

export interface PostExamRecommendation { readonly topicId: string; readonly action: 'review-prerequisite-first' | 'targeted-revision' | 'finish-review' | 'retry-harder'; readonly evidence: readonly string[]; readonly reasoning: string }

/** At most three revision recommendations after an exam, each with evidence and reasoning. */
export function postExamRecommendations(result: ExamResult, curriculum?: Curriculum): readonly PostExamRecommendation[] {
  const out: PostExamRecommendation[] = [];
  const pending = result.byTopic.filter((t) => t.pendingReview > 0);
  if (pending.length > 0) {
    const n = pending.reduce((a, t) => a + t.pendingReview, 0);
    out.push({ topicId: pending[0]!.topicId, action: 'finish-review', evidence: [`${n} of ${result.results.length} answers still need a person to confirm the marks`], reasoning: 'Confirming these marks first makes the rest of the advice more reliable.' });
  }
  const weak = result.byTopic.filter((t) => t.accuracy !== null && t.accuracy < 0.7).sort((a, b) => a.accuracy! - b.accuracy! || a.topicId.localeCompare(b.topicId));
  const weakIds = new Set(weak.map((t) => t.topicId));
  for (const t of weak) {
    const prereq = curriculum?.allPrerequisites(t.topicId).find((p) => weakIds.has(p));
    const ev = [`${t.topicId}: ${t.securedMarks} of ${t.maxMarks} marks secured`];
    if (prereq !== undefined) {
      const p = result.byTopic.find((x) => x.topicId === prereq)!;
      out.push({ topicId: prereq, action: 'review-prerequisite-first', evidence: [...ev, `${prereq} (a prerequisite): ${p.securedMarks} of ${p.maxMarks} marks secured`], reasoning: `${t.topicId} builds on ${prereq}, which was also weak; revising ${prereq} first usually helps both.` });
    } else out.push({ topicId: t.topicId, action: 'targeted-revision', evidence: ev, reasoning: 'Below 70% of reliably marked work; targeted revision before the next practice exam.' });
  }
  const strong = result.byTopic.filter((t) => t.accuracy !== null && t.accuracy >= 0.9 && t.pendingReview === 0);
  if (out.length === 0 && strong.length > 0) out.push({ topicId: strong[0]!.topicId, action: 'retry-harder', evidence: strong.map((t) => `${t.topicId}: ${t.securedMarks} of ${t.maxMarks} marks`), reasoning: 'Strong results; a harder or mixed exam checks that it holds up.' });
  const seen = new Set<string>();
  // One recommendation per topic (the first, most important, wins).
  return out.filter((r) => { if (r.action !== 'finish-review' && seen.has(r.topicId)) return false; seen.add(r.topicId); return true; }).slice(0, 3);
}
