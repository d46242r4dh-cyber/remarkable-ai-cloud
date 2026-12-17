// Intelligent flashcards (F29, Agent 4): generation from notes, validation, duplicate
// detection, topic classification, difficulty, review history, answer assessment, spaced
// repetition and weak-concept prioritization. Persistence only through PrivateStore ('study').

import type { Flashcard, Subject } from '../contracts/index.ts';
import type { StudyStore } from './storage.ts';
import type { Assessment } from './assess.ts';
import { assessShortAnswer } from './assess.ts';
import type { Curriculum, NoteRef } from './curriculum.ts';
import { checkSignal, invalid, StudyError, tooMany } from './errors.ts';
import { LIMITS } from './limits.ts';
import type { ExtractedNotes, NoteItem } from './notes.ts';
import type { Grade, SrsState } from './srs.ts';
import { newSrsState, overdueDays, reviewCard, validateSrsState } from './srs.ts';
import { decodeRecord, deckKey, encodeRecord, withStoreLock } from './storage.ts';
import { cleanText, fingerprint, isId, normalizeForCompare, requireId, similarity, tokens } from './text.ts';

export type CardKind = 'qa' | 'definition' | 'comparison' | 'formula' | 'fill-in-blank' | 'sequence' | 'misconception';
export const CARD_KINDS: readonly CardKind[] = ['qa', 'definition', 'comparison', 'formula', 'fill-in-blank', 'sequence', 'misconception'];
export type CardSource = 'notes' | 'derived-from-notes' | 'course-material' | 'general-knowledge';
export const BLANK = '____';
export const UNCLASSIFIED = 'unclassified';

export interface CardInput {
  readonly kind: CardKind;
  readonly front: string;
  readonly back: string;
  readonly topicId?: string;
  readonly subject?: Subject;
  readonly difficulty?: number;
  readonly source: CardSource;
  readonly refs?: readonly NoteRef[];
  /** Organization labels (ids, at most 8). */
  readonly tags?: readonly string[];
}

export interface Card {
  readonly id: string;
  readonly kind: CardKind;
  readonly front: string;
  readonly back: string;
  readonly topicId: string;
  readonly subject: Subject;
  readonly difficulty: number;
  readonly source: CardSource;
  readonly refs: readonly NoteRef[];
  readonly tags: readonly string[];
  /** Suspended cards are kept but never scheduled. */
  readonly suspended: boolean;
  readonly srs: SrsState;
  readonly history: readonly { readonly day: number; readonly grade: Grade }[];
}

export const MAX_TAGS = 8;
export const CARD_ID_RE = /^c-[0-9a-f]{16}$/;

const MAX_SIDE = 600;
const SUBJECTS: readonly Subject[] = ['mathematics', 'physics', 'biology', 'general'];
const SOURCES: readonly CardSource[] = ['notes', 'derived-from-notes', 'course-material', 'general-knowledge'];
const DEFAULT_DIFFICULTY: { readonly [K in CardKind]: number } = { 'qa': 3, 'definition': 2, 'comparison': 4, 'formula': 3, 'fill-in-blank': 2, 'sequence': 3, 'misconception': 4 };

export type CardValidation = { readonly ok: true; readonly card: Omit<Card, 'srs' | 'history' | 'suspended'> } | { readonly ok: false; readonly reason: string };

