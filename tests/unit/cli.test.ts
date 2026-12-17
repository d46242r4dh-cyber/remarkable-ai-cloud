// `doctor` and command-line tests using in-memory fake clients.
// No server is started and no network request is made in this file.
// SYNTHETIC data only.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CLIENT_FACTORY, main } from '../../src/cli/bridge.ts';
import type { ClientFactory } from '../../src/cli/bridge.ts';
import { EXIT, GENERIC_INTERNAL_MESSAGE, runDoctor } from '../../src/cli/doctor.ts';
import { validateListing } from '../../src/device/listing.ts';
import { createUsbWebClient } from '../../src/device/usbWebClient.ts';
import type { ClientOptions, ContentTypeCheck, ListingResult, UsbWebClient } from '../../src/device/usbWebClient.ts';
import { BridgeError } from '../../src/errors.ts';
import type { ErrorCode } from '../../src/errors.ts';
import {
  SENTINEL_ERROR_TEXT,
  SENTINEL_FIELD,
  SENTINEL_NAME,
  syntheticListingWithUnknownField,
} from '../fixtures/synthetic.ts';

const FAKE_TARGET = 'http://fake.invalid/documents/';

function okResult(contentTypeCheck: ContentTypeCheck = 'json'): ListingResult {
  return Object.freeze({
    ...validateListing(syntheticListingWithUnknownField()),
    status: 200,
    bytes: 1234,
    durationMs: 12,
    routeCheckMs: 7,
    contentType: contentTypeCheck === 'tolerated-missing' ? null : 'application/json',
    contentTypeCheck,
    target: FAKE_TARGET,
  });
}

function fakeClient(listRoot: () => Promise<ListingResult>): UsbWebClient {
  return Object.freeze({ target: FAKE_TARGET, listRoot });
}

const failing = (thrown: unknown) => fakeClient(async () => { throw thrown; });

async function doctor(client: UsbWebClient, json: boolean): Promise<{ code: number; text: string }> {
  const lines: string[] = [];
  const code = await runDoctor(client, { json }, (line) => lines.push(line));
  return { code, text: lines.join('\n') };
}

function assertNoSentinels(text: string): void {
  for (const sentinel of [SENTINEL_NAME, SENTINEL_FIELD, SENTINEL_ERROR_TEXT]) {
    assert.ok(!text.includes(sentinel), `output leaked ${sentinel}`);
  }
}

const ALL_CODES: readonly ErrorCode[] = [
  'POLICY_VIOLATION', 'USB_NOT_CONNECTED', 'ROUTE_REJECTED', 'ROUTE_UNVERIFIED', 'CONNECTION_REFUSED',
  'USB_CONNECTION_LOST', 'UNAVAILABLE', 'TIMEOUT', 'HTTP_ERROR', 'REDIRECT_REJECTED',
  'MALFORMED_JSON', 'UNEXPECTED_STRUCTURE', 'UNEXPECTED_CONTENT_TYPE', 'TOO_LARGE',
];

const EXPECTED_EXIT: Readonly<Record<ErrorCode, number>> = {
  USB_NOT_CONNECTED: EXIT.UNAVAILABLE,
  CONNECTION_REFUSED: EXIT.UNAVAILABLE,
  USB_CONNECTION_LOST: EXIT.UNAVAILABLE,
  ROUTE_REJECTED: EXIT.POLICY,
  ROUTE_UNVERIFIED: EXIT.POLICY,
  UNAVAILABLE: EXIT.UNAVAILABLE,
  TIMEOUT: EXIT.UNAVAILABLE,
  HTTP_ERROR: EXIT.INVALID_RESPONSE,
  REDIRECT_REJECTED: EXIT.INVALID_RESPONSE,
  MALFORMED_JSON: EXIT.INVALID_RESPONSE,
  UNEXPECTED_STRUCTURE: EXIT.INVALID_RESPONSE,
  UNEXPECTED_CONTENT_TYPE: EXIT.INVALID_RESPONSE,
  TOO_LARGE: EXIT.INVALID_RESPONSE,
  POLICY_VIOLATION: EXIT.POLICY,
};

describe('doctor exit codes', () => {
  test('exit codes have their documented values', () => {
    assert.deepEqual({ ...EXIT }, { OK: 0, INTERNAL: 1, UNAVAILABLE: 2, INVALID_RESPONSE: 3, POLICY: 4 });
  });

  test('0 when the tablet is reachable and the listing is valid', async () => {
    for (const json of [false, true]) {
      assert.equal((await doctor(fakeClient(async () => okResult()), json)).code, EXIT.OK);
    }
  });

  for (const code of ALL_CODES) {
    test(`${code} gives exit ${EXPECTED_EXIT[code]} in text and JSON modes`, async () => {
      for (const json of [false, true]) {
        const { code: exit, text } = await doctor(failing(new BridgeError(code, `Synthetic ${code}`, {})), json);
        assert.equal(exit, EXPECTED_EXIT[code]);
        assert.ok(text.includes(code));
      }
    });
  }

  test('1 for an unexpected internal error', async () => {
    for (const json of [false, true]) {
      assert.equal((await doctor(failing(new Error(SENTINEL_ERROR_TEXT)), json)).code, EXIT.INTERNAL);
    }
  });

  test('every error code has a hint in text mode', async () => {
    for (const code of ALL_CODES) {
      const { text } = await doctor(failing(new BridgeError(code, 'x', {})), false);
      assert.match(text, /Hint/, code);
    }
  });
});

