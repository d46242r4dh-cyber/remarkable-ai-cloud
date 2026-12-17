import { test } from 'node:test';
import assert from 'node:assert/strict';
import { graphFigure, parseGraphSpec, specFigure } from '../../src/live/graph.ts';

test('graph spec: functions and range', () => {
  const s = parseGraphSpec('y = x^2 - 4; f(x) = 2*x + 1; x from -3 to 3');
  assert.ok(!('error' in s));
  assert.deepEqual(s.functions.map((f) => f.expr), ['x^2 - 4', '2*x + 1']);
  assert.deepEqual([s.xMin, s.xMax], [-3, 3]);
  assert.ok('error' in parseGraphSpec('x from 5 to 1; y = x'));
});

test('points are computed by the bridge, exactly', () => {
  const g = graphFigure('t', 'y = x^2 - 4; x from -2 to 2');
  assert.ok(g.ok);
  const pts = g.figure.kind === 'graph' ? g.figure.series[0]!.points : [];
  assert.deepEqual(pts[0], [-2, 0]);
  assert.ok(pts.some(([x, y]) => x === 0 && y === -4));
});

test('a curve with an asymptote is split, not joined across', () => {
  const g = graphFigure('t', 'y = 1/x; x from -5 to 5');
  assert.ok(g.ok && g.figure.kind === 'graph' && g.figure.series.length === 2);
});

test('unreadable or code-like input is refused, never evaluated', () => {
  assert.equal(graphFigure('t', 'y = process.exit(1)').ok, false);
  assert.equal(graphFigure('t', 'y = sqrt(-1 - x^2)').ok, false);
});

test('figure specs are validated', () => {
  assert.equal(specFigure('{"kind":"punnett","title":"t","parent1":{"gametes":["A","a"]},"parent2":{"gametes":["A","a"]}}').ok, true);
  assert.equal(specFigure('{"kind":"rocket"}').ok, false);
  assert.equal(specFigure('not json').ok, false);
});
