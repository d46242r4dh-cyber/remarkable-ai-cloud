import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { NotebookPage } from '../../../src/contracts/index.ts';
import type { RecognitionProvider } from '../../../src/recognition/index.ts';
import { cleanRecognizedText, createSyntheticRecognizer, fixturesByPage, readingOrder, recognizePage } from '../../../src/recognition/index.ts';
import { NB, SNAP } from '../../fixtures/recognition/synthetic.ts';

const page: NotebookPage = { snapshot: SNAP, notebook: NB, pageIndex: 0, width: 1404, height: 1872 };
const live = () => new AbortController().signal;
const raw = (blocks: unknown): RecognitionProvider => ({ info: { name: 'raw-test', mock: true, input: 'fixture', local: true }, recognize: async () => blocks as never });
const box = { x: 10, y: 10, width: 100, height: 40 };

describe('synthetic recognition provider (MOCK)', () => {
  test('declares itself a mock fixture provider, never image recognition', () => {
    const p = createSyntheticRecognizer(() => []);
    assert.deepEqual({ ...p.info }, { name: 'synthetic-fixture', mock: true, input: 'fixture', local: true });
    assert.ok(Object.isFrozen(p.info));
  });

  test('returns fixture lines as validated, ordered blocks with page identity and positions', async () => {
    const p = createSyntheticRecognizer(fixturesByPage(new Map([[NB, [[{ text: 'second', line: 1 }, { text: 'first', line: 0 }]]]])));
    const out = await recognizePage(p, page, live());
    assert.equal(out.status, 'ok');
    if (out.status === 'failed') return;
    assert.equal(out.result.snapshot, SNAP);
    assert.equal(out.result.pageIndex, 0);
    assert.deepEqual(out.result.blocks.map((b) => b.content), ['first', 'second']);
    assert.equal(out.result.blocks[0]!.bbox.y, 100);
    assert.equal(out.provider.mock, true);
  });

  test('a page without a fixture is empty, never guessed', async () => {
    const out = await recognizePage(createSyntheticRecognizer(() => undefined), page, live());
    assert.equal(out.status, 'empty');
  });

  test('low-confidence blocks are kept but flagged as uncertain', async () => {
    const out = await recognizePage(createSyntheticRecognizer(() => [{ text: 'clear', confidence: 0.95 }, { text: 'smudged', confidence: 0.3 }]), page, live());
    assert.ok(out.status !== 'failed');
    if (out.status !== 'failed') assert.deepEqual(out.uncertain, [1]);
  });
});

describe('recognition safety (fail closed)', () => {
  test('provider errors and cancellation fail closed without leaking error text', async () => {
    const failing = createSyntheticRecognizer(() => [], () => true);
    assert.deepEqual(await recognizePage(failing, page, live()), { status: 'failed', reason: 'provider-error', provider: failing.info });
    const ok = createSyntheticRecognizer(() => [{ text: 'x' }]);
    assert.equal((await recognizePage(ok, page, AbortSignal.abort())).status, 'failed');
  });

  test('malformed provider output is refused', async () => {
    const bad: unknown[] = [
      'not an array',
      [{ kind: 'code', content: 'x', confidence: 0.9, bbox: box }],
      [{ kind: 'text', content: 'x', confidence: 1.4, bbox: box }],
      [{ kind: 'text', content: 'x', confidence: 0.9, bbox: { ...box, width: -1 } }],
      [{ kind: 'text', content: 'x', confidence: 0.9, bbox: box, extra: 'field' }],
      [{ kind: 'text', content: 42, confidence: 0.9, bbox: box }],
      [{ kind: 'text', content: 'x'.repeat(5_000), confidence: 0.9, bbox: box }],
      [{ kind: 'text', content: 'x', confidence: 0.9, bbox: { ...box, x: 5_000 } }],
      [null],
    ];
    for (const b of bad) assert.deepEqual((await recognizePage(raw(b), page, live())).status, 'failed', JSON.stringify(b).slice(0, 60));
  });

  test('a non-local (cloud) recognizer is refused before it is called', async () => {
    let called = false;
    const cloud: RecognitionProvider = { info: { name: 'cloud', mock: false, input: 'image', local: false }, recognize: async () => { called = true; return []; } };
    assert.deepEqual((await recognizePage(cloud, page, live())).status, 'failed');
    assert.equal(called, false);
  });

  test('control, zero-width and bidi characters are removed from recognized text', () => {
    assert.equal(cleanRecognizedText('AN​SWER'), 'ANSWER');
    assert.equal(cleanRecognizedText('‮REWSNA‬'), 'REWSNA');
    assert.equal(cleanRecognizedText('  a \t b \r\n c\u0000 '), 'a b\nc');
  });

  test('reading order is top to bottom, then left to right within a line', () => {
    const b = (x: number, y: number) => ({ kind: 'text' as const, content: `${x},${y}`, confidence: 1, bbox: { x, y, width: 50, height: 40 } });
    assert.deepEqual(readingOrder([b(300, 105), b(10, 300), b(10, 100)]).map((x) => x.content), ['10,100', '300,105', '10,300']);
  });
});
