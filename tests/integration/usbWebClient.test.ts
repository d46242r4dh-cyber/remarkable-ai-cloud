// USB web client against the in-process loopback mock tablet (127.0.0.1 only).
// SYNTHETIC data only. No real tablet is contacted: every client here is built
// from createLoopbackTestPolicy(), never from createUsbWebClient().

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkContentType,
  classifyNetworkError,
  createClientForPolicy,
  mediaType,
  safeNetworkCode,
} from '../../src/device/usbWebClient.ts';
import { createLoopbackTestPolicy } from '../../src/safety/networkGuard.ts';
import { BridgeError } from '../../src/errors.ts';
import {
  SENTINEL_ERROR_TEXT,
  SENTINEL_FIELD,
  SENTINEL_NAME,
  syntheticListing,
  syntheticListingWithUnknownField,
} from '../fixtures/synthetic.ts';
import {
  chunked,
  closedLoopbackPort,
  json,
  noOpenServers,
  raw,
  redirect,
  silent,
  stallAfterHeaders,
  startMockTablet,
  withMockTablet,
} from '../helpers/mockTablet.ts';

// Symbols under which Node keeps its internal fetch dispatcher. The transport no
// longer uses fetch, so anything planted there must have no effect (L13 resolved).
const DISPATCHER = Symbol.for('undici.globalDispatcher.2');
const LEGACY_DISPATCHER = Symbol.for('undici.globalDispatcher.1');

async function expectCode(promise: Promise<unknown>, code: string): Promise<BridgeError> {
  let caught: unknown;
  await assert.rejects(promise, (err: unknown) => {
    caught = err;
    return err instanceof BridgeError && err.code === code;
  });
  return caught as BridgeError;
}

function assertNoSentinels(value: unknown): void {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  for (const sentinel of [SENTINEL_NAME, SENTINEL_FIELD, SENTINEL_ERROR_TEXT]) {
    assert.ok(!text.includes(sentinel), `output leaked ${sentinel}`);
  }
}

function errorText(err: BridgeError): string {
  return `${err.message} ${JSON.stringify(err.details)}`;
}

after(() => {
  assert.ok(noOpenServers(), 'a mock server was left open');
});

describe('valid listings', { timeout: 20_000 }, () => {
  test('returns counts for a synthetic listing', async () => {
    await withMockTablet(json(syntheticListing()), async (mock) => {
      const result = await mock.client().listRoot();
      assert.equal(result.status, 200);
      assert.deepEqual(
        { entryCount: result.summary.entryCount, folders: result.summary.folders, documents: result.summary.documents },
        { entryCount: 3, folders: 1, documents: 2 },
      );
      assert.equal(result.contentType, 'application/json');
      assert.equal(result.contentTypeCheck, 'json');
      assert.ok(result.bytes > 0);
      assert.equal(result.target, `http://127.0.0.1:${mock.port}/documents/`);
      assertNoSentinels(result);
    });
  });

  test('tolerates unknown fields and withholds their names', async () => {
    await withMockTablet(json(syntheticListingWithUnknownField()), async (mock) => {
      const result = await mock.client().listRoot();
      assert.equal(result.summary.entryCount, 3);
      assert.equal(result.summary.unknownFieldCount, 1);
      assert.ok(!result.summary.fieldNames.includes(SENTINEL_FIELD));
      assertNoSentinels(result);
    });
  });

  test('accepts an empty listing', async () => {
    await withMockTablet(json([]), async (mock) => {
      assert.equal((await mock.client().listRoot()).summary.entryCount, 0);
    });
  });
});

