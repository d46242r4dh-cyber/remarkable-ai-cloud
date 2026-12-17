// Guided tutoring sessions (F21, F26; Agent 4, batch 2).
//
// A bounded, deterministic state machine for multi-step guided learning:
//
//   awaiting-attempt ──attempt(correct, more steps)──▶ awaiting-attempt (next step)
//          │  ▲                                               │
//          │  └──hint / attempt(mistake)──────────────────────┘
//          ├──attempt(correct, last step)──▶ understanding-check ──check──▶ completed
//          ├──solution-request (if the mode allows)──▶ understanding-check
//          └──end / turn limit / expiry──▶ abandoned | completed
//
// Each transition returns ACTIONS (Socratic question, progressive hint, misconception
// correction, prerequisite explanation, understanding check, solution, summary). Actions are
// rendered from conservative templates; solver material is only used through the answer guard.
//
// Session records hold NO text: topic id, subject, mode, a question fingerprint, counters and
// a bounded event log. With learning memory ENABLED and a scope, every transition is persisted
// (checksummed, revisioned) so an interrupted session can resume. With memory DISABLED, state
// lives only in this process (temporary) and is lost on restart.

import type { AnswerSection, SolverResult, Subject } from '../contracts/index.ts';
import type { StudyStore } from './storage.ts';
import type { Clock } from './clock.ts';
import { DAY_MS, parseInstant, toIso, utcDay } from './clock.ts';
import type { Curriculum } from './curriculum.ts';
import { checkSignal, invalid, needsClarification, StudyError, tooMany } from './errors.ts';
import type { SolutionAuthorization } from './authorization.ts';
import { protectSolution, releaseSections, screenStrict, sessionAuthorization } from './authorization.ts';
import type { RoledSection } from './guard.ts';
import { roleOf } from './guard.ts';
import { LIMITS } from './limits.ts';
import type { LearningMemory, MistakeKind } from './memory.ts';
import { questionKey } from './memory.ts';
import type { TutoringMode } from './modes.ts';
import { isTutoringMode, MODE_POLICIES, planResponse } from './modes.ts';
import type { ProfileStore, SessionSummaryRecord } from './profile.ts';
import { decodeRecord, generationOf, onDeletion, SESSION_ID_RE, sessionIdOf, sessionKey, staleGeneration, withStoreLock, withStoreRetry, writeRecord } from './storage.ts';
import { clampInt, fingerprint, isId, requireId } from './text.ts';
import { hintLines, sanitizeSections } from './tutor.ts';

export type SessionState = 'awaiting-attempt' | 'understanding-check' | 'completed' | 'abandoned';

export type SessionEvent =
  | { readonly type: 'hint' }
  // `certainty`: how reliably the student's answer was read. 'uncertain' is never judged: the event
  // is refused with NEEDS_CLARIFICATION, so there is no feedback, no count and no record.
  | { readonly type: 'attempt'; readonly outcome: 'correct' | 'partially-correct' | 'incorrect'; readonly mistake?: MistakeKind; readonly misconception?: string; readonly certainty?: 'confirmed' | 'uncertain' }
  | { readonly type: 'solution-request' }
  | { readonly type: 'check-answer'; readonly outcome: 'correct' | 'incorrect'; readonly certainty?: 'confirmed' | 'uncertain' }
  | { readonly type: 'end' };

export type TutorAction =
  | { readonly kind: 'socratic-question'; readonly step: number }
  | { readonly kind: 'hint'; readonly step: number; readonly level: 1 | 2 | 3 }
  | { readonly kind: 'encourage-attempt' }
  | { readonly kind: 'step-complete'; readonly step: number }
  | { readonly kind: 'misconception-correction'; readonly misconception: string | null }
  | { readonly kind: 'prerequisite-explanation' }
  | { readonly kind: 'understanding-check' }
  | { readonly kind: 'reveal-solution' }
  | { readonly kind: 'solution-withheld' }
  | { readonly kind: 'summary' };

export interface SessionRecord {
  readonly id: string;
  readonly scope: string | null;
  readonly topicId: string | null;
  readonly subject: Subject;
  readonly mode: TutoringMode;
  readonly questionKey: string;
  readonly state: SessionState;
  readonly step: number;
  readonly totalSteps: number;
  readonly hintLevel: number;
  readonly hintsUsed: number;
  readonly attempts: number;
  readonly consecutiveMistakes: number;
  readonly mistakes: Readonly<Record<MistakeKind, number>>;
  readonly misconceptionsAddressed: readonly string[];
  readonly prerequisitesOffered: boolean;
  readonly solutionRevealed: boolean;
  readonly understood: boolean | null;
  readonly turns: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly log: readonly { readonly turn: number; readonly event: SessionEvent['type']; readonly outcome?: string; readonly state: SessionState }[];
}

export const SESSION_LIMITS = { maxSteps: 10, maxTurns: LIMITS.conversationTurns, maxAttempts: 12, logEntries: 20, expiryDays: 7, inactiveHours: 24, persistedPerScope: 20, temporary: 50 } as const;

