// Agent 8 (R8.2 Part K): coverage metadata invariants (proposal).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCoverage, coverageAllows, mergePages, type CoverageRecord, type PageCoverage, type RegionCoverage } from '../lib/coverage.ts';

const region = (pageIndex: number, n: number, status: RegionCoverage['status'] = 'processed', confidence: number | null = 0.95): RegionCoverage =>
  ({ regionId: `r${pageIndex}-${n}`, pageIndex, status, confidence: status === 'processed' ? confidence : null, alternatives: 0, provenance: { source: 'strokes', original: '0123456789abcdef', steps: 0 } });
const page = (i: number, regions = 3, status: PageCoverage['status'] = 'processed'): PageCoverage =>
  ({ pageIndex: i, status, expectedRegions: regions, regions: Array.from({ length: regions }, (_, n) => region(i, n)) });
const record = (pages: PageCoverage[], expectedPages = 3, claimedComplete = true): CoverageRecord => ({ expectedPages, pages, claimedComplete });

test('a complete record is complete and authorizes all commands', () => {
  const c = checkCoverage(record([page(0), page(1), page(2)]));
  assert.equal(c.derivedComplete, true);
  assert.deepEqual(c.problems, []);
  for (const cmd of ['ANSWER', 'UNLOCK_AI', 'LOCK_AI'] as const) assert.equal(coverageAllows(cmd, c), true);
});

test('every kind of incompleteness blocks ANSWER and UNLOCK AI but never LOCK AI', () => {
  const failedRegion: PageCoverage = { ...page(1), status: 'failed', regions: [region(1, 0), region(1, 1, 'failed'), region(1, 2)] };
  const layoutFailed: PageCoverage = { ...page(1), expectedRegions: null };
  const cases: [string, CoverageRecord][] = [
    ['missing page', record([page(0), page(2)])],
    ['failed page', record([page(0), page(1, 3, 'failed'), page(2)])],
    ['failed region', record([page(0), failedRegion, page(2)])],
    ['missing region', record([page(0), { ...page(1), regions: [region(1, 0), region(1, 1, 'missing'), region(1, 2)] }, page(2)])],
    ['fewer regions than expected', record([page(0), { ...page(1), regions: [region(1, 0)] }, page(2)])],
    ['layout step failed', record([page(0), layoutFailed, page(2)])],
    ['processed without confidence', record([page(0), { ...page(1), regions: [region(1, 0), region(1, 1, 'processed', null), region(1, 2)] }, page(2)])],
    ['NaN confidence', record([page(0), { ...page(1), regions: [region(1, 0), region(1, 1, 'processed', Number.NaN), region(1, 2)] }, page(2)])],
    ['duplicate page', record([page(0), page(1), page(1), page(2)], 4)],
    ['page outside range', record([page(0), page(1), page(5)])],
    ['region page mismatch', record([page(0), { ...page(1), regions: [region(1, 0), region(2, 1), region(1, 2)] }, page(2)])],
  ];
  for (const [name, r] of cases) {
    const c = checkCoverage(r);
    assert.equal(c.derivedComplete, false, name);
    assert.equal(c.falseCompleteClaim, true, `${name}: the producer claimed complete`);
    assert.equal(coverageAllows('ANSWER', c), false, name);
    assert.equal(coverageAllows('UNLOCK_AI', c), false, name);
    assert.equal(coverageAllows('LOCK_AI', c), true, name);
  }
});

test('unsupported regions are counted but do not make coverage incomplete', () => {
  const p: PageCoverage = { ...page(0, 2), regions: [region(0, 0), region(0, 1, 'unsupported')] };
  const c = checkCoverage(record([p], 1));
  assert.equal(c.derivedComplete, true);
  assert.equal(c.counts.unsupportedRegions, 1);
});

test('page-at-a-time merge: order-independent; complete only when every page is present; conflicts fail closed', () => {
  const a = mergePages(3, [page(2), page(0), page(1)]);
  const b = mergePages(3, [page(0), page(1), page(2)]);
  assert.deepEqual(a, b);
  assert.equal(checkCoverage({ ...a, claimedComplete: true }).derivedComplete, true);
  assert.equal(checkCoverage(mergePages(3, [page(0), page(1)])).derivedComplete, false);
  const conflicting = mergePages(3, [page(0), page(1), page(2), { ...page(1), regions: [region(1, 0), region(1, 1), region(1, 2, 'failed')] }]);
  assert.equal(checkCoverage(conflicting).derivedComplete, false);
  // An identical re-delivery of the same page is harmless.
  assert.equal(checkCoverage(mergePages(3, [page(0), page(1), page(1), page(2)])).derivedComplete, true);
});

test('bounds: absurd page counts are rejected', () => {
  assert.equal(checkCoverage(record([], 1_000_000)).derivedComplete, false);
  assert.equal(checkCoverage(record([], -1)).derivedComplete, false);
  assert.equal(checkCoverage(record([], 0, false)).derivedComplete, true, 'an empty notebook is trivially complete');
});
