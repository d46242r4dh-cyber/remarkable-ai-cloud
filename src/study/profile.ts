// Advanced learning profile (F27, Agent 4, batch 2).
//
// Per-scope history kept beside the event log, in ONE checksummed PrivateStore record
// (`learning-memory` / `profile.<scope>`):
//   - topic mastery history (one point per topic per UTC day, bounded);
//   - misconception history with resolution status (ids only; labels come from the curriculum);
//   - learning-session summaries (counts only, never text).
// Goals, priorities and retention live in the scope record (memory.ts). Prerequisite mastery
// relationships are DERIVED on demand from the curriculum and the event log, never stored.
//
// Writes require learning memory to be enabled (disabling stops collection). Reads are allowed
// for review. No raw notebook content and no personal characteristics are stored.

import type { Subject } from '../contracts/index.ts';
import type { StudyStore } from './storage.ts';
import type { Clock } from './clock.ts';
import { dayToIso, utcDay } from './clock.ts';
import type { Curriculum } from './curriculum.ts';
import type { DifficultyConfig } from './difficulty.ts';
import { DEFAULT_DIFFICULTY_CONFIG, estimateTopic } from './difficulty.ts';
import { invalid, StudyError } from './errors.ts';
import type { LearningEvent, LearningMemory, MistakeKind, RetentionPolicy } from './memory.ts';
import { DEFAULT_RETENTION } from './memory.ts';
import type { TutoringMode } from './modes.ts';
import { TUTORING_MODES } from './modes.ts';
import { decodeRecord, encodeRecord, generationOf, lockedHousekeeping, withStoreLock } from './storage.ts';
import { clampInt, clampNumber, fingerprint, isId, requireId } from './text.ts';

export interface MasteryPoint { readonly day: number; readonly mastery: number; readonly uncertainty: number; readonly attempts: number }

export interface MisconceptionRecord {
  /** `mc-` + fingerprint of (topic, curriculum misconception text) or `mc-general-…`. */
  readonly id: string;
  readonly topicId: string;
  readonly status: 'open' | 'resolved';
  readonly occurrences: number;
  readonly firstDay: number;
  readonly lastDay: number;
  readonly resolvedDay?: number;
}

export type SessionOutcome = 'completed' | 'abandoned' | 'expired';

export interface SessionSummaryRecord {
  readonly id: string;
  readonly topicId: string | null;
  readonly subject: Subject;
  readonly mode: TutoringMode;
  readonly day: number;
  readonly outcome: SessionOutcome;
  readonly stepsCompleted: number;
  readonly totalSteps: number;
  readonly hintsUsed: number;
  readonly attempts: number;
  readonly mistakes: number;
  readonly solutionRevealed: boolean;
}

export interface ProfileHistory {
  readonly masteryHistory: Readonly<Record<string, readonly MasteryPoint[]>>;
  readonly misconceptions: readonly MisconceptionRecord[];
  readonly sessions: readonly SessionSummaryRecord[];
}

const EMPTY: ProfileHistory = { masteryHistory: {}, misconceptions: [], sessions: [] };
const NS = 'learning-memory' as const;
const KIND = 'study.profile';
const MAX_TOPICS = 200;
const MAX_MISCONCEPTIONS = 200;
/** Correct attempts on a topic after the last occurrence that mark a misconception resolved. */
export const RESOLVE_AFTER_CORRECT = 3;

const SUBJECTS: readonly string[] = ['mathematics', 'physics', 'biology', 'general'];

/** Stable id for a curriculum misconception (no free text stored). */
export function misconceptionId(topicId: string, text?: string): string {
  requireId(topicId, 'topicId');
  return text === undefined ? `mc-general-${fingerprint(topicId)}` : `mc-${fingerprint(`${topicId}\u0000${text.trim().toLowerCase()}`)}`;
}

