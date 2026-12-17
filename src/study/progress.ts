// Learning progress dashboard DATA (Agent 4). Structured data only: no rendering, no UI.
// Agent 2 composes any visual representation. All day/week buckets are UTC.

import type { Curriculum } from './curriculum.ts';
import { dayToIso } from './clock.ts';
import type { DifficultyConfig, DifficultyLevel } from './difficulty.ts';
import { DEFAULT_DIFFICULTY_CONFIG, estimateTopic, recommendDifficulty } from './difficulty.ts';
import type { DeckStats } from './flashcards.ts';
import { LIMITS } from './limits.ts';
import type { ActivityKind, LearningEvent } from './memory.ts';
import type { WeaknessReport } from './weakness.ts';
import { analyzeWeaknesses } from './weakness.ts';

export interface Dashboard {
  readonly today: string;
  readonly windowDays: number;
  readonly memoryEnabled: boolean;
  readonly topicMastery: readonly { readonly topicId: string; readonly title: string; readonly mastery: number; readonly uncertainty: number; readonly evidence: 'none' | 'limited' | 'sufficient'; readonly level: DifficultyLevel }[];
  readonly activity: { readonly totalAttempts: number; readonly activeDays: number; readonly days: readonly { readonly day: string; readonly attempts: number; readonly correct: number }[] };
  readonly practiceAccuracy: { readonly overall: number | null; readonly byActivity: readonly { readonly activity: ActivityKind; readonly attempts: number; readonly accuracy: number | null }[] };
  readonly flashcards: DeckStats | null;
  readonly recentlyImproved: readonly { readonly topicId: string; readonly title: string; readonly before: number; readonly after: number }[];
  readonly needsAttention: readonly { readonly topicId: string; readonly title: string; readonly reason: string; readonly status: string }[];
  readonly recommendedNext: readonly { readonly topicId: string; readonly title: string; readonly activity: string }[];
  readonly progressOverTime: readonly { readonly weekStart: string; readonly attempts: number; readonly accuracy: number | null }[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const dayOf = (iso: string) => Math.floor(Date.parse(iso) / 86_400_000);
/** Monday of the UTC week containing `day` (day 0 = 1970-01-01, a Thursday). */
const weekStart = (day: number) => day - ((day + 3) % 7);

export function buildDashboard(events: readonly LearningEvent[], options: {
  readonly today: number;
  readonly memoryEnabled: boolean;
  readonly windowDays?: number;
  readonly curriculum?: Curriculum;
  readonly deck?: DeckStats | null;
  readonly config?: DifficultyConfig;
  readonly report?: WeaknessReport;
}): Dashboard {
  const cfg = options.config ?? DEFAULT_DIFFICULTY_CONFIG;
  const windowDays = Math.max(1, Math.min(LIMITS.historyDays, options.windowDays ?? 90));
  const from = options.today - windowDays + 1;
  const inWindow = events.filter((e) => { const d = dayOf(e.at); return d >= from && d <= options.today; });
  const title = (t: string) => options.curriculum?.topic(t)?.topic.title ?? t;
  const scored = (es: readonly LearningEvent[]) => es.filter((e) => e.outcome !== 'skipped');
  const accuracy = (es: readonly LearningEvent[]) => { const s = scored(es); return s.length === 0 ? null : round2(s.filter((e) => e.outcome === 'correct').length / s.length); };

  const topics = [...new Set(events.map((e) => e.topicId))].sort();
  const topicMastery = topics.map((t) => {
    const est = estimateTopic(t, events, cfg);
    return { topicId: t, title: title(t), mastery: est.mastery, uncertainty: est.uncertainty, evidence: est.evidence, level: recommendDifficulty(t, events, { config: cfg }).level };
  });

  const byDay = new Map<number, { attempts: number; correct: number }>();
  for (const e of inWindow) {
    const d = dayOf(e.at);
    const b = byDay.get(d) ?? { attempts: 0, correct: 0 };
    b.attempts++;
    if (e.outcome === 'correct') b.correct++;
    byDay.set(d, b);
  }
  const activities: ActivityKind[] = ['tutor', 'practice', 'flashcard', 'exam', 'check-my-work'];

  // Recently improved: estimate 14 days ago vs now.
  const cutoff = options.today - 14;
  const recentlyImproved = topics.map((t) => {
    const before = estimateTopic(t, events.filter((e) => dayOf(e.at) <= cutoff), cfg);
    const after = estimateTopic(t, events, cfg);
    return { topicId: t, title: title(t), before: before.mastery, after: after.mastery, gained: after.attempts > before.attempts && after.evidence === 'sufficient' && after.mastery - before.mastery >= 0.1 };
  }).filter((x) => x.gained).map(({ gained: _g, ...rest }) => rest);

  const report = options.report ?? analyzeWeaknesses(events, { today: options.today, config: cfg, ...(options.curriculum === undefined ? {} : { curriculum: options.curriculum }) });
  const attention = report.weaknesses.filter((w) => w.status !== 'insufficient-evidence');
  const seen = new Set<string>();
  const recommendedNext: { topicId: string; title: string; activity: string }[] = [];
  for (const w of report.weaknesses) {
    if (seen.has(w.topicId) || recommendedNext.length >= 5) continue;
    seen.add(w.topicId);
    recommendedNext.push({ topicId: w.topicId, title: w.title, activity: w.nextActivity.description });
  }
  if (options.deck !== undefined && options.deck !== null && options.deck.due > 0 && recommendedNext.length < 5) {
    recommendedNext.push({ topicId: 'flashcards', title: 'Flashcards', activity: `Review ${options.deck.due} due flashcard(s).` });
  }

  const weeks = new Map<number, LearningEvent[]>();
  for (const e of inWindow) { const w = weekStart(dayOf(e.at)); weeks.set(w, [...(weeks.get(w) ?? []), e]); }

  return {
    today: dayToIso(options.today),
    windowDays,
    memoryEnabled: options.memoryEnabled,
    topicMastery,
    activity: {
      totalAttempts: inWindow.length,
      activeDays: byDay.size,
      days: [...byDay.entries()].sort(([a], [b]) => a - b).map(([d, v]) => ({ day: dayToIso(d), ...v })),
    },
    practiceAccuracy: {
      overall: accuracy(inWindow),
      byActivity: activities.map((a) => { const es = inWindow.filter((e) => e.activity === a); return { activity: a, attempts: es.length, accuracy: accuracy(es) }; }).filter((x) => x.attempts > 0),
    },
    flashcards: options.deck ?? null,
    recentlyImproved,
    needsAttention: attention.slice(0, 10).map((w) => ({ topicId: w.topicId, title: w.title, reason: w.summary, status: w.status })),
    recommendedNext,
    progressOverTime: [...weeks.entries()].sort(([a], [b]) => a - b).slice(-12).map(([w, es]) => ({ weekStart: dayToIso(w), attempts: es.length, accuracy: accuracy(es) })),
  };
}