/**
 * Lifecycle status, derived only from the record and the injected clock (no timers):
 * - active: open and updated within `inactiveHours`;
 * - inactive: open but untouched for `inactiveHours` (left by the learner; resumable until expiry);
 * - expired: untouched for `expiryDays`; never resumed, listed or counted, removed when seen;
 * - completed / abandoned: closed (abandoned = ended explicitly or by the turn limit).
 */
export type SessionStatus = 'active' | 'inactive' | 'expired' | 'completed' | 'abandoned';

export function sessionStatus(rec: SessionRecord, nowMs: number): SessionStatus {
  if (rec.state === 'completed' || rec.state === 'abandoned') return rec.state;
  const idle = nowMs - parseInstant(rec.updatedAt, 'session.updatedAt');
  if (idle > SESSION_LIMITS.expiryDays * DAY_MS) return 'expired';
  if (idle > SESSION_LIMITS.inactiveHours * 3_600_000) return 'inactive';
  return 'active';
}

const MISTAKES: readonly MistakeKind[] = ['conceptual', 'calculation', 'procedural', 'notation', 'unknown'];
const STATES: readonly SessionState[] = ['awaiting-attempt', 'understanding-check', 'completed', 'abandoned'];
const zeroMistakes = (): Record<MistakeKind, number> => ({ conceptual: 0, calculation: 0, procedural: 0, notation: 0, unknown: 0 });

export function validateSessionRecord(v: unknown): SessionRecord {
  if (typeof v !== 'object' || v === null) throw invalid('session');
  const r = v as Record<string, unknown>;
  const keys = ['id', 'scope', 'topicId', 'subject', 'mode', 'questionKey', 'state', 'step', 'totalSteps', 'hintLevel', 'hintsUsed', 'attempts', 'consecutiveMistakes', 'mistakes', 'misconceptionsAddressed', 'prerequisitesOffered', 'solutionRevealed', 'understood', 'turns', 'createdAt', 'updatedAt', 'log'];
  if (Object.keys(r).length !== keys.length || !keys.every((k) => k in r)) throw invalid('session (fields)');
  if (typeof r.id !== 'string' || !SESSION_ID_RE.test(r.id) || !(r.scope === null || isId(r.scope)) || !(r.topicId === null || isId(r.topicId))) throw invalid('session.id');
  if (!['mathematics', 'physics', 'biology', 'general'].includes(r.subject as string) || !isTutoringMode(r.mode) || !STATES.includes(r.state as SessionState)) throw invalid('session.state');
  if (typeof r.questionKey !== 'string' || !/^[0-9a-f]{16}$/.test(r.questionKey)) throw invalid('session.questionKey');
  const totalSteps = clampInt(r.totalSteps, 'session.totalSteps', 1, SESSION_LIMITS.maxSteps);
  const m = r.mistakes as Record<string, unknown>;
  if (typeof m !== 'object' || m === null || Object.keys(m).length !== MISTAKES.length) throw invalid('session.mistakes');
  if (!Array.isArray(r.misconceptionsAddressed) || r.misconceptionsAddressed.length > 10 || !r.misconceptionsAddressed.every(isId)) throw invalid('session.misconceptions');
  if (!Array.isArray(r.log) || r.log.length > SESSION_LIMITS.logEntries) throw invalid('session.log');
  for (const b of ['prerequisitesOffered', 'solutionRevealed']) if (typeof r[b] !== 'boolean') throw invalid(`session.${b}`);
  if (!(r.understood === null || typeof r.understood === 'boolean')) throw invalid('session.understood');
  parseInstant(r.createdAt, 'session.createdAt');
  parseInstant(r.updatedAt, 'session.updatedAt');
  return {
    id: r.id as string, scope: r.scope as string | null, topicId: r.topicId as string | null, subject: r.subject as Subject, mode: r.mode as TutoringMode,
    questionKey: r.questionKey, state: r.state as SessionState, step: clampInt(r.step, 'session.step', 0, totalSteps - 1), totalSteps,
    hintLevel: clampInt(r.hintLevel, 'session.hintLevel', 0, 3), hintsUsed: clampInt(r.hintsUsed, 'session.hintsUsed', 0, 1_000),
    attempts: clampInt(r.attempts, 'session.attempts', 0, SESSION_LIMITS.maxAttempts), consecutiveMistakes: clampInt(r.consecutiveMistakes, 'session.consecutive', 0, SESSION_LIMITS.maxAttempts),
    mistakes: Object.fromEntries(MISTAKES.map((k) => [k, clampInt(m[k], 'session.mistakes', 0, 1_000)])) as Record<MistakeKind, number>,
    misconceptionsAddressed: r.misconceptionsAddressed as string[], prerequisitesOffered: r.prerequisitesOffered as boolean,
    solutionRevealed: r.solutionRevealed as boolean, understood: r.understood as boolean | null,
    turns: clampInt(r.turns, 'session.turns', 0, SESSION_LIMITS.maxTurns), createdAt: r.createdAt as string, updatedAt: r.updatedAt as string,
    log: (r.log as Record<string, unknown>[]).map((l) => {
      if (!['hint', 'attempt', 'solution-request', 'check-answer', 'end', 'start'].includes(l.event as string) || !STATES.includes(l.state as SessionState)) throw invalid('session.log');
      return { turn: clampInt(l.turn, 'log.turn', 0, 1_000), event: l.event as SessionEvent['type'], ...(typeof l.outcome === 'string' ? { outcome: l.outcome.slice(0, 20) } : {}), state: l.state as SessionState };
    }),
  };
}

