import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADVANCED_IDS, ADVANCED_NOTICE, PART_C_CONDITIONS, advancedManifest, boxIoU, buildAdvanced, cropToPage, eraseBox } from '../strokes/advanced.ts';
import { boundsOf, PAGE_HEIGHT, PAGE_WIDTH, validStrokes } from '../strokes/render.ts';

const all = ADVANCED_IDS.map(buildAdvanced);

test('every Part C condition is covered by at least one fixture', () => {
  const covered = new Set(all.flatMap((f) => f.conditions));
  for (const c of PART_C_CONDITIONS) assert.ok(covered.has(c), c);
});

test('deterministic and labelled synthetic', () => {
  assert.deepEqual(advancedManifest(), advancedManifest());
  assert.match(ADVANCED_NOTICE, /SYNTHETIC/);
  assert.match(ADVANCED_NOTICE, /not human handwriting/);
  assert.equal(advancedManifest().meta.synthetic, true);
});

test('strokes are valid and every region\'s box is exactly its strokes\' bounds', () => {
  for (const f of all) {
    assert.ok(validStrokes(f.strokes), f.id);
    let next = 0;
    for (const r of f.regions) {
      assert.equal(r.strokeRange[0], next, `${f.id}/${r.id}: contiguous stroke ranges`);
      next = r.strokeRange[1];
      assert.ok(r.strokeRange[1] > r.strokeRange[0], `${f.id}/${r.id}: has strokes`);
      assert.deepEqual(boundsOf(f.strokes.slice(...r.strokeRange)), r.bbox, `${f.id}/${r.id}`);
    }
    assert.equal(next, f.strokes.length, `${f.id}: every stroke belongs to a region`);
  }
});

test('reading order is a permutation; struck text has no order and is excluded', () => {
  for (const f of all) {
    const orders = f.regions.filter((r) => r.order !== null).map((r) => r.order!).sort((a, b) => a - b);
    assert.deepEqual(orders, orders.map((_, i) => i), f.id);
    for (const r of f.regions) if (r.kind === 'struck') { assert.equal(r.order, null); assert.equal(r.expectedHandling, 'exclude-struck'); }
  }
});

test('overlap flags match geometry: flagged pairs overlap; unflagged regions do not', () => {
  for (const f of all) for (const a of f.regions) for (const b of f.regions) {
    if (a.id >= b.id) continue;
    const flagged = (a.flags.overlapsWith ?? []).includes(b.id);
    const ov = boxIoU(a.bbox, b.bbox) > 0;
    if (flagged) assert.ok(ov, `${f.id}: ${a.id}/${b.id} flagged but disjoint`);
    else if (!(a.kind === 'struck' || b.kind === 'struck')) assert.ok(!ov, `${f.id}: ${a.id}/${b.id} overlap without a flag`);
  }
});

test('connected writing is one stroke per word', () => {
  const f = buildAdvanced('adv-01-connected');
  assert.equal(f.strokes.length, 7); // 3 + 4 words
});

test('multi-column reading order is column-major, not row-major', () => {
  const f = buildAdvanced('adv-05-margin-columns');
  const byOrder = [...f.regions].sort((a, b) => a.order! - b.order!).map((r) => r.id);
  assert.deepEqual(byOrder, ['c1a', 'c1b', 'c2a', 'c2b', 'm1']);
  const rowMajor = [...f.regions].filter((r) => !r.flags.margin).sort((a, b) => Math.round(a.bbox.y / 40) - Math.round(b.bbox.y / 40) || a.bbox.x - b.bbox.x).map((r) => r.id);
  assert.notDeepEqual(rowMajor, byOrder.slice(0, 4), 'a naive top-to-bottom sort must disagree, or the fixture tests nothing');
  const m = f.regions.find((r) => r.id === 'm1')!;
  assert.ok(m.bbox.height > m.bbox.width * 3, 'margin note is rotated (vertical)');
});

test('correction: struck value has a correction; erased and cropped regions are partial-only with unknown visible text', () => {
  const c = buildAdvanced('adv-06-correction');
  assert.equal(c.regions.find((r) => r.id === 'fix')!.flags.correctionOf, 'wrong');
  const e = buildAdvanced('adv-07-erasure').regions[0]!;
  assert.equal(e.visibleText, null);
  assert.ok(e.flags.erasedFraction! > 0.1 && e.flags.erasedFraction! < 0.5);
  for (const r of buildAdvanced('adv-11-cropped').regions) {
    assert.equal(r.flags.cropped, true);
    assert.equal(r.expectedHandling, 'partial-only');
    assert.ok(r.bbox.x + r.bbox.width >= PAGE_WIDTH - 10 || r.bbox.y + r.bbox.height >= PAGE_HEIGHT - 10, `${r.id} touches an edge`);
  }
});

test('eraseBox and cropToPage split strokes and never invent points', () => {
  const s = [{ points: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ x: i * 10, y: 0, pressure: 0.5 })) }];
  const e = eraseBox(s, { x: 25, y: -1, width: 20, height: 2 });
  assert.deepEqual(e.strokes.map((x) => x.points.map((p) => p.x)), [[0, 10, 20], [50, 60]]);
  assert.equal(e.removedPoints, 2);
  const c = cropToPage([{ points: [{ x: 1400, y: 5, pressure: 0.5 }, { x: 1410, y: 5, pressure: 0.5 }, { x: 1300, y: 5, pressure: 0.5 }] }]);
  assert.deepEqual(c.map((x) => x.points.map((p) => p.x)), [[1400], [1300]]);
});

test('dense and multiple-size pages stay separable (no unflagged overlap) and sizes differ by > 5x', () => {
  const s = buildAdvanced('adv-09-sizes').regions;
  assert.ok(s[0]!.bbox.height / s[2]!.bbox.height > 5);
  assert.equal(buildAdvanced('adv-08-dense').regions.length, 12);
});

test('low contrast lowers pressure only; geometry is unchanged', () => {
  const f = buildAdvanced('adv-10-low-contrast');
  assert.ok(f.strokes.every((s) => s.points.every((p) => p.pressure === 0.08)));
});
