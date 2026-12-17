// End-to-end: command line -> doctor -> guarded client -> loopback mock tablet.
// SYNTHETIC data only. The client factory is replaced with one bound to the
// test-only loopback policy, so no real tablet is ever contacted.

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { main } from '../../src/cli/bridge.ts';
import type { ClientFactory } from '../../src/cli/bridge.ts';
import { EXIT } from '../../src/cli/doctor.ts';
import { SENTINEL_FIELD, SENTINEL_NAME, syntheticListingWithUnknownField } from '../fixtures/synthetic.ts';
import { json, noOpenServers, raw, redirect, withMockTablet } from '../helpers/mockTablet.ts';
import type { MockTablet } from '../helpers/mockTablet.ts';

function assertNoSentinels(text: string): void {
  assert.ok(!text.includes(SENTINEL_NAME), 'output leaked a document name');
  assert.ok(!text.includes(SENTINEL_FIELD), 'output leaked an unrecognized field name');
}

async function runCli(mock: MockTablet, argv: string[]) {
  const lines: string[] = [];
  const factory: ClientFactory = (options) => mock.client(options);
  const code = await main(argv, (l) => lines.push(l), (l) => lines.push(l), factory);
  return { code, text: lines.join('\n') };
}

after(() => {
  assert.ok(noOpenServers(), 'a mock server was left open');
});

describe('doctor end to end against the mock tablet', () => {
  test('text output: exit 0, counts only, no names', async () => {
    await withMockTablet(json(syntheticListingWithUnknownField()), async (mock) => {
      const { code, text } = await runCli(mock, ['doctor']);
      assert.equal(code, EXIT.OK);
      assert.match(text, /Entries\s+3 \(folders 1, documents 2, other 0\)/);
      assert.match(text, /Other fields\s+1 unrecognized/);
      assertNoSentinels(text);
      assert.deepEqual(mock.requests.map((r) => `${r.method} ${r.url}`), ['GET /documents/']);
    });
  });

  test('JSON output: exit 0, counts only, no names or entry IDs', async () => {
    await withMockTablet(json(syntheticListingWithUnknownField()), async (mock) => {
      const { code, text } = await runCli(mock, ['doctor', '--json', '--timeout', '2000']);
      assert.equal(code, EXIT.OK);
      const payload = JSON.parse(text);
      assert.equal(payload.listing.entryCount, 3);
      assert.equal(payload.listing.unknownFieldCount, 1);
      assert.ok(!text.includes('00000000-0000-4000-8000-000000000002'), 'entry IDs must not be printed');
      assertNoSentinels(text);
    });
  });

  test('failure outputs never contain names', async () => {
    const cases: [string, Parameters<typeof withMockTablet>[0], number][] = [
      ['HTTP 500', json({ error: SENTINEL_NAME }, 500), EXIT.INVALID_RESPONSE],
      ['malformed JSON', raw(`[{"VissibleName":"${SENTINEL_NAME}"`, { 'content-type': 'application/json' }), EXIT.INVALID_RESPONSE],
      ['bad structure', json([{ Type: 'DocumentType', VissibleName: SENTINEL_NAME, [SENTINEL_FIELD]: 1 }]), EXIT.INVALID_RESPONSE],
      ['HTML page', raw(`<html>${SENTINEL_NAME}</html>`, { 'content-type': 'text/html' }), EXIT.INVALID_RESPONSE],
      ['redirect', redirect(302, `http://example.invalid/${SENTINEL_NAME}`), EXIT.INVALID_RESPONSE],
    ];
    for (const [label, handler, expected] of cases) {
      for (const argv of [['doctor'], ['doctor', '--json']]) {
        await withMockTablet(handler, async (mock) => {
          const { code, text } = await runCli(mock, argv);
          assert.equal(code, expected, `${label} ${argv.join(' ')}`);
          assertNoSentinels(text);
        });
      }
    }
  });
});
