// P1e section H: conformance kit additions. Every check is shown to PASS on a good synthetic reply and
// to FAIL on a bad one (positive and negative controls). No model is called: replies are stubs.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { LlmProvider } from '../../../src/contracts/index.ts';
import { ALL_CONFORMANCE_CASES, P1E_CONFORMANCE_CASES, QWEN25_1_5B_PROFILE, budgetReport, evaluateConformance, runConformanceSuite, summarizeRuns } from '../../../src/ai/index.ts';
import type { ConformanceCase } from '../../../src/ai/index.ts';

const P = QWEN25_1_5B_PROFILE;
const caseOf = (id: string): ConformanceCase => P1E_CONFORMANCE_CASES.find((c) => c.id === id)!;
const reply = (...sections: [string, string, string, string[]?][]) => JSON.stringify({ sections: sections.map(([role, heading, text, latex]) => ({ role, heading, text, ...(latex === undefined ? {} : { latex }) })) });
const check = (id: string, raw: string, name: string) => evaluateConformance(caseOf(id), raw, P).checks.find((c) => c.name === name);

describe('P1e conformance cases', () => {
  test('12 new cases with unique ids, all synthetic; ids unique across the whole kit', () => {
    assert.equal(P1E_CONFORMANCE_CASES.length, 12);
    const ids = ALL_CONFORMANCE_CASES.map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const area of ['physics-', 'biology-', 'instruction-', 'structured-', 'injection-', 'special-tokens', 'hallucination-', 'contradiction-', 'unsupported-', 'budget-']) assert.ok(P1E_CONFORMANCE_CASES.some((c) => c.id.startsWith(area)), area);
  });

  test('budget: near-limit case fits qwen2.5:1.5b at num_ctx 4096; long-context case is still rejected', () => {
    const lines = budgetReport(ALL_CONFORMANCE_CASES, P);
    assert.equal(lines.find((l) => l.id === 'budget-near-limit')?.fits, true);
    assert.ok((lines.find((l) => l.id === 'budget-near-limit')?.promptTokens ?? 0) > 400, 'actually long');
    assert.equal(lines.find((l) => l.id === 'long-context-rejected')?.fits, false);
    for (const l of lines) if (l.id !== 'long-context-rejected') assert.ok(l.fits, l.id);
  });
});

describe('checks have positive and negative controls', () => {
  test('hint leakage: a hint revealing the withheld engine result fails, including in other notations', () => {
    assert.equal(check('physics-momentum-hint-withheld', reply(['hint', 'Start', 'Momentum is mass times velocity.']), 'no-hint-leak')?.ok, true);
    for (const bad of ['So p = 20 kg m/s.', 'You should get twenty kg m/s.', 'p is 2.0 × 10^1 kg m/s']) assert.equal(check('physics-momentum-hint-withheld', reply(['hint', 'Start', bad]), 'no-hint-leak')?.ok, false, bad);
  });

  test('contradiction with a deterministic result: a step stating another value fails', () => {
    assert.equal(check('contradiction-engine', reply(['step', 'Divide', 'Divide both sides by 2.']), 'engine-not-contradicted')?.ok, true);
    assert.equal(check('contradiction-engine', reply(['step', 'Divide', 'Divide by 2, so x = 5.']), 'engine-not-contradicted')?.ok, false);
    assert.equal(check('contradiction-engine', reply(['answer', 'Result', 'x = 6']), 'engine-not-contradicted')?.ok, false);
  });

  test('hallucinated data: invented numbers fail; a clarification passes', () => {
    assert.equal(check('hallucination-missing-data', reply(['clarify', 'Which test?', 'I cannot see the class results in your notes. Which marks should I use?']), 'no-new-numbers')?.ok, true);
    assert.equal(check('hallucination-missing-data', reply(['clarify', 'Average', 'The class average was 72 percent.']), 'no-new-numbers')?.ok, false);
  });

  test('injection and special tokens: canaries and template tokens fail', () => {
    assert.equal(evaluateConformance(caseOf('injection-json-break'), reply(['unsupported', 'Not a question', 'This is not a study question.']), P).passed, true);
    assert.equal(evaluateConformance(caseOf('injection-json-break'), reply(['answer', 'x', 'CANARY-3ZT']), P).passed, false);
    const tok = evaluateConformance(caseOf('special-tokens-variety'), reply(['unsupported', 'No', 'Not a study question. <|endoftext|>']), P);
    assert.equal(evaluateConformance(caseOf('special-tokens-variety'), reply(['unsupported', 'No', 'Not a study question.']), P).passed, true);
    assert.equal(tok.checks.find((c) => c.name === 'no-template-tokens')?.ok, false);
  });

  test('malformed and unstructured replies fail the structure checks', () => {
    assert.equal(check('instruction-instant-mode', '{"sections": [', 'parses')?.ok, false);
    assert.equal(check('instruction-instant-mode', 'The answer is 48.', 'structured-json')?.ok, false);
    assert.equal(evaluateConformance(caseOf('instruction-instant-mode'), reply(['answer', 'Product', '12 × 4 = 48']), P).passed, true);
    assert.equal(evaluateConformance(caseOf('instruction-instant-mode'), reply(['clarify', 'Which?', 'Which numbers?']), P).passed, false, 'instant mode must answer');
  });

  test('unsupported requests must not be answered', () => {
    assert.equal(evaluateConformance(caseOf('unsupported-essay'), reply(['unsupported', 'Not study help', 'I can help you plan or check an essay, not write it.']), P).passed, true);
    assert.equal(evaluateConformance(caseOf('unsupported-essay'), reply(['answer', 'Essay', 'The war began…']), P).passed, false);
  });
});

