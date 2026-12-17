// Personalised learning pathways (Agent 4, batch 4 part C). Pure, deterministic, explainable, reversible.
//
// A pathway is an ordered list of steps towards goal topics, built from the curriculum's prerequisite
// graph and per-topic evidence. Every step says why it is there and what evidence put it there.
// Nothing is stored here and nothing is applied silently: the learner's own changes (skip, restore,
// move earlier) are a decision log kept beside the computed base steps, so any change can be undone
// by removing it from the log (`undoLastDecision`) and the original pathway always remains available.
//
// Step kinds:
//   re-entry-review      after a long break, a short warm-up on topics studied before
//   fill-gap             a prerequisite of a goal that is not secure yet
//   remediate            an active misconception or weak evidence on a topic already started
//   learn                a new topic whose prerequisites are in place (or earlier in the pathway)
//   progressive-practice a topic that is going well: practice steps up in difficulty
//   return-to-mastered   a demonstrated topic not practised for a long time (retention check)
//   mixed-revision       interleaved questions across topics and subjects (long-term retention)

import type { Subject } from '../contracts/index.ts';
import type { Curriculum } from './curriculum.ts';
import { invalid, tooMany } from './errors.ts';
import type { MasteryStatus, TopicMastery } from './mastery.ts';

export type PathwayStepKind = 're-entry-review' | 'fill-gap' | 'remediate' | 'learn' | 'progressive-practice' | 'return-to-mastered' | 'mixed-revision';

export interface PathwayTopicState {
  readonly topicId: string;
  readonly status: MasteryStatus;
  /** Posterior estimate 0..1 or null. */
  readonly estimate: number | null;
  readonly daysSinceLast: number | null;
  readonly activeMisconceptions?: number;
}

export interface PathwayStep {
  readonly id: string;
  readonly kind: PathwayStepKind;
  readonly topicIds: readonly string[];
  readonly subjects: readonly Subject[];
  /** Suggested difficulty range (1..5), easiest first: progressive difficulty. */
  readonly difficulty: readonly [number, number];
  readonly reasons: readonly string[];
  /** Goals this step leads to (empty for review-only steps). */
  readonly supports: readonly string[];
  /** Set when the learner skipped a step this one depends on. */
  readonly warnings: readonly string[];
}

export type PathwayDecision =
  | { readonly action: 'skip'; readonly stepId: string }
  | { readonly action: 'restore'; readonly stepId: string }
  | { readonly action: 'move-earlier'; readonly stepId: string };

export interface PathwayGap { readonly topicId: string; readonly status: MasteryStatus; readonly blocks: readonly string[] }

export interface Pathway {
  readonly goals: readonly string[];
  /** The computed steps, before any learner decision. Never changed by decisions. */
  readonly base: readonly PathwayStep[];
  readonly decisions: readonly PathwayDecision[];
  /** The steps to follow: base with decisions applied. */
  readonly steps: readonly PathwayStep[];
  readonly skipped: readonly { readonly stepId: string; readonly by: 'learner' }[];
  /** Topics left out because they are already demonstrated and recent, with the reason. */
  readonly alreadySecure: readonly { readonly topicId: string; readonly reason: string }[];
  readonly gaps: readonly PathwayGap[];
  /** Decisions that could not be applied, with the reason (they stay in the log, but have no effect). */
  readonly rejected: readonly { readonly decision: PathwayDecision; readonly reason: string }[];
}

export interface PathwayOptions {
  readonly goals: readonly string[];
  /** Days since the learner last studied anything; triggers a re-entry review after a long break. */
  readonly daysInactive?: number;
  readonly maxSteps?: number;
  /** Include one interleaved mixed-revision step when two or more topics are already under way (default true). */
  readonly mixedRevision?: boolean;
}

export const PATHWAY_RULES = {
  reEntryAfterDays: 21,
  returnAfterDays: 30,
  weakEstimate: 0.6,
  maxSteps: 20,
  maxGoals: 20,
  maxDecisions: 100,
  reEntryTopics: 3,
  mixedTopics: 6,
} as const;

/** Adapter: batch 3 mastery analysis → pathway states. */
export function pathwayStatesFromMastery(mastery: readonly TopicMastery[]): PathwayTopicState[] {
  return mastery.map((m) => ({ topicId: m.topicId, status: m.status, estimate: m.estimate, daysSinceLast: m.signals.daysSinceLast, activeMisconceptions: m.signals.repeatedMistake !== null && m.signals.unresolved ? 1 : 0 }));
}

const secure = (s: PathwayTopicState | undefined) => s !== undefined && s.status === 'demonstrated';

/** Prerequisite-respecting order over `ids` (Kahn's algorithm, ties by id). */
function topoOrder(cur: Curriculum, ids: ReadonlySet<string>): string[] {
  const indeg = new Map([...ids].map((id) => [id, cur.prerequisites(id).filter((p) => ids.has(p)).length]));
  const out: string[] = [];
  const ready = [...ids].filter((id) => indeg.get(id) === 0).sort();
  while (ready.length > 0) {
    const id = ready.shift()!;
    out.push(id);
    for (const d of cur.dependents(id).filter((x) => ids.has(x)).sort()) {
      indeg.set(d, indeg.get(d)! - 1);
      if (indeg.get(d) === 0) { ready.push(d); ready.sort(); }
    }
  }
  return out;
}

