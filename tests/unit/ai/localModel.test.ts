// Readiness for a real local model: budgeting, tolerant parsing, bounded repair, conformance kit.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerRequest, LlmProvider } from '../../../src/contracts/index.ts';
import { ChatError, REPAIR_INSTRUCTION, SMALL_LOCAL_PROFILE, createChatbot, estimateTokens, fitPrompt, parseModelResponse } from '../../../src/ai/index.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { checkLlmProviderConformance } from '../../fixtures/ai/llmConformance.ts';
import { JSON_REPLY, NB, QUADRATIC, SNAP, result } from '../../fixtures/recognition/synthetic.ts';

function request(contextBlocks = 0): AnswerRequest {
  const blocks = result(QUADRATIC).blocks.filter((b) => b.content !== 'ANSWER');
  const ctx = Array.from({ length: contextBlocks }, (_, i) => ({ source: 'earlier-page' as const, block: { ...blocks[0]!, content: `context ${i} ` + 'z'.repeat(300) } }));
  return { notebook: NB, snapshot: SNAP, pageIndex: 0, question: blocks, context: ctx, subject: 'mathematics', mode: 'adaptive', detail: 'adaptive', hintsFirst: true };
}

describe('prompt budget for a small local model', () => {
  test('fits within the profile, dropping old history first, then distant context; never the question', () => {
    const history = Array.from({ length: 10 }, (_, i) => ({ question: `old ${i} ` + 'q'.repeat(400), answer: 'a'.repeat(400), at: 't' }));
    const fitted = fitPrompt(request(40), history, null, SMALL_LOCAL_PROFILE)!;
    assert.ok(estimateTokens(fitted.messages) <= SMALL_LOCAL_PROFILE.contextTokens - SMALL_LOCAL_PROFILE.maxOutputTokens);
    assert.equal(fitted.droppedHistory, 10);
    assert.ok(fitted.droppedContext > 0);
    assert.match(fitted.messages[1]!.content, /Solve x\^2 - 5x \+ 6 = 0/);
    assert.match(fitted.messages[1]!.content, /context 0 /, 'the nearest context is kept');
  });

  test('a question too long for the model fails cleanly with input-too-large', async () => {
    const r = request();
    const huge = { ...r, question: [{ ...r.question[0]!, content: 'w'.repeat(30_000) }] };
    assert.equal(fitPrompt(huge, [], null, SMALL_LOCAL_PROFILE), null);
    const llm = createStubLlm(() => JSON_REPLY);
    const err = await createChatbot({ llm }).answer(huge, new AbortController().signal).catch((e: unknown) => e);
    assert.ok(err instanceof ChatError && err.code === 'input-too-large');
    assert.equal(llm.calls.length, 0);
  });

  test('trimming is reported as a warning', async () => {
    const doc = await createChatbot({ llm: createStubLlm(() => JSON_REPLY) }).answer(request(60), new AbortController().signal);
    assert.ok(doc.warnings.some((w) => /left out/.test(w)));
  });
});

describe('tolerant parsing and bounded repair', () => {
  test('JSON wrapped in prose and trailing commas are accepted', () => {
    assert.ok(parseModelResponse('Sure! Here it is: {"sections":[{"role":"answer","heading":"x","text":"4"}]} Hope it helps.').ok);
    assert.ok(parseModelResponse('{"sections":[{"role":"answer","heading":"x","text":"4",},],}').ok);
  });

  test('one repair call fixes a malformed reply; the repair prompt is fixed text', async () => {
    let n = 0;
    const llm = createStubLlm(() => (n++ === 0 ? '{"sections": [ {"heading": "x"' : JSON_REPLY));
    const doc = await createChatbot({ llm }).answer(request(), new AbortController().signal);
    assert.equal(llm.calls.length, 2);
    assert.equal(llm.calls[1]!.at(-1)!.content, REPAIR_INSTRUCTION);
    assert.equal(doc.sections.length, 3);
  });

  test('repairs are bounded by the profile; empty replies are not repaired', async () => {
    const broken = createStubLlm(() => '{"sections": [');
    await assert.rejects(createChatbot({ llm: broken }).answer(request(), new AbortController().signal), (e: unknown) => e instanceof ChatError && e.code === 'invalid-response');
    assert.equal(broken.calls.length, 1 + SMALL_LOCAL_PROFILE.repairAttempts);
    const none = createStubLlm(() => '{"sections": [');
    await assert.rejects(createChatbot({ llm: none, profile: { ...SMALL_LOCAL_PROFILE, repairAttempts: 0 } }).answer(request(), new AbortController().signal));
    assert.equal(none.calls.length, 1);
    const empty = createStubLlm(() => '   ');
    await assert.rejects(createChatbot({ llm: empty }).answer(request(), new AbortController().signal));
    assert.equal(empty.calls.length, 1);
  });

  test('the profile limits reach the provider', async () => {
    let seen: unknown;
    const llm: LlmProvider = { name: 'probe', local: true, complete: async (_m, o) => { seen = o; return JSON_REPLY; } };
    await createChatbot({ llm, profile: { ...SMALL_LOCAL_PROFILE, maxOutputTokens: 300, temperature: 0.1 } }).answer(request(), new AbortController().signal);
    assert.deepEqual(seen, { maxTokens: 300, temperature: 0.1 });
  });
});

describe('LlmProvider conformance kit', () => {
  test('the stub passes; a provider that ignores cancellation fails', async () => {
    const responsive = createStubLlm(() => 'OK');
    const hanging: LlmProvider = { name: 'hang', local: true, complete: (_m, _o, signal) => new Promise((_r, reject) => { signal.throwIfAborted(); signal.addEventListener('abort', () => reject(new Error('aborted'))); }) };
    await checkLlmProviderConformance({ responsive, hanging });
    const deaf: LlmProvider = { name: 'deaf', local: true, complete: () => new Promise((r) => setTimeout(() => r('late'), 50)) };
    await assert.rejects(checkLlmProviderConformance({ responsive: deaf, hanging: deaf }));
    await assert.rejects(checkLlmProviderConformance({ responsive: { ...responsive, local: false }, hanging }));
  });
});