/** Validates and normalizes a card (bounded sides, no answer leak, well-formed blanks). */
export function validateCard(input: CardInput): CardValidation {
  try {
    if (typeof input !== 'object' || input === null) return { ok: false, reason: 'not a card' };
    if (!CARD_KINDS.includes(input.kind)) return { ok: false, reason: 'unknown kind' };
    if (!SOURCES.includes(input.source)) return { ok: false, reason: 'unknown source' };
    const front = cleanText(input.front, 'card.front', MAX_SIDE);
    const back = cleanText(input.back, 'card.back', MAX_SIDE);
    if (front.length < 3 || back.length < 1) return { ok: false, reason: 'empty side' };
    const nf = normalizeForCompare(front);
    const nb = normalizeForCompare(back);
    if (nf === nb) return { ok: false, reason: 'front equals back' };
    const blanks = front.split(BLANK).length - 1;
    if (input.kind === 'fill-in-blank' || (input.kind === 'formula' && front.includes(BLANK))) {
      if (blanks !== 1) return { ok: false, reason: 'fill-in-blank needs exactly one blank' };
    } else if (blanks > 0) return { ok: false, reason: 'unexpected blank' };
    if (nb.length >= 3 && ` ${nf} `.includes(` ${nb} `)) return { ok: false, reason: 'front reveals the answer' };
    const topicId = input.topicId === undefined ? UNCLASSIFIED : requireId(input.topicId, 'card.topicId');
    const subject = input.subject ?? 'general';
    if (!SUBJECTS.includes(subject)) return { ok: false, reason: 'unknown subject' };
    const difficulty = input.difficulty ?? DEFAULT_DIFFICULTY[input.kind];
    if (!Number.isSafeInteger(difficulty) || difficulty < 1 || difficulty > 5) return { ok: false, reason: 'difficulty out of range' };
    const refs = (input.refs ?? []).slice(0, 10).map((r) => ({ snapshot: String(r.snapshot).slice(0, 128), pageIndex: r.pageIndex, blockIndex: r.blockIndex }));
    if (refs.some((r) => !Number.isSafeInteger(r.pageIndex) || r.pageIndex < 0 || !Number.isSafeInteger(r.blockIndex) || r.blockIndex < 0)) return { ok: false, reason: 'bad reference' };
    const rawTags = input.tags ?? [];
    if (!Array.isArray(rawTags) || rawTags.length > MAX_TAGS || !rawTags.every((t) => isId(t) && t.length <= 32)) return { ok: false, reason: 'bad tags' };
    const tags = [...new Set(rawTags)].sort();
    return { ok: true, card: { id: `c-${fingerprint(`${input.kind}\u0000${nf}`)}`, kind: input.kind, front, back, topicId, subject, difficulty, source: input.source, refs, tags } };
  } catch (e) {
    if (e instanceof StudyError) return { ok: false, reason: e.code === 'LIMIT_EXCEEDED' ? 'side too long' : 'invalid text' };
    throw e;
  }
}

export interface CardTokenSets { readonly front: ReadonlySet<string>; readonly back: ReadonlySet<string> }

/** Token sets of a card's sides (computed once and reused; Agent 7 G-1). */
export function tokenSets(c: Pick<Card, 'front' | 'back'>): CardTokenSets {
  return { front: new Set(tokens(c.front)), back: new Set(tokens(c.back)) };
}

const FRONT_T = 0.85;
const BACK_T = 0.8;
/**
 * Size filter: Jaccard(A, B) <= min(|A|, |B|) / max(|A|, |B|), so sets whose sizes differ too much
 * cannot reach the threshold. Conservative by a small margin, so it never rejects a true match.
 */
const sizesAllow = (a: number, b: number, t: number) => Math.min(a, b) >= t * Math.max(a, b) - 1e-9;

/** Same decision as `isDuplicate` on precomputed token sets (ids not compared). */
export function duplicateSets(a: CardTokenSets, b: CardTokenSets): boolean {
  if (!sizesAllow(a.front.size, b.front.size, FRONT_T) || !sizesAllow(a.back.size, b.back.size, BACK_T)) return false;
  return jaccard(a.front, b.front) >= FRONT_T && jaccard(a.back, b.back) >= BACK_T;
}

function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Two cards are duplicates when they share an id, or have near-identical fronts and backs. */
export function isDuplicate(a: Pick<Card, 'id' | 'kind' | 'front' | 'back'>, b: Pick<Card, 'id' | 'kind' | 'front' | 'back'>): boolean {
  if (a.id === b.id) return true;
  return similarity(a.front, b.front) >= 0.85 && similarity(a.back, b.back) >= 0.8;
}

