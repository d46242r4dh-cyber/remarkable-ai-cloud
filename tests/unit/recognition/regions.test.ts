// Section A (P1c): geometric region classification on synthetic strokes. Heuristic routing only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { RegionLimitError, classifyRegions } from '../../../src/recognition/index.ts';
import { circle, equation, fraction, graph, straight, table, textLine } from '../../fixtures/recognition/strokes.ts';

const kinds = (s: Parameters<typeof classifyRegions>[0]) => classifyRegions(s).map((r) => r.kind);

describe('region classification', () => {
  test('lines of writing become writing regions in reading order', () => {
    const r = classifyRegions([...textLine(80, 300, [3, 4]), ...textLine(80, 100, [5, 2])]);
    assert.deepEqual(r.map((x) => x.kind), ['writing', 'writing']);
    assert.ok(r[0]!.bbox.y < r[1]!.bbox.y);
  });

  test('a ruled grid is a table with its row and column counts', () => {
    const r = classifyRegions(table(100, 200, 3, 2));
    assert.equal(r.length, 1);
    assert.equal(r[0]!.kind, 'table');
    assert.deepEqual(r[0]!.detail, { rows: 3, cols: 2 });
  });

  test('axes with a curve are a graph; labels inside it belong to it', () => {
    const r = classifyRegions(graph(100, 200));
    assert.deepEqual(r.map((x) => [x.kind, x.strokes.length]), [['graph', 4]]);
    assert.equal(r[0]!.detail?.axes, true);
  });

  test('other long curves are a diagram', () => {
    assert.deepEqual(kinds([circle(400, 600, 120), ...textLine(360, 590, [2])]), ['diagram']);
  });

  test('a line struck through with one horizontal stroke is a struck region', () => {
    const words = textLine(80, 400, [4, 3]);
    const r = classifyRegions([...words, straight(76, 410, 80 + 7 * 18 + 30 + 10, 410)]);
    assert.deepEqual(r.map((x) => x.kind), ['struck']);
  });

  test('stacked fractions and equals signs are maths cues', () => {
    assert.deepEqual(kinds(fraction(100, 100)), ['math']);
    assert.deepEqual(kinds(equation(100, 300)), ['math']);
  });

  test('two columns are read column by column; a full-width title comes first', () => {
    const left = [...textLine(60, 200, [3, 3]), ...textLine(60, 260, [3, 3])];
    const right = [...textLine(760, 200, [3, 3]), ...textLine(760, 260, [3, 3])];
    const title = textLine(60, 100, [6, 6, 6, 6, 6, 6, 6]);
    const r = classifyRegions([...right, ...left, ...title]);
    assert.deepEqual(r.map((x) => [x.column, Math.round(x.bbox.y), Math.round(x.bbox.x) < 400 ? 'L' : 'R']), [
      [0, 102, 'L'], [0, 202, 'L'], [0, 262, 'L'], [1, 202, 'R'], [1, 262, 'R'],
    ]);
  });

  test('mixed content on one page: each region gets its own kind', () => {
    const page = [...textLine(80, 100, [4, 4]), ...equation(80, 180), ...table(80, 300, 2, 2), ...graph(80, 600)];
    assert.deepEqual(kinds(page), ['writing', 'math', 'table', 'graph']);
  });

  test('limits are enforced (fail closed, never partial)', () => {
    const many = Array.from({ length: 30 }, (_, i) => straight(0, i, 1, i, 1));
    assert.throws(() => classifyRegions(many, { maxStrokes: 10 }), RegionLimitError);
    assert.throws(() => classifyRegions([straight(0, 0, 10, 10, 100)], { maxPoints: 50 }), RegionLimitError);
    const lines = Array.from({ length: 20 }, (_, i) => textLine(80, 100 + i * 60, [2]));
    assert.throws(() => classifyRegions(lines.flat(), { maxRegions: 5 }), RegionLimitError);
    assert.deepEqual(classifyRegions([]), []);
  });
});