describe('exact permitted request', { timeout: 20_000 }, () => {
  test('sends exactly one GET /documents/ asking for JSON, per call', async () => {
    await withMockTablet(json([]), async (mock) => {
      const client = mock.client();
      await client.listRoot();
      await client.listRoot();
      assert.deepEqual(mock.requests, [
        { method: 'GET', url: '/documents/', accept: 'application/json' },
        { method: 'GET', url: '/documents/', accept: 'application/json' },
      ]);
    });
  });

  test('the client surface offers listRoot only', async () => {
    await withMockTablet(json([]), async (mock) => {
      const client = mock.client();
      assert.deepEqual(Object.keys(client).sort(), ['listRoot', 'target']);
      assert.ok(Object.isFrozen(client));
    });
  });

  test('every call uses a fresh connection that is closed afterwards (no reuse)', async () => {
    await withMockTablet(json([]), async (mock) => {
      const client = mock.client();
      await client.listRoot();
      await client.listRoot();
      assert.equal(mock.connectionsSeen(), 2);
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(mock.openSockets(), 0, 'a connection was kept open');
    });
  });

  test('the connection is bound to the verified source address and asks the server to close', async () => {
    const seen: { remote?: string; connection?: string } = {};
    await withMockTablet((req, res) => {
      seen.remote = req.socket.remoteAddress;
      seen.connection = req.headers.connection;
      json([])(req, res);
    }, async (mock) => {
      const policy = createLoopbackTestPolicy(mock.port, { verifyRoute: async () => ({ localAddress: '127.0.0.2' }) });
      await createClientForPolicy(policy).listRoot();
      assert.equal(seen.remote, '127.0.0.2');
      assert.equal(seen.connection, 'close');
    });
  });
});

describe('HTTP errors', { timeout: 20_000 }, () => {
  for (const status of [400, 403, 404, 500, 503]) {
    test(`HTTP ${status} gives HTTP_ERROR without echoing the body`, async () => {
      await withMockTablet(json({ error: SENTINEL_NAME }, status), async (mock) => {
        const err = await expectCode(mock.client().listRoot(), 'HTTP_ERROR');
        assert.equal(err.details.status, status);
        assertNoSentinels(errorText(err));
      });
    });
  }
});

describe('malformed and invalid responses', { timeout: 20_000 }, () => {
  test('malformed JSON gives MALFORMED_JSON without echoing the body', async () => {
    const body = `[{"VissibleName":"${SENTINEL_NAME}"`;
    await withMockTablet(raw(body, { 'content-type': 'application/json' }), async (mock) => {
      const err = await expectCode(mock.client().listRoot(), 'MALFORMED_JSON');
      assertNoSentinels(errorText(err));
    });
  });

  test('an empty body gives MALFORMED_JSON', async () => {
    await withMockTablet(raw('', { 'content-type': 'application/json' }), async (mock) => {
      await expectCode(mock.client().listRoot(), 'MALFORMED_JSON');
    });
  });

  test('a non-array top level gives UNEXPECTED_STRUCTURE', async () => {
    await withMockTablet(json({ [SENTINEL_NAME]: [] }), async (mock) => {
      const err = await expectCode(mock.client().listRoot(), 'UNEXPECTED_STRUCTURE');
      assertNoSentinels(errorText(err));
    });
  });

  test('entries without an ID give UNEXPECTED_STRUCTURE without names', async () => {
    const data = [{ Type: 'DocumentType', VissibleName: SENTINEL_NAME, [SENTINEL_FIELD]: 1 }];
    await withMockTablet(json(data), async (mock) => {
      const err = await expectCode(mock.client().listRoot(), 'UNEXPECTED_STRUCTURE');
      assert.equal(err.details.invalidEntries, 1);
      assert.equal(err.details.unknownFieldCount, 1);
      assertNoSentinels(errorText(err));
    });
  });
});

