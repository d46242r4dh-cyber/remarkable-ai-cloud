// Stage 1C-3: experiment policies through the real client request path, against
// loopback mock servers only. Route verification is a test stand-in; the real
// Windows query and the tablet are never used. Synthetic identifiers only.

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createClientForPolicy, createUsbWebClient } from '../../src/device/usbWebClient.ts';
import type { UsbWebClient } from '../../src/device/usbWebClient.ts';
import { endpointRequest } from '../../src/device/endpoints.ts';
import type { EndpointRequest } from '../../src/device/endpoints.ts';
import { parseDocumentId } from '../../src/device/identifiers.ts';
import {
  createExperimentPolicy,
  createLoopbackExperimentPolicy,
  createLoopbackSequenceExperimentPolicy,
  createLoopbackTestPolicy,
  experimentBudgetRemaining,
  experimentSequenceStatus,
} from '../../src/safety/networkGuard.ts';
import type { ExperimentName, LoopbackTestHooks, NetworkPolicy } from '../../src/safety/networkGuard.ts';
import { BridgeError } from '../../src/errors.ts';
import { SENTINEL_NAME, syntheticListing } from '../fixtures/synthetic.ts';
import { closedLoopbackPort, json, noOpenServers, raw, silent, withMockTablet } from '../helpers/mockTablet.ts';
import { listFiles, makeTempRoot, removeTempRoot } from '../helpers/tempDir.ts';

after(() => assert.ok(noOpenServers(), 'a mock server was left open'));

const ID_TEXT = '00000000-0000-4000-8000-000000000001';
const ID = parseDocumentId(ID_TEXT);

interface Counted {
  policy: NetworkPolicy;
  client: UsbWebClient;
  /** Calls of the (stand-in) route verification: 0 proves rejection before transport. */
  routeChecks: () => number;
}

function experimentClient(port: number, experiment: ExperimentName, budget: number, hooks: LoopbackTestHooks = {}, timeoutMs = 2000): Counted {
  let routeChecks = 0;
  const verify = hooks.verifyRoute ?? (async () => ({ localAddress: '127.0.0.1' }));
  const policy = createLoopbackExperimentPolicy(port, experiment, budget, {
    ...hooks,
    verifyRoute: async () => { routeChecks++; return verify(); },
  });
  return { policy, client: createClientForPolicy(policy, { timeoutMs }), routeChecks: () => routeChecks };
}

async function expectCode(promise: Promise<unknown>, code: string, reason?: RegExp): Promise<void> {
  await assert.rejects(promise, (err: unknown) => {
    assert.ok(err instanceof BridgeError, `expected BridgeError, got ${String(err)}`);
    assert.equal(err.code, code);
    if (reason) assert.match(err.message, reason);
    return true;
  });
}

const probe = (client: UsbWebClient, request: EndpointRequest) => client.requestEndpoint!(request);

describe('client surfaces', () => {
  test('production and plain loopback clients have no endpoint-request method', () => {
    const production = createUsbWebClient();
    assert.deepEqual(Object.keys(production).sort(), ['listRoot', 'target']);
    assert.equal('requestEndpoint' in production, false);
    const loopback = createClientForPolicy(createLoopbackTestPolicy(50300));
    assert.deepEqual(Object.keys(loopback).sort(), ['listRoot', 'target']);
  });

  test('a physical experiment client is bound to the real USB transport (created only; nothing is sent)', () => {
    // No request is made: creating a client performs no route check and opens no socket.
    // Stage 1C-6: physical experiment policies are bound to an exact sequence.
    // B1: nested-listing experiments are closed after the promotion; the download experiment is the physical example.
    assert.throws(() => createExperimentPolicy('nested-listing-trailing-slash', [{ template: 'listRoot', id: null }, { template: 'listFolderCandidateTrailingSlash', id: ID }]), /nested-listing experiments are closed/);
    const policy = createExperimentPolicy('pdf-download', [{ template: 'listRoot', id: null }, { template: 'downloadPdfCandidate', id: ID }, { template: 'listRoot', id: null }]);
    const client = createClientForPolicy(policy); // would throw if it fell back to loopback test hooks
    assert.equal(client.target, 'http://10.11.99.1/documents/');
    assert.equal(typeof client.requestEndpoint, 'function');
    assert.equal(experimentBudgetRemaining(policy), 3);
  });

  test('experiment clients add only requestEndpoint and are frozen', () => {
    const { client } = experimentClient(50301, 'nested-listing-no-slash', 1);
    assert.deepEqual(Object.keys(client).sort(), ['listRoot', 'requestEndpoint', 'target']);
    assert.ok(Object.isFrozen(client));
  });
});

