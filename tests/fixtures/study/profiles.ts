// SYNTHETIC learner profiles for study tests (Agent 4). Event histories are invented patterns,
// not observations of any real person.
import type { Subject } from '../../../src/contracts/index.ts';
import type { LearningEvent, MistakeKind, Outcome } from '../../../src/study/index.ts';

export const BASE_DAY = Date.UTC(2026, 10, 1); // 2026-11-01

export function ev(topicId: string, outcome: Outcome, dayOffset: number, extra: Partial<LearningEvent> = {}, subject: Subject = 'mathematics'): LearningEvent {
  return {
    topicId, subject, activity: 'practice', outcome, hintsUsed: 0, difficulty: 3,
    at: new Date(BASE_DAY + dayOffset * 86_400_000 + 3_600_000).toISOString(),
    ...(outcome === 'incorrect' && extra.mistake === undefined ? { mistake: 'unknown' as MistakeKind } : {}),
    ...extra,
  };
}

/** A learner who has mastered linear equations at the intermediate level. */
export function steadyLearner(): LearningEvent[] {
  return [0, 1, 2, 3, 4, 5].map((d) => ev('math.linear-equations', 'correct', d));
}

/** Repeated conceptual mistakes on quadratics; nothing recorded for its prerequisite. */
export function strugglingQuadratics(): LearningEvent[] {
  return [
    ev('math.quadratics', 'incorrect', 0, { mistake: 'conceptual' }),
    ev('math.quadratics', 'correct', 1, { hintsUsed: 2 }),
    ev('math.quadratics', 'incorrect', 2, { mistake: 'conceptual' }),
    ev('math.quadratics', 'incorrect', 3, { mistake: 'conceptual' }),
    ev('math.quadratics', 'incorrect', 4, { mistake: 'calculation' }),
  ];
}

/** Correct answers that almost always needed hints. */
export function hintDependent(): LearningEvent[] {
  return [0, 1, 2, 3, 4, 5].map((d) => ev('physics.forces', 'correct', d, { hintsUsed: 2 }, 'physics'));
}

/** Alternating results. */
export function inconsistent(): LearningEvent[] {
  return [0, 1, 2, 3, 4, 5, 6, 7].map((d) => ev('bio12.enzymes', d % 2 === 0 ? 'correct' : 'incorrect', d, {}, 'biology'));
}