describe('content-type validation', { timeout: 20_000 }, () => {
  const body = JSON.stringify(syntheticListing());

  for (const [header, expected] of [
    ['application/json', 'json'],
    ['application/json; charset=utf-8', 'json'],
    ['Application/JSON', 'json'],
    ['text/json', 'json'],
    ['application/vnd.synthetic+json', 'json'],
    ['text/plain', 'tolerated-text-plain'],
    ['text/plain; charset=utf-8', 'tolerated-text-plain'],
  ] as const) {
    test(`"${header}" is accepted as ${expected}`, async () => {
      await withMockTablet(raw(body, { 'content-type': header }), async (mock) => {
        assert.equal((await mock.client().listRoot()).contentTypeCheck, expected);
      });
    });
  }

  test('a missing Content-Type is tolerated, but the body must still be JSON', async () => {
    await withMockTablet(raw(body), async (mock) => {
      const result = await mock.client().listRoot();
      assert.equal(result.contentType, null);
      assert.equal(result.contentTypeCheck, 'tolerated-missing');
    });
    await withMockTablet(raw('not json'), async (mock) => {
      await expectCode(mock.client().listRoot(), 'MALFORMED_JSON');
    });
  });

  for (const header of ['text/html', 'text/html; charset=utf-8', 'application/octet-stream', 'application/xml', 'json', 'text/']) {
    test(`"${header}" is rejected before the body is used`, async () => {
      await withMockTablet(raw(body, { 'content-type': header }), async (mock) => {
        const err = await expectCode(mock.client().listRoot(), 'UNEXPECTED_CONTENT_TYPE');
        assert.equal(typeof err.details.contentType, 'string');
      });
    });
  }

  test('mediaType normalizes and sanitizes header values', () => {
    assert.equal(mediaType(null), null);
    assert.equal(mediaType(''), null);
    assert.equal(mediaType('  ; charset=utf-8'), null);
    assert.equal(mediaType('Application/JSON; charset=UTF-8'), 'application/json');
    assert.equal(mediaType('json'), 'invalid');
    assert.equal(mediaType('text/html <script>'), 'invalid');
    assert.equal(mediaType(`text/${'x'.repeat(200)}`), 'invalid');
  });

  test('checkContentType classifies media types', () => {
    assert.equal(checkContentType('application/json'), 'json');
    assert.equal(checkContentType(null), 'tolerated-missing');
    assert.equal(checkContentType('text/plain'), 'tolerated-text-plain');
    assert.throws(() => checkContentType('invalid'), (e: unknown) => e instanceof BridgeError && e.code === 'UNEXPECTED_CONTENT_TYPE');
    assert.throws(() => checkContentType('application/jsonx'), (e: unknown) => e instanceof BridgeError && e.code === 'UNEXPECTED_CONTENT_TYPE');
  });
});

describe('timeouts', { timeout: 20_000 }, () => {
  test('a server that never answers gives TIMEOUT within the limit', async () => {
    await withMockTablet(silent, async (mock) => {
      const started = performance.now();
      const err = await expectCode(mock.client({ timeoutMs: 300 }).listRoot(), 'TIMEOUT');
      const elapsed = performance.now() - started;
      assert.equal(err.details.timeoutMs, 300);
      assert.ok(elapsed < 3000, `took ${Math.round(elapsed)} ms`);
    });
  });

  test('a body that stalls after the headers gives TIMEOUT', async () => {
    await withMockTablet(stallAfterHeaders, async (mock) => {
      await expectCode(mock.client({ timeoutMs: 300 }).listRoot(), 'TIMEOUT');
    });
  });

  test('timeout and size options are range-checked', async () => {
    await withMockTablet(json([]), async (mock) => {
      for (const timeoutMs of [0, 99, 60_001, 1.5, Number.NaN]) {
        assert.throws(() => mock.client({ timeoutMs }), RangeError);
      }
      for (const maxBytes of [0, 50 * 1024 * 1024 + 1, 2.5]) {
        assert.throws(() => mock.client({ maxBytes }), RangeError);
      }
    });
  });
});

