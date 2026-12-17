// Advanced personalised academic profile (batch 5 part C). Stable read API for Agents 2, 9 and 10
// (Agent 9 G22: "no stable learning-profile API").
//
// One profile, organised subject → course → unit → topic → subtopic, built from evidence items
// (masteryProfile.ts) and the curriculum. Pure function: no storage, no clock, no model.
// Rules:
//   - Insufficient evidence is never shown as poor understanding: a node with fewer than
//     MASTERY_PROFILE_RULES.minEvidence confirmed attempts is 'insufficient-evidence', whatever the
//     results; a node with none is 'no-evidence'.
//   - Speed is never used: evidence validation drops every timing field.
//   - Uncertain evidence (low-confidence handwriting, unverified solver results) is never counted
//     as a mistake or a success; it is reported as `unconfirmed` for review.
//   - Every recommendation keeps its evidence (each number with its denominator), its reasoning
//     and its provenance (which sources the evidence came from).
//   - `shareableProfile` gives other components topic ids and status words only, never text
//     (Agent 11 A11→A4-2).

import type { Subject } from '../contracts/index.ts';
import type { Curriculum } from './curriculum.ts';
import { invalid } from './errors.ts';
import { MASTERY_DIMENSIONS, MASTERY_PROFILE_RULES, analyzeMasteryProfile } from './masteryProfile.ts';
import type { EvidenceItem, EvidenceSource, MasteryDimension, ProfileRecommendation, TopicProfile } from './masteryProfile.ts';

export const LEARNING_PROFILE_VERSION = 1;

export type ProfileStatus = 'no-evidence' | 'insufficient-evidence' | 'needs-work' | 'developing' | 'secure';
export type ProfileLevel = 'subject' | 'course' | 'unit' | 'topic' | 'subtopic';

export interface DimensionTotal { readonly dimension: MasteryDimension; readonly successes: number; readonly observations: number; readonly rate: number | null }

export interface ProfileNode {
  readonly level: ProfileLevel;
  readonly id: string;
  readonly title: string;
  readonly status: ProfileStatus;
  /** Confirmed attempts, and the weighted score over them (correct 1, partially correct 0.5). */
  readonly attempts: number;
  readonly score: number;
  /** Attempts left out because they were not confirmed; they need review. */
  readonly unconfirmed: number;
  /** Topics below this node with enough evidence for a status, out of all topics below it. */
  readonly topicsAssessed: number;
  readonly topicsTotal: number;
  readonly dimensions: readonly DimensionTotal[];
  /** Misconception ids that recur and are still active below this node. */
  readonly recurringMisconceptions: readonly string[];
  readonly children: readonly ProfileNode[];
}

export interface ProvenancedRecommendation extends ProfileRecommendation {
  readonly topicId: string;
  readonly provenance: { readonly sources: Readonly<Partial<Record<EvidenceSource | 'unspecified', number>>>; readonly confirmedAttempts: number; readonly unconfirmed: number };
}

export interface LearningProfile {
  readonly version: typeof LEARNING_PROFILE_VERSION;
  readonly asOf: string;
  readonly subjects: readonly ProfileNode[];
  /** At most three across the whole profile, highest need first. */
  readonly recommendations: readonly ProvenancedRecommendation[];
  /** Evidence for topics outside this curriculum is not used (counted only). */
  readonly outsideCurriculum: number;
  readonly notices: readonly string[];
}

const R = MASTERY_PROFILE_RULES;
const round = (n: number) => Math.round(n * 1000) / 1000;
const scoreOf = (o: EvidenceItem['outcome']) => (o === 'correct' ? 1 : o === 'partially-correct' ? 0.5 : 0);

function statusOf(attempts: number, score: number): ProfileStatus {
  if (attempts === 0) return 'no-evidence';
  if (attempts < R.minEvidence) return 'insufficient-evidence';
  const rate = score / attempts;
  return rate >= R.secureRate ? 'secure' : rate < R.needsWorkRate ? 'needs-work' : 'developing';
}

function sumDims(list: readonly (readonly DimensionTotal[])[]): DimensionTotal[] {
  return MASTERY_DIMENSIONS.map((dimension) => {
    let s = 0, n = 0;
    for (const d of list) { const x = d.find((y) => y.dimension === dimension); if (x !== undefined) { s += x.successes; n += x.observations; } }
    return { dimension, successes: round(s), observations: n, rate: n === 0 ? null : round(s / n) };
  });
}

