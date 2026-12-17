// Agent 3: functions, slope and intercepts, graph data (synthetic inputs).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseExpression, parseStatement } from '../../../../src/subjects/math/parser.ts';
import { lineFeatures, slopeThroughPoints, quadraticFeatures, graphExpression } from '../../../../src/subjects/math/functions.ts';
import { validateGraph, validateDiagram } from '../../../../src/subjects/math/shared/graphs.ts';
import { Budget, LimitError, UnsupportedError } from '../../../../src/subjects/math/shared/limits.ts';
import { Q } from '../../../../src/subjects/math/rational.ts';

function eqn(s: string) { const st = parseStatement(s); if (st.kind !== 'equation') throw new Error('x'); return st; }

describe('lines: slope and intercepts', () => {
  test('slope-intercept form', () => {
    const f = lineFeatures(eqn('y = 2x - 4'), new Budget());
    assert.equal(f.slope, '2');
    assert.equal(f.yIntercept, '(0, -4)');
    assert.equal(f.xIntercept, '(2, 0)');
  });

  test('standard form and horizontal and vertical lines', () => {
    const f = lineFeatures(eqn('2x + 3y = 6'), new Budget());
    assert.equal(f.slope, '-2/3');
    assert.equal(f.equation, 'y = -(2/3)x + 2');
    assert.equal(lineFeatures(eqn('y = 5'), new Budget()).xIntercept, 'none (horizontal line)');
    const v = lineFeatures(eqn('x = 3'), new Budget());
    assert.equal(v.slope, 'undefined (vertical line)');
  });

  test('slope through two points; identical x is vertical', () => {
    const s = slopeThroughPoints([Q(1n), Q(2n)], [Q(3n), Q(8n)]);
    assert.equal(s.slope, '3');
    assert.equal(s.equation, 'y = 3x - 1');
    assert.match(slopeThroughPoints([Q(2n), Q(1n)], [Q(2n), Q(5n)]).equation, /x = 2/);
  });

  test('non-linear input is not treated as a line', () => {
    assert.throws(() => lineFeatures(eqn('y = x^2'), new Budget()), UnsupportedError);
  });
});

describe('quadratic functions', () => {
  test('vertex, axis, direction and intercepts', () => {
    const q = quadraticFeatures(Q(1n), Q(-4n), Q(3n));
    assert.equal(q.vertex, '(2, -1)');
    assert.equal(q.axis, 'x = 2');
    assert.equal(q.opens, 'upward');
    assert.equal(q.yIntercept, '(0, 3)');
    assert.deepEqual(q.xIntercepts, ['(1, 0)', '(3, 0)']);
  });
});

describe('graph data', () => {
  test('samples a function within limits and labels key points', () => {
    const g = graphExpression(parseExpression('x^2 - 4'), 'x', new Budget());
    assert.equal(g.kind, 'function');
    assert.ok(g.series[0]!.points.length <= 201);
    assert.ok(g.keyPoints.some((p) => p.label.includes('vertex')));
  });

  test('splits the curve at undefined points instead of joining across them', () => {
    const g = graphExpression(parseExpression('1/x'), 'x', new Budget());
    assert.ok(g.series.length >= 2);
    for (const s of g.series) for (const [, y] of s.points) assert.ok(Number.isFinite(y));
  });

  test('validation rejects non-finite values and oversized data', () => {
    const base = { kind: 'function' as const, title: 't', x: { label: 'x', min: 0, max: 1 }, y: { label: 'y', min: 0, max: 1 }, keyPoints: [] };
    assert.throws(() => validateGraph({ ...base, series: [{ label: 's', points: [[0, Number.NaN]] }] }), LimitError);
    assert.throws(() => validateGraph({ ...base, series: [{ label: 's', points: Array.from({ length: 500 }, (_, i) => [i, i] as [number, number]) }] }), LimitError);
    assert.throws(() => validateGraph({ ...base, x: { label: 'x', min: 1, max: 1 }, series: [{ label: 's', points: [[0, 0]] }] }), UnsupportedError);
    assert.throws(() => validateDiagram({ kind: 'flowchart', title: 't', nodes: [{ id: 'a', label: 'A' }], edges: [{ from: 'a', to: 'zz' }] }), UnsupportedError);
  });
});
