// Course workspace (Agent 4, batch 3 part D): user-defined and imported courses connected to the
// study engine.
//
// - Four kinds of curriculum are kept apart and labelled honestly: built-in synthetic examples,
//   user-defined courses, imported courses (unverified) and imported courses the owner says they
//   verified. Nothing is ever labelled "official".
// - Each course has its own learning scope (`courseScope(courseId)`) and its own engine whose
//   curriculum holds ONLY that course, so plans, exams, flashcards, coverage and progress for one
//   course never read or write another course's history.
// - Outcomes recorded through a course context must name a topic of that course; anything else is
//   rejected instead of being attributed to the wrong course.
// - The active course is an explicit choice. It is persisted only while learning memory is enabled;
//   with memory off it lives in this process only (like unsaved working decks) and is forgotten on
//   any deletion. A saved selection replaces this process's unsaved one for that scope, so an older
//   choice never comes back when memory is switched off; a stored selection is used again once
//   memory is back on.
// - `select` finds the course, reads the memory switch and writes in ONE locked section, and
//   `clearSelection` clears in one, so memory-off, delete-all, course removal and clearing take
//   effect in call order: nothing is stored after memory was switched off or everything deleted.
// - Course definitions are explicitly saved study material: deleting all learning data removes them.
// - Selection and catalogue writes use the in-process lock (storage.ts). Across processes only with
//   the production layout (storeLayout.ts): a selection is then refused or undone when another
//   process switches memory off or deletes everything, and runs again from fresh reads.

import type { Subject } from '../contracts/index.ts';
import type { StudyStore } from './storage.ts';
import { studyStoreFor } from './storeLayout.ts';
import { SYNTHETIC_COURSES } from './curricula.synthetic.ts';
import type { Alignment, Course, Curriculum } from './curriculum.ts';
import { createCurriculum } from './curriculum.ts';
import type { CourseDraft } from './curriculumTools.ts';
import { CURRICULUM_LIMITS, defineCourse, importCurriculum, loadUserCourses } from './curriculumTools.ts';
import { invalid, StudyError, tooMany } from './errors.ts';
import type { QuestionBank } from './exams.ts';
import { createQuestionBank } from './exams.ts';
import { courseScope, createLearningMemory } from './memory.ts';
import { systemClock } from './clock.ts';
import { SYNTHETIC_QUESTIONS } from './questionBank.synthetic.ts';
import type { StudyDeps, StudyEngine } from './service.ts';
import { createStudyEngine } from './service.ts';
import { decodeRecord, encodeRecord, onDeletion, USER_CURRICULUM_KEY, withStoreLock, withStoreRetry } from './storage.ts';
import { cleanText, fingerprint, isId, normalizeForCompare, requireId } from './text.ts';

export type CourseOrigin = 'built-in-synthetic' | 'user-defined' | 'imported';

export interface CourseEntry {
  readonly course: Course;
  readonly origin: CourseOrigin;
  readonly alignment: Alignment;
  /** Plain-language provenance label; never claims official alignment. */
  readonly label: string;
  readonly topicCount: number;
}

export const COURSE_CATALOGUE_KEY = 'course.catalogue';
export const COURSE_ACTIVE_PREFIX = 'course.active.';
const NS = 'study' as const;
const CATALOGUE_KIND = 'study.course-catalogue';
const ACTIVE_KIND = 'study.course-active';
const ENGINE_CACHE = 8;

export function courseLabel(origin: CourseOrigin, alignment: Alignment): string {
  if (origin === 'built-in-synthetic') return 'Synthetic example course (illustrative only; not an official curriculum)';
  if (origin === 'user-defined') return 'Your course (not verified against any official curriculum)';
  return alignment === 'owner-verified'
    ? 'Imported; you confirmed the source yourself (this app has not checked it against any official curriculum)'
    : 'Imported (unverified; not checked against any official curriculum)';
}

function entryOf(course: Course, origin: CourseOrigin): CourseEntry {
  const topicCount = course.units.reduce((n, u) => n + u.topics.length, 0);
  return { course, origin, alignment: course.alignment, label: courseLabel(origin, course.alignment), topicCount };
}

export interface CourseRecordInput {
  /** A topic id or title of THIS course. */
  readonly topic: string;
  readonly outcome: 'correct' | 'incorrect' | 'partially-correct';
  readonly activity?: 'practice' | 'exam' | 'flashcard' | 'tutor';
  readonly question?: string;
}