describe('doctor diagnostics for the secure USB transport', () => {
  test('route failures say that nothing was sent', async () => {
    for (const code of ['USB_NOT_CONNECTED', 'ROUTE_REJECTED', 'ROUTE_UNVERIFIED'] as const) {
      const { text } = await doctor(failing(new BridgeError(code, 'x', { check: 'synthetic-check' })), false);
      assert.match(text, /Nothing was sent/, code);
      assert.match(text, /check\s+synthetic-check/, code);
    }
  });

  test('a refused connection does not claim to tell a locked tablet from a disabled web interface', async () => {
    const { text } = await doctor(failing(new BridgeError('CONNECTION_REFUSED', 'x', { networkCode: 'ECONNREFUSED' })), false);
    assert.match(text, /switched off/);
    assert.match(text, /locked/);
    assert.match(text, /cannot be told apart/);
    assert.match(text, /1-3 minutes/);
    assert.match(text, /estimate from a single observation, not guaranteed/);
  });

  test('success reports a verified USB route with its timing, but no address or adapter name', async () => {
    const { text } = await doctor(fakeClient(async () => okResult()), false);
    assert.match(text, /USB route\s+verified \(direct USB link, 7 ms\)/);
    const { text: jsonText } = await doctor(fakeClient(async () => okResult()), true);
    assert.deepEqual(JSON.parse(jsonText).listing.routeCheck, { verified: true, durationMs: 7 });
    for (const t of [text, jsonText]) assert.doesNotMatch(t.replace(FAKE_TARGET, ''), /\d+\.\d+\.\d+\.\d+/);
  });
});

describe('doctor privacy-safe output', () => {
  test('text output shows counts and recognized fields only', async () => {
    const { text } = await doctor(fakeClient(async () => okResult()), false);
    assert.match(text, /Entries\s+3 \(folders 1, documents 2, other 0\)/);
    assert.match(text, /Other fields\s+1 unrecognized \(names withheld\)/);
    assert.match(text, /VissibleName/);
    assert.match(text, /Document names are not displayed or stored/);
    assertNoSentinels(text);
  });

  test('JSON output shows counts and recognized fields only', async () => {
    const { text } = await doctor(fakeClient(async () => okResult()), true);
    const payload = JSON.parse(text);
    assert.equal(payload.ok, true);
    assert.equal(payload.code, 'OK');
    assert.equal(payload.listing.entryCount, 3);
    assert.equal(payload.listing.unknownFieldCount, 1);
    assert.equal(payload.listing.contentTypeCheck, 'json');
    assert.ok(!('entries' in payload.listing), 'entry IDs must not be printed');
    assertNoSentinels(text);
  });

  test('a tolerated content type is flagged for the firmware notes', async () => {
    const { text } = await doctor(fakeClient(async () => okResult('tolerated-missing')), false);
    assert.match(text, /Content type tolerated \(tolerated-missing\)/);
    const plain = await doctor(fakeClient(async () => okResult('json')), false);
    assert.doesNotMatch(plain.text, /Content type tolerated/);
  });

  test('structure failures show recognized fields and an unknown count, never names', async () => {
    let structureError: unknown;
    try {
      validateListing([{ Type: 'DocumentType', VissibleName: SENTINEL_NAME, [SENTINEL_FIELD]: SENTINEL_NAME }]);
    } catch (err) {
      structureError = err;
    }
    assert.ok(structureError instanceof BridgeError);
    for (const json of [false, true]) {
      const { code, text } = await doctor(failing(structureError), json);
      assert.equal(code, EXIT.INVALID_RESPONSE);
      assert.ok(text.includes('unknownFieldCount'));
      assertNoSentinels(text);
    }
  });
});

describe('doctor generic handling of unexpected errors', () => {
  const thrownValues: unknown[] = [
    new Error(SENTINEL_ERROR_TEXT),
    new TypeError(`Cannot read ${SENTINEL_NAME}`),
    Object.assign(new Error('x'), { name: SENTINEL_ERROR_TEXT }),
    SENTINEL_ERROR_TEXT,
    { toString: () => SENTINEL_ERROR_TEXT },
    undefined,
  ];

  test('text mode prints only the fixed generic message', async () => {
    for (const thrown of thrownValues) {
      const { code, text } = await doctor(failing(thrown), false);
      assert.equal(code, EXIT.INTERNAL);
      assert.ok(text.includes(GENERIC_INTERNAL_MESSAGE));
      assertNoSentinels(text);
    }
  });

  test('JSON mode prints only the fixed generic message', async () => {
    for (const thrown of thrownValues) {
      const { code, text } = await doctor(failing(thrown), true);
      const payload = JSON.parse(text);
      assert.equal(code, EXIT.INTERNAL);
      assert.equal(payload.code, 'INTERNAL');
      assert.equal(payload.message, GENERIC_INTERNAL_MESSAGE);
      assertNoSentinels(text);
    }
  });
});