/** Generates card inputs from extracted notes. Deterministic; nothing beyond the notes is added. */
export function generateCards(extracted: ExtractedNotes, options: { readonly curriculum?: Curriculum; readonly max?: number; readonly signal?: AbortSignal } = {}): CardInput[] {
  const max = Math.min(options.max ?? 200, LIMITS.deckCards);
  const out: CardInput[] = [];
  const subject = extracted.subject;
  const topicOf = (it: NoteItem, text: string): string | undefined => it.topicId ?? options.curriculum?.identifyTopics(text, it.subject ?? subject, 1)[0]?.topicId;
  const push = (it: NoteItem, card: Omit<CardInput, 'subject' | 'source' | 'refs' | 'topicId'>, source: CardSource = 'derived-from-notes') => {
    if (out.length >= max) return;
    const topicId = topicOf(it, `${it.heading ?? ''} ${card.front} ${card.back}`);
    out.push({ ...card, subject: it.subject ?? subject, source, refs: [it.ref], ...(topicId === undefined ? {} : { topicId }) });
  };
  const defs = extracted.items.filter((i) => i.kind === 'definition' && i.flagged !== true);
  const terms = defs.map((d) => d.term!).filter((t) => t.length >= 3);

  for (const it of extracted.items) {
    checkSignal(options.signal);
    // Never make cards from flagged text, uncertain recognition or classroom instructions.
    if (it.flagged === true || it.uncertain === true || it.classroom === true) continue;
    switch (it.kind) {
      case 'definition':
        push(it, { kind: 'definition', front: `Define: ${it.term}`, back: it.text });
        break;
      case 'qa':
        push(it, { kind: 'qa', front: it.term!, back: it.text }, 'notes');
        break;
      case 'formula': {
        const eq = it.text.indexOf('=');
        if (eq <= 0 || eq === it.text.length - 1) break;
        const lhs = it.text.slice(0, eq).trim();
        const rhs = it.text.slice(eq + 1).trim();
        if (it.term !== undefined) push(it, { kind: 'formula', front: `Write the formula for ${it.term}.`, back: it.text });
        else push(it, { kind: 'formula', front: `Complete the formula${it.heading === undefined ? '' : ` (${it.heading})`}: ${lhs} = ${BLANK}`, back: rhs });
        break;
      }
      case 'sequence':
        push(it, { kind: 'sequence', front: `List, in order, the steps of ${it.term ?? 'this process'}.`, back: (it.steps ?? []).map((s, i) => `${i + 1}. ${s}`).join('\n') });
        break;
      case 'misconception':
        push(it, { kind: 'misconception', front: `What is the common misconception${it.heading === undefined ? '' : ` about ${it.heading}`}, and what is correct?`, back: it.text });
        break;
      case 'statement': {
        // Fill-in-the-blank: blank a term the notes define elsewhere.
        const term = terms.find((t) => new RegExp(`(^|[^\\p{L}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}]|$)`, 'iu').test(it.text));
        if (term !== undefined && it.text.length <= 300) {
          const front = it.text.replace(new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), BLANK);
          push(it, { kind: 'fill-in-blank', front, back: term });
        }
        break;
      }
      case 'comparison':
        if (it.compared !== undefined && it.compared.length === 2 && normalizeForCompare(it.text) !== normalizeForCompare(`${it.compared[0]} vs ${it.compared[1]}`) && it.text.length >= 8) {
          push(it, { kind: 'comparison', front: `Compare ${it.compared[0]} and ${it.compared[1]}.`, back: it.text });
        }
        break;
      case 'list':
        if (it.term !== undefined && (it.steps ?? []).length >= 2) push(it, { kind: 'qa', front: `List the points under "${it.term}".`, back: (it.steps ?? []).map((x) => `• ${x}`).join('\n') });
        break;
      case 'heading':
      case 'example':
      case 'objective':
        break;
    }
  }
  // Comparison cards: neighbouring definitions under the same heading.
  for (let i = 0; i + 1 < defs.length && out.length < max; i++) {
    const a = defs[i]!;
    const b = defs[i + 1]!;
    if (a.heading === undefined || a.heading !== b.heading) continue;
    push(a, { kind: 'comparison', front: `Compare ${a.term} and ${b.term}.`, back: `${a.term}: ${a.text}\n${b.term}: ${b.text}` });
  }
  return out;
}