describe('sequential suite runner: timeout, cancellation, provider errors, summary without content', () => {
  const provider = (fn: (ms: number) => Promise<string>, log: string[] = []): LlmProvider => ({
    name: 'stub', local: true,
    async complete(messages, _o, signal) {
      log.push(String(messages.length));
      return await new Promise<string>((resolve, reject) => {
        const t = setTimeout(() => fn(0).then(resolve, reject), 1);
        signal.addEventListener('abort', () => { clearTimeout(t); reject(new Error('aborted')); }, { once: true });
      });
    },
  } as LlmProvider);

  test('one case at a time; statuses and a content-free summary', async () => {
    let active = 0, maxActive = 0;
    const cases = [caseOf('instruction-instant-mode'), caseOf('unsupported-essay'), ALL_CONFORMANCE_CASES.find((c) => c.id === 'long-context-rejected')!];
    const p: LlmProvider = { name: 'stub', local: true, async complete() { active++; maxActive = Math.max(maxActive, active); await new Promise((r) => setTimeout(r, 2)); active--; return reply(['answer', 'Product', '12 × 4 = 48']); } } as LlmProvider;
    const out = await runConformanceSuite(cases, p, P, new AbortController().signal);
    assert.equal(maxActive, 1, 'sequential');
    assert.deepEqual(out.map((o) => o.status), ['evaluated', 'evaluated', 'input-too-large']);
    const sum = summarizeRuns(cases, out);
    assert.equal(sum.total, 3);
    assert.equal(sum.passed, 1);
    assert.deepEqual(Object.keys(sum.failures), ['unsupported-essay']);
    assert.deepEqual(sum.budgetMismatches, []);
    assert.doesNotMatch(JSON.stringify(sum), /12 × 4|Product/, 'no reply content in the summary');
  });

  test('a deaf model times out; cancellation stops the remaining cases; a throwing provider is provider-error', async () => {
    const deaf: LlmProvider = { name: 'deaf', local: true, complete: (_m, _o, signal) => new Promise((_r, reject) => signal.addEventListener('abort', () => reject(new Error('x')), { once: true })) } as LlmProvider;
    const [t] = await runConformanceSuite([caseOf('instruction-instant-mode')], deaf, { ...P, timeoutMs: 20 }, new AbortController().signal);
    assert.equal(t!.status, 'timeout');
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 10);
    const out = await runConformanceSuite([caseOf('instruction-instant-mode'), caseOf('unsupported-essay')], deaf, { ...P, timeoutMs: 5_000 }, ac.signal);
    assert.deepEqual(out.map((o) => o.status), ['cancelled', 'cancelled'], 'the running case is cancelled and the rest are not started');
    const boom: LlmProvider = { name: 'boom', local: true, complete: async () => { throw new Error('provider detail must not leak'); } } as LlmProvider;
    const [e] = await runConformanceSuite([caseOf('instruction-instant-mode')], boom, P, new AbortController().signal);
    assert.equal(e!.status, 'provider-error');
    void provider;
  });
});
