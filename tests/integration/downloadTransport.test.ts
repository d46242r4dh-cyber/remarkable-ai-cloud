// Stage 1C-5: streaming PDF download through the real client request path,
// against loopback mock servers only (synthetic bytes; route verification is a
// test stand-in). Covers grant enforcement, response validation, phase
// timeouts, cancellation, backpressure and cleanup.

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  DOWNLOAD_DEFAULT_MAX_BYTES,
  DOWNLOAD_FIRST_BYTE_TIMEOUT_MS,
  DOWNLOAD_IDLE_TIMEOUT_MS,
  DOWNLOAD_MAX_MAX_BYTES,
  DOWNLOAD_TRANSFER_TIMEOUT_MS,
  createClientForPolicy,
  createUsbWebClient,
  downloadAccessFor,
  downloadLimits,
} from '../../src/device/usbWebClient.ts';
import type { DownloadLimits, DownloadSink, UsbWebClient } from '../../src/device/usbWebClient.ts';
import {
  createExperimentPolicy,
  createLoopbackExperimentPolicy,
  createLoopbackTestPolicy,
  experimentBudgetRemaining,
} from '../../src/safety/networkGuard.ts';
import type { LoopbackTestHooks, NetworkPolicy } from '../../src/safety/networkGuard.ts';
import { closeCommandContext, commandRequestsUsed, createCommandContext } from '../../src/device/commandContext.ts';
import type { CommandContext } from '../../src/device/commandContext.ts';
import { issueDownloadGrant } from '../../src/device/downloadGrant.ts';
import { parseDocumentId } from '../../src/device/identifiers.ts';
import { BridgeError, abortError } from '../../src/errors.ts';
import { closedLoopbackPort, json, noOpenServers, raw, redirect, silent, withMockTablet } from '../helpers/mockTablet.ts';
import type { MockTablet } from '../helpers/mockTablet.ts';
import { pdfHandler, syntheticPdf } from '../fixtures/syntheticPdf.ts';

after(() => assert.ok(noOpenServers(), 'a mock server was left open'));

const ID_TEXT = '00000000-0000-4000-8000-000000000001';
const ID = parseDocumentId(ID_TEXT);
const OTHER = parseDocumentId('00000000-0000-4000-8000-000000000002');
const PDF = syntheticPdf({ padBytes: 200 * 1024 });
const DOWNLOAD_PATH = `/download/${ID_TEXT}/placeholder`;

interface MemorySink extends DownloadSink {
  readonly chunks: Uint8Array[];
  bytes(): Buffer;
  maxInFlight: number;
  writes: number;
}

function memorySink(options: { delayMs?: number; failAt?: number; failWith?: unknown } = {}): MemorySink {
  let inFlight = 0;
  const sink: MemorySink = {
    chunks: [],
    maxInFlight: 0,
    writes: 0,
    bytes: () => Buffer.concat(sink.chunks),
    async write(chunk: Uint8Array) {
      inFlight++;
      sink.maxInFlight = Math.max(sink.maxInFlight, inFlight);
      sink.writes++;
      try {
        if (options.delayMs !== undefined) await new Promise((r) => setTimeout(r, options.delayMs));
        if (options.failAt !== undefined && sink.writes >= options.failAt) {
          throw options.failWith ?? new BridgeError('STORAGE_ERROR', 'Storage operation failed (write)', { phase: 'write' });
        }
        sink.chunks.push(Uint8Array.from(chunk)); // copy: the transport may reuse nothing, but be safe
      } finally {
        inFlight--;
      }
    },
  };
  return sink;
}

interface Setup {
  policy: NetworkPolicy;
  client: UsbWebClient;
  routeChecks: () => number;
}

function downloadClient(port: number, budget = 5, hooks: LoopbackTestHooks = {}): Setup {
  let routeChecks = 0;
  const verify = hooks.verifyRoute ?? (async () => ({ localAddress: '127.0.0.1' }));
  const policy = createLoopbackExperimentPolicy(port, 'pdf-download', budget, {
    ...hooks,
    verifyRoute: async (signal) => { routeChecks++; return verify(signal); },
  });
  return { policy, client: createClientForPolicy(policy), routeChecks: () => routeChecks };
}

