import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_POLL_STATE, POLL_MAX_CONSECUTIVE_FAILURES, POLL_MAX_INTERVAL_MS, POLL_MIN_INTERVAL_MS,
  changeEventFor, diffListings, diffPages, nextPoll, notebooksToCheck, pageFingerprint,
} from '../../src/pipeline/changeDetection.ts';
import type { NotebookMeta } from '../../src/pipeline/changeDetection.ts';
import type { NotebookHandle, NotebookPage, SnapshotRef } from '../../src/contracts/index.ts';
import { createMockDevice, line } from '../mocks/mockDevice.ts';

const h = (s: string) => s as NotebookHandle;
const meta = (handle: string, modified: string | null, version: number | null = null): NotebookMeta => ({ handle: h(handle), modified, version });
const page = (pageIndex: number, extra: Partial<NotebookPage>): NotebookPage =>
  ({ snapshot: 's' as SnapshotRef, notebook: h('nb'), pageIndex, width: 1404, height: 1872, ...extra });

describe('listing diff', () => {
  test('classifies added, removed, modified, unchanged', () => {
    const d = diffListings([meta('a', '1'), meta('b', '1'), meta('c', '5')], [meta('a', '1'), meta('c', '6'), meta('d', '1')]);
    assert.deepEqual(d, { added: ['d'], removed: ['b'], modified: ['c'], unknown: [], unchanged: ['a'] });
    assert.deepEqual(notebooksToCheck(d), ['c', 'd']);
  });

  test('missing or incomparable metadata is unknown, never unchanged', () => {
    const d = diffListings([meta('a', null), meta('b', '1'), meta('c', '1', null)], [meta('a', '1'), meta('b', null, null), meta('c', null, 3)]);
    assert.deepEqual(d.unknown, ['a', 'b', 'c']);
    assert.deepEqual(d.unchanged, []);
  });

  test('a version change counts even when the modification marker is equal', () => {
    assert.deepEqual(diffListings([meta('a', '1', 1)], [meta('a', '1', 2)]).modified, ['a']);
  });

  test('rejects duplicate or invalid handles and unbounded lists', () => {
    assert.throws(() => diffListings([meta('a', '1'), meta('a', '2')], []), /duplicate/);
    assert.throws(() => diffListings([], [meta('', '1')]), /invalid handle/);
    assert.throws(() => diffListings(Array.from({ length: 10_001 }, (_, i) => meta(`n${i}`, '1')), []), /bounded/);
  });
});

describe('page diff', () => {
  test('stroke changes, new pages and uncomparable pages are changed', () => {
    const before = [page(0, { strokes: [line(0, 0, 10, 0)] }), page(1, { strokes: [line(0, 5, 10, 5)] }), page(2, {})];
    const after = [page(0, { strokes: [line(0, 0, 10, 0)] }), page(1, { strokes: [line(0, 5, 12, 5)] }), page(2, {}), page(3, { strokes: [] })];
    assert.deepEqual(diffPages(before, after), [1, 2, 3]);
  });

  test('without a previous export every page is changed', () => {
    assert.deepEqual(diffPages(null, [page(1, {}), page(0, { strokes: [] })]), [0, 1]);
  });

  test('rendered images are compared byte-exactly', () => {
    const img = (b: number[]) => page(0, { image: new Uint8Array(b) });
    assert.deepEqual(diffPages([img([1, 2, 3])], [img([1, 2, 3])]), []);
    assert.deepEqual(diffPages([img([1, 2, 3])], [img([1, 2, 4])]), [0]);
    assert.equal(pageFingerprint(page(0, { image: new Uint8Array() })), null);
  });

  test('change events only when pages changed', () => {
    const now = new Date(Date.UTC(2026, 0, 2, 3, 4, 5));
    assert.equal(changeEventFor(h('nb'), 's2' as SnapshotRef, 's1' as SnapshotRef, [], now), null);
    assert.deepEqual(changeEventFor(h('nb'), 's2' as SnapshotRef, null, [4], now),
      { notebook: 'nb', snapshot: 's2', previousSnapshot: null, changedPages: [4], detectedAt: '2026-01-02T03:04:05.000Z' });
  });

  test('end to end with the mock device: only the written page is reported', async () => {
    const d = createMockDevice([{ name: 'Lab Notes Synthetic', folder: null, pages: [[line(0, 0, 50, 0)], [line(0, 9, 50, 9)]] }]);
    const nb = (await d.listFolder(null))[0]!.handle;
    const first = await d.exportPages(nb);
    d.write('Lab Notes Synthetic', 1, [line(0, 9, 60, 9)]);
    const second = await d.exportPages(nb);
    assert.deepEqual(diffPages(first, second), [1]);
  });
});

describe('bounded polling', () => {
  test('success keeps the minimum interval, and intervals are clamped', () => {
    assert.equal(nextPoll(INITIAL_POLL_STATE, 'ok').delayMs, POLL_MIN_INTERVAL_MS);
    assert.equal(nextPoll(INITIAL_POLL_STATE, 'ok', 1).delayMs, POLL_MIN_INTERVAL_MS);
    assert.equal(nextPoll(INITIAL_POLL_STATE, 'ok', 10 ** 9).delayMs, POLL_MAX_INTERVAL_MS);
  });

  test('failures back off exponentially, then stop', () => {
    let state = INITIAL_POLL_STATE;
    const delays: (number | null)[] = [];
    for (let i = 0; i < POLL_MAX_CONSECUTIVE_FAILURES; i++) {
      const r = nextPoll(state, 'failed');
      state = r.state;
      delays.push(r.delayMs);
    }
    assert.deepEqual(delays, [30_000, 60_000, 120_000, 240_000, null]);
    assert.equal(state.stopped, true);
    assert.equal(nextPoll(state, 'ok').delayMs, null);
  });
});
