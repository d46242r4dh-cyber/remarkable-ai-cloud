// Agent 2 answer flow: one notebook change -> zero or more composed (persisted) responses.
// Order (ARCHITECTURE §3-§4): lock scope BEFORE recognition -> recognition (fail closed) ->
// activation (identity, epoch baseline, lock wins, ledger reservation) -> single-request mutex ->
// context and subject -> chatbot -> lock re-check -> composition -> persisted for delivery.
// Delivery is separate (delivery.ts): composed responses are uploaded through Agent 1's transport.
// D4 (owner decision OD-I8-2): a possible ANSWER held by the engine is answered only after the owner's
// confirmation at the PC (engine.holds.confirm), and only by a later look whose reading is exactly the
// one the owner confirmed: the engine releases it in processBatch (BatchDecision.confirmed) and it then
// goes through this flow like any request, with the reading's confidence unchanged and a notice saying
// how it was read. The question's own uncertainty is judged as for any request: confirming ANSWER
// never makes the question readable.
// #15 (P0; Codex 2 audit §1-§2): every external call of a request (the model through the chatbot, Agent 4's
// practice papers) STARTS only through engine.dispatch: the request's lock, epoch, suspension and durable
// cancellation are checked in the same step, in order with lock changes, after the 'processing' journal write
// and after the history read. A lock committed while the call runs stops it (its signal aborts with a
// lock-change reason) and the request is abandoned, never composed. The study policy gets the lock state read
// for the request (engine.studyLock), never constant flags. With no study service, an exam-preparation request
// is never answered by the chatbot: a clarification says no practice paper could be made.
import type { ActivationEvent, AnswerDetail, AnswerDocument, AnswerRequest, NotebookHandle, NotebookPage, PracticeExam, RecognitionResult, StudyMode, StudyService } from '../contracts/index.ts';
import type { ActivationEngine, BaselineResult, BatchNote, BatchPage, DispatchRefusal, ProcessingScope, RequestMutex } from '../activation/index.ts';
import { isCancellation, isLockChange } from '../activation/index.ts';
import type { ExtractedContext } from '../context/extract.ts';
import type { ConversationMemory } from '../context/index.ts';
import { analyzeContext, clarificationText, classifySubject, extractContext, withoutStruck } from '../context/index.ts';
import type { RecognitionFailure, RecognitionOptions, RecognitionProvider } from '../recognition/index.ts';
import { recognizePage, recognizeStaged } from '../recognition/index.ts';
import type { RecognitionCache } from '../recognition/index.ts';
import type { ComposedResponse } from '../output/compose/index.ts';
import { composeClarification, composePracticePaper, composeResponse, composeUnreadable, renderPlainText } from '../output/compose/index.ts';
import { applyStudyPolicy, paperLeaks, paperQuestions, practiceTopics } from './study.ts';
import type { Chatbot, ChatErrorCode } from './chatbot.ts';
import { ChatError } from './chatbot.ts';
import type { ResponseStore } from './delivery.ts';
import { callBounded } from './bounded.ts';

export interface AnswerPreferences {
  readonly mode: StudyMode;
  readonly detail: AnswerDetail;
  readonly hintsFirst: boolean;
}
export const DEFAULT_PREFERENCES: AnswerPreferences = Object.freeze({ mode: 'adaptive', detail: 'adaptive', hintsFirst: true });

export interface AnswerFlowDeps {
  readonly engine: ActivationEngine;
  readonly recognizer: RecognitionProvider;
  readonly chatbot: Chatbot;
  readonly llmName: string;
  readonly mutex: RequestMutex;
  /** Composed responses are persisted here for delivery (delivery.ts). */
  readonly responses: ResponseStore;
  readonly memory?: ConversationMemory;
  readonly preferences?: AnswerPreferences;
  /** Agent 4's study service (practice papers in exam-preparation mode). Optional. */
  readonly study?: StudyService;
  readonly recognition?: RecognitionOptions;
  /**
   * P1f (section I): optional recognition cache, used by handle() only. Cached pages are marked,
   * so the engine never baselines from them; baseline() always recognizes every page afresh.
   */
  readonly recognitionCache?: RecognitionCache;
  readonly now?: () => Date;
}

