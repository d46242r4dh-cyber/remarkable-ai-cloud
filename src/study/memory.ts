// Personalized learning memory (F27, Agent 4).
//
// - OPTIONAL and DISABLED BY DEFAULT. A missing or unreadable settings record means disabled.
// - Persistence only through the approved PrivateStore ('learning-memory' namespace). No direct
//   filesystem access, nothing transmitted anywhere.
// - Isolated per scope (one notebook or one course); scopes never read each other's records.
// - Minimal data: topic ids, subject, activity kind, outcome category, mistake category, hint
//   count, difficulty, an opaque question fingerprint and a timestamp. Never question text,
//   answers, names or any personal characteristic. Nothing is inferred about the person.
// - Reviewable, resettable and deletable (per topic, per scope, or everything).

import type { NotebookHandle, Subject } from '../contracts/index.ts';
import type { StudyStore } from './storage.ts';
import type { Clock } from './clock.ts';
import { parseInstant, toIso } from './clock.ts';
import { invalid, StudyError, tooMany } from './errors.ts';
import { LIMITS } from './limits.ts';
import { utcDay } from './clock.ts';
import { resetDeckProgress } from './flashcards.ts';
import { auxiliaryKeysOf, decodeRecord, deckKey, encodeRecord, generationOf, isOwnedStudyKey, layoutHooksOf, lockedHousekeeping, noteDeletion, profileKey, sessionIdOf, withStoreLock, withStoreRetry } from './storage.ts';
import { clampInt, fingerprint, isId, requireId } from './text.ts';

export type Outcome = 'correct' | 'partially-correct' | 'incorrect' | 'skipped';
export type MistakeKind = 'conceptual' | 'calculation' | 'procedural' | 'notation' | 'unknown';
export type ActivityKind = 'tutor' | 'practice' | 'flashcard' | 'exam' | 'check-my-work';
export type DifficultyPreference = 'adaptive' | 'beginner' | 'intermediate' | 'advanced';

export interface LearningEvent {
  readonly topicId: string;
  readonly subject: Subject;
  readonly activity: ActivityKind;
  readonly outcome: Outcome;
  readonly mistake?: MistakeKind;
  /** Hints requested before this outcome (0..10). */
  readonly hintsUsed: number;
  /** Difficulty of the attempted item (1..5). */
  readonly difficulty: number;
  /** Opaque fingerprint of the question (never its text), for repetition control. */
  readonly questionKey?: string;
  /** ISO 8601 UTC. */
  readonly at: string;
}

export interface LearningEventInput {
  readonly topicId: string;
  readonly subject: Subject;
  readonly activity: ActivityKind;
  readonly outcome: Outcome;
  readonly mistake?: MistakeKind;
  readonly hintsUsed?: number;
  readonly difficulty?: number;
  /** Question text or id; only its fingerprint is stored. */
  readonly question?: string;
  /** Defaults to the injected clock. */
  readonly at?: string;
}

export interface LearningPreferences {
  readonly difficulty: DifficultyPreference;
  readonly hintsFirst: boolean;
}

export const DEFAULT_PREFERENCES: LearningPreferences = { difficulty: 'adaptive', hintsFirst: true };

export interface MemoryReview {
  readonly scope: string;
  readonly enabled: boolean;
  readonly eventCount: number;
  readonly subjects: readonly Subject[];
  readonly topics: readonly { readonly topicId: string; readonly subject: Subject; readonly attempts: number; readonly correct: number; readonly incorrect: number; readonly hintsUsed: number; readonly lastAt: string }[];
  readonly repeatedMistakes: readonly { readonly topicId: string; readonly mistake: MistakeKind; readonly count: number }[];
  readonly attemptedQuestions: number;
  readonly preferences: LearningPreferences;
  readonly recent: readonly LearningEvent[];
  /** Exactly what is and is not stored, for display to the user. */
  readonly storedFields: readonly string[];
  /** User-set goals, priorities and retention limits of this scope. */
  readonly goals: readonly LearningGoal[];
  readonly priorities: readonly StudyPriority[];
  readonly retention: RetentionPolicy;
  /** Other records kept for this scope (deleted by resetScope/deleteScope/deleteAll). */
  readonly otherRecords: { readonly profileHistory: boolean; readonly resumableSessions: number; readonly savedDeck: boolean };
}

