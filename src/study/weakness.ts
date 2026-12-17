// Weakness identification (F27, F28; Agent 4).
//
// Describes PATTERNS IN RECORDED WORK, never the person. Every finding carries its evidence,
// a confidence value and a status that separates demonstrated patterns from emerging ones and
// from topics where there is not yet enough evidence to say anything. Wording is neutral and
// actionable ("calculation slips recurred on this topic"), never a judgement of ability.

import type { Subject } from '../contracts/index.ts';
import type { Curriculum } from './curriculum.ts';
import type { DifficultyConfig, DifficultyLevel, TopicEstimate } from './difficulty.ts';
import { DEFAULT_DIFFICULTY_CONFIG, estimateTopic, recommendDifficulty } from './difficulty.ts';
import type { LearningEvent } from './memory.ts';

export type WeaknessKind =
  | 'repeated-conceptual-mistakes' | 'repeated-calculation-mistakes' | 'topic-difficulty'
  | 'inconsistent-performance' | 'hint-dependence' | 'needs-revision' | 'possible-prerequisite-gap';

export type EvidenceStatus = 'demonstrated' | 'emerging' | 'insufficient-evidence';

export type NextActivityKind = 'worked-example' | 'targeted-practice' | 'prerequisite-review' | 'flashcard-review' | 'unassisted-practice' | 'mixed-practice' | 'concept-explanation';

export interface Weakness {
  readonly kind: WeaknessKind;
  readonly topicId: string;
  readonly title: string;
  readonly subject: Subject;
  readonly status: EvidenceStatus;
  /** 0..1, how strongly the recorded evidence supports the finding. */
  readonly confidence: number;
  readonly summary: string;
  readonly evidence: readonly string[];
  readonly recommendedMaterial: readonly string[];
  readonly suggestedLevel: DifficultyLevel;
  readonly nextActivity: { readonly kind: NextActivityKind; readonly description: string };
}

export interface WeaknessReport {
  readonly weaknesses: readonly Weakness[];
  /** Topics with some attempts but too few to draw conclusions. */
  readonly insufficientEvidence: readonly { readonly topicId: string; readonly attempts: number; readonly needed: number }[];
  readonly estimates: readonly TopicEstimate[];
}

