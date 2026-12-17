// StudyService implementation and the extended study engine (Agent 4).
//
// `createStudyEngine` returns an object that implements the shared StudyService contract
// exactly, plus richer methods (tutoring, decks, exams, practice plans, weaknesses,
// dashboards) that Agent 2 can call directly. Dependencies are injected: PrivateStore for
// persistence, an optional LlmProvider (local, through Agent 1's guard), a Clock, a curriculum
// and a question bank. Defaults are the clearly labelled synthetic examples.

import type { AnswerRequest, AnswerSection, LearningRecord, LlmProvider, PrivateStore, RecognitionResult, SolverResult, StudyService, Subject } from '../contracts/index.ts';
import type { Clock } from './clock.ts';
import { dateToDay, dayToIso, parseInstant, systemClock, utcDay } from './clock.ts';
import type { TopicMastery } from './mastery.ts';
import type { SchedulePlan } from './planner.ts';
import { planSchedule, reschedulePlan, SCHEDULE_LIMITS } from './planner.ts';
import { analyzeMastery } from './mastery.ts';
import { SYNTHETIC_COURSES } from './curricula.synthetic.ts';
import type { Curriculum } from './curriculum.ts';
import { createCurriculum } from './curriculum.ts';
import type { DifficultyConfig } from './difficulty.ts';
import { difficultyConfig, estimateTopic } from './difficulty.ts';
import { checkSignal, invalid, needsClarification, StudyError, tooMany } from './errors.ts';
import { cardSaveDecision } from './cardBuilders.ts';
import type { BuiltExam, CalculationChecker, ExamOptions, ExamResult, QuestionBank } from './exams.ts';
import { buildExam, createQuestionBank, gradeExam, toContractExam } from './exams.ts';
import type { ExamBlueprint, SectionedExam, SectionedResult } from './examBlueprint.ts';
import { buildBlueprintExam, gradeSectionedExam } from './examBlueprint.ts';
import { examEvidence } from './examEvidence.ts';
import type { Deck } from './flashcards.ts';
import { adoptRevision, createDeck, deleteDeck, generateCards, loadDeck, saveDeck } from './flashcards.ts';
import { newSrsState } from './srs.ts';
import { onDeletion, withStoreLock, withStoreRetry } from './storage.ts';
import type { StoreLayout } from './storeLayout.ts';
import { studyStoreFor } from './storeLayout.ts';
import type { CardFilter, DeckExport, ExportFormat, ReviewSessionPlan, ReviewStatistics } from './deckTools.ts';
import { buildReviewSession, exportDeck, reviewStatistics } from './deckTools.ts';
import { LIMITS } from './limits.ts';
import type { LearningMemory } from './memory.ts';
import { createLearningMemory, DEFAULT_SCOPE, questionKey, topicIdFromLabel } from './memory.ts';
import type { TutoringMode, TutorPlan } from './modes.ts';
import { fromContractMode, isTutoringMode, planResponse } from './modes.ts';
import { extractNotes, readQuestion, validateNotes } from './notes.ts';
import type { PracticePlan, StudyGoal } from './practice.ts';
import { recommendPractice } from './practice.ts';
import type { Dashboard } from './progress.ts';
import { buildDashboard } from './progress.ts';
import { SYNTHETIC_QUESTIONS } from './questionBank.synthetic.ts';
import type { GuideFormat, StudyGuide } from './studyGuide.ts';
import { buildStudyGuide, GUIDE_MODEL_NOT_USED, renderGuideText } from './studyGuide.ts';
import { cleanText, normalizeForCompare, requireId } from './text.ts';

/** Unsaved working decks kept per process while memory is off. */
const WORKING_DECKS = 20;
import type { TutorResponse } from './tutor.ts';
import { composeTutorResponse, guardedLlmHints, sanitizeSections } from './tutor.ts';
import { buildGuardContext } from './guard.ts';
import type { CardForecast, PlanKind, RevisionPlan, TopicDemand } from './revision.ts';
import { planRevision, PLANNER_LIMITS } from './revision.ts';
import type { CoverageReport, CurriculumRecommendation } from './curriculumTools.ts';
import type { SolutionAuthorization } from './authorization.ts';
import { decideAuthorization } from './authorization.ts';
import { checkReadiness, curriculumCoverage, mapNotesToCurriculum, recommendFromCurriculum } from './curriculumTools.ts';
import type { ProfileStore } from './profile.ts';
import { createProfileStore, misconceptionId } from './profile.ts';
import type { SessionEvent, SessionManager, SessionRecord, SessionSummary } from './session.ts';
import { createSessionManager, renderActions, SESSION_LIMITS, summarizeSession } from './session.ts';
import type { TopicResolution } from './questionTopics.ts';
import { resolveQuestionTopic } from './questionTopics.ts';
import type { WeaknessReport } from './weakness.ts';
import { analyzeWeaknesses, weakTopicIds } from './weakness.ts';

export interface StudyDeps {
  readonly store: PrivateStore;
  /**
   * Store layout. Default: plain (today's keys). `{ kind: 'production', create }` uses
   * compare-and-set with keys that meet the CC-2 caller rule (storeLayout.ts); `create` is the
   * integrator's binding of the store's create-if-absent primitive. Not enabled by default (OD-2).
   */
  readonly storeLayout?: StoreLayout;
  readonly clock?: Clock;
  readonly llm?: LlmProvider;
  readonly curriculum?: Curriculum;
  readonly bank?: QuestionBank;
  readonly difficulty?: Partial<DifficultyConfig>;
  readonly checker?: CalculationChecker;
  /**
   * When a flashcard deck is written. PENDING owner decision OD-9: leave unset. Default
   * 'automatic' (today): saved automatically while learning memory is on; an explicit save also
   * works with memory off (card content only). 'explicit-with-memory' prepares Agent 5's option (a)
   * with ONE setting for memory and learning storage: saved only on an explicit save while memory
   * is on (cardSaveDecision); with memory off an explicit save is refused visibly.
   */
  readonly deckSaving?: DeckSaving;
  /**
   * Reads the exam restriction NOW (Agent 6 S9-X4); the integrator binds it to its lock reader and
   * returns `false` only when no exam lock is active and the bridge AI may be used. Anything but
   * exactly `false`, or a throw, counts as restricted. It must answer promptly (it is awaited).
   * - Read before each model call and again before each release of model text, tutoring or session content.
   * - It adds to a call's own `examRestricted`; it never relaxes it.
   * - The contract `studyGuide` has no exam state of its own: without this reader it asks no model.
   */
  readonly examRestriction?: () => boolean | Promise<boolean>;
}