const SUBJECTS: readonly string[] = ['mathematics', 'physics', 'biology', 'general'];
const OUTCOMES: readonly string[] = ['correct', 'partially-correct', 'incorrect', 'skipped'];
const MISTAKES: readonly string[] = ['conceptual', 'calculation', 'procedural', 'notation', 'unknown'];
const ACTIVITIES: readonly string[] = ['tutor', 'practice', 'flashcard', 'exam', 'check-my-work'];
const DIFFICULTY_PREFS: readonly string[] = ['adaptive', 'beginner', 'intermediate', 'advanced'];
const STORED_FIELDS = [
  'topicId', 'subject', 'activity', 'outcome', 'mistake', 'hintsUsed', 'difficulty', 'questionKey (opaque fingerprint)', 'at',
  'goals (topic, optional date, priority)', 'priorities (topic, weight)', 'retention limits',
  'profile history: daily mastery estimates, misconception ids and status, tutoring-session counts',
  'resumable tutoring sessions: step, counters and a short event log (no question or answer text)',
  'flashcard review progress (schedule and grade history), stored with a saved deck only while memory is enabled',
  'NOT stored in learning memory: notebook content, question text, answers, names or other personal details',
  'Saved study materials are separate: a saved flashcard deck holds card text taken from your notes (with fingerprinted note references); it is listed here and deleted with this scope or with "delete everything"',
];

const NS = 'learning-memory' as const;
const SETTINGS_KEY = 'settings';
const scopeKey = (scope: string) => `scope.${scope}`;
const SCOPE_KIND = 'study.memory-scope';
const PROFILE_KIND = 'study.profile';
const SESSION_KIND = 'study.session';
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

/** Retention limits per scope (configurable within these bounds). */
export interface RetentionPolicy {
  /** Maximum events kept (oldest dropped first). */
  readonly maxEvents: number;
  /** Events older than this many days are dropped. */
  readonly maxEventAgeDays: number;
  /** Learning-session summaries kept. */
  readonly maxSessions: number;
  /** Mastery-history points kept per topic. */
  readonly maxHistoryPoints: number;
}
export const DEFAULT_RETENTION: RetentionPolicy = { maxEvents: LIMITS.memoryEventsPerScope, maxEventAgeDays: 730, maxSessions: 100, maxHistoryPoints: 30 };
export const RETENTION_BOUNDS: { readonly [K in keyof RetentionPolicy]: readonly [number, number] } = {
  maxEvents: [50, LIMITS.memoryEventsPerScope], maxEventAgeDays: [7, 1_095], maxSessions: [5, 500], maxHistoryPoints: [5, 60],
};

/** A learner-chosen goal (explicit user input, never inferred). */
export interface LearningGoal { readonly topicId: string; readonly by?: string; readonly priority: 1 | 2 | 3 }
/** A learner-chosen study priority. */
export interface StudyPriority { readonly topicId: string; readonly weight: 1 | 2 | 3 }

interface ScopeRecord {
  readonly version: 1;
  events: LearningEvent[];
  preferences: LearningPreferences;
  retention?: RetentionPolicy;
  goals?: LearningGoal[];
  priorities?: StudyPriority[];
}

export function validateRetention(v: unknown): RetentionPolicy {
  if (typeof v !== 'object' || v === null) throw invalid('retention');
  const r = v as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const k of Object.keys(RETENTION_BOUNDS) as (keyof RetentionPolicy)[]) {
    const [lo, hi] = RETENTION_BOUNDS[k];
    out[k] = clampInt(r[k], `retention.${k}`, lo, hi);
  }
  if (Object.keys(r).some((k) => !Object.hasOwn(RETENTION_BOUNDS, k))) throw invalid('retention (unexpected field)');
  return out as unknown as RetentionPolicy;
}

export function validateGoal(v: unknown): LearningGoal {
  if (typeof v !== 'object' || v === null) throw invalid('goal');
  const r = v as Record<string, unknown>;
  if (Object.keys(r).some((k) => !['topicId', 'by', 'priority'].includes(k))) throw invalid('goal (unexpected field)');
  if (r.by !== undefined && (typeof r.by !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.by) || !Number.isFinite(Date.parse(`${r.by}T00:00:00Z`)))) throw invalid('goal.by');
  return { topicId: requireId(r.topicId, 'goal.topicId'), ...(r.by === undefined ? {} : { by: r.by as string }), priority: clampInt(r.priority ?? 2, 'goal.priority', 1, 3) as 1 | 2 | 3 };
}

