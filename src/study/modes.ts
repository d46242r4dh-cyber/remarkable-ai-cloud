// Intelligent tutoring modes (F26, F21; Agent 4).
//
// Eight modes. The contract's StudyMode has seven; 'step-by-step' is local to this module
// until the proposed additive contract change lands (see src/study/README.md).
//
// Exam preparation is a STUDY mode only. Nothing in this module reads or changes activation,
// AI lock, PC lock or exam-lock state; those are enforced before a request ever reaches here.

import type { AnswerDetail, StudyMode } from '../contracts/index.ts';
import { invalid } from './errors.ts';
import type { TopicEstimate } from './difficulty.ts';

export type TutoringMode =
  | 'instant' | 'full-explanation' | 'step-by-step' | 'tutor'
  | 'hint' | 'check-my-work' | 'exam-preparation' | 'adaptive';

export const TUTORING_MODES: readonly TutoringMode[] = ['adaptive', 'instant', 'full-explanation', 'step-by-step', 'tutor', 'hint', 'check-my-work', 'exam-preparation'];
export const DEFAULT_MODE: TutoringMode = 'adaptive';

export type RevealPolicy = 'always' | 'never' | 'on-request' | 'after-attempts' | 'adaptive';
export type RepeatedMistakeStrategy = 'show-worked-example' | 'review-prerequisites' | 'simplify-and-hint' | 'point-to-error' | 'targeted-practice';
export type DifficultyAdjustment = 'none' | 'adaptive' | 'exam-level';

export interface ModePolicy {
  readonly mode: TutoringMode;
  readonly label: string;
  readonly detail: 'minimal' | 'concise' | 'detailed' | 'adaptive';
  readonly reveal: RevealPolicy;
  readonly hintsFirst: boolean;
  readonly maxHints: number;
  readonly showSteps: boolean;
  readonly followUpQuestions: boolean;
  readonly assessUnderstanding: boolean;
  readonly onRepeatedMistakes: RepeatedMistakeStrategy;
  readonly difficulty: DifficultyAdjustment;
}

export const MODE_POLICIES: { readonly [M in TutoringMode]: ModePolicy } = {
  'adaptive': { mode: 'adaptive', label: 'Adaptive learning', detail: 'adaptive', reveal: 'adaptive', hintsFirst: true, maxHints: 3, showSteps: true, followUpQuestions: true, assessUnderstanding: true, onRepeatedMistakes: 'review-prerequisites', difficulty: 'adaptive' },
  'instant': { mode: 'instant', label: 'Instant answer', detail: 'minimal', reveal: 'always', hintsFirst: false, maxHints: 0, showSteps: false, followUpQuestions: false, assessUnderstanding: false, onRepeatedMistakes: 'show-worked-example', difficulty: 'none' },
  'full-explanation': { mode: 'full-explanation', label: 'Full explanation', detail: 'detailed', reveal: 'always', hintsFirst: false, maxHints: 0, showSteps: true, followUpQuestions: false, assessUnderstanding: false, onRepeatedMistakes: 'review-prerequisites', difficulty: 'none' },
  'step-by-step': { mode: 'step-by-step', label: 'Step-by-step solution', detail: 'detailed', reveal: 'always', hintsFirst: false, maxHints: 0, showSteps: true, followUpQuestions: false, assessUnderstanding: false, onRepeatedMistakes: 'show-worked-example', difficulty: 'none' },
  'tutor': { mode: 'tutor', label: 'Interactive tutor', detail: 'adaptive', reveal: 'after-attempts', hintsFirst: true, maxHints: 3, showSteps: true, followUpQuestions: true, assessUnderstanding: true, onRepeatedMistakes: 'simplify-and-hint', difficulty: 'adaptive' },
  'hint': { mode: 'hint', label: 'Hint only', detail: 'minimal', reveal: 'never', hintsFirst: true, maxHints: 3, showSteps: false, followUpQuestions: false, assessUnderstanding: false, onRepeatedMistakes: 'simplify-and-hint', difficulty: 'none' },
  'check-my-work': { mode: 'check-my-work', label: 'Check my work', detail: 'concise', reveal: 'on-request', hintsFirst: true, maxHints: 2, showSteps: false, followUpQuestions: false, assessUnderstanding: true, onRepeatedMistakes: 'point-to-error', difficulty: 'none' },
  'exam-preparation': { mode: 'exam-preparation', label: 'Exam preparation', detail: 'concise', reveal: 'after-attempts', hintsFirst: false, maxHints: 1, showSteps: true, followUpQuestions: true, assessUnderstanding: true, onRepeatedMistakes: 'targeted-practice', difficulty: 'exam-level' },
};

export function isTutoringMode(v: unknown): v is TutoringMode {
  return typeof v === 'string' && (TUTORING_MODES as readonly string[]).includes(v);
}

/** Maps the contract's StudyMode (7 values) onto a tutoring mode. */
export function fromContractMode(mode: StudyMode): TutoringMode {
  if (!isTutoringMode(mode)) throw invalid('mode');
  return mode;
}

/** The nearest contract StudyMode for a tutoring mode (step-by-step → full-explanation). */
export function toContractMode(mode: TutoringMode): StudyMode {
  return mode === 'step-by-step' ? 'full-explanation' : mode;
}

