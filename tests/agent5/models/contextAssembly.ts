// Agent 5 (I6) REFERENCE MODEL, test-only. Recognition-to-context assembly (I6-CONTRACT-RECOGNITION-CONTEXT.md).
// Not production code, not a contract. Agent 2 owns context assembly, Agent 7 the budgets, Agent 8
// recognition confidence, Agent 11 the wider-context sources. Rules fixed here:
//   R-1 The question is never truncated; if it alone exceeds the input budget the request is refused.
//   R-2 Input budget = context window − reserved output (4,096 − 512 = 3,584; Agent 7 uses 3,520 after
//       the system prompt) and at most 24 context blocks. Enforced by counted tokens, never by characters.
//   R-3 Sources beyond the current notebook need explicit permission: other notebooks (crossNotebook),
//       learning memory (memory). Previous responses are allowed only as the text that was SHOWN.
//   R-4 Every included block carries provenance: source, notebook key, page key, coverage, confidence.
//   R-5 Partial recognition coverage is never hidden: included partial blocks produce a warning.
//   R-6 Conflicting definitions of the same handwritten symbol produce a clarification naming both;
//       the assembler never picks one. Low-confidence readings (< 0.9) are never used as definitions.
//   R-7 A trailing '=' is detected as a PROPOSAL only; it never triggers an answer by itself.
//       Recalculation after an edit is a proposal only. Both need the ANSWER command or owner action.

export type Source = 'same-page' | 'same-notebook' | 'previous-response' | 'other-notebook' | 'learning-memory';
export interface Candidate {
  source: Source; notebookKey: string; pageKey: string | null; text: string; tokens: number;
  coverage: 'complete' | 'partial'; confidence: number;
  shown?: boolean;                                  // previous responses: was this exact text shown?
  definitions?: { symbol: string; meaning: string }[];
}
export interface Permissions { crossNotebook: boolean; memory: boolean }
export interface Budget { contextWindow: number; reservedOutput: number; systemPrompt: number; maxBlocks: number }
export const DEFAULT_BUDGET: Budget = { contextWindow: 4096, reservedOutput: 512, systemPrompt: 64, maxBlocks: 24 };

export interface Provenance { source: Source; notebookKey: string; pageKey: string | null; coverage: 'complete' | 'partial'; confidence: number }
export type Assembly =
  | { kind: 'refused'; reason: 'question-too-long' }
  | { kind: 'clarify'; symbol: string; meanings: string[] }
  | { kind: 'ok'; blocks: { text: string; provenance: Provenance }[]; tokens: number; warnings: string[]; excluded: { source: Source; reason: string }[] };

const PRIORITY: Readonly<Record<Source, number>> = { 'same-page': 0, 'same-notebook': 1, 'previous-response': 2, 'other-notebook': 3, 'learning-memory': 4 };
export const DEFINITION_CONFIDENCE = 0.9;

export function assemble(questionTokens: number, candidates: readonly Candidate[], perms: Permissions, budget: Budget = DEFAULT_BUDGET): Assembly {
  const input = budget.contextWindow - budget.reservedOutput - budget.systemPrompt;
  if (questionTokens > input) return { kind: 'refused', reason: 'question-too-long' };
  const excluded: { source: Source; reason: string }[] = [];
  const allowed = candidates.filter((c) => {
    if (c.source === 'other-notebook' && !perms.crossNotebook) { excluded.push({ source: c.source, reason: 'no-cross-notebook-permission' }); return false; }
    if (c.source === 'learning-memory' && !perms.memory) { excluded.push({ source: c.source, reason: 'memory-off' }); return false; }
    if (c.source === 'previous-response' && c.shown !== true) { excluded.push({ source: c.source, reason: 'not-shown' }); return false; }
    return true;
  });
  const ordered = [...allowed].sort((a, b) => PRIORITY[a.source] - PRIORITY[b.source]);
  const blocks: { text: string; provenance: Provenance }[] = [];
  let tokens = questionTokens;
  for (const c of ordered) {
    if (blocks.length >= budget.maxBlocks) { excluded.push({ source: c.source, reason: 'block-limit' }); continue; }
    if (tokens + c.tokens > input) { excluded.push({ source: c.source, reason: 'budget' }); continue; }
    tokens += c.tokens;
    blocks.push({ text: c.text, provenance: { source: c.source, notebookKey: c.notebookKey, pageKey: c.pageKey, coverage: c.coverage, confidence: c.confidence } });
  }
  // R-6: definitions only from included, confident readings; conflicts are never resolved silently.
  const defs = new Map<string, Set<string>>();
  for (const c of ordered) {
    if (!blocks.some((b) => b.text === c.text && b.provenance.source === c.source)) continue;
    if (c.confidence < DEFINITION_CONFIDENCE) continue;
    for (const d of c.definitions ?? []) { const s = defs.get(d.symbol) ?? new Set<string>(); s.add(d.meaning); defs.set(d.symbol, s); }
  }
  for (const [symbol, meanings] of defs) if (meanings.size > 1) return { kind: 'clarify', symbol, meanings: [...meanings].sort() };
  const warnings = blocks.some((b) => b.provenance.coverage === 'partial') ? ['context includes partially recognized pages'] : [];
  return { kind: 'ok', blocks, tokens, warnings, excluded };
}

/** R-7: a trailing '=' is a proposal; only an ANSWER command (or owner action) can request an answer. */
export function equalsProposal(line: string, hasAnswerCommand: boolean): { propose: boolean; answer: boolean } {
  const propose = /[^=<>!]=\s*$/.test(line.trim()) || /^=\s*$/.test(line.trim());
  return { propose, answer: hasAnswerCommand };
}

/** R-7: an edit to an answered calculation yields a recalculation PROPOSAL, never an automatic answer. */
export function recalculationProposal(previousInputDigest: string, currentInputDigest: string, ownerAccepted: boolean): 'none' | 'proposed' | 'authorized' {
  if (previousInputDigest === currentInputDigest) return 'none';
  return ownerAccepted ? 'authorized' : 'proposed';
}
