// Agent 11 O-N2: direct acceptance tests for the decompression given to the .rmdoc reader.
// Part 1 (always): the bounded reference inflate passes every case; deliberately unsafe inflates are caught.
// Part 2 (skipped unless A11_INFLATE_ADAPTER names a module exporting `inflate: (data, maxOutput) => Uint8Array`):
// the same cases against the PRODUCTION inflate (Agent 1's adapter). Prints ids and pass/fail only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { contractCases, readerCases, NEGATIVE_CONTROLS, type KitResult } from '../../fixtures/agent11/inflateKit.ts';
import { nodeInflate } from '../../fixtures/agent11/rmdocWriter.ts';
import type { Inflate } from '../../../prototypes/agent11/nativeDocument.ts';

const failing = (r: KitResult[]) => r.filter((c) => !c.ok).map((c) => c.id);

describe('O-N2 decompression acceptance: reference bounded inflate', () => {
  test('contract: exact output, hard bound (bomb, one byte over), truncated and corrupt streams refused', () => {
    const r = contractCases(nodeInflate);
    assert.ok(r.length === 19);
    assert.deepEqual(failing(r), [], JSON.stringify(r.filter((c) => !c.ok)));
  });
  test('reader: misleading declared sizes, truncated archives and streams, wrong results — all refused cleanly', () => {
    const r = readerCases(nodeInflate);
    assert.ok(r.length === 13);
    assert.deepEqual(failing(r), [], JSON.stringify(r.filter((c) => !c.ok)));
  });
});

describe('O-N2 negative controls: the kit catches unsafe inflates', () => {
  for (const [name, c] of Object.entries(NEGATIVE_CONTROLS)) {
    test(`${name} inflate fails ${c.mustFail.join(', ')}`, () => {
      const f = failing(contractCases(c.inflate));
      for (const id of c.mustFail) assert.ok(f.includes(id), `${id} should fail; failing: ${f.join(',')}`);
    });
  }
  test('the reader still refuses (by length) what an unbounded inflate delivers — but only the contract proves memory stayed bounded', () => {
    const r = readerCases(NEGATIVE_CONTROLS.unbounded!.inflate);
    assert.equal(r.find((c) => c.id === 'Z1-declared-smaller')!.ok, false, 'returned more than it was asked for');
    assert.ok(r.filter((c) => c.id !== 'Z1-declared-smaller').every((c) => c.ok));
  });
});

const ADAPTER = process.env.A11_INFLATE_ADAPTER;
describe('O-N2 acceptance of the production inflate (Agent 1 adapter)', () => {
  test('every contract and reader case passes', { skip: ADAPTER === undefined ? 'A11_INFLATE_ADAPTER is not set' : false }, async () => {
    const mod = (await import(ADAPTER!)) as { inflate?: Inflate };
    assert.equal(typeof mod.inflate, 'function', 'module must export inflate');
    const r = [...contractCases(mod.inflate!), ...readerCases(mod.inflate!)];
    console.log(JSON.stringify(r.map((c) => [c.id, c.ok])));
    assert.deepEqual(failing(r), []);
  });
});