export interface DeckStats { readonly total: number; readonly suspended: number; readonly due: number; readonly learned: number; readonly newCards: number; readonly lapses: number; readonly byTopic: readonly { readonly topicId: string; readonly total: number; readonly due: number; readonly averageEase: number }[] }

export interface Deck {
  readonly size: number;
  cards(): readonly Card[];
  get(id: string): Card | undefined;
  /** Adds a card. Never throws for invalid or duplicate input; reports it instead. */
  add(input: CardInput, today: number): { readonly status: 'added'; readonly id: string } | { readonly status: 'duplicate'; readonly id: string } | { readonly status: 'invalid'; readonly reason: string };
  remove(id: string): boolean;
  /** Cards due on `today`, weak topics and lapsed/low-ease cards first. */
  due(today: number, options?: { readonly limit?: number; readonly weakTopics?: readonly string[]; readonly topicId?: string }): readonly Card[];
  review(id: string, grade: Grade, today: number): { readonly card: Card; readonly explanation: string };
  /** Edits a card's content; id, schedule and history are kept. Never throws for bad content. */
  edit(id: string, changes: CardEdit): { readonly status: 'edited'; readonly card: Card } | { readonly status: 'duplicate'; readonly id: string } | { readonly status: 'invalid'; readonly reason: string };
  setSuspended(id: string, suspended: boolean): Card;
  /** Merges `removeId` into `keepId` (history, references and tags combined; the earlier due date kept). */
  merge(keepId: string, removeId: string): Card;
  /** Assesses a typed answer; returns the suggested grade (null when human review is needed). */
  assess(id: string, response: string): { readonly assessment: Assessment; readonly suggestedGrade: Grade | null };
  stats(today: number): DeckStats;
  toContract(curriculum?: Curriculum): readonly Flashcard[];
  serialize(): Uint8Array;
}

export interface CardEdit {
  readonly front?: string;
  readonly back?: string;
  readonly topicId?: string;
  readonly difficulty?: number;
  readonly tags?: readonly string[];
}

/** Priority of a due card: overdue days, lapses, low ease and weak topics raise it. Explainable. */
export function cardPriority(card: Card, today: number, weakTopics: ReadonlySet<string>): number {
  return Math.max(0, overdueDays(card.srs, today)) + 2 * card.srs.lapses + 4 * (2.5 - card.srs.ease) + (weakTopics.has(card.topicId) ? 5 : 0);
}