/** Flashcard deck saving (OD-9, pending): see `StudyDeps.deckSaving`. */
export type DeckSaving = 'automatic' | 'explicit-with-memory';

export interface TutorOptions {
  /** Overrides request.mode (for example 'step-by-step', which the contract cannot express yet). */
  readonly mode?: TutoringMode;
  readonly solver?: SolverResult | null;
  readonly attempts?: number;
  readonly hintsGiven?: number;
  /** Explicit learner request for the solution. Only the boolean `true` counts; never inferred from note text. */
  readonly solutionRequested?: boolean;
  /** Learning-memory scope (notebookScope / courseScope); memory is read only when enabled. */
  readonly scope?: string;
  /** The exam state from the caller (Agent 2's lock reader). Only `false` (no exam) can release a solution: an omitted, null or non-boolean state is treated as an exam (fails closed, Agent 6 S9-X1). */
  readonly examRestricted?: boolean;
  readonly signal?: AbortSignal;
  /**
   * Agent 3's learning signal for this question, if the caller has it. Used only to name the curriculum topic when the
   * question's words and form name none (`questionTopic`); never as evidence of what the student knows. A malformed
   * signal is ignored. Not the AbortSignal `signal`.
   */
  readonly solverSignal?: unknown;
}

export interface TutorResult { readonly response: TutorResponse; readonly plan: TutorPlan; readonly topicId: string | null }

/** One rendered turn of a guided tutoring session. */
export interface SessionTurn {
  readonly session: SessionRecord;
  /** Rendered, guard-screened sections for this turn. */
  readonly sections: readonly AnswerSection[];
  /** Sections withheld by the answer guard. */
  readonly withheld: number;
  /** True when the session state is stored (memory enabled and a scope given). */
  readonly persisted: boolean;
  readonly summary: SessionSummary;
  readonly warnings: readonly string[];
  /** The solution-authorization decision applied to this turn. */
  readonly authorization: SolutionAuthorization;
}

export interface SessionStartOptions {
  readonly mode?: TutoringMode;
  readonly scope?: string;
  /** Verified solver result (Agent 3); its step sections set the number of guided steps. */
  readonly solver?: SolverResult | null;
  readonly totalSteps?: number;
  /** The exam state from the caller (Agent 2's lock reader). Only `false` (no exam) can release a solution: an omitted, null or non-boolean state is treated as an exam (fails closed, Agent 6 S9-X1). */
  readonly examRestricted?: boolean;
  readonly signal?: AbortSignal;
  /**
   * Agent 3's learning signal for this question, if the caller has it. Used only to name the curriculum topic when the
   * question's words and form name none (`questionTopic`); never as evidence of what the student knows. A malformed
   * signal is ignored. Not the AbortSignal `signal`.
   */
  readonly solverSignal?: unknown;
}

export interface SessionTurnOptions {
  readonly scope?: string;
  /** The same question again (untrusted). Used only for screening; it must match the session's question fingerprint. */
  readonly request?: AnswerRequest;
  readonly solver?: SolverResult | null;
  /** Optimistic concurrency: the `turns` value the caller last saw. */
  readonly expectedTurns?: number;
  /** The exam state from the caller (Agent 2's lock reader). Only `false` (no exam) can release a solution: an omitted, null or non-boolean state is treated as an exam (fails closed, Agent 6 S9-X1). */
  readonly examRestricted?: boolean;
  readonly signal?: AbortSignal;
}

export interface StudyEngine extends StudyService {
  /** Releases in-process listeners and unsaved working state; the engine must not be used afterwards. */
  dispose(): void;
  readonly memory: LearningMemory;
  readonly profile: ProfileStore;
  readonly sessions: SessionManager;
  /**
   * Which practice-exam topics, as written, have questions in the bank (validated and bounded like `practiceExam`).
   * Lets the caller say which topics a paper does not cover (Agent 10 INT-06).
   */
  practiceTopicCoverage(topics: readonly string[]): PracticeTopicCoverage;
  /**
   * The curriculum topic of a question: its words first, else the form of a bare equation or physics formula, else the
   * topic of Agent 3's learning signal (`options.solverSignal`). No topic when these disagree or none applies. Gives
   * the caller the topic id that `evidenceFromSolverSignal` needs (production readiness batch). The same rule names
   * the topic in `tutor` and `startSession`.
   */
  questionTopic(text: string, subject: Subject, options?: { readonly solverSignal?: unknown }): TopicResolution;
  /** Starts a bounded guided tutoring session (persisted only when memory is enabled and a scope is given). */
  startSession(request: AnswerRequest, options?: SessionStartOptions): Promise<SessionTurn>;
  /** Applies one learner event to a session and renders the next turn. */
  sessionTurn(id: string, event: SessionEvent, options?: SessionTurnOptions): Promise<SessionTurn>;
  readonly curriculum: Curriculum;
  readonly bank: QuestionBank;
  tutor(request: AnswerRequest, options?: TutorOptions): Promise<TutorResult>;
  guide(notes: readonly RecognitionResult[], format: GuideFormat, options?: { readonly topicId?: string; readonly scope?: string; readonly signal?: AbortSignal }): Promise<StudyGuide>;
  /**
   * Generates cards from notes into the scope's deck (validated, de-duplicated). Saved when
   * `save` is true, or by default while learning memory is enabled; otherwise kept as an unsaved
   * working deck in this process only (nothing from the notes is persisted). With the pending
   * OD-9 option `deckSaving: 'explicit-with-memory'`: saved only when `save` is true and memory is
   * on; a save asked for but not done leaves the cards unsaved and says why (`notSavedReason`).
   */
  addCardsFromNotes(scope: string, notes: readonly RecognitionResult[], signal?: AbortSignal, options?: { readonly save?: boolean }): Promise<{ readonly added: number; readonly duplicates: number; readonly invalid: number; readonly deck: Deck; readonly saved: boolean; readonly notSavedReason?: string }>;
  deck(scope: string): Promise<Deck>;
  saveDeck(scope: string, deck: Deck): Promise<void>;
  /** Scopes that have a flashcard deck. */
  decks(): Promise<readonly string[]>;
  deleteDeck(scope: string): Promise<void>;
  /** A review session (forgotten → difficult → due → new); weak topics count only with memory enabled. */
  reviewSession(scope: string, options?: { readonly limit?: number; readonly newLimit?: number; readonly filter?: CardFilter }): Promise<ReviewSessionPlan>;
  reviewStats(scope: string, windowDays?: number): Promise<ReviewStatistics>;
  /** Builds export text in memory. Nothing is written; saving it is the caller's explicit action. */
  exportDeck(scope: string, options: { readonly format: ExportFormat; readonly filter?: CardFilter; readonly includeScheduling?: boolean }): Promise<DeckExport>;
  exam(options: ExamOptions): BuiltExam;
  grade(exam: BuiltExam, responses: Readonly<Record<string, string>>, signal?: AbortSignal): Promise<ExamResult>;
  /** Sectioned exam from a blueprint (paper and key separate; timing advisory). */
  blueprintExam(blueprint: ExamBlueprint): SectionedExam;
  gradeBlueprintExam(exam: SectionedExam, responses: Readonly<Record<string, string>>, signal?: AbortSignal): Promise<SectionedResult>;
  /**
   * Grades a submitted exam (as `grade` or `gradeBlueprintExam`) and records the student's own answers as learning
   * evidence in `scope`, when learning memory is on (see examEvidence.ts). Only answers marked with certainty count;
   * written answers and unclear marks wait for review; questions not answered are kept as 'skipped', which is never
   * evidence. All events are written together or not at all. `submittedAt` identifies the submission: recording it
   * again stores nothing. A deletion while the exam is graded leaves nothing behind (production readiness batch).
   */
  recordExam(scope: string, exam: BuiltExam | SectionedExam, responses: Readonly<Record<string, string>>, options: { readonly submittedAt: string; readonly signal?: AbortSignal }): Promise<ExamRecording>;
  practicePlan(scope: string, options: { readonly count: number; readonly seed: string; readonly subject?: Subject; readonly goals?: readonly StudyGoal[] }): Promise<PracticePlan>;
  weaknesses(scope: string, subject?: Subject): Promise<WeaknessReport>;
  /** Multi-subject, multi-exam advisory schedule (see planner.ts); history used only with memory enabled. */
  studySchedule(scope: string, options: StudyScheduleOptions): Promise<SchedulePlan>;
  /** Evidence status and an explainable next action per topic (memory enabled only; otherwise everything is not-yet-studied). */
  mastery(scope: string, options?: { readonly topics?: readonly string[]; readonly confidence?: Readonly<Record<string, number>> }): Promise<readonly TopicMastery[]>;
  dashboard(scope: string, windowDays?: number): Promise<Dashboard>;
  /** Curriculum coverage from learning memory (enabled only), the scope's deck and optional notes. */
  curriculumCoverage(scope: string, options?: { readonly courseId?: string; readonly notes?: readonly RecognitionResult[] }): Promise<CoverageReport>;
  /** Curriculum-based next steps (prerequisites first). */
  curriculumRecommendations(scope: string, options?: { readonly courseId?: string; readonly max?: number }): Promise<readonly CurriculumRecommendation[]>;
  /** Whether recorded evidence suggests the learner is ready for a topic. */
  readiness(scope: string, topicId: string): Promise<ReturnType<typeof checkReadiness>>;
  /** Deterministic revision plan (advisory; creates no reminders or calendar entries). */
  revisionPlan(scope: string, options: RevisionOptions): Promise<RevisionPlan>;
}

