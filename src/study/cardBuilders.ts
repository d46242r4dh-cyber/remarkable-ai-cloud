// Flashcard builders and policies for batch 5 part I (Agent 4).
//
// - Formula, diagram and process-sequencing cards built from structured, already-confirmed input.
//   A detected diagram region is never proof of what it shows: a diagram card needs a label that a
//   person or an answer key confirmed.
// - Related misconceptions for a card, from the curriculum's labelled catalogue.
// - A time-based workload limit that converts minutes per day into review and new-card counts.
// - The proposed save policy (OWNER POLICY PENDING, OD-9): generated cards may be previewed;
//   persistent saving needs an explicit save and enabled learning storage, and nothing persistent is
//   created while memory is disabled. This module only decides; it never writes.

import type { NoteRef } from './curriculum.ts';
import { invalid, tooMany } from './errors.ts';
import type { Card, CardInput, Deck } from './flashcards.ts';
import { validateCard } from './flashcards.ts';
import type { BiologyProcess } from './scienceLearning.ts';
import type { MisconceptionEntry } from './subjectIntelligence.ts';
import { similarity } from './text.ts';

const LIMITS = { variables: 12, stages: 20, misconceptions: 5, sideChars: 600 } as const;
const text = (v: unknown, field: string, max = 200): string => {
  if (typeof v !== 'string' || v.trim().length === 0 || v.length > max) throw invalid(field);
  return v.trim();
};

// ---------------------------------------------------------------- formula cards

export interface FormulaSpec {
  readonly name: string;
  readonly formula: string;
  /** Symbol → meaning and unit, e.g. { v: { meaning: 'final velocity', unit: 'm/s' } }. */
  readonly variables: Readonly<Record<string, { readonly meaning: string; readonly unit?: string }>>;
  readonly conditions?: string;
  readonly topicId?: string;
  readonly source: CardInput['source'];
  readonly refs?: readonly NoteRef[];
}

/**
 * Two cards per formula: name → formula, and formula → what each symbol means (with units and the
 * conditions under which it applies). The formula itself is the learner's or course's; it is not
 * checked for correctness here.
 */
export function formulaCards(spec: FormulaSpec): readonly CardInput[] {
  if (typeof spec !== 'object' || spec === null || typeof spec.variables !== 'object' || spec.variables === null) throw invalid('formula');
  const name = text(spec.name, 'formula.name');
  const formula = text(spec.formula, 'formula.formula');
  const vars = Object.entries(spec.variables);
  if (vars.length === 0) throw invalid('formula.variables');
  if (vars.length > LIMITS.variables) throw tooMany('formula.variables', LIMITS.variables);
  const lines = vars.map(([sym, v]) => `${text(sym, 'formula.symbol', 10)}: ${text(v?.meaning, 'formula.meaning', 80)}${v.unit === undefined ? '' : ` (${text(v.unit, 'formula.unit', 20)})`}`);
  const when = spec.conditions === undefined ? '' : ` Applies when: ${text(spec.conditions, 'formula.conditions')}.`;
  const base = { source: spec.source, ...(spec.topicId === undefined ? {} : { topicId: spec.topicId }), ...(spec.refs === undefined ? {} : { refs: spec.refs }), tags: ['formula'] };
  return [
    { ...base, kind: 'formula', front: `Write the formula for ${name}.`, back: `${formula}${when}` },
    { ...base, kind: 'formula', front: `In ${formula}, what does each symbol stand for?`, back: lines.join('; ') },
  ];
}

// ---------------------------------------------------------------- diagram cards

export interface DiagramLabelSpec {
  /** Where the diagram is (page and region provenance). */
  readonly ref: NoteRef;
  readonly diagramTitle: string;
  readonly labelId: string;
  readonly structure: string;
  /** Who confirmed what the label shows. Detection alone is refused. */
  readonly confirmedBy: 'learner' | 'answer-key' | 'detection';
  readonly topicId?: string;
}

/** A label-recall card for a diagram. Refused when only a detector says what the label shows. */
export function diagramCard(spec: DiagramLabelSpec): CardInput {
  if (typeof spec !== 'object' || spec === null) throw invalid('diagram');
  if (spec.confirmedBy !== 'learner' && spec.confirmedBy !== 'answer-key') {
    throw invalid('diagram.confirmedBy (a detected diagram region is not proof of what it shows; confirm the label first)');
  }
  return {
    kind: 'qa', source: spec.confirmedBy === 'learner' ? 'notes' : 'course-material', refs: [spec.ref], tags: ['diagram'],
    front: `In the diagram "${text(spec.diagramTitle, 'diagram.title', 80)}", what is label ${text(spec.labelId, 'diagram.labelId', 10)}?`,
    back: text(spec.structure, 'diagram.structure', 120),
    ...(spec.topicId === undefined ? {} : { topicId: spec.topicId }),
  };
}

// ---------------------------------------------------------------- process cards

/** One "what comes next" card per transition, plus a whole-sequence card. */
export function processCards(p: BiologyProcess, source: CardInput['source'] = 'course-material'): readonly CardInput[] {
  if (typeof p !== 'object' || p === null || !Array.isArray(p.stages) || p.stages.length < 2) throw invalid('process');
  if (p.stages.length > LIMITS.stages) throw tooMany('sequence.stages', LIMITS.stages);
  const title = text(p.title, 'sequence.title', 80);
  const stages = p.stages.map((s, i) => text(s, `sequence.stages[${i}]`, 80));
  const base = { source, topicId: p.topicId, tags: ['process'] };
  return [
    { ...base, kind: 'sequence', front: `${title}: list the stages in order.`, back: stages.join(' → ') },
    ...stages.slice(0, -1).map((s, i): CardInput => ({ ...base, kind: 'sequence', front: `${title}: what comes after "${s}"?`, back: stages[i + 1]! })),
  ];
}