export function validatePriority(v: unknown): StudyPriority {
  if (typeof v !== 'object' || v === null) throw invalid('priority');
  const r = v as Record<string, unknown>;
  if (Object.keys(r).some((k) => !['topicId', 'weight'].includes(k))) throw invalid('priority (unexpected field)');
  return { topicId: requireId(r.topicId, 'priority.topicId'), weight: clampInt(r.weight, 'priority.weight', 1, 3) as 1 | 2 | 3 };
}

/** Drops events beyond the retention policy (by age relative to `nowMs`, then by count). */
export function applyRetentionTo(events: readonly LearningEvent[], policy: RetentionPolicy, nowMs: number): LearningEvent[] {
  const cutoff = nowMs - policy.maxEventAgeDays * 86_400_000;
  const kept = events.filter((e) => Date.parse(e.at) >= cutoff);
  return kept.slice(Math.max(0, kept.length - policy.maxEvents));
}

/** Scope for one notebook. The run-local handle is fingerprinted, never stored as-is. */
export function notebookScope(handle: NotebookHandle | string): string {
  if (typeof handle !== 'string' || handle.length === 0 || handle.length > 128) throw invalid('notebook');
  return `nb-${fingerprint(`notebook:${handle}`)}`;
}

/** Scope for one course (curriculum course id). */
export function courseScope(courseId: string): string {
  return `course-${fingerprint(`course:${requireId(courseId, 'courseId')}`)}`;
}

export const DEFAULT_SCOPE = 'default';

function corrupt(): StudyError {
  return new StudyError('STORAGE_CORRUPT', 'learning memory record is unreadable');
}

export function validateEvent(v: unknown): LearningEvent {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw invalid('event');
  const r = v as Record<string, unknown>;
  const allowed = ['topicId', 'subject', 'activity', 'outcome', 'mistake', 'hintsUsed', 'difficulty', 'questionKey', 'at'];
  if (Object.keys(r).some((k) => !allowed.includes(k))) throw invalid('event (unexpected field)');
  if (!SUBJECTS.includes(r.subject as string)) throw invalid('event.subject');
  if (!ACTIVITIES.includes(r.activity as string)) throw invalid('event.activity');
  if (!OUTCOMES.includes(r.outcome as string)) throw invalid('event.outcome');
  if (r.mistake !== undefined && !MISTAKES.includes(r.mistake as string)) throw invalid('event.mistake');
  if (r.questionKey !== undefined && (typeof r.questionKey !== 'string' || !/^[0-9a-f]{16}$/.test(r.questionKey))) throw invalid('event.questionKey');
  parseInstant(r.at, 'event.at');
  return {
    topicId: requireId(r.topicId, 'event.topicId'),
    subject: r.subject as Subject,
    activity: r.activity as ActivityKind,
    outcome: r.outcome as Outcome,
    ...(r.mistake === undefined ? {} : { mistake: r.mistake as MistakeKind }),
    hintsUsed: clampInt(r.hintsUsed, 'event.hintsUsed', 0, 10),
    difficulty: clampInt(r.difficulty, 'event.difficulty', 1, 5),
    ...(r.questionKey === undefined ? {} : { questionKey: r.questionKey as string }),
    at: r.at as string,
  };
}

function validatePreferences(v: unknown): LearningPreferences {
  if (typeof v !== 'object' || v === null) throw invalid('preferences');
  const r = v as Record<string, unknown>;
  if (!DIFFICULTY_PREFS.includes(r.difficulty as string) || typeof r.hintsFirst !== 'boolean') throw invalid('preferences');
  return { difficulty: r.difficulty as DifficultyPreference, hintsFirst: r.hintsFirst };
}