/** An answer read with uncertainty is not judged (recognition uncertainty; Agents 1 and 2 supply the reading). */
function requireConfirmedReading(r: Record<string, unknown>): void {
  if (r.certainty === undefined || r.certainty === 'confirmed') return;
  if (r.certainty === 'uncertain') throw needsClarification('session event.certainty');
  throw invalid('session event.certainty');
}

function validateEvent(e: unknown): SessionEvent {
  if (typeof e !== 'object' || e === null) throw invalid('session event');
  const r = e as Record<string, unknown>;
  switch (r.type) {
    case 'hint': case 'solution-request': case 'end': return { type: r.type };
    case 'attempt':
      requireConfirmedReading(r);
      if (!['correct', 'partially-correct', 'incorrect'].includes(r.outcome as string)) throw invalid('session event.outcome');
      if (r.mistake !== undefined && (!MISTAKES.includes(r.mistake as MistakeKind) || r.outcome === 'correct')) throw invalid('session event.mistake');
      if (r.misconception !== undefined && !isId(r.misconception)) throw invalid('session event.misconception');
      return { type: 'attempt', outcome: r.outcome as 'correct', ...(r.mistake === undefined ? {} : { mistake: r.mistake as MistakeKind }), ...(r.misconception === undefined ? {} : { misconception: r.misconception as string }) };
    case 'check-answer':
      requireConfirmedReading(r);
      if (!['correct', 'incorrect'].includes(r.outcome as string)) throw invalid('session event.outcome');
      return { type: 'check-answer', outcome: r.outcome as 'correct' };
    default: throw invalid('session event.type');
  }
}

/** Pure transition. Throws for events on closed sessions. */
export function transition(rec: SessionRecord, rawEvent: SessionEvent, nowIso: string): { readonly record: SessionRecord; readonly actions: readonly TutorAction[] } {
  const event = validateEvent(rawEvent);
  if (rec.state === 'completed' || rec.state === 'abandoned') throw new StudyError('INVALID_INPUT', 'invalid study input: session is closed', { field: 'session' });
  const policy = MODE_POLICIES[rec.mode];
  const actions: TutorAction[] = [];
  let r: { -readonly [K in keyof SessionRecord]: SessionRecord[K] } = { ...rec, mistakes: { ...rec.mistakes }, turns: rec.turns + 1, updatedAt: nowIso };
  const maxHintLevel = Math.max(1, Math.min(3, policy.maxHints || 1)) as 1 | 2 | 3;
  const nextHint = () => {
    const level = Math.min(maxHintLevel, r.hintLevel + 1) as 1 | 2 | 3;
    r.hintLevel = level;
    r.hintsUsed++;
    actions.push({ kind: 'hint', step: r.step, level });
  };

  switch (event.type) {
    case 'hint':
      if (r.state !== 'awaiting-attempt') { actions.push({ kind: 'understanding-check' }); break; }
      if (r.hintLevel >= maxHintLevel) actions.push({ kind: 'encourage-attempt' });
      nextHint();
      break;
    case 'attempt': {
      if (r.state !== 'awaiting-attempt') throw new StudyError('INVALID_INPUT', 'invalid study input: no attempt expected now', { field: 'session' });
      r.attempts++;
      if (event.outcome === 'correct') {
        r.consecutiveMistakes = 0;
        actions.push({ kind: 'step-complete', step: r.step });
        if (r.step + 1 < r.totalSteps) {
          r.step++;
          r.hintLevel = 0;
          actions.push({ kind: 'socratic-question', step: r.step });
        } else {
          r.state = 'understanding-check';
          actions.push({ kind: 'understanding-check' });
        }
      } else {
        r.consecutiveMistakes++;
        r.mistakes[event.mistake ?? 'unknown']++;
        if (event.mistake === 'conceptual') {
          const id = event.misconception ?? null;
          if (id === null || !r.misconceptionsAddressed.includes(id)) {
            actions.push({ kind: 'misconception-correction', misconception: id });
            if (id !== null) r.misconceptionsAddressed = [...r.misconceptionsAddressed, id].slice(-10);
          }
        }
        if (r.consecutiveMistakes >= 2 && !r.prerequisitesOffered && (policy.onRepeatedMistakes === 'review-prerequisites' || event.mistake === 'conceptual')) {
          actions.push({ kind: 'prerequisite-explanation' });
          r.prerequisitesOffered = true;
        }
        if (policy.maxHints > 0) nextHint();
        if (r.attempts >= SESSION_LIMITS.maxAttempts) { r.state = 'abandoned'; actions.push({ kind: 'summary' }); }
      }
      break;
    }
    case 'solution-request': {
      const plan = planResponse({ mode: r.mode, attempts: r.attempts, hintsGiven: r.hintsUsed, solutionRequested: true });
      if (plan.revealAnswer && r.state === 'awaiting-attempt') {
        r.solutionRevealed = true;
        r.state = 'understanding-check';
        actions.push({ kind: 'reveal-solution' }, { kind: 'understanding-check' });
      } else {
        actions.push({ kind: 'solution-withheld' });
        if (r.state === 'awaiting-attempt' && policy.maxHints > 0) nextHint();
      }
      break;
    }
    case 'check-answer':
      if (r.state !== 'understanding-check') throw new StudyError('INVALID_INPUT', 'invalid study input: no understanding check pending', { field: 'session' });
      r.understood = event.outcome === 'correct';
      if (!r.understood) actions.push({ kind: 'misconception-correction', misconception: null });
      r.state = 'completed';
      actions.push({ kind: 'summary' });
      break;
    case 'end':
      r.state = r.state === 'understanding-check' ? 'completed' : 'abandoned';
      actions.push({ kind: 'summary' });
      break;
  }
  if (r.turns >= SESSION_LIMITS.maxTurns && r.state !== 'completed' && r.state !== 'abandoned') {
    r.state = 'abandoned';
    actions.push({ kind: 'summary' });
  }
  r.log = [...rec.log, { turn: r.turns, event: event.type, ...(event.type === 'attempt' || event.type === 'check-answer' ? { outcome: event.outcome } : {}), state: r.state }].slice(-SESSION_LIMITS.logEntries);
  return { record: r, actions };
}

