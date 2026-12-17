// P1f section I: staged, sequential recognition with per-page fingerprints and a bounded cache.
// Synthetic pages and a scripted recognizer only; no model, no streaming claim.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { NotebookHandle, NotebookPage, SnapshotRef, Stroke } from '../../../src/contracts/index.ts';
import type { RecognitionProvider, SyntheticLine } from '../../../src/recognition/index.ts';
import { createRecognitionCache, createSyntheticRecognizer, pageFingerprint, recognizeStaged, recognizerIdentity } from '../../../src/recognition/index.ts';

const NB = 'nb-staged' as NotebookHandle;
const stroke = (x: number, y: number): Stroke => ({ points: [{ x, y }, { x: x + 5, y: y + 1 }, { x: x + 10, y }] });
function page(i: number, seed = i, snap = 'snap-1'): NotebookPage {
  return { snapshot: snap as SnapshotRef, notebook: NB, pageIndex: i, width: 1404, height: 1872, strokes: [stroke(100 + seed, 200), stroke(140, 260 + seed)] };
}
function scripted(text: (p: NotebookPage) => SyntheticLine[] | undefined, fail?: (p: NotebookPage) => boolean) {
  const calls: number[] = [];
  const base = createSyntheticRecognizer((p) => text(p), fail);
  const provider: RecognitionProvider = { info: base.info, async recognize(p, s) { calls.push(p.pageIndex); return base.recognize(p, s); } };
  return { provider, calls };
}
const go = () => new AbortController().signal;
const TEXT = (p: NotebookPage): SyntheticLine[] => [{ text: `page ${p.pageIndex} line`, line: 0 }];

describe('I: per-page fingerprints', () => {
  const { provider } = scripted(TEXT);
  const id = recognizerIdentity(provider);
  test('identical pages match; any stroke, geometry, index or notebook change does not', () => {
    assert.equal(pageFingerprint(page(0), id, 'strokes'), pageFingerprint(page(0, 0, 'snap-2'), id, 'strokes'), 'the snapshot alone does not change content');
    const base = pageFingerprint(page(0), id, 'strokes');
    const moved = { ...page(0), strokes: [stroke(100, 200), stroke(140, 261)] };
    for (const p of [moved, page(1, 0), { ...page(0), width: 1000 }, { ...page(0), notebook: 'other' as NotebookHandle }]) assert.notEqual(pageFingerprint(p, id, 'strokes'), base);
    const pressure = { ...page(0), strokes: [{ points: [{ x: 100, y: 200, pressure: 0.5 }, { x: 105, y: 201 }, { x: 110, y: 200 }] }, stroke(140, 260)] };
    assert.notEqual(pageFingerprint(pressure, id, 'strokes'), base);
  });
  test('the recognizer identity, version and options are part of the fingerprint', () => {
    const ids = [recognizerIdentity(provider), recognizerIdentity(provider, { lowConfidence: 0.7 }), recognizerIdentity(provider, {}, 'v2'),
      recognizerIdentity({ ...provider, info: { ...provider.info, name: 'other' } })];
    assert.equal(new Set(ids.map((i) => pageFingerprint(page(0), i, 'strokes'))).size, 4);
  });
  test('a page without the input its provider reads has no fingerprint (never cached)', () => {
    const noStrokes = { ...page(0), strokes: undefined };
    assert.equal(pageFingerprint(noStrokes as NotebookPage, id, 'strokes'), null);
    assert.equal(pageFingerprint(page(0), id, 'image'), null);
    const img = { ...page(0), image: new Uint8Array([1, 2, 3]) };
    assert.notEqual(pageFingerprint(img, id, 'image'), pageFingerprint({ ...img, image: new Uint8Array([1, 2, 4]) }, id, 'image'));
  });
});

describe('I: bounded cache', () => {
  const r = (i: number, n = 10) => ({ snapshot: 's' as SnapshotRef, pageIndex: i, blocks: [{ kind: 'text' as const, content: 'x'.repeat(n), confidence: 1, bbox: { x: 0, y: 0, w: 1, h: 1 } }] });
  test('entry and character limits evict least recently used; oversized results are not cached', () => {
    const c = createRecognitionCache({ maxEntries: 3, maxChars: 100 });
    for (let i = 0; i < 3; i++) c.put('f' + i, 'S', 'nb', r(i));
    assert.ok(c.get('f0', 'S'));
    c.put('f3', 'S', 'nb', r(3));
    assert.equal(c.get('f1', 'S'), null, 'least recently used evicted');
    assert.ok(c.get('f0', 'S'));
    c.put('big', 'S', 'nb', r(9, 101));
    assert.equal(c.get('big', 'S'), null);
    c.put('f4', 'S', 'nb', r(4, 80));
    assert.ok(c.chars <= 100 && c.size <= 3);
  });
  test('invalidation per notebook, and a scope change (lock or unlock) clears everything', () => {
    const c = createRecognitionCache();
    c.put('a', 'S', 'nb1', r(0)); c.put('b', 'S', 'nb2', r(1));
    c.invalidate('nb1');
    assert.equal(c.get('a', 'S'), null); assert.ok(c.get('b', 'S'));
    assert.equal(c.get('b', 'S2'), null, 'scope changed');
    assert.equal(c.size, 0);
  });
});

