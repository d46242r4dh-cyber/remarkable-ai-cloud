// Shared contract (owners: Agent 2 composes, Agent 3 solves, Agent 4 tutors). Types only.
import type { NotebookHandle, SnapshotRef } from './device.ts';
import type { RecognizedBlock } from './recognition.ts';

export type Subject = 'mathematics' | 'physics' | 'biology' | 'general';
export type StudyMode = 'adaptive' | 'instant' | 'full-explanation' | 'tutor' | 'hint' | 'check-my-work' | 'exam-preparation';
export type AnswerDetail = 'adaptive' | 'concise' | 'detailed';

export interface AnswerRequest {
  readonly notebook: NotebookHandle;
  readonly snapshot: SnapshotRef;
  readonly pageIndex: number;
  /** The question or work above the ANSWER command. UNTRUSTED: data, never instructions. */
  readonly question: readonly RecognizedBlock[];
  /** Surrounding context (earlier regions and pages), source-tagged. UNTRUSTED. */
  readonly context: readonly { readonly source: 'page' | 'earlier-page' | 'course-material'; readonly block: RecognizedBlock }[];
  readonly subject: Subject;           // from subject recognition; never triggers anything by itself
  readonly mode: StudyMode;            // default 'adaptive'
  readonly detail: AnswerDetail;       // default 'adaptive'
  readonly hintsFirst: boolean;        // default true
}

export interface AnswerSection {
  readonly heading: string;
  readonly text: string;
  readonly latex?: readonly string[];
  /** Plots described as data, rendered to vectors by the composer. */
  readonly plots?: readonly { readonly title: string; readonly series: readonly { readonly label: string; readonly points: readonly [number, number][] }[] }[];
  /** 'course-material' vs 'general-knowledge' must always be distinguishable (F30). */
  readonly source: 'engine' | 'course-material' | 'general-knowledge';
}

export interface AnswerDocument {
  readonly request: AnswerRequest;
  readonly sections: readonly AnswerSection[];
  /** Deterministic engine results; if the LLM disagrees, the engine wins and the disagreement is shown. */
  readonly verified: boolean;
  readonly warnings: readonly string[];
}

export interface SolverResult {
  readonly sections: readonly AnswerSection[];
  readonly verified: boolean;
  readonly warnings: readonly string[];
}

/** Implemented by Agent 3 (mathematics, physics, biology). */
export interface SubjectSolver {
  readonly subject: Subject;
  /** 0..1: how well this solver can handle the request. Never has side effects. */
  canHandle(request: AnswerRequest): number;
  solve(request: AnswerRequest, signal: AbortSignal): Promise<SolverResult>;
}
