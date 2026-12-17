import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { isActivationEvent, isRecognitionResult } from '../../src/contracts/index.ts';
import { createMockDevice, line } from '../mocks/mockDevice.ts';
import { createMemoryStore } from '../mocks/memoryStore.ts';
import { createStubLlm } from '../mocks/stubLlm.ts';

const bbox = { x: 10, y: 20, width: 300, height: 40 };

describe('recognition contract validators', () => {
  test('accepts a well-formed result and rejects extra keys, bad confidence and bad kinds', () => {
    const ok = { snapshot: 's1', pageIndex: 0, blocks: [{ kind: 'math', content: 'x^2 = 4', confidence: 0.9, bbox }] };
    assert.equal(isRecognitionResult(ok), true);
    assert.equal(isRecognitionResult({ ...ok, extra: 1 }), false);
    assert.equal(isRecognitionResult({ ...ok, blocks: [{ ...ok.blocks[0], confidence: 1.5 }] }), false);
    assert.equal(isRecognitionResult({ ...ok, blocks: [{ ...ok.blocks[0], kind: 'code' }] }), false);
    assert.equal(isRecognitionResult({ ...ok, pageIndex: -1 }), false);
    assert.equal(isRecognitionResult(null), false);
  });

  test('activation events need a known command, a ledger key and a valid box', () => {
    const ok = { kind: 'ANSWER', notebook: 'nb-1', snapshot: 's1', pageIndex: 2, bbox, confidence: 0.97, ledgerKey: 'k1' };
    assert.equal(isActivationEvent(ok), true);
    assert.equal(isActivationEvent({ ...ok, kind: 'answer' }), false);
    assert.equal(isActivationEvent({ ...ok, ledgerKey: '' }), false);
    assert.equal(isActivationEvent({ ...ok, bbox: { ...bbox, width: Number.NaN } }), false);
  });
});

describe('mock device', () => {
  const device = () => createMockDevice([
    { name: 'Lab Notes Synthetic', folder: 'Synthetic Course', pages: [[line(0, 0, 100, 0)]] },
    { name: 'AI Control', folder: null, pages: [[]] },
  ]);

  test('lists folders and notebooks and exports synthetic pages', async () => {
    const d = device();
    const root = await d.listFolder(null);
    assert.deepEqual(root.map((e) => e.kind).sort(), ['folder', 'notebook']);
    const folder = root.find((e) => e.kind === 'folder')!;
    const inside = await d.listFolder(folder.handle);
    assert.equal(inside.length, 1);
    const pages = await d.exportPages(inside[0]!.handle);
    assert.equal(pages.length, 1);
    assert.equal(pages[0]!.width, 1404);
  });

  test('reports written pages once as a change', async () => {
    const d = device();
    assert.deepEqual(await d.pollChanges(), []);
    d.write('Lab Notes Synthetic', 1, [line(0, 50, 80, 50)]);
    const events = await d.pollChanges();
    assert.equal(events.length, 1);
    assert.deepEqual(events[0]!.changedPages, [1]);
    assert.deepEqual(await d.pollChanges(), []);
  });

  test('uploads are idempotent per request key and must be PDFs', async () => {
    const d = device();
    const pdf = new TextEncoder().encode('%PDF-1.4\n%%EOF\n');
    assert.equal((await d.uploadPdf({ pdf, title: 'AI · p1', requestKey: 'r1' })).status, 'uploaded');
    assert.equal((await d.uploadPdf({ pdf, title: 'AI · p1', requestKey: 'r1' })).status, 'already-present');
    assert.equal(d.uploads.length, 1);
    await assert.rejects(d.uploadPdf({ pdf: new Uint8Array(10), title: 'x', requestKey: 'r2' }), /not a PDF/);
  });

  test('simulated failures and cancellation', async () => {
    const d = device();
    d.failNext('listFolder');
    await assert.rejects(d.listFolder(null), /unavailable/);
    assert.equal((await d.listFolder(null)).length, 2);
    await assert.rejects(d.pollChanges(AbortSignal.abort()));
  });
});

describe('memory store and LLM stub', () => {
  test('putIfAbsent reserves a ledger key exactly once', async () => {
    const s = createMemoryStore();
    const v = new Uint8Array([1]);
    assert.equal(await s.putIfAbsent('ledger', 'k', v), true);
    assert.equal(await s.putIfAbsent('ledger', 'k', v), false);
    assert.deepEqual(await s.keys('ledger'), ['k']);
    assert.deepEqual(await s.keys('study'), []);
  });

  test('the stub records calls and honours cancellation', async () => {
    const llm = createStubLlm(() => 'ok');
    assert.equal(await llm.complete([{ role: 'user', content: 'hi' }], { maxTokens: 10 }, new AbortController().signal), 'ok');
    assert.equal(llm.calls.length, 1);
    await assert.rejects(llm.complete([], { maxTokens: 1 }, AbortSignal.abort()));
  });
});
