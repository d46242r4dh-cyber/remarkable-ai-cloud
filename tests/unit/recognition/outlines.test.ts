// P1f section C: observed vector outlines versus inferred strokes. Synthetic geometry only.
// No accuracy is claimed; these tests pin the separation of observed and inferred data.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { ObservedOutline } from '../../../src/recognition/index.ts';
import { classifyRegions, diagramRegion, erasureGaps, hasFabricatedPenData, inferStroke, inferStrokes, marginNotes, toContractStrokes } from '../../../src/recognition/index.ts';

/** A closed outline around the segment (x1,y1)-(x2,y2) with ink width w. */
function outline(x1: number, y1: number, x2: number, y2: number, w = 4): ObservedOutline {
  const L = Math.hypot(x2 - x1, y2 - y1), nx = -(y2 - y1) / L * w / 2, ny = (x2 - x1) / L * w / 2;
  const pts = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push({ x: x1 + (x2 - x1) * t + nx, y: y1 + (y2 - y1) * t + ny }); }
  for (let i = 10; i >= 0; i--) { const t = i / 10; pts.push({ x: x1 + (x2 - x1) * t - nx, y: y1 + (y2 - y1) * t - ny }); }
  return { source: 'export-vector-outline', points: pts };
}
const blob = (cx: number, cy: number, r: number): ObservedOutline => ({ source: 'export-vector-outline', points: Array.from({ length: 24 }, (_, i) => ({ x: cx + r * Math.cos(i * Math.PI / 12), y: cy + r * Math.sin(i * Math.PI / 12) })) });

describe('C: observed outlines and inferred strokes stay distinct', () => {
  test('a thin outline yields a confident centreline along its axis; the outline itself is not modified', () => {
    const o = outline(100, 200, 300, 200);
    const before = JSON.stringify(o);
    const s = inferStroke(o)!;
    assert.equal(s.inferred, true);
    assert.ok(s.uncertainty === 0 && Math.abs(s.axisDeg) < 1 && Math.abs(s.width - 4) < 0.5);
    assert.ok(Math.abs(s.centreline[0]!.x - 100) < 1 && Math.abs(s.centreline[1]!.x - 300) < 1);
    assert.equal(JSON.stringify(o), before);
    const diag = inferStroke(outline(0, 0, 100, 100))!;
    assert.ok(Math.abs(Math.abs(diag.axisDeg) - 45) < 1);
  });

  test('blobs and short marks are uncertain (a dot, a filled shape): the estimate says so', () => {
    assert.equal(inferStroke(blob(50, 50, 10))!.uncertainty, 1);
    assert.ok(inferStroke(outline(0, 0, 10, 0, 6))!.uncertainty > 0.5);
  });

  test('no timing, pressure, direction or writing order is ever produced; order is a labelled spatial rank', () => {
    const s = inferStrokes([outline(300, 500, 400, 500), outline(100, 200, 200, 200), outline(250, 210, 350, 210)]);
    assert.equal(hasFabricatedPenData(s), false);
    assert.deepEqual(s.map((x) => [x.order!.rank, x.order!.basis, Math.round(x.centreline[0]!.x)]), [[0, 'spatial-heuristic', 100], [1, 'spatial-heuristic', 250], [2, 'spatial-heuristic', 300]]);
    for (const p of toContractStrokes(s).flatMap((x) => x.points)) assert.deepEqual(Object.keys(p).sort(), ['x', 'y'], 'no invented pressure');
  });

  test('the guard flags fabricated pen data anywhere in a structure', () => {
    for (const bad of [{ t: 1 }, [{ points: [{ x: 1, y: 2, pressure: 0.4 }] }], { order: { rank: 0, basis: 'pen-timestamps' } }, { a: { timestamps: [] } }, { direction: 'left-to-right' }]) assert.equal(hasFabricatedPenData(bad), true, JSON.stringify(bad));
    assert.equal(hasFabricatedPenData({ order: null, centreline: [{ x: 1, y: 2 }] }), false);
  });

  test('malformed or oversized outlines are refused, not guessed', () => {
    assert.equal(inferStroke({ source: 'export-vector-outline', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }), null);
    assert.equal(inferStroke({ source: 'export-vector-outline', points: [{ x: 0, y: 0 }, { x: NaN, y: 1 }, { x: 2, y: 2 }] }), null);
    assert.equal(inferStroke({ source: 'export-vector-outline', points: Array.from({ length: 4001 }, (_, i) => ({ x: i, y: 0 })) }), null);
    assert.throws(() => inferStrokes(Array.from({ length: 20_001 }, () => outline(0, 0, 10, 0))), RangeError);
  });

  test('inferred strokes feed the existing geometry-only region classifier (no recognizer involved)', () => {
    const lines = [];
    for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) lines.push(outline(200 + i * 40, 300 + row * 60, 230 + i * 40, 300 + row * 60 + 8));
    const regions = classifyRegions(toContractStrokes(inferStrokes(lines)));
    assert.ok(regions.length >= 1);
  });
});

describe('C: margin notes, erasure and diagrams are flagged, never resolved', () => {
  const page = { width: 1404, height: 1872 };
  test('rotated writing in the right margin is detected as running at 90°; ordinary writing is not a margin note', () => {
    const note = Array.from({ length: 6 }, (_, i) => outline(1330, 400 + i * 50, 1345, 430 + i * 50));
    const body = Array.from({ length: 6 }, (_, i) => outline(300 + i * 60, 400, 340 + i * 60, 410));
    const m = marginNotes(inferStrokes([...note, ...body]), page);
    assert.equal(m.length, 1);
    assert.equal(m[0]!.side, 'right');
    assert.equal(m[0]!.rotationDeg, 90);
    assert.ok(m[0]!.confidence < 1);
  });

  test('a large gap in an observed polyline is flagged as possible erasure; nothing is filled in', () => {
    const pts = [...Array.from({ length: 10 }, (_, i) => ({ x: i * 2, y: 0 })), ...Array.from({ length: 10 }, (_, i) => ({ x: 100 + i * 2, y: 0 }))];
    assert.deepEqual(erasureGaps(pts), [10]);
    assert.deepEqual(erasureGaps(Array.from({ length: 20 }, (_, i) => ({ x: i * 2, y: 0 }))), []);
  });

  test('a diagram region never carries an interpretation', () => {
    const d = diagramRegion({ x: 10, y: 10, width: 300, height: 200 });
    assert.equal(d.meaning, null);
    assert.match(d.label, /not interpreted/);
  });
});
