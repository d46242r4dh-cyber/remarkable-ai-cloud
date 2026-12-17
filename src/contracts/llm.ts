// Shared contract (owner: Agent 2). Types only. Production implementation: local Ollama
// (localhost:11434) reached only through Agent 1's network guard. Cloud providers are
// disabled by default and need per-request owner approval (SPECIFICATION §6).
export interface LlmMessage { readonly role: 'system' | 'user' | 'assistant'; readonly content: string }
export interface LlmOptions { readonly maxTokens: number; readonly temperature?: number }
export interface LlmProvider {
  readonly name: string;
  readonly local: boolean;
  complete(messages: readonly LlmMessage[], options: LlmOptions, signal: AbortSignal): Promise<string>;
}
