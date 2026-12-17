// Curriculum intelligence (F30, Agent 4, batch 2): user-defined courses, structured import,
// course terminology, topic relationships, prerequisite validation and readiness, coverage
// tracking, class-note reference mapping, exam-topic selection and recommendations.
//
// Alignment honesty: nothing created or imported here is ever labelled 'owner-verified' unless
// the CALLER passes `ownerVerified: true` (an explicit owner action in the UI, outside the
// data). Imported data that claims verification or uses words such as "official" is
// downgraded to 'owner-supplied-unverified' and a warning is returned. No course material is
// fetched from anywhere: input is whatever structured data the owner supplies.

import type { Subject } from '../contracts/index.ts';
import type { StudyStore } from './storage.ts';
import type { Alignment, Course, Curriculum, CurriculumTopic, Level, NoteRef } from './curriculum.ts';
import { createCurriculum, createNoteIndex } from './curriculum.ts';
import type { DifficultyConfig, TopicEstimate } from './difficulty.ts';
import { DEFAULT_DIFFICULTY_CONFIG, estimateTopic } from './difficulty.ts';
import { invalid, StudyError, tooMany } from './errors.ts';
import type { ExamBlueprint } from './examBlueprint.ts';
import type { ExtractedNotes } from './notes.ts';
import type { LearningEvent } from './memory.ts';
import { LIMITS } from './limits.ts';
import { decodeRecord, encodeRecord, withStoreLock } from './storage.ts';
import { cleanLabel, isId, normalizeForCompare, requireId, requireText } from './text.ts';

export const CURRICULUM_LIMITS = { importBytes: 1_000_000, glossaryTerms: 2_000, relations: 2_000, cycles: 20, issues: 200, userCourses: 20 } as const;

// ---- Validation report (non-throwing) ----

export interface CurriculumIssue { readonly code: 'unknown-prerequisite' | 'self-prerequisite' | 'cycle' | 'duplicate-topic' | 'duplicate-course' | 'invalid'; readonly path: string; readonly message: string }
export interface CurriculumReport {
  readonly ok: boolean;
  readonly issues: readonly CurriculumIssue[];
  /** Each cycle as a path of topic ids, first id repeated at the end. */
  readonly cycles: readonly (readonly string[])[];
  readonly topicCount: number;
}

/** Analyses course data and reports every structural problem it can find (bounded). */
export function validateCurriculumData(courses: unknown): CurriculumReport {
  const issues: CurriculumIssue[] = [];
  const add = (i: CurriculumIssue) => { if (issues.length < CURRICULUM_LIMITS.issues) issues.push(i); };
  if (!Array.isArray(courses)) return { ok: false, issues: [{ code: 'invalid', path: 'courses', message: 'courses must be a list' }], cycles: [], topicCount: 0 };
  const prereqs = new Map<string, string[]>();
  const courseIds = new Set<string>();
  courses.slice(0, LIMITS.courses).forEach((c, ci) => {
    const r = (c ?? {}) as Record<string, unknown>;
    if (isId(r.id)) { if (courseIds.has(r.id)) add({ code: 'duplicate-course', path: `courses[${ci}]`, message: `duplicate course id ${r.id}` }); courseIds.add(r.id); }
    (Array.isArray(r.units) ? r.units : []).slice(0, LIMITS.unitsPerCourse).forEach((u: Record<string, unknown>, ui: number) => {
      (Array.isArray(u?.topics) ? u.topics : []).slice(0, LIMITS.topicsPerUnit).forEach((t: Record<string, unknown>, ti: number) => {
        const path = `courses[${ci}].units[${ui}].topics[${ti}]`;
        if (!isId(t?.id)) { add({ code: 'invalid', path, message: 'missing or invalid topic id' }); return; }
        if (prereqs.has(t.id)) add({ code: 'duplicate-topic', path, message: `duplicate topic id ${t.id}` });
        const own = Array.isArray(t.prerequisites) ? t.prerequisites.filter(isId).slice(0, LIMITS.prerequisitesPerTopic) : [];
        prereqs.set(t.id, [...(prereqs.get(t.id) ?? []), ...own]); // duplicates merge so no reference is lost from the report
      });
    });
  });
  for (const [id, ps] of prereqs) for (const p of ps) {
    if (p === id) add({ code: 'self-prerequisite', path: id, message: `${id} lists itself as a prerequisite` });
    else if (!prereqs.has(p)) add({ code: 'unknown-prerequisite', path: id, message: `${id} requires unknown topic ${p}` });
  }
  // Cycle paths (iterative DFS keeping the current path).
  const cycles: string[][] = [];
  const state = new Map<string, 1 | 2>();
  for (const start of [...prereqs.keys()].sort()) {
    if (state.has(start) || cycles.length >= CURRICULUM_LIMITS.cycles) continue;
    const path: string[] = [start];
    const iters: number[] = [0];
    state.set(start, 1);
    while (path.length > 0 && cycles.length < CURRICULUM_LIMITS.cycles) {
      const node = path.at(-1)!;
      const ps = (prereqs.get(node) ?? []).filter((p) => p !== node && prereqs.has(p));
      const i = iters.at(-1)!;
      if (i < ps.length) {
        iters[iters.length - 1] = i + 1;
        const next = ps[i]!;
        if (state.get(next) === 1) {
          const cyc = [...path.slice(path.indexOf(next)), next];
          cycles.push(cyc);
          add({ code: 'cycle', path: next, message: `prerequisite cycle: ${cyc.join(' → ')}` });
        } else if (!state.has(next)) { state.set(next, 1); path.push(next); iters.push(0); }
      } else { state.set(node, 2); path.pop(); iters.pop(); }
    }
  }
  let ok = issues.length === 0;
  if (ok) { try { createCurriculum(courses as Course[]); } catch (e) { ok = false; add({ code: 'invalid', path: 'courses', message: e instanceof Error ? e.message : 'invalid course data' }); } }
  return { ok, issues, cycles, topicCount: prereqs.size };
}