export interface PlanInput {
  readonly mode: TutoringMode;
  /** From AnswerRequest.hintsFirst (default true); hint mode is always hints-only. */
  readonly hintsFirst?: boolean;
  readonly detail?: AnswerDetail;
  /** Attempts the learner already made on this question (0 = first request). */
  readonly attempts?: number;
  /** Hints already given on this question. */
  readonly hintsGiven?: number;
  /** The learner explicitly asked for the full solution. Never honoured in hint mode. */
  readonly solutionRequested?: boolean;
  /** Consecutive recent mistakes on the topic (from learning memory, if enabled). */
  readonly recentMistakes?: number;
  readonly estimate?: TopicEstimate;
  /** Question complexity from the solver/composer (number of steps); used by adaptive detail. */
  readonly steps?: number;
}

export interface TutorPlan {
  readonly mode: TutoringMode;
  readonly policy: ModePolicy;
  /** Whether the complete final answer may be shown. Always false in hint mode. */
  readonly revealAnswer: boolean;
  /** Hint scaffolding level to give now (0 = none, 1 = nudge, 2 = method, 3 = near-complete guidance). */
  readonly hintLevel: 0 | 1 | 2 | 3;
  readonly showSteps: boolean;
  readonly detail: 'minimal' | 'concise' | 'detailed';
  readonly followUpQuestions: boolean;
  readonly assessUnderstanding: boolean;
  readonly repeatedMistakeStrategy: RepeatedMistakeStrategy | null;
  readonly reasons: readonly string[];
}

/** Decides what this response may contain. Pure and deterministic. */
export function planResponse(input: PlanInput): TutorPlan {
  if (!isTutoringMode(input.mode)) throw invalid('mode');
  const policy = MODE_POLICIES[input.mode];
  const attempts = Math.max(0, Math.min(50, Math.floor(input.attempts ?? 0)));
  const hintsGiven = Math.max(0, Math.min(50, Math.floor(input.hintsGiven ?? 0)));
  const recentMistakes = Math.max(0, Math.min(50, Math.floor(input.recentMistakes ?? 0)));
  const hintsFirst = policy.mode === 'hint' ? true : (input.hintsFirst ?? policy.hintsFirst) && policy.hintsFirst;
  const requested = input.solutionRequested === true;
  const reasons: string[] = [];
  const hintsExhausted = hintsGiven >= policy.maxHints;

  let reveal: boolean;
  switch (policy.reveal) {
    case 'always': reveal = true; reasons.push(`${policy.label} mode shows the answer.`); break;
    case 'never': reveal = false; reasons.push('Hint-only mode never reveals the complete solution.'); break;
    case 'on-request': reveal = requested; reasons.push(requested ? 'The full solution was explicitly requested.' : 'Errors are pointed out with hints; the solution is given only on request.'); break;
    case 'after-attempts':
      reveal = requested || (attempts >= 2 && hintsExhausted) || (policy.mode === 'exam-preparation' && attempts >= 1);
      reasons.push(reveal ? 'The answer is shown after your attempt.' : 'Make an attempt first; the answer follows after your attempts.');
      break;
    case 'adaptive':
      if (requested) { reveal = true; reasons.push('The full solution was explicitly requested.'); }
      else if (!hintsFirst) { reveal = true; reasons.push('Hints-first is turned off, so the answer is shown.'); }
      else if (hintsExhausted && attempts >= 1) { reveal = true; reasons.push('All hints were used after an attempt, so the worked solution is shown.'); }
      else { reveal = false; reasons.push('Hints first: a hint is given before the full solution.'); }
      break;
  }
  if (policy.mode === 'hint') reveal = false; // invariant, whatever else was requested

  let hintLevel: 0 | 1 | 2 | 3 = 0;
  if (policy.maxHints > 0 && policy.reveal !== 'always' && !(reveal && !hintsFirst)) {
    hintLevel = Math.min(policy.maxHints, hintsGiven + 1, 3) as 1 | 2 | 3;
  }

  let strategy: RepeatedMistakeStrategy | null = null;
  if (recentMistakes >= 2) {
    strategy = policy.onRepeatedMistakes;
    reasons.push(`Repeated mistakes on this topic (${recentMistakes}): ${strategy.replace(/-/g, ' ')}.`);
    if (strategy === 'simplify-and-hint' && hintLevel > 0 && hintLevel < 3) hintLevel = (hintLevel + 1) as 2 | 3;
  }

  let detail: 'minimal' | 'concise' | 'detailed';
  if (input.detail === 'concise') detail = 'concise';
  else if (input.detail === 'detailed') detail = 'detailed';
  else if (policy.detail !== 'adaptive') detail = policy.detail;
  else {
    const complex = (input.steps ?? 0) >= 4;
    const struggling = recentMistakes >= 2 || (input.estimate !== undefined && input.estimate.evidence === 'sufficient' && input.estimate.mastery < 0.45);
    const confident = input.estimate !== undefined && input.estimate.evidence === 'sufficient' && input.estimate.mastery >= 0.85 && input.estimate.uncertainty <= 0.15;
    detail = struggling || complex ? 'detailed' : 'concise';
    if (confident) reasons.push('Strong recorded mastery: the response stays brief.');
    reasons.push(struggling ? 'More detail because this topic has been difficult recently.' : complex ? 'More detail because the problem has several steps.' : 'Concise detail for a simple question.');
  }
  if (policy.mode === 'instant') detail = 'minimal';

  return {
    mode: policy.mode, policy, revealAnswer: reveal, hintLevel,
    // Worked steps lead to the answer, so they are only shown when the answer may be revealed.
    showSteps: policy.showSteps && reveal,
    detail,
    followUpQuestions: policy.followUpQuestions,
    assessUnderstanding: policy.assessUnderstanding,
    repeatedMistakeStrategy: strategy,
    reasons,
  };
}
