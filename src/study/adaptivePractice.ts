// Adaptive practice sessions (batch 5 part G, Agent 4). Pure, deterministic, explainable, reversible.
//
// A session is a short list of practice slots chosen from the learner's own evidence. Every slot says
// why it was chosen and which evidence chose it. The learner can skip, restore, move a slot up or
// down, undo their last change or reset; the computed session is never changed by those decisions.
// There are no points, streaks, badges or rewards; the only feedback is what to practise and why.
//
// Purposes (in priority order):
//   review-after-inactivity  a short warm-up on earlier topics after a long break
//   repeated-misconception   the same misconception confirmed more than once
//   recently-corrected       a mistake corrected recently: one check that the correction held
//   weak-prerequisite        a prerequisite of a weak topic is itself not secure
//   needs-work               confirmed weak evidence on a topic
//   progressive              developing topics, stepping difficulty up
//   transfer                 a secure topic applied in an unfamiliar or cross-topic context
//   retention                a topic not practised for a while (spaced review)
//   mastered-maintenance     a secure topic, occasionally, so it stays secure
// Slots are then interleaved: consecutive slots avoid the same topic and alternate subjects where
// possible (the warm-up stays first).

import type { Subject } from '../contracts/index.ts';
import type { Curriculum } from './curriculum.ts';
import { invalid, tooMany } from './errors.ts';
import type { LearningProfile, ProfileNode, ProfileStatus } from './learningProfile.ts';

export type PracticePurposeKind =
  | 'review-after-inactivity' | 'repeated-misconception' | 'recently-corrected' | 'weak-prerequisite'
  | 'needs-work' | 'progressive' | 'transfer' | 'retention' | 'mastered-maintenance';
export const PRACTICE_PURPOSES: readonly PracticePurposeKind[] = [
  'review-after-inactivity', 'repeated-misconception', 'recently-corrected', 'weak-prerequisite', 'needs-work', 'progressive', 'transfer', 'retention', 'mastered-maintenance',
];

export interface AdaptiveTopicState {
  readonly topicId: string;
  readonly status: ProfileStatus;
  readonly attempts: number;
  /** Misconception ids confirmed at least twice. */
  readonly recurringMisconceptions: readonly string[];
  readonly daysSinceLast: number | null;
  /** Mistakes the learner has corrected, with how long ago (days). */
  readonly corrected?: readonly { readonly misconceptionId: string; readonly daysAgo: number }[];
}

export interface AdaptiveOptions {
  readonly slots?: number;
  readonly daysInactive?: number;
  /** Restrict to these subjects (cross-subject privacy: other subjects are never read). */
  readonly subjects?: readonly Subject[];
}

export interface PracticeSlot {
  readonly id: string;
  readonly purpose: PracticePurposeKind;
  readonly topicIds: readonly string[];
  readonly subjects: readonly Subject[];
  /** 1..5, suggested; progressive slots step up. */
  readonly difficulty: readonly [number, number];
  readonly reason: string;
  readonly evidence: readonly string[];
}

export type SessionDecision =
  | { readonly action: 'skip' | 'restore' | 'move-up' | 'move-down'; readonly slotId: string };

export interface PracticeSession {
  readonly base: readonly PracticeSlot[];
  readonly decisions: readonly SessionDecision[];
  readonly slots: readonly PracticeSlot[];
  readonly skipped: readonly string[];
  readonly rejected: readonly { readonly decision: SessionDecision; readonly reason: string }[];
  /** Topics with too little evidence to choose for, reported rather than guessed. */
  readonly notEnoughEvidence: readonly string[];
  readonly notices: readonly string[];
}

export const ADAPTIVE_RULES = {
  defaultSlots: 6, maxSlots: 12, maxTopics: 500, maxDecisions: 100,
  inactiveAfterDays: 21, warmUpTopics: 2,
  recentCorrectionDays: 7, retentionAfterDays: 14, maintenanceAfterDays: 30,
} as const;