describe('I: staged executor', () => {
  test('incremental: unchanged pages come from the cache (marked), changed pages are recognized first', async () => {
    const { provider, calls } = scripted(TEXT);
    const cache = createRecognitionCache();
    const pages = [0, 1, 2].map((i) => page(i));
    const first = await recognizeStaged(provider, pages, go(), { mode: 'incremental', cache, scope: 'full' });
    assert.equal(first.complete, true);
    assert.deepEqual(calls, [0, 1, 2]);
    calls.length = 0;
    const next = [page(0, 0, 'snap-2'), page(1, 1, 'snap-2'), page(2, 9, 'snap-2')];
    const second = await recognizeStaged(provider, next, go(), { mode: 'incremental', cache, scope: 'full' });
    assert.deepEqual(calls, [2], 'only the changed page reaches the recognizer');
    assert.deepEqual(second.pages.map((p) => p.cached), [true, true, false]);
    assert.ok(second.pages.every((p) => p.result.snapshot === 'snap-2'), 'cached results are rebound to the current snapshot');
  });

  test('baseline mode never uses the cache: every page is recognized afresh, nothing is marked cached', async () => {
    const { provider, calls } = scripted(TEXT);
    const cache = createRecognitionCache();
    const pages = [0, 1].map((i) => page(i));
    await recognizeStaged(provider, pages, go(), { mode: 'incremental', cache, scope: 'full' });
    calls.length = 0;
    const b = await recognizeStaged(provider, pages, go(), { mode: 'baseline', cache, scope: 'full' });
    assert.deepEqual(calls, [0, 1]);
    assert.ok(b.pages.every((p) => !p.cached) && b.complete);
  });

  test('bounded queue: excess pages are deferred and reported, never dropped; changed pages go first', async () => {
    const { provider, calls } = scripted(TEXT);
    const cache = createRecognitionCache();
    await recognizeStaged(provider, [page(0), page(1)], go(), { mode: 'incremental', cache, scope: 'full' });
    calls.length = 0;
    const pages = [page(0), page(1), page(2), page(3), page(4)];
    const run = await recognizeStaged(provider, pages, go(), { mode: 'incremental', cache, scope: 'full', maxPages: 3 });
    assert.deepEqual(calls, [2, 3, 4], 'new content before cache hits');
    assert.deepEqual(run.deferred, [0, 1]);
    assert.equal(run.complete, false);
    assert.deepEqual([...run.pages.map((p) => p.page.pageIndex), ...run.deferred].sort(), [0, 1, 2, 3, 4], 'every page is accounted for');
  });

  test('cancellation and a scope change stop between pages; the rest is deferred and the run is incomplete', async () => {
    const ac = new AbortController();
    const { provider } = scripted((p) => { if (p.pageIndex === 0) ac.abort(); return TEXT(p); });
    const c = await recognizeStaged(provider, [page(0), page(1), page(2)], ac.signal, { mode: 'incremental', scope: 'full' });
    assert.equal(c.stopped, 'cancelled');
    assert.equal(c.complete, false);
    assert.equal(c.pages.length + c.failures.length + c.deferred.length, 3);
    let allowed = 1;
    const { provider: p2 } = scripted(TEXT);
    const s = await recognizeStaged(p2, [page(0), page(1), page(2)], go(), { mode: 'incremental', scope: 'full', stillAllowed: async () => allowed-- > 0 });
    assert.equal(s.stopped, 'scope-changed');
    assert.deepEqual(s.deferred, [1, 2]);
    const t = await recognizeStaged(p2, [page(0)], go(), { mode: 'incremental', scope: 'full', stillAllowed: async () => { throw new Error('lock unreadable'); } });
    assert.equal(t.stopped, 'scope-changed', 'an unreadable lock state stops the run (fail closed)');
  });

  test('a failed page is reported, not cached, and leaves the run incomplete', async () => {
    const { provider, calls } = scripted(TEXT, (p) => p.pageIndex === 1);
    const cache = createRecognitionCache();
    const run = await recognizeStaged(provider, [page(0), page(1)], go(), { mode: 'incremental', cache, scope: 'full' });
    assert.deepEqual(run.failures, [{ pageIndex: 1, reason: 'provider-error' }]);
    assert.equal(run.complete, false);
    calls.length = 0;
    await recognizeStaged(provider, [page(0), page(1)], go(), { mode: 'incremental', cache, scope: 'full' });
    assert.deepEqual(calls, [1], 'the failed page is retried, the good one is cached');
  });

  test('a lock candidate in a cached page is still delivered to command detection (never dropped)', async () => {
    const { provider } = scripted((p) => p.pageIndex === 1 ? [{ text: 'LOCK AI', line: 0 }] : TEXT(p));
    const cache = createRecognitionCache();
    await recognizeStaged(provider, [page(0), page(1)], go(), { mode: 'incremental', cache, scope: 'full' });
    const again = await recognizeStaged(provider, [page(0), page(1)], go(), { mode: 'incremental', cache, scope: 'full' });
    const p1 = again.pages.find((p) => p.page.pageIndex === 1)!;
    assert.equal(p1.cached, true);
    assert.equal(p1.result.blocks[0]!.content, 'LOCK AI');
  });
});