describe('oversized responses', { timeout: 20_000 }, () => {
  test('a declared Content-Length over the limit gives TOO_LARGE', async () => {
    await withMockTablet(raw(Buffer.alloc(2048, 0x20), { 'content-type': 'application/json' }), async (mock) => {
      const err = await expectCode(mock.client({ maxBytes: 1024 }).listRoot(), 'TOO_LARGE');
      assert.equal(err.details.maxBytes, 1024);
    });
  });

  test('an excessive declared Content-Length is rejected at once, before the body arrives', async () => {
    // Declares 4 KiB but sends only 10 bytes and then stalls: only the header
    // pre-check can give TOO_LARGE here; without it the request would time out.
    await withMockTablet((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': 4096 });
      res.write('[         ');
    }, async (mock) => {
      const t0 = performance.now();
      const err = await expectCode(mock.client({ maxBytes: 1024, timeoutMs: 3000 }).listRoot(), 'TOO_LARGE');
      assert.equal(err.details.maxBytes, 1024);
      const elapsed = performance.now() - t0;
      assert.ok(elapsed < 1500, `took ${Math.round(elapsed)} ms: the declared size was not checked first`);
    });
  });

  test('a streamed body over the limit is aborted with TOO_LARGE', async () => {
    await withMockTablet(chunked(8, 512), async (mock) => {
      await expectCode(mock.client({ maxBytes: 1024 }).listRoot(), 'TOO_LARGE');
    });
  });

  test('a body exactly at the limit is accepted', async () => {
    const text = '[]'.padEnd(1024, ' ');
    await withMockTablet(raw(text, { 'content-type': 'application/json' }), async (mock) => {
      const result = await mock.client({ maxBytes: 1024 }).listRoot();
      assert.equal(result.bytes, 1024);
    });
  });
});

describe('connection refusal', { timeout: 20_000 }, () => {
  test('a closed port gives CONNECTION_REFUSED with a safe network code', async () => {
    const port = await closedLoopbackPort();
    const client = createClientForPolicy(createLoopbackTestPolicy(port), { timeoutMs: 5000 });
    const err = await expectCode(client.listRoot(), 'CONNECTION_REFUSED');
    assert.equal(err.details.networkCode, 'ECONNREFUSED');
  });
});

describe('redirect rejection', { timeout: 20_000 }, () => {
  for (const status of [301, 302, 303, 307, 308]) {
    test(`HTTP ${status} is rejected and never followed`, async () => {
      await withMockTablet(redirect(status, 'http://example.invalid/documents/'), async (mock) => {
        const err = await expectCode(mock.client().listRoot(), 'REDIRECT_REJECTED');
        assert.equal(err.details.status, status);
        assert.equal(mock.requests.length, 1);
      });
    });
  }

  test('a redirect back to the same permitted path is still not followed', async () => {
    await withMockTablet((req, res) => redirect(302, `http://${req.headers.host}/documents/`)(req, res), async (mock) => {
      await expectCode(mock.client().listRoot(), 'REDIRECT_REJECTED');
      assert.equal(mock.requests.length, 1);
    });
  });
});

describe('proxy rejection happens before any network access', { timeout: 20_000 }, () => {
  test('NODE_USE_ENV_PROXY blocks the request before a connection opens', async () => {
    await withMockTablet(json([]), async (mock) => {
      const saved = process.env.NODE_USE_ENV_PROXY;
      process.env.NODE_USE_ENV_PROXY = '1';
      try {
        await expectCode(mock.client().listRoot(), 'POLICY_VIOLATION');
      } finally {
        if (saved === undefined) delete process.env.NODE_USE_ENV_PROXY;
        else process.env.NODE_USE_ENV_PROXY = saved;
      }
      assert.equal(mock.requests.length, 0);
      assert.equal(mock.connectionsSeen(), 0);
    });
  });

  test('--use-env-proxy in NODE_OPTIONS blocks the request before a connection opens', async () => {
    await withMockTablet(json([]), async (mock) => {
      const saved = process.env.NODE_OPTIONS;
      process.env.NODE_OPTIONS = '--use-env-proxy';
      try {
        await expectCode(mock.client().listRoot(), 'POLICY_VIOLATION');
      } finally {
        if (saved === undefined) delete process.env.NODE_OPTIONS;
        else process.env.NODE_OPTIONS = saved;
      }
      assert.equal(mock.connectionsSeen(), 0);
    });
  });

  for (const key of [DISPATCHER, LEGACY_DISPATCHER]) {
    test(`a proxy object planted in ${String(key)} has no effect: the request goes directly to the target`, async () => {
      await withMockTablet(json([]), async (mock) => {
        const store = globalThis as unknown as Record<symbol, unknown>;
        const hadOwn = Object.hasOwn(store, key);
        const saved = store[key];
        let used = 0;
        store[key] = { dispatch: () => { used++; return true; } };
        try {
          await mock.client().listRoot();
        } finally {
          if (hadOwn) store[key] = saved;
          else delete store[key];
        }
        assert.equal(used, 0, 'the planted dispatcher was used');
        assert.equal(mock.requests.length, 1);
      });
    });
  }
});

