// Targeted practice recommendations (F28, Agent 4).
//
// Selects exercises from a question bank using the current subject, recorded mistakes,
// proficiency estimates, difficulty preference, spaced-review needs and the learner's own
// goals. Reproducible: the same inputs and seed always give the same plan. Questions attempted
// recently are avoided, a question never appears twice in a plan, and no single topic takes
// more than half of a mixed plan.

import type { Subject } from '../contracts/index.ts';
import type { Curriculum } from './curriculum.ts';
import type { DifficultyConfig, DifficultyLevel } from './difficulty.ts';
import { DEFAULT_DIFFICULTY_CONFIG, difficultyOfLevel, estimateTopic, recommendDifficulty } from './difficulty.ts';
import { invalid, tooMany } from './errors.ts';
import type { BankQuestion, QuestionBank } from './exams.ts';
import { LIMITS } from './limits.ts';
import type { DifficultyPreference, LearningEvent } from './memory.ts';
import { questionKey } from './memory.ts';
import { isId, seededRandom, shuffled } from './text.ts';
import { analyzeWeaknesses } from './weakness.ts';

export type PracticePurpose = 'mistake-correction' | 'prerequisite-review' | 'goal' | 'reinforcement' | 'spaced-review' | 'progressive' | 'transfer' | 'mixed';

export interface StudyGoal {
  readonly topicId: string;
  /** Optional target date (YYYY-MM-DD), for example an upcoming test the learner mentioned. */
  readonly by?: string;
}

export interface PracticeItem {
  readonly questionId: string;
  readonly topicId: string;
  readonly difficulty: number;
  readonly purpose: PracticePurpose;
  readonly reason: string;
}

export interface PracticePlan { readonly items: readonly PracticeItem[]; readonly warnings: readonly string[]; readonly seed: string }

export interface PracticeRequest {
  readonly bank: QuestionBank;
  readonly events: readonly LearningEvent[];
  readonly count: number;
  readonly seed: string;
  /** Current UTC day. */
  readonly today: number;
  readonly subject?: Subject;
  readonly curriculum?: Curriculum;
  readonly goals?: readonly StudyGoal[];
  readonly preference?: DifficultyPreference;
  /** Topics with flashcards due (from the deck). */
  readonly dueTopics?: readonly string[];
  /** Days within which an attempted question is not repeated (default 3). */
  readonly avoidRepeatDays?: number;
  readonly config?: DifficultyConfig;
}

const ORDER: readonly PracticePurpose[] = ['mistake-correction', 'prerequisite-review', 'goal', 'reinforcement', 'spaced-review', 'progressive', 'transfer', 'mixed'];

interface Slot { readonly topicId: string; readonly level: DifficultyLevel; readonly purpose: PracticePurpose; readonly reason: string; readonly transfer?: boolean }

