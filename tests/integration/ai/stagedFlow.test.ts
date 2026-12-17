// P1f section I: the answer flow with the optional recognition cache. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { IdentitySource } from '../../../src/activation/index.ts';
import { createActivationEngine, createLockController, createRequestMutex, sha256Hex } from '../../../src/activation/index.ts';
import type { NotebookHandle, NotebookPage, Stroke } from '../../../src/contracts/index.ts';
import { createAnswerFlow, createChatbot, createResponseStore } from '../../../src/ai/index.ts';
import type { RecognitionProvider, SyntheticLine } from '../../../src/recognition/index.ts';
import { createRecognitionCache, createSyntheticRecognizer, lineToBlock } from '../../../src/recognition/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { createMockDevice } from '../../mocks/mockDevice.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { JSON_REPLY, QUADRATIC } from '../../fixtures/recognition/synthetic.ts';

const IDENTITY: IdentitySource = { notebookKey: async (n) => `stable-key-${n}`, pageKey: async () => null };
const go = () => new AbortController().signal;
function strokesFor(lines: readonly SyntheticLine[]): Stroke[] {
  return lines.map((l, i) => {
    const b = lineToBlock(l, i).bbox;
    const h = sha256Hex(`${l.text}|${l.line ?? i}`);
    return { points: [0, 1, 2, 3, 4, 5].map((k) => ({ x: b.x + 4 + k * 6 + (parseInt(h[k]!, 16) % 5), y: b.y + 6 + parseInt(h[k + 6]!, 16) * 2 })) };
  });
}

async function world() {
  const device = createMockDevice([{ name: 'Synthetic Maths', folder: null, pages: [[], [], []] }, { name: 'AI Control', folder: null, pages: [[]] }]);
  const entries = await device.listFolder(null);
  const maths = entries.find((e) => e.displayName === 'Synthetic Maths')!.handle;
  const control = entries.find((e) => e.displayName === 'AI Control')!.handle;
  const text = new Map<NotebookHandle, SyntheticLine[][]>([[maths, [[{ text: 'Notes on factorising', line: 0 }], [{ text: 'More notes', line: 0 }], []]], [control, [[]]]]);
  for (const [i, lines] of text.get(maths)!.entries()) device.write('Synthetic Maths', i, strokesFor(lines));
  const calls: string[] = [];
  const base = createSyntheticRecognizer((p) => text.get(p.notebook)?.[p.pageIndex]);
  const recognizer: RecognitionProvider = { info: base.info, async recognize(p: NotebookPage, s) { calls.push(`${p.notebook === maths ? 'm' : 'c'}${p.pageIndex}`); return base.recognize(p, s); } };
  const store = createMemoryStore();
  const lock = createLockController(store);
  const pageCount = { expectedPageCount: async (nb: NotebookHandle) => ({ count: Math.max(1, text.get(nb)?.length ?? 1), source: 'device-metadata' as const }) };
  const engine = createActivationEngine(store, lock, { aiControlNotebook: control, identity: IDENTITY, pageCount });
  const llm = createStubLlm(() => JSON_REPLY);
  const cache = createRecognitionCache();
  const flow = createAnswerFlow({ engine, recognizer, chatbot: createChatbot({ llm, timeoutMs: 2_000 }), llmName: llm.name, mutex: createRequestMutex(), responses: createResponseStore(store), recognitionCache: cache, now: () => new Date('2026-12-15T10:00:00Z') });
  async function write(i: number, lines: readonly SyntheticLine[]) {
    text.get(maths)![i] = [...lines];
    device.write('Synthetic Maths', i, strokesFor(lines));
    const out = [];
    for (const c of await device.pollChanges(go())) out.push(await flow.handle(c.notebook, await device.exportPages(c.notebook, go()), go()));
    return out;
  }
  return { device, maths, control, flow, engine, lock, cache, calls, write };
}

describe('I: answer flow with the recognition cache', () => {
  test('baseline recognizes every page even when the cache holds them; later passes reuse unchanged pages', async () => {
    const w = await world();
    await w.lock.pcUnlock();
    const l = await w.lock.read();
    for (const nb of [w.maths, w.control]) assert.equal(await w.flow.baseline(nb, await w.device.exportPages(nb), go()), 'established');
    assert.deepEqual(w.calls.splice(0).sort(), ['c0', 'm0', 'm1', 'm2']);
    if (!l.locked) assert.equal(await w.engine.completeBaselineSweep(l.epoch, [w.maths, w.control]), true);

    const [r] = await w.write(2, QUADRATIC);
    assert.deepEqual(r!.outcomes.map((o) => o.status), ['composed']);
    const firstPass = w.calls.splice(0);
    assert.ok(firstPass.includes('m2'), 'the changed page is recognized');

    // Next change on page 1: pages 0 and 2 are unchanged and come from the cache.
    await w.write(1, [{ text: 'Revised notes', line: 0 }]);
    assert.deepEqual(w.calls.splice(0), ['m1'], 'only the changed page reaches the recognizer');
  });

  test('a new LOCK AI written beside cached pages still locks (the cache never hides a lock candidate)', async () => {
    const w = await world();
    await w.lock.pcUnlock();
    const l = await w.lock.read();
    for (const nb of [w.maths, w.control]) assert.equal(await w.flow.baseline(nb, await w.device.exportPages(nb), go()), 'established');
    if (!l.locked) assert.equal(await w.engine.completeBaselineSweep(l.epoch, [w.maths, w.control]), true);
    await w.write(2, [{ text: 'Working', line: 0 }]);
    w.calls.length = 0;
    await w.write(2, [{ text: 'Working', line: 0 }, { text: 'LOCK AI', line: 3 }]);
    assert.equal((await w.lock.read()).locked, true);
  });
});
