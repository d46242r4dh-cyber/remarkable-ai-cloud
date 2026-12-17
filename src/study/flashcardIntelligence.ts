// Flashcard intelligence (Agent 4, batch 4 part H). Pure functions over decks: nothing here stores
// anything. Every derived structure (concept groups, revision diffs, forecasts, recommendations) is
// computed on demand from the deck, so deleting the deck or turning memory off leaves nothing behind;
// the only persistent write path stays saveDeck / deleteDeck with their existing controls.
//
//   concept grouping      cards on the same topic whose fronts share key terms (two or more shared
//                         terms, covering at least half of the smaller set; question words ignored)
//   corrections           corrected content is due again today (the learned fact changed), with a
//                         correction tag kept for provenance; history is preserved
//   deck revision         added / removed / edited / corrected cards between two decks
//   course separation     only cards whose topic belongs to a course; unclassified cards are left out
//   retention scheduling  estimated recall (0.9 at the due date, falling with overdue time),
//                         a day-by-day due forecast and the cards most at risk
//   recommendations       at most three, each with evidence and reasoning; never more cards than the
//                         learner's daily limit

import type { Curriculum } from './curriculum.ts';
import { invalid } from './errors.ts';
import type { Card, CardEdit, Deck } from './flashcards.ts';
import { adoptRevision, createDeck, UNCLASSIFIED } from './flashcards.ts';
import { isDifficult, isForgotten } from './deckTools.ts';
import { tokens } from './text.ts';

const QUESTION_WORDS = new Set(['what', 'which', 'who', 'does', 'how', 'why', 'when', 'where', 'name', 'happens', 'describe', 'explain', 'define', 'give', 'state']);
/** Shared key terms relative to the smaller set; at least two shared terms are needed. */
const overlap = (a: ReadonlySet<string>, b: ReadonlySet<string>) => {
  let i = 0;
  for (const x of a) if (b.has(x)) i++;
  return i < 2 ? 0 : i / Math.min(a.size, b.size);
};

export interface ConceptGroup { readonly id: string; readonly topicId: string; readonly label: string; readonly cardIds: readonly string[]; readonly difficult: number; readonly forgotten: number }

/** Groups cards into concepts (deterministic: cards in id order, first card of a group names it). */
export function groupByConcept(cards: readonly Card[], threshold = 0.5): readonly ConceptGroup[] {
  if (!(threshold > 0 && threshold <= 1)) throw invalid('threshold');
  const sorted = [...cards].sort((a, b) => a.topicId.localeCompare(b.topicId) || a.id.localeCompare(b.id));
  const groups: { topicId: string; terms: Set<string>; cards: Card[] }[] = [];
  for (const c of sorted) {
    const terms = new Set(tokens(c.front).filter((t) => t.length > 2 && !QUESTION_WORDS.has(t)));
    const g = groups.find((x) => x.topicId === c.topicId && overlap(x.terms, terms) >= threshold);
    if (g === undefined) groups.push({ topicId: c.topicId, terms, cards: [c] });
    else { g.cards.push(c); for (const t of terms) g.terms.add(t); }
  }
  return groups.map((g, i) => ({
    id: `g${i + 1}`, topicId: g.topicId, label: g.cards[0]!.front.slice(0, 60), cardIds: g.cards.map((c) => c.id),
    difficult: g.cards.filter(isDifficult).length, forgotten: g.cards.filter(isForgotten).length,
  }));
}

export const CORRECTED_TAG = 'corrected';

/**
 * Applies a correction (the old content was wrong). Returns a NEW deck in which the card's content
 * is fixed, it is due today so the corrected fact is relearned, it carries the `corrected` tag, and
 * its history is kept. The original deck is not changed; save the result with saveDeck.
 */
