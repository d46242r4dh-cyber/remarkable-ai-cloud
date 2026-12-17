import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decimalSeparatorDecision as d } from '../lib/decimalConvention.ts';

test('D-2 (R8.4 wording): Canadian English by default; plain and well-formed numbers are accepted', () => {
  assert.deepEqual(d('1.5'), { kind: 'accept', value: 1.5, reason: 'no separator ambiguity' });
  assert.equal((d('12,345.6') as { value: number }).value, 12345.6);
  assert.equal((d('1,234,567') as { value: number }).value, 1234567);
  assert.equal((d('1 000') as { value: number }).value, 1000);
  assert.equal(d('1 000').kind, 'accept');
});

test('clarify whenever the separator reading changes the value; never infer a decimal comma', () => {
  const a = d('1,000');
  assert.equal(a.kind, 'clarify');
  assert.deepEqual((a as { readings: unknown }).readings, [{ convention: 'canadian-english', value: 1000 }, { convention: 'decimal-comma', value: 1 }]);
  assert.equal(d('1,5').kind, 'clarify');
  assert.equal(d('3,14').kind, 'clarify');
  assert.equal(d('-2,500').kind, 'clarify');
});

test('not numbers are left alone', () => {
  assert.equal(d('x,y').kind, 'not-a-number');
  assert.equal(d('').kind, 'not-a-number');
});