export type EventOutcome =
  | { readonly ledgerKey: string; readonly status: 'composed' | 'unreadable' | 'clarification' }
  | { readonly ledgerKey: string; readonly status: 'failed'; readonly code: ChatErrorCode | 'internal' }
  | { readonly ledgerKey: string; readonly status: 'abandoned'; readonly reason: 'cancelled' | 'locked' };

export interface FlowResult {
  readonly status: 'done' | 'locked' | 'busy';
  readonly scope: ProcessingScope;
  readonly recognitionFailures: readonly { readonly pageIndex: number; readonly reason: RecognitionFailure }[];
  readonly notes: readonly BatchNote[];
  readonly outcomes: readonly EventOutcome[];
  /** At most one per ANSWER event, each persisted as 'composed'. Each is a NEW document. */
  readonly responses: readonly ComposedResponse[];
  /** True if any recognition came from a mock provider (never real handwriting recognition). */
  readonly mockRecognition: boolean;
}

export interface AnswerFlow {
  /**
   * `pages` must be the notebook's full export. D4: this is also how a confirmed held command is
   * answered: right after engine.holds.confirm, the PC handles the same document version again (the
   * pages of the held item's `snapshot`). An export under another SnapshotRef voids the confirmation.
   */
  handle(notebook: NotebookHandle, pages: readonly NotebookPage[], signal: AbortSignal): Promise<FlowResult>;
  /**
   * Baseline after an unlock (no model call). Every page is recognized (P1c hardening): a baseline
   * built from strokes alone could not consume an old command under its page-cell identity, which a
   * later export without strokes would then have activated. Any failure refuses the baseline.
   */
  baseline(notebook: NotebookHandle, pages: readonly NotebookPage[], signal: AbortSignal): Promise<BaselineResult | 'busy' | 'recognition-failed'>;
}

/**
 * R9-E01: the study service asks for clarification instead of composing a paper (Agent 4's StudyError
 * code NEEDS_CLARIFICATION). Recognized by its code alone: nothing from Agent 4's area is imported.
 */
function needsTopicClarification(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'NEEDS_CLARIFICATION';
}