// ---- Terminology and relations ----

export interface GlossaryEntry { readonly term: string; readonly definition: string; readonly topicId: string; readonly courseId: string }
export type RelationKind = 'related' | 'contrasts-with' | 'applies-to';
export interface TopicRelation { readonly from: string; readonly to: string; readonly kind: RelationKind }

export interface CurriculumKit {
  readonly curriculum: Curriculum;
  readonly glossary: readonly GlossaryEntry[];
  readonly relations: readonly TopicRelation[];
  readonly warnings: readonly string[];
  /** Case-insensitive term lookup, optionally limited to one course. */
  lookupTerm(term: string, courseId?: string): readonly GlossaryEntry[];
  related(topicId: string): readonly { readonly topicId: string; readonly kind: RelationKind | 'prerequisite' | 'dependent' }[];
}

const OFFICIAL_WORDS = /\b(official|accredited|approved|aligned|ministry|exam board|syllabus of record|certified)\b/i;

function buildKit(curriculum: Curriculum, glossary: GlossaryEntry[], relations: TopicRelation[], warnings: string[]): CurriculumKit {
  const byTerm = new Map<string, GlossaryEntry[]>();
  for (const g of glossary) { const k = normalizeForCompare(g.term); byTerm.set(k, [...(byTerm.get(k) ?? []), g]); }
  return {
    curriculum, glossary, relations, warnings,
    lookupTerm(term, courseId) {
      if (typeof term !== 'string' || term.length > 200) throw invalid('term');
      return (byTerm.get(normalizeForCompare(term)) ?? []).filter((g) => courseId === undefined || g.courseId === courseId);
    },
    related(topicId) {
      requireId(topicId, 'topicId');
      const out = [
        ...curriculum.prerequisites(topicId).map((t) => ({ topicId: t, kind: 'prerequisite' as const })),
        ...curriculum.dependents(topicId).map((t) => ({ topicId: t, kind: 'dependent' as const })),
        ...relations.filter((r) => r.from === topicId).map((r) => ({ topicId: r.to, kind: r.kind })),
        ...relations.filter((r) => r.to === topicId && r.kind !== 'applies-to').map((r) => ({ topicId: r.from, kind: r.kind })),
      ];
      return out.slice(0, 100);
    },
  };
}