export interface StudyScheduleOptions {
  readonly exams?: readonly { readonly id: string; readonly title: string; readonly date: string; readonly topics: readonly string[]; readonly weight?: 1 | 2 | 3 }[];
  readonly minutesPerDay: number | readonly number[];
  /** Topics beyond the exams' topics (ids or titles). */
  readonly topics?: readonly string[];
  readonly subjects?: readonly Subject[];
  readonly horizonDays?: number;
  readonly blockMinutes?: number;
  /** A previous plan and the ids of its completed blocks: missed work is carried forward. */
  readonly previous?: { readonly plan: SchedulePlan; readonly completed: readonly string[] };
}

export interface RevisionOptions {
  readonly kind: PlanKind;
  /** Minutes per day, or seven weekday values (Sunday first). */
  readonly minutesPerDay: number | readonly number[];
  /** 'YYYY-MM-DD', required for 'exam-countdown'. */
  readonly examDate?: string;
  /** Restrict to these topics (ids or titles); default: goals, priorities, weak and practised topics. */
  readonly topics?: readonly string[];
  readonly subjects?: readonly Subject[];
  readonly blockMinutes?: number;
  readonly maxBlocksPerDay?: number;
}

const SUBJECTS: readonly Subject[] = ['mathematics', 'physics', 'biology', 'general'];
const RECORD_OUTCOMES = { 'understood': 'correct', 'mistake': 'incorrect', 'needs-practice': 'partially-correct' } as const;
const topicOptions = (solverSignal: unknown): { readonly solverSignal?: unknown } => (solverSignal === undefined ? {} : { solverSignal });

/** What `recordExam` graded and stored. */
export interface ExamRecording {
  /** The graded result, as `grade` (or `gradeBlueprintExam`, with section scores) returns it. */
  readonly result: ExamResult;
  /**
   * 'recorded'; 'already-recorded' (this submission is stored already, nothing written); 'disabled' (learning memory
   * is off, nothing written); 'stale' (learning data was deleted while the exam was graded, nothing written).
   */
  readonly status: 'recorded' | 'already-recorded' | 'disabled' | 'stale';
  /** Learning events written by this call. */
  readonly recorded: number;
  /** Questions whose marks are not certain (written answers, paraphrases, unclear numbers or units): not recorded. */
  readonly pendingReview: readonly string[];
  /** Questions on topics outside the curriculum: not recorded. */
  readonly outsideCurriculum: readonly string[];
}

/** Practice-exam topics with and without questions in the bank, in the order written. */
export interface PracticeTopicCoverage {
  readonly covered: readonly { readonly label: string; readonly topicId: string; readonly title: string }[];
  /** Topics as written that match no question in the bank: a paper does not cover them. */
  readonly uncovered: readonly string[];
}

