// Notebook review additions for batch 5 part K (Agent 4). Read-only: notebooks are never modified,
// completed or rewritten. Builds on `noteInsights` and keeps its rules: every insight keeps its page
// and region provenance, and separates what is IN the notes (`found`, a quote) from what is INFERRED
// (`suggestion`).
//
// New kinds:
//   incomplete-derivation    a derivation line that stops mid-way (trailing =, ⇒, →, … or an operator)
//   potential-misconception  note text resembling a catalogued misconception of its topic; only a
//                            possibility for the learner to check, never a finding of error
//   diagram-not-interpreted  a diagram region was detected; its content has NOT been interpreted, and
//                            detection is never treated as knowing what it shows
//   margin-note              a margin note is kept apart from the main text (Agent 8)
//   struck-region            a reminder that struck-out regions were left alone
//
// Agent 8 rules applied:
//   - readings that are uncertain (marked uncertain, or below the 0.85 "confirmed" threshold) are
//     never used as evidence of a mistake: no misconception or derivation insight is built on them;
//   - struck-out regions are never completed: every insight whose source lies in a struck region is
//     dropped, except the reminder that the region is struck;
//   - thresholds (0.6 / 0.85) are Agent 8's uncalibrated values, used as given.

import type { RecognitionResult } from '../contracts/index.ts';
import type { Curriculum, NoteRef } from './curriculum.ts';
import { invalid, tooMany } from './errors.ts';
import type { InsightKind, NoteInsight } from './noteInsights.ts';
import { noteInsights } from './noteInsights.ts';
import type { ExtractedNotes, NoteItem } from './notes.ts';
import { matchMisconception, misconceptionCatalogue } from './subjectIntelligence.ts';

export type ReviewKind = InsightKind | 'incomplete-derivation' | 'potential-misconception' | 'diagram-not-interpreted' | 'margin-note' | 'struck-region';

export interface ReviewInsight extends Omit<NoteInsight, 'kind'> { readonly kind: ReviewKind }

/** Page markings supplied by recognition (Agent 8's proposed fields; mirrored, not a shared contract). */
export interface PageMarking { readonly ref: NoteRef; readonly kind: 'struck' | 'margin' }

export interface NotebookReview {
  readonly insights: readonly ReviewInsight[];
  readonly counts: Readonly<Partial<Record<ReviewKind, number>>>;
  /** Insights left out because their source is in a struck-out region. */
  readonly suppressedStruck: number;
  readonly notice: string;
}

export const CONFIRMED_READING = 0.85;
const MAX = 250;
const QUOTE = 120;
const quote = (t: string) => (t.length > QUOTE ? `${t.slice(0, QUOTE - 1)}…` : t);
const sameRef = (a: NoteRef, b: NoteRef) => a.snapshot === b.snapshot && a.pageIndex === b.pageIndex && a.blockIndex === b.blockIndex;
const TRAILING = /(?:=|⇒|=>|→|->|…|\.\.\.|[+\-−×*/÷])\s*$/;
const confirmed = (it: NoteItem) => it.uncertain !== true && it.flagged !== true && it.confidence >= CONFIRMED_READING;

export function notebookReview(extracted: ExtractedNotes, options: { readonly curriculum?: Curriculum; readonly recognition?: readonly RecognitionResult[]; readonly markings?: readonly PageMarking[] } = {}): NotebookReview {
  if (typeof extracted !== 'object' || extracted === null || !Array.isArray(extracted.items)) throw invalid('extracted');
  const markings = options.markings ?? [];
  if (!Array.isArray(markings)) throw invalid('markings');
  if (markings.length > 1_000) throw tooMany('markings', 1_000);
  const struck = markings.filter((m) => m.kind === 'struck').map((m) => m.ref);
  const margin = markings.filter((m) => m.kind === 'margin').map((m) => m.ref);
  const isStruck = (r: NoteRef) => struck.some((s) => sameRef(s, r));
  const isMargin = (r: NoteRef) => margin.some((s) => sameRef(s, r));

  const out: ReviewInsight[] = [];
  let suppressedStruck = 0;
  const push = (i: ReviewInsight) => {
    if (i.refs.length > 0 && i.refs.every(isStruck)) { suppressedStruck++; return; }
    if (out.length < MAX) out.push(i);
  };
  const at = (it: NoteItem) => ({ refs: [it.ref], ...(it.region === undefined ? {} : { region: it.region }), ...(it.subject === undefined ? {} : { subject: it.subject }), ...(it.topicId === undefined ? {} : { topicId: it.topicId }) });

  for (const i of noteInsights(extracted, options).insights) push(i);

  const items = extracted.items.filter((i) => i.flagged !== true);
  // Incomplete derivations: only confirmed readings, never in struck regions (pushed then filtered).
  for (const it of items) {
    if ((it.kind !== 'formula' && it.kind !== 'example' && it.kind !== 'statement') || !confirmed(it)) continue;
    if (TRAILING.test(it.text.trim())) push({ kind: 'incomplete-derivation', ...at(it), found: { quote: quote(it.text), basis: 'source' }, suggestion: { text: 'This line stops part-way. Finish the step when you next revise, or note what it should lead to.', basis: 'inferred' } });
  }
  // Potential misconceptions: confirmed readings only; a possibility, never a verdict.
  if (options.curriculum !== undefined) {
    const catalogue = misconceptionCatalogue(options.curriculum);
    for (const it of items) {
      // At least four words: a short fragment ("lifetime") would match any description containing it.
      if (it.topicId === undefined || !confirmed(it) || it.kind === 'misconception' || it.kind === 'heading' || it.text.trim().split(/\s+/).length < 4) continue;
      const m = matchMisconception(catalogue, it.topicId, it.text);
      if (m !== null) push({ kind: 'potential-misconception', ...at(it), found: { quote: quote(it.text), basis: 'source' }, suggestion: { text: `This may reflect a common misconception ("${m.description}"). Check it against your textbook; it may be fine in context.`, basis: 'inferred' } });
    }
  }
  // Detected diagrams: the region exists; what it shows is unknown.
  for (const page of options.recognition ?? []) {
    page.blocks.forEach((b, blockIndex) => {
      if (b.kind !== 'diagram') return;
      push({ kind: 'diagram-not-interpreted', refs: [{ snapshot: page.snapshot, pageIndex: page.pageIndex, blockIndex }], found: null, suggestion: { text: 'A diagram was detected here, but its content has not been interpreted. Add labels or a caption in your own words if you want it included in revision.', basis: 'inferred' } });
    });
  }
  for (const it of items) {
    if (isMargin(it.ref)) push({ kind: 'margin-note', ...at(it), found: { quote: quote(it.text), basis: 'source' }, suggestion: { text: 'A margin note; it is kept apart from the main text and not merged into it.', basis: 'inferred' } });
  }
  if (struck.length > 0 && out.length < MAX) out.push({ kind: 'struck-region', refs: [], found: null, suggestion: { text: `${struck.length} struck-out region(s) were left alone: nothing there is completed, corrected or used for revision.`, basis: 'inferred' } });

  const counts: Partial<Record<ReviewKind, number>> = {};
  for (const i of out) counts[i.kind] = (counts[i.kind] ?? 0) + 1;
  return { insights: out, counts, suppressedStruck, notice: 'Quotes are from your notes; suggestions are inferred. Detected diagrams are not interpreted. Nothing in your notebook was changed.' };
}
