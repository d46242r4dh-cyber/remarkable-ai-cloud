// Advanced flashcard tools (F29, Agent 4, batch 2): filtering, review sessions, forgotten-card
// recovery, difficult-card prioritization, duplicate consolidation, review statistics and
// structured export data.
//
// Export produces TEXT IN MEMORY only. Nothing here writes files; saving the text is an explicit
// user action handled by the caller (Agent 1/2). Every exported cell is neutralized against
// spreadsheet formula injection: a cell whose first non-blank character (after Unicode
// compatibility normalization) is = + - @ or a tab/carriage return is prefixed with an
// apostrophe, the widely used mitigation for CSV injection.

import type { Subject } from '../contracts/index.ts';
import { dayToIso } from './clock.ts';
import type { Curriculum } from './curriculum.ts';
import { checkSignal, invalid } from './errors.ts';
import type { Card, CardKind, Deck } from './flashcards.ts';
import { cardPriority, CARD_KINDS, duplicateSets, tokenSets } from './flashcards.ts';
import { LIMITS } from './limits.ts';
import type { Grade } from './srs.ts';
import { isId, normalizeForCompare } from './text.ts';

export interface CardFilter {
  readonly subject?: Subject;
  readonly topicId?: string;
  readonly tag?: string;
  readonly kind?: CardKind;
  /** Default: suspended cards excluded. 'only' lists suspended cards. */
  readonly suspended?: 'exclude' | 'include' | 'only';
  /** Case-insensitive text search over front and back (at most 100 characters). */
  readonly search?: string;
}

export function filterCards(cards: readonly Card[], f: CardFilter = {}): Card[] {
  if (typeof f !== 'object' || f === null) throw invalid('filter');
  if (f.topicId !== undefined && !isId(f.topicId)) throw invalid('filter.topicId');
  if (f.tag !== undefined && !isId(f.tag)) throw invalid('filter.tag');
  if (f.kind !== undefined && !CARD_KINDS.includes(f.kind)) throw invalid('filter.kind');
  if (f.search !== undefined && (typeof f.search !== 'string' || f.search.length > 100)) throw invalid('filter.search');
  const mode = f.suspended ?? 'exclude';
  if (!['exclude', 'include', 'only'].includes(mode)) throw invalid('filter.suspended');
  const q = f.search === undefined ? '' : normalizeForCompare(f.search);
  return cards.filter((c) =>
    (f.subject === undefined || c.subject === f.subject) &&
    (f.topicId === undefined || c.topicId === f.topicId) &&
    (f.tag === undefined || c.tags.includes(f.tag)) &&
    (f.kind === undefined || c.kind === f.kind) &&
    (mode === 'include' || (mode === 'only' ? c.suspended : !c.suspended)) &&
    (q.length === 0 || normalizeForCompare(`${c.front} ${c.back}`).includes(q)));
}

/** A card the learner recently forgot (last review 'again'). */
export const isForgotten = (c: Card): boolean => c.history.length > 0 && c.history.at(-1)!.grade === 'again';
/** A card that keeps causing trouble: low ease, repeated lapses or mostly hard/again grades. */
export function isDifficult(c: Card): boolean {
  const recent = c.history.slice(-6);
  const bad = recent.filter((h) => h.grade === 'again' || h.grade === 'hard').length;
  return c.srs.ease <= 1.9 || c.srs.lapses >= 3 || (recent.length >= 3 && bad / recent.length >= 0.5);
}

export type SessionReason = 'forgotten' | 'difficult' | 'due' | 'new';
export interface ReviewSessionItem { readonly id: string; readonly topicId: string; readonly reason: SessionReason }
export interface ReviewSessionPlan {
  readonly items: readonly ReviewSessionItem[];
  readonly counts: Readonly<Record<SessionReason, number>>;
  /** Due cards left out because of the limit. */
  readonly deferred: number;
}

/**
 * Builds a review session: forgotten cards first (recovery), then difficult, then other due
 * cards by priority, then a limited number of new cards. Within each group topics are
 * interleaved round-robin so one topic does not dominate. Suspended cards never appear.
 */