function code(expected: string, extra: (err: BridgeError) => boolean = () => true) {
  return (err: unknown) => {
    assert.ok(err instanceof BridgeError, `expected BridgeError, got ${String(err)}`);
    assert.equal(err.code, expected, `${err.code}: ${err.message}`);
    assert.ok(extra(err), `details ${JSON.stringify(err.details)}`);
    return true;
  };
}

async function run(
  mock: MockTablet,
  options: { ctx?: CommandContext; sink?: DownloadSink; limits?: DownloadLimits; budget?: number; hooks?: LoopbackTestHooks } = {},
) {
  const setup = downloadClient(mock.port, options.budget ?? 5, options.hooks);
  const ctx = options.ctx ?? createCommandContext();
  const sink = options.sink ?? memorySink();
  const grant = issueDownloadGrant(ctx, ID);
  const pending = downloadAccessFor(setup.client).download(ctx, grant, ID, sink, options.limits ?? {});
  return { setup, ctx, sink, grant, pending };
}

/** Waits until the mock has released every socket (cleanup proof). */
async function socketsReleased(mock: MockTablet): Promise<void> {
  const t0 = performance.now();
  while (mock.openSockets() > 0) {
    if (performance.now() - t0 > 3000) assert.fail('a socket was left open');
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('limits', () => {
  test('approved defaults; callers may only lower them', () => {
    assert.equal(DOWNLOAD_DEFAULT_MAX_BYTES, 64 * 1024 * 1024);
    assert.equal(DOWNLOAD_MAX_MAX_BYTES, 256 * 1024 * 1024);
    assert.equal(DOWNLOAD_FIRST_BYTE_TIMEOUT_MS, 30_000);
    assert.equal(DOWNLOAD_IDLE_TIMEOUT_MS, 15_000);
    assert.equal(DOWNLOAD_TRANSFER_TIMEOUT_MS, 120_000);
    assert.deepEqual({ ...downloadLimits() }, { maxBytes: 64 * 1024 * 1024, firstByteTimeoutMs: 30_000, idleTimeoutMs: 15_000, transferTimeoutMs: 120_000 });
    assert.equal(downloadLimits({ maxBytes: 256 * 1024 * 1024 }).maxBytes, 256 * 1024 * 1024);
    for (const limits of [
      { maxBytes: 256 * 1024 * 1024 + 1 }, { maxBytes: 0 }, { firstByteTimeoutMs: 30_001 }, { idleTimeoutMs: 15_001 },
      { transferTimeoutMs: 120_001 }, { idleTimeoutMs: 99 },
    ]) {
      assert.throws(() => downloadLimits(limits), RangeError, JSON.stringify(limits));
    }
  });
});

describe('download access', () => {
  test('the production client has no download access and its surface is unchanged', () => {
    const client = createUsbWebClient();
    assert.deepEqual(Object.keys(client).sort(), ['listRoot', 'target']);
    assert.throws(() => downloadAccessFor(client), code('POLICY_VIOLATION', (e) => e.details.reason === 'downloads not permitted by this policy'));
  });

  test('clients whose policy lacks the download template have no download access', async () => {
    const port = await closedLoopbackPort();
    assert.throws(() => downloadAccessFor(createClientForPolicy(createLoopbackTestPolicy(port))), code('POLICY_VIOLATION'));
    const nested = createClientForPolicy(createLoopbackExperimentPolicy(port, 'nested-listing-trailing-slash', 1));
    assert.throws(() => downloadAccessFor(nested), code('POLICY_VIOLATION'));
    assert.throws(() => downloadAccessFor({ target: 'x', listRoot: async () => { throw new Error('x'); } } as unknown as UsbWebClient), code('POLICY_VIOLATION'));
  });

  test('physical download experiments are refused in this stage, before any request', async () => {
    // Stage 1C-6: physical experiment policies are sequence-bound (controlled change).
    const policy = createExperimentPolicy('pdf-download', [{ template: 'listRoot', id: null }, { template: 'downloadPdfCandidate', id: ID }, { template: 'listRoot', id: null }]);
    const client = createClientForPolicy(policy);
    const ctx = createCommandContext();
    await assert.rejects(
      downloadAccessFor(client).download(ctx, issueDownloadGrant(ctx, ID), ID, memorySink()),
      code('POLICY_VIOLATION', (e) => e.details.reason === 'physical downloads are not enabled in this stage'),
    );
    assert.equal(experimentBudgetRemaining(policy), 3, 'no budget consumed');
    assert.equal(commandRequestsUsed(ctx), 0);
  });
});

describe('grant enforcement (no request without a valid grant)', () => {
  test('invalid, foreign, other-document, used and closed-context grants are refused before any request', async () => {
    await withMockTablet(pdfHandler(PDF), async (mock) => {
      const { client, policy, routeChecks } = downloadClient(mock.port, 5);
      const access = downloadAccessFor(client);
      const ctx = createCommandContext();
      const other = createCommandContext();
      const fake = Object.freeze(Object.create(null)) as never;
      await assert.rejects(access.download(ctx, fake, ID, memorySink()), code('SELECTION_REFUSED', (e) => e.details.reason === 'invalid download grant'));
      await assert.rejects(access.download(ctx, issueDownloadGrant(other, ID), ID, memorySink()), code('SELECTION_REFUSED', (e) => e.details.reason === 'download grant belongs to another command'));
      await assert.rejects(access.download(ctx, issueDownloadGrant(ctx, OTHER), ID, memorySink()), code('SELECTION_REFUSED', (e) => e.details.reason === 'download grant is for another document'));
      const closing = createCommandContext();
      const grant = issueDownloadGrant(closing, ID);
      closeCommandContext(closing);
      await assert.rejects(access.download(closing, grant, ID, memorySink()), code('SELECTION_REFUSED', (e) => e.details.reason === 'command context closed'));
      const cancelled = new AbortController();
      const cctx = createCommandContext({ signal: cancelled.signal });
      const cgrant = issueDownloadGrant(cctx, ID);
      cancelled.abort();
      await assert.rejects(access.download(cctx, cgrant, ID, memorySink()), code('CANCELLED'));
      assert.equal(mock.connectionsSeen(), 0);
      assert.equal(routeChecks(), 0);
      assert.equal(experimentBudgetRemaining(policy), 5);
      assert.equal(commandRequestsUsed(ctx), 0);
    });
  });

  test('a grant is single use: consumed by the attempt, even when the attempt fails', async () => {
    const port = await closedLoopbackPort();
    const { client, policy } = downloadClient(port, 5);
    const access = downloadAccessFor(client);
    const ctx = createCommandContext();
    const grant = issueDownloadGrant(ctx, ID);
    await assert.rejects(access.download(ctx, grant, ID, memorySink()), code('CONNECTION_REFUSED'));
    await assert.rejects(access.download(ctx, grant, ID, memorySink()), code('SELECTION_REFUSED', (e) => e.details.reason === 'download grant already used'));
    assert.equal(experimentBudgetRemaining(policy), 4, 'one request authorized');
    assert.equal(commandRequestsUsed(ctx), 1, 'one command request counted');
  });

  test('the grant is consumed even if the command request limit refuses the request', async () => {
    await withMockTablet(pdfHandler(PDF), async (mock) => {
      const { client } = downloadClient(mock.port, 5);
      const ctx = createCommandContext({ maxRequests: 1 });
      const access = downloadAccessFor(client);
      await access.download(ctx, issueDownloadGrant(ctx, ID), ID, memorySink());
      await assert.rejects(access.download(ctx, issueDownloadGrant(ctx, ID), ID, memorySink()), code('DISCOVERY_LIMIT'));
      assert.equal(mock.requests.length, 1);
    });
  });

  test('an exhausted experiment budget refuses the request after the grant is consumed', async () => {
    await withMockTablet(pdfHandler(PDF), async (mock) => {
      const { client, policy } = downloadClient(mock.port, 1);
      const access = downloadAccessFor(client);
      const ctx = createCommandContext();
      await access.download(ctx, issueDownloadGrant(ctx, ID), ID, memorySink());
      const grant = issueDownloadGrant(ctx, ID);
      await assert.rejects(access.download(ctx, grant, ID, memorySink()), code('POLICY_VIOLATION', (e) => /budget exhausted/.test(e.message)));
      await assert.rejects(access.download(ctx, grant, ID, memorySink()), code('SELECTION_REFUSED'));
      assert.equal(experimentBudgetRemaining(policy), 0);
      assert.equal(mock.requests.length, 1);
    });
  });
});

describe('successful streaming', () => {
  test('streams the exact bytes with one GET to the granted document; request headers are fixed', async () => {
    await withMockTablet(pdfHandler(PDF, { chunks: 7 }), async (mock) => {
      const { pending, sink, ctx, setup } = await run(mock);
      const result = await pending;
      assert.equal(result.status, 200);
      assert.equal(result.bytes, PDF.byteLength);
      assert.equal(result.declaredLength, PDF.byteLength);
      assert.equal(result.contentType, 'application/pdf');
      assert.ok(result.firstByteMs >= 0 && result.durationMs >= result.firstByteMs);
      assert.ok(Object.isFrozen(result));
      const received = (sink as MemorySink).bytes();
      assert.equal(createHash('sha256').update(received).digest('hex'), createHash('sha256').update(PDF).digest('hex'));
      assert.deepEqual(mock.requests, [{ method: 'GET', url: DOWNLOAD_PATH, accept: 'application/pdf' }]);
      assert.equal(setup.routeChecks(), 1, 'route verified before the request');
      assert.equal(commandRequestsUsed(ctx), 1);
      await socketsReleased(mock);
    });
  });

  test('backpressure: one chunk at a time even with a slow sink (bounded memory)', async () => {
    await withMockTablet(pdfHandler(PDF, { chunks: 20 }), async (mock) => {
      const sink = memorySink({ delayMs: 5 });
      const { pending } = await run(mock, { sink });
      await pending;
      assert.equal(sink.maxInFlight, 1);
      assert.ok(sink.writes > 1);
      assert.equal(sink.bytes().byteLength, PDF.byteLength);
    });
  });

  test('accept-encoding identity is requested; an explicit identity encoding is accepted', async () => {
    let acceptEncoding: string | undefined;
    const handler = (req: IncomingMessage, res: ServerResponse) => {
      acceptEncoding = req.headers['accept-encoding'] as string | undefined;
      pdfHandler(PDF, { headers: { 'content-encoding': 'identity' } })(req, res);
    };
    await withMockTablet(handler, async (mock) => {
      const { pending } = await run(mock);
      await pending;
      assert.equal(acceptEncoding, 'identity');
    });
  });

  test('a slow sink does not count as network idleness (idle timer paused during writes)', async () => {
    await withMockTablet(pdfHandler(PDF, { chunks: 3 }), async (mock) => {
      const sink = memorySink({ delayMs: 250 });
      const { pending } = await run(mock, { sink, limits: { idleTimeoutMs: 150 } });
      const result = await pending;
      assert.equal(result.bytes, PDF.byteLength);
    });
  });
});

describe('response validation (decided before any body byte is accepted)', () => {
  const cases: [string, (req: IncomingMessage, res: ServerResponse) => void, string, ((e: BridgeError) => boolean)?][] = [
    ['redirect', redirect(302, '/elsewhere'), 'REDIRECT_REJECTED'],
    ['HTTP 404', raw('not found', { 'content-type': 'text/plain' }, 404), 'HTTP_ERROR'],
    ['HTTP 206 (only 200 is accepted)', pdfHandler(PDF, { status: 206 }), 'HTTP_ERROR'],
    ['HTML', raw(`<html>${'x'.repeat(200)}</html>`, { 'content-type': 'text/html' }), 'UNEXPECTED_CONTENT_TYPE'],
    ['JSON error', json({ error: 'synthetic' }), 'UNEXPECTED_CONTENT_TYPE'],
    ['missing content type', raw(PDF), 'UNEXPECTED_CONTENT_TYPE'],
    ['octet-stream', pdfHandler(PDF, { headers: { 'content-type': 'application/octet-stream' } }), 'UNEXPECTED_CONTENT_TYPE'],
    ['gzip encoding', pdfHandler(PDF, { headers: { 'content-encoding': 'gzip' } }), 'UNEXPECTED_CONTENT_TYPE', (e) => e.details.check === 'content-encoding'],
    ['br encoding', pdfHandler(PDF, { headers: { 'content-encoding': 'br' } }), 'UNEXPECTED_CONTENT_TYPE', (e) => e.details.check === 'content-encoding'],
  ];
  for (const [name, handler, expected, extra] of cases) {
    test(`${name} is refused (${expected}) and nothing reaches the sink`, async () => {
      await withMockTablet(handler, async (mock) => {
        const sink = memorySink();
        const { pending } = await run(mock, { sink });
        await assert.rejects(pending, code(expected, extra));
        assert.equal(sink.writes, 0);
        await socketsReleased(mock);
      });
    });
  }

  test('a missing Content-Length (chunked transfer) is refused', async () => {
    const handler = (_req: IncomingMessage, res: ServerResponse) => {
      res.writeHead(200, { 'content-type': 'application/pdf' });
      res.write(PDF.subarray(0, 100));
      res.end(PDF.subarray(100));
    };
    await withMockTablet(handler, async (mock) => {
      const sink = memorySink();
      const { pending } = await run(mock, { sink });
      await assert.rejects(pending, code('CONTENT_LENGTH_INVALID', (e) => e.details.reason === 'transfer-encoding present'));
      assert.equal(sink.writes, 0);
    });
  });

  test('a close-delimited response without Content-Length or Transfer-Encoding is refused', async () => {
    const handler = (_req: IncomingMessage, res: ServerResponse) => {
      res.socket?.end(`HTTP/1.1 200 OK\r\nContent-Type: application/pdf\r\nConnection: close\r\n\r\n${PDF.subarray(0, 300).toString('latin1')}`);
    };
    await withMockTablet(handler, async (mock) => {
      const sink = memorySink();
      const { pending } = await run(mock, { sink });
      await assert.rejects(pending, code('CONTENT_LENGTH_INVALID', (e) => e.details.reason === 'content-length missing'));
      assert.equal(sink.writes, 0);
    });
  });


  test('a declared length above the cap is refused before the body', async () => {
    await withMockTablet(pdfHandler(PDF), async (mock) => {
      const sink = memorySink();
      const { pending } = await run(mock, { sink, limits: { maxBytes: PDF.byteLength - 1 } });
      await assert.rejects(pending, code('TOO_LARGE'));
      assert.equal(sink.writes, 0);
    });
  });

  test('a declared length below the PDF minimum is refused', async () => {
    const small = Buffer.from('%PDF-1.7\n%%EOF\n', 'latin1');
    await withMockTablet(pdfHandler(small), async (mock) => {
      const sink = memorySink();
      const { pending } = await run(mock, { sink });
      await assert.rejects(pending, code('PDF_INVALID', (e) => e.details.check === 'minimum-size'));
      assert.equal(sink.writes, 0);
    });
  });

  test('malformed or conflicting Content-Length headers never produce a download', async () => {
    // Node's HTTP parser rejects these itself; either way nothing is accepted.
    for (const header of ['abc', '-5', '1e3', '12, 13']) {
      const handler = (_req: IncomingMessage, res: ServerResponse) => {
        res.socket?.end(`HTTP/1.1 200 OK\r\nContent-Type: application/pdf\r\nContent-Length: ${header}\r\nConnection: close\r\n\r\n${PDF.subarray(0, 200).toString('latin1')}`);
      };
      await withMockTablet(handler, async (mock) => {
        const sink = memorySink();
        const { pending } = await run(mock, { sink });
        await assert.rejects(pending, (err: unknown) => err instanceof BridgeError, header);
        assert.equal(sink.writes, 0, header);
      });
    }
  });

  test('truncation (connection closed before the declared length) is DOWNLOAD_INCOMPLETE', async () => {
    const handler = (_req: IncomingMessage, res: ServerResponse) => {
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': PDF.byteLength });
      res.write(PDF.subarray(0, 4096), () => setTimeout(() => res.socket?.destroy(), 20));
    };
    await withMockTablet(handler, async (mock) => {
      const { pending } = await run(mock);
      await assert.rejects(pending, code('DOWNLOAD_INCOMPLETE'));
      await socketsReleased(mock);
    });
  });

  test('a reset mid-body is DOWNLOAD_INCOMPLETE with a safe network code only', async () => {
    const handler = (_req: IncomingMessage, res: ServerResponse) => {
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': PDF.byteLength });
      res.write(PDF.subarray(0, 4096), () => setTimeout(() => res.socket?.resetAndDestroy(), 20));
    };
    await withMockTablet(handler, async (mock) => {
      const { pending } = await run(mock);
      await assert.rejects(pending, code('DOWNLOAD_INCOMPLETE', (e) => e.details.networkCode === undefined || /^[A-Z][A-Z0-9_]+$/.test(String(e.details.networkCode))));
    });
  });
});

describe('phase timeouts', () => {
  test('first-byte: no response head in time', async () => {
    await withMockTablet(silent, async (mock) => {
      const t0 = performance.now();
      const { pending } = await run(mock, { limits: { firstByteTimeoutMs: 200 } });
      await assert.rejects(pending, code('TIMEOUT', (e) => e.details.phase === 'first-byte' && e.details.timeoutMs === 200));
      assert.ok(performance.now() - t0 < 2000);
      await socketsReleased(mock);
    });
  });

  test('first-byte: the timer stops when the head arrives (a long body is not cut by it)', async () => {
    await withMockTablet(pdfHandler(PDF, { chunks: 20, delayMs: 25 }), async (mock) => {
      const { pending } = await run(mock, { limits: { firstByteTimeoutMs: 150, idleTimeoutMs: 300 } });
      assert.equal((await pending).bytes, PDF.byteLength);
    });
  });


  test('idle: the body stalls after the head', async () => {
    const handler = (_req: IncomingMessage, res: ServerResponse) => {
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': PDF.byteLength });
      res.write(PDF.subarray(0, 1000)); // then nothing
    };
    await withMockTablet(handler, async (mock) => {
      const sink = memorySink();
      const { pending } = await run(mock, { sink, limits: { idleTimeoutMs: 200, firstByteTimeoutMs: 2000 } });
      await assert.rejects(pending, code('TIMEOUT', (e) => e.details.phase === 'idle'));
      await socketsReleased(mock);
    });
  });

  test('idle: a head with no body at all also stalls', async () => {
    const handler = (_req: IncomingMessage, res: ServerResponse) => {
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': PDF.byteLength });
      res.flushHeaders();
    };
    await withMockTablet(handler, async (mock) => {
      const { pending } = await run(mock, { limits: { idleTimeoutMs: 200 } });
      await assert.rejects(pending, code('TIMEOUT', (e) => e.details.phase === 'idle'));
    });
  });

  test('transfer: a slow but never idle body is stopped by the total transfer timer', async () => {
    await withMockTablet(pdfHandler(PDF, { chunks: 200, delayMs: 20 }), async (mock) => {
      const { pending } = await run(mock, { limits: { idleTimeoutMs: 300, transferTimeoutMs: 400 } });
      await assert.rejects(pending, code('TIMEOUT', (e) => e.details.phase === 'transfer'));
      await socketsReleased(mock);
    });
  });
});

describe('cancellation and deadline', () => {
  test('aborting mid-stream stops the transfer and releases the connection', async () => {
    await withMockTablet(pdfHandler(PDF, { chunks: 100, delayMs: 20 }), async (mock) => {
      const controller = new AbortController();
      const ctx = createCommandContext({ signal: controller.signal });
      const sink = memorySink();
      const { pending } = await run(mock, { ctx, sink });
      setTimeout(() => controller.abort(), 150);
      await assert.rejects(pending, code('CANCELLED'));
      const written = sink.writes;
      await new Promise((r) => setTimeout(r, 100));
      assert.equal(sink.writes, written, 'no write after cancellation');
      assert.ok(written < 100);
      await socketsReleased(mock);
    });
  });

  test('aborting while waiting for the head', async () => {
    await withMockTablet(silent, async (mock) => {
      const controller = new AbortController();
      const ctx = createCommandContext({ signal: controller.signal });
      const { pending } = await run(mock, { ctx });
      setTimeout(() => controller.abort(), 100);
      await assert.rejects(pending, code('CANCELLED'));
      await socketsReleased(mock);
    });
  });

  test('aborting during route verification sends nothing', async () => {
    await withMockTablet(pdfHandler(PDF), async (mock) => {
      const controller = new AbortController();
      const ctx = createCommandContext({ signal: controller.signal });
      const hooks: LoopbackTestHooks = {
        verifyRoute: (signal) => new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(abortError(signal)), { once: true });
        }),
      };
      const { pending } = await run(mock, { ctx, hooks });
      setTimeout(() => controller.abort(), 50);
      await assert.rejects(pending, code('CANCELLED'));
      assert.equal(mock.connectionsSeen(), 0);
    });
  });

  test('the overall command deadline stops a stalled download as TIMEOUT (command-deadline)', async () => {
    await withMockTablet(silent, async (mock) => {
      const ctx = createCommandContext({ deadlineMs: 200 });
      const { pending } = await run(mock, { ctx });
      await assert.rejects(pending, code('TIMEOUT', (e) => e.details.phase === 'command-deadline'));
      await socketsReleased(mock);
    });
  });

  test('a failing sink stops the download (its error is reported) and releases the connection', async () => {
    await withMockTablet(pdfHandler(PDF, { chunks: 10 }), async (mock) => {
      const sink = memorySink({ failAt: 2 });
      const { pending } = await run(mock, { sink });
      await assert.rejects(pending, code('STORAGE_ERROR'));
      await socketsReleased(mock);
    });
  });

  test('a sink failing with a foreign error is reported as STORAGE_ERROR without its text', async () => {
    await withMockTablet(pdfHandler(PDF, { chunks: 4 }), async (mock) => {
      const sink = memorySink({ failAt: 1, failWith: new Error('SYNTHETIC-RAW-ERROR-TEXT-7f3a') });
      const { pending } = await run(mock, { sink });
      await assert.rejects(pending, (err: unknown) => {
        assert.ok(err instanceof BridgeError && err.code === 'STORAGE_ERROR');
        assert.doesNotMatch(`${err.message} ${JSON.stringify(err.details)}`, /SYNTHETIC/);
        return true;
      });
    });
  });
});

describe('route and socket checks still apply', () => {
  test('a socket bound to the wrong address is refused before any request byte', async () => {
    await withMockTablet(pdfHandler(PDF), async (mock) => {
      const { pending } = await run(mock, { hooks: { bindAddressOverride: '127.0.0.2' } });
      await assert.rejects(pending, code('ROUTE_REJECTED'));
      assert.equal(mock.requests.length, 0);
    });
  });

  test('a failed route verification sends nothing', async () => {
    await withMockTablet(pdfHandler(PDF), async (mock) => {
      const hooks: LoopbackTestHooks = {
        verifyRoute: async () => { throw new BridgeError('ROUTE_UNVERIFIED', 'synthetic', { check: 'synthetic' }); },
      };
      const { pending } = await run(mock, { hooks });
      await assert.rejects(pending, code('ROUTE_UNVERIFIED'));
      assert.equal(mock.connectionsSeen(), 0);
    });
  });
});