const PRIORITY: Readonly<Record<PracticePurposeKind, number>> = Object.fromEntries(PRACTICE_PURPOSES.map((p, i) => [p, i])) as Record<PracticePurposeKind, number>;
const nonNeg = (n: unknown, max: number) => Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) <= max;
const STATUSES: readonly ProfileStatus[] = ['no-evidence', 'insufficient-evidence', 'needs-work', 'developing', 'secure'];

function validate(states: readonly AdaptiveTopicState[], cur: Curriculum): void {
  if (!Array.isArray(states)) throw invalid('states');
  if (states.length > ADAPTIVE_RULES.maxTopics) throw tooMany('states', ADAPTIVE_RULES.maxTopics);
  const seen = new Set<string>();
  for (const s of states) {
    if (typeof s !== 'object' || s === null || typeof s.topicId !== 'string' || cur.topic(s.topicId) === undefined) throw invalid('states.topicId');
    if (seen.has(s.topicId)) throw invalid('states.duplicate');
    seen.add(s.topicId);
    if (!STATUSES.includes(s.status) || !nonNeg(s.attempts, 100_000)) throw invalid('states.status');
    if (s.daysSinceLast !== null && !nonNeg(s.daysSinceLast, 36_500)) throw invalid('states.daysSinceLast');
    if (!Array.isArray(s.recurringMisconceptions) || s.recurringMisconceptions.length > 20 || !s.recurringMisconceptions.every((m) => typeof m === 'string' && m.length <= 140)) throw invalid('states.recurringMisconceptions');
    if (s.corrected !== undefined && (!Array.isArray(s.corrected) || s.corrected.length > 20 || !s.corrected.every((c) => typeof c?.misconceptionId === 'string' && c.misconceptionId.length <= 140 && nonNeg(c.daysAgo, 36_500)))) throw invalid('states.corrected');
  }
}

