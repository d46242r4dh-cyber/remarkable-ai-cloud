// Exam integrity across generation, composition, storage and release (batch 5 part H, Agent 4).
//
// The exam restriction flag comes from the caller's authoritative source (Agent 6 / course setting);
// this module never lifts it and fails closed on anything that is not exactly `false`.
//
// - Generation: graph-interpretation questions are built with the key outside the prompt and figure.
// - Composition: `assertNoKeyLeak` (presentation.ts) checks every learner-visible string, now
//   including figure labels and document metadata (batch 5).
// - Storage: `examStorageRecords` never combines the paper and key in one record, seals the key until
//   release, and persists nothing while learning storage is disabled.
// - Release: `releaseAnswerKey` follows `releaseMarkingGuide`; `stillReleased` re-checks a cached
//   release against the current state, so a restriction set later withdraws it (stale authorization).
// - Grading: `unsupportedCorrect` finds any mark secured without certainty; there must be none.

import type { Subject } from '../contracts/index.ts';
import type { SectionedExam } from './examBlueprint.ts';
import { invalid } from './errors.ts';
import type { AnswerKeySheet, BankQuestion, BuiltExam, ExamPaper, ExamResult } from './exams.ts';
import { validateQuestion } from './exams.ts';
import type { GraphFeature } from './scienceLearning.ts';
import { graphFeatureQuantity } from './scienceLearning.ts';

export interface ExamState {
  readonly examRestricted: boolean;
  readonly submitted: boolean;
  /** Learning storage enabled (memory on). */
  readonly storageEnabled: boolean;
}

// ---------------------------------------------------------------- generation

export interface GraphQuestionSpec {
  readonly id: string;
  readonly topicId: string;
  readonly subject: Subject;
  readonly difficulty: number;
  readonly marks?: number;
  readonly x: { readonly label: string; readonly unit: string };
  readonly y: { readonly label: string; readonly unit: string };
  readonly feature: Exclude<GraphFeature, 'value'>;
}

const SAFE_LABEL = /^[A-Za-z ]{1,40}$/;

/**
 * A graph-interpretation question: what quantity does the gradient or area represent? The key is
 * derived from the axis units. Axis labels must not name the answer (checked here and again by the
 * composition leak check).
 */
export function graphInterpretationQuestion(spec: GraphQuestionSpec): BankQuestion {
  if (typeof spec !== 'object' || spec === null || !['gradient', 'area'].includes(spec.feature)) throw invalid('spec');
  if (!SAFE_LABEL.test(spec.x?.label ?? '') || !SAFE_LABEL.test(spec.y?.label ?? '')) throw invalid('spec.axisLabel');
  const quantity = graphFeatureQuantity(spec.x.unit, spec.y.unit, spec.feature);
  if (quantity === null) throw invalid('spec (the feature does not correspond to a known quantity)');
  const answer = quantity.replace(/-/g, ' ');
  const shown = `${spec.x.label} ${spec.y.label} ${spec.x.unit} ${spec.y.unit}`.toLowerCase();
  if (shown.includes(answer) || shown.includes(quantity)) throw invalid('spec (an axis label names the answer)');
  return validateQuestion({
    id: spec.id, type: 'short-answer', topicId: spec.topicId, subject: spec.subject, difficulty: spec.difficulty, marks: spec.marks ?? 1, source: 'synthetic',
    prompt: `The graph plots ${spec.y.label} (${spec.y.unit}) against ${spec.x.label} (${spec.x.unit}). What quantity does the ${spec.feature === 'gradient' ? 'gradient' : 'area under the line'} represent?`,
    figure: { description: `Line graph: ${spec.y.label} on the vertical axis, ${spec.x.label} on the horizontal axis.` },
    key: { kind: 'text', accepted: [answer, quantity] },
    explanation: `The ${spec.feature} has units of ${spec.feature === 'gradient' ? `${spec.y.unit} per ${spec.x.unit}` : `${spec.y.unit} times ${spec.x.unit}`}, which is ${answer}.`,
  });
}

// ---------------------------------------------------------------- storage

export type ExamRecordKind = 'paper' | 'answer-key';
export interface ExamStorageRecord {
  readonly kind: ExamRecordKind;
  readonly examId: string;
  /** Sealed records must not be shown until `releaseAnswerKey` releases them. */
  readonly sealed: boolean;
  readonly content: ExamPaper | AnswerKeySheet;
}

const flagsOk = (s: ExamState) => typeof s === 'object' && s !== null;

/** What may be persisted. Paper and key are always separate records; nothing is kept with storage off. */
export function examStorageRecords(exam: BuiltExam | SectionedExam, state: ExamState): { readonly records: readonly ExamStorageRecord[]; readonly reason: 'stored-separately' | 'storage-disabled' } {
  if (!flagsOk(state) || state.storageEnabled !== true) return { records: [], reason: 'storage-disabled' };
  const sealed = state.examRestricted !== false || state.submitted !== true;
  return {
    reason: 'stored-separately',
    records: [
      { kind: 'paper', examId: exam.paper.id, sealed: false, content: exam.paper },
      { kind: 'answer-key', examId: exam.key.examId, sealed, content: exam.key },
    ],
  };
}

// ---------------------------------------------------------------- release

export interface KeyRelease { readonly key: AnswerKeySheet | null; readonly reason: 'released' | 'exam-restriction' | 'not-submitted'; readonly examId: string }

/** Releases the answer key only after submission and never under an exam restriction (fails closed). */
export function releaseAnswerKey(exam: BuiltExam | SectionedExam, state: Pick<ExamState, 'examRestricted' | 'submitted'>): KeyRelease {
  if (!flagsOk(state as ExamState) || state.examRestricted !== false) return { key: null, reason: 'exam-restriction', examId: exam.paper.id };
  if (state.submitted !== true) return { key: null, reason: 'not-submitted', examId: exam.paper.id };
  return { key: exam.key, reason: 'released', examId: exam.paper.id };
}

/** A cached release is shown only if releasing again now would still succeed. */
export function stillReleased(previous: KeyRelease, exam: BuiltExam | SectionedExam, current: Pick<ExamState, 'examRestricted' | 'submitted'>): KeyRelease {
  if (previous.examId !== exam.paper.id) return { key: null, reason: 'exam-restriction', examId: exam.paper.id };
  return releaseAnswerKey(exam, current);
}

// ---------------------------------------------------------------- grading

/** Question ids where marks were secured without certainty (must be empty). */
export function unsupportedCorrect(result: ExamResult): readonly string[] {
  return result.results.filter((q) => q.marks > 0 && !q.certain).map((q) => q.questionId);
}
