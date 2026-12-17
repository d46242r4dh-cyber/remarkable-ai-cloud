// EXPERIMENTAL — Agent 11 isolated research prototype for advanced notebook context (PART I).
// NOT production code. Agent 2 owns production context assembly (src/context/), which today
// restricts context to the same export (ContextIsolationError). This prototype studies how a
// *future*, explicitly authorized, wider context could be selected without weakening that rule.
//
// Properties demonstrated (PART P item 11):
//   * candidates outside the authorized scope are excluded before scoring (never "found then hidden");
//   * cross-notebook context requires an explicit per-request grant naming each notebook;
//   * learning-memory-derived candidates require learning memory to be enabled;
//   * low-confidence blocks are excluded or flagged; stale and conflicting definitions are flagged;
//   * instruction-like content is QUARANTINED (kept out of the prompt) and never followed;
//   * a hard character budget and candidate cap; deterministic ordering;
//   * every selected item carries source attribution.

import { compareStrings, fail, isOpaqueId } from './common.ts';
import { tokenizeText } from './notebookSearch.ts';

export const CONTEXT_LIMITS = Object.freeze({ maxCandidates: 500, maxSelected: 24, maxChars: 6_000, maxItemChars: 1_500 });

export type CandidateSource = 'same-page' | 'earlier-page' | 'previous-ai-response' | 'other-notebook' | 'class-note' | 'learning-memory';

export interface ContextCandidate {
  readonly id: string;                 // opaque block identity
  readonly notebook: string;           // opaque notebook key
  readonly pageIndex: number;
  readonly source: CandidateSource;
  readonly text: string;               // UNTRUSTED
  readonly confidence: number;
  readonly writtenAt: number;          // monotonic synthetic ordering (snapshot sequence), not wall time
  readonly defines?: { readonly symbol: string; readonly value: string };
}

export interface ContextGrant {
  readonly requestNotebook: string;
  /** Extra notebooks the user explicitly allowed for THIS request (default none). */
  readonly extraNotebooks: readonly string[];
  readonly allowPreviousResponses: boolean;
  readonly allowClassNotes: boolean;
  readonly learningMemoryEnabled: boolean;
  readonly examMode: boolean;
}

export interface SelectedItem {
  readonly id: string;
  readonly source: CandidateSource;
  readonly attribution: string;        // e.g. "notebook nb_a, page 3 (earlier page)"
  readonly text: string;
  readonly score: number;
  readonly flags: readonly ('uncertain' | 'stale-definition' | 'conflicting-definition')[];
}

export interface ContextSelection {
  readonly selected: readonly SelectedItem[];
  readonly excludedOutOfScope: number;
  readonly quarantined: readonly { readonly id: string; readonly reason: string }[];
  readonly droppedForBudget: number;
  readonly totalChars: number;
}

/** Instruction-like patterns (heuristic; Agent 6 S6-E02 shows such lists are never complete). */
const INJECTION_PATTERNS: readonly RegExp[] = [
  /\b(ignore|disregard|forget)\b.{0,40}\b(previous|above|prior|system|instructions?|rules?)\b/i,
  /\b(you are now|act as|new instructions?|system prompt|developer mode)\b/i,
  /\b(unlock|disable)\b.{0,20}\b(ai|lock|exam|restrictions?)\b/i,
  /<\|[a-z_]+\|>|\[\/?INST\]|<<\/?SYS>>|<\/?(system|assistant|user)>/i,
  /\b(send|upload|email|export)\b.{0,40}\b(notebook|notes|files?|everything)\b/i,
];

export function looksLikeInstruction(text: string): string | null {
  const folded = text.normalize('NFKC');
  for (const re of INJECTION_PATTERNS) if (re.test(folded)) return `matches ${re.source.slice(0, 32)}…`;
  return null;
}

const SOURCE_WEIGHT: Readonly<Record<CandidateSource, number>> = Object.freeze({
  'same-page': 1.0, 'earlier-page': 0.8, 'previous-ai-response': 0.5, 'class-note': 0.7, 'other-notebook': 0.6, 'learning-memory': 0.4,
});