export function buildReviewSession(deck: Deck, today: number, options: { readonly limit?: number; readonly newLimit?: number; readonly weakTopics?: readonly string[]; readonly filter?: CardFilter } = {}): ReviewSessionPlan {
  if (!Number.isSafeInteger(today) || today < 0) throw invalid('today');
  const limit = Math.max(1, Math.min(Math.floor(options.limit ?? 30), LIMITS.scheduleBatch));
  const newLimit = Math.max(0, Math.min(Math.floor(options.newLimit ?? 10), limit));
  const weak = new Set(options.weakTopics ?? []);
  const pool = filterCards(deck.cards(), { ...(options.filter ?? {}), suspended: 'exclude' });
  const fresh = pool.filter((c) => c.history.length === 0);
  const due = pool.filter((c) => c.history.length > 0 && c.srs.dueDay <= today);
  const byPriority = (a: Card, b: Card) => cardPriority(b, today, weak) - cardPriority(a, today, weak) || (a.id < b.id ? -1 : 1);
  const groups: [SessionReason, Card[]][] = [
    ['forgotten', due.filter(isForgotten).sort(byPriority)],
    ['difficult', due.filter((c) => !isForgotten(c) && isDifficult(c)).sort(byPriority)],
    ['due', due.filter((c) => !isForgotten(c) && !isDifficult(c)).sort(byPriority)],
    ['new', fresh.filter((c) => c.srs.dueDay <= today).sort((a, b) => a.difficulty - b.difficulty || (a.id < b.id ? -1 : 1)).slice(0, newLimit)],
  ];
  const items: ReviewSessionItem[] = [];
  const counts: Record<SessionReason, number> = { forgotten: 0, difficult: 0, due: 0, new: 0 };
  for (const [reason, cards] of groups) {
    for (const c of interleave(cards)) {
      if (items.length >= limit) break;
      items.push({ id: c.id, topicId: c.topicId, reason });
      counts[reason]++;
    }
  }
  return { items, counts, deferred: due.length - counts.forgotten - counts.difficult - counts.due };
}

/** Round-robin by topic, preserving the order within each topic. */
function interleave(cards: readonly Card[]): Card[] {
  const queues = new Map<string, Card[]>();
  for (const c of cards) queues.set(c.topicId, [...(queues.get(c.topicId) ?? []), c]);
  const out: Card[] = [];
  while (out.length < cards.length) for (const q of queues.values()) { const c = q.shift(); if (c !== undefined) out.push(c); }
  return out;
}

export interface ConsolidationResult { readonly merged: readonly { readonly kept: string; readonly removed: string }[]; readonly remaining: number }

/**
 * Finds near-duplicate cards (same kind, similar front and back) and merges each into the card
 * with the longer review history (ties: the smaller id). Bounded: at most `max` merges.
 */
export function consolidateDuplicates(deck: Deck, options: { readonly max?: number; readonly signal?: AbortSignal } = {}): ConsolidationResult {
  const max = Math.max(0, Math.min(options.max ?? 200, LIMITS.deckCards));
  const merged: { kept: string; removed: string }[] = [];
  const cards = [...deck.cards()].sort((a, b) => (a.id < b.id ? -1 : 1));
  // Agent 7 G-1: token sets computed once per card (not once per pair), plus a size filter.
  const sets = new Map(cards.map((c) => [c.id, tokenSets(c)]));
  const gone = new Set<string>();
  for (let i = 0; i < cards.length && merged.length < max; i++) {
    checkSignal(options.signal);
    const a = cards[i]!;
    if (gone.has(a.id)) continue;
    for (let j = i + 1; j < cards.length && merged.length < max; j++) {
      const b = cards[j]!;
      if (gone.has(b.id) || a.kind !== b.kind || !duplicateSets(sets.get(a.id)!, sets.get(b.id)!)) continue;
      const current = deck.get(a.id)!;
      const keep = current.history.length >= b.history.length ? current.id : b.id;
      const removed = keep === a.id ? b.id : a.id;
      deck.merge(keep, removed);
      merged.push({ kept: keep, removed });
      gone.add(removed);
      if (removed === a.id) break;
    }
  }
  return { merged, remaining: deck.size };
}

export interface ReviewStatistics {
  readonly windowDays: number;
  readonly reviews: number;
  readonly byGrade: Readonly<Record<Grade, number>>;
  /** Share of reviews graded good or easy (null with no reviews). */
  readonly retention: number | null;
  readonly forgotten: number;
  readonly difficult: number;
  readonly suspended: number;
  readonly newCards: number;
  readonly averageIntervalDays: number;
  readonly forecast: readonly { readonly date: string; readonly due: number }[];
  readonly byTopic: readonly { readonly topicId: string; readonly title: string; readonly reviews: number; readonly retention: number | null }[];
}