/** Builds a practice session from per-topic states. Throws on unknown topics or invalid options. */
export function buildPracticeSession(curriculum: Curriculum, statesIn: readonly AdaptiveTopicState[], options: AdaptiveOptions = {}): PracticeSession {
  validate(statesIn, curriculum);
  const slots = options.slots ?? ADAPTIVE_RULES.defaultSlots;
  if (!Number.isSafeInteger(slots) || slots < 1 || slots > ADAPTIVE_RULES.maxSlots) throw invalid('slots');
  if (options.daysInactive !== undefined && !nonNeg(options.daysInactive, 36_500)) throw invalid('daysInactive');
  const states = statesIn.filter((s) => options.subjects === undefined || options.subjects.includes(curriculum.topic(s.topicId)!.subject));
  const byId = new Map(states.map((s) => [s.topicId, s]));
  const subj = (id: string) => curriculum.topic(id)!.subject;
  const make = (purpose: PracticePurposeKind, topicIds: string[], difficulty: [number, number], reason: string, evidence: string[]): PracticeSlot =>
    ({ id: `${purpose}:${topicIds.join('+')}`, purpose, topicIds, subjects: [...new Set(topicIds.map(subj))].sort(), difficulty, reason, evidence });

  const candidates: PracticeSlot[] = [];
  const notEnoughEvidence = states.filter((s) => s.status === 'no-evidence' || s.status === 'insufficient-evidence').map((s) => s.topicId).sort();
  const started = states.filter((s) => s.attempts > 0 && s.daysSinceLast !== null);

  if ((options.daysInactive ?? 0) >= ADAPTIVE_RULES.inactiveAfterDays && started.length > 0) {
    const warm = [...started].sort((a, b) => a.daysSinceLast! - b.daysSinceLast! || a.topicId.localeCompare(b.topicId)).slice(0, ADAPTIVE_RULES.warmUpTopics).map((s) => s.topicId);
    candidates.push(make('review-after-inactivity', warm, [1, 2], `A short, easy warm-up after ${options.daysInactive} days away, on what you studied most recently.`, warm.map((t) => `${t}: last practised ${byId.get(t)!.daysSinceLast} days ago`)));
  }
  for (const s of states) {
    const conf = s.status === 'needs-work' || s.status === 'developing' || s.status === 'secure';
    if (s.recurringMisconceptions.length > 0) {
      candidates.push(make('repeated-misconception', [s.topicId], [2, 3], 'The same misconception has been confirmed more than once; practice that contrasts the right and wrong idea.', s.recurringMisconceptions.map((m) => `misconception ${m} confirmed repeatedly`)));
    }
    const recent = (s.corrected ?? []).filter((c) => c.daysAgo <= ADAPTIVE_RULES.recentCorrectionDays);
    if (recent.length > 0) {
      candidates.push(make('recently-corrected', [s.topicId], [2, 3], 'You corrected a mistake here recently; one question checks that the correction has held.', recent.map((c) => `${c.misconceptionId} corrected ${c.daysAgo} days ago`)));
    }
    if (s.status === 'needs-work' || s.status === 'developing') {
      const weakPre = curriculum.prerequisites(s.topicId).filter((p) => { const ps = byId.get(p); return ps !== undefined && (ps.status === 'needs-work' || ps.status === 'insufficient-evidence'); });
      for (const p of weakPre) {
        candidates.push(make('weak-prerequisite', [p], [1, 2], `${s.topicId} builds on ${p}, which is not secure yet; strengthening it first makes ${s.topicId} easier.`, [`${p}: ${byId.get(p)!.status}`, `${s.topicId}: ${s.status}`]));
      }
    }
    if (s.status === 'needs-work') candidates.push(make('needs-work', [s.topicId], [1, 3], 'Confirmed answers here show it needs more work.', [`${s.topicId}: needs work over ${s.attempts} attempts`]));
    if (s.status === 'developing') candidates.push(make('progressive', [s.topicId], [2, 4], 'This is going well; questions step up in difficulty.', [`${s.topicId}: developing over ${s.attempts} attempts`]));
    if (conf && s.daysSinceLast !== null && s.status !== 'secure' && s.daysSinceLast >= ADAPTIVE_RULES.retentionAfterDays) {
      candidates.push(make('retention', [s.topicId], [2, 3], `Not practised for ${s.daysSinceLast} days; a spaced review helps it stick.`, [`${s.topicId}: last practised ${s.daysSinceLast} days ago`]));
    }
    if (s.status === 'secure' && s.daysSinceLast !== null) {
      if (s.daysSinceLast >= ADAPTIVE_RULES.maintenanceAfterDays) candidates.push(make('mastered-maintenance', [s.topicId], [3, 4], `Secure, but not practised for ${s.daysSinceLast} days; one check keeps it secure.`, [`${s.topicId}: secure, last practised ${s.daysSinceLast} days ago`]));
      const dependents = curriculum.dependents(s.topicId).filter((d) => byId.has(d));
      candidates.push(make('transfer', dependents.length > 0 ? [s.topicId, dependents.sort()[0]!] : [s.topicId], [3, 5], 'Secure here, so the next step is applying it in a less familiar context.', [`${s.topicId}: secure`]));
    }
  }
  // One slot per id; per-topic priority: the most urgent purpose for a topic wins its first slot.
  const unique = [...new Map(candidates.map((c) => [c.id, c])).values()].sort((a, b) => PRIORITY[a.purpose] - PRIORITY[b.purpose] || a.id.localeCompare(b.id));
  const chosen: PracticeSlot[] = [];
  const perTopic = new Map<string, number>();
  for (const c of unique) {
    if (chosen.length >= slots) break;
    if (c.topicIds.some((t) => (perTopic.get(t) ?? 0) >= 2)) continue;
    chosen.push(c);
    for (const t of c.topicIds) perTopic.set(t, (perTopic.get(t) ?? 0) + 1);
  }
  const base = interleave(chosen);
  const notices: string[] = [];
  if (base.length === 0) notices.push(notEnoughEvidence.length > 0 ? 'There is not enough evidence yet to choose practice; a short mixed check would help.' : 'Nothing needs practice right now.');
  if (notEnoughEvidence.length > 0) notices.push(`${notEnoughEvidence.length} topic(s) have too little evidence to judge; they are not treated as weak.`);
  return finish({ base, decisions: [], notEnoughEvidence, notices });
}