describe('generic handling of unexpected network errors', { timeout: 20_000 }, () => {
  test('known system codes are kept; free text is replaced by "unknown"', () => {
    const refused = Object.assign(new Error(SENTINEL_ERROR_TEXT), { code: 'ECONNREFUSED' });
    assert.equal(classifyNetworkError(refused, 5000).code, 'CONNECTION_REFUSED');
    assert.equal(classifyNetworkError(refused, 5000).details.networkCode, 'ECONNREFUSED');
    assertNoSentinels(errorText(classifyNetworkError(refused, 5000)));
    for (const code of ['EADDRNOTAVAIL', 'ENETUNREACH', 'EHOSTUNREACH']) {
      assert.equal(classifyNetworkError(Object.assign(new Error('x'), { code }), 5000).code, 'USB_CONNECTION_LOST');
    }
    assert.equal(classifyNetworkError(Object.assign(new Error('x'), { code: 'ECONNRESET' }), 5000).code, 'UNAVAILABLE');

    for (const code of [SENTINEL_ERROR_TEXT, 'has spaces', 'lowercase', '', 'A'.repeat(41), 42]) {
      const err = Object.assign(new Error(SENTINEL_ERROR_TEXT), { cause: { code } });
      const classified = classifyNetworkError(err, 5000);
      assert.equal(classified.code, 'UNAVAILABLE');
      assert.equal(classified.details.networkCode, 'unknown');
      assertNoSentinels(errorText(classified));
    }
    assert.equal(safeNetworkCode(null), undefined);
    assert.equal(safeNetworkCode('ECONNREFUSED'), undefined);
  });

  test('timeouts and aborts map to TIMEOUT; BridgeErrors pass through unchanged', () => {
    assert.equal(classifyNetworkError(new DOMException(SENTINEL_ERROR_TEXT, 'TimeoutError'), 300).code, 'TIMEOUT');
    assert.equal(classifyNetworkError(new DOMException(SENTINEL_ERROR_TEXT, 'AbortError'), 300).code, 'TIMEOUT');
    const original = new BridgeError('TOO_LARGE', 'x', {});
    assert.equal(classifyNetworkError(original, 300), original);
    assertNoSentinels(errorText(classifyNetworkError(new DOMException(SENTINEL_ERROR_TEXT, 'TimeoutError'), 300)));
  });
});

describe('mock server and connection cleanup', { timeout: 20_000 }, () => {
  test('closing the mock tablet leaves no server and no open sockets', async () => {
    const mock = await startMockTablet(json(syntheticListing()));
    await mock.client().listRoot();
    await mock.close();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(mock.server.listening, false);
    assert.equal(mock.openSockets(), 0);
    assert.ok(noOpenServers());
  });

  test('cleanup also runs after a failed request and a timed-out request', async () => {
    const failing = await startMockTablet(json({ x: 1 }, 500));
    await expectCode(failing.client().listRoot(), 'HTTP_ERROR');
    await failing.close();
    const stalled = await startMockTablet(silent);
    await expectCode(stalled.client({ timeoutMs: 200 }).listRoot(), 'TIMEOUT');
    await stalled.close();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(failing.openSockets() + stalled.openSockets(), 0);
    assert.ok(noOpenServers());
  });

  test('close() is safe to call twice', async () => {
    const mock = await startMockTablet(json([]));
    await mock.close();
    await mock.close();
    assert.ok(noOpenServers());
  });
});