export interface WeaknessOptions {
  readonly curriculum?: Curriculum;
  readonly config?: DifficultyConfig;
  readonly subject?: Subject;
  /** UTC day used for revision checks. */
  readonly today: number;
  /** Days without practice after which a mastered topic is suggested for revision. */
  readonly revisionAfterDays?: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
/** Saturating evidence confidence: 2 observations → 0.4, 4 → 0.57, 8 → 0.73; capped at 0.95. */
const confidenceFrom = (n: number) => round2(Math.min(0.95, n / (n + 3)));

function dayOf(iso: string): number { return Math.floor(Date.parse(iso) / 86_400_000); }

const SEVERITY: { readonly [K in WeaknessKind]: number } = {
  'possible-prerequisite-gap': 7, 'repeated-conceptual-mistakes': 6, 'topic-difficulty': 5, 'repeated-calculation-mistakes': 4,
  'inconsistent-performance': 3, 'hint-dependence': 2, 'needs-revision': 1,
};
const STATUS_RANK: { readonly [K in EvidenceStatus]: number } = { 'demonstrated': 2, 'emerging': 1, 'insufficient-evidence': 0 };

export function analyzeWeaknesses(events: readonly LearningEvent[], options: WeaknessOptions): WeaknessReport {
  const cfg = options.config ?? DEFAULT_DIFFICULTY_CONFIG;
  const cur = options.curriculum;
  const revisionAfter = Math.max(7, Math.min(180, options.revisionAfterDays ?? 21));
  const relevant = events.filter((e) => options.subject === undefined || e.subject === options.subject);
  const topicIds = [...new Set(relevant.map((e) => e.topicId))].sort();
  const weaknesses: Weakness[] = [];
  const insufficient: { topicId: string; attempts: number; needed: number }[] = [];
  const estimates: TopicEstimate[] = [];
  const estimateCache = new Map<string, TopicEstimate>();
  const est = (t: string) => { let e = estimateCache.get(t); if (e === undefined) { e = estimateTopic(t, relevant, cfg); estimateCache.set(t, e); } return e; };

  for (const topicId of topicIds) {
    const own = relevant.filter((e) => e.topicId === topicId && e.outcome !== 'skipped');
    const estimate = est(topicId);
    estimates.push(estimate);
    if (own.length === 0) continue;
    const subject = own[own.length - 1]!.subject;
    const info = cur?.topic(topicId);
    const title = info?.topic.title ?? topicId;
    const material = info === undefined ? ['Your class notes on this topic.'] : [
      ...info.topic.objectives.map((o) => `Objective: ${o}`),
      ...(info.alignment === 'synthetic-example' ? ['(Objectives come from a synthetic example curriculum.)'] : []),
    ];
    const rec = recommendDifficulty(topicId, relevant, { config: cfg });
    const lowerLevel: DifficultyLevel = rec.level === 'advanced' ? 'intermediate' : 'beginner';
    const mistakes = own.filter((e) => e.outcome === 'incorrect' || e.outcome === 'partially-correct');
    const enough = own.length >= cfg.minEvidence;
    const recentMistakes = own.slice(-cfg.recentWindow * 2).filter((e) => e.outcome === 'incorrect' || e.outcome === 'partially-correct');
    const resolved = own.length >= cfg.minEvidence && own.slice(-cfg.minEvidence).every((e) => e.outcome === 'correct');
    const add = (w: Omit<Weakness, 'topicId' | 'title' | 'subject' | 'recommendedMaterial'> & { recommendedMaterial?: readonly string[] }) =>
      weaknesses.push({ topicId, title, subject, recommendedMaterial: material, ...w });

    if (!enough && mistakes.length < 2) insufficient.push({ topicId, attempts: own.length, needed: cfg.minEvidence });

    // Repeated conceptual and calculation mistakes.
    for (const [kind, mistakeKinds, label, activity] of [
      ['repeated-conceptual-mistakes', ['conceptual'], 'conceptual misunderstandings', { kind: 'concept-explanation', description: `Revisit the explanation of ${title}, then try one question at the ${lowerLevel} level without hints.` }],
      ['repeated-calculation-mistakes', ['calculation', 'procedural', 'notation'], 'calculation or method slips', { kind: 'targeted-practice', description: `Do three short ${title} calculations, checking each step before moving on.` }],
    ] as const) {
      // Only recent work counts, and a pattern followed by sustained success is treated as resolved.
      const hits = recentMistakes.filter((e) => e.mistake !== undefined && (mistakeKinds as readonly string[]).includes(e.mistake));
      if (hits.length < 2 || resolved) continue;
      add({
        kind, status: hits.length >= 3 && enough ? 'demonstrated' : 'emerging', confidence: confidenceFrom(hits.length),
        summary: `${hits.length} ${label} were recorded on ${title}.`,
        evidence: [`${hits.length} of ${own.length} recorded attempts on this topic had ${label}.`, `Most recent on ${hits[hits.length - 1]!.at.slice(0, 10)}.`],
        suggestedLevel: lowerLevel, nextActivity: activity,
      });
    }

    // Topic difficulty (low mastery with enough evidence).
    if (enough && estimate.mastery < cfg.demoteMastery) {
      add({
        kind: 'topic-difficulty', status: 'demonstrated', confidence: round2(Math.max(0.3, 1 - estimate.uncertainty * 2)),
        summary: `${title} has been challenging in recent practice.`,
        evidence: [`Estimated mastery ${Math.round(estimate.mastery * 100)}% (±${Math.round(estimate.uncertainty * 100)}%) over ${estimate.attempts} attempts.`],
        suggestedLevel: lowerLevel, nextActivity: { kind: 'worked-example', description: `Study one worked example of ${title}, then practise at the ${lowerLevel} level.` },
      });
    } else if (!enough && mistakes.length >= 2) {
      add({
        kind: 'topic-difficulty', status: 'insufficient-evidence', confidence: confidenceFrom(mistakes.length) / 2,
        summary: `Some early mistakes on ${title}; more practice is needed before drawing conclusions.`,
        evidence: [`${mistakes.length} of ${own.length} attempts had mistakes; ${cfg.minEvidence} attempts are needed for a reliable estimate.`],
        suggestedLevel: rec.level, nextActivity: { kind: 'targeted-practice', description: `Try a few more ${title} questions so progress can be measured.` },
      });
    }

    // Inconsistent performance: frequent switching between correct and incorrect.
    if (own.length >= 6) {
      const binary = own.map((e) => e.outcome === 'correct');
      let switches = 0;
      for (let i = 1; i < binary.length; i++) if (binary[i] !== binary[i - 1]) switches++;
      const rate = switches / (binary.length - 1);
      const right = binary.filter(Boolean).length;
      if (rate >= 0.5 && right >= 2 && binary.length - right >= 2) {
        add({
          kind: 'inconsistent-performance', status: own.length >= 8 ? 'demonstrated' : 'emerging', confidence: confidenceFrom(switches),
          summary: `Results on ${title} vary from one attempt to the next.`,
          evidence: [`${right} correct and ${binary.length - right} not fully correct, alternating ${switches} times in ${binary.length} attempts.`],
          suggestedLevel: rec.level, nextActivity: { kind: 'mixed-practice', description: `Practise ${title} in a mixed set and compare correct and incorrect attempts to find what differs.` },
        });
      }
    }

    // Hint dependence.
    const recent = own.slice(-cfg.recentWindow);
    const hinted = recent.filter((e) => e.hintsUsed > 0);
    if (recent.length >= 4 && hinted.length / recent.length >= 0.6) {
      const avg = round2(recent.reduce((a, e) => a + e.hintsUsed, 0) / recent.length);
      add({
        kind: 'hint-dependence', status: recent.length >= cfg.minEvidence && hinted.length / recent.length >= 0.75 ? 'demonstrated' : 'emerging', confidence: confidenceFrom(hinted.length),
        summary: `Most recent ${title} attempts used hints.`,
        evidence: [`${hinted.length} of the last ${recent.length} attempts used hints (average ${avg} per attempt).`],
        suggestedLevel: rec.level, nextActivity: { kind: 'unassisted-practice', description: `Try one ${title} question at the ${rec.level} level without hints first, then check your work.` },
      });
    }

    // Revision: topic previously going well, not practised for a while.
    const last = dayOf(own[own.length - 1]!.at);
    const gap = options.today - last;
    if (enough && estimate.mastery >= cfg.promoteMastery && gap >= revisionAfter) {
      add({
        kind: 'needs-revision', status: 'emerging', confidence: round2(Math.min(0.9, gap / (gap + revisionAfter))),
        summary: `${title} has not been practised for ${gap} days.`,
        evidence: [`Last practised ${gap} days ago; earlier mastery estimate ${Math.round(estimate.mastery * 100)}%.`],
        suggestedLevel: rec.level, nextActivity: { kind: 'flashcard-review', description: `Review ${title} flashcards and try one question to refresh it.` },
      });
    }

    // Possible prerequisite gap.
    if (cur !== undefined && !resolved && mistakes.length >= 2 && (estimate.mastery < cfg.demoteMastery || mistakes.filter((e) => e.mistake === 'conceptual').length >= 2)) {
      const gaps = cur.prerequisites(topicId).filter((p) => {
        const pe = est(p);
        return pe.evidence === 'none' || pe.mastery < cfg.promoteMastery;
      });
      if (gaps.length > 0) {
        const names = gaps.map((g) => cur.topic(g)?.topic.title ?? g);
        add({
          kind: 'possible-prerequisite-gap', status: gaps.some((g) => est(g).evidence === 'sufficient') ? 'emerging' : 'insufficient-evidence',
          confidence: round2(confidenceFrom(mistakes.length) * 0.6),
          summary: `Difficulties on ${title} may relate to earlier topics: ${names.join(', ')}.`,
          evidence: [`${mistakes.length} mistakes on ${title}.`, ...gaps.map((g) => { const pe = est(g); return pe.evidence === 'none' ? `${cur.topic(g)?.topic.title ?? g}: no recorded practice.` : `${cur.topic(g)?.topic.title ?? g}: estimated mastery ${Math.round(pe.mastery * 100)}%.`; })],
          recommendedMaterial: gaps.flatMap((g) => (cur.topic(g)?.topic.objectives ?? []).map((o) => `Prerequisite objective: ${o}`)),
          suggestedLevel: 'beginner', nextActivity: { kind: 'prerequisite-review', description: `Review ${names[0]} briefly, then return to ${title}.` },
        });
      }
    }
  }

  weaknesses.sort((a, b) => STATUS_RANK[b.status] - STATUS_RANK[a.status] || SEVERITY[b.kind] - SEVERITY[a.kind] || b.confidence - a.confidence || (a.topicId < b.topicId ? -1 : 1));
  return { weaknesses, insufficientEvidence: insufficient, estimates };
}

/** Topics with demonstrated or emerging weaknesses, most important first (for StudyService.weakTopics). */
export function weakTopicIds(report: WeaknessReport): string[] {
  const out: string[] = [];
  for (const w of report.weaknesses) if (w.status !== 'insufficient-evidence' && w.kind !== 'needs-revision' && !out.includes(w.topicId)) out.push(w.topicId);
  return out;
}
