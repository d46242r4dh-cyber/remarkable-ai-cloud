// P7.3 Part B: the owner's general resource policy as applied by the Agent 7 runners.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { POLICY, decide, childPeakMB } from '../lib/resourcePolicy.ts';

describe('owner resource policy', () => {
  test('constants: 300 MB floor, 30 s settle, sequential, no retries', () => {
    assert.equal(POLICY.floorMB, 300); assert.equal(POLICY.settleSeconds, 30);
    assert.equal(POLICY.sequentialOnly, true); assert.equal(POLICY.automaticRetries, 0);
  });
  test('passing the general floor does not mean a workload fits', () => {
    const r = decide([700, 710, 705], childPeakMB(512), { in: 0, out: 0 });
    assert.equal(r.ok, false); assert.match(r.reason, /needs 962 MB/);
  });
  test('stable with enough room passes', () => {
    assert.equal(decide(Array(31).fill(2000), 662, { in: 0, out: 0 }).ok, true);
  });
  test('any sample below the floor fails, even briefly', () => {
    assert.match(decide([5000, 290, 5000], 0, null).reason, /below the 300 MB floor/);
  });
  test('paging during the window is instability', () => {
    assert.match(decide([5000, 5000], 0, { in: 3, out: 0 }).reason, /paging not settled/);
  });
  test('no samples never passes', () => { assert.equal(decide([], 0, null).ok, false); });
});

test('childHeapFromArgs: default, valid, refused', async () => {
  const { childHeapFromArgs } = await import('../lib/resourcePolicy.ts');
  const assert = (await import('node:assert/strict')).default;
  assert.equal(childHeapFromArgs([]), 512);
  assert.equal(childHeapFromArgs(['--child-heap=192']), 192);
  assert.throws(() => childHeapFromArgs(['--child-heap=64']));
  assert.throws(() => childHeapFromArgs(['--child-heap=1024']));
});

test('S6-H07: unmeasured paging is not settled unless the recorded override is given', async () => {
  const { decide, pagingAckFromArgs } = await import('../lib/resourcePolicy.ts');
  const assert = (await import('node:assert/strict')).default;
  const r = decide([900, 900, 900], 100, null);
  assert.equal(r.ok, false);
  assert.match(r.reason, /paging not measured/);
  assert.equal(r.pagingUnobservedAck, false);
  assert.equal(decide([2000, 2000], 100, null).ok, false);
  const a = decide([900, 900, 900], 100, null, 300, true);
  assert.equal(a.ok, true);
  assert.equal(a.pagingUnobservedAck, true);
  assert.match(a.reason, /NOT MEASURED/);
  // the override never hides measured paging or a low reading
  assert.equal(decide([900, 900], 100, { in: 1, out: 0 }, 300, true).ok, false);
  assert.equal(decide([900, 250], 0, null, 300, true).ok, false);
  assert.equal(pagingAckFromArgs(['--paging-unobserved-ack']), true);
  assert.equal(pagingAckFromArgs([]), false);
});

test('S6-H06: the 30 s observation cannot be shortened', async () => {
  const { settleFromArgs } = await import('../lib/resourcePolicy.ts');
  const assert = (await import('node:assert/strict')).default;
  assert.equal(settleFromArgs([]), 30);
  assert.equal(settleFromArgs(['--settle=30']), 30);
  assert.equal(settleFromArgs(['--settle=120']), 120);
  for (const v of ['0', '5', '29', '29.5', '601', 'x', '']) assert.throws(() => settleFromArgs([`--settle=${v}`]), /30\.\.600/);
});

test('S6-K05: the environment label carries no OS release or CPU model', async () => {
  const { envLabel } = await import('../lib/resourcePolicy.ts');
  const assert = (await import('node:assert/strict')).default;
  const e = envLabel();
  assert.deepEqual(Object.keys(e).sort(), ['arch', 'logicalCpus', 'node', 'platform', 'totalMemGB']);
});