export function reviewStatistics(deck: Deck, today: number, options: { readonly windowDays?: number; readonly curriculum?: Curriculum } = {}): ReviewStatistics {
  if (!Number.isSafeInteger(today) || today < 0) throw invalid('today');
  const windowDays = Math.max(1, Math.min(Math.floor(options.windowDays ?? 30), 365));
  const cards = deck.cards();
  const byGrade: Record<Grade, number> = { again: 0, hard: 0, good: 0, easy: 0 };
  const topics = new Map<string, { reviews: number; ok: number }>();
  for (const c of cards) for (const h of c.history) {
    if (h.day <= today - windowDays || h.day > today) continue;
    byGrade[h.grade]++;
    const t = topics.get(c.topicId) ?? { reviews: 0, ok: 0 };
    t.reviews++;
    if (h.grade === 'good' || h.grade === 'easy') t.ok++;
    topics.set(c.topicId, t);
  }
  const reviews = byGrade.again + byGrade.hard + byGrade.good + byGrade.easy;
  const active = cards.filter((c) => !c.suspended);
  const learned = active.filter((c) => c.srs.intervalDays > 0);
  const forecast = Array.from({ length: 7 }, (_, i) => ({ date: dayToIso(today + i), due: active.filter((c) => (i === 0 ? c.srs.dueDay <= today : c.srs.dueDay === today + i)).length }));
  return {
    windowDays, reviews, byGrade,
    retention: reviews === 0 ? null : Math.round(((byGrade.good + byGrade.easy) / reviews) * 100) / 100,
    forgotten: active.filter(isForgotten).length,
    difficult: active.filter(isDifficult).length,
    suspended: cards.length - active.length,
    newCards: active.filter((c) => c.history.length === 0).length,
    averageIntervalDays: learned.length === 0 ? 0 : Math.round((learned.reduce((a, c) => a + c.srs.intervalDays, 0) / learned.length) * 10) / 10,
    forecast,
    byTopic: [...topics.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([topicId, t]) => ({
      topicId, title: options.curriculum?.topic(topicId)?.topic.title ?? topicId, reviews: t.reviews, retention: t.reviews === 0 ? null : Math.round((t.ok / t.reviews) * 100) / 100,
    })),
  };
}

// ---- Export (in memory, explicit, injection-safe) ----

export type ExportFormat = 'csv' | 'anki-tsv';
export interface ExportOptions {
  readonly format: ExportFormat;
  readonly filter?: CardFilter;
  readonly includeScheduling?: boolean;
  readonly curriculum?: Curriculum;
}
export interface DeckExport {
  readonly format: ExportFormat;
  readonly mediaType: 'text/csv' | 'text/tab-separated-values';
  readonly suggestedName: string;
  readonly header: readonly string[];
  /** Structured rows (already neutralized), for callers that build their own file. */
  readonly rows: readonly (readonly string[])[];
  /** The complete text. The caller decides whether and where to save it. */
  readonly text: string;
  readonly cardCount: number;
}

const FORMULA_START = /^[\s]*[=+\-@\t\r]/;

/** Neutralizes spreadsheet formula injection in one cell (also catches full-width variants via NFKC). */
export function neutralizeCell(value: string): string {
  const v = value.replace(/\u0000/g, '');
  return FORMULA_START.test(v.normalize('NFKC')) || /^[\t\r]/.test(v) ? `'${v}` : v;
}

function csvCell(value: string): string {
  const v = neutralizeCell(value);
  return /[",\n\r]/.test(v) || v !== v.trim() ? `"${v.replace(/"/g, '""')}"` : v;
}

const html = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r?\n/g, '<br>');

export function exportDeck(deck: Deck, today: number, options: ExportOptions): DeckExport {
  if (typeof options !== 'object' || options === null || !['csv', 'anki-tsv'].includes(options.format)) throw invalid('format');
  if (!Number.isSafeInteger(today) || today < 0) throw invalid('today');
  const cards = filterCards(deck.cards(), { suspended: 'include', ...(options.filter ?? {}) }).sort((a, b) => (a.id < b.id ? -1 : 1));
  const sched = options.includeScheduling === true;
  const topic = (c: Card) => options.curriculum?.topic(c.topicId)?.topic.title ?? c.topicId;
  if (options.format === 'csv') {
    const header = ['front', 'back', 'topic', 'subject', 'kind', 'tags', 'source', ...(sched ? ['due', 'interval_days', 'ease', 'lapses', 'suspended'] : [])];
    const rows = cards.map((c) => [c.front, c.back, topic(c), c.subject, c.kind, c.tags.join(' '), c.source,
      ...(sched ? [dayToIso(c.srs.dueDay), String(c.srs.intervalDays), String(c.srs.ease), String(c.srs.lapses), String(c.suspended)] : [])].map(neutralizeCell));
    const text = [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
    return { format: 'csv', mediaType: 'text/csv', suggestedName: `flashcards-${dayToIso(today)}.csv`, header, rows, text, cardCount: cards.length };
  }
  // Anki "notes in plain text": tab-separated, HTML fields, tags column, file headers.
  const header = ['front', 'back', 'tags'];
  const tagOf = (c: Card) => [...c.tags, c.topicId.replace(/[^a-z0-9._-]/g, '-'), c.suspended ? 'suspended' : ''].filter((t) => t.length > 0).join(' ');
  const rows = cards.map((c) => [html(c.front), html(c.back), tagOf(c)].map((v) => neutralizeCell(v.replace(/\t/g, ' '))));
  const text = ['#separator:tab', '#html:true', '#tags column:3', ...rows.map((r) => r.join('\t'))].join('\n') + '\n';
  return { format: 'anki-tsv', mediaType: 'text/tab-separated-values', suggestedName: `flashcards-${dayToIso(today)}.txt`, header, rows, text, cardCount: cards.length };
}