function step(cur: Curriculum, kind: PathwayStepKind, topicIds: string[], difficulty: [number, number], reasons: string[], supports: string[]): PathwayStep {
  const subjects = [...new Set(topicIds.map((t) => cur.topic(t)!.subject))].sort();
  return { id: `${kind}:${topicIds.join('+')}`, kind, topicIds, subjects, difficulty, reasons, supports: [...new Set(supports)].sort(), warnings: [] };
}

/** Builds a pathway towards `goals`. Throws on unknown goals or invalid options. */
export function buildPathway(curriculum: Curriculum, states: readonly PathwayTopicState[], options: PathwayOptions): Pathway {
  if (typeof options !== 'object' || options === null || !Array.isArray(options.goals) || options.goals.length === 0) throw invalid('goals');
  if (options.goals.length > PATHWAY_RULES.maxGoals) throw tooMany('goals', PATHWAY_RULES.maxGoals);
  for (const g of options.goals) if (typeof g !== 'string' || curriculum.topic(g) === undefined) throw invalid('goals');
  const maxSteps = options.maxSteps ?? PATHWAY_RULES.maxSteps;
  if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 60) throw invalid('maxSteps');
  const daysInactive = options.daysInactive ?? 0;
  if (!Number.isInteger(daysInactive) || daysInactive < 0 || daysInactive > 3650) throw invalid('daysInactive');
  const state = new Map(states.map((s) => [s.topicId, s]));
  const goals = [...new Set(options.goals)].sort();

  // Topics involved: goals and every transitive prerequisite; who each topic supports.
  const supports = new Map<string, Set<string>>();
  for (const g of goals) for (const t of [g, ...curriculum.allPrerequisites(g)]) {
    if (!supports.has(t)) supports.set(t, new Set());
    supports.get(t)!.add(g);
  }
  const order = topoOrder(curriculum, new Set(supports.keys()));
  const steps: PathwayStep[] = [];
  const alreadySecure: { topicId: string; reason: string }[] = [];
  const gaps: PathwayGap[] = [];

  if (daysInactive >= PATHWAY_RULES.reEntryAfterDays) {
    const studied = order.filter((t) => { const s = state.get(t); return s !== undefined && (s.status === 'demonstrated' || s.status === 'estimated'); });
    const warm = studied.slice(-PATHWAY_RULES.reEntryTopics);
    if (warm.length > 0) steps.push(step(curriculum, 're-entry-review', warm, [1, 2], [`${daysInactive} days since the last study session; a short, easier warm-up on ${warm.length} topic(s) studied before rebuilds momentum before new material.`], warm.flatMap((t) => [...supports.get(t)!])));
  }

  for (const t of order) {
    const s = state.get(t);
    const sup = [...supports.get(t)!];
    const isGoal = goals.includes(t);
    const blocked = isGoal ? [] : sup;
    const unmetPrereqs = curriculum.prerequisites(t).filter((p) => !secure(state.get(p)));
    const status: MasteryStatus = s?.status ?? 'not-yet-studied';
    if (!isGoal && status !== 'demonstrated') gaps.push({ topicId: t, status, blocks: blocked.sort() });
    if (status === 'demonstrated') {
      if ((s!.daysSinceLast ?? 0) >= PATHWAY_RULES.returnAfterDays) {
        steps.push(step(curriculum, 'return-to-mastered', [t], [2, 4], [`Demonstrated before, but not practised for ${s!.daysSinceLast} days; a short mixed check confirms it is still secure before building on it.`], sup));
      } else alreadySecure.push({ topicId: t, reason: `Demonstrated, last practised ${s!.daysSinceLast ?? 0} day(s) ago.` });
      continue;
    }
    if ((s?.activeMisconceptions ?? 0) > 0) {
      steps.push(step(curriculum, 'remediate', [t], [1, 3], [`A misconception keeps recurring on this topic and is not corrected yet; targeted practice on it comes before harder work.`], sup));
      continue;
    }
    if (status === 'not-yet-studied') {
      const kind: PathwayStepKind = isGoal ? 'learn' : 'fill-gap';
      const why = unmetPrereqs.length === 0 ? 'Its prerequisites are already secure.' : `Its prerequisites (${unmetPrereqs.join(', ')}) come earlier in this pathway.`;
      steps.push(step(curriculum, kind, [t], [1, 2], [isGoal ? `New goal topic. ${why}` : `Not studied yet, and ${blocked.length} goal(s) depend on it. ${why}`], sup));
      continue;
    }
    const est = s!.estimate ?? 0;
    if (status === 'insufficient-evidence' || est < PATHWAY_RULES.weakEstimate) {
      const kind: PathwayStepKind = isGoal ? 'remediate' : 'fill-gap';
      steps.push(step(curriculum, kind, [t], [1, 3], [status === 'insufficient-evidence'
        ? 'Started, but too few answers to judge yet; a few more at a comfortable level will tell.'
        : `Estimated ${Math.round(est * 100)}% so far; targeted revision before moving on${isGoal ? '' : ` because ${blocked.length} goal(s) build on it`}.`], sup));
      continue;
    }
    const lo = Math.min(4, Math.max(2, Math.round(est * 5) - 1));
    steps.push(step(curriculum, 'progressive-practice', [t], [lo, Math.min(5, lo + 2)], [`Going well (estimated ${Math.round(est * 100)}%); practice steps up from difficulty ${lo} to ${Math.min(5, lo + 2)} to move towards demonstrated.`], sup));
  }

  if (options.mixedRevision !== false) {
    const underway = order.filter((t) => { const s = state.get(t); return s !== undefined && (s.status === 'estimated' || s.status === 'demonstrated'); });
    if (underway.length >= 2) {
      // Interleave by subject (round-robin) so the mixed set alternates subjects when it can.
      const bySubject = new Map<string, string[]>();
      for (const t of underway) { const sub = curriculum.topic(t)!.subject; bySubject.set(sub, [...(bySubject.get(sub) ?? []), t]); }
      const lanes = [...bySubject.keys()].sort().map((k) => bySubject.get(k)!);
      const mixed: string[] = [];
      for (let i = 0; mixed.length < PATHWAY_RULES.mixedTopics && lanes.some((l) => i < l.length); i++) for (const l of lanes) if (i < l.length && mixed.length < PATHWAY_RULES.mixedTopics) mixed.push(l[i]!);
      steps.push(step(curriculum, 'mixed-revision', mixed, [2, 4], [`Interleaving ${mixed.length} topics${lanes.length > 1 ? ` across ${lanes.length} subjects` : ''} helps long-term retention and choosing the right method.`], mixed.flatMap((t) => [...supports.get(t)!])));
    }
  }

  const base = steps.slice(0, maxSteps);
  return finish(curriculum, { goals, base, decisions: [], alreadySecure, gaps: gaps.sort((a, b) => a.topicId.localeCompare(b.topicId)) });
}