export interface LearningMemory {
  isEnabled(): Promise<boolean>;
  /** Opt in. Nothing is recorded before this is called. */
  enable(): Promise<void>;
  /** Opt out. Existing records are kept for review unless `deleteRecords` is true. */
  disable(options?: { readonly deleteRecords?: boolean }): Promise<void>;
  /** Records one event; returns 'disabled' (and stores nothing) when memory is off. */
  record(scope: string, input: LearningEventInput, options?: { readonly generation?: number }): Promise<'recorded' | 'disabled' | 'stale'>;
  /**
   * Records several events in one write: all of them or none (at most `LIMITS.memoryBatchEvents`). With `once`, every
   * event needs a question, and when any of them is stored already (same activity, time and question) nothing is
   * written: 'already-recorded'. 'disabled' when memory is off; 'stale' after a deletion since `generation` was read.
   */
  recordAll(scope: string, inputs: readonly LearningEventInput[], options?: { readonly generation?: number; readonly once?: boolean }): Promise<'recorded' | 'already-recorded' | 'disabled' | 'stale'>;
  /** Process-local deletion generation; pass it back to `record` to refuse writes after a deletion. */
  generation(): number;
  /** Events of one scope, oldest first (readable while disabled, so they can be reviewed). */
  events(scope: string, filter?: { readonly subject?: Subject; readonly topicId?: string }): Promise<readonly LearningEvent[]>;
  review(scope: string): Promise<MemoryReview>;
  scopes(): Promise<readonly string[]>;
  preferences(scope: string): Promise<LearningPreferences>;
  setPreferences(scope: string, prefs: Partial<LearningPreferences>): Promise<void>;
  /** Removes all events of a scope (preferences kept). */
  /** Removes all learning records of a scope: events, session state and profile history. Preferences, goals, priorities and retention are kept. */
  resetScope(scope: string): Promise<void>;
  retention(scope: string): Promise<RetentionPolicy>;
  /** Sets retention limits and immediately applies them. */
  setRetention(scope: string, policy: Partial<RetentionPolicy>): Promise<void>;
  goals(scope: string): Promise<readonly LearningGoal[]>;
  setGoals(scope: string, goals: readonly LearningGoal[]): Promise<void>;
  priorities(scope: string): Promise<readonly StudyPriority[]>;
  setPriorities(scope: string, priorities: readonly StudyPriority[]): Promise<void>;
  /** Removes every trace of one topic in a scope: events, goals, priorities, profile history, misconceptions, sessions and deck review progress. */
  deleteTopic(scope: string, topicId: string): Promise<number>;
  /** Removes a scope entirely, including its saved flashcard deck. */
  deleteScope(scope: string): Promise<void>;
  /** Removes all learning data (every learning-memory record and every saved study material) and the opt-in itself (back to disabled). */
  deleteAll(): Promise<void>;
}

function checkScope(scope: unknown): string {
  if (!isId(scope)) throw invalid('scope');
  return scope;
}