export function createDeck(initial: readonly Card[] = []): Deck {
  if (initial.length > LIMITS.deckCards) throw tooMany('deck', LIMITS.deckCards);
  const cards = new Map<string, Card>(initial.map((c) => [c.id, c]));
  const tokenCache = new Map<string, CardTokenSets>();
  const get = (id: string) => { const c = cards.get(id); if (c === undefined) throw new StudyError('NOT_FOUND', 'flashcard not found'); return c; };
  const day = (today: number) => { if (!Number.isSafeInteger(today) || today < 0) throw invalid('today'); return today; };
  function findDuplicate(sets: CardTokenSets, exclude: string | null): string | null {
    for (const c of cards.values()) {
      if (c.id === exclude) continue;
      const other = tokenCache.get(c.id) ?? tokenSets(c);
      tokenCache.set(c.id, other);
      if (duplicateSets(sets, other)) return c.id;
    }
    return null;
  }

  return {
    get size() { return cards.size; },
    cards: () => [...cards.values()],
    get: (id) => cards.get(id),
    add(input, today) {
      day(today);
      const v = validateCard(input);
      if (!v.ok) return { status: 'invalid', reason: v.reason };
      if (cards.has(v.card.id)) return { status: 'duplicate', id: v.card.id };
      const sets = tokenSets(v.card);
      const dup = findDuplicate(sets, null);
      if (dup !== null) return { status: 'duplicate', id: dup };
      if (cards.size >= LIMITS.deckCards) throw tooMany('deck', LIMITS.deckCards);
      cards.set(v.card.id, { ...v.card, suspended: false, srs: newSrsState(today), history: [] });
      tokenCache.set(v.card.id, sets);
      return { status: 'added', id: v.card.id };
    },
    remove: (id) => { tokenCache.delete(id); return cards.delete(id); },
    due(today, options = {}) {
      day(today);
      const limit = Math.max(0, Math.min(options.limit ?? 20, LIMITS.scheduleBatch));
      const weak = new Set(options.weakTopics ?? []);
      return [...cards.values()]
        .filter((c) => !c.suspended && c.srs.dueDay <= today && (options.topicId === undefined || c.topicId === options.topicId))
        .sort((a, b) => cardPriority(b, today, weak) - cardPriority(a, today, weak) || (a.id < b.id ? -1 : 1))
        .slice(0, limit);
    },
    review(id, grade, today) {
      day(today);
      const card = get(id);
      const r = reviewCard(card.srs, grade, today);
      const history = [...card.history, { day: today, grade }].slice(-LIMITS.reviewHistoryPerCard);
      const next = { ...card, srs: r.state, history };
      cards.set(id, next);
      return { card: next, explanation: r.explanation };
    },
    edit(id, changes) {
      const card = get(id);
      if (typeof changes !== 'object' || changes === null) return { status: 'invalid', reason: 'no changes' };
      if (Object.keys(changes).some((k) => !['front', 'back', 'topicId', 'difficulty', 'tags'].includes(k))) return { status: 'invalid', reason: 'unexpected field' };
      const v = validateCard({
        kind: card.kind, source: card.source, subject: card.subject, refs: card.refs,
        front: changes.front ?? card.front, back: changes.back ?? card.back,
        topicId: changes.topicId ?? card.topicId, difficulty: changes.difficulty ?? card.difficulty, tags: changes.tags ?? card.tags,
      });
      if (!v.ok) return { status: 'invalid', reason: v.reason };
      const sets = tokenSets(v.card);
      const dup = findDuplicate(sets, id);
      if (dup !== null) return { status: 'duplicate', id: dup };
      const next: Card = { ...card, ...v.card, id: card.id };
      cards.set(id, next);
      tokenCache.set(id, sets);
      return { status: 'edited', card: next };
    },
    setSuspended(id, suspended) {
      if (typeof suspended !== 'boolean') throw invalid('suspended');
      const next = { ...get(id), suspended };
      cards.set(id, next);
      return next;
    },
    merge(keepId, removeId) {
      if (keepId === removeId) throw invalid('merge (same card)');
      const keep = get(keepId);
      const drop = get(removeId);
      const history = [...keep.history, ...drop.history].sort((a, b) => a.day - b.day).slice(-LIMITS.reviewHistoryPerCard);
      const refKey = (r: NoteRef) => `${r.snapshot}\u0000${r.pageIndex}\u0000${r.blockIndex}`;
      const refs = [...new Map([...keep.refs, ...drop.refs].map((r) => [refKey(r), r])).values()].slice(0, 10);
      const tags = [...new Set([...keep.tags, ...drop.tags])].sort().slice(0, MAX_TAGS);
      // Keep the schedule that brings the card back sooner (conservative), and all lapses.
      const srs = drop.srs.dueDay < keep.srs.dueDay ? { ...drop.srs, lapses: Math.max(drop.srs.lapses, keep.srs.lapses) } : { ...keep.srs, lapses: Math.max(drop.srs.lapses, keep.srs.lapses) };
      const next: Card = { ...keep, history, refs, tags, srs, suspended: keep.suspended && drop.suspended };
      cards.set(keepId, next);
      cards.delete(removeId);
      tokenCache.delete(removeId);
      return next;
    },
    assess(id, response) {
      const card = get(id);
      if (typeof response !== 'string') throw invalid('response');
      if (card.kind === 'sequence' || card.kind === 'comparison' || card.kind === 'misconception') {
        // Multi-part answers are self-graded after comparing with the back.
        const a = assessShortAnswer(response, [card.back]);
        return { assessment: { ...a, status: a.status === 'incorrect' ? 'incorrect' : 'review-required', certain: a.status === 'incorrect' && a.certain }, suggestedGrade: a.status === 'incorrect' && a.certain ? 'again' : null };
      }
      const a = assessShortAnswer(response, [card.back]);
      const grade: Grade | null = a.status === 'correct' ? 'good' : a.status === 'incorrect' && a.certain ? 'again' : a.status === 'partially-correct' ? 'hard' : null;
      return { assessment: a, suggestedGrade: grade };
    },
    stats(today) {
      day(today);
      const all = [...cards.values()];
      const topics = new Map<string, Card[]>();
      for (const c of all) topics.set(c.topicId, [...(topics.get(c.topicId) ?? []), c]);
      return {
        total: all.length,
        suspended: all.filter((c) => c.suspended).length,
        due: all.filter((c) => !c.suspended && c.srs.dueDay <= today).length,
        learned: all.filter((c) => c.srs.repetitions >= 2 && c.srs.intervalDays >= 3).length,
        newCards: all.filter((c) => c.history.length === 0).length,
        lapses: all.reduce((a, c) => a + c.srs.lapses, 0),
        byTopic: [...topics.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([topicId, cs]) => ({
          topicId, total: cs.length, due: cs.filter((c) => !c.suspended && c.srs.dueDay <= today).length,
          averageEase: Math.round((cs.reduce((a, c) => a + c.srs.ease, 0) / cs.length) * 100) / 100,
        })),
      };
    },
    toContract(curriculum) {
      return [...cards.values()].map((c) => ({
        front: c.front, back: c.back,
        topic: curriculum?.topic(c.topicId)?.topic.title ?? c.topicId,
        source: c.source === 'derived-from-notes' ? 'notes' : c.source,
      }));
    },
    serialize() {
      return new TextEncoder().encode(JSON.stringify({ version: 2, cards: [...cards.values()] }));
    },
  };
}