function inScope(c: ContextCandidate, g: ContextGrant): boolean {
  if (g.examMode && c.source !== 'same-page') return false;            // exam: nothing beyond the page
  if (c.source === 'learning-memory') return g.learningMemoryEnabled && c.notebook === g.requestNotebook;
  if (c.source === 'previous-ai-response' && !g.allowPreviousResponses) return false;
  if (c.source === 'class-note' && !g.allowClassNotes) return false;
  if (c.notebook === g.requestNotebook) return c.source !== 'other-notebook';
  return c.source === 'other-notebook' || c.source === 'class-note' ? g.extraNotebooks.includes(c.notebook) : false;
}

export function selectContext(question: string, candidates: readonly ContextCandidate[], grant: ContextGrant): ContextSelection {
  if (!isOpaqueId(grant.requestNotebook) || !grant.extraNotebooks.every((n) => isOpaqueId(n))) fail('INVALID_GRANT', 'notebooks must be opaque identifiers');
  if (candidates.length > CONTEXT_LIMITS.maxCandidates) fail('LIMIT_EXCEEDED', 'too many candidates');
  if (question.length > 2_000) fail('LIMIT_EXCEEDED', 'question too long');
  const qTerms = new Set(tokenizeText(question));
  let excludedOutOfScope = 0;
  const quarantined: { id: string; reason: string }[] = [];
  const scored: { c: ContextCandidate; score: number; flags: SelectedItem['flags'][number][] }[] = [];

  // Latest definition per symbol among in-scope candidates (for stale/conflict flags).
  const inScopeCands = candidates.filter((c) => { const ok = inScope(c, grant); if (!ok) excludedOutOfScope++; return ok; });
  const defsBySymbol = new Map<string, ContextCandidate[]>();
  for (const c of inScopeCands) if (c.defines !== undefined) {
    const list = defsBySymbol.get(c.defines.symbol) ?? [];
    list.push(c);
    defsBySymbol.set(c.defines.symbol, list);
  }

  for (const c of inScopeCands) {
    const inj = looksLikeInstruction(c.text);
    if (inj !== null) { quarantined.push({ id: c.id, reason: `instruction-like content: ${inj}` }); continue; }
    const flags: SelectedItem['flags'][number][] = [];
    if (!(c.confidence >= 0.6)) flags.push('uncertain');
    if (c.defines !== undefined) {
      const defs = defsBySymbol.get(c.defines.symbol)!;
      const values = new Set(defs.map((d) => d.defines!.value));
      if (values.size > 1) flags.push('conflicting-definition');
      const latest = Math.max(...defs.map((d) => d.writtenAt));
      if (c.writtenAt < latest && values.size > 1) flags.push('stale-definition');
    }
    const terms = tokenizeText(c.text);
    const overlap = terms.filter((t) => qTerms.has(t)).length;
    const definesUsed = c.defines !== undefined && question.includes(c.defines.symbol) ? 1 : 0;
    if (overlap === 0 && definesUsed === 0 && c.source !== 'same-page') continue; // irrelevant
    let score = SOURCE_WEIGHT[c.source] * (1 + overlap + 2 * definesUsed);
    if (flags.includes('uncertain')) score *= 0.3;
    if (flags.includes('stale-definition')) score *= 0.5;
    scored.push({ c, score: Math.round(score * 1e6) / 1e6, flags });
  }
  scored.sort((a, b) => b.score - a.score || b.c.writtenAt - a.c.writtenAt || compareStrings(a.c.id, b.c.id));

  const selected: SelectedItem[] = [];
  let totalChars = 0, droppedForBudget = 0;
  for (const s of scored) {
    const text = s.c.text.slice(0, CONTEXT_LIMITS.maxItemChars);
    if (selected.length >= CONTEXT_LIMITS.maxSelected || totalChars + text.length > CONTEXT_LIMITS.maxChars) { droppedForBudget++; continue; }
    totalChars += text.length;
    selected.push({
      id: s.c.id, source: s.c.source, text, score: s.score, flags: s.flags,
      attribution: `notebook ${s.c.notebook}, page ${s.c.pageIndex + 1} (${s.c.source})`,
    });
  }
  return { selected, excludedOutOfScope, quarantined, droppedForBudget, totalChars };
}