/** Builds a kit from validated courses plus optional glossary and relations. */
export function createCurriculumKit(courses: readonly Course[], extras: { readonly glossary?: unknown; readonly relations?: unknown } = {}): CurriculumKit {
  const curriculum = createCurriculum(courses);
  const glossary: GlossaryEntry[] = [];
  if (extras.glossary !== undefined) {
    if (!Array.isArray(extras.glossary)) throw invalid('glossary');
    if (extras.glossary.length > CURRICULUM_LIMITS.glossaryTerms) throw tooMany('glossary', CURRICULUM_LIMITS.glossaryTerms);
    for (const g of extras.glossary as Record<string, unknown>[]) {
      if (typeof g !== 'object' || g === null || Object.keys(g).some((k) => !['term', 'definition', 'topicId'].includes(k))) throw invalid('glossary entry');
      const topicId = requireId(g.topicId, 'glossary.topicId');
      const info = curriculum.topic(topicId);
      if (info === undefined) throw invalid('glossary.topicId (unknown topic)');
      glossary.push({ term: cleanLabel(g.term, 'glossary.term'), definition: requireText(g.definition, 'glossary.definition', 600), topicId, courseId: info.courseId });
    }
  }
  const relations: TopicRelation[] = [];
  if (extras.relations !== undefined) {
    if (!Array.isArray(extras.relations)) throw invalid('relations');
    if (extras.relations.length > CURRICULUM_LIMITS.relations) throw tooMany('relations', CURRICULUM_LIMITS.relations);
    for (const r of extras.relations as Record<string, unknown>[]) {
      if (typeof r !== 'object' || r === null || Object.keys(r).some((k) => !['from', 'to', 'kind'].includes(k))) throw invalid('relation');
      const from = requireId(r.from, 'relation.from'), to = requireId(r.to, 'relation.to');
      if (curriculum.topic(from) === undefined || curriculum.topic(to) === undefined || from === to) throw invalid('relation (unknown or self topic)');
      if (!['related', 'contrasts-with', 'applies-to'].includes(r.kind as string)) throw invalid('relation.kind');
      relations.push({ from, to, kind: r.kind as RelationKind });
    }
  }
  return buildKit(curriculum, glossary, relations, []);
}

// ---- Import and user-defined courses ----

export interface ImportOptions {
  /** Explicit owner confirmation from the UI that the source was verified. Never read from the data. */
  readonly ownerVerified?: boolean;
  /** Synthetic courses (or the user's saved courses) to combine with the import. */
  readonly base?: readonly Course[];
}
export interface ImportResult { readonly kit: CurriculumKit; readonly report: CurriculumReport; readonly importedCourses: readonly Course[] }

/**
 * Strict import of structured curriculum data:
 *   { "version": 1, "courses": [...], "glossary"?: [...], "relations"?: [...] }
 * Throws INVALID_INPUT with the report's first problem when the data is unusable.
 */