export function recommendPractice(req: PracticeRequest): PracticePlan {
  if (!Number.isSafeInteger(req.count) || req.count < 1) throw invalid('count');
  if (req.count > LIMITS.practiceItems) throw tooMany('count', LIMITS.practiceItems);
  if (typeof req.seed !== 'string' || req.seed.length === 0 || req.seed.length > 128) throw invalid('seed');
  if (!Number.isSafeInteger(req.today) || req.today < 0) throw invalid('today');
  const goals = req.goals ?? [];
  if (goals.length > LIMITS.goals) throw tooMany('goals', LIMITS.goals);
  for (const g of goals) {
    if (!isId(g.topicId)) throw invalid('goals.topicId');
    if (g.by !== undefined && (typeof g.by !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(g.by) || !Number.isFinite(Date.parse(`${g.by}T00:00:00Z`)))) throw invalid('goals.by');
  }
  const cfg = req.config ?? DEFAULT_DIFFICULTY_CONFIG;
  const events = req.events.filter((e) => req.subject === undefined || e.subject === req.subject);
  const random = seededRandom(`practice:${req.seed}`);
  const warnings: string[] = [];
  const title = (t: string) => req.curriculum?.topic(t)?.topic.title ?? t;
  const fixedLevel: DifficultyLevel | undefined = req.preference === undefined || req.preference === 'adaptive' ? undefined : req.preference;
  const levelFor = (t: string) => fixedLevel ?? recommendDifficulty(t, events, { config: cfg }).level;

  // Recently attempted questions (fingerprints only).
  const avoidDays = Math.max(0, Math.min(60, req.avoidRepeatDays ?? 3));
  const recentKeys = new Set(events.filter((e) => e.questionKey !== undefined && req.today - Math.floor(Date.parse(e.at) / 86_400_000) < avoidDays).map((e) => e.questionKey!));
  const isRecent = (q: BankQuestion) => recentKeys.has(questionKey(q.id)) || recentKeys.has(questionKey(q.prompt));

  const report = analyzeWeaknesses(events, { today: req.today, config: cfg, ...(req.curriculum === undefined ? {} : { curriculum: req.curriculum }), ...(req.subject === undefined ? {} : { subject: req.subject }) });
  const queues = new Map<PracticePurpose, Slot[]>(ORDER.map((p) => [p, []]));
  const push = (s: Slot) => queues.get(s.purpose)!.push(s);

  for (const w of report.weaknesses) {
    if (w.status === 'insufficient-evidence' && w.kind !== 'topic-difficulty' && w.kind !== 'possible-prerequisite-gap') continue;
    if (w.kind === 'repeated-conceptual-mistakes' || w.kind === 'repeated-calculation-mistakes') push({ topicId: w.topicId, level: fixedLevel ?? w.suggestedLevel, purpose: 'mistake-correction', reason: w.summary });
    else if (w.kind === 'possible-prerequisite-gap' && req.curriculum !== undefined) {
      for (const p of req.curriculum.prerequisites(w.topicId)) push({ topicId: p, level: 'beginner', purpose: 'prerequisite-review', reason: `Supports ${w.title}.` });
    } else if (w.kind === 'topic-difficulty' || w.kind === 'hint-dependence' || w.kind === 'inconsistent-performance') push({ topicId: w.topicId, level: fixedLevel ?? w.suggestedLevel, purpose: 'reinforcement', reason: w.summary });
    else if (w.kind === 'needs-revision') push({ topicId: w.topicId, level: levelFor(w.topicId), purpose: 'spaced-review', reason: w.summary });
  }
  // Goals, nearest deadline first.
  const goalOrder = [...goals].sort((a, b) => (a.by ?? '9999') < (b.by ?? '9999') ? -1 : (a.by ?? '9999') > (b.by ?? '9999') ? 1 : a.topicId < b.topicId ? -1 : 1);
  for (const g of goalOrder) {
    const daysLeft = g.by === undefined ? null : Math.floor(Date.parse(`${g.by}T00:00:00Z`) / 86_400_000) - req.today;
    if (daysLeft !== null && daysLeft < 0) { warnings.push('A goal date has already passed; it was ignored.'); continue; }
    push({ topicId: g.topicId, level: levelFor(g.topicId), purpose: 'goal', reason: daysLeft === null ? `Your goal: ${title(g.topicId)}.` : `Your goal: ${title(g.topicId)} in ${daysLeft} day(s).` });
  }
  for (const t of req.dueTopics ?? []) if (isId(t)) push({ topicId: t, level: levelFor(t), purpose: 'spaced-review', reason: `Flashcards for ${title(t)} are due.` });
  const practised = [...new Set(events.map((e) => e.topicId))].sort();
  for (const t of practised) {
    const rec = recommendDifficulty(t, events, { config: cfg });
    if (rec.change === 'increase') push({ topicId: t, level: fixedLevel ?? rec.level, purpose: 'progressive', reason: rec.reasons[0] ?? 'Ready for harder questions.' });
    const est = estimateTopic(t, events, cfg);
    if (est.evidence === 'sufficient' && est.mastery >= cfg.promoteMastery) push({ topicId: t, level: levelFor(t), purpose: 'transfer', reason: `Apply ${title(t)} in a new context.`, transfer: true });
  }
  // Mixed: topics of the subject in the bank, seeded order.
  const bankTopics = [...new Set(req.bank.questions.filter((q) => req.subject === undefined || q.subject === req.subject).map((q) => q.topicId))].sort();
  for (const t of shuffled(bankTopics, random)) push({ topicId: t, level: levelFor(t), purpose: 'mixed', reason: 'Mixed practice keeps earlier topics fresh.' });

  // Allocation: round-robin over purposes in priority order.
  const chosen: PracticeItem[] = [];
  const used = new Set<string>();
  const perTopic = new Map<string, number>();
  const distinctTopics = new Set(ORDER.flatMap((p) => queues.get(p)!.map((s) => s.topicId))).size;
  const topicCap = distinctTopics <= 1 ? req.count : Math.max(1, Math.ceil(req.count / 2));
  let skippedRecent = 0;

  const pick = (slot: Slot): BankQuestion | undefined => {
    const target = difficultyOfLevel(slot.level);
    const candidates = req.bank.questions.filter((q) => q.topicId === slot.topicId && !used.has(q.id) &&
      (req.subject === undefined || q.subject === req.subject) && (slot.transfer !== true || q.transfer === true));
    const fresh = candidates.filter((q) => !isRecent(q));
    skippedRecent += candidates.length - fresh.length;
    const ranked = shuffled(fresh, random).sort((a, b) => Math.abs(a.difficulty - target) - Math.abs(b.difficulty - target));
    return ranked[0];
  };

  let progress = true;
  while (chosen.length < req.count && progress) {
    progress = false;
    for (const purpose of ORDER) {
      if (chosen.length >= req.count) break;
      const queue = queues.get(purpose)!;
      while (queue.length > 0) {
        const slot = queue.shift()!;
        if ((perTopic.get(slot.topicId) ?? 0) >= topicCap) continue;
        const q = pick(slot);
        if (q === undefined) continue;
        used.add(q.id);
        perTopic.set(slot.topicId, (perTopic.get(slot.topicId) ?? 0) + 1);
        chosen.push({ questionId: q.id, topicId: q.topicId, difficulty: q.difficulty, purpose, reason: slot.reason });
        // Re-queue reinforcement and mistake correction so weak topics can get a second item.
        if (purpose === 'mistake-correction' || purpose === 'reinforcement' || purpose === 'goal') queue.push(slot);
        progress = true;
        break;
      }
    }
  }
  if (chosen.length < req.count) warnings.push(`Only ${chosen.length} suitable questions were available without repeating recent work.`);
  if (skippedRecent > 0) warnings.push('Recently attempted questions were skipped to avoid repetition.');
  if (events.length === 0) warnings.push('No learning history is available (memory may be off), so the plan is based on goals and mixed practice only.');
  return { items: chosen, warnings: [...new Set(warnings)], seed: req.seed };
}
