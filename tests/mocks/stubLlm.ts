// Deterministic LLM stub for cloud development: no network. Replies from a scripted table.
import type { LlmMessage, LlmProvider } from '../../src/contracts/index.ts';

export function createStubLlm(reply: (messages: readonly LlmMessage[]) => string): LlmProvider & { readonly calls: (readonly LlmMessage[])[] } {
  const calls: (readonly LlmMessage[])[] = [];
  return {
    name: 'stub', local: true, calls,
    async complete(messages, _options, signal) { signal.throwIfAborted(); calls.push(messages); return reply(messages); },
  };
}