describe('experiment requests over loopback', () => {
  test('the permitted candidate reaches the server with the exact path; only metadata is returned', async () => {
    await withMockTablet(json({ synthetic: SENTINEL_NAME }), async (mock) => {
      const { client, policy, routeChecks } = experimentClient(mock.port, 'nested-listing-no-slash', 2);
      const result = await probe(client, endpointRequest('listFolderCandidateNoSlash', ID));
      assert.deepEqual(mock.requests.map((r) => [r.method, r.url, r.accept]), [['GET', `/documents/${ID_TEXT}`, 'application/json']]);
      assert.equal(result.status, 200);
      assert.equal(result.contentType, 'application/json');
      assert.ok(result.bytes > 0);
      assert.deepEqual(Object.keys(result).sort(), ['bytes', 'contentType', 'durationMs', 'routeCheckMs', 'status']);
      assert.ok(!JSON.stringify(result).includes(SENTINEL_NAME), 'the body is not returned');
      assert.equal(routeChecks(), 1, 'route verified before the request');
      assert.equal(experimentBudgetRemaining(policy), 1);
    });
  });

  test('a PDF content type is refused on the metadata probe (listing checks apply)', async () => {
    await withMockTablet(raw('%PDF-1.7 synthetic', { 'content-type': 'application/pdf' }), async (mock) => {
      const { client, policy } = experimentClient(mock.port, 'nested-listing-no-slash', 1);
      await expectCode(probe(client, endpointRequest('listFolderCandidateNoSlash', ID)), 'UNEXPECTED_CONTENT_TYPE');
      assert.equal(mock.requests.length, 1);
      assert.equal(experimentBudgetRemaining(policy), 0);
    });
  });

  // C-29 resolved (Stage 1C-6, controlled change): the generic probe refuses the
  // download template outright. Before 1C-6 this test sent the download request
  // and checked the response; now nothing may happen at all.
  test('C-29: the generic probe refuses the PDF download template with no request, route check, budget or storage', async () => {
    await withMockTablet(raw('%PDF-1.7 synthetic', { 'content-type': 'application/pdf' }), async (mock) => {
      const root = makeTempRoot();
      try {
        const { client, policy, routeChecks } = experimentClient(mock.port, 'pdf-download', 3);
        for (const id of [ID, parseDocumentId('00000000-0000-4000-8000-0000000000ff')]) {
          await expectCode(probe(client, endpointRequest('downloadPdfCandidate', id)), 'POLICY_VIOLATION', /require an export authorization and a download grant/);
        }
        assert.equal(mock.connectionsSeen(), 0, 'no connection');
        assert.equal(mock.requests.length, 0, 'no request');
        assert.equal(mock.bytesReceived(), 0);
        assert.equal(routeChecks(), 0, 'no route check');
        assert.equal(experimentBudgetRemaining(policy), 3, 'no budget used');
        assert.deepEqual(listFiles(root), [], 'no storage write');
        // The same client still serves its root listing: the refusal is specific.
        await client.listRoot().catch(() => undefined);
        assert.equal(mock.requests.length, 1);
      } finally {
        removeTempRoot(root);
      }
    });
  });

  test('C-29: the probe of a sequence-bound download experiment refuses the download without touching the sequence', async () => {
    await withMockTablet(json([]), async (mock) => {
      let routeChecks = 0;
      const policy = createLoopbackSequenceExperimentPolicy(mock.port, 'pdf-download', [
        { template: 'listRoot', id: null }, { template: 'downloadPdfCandidate', id: ID }, { template: 'listRoot', id: null },
      ], { hooks: { verifyRoute: async () => { routeChecks++; return { localAddress: '127.0.0.1' }; } } });
      const client = createClientForPolicy(policy);
      await expectCode(probe(client, endpointRequest('downloadPdfCandidate', ID)), 'POLICY_VIOLATION', /download grant/);
      assert.deepEqual(experimentSequenceStatus(policy), { length: 3, position: 0, inFlight: false, halted: false });
      assert.equal(routeChecks, 0);
      assert.equal(mock.connectionsSeen(), 0);
    });
  });

  test('each nested-listing form is sent exactly as built, by its own experiment only', async () => {
    for (const [experiment, template, path] of [
      ['nested-listing-no-slash', 'listFolderCandidateNoSlash', `/documents/${ID_TEXT}`],
      ['nested-listing-trailing-slash', 'listFolderCandidateTrailingSlash', `/documents/${ID_TEXT}/`],
    ] as const) {
      await withMockTablet(json([]), async (mock) => {
        const { client } = experimentClient(mock.port, experiment, 2);
        await probe(client, endpointRequest(template, ID));
        const other = template === 'listFolderCandidateNoSlash' ? 'listFolderCandidateTrailingSlash' : 'listFolderCandidateNoSlash';
        await expectCode(probe(client, endpointRequest(other, ID)), 'POLICY_VIOLATION', /endpoint not permitted/);
        assert.deepEqual(mock.requests.map((r) => r.url), [path]);
      });
    }
  });

  test('the root listing still works under an experiment policy and consumes budget', async () => {
    await withMockTablet(json(syntheticListing()), async (mock) => {
      const { client, policy } = experimentClient(mock.port, 'nested-listing-no-slash', 3);
      const listing = await client.listRoot();
      assert.equal(listing.status, 200);
      assert.deepEqual(mock.requests.map((r) => r.url), ['/documents/']);
      assert.equal(experimentBudgetRemaining(policy), 2);
    });
  });
});

