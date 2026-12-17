// Curriculum and class-note awareness (F30, Agent 4).
//
// A curriculum is a validated graph of courses → units → topics with learning objectives and
// prerequisite links. Nothing here claims official alignment: every course carries an
// `alignment` label, and only an owner-supplied, verified source may ever be labelled
// 'owner-verified'. The bundled examples (curricula.synthetic.ts) are 'synthetic-example'.
//
// Class-note references point at recognition results by (snapshot, page, block) only: no text
// is copied into the index, so actual course material can later be indexed locally without
// changing this model.

import type { Subject } from '../contracts/index.ts';
import { invalid, StudyError, tooMany } from './errors.ts';
import { LIMITS } from './limits.ts';
import { cleanLabel, normalizeForCompare, requireId, requireText, tokens } from './text.ts';

export type Alignment = 'synthetic-example' | 'owner-supplied-unverified' | 'owner-verified';
export type Level = 'secondary' | 'grade-11' | 'grade-12' | 'general';

export interface CurriculumTopic {
  readonly id: string;
  readonly title: string;
  readonly objectives: readonly string[];
  /** Topic ids (any course in the same curriculum) that should be understood first. */
  readonly prerequisites: readonly string[];
  /** Lowercase cue words used to recognise the topic in notes and questions. */
  readonly keywords: readonly string[];
  /** Known misconceptions for this topic (from the curriculum source, labelled by its alignment). */
  readonly misconceptions?: readonly string[];
}

export interface CurriculumUnit { readonly id: string; readonly title: string; readonly topics: readonly CurriculumTopic[] }

export interface Course {
  readonly id: string;
  readonly subject: Subject;
  readonly title: string;
  readonly level: Level;
  readonly alignment: Alignment;
  /** Free-text provenance, for example "Synthetic example written for development". */
  readonly sourceNote: string;
  readonly units: readonly CurriculumUnit[];
}

export interface TopicInfo {
  readonly topic: CurriculumTopic;
  readonly unitId: string;
  readonly courseId: string;
  readonly subject: Subject;
  readonly alignment: Alignment;
}

export interface TopicMatch { readonly topicId: string; readonly score: number; readonly matched: readonly string[] }

export interface NoteRef { readonly snapshot: string; readonly pageIndex: number; readonly blockIndex: number }

export interface Curriculum {
  readonly courses: readonly Course[];
  topic(id: string): TopicInfo | undefined;
  topicIds(subject?: Subject): readonly string[];
  /** Direct prerequisites. */
  prerequisites(id: string): readonly string[];
  /** Transitive prerequisites, nearest first, bounded. */
  allPrerequisites(id: string): readonly string[];
  /** Topics that list `id` as a prerequisite. */
  dependents(id: string): readonly string[];
  /** Topics recognised in (untrusted) text by keyword cues; strongest first. */
  identifyTopics(text: string, subject?: Subject, limit?: number): readonly TopicMatch[];
  /** Best-guess subject of a text from topic cues; 'general' when nothing matches. */
  identifySubject(text: string): { readonly subject: Subject; readonly confidence: number };
}

const SUBJECTS: readonly Subject[] = ['mathematics', 'physics', 'biology', 'general'];
/**
 * Instructions about the student's own work, which name no topic: "show your work", "show all working", "check my
 * work", "work it out", "work out the …". "Work done" and "show that the work …" stay, as does the physics term.
 * Read on normalized (lower-case) text.
 */
const WORK_INSTRUCTIONS = /\b(?:show|check|mark)\s+(?:all\s+)?(?:of\s+)?(?:your|my|his|her|their)?\s*work(?:ing|ings)?\b(?!\s+(?:done|against|by|on|of)\b)|\bwork(?:s|ing|ed)?\s+(?:it\s+|this\s+|these\s+|them\s+)?out\b/g;
const LEVELS: readonly Level[] = ['secondary', 'grade-11', 'grade-12', 'general'];
const ALIGNMENTS: readonly Alignment[] = ['synthetic-example', 'owner-supplied-unverified', 'owner-verified'];

function list<T>(value: unknown, field: string, max: number): readonly T[] {
  if (!Array.isArray(value)) throw invalid(field);
  if (value.length > max) throw tooMany(field, max);
  return value as T[];
}

