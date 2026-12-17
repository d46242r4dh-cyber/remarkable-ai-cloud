// Model profiles and prompt budgeting (Agent 2, P1b): prepares the chatbot for a real local model
// with a small context window (8 GB RAM, 4 GB VRAM target). Pure; no model names are assumed.
import type { AnswerRequest, LlmMessage, SolverResult } from '../contracts/index.ts';
import type { ConversationTurn } from '../context/conversation.ts';
import type { PromptStyle } from './prompt.ts';
import { buildMessages } from './prompt.ts';

export interface ModelProfile {
  /** Total context window of the model, in tokens. */
  readonly contextTokens: number;
  readonly maxOutputTokens: number;
  readonly timeoutMs: number;
  readonly temperature: number;
  /** Extra calls allowed to repair an unparseable reply (bounded; same timeout and mutex). */
  readonly repairAttempts: number;
  /** Prompt style; 'compact' for very small models. Default 'standard'. */
  readonly promptStyle?: PromptStyle;
  /** Most sections kept from one reply (extra ones are dropped with a warning). Default 12. */
  readonly maxSections?: number;
  /** Most conversation turns offered to the model. Default: unlimited (budget decides). */
  readonly maxHistoryTurns?: number;
  /** Most context blocks offered to the model. Default: unlimited (budget decides). */
  readonly maxContextBlocks?: number;
}

/** Conservative default for a small quantized local model (estimate, to be tuned on the PC). */
export const SMALL_LOCAL_PROFILE: ModelProfile = Object.freeze({ contextTokens: 4_096, maxOutputTokens: 768, timeoutMs: 180_000, temperature: 0.2, repairAttempts: 1 });

/**
 * Profile for qwen2.5:1.5b (Q4) through Ollama on the owner's PC. NOT evaluated: the numbers are
 * conservative starting points for Agent 1's runtime benchmark. The model supports a 32k
 * context, but Ollama defaults to a 2048-token window: Agent 1 must request num_ctx = 4096 (the
 * value assumed here). 4096 tokens keep the KV cache small enough for 8 GB RAM / 4 GB VRAM.
 */
export const QWEN25_1_5B_PROFILE: ModelProfile = Object.freeze({
  contextTokens: 4_096, maxOutputTokens: 512, timeoutMs: 120_000, temperature: 0.1, repairAttempts: 1,
  promptStyle: 'compact', maxSections: 4, maxHistoryTurns: 2, maxContextBlocks: 24,
});

/** Rough token estimate (about 3.5 characters per token, plus per-message overhead). Deliberately pessimistic. */
export function estimateTokens(messages: readonly LlmMessage[]): number {
  return messages.reduce((n, m) => n + Math.ceil(m.content.length / 3.5) + 4, 0);
}

export interface FittedPrompt {
  readonly messages: LlmMessage[];
  readonly droppedHistory: number;
  readonly droppedContext: number;
}

/**
 * Builds the prompt within the profile's input budget. Drops the oldest conversation turns
 * first, then the most distant context (earlier pages before the current page). The question is
 * never shortened: if it does not fit on its own, null is returned (the caller fails cleanly).
 */
export function fitPrompt(request: AnswerRequest, history: readonly ConversationTurn[], solver: SolverResult | null, profile: ModelProfile, notes: readonly string[] = []): FittedPrompt | null {
  const budget = profile.contextTokens - profile.maxOutputTokens - 64;
  let h = profile.maxHistoryTurns === undefined ? [...history] : history.slice(-Math.max(0, profile.maxHistoryTurns));
  let ctx = profile.maxContextBlocks === undefined ? [...request.context] : request.context.slice(0, Math.max(0, profile.maxContextBlocks));
  for (;;) {
    const messages = buildMessages({ ...request, context: ctx }, h, solver, profile.promptStyle ?? 'standard', profile.maxSections ?? 4, notes);
    if (estimateTokens(messages) <= budget) return { messages, droppedHistory: history.length - h.length, droppedContext: request.context.length - ctx.length };
    if (h.length > 0) h = h.slice(1);
    else if (ctx.length > 0) ctx = ctx.slice(0, -1);
    else return null;
  }
}