export function importCurriculum(data: string | unknown, options: ImportOptions = {}): ImportResult {
  let raw: unknown = data;
  if (typeof data === 'string') {
    if (data.length > CURRICULUM_LIMITS.importBytes) throw tooMany('curriculum import size', CURRICULUM_LIMITS.importBytes);
    try { raw = JSON.parse(data); } catch { throw invalid('curriculum (not valid JSON)'); }
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw invalid('curriculum');
  const r = raw as Record<string, unknown>;
  if (r.version !== 1 || Object.keys(r).some((k) => !['version', 'courses', 'glossary', 'relations'].includes(k))) throw invalid('curriculum (version 1 with courses, glossary, relations)');
  if (!Array.isArray(r.courses)) throw invalid('curriculum.courses');
  if (r.courses.length > LIMITS.courses) throw tooMany('curriculum.courses', LIMITS.courses);
  const warnings: string[] = [];
  const imported: Course[] = (r.courses as Record<string, unknown>[]).map((c) => {
    if (typeof c !== 'object' || c === null) throw invalid('course');
    const claimed = c.alignment;
    const text = `${String(c.title ?? '')} ${String(c.sourceNote ?? '')}`;
    let alignment: Alignment = 'owner-supplied-unverified';
    if (options.ownerVerified === true) alignment = 'owner-verified';
    else if (claimed === 'owner-verified' || OFFICIAL_WORDS.test(text)) warnings.push(`Course "${String(c.title ?? c.id)}" claims official status or verification; it is labelled unverified until you confirm the source yourself.`);
    return { ...(c as unknown as Course), alignment, sourceNote: typeof c.sourceNote === 'string' && c.sourceNote.length > 0 ? c.sourceNote : 'Imported by the user; not verified against any official curriculum.' };
  });
  const all = [...(options.base ?? []), ...imported];
  const report = validateCurriculumData(all);
  if (!report.ok) throw new StudyError('INVALID_INPUT', `invalid study input: curriculum (${report.issues[0]?.message ?? 'invalid'})`, { field: 'curriculum' });
  const kit = createCurriculumKit(all, { ...(r.glossary === undefined ? {} : { glossary: r.glossary }), ...(r.relations === undefined ? {} : { relations: r.relations }) });
  return { kit: buildKit(kit.curriculum, [...kit.glossary], [...kit.relations], warnings), report, importedCourses: imported };
}

export interface CourseDraft {
  readonly id: string;
  readonly subject: Subject;
  readonly title: string;
  readonly level?: Level;
  readonly units: readonly { readonly id: string; readonly title: string; readonly topics: readonly CurriculumTopic[] }[];
}

/** A user-defined course: always labelled unverified, with an honest source note. */
export function defineCourse(draft: CourseDraft): Course {
  if (typeof draft !== 'object' || draft === null) throw invalid('course');
  const course: Course = {
    id: requireId(draft.id, 'course.id'), subject: draft.subject, title: cleanLabel(draft.title, 'course.title'), level: draft.level ?? 'general',
    alignment: 'owner-supplied-unverified', sourceNote: 'Defined by the user; not verified against any official curriculum.', units: draft.units,
  };
  createCurriculum([course]); // validate in isolation (prerequisites must be inside the course)
  return course;
}

const NS = 'study' as const;
const USER_KEY = 'curriculum.user';
const KIND = 'study.curriculum';

export async function saveUserCourses(store: StudyStore, courses: readonly Course[]): Promise<void> {
  if (!Array.isArray(courses)) throw invalid('courses');
  if (courses.length > CURRICULUM_LIMITS.userCourses) throw tooMany('user courses', CURRICULUM_LIMITS.userCourses);
  if (courses.some((c) => c.alignment === 'synthetic-example')) throw invalid('courses (synthetic examples are not user courses)');
  createCurriculum(courses);
  await withStoreLock(store, async () => {
    const prev = await store.get(NS, USER_KEY);
    const rev = prev === null ? 0 : decodeRecord(prev, KIND).rev;
    await store.put(NS, USER_KEY, encodeRecord(KIND, rev + 1, courses));
  });
}

export async function loadUserCourses(store: StudyStore): Promise<readonly Course[]> {
  const bytes = await store.get(NS, USER_KEY);
  if (bytes === null) return [];
  const { data } = decodeRecord(bytes, KIND);
  if (!Array.isArray(data) || data.length > CURRICULUM_LIMITS.userCourses) throw new StudyError('STORAGE_CORRUPT', 'stored study record is unreadable');
  try { return createCurriculum(data as Course[]).courses; } catch { throw new StudyError('STORAGE_CORRUPT', 'stored study record is unreadable'); }
}

export async function deleteUserCourses(store: StudyStore): Promise<void> {
  await withStoreLock(store, () => store.delete(NS, USER_KEY));
}

// ---- Coverage, readiness, note mapping, exam topics, recommendations ----

export type CoverageStatus = 'not-started' | 'notes-only' | 'practising' | 'secure';
export interface TopicCoverage { readonly topicId: string; readonly title: string; readonly unitId: string; readonly courseId: string; readonly noteRefs: number; readonly cards: number; readonly estimate: TopicEstimate; readonly status: CoverageStatus }
export interface CoverageReport {
  readonly topics: readonly TopicCoverage[];
  readonly units: readonly { readonly courseId: string; readonly unitId: string; readonly title: string; readonly covered: number; readonly secure: number; readonly total: number }[];
  readonly courses: readonly { readonly courseId: string; readonly title: string; readonly alignment: Alignment; readonly percentCovered: number; readonly percentSecure: number }[];
}

export interface CoverageInputs {
  readonly events: readonly LearningEvent[];
  readonly noteRefs?: Readonly<Record<string, number>>;
  readonly cardTopics?: readonly string[];
  readonly courseId?: string;
  readonly config?: DifficultyConfig;
}

export function curriculumCoverage(curriculum: Curriculum, inputs: CoverageInputs): CoverageReport {
  const cfg = inputs.config ?? DEFAULT_DIFFICULTY_CONFIG;
  const cards = new Map<string, number>();
  for (const t of inputs.cardTopics ?? []) cards.set(t, (cards.get(t) ?? 0) + 1);
  const courses = curriculum.courses.filter((c) => inputs.courseId === undefined || c.id === inputs.courseId);
  if (inputs.courseId !== undefined && courses.length === 0) throw invalid('courseId');
  const topics: TopicCoverage[] = [];
  for (const c of courses) for (const u of c.units) for (const t of u.topics) {
    const estimate = estimateTopic(t.id, inputs.events, cfg);
    const noteRefs = inputs.noteRefs?.[t.id] ?? 0;
    const status: CoverageStatus = estimate.evidence === 'sufficient' && estimate.mastery >= cfg.promoteMastery ? 'secure'
      : estimate.attempts > 0 ? 'practising' : noteRefs > 0 || (cards.get(t.id) ?? 0) > 0 ? 'notes-only' : 'not-started';
    topics.push({ topicId: t.id, title: t.title, unitId: u.id, courseId: c.id, noteRefs, cards: cards.get(t.id) ?? 0, estimate, status });
  }
  const units = courses.flatMap((c) => c.units.map((u) => {
    const ts = topics.filter((t) => t.courseId === c.id && t.unitId === u.id);
    return { courseId: c.id, unitId: u.id, title: u.title, covered: ts.filter((t) => t.status !== 'not-started').length, secure: ts.filter((t) => t.status === 'secure').length, total: ts.length };
  }));
  const pct = (n: number, d: number) => (d === 0 ? 0 : Math.round((n / d) * 1000) / 10);
  return {
    topics, units,
    courses: courses.map((c) => {
      const ts = topics.filter((t) => t.courseId === c.id);
      return { courseId: c.id, title: c.title, alignment: c.alignment, percentCovered: pct(ts.filter((t) => t.status !== 'not-started').length, ts.length), percentSecure: pct(ts.filter((t) => t.status === 'secure').length, ts.length) };
    }),
  };
}

/** Whether a learner looks ready for a topic: every (transitive) prerequisite at or above `threshold`. */
export function checkReadiness(curriculum: Curriculum, topicId: string, events: readonly LearningEvent[], options: { readonly threshold?: number; readonly config?: DifficultyConfig } = {}): { readonly ready: boolean; readonly review: readonly { readonly topicId: string; readonly title: string; readonly mastery: number; readonly evidence: string }[]; readonly unknown: boolean } {
  requireId(topicId, 'topicId');
  if (curriculum.topic(topicId) === undefined) throw invalid('topicId (unknown topic)');
  const cfg = options.config ?? DEFAULT_DIFFICULTY_CONFIG;
  const threshold = options.threshold ?? 0.6;
  const review = curriculum.allPrerequisites(topicId).map((p) => ({ p, est: estimateTopic(p, events, cfg) }))
    .filter(({ est }) => est.evidence === 'sufficient' && est.mastery < threshold)
    .map(({ p, est }) => ({ topicId: p, title: curriculum.topic(p)?.topic.title ?? p, mastery: est.mastery, evidence: est.evidence }));
  const unknown = curriculum.allPrerequisites(topicId).some((p) => estimateTopic(p, events, cfg).evidence !== 'sufficient');
  return { ready: review.length === 0, review, unknown };
}

/** Maps extracted note items to curriculum topics as references only (no text). */
export function mapNotesToCurriculum(extracted: ExtractedNotes, curriculum: Curriculum, index = createNoteIndex()): { readonly mapped: number; readonly unmapped: number; readonly byTopic: Readonly<Record<string, readonly NoteRef[]>> } {
  let mapped = 0, unmapped = 0;
  for (const it of extracted.items) {
    if (it.flagged === true || it.kind === 'heading') continue;
    if (it.topicId !== undefined && curriculum.topic(it.topicId) !== undefined) { index.add(it.topicId, it.ref); mapped++; } else unmapped++;
  }
  return { mapped, unmapped, byTopic: Object.fromEntries(index.topics().map((t) => [t, index.refs(t)])) };
}

export type TopicSelection = 'weakest-first' | 'balanced' | 'not-yet-secure';

/** Picks exam topics from a course/units using coverage evidence. Deterministic. */
export function selectExamTopics(coverage: CoverageReport, options: { readonly count: number; readonly strategy?: TopicSelection; readonly unitIds?: readonly string[] }): readonly string[] {
  if (!Number.isSafeInteger(options.count) || options.count < 1 || options.count > LIMITS.topicsPerRequest) throw invalid('count');
  const pool = coverage.topics.filter((t) => options.unitIds === undefined || options.unitIds.includes(t.unitId));
  const strategy = options.strategy ?? 'balanced';
  const byWeak = [...pool].sort((a, b) => a.estimate.mastery - b.estimate.mastery || (a.topicId < b.topicId ? -1 : 1));
  if (strategy === 'weakest-first') return byWeak.filter((t) => t.estimate.attempts > 0).concat(byWeak.filter((t) => t.estimate.attempts === 0)).slice(0, options.count).map((t) => t.topicId);
  if (strategy === 'not-yet-secure') return byWeak.filter((t) => t.status !== 'secure').slice(0, options.count).map((t) => t.topicId);
  // Balanced: one per unit in turn, weakest within each unit first.
  const units = [...new Set(pool.map((t) => t.unitId))];
  const queues = new Map(units.map((u) => [u, byWeak.filter((t) => t.unitId === u)]));
  const out: string[] = [];
  while (out.length < options.count && [...queues.values()].some((q) => q.length > 0)) for (const u of units) { const t = queues.get(u)!.shift(); if (t !== undefined && out.length < options.count) out.push(t.topicId); }
  return out;
}

/** A blueprint whose topic weights favour weaker topics (weight 1 + 2 × (1 − mastery)). */
export function blueprintFromCoverage(coverage: CoverageReport, topicIds: readonly string[], options: { readonly title: string; readonly seed: string; readonly count: number; readonly timeLimitMinutes?: number }): ExamBlueprint {
  const weights: Record<string, number> = {};
  for (const id of topicIds) {
    const t = coverage.topics.find((x) => x.topicId === id);
    if (t === undefined) throw invalid('topicIds (not in coverage)');
    weights[id] = Math.round((1 + 2 * (1 - t.estimate.mastery)) * 100) / 100;
  }
  return { title: options.title, seed: options.seed, topicWeights: weights, sections: [{ id: 'main', title: 'Questions', count: options.count }], ...(options.timeLimitMinutes === undefined ? {} : { timeLimitMinutes: options.timeLimitMinutes }) };
}

export interface CurriculumRecommendation { readonly topicId: string; readonly title: string; readonly action: 'review-prerequisite' | 'continue-practising' | 'start-next' | 'keep-fresh'; readonly reason: string }

/** Curriculum-based next steps: weak prerequisites first, then topics in progress, then topics whose prerequisites are secure. */
export function recommendFromCurriculum(curriculum: Curriculum, coverage: CoverageReport, options: { readonly max?: number } = {}): readonly CurriculumRecommendation[] {
  const max = Math.max(1, Math.min(options.max ?? 8, 30));
  const by = new Map(coverage.topics.map((t) => [t.topicId, t]));
  const out: CurriculumRecommendation[] = [];
  const seen = new Set<string>();
  const push = (r: CurriculumRecommendation) => { if (!seen.has(r.topicId) && out.length < max) { seen.add(r.topicId); out.push(r); } };
  for (const t of coverage.topics) {
    if (t.status !== 'practising') continue;
    for (const p of curriculum.prerequisites(t.topicId)) {
      const pc = by.get(p);
      if (pc !== undefined && pc.estimate.evidence === 'sufficient' && pc.estimate.mastery < 0.6) push({ topicId: p, title: pc.title, action: 'review-prerequisite', reason: `${t.title} builds on it and its recorded mastery is low.` });
    }
  }
  for (const t of [...coverage.topics].filter((x) => x.status === 'practising').sort((a, b) => a.estimate.mastery - b.estimate.mastery)) push({ topicId: t.topicId, title: t.title, action: 'continue-practising', reason: 'In progress and not yet secure.' });
  for (const t of coverage.topics.filter((x) => x.status === 'not-started' || x.status === 'notes-only')) {
    const pre = curriculum.prerequisites(t.topicId);
    if (pre.every((p) => by.get(p)?.status === 'secure' || by.get(p) === undefined)) push({ topicId: t.topicId, title: t.title, action: 'start-next', reason: pre.length === 0 ? 'No prerequisites.' : 'Its prerequisites are secure.' });
  }
  for (const t of coverage.topics.filter((x) => x.status === 'secure')) push({ topicId: t.topicId, title: t.title, action: 'keep-fresh', reason: 'Secure; a short mixed review keeps it that way.' });
  return out;
}