// ---- Rendering (conservative templates) ----

const SOCRATIC: { readonly [S in Subject]: readonly string[] } = {
  mathematics: ['What is the question asking you to find, and what information are you given?', 'Which operation or rule would move you one step closer to the unknown?', 'What does your expression look like after that step, and is it simpler than before?', 'How could you check that this step kept the equation balanced?'],
  physics: ['Which quantities are known, which one is unknown, and what are their units?', 'Which physical law connects these quantities?', 'What do you get when you rearrange that relationship for the unknown (before substituting numbers)?', 'Do the units of your expression match the quantity you want?'],
  biology: ['Which structure or process is the question about?', 'What is the role of that structure or process?', 'What happens first, and what follows from it?', 'How would you explain the link between this step and the next one?'],
  general: ['What exactly does the question ask?', 'Which idea from your notes is most relevant?', 'What is your first point, and what supports it?', 'How does your next point follow from the previous one?'],
};

const PROGRESSIVE: { readonly [S in Subject]: readonly [string, string, string] } = {
  mathematics: ['Look at what is happening to the unknown and think about how to undo it.', 'Apply the inverse operation to both sides of the equation, one operation at a time.', 'Undo the operations in reverse order of how they were applied, keeping both sides equal at each step.'],
  physics: ['Start from the relationship between the quantities, not from the numbers.', 'Write the governing equation symbolically, then isolate the unknown quantity.', 'Rearrange step by step, substitute values with units, and check the units of the result.'],
  biology: ['Recall the definition of the key term in the question.', 'Think about the order in which the stages happen and what each stage needs.', 'Name each stage with the correct term and state what it produces or changes.'],
  general: ['Re-read the question and underline the key instruction word.', 'Find the part of your notes that covers this idea.', 'Write one sentence that answers the question directly, then add a supporting reason.'],
};

const UNDERSTANDING: { readonly [S in Subject]: string } = {
  mathematics: 'Explain in one sentence why your method works, or solve a similar question with different numbers.',
  physics: 'Predict how the result would change if one given quantity doubled, and explain why.',
  biology: 'Explain the process in your own words without looking at your notes.',
  general: 'Summarize the main idea in one sentence without looking at your notes.',
};

export interface RenderContext {
  readonly subject: Subject;
  readonly topicTitle?: string;
  /** Curriculum misconception texts for the topic (labelled source). */
  readonly misconceptions?: readonly string[];
  readonly prerequisites?: readonly { readonly title: string; readonly objectives: readonly string[] }[];
  /** Verified solver result for this question (Agent 3). */
  readonly solver?: SolverResult | null;
  readonly questionText?: string;
  readonly mode: TutoringMode;
  /** The exam state from the caller (Agent 2's lock reader). Only `false` (no exam) can release a solution: an omitted, null or non-boolean state is treated as an exam (fails closed, Agent 6 S9-X1). */
  readonly examRestricted?: boolean;
}

export interface SessionSummary {
  readonly topicId: string | null;
  readonly outcome: 'in-progress' | 'completed' | 'abandoned';
  readonly stepsCompleted: number;
  readonly totalSteps: number;
  readonly hintsUsed: number;
  readonly attempts: number;
  readonly mistakesByKind: Readonly<Record<MistakeKind, number>>;
  readonly misconceptionsAddressed: number;
  readonly solutionRevealed: boolean;
  readonly understood: boolean | null;
  readonly nextSteps: readonly string[];
}

