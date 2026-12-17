import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { rasterize, segmentLines, strokeBounds } from '../../../src/recognition/index.ts';
import { line } from '../../mocks/mockDevice.ts';

describe('stroke processing (provider-independent)', () => {
  test('bounds ignore non-finite points', () => {
    assert.deepEqual(strokeBounds([{ points: [{ x: 1, y: 2 }, { x: Number.NaN, y: 5 }, { x: 4, y: 8 }] }]), { x: 1, y: 2, width: 3, height: 6 });
    assert.equal(strokeBounds([]), null);
  });

  test('segments strokes into lines in reading order, left to right within a line', () => {
    const strokes = [line(300, 210, 360, 230), line(80, 100, 140, 120), line(80, 205, 140, 228), line(160, 104, 220, 118)];
    const lines = segmentLines(strokes);
    assert.deepEqual(lines.map((l) => l.strokes), [[1, 3], [2, 0]]);
    assert.ok(lines[0]!.bbox.y < lines[1]!.bbox.y);
  });

  test('rasterizes a region to a bounded grayscale bitmap', () => {
    const bmp = rasterize([line(10, 10, 110, 10)], { x: 0, y: 0, width: 120, height: 20 }, { scale: 1, padding: 0, radius: 0 });
    assert.equal(bmp.width, 120);
    assert.equal(bmp.pixels[10 * 120 + 50], 0, 'ink on the line');
    assert.equal(bmp.pixels[0], 255, 'paper elsewhere');
    assert.throws(() => rasterize([], { x: 0, y: 0, width: 1404, height: 1872 }, { scale: 4 }), RangeError);
  });
});