export function correctCard(deck: Deck, id: string, changes: CardEdit, today: number): { readonly deck: Deck; readonly card: Card; readonly explanation: string } | { readonly deck: Deck; readonly status: 'invalid' | 'duplicate'; readonly reason: string } {
  if (!Number.isSafeInteger(today) || today < 0) throw invalid('today');
  const copy = createDeck(deck.cards());
  adoptRevision(deck, copy);
  const tags = [...new Set([...(changes.tags ?? deck.get(id)?.tags ?? []), CORRECTED_TAG])].slice(-8);
  const r = copy.edit(id, { ...changes, tags });
  if (r.status !== 'edited') return { deck, status: r.status, reason: r.status === 'invalid' ? r.reason : `Same as card ${r.id}.` };
  const fixed: Card = { ...r.card, srs: { ...r.card.srs, dueDay: today, intervalDays: 1, repetitions: 0 } };
  const next = createDeck(copy.cards().map((c) => (c.id === id ? fixed : c)));
  adoptRevision(deck, next);
  return { deck: next, card: fixed, explanation: 'The card was corrected, so it is due today and its interval starts again; your review history is kept.' };
}

export interface DeckRevision {
  readonly added: readonly string[];
  readonly removed: readonly string[];
  readonly edited: readonly string[];
  readonly corrected: readonly string[];
  readonly unchanged: number;
}

/** What changed between two versions of a deck (ids only; card text is not copied). */
export function deckRevision(before: Deck, after: Deck): DeckRevision {
  const b = new Map(before.cards().map((c) => [c.id, c]));
  const a = new Map(after.cards().map((c) => [c.id, c]));
  const added = [...a.keys()].filter((id) => !b.has(id)).sort();
  const removed = [...b.keys()].filter((id) => !a.has(id)).sort();
  const edited: string[] = [];
  const corrected: string[] = [];
  let unchanged = 0;
  for (const [id, c] of a) {
    const old = b.get(id);
    if (old === undefined) continue;
    const changed = old.front !== c.front || old.back !== c.back || old.topicId !== c.topicId || old.difficulty !== c.difficulty || old.tags.join() !== c.tags.join();
    if (!changed) { unchanged++; continue; }
    if (c.tags.includes(CORRECTED_TAG) && (old.back !== c.back || old.front !== c.front)) corrected.push(id);
    else edited.push(id);
  }
  return { added, removed, edited: edited.sort(), corrected: corrected.sort(), unchanged };
}

/** Cards of one course only. Unclassified cards and topics of other courses are never included. */
export function cardsForCourse(cards: readonly Card[], curriculum: Curriculum, courseId: string): readonly Card[] {
  if (!curriculum.courses.some((c) => c.id === courseId)) throw invalid('courseId');
  return cards.filter((c) => c.topicId !== UNCLASSIFIED && curriculum.topic(c.topicId)?.courseId === courseId);
}

/** Estimated chance of recall today: 0.9 on the due date, falling with time past it. A heuristic, not a measurement. */
export function recallEstimate(card: Card, today: number): number {
  if (card.srs.lastReviewDay === null) return 0;
  const elapsed = Math.max(0, today - card.srs.lastReviewDay);
  const interval = Math.max(1, card.srs.intervalDays);
  return Math.round(0.9 ** (elapsed / interval) * 1000) / 1000;
}

export interface RetentionForecast {
  readonly days: readonly { readonly day: number; readonly due: number }[];
  /** Reviewed cards whose estimated recall is below 0.8, lowest first (at most 20). */
  readonly atRisk: readonly { readonly id: string; readonly topicId: string; readonly recall: number }[];
}

/** Due counts for the next `horizon` days (overdue cards count today) and the cards most at risk. */
export function retentionForecast(deck: Deck, today: number, horizon = 14): RetentionForecast {
  if (!Number.isSafeInteger(today) || today < 0) throw invalid('today');
  if (!Number.isInteger(horizon) || horizon < 1 || horizon > 90) throw invalid('horizon');
  const active = deck.cards().filter((c) => !c.suspended);
  const days = Array.from({ length: horizon }, (_, i) => ({ day: today + i, due: active.filter((c) => (i === 0 ? c.srs.dueDay <= today : c.srs.dueDay === today + i)).length }));
  const atRisk = active.filter((c) => c.srs.lastReviewDay !== null).map((c) => ({ id: c.id, topicId: c.topicId, recall: recallEstimate(c, today) }))
    .filter((x) => x.recall < 0.8).sort((a, b) => a.recall - b.recall || a.id.localeCompare(b.id)).slice(0, 20);
  return { days, atRisk };
}