export function createLearningMemory(store: StudyStore, clock: Clock): LearningMemory {
  // Serialize all writes in this process so concurrent records never lose updates.
  // All writes on the same store object (from any engine instance in this process) are serialized.
  const serial = <T>(fn: () => Promise<T>): Promise<T> => withStoreLock(store, fn);
  /** Keys belonging to a scope beyond its main record (profile history and sessions). */
  async function auxiliaryKeys(scope: string): Promise<string[]> {
    return auxiliaryKeysOf(await store.keys(NS), scope);
  }

  async function readJson(key: string): Promise<unknown> {
    const bytes = await store.get(NS, key);
    if (bytes === null) return null;
    if (bytes.length > 4_000_000) throw corrupt();
    try { return JSON.parse(dec.decode(bytes)); } catch { throw corrupt(); }
  }

  async function isEnabled(): Promise<boolean> {
    try {
      const s = await readJson(SETTINGS_KEY);
      return typeof s === 'object' && s !== null && (s as Record<string, unknown>).version === 1 && (s as Record<string, unknown>).enabled === true;
    } catch {
      return false; // unreadable settings fail closed: disabled
    }
  }

  /** Validated scope record and its revision (null when absent). Retention is applied on read (S6-G02). */
  async function readScopeRev(scope: string): Promise<{ rec: ScopeRecord; rev: number | null; expired: number }> {
    const bytes = await store.get(NS, scopeKey(scope));
    if (bytes === null) return { rec: { version: 1, events: [], preferences: DEFAULT_PREFERENCES }, rev: null, expired: 0 };
    let raw: unknown, rev = 0;
    try { const d = decodeRecord(bytes, SCOPE_KIND); raw = d.data; rev = d.rev; } catch {
      // Batch 1/2 scope records were plain JSON (rewritten enveloped on the next write).
      try { raw = JSON.parse(dec.decode(bytes)); } catch { throw corrupt(); }
      if (typeof raw === 'object' && raw !== null && 'kind' in raw) throw corrupt();
    }
    if (typeof raw !== 'object' || raw === null || (raw as Record<string, unknown>).version !== 1) throw corrupt();
    const r = raw as Record<string, unknown>;
    if (!Array.isArray(r.events) || r.events.length > LIMITS.memoryEventsPerScope) throw corrupt();
    try {
      const rec: ScopeRecord = { version: 1, events: r.events.map(validateEvent), preferences: validatePreferences(r.preferences) };
      if (r.retention !== undefined) rec.retention = validateRetention(r.retention);
      if (r.goals !== undefined) { if (!Array.isArray(r.goals) || r.goals.length > LIMITS.goals) throw corrupt(); rec.goals = r.goals.map(validateGoal); }
      if (r.priorities !== undefined) { if (!Array.isArray(r.priorities) || r.priorities.length > LIMITS.goals) throw corrupt(); rec.priorities = r.priorities.map(validatePriority); }
      if (Object.keys(r).some((k) => !['version', 'events', 'preferences', 'retention', 'goals', 'priorities'].includes(k))) throw corrupt();
      // Expired events are never used or presented, even before the next write removes them.
      const stored = rec.events.length;
      rec.events = applyRetentionTo(rec.events, rec.retention ?? DEFAULT_RETENTION, clock.now().getTime());
      return { rec, rev, expired: stored - rec.events.length };
    } catch { throw corrupt(); }
  }
  /**
   * Reads a scope and removes expired events from STORAGE too (S6-G12), not only from the result.
   * The purge is a single-key rewrite under the lock (deferred if a locked section is running).
   */
  async function readScope(scope: string): Promise<ScopeRecord> {
    const r = await readScopeRev(scope);
    if (r.expired > 0) await purgeExpired(scope);
    return r.rec;
  }

  async function purgeExpired(scope: string): Promise<void> {
    await lockedHousekeeping(store, async () => {
      const again = await readScopeRev(scope).catch(() => null);
      if (again === null || again.expired === 0 || again.rev === null) return;
      await store.put(NS, scopeKey(scope), encodeRecord(SCOPE_KIND, again.rev + 1, again.rec));
    });
  }

  async function writeScope(scope: string, rec: ScopeRecord, rev: number | null): Promise<void> {
    if (rev === null) {
      const count = (await store.keys(NS)).filter((k) => k.startsWith('scope.')).length;
      if (count >= LIMITS.memoryScopes) throw tooMany('learning-memory scopes', LIMITS.memoryScopes);
    }
    await store.put(NS, scopeKey(scope), encodeRecord(SCOPE_KIND, (rev ?? 0) + 1, rec));
  }

  /** Removes one topic from the profile history record (caller holds the lock). */
  async function purgeProfileTopic(scope: string, topicId: string): Promise<void> {
    const bytes = await store.get(NS, profileKey(scope));
    if (bytes === null) return;
    const { rev, data } = decodeRecord(bytes, PROFILE_KIND);
    const h = data as { masteryHistory: Record<string, unknown>; misconceptions: { topicId: string }[]; sessions: { topicId: string | null }[] };
    if (typeof h !== 'object' || h === null || typeof h.masteryHistory !== 'object' || !Array.isArray(h.misconceptions) || !Array.isArray(h.sessions)) throw corrupt();
    const next = {
      masteryHistory: Object.fromEntries(Object.entries(h.masteryHistory).filter(([t]) => t !== topicId)),
      misconceptions: h.misconceptions.filter((m) => m.topicId !== topicId),
      sessions: h.sessions.filter((x) => x.topicId !== topicId),
    };
    await store.put(NS, profileKey(scope), encodeRecord(PROFILE_KIND, rev + 1, next));
  }

  /** Deletes the scope's stored tutoring sessions about one topic (caller holds the lock). */
  async function purgeSessionsOfTopic(scope: string, topicId: string): Promise<void> {
    for (const k of await store.keys(NS)) {
      if (sessionIdOf(k, scope) === null) continue;
      const bytes = await store.get(NS, k);
      if (bytes === null) continue;
      let topic: unknown;
      try { topic = (decodeRecord(bytes, SESSION_KIND).data as { topicId?: unknown }).topicId; } catch { await store.delete(NS, k); continue; } // unreadable: removed rather than kept
      if (topic === topicId) await store.delete(NS, k);
    }
  }

  async function deleteEverything(): Promise<void> {
    // Production layout: one new deletion epoch deletes everything at once, across processes.
    const layout = layoutHooksOf(store);
    if (layout !== undefined) { await layout.purge(); noteDeletion(store, { kind: 'all' }); return; }
    for (const k of await store.keys(NS)) await store.delete(NS, k);
    for (const k of await store.keys('study')) if (isOwnedStudyKey(k)) await store.delete('study', k);
    noteDeletion(store, { kind: 'all' });
  }

  const INPUT_KEYS = ['topicId', 'subject', 'activity', 'outcome', 'mistake', 'hintsUsed', 'difficulty', 'question', 'at'];
  function checkInput(input: unknown): void {
    if (typeof input !== 'object' || input === null) throw invalid('event');
    if (Object.keys(input).some((k) => !INPUT_KEYS.includes(k))) throw invalid('event (unexpected field)');
  }
  function eventOf(input: LearningEventInput): LearningEvent {
    const event = validateEvent({
      topicId: input.topicId,
      subject: input.subject,
      activity: input.activity,
      outcome: input.outcome,
      ...(input.mistake === undefined ? {} : { mistake: input.mistake }),
      hintsUsed: input.hintsUsed ?? 0,
      difficulty: input.difficulty ?? 3,
      ...(input.question === undefined ? {} : { questionKey: questionKey(input.question) }),
      at: input.at === undefined ? toIso(clock.now().getTime()) : toIso(parseInstant(input.at, 'event.at')),
    });
    if (event.outcome !== 'incorrect' && event.outcome !== 'partially-correct' && event.mistake !== undefined) throw invalid('event.mistake');
    return event;
  }
  /** The same activity, instant and question: one submission's event. */
  const onceKey = (e: LearningEvent) => `${e.activity}\u0000${e.at}\u0000${e.questionKey ?? ''}`;

  const today = () => utcDay(clock.now());

  return {
    isEnabled,
    enable: () => serial(() => store.put(NS, SETTINGS_KEY, enc.encode(JSON.stringify({ version: 1, enabled: true })))),
    disable: (options) => serial(async () => {
      if (options?.deleteRecords === true) await deleteEverything();
      await store.put(NS, SETTINGS_KEY, enc.encode(JSON.stringify({ version: 1, enabled: false })));
    }),
    generation: () => generationOf(store),
    // Appends only: re-run from fresh reads when another process wrote the scope in between.
    record: (scope, input, options) => withStoreRetry(store, async () => {
      checkScope(scope);
      checkInput(input);
      if (!(await isEnabled())) return 'disabled' as const;
      // A deletion happened after the caller captured the generation: never restore data.
      if (options?.generation !== undefined && options.generation !== generationOf(store)) return 'stale' as const;
      const event = eventOf(input);
      const { rec, rev } = await readScopeRev(scope);
      rec.events.push(event);
      rec.events.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
      rec.events = applyRetentionTo(rec.events, rec.retention ?? DEFAULT_RETENTION, clock.now().getTime());
      await writeScope(scope, rec, rev);
      return 'recorded' as const;
    }),
    // One read and one write for the whole batch: all events or none, checked again on every retry.
    recordAll: (scope, inputs, options) => withStoreRetry(store, async () => {
      checkScope(scope);
      if (!Array.isArray(inputs)) throw invalid('events');
      if (inputs.length > LIMITS.memoryBatchEvents) throw tooMany('events', LIMITS.memoryBatchEvents);
      const events = inputs.map((input: unknown) => { checkInput(input); return eventOf(input as LearningEventInput); });
      if (options?.once === true && events.some((e) => e.questionKey === undefined)) throw invalid('event.question');
      if (!(await isEnabled())) return 'disabled' as const;
      if (options?.generation !== undefined && options.generation !== generationOf(store)) return 'stale' as const;
      if (events.length === 0) return 'recorded' as const;
      const { rec, rev } = await readScopeRev(scope);
      if (options?.once === true) {
        const stored = new Set(rec.events.map(onceKey));
        if (events.some((e) => stored.has(onceKey(e)))) return 'already-recorded' as const;
      }
      rec.events.push(...events);
      rec.events.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
      rec.events = applyRetentionTo(rec.events, rec.retention ?? DEFAULT_RETENTION, clock.now().getTime());
      await writeScope(scope, rec, rev);
      return 'recorded' as const;
    }),
    async events(scope, filter) {
      checkScope(scope);
      const rec = await readScope(scope);
      return rec.events.filter((e) => (filter?.subject === undefined || e.subject === filter.subject) && (filter?.topicId === undefined || e.topicId === filter.topicId));
    },
    async review(scope) {
      checkScope(scope);
      const rec = await readScope(scope);
      const topics = new Map<string, { topicId: string; subject: Subject; attempts: number; correct: number; incorrect: number; hintsUsed: number; lastAt: string }>();
      const mistakes = new Map<string, { topicId: string; mistake: MistakeKind; count: number }>();
      const questions = new Set<string>();
      for (const e of rec.events) {
        const t = topics.get(e.topicId) ?? { topicId: e.topicId, subject: e.subject, attempts: 0, correct: 0, incorrect: 0, hintsUsed: 0, lastAt: e.at };
        t.attempts++;
        if (e.outcome === 'correct') t.correct++;
        if (e.outcome === 'incorrect') t.incorrect++;
        t.hintsUsed += e.hintsUsed;
        t.lastAt = e.at;
        topics.set(e.topicId, t);
        if (e.mistake !== undefined) {
          const key = `${e.topicId}\u0000${e.mistake}`;
          const m = mistakes.get(key) ?? { topicId: e.topicId, mistake: e.mistake, count: 0 };
          m.count++;
          mistakes.set(key, m);
        }
        if (e.questionKey !== undefined) questions.add(e.questionKey);
      }
      const aux = await auxiliaryKeys(scope);
      const savedDeck = (await store.get('study', deckKey(scope))) !== null;
      return {
        scope,
        enabled: await isEnabled(),
        eventCount: rec.events.length,
        subjects: [...new Set(rec.events.map((e) => e.subject))].sort(),
        topics: [...topics.values()].sort((a, b) => (a.topicId < b.topicId ? -1 : 1)),
        repeatedMistakes: [...mistakes.values()].filter((m) => m.count >= 2).sort((a, b) => b.count - a.count || (a.topicId < b.topicId ? -1 : 1)),
        attemptedQuestions: questions.size,
        preferences: rec.preferences,
        recent: rec.events.slice(-10).reverse(),
        storedFields: STORED_FIELDS,
        goals: rec.goals ?? [],
        priorities: rec.priorities ?? [],
        retention: rec.retention ?? DEFAULT_RETENTION,
        otherRecords: { profileHistory: aux.some((k) => !k.startsWith('session.')), resumableSessions: aux.filter((k) => k.startsWith('session.')).length, savedDeck },
      };
    },
    async scopes() {
      return (await store.keys(NS)).filter((k) => k.startsWith('scope.')).map((k) => k.slice(6)).sort();
    },
    async preferences(scope) { return (await readScope(checkScope(scope))).preferences; },
    setPreferences: (scope, prefs) => serial(async () => {
      checkScope(scope);
      if (!(await isEnabled())) throw new StudyError('MEMORY_DISABLED', 'learning memory is disabled; preferences are not stored');
      const { rec, rev } = await readScopeRev(scope);
      rec.preferences = validatePreferences({ ...rec.preferences, ...prefs });
      await writeScope(scope, rec, rev);
    }),
    resetScope: (scope) => serial(async () => {
      checkScope(scope);
      // Deletion never creates records (S6-G06): only an existing scope record is rewritten.
      const existing = await readScopeRev(scope).catch(() => null);
      if (existing !== null && existing.rev !== null) { existing.rec.events = []; await writeScope(scope, existing.rec, existing.rev); }
      else if (existing === null) await store.delete(NS, scopeKey(scope)); // unreadable: removed
      for (const k of await auxiliaryKeys(scope)) await store.delete(NS, k);
      // An unreadable deck is saved material: it is left for the user to delete, never removed silently.
      await resetDeckProgress(store, scope, today()).catch(() => 0);
      noteDeletion(store, { kind: 'reset', scope });
    }),
    deleteTopic: (scope, topicId) => serial(async () => {
      checkScope(scope);
      requireId(topicId, 'topicId');
      const { rec, rev } = await readScopeRev(scope);
      const before = rec.events.length;
      if (rev !== null) {
        rec.events = rec.events.filter((e) => e.topicId !== topicId);
        if (rec.goals !== undefined) rec.goals = rec.goals.filter((g) => g.topicId !== topicId);
        if (rec.priorities !== undefined) rec.priorities = rec.priorities.filter((g) => g.topicId !== topicId);
        await writeScope(scope, rec, rev);
      }
      // An unreadable profile is learning memory: removing it is within the requested deletion.
      await purgeProfileTopic(scope, topicId).catch(() => store.delete(NS, profileKey(scope)));
      await purgeSessionsOfTopic(scope, topicId);
      await resetDeckProgress(store, scope, today(), topicId).catch(() => 0);
      noteDeletion(store, { kind: 'topic', scope, topicId });
      return before - rec.events.length;
    }),
    deleteScope: (scope) => serial(async () => {
      checkScope(scope);
      for (const k of await auxiliaryKeys(scope)) await store.delete(NS, k);
      await store.delete(NS, scopeKey(scope));
      await store.delete('study', deckKey(scope));
      noteDeletion(store, { kind: 'scope', scope });
    }),
    async retention(scope) { return (await readScope(checkScope(scope))).retention ?? DEFAULT_RETENTION; },
    setRetention: (scope, policy) => serial(async () => {
      checkScope(scope);
      const { rec, rev } = await readScopeRev(scope);
      const retention = validateRetention({ ...(rec.retention ?? DEFAULT_RETENTION), ...policy });
      // While memory is off, retention may still prune existing records but never creates one (S6-G06).
      if (rev === null && !(await isEnabled())) return;
      rec.retention = retention;
      rec.events = applyRetentionTo(rec.events, rec.retention, clock.now().getTime());
      await writeScope(scope, rec, rev);
    }),
    async goals(scope) { return (await readScope(checkScope(scope))).goals ?? []; },
    setGoals: (scope, goals) => serial(async () => {
      checkScope(scope);
      if (!Array.isArray(goals)) throw invalid('goals');
      if (goals.length > LIMITS.goals) throw tooMany('goals', LIMITS.goals);
      if (goals.length > 0 && !(await isEnabled())) throw new StudyError('MEMORY_DISABLED', 'learning memory is disabled; goals are not stored');
      const { rec, rev } = await readScopeRev(scope);
      const next = goals.map(validateGoal);
      if (rev === null && next.length === 0) return;
      rec.goals = next;
      await writeScope(scope, rec, rev);
    }),
    async priorities(scope) { return (await readScope(checkScope(scope))).priorities ?? []; },
    setPriorities: (scope, priorities) => serial(async () => {
      checkScope(scope);
      if (!Array.isArray(priorities)) throw invalid('priorities');
      if (priorities.length > LIMITS.goals) throw tooMany('priorities', LIMITS.goals);
      if (priorities.length > 0 && !(await isEnabled())) throw new StudyError('MEMORY_DISABLED', 'learning memory is disabled; priorities are not stored');
      const { rec, rev } = await readScopeRev(scope);
      const next = priorities.map(validatePriority);
      if (rev === null && next.length === 0) return;
      rec.priorities = next;
      await writeScope(scope, rec, rev);
    }),
    deleteAll: () => serial(deleteEverything),
  };
}

/** The opaque fingerprint stored in place of a question's text. */
export function questionKey(question: string): string {
  if (typeof question !== 'string' || question.length === 0 || question.length > LIMITS.textChars) throw invalid('question');
  return fingerprint(`q:${question.normalize('NFC').trim().toLowerCase()}`);
}

/** Maps a free topic label (contract LearningRecord.topic) to a topic id. */
export function topicIdFromLabel(label: string): string {
  if (typeof label !== 'string') throw invalid('topic');
  const lowered = label.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (isId(lowered)) return lowered;
  const id = lowered.replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64).replace(/-+$/, '');
  if (!isId(id)) throw invalid('topic');
  return id;
}