describe('rejection before transport', () => {
  test('requests not permitted by the policy never verify the route or reach the server', async () => {
    await withMockTablet(json([]), async (mock) => {
      const { client, policy, routeChecks } = experimentClient(mock.port, 'nested-listing-no-slash', 2);
      const rejected: unknown[] = [
        endpointRequest('downloadPdfCandidate', ID),
        endpointRequest('listFolderCandidateTrailingSlash', ID),
        {},
        { template: 'listFolderCandidateNoSlash' },
        Object.create(endpointRequest('listFolderCandidateNoSlash', ID) as object),
      ];
      for (const request of rejected) await expectCode(probe(client, request as EndpointRequest), 'POLICY_VIOLATION');
      assert.equal(routeChecks(), 0);
      assert.equal(mock.connectionsSeen(), 0);
      assert.equal(mock.bytesReceived(), 0);
      assert.equal(experimentBudgetRemaining(policy), 2, 'rejections consumed nothing');
    });
  });

  test('an exhausted budget refuses before route verification and before any connection', async () => {
    await withMockTablet(json([]), async (mock) => {
      const { client, routeChecks } = experimentClient(mock.port, 'nested-listing-no-slash', 1);
      await probe(client, endpointRequest('listFolderCandidateNoSlash', ID));
      const connectionsAfterFirst = mock.connectionsSeen();
      await expectCode(probe(client, endpointRequest('listFolderCandidateNoSlash', ID)), 'POLICY_VIOLATION', /budget exhausted/);
      await expectCode(client.listRoot(), 'POLICY_VIOLATION', /budget exhausted/);
      assert.equal(routeChecks(), 1);
      assert.equal(mock.connectionsSeen(), connectionsAfterFirst);
      assert.equal(mock.requests.length, 1);
    });
  });

  test('a proxy configuration is refused before authorization and consumes nothing', async () => {
    await withMockTablet(json([]), async (mock) => {
      const { client, policy, routeChecks } = experimentClient(mock.port, 'nested-listing-no-slash', 1);
      const saved = process.env.NODE_USE_ENV_PROXY;
      process.env.NODE_USE_ENV_PROXY = '1';
      try {
        await expectCode(probe(client, endpointRequest('listFolderCandidateNoSlash', ID)), 'POLICY_VIOLATION', /proxy/);
      } finally {
        if (saved === undefined) delete process.env.NODE_USE_ENV_PROXY;
        else process.env.NODE_USE_ENV_PROXY = saved;
      }
      assert.equal(routeChecks(), 0);
      assert.equal(mock.connectionsSeen(), 0);
      assert.equal(experimentBudgetRemaining(policy), 1);
    });
  });
});