function validateTopic(t: unknown, field: string): CurriculumTopic {
  if (typeof t !== 'object' || t === null) throw invalid(field);
  const r = t as Record<string, unknown>;
  const misconceptions = r.misconceptions === undefined ? undefined
    : list<unknown>(r.misconceptions, `${field}.misconceptions`, LIMITS.objectivesPerTopic).map((m) => requireText(m, `${field}.misconceptions`, 300));
  return {
    id: requireId(r.id, `${field}.id`),
    title: cleanLabel(r.title, `${field}.title`),
    objectives: list<unknown>(r.objectives, `${field}.objectives`, LIMITS.objectivesPerTopic).map((o) => requireText(o, `${field}.objectives`, 300)),
    prerequisites: list<unknown>(r.prerequisites, `${field}.prerequisites`, LIMITS.prerequisitesPerTopic).map((p) => requireId(p, `${field}.prerequisites`)),
    keywords: list<unknown>(r.keywords, `${field}.keywords`, LIMITS.keywordsPerTopic).map((k) => normalizeForCompare(cleanLabel(k, `${field}.keywords`))).filter((k) => k.length > 0),
    ...(misconceptions === undefined ? {} : { misconceptions }),
  };
}

/** Validates courses and builds the curriculum graph. Rejects unknown or cyclic prerequisites. */
export function createCurriculum(input: readonly Course[]): Curriculum {
  const courses = list<unknown>(input, 'courses', LIMITS.courses).map((c, ci): Course => {
    if (typeof c !== 'object' || c === null) throw invalid(`courses[${ci}]`);
    const r = c as Record<string, unknown>;
    if (!SUBJECTS.includes(r.subject as Subject)) throw invalid(`courses[${ci}].subject`);
    if (!LEVELS.includes(r.level as Level)) throw invalid(`courses[${ci}].level`);
    if (!ALIGNMENTS.includes(r.alignment as Alignment)) throw invalid(`courses[${ci}].alignment`);
    return {
      id: requireId(r.id, `courses[${ci}].id`),
      subject: r.subject as Subject,
      title: cleanLabel(r.title, `courses[${ci}].title`),
      level: r.level as Level,
      alignment: r.alignment as Alignment,
      sourceNote: requireText(r.sourceNote, `courses[${ci}].sourceNote`, 300),
      units: list<unknown>(r.units, `courses[${ci}].units`, LIMITS.unitsPerCourse).map((u, ui) => {
        if (typeof u !== 'object' || u === null) throw invalid(`courses[${ci}].units[${ui}]`);
        const ur = u as Record<string, unknown>;
        return {
          id: requireId(ur.id, `courses[${ci}].units[${ui}].id`),
          title: cleanLabel(ur.title, `courses[${ci}].units[${ui}].title`),
          topics: list<unknown>(ur.topics, `courses[${ci}].units[${ui}].topics`, LIMITS.topicsPerUnit).map((t, ti) => validateTopic(t, `courses[${ci}].units[${ui}].topics[${ti}]`)),
        };
      }),
    };
  });

  const index = new Map<string, TopicInfo>();
  const courseIds = new Set<string>();
  for (const course of courses) {
    if (courseIds.has(course.id)) throw invalid('courses.id (duplicate)');
    courseIds.add(course.id);
    for (const unit of course.units) {
      for (const topic of unit.topics) {
        if (index.has(topic.id)) throw invalid('topic.id (duplicate)');
        index.set(topic.id, { topic, unitId: unit.id, courseId: course.id, subject: course.subject, alignment: course.alignment });
      }
    }
  }
  const dependents = new Map<string, string[]>();
  for (const [id, info] of index) {
    for (const p of info.topic.prerequisites) {
      if (!index.has(p)) throw invalid('topic.prerequisites (unknown topic)');
      if (p === id) throw invalid('topic.prerequisites (self)');
      dependents.set(p, [...(dependents.get(p) ?? []), id]);
    }
  }
  // Cycle check (iterative DFS with colours).
  const colour = new Map<string, 1 | 2>();
  for (const start of index.keys()) {
    if (colour.has(start)) continue;
    const stack: [string, number][] = [[start, 0]];
    colour.set(start, 1);
    while (stack.length > 0) {
      const top = stack[stack.length - 1]!;
      const prereqs = index.get(top[0])!.topic.prerequisites;
      if (top[1] < prereqs.length) {
        const next = prereqs[top[1]++]!;
        const c = colour.get(next);
        if (c === 1) throw new StudyError('INVALID_INPUT', 'invalid study input: topic.prerequisites (cycle)', { field: 'topic.prerequisites' });
        if (c === undefined) { colour.set(next, 1); stack.push([next, 0]); }
      } else {
        colour.set(top[0], 2);
        stack.pop();
      }
    }
  }

  function identifyTopics(text: string, subject?: Subject, limit = 5): TopicMatch[] {
    // Sentence punctuation is not part of a word ("force." reads as "force"); a decimal point between digits stays.
    const clean = normalizeForCompare(text.slice(0, LIMITS.noteChars)).replace(WORK_INSTRUCTIONS, ' ')
      .replace(/\.(?!\d)|(?<!\d)\./g, ' ').replace(/\s+/g, ' ').trim();
    const norm = ` ${clean} `;
    const words = new Set(tokens(clean));
    const out: TopicMatch[] = [];
    for (const [id, info] of index) {
      if (subject !== undefined && subject !== 'general' && info.subject !== subject) continue;
      const matched: string[] = [];
      const counted = new Set<string>();
      let score = 0;
      for (const k of info.topic.keywords) {
        // A keyword also matches its regular plural ("enzymes", "linear equations", "energies"). A keyword listed with
        // its plural ("fraction", "fractions") counts once for the same word.
        const forms = [k, `${k}s`, `${k}es`, ...(k.endsWith('y') ? [`${k.slice(0, -1)}ies`] : [])];
        const word = k.includes(' ') ? forms.find((f) => norm.includes(` ${f} `)) : forms.find((f) => words.has(f));
        if (word === undefined || counted.has(word)) continue;
        counted.add(word);
        matched.push(k);
        score += k.includes(' ') ? 2 : 1;
      }
      if (score > 0) out.push({ topicId: id, score, matched });
    }
    out.sort((a, b) => b.score - a.score || (a.topicId < b.topicId ? -1 : 1));
    return out.slice(0, Math.max(0, Math.min(limit, 50)));
  }

  return {
    courses,
    topic: (id) => index.get(id),
    topicIds: (subject) => [...index.entries()].filter(([, i]) => subject === undefined || i.subject === subject).map(([id]) => id).sort(),
    prerequisites: (id) => index.get(id)?.topic.prerequisites ?? [],
    allPrerequisites(id) {
      const out: string[] = [];
      const seen = new Set<string>([id]);
      let frontier = [...(index.get(id)?.topic.prerequisites ?? [])];
      while (frontier.length > 0 && out.length < 100) {
        const next: string[] = [];
        for (const p of frontier) {
          if (seen.has(p)) continue;
          seen.add(p);
          out.push(p);
          next.push(...(index.get(p)?.topic.prerequisites ?? []));
        }
        frontier = next;
      }
      return out;
    },
    dependents: (id) => [...(dependents.get(id) ?? [])].sort(),
    identifyTopics,
    identifySubject(text) {
      const totals = new Map<Subject, number>();
      for (const m of identifyTopics(text, undefined, 50)) {
        const s = index.get(m.topicId)!.subject;
        totals.set(s, (totals.get(s) ?? 0) + m.score);
      }
      const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]);
      if (ranked.length === 0) return { subject: 'general', confidence: 0 };
      const sum = ranked.reduce((a, [, v]) => a + v, 0);
      const [subject, top] = ranked[0]!;
      // Confidence is the share of evidence for the winner, damped when evidence is thin.
      return { subject, confidence: Math.round((top / sum) * Math.min(1, top / 4) * 100) / 100 };
    },
  };
}

