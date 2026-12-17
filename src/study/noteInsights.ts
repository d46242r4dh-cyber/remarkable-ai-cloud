// Note insights (Agent 4, batch 4 part J). Read-only: notes are never modified, completed or rewritten.
//
// Every insight keeps the region attribution and note reference it came from, and separates what is
// IN the notes (`found`, with a short quote of the source) from what is INFERRED (`suggestion`, always
// labelled as a suggestion). Kinds:
//   missing-definition, incomplete-explanation, contradiction, unanswered-question, uncertain-recognition
//       (from reviewNotes, re-labelled)
//   missing-unit             a physics calculation whose result has no unit
//   unexplained-variable     a symbol in a physics formula that the notes never explain
//   missing-diagram          the notes point at a diagram/figure that is not on the page (when
//                            recognition results are supplied; only block kinds and positions are read)
//   related-topic            a curriculum neighbour of a topic in the notes (inferred)
//   revision-opportunity     material in the notes that suits flashcards or practice (inferred)

import type { RecognitionResult, Subject } from '../contracts/index.ts';
import type { Curriculum, NoteRef } from './curriculum.ts';
import { reviewNotes } from './noteIntelligence.ts';
import type { ExtractedNotes, NoteItem } from './notes.ts';
import { invalid } from './errors.ts';

export type InsightKind =
  | 'missing-definition' | 'incomplete-explanation' | 'contradiction' | 'unanswered-question' | 'uncertain-recognition'
  | 'missing-unit' | 'unexplained-variable' | 'missing-diagram' | 'related-topic' | 'revision-opportunity';

export interface NoteInsight {
  readonly kind: InsightKind;
  readonly refs: readonly NoteRef[];
  readonly region?: string;
  readonly subject?: Subject;
  readonly topicId?: string;
  /** What is in the notes (a short quote), or null when the insight is purely inferred. */
  readonly found: { readonly quote: string; readonly basis: 'source' } | null;
  /** Inferred advice; always labelled. */
  readonly suggestion: { readonly text: string; readonly basis: 'inferred' };
}

export interface NoteInsights { readonly insights: readonly NoteInsight[]; readonly counts: Readonly<Partial<Record<InsightKind, number>>>; readonly notice: string }

const MAX = 200;
const QUOTE = 120;
const quote = (t: string) => (t.length > QUOTE ? `${t.slice(0, QUOTE - 1)}…` : t);
const regionSubject = (x: ExtractedNotes, it: NoteItem): Subject => x.regions?.find((r) => r.id === it.region)?.subject ?? x.subject;
const KNOWN_SYMBOLS = new Set(['e', 'π', 'pi', 'g']);
const NUMBER_RESULT = /=\s*-?\d+(?:[.,]\d+)?(?:\s*(?:[×x*]\s*10\s*\^?\s*-?\d+|e-?\d+))?\s*\.?$/;
const DIAGRAM_REF = /\b(?:see|in|on|from|shown in|look at)?\s*(?:the\s+)?(diagram|figure|fig\.?|sketch|graph|drawing)\s*(\d{1,3})?\s*(below|above|opposite)?/i;

function base(x: ExtractedNotes, it: NoteItem): Pick<NoteInsight, 'refs' | 'region' | 'subject' | 'topicId'> {
  return { refs: [it.ref], ...(it.region === undefined ? {} : { region: it.region }), subject: regionSubject(x, it), ...(it.topicId === undefined ? {} : { topicId: it.topicId }) };
}

/** Variables in a formula: single letters (optionally with a subscript), Greek letters excluded except known constants. */
function variablesOf(formula: string): string[] {
  const rhs = formula.replace(/\d+(?:\.\d+)?/g, ' ');
  const vars = rhs.match(/(?<![A-Za-z])[A-Za-z](?:_[A-Za-z0-9]{1,3})?(?![A-Za-z])/g) ?? [];
  return [...new Set(vars)].filter((v) => !KNOWN_SYMBOLS.has(v));
}

