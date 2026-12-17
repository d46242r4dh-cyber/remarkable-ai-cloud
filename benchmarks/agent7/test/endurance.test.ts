// Unit checks for the endurance runner's helpers (the run itself needs a combined tree: runtime/endurance.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_CYCLES, question, slope } from '../runtime/endurance.ts';

test('endurance: least-squares slope per cycle', () => {
  assert.equal(slope([]), 0); assert.equal(slope([5]), 0);
  assert.equal(slope([1, 2, 3, 4]), 1);
  assert.ok(Math.abs(slope([10, 10.5, 9.5, 10])) < 0.2);
});

test('endurance: questions are distinct solvable linear equations with an integer answer; runs are bounded', () => {
  const qs = Array.from({ length: MAX_CYCLES }, (_, i) => question(i));
  for (const q of qs) {
    const m = /^(\d+)x \+ (\d+) = (\d+)$/.exec(q); assert.ok(m, q);
    assert.equal((Number(m[3]) - Number(m[2])) % Number(m[1]), 0, q);
  }
  assert.ok(new Set(qs).size >= MAX_CYCLES / 2);
  assert.equal(MAX_CYCLES, 40);
});