/** Restores a deck from `serialize()` output, validating every field. */
export function deserializeDeck(bytes: Uint8Array): Deck {
  let raw: unknown;
  try { raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { throw new StudyError('STORAGE_CORRUPT', 'flashcard deck is unreadable'); }
  return deckFromData(raw);
}

/** Validates parsed deck data. Any malformed field is STORAGE_CORRUPT, never a raw TypeError (S6-G07). */
function deckFromData(raw: unknown): Deck {
  try { return deckFromDataUnchecked(raw); } catch (e) {
    if (e instanceof StudyError && e.code === 'STORAGE_CORRUPT') throw e;
    throw new StudyError('STORAGE_CORRUPT', 'flashcard deck is unreadable');
  }
}

function deckFromDataUnchecked(raw: unknown): Deck {
  const version = (raw as Record<string, unknown> | null)?.version;
  if (typeof raw !== 'object' || raw === null || (version !== 1 && version !== 2) || !Array.isArray((raw as Record<string, unknown>).cards)) throw new StudyError('STORAGE_CORRUPT', 'flashcard deck is unreadable');
  const list = (raw as { cards: unknown[] }).cards;
  if (list.length > LIMITS.deckCards) throw new StudyError('STORAGE_CORRUPT', 'flashcard deck is unreadable');
  const seen = new Set<string>();
  const cards: Card[] = list.map((c) => {
    const r = c as Record<string, unknown>;
    if (typeof r !== 'object' || r === null) throw new StudyError('STORAGE_CORRUPT', 'flashcard deck is unreadable');
    const tags = version === 1 ? [] : r.tags;
    const suspended = version === 1 ? false : r.suspended;
    const v = validateCard({ kind: r.kind as CardKind, front: r.front as string, back: r.back as string, topicId: r.topicId as string, subject: r.subject as Subject, difficulty: r.difficulty as number, source: r.source as CardSource, refs: r.refs as NoteRef[], tags: tags as string[] });
    // Version 1 ids are content-derived; edited cards (version 2) keep their original id.
    const idOk = version === 1 ? v.ok && v.card.id === r.id : typeof r.id === 'string' && CARD_ID_RE.test(r.id);
    if (!v.ok || !idOk || seen.has(r.id as string) || typeof suspended !== 'boolean' || !Array.isArray(r.history) || r.history.length > LIMITS.reviewHistoryPerCard) throw new StudyError('STORAGE_CORRUPT', 'flashcard deck is unreadable');
    seen.add(r.id as string);
    const history = (r.history as Record<string, unknown>[]).map((h) => {
      if (!Number.isSafeInteger(h.day) || !['again', 'hard', 'good', 'easy'].includes(h.grade as string)) throw new StudyError('STORAGE_CORRUPT', 'flashcard deck is unreadable');
      return { day: h.day as number, grade: h.grade as Grade };
    });
    let srs: SrsState;
    try { srs = validateSrsState(r.srs); } catch { throw new StudyError('STORAGE_CORRUPT', 'flashcard deck is unreadable'); }
    return { ...v.card, id: r.id as string, suspended, srs, history };
  });
  return createDeck(cards);
}

// ---- Persistence (batch 3): checksummed, revisioned envelope; note references fingerprinted ----

const DECK_KIND = 'study.deck';
/**
 * The stored deck a deck object was loaded from (null = no stored deck at load time). Process-local.
 * The revision number alone is not enough: a deck re-created after a deletion starts again at
 * revision 1, so a handle loaded before delete-all would match it and write the deleted cards back.
 * The basis therefore also holds a fingerprint of the exact stored bytes.
 */
interface DeckBasis { readonly rev: number; readonly print: string }
const loadedBasis = new WeakMap<object, DeckBasis | null>();
const basisOf = (bytes: Uint8Array, rev: number): DeckBasis => ({ rev, print: fingerprint(new TextDecoder().decode(bytes)) });
const sameBasis = (a: DeckBasis | null, b: DeckBasis | null): boolean => (a === null || b === null ? a === b : a.rev === b.rev && a.print === b.print);
const REF_SNAPSHOT_RE = /^ref-[0-9a-f]{16}$/;

/** A note reference safe to persist: the raw snapshot id is replaced by a fingerprint. */
export function persistableRef(ref: NoteRef): NoteRef {
  return REF_SNAPSHOT_RE.test(ref.snapshot) ? ref : { ...ref, snapshot: `ref-${fingerprint(`snapshot:${ref.snapshot}`)}` };
}

function decodeDeck(bytes: Uint8Array): { rev: number; deck: Deck } {
  // Batch 1/2 decks were plain JSON; read them once and rewrite them enveloped on the next save.
  try { const { rev, data } = decodeRecord(bytes, DECK_KIND); return { rev, deck: deckFromData(data) }; } catch (e) {
    let raw: unknown;
    try { raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { throw e; }
    if (typeof raw === 'object' && raw !== null && (raw as Record<string, unknown>).kind === DECK_KIND) throw e; // a damaged envelope is corrupt
    return { rev: 0, deck: deckFromData(raw) };
  }
}

/** The stored deck's basis (null when none). Caller holds the store lock. */
async function storedBasis(store: StudyStore, scope: string): Promise<DeckBasis | null> {
  const bytes = await store.get('study', deckKey(scope));
  return bytes === null ? null : basisOf(bytes, decodeDeck(bytes).rev);
}

/**
 * Writes a deck under the store lock. A deck that was loaded from storage must still be at the
 * revision it was loaded at (otherwise CONFLICT: reload and retry, S6-G05). A deck that was never
 * loaded may only create a new deck. Note references are fingerprinted before writing.
 */
export async function saveDeck(store: StudyStore, scope: string, deck: Deck, options: { readonly locked?: boolean } = {}): Promise<number> {
  if (!isId(scope)) throw invalid('scope');
  const write = async () => {
    const current = await storedBasis(store, scope);
    const expected = loadedBasis.has(deck) ? loadedBasis.get(deck)! : null;
    if (!sameBasis(current, expected)) throw new StudyError('CONFLICT', 'the flashcard deck changed since it was loaded (reload and retry)', { field: 'revision' });
    const rev = (current?.rev ?? 0) + 1;
    const data = JSON.parse(new TextDecoder().decode(deck.serialize())) as { version: number; cards: Card[] };
    data.cards = data.cards.map((c) => ({ ...c, refs: c.refs.map(persistableRef) }));
    const bytes = encodeRecord(DECK_KIND, rev, data);
    await store.put('study', deckKey(scope), bytes);
    loadedBasis.set(deck, basisOf(bytes, rev));
    return rev;
  };
  return options.locked === true ? write() : withStoreLock(store, write);
}

export async function loadDeck(store: StudyStore, scope: string): Promise<Deck> {
  if (!isId(scope)) throw invalid('scope');
  const bytes = await store.get('study', deckKey(scope));
  if (bytes === null) { const d = createDeck(); loadedBasis.set(d, null); return d; }
  const { rev, deck } = decodeDeck(bytes);
  loadedBasis.set(deck, basisOf(bytes, rev));
  return deck;
}

/** Marks `to` as based on the stored deck `from` was loaded from (used when a working copy is derived from a loaded deck). */
export function adoptRevision(from: Deck, to: Deck): void {
  if (loadedBasis.has(from)) loadedBasis.set(to, loadedBasis.get(from)!);
}

export async function deleteDeck(store: StudyStore, scope: string): Promise<void> {
  if (!isId(scope)) throw invalid('scope');
  await withStoreLock(store, () => store.delete('study', deckKey(scope)));
}

/**
 * Removes review progress (schedule and grade history) from a stored deck, for every card or
 * only cards of one topic. Card content (explicitly saved study material) is kept. The caller
 * must hold the store lock. Returns the number of cards reset; 0 when there is no deck.
 */
export async function resetDeckProgress(store: StudyStore, scope: string, today: number, topicId?: string): Promise<number> {
  if (!isId(scope)) throw invalid('scope');
  const bytes = await store.get('study', deckKey(scope));
  if (bytes === null) return 0;
  const { rev, deck } = decodeDeck(bytes);
  const data = JSON.parse(new TextDecoder().decode(deck.serialize())) as { version: number; cards: Card[] };
  let n = 0;
  data.cards = data.cards.map((c) => {
    if (topicId !== undefined && c.topicId !== topicId) return c;
    if (c.history.length === 0 && c.srs.repetitions === 0 && c.srs.lapses === 0) return c;
    n++;
    return { ...c, srs: newSrsState(today), history: [] };
  });
  if (n > 0) await store.put('study', deckKey(scope), encodeRecord(DECK_KIND, rev + 1, data));
  return n;
}