export interface FlashcardRecommendation { readonly action: 'relearn-concept' | 'clear-backlog' | 'focus-difficult' | 'hold-new-cards' | 'add-cards-for-weak-topic' | 'keep-going'; readonly target: string; readonly evidence: readonly string[]; readonly reasoning: string }

export interface FlashcardPlan {
  /** Card ids for today, never more than `dailyLimit`. */
  readonly today: readonly string[];
  readonly deferred: number;
  readonly recommendations: readonly FlashcardRecommendation[];
}

/**
 * Today's review list and at most three recommendations. Priority: forgotten, difficult, most at
 * risk, then other due cards; new cards only when room is left. Never exceeds `dailyLimit`.
 */
export function flashcardPlan(deck: Deck, today: number, options: { readonly dailyLimit: number; readonly newLimit?: number; readonly weakTopics?: readonly string[] }): FlashcardPlan {
  if (!Number.isSafeInteger(today) || today < 0) throw invalid('today');
  const limit = options?.dailyLimit;
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw invalid('dailyLimit');
  const newLimit = options.newLimit ?? 10;
  if (!Number.isInteger(newLimit) || newLimit < 0 || newLimit > 100) throw invalid('newLimit');
  const active = deck.cards().filter((c) => !c.suspended);
  const due = active.filter((c) => c.history.length > 0 && c.srs.dueDay <= today);
  const fresh = active.filter((c) => c.history.length === 0 && c.srs.dueDay <= today).sort((a, b) => a.id.localeCompare(b.id));
  const rank = (c: Card) => (isForgotten(c) ? 0 : isDifficult(c) ? 1 : 2);
  const ordered = [...due].sort((a, b) => rank(a) - rank(b) || recallEstimate(a, today) - recallEstimate(b, today) || a.id.localeCompare(b.id));
  const list = ordered.slice(0, limit).map((c) => c.id);
  const room = Math.max(0, limit - list.length);
  const newToday = fresh.slice(0, Math.min(room, newLimit)).map((c) => c.id);
  const deferred = due.length + fresh.length - list.length - newToday.length;

  const recs: FlashcardRecommendation[] = [];
  for (const g of groupByConcept(active)) {
    if (g.cardIds.length >= 2 && g.forgotten >= 2) recs.push({ action: 'relearn-concept', target: g.topicId, evidence: [`${g.forgotten} of ${g.cardIds.length} cards on "${g.label}" were forgotten at the last review`], reasoning: 'Several cards on the same idea were forgotten together, so re-reading the notes on it will help more than drilling the cards one by one.' });
  }
  if (due.length > limit) recs.push({ action: 'clear-backlog', target: 'deck', evidence: [`${due.length} reviews due against a daily limit of ${limit}`], reasoning: `Only ${limit} are planned today (your limit); the rest stay due and the most at-risk cards go first. New cards wait until the backlog is clear.` });
  const difficult = active.filter(isDifficult);
  if (difficult.length > 0) recs.push({ action: 'focus-difficult', target: 'deck', evidence: [`${difficult.length} of ${active.length} cards are difficult (low ease, lapses or mostly hard answers)`], reasoning: 'Difficult cards are reviewed first; consider rewording or splitting them.' });
  if (fresh.length > newToday.length && due.length <= limit) recs.push({ action: 'hold-new-cards', target: 'deck', evidence: [`${newToday.length} of ${fresh.length} new cards introduced today`], reasoning: 'New cards are introduced gradually so future review days stay manageable.' });
  const weak = (options.weakTopics ?? []).filter((t) => !active.some((c) => c.topicId === t)).sort();
  if (weak.length > 0) recs.push({ action: 'add-cards-for-weak-topic', target: weak[0]!, evidence: [`0 cards for ${weak[0]} (a weak topic)`], reasoning: 'A weak topic has no cards yet; a few cards from your notes would help retention.' });
  if (recs.length === 0) recs.push({ action: 'keep-going', target: 'deck', evidence: [`${list.length + newToday.length} of ${limit} daily slots used`], reasoning: 'Nothing stands out; keep the daily routine.' });
  return { today: [...list, ...newToday], deferred, recommendations: recs.slice(0, 3) };
}