/** Keeps a warm-up first, then avoids repeating a topic or subject back to back where possible. */
function interleave(slots: readonly PracticeSlot[]): PracticeSlot[] {
  const head = slots.filter((s) => s.purpose === 'review-after-inactivity');
  const rest = slots.filter((s) => s.purpose !== 'review-after-inactivity');
  const out = [...head];
  while (rest.length > 0) {
    const prev = out[out.length - 1];
    const score = (s: PracticeSlot) => prev === undefined ? 0 : (s.topicIds.some((t) => prev.topicIds.includes(t)) ? 2 : 0) + (s.subjects.some((x) => prev.subjects.includes(x)) ? 1 : 0);
    let best = 0;
    for (let i = 1; i < rest.length; i++) if (score(rest[i]!) < score(rest[best]!)) best = i;
    out.push(rest.splice(best, 1)[0]!);
  }
  return out;
}

function finish(p: Pick<PracticeSession, 'base' | 'decisions' | 'notEnoughEvidence' | 'notices'>): PracticeSession {
  let order = [...p.base];
  const skipped = new Set<string>();
  const rejected: { decision: SessionDecision; reason: string }[] = [];
  for (const d of p.decisions) {
    const i = order.findIndex((s) => s.id === d.slotId);
    if (i < 0) { rejected.push({ decision: d, reason: 'No such slot in this session.' }); continue; }
    if (d.action === 'skip') { if (skipped.has(d.slotId)) rejected.push({ decision: d, reason: 'Already skipped.' }); else skipped.add(d.slotId); }
    else if (d.action === 'restore') { if (!skipped.delete(d.slotId)) rejected.push({ decision: d, reason: 'The slot was not skipped.' }); }
    else {
      const j = d.action === 'move-up' ? i - 1 : i + 1;
      if (j < 0 || j >= order.length) { rejected.push({ decision: d, reason: d.action === 'move-up' ? 'Already first.' : 'Already last.' }); continue; }
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
  }
  return { ...p, slots: order.filter((s) => !skipped.has(s.id)), skipped: [...skipped].sort(), rejected };
}

/** Records a learner decision; the computed session is untouched, so it can be undone. */
export function decidePracticeSession(session: PracticeSession, decision: SessionDecision): PracticeSession {
  if (typeof decision !== 'object' || decision === null || !['skip', 'restore', 'move-up', 'move-down'].includes(decision.action) || typeof decision.slotId !== 'string' || decision.slotId.length > 300) throw invalid('decision');
  if (session.decisions.length >= ADAPTIVE_RULES.maxDecisions) throw tooMany('decisions', ADAPTIVE_RULES.maxDecisions);
  return finish({ ...session, decisions: [...session.decisions, { action: decision.action, slotId: decision.slotId }] });
}

export function undoPracticeDecision(session: PracticeSession): PracticeSession {
  return finish({ ...session, decisions: session.decisions.slice(0, -1) });
}

export function resetPracticeSession(session: PracticeSession): PracticeSession {
  return finish({ ...session, decisions: [] });
}

/** Adapter: learning profile topic nodes plus last-practised days → adaptive states. */
export function adaptiveStatesFromProfile(profile: LearningProfile, lastPractised: Readonly<Record<string, number>>, corrected: Readonly<Record<string, AdaptiveTopicState['corrected']>> = {}): AdaptiveTopicState[] {
  const out: AdaptiveTopicState[] = [];
  const walk = (n: ProfileNode) => {
    if (n.level === 'topic') {
      out.push({
        topicId: n.id, status: n.status, attempts: n.attempts, recurringMisconceptions: n.recurringMisconceptions,
        daysSinceLast: Object.hasOwn(lastPractised, n.id) ? lastPractised[n.id]! : null,
        ...(Object.hasOwn(corrected, n.id) ? { corrected: corrected[n.id]! } : {}),
      });
      return;
    }
    n.children.forEach(walk);
  };
  profile.subjects.forEach(walk);
  return out;
}