export function summarizeSession(rec: SessionRecord, topicTitle?: string): SessionSummary {
  const t = topicTitle ?? 'this topic';
  const total = MISTAKES.reduce((a, k) => a + rec.mistakes[k], 0);
  const stepsCompleted = rec.state === 'completed' && !rec.solutionRevealed ? rec.totalSteps : rec.step + (rec.state === 'understanding-check' && !rec.solutionRevealed ? 1 : 0);
  const next: string[] = [];
  if (rec.mistakes.conceptual >= 2) next.push(`Revisit the key ideas of ${t} and the prerequisites it builds on before more practice.`);
  if (rec.mistakes.calculation + rec.mistakes.procedural + rec.mistakes.notation >= 2) next.push(`Practise two or three short ${t} calculations, checking each line before moving on.`);
  if (rec.solutionRevealed) next.push(`Try a similar ${t} question tomorrow without looking at this solution.`);
  if (rec.hintsUsed >= 3 && !rec.solutionRevealed) next.push(`Try a similar ${t} question with fewer hints.`);
  if (rec.understood === false) next.push(`Review the explanation of ${t}, then retry the understanding check.`);
  if (rec.state === 'completed' && total === 0 && rec.hintsUsed <= 1 && !rec.solutionRevealed) next.push(`Move on to a harder ${t} question.`);
  if (rec.state === 'abandoned') next.push('Resume this question later or start again with a hint.');
  if (next.length === 0) next.push(`Review ${t} flashcards and try one mixed practice question.`);
  return {
    topicId: rec.topicId,
    outcome: rec.state === 'completed' ? 'completed' : rec.state === 'abandoned' ? 'abandoned' : 'in-progress',
    stepsCompleted: Math.min(stepsCompleted, rec.totalSteps), totalSteps: rec.totalSteps, hintsUsed: rec.hintsUsed, attempts: rec.attempts,
    mistakesByKind: rec.mistakes, misconceptionsAddressed: rec.misconceptionsAddressed.length, solutionRevealed: rec.solutionRevealed, understood: rec.understood,
    nextSteps: next.slice(0, 4),
  };
}

/** Renders actions into AnswerSections. Non-revealing output passes the answer guard. */
export function renderActions(rec: SessionRecord, actions: readonly TutorAction[], ctx: RenderContext): { readonly sections: readonly AnswerSection[]; readonly withheld: number; readonly authorization: SolutionAuthorization; readonly strippedFields: number } {
  const solverSections = sanitizeSections(ctx.solver?.sections ?? []);
  // Decide first: this turn reveals only if it contains a reveal action and the mode allows it.
  const authorization = sessionAuthorization(rec.mode, actions.some((a) => a.kind === 'reveal-solution'), ctx.examRestricted);
  const solution = protectSolution(solverSections, ctx.questionText ?? '');
  const solverHints = hintLines(solverSections);
  const out: RoledSection[] = [];
  const templates = new WeakSet<object>();
  let withheld = 0;
  const own = (heading: string, text: string, role: RoledSection['role'], source: AnswerSection['source'] = 'general-knowledge') => { const x = { heading, text, source, role }; templates.add(x); out.push(x); };
  const socratic = SOCRATIC[ctx.subject];
  for (const a of actions) {
    switch (a.kind) {
      case 'socratic-question': own(`Question (step ${a.step + 1} of ${rec.totalSteps})`, socratic[Math.min(a.step, socratic.length - 1)]!, 'hint'); break;
      case 'hint': {
        // Level 3 may use a verified solver hint, but only if it passes the guard.
        const candidate = a.level === 3 ? solverHints.find((h) => [h.text, ...(h.latex ?? [])].every((f) => screenStrict(f, solution, 'solver') === null) && h.plots === undefined) : undefined;
        if (a.level === 3 && solverHints.length > 0 && candidate === undefined) withheld++;
        if (candidate !== undefined) out.push({ ...candidate, heading: `Hint (level ${a.level})`, role: 'hint' });
        else own(`Hint (level ${a.level})`, PROGRESSIVE[ctx.subject][a.level - 1], 'hint');
        break;
      }
      case 'encourage-attempt': own('Your turn', 'You have the strongest hint for this step. Write your next line, then ask again.', 'hint'); break;
      case 'step-complete': own('Well done', `Step ${a.step + 1} is complete.`, 'check'); break;
      case 'misconception-correction': {
        const label = ctx.misconceptions?.[0];
        own('A common misconception', label === undefined
          ? 'This mistake often comes from a misunderstanding of the underlying idea. Compare your reasoning with the definition in your notes.'
          : `A frequent misunderstanding here is: "${label}". Check whether your reasoning relied on it.`, 'hint', 'general-knowledge');
        break;
      }
      case 'prerequisite-explanation': {
        const pre = ctx.prerequisites ?? [];
        own('Build on earlier ideas', pre.length === 0 ? 'Review the earlier topics this one depends on before continuing.'
          : pre.slice(0, 3).map((p) => `${p.title}: ${p.objectives[0] ?? 'review the basics'}`).join(' · '), 'hint');
        break;
      }
      case 'understanding-check': own('Check your understanding', UNDERSTANDING[ctx.subject], 'hint'); break;
      case 'solution-withheld': own('Solution', ctx.mode === 'hint' ? 'Hint-only mode never shows the full solution. Use the hint and try the next step.' : 'Make an attempt first; the solution becomes available after your attempts.', 'hint'); break;
      case 'reveal-solution':
        for (const s of solverSections) if (['explanation', 'step', 'final-answer'].includes(roleOf(s))) out.push({ ...s, role: roleOf(s) });
        if (solverSections.length === 0) own('Solution', 'No verified solution is available for this question.', 'check');
        break;
      case 'summary': {
        const sm = summarizeSession(rec, ctx.topicTitle);
        own('Session summary', `${sm.stepsCompleted} of ${sm.totalSteps} steps, ${sm.attempts} attempt(s), ${sm.hintsUsed} hint(s). Next: ${sm.nextSteps.join(' ')}`, 'check');
        break;
      }
    }
  }
  // Final release (field whitelist; roles, stripping and strict screening unless fully authorized).
  const released = releaseSections(out.map((x) => ({ section: x, origin: templates.has(x) ? 'template' as const : 'solver' as const })), authorization, solution);
  return { sections: released.sections, withheld: withheld + released.withheld, authorization, strippedFields: released.strippedFields };
}

