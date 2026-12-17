// #6 I9-P1 (C3 queue, P0; Agent 5 I9 register; owner decision D1 / CC-1): a page reading's boxes are converted
// to page units with ONE factor for both axes, k = page width / frame width, never one factor per axis. A frame
// whose aspect ratio differs from the page's (within FRAME_TOLERANCE, unchanged) is not stretched to fit:
//   - a box that then overhangs the page by no more than the 4-unit edge tolerance is clamped to the edge
//     (D1: "Clamping: kept only for overhangs within the documented tolerance");
//   - a larger overhang is left as it is, so recognizePage refuses the page and nothing on it is recognized
//     (D1: "Refuse unsupported geometry rather than silently distorting it").
// Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { NotebookPage } from '../../../src/contracts/index.ts';
import type { PageReading, ReadingLine } from '../../../src/recognition/index.ts';
import { FRAME_TOLERANCE, PAGE_EDGE_TOLERANCE, ReadingFormatError, createReadingProvider, readingToBlocks, recognizePage } from '../../../src/recognition/index.ts';

const PAGE = { width: 1404, height: 1872 };
/** D1's reference export: 445 × 594 pt, aspect 0.11% from the page's. */
const E2 = { width: 445, height: 594 };
const K = 1404 / 445;
const ln = (bbox: ReadingLine['bbox'], content = 'Photosynthesis', score = 0.95): ReadingLine => ({ kind: 'text', bbox, candidates: [{ content, score }] });
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const go = () => new AbortController().signal;
const pageOf = (reading: PageReading) => ({
  page: { snapshot: 'snap-6-scale', notebook: 'nb' as NotebookPage['notebook'], pageIndex: 0, width: 1404, height: 1872, strokes: [] } as NotebookPage,
  provider: createReadingProvider({ info: { name: 'mock-reader', mock: true, input: 'fixture', local: true, calibrated: true }, read: async () => reading }),
});

describe('#6 I9-P1: one scale factor for both axes (D1)', () => {
  test('the reference export (445 × 594 pt): y and height scale by 1404/445, exactly like x and width', () => {
    const b = readingToBlocks({ frame: E2, lines: [ln({ x: 40, y: 500, width: 200, height: 40 })] }, PAGE, true).blocks[0]!.bbox;
    for (const [got, want] of [[b.x, 40 * K], [b.y, 500 * K], [b.width, 200 * K], [b.height, 40 * K]] as const) assert.ok(near(got, want), `${got} != ${want}`);
  });

  test('control: a frame with exactly the page aspect scales as before', () => {
    const b = readingToBlocks({ frame: { width: 702, height: 936 }, lines: [ln({ x: 10, y: 900, width: 100, height: 36 })] }, PAGE, true).blocks[0]!.bbox;
    assert.deepEqual([b.x, b.y, b.width, b.height], [20, 1800, 200, 72]);
  });

  test('a box reaching the bottom of the reference export overhangs by 2.1 units: clamped to the page edge, and the page is read', async () => {
    assert.ok(594 * K - 1872 > 2 && 594 * K - 1872 <= PAGE_EDGE_TOLERANCE, 'precondition: the overhang is within the edge tolerance');
    const b = readingToBlocks({ frame: E2, lines: [ln({ x: 40, y: 560, width: 200, height: 34 })] }, PAGE, true).blocks[0]!.bbox;
    assert.ok(near(b.y, 560 * K));
    assert.ok(near(b.y + b.height, 1872), `bottom ${b.y + b.height}`);
    const { page, provider } = pageOf({ frame: E2, lines: [ln({ x: 40, y: 560, width: 200, height: 34 })] });
    assert.equal((await recognizePage(provider, page, go())).status, 'ok');
  });

  test('a larger overhang is neither clamped nor squeezed: recognizePage refuses the page; ink away from the edge is read undistorted', async () => {
    const tall = { width: 445, height: 594 * 1.015 }; // 1.5% taller than the page: inside FRAME_TOLERANCE
    assert.ok(0.015 < FRAME_TOLERANCE);
    const atBottom = pageOf({ frame: tall, lines: [ln({ x: 40, y: tall.height - 30, width: 200, height: 30 }, 'ANSWER', 0.99)] });
    const refused = await recognizePage(atBottom.provider, atBottom.page, go());
    assert.equal(refused.status, 'failed', 'a box well past the page edge must not be squeezed onto the page');
    const away = pageOf({ frame: tall, lines: [ln({ x: 40, y: 100, width: 200, height: 30 })] });
    const read = await recognizePage(away.provider, away.page, go());
    assert.equal(read.status, 'ok');
    if (read.status === 'ok') assert.ok(near(read.result.blocks[0]!.bbox.y, 100 * K), `y ${read.result.blocks[0]!.bbox.y}`);
  });

  test('the aspect check is unchanged: a frame more than FRAME_TOLERANCE away is refused', () => {
    assert.throws(() => readingToBlocks({ frame: { width: 445, height: 594 * 1.025 }, lines: [ln({ x: 1, y: 1, width: 10, height: 10 })] }, PAGE, true), ReadingFormatError);
    assert.throws(() => readingToBlocks({ frame: { width: 445 * 1.025, height: 594 }, lines: [ln({ x: 1, y: 1, width: 10, height: 10 })] }, PAGE, true), ReadingFormatError);
  });

  test('the same edge rule on the right edge: a box past the frame width by less than the tolerance ends at the page edge', () => {
    assert.ok((300 + 145.5) * K - 1404 > 0 && (300 + 145.5) * K - 1404 <= PAGE_EDGE_TOLERANCE, 'precondition: within the edge tolerance');
    const b = readingToBlocks({ frame: E2, lines: [ln({ x: 300, y: 100, width: 145.5, height: 20 })] }, PAGE, true).blocks[0]!.bbox;
    assert.ok(near(b.x, 300 * K) && near(b.x + b.width, 1404), JSON.stringify(b));
  });

  test('a box starting past the page edge (within the tolerance) is never given a negative size by the clamp', () => {
    const y = 594.2, h = 0.2;
    assert.ok(y * K > 1872 && (y + h) * K - 1872 <= PAGE_EDGE_TOLERANCE, 'precondition: starts past the edge, ends within the tolerance');
    const b = readingToBlocks({ frame: E2, lines: [ln({ x: 40, y, width: 100, height: h })] }, PAGE, true).blocks[0]!.bbox;
    assert.ok(b.height >= 0 && b.width >= 0, JSON.stringify(b));
    assert.ok(near(b.y, y * K) && near(b.height, h * K), `kept as it is: ${JSON.stringify(b)}`);
  });
});
