// P7.3: runtime-patch variants refuse to build when the owner's code no longer matches their anchors.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildVariant } from '../e3a/inkVariant.ts';
import { buildLedgerVariant } from '../a2/ledgerVariant.ts';

function fakeRoot(rel: string, body: string): string {
  const d = mkdtempSync(join(tmpdir(), 'agent7-anchor-'));
  mkdirSync(join(d, rel, '..'), { recursive: true });
  writeFileSync(join(d, rel), body);
  return d;
}
describe('variant anchors', () => {
  test('ink variant fails loudly on changed source', () => {
    assert.throws(() => buildVariant(fakeRoot('src/extraction/strokes.ts', 'export const x = 1;\n')), /anchor P-1 found 0 times/);
  });
  test('ledger variant fails loudly on changed source', () => {
    assert.throws(() => buildLedgerVariant(fakeRoot('src/activation/ledger.ts', 'export const x = 1;\n')), /anchor token found 0 times/);
  });
});
