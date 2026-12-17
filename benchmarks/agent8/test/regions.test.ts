// Agent 8 (R8.2 Part C): region-detection scorer validation on synthetic layouts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGION_REFERENCES, REGION_SCENARIOS } from '../../../tests/fixtures/agent8/regions.ts';
import { MAX_REGIONS_PER_PAGE, iou, scoreRegions, type DetRegion, type RefRegion } from '../lib/regions.ts';

test('IoU basics', () => {
  const a = { x: 0, y: 0, width: 10, height: 10 };
  assert.equal(iou(a, a), 1);
  assert.equal(iou(a, { x: 20, y: 0, width: 10, height: 10 }), 0);
  assert.equal(iou(a, { x: 5, y: 0, width: 10, height: 10 }), 50 / 150);
});

for (const s of REGION_SCENARIOS) {
  test(`scenario ${s.name}: ${s.description}`, () => {
    const r = scoreRegions(REGION_REFERENCES, s.detections);
    assert.deepEqual(r.problems, []);
    for (const [k, v] of Object.entries(s.expect)) assert.equal((r.totals as Record<string, unknown>)[k], v, k);
  });
}

test('a merged command line is reported as merged, not as a detected command', () => {
  const s = REGION_SCENARIOS.find((x) => x.name === 'merge-command-into-text')!;
  const p = scoreRegions(REGION_REFERENCES, s.detections).pages.find((x) => x.page === 'L1')!;
  assert.deepEqual(p.commandMerged, ['cmd-L1']);
  assert.equal(p.completelyDetected, false);
});

test('reading-order inversions and margin splices are counted', () => {
  const s = REGION_SCENARIOS.find((x) => x.name === 'reading-order')!;
  const r = scoreRegions(REGION_REFERENCES, s.detections);
  const l2 = r.pages.find((p) => p.page === 'L2')!;
  assert.equal(l2.orderInversions, 5);  // alg-01 and alg-08 swapped among 4 lines: 5 discordant pairs of 6
  assert.equal(r.totals.marginSplices, 1);
});

test('deterministic regardless of detection input order', () => {
  const s = REGION_SCENARIOS.find((x) => x.name === 'split')!;
  const a = JSON.stringify(scoreRegions(REGION_REFERENCES, s.detections));
  const b = JSON.stringify(scoreRegions(REGION_REFERENCES, [...s.detections].reverse()));
  assert.equal(a, b);
});

test('malformed, duplicate and out-of-bounds input is reported', () => {
  const bad: unknown[] = [null, { id: 'x', page: 'L1', kind: 'text', box: { x: 0, y: 0, width: -1, height: 5 } },
    { id: 'y', page: 'L1', kind: 'text', box: { x: 0, y: 0, width: 1e9, height: 5 } },
    { id: 'z', page: 'L1', kind: 'text', box: { x: 0, y: 0, width: 5, height: 5 } }, { id: 'z', page: 'L1', kind: 'text', box: { x: 0, y: 0, width: 5, height: 5 } },
    { id: 'w', page: 'NOPE', kind: 'text', box: { x: 0, y: 0, width: 5, height: 5 } }];
  const r = scoreRegions(REGION_REFERENCES, bad);
  assert.equal(r.problems.filter((p) => p.includes('malformed')).length, 3);
  assert.ok(r.problems.some((p) => p.includes('duplicate id')));
  assert.ok(r.problems.some((p) => p.includes('page not in references')));
});

test('oversized pages are rejected and count as not detected', () => {
  const refs: RefRegion[] = [{ id: 'r', page: 'P', kind: 'text', box: { x: 0, y: 0, width: 10, height: 10 }, order: 0, stream: 'main' }];
  const dets: DetRegion[] = Array.from({ length: MAX_REGIONS_PER_PAGE + 1 }, (_, i) => ({ id: `d${i}`, page: 'P', kind: 'text', box: { x: 0, y: 0, width: 10, height: 10 } }));
  const r = scoreRegions(refs, dets);
  assert.ok(r.problems.some((p) => p.includes('not scored')));
  assert.equal(r.totals.pagesCompletelyDetected, 0);
  assert.equal(r.totals.missing, 1);
});