/** One course opened for study: everything here reads and writes only this course's scope. */
export interface CourseContext {
  readonly entry: CourseEntry;
  /** The learning-memory scope of this course (history is never shared between courses). */
  readonly scope: string;
  /** Engine whose curriculum is this course only; pass `scope` to its scoped methods. */
  readonly engine: StudyEngine;
  readonly curriculum: Curriculum;
  /** Resolves a topic id or title within this course; undefined when the topic belongs elsewhere. */
  topicOf(label: string): string | undefined;
  /** Records an outcome for a topic of this course (memory must be enabled; otherwise nothing is stored). */
  record(input: CourseRecordInput): Promise<'recorded' | 'disabled' | 'stale'>;
}

export interface CourseWorkspace {
  catalogue(): Promise<readonly CourseEntry[]>;
  /** Creates and saves a user-defined course (rejects duplicates, cycles and unknown prerequisites). */
  createCourse(draft: CourseDraft): Promise<CourseEntry>;
  /** Imports structured courses; claims of official status are labelled unverified with a warning. */
  importCourses(data: string | unknown, options?: { readonly ownerVerified?: boolean }): Promise<{ readonly entries: readonly CourseEntry[]; readonly warnings: readonly string[] }>;
  /**
   * Removes a saved course definition. Its learning history is kept unless `deleteHistory` is set
   * (history is not silently deleted). Built-in courses cannot be removed.
   */
  removeCourse(courseId: string, options?: { readonly deleteHistory?: boolean }): Promise<void>;
  /** The active course for a scope, or null (also null when the selected course no longer exists). */
  active(scope: string): Promise<CourseEntry | null>;
  /** Selects (or switches) the active course for a scope. History stays with each course. */
  select(scope: string, courseId: string): Promise<CourseEntry>;
  clearSelection(scope: string): Promise<void>;
  /** Opens a course for study (the given course, or the scope's active course). */
  open(courseIdOrScope: { readonly courseId: string } | { readonly scope: string }): Promise<CourseContext>;
  /** Releases cached course engines and listeners; contexts opened earlier must not be used afterwards. */
  dispose(): void;
}

export interface WorkspaceDeps extends StudyDeps {
  /** Built-in courses; default: the synthetic examples. */
  readonly builtIn?: readonly Course[];
}

interface Stored { readonly origin: Exclude<CourseOrigin, 'built-in-synthetic'>; readonly course: Course }

function corrupt(): StudyError {
  return new StudyError('STORAGE_CORRUPT', 'stored study record is unreadable');
}