// ---- Manager with persistence ----

export interface StartInput {
  readonly scope?: string;
  readonly subject: Subject;
  readonly mode: TutoringMode;
  readonly topicId?: string | null;
  /** Question text (untrusted); only its fingerprint is kept. */
  readonly question: string;
  readonly totalSteps?: number;
}

export interface SessionListEntry { readonly session: SessionRecord; readonly status: SessionStatus }

export interface SessionManager {
  /** Unregisters the in-process deletion listener and drops temporary sessions (engine disposal). */
  dispose(): void;
  /**
   * Starts a session. Persisted only when memory is enabled (checked inside the store lock) and a
   * scope is given. When the scope is at capacity, expired and unreadable records are removed
   * first, then the least recently used INACTIVE session is closed as abandoned (reported in
   * `evicted`); if every session is active, LIMIT_EXCEEDED is thrown.
   */
  start(input: StartInput, options?: { readonly generation?: number }): Promise<{ readonly session: SessionRecord; readonly actions: readonly TutorAction[]; readonly persisted: boolean; readonly evicted: readonly string[] }>;
  apply(id: string, event: SessionEvent, options?: { readonly scope?: string; readonly expectedTurns?: number; readonly generation?: number; readonly signal?: AbortSignal }): Promise<{ readonly session: SessionRecord; readonly actions: readonly TutorAction[]; readonly persisted: boolean }>;
  get(id: string, scope?: string): Promise<SessionRecord | null>;
  /** Non-expired persisted sessions of a scope with their status; expired and unreadable records are removed (memory enabled only). */
  list(scope: string): Promise<readonly SessionRecord[]>;
  listWithStatus(scope: string): Promise<readonly SessionListEntry[]>;
  /** Removes expired and unreadable session records of a scope; returns how many. */
  sweep(scope: string): Promise<number>;
  discard(id: string, scope?: string): Promise<void>;
}

const NS = 'learning-memory' as const;
const KIND = 'study.session';