describe('command-line arguments', () => {
  function spyFactory(client: UsbWebClient = fakeClient(async () => okResult())) {
    const calls: ClientOptions[] = [];
    const factory: ClientFactory = (options) => {
      calls.push(options);
      return client;
    };
    return { factory, calls };
  }

  async function run(argv: string[], factory: ClientFactory) {
    const out: string[] = [];
    const err: string[] = [];
    const code = await main(argv, (l) => out.push(l), (l) => err.push(l), factory);
    return { code, out: out.join('\n'), err: err.join('\n') };
  }

  test('--help and -h print usage and exit 0 without creating a client', async () => {
    for (const argv of [['--help'], ['-h'], ['doctor', '--help']]) {
      const { factory, calls } = spyFactory();
      const r = await run(argv, factory);
      assert.equal(r.code, EXIT.OK);
      assert.match(r.out, /Usage:/);
      assert.equal(calls.length, 0);
    }
  });

  test('invalid arguments exit 1 with usage and never create a client', async () => {
    for (const argv of [
      [],
      ['frobnicate'],
      ['doctor', 'extra'],
      ['doctor', '--show-names'],
      ['doctor', '--verbose'],
      ['doctor', '--host', '127.0.0.1'],
      ['doctor', '--port', '8080'],
      ['doctor', '--url', 'http://example.invalid/'],
      ['doctor', '--timeout'],
      ['doctor', '--timeout', 'abc'],
      ['doctor', '--timeout', '999'],
      ['doctor', '--timeout', '30001'],
      ['doctor', '--timeout', '1500.5'],
      ['doctor', '--timeout', '-5000'],
      ['DOCTOR'],
    ]) {
      const { factory, calls } = spyFactory();
      const r = await run(argv, factory);
      assert.equal(r.code, EXIT.INTERNAL, argv.join(' '));
      assert.ok(r.err.length > 0, argv.join(' '));
      assert.equal(calls.length, 0, argv.join(' '));
    }
  });

  test('doctor passes the timeout to the client factory', async () => {
    const plain = spyFactory();
    assert.equal((await run(['doctor'], plain.factory)).code, EXIT.OK);
    assert.deepEqual(plain.calls, [{ timeoutMs: undefined }]);

    const timed = spyFactory();
    const r = await run(['doctor', '--timeout', '2000', '--json'], timed.factory);
    assert.equal(r.code, EXIT.OK);
    assert.deepEqual(timed.calls, [{ timeoutMs: 2000 }]);
    assert.equal(JSON.parse(r.out).ok, true);
  });

  test('a failing client factory gives the generic message and exit 1', async () => {
    const factory: ClientFactory = () => { throw new Error(SENTINEL_ERROR_TEXT); };
    const r = await run(['doctor'], factory);
    assert.equal(r.code, EXIT.INTERNAL);
    assert.ok(r.err.includes(GENERIC_INTERNAL_MESSAGE));
    assertNoSentinels(r.out + r.err);
  });
});

describe('production isolation of the command line', () => {
  const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
  const bridgeSource = read('../../src/cli/bridge.ts');
  const doctorSource = read('../../src/cli/doctor.ts');

  test('the default client factory is the production client', () => {
    assert.equal(DEFAULT_CLIENT_FACTORY, createUsbWebClient);
    // Constructing a client makes no request.
    assert.equal(DEFAULT_CLIENT_FACTORY({}).target, 'http://10.11.99.1/documents/');
  });

  test('CLI sources never reference test-only network mechanisms', () => {
    for (const [name, source] of [['bridge.ts', bridgeSource], ['doctor.ts', doctorSource]] as const) {
      for (const forbidden of ['createLoopbackTestPolicy', 'createClientForPolicy', 'NODE_TEST_CONTEXT', '127.0.0.1', 'mockTablet']) {
        assert.ok(!source.includes(forbidden), `${name} references ${forbidden}`);
      }
    }
  });

  test('the entry point calls main() with the command-line arguments only', () => {
    const calls = bridgeSource.match(/\bmain\(/g) ?? [];
    // One definition ("async function main(") and one call in the entry block.
    assert.equal(calls.length, 2);
    assert.match(bridgeSource, /await main\(process\.argv\.slice\(2\)\);/);
  });

  test('the CLI accepts no option that could change the host, port or path', () => {
    const optionNames = [...bridgeSource.matchAll(/^\s{8}(\w+): \{ type:/gm)].map((m) => m[1]).sort();
    assert.deepEqual(optionNames, ['help', 'json', 'timeout']);
  });
});