function validateHistory(v: unknown): ProfileHistory {
  if (typeof v !== 'object' || v === null) throw invalid('profile');
  const r = v as Record<string, unknown>;
  if (Object.keys(r).some((k) => !['masteryHistory', 'misconceptions', 'sessions'].includes(k))) throw invalid('profile');
  const mh = r.masteryHistory as Record<string, unknown>;
  if (typeof mh !== 'object' || mh === null || Object.keys(mh).length > MAX_TOPICS) throw invalid('profile.masteryHistory');
  const masteryHistory: Record<string, MasteryPoint[]> = {};
  for (const [t, pts] of Object.entries(mh)) {
    requireId(t, 'profile.topic');
    if (!Array.isArray(pts) || pts.length > 60) throw invalid('profile.masteryHistory');
    masteryHistory[t] = pts.map((p: Record<string, unknown>) => ({
      day: clampInt(p.day, 'point.day', 0, 10_000_000), mastery: clampNumber(p.mastery, 'point.mastery', 0, 1),
      uncertainty: clampNumber(p.uncertainty, 'point.uncertainty', 0, 1), attempts: clampInt(p.attempts, 'point.attempts', 0, 100_000),
    }));
  }
  if (!Array.isArray(r.misconceptions) || r.misconceptions.length > MAX_MISCONCEPTIONS) throw invalid('profile.misconceptions');
  const misconceptions = r.misconceptions.map((m: Record<string, unknown>) => {
    if (!isId(m.id) || !['open', 'resolved'].includes(m.status as string)) throw invalid('misconception');
    return {
      id: m.id as string, topicId: requireId(m.topicId, 'misconception.topicId'), status: m.status as 'open' | 'resolved',
      occurrences: clampInt(m.occurrences, 'misconception.occurrences', 1, 100_000), firstDay: clampInt(m.firstDay, 'misconception.firstDay', 0, 10_000_000),
      lastDay: clampInt(m.lastDay, 'misconception.lastDay', 0, 10_000_000),
      ...(m.resolvedDay === undefined ? {} : { resolvedDay: clampInt(m.resolvedDay, 'misconception.resolvedDay', 0, 10_000_000) }),
    };
  });
  if (!Array.isArray(r.sessions) || r.sessions.length > 500) throw invalid('profile.sessions');
  const sessions = r.sessions.map((x: Record<string, unknown>) => {
    if (!isId(x.id) || !SUBJECTS.includes(x.subject as string) || !(TUTORING_MODES as readonly string[]).includes(x.mode as string) ||
      !['completed', 'abandoned', 'expired'].includes(x.outcome as string) || typeof x.solutionRevealed !== 'boolean' || !(x.topicId === null || isId(x.topicId))) throw invalid('session');
    return {
      id: x.id as string, topicId: x.topicId as string | null, subject: x.subject as Subject, mode: x.mode as TutoringMode,
      day: clampInt(x.day, 'session.day', 0, 10_000_000), outcome: x.outcome as SessionOutcome,
      stepsCompleted: clampInt(x.stepsCompleted, 's', 0, 20), totalSteps: clampInt(x.totalSteps, 's', 1, 20), hintsUsed: clampInt(x.hintsUsed, 's', 0, 1_000),
      attempts: clampInt(x.attempts, 's', 0, 1_000), mistakes: clampInt(x.mistakes, 's', 0, 1_000), solutionRevealed: x.solutionRevealed as boolean,
    };
  });
  return { masteryHistory, misconceptions, sessions };
}

/** Pass the deletion generation captured at the start of an operation; a later deletion makes the write 'stale'. */
export interface WriteGuard { readonly generation?: number }
export type WriteOutcome = 'recorded' | 'disabled' | 'stale';