export function createSessionManager(deps: { readonly store: StudyStore; readonly memory: LearningMemory; readonly clock: Clock; readonly profile?: ProfileStore; readonly curriculum?: Curriculum }): SessionManager {
  const temp = new Map<string, SessionRecord>();
  let counter = 0;
  const key = sessionKey;
  const nowIso = () => toIso(deps.clock.now().getTime());
  const nowMs = () => deps.clock.now().getTime();
  // Temporary sessions of a deleted scope (or of everything) are dropped too.
  const offDeletion = onDeletion(deps.store, (e) => {
    for (const [id, r] of temp) if (e.kind === 'all' || r.scope === e.scope) temp.delete(id);
  });

  async function persistedRead(scope: string, id: string): Promise<{ rev: number; rec: SessionRecord } | null> {
    const bytes = await deps.store.get(NS, key(scope, id));
    if (bytes === null) return null;
    const { rev, data } = decodeRecord(bytes, KIND);
    let rec: SessionRecord;
    try { rec = validateSessionRecord(data); } catch { throw new StudyError('STORAGE_CORRUPT', 'stored study record is unreadable'); }
    // A record copied to another key (or scope) is treated as corrupt, never trusted.
    if (rec.id !== id || rec.scope !== scope) throw new StudyError('STORAGE_CORRUPT', 'stored study record is unreadable');
    return { rev, rec };
  }

  const expired = (rec: SessionRecord) => sessionStatus(rec, nowMs()) === 'expired';

  async function finish(rec: SessionRecord, outcome: 'completed' | 'abandoned' | 'expired', generation?: number): Promise<void> {
    if (rec.scope === null || deps.profile === undefined) return;
    const summary: SessionSummaryRecord = {
      id: rec.id, topicId: rec.topicId, subject: rec.subject, mode: rec.mode, day: utcDay(deps.clock.now()), outcome,
      stepsCompleted: summarizeSession(rec).stepsCompleted, totalSteps: rec.totalSteps, hintsUsed: Math.min(rec.hintsUsed, 1_000),
      attempts: rec.attempts, mistakes: MISTAKES.reduce((a, k) => a + rec.mistakes[k], 0), solutionRevealed: rec.solutionRevealed,
    };
    await deps.profile.addSession(rec.scope, summary, generation === undefined ? {} : { generation });
  }

  /** Caller holds the lock. Removes expired and unreadable records; returns the closed expired ones and the readable rest. */
  async function sweepLocked(scope: string): Promise<{ removed: number; expiredRecs: SessionRecord[]; live: { rec: SessionRecord; rev: number }[] }> {
    const ids = (await deps.store.keys(NS)).map((k) => sessionIdOf(k, scope)).filter((x): x is string => x !== null);
    const expiredRecs: SessionRecord[] = [];
    const live: { rec: SessionRecord; rev: number }[] = [];
    let removed = 0;
    for (const id of ids) {
      let found: { rev: number; rec: SessionRecord } | null;
      // Unreadable session state is temporary learning state, not saved material: it is removed.
      try { found = await persistedRead(scope, id); } catch { await deps.store.delete(NS, key(scope, id)); removed++; continue; }
      if (found === null) continue;
      if (expired(found.rec)) { await deps.store.delete(NS, key(scope, id)); removed++; expiredRecs.push(found.rec); continue; }
      live.push(found);
    }
    return { removed, expiredRecs, live };
  }

  function sweepTemp(): void {
    for (const [id, r] of temp) if (expired(r)) temp.delete(id);
  }

  const lastUpdate = (r: SessionRecord) => parseInstant(r.updatedAt, 'session.updatedAt');

  const api: SessionManager = {
    dispose() { offDeletion(); temp.clear(); },
    async start(input, options = {}) {
      if (!isTutoringMode(input.mode)) throw invalid('mode');
      if (!['mathematics', 'physics', 'biology', 'general'].includes(input.subject)) throw invalid('subject');
      const totalSteps = clampInt(input.totalSteps ?? 1, 'totalSteps', 1, SESSION_LIMITS.maxSteps);
      const scope = input.scope === undefined ? null : requireId(input.scope, 'scope');
      const topicId = input.topicId === undefined || input.topicId === null ? null : requireId(input.topicId, 'topicId');
      const now = nowIso();
      const id = `s-${fingerprint(`${now}\u0000${counter++}\u0000${questionKey(input.question)}`)}`;
      const rec: SessionRecord = {
        id, scope, topicId, subject: input.subject, mode: input.mode, questionKey: questionKey(input.question),
        state: 'awaiting-attempt', step: 0, totalSteps, hintLevel: 0, hintsUsed: 0, attempts: 0, consecutiveMistakes: 0,
        mistakes: zeroMistakes(), misconceptionsAddressed: [], prerequisitesOffered: false, solutionRevealed: false, understood: null,
        turns: 0, createdAt: now, updatedAt: now, log: [{ turn: 0, event: 'start' as SessionEvent['type'], state: 'awaiting-attempt' }],
      };
      const actions: TutorAction[] = input.mode === 'hint' ? [{ kind: 'hint', step: 0, level: 1 }] : [{ kind: 'socratic-question', step: 0 }];
      const first = input.mode === 'hint' ? { ...rec, hintLevel: 1, hintsUsed: 1 } : rec;
      // A new session only adds a record: re-run from fresh reads if another process wrote in between.
      const persisted = scope === null ? null : await withStoreRetry(deps.store, async () => {
        // The opt-in and the deletion generation are checked INSIDE the lock (S6-G04).
        if (!(await deps.memory.isEnabled())) return null;
        if (options.generation !== undefined && options.generation !== generationOf(deps.store)) throw staleGeneration();
        const { expiredRecs, live } = await sweepLocked(scope);
        const evicted: SessionRecord[] = [];
        if (live.length >= SESSION_LIMITS.persistedPerScope) {
          const inactive = live.filter((x) => sessionStatus(x.rec, nowMs()) === 'inactive').sort((a, b) => lastUpdate(a.rec) - lastUpdate(b.rec));
          const need = live.length - SESSION_LIMITS.persistedPerScope + 1;
          if (inactive.length < need) throw new StudyError('LIMIT_EXCEEDED', 'study limit exceeded: active tutoring sessions per scope (finish or end one first)', { limit: SESSION_LIMITS.persistedPerScope });
          for (const x of inactive.slice(0, need)) { await deps.store.delete(NS, key(scope, x.rec.id)); evicted.push(x.rec); }
        }
        await writeRecord(deps.store, NS, key(scope, id), KIND, null, first);
        return { expiredRecs, evicted };
      });
      if (persisted !== null) {
        for (const r of persisted.expiredRecs) await finish(r, 'expired', options.generation);
        for (const r of persisted.evicted) await finish(r, 'abandoned', options.generation);
        return { session: first, actions, persisted: true, evicted: persisted.evicted.map((r) => r.id) };
      }
      sweepTemp();
      const evicted: string[] = [];
      if (temp.size >= SESSION_LIMITS.temporary) {
        const oldest = [...temp.values()].filter((r) => sessionStatus(r, nowMs()) === 'inactive').sort((a, b) => lastUpdate(a) - lastUpdate(b))[0];
        if (oldest === undefined) throw tooMany('temporary sessions', SESSION_LIMITS.temporary);
        temp.delete(oldest.id);
        evicted.push(oldest.id);
      }
      temp.set(id, first);
      return { session: first, actions, persisted: false, evicted };
    },

    async apply(id, event, options = {}) {
      if (typeof id !== 'string' || !SESSION_ID_RE.test(id)) throw invalid('session id');
      checkSignal(options.signal);
      const tmp = temp.get(id);
      if (tmp !== undefined) {
        if (options.expectedTurns !== undefined && options.expectedTurns !== tmp.turns) throw new StudyError('CONFLICT', 'study record changed since it was read (reload and retry)');
        if (expired(tmp)) { temp.delete(id); throw new StudyError('NOT_FOUND', 'tutoring session expired'); }
        const { record, actions } = transition(tmp, event, nowIso());
        if (record.state === 'completed' || record.state === 'abandoned') temp.delete(id); else temp.set(id, record);
        return { session: record, actions, persisted: false };
      }
      if (options.scope === undefined) throw new StudyError('NOT_FOUND', 'tutoring session not found');
      const scope = requireId(options.scope, 'scope');
      const result = await withStoreLock(deps.store, async () => {
        // Resuming requires memory enabled, checked inside the lock so a concurrent disable wins.
        if (!(await deps.memory.isEnabled())) throw new StudyError('MEMORY_DISABLED', 'learning memory is disabled; stored sessions cannot be resumed');
        if (options.generation !== undefined && options.generation !== generationOf(deps.store)) throw staleGeneration();
        const found = await persistedRead(scope, id);
        if (found === null) throw new StudyError('NOT_FOUND', 'tutoring session not found');
        if (options.expectedTurns !== undefined && options.expectedTurns !== found.rec.turns) throw new StudyError('CONFLICT', 'study record changed since it was read (reload and retry)');
        if (expired(found.rec)) {
          await deps.store.delete(NS, key(scope, id));
          return { expired: found.rec } as const;
        }
        const t = transition(found.rec, event, nowIso());
        checkSignal(options.signal); // cancelled before writing: nothing changes
        if (t.record.state === 'completed' || t.record.state === 'abandoned') await deps.store.delete(NS, key(scope, id));
        else await writeRecord(deps.store, NS, key(scope, id), KIND, found.rev, t.record);
        return t;
      });
      if ('expired' in result) {
        await finish(result.expired, 'expired', options.generation);
        throw new StudyError('NOT_FOUND', 'tutoring session expired');
      }
      if (result.record.state === 'completed' || result.record.state === 'abandoned') await finish(result.record, result.record.state, options.generation);
      return { session: result.record, actions: result.actions, persisted: true };
    },

    async get(id, scope) {
      const tmp = temp.get(id);
      if (tmp !== undefined) return expired(tmp) ? null : tmp;
      if (scope === undefined || typeof id !== 'string' || !SESSION_ID_RE.test(id)) return null;
      const r = (await persistedRead(requireId(scope, 'scope'), id))?.rec ?? null;
      return r === null || expired(r) ? null : r;
    },

    async list(scope) {
      return (await api.listWithStatus(scope)).map((x) => x.session);
    },

    async listWithStatus(scope) {
      requireId(scope, 'scope');
      // Expired records are never listed (S6-G08); with memory enabled they are also removed now.
      const enabled = await deps.memory.isEnabled();
      if (enabled) {
        const { expiredRecs, live } = await withStoreLock(deps.store, () => sweepLocked(scope));
        for (const r of expiredRecs) await finish(r, 'expired');
        return live.map((x) => ({ session: x.rec, status: sessionStatus(x.rec, nowMs()) }));
      }
      const ids = (await deps.store.keys(NS)).map((k) => sessionIdOf(k, scope)).filter((x): x is string => x !== null);
      const out: SessionListEntry[] = [];
      for (const id of ids.slice(0, SESSION_LIMITS.persistedPerScope * 2)) {
        const r = await persistedRead(scope, id).catch(() => null);
        if (r !== null && !expired(r.rec)) out.push({ session: r.rec, status: sessionStatus(r.rec, nowMs()) });
      }
      return out;
    },

    async sweep(scope) {
      requireId(scope, 'scope');
      // Removing expired state is always allowed (it only deletes); profile summaries need memory enabled.
      const { removed, expiredRecs } = await withStoreLock(deps.store, () => sweepLocked(scope));
      for (const r of expiredRecs) await finish(r, 'expired');
      return removed;
    },

    async discard(id, scope) {
      temp.delete(id);
      if (scope !== undefined && typeof id === 'string' && SESSION_ID_RE.test(id)) await withStoreLock(deps.store, () => deps.store.delete(NS, key(requireId(scope, 'scope'), id)));
    },
  };
  return api;
}
