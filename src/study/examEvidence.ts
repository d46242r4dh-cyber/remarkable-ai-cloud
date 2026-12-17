// Learning evidence from a graded exam (Agent 4, production readiness batch).
//
// A graded answer is the student's own work, marked against the key: evidence about the student. The engine solving a
// question is not, and nothing here reads a solution or an answer key. Only marks given with certainty count:
//   correct, incorrect or partially correct, marked with certainty   one learning event each (activity 'exam');
//   not answered                                                     'skipped', which is never evidence;
//   written answers, paraphrases and unclear marks (not certain)     not recorded: listed for review;
//   a topic outside the curriculum                                   not recorded: listed.
// A calculation engine that verifies the student's numeric answer makes that mark certain (`gradeExam`); the
// engine's own result is never a mark. Events carry the submission time, so one submission can be stored once.
// The result must be the grading of the same paper: a result for another paper, or one that changes a question's
// topic or marks, is refused. Pure: no I/O, no clock.

import type { Curriculum } from './curriculum.ts';
import { parseInstant, toIso } from './clock.ts';
import { invalid } from './errors.ts';
import type { ExamPaper, ExamResult } from './exams.ts';
import type { LearningEventInput, Outcome } from './memory.ts';

export interface ExamEvidence {
  /** One event per answer marked with certainty, and 'skipped' for questions not answered. */
  readonly events: readonly LearningEventInput[];
  /** Questions whose mark is not certain: they count only once reviewed and recorded by the caller. */
  readonly pendingReview: readonly string[];
  /** Questions on topics outside the curriculum: not recorded. */
  readonly outsideCurriculum: readonly string[];
}

const STATUSES: ReadonlySet<string> = new Set(['correct', 'incorrect', 'partially-correct', 'review-required', 'unanswered']);

/** The learning events of a graded exam (see the top of this file). `submittedAt` is the submission time (ISO 8601). */
export function examEvidence(curriculum: Curriculum, paper: ExamPaper, result: ExamResult, submittedAt: string): ExamEvidence {
  const at = toIso(parseInstant(submittedAt, 'submittedAt'));
  if (typeof result !== 'object' || result === null || !Array.isArray(result.results)) throw invalid('exam result');
  if (result.examId !== paper.id) throw invalid('exam result (another exam)');
  if (result.results.length !== paper.questions.length) throw invalid('exam result (questions)');
  const events: LearningEventInput[] = [];
  const pendingReview: string[] = [];
  const outsideCurriculum: string[] = [];
  const seen = new Set<string>();
  for (const r of result.results) {
    const q = typeof r === 'object' && r !== null ? paper.questions.find((x) => x.id === r.questionId) : undefined;
    if (q === undefined || seen.has(q.id)) throw invalid('exam result (questions)');
    seen.add(q.id);
    if (r.topicId !== q.topicId || r.maxMarks !== q.marks || !STATUSES.has(r.status) || typeof r.certain !== 'boolean'
      || typeof r.marks !== 'number' || !Number.isFinite(r.marks) || r.marks < 0 || r.marks > r.maxMarks) throw invalid('exam result (question)');
    const info = curriculum.topic(q.topicId);
    if (info === undefined) { outsideCurriculum.push(q.id); continue; }
    if (!r.certain || r.status === 'review-required') { pendingReview.push(q.id); continue; }
    const outcome: Outcome = r.status === 'unanswered' ? 'skipped' : r.status;
    events.push({
      topicId: q.topicId, subject: info.subject, activity: 'exam', outcome,
      ...(outcome === 'incorrect' || outcome === 'partially-correct' ? { mistake: 'unknown' as const } : {}),
      hintsUsed: 0, difficulty: q.difficulty, question: `exam-question:${q.id}`, at,
    });
  }
  return { events, pendingReview, outsideCurriculum };
}