function explained(symbol: string, corpus: string): boolean {
  const s = symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:\\bwhere\\s+${s}\\b|(?<![A-Za-z])${s}\\s*(?:is|=|:|-|–|denotes|represents|stands for|means)\\s*(?:the\\s+|a\\s+|an\\s+)?[a-z]{3,})`).test(corpus);
}

/**
 * Insights for extracted notes. `recognition` (optional) lets missing-diagram checks see where
 * diagram blocks are; their content is never read.
 */
export function noteInsights(extracted: ExtractedNotes, options: { readonly curriculum?: Curriculum; readonly recognition?: readonly RecognitionResult[] } = {}): NoteInsights {
  if (typeof extracted !== 'object' || extracted === null || !Array.isArray(extracted.items)) throw invalid('extracted');
  const out: NoteInsight[] = [];
  const push = (i: NoteInsight) => { if (out.length < MAX) out.push(i); };
  const items = extracted.items.filter((i) => i.flagged !== true);
  const byRef = (r: NoteRef) => items.find((i) => i.ref.snapshot === r.snapshot && i.ref.pageIndex === r.pageIndex && i.ref.blockIndex === r.blockIndex);
  const at = (r: NoteRef): Pick<NoteInsight, 'refs' | 'region' | 'subject' | 'topicId'> => { const it = byRef(r); return it === undefined ? { refs: [r] } : base(extracted, it); };

  // From the existing consistency review (source observations with labelled suggestions).
  const review = reviewNotes(extracted, options.curriculum);
  for (const g of review.gaps.filter((x) => x.kind === 'term-not-defined')) {
    push({ kind: 'missing-definition', refs: g.refs, ...(g.topicId === undefined ? {} : { topicId: g.topicId }), found: { quote: quote(g.text), basis: 'source' }, suggestion: { text: 'Add a one-line definition in your own words.', basis: 'inferred' } });
  }
  for (const c of review.contradictions) push({ kind: 'contradiction', ...at(c.refs[0]), refs: [...c.refs], found: { quote: quote(`${c.texts[0]} | ${c.texts[1]}`), basis: 'source' }, suggestion: { text: 'Check which version is right against your textbook or teacher.', basis: 'inferred' } });
  for (const n of review.incomplete) {
    const kind: InsightKind = n.reason === 'question-without-answer' ? 'unanswered-question' : 'incomplete-explanation';
    push({ kind, ...at(n.ref), found: { quote: quote(n.text), basis: 'source' }, suggestion: { text: kind === 'unanswered-question' ? 'Answer the question once you have worked it out, or ask your teacher.' : 'Finish this explanation when you next revise this page.', basis: 'inferred' } });
  }
  for (const u of review.uncertain) push({ kind: 'uncertain-recognition', ...at(u.ref), found: { quote: quote(u.text), basis: 'source' }, suggestion: { text: 'Check this against the page; it was hard to read.', basis: 'inferred' } });

  // Physics: missing units and unexplained variables.
  const corpus = items.map((i) => `${i.term ?? ''} ${i.text}`).join('\n');
  for (const it of items) {
    if (regionSubject(extracted, it) !== 'physics') continue;
    if ((it.kind === 'example' || it.kind === 'formula' || it.kind === 'statement') && NUMBER_RESULT.test(it.text.trim())) {
      push({ kind: 'missing-unit', ...base(extracted, it), found: { quote: quote(it.text), basis: 'source' }, suggestion: { text: 'Add the unit to the final value (and carry units through each line).', basis: 'inferred' } });
    }
    if (it.kind === 'formula') {
      const missing = variablesOf(it.text).filter((v) => !explained(v, corpus));
      if (missing.length > 0) push({ kind: 'unexplained-variable', ...base(extracted, it), found: { quote: quote(it.text), basis: 'source' }, suggestion: { text: `Say what ${missing.join(', ')} stand${missing.length === 1 ? 's' : ''} for, with units.`, basis: 'inferred' } });
    }
  }

  // Diagrams referenced but absent (only with recognition results).
  if (options.recognition !== undefined) {
    const diagrams = options.recognition.flatMap((p) => p.blocks.map((b, i) => ({ snapshot: p.snapshot, pageIndex: p.pageIndex, blockIndex: i, kind: b.kind }))).filter((b) => b.kind === 'diagram');
    for (const it of items) {
      const m = DIAGRAM_REF.exec(it.text);
      if (m === null || !/\b(see|shown|below|above|opposite|figure|fig|look)\b/i.test(it.text)) continue;
      const pos = m[3]?.toLowerCase();
      const samePage = diagrams.filter((d) => d.snapshot === it.ref.snapshot && d.pageIndex === it.ref.pageIndex);
      const ok = pos === 'below' ? samePage.some((d) => d.blockIndex > it.ref.blockIndex) : pos === 'above' ? samePage.some((d) => d.blockIndex < it.ref.blockIndex)
        : diagrams.some((d) => d.snapshot === it.ref.snapshot);
      if (!ok) push({ kind: 'missing-diagram', ...base(extracted, it), found: { quote: quote(it.text), basis: 'source' }, suggestion: { text: 'The referenced diagram is not on the page; sketch it or note where it is.', basis: 'inferred' } });
    }
  }

  // Inferred: related topics and revision opportunities.
  const cur = options.curriculum;
  if (cur !== undefined) {
    const present = new Set(extracted.topics);
    for (const t of [...present].sort()) {
      if (cur.topic(t) === undefined) continue;
      const neighbours = [...cur.prerequisites(t), ...cur.dependents(t)].filter((n) => !present.has(n)).sort();
      for (const n of neighbours.slice(0, 2)) push({ kind: 'related-topic', refs: [], topicId: n, subject: cur.topic(n)!.subject, found: null, suggestion: { text: `${cur.topic(n)!.topic.title} is closely related to ${cur.topic(t)!.topic.title}${cur.prerequisites(t).includes(n) ? ' (it comes first)' : ' (it builds on it)'}.`, basis: 'inferred' } });
    }
  }
  const byTopic = new Map<string, NoteItem[]>();
  for (const it of items) if ((it.kind === 'definition' || it.kind === 'formula' || it.kind === 'sequence') && it.uncertain !== true) byTopic.set(it.topicId ?? 'unclassified', [...(byTopic.get(it.topicId ?? 'unclassified') ?? []), it]);
  for (const [topicId, list] of [...byTopic].sort(([a], [b]) => a.localeCompare(b))) {
    if (list.length < 2) continue;
    push({ kind: 'revision-opportunity', refs: list.slice(0, 10).map((i) => i.ref), ...(topicId === 'unclassified' ? {} : { topicId }), found: null, suggestion: { text: `${list.length} definitions, formulas or sequences here could become flashcards or a short self-test.`, basis: 'inferred' } });
  }

  const counts: Partial<Record<InsightKind, number>> = {};
  for (const i of out) counts[i.kind] = (counts[i.kind] ?? 0) + 1;
  return { insights: out, counts, notice: 'These insights point at places in your notes. Quotes are from your notes; suggestions are inferred. Nothing in your notes was changed.' };
}