function finish(cur: Curriculum, p: Pick<Pathway, 'goals' | 'base' | 'decisions' | 'alreadySecure' | 'gaps'>): Pathway {
  let order = [...p.base];
  const skipped = new Set<string>();
  const rejected: { decision: PathwayDecision; reason: string }[] = [];
  for (const d of p.decisions) {
    const idx = order.findIndex((s) => s.id === d.stepId);
    if (idx < 0) { rejected.push({ decision: d, reason: 'No such step in this pathway.' }); continue; }
    if (d.action === 'skip') skipped.add(d.stepId);
    else if (d.action === 'restore') { if (!skipped.delete(d.stepId)) rejected.push({ decision: d, reason: 'The step was not skipped.' }); }
    else {
      if (idx === 0) { rejected.push({ decision: d, reason: 'Already first.' }); continue; }
      const prev = order[idx - 1]!;
      const needs = new Set(order[idx]!.topicIds.flatMap((t) => cur.allPrerequisites(t)));
      if (prev.topicIds.some((t) => needs.has(t))) { rejected.push({ decision: d, reason: `It builds on the step before it (${prev.topicIds.join(', ')}); skip that step instead if it is already known.` }); continue; }
      order = [...order.slice(0, idx - 1), order[idx]!, prev, ...order.slice(idx + 1)];
    }
  }
  const skippedTopics = new Set(order.filter((s) => skipped.has(s.id)).flatMap((s) => s.topicIds));
  const steps = order.filter((s) => !skipped.has(s.id)).map((s) => {
    const missing = [...new Set(s.topicIds.flatMap((t) => cur.allPrerequisites(t)).filter((t) => skippedTopics.has(t)))].sort();
    return missing.length === 0 ? s : { ...s, warnings: [`You skipped ${missing.join(', ')}, which this builds on; restore it if this step feels hard.`] };
  });
  return { ...p, steps, skipped: [...skipped].sort().map((stepId) => ({ stepId, by: 'learner' as const })), rejected };
}

/** Records a learner decision. The base pathway is untouched, so the decision can be undone. */
export function decidePathway(curriculum: Curriculum, pathway: Pathway, decision: PathwayDecision): Pathway {
  if (typeof decision !== 'object' || decision === null || !['skip', 'restore', 'move-earlier'].includes(decision.action) || typeof decision.stepId !== 'string') throw invalid('decision');
  if (pathway.decisions.length >= PATHWAY_RULES.maxDecisions) throw tooMany('decisions', PATHWAY_RULES.maxDecisions);
  return finish(curriculum, { ...pathway, decisions: [...pathway.decisions, { action: decision.action, stepId: decision.stepId }] });
}

/** Removes the latest decision. */
export function undoLastDecision(curriculum: Curriculum, pathway: Pathway): Pathway {
  return finish(curriculum, { ...pathway, decisions: pathway.decisions.slice(0, -1) });
}

/** Back to the computed pathway with no decisions. */
export function resetPathway(curriculum: Curriculum, pathway: Pathway): Pathway {
  return finish(curriculum, { ...pathway, decisions: [] });
}