/** Aggregate node: the status comes from the confirmed attempts of its assessed topics only. */
function aggregate(level: ProfileLevel, id: string, title: string, children: readonly ProfileNode[], topicNodes: readonly ProfileNode[]): ProfileNode {
  const assessed = topicNodes.filter((t) => t.status !== 'no-evidence' && t.status !== 'insufficient-evidence');
  const attempts = topicNodes.reduce((a, t) => a + t.attempts, 0);
  const aAttempts = assessed.reduce((a, t) => a + t.attempts, 0);
  const aScore = assessed.reduce((a, t) => a + t.score, 0);
  const status: ProfileStatus = assessed.length === 0 ? (attempts === 0 ? 'no-evidence' : 'insufficient-evidence') : statusOf(aAttempts, aScore);
  return {
    level, id, title, status, attempts, score: round(topicNodes.reduce((a, t) => a + t.score, 0)),
    unconfirmed: topicNodes.reduce((a, t) => a + t.unconfirmed, 0), topicsAssessed: assessed.length, topicsTotal: topicNodes.length,
    dimensions: sumDims(topicNodes.map((t) => t.dimensions)),
    recurringMisconceptions: [...new Set(topicNodes.flatMap((t) => t.recurringMisconceptions))].sort(),
    children,
  };
}

const NEED: Readonly<Record<ProfileRecommendation['action'], number>> = {
  'correct-misconception': 0, 'rebuild-concept': 1, 'practise-method': 2, 'check-units': 3, 'practise-accuracy': 4,
  'review-after-gap': 5, 'check-confidence': 6, 'try-harder-or-mixed': 7, 'gather-evidence': 8, maintain: 9,
};

/**
 * Builds the profile. `evidence` may come from any source; items for topics outside the curriculum
 * are counted and ignored. Deterministic: the same evidence and day give the same profile.
 */