export interface ProfileStore {
  history(scope: string): Promise<ProfileHistory>;
  /** Appends today's estimates for the given topics (one point per topic per day). */
  snapshotMastery(scope: string, topicIds?: readonly string[], options?: WriteGuard): Promise<WriteOutcome>;
  /** Records a misconception occurrence (conceptual mistake). */
  noteMisconception(scope: string, topicId: string, curriculumText?: string, options?: WriteGuard): Promise<WriteOutcome>;
  /** Re-evaluates resolution from the event log (≥ RESOLVE_AFTER_CORRECT correct attempts after the last occurrence). */
  refreshMisconceptions(scope: string, options?: WriteGuard): Promise<WriteOutcome>;
  addSession(scope: string, summary: SessionSummaryRecord, options?: WriteGuard): Promise<WriteOutcome>;
  /** Derived, never stored: each prerequisite of a topic with its estimate. */
  prerequisiteMastery(scope: string, topicId: string): Promise<readonly { readonly topicId: string; readonly title: string; readonly mastery: number; readonly evidence: string; readonly direct: boolean }[]>;
}

export function createProfileStore(store: StudyStore, memory: LearningMemory, clock: Clock, curriculum: Curriculum, cfg: DifficultyConfig = DEFAULT_DIFFICULTY_CONFIG): ProfileStore {
  const key = (scope: string) => { if (!isId(scope)) throw invalid('scope'); return `profile.${scope}`; };

  async function read(scope: string): Promise<{ rev: number | null; data: ProfileHistory }> {
    const bytes = await store.get(NS, key(scope));
    if (bytes === null) return { rev: null, data: EMPTY };
    const { rev, data } = decodeRecord(bytes, KIND);
    let h: ProfileHistory;
    try { h = validateHistory(data); } catch { throw new StudyError('STORAGE_CORRUPT', 'stored study record is unreadable'); }
    return { rev, data: await withinRetention(scope, h) };
  }

  /** Age-based retention applied on read (S6-G02): nothing older than maxEventAgeDays is used or shown. */
  async function withinRetention(scope: string, h: ProfileHistory): Promise<ProfileHistory> {
    const cutoff = today() - (await memory.retention(scope).catch(() => DEFAULT_RETENTION)).maxEventAgeDays;
    return {
      masteryHistory: Object.fromEntries(Object.entries(h.masteryHistory).map(([t, pts]) => [t, pts.filter((p) => p.day >= cutoff)] as const).filter(([, pts]) => pts.length > 0)),
      misconceptions: h.misconceptions.filter((m) => m.lastDay >= cutoff),
      sessions: h.sessions.filter((x) => x.day >= cutoff),
    };
  }

  /** Locked read-modify-write; refuses when memory is disabled. */
  function update(scope: string, fn: (h: ProfileHistory, retention: RetentionPolicy, events: readonly LearningEvent[]) => ProfileHistory, guard: WriteGuard = {}): Promise<WriteOutcome> {
    return withStoreLock(store, async () => {
      if (!(await memory.isEnabled())) return 'disabled';
      if (guard.generation !== undefined && guard.generation !== generationOf(store)) return 'stale';
      const { rev, data } = await read(scope);
      const next = validateHistory(fn(data, await memory.retention(scope), await memory.events(scope)));
      // Single-key atomic replace; the lock prevents lost updates within this process.
      await store.put(NS, key(scope), encodeRecord(KIND, (rev ?? 0) + 1, next));
      return 'recorded';
    });
  }

  const today = () => utcDay(clock.now());

  return {
    async history(scope) {
      const bytes = await store.get(NS, key(scope));
      const r = await read(scope);
      // Expired history points are removed from storage too, not only hidden (S6-G12).
      if (bytes !== null && r.rev !== null && JSON.stringify(validateHistory(decodeRecord(bytes, KIND).data)) !== JSON.stringify(r.data)) {
        await lockedHousekeeping(store, async () => {
          const again = await read(scope).catch(() => null);
          if (again !== null && again.rev !== null) await store.put(NS, key(scope), encodeRecord(KIND, again.rev + 1, again.data));
        });
      }
      return r.data;
    },
    snapshotMastery: (scope, topicIds, guard) => update(scope, (h, retention, events) => {
      const ids = topicIds ?? [...new Set(events.map((e) => e.topicId))];
      const mh: Record<string, MasteryPoint[]> = Object.fromEntries(Object.entries(h.masteryHistory).map(([k, v]) => [k, [...v]]));
      for (const t of ids.slice(0, MAX_TOPICS)) {
        requireId(t, 'topicId');
        const est = estimateTopic(t, events, cfg);
        if (est.attempts === 0) continue;
        const pts = (mh[t] ?? []).filter((p) => p.day !== today());
        pts.push({ day: today(), mastery: est.mastery, uncertainty: est.uncertainty, attempts: est.attempts });
        mh[t] = pts.slice(-retention.maxHistoryPoints);
      }
      const keys = Object.keys(mh);
      if (keys.length > MAX_TOPICS) for (const k of keys.slice(0, keys.length - MAX_TOPICS)) delete mh[k];
      return { ...h, masteryHistory: mh };
    }, guard),
    noteMisconception: (scope, topicId, text, guard) => update(scope, (h) => {
      const id = misconceptionId(topicId, text);
      const list = h.misconceptions.filter((m) => m.id !== id);
      const prev = h.misconceptions.find((m) => m.id === id);
      list.push(prev === undefined
        ? { id, topicId, status: 'open', occurrences: 1, firstDay: today(), lastDay: today() }
        : { id, topicId, status: 'open', occurrences: prev.occurrences + 1, firstDay: prev.firstDay, lastDay: today() });
      return { ...h, misconceptions: list.slice(-MAX_MISCONCEPTIONS) };
    }, guard),
    refreshMisconceptions: (scope, guard) => update(scope, (h, _r, events) => ({
      ...h,
      misconceptions: h.misconceptions.map((m) => {
        if (m.status === 'resolved') return m;
        const after = events.filter((e) => e.topicId === m.topicId && Math.floor(Date.parse(e.at) / 86_400_000) >= m.lastDay);
        const lastConceptual = after.map((e, i) => (e.mistake === 'conceptual' ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
        const correctAfter = after.slice(lastConceptual + 1).filter((e) => e.outcome === 'correct').length;
        return correctAfter >= RESOLVE_AFTER_CORRECT ? { ...m, status: 'resolved' as const, resolvedDay: today() } : m;
      }),
    }), guard),
    addSession: (scope, summary, guard) => update(scope, (h, retention) => ({ ...h, sessions: [...h.sessions.filter((s) => s.id !== summary.id), summary].slice(-retention.maxSessions) }), guard),
    async prerequisiteMastery(scope, topicId) {
      requireId(topicId, 'topicId');
      const enabled = await memory.isEnabled();
      const events = enabled ? await memory.events(scope) : [];
      const direct = new Set(curriculum.prerequisites(topicId));
      return curriculum.allPrerequisites(topicId).slice(0, 20).map((p) => {
        const est = estimateTopic(p, events, cfg);
        return { topicId: p, title: curriculum.topic(p)?.topic.title ?? p, mastery: est.mastery, evidence: est.evidence, direct: direct.has(p) };
      });
    },
  };
}

/** Human-readable misconception history using curriculum labels when available. */
export function describeMisconceptions(history: ProfileHistory, curriculum: Curriculum): readonly { readonly id: string; readonly topic: string; readonly label: string; readonly status: string; readonly occurrences: number; readonly since: string }[] {
  return history.misconceptions.map((m) => {
    const info = curriculum.topic(m.topicId);
    const label = info?.topic.misconceptions?.find((t) => misconceptionId(m.topicId, t) === m.id) ?? 'Conceptual mistakes on this topic';
    return { id: m.id, topic: info?.topic.title ?? m.topicId, label, status: m.status, occurrences: m.occurrences, since: dayToIso(m.firstDay) };
  });
}

export type { MistakeKind };