// ---------------------------------------------------------------- related misconceptions

/** Catalogued misconceptions for the card's topic, most similar to the card's text first. */
export function relatedMisconceptions(card: Pick<Card, 'topicId' | 'front' | 'back'>, catalogue: readonly MisconceptionEntry[], max = 3): readonly { readonly id: string; readonly description: string; readonly similarity: number }[] {
  if (!Number.isSafeInteger(max) || max < 1 || max > LIMITS.misconceptions) throw invalid('max');
  const t = `${card.front} ${card.back}`;
  return catalogue.filter((m) => m.topicId === card.topicId)
    .map((m) => ({ id: m.id, description: m.description, similarity: Math.round(similarity(t, m.description) * 100) / 100 }))
    .sort((a, b) => b.similarity - a.similarity || a.id.localeCompare(b.id))
    .slice(0, max);
}

// ---------------------------------------------------------------- workload

export interface WorkloadLimit {
  readonly reviews: number;
  readonly newCards: number;
  readonly minutes: number;
  /** Days the current backlog takes to clear at this limit (null: no backlog). */
  readonly backlogDays: number | null;
  readonly notes: readonly string[];
}

/** Converts a daily time budget into review and new-card limits (never more than the time allows). */
export function workloadLimit(deck: Deck, today: number, budget: { readonly minutesPerDay: number; readonly secondsPerReview?: number; readonly secondsPerNew?: number; readonly maxNewShare?: number }): WorkloadLimit {
  if (!Number.isSafeInteger(today) || today < 0) throw invalid('today');
  const minutes = budget?.minutesPerDay;
  const perReview = budget.secondsPerReview ?? 10;
  const perNew = budget.secondsPerNew ?? 30;
  const share = budget.maxNewShare ?? 0.3;
  if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 600) throw invalid('minutesPerDay');
  if (!Number.isSafeInteger(perReview) || perReview < 3 || perReview > 300 || !Number.isSafeInteger(perNew) || perNew < 3 || perNew > 600) throw invalid('seconds');
  if (typeof share !== 'number' || !(share >= 0 && share <= 1)) throw invalid('maxNewShare');
  const seconds = minutes * 60;
  const active = deck.cards().filter((c) => !c.suspended);
  const due = active.filter((c) => c.history.length > 0 && c.srs.dueDay <= today).length;
  const reviews = Math.min(due, Math.floor(seconds / perReview));
  const left = seconds - reviews * perReview;
  const fresh = active.filter((c) => c.history.length === 0).length;
  const newCards = due > reviews ? 0 : Math.min(fresh, Math.floor(Math.min(left, seconds * share) / perNew));
  const notes: string[] = [];
  const backlogDays = due > reviews ? Math.ceil(due / Math.max(1, Math.floor(seconds / perReview))) : null;
  if (backlogDays !== null) notes.push(`${due} reviews are due; at ${minutes} minutes a day the backlog takes about ${backlogDays} days. New cards wait until it is clear.`);
  if (newCards === 0 && fresh > 0 && backlogDays === null) notes.push('No time is left for new cards today.');
  return { reviews, newCards, minutes: Math.ceil((reviews * perReview + newCards * perNew) / 60), backlogDays, notes };
}

// ---------------------------------------------------------------- save policy (pending OD-9)

export type CardSaveDecision = 'preview-only' | 'save' | 'refuse';
export interface CardSaveRequest {
  readonly generated: boolean;
  readonly explicitSave: boolean;
  readonly storageEnabled: boolean;
  readonly memoryEnabled: boolean;
}

/**
 * The PROPOSED owner policy (pending approval, Agent 5 OD-9): automatically generated cards may be
 * previewed; persistent saving needs an explicit save and enabled learning storage; nothing
 * persistent is created while memory is disabled. Conflicts with Agent 6 G13 (which expects an
 * intentional card save to be allowed with memory off) until the owner decides.
 */
export function cardSaveDecision(r: CardSaveRequest): { readonly decision: CardSaveDecision; readonly reason: string } {
  if (typeof r !== 'object' || r === null) return { decision: 'refuse', reason: 'Invalid request.' };
  if (r.memoryEnabled !== true) return { decision: r.generated === true ? 'preview-only' : 'refuse', reason: 'Learning memory is off, so nothing is saved. Generated cards can still be previewed.' };
  if (r.storageEnabled !== true) return { decision: r.generated === true ? 'preview-only' : 'refuse', reason: 'Learning storage is not enabled.' };
  if (r.explicitSave !== true) return { decision: 'preview-only', reason: 'Cards are saved only when you choose to save them.' };
  return { decision: 'save', reason: 'Saved at your request.' };
}

/** Validates generated inputs for a preview; nothing is stored and nothing enters a deck. */
export function previewCards(inputs: readonly CardInput[]): readonly { readonly ok: boolean; readonly front: string; readonly back: string; readonly reason?: string }[] {
  if (!Array.isArray(inputs) || inputs.length > 200) throw tooMany('preview', 200);
  return inputs.map((i) => {
    const v = validateCard(i);
    return v.ok ? { ok: true, front: v.card.front, back: v.card.back } : { ok: false, front: String(i?.front ?? '').slice(0, LIMITS.sideChars), back: '', reason: v.reason };
  });
}