export function createAnswerFlow(deps: AnswerFlowDeps): AnswerFlow {
  const now = deps.now ?? (() => new Date());
  const prefs = deps.preferences ?? DEFAULT_PREFERENCES;
  const mock = deps.recognizer.info.mock;
  const ledger = deps.engine.ledger;

  async function abandon(key: string, reason: 'cancelled' | 'locked'): Promise<EventOutcome> {
    await ledger.advance(key, 'abandoned');
    return { ledgerKey: key, status: 'abandoned', reason };
  }
  /** #15: a start refused by engine.dispatch. A lock, a suspension or a new epoch is 'locked'. */
  const refused = (key: string, reason: DispatchRefusal) => abandon(key, reason === 'cancelled' ? 'cancelled' : 'locked');
  /** #15: the caller's check inside dispatch: a durable cancellation (OD-1) refuses the start. */
  const notCancelled = (key: string) => async () => (await deps.responses.cancelled?.(key)) !== true;

  /**
   * `extracted`: the question and context of the reading (extractContext). `confirmed`: D4, the engine
   * released the command on the owner's confirmation; the response says so with the reading's confidence.
   */
  async function answerOne(event: ActivationEvent, extracted: ExtractedContext, signal: AbortSignal, confirmed?: { readonly confidence: number }): Promise<{ outcome: EventOutcome; response?: ComposedResponse }> {
    const key = event.ledgerKey;
    // Nothing is generated for a request whose epoch is no longer current (lock or lock-unlock).
    if (!(await deps.engine.authorizedFor(key))) return { outcome: await abandon(key, 'locked') };
    if (!(await ledger.advance(key, 'processing'))) return { outcome: { ledgerKey: key, status: 'failed', code: 'internal' } };
    const analysis = analyzeContext(extracted);
    const subject = classifySubject([...extracted.question, ...extracted.context.map((c) => c.block)].filter((b) => !/^~~[\s\S]*~~$/.test(b.content.trim())));
    const request: AnswerRequest = withoutStruck({
      notebook: event.notebook, snapshot: event.snapshot, pageIndex: event.pageIndex,
      question: extracted.question, context: extracted.context, subject: subject.subject,
      mode: prefs.mode, detail: prefs.detail, hintsFirst: prefs.hintsFirst,
    });
    const composeOpts = { requestKey: key, recognizer: deps.recognizer.info, llmName: deps.llmName, now: now(), ...(confirmed === undefined ? {} : { ownerConfirmed: confirmed }) };

    // Section F: uncertainty that cannot change the answer is answered with a warning; uncertainty
    // that could (values, symbols, most of the question) and other material gaps get the single
    // approved clarification instead. Nothing is guessed.
    let status = extracted.status;
    if (request.question.length === 0) status = 'empty';
    else if (status === 'uncertain' && analysis.immaterialUncertainty && analysis.clarify.length === 0) status = 'ok';

    let response: ComposedResponse;
    let doc: AnswerDocument | null = null;
    let outcomeStatus: 'composed' | 'unreadable' | 'clarification' = 'composed';
    /** #15 (Agent 5): the signal of the model or study call started for this request, if any. */
    let work: AbortSignal | null = null;
    if (status !== 'ok') {
      // Approved: a valid activation with an unreadable question gets one short clarification.
      response = composeUnreadable({ request }, composeOpts, status);
      outcomeStatus = 'unreadable';
    } else if (analysis.clarify.length > 0) {
      response = composeClarification({ request }, composeOpts, 'Please clarify your question', clarificationText(analysis.clarify), analysis.clarify.map((c) => `clarify-${c.type}`));
      outcomeStatus = 'clarification';
    } else if (request.mode === 'exam-preparation' && deps.study === undefined) {
      // #15 (Codex 2 §2): exam preparation without a study service never falls through to the chatbot
      // (no model call, no answer). The owner is told that no practice paper could be made.
      response = composeClarification({ request }, composeOpts, 'Practice papers are not available', 'No practice paper service is set up on this bridge, so no paper was made and nothing was answered.', ['study-unavailable']);
      outcomeStatus = 'clarification';
    } else if (request.mode === 'exam-preparation' && deps.study !== undefined) {
      // Section E: a practice paper (questions only). Its answer key is a separate document,
      // composed only on a separate, authorized request (ai/study.ts authorizeAnswerKey).
      const topics = practiceTopics(request);
      const study = deps.study;
      if (topics.length === 0) {
        response = composeClarification({ request }, composeOpts, 'Please name the topics', 'Write the topics for the practice paper above the ANSWER command, separated by commas.', ['clarify-topics']);
        outcomeStatus = 'clarification';
      } else {
        let exam: PracticeExam | null;
        // #15: started only with the lock, epoch and cancellation checked in the same step.
        const d = await deps.engine.dispatch(key, signal, (s) => callBounded(() => study.practiceExam(topics, s), s), notCancelled(key));
        if (!d.started) return { outcome: await refused(key, d.reason) };
        work = d.signal;
        try {
          exam = await d.result;
        } catch (e) {
          if (isLockChange(d.signal.reason)) return { outcome: await abandon(key, 'locked') };
          // #15 (Agent 5): the owner's cancellation (delivery.cancel) stopped the call: cancelled, never failed.
          if (signal.aborted || isCancellation(d.signal.reason)) return { outcome: await abandon(key, 'cancelled') };
          // R9-E01 / R-C1 (Agent 10's patch be3b362): Agent 4 refuses a paper none of whose topics has
          // questions (StudyError NEEDS_CLARIFICATION, field 'topics'); the owner is asked for topics.
          // Any other failure is reported, never retried, and never presented as a request for topics.
          if (!needsTopicClarification(e)) {
            await ledger.advance(key, 'failed');
            return { outcome: { ledgerKey: key, status: 'failed', code: 'internal' } };
          }
          exam = null;
        }
        const questions = exam === null ? [] : paperQuestions(exam);
        if (exam === null || questions.length === 0) {
          // An empty paper is never delivered (also from a question bank that returns one instead of refusing).
          response = composeClarification({ request }, composeOpts, 'Please name the topics', 'No questions were found for the topics written. Write the topics for the practice paper above the ANSWER command, separated by commas.', ['clarify-topics']);
          outcomeStatus = 'clarification';
        } else {
          response = composePracticePaper(exam.title, questions, { ...composeOpts, pageIndex: request.pageIndex });
          // Fail closed if any answer would appear in the paper.
          if (paperLeaks(exam, renderPlainText(response)) > 0) {
            await ledger.advance(key, 'failed');
            return { outcome: { ledgerKey: key, status: 'failed', code: 'internal' } };
          }
        }
      }
    } else {
      const history = deps.memory === undefined ? [] : await deps.memory.recent(event.notebook);
      // #15: the model starts only with the lock, epoch and cancellation checked in the same step
      // (after the processing write and the history read); a lock committed while it runs stops it.
      const d = await deps.engine.dispatch(key, signal, (s) => deps.chatbot.answer(request, s, history, analysis), notCancelled(key));
      if (!d.started) return { outcome: await refused(key, d.reason) };
      work = d.signal;
      try {
        doc = await d.result;
      } catch (e) {
        if (isLockChange(d.signal.reason)) return { outcome: await abandon(key, 'locked') };
        if (signal.aborted || isCancellation(d.signal.reason) || (e instanceof ChatError && e.code === 'cancelled')) return { outcome: await abandon(key, 'cancelled') };
        // Failed requests are reported, never retried automatically (ARCHITECTURE §5).
        await ledger.advance(key, 'failed');
        return { outcome: { ledgerKey: key, status: 'failed', code: e instanceof ChatError ? e.code : 'internal' } };
      }
      if (subject.uncertain && subject.confidence > 0) doc = { ...doc, warnings: [...doc.warnings, 'Subject could not be determined with confidence; answered as a general question.'] };
      if (analysis.immaterialUncertainty) doc = { ...doc, warnings: [...doc.warnings, 'Some words were read with low confidence; they did not affect numbers or symbols.'] };
      // Section E: the study mode decides what may be shown. A lock applied meanwhile wins, and so
      // does a lock followed by an unlock (S6-I01: the request belongs to its epoch). #15 (Codex 2 §2):
      // the policy gets the state read for this request now, never constant flags.
      const lockNow = await deps.engine.studyLock(key);
      if (lockNow.locked || lockNow.examActive) return { outcome: await abandon(key, 'locked') };
      doc = applyStudyPolicy(doc, lockNow, subject.subject).doc;
      response = composeResponse(doc, composeOpts);
    }

    // A lock applied while the answer was being generated wins: nothing is kept for delivery.
    if (!(await deps.engine.authorizedFor(key))) return { outcome: await abandon(key, 'locked') };
    // P1e (OD-1): a request cancelled during or after generation is never stored for delivery. #15 (Agent 5): a call
    // the owner's cancellation stopped counts too, even if it answered anyway and the marker write failed.
    if (signal.aborted || (work !== null && isCancellation(work.reason)) || (await deps.responses.cancelled?.(key)) === true) {
      await deps.responses.markCancelled?.(key, 'after-composition');
      return { outcome: await abandon(key, 'cancelled') };
    }
    await deps.responses.save(response);
    await ledger.advance(key, 'composed');
    if (deps.memory !== undefined && doc !== null) {
      const q = request.question.map((b) => b.content).join('\n');
      // Only what was shown is remembered, so a withheld answer can never reach a later prompt.
      const a = doc.sections.map((s) => `${s.heading}: ${s.text}`).join('\n');
      await deps.memory.append(event.notebook, { question: q, answer: a, at: now().toISOString() }).catch(() => undefined);
    }
    return { outcome: { ledgerKey: key, status: outcomeStatus }, response };
  }

  async function recognizeAll(notebook: NotebookHandle, pages: readonly NotebookPage[], signal: AbortSignal, scope?: string) {
    const failures: { pageIndex: number; reason: RecognitionFailure }[] = [];
    const results: RecognitionResult[] = [];
    const batch: BatchPage[] = [];
    if (scope !== undefined && deps.recognitionCache !== undefined) {
      const own = pages.filter((p) => p.notebook === notebook);
      const run = await recognizeStaged(deps.recognizer, own, signal, {
        mode: 'incremental', cache: deps.recognitionCache, scope, maxPages: Math.max(1, own.length), ...(deps.recognition === undefined ? {} : { recognition: deps.recognition }),
      });
      failures.push(...run.failures, ...run.deferred.map((pageIndex) => ({ pageIndex, reason: 'cancelled' as const })));
      for (const p of run.pages) {
        results.push(p.result);
        batch.push({ result: p.result, ...(p.page.strokes === undefined ? {} : { strokes: p.page.strokes }), ...(p.cached ? { cached: true } : {}) });
      }
      return { failures, results, batch };
    }
    for (const page of pages.filter((p) => p.notebook === notebook)) {
      if (signal.aborted) { failures.push({ pageIndex: page.pageIndex, reason: 'cancelled' }); continue; }
      const outcome = await recognizePage(deps.recognizer, page, signal, deps.recognition);
      if (outcome.status === 'failed') { failures.push({ pageIndex: page.pageIndex, reason: outcome.reason }); continue; }
      results.push(outcome.result);
      batch.push(page.strokes === undefined ? { result: outcome.result } : { result: outcome.result, strokes: page.strokes });
    }
    return { failures, results, batch };
  }

  return {
    async handle(notebook, pages, signal) {
      const empty = { recognitionFailures: [], notes: [], outcomes: [], responses: [], mockRecognition: false } as const;
      const release = deps.mutex.tryAcquire();
      if (release === null) return { status: 'busy', scope: 'none', ...empty };
      try {
        const scope = await deps.engine.scope(notebook);
        if (scope === 'none') return { status: 'locked', scope, ...empty };

        const { failures, results, batch } = await recognizeAll(notebook, pages, signal, scope);
        if (signal.aborted) return { status: 'done', scope, ...empty, recognitionFailures: failures, mockRecognition: mock };

        // S6-D01: a page that failed recognition makes the batch incomplete; the engine then never
        // establishes a baseline from it (an old command on that page could otherwise activate).
        const own = pages.filter((p) => p.notebook === notebook);
        // P1d (Agent 5 K-7 #4): the exported page indexes must be exactly 0..n-1. A gap shows a
        // missing page; a missing LAST page can only be detected with Agent 1's expected page count.
        const indexes = own.map((p) => p.pageIndex).sort((a, b) => a - b);
        const contiguous = indexes.every((v, i) => v === i);
        const complete = failures.length === 0 && batch.length === own.length && own.length === pages.length && contiguous;
        const decision = await deps.engine.processBatch({ notebook, pages: batch, complete });
        const outcomes: EventOutcome[] = [];
        const responses: ComposedResponse[] = [];
        /** D4: released on the owner's confirmation of exactly this reading. */
        const confirmed = new Set(decision.confirmed ?? []);
        for (const event of decision.answers) {
          if (signal.aborted) { outcomes.push(await abandon(event.ledgerKey, 'cancelled')); continue; }
          try {
            const owner = confirmed.has(event.ledgerKey) ? { confidence: event.confidence } : undefined;
            const r = await answerOne(event, extractContext(event, results), signal, owner);
            outcomes.push(r.outcome);
            if (r.response !== undefined) responses.push(r.response);
          } catch {
            await ledger.advance(event.ledgerKey, 'failed').catch(() => false);
            outcomes.push({ ledgerKey: event.ledgerKey, status: 'failed', code: 'internal' });
          }
        }
        return { status: 'done', scope, recognitionFailures: failures, notes: decision.notes, outcomes, responses, mockRecognition: mock };
      } finally {
        release();
      }
    },

    async baseline(notebook, pages, signal) {
      const release = deps.mutex.tryAcquire();
      if (release === null) return 'busy';
      try {
        const own = pages.filter((p) => p.notebook === notebook);
        const { failures, batch } = await recognizeAll(notebook, pages, signal);
        // An incomplete baseline could let an old command through later: refuse it.
        if (failures.length > 0 || signal.aborted || batch.length !== own.length || own.length !== pages.length) return 'recognition-failed';
        return await deps.engine.baseline({ notebook, pages: batch });
      } finally {
        release();
      }
    },
  };
}
