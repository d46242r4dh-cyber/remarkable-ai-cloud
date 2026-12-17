// P7.3 Part O: failure comparison by identity.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { compareFailures, leafFailures } from '../tools/test-identity.ts';

const tap = (fails: string[]) => ['TAP version 13', '# Subtest: suite A', ...fails.flatMap((f, i) => [`    # Subtest: ${f}`, `    not ok ${i + 1} - ${f}`]), 'not ok 1 - suite A', '# tests 3', '# fail 1'].join('\n');

describe('test identity comparison', () => {
  test('only leaves are counted, with their suite path', () => {
    assert.deepEqual([...leafFailures(tap(['x', 'y']))].sort(), ['suite A > x', 'suite A > y']);
  });
  test('a renamed test is one fixed plus one introduced, even if counts are equal', () => {
    const r = compareFailures(leafFailures(tap(['old name'])), leafFailures(tap(['new name'])));
    assert.deepEqual(r, { fixed: ['suite A > old name'], introduced: ['suite A > new name'], persisting: 0 });
  });
});
