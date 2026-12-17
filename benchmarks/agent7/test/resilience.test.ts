// Agent 7 P7.2: validation of the C-13/C-14 resilience harness itself (run explicitly, not part of `npm test`):
//   node --test --test-concurrency=1 "benchmarks/agent7/test/*.test.ts"
// Self-contained: needs no other agent's checkout (workloads that need one report "skipped").

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { accountingStore, median, slope } from '../resilience/lib.ts';
import { RECOVERY, STABILITY } from '../resilience/workloads.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const child = (...a: string[]): Record<string, any> => {
  const r = spawnSync(process.execPath, ['--expose-gc', '--max-old-space-size=256', join(HERE, '..', 'resilience', 'child.ts'), ...a], { encoding: 'utf8', timeout: 60_000 });
  return JSON.parse((r.stdout ?? '').trim().split('\n').pop() ?? '{}') as Record<string, any>;
};

describe('resilience harness (P7.2)', () => {
  test('accounting store tracks bytes across put/replace/delete and refuses writes without writing', async () => {
    const s = accountingStore();
    await s.put('study', 'a', new Uint8Array(10));
    await s.put('study', 'a', new Uint8Array(4));
    assert.equal(await s.putIfAbsent('study', 'a', new Uint8Array(99)), false);
    await s.put('ledger', 'b', new Uint8Array(6));
    assert.equal(s.bytes(), 10);
    assert.deepEqual(s.countByNs(), { study: 1, ledger: 1 });
    s.refuseWrites((ns) => ns === 'ledger');
    await assert.rejects(s.put('ledger', 'c', new Uint8Array(1)), (e: any) => e.code === 'STORAGE_REJECTED');
    await assert.rejects(s.delete('ledger', 'b'), (e: any) => e.code === 'STORAGE_REJECTED');
    await s.put('study', 'd', new Uint8Array(1));
    s.refuseWrites(null);
    await s.delete('ledger', 'b');
    assert.equal(s.bytes(), 5);
    assert.deepEqual(await s.keys('study'), ['a', 'd']);
    const v = await s.get('study', 'a'); v![0] = 7; assert.equal((await s.get('study', 'a'))![0], 0, 'get returns a copy');
  });

  test('slope and median', () => {
    assert.equal(slope([0, 1, 2, 3], [1, 3, 5, 7]), 2);
    assert.equal(slope([0, 1, 2], [4, 4, 4]), 0);
    assert.equal(median([3, 1, 2]), 2);
  });

  test('ids are unique and every C-14 failure class required by P7.2 is covered', () => {
    const s = STABILITY.map((w) => w.id), r = RECOVERY.map((x) => x.id);
    assert.equal(new Set(s).size, s.length); assert.equal(new Set(r).size, r.length);
    const failures = RECOVERY.map((x) => x.failure);
    for (const f of ['invalid input', 'oversized input', 'recognition failure', 'scientific calculation failure', 'cancellation', 'PDF generation failure', 'storage refusal', 'revision conflict', 'interrupted processing', 'corrupted response records', 'resource-budget exhaustion']) assert.ok(failures.includes(f), f);
  });

  test('controls: the garbage-only workload passes and the 16 KB/event leak fails C-13', () => {
    const ok = child('stability', 'c-noop', '--events=300');
    const leak = child('stability', 'c-leak-16k', '--events=300');
    assert.equal(ok.verdict, 'pass', JSON.stringify(ok.memoryMB));
    assert.equal(leak.verdict, 'fail', JSON.stringify(leak.memoryMB));
    assert.ok(leak.memoryMB.retained > 4, 'leak of 300 × 16 KB must be visible as retained memory');
    assert.ok(ok.memoryMB.gcHeadroom >= 0);
  });

  test('a workload that needs an absent checkout is skipped, not failed', () => {
    assert.match(String(child('recovery', 'r03-recognition-failure', '--cycles=2').skipped), /needs a2/);
  });
});
