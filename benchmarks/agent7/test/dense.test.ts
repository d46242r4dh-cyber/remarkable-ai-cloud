// Agent 7 P7.2 Part D: validation of the dense-notebook change-detection research models (run explicitly).
//   node --test --test-concurrency=1 "benchmarks/agent7/test/*.test.ts"

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../lib/fixtures.ts';
import * as D from '../dense/alternatives.ts';
import { alternatives, cases } from '../dense/equivalence.ts';
import { DENSE_SCENARIOS } from '../scenarios/dense.ts';

const refDiff = (prev: D.PageLike[] | null, cur: D.PageLike[]): number[] => {
  const fp = (p: D.PageLike): string | null => D.stringFingerprintReference(p) ?? (p.image !== undefined && p.image.length > 0 ? `i:${Array.from(p.image).join(',')}` : null);
  const b = new Map(prev?.map((p) => [p.pageIndex, fp(p)]) ?? []);
  return cur.filter((p) => { const w = b.get(p.pageIndex); const n = fp(p); return prev === null || w === undefined || w === null || n === null || w !== n; }).map((p) => p.pageIndex);
};

describe('dense-notebook alternatives (P7.2 Part D)', () => {
  test('every alternative equals the string-form rule on every case except the documented D1 case', () => {
    for (const c of cases()) {
      const expected = refDiff(c.prev, c.cur);
      for (const [k, v] of Object.entries(alternatives(c))) {
        if (c.note?.startsWith('D1') === true) assert.deepEqual(v, [2], `${c.name} / ${k}`);
        else assert.deepEqual(v, expected, `${c.name} / ${k}`);
      }
    }
  });

  test('packing is exact: float32 only when every value round-trips, digests equal the object form', () => {
    const p = F.syntheticPage(3, 0, 'question');
    const k = D.packPage(p)!;
    assert.ok(k.coords instanceof Float64Array, '2-decimal coordinates are not float32-exact');
    assert.equal(D.digestPacked(k), D.digestObjects(p));
    const f = { ...p, strokes: p.strokes.map((s) => ({ points: s.points.map((q) => ({ x: Math.fround(q.x), y: Math.fround(q.y) })) })) };
    const kf = D.packPage(f)!;
    assert.ok(kf.coords instanceof Float32Array);
    assert.equal(D.digestPacked(kf), D.digestObjects(f));
    assert.ok(D.packedBytes(kf) < D.packedBytes(k));
  });

  test('metadata-first never trusts a missing marker and skips loading only on equal markers with a stored digest', () => {
    const pages = [0, 1, 2].map((i) => F.syntheticPage(4, i, 'question'));
    let loads = 0;
    const meta = (markers: (string | null)[]): D.PageMeta[] => pages.map((p, i) => ({ pageIndex: i, marker: markers[i]!, load: () => { loads++; return p; } }));
    const first = D.diffMetadataFirst(null, meta(['a', 'b', null]));
    assert.deepEqual(first.changed, [0, 1, 2]);
    loads = 0;
    const second = D.diffMetadataFirst(first.next, meta(['a', 'b2', null]));
    assert.deepEqual(second.changed, []);
    assert.equal(loads, 2, 'page 1 (marker changed) and page 2 (marker missing) are loaded; page 0 is skipped');
  });

  test('hash differs for single-bit-scale changes and is stable', () => {
    const a = new D.Hash128(); a.num(1); const b = new D.Hash128(); b.num(1 + Number.EPSILON); const c = new D.Hash128(); c.num(1);
    assert.notEqual(a.digest(), b.digest());
    assert.equal(a.digest(), c.digest());
    assert.equal(a.digest().length, 32);
  });

  test('dense scenarios are registered with unique ids', () => {
    const ids = DENSE_SCENARIOS.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length);
  });
});