/**
 * A local, in-memory index of class-note references per topic. Stores references only (never
 * text). Bounded: at most `maxRefsPerTopic` references per topic, newest kept.
 */
export function createNoteIndex(maxRefsPerTopic = 50): {
  add(topicId: string, ref: NoteRef): void;
  refs(topicId: string): readonly NoteRef[];
  topics(): readonly string[];
  clear(): void;
} {
  const refs = new Map<string, NoteRef[]>();
  return {
    add(topicId, ref) {
      requireId(topicId, 'topicId');
      if (typeof ref.snapshot !== 'string' || ref.snapshot.length === 0 || ref.snapshot.length > 128 ||
        !Number.isSafeInteger(ref.pageIndex) || ref.pageIndex < 0 || !Number.isSafeInteger(ref.blockIndex) || ref.blockIndex < 0) throw invalid('noteRef');
      if (!refs.has(topicId) && refs.size >= 5_000) throw tooMany('noteIndex.topics', 5_000);
      const list = refs.get(topicId) ?? [];
      if (!list.some((r) => r.snapshot === ref.snapshot && r.pageIndex === ref.pageIndex && r.blockIndex === ref.blockIndex)) list.push({ ...ref });
      while (list.length > maxRefsPerTopic) list.shift();
      refs.set(topicId, list);
    },
    refs: (topicId) => [...(refs.get(topicId) ?? [])],
    topics: () => [...refs.keys()].sort(),
    clear: () => refs.clear(),
  };
}