describe('budget under failure and concurrency', () => {
  test('concurrent requests cannot exceed the budget', async () => {
    await withMockTablet(json([]), async (mock) => {
      const { client, policy } = experimentClient(mock.port, 'nested-listing-no-slash', 3);
      const results = await Promise.allSettled(
        Array.from({ length: 8 }, () => probe(client, endpointRequest('listFolderCandidateNoSlash', ID))),
      );
      const ok = results.filter((r) => r.status === 'fulfilled').length;
      const refused = results.filter((r) => r.status === 'rejected' && (r.reason as BridgeError).code === 'POLICY_VIOLATION').length;
      assert.equal(ok, 3);
      assert.equal(refused, 5);
      assert.equal(mock.requests.length, 3);
      assert.equal(experimentBudgetRemaining(policy), 0);
    });
  });

  test('concurrent clients sharing one policy share its budget', async () => {
    await withMockTablet(json([]), async (mock) => {
      const policy = createLoopbackExperimentPolicy(mock.port, 'nested-listing-no-slash', 2);
      const clients = [createClientForPolicy(policy), createClientForPolicy(policy), createClientForPolicy(policy)];
      const results = await Promise.allSettled(clients.map((c) => probe(c, endpointRequest('listFolderCandidateNoSlash', ID))));
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 2);
      assert.equal(mock.requests.length, 2);
    });
  });

  test('a failed route verification still consumes the request', async () => {
    await withMockTablet(json([]), async (mock) => {
      const { client, policy } = experimentClient(mock.port, 'nested-listing-no-slash', 2, {
        verifyRoute: async () => { throw new BridgeError('ROUTE_REJECTED', 'synthetic route refusal', { check: 'synthetic' }); },
      });
      await expectCode(probe(client, endpointRequest('listFolderCandidateNoSlash', ID)), 'ROUTE_REJECTED');
      await expectCode(probe(client, endpointRequest('listFolderCandidateNoSlash', ID)), 'ROUTE_REJECTED');
      await expectCode(probe(client, endpointRequest('listFolderCandidateNoSlash', ID)), 'POLICY_VIOLATION', /budget exhausted/);
      assert.equal(mock.connectionsSeen(), 0);
      assert.equal(experimentBudgetRemaining(policy), 0);
    });
  });

  test('a refused connection still consumes the request (no free retries)', async () => {
    const port = await closedLoopbackPort();
    const { client, policy } = experimentClient(port, 'nested-listing-no-slash', 1);
    await expectCode(probe(client, endpointRequest('listFolderCandidateNoSlash', ID)), 'CONNECTION_REFUSED');
    assert.equal(experimentBudgetRemaining(policy), 0);
    await expectCode(probe(client, endpointRequest('listFolderCandidateNoSlash', ID)), 'POLICY_VIOLATION', /budget exhausted/);
  });

  test('a timed-out request still consumes the request', async () => {
    await withMockTablet(silent, async (mock) => {
      const { client, policy } = experimentClient(mock.port, 'nested-listing-no-slash', 1, {}, 300);
      await expectCode(probe(client, endpointRequest('listFolderCandidateNoSlash', ID)), 'TIMEOUT');
      assert.equal(experimentBudgetRemaining(policy), 0);
      await expectCode(probe(client, endpointRequest('listFolderCandidateNoSlash', ID)), 'POLICY_VIOLATION', /budget exhausted/);
      assert.equal(mock.requests.length, 1);
    });
  });

  test('HTTP errors and redirects consume the request and are not retried or followed', async () => {
    for (const [handler, code] of [[json({}, 404), 'HTTP_ERROR'], [raw('', { location: '/upload' }, 302), 'REDIRECT_REJECTED']] as const) {
      await withMockTablet(handler, async (mock) => {
        const { client, policy } = experimentClient(mock.port, 'nested-listing-no-slash', 1);
        await expectCode(probe(client, endpointRequest('listFolderCandidateNoSlash', ID)), code);
        assert.equal(mock.requests.length, 1, 'no retry, no redirect');
        assert.equal(experimentBudgetRemaining(policy), 0);
      });
    }
  });
});

describe('privacy of experiment errors', () => {
  test('error messages and details contain no identifier and no body content', async () => {
    await withMockTablet(raw(SENTINEL_NAME, { 'content-type': 'text/html' }, 500), async (mock) => {
      const { client } = experimentClient(mock.port, 'nested-listing-no-slash', 2);
      for (const request of [endpointRequest('downloadPdfCandidate', ID), endpointRequest('listFolderCandidateNoSlash', ID)]) {
        try {
          await probe(client, request);
          assert.fail('expected an error');
        } catch (err) {
          assert.ok(err instanceof BridgeError);
          const text = `${err.message} ${JSON.stringify(err.details)}`;
          assert.ok(!text.includes(ID_TEXT), text);
          assert.ok(!text.includes(SENTINEL_NAME), text);
        }
      }
    });
  });
});
