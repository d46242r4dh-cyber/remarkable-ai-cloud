import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { forbiddenFile, scanText } from '../../scripts/privacyScan.ts';

// Test inputs are assembled at run time so this file never contains a real-looking secret.
const j = (...p: string[]) => p.join('');
const rules = (text: string, deny: string[] = []) => scanText('f.ts', text, deny).map((f) => f.rule);

describe('privacy scan', () => {
  test('allows synthetic identifiers, example e-mails and synthetic user paths', () => {
    assert.deepEqual(rules('00000000-0000-4000-8000-000000000001 user@example.com C:\\Users\\synthetic\\x'), []);
  });

  test('flags a non-synthetic identifier, a real-looking e-mail and a real user path, without the value', () => {
    const findings = scanText('f.ts', j('id 1b2c3d4e-', '5f60-4a1b-9c2d-3e4f5a6b7c8d ', 'mail me', '@somewhere.io ', 'C:\\Users\\', 'someone\\Documents'));
    assert.deepEqual(findings.map((f) => f.rule).sort(), ['Windows user profile path', 'e-mail address', 'non-synthetic identifier (UUID)']);
    for (const f of findings) assert.deepEqual(Object.keys(f).sort(), ['file', 'line', 'rule']);
  });

  test('flags token formats, private keys, account SIDs and credential assignments', () => {
    assert.deepEqual(rules(j('gh', 'p_', 'a'.repeat(36))), ['access token format']);
    assert.deepEqual(rules(j('-----BEGIN ', 'RSA PRIVATE KEY-----')), ['private key']);
    assert.deepEqual(rules(j('S-1-5-21-', '1-2-3')), ['Windows account SID']);
    assert.deepEqual(rules(j('api_key = "', 'abcdefghij"')), ['credential assignment']);
  });

  test('applies the local denylist case-insensitively', () => {
    assert.deepEqual(rules('see My Private Project here', ['my private project']), ['local denylist term']);
  });

  test('forbidden files', () => {
    for (const f of [j('Master-', 'Specification-v1.0.md'), 'docs/CHECKPOINTS.md', 'data/x.json', 'a.rmdoc', 'out.pdf', '.env', 'tests/fixtures/private/x.ts']) {
      assert.equal(forbiddenFile(f), true, f);
    }
    assert.equal(forbiddenFile('src/contracts/device.ts'), false);
  });
});