export function learningProfile(evidence: readonly EvidenceItem[], curriculum: Curriculum, options: { readonly today: string; readonly subjects?: readonly Subject[]; readonly courseIds?: readonly string[] }): LearningProfile {
  if (typeof options !== 'object' || options === null || typeof options.today !== 'string') throw invalid('options.today');
  if (!Array.isArray(evidence)) throw invalid('evidence');
  if (options.courseIds !== undefined) for (const c of options.courseIds) if (!curriculum.courses.some((x) => x.id === c)) throw invalid('courseIds');
  const inCurriculum = evidence.filter((e) => typeof e === 'object' && e !== null && curriculum.topic(e.topicId) !== undefined);
  const outsideCurriculum = evidence.length - inCurriculum.length;
  const profiles = new Map<string, TopicProfile>(analyzeMasteryProfile(inCurriculum, { today: options.today }).map((p) => [p.topicId, p]));
  // Per-topic counts over the same (validated) items; uncertain ones counted separately.
  const byTopic = new Map<string, { attempts: number; score: number; unconfirmed: number; subtopics: Map<string, { n: number; s: number; u: number }>; sources: Map<string, number> }>();
  for (const e of inCurriculum) {
    if (e.outcome === 'skipped') continue;
    const t = byTopic.get(e.topicId) ?? { attempts: 0, score: 0, unconfirmed: 0, subtopics: new Map(), sources: new Map() };
    byTopic.set(e.topicId, t);
    const st = e.subtopic === undefined ? null : (t.subtopics.get(e.subtopic) ?? { n: 0, s: 0, u: 0 });
    if (st !== null) t.subtopics.set(e.subtopic!, st);
    if (e.certainty === 'uncertain') { t.unconfirmed++; if (st !== null) st.u++; continue; }
    t.attempts++; t.score += scoreOf(e.outcome);
    if (st !== null) { st.n++; st.s += scoreOf(e.outcome); }
    const src = e.source ?? 'unspecified';
    t.sources.set(src, (t.sources.get(src) ?? 0) + 1);
  }
  const topicNode = (topicId: string, title: string): ProfileNode => {
    const c = byTopic.get(topicId);
    const p = profiles.get(topicId);
    const attempts = c?.attempts ?? 0;
    const score = round(c?.score ?? 0);
    const subtopics: ProfileNode[] = [...(c?.subtopics.entries() ?? [])].sort(([a], [b]) => a.localeCompare(b)).map(([sid, v]) => ({
      level: 'subtopic', id: `${topicId}#${sid}`, title: sid, status: statusOf(v.n, v.s), attempts: v.n, score: round(v.s), unconfirmed: v.u,
      topicsAssessed: 0, topicsTotal: 0, dimensions: [], recurringMisconceptions: [], children: [],
    }));
    return {
      level: 'topic', id: topicId, title, status: statusOf(attempts, score), attempts, score, unconfirmed: c?.unconfirmed ?? 0,
      topicsAssessed: statusOf(attempts, score) === 'no-evidence' || statusOf(attempts, score) === 'insufficient-evidence' ? 0 : 1, topicsTotal: 1,
      dimensions: p?.dimensions.map((d) => ({ dimension: d.dimension, successes: d.successes, observations: d.observations, rate: d.rate })) ?? sumDims([]),
      recurringMisconceptions: (p?.misconceptions ?? []).filter((m) => m.state === 'repeated-active').map((m) => m.id).sort(),
      children: subtopics,
    };
  };
  const subjects: ProfileNode[] = [];
  const allTopicNodes: ProfileNode[] = [];
  const subjectsWanted = options.subjects;
  for (const subject of [...new Set(curriculum.courses.map((c) => c.subject))].sort()) {
    if (subjectsWanted !== undefined && !subjectsWanted.includes(subject)) continue;
    const courses: ProfileNode[] = [];
    const subjectTopics: ProfileNode[] = [];
    for (const course of curriculum.courses.filter((c) => c.subject === subject && (options.courseIds === undefined || options.courseIds.includes(c.id)))) {
      const units: ProfileNode[] = [];
      const courseTopics: ProfileNode[] = [];
      for (const unit of course.units) {
        const topics = unit.topics.map((t) => topicNode(t.id, t.title));
        units.push(aggregate('unit', unit.id, unit.title, topics, topics));
        courseTopics.push(...topics);
      }
      courses.push(aggregate('course', course.id, course.title, units, courseTopics));
      subjectTopics.push(...courseTopics);
    }
    if (courses.length === 0) continue;
    subjects.push(aggregate('subject', subject, subject, courses, subjectTopics));
    allTopicNodes.push(...subjectTopics);
  }
  // Recommendations: the per-topic ones from masteryProfile, with provenance, ranked by need.
  const included = new Set(allTopicNodes.map((t) => t.id));
  const recs: ProvenancedRecommendation[] = [];
  for (const [topicId, p] of [...profiles.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (!included.has(topicId)) continue;
    const c = byTopic.get(topicId)!;
    for (const r of p.recommendations) {
      recs.push({ ...r, topicId, provenance: { sources: Object.fromEntries([...c.sources.entries()].sort()), confirmedAttempts: c.attempts, unconfirmed: c.unconfirmed } });
    }
  }
  for (const t of allTopicNodes) {
    if (t.unconfirmed > 0 && t.attempts < R.minEvidence) {
      recs.push({
        action: 'gather-evidence', target: 'unconfirmed', topicId: t.id,
        evidence: [`${t.unconfirmed} attempt(s) could not be confirmed`, `${t.attempts} of ${R.minEvidence} confirmed attempts needed`],
        reasoning: 'Some work could not be read or verified with confidence, so it was not counted either way. Check it yourself, or try a few more questions.',
        provenance: { sources: Object.fromEntries([...(byTopic.get(t.id)?.sources.entries() ?? [])].sort()), confirmedAttempts: t.attempts, unconfirmed: t.unconfirmed },
      });
    }
  }
  // Unconfirmed work the learner can check now ranks just after method and unit problems.
  const need = (r: ProvenancedRecommendation) => (r.action === 'gather-evidence' && r.target === 'unconfirmed' ? 3.5 : NEED[r.action]);
  recs.sort((a, b) => need(a) - need(b) || a.topicId.localeCompare(b.topicId) || a.target.localeCompare(b.target));
  const recommendations: ProvenancedRecommendation[] = [];
  for (const r of recs) {
    if (recommendations.length >= R.maxRecommendations) break;
    if (recommendations.some((x) => x.topicId === r.topicId)) continue; // one per topic
    recommendations.push(r);
  }
  const notices = ['Estimates from your own practice, not grades. Speed is never used.'];
  if (outsideCurriculum > 0) notices.push(`${outsideCurriculum} item(s) were for topics outside this course list and were not used.`);
  if (allTopicNodes.some((t) => t.unconfirmed > 0)) notices.push('Some attempts could not be confirmed (unclear handwriting or unverified results) and were not counted.');
  return { version: LEARNING_PROFILE_VERSION, asOf: options.today, subjects, recommendations, outsideCurriculum, notices };
}

export interface ShareableTopicStatus { readonly topicId: string; readonly status: ProfileStatus }

/** What other components may receive (Agent 11 A11→A4-2): topic ids and status words only, never text or counts of mistakes. */
export function shareableProfile(p: LearningProfile): { readonly version: typeof LEARNING_PROFILE_VERSION; readonly topics: readonly ShareableTopicStatus[] } {
  const out: ShareableTopicStatus[] = [];
  const walk = (n: ProfileNode) => { if (n.level === 'topic') out.push({ topicId: n.id, status: n.status }); else n.children.forEach(walk); };
  p.subjects.forEach(walk);
  return { version: LEARNING_PROFILE_VERSION, topics: out.sort((a, b) => a.topicId.localeCompare(b.topicId)) };
}

/** Finds a node by level and id (for reports). */
export function findProfileNode(p: LearningProfile, level: ProfileLevel, id: string): ProfileNode | null {
  let hit: ProfileNode | null = null;
  const walk = (n: ProfileNode) => { if (hit !== null) return; if (n.level === level && n.id === id) hit = n; else n.children.forEach(walk); };
  p.subjects.forEach(walk);
  return hit;
}