export function createCourseWorkspace(deps: WorkspaceDeps): CourseWorkspace {
  // Same store object as the engines this workspace creates (one production-layout wrapper per store).
  const store: StudyStore = studyStoreFor(deps.store, deps.storeLayout);
  const builtIn = deps.builtIn ?? SYNTHETIC_COURSES;
  const builtInIds = new Set(builtIn.map((c) => c.id));
  const baseBank: QuestionBank = deps.bank ?? createQuestionBank(SYNTHETIC_QUESTIONS);
  const memory = createLearningMemory(store, deps.clock ?? systemClock);
  const localActive = new Map<string, string>();
  const engines = new Map<string, StudyEngine>();
  // Only a full deletion or deletion of the selection's own scope forgets an unsaved selection.
  const offDeletion = onDeletion(store, (e) => { if (e.kind === 'all') localActive.clear(); else if (e.kind === 'scope') localActive.delete(e.scope); });
  const evict = (k: string) => { engines.get(k)?.dispose(); engines.delete(k); };

  async function readStored(): Promise<{ rev: number; entries: Stored[] }> {
    const bytes = await store.get(NS, COURSE_CATALOGUE_KEY);
    if (bytes === null) {
      // Legacy: courses saved with saveUserCourses (batch 2) have no origin; their source note tells.
      const legacy = await loadUserCourses(store);
      return { rev: 0, entries: legacy.map((course) => ({ origin: course.sourceNote.startsWith('Defined by the user') ? 'user-defined' : 'imported', course })) };
    }
    const { rev, data } = decodeRecord(bytes, CATALOGUE_KIND);
    const d = data as { entries?: unknown };
    if (typeof d !== 'object' || d === null || !Array.isArray(d.entries) || d.entries.length > CURRICULUM_LIMITS.userCourses) throw corrupt();
    const entries = d.entries as Stored[];
    if (entries.some((e) => typeof e !== 'object' || e === null || (e.origin !== 'user-defined' && e.origin !== 'imported'))) throw corrupt();
    try { createCurriculum(entries.map((e) => e.course)); } catch { throw corrupt(); }
    return { rev, entries };
  }

  async function writeStored(rev: number, entries: readonly Stored[]): Promise<void> {
    if (entries.length > CURRICULUM_LIMITS.userCourses) throw tooMany('user courses', CURRICULUM_LIMITS.userCourses);
    for (const e of entries) if (builtInIds.has(e.course.id)) throw new StudyError('CONFLICT', `a built-in course already uses the id "${e.course.id}"`);
    createCurriculum(entries.map((e) => e.course)); // duplicates, cycles, unknown prerequisites
    await store.put(NS, COURSE_CATALOGUE_KEY, encodeRecord(CATALOGUE_KIND, rev + 1, { entries }));
    // Keep the batch 2 record in step so existing callers of loadUserCourses see the same courses.
    if (entries.length === 0) await store.delete(NS, USER_CURRICULUM_KEY);
    else await store.put(NS, USER_CURRICULUM_KEY, encodeRecord('study.curriculum', rev + 1, entries.map((e) => e.course)));
  }

  async function catalogue(): Promise<readonly CourseEntry[]> {
    const { entries } = await readStored();
    return [...builtIn.map((c) => entryOf(c, 'built-in-synthetic')), ...entries.map((e) => entryOf(e.course, e.origin))];
  }

  async function find(courseId: string): Promise<CourseEntry | undefined> {
    return (await catalogue()).find((e) => e.course.id === courseId);
  }

  async function addAll(add: readonly Stored[]): Promise<void> {
    await withStoreLock(store, async () => {
      const { rev, entries } = await readStored();
      for (const a of add) {
        if (builtInIds.has(a.course.id) || entries.some((e) => e.course.id === a.course.id)) {
          throw new StudyError('CONFLICT', `a course with the id "${a.course.id}" already exists (remove it first)`);
        }
      }
      await writeStored(rev, [...entries, ...add]);
    });
  }

  const activeKey = (scope: string) => `${COURSE_ACTIVE_PREFIX}${scope}`;
  const checkScope = (scope: unknown): string => { if (!isId(scope)) throw invalid('scope'); return scope; };

  async function storedSelection(scope: string): Promise<string | null> {
    const bytes = await store.get(NS, activeKey(scope));
    if (bytes === null) return null;
    const { data } = decodeRecord(bytes, ACTIVE_KIND);
    const id = (data as { courseId?: unknown } | null)?.courseId;
    if (!isId(id)) throw corrupt();
    return id;
  }

  function engineFor(entry: CourseEntry): { engine: StudyEngine; curriculum: Curriculum } {
    const cacheKey = `${entry.course.id}:${fingerprint(JSON.stringify(entry.course))}`;
    const curriculum = createCurriculum([entry.course]);
    let engine = engines.get(cacheKey);
    if (engine === undefined) {
      const topics = new Set(curriculum.topicIds());
      const bank = createQuestionBank(baseBank.questions.filter((q) => topics.has(q.topicId)));
      engine = createStudyEngine({ ...deps, curriculum, bank });
      if (engines.size >= ENGINE_CACHE) evict(engines.keys().next().value as string);
      engines.set(cacheKey, engine);
    }
    return { engine, curriculum };
  }

  function contextFor(entry: CourseEntry): CourseContext {
    const { engine, curriculum } = engineFor(entry);
    const scope = courseScope(entry.course.id);
    const topicOf = (label: string): string | undefined => {
      if (typeof label !== 'string') return undefined;
      if (curriculum.topic(label) !== undefined) return label;
      const n = normalizeForCompare(label);
      return curriculum.topicIds().find((id) => normalizeForCompare(curriculum.topic(id)!.topic.title) === n);
    };
    return {
      entry, scope, engine, curriculum, topicOf,
      async record(input) {
        if (typeof input !== 'object' || input === null) throw invalid('record');
        if (!['correct', 'incorrect', 'partially-correct'].includes(input.outcome)) throw invalid('record.outcome');
        const topicId = topicOf(cleanText(input.topic, 'record.topic', 200));
        if (topicId === undefined) {
          throw new StudyError('INVALID_INPUT', `invalid study input: record.topic (not a topic of the course "${entry.course.title}"; switch course instead of recording it here)`, { field: 'record.topic' });
        }
        const subject: Subject = curriculum.topic(topicId)!.subject;
        return memory.record(scope, {
          topicId, subject, activity: input.activity ?? 'practice', outcome: input.outcome,
          ...(input.outcome === 'incorrect' ? { mistake: 'unknown' as const } : {}),
          ...(input.question === undefined ? {} : { question: input.question }),
        }, { generation: memory.generation() });
      },
    };
  }

  const api: CourseWorkspace = {
    catalogue,
    dispose() { offDeletion(); for (const k of [...engines.keys()]) evict(k); localActive.clear(); },
    async createCourse(draft) {
      const course = defineCourse(draft);
      await addAll([{ origin: 'user-defined', course }]);
      return entryOf(course, 'user-defined');
    },
    async importCourses(data, options = {}) {
      const result = importCurriculum(data, options.ownerVerified === true ? { ownerVerified: true } : {});
      if (result.importedCourses.length === 0) throw invalid('curriculum.courses (empty)');
      await addAll(result.importedCourses.map((course) => ({ origin: 'imported' as const, course })));
      return { entries: result.importedCourses.map((c) => entryOf(c, 'imported')), warnings: result.kit.warnings ?? [] };
    },
    async removeCourse(courseId, options = {}) {
      const id = requireId(courseId, 'courseId');
      if (builtInIds.has(id)) throw new StudyError('UNSUPPORTED', 'built-in example courses cannot be removed');
      await withStoreLock(store, async () => {
        const { rev, entries } = await readStored();
        if (!entries.some((e) => e.course.id === id)) throw new StudyError('NOT_FOUND', 'course not found');
        await writeStored(rev, entries.filter((e) => e.course.id !== id));
      });
      for (const k of [...engines.keys()]) if (k.startsWith(`${id}:`)) evict(k);
      if (options.deleteHistory === true) await memory.deleteScope(courseScope(id));
    },
    async active(scope) {
      const s = checkScope(scope);
      const id = (await memory.isEnabled()) ? await storedSelection(s) : (localActive.get(s) ?? null);
      if (id === null) return null;
      return (await find(id)) ?? null;
    },
    async select(scope, courseId) {
      const s = checkScope(scope);
      const id = requireId(courseId, 'courseId');
      // One locked section finds the course, reads the memory switch and writes, so memory-off,
      // delete-all, course removal and clearSelection called before or after take effect in call
      // order. Production layout: a change by another process refuses or undoes the write, and the
      // section runs again from fresh reads (memory off then keeps the selection in this process).
      return withStoreRetry(store, async () => {
        const entry = await find(id);
        if (entry === undefined) throw new StudyError('NOT_FOUND', 'course not found');
        if (await memory.isEnabled()) {
          const prev = await store.get(NS, activeKey(s));
          const rev = prev === null ? 0 : decodeRecord(prev, ACTIVE_KIND).rev;
          await store.put(NS, activeKey(s), encodeRecord(ACTIVE_KIND, rev + 1, { courseId: entry.course.id }));
          localActive.delete(s); // the saved selection replaces this process's unsaved one
        } else {
          if (!localActive.has(s) && localActive.size >= 64) localActive.delete(localActive.keys().next().value as string);
          localActive.set(s, entry.course.id);
        }
        return entry;
      });
    },
    async clearSelection(scope) {
      const s = checkScope(scope);
      await withStoreRetry(store, async () => { localActive.delete(s); await store.delete(NS, activeKey(s)); });
    },
    async open(target) {
      if (typeof target !== 'object' || target === null) throw invalid('course');
      let entry: CourseEntry | null | undefined;
      if ('courseId' in target) entry = await find(requireId(target.courseId, 'courseId'));
      else {
        entry = await api.active(target.scope);
        if (entry === null) throw new StudyError('NOT_FOUND', 'no active course is selected for this scope');
      }
      if (entry === undefined) throw new StudyError('NOT_FOUND', 'course not found');
      return contextFor(entry);
    },
  };
  return api;
}
