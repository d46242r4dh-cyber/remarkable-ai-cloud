// Agent 3 R5: synthetic RECOGNIZED questions through AGENT 2's chatbot (src/ai/chatbot.ts, a7070af)
// with createScienceSolvers(), on the COMBINED tree (Agent 2 + Agent 3). It skips on any tree without
// Agent 2's modules, such as this branch on its own.
//
// Actual: Agent 2's createChatbot (solver selection, callBounded, the section filter and the verified
// flag of the AnswerDocument) and Agent 3's solvers, unchanged.
// Stand-in: the language model is the shared stub (tests/mocks/stubLlm.ts) and returns one fixed,
// neutral explanation section; it reads nothing. Agent 2's answer flow, study policy, composer and
// delivery are not exercised here (Agent 5's readingPath.test.ts covers that path end to end).
// Synthetic data only. No network, filesystem writes, model or device.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const ROOT = new URL('../../../', import.meta.url);
const PATHS = { ai: 'src/ai/index.ts', llm: 'tests/mocks/stubLlm.ts', solvers: 'src/subjects/math/shared/registry.ts', fixtures: 'tests/fixtures/subjects/requests.ts' } as const;
const missing = Object.values(PATHS).filter((p) => !existsSync(new URL(p, ROOT)));
const skip = missing.length === 0 ? undefined : `combined tree with Agent 2 (a7070af) only: missing ${missing.join(', ')}`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: Record<keyof typeof PATHS, any> = skip !== undefined ? {} : Object.fromEntries(
  await Promise.all(Object.entries(PATHS).map(async ([k, p]) => [k, await import(new URL(p, ROOT).href)])),
);

const MODEL_REPLY = JSON.stringify({ sections: [{ role: 'explanation', heading: 'Explanation', text: 'Follow the working shown by the calculation engine.' }] });
type Line = readonly [content: string, kind?: 'text' | 'math' | 'diagram', confidence?: number];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function req(lines: readonly Line[], mode = 'full-explanation', subject = 'mathematics'): any {
  return {
    notebook: 'synthetic-notebook', snapshot: 'synthetic-snapshot', pageIndex: 0,
    question: lines.map(([c, kind = 'text', conf = 0.97]) => M.fixtures.block(c, kind, conf)), context: [],
    subject, mode, detail: 'adaptive', hintsFirst: mode === 'hint',
  };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function ask(lines: readonly Line[], mode?: string, opts: { timeLimitMs?: number; signal?: AbortSignal } = {}): Promise<any> {
  const llm = M.llm.createStubLlm(() => MODEL_REPLY);
  const chatbot = M.ai.createChatbot({ llm, profile: M.ai.QWEN25_1_5B_PROFILE, solvers: M.solvers.createScienceSolvers(opts.timeLimitMs === undefined ? undefined : { timeLimitMs: opts.timeLimitMs }) });
  return chatbot.answer(req(lines, mode), opts.signal ?? new AbortController().signal);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const text = (doc: any) => doc.sections.map((s: any) => `${s.heading}\n${s.text}`).join('\n');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const engine = (doc: any, heading: string) => doc.sections.find((s: any) => s.source === 'engine' && s.heading === heading)?.text ?? '';
const HEAVY = `Graph y = ${Array.from({ length: 19 }, (_, i) => `sqrt(1+x/7^${40 + i})`).join('+')}`;

describe('Agent 2 chatbot + Agent 3 solvers (combined tree)', { skip }, () => {
  test('correct recognition: the engine answer arrives and the document is verified', async () => {
    const doc = await ask([['x^{2}-5x+6=0', 'math']]);
    assert.equal(doc.verified, true);
    assert.equal(engine(doc, 'Answer'), 'x = 2 or x = 3');
    const given = await ask([['Evaluate 2x + 3 when x = 4']]);
    assert.equal(given.verified, true);
    assert.equal(engine(given, 'Answer'), '11');
  });
  test('misread, ambiguous or incomplete recognition: asked about, never verified, no engine answer', async () => {
    for (const lines of [[['x^{2}-5x+6=O', 'math']], [['Solve [unclear: 3.5 | 35]x = 7']], [['Solve 2x + [unreadable] = 7']], [['2x+=7', 'math']]] as Line[][]) {
      const doc = await ask(lines);
      assert.equal(doc.verified, false, lines[0]![0]);
      assert.equal(engine(doc, 'Answer'), '', lines[0]![0]);
    }
    assert.match(text(await ask([['Solve [unclear: 3.5 | 35]x = 7']])), /"3\.5" or "35"/);
  });
  test('an incorrect student answer is reported and the document is not verified', async () => {
    const doc = await ask([['2x + 3 = 11'], ['2x = 14'], ['x = 7']], 'check-my-work');
    assert.equal(doc.verified, false);
    assert.match(engine(doc, 'Check of your work'), /Line 2: ✗ 2x = 14/);
  });
  test('an unsupported operation is refused and not verified', async () => {
    const doc = await ask([['x^{3}-2x-5=0', 'math']]);
    assert.equal(doc.verified, false);
    assert.notEqual(engine(doc, 'Not supported'), '');
  });
  test('hint mode: the engine sends hints and no answer section', async () => {
    const doc = await ask([['Solve 3x + 2 = 14']], 'hint');
    assert.notEqual(engine(doc, 'Hints'), '');
    assert.equal(engine(doc, 'Answer'), '');
  });
  test('cancellation: an aborted request ends as ChatError "cancelled"', async () => {
    const c = new AbortController(); c.abort();
    await assert.rejects(ask([['x^{2}-5x+6=0', 'math']], undefined, { signal: c.signal }), (e: Error & { code?: string }) => e.name === 'ChatError' && e.code === 'cancelled');
  });
  test('computation limit: with timeLimitMs 100 an expensive question settles in under 1 s, not verified', async () => {
    const t0 = performance.now();
    const doc = await ask([[HEAVY]], undefined, { timeLimitMs: 100 });
    assert.ok(performance.now() - t0 < 1000, `${(performance.now() - t0).toFixed(0)} ms`);
    assert.equal(doc.verified, false);
  });
  test('KNOWN LIMIT: without timeLimitMs, Agent 2\'s timer cannot interrupt the engine; its 2 s safety limit ends it', async () => {
    const t0 = performance.now();
    const doc = await ask([[HEAVY]]);
    const ms = performance.now() - t0;
    assert.ok(ms >= 1500 && ms < 3000, `${ms.toFixed(0)} ms`);
    assert.equal(doc.verified, false);
  });
});