export function createStudyEngine(deps: StudyDeps): StudyEngine {
  const store = studyStoreFor(deps.store, deps.storeLayout);
  const clock = deps.clock ?? systemClock;
  const curriculum = deps.curriculum ?? createCurriculum(SYNTHETIC_COURSES);
  const bank = deps.bank ?? createQuestionBank(SYNTHETIC_QUESTIONS);
  const cfg = difficultyConfig(deps.difficulty);
  const memory = createLearningMemory(store, clock);
  const profile = createProfileStore(store, memory, clock, curriculum, cfg);
  const sessions = createSessionManager({ store: store, memory, clock, profile, curriculum });
  const today = () => utcDay(clock.now());
  const deckSaving: DeckSaving = deps.deckSaving === undefined ? 'automatic' : deps.deckSaving;
  if (deckSaving !== 'automatic' && deckSaving !== 'explicit-with-memory') throw invalid('deckSaving');
  if (deps.examRestriction !== undefined && typeof deps.examRestriction !== 'function') throw invalid('examRestriction');
  /** A call's exam state made stricter by the reader, read now (S9-X4). Only exactly false allows. */
  async function examStateNow(callState: unknown): Promise<unknown> {
    const reader = deps.examRestriction;
    if (reader === undefined) return callState;
    let now: unknown;
    try { now = await reader(); } catch { return true; }
    return now === false ? callState : true;
  }

  // Working decks: cards generated while learning memory is off and not explicitly saved.
  // Process-local and bounded; nothing derived from notes is persisted without a save (S6-G01).
  const workingDecks = new Map<string, Deck>();
  const offDeletion = onDeletion(store, (e) => { if (e.kind === 'all') workingDecks.clear(); else workingDecks.delete(e.scope); });
  const currentDeck = async (scope: string): Promise<Deck> => workingDecks.get(requireId(scope, 'scope')) ?? loadDeck(store, scope);

  /**
   * Explicit save of a deck (caller holds the lock). With memory off, card content is saved but
   * review progress is not collected: cards keep the stored schedule/history, new cards start fresh.
   */
  async function saveExplicit(scope: string, deck: Deck): Promise<void> {
    const enabled = await memory.isEnabled();
    // Pending OD-9 option (a), opt-in: an explicit save while memory is off is refused, not stored.
    if (deckSaving === 'explicit-with-memory' && cardSaveDecision({ generated: false, explicitSave: true, storageEnabled: enabled, memoryEnabled: enabled }).decision !== 'save') {
      throw new StudyError('MEMORY_DISABLED', 'learning memory is off; the flashcard deck was not saved');
    }
    if (!enabled) {
      const stored = await loadDeck(store, scope).catch(() => null);
      const prior = new Map((stored?.cards() ?? []).map((c) => [c.id, c]));
      const cards = deck.cards().map((c) => { const p = prior.get(c.id); return p === undefined ? { ...c, srs: newSrsState(today()), history: [] } : { ...c, srs: p.srs, history: p.history }; });
      const stripped = createDeck(cards);
      adoptRevision(deck, stripped);
      await saveDeck(store, scope, stripped, { locked: true });
      adoptRevision(stripped, deck);
    } else {
      await saveDeck(store, scope, deck, { locked: true });
    }
    workingDecks.delete(scope);
  }
  /** Deck schedule used for personalisation (practice, plans, dashboard) only while memory is enabled. */
  async function deckForPersonalization(scope: string): Promise<Deck> {
    return (await memory.isEnabled()) ? currentDeck(scope) : createDeck();
  }

  /** Topic label → curriculum topic id when known (by id or title), else a slug. */
  function resolveTopic(label: string): string {
    if (curriculum.topic(label) !== undefined) return label;
    const n = normalizeForCompare(label);
    const byTitle = curriculum.topicIds().find((id) => normalizeForCompare(curriculum.topic(id)!.topic.title) === n);
    return byTitle ?? topicIdFromLabel(label);
  }
  const title = (id: string) => curriculum.topic(id)?.topic.title ?? id;
  function topicCoverage(topics: readonly string[]): { readonly ids: string[]; readonly coverage: PracticeTopicCoverage } {
    if (!Array.isArray(topics)) throw invalid('topics');
    if (topics.length > LIMITS.topicsPerRequest) throw tooMany('topics', LIMITS.topicsPerRequest);
    const labels = topics.map((t) => cleanText(t, 'topic', LIMITS.labelChars));
    const ids = labels.map(resolveTopic);
    const asked = new Set(ids);
    const withQuestions = new Set(bank.questions.filter((q) => asked.has(q.topicId)).map((q) => q.topicId));
    const covered: { label: string; topicId: string; title: string }[] = [];
    const uncovered: string[] = [];
    labels.forEach((label, i) => { const id = ids[i]!; if (withQuestions.has(id)) covered.push({ label, topicId: id, title: title(id) }); else uncovered.push(label); });
    return { ids, coverage: { covered, uncovered } };
  }

  async function planDemand(scope: string, options: { readonly topics?: readonly string[]; readonly subjects?: readonly Subject[] }): Promise<{ demands: TopicDemand[]; forecast: CardForecast[]; ids: string[] }> {
    const enabled = await memory.isEnabled();
    // Personalization from stored records only when memory is enabled.
    const events = enabled ? await memory.events(scope) : [];
    const goals = enabled ? await memory.goals(scope) : [];
    const priorities = enabled ? await memory.priorities(scope) : [];
    const report = analyzeWeaknesses(events, { today: today(), config: cfg, curriculum });
    const deck = await deckForPersonalization(scope);
    if (options.subjects !== undefined && (!Array.isArray(options.subjects) || options.subjects.some((x) => !SUBJECTS.includes(x)))) throw invalid('subjects');
    const subjectOk = (id: string) => options.subjects === undefined || options.subjects.includes(curriculum.topic(id)?.subject ?? 'general');
    let ids: string[];
    if (options.topics !== undefined) {
      if (!Array.isArray(options.topics)) throw invalid('topics');
      if (options.topics.length > PLANNER_LIMITS.topics) throw tooMany('topics', PLANNER_LIMITS.topics);
      ids = options.topics.map((t) => resolveTopic(cleanText(t, 'topic', LIMITS.labelChars)));
    } else {
      ids = [...goals.map((g) => g.topicId), ...priorities.map((p) => p.topicId), ...weakTopicIds(report), ...report.estimates.map((e) => e.topicId), ...deck.cards().map((c) => c.topicId)];
      if (ids.length === 0 && options.subjects !== undefined) ids = options.subjects.flatMap((x) => [...curriculum.topicIds(x)]);
    }
    ids = [...new Set(ids)].filter((id) => id !== 'unclassified' && subjectOk(id));
    // Weak prerequisites join the plan so they can be scheduled first.
    const weakIds = new Set(weakTopicIds(report));
    for (const id of [...ids]) for (const p of curriculum.prerequisites(id)) if (weakIds.has(p) && !ids.includes(p)) ids.push(p);
    ids = ids.slice(0, PLANNER_LIMITS.topics);
    const estimates = new Map(report.estimates.map((e) => [e.topicId, e]));
    const demands: TopicDemand[] = ids.map((id) => {
      const e = estimates.get(id);
      const w = report.weaknesses.filter((x) => x.topicId === id && x.status !== 'insufficient-evidence');
      const goal = goals.find((g) => g.topicId === id);
      const pr = priorities.find((p) => p.topicId === id);
      return {
        topicId: id, subject: curriculum.topic(id)?.subject ?? 'general', title: title(id),
        mastery: e?.mastery ?? 0.5, evidence: e === undefined || e.evidence === 'none' ? 'none' : e.evidence === 'sufficient' ? 'sufficient' : 'insufficient',
        weakness: w.length === 0 ? 0 : Math.max(...w.map((x) => x.confidence)),
        prerequisites: curriculum.prerequisites(id),
        ...(goal === undefined ? {} : { goalPriority: goal.priority, ...(goal.by === undefined ? {} : { goalDay: dateToDay(goal.by, 'goal.by') }) }),
        ...(pr === undefined ? {} : { userWeight: pr.weight }),
      };
    });
    const forecast: CardForecast[] = deck.cards().filter((c) => ids.includes(c.topicId) || options.topics === undefined)
      .map((c) => ({ day: c.srs.dueDay, topicId: c.topicId, count: 1 })).slice(0, PLANNER_LIMITS.forecastEntries);
    return { demands, forecast, ids };
  }

  async function eventsIfEnabled(scope: string) {
    return (await memory.isEnabled()) ? memory.events(scope) : [];
  }

  async function weaknesses(scope: string, subject?: Subject): Promise<WeaknessReport> {
    const events = await eventsIfEnabled(scope);
    return analyzeWeaknesses(events, { today: today(), config: cfg, curriculum, ...(subject === undefined ? {} : { subject }) });
  }

  /**
   * Recognition uncertainty: a question that needs clarification is never tutored, judged or stored
   * (NEEDS_CLARIFICATION, before any solver, model or memory use); an answerable but uncertain
   * reading is tutored with a warning and its outcomes are never recorded.
   */
  function readingOf(request: AnswerRequest): 'clear' | 'uncertain' {
    const reading = readQuestion(request.question);
    if (reading.status === 'needs-clarification') throw needsClarification('request.question', reading.reasons.join(', '));
    return reading.status;
  }
  const LOW_CONFIDENCE_WARNING = 'Part of the question was read with low confidence: check that it matches what you wrote.';
  const UNSAVED_SESSION_WARNING = 'Part of the question was read with low confidence: check that it matches what you wrote. Results from this session are not saved to learning memory.';

  function questionTextOf(request: AnswerRequest): string {
    if (typeof request !== 'object' || request === null || !Array.isArray(request.question)) throw invalid('request');
    if (!SUBJECTS.includes(request.subject)) throw invalid('request.subject');
    if (request.question.length > LIMITS.blocksPerPage) throw tooMany('request.question', LIMITS.blocksPerPage);
    let chars = 0;
    const text = request.question.map((b) => { const t = cleanText(b.content, 'question', LIMITS.textChars); chars += t.length; return t; }).join('\n');
    if (chars > LIMITS.conversationChars) throw tooMany('question characters', LIMITS.conversationChars);
    return text;
  }

  /** Renders actions for a session with curriculum context and the answer guard. */
  function renderTurn(rec: SessionRecord, actions: Parameters<typeof renderActions>[1], persisted: boolean, solver: SolverResult | null, questionText: string | undefined, misconception: string | undefined, warnings: string[], examRestricted: boolean | undefined): SessionTurn {
    const info = rec.topicId === null ? undefined : curriculum.topic(rec.topicId);
    const known = info?.topic.misconceptions ?? [];
    const matched = misconception === undefined || rec.topicId === null ? undefined : known.find((t) => misconceptionId(rec.topicId!, t) === misconception);
    const prereqs = rec.topicId === null ? [] : curriculum.prerequisites(rec.topicId).map((p) => ({ title: title(p), objectives: curriculum.topic(p)?.topic.objectives ?? [] }));
    const { sections, withheld, authorization, strippedFields } = renderActions(rec, actions, {
      subject: rec.subject, mode: rec.mode, solver, prerequisites: prereqs,
      misconceptions: matched === undefined ? (misconception === undefined ? known.slice(0, 1) : []) : [matched],
      ...(info === undefined ? {} : { topicTitle: info.topic.title }),
      ...(questionText === undefined ? {} : { questionText }),
      examRestricted,
    });
    if (strippedFields > 0 && authorization.level !== 'full') warnings.push('Graphs, tables and other extra material are shown only together with the full solution.');
    if (withheld > 0) warnings.push('Some solver material was withheld because this mode does not reveal the answer.');
    if (solver !== null && !solver.verified) warnings.push('The result could not be verified by a deterministic engine.');
    if (!persisted && rec.scope !== null) warnings.push('Learning memory is off: this session is temporary and is not saved.');
    return { session: rec, sections, withheld, persisted, summary: summarizeSession(rec, info?.topic.title), warnings, authorization };
  }

  const engine: StudyEngine = {
    memory, curriculum, bank, profile, sessions,
    dispose() { offDeletion(); workingDecks.clear(); sessions.dispose(); },

    // ---- StudyService contract ----
    async summarize(notes, signal) {
      checkSignal(signal);
      return renderGuideText(await buildStudyGuide(validateNotes(notes), { format: 'quick-revision', curriculum, signal }));
    },
    async studyGuide(notes, signal) {
      checkSignal(signal);
      const weak = weakTopicIds(await weaknesses(DEFAULT_SCOPE));
      // S9-X4 and C7: this call has no exam state of its own. Without a reader the builder gets no model; with one, it
      // reads the reader just before each model call and again before release.
      const unread = deps.llm !== undefined && deps.examRestriction === undefined;
      // Restricted unless the reader allows now; no reader restricts too (examStateNow alone would return the call's false).
      const guideExamState = async (): Promise<boolean> => deps.examRestriction === undefined || (await examStateNow(false)) !== false;
      const model = deps.llm === undefined || unread ? {} : { llm: deps.llm, examRestriction: guideExamState };
      const guide = await buildStudyGuide(validateNotes(notes), { format: 'detailed', curriculum, weakTopics: weak, signal, ...model });
      checkSignal(signal);
      return renderGuideText(unread ? { ...guide, warnings: [...guide.warnings, GUIDE_MODEL_NOT_USED] } : guide);
    },
    async flashcards(notes, signal) {
      checkSignal(signal);
      const extracted = extractNotes(validateNotes(notes), { curriculum, signal });
      const deck = createDeck();
      for (const input of generateCards(extracted, { curriculum, signal })) deck.add(input, today());
      return deck.toContract(curriculum);
    },
    async practiceExam(topics, signal) {
      checkSignal(signal);
      const { ids, coverage } = topicCoverage(topics);
      // Agent 5 R-C1, Agent 9 R9-E01: named topics without practice questions get a clarification, never an empty
      // paper. The handwritten topics are not echoed in the error; practiceTopicCoverage names them.
      if (ids.length > 0 && coverage.covered.length === 0) throw needsClarification('topics', 'no practice questions are available for the named topics');
      const built = buildExam(bank, { count: 10, seed: `${ids.join(',')}:${today()}`, ...(ids.length === 0 ? {} : { topics: ids }) });
      if (built.paper.questions.length === 0) throw needsClarification('topics', 'no practice questions are available');
      return toContractExam(built, curriculum);
    },
    practiceTopicCoverage: (topics) => topicCoverage(topics).coverage,
    questionTopic(text, subject, options = {}) {
      if (!SUBJECTS.includes(subject)) throw invalid('subject');
      return resolveQuestionTopic(curriculum, text, subject, options);
    },
    async record(entry: LearningRecord) {
      if (typeof entry !== 'object' || entry === null) throw invalid('record');
      if (!SUBJECTS.includes(entry.subject)) throw invalid('record.subject');
      const outcome = RECORD_OUTCOMES[entry.outcome];
      if (outcome === undefined) throw invalid('record.outcome');
      await memory.record(DEFAULT_SCOPE, {
        topicId: resolveTopic(cleanText(entry.topic, 'record.topic', LIMITS.labelChars)),
        subject: entry.subject, activity: 'tutor', outcome, at: entry.at,
        ...(outcome === 'incorrect' ? { mistake: 'unknown' as const } : {}),
      });
    },
    async weakTopics(subject) {
      if (!SUBJECTS.includes(subject)) throw invalid('subject');
      return weakTopicIds(await weaknesses(DEFAULT_SCOPE, subject)).map(title);
    },

    // ---- Extended engine ----
    async tutor(request, options = {}) {
      const signal = options.signal;
      checkSignal(signal);
      const text = questionTextOf(request);
      const mode: TutoringMode = options.mode ?? fromContractMode(request.mode);
      if (!isTutoringMode(mode)) throw invalid('mode');
      const reading = readingOf(request);
      const topicId = resolveQuestionTopic(curriculum, text, request.subject, topicOptions(options.solverSignal)).topicId;

      let recentMistakes = 0;
      let estimate;
      if (options.scope !== undefined && topicId !== null) {
        const events = await eventsIfEnabled(options.scope);
        const own = events.filter((e) => e.topicId === topicId && e.outcome !== 'skipped');
        for (let i = own.length - 1; i >= 0 && own[i]!.outcome === 'incorrect'; i--) recentMistakes++;
        if (own.length > 0) estimate = estimateTopic(topicId, events, cfg);
      }
      checkSignal(signal);
      const solver = options.solver ?? null;
      const plan = planResponse({
        mode, hintsFirst: request.hintsFirst, detail: request.detail,
        attempts: options.attempts ?? 0, hintsGiven: options.hintsGiven ?? 0,
        solutionRequested: options.solutionRequested === true, recentMistakes,
        steps: solver?.sections.length ?? 0,
        ...(estimate === undefined ? {} : { estimate }),
      });
      let extraHints: string[] = [];
      const warnings: string[] = reading === 'uncertain' ? [LOW_CONFIDENCE_WARNING] : [];
      const modelState = await examStateNow(options.examRestricted);
      checkSignal(signal);
      if (deps.llm !== undefined && plan.hintLevel > 0 && modelState !== false) {
        // No model call while an exam restriction is active; an omitted or malformed state counts as one (S9).
        warnings.push('An exam restriction is active or unknown, so the language model was not used for hints.');
      } else if (deps.llm !== undefined && deps.llm.local !== true && plan.hintLevel > 0) {
        // Question text goes to the provider: only a local provider is used (cloud use needs owner approval elsewhere).
        warnings.push('The language model provider is not local, so it was not used for hints.');
      } else if (deps.llm !== undefined && plan.hintLevel > 0 && signal !== undefined) {
        // Fail closed: provider hints are used only if EVERY line passes the answer guard.
        const r = await guardedLlmHints(deps.llm, text, request.subject, buildGuardContext(sanitizeSections(solver?.sections ?? []), text), signal);
        extraHints = r.hints;
        if (r.warning !== undefined) warnings.push(r.warning);
      }
      checkSignal(signal);
      const prerequisites = topicId === null ? [] : curriculum.prerequisites(topicId).map(title);
      // Read again before release: a restriction that started during the model call still applies.
      const releaseState = await examStateNow(options.examRestricted);
      checkSignal(signal);
      const authorization = decideAuthorization({ plan, examRestricted: releaseState as boolean | undefined, solutionRequested: options.solutionRequested });
      const response = composeTutorResponse({ plan, subject: request.subject, solver, prerequisites, extraHints, questionText: text, authorization });
      return { response: warnings.length === 0 ? response : { ...response, warnings: [...response.warnings, ...warnings] }, plan, topicId };
    },
    async startSession(request, options = {}) {
      checkSignal(options.signal);
      const text = questionTextOf(request);
      const mode: TutoringMode = options.mode ?? fromContractMode(request.mode);
      if (!isTutoringMode(mode)) throw invalid('mode');
      // An uncertain reading gets a temporary session (no scope): nothing about it reaches learning memory or progress.
      const recordable = readingOf(request) === 'clear';
      const solver = options.solver ?? null;
      const steps = sanitizeSections(solver?.sections ?? []).filter((x) => x.heading.trim().toLowerCase().startsWith('step')).length;
      const totalSteps = options.totalSteps ?? Math.max(1, Math.min(SESSION_LIMITS.maxSteps, steps));
      const topicId = resolveQuestionTopic(curriculum, text, request.subject, topicOptions(options.solverSignal)).topicId;
      const started = await sessions.start({ subject: request.subject, mode, topicId, question: text, totalSteps, ...(options.scope === undefined || !recordable ? {} : { scope: options.scope }) }, { generation: memory.generation() });
      const releaseState = await examStateNow(options.examRestricted); // read at release (S9-X4)
      checkSignal(options.signal);
      return renderTurn(started.session, started.actions, started.persisted, solver, text, undefined, recordable ? [] : [UNSAVED_SESSION_WARNING], releaseState as boolean | undefined);
    },
    async sessionTurn(id, event, options = {}) {
      checkSignal(options.signal);
      let text: string | undefined;
      if (options.request !== undefined) {
        text = questionTextOf(options.request);
        readingOf(options.request);
        const current = await sessions.get(id, options.scope);
        if (current !== null && current.questionKey !== questionKey(text)) throw invalid('request (not the question of this session)');
      }
      // Captured once: any deletion after this point makes the remaining writes of this turn stale.
      const generation = memory.generation();
      const r = await sessions.apply(id, event, { generation, ...(options.signal === undefined ? {} : { signal: options.signal }), ...(options.scope === undefined ? {} : { scope: options.scope }), ...(options.expectedTurns === undefined ? {} : { expectedTurns: options.expectedTurns }) });
      const rec = r.session;
      const misconception = event.type === 'attempt' ? event.misconception : undefined;
      // Learning memory (no-ops returning 'disabled' when memory is off).
      if (rec.scope !== null && rec.topicId !== null && r.persisted) {
        if (event.type === 'attempt') {
          await memory.record(rec.scope, {
            topicId: rec.topicId, subject: rec.subject, activity: 'tutor', outcome: event.outcome, hintsUsed: Math.min(rec.hintsUsed, 20),
            ...(event.outcome === 'correct' ? {} : { mistake: event.mistake ?? 'unknown' }),
            ...(text === undefined ? {} : { question: text }),
          }, { generation });
          if (event.mistake === 'conceptual') {
            const known = curriculum.topic(rec.topicId)?.topic.misconceptions ?? [];
            const matched = misconception === undefined ? undefined : known.find((t) => misconceptionId(rec.topicId!, t) === misconception);
            await profile.noteMisconception(rec.scope, rec.topicId, matched, { generation });
          }
        }
        if (rec.state === 'completed' || rec.state === 'abandoned') {
          await profile.snapshotMastery(rec.scope, [rec.topicId], { generation });
          await profile.refreshMisconceptions(rec.scope, { generation });
        }
      }
      const releaseState = await examStateNow(options.examRestricted); // read at release (S9-X4)
      checkSignal(options.signal);
      return renderTurn(rec, r.actions, r.persisted, options.solver ?? null, text, misconception, [], releaseState as boolean | undefined);
    },
    async guide(notes, format, options = {}) {
      const weak = options.scope === undefined ? [] : weakTopicIds(await weaknesses(options.scope));
      return buildStudyGuide(validateNotes(notes), { format, curriculum, weakTopics: weak, ...(options.topicId === undefined ? {} : { topicId: options.topicId }), ...(options.signal === undefined ? {} : { signal: options.signal }) });
    },
    async addCardsFromNotes(scope, notes, signal, options = {}) {
      checkSignal(signal);
      requireId(scope, 'scope');
      const extracted = extractNotes(validateNotes(notes), { curriculum, ...(signal === undefined ? {} : { signal }) });
      const inputs = [...generateCards(extracted, { curriculum, ...(signal === undefined ? {} : { signal }) })];
      // Read-modify-write under the store lock with a revision check (S6-G05). Only adds cards, so
      // when another process saved the deck in between (production layout) it runs again from fresh
      // reads. A refused or cancelled attempt takes its cards back out of a working deck.
      return withStoreRetry(store, async () => {
        const enabled = await memory.isEnabled();
        // Pending OD-9 option (a), opt-in: Agent 5's proposed policy decides (one setting for memory and storage).
        const decision = deckSaving === 'automatic' ? null : cardSaveDecision({ generated: true, explicitSave: options.save === true, storageEnabled: enabled, memoryEnabled: enabled });
        const save = decision === null ? options.save === true || (options.save === undefined && enabled) : decision.decision === 'save';
        const working = workingDecks.get(scope);
        const deck = working ?? await loadDeck(store, scope);
        let added = 0, duplicates = 0, invalidCount = 0;
        const addedIds: string[] = [];
        for (const input of inputs) {
          if (deck.size >= LIMITS.deckCards) break;
          const r = deck.add(input, today());
          if (r.status === 'added') { added++; addedIds.push(r.id); } else if (r.status === 'duplicate') duplicates++; else invalidCount++;
        }
        try {
          checkSignal(signal);
          if (save) await saveExplicit(scope, deck);
        } catch (e) {
          if (working !== undefined) for (const id of addedIds) deck.remove(id);
          throw e;
        }
        if (!save) {
          if (!workingDecks.has(scope) && workingDecks.size >= WORKING_DECKS) throw tooMany('unsaved decks', WORKING_DECKS);
          workingDecks.set(scope, deck);
        }
        return { added, duplicates, invalid: invalidCount, deck, saved: save, ...(options.save === true && !save && decision !== null ? { notSavedReason: decision.reason } : {}) };
      });
    },
    deck: (scope) => currentDeck(scope),
    saveDeck: (scope, deck) => withStoreLock(store, () => saveExplicit(requireId(scope, 'scope'), deck)),
    async decks() { return (await store.keys('study')).filter((k) => k.startsWith('deck.')).map((k) => k.slice(5)).sort(); },
    async deleteDeck(scope) { workingDecks.delete(requireId(scope, 'scope')); await deleteDeck(store, scope); },
    async reviewSession(scope, options = {}) {
      const deck = await currentDeck(scope);
      const weak = weakTopicIds(await weaknesses(scope));
      return buildReviewSession(deck, today(), { ...options, weakTopics: weak });
    },
    async reviewStats(scope, windowDays) {
      return reviewStatistics(await currentDeck(scope), today(), { curriculum, ...(windowDays === undefined ? {} : { windowDays }) });
    },
    async exportDeck(scope, options) {
      return exportDeck(await currentDeck(scope), today(), { ...options, curriculum });
    },
    exam: (options) => buildExam(bank, options),
    grade: (exam, responses, signal) => gradeExam(exam.paper, exam.key, responses, { curriculum, ...(deps.checker === undefined ? {} : { checker: deps.checker }), ...(signal === undefined ? {} : { signal }) }),
    blueprintExam: (blueprint) => buildBlueprintExam(bank, blueprint, curriculum),
    gradeBlueprintExam: (exam, responses, signal) => gradeSectionedExam(exam, responses, { curriculum, ...(deps.checker === undefined ? {} : { checker: deps.checker }), ...(signal === undefined ? {} : { signal }) }),
    async recordExam(scope, exam, responses, options) {
      requireId(scope, 'scope');
      if (typeof options !== 'object' || options === null) throw invalid('options');
      parseInstant(options.submittedAt, 'submittedAt');
      if (typeof exam !== 'object' || exam === null || typeof exam.paper !== 'object' || exam.paper === null || typeof exam.key !== 'object' || exam.key === null) throw invalid('exam');
      const signal = options.signal;
      checkSignal(signal);
      // Read before grading: a deletion while the answers are marked (the checker can be slow) refuses the write.
      const generation = memory.generation();
      const marking = { curriculum, ...(deps.checker === undefined ? {} : { checker: deps.checker }), ...(signal === undefined ? {} : { signal }) };
      const result: ExamResult = 'report' in exam ? await gradeSectionedExam(exam, responses, marking) : await gradeExam(exam.paper, exam.key, responses, marking);
      const evidence = examEvidence(curriculum, exam.paper, result, options.submittedAt);
      checkSignal(signal);
      const status = await memory.recordAll(scope, evidence.events, { generation, once: true });
      return { result, status, recorded: status === 'recorded' ? evidence.events.length : 0, pendingReview: evidence.pendingReview, outsideCurriculum: evidence.outsideCurriculum };
    },
    async practicePlan(scope, options) {
      const events = await eventsIfEnabled(scope);
      const deck = await deckForPersonalization(scope);
      const prefs = (await memory.isEnabled()) ? await memory.preferences(scope) : undefined;
      const dueTopics = [...new Set(deck.due(today(), { limit: LIMITS.scheduleBatch }).map((c) => c.topicId))];
      return recommendPractice({
        bank, events, count: options.count, seed: options.seed, today: today(), curriculum, config: cfg, dueTopics,
        ...(options.subject === undefined ? {} : { subject: options.subject }),
        ...(options.goals === undefined ? {} : { goals: options.goals }),
        ...(prefs === undefined ? {} : { preference: prefs.difficulty }),
      });
    },
    weaknesses,
    async mastery(scope, options = {}) {
      const topics = options.topics === undefined ? undefined : options.topics.map((t) => resolveTopic(cleanText(t, 'topic', LIMITS.labelChars)));
      if (topics !== undefined && topics.length > LIMITS.topicsPerRequest) throw tooMany('topics', LIMITS.topicsPerRequest);
      return analyzeMastery(await eventsIfEnabled(requireId(scope, 'scope')), {
        today: dayToIso(today()), curriculum, config: cfg,
        ...(topics === undefined ? {} : { topics }), ...(options.confidence === undefined ? {} : { confidence: options.confidence }),
      });
    },
    async curriculumCoverage(scope, options = {}) {
      const events = await eventsIfEnabled(scope);
      const deck = await currentDeck(scope);
      let noteRefs: Record<string, number> | undefined;
      if (options.notes !== undefined) {
        const mapped = mapNotesToCurriculum(extractNotes(validateNotes(options.notes), { curriculum }), curriculum);
        noteRefs = Object.fromEntries(Object.entries(mapped.byTopic).map(([k, v]) => [k, v.length]));
      }
      return curriculumCoverage(curriculum, { events, cardTopics: deck.cards().map((c) => c.topicId), config: cfg, ...(noteRefs === undefined ? {} : { noteRefs }), ...(options.courseId === undefined ? {} : { courseId: options.courseId }) });
    },
    async curriculumRecommendations(scope, options = {}) {
      const coverage = await engine.curriculumCoverage(scope, options.courseId === undefined ? {} : { courseId: options.courseId });
      return recommendFromCurriculum(curriculum, coverage, options.max === undefined ? {} : { max: options.max });
    },
    async readiness(scope, topicId) {
      return checkReadiness(curriculum, resolveTopic(cleanText(topicId, 'topic', LIMITS.labelChars)), await eventsIfEnabled(scope), { config: cfg });
    },
    async studySchedule(scope, options) {
      if (typeof options !== 'object' || options === null) throw invalid('options');
      if (options.exams !== undefined && (!Array.isArray(options.exams) || options.exams.length > SCHEDULE_LIMITS.exams)) throw tooMany('exams', SCHEDULE_LIMITS.exams);
      const exams = (options.exams ?? []).map((e) => {
        if (typeof e !== 'object' || e === null || !Array.isArray(e.topics) || e.topics.length > SCHEDULE_LIMITS.topicsPerExam) throw invalid('exam');
        return { id: e.id, title: e.title, day: dateToDay(e.date, 'exam.date'), topics: e.topics.map((t) => resolveTopic(cleanText(t, 'topic', LIMITS.labelChars))), ...(e.weight === undefined ? {} : { weight: e.weight }) };
      });
      const wanted = [...new Set([...exams.flatMap((e) => e.topics), ...(options.topics ?? [])])].slice(0, SCHEDULE_LIMITS.topics);
      const { demands, forecast } = await planDemand(scope, { ...(wanted.length === 0 ? {} : { topics: wanted }), ...(options.subjects === undefined ? {} : { subjects: options.subjects }) });
      // Prerequisites that are not demonstrated join the plan so they are scheduled first.
      const have = new Set(demands.map((d) => d.topicId));
      const extra = demands.flatMap((d) => d.prerequisites ?? []).filter((p) => !have.has(p));
      const all = extra.length === 0 ? demands : [...demands, ...(await planDemand(scope, { topics: [...new Set(extra)] })).demands];
      const input = {
        today: today(), topics: all.slice(0, SCHEDULE_LIMITS.topics), exams, minutesPerDay: options.minutesPerDay, forecast,
        ...(options.horizonDays === undefined ? {} : { horizonDays: options.horizonDays }),
        ...(options.blockMinutes === undefined ? {} : { blockMinutes: options.blockMinutes }),
      };
      const plan = options.previous === undefined ? planSchedule(input) : reschedulePlan(options.previous.plan, options.previous.completed, input);
      return (await memory.isEnabled()) ? plan : { ...plan, warnings: [...plan.warnings, 'Learning memory is off: the plan does not use your history, goals or priorities.'] };
    },
    async revisionPlan(scope, options) {
      if (typeof options !== 'object' || options === null) throw invalid('options');
      const { demands, forecast } = await planDemand(scope, options);
      const enabled = await memory.isEnabled();
      const plan = planRevision(demands, forecast, {
        kind: options.kind, today: today(), minutesPerDay: options.minutesPerDay,
        ...(options.examDate === undefined ? {} : { examDay: dateToDay(options.examDate, 'examDate') }),
        ...(options.blockMinutes === undefined ? {} : { blockMinutes: options.blockMinutes }),
        ...(options.maxBlocksPerDay === undefined ? {} : { maxBlocksPerDay: options.maxBlocksPerDay }),
      });
      return enabled ? plan : { ...plan, warnings: [...plan.warnings, 'Learning memory is off: the plan does not use your history, goals or priorities.'] };
    },
    async dashboard(scope, windowDays) {
      const enabled = await memory.isEnabled();
      const events = enabled ? await memory.events(scope) : [];
      const deck = await deckForPersonalization(scope);
      return buildDashboard(events, { today: today(), memoryEnabled: enabled, curriculum, deck: deck.size === 0 ? null : deck.stats(today()), config: cfg, ...(windowDays === undefined ? {} : { windowDays }) });
    },
  };
  return engine;
}

/** The StudyService contract view (what Agent 2 depends on today). */
export function createStudyService(deps: StudyDeps): StudyService {
  return createStudyEngine(deps);
}
