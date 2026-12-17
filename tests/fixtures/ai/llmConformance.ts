// LlmProvider conformance checks (Agent 2). Agent 1 can run these against the production
// Ollama provider pointed at a LOOPBACK test stub, to show it meets what the chatbot relies on.
// Pure checks: the caller supplies the provider; nothing here opens a connection.
import assert from 'node:assert/strict';
import type { LlmProvider } from '../../../src/contracts/index.ts';

export interface ConformanceOptions {
  /** A provider whose backend answers the probe with any non-empty text. */
  readonly responsive: LlmProvider;
  /** A provider whose backend never answers (to prove cancellation). */
  readonly hanging: LlmProvider;
  readonly cancelWithinMs?: number;
}

export async function checkLlmProviderConformance(o: ConformanceOptions): Promise<void> {
  // 1. Declares itself local: the chatbot refuses anything else.
  assert.equal(o.responsive.local, true, 'provider must be local');
  assert.equal(typeof o.responsive.name, 'string');
  // 2. Returns a string for a minimal request.
  const text = await o.responsive.complete([{ role: 'system', content: 'Reply with OK.' }, { role: 'user', content: 'probe' }], { maxTokens: 8 }, new AbortController().signal);
  assert.equal(typeof text, 'string');
  // 3. An already-aborted signal is refused without work.
  await assert.rejects(o.responsive.complete([{ role: 'user', content: 'probe' }], { maxTokens: 8 }, AbortSignal.abort()));
  // 4. Aborting during a request settles it promptly (no hanging promise).
  const ac = new AbortController();
  const started = Date.now();
  const pending = o.hanging.complete([{ role: 'user', content: 'probe' }], { maxTokens: 8 }, ac.signal);
  setTimeout(() => ac.abort(), 20);
  await assert.rejects(pending);
  assert.ok(Date.now() - started < (o.cancelWithinMs ?? 2_000), 'cancellation must be prompt');
}
