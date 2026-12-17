// Stage 1C-6 (Part G): experiments executed through the real client request
// path under sequence-bound LOOPBACK policies, against mock tablets serving
// SYNTHETIC trees and PDFs, with temporary store roots. Route verification is a
// counted test stand-in. No physical tablet, no real data directory.

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClientForPolicy, createExperimentClient, createUsbWebClient, listingAccessFor } from '../../src/device/usbWebClient.ts';
import { endpointRequest } from '../../src/device/endpoints.ts';
import { parseDocumentId } from '../../src/device/identifiers.ts';
import type { DocumentId } from '../../src/device/identifiers.ts';
import { createCommandContext, commandRequestsUsed } from '../../src/device/commandContext.ts';
import { resolveFolderPath } from '../../src/device/discovery.ts';
import { createExportAllowlist } from '../../src/device/exportAuthorization.ts';
import {
  createExperimentPolicy,
  createLoopbackExperimentPolicy,
  createLoopbackSequenceExperimentPolicy,
  createLoopbackExportTestPolicy,
  createLoopbackTestPolicy,
  experimentSequenceStatus,
  PRODUCTION_POLICY,
  promotedFolderTemplate,
} from '../../src/safety/networkGuard.ts';
import type { ExperimentName, NetworkPolicy } from '../../src/safety/networkGuard.ts';
import { planExperiment } from '../../src/experiment/experimentPlan.ts';
import type { ExperimentPlan } from '../../src/experiment/experimentPlan.ts';
import { runExperiment } from '../../src/experiment/runExperiment.ts';
import { openSnapshotStore } from '../../src/storage/snapshotStore.ts';
import { BridgeError } from '../../src/errors.ts';
import { chainTree, sid } from '../fixtures/syntheticTree.ts';
import type { Tree } from '../fixtures/syntheticTree.ts';
import { syntheticPdf } from '../fixtures/syntheticPdf.ts';
import { noOpenServers, withMockTablet } from '../helpers/mockTablet.ts';
import type { MockTablet } from '../helpers/mockTablet.ts';
import { allTempRootsRemoved, listFiles, makeTempRoot, removeTempRoot } from '../helpers/tempDir.ts';

after(() => {
  assert.ok(noOpenServers(), 'a mock server was left open');
  assert.ok(allTempRootsRemoved(), 'a temporary directory was left behind');
});

const id = (n: number): DocumentId => parseDocumentId(sid(n));
const PDF = syntheticPdf({ padBytes: 8 * 1024 });

type Form = 'trailing-slash' | 'no-slash';

/** Serves a tree (listings) and the PDF at the download path; `onRequest` may fail or stall a request. */
function tablet(tree: Tree, form: Form, onRequest?: (index: number, url: string, res: ServerResponse) => boolean) {
  let index = 0;
  return (req: IncomingMessage, res: ServerResponse) => {
    const i = index++;
    const url = req.url ?? '';
    if (onRequest?.(i, url, res) === true) return;
    if (/^\/download\/[0-9a-f-]{36}\/placeholder$/.test(url)) {
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': PDF.byteLength });
      res.end(PDF);
      return;
    }
    for (const [key, entries] of tree) {
      const p = key === null ? '/documents/' : form === 'trailing-slash' ? `/documents/${sid(key)}/` : `/documents/${sid(key)}`;
      if (p === url) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(entries));
        return;
      }
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end('[]');
  };
}

function counted(mock: MockTablet, plan: ExperimentPlan, promoted?: 'listFolderCandidateTrailingSlash' | 'listFolderCandidateNoSlash') {
  let routeChecks = 0;
  const policy = createLoopbackSequenceExperimentPolicy(mock.port, plan.experiment, plan.steps, {
    hooks: { verifyRoute: async () => { routeChecks++; return { localAddress: '127.0.0.1' }; } },
    ...(promoted === undefined ? {} : { promotedFolderTemplate: promoted }),
  });
  return { policy, routeChecks: () => routeChecks };
}

const urls = (mock: MockTablet) => mock.requests.map((r) => r.url);

describe('listing experiments (E1) under exact sequences', () => {
  for (const [experiment, form] of [['nested-listing-trailing-slash', 'trailing-slash'], ['nested-listing-no-slash', 'no-slash']] as const) {
    test(`${experiment}: exactly 1 + d requests, in order, each after its own route check`, async () => {
      await withMockTablet(tablet(chainTree(3), form), async (mock) => {
        const plan = planExperiment(experiment, [id(1), id(2), id(3)], null);
        const { policy, routeChecks } = counted(mock, plan);
        const report = await runExperiment(plan, policy);
        assert.equal(report.error, null, report.error?.message);
        assert.deepEqual(report.result, { kind: 'nested-listing', depth: 3, entryCount: 1, folders: 0, documents: 1, other: 0, unusable: 0 });
        const suffix = form === 'trailing-slash' ? '/' : '';
        assert.deepEqual(urls(mock), ['/documents/', `/documents/${sid(1)}${suffix}`, `/documents/${sid(2)}${suffix}`, `/documents/${sid(3)}${suffix}`]);
        assert.equal(routeChecks(), 4);
        assert.equal(report.requestsUsed, 4);
        assert.equal(report.sequenceLength, 4);
        assert.equal(experimentSequenceStatus(policy)!.halted, true, 'closed at the end of the command');
      });
    });
  }

  test('a failure at level 2 stops the experiment: no further request, no retry, no fallback form', async () => {
    await withMockTablet(tablet(chainTree(3), 'trailing-slash', (i, _url, res) => {
      if (i !== 2) return false;
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end('[]');
      return true;
    }), async (mock) => {
      const plan = planExperiment('nested-listing-trailing-slash', [id(1), id(2), id(3)], null);
      const { policy } = counted(mock, plan);
      const report = await runExperiment(plan, policy);
      assert.equal(report.result, null);
      assert.equal(report.error?.code, 'HTTP_ERROR');
      assert.equal(report.requestsUsed, 3, 'the failed request counts');
      assert.equal(mock.requests.length, 3);
      assert.ok(urls(mock).every((u) => !u.endsWith(sid(2)) || u.endsWith('/')), 'never the other form');
      assert.deepEqual(experimentSequenceStatus(policy), { length: 4, position: 3, inFlight: false, halted: true });
    });
  });

  test('cancellation during a request stops the experiment; nothing further is sent', async () => {
    const controller = new AbortController();
    await withMockTablet(tablet(chainTree(2), 'trailing-slash', (i) => {
      if (i === 1) { controller.abort(); return true; } // never answers; the abort ends it
      return false;
    }), async (mock) => {
      const plan = planExperiment('nested-listing-trailing-slash', [id(1), id(2)], null);
      const { policy } = counted(mock, plan);
      const report = await runExperiment(plan, policy, { signal: controller.signal });
      assert.equal(report.error?.code, 'CANCELLED');
      assert.equal(mock.requests.length, 2);
      assert.equal(experimentSequenceStatus(policy)!.halted, true);
    });
  });

  test('the overall deadline stops the experiment (TIMEOUT command-deadline)', async () => {
    await withMockTablet(tablet(chainTree(1), 'trailing-slash', (i) => i === 1), async (mock) => {
      const plan = planExperiment('nested-listing-trailing-slash', [id(1)], null);
      const { policy } = counted(mock, plan);
      const report = await runExperiment(plan, policy, { deadlineMs: 300 });
      assert.equal(report.error?.code, 'TIMEOUT');
      assert.equal(report.error?.details.phase, 'command-deadline');
      assert.equal(mock.requests.length, 2);
    });
  });

  test('a concurrent request on the same experiment client is refused and stops the sequence', async () => {
    await withMockTablet(tablet(chainTree(1), 'trailing-slash'), async (mock) => {
      const plan = planExperiment('nested-listing-trailing-slash', [id(1)], null);
      const { policy } = counted(mock, plan);
      const client = createExperimentClient(policy);
      const results = await Promise.allSettled([client.listRoot(), client.listRoot()]);
      assert.equal(results[0]!.status, 'fulfilled');
      assert.equal(results[1]!.status, 'rejected');
      assert.match(((results[1] as PromiseRejectedResult).reason as BridgeError).message, /already in progress/);
      assert.equal(mock.requests.length, 1);
      const ctx = createCommandContext();
      await assert.rejects(resolveFolderPath(ctx, client, [id(1)]), /sequence stopped/);
      assert.equal(mock.requests.length, 1);
    });
  });

  test('a sequence-bound client refuses requests outside the plan before any connection', async () => {
    await withMockTablet(tablet(chainTree(2), 'trailing-slash'), async (mock) => {
      const plan = planExperiment('nested-listing-trailing-slash', [id(1), id(2)], null);
      const { policy, routeChecks } = counted(mock, plan);
      const client = createExperimentClient(policy);
      // Wrong identifier at position 2 (folder 2 first): refused, sequence stopped.
      const ctx = createCommandContext();
      await client.listRoot();
      await assert.rejects(listingAccessFor(client).getListing(endpointRequest('listFolderCandidateTrailingSlash', id(2))), /does not match/);
      await assert.rejects(listingAccessFor(client).getListing(endpointRequest('listFolderCandidateTrailingSlash', id(1))), /sequence stopped/);
      assert.equal(mock.requests.length, 1);
      assert.equal(routeChecks(), 1);
      assert.equal(commandRequestsUsed(ctx), 0);
    });
  });

  test('a policy that does not match the plan, or was already used, is refused before any request', async () => {
    await withMockTablet(tablet(chainTree(2), 'trailing-slash'), async (mock) => {
      const plan = planExperiment('nested-listing-trailing-slash', [id(1), id(2)], null);
      const other = planExperiment('nested-listing-trailing-slash', [id(1)], null);
      const { policy } = counted(mock, other);
      await assert.rejects(runExperiment(plan, policy), /does not match the experiment plan/);
      const countPolicy = createLoopbackExperimentPolicy(mock.port, 'nested-listing-trailing-slash', 3);
      await assert.rejects(runExperiment(plan, countPolicy), /does not match the experiment plan/);
      const used = counted(mock, plan).policy;
      await runExperiment(plan, used);
      const before = mock.requests.length;
      await assert.rejects(runExperiment(plan, used), /does not match the experiment plan/);
      assert.equal(mock.requests.length, before);
    });
  });
});

let physicalDownloadPolicy: NetworkPolicy | null = null;

describe('the physical gate in the experiment runner', () => {
  test('a physical policy is refused before any request or route check, and the sequence is closed', async () => {
    // B1: the physical example is the download experiment through the promoted folder form.
    assert.throws(() => createExperimentPolicy('nested-listing-no-slash', planExperiment('nested-listing-no-slash', [id(1)], null).steps), /nested-listing experiments are closed/);
    const plan = planExperiment('pdf-download', [id(1)], id(1000), 'listFolderCandidateTrailingSlash');
    assert.equal(plan.steps.length, 4, 'root, folder, download, post-export folder listing');
    const policy: NetworkPolicy = createExperimentPolicy('pdf-download', plan.steps);
    physicalDownloadPolicy = policy;
    await assert.rejects(runExperiment(plan, policy), (err: unknown) =>
      err instanceof BridgeError && err.code === 'POLICY_VIOLATION' && err.details.reason === 'physical experiments are not enabled in this stage');
    assert.equal(experimentSequenceStatus(policy)!.position, 0, 'nothing authorized');
    assert.equal(experimentSequenceStatus(policy)!.halted, true);
  });

  test('createExperimentClient accepts experiment policies only', () => {
    assert.throws(() => createExperimentClient(PRODUCTION_POLICY), /not an experiment policy/);
    assert.throws(() => createExperimentClient(createLoopbackTestPolicy(51500)), /not an experiment policy/);
    assert.equal(createUsbWebClient().target, 'http://10.11.99.1/documents/', 'the production client is unaffected');
    assert.throws(() => createExperimentClient({ name: 'experiment' } as unknown as NetworkPolicy), /not an experiment policy/);
  });
});

describe('download experiment (E2) under an exact sequence', () => {
  async function withStore<T>(fn: (store: Awaited<ReturnType<typeof openSnapshotStore>>, root: string) => Promise<T>): Promise<T> {
    const root = makeTempRoot();
    try {
      const store = await openSnapshotStore({ testRoot: root, testHooks: { freeBytes: 100 * 1024 ** 3 } });
      return await fn(store, root);
    } finally {
      removeTempRoot(root);
    }
  }

  test('d = 0: root listing, download, root listing; one snapshot published', async () => {
    const tree: Tree = new Map([[null, chainTree(0).get(null)!]]);
    await withMockTablet(tablet(tree, 'trailing-slash'), async (mock) => {
      await withStore(async (store, root) => {
        const plan = planExperiment('pdf-download', [], id(1000));
        const { policy, routeChecks } = counted(mock, plan);
        const allowlist = createExportAllowlist([{ docId: sid(1000), folderPath: [] }]);
        const report = await runExperiment(plan, policy, { allowlist, store });
        assert.equal(report.error, null, report.error?.message);
        assert.equal(report.result?.kind, 'pdf-download');
        assert.deepEqual(urls(mock), ['/documents/', `/download/${sid(1000)}/placeholder`, '/documents/']);
        assert.equal(routeChecks(), 3);
        assert.equal(report.requestsUsed, 3);
        assert.equal(listFiles(path.join(root, 'snapshots')).filter((f) => f.endsWith('export.pdf')).length, 1);
      });
    });
  });

  test('d = 2 with a promoted nested form (simulated): d + 3 requests in the exact order', async () => {
    await withMockTablet(tablet(chainTree(2), 'trailing-slash'), async (mock) => {
      await withStore(async (store) => {
        const plan = planExperiment('pdf-download', [id(1), id(2)], id(1002), 'listFolderCandidateTrailingSlash');
        const { policy } = counted(mock, plan, 'listFolderCandidateTrailingSlash');
        const allowlist = createExportAllowlist([{ docId: sid(1002), folderPath: [sid(1), sid(2)] }]);
        const report = await runExperiment(plan, policy, { allowlist, store });
        assert.equal(report.error, null, report.error?.message);
        assert.deepEqual(urls(mock), ['/documents/', `/documents/${sid(1)}/`, `/documents/${sid(2)}/`, `/download/${sid(1002)}/placeholder`, `/documents/${sid(2)}/`]);
        assert.equal(report.requestsUsed, 5);
      });
    });
  });

  test('E2 shape (B2): d = 1 through the production-promoted form: exactly 4 requests, snapshot integrity verified', async () => {
    await withMockTablet(tablet(chainTree(1), 'trailing-slash'), async (mock) => {
      await withStore(async (store, root) => {
        const promoted = promotedFolderTemplate();
        assert.equal(promoted, 'listFolderCandidateTrailingSlash');
        const plan = planExperiment('pdf-download', [id(1)], id(1001), promoted);
        assert.equal(plan.steps.length, 4);
        const { policy, routeChecks } = counted(mock, plan, promoted!);
        const allowlist = createExportAllowlist([{ docId: sid(1001), folderPath: [sid(1)] }]);
        const report = await runExperiment(plan, policy, { allowlist, store });
        assert.equal(report.error, null, report.error?.message);
        assert.deepEqual(urls(mock), ['/documents/', `/documents/${sid(1)}/`, `/download/${sid(1001)}/placeholder`, `/documents/${sid(1)}/`]);
        assert.equal(routeChecks(), 4);
        assert.equal(report.requestsUsed, 4);
        assert.equal(report.sequenceLength, 4);
        // Integrity: the published PDF matches its manifest (size and SHA-256), and nothing is left in staging.
        const pdfs = listFiles(path.join(root, 'snapshots')).filter((f) => f.endsWith('export.pdf'));
        assert.equal(pdfs.length, 1);
        const pdfPath = path.join(root, 'snapshots', pdfs[0]!);
        const manifest = JSON.parse(fs.readFileSync(path.join(path.dirname(pdfPath), 'manifest.json'), 'utf8')) as { sha256: string; bytes: number; docId: string };
        const bytes = fs.readFileSync(pdfPath);
        assert.equal(manifest.bytes, bytes.byteLength);
        assert.equal(manifest.sha256, createHash('sha256').update(bytes).digest('hex'));
        assert.equal(manifest.docId, sid(1001));
        assert.deepEqual(listFiles(path.join(root, 'staging')), []);
      });
    });
  });

  test('an allowlist whose path differs from the plan cannot use the sequence for other requests', async () => {
    await withMockTablet(tablet(chainTree(2), 'trailing-slash'), async (mock) => {
      await withStore(async (store, root) => {
        // Plan for document 1002 in folder 2; allowlist (wrongly) says folder 1 only.
        const plan = planExperiment('pdf-download', [id(1), id(2)], id(1002), 'listFolderCandidateTrailingSlash');
        const { policy } = counted(mock, plan, 'listFolderCandidateTrailingSlash');
        const allowlist = createExportAllowlist([{ docId: sid(1002), folderPath: [sid(1)] }]);
        const report = await runExperiment(plan, policy, { allowlist, store });
        assert.notEqual(report.error, null);
        assert.ok(!urls(mock).some((u) => u.startsWith('/download/')), 'no download');
        assert.deepEqual(listFiles(root).filter((f) => f.endsWith('.pdf')), []);
      });
    });
  });

  test('a failed download stops the experiment before the post-export listing; nothing is published', async () => {
    const tree: Tree = new Map([[null, chainTree(0).get(null)!]]);
    await withMockTablet(tablet(tree, 'trailing-slash', (_i, url, res) => {
      if (!url.startsWith('/download/')) return false;
      res.writeHead(200, { 'content-type': 'text/html', 'content-length': 20 });
      res.end('<html>synthetic</html'.slice(0, 20));
      return true;
    }), async (mock) => {
      await withStore(async (store, root) => {
        const plan = planExperiment('pdf-download', [], id(1000));
        const { policy } = counted(mock, plan);
        const report = await runExperiment(plan, policy, { allowlist: createExportAllowlist([{ docId: sid(1000), folderPath: [] }]), store });
        assert.equal(report.error?.code, 'UNEXPECTED_CONTENT_TYPE');
        assert.equal(mock.requests.length, 2, 'no post-export listing after the failure');
        assert.equal(experimentSequenceStatus(policy)!.halted, true);
        assert.ok(!fs.existsSync(path.join(root, 'snapshots')) || listFiles(path.join(root, 'snapshots')).every((f) => !f.endsWith('.pdf')));
      });
    });
  });

  test('the download experiment needs the allowlist and the store', async () => {
    await withMockTablet(tablet(chainTree(0), 'trailing-slash'), async (mock) => {
      const plan = planExperiment('pdf-download', [], id(1000));
      const { policy } = counted(mock, plan);
      const report = await runExperiment(plan, policy);
      assert.equal(report.error?.code, 'SELECTION_REFUSED');
      assert.equal(mock.requests.length, 0);
    });
  });
});

describe('listing access carries listing requests only (1C-6 review)', () => {
  test('a download request through listing access is refused before any guard, route check or connection', async () => {
    await withMockTablet(tablet(chainTree(0), 'trailing-slash'), async (mock) => {
      let routeChecks = 0;
      const policy = createLoopbackExperimentPolicy(mock.port, 'pdf-download' as ExperimentName, 2, { verifyRoute: async () => { routeChecks++; return { localAddress: '127.0.0.1' }; } });
      const access = listingAccessFor(createClientForPolicy(policy));
      await assert.rejects(access.getListing(endpointRequest('downloadPdfCandidate', id(1000))), /not a listing request/);
      assert.equal(routeChecks, 0);
      assert.equal(mock.connectionsSeen(), 0);
    });
  });

  test('a nested path under a policy without a nested form is refused before the root request', async () => {
    await withMockTablet(tablet(chainTree(1), 'trailing-slash'), async (mock) => {
      // B1: production (and its loopback mirror) now has a nested form; a policy without one is the export test policy with null.
      const client = createClientForPolicy(createLoopbackExportTestPolicy(mock.port, null, 5));
      const ctx = createCommandContext();
      await assert.rejects(resolveFolderPath(ctx, client, [id(1)]), /nested listing not permitted/);
      assert.equal(mock.connectionsSeen(), 0);
      assert.equal(commandRequestsUsed(ctx), 0);
    });
  });
});

describe('settlement and capability (1C-6 mutation follow-up: C03, C04)', () => {
  test('a failed request on an experiment client stops its sequence at once (not only at the end of the command)', async () => {
    await withMockTablet(tablet(chainTree(1), 'trailing-slash', (i, _url, res) => {
      if (i !== 0) return false;
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end('[]');
      return true;
    }), async (mock) => {
      const plan = planExperiment('nested-listing-trailing-slash', [id(1)], null);
      const { policy } = counted(mock, plan);
      const client = createExperimentClient(policy);
      await assert.rejects(client.listRoot());
      assert.deepEqual(experimentSequenceStatus(policy), { length: 2, position: 1, inFlight: false, halted: true });
      await assert.rejects(listingAccessFor(client).getListing(endpointRequest('listFolderCandidateTrailingSlash', id(1))), /sequence stopped/);
      assert.equal(mock.requests.length, 1);
    });
  });

  test('an accepted request leaves the sequence ready for exactly the next step', async () => {
    await withMockTablet(tablet(chainTree(1), 'trailing-slash'), async (mock) => {
      const plan = planExperiment('nested-listing-trailing-slash', [id(1)], null);
      const { policy } = counted(mock, plan);
      await createExperimentClient(policy).listRoot();
      assert.deepEqual(experimentSequenceStatus(policy), { length: 2, position: 1, inFlight: false, halted: false });
    });
  });

  test('a physical download experiment client is not export-capable (download access disabled)', async () => {
    const { assertExportCapable } = await import('../../src/export/exportPdf.ts');
    // One physical policy per experiment per process: reuse the policy of the gate test above.
    assert.ok(physicalDownloadPolicy !== null, 'the gate test created the physical download policy');
    assert.throws(() => assertExportCapable(createExperimentClient(physicalDownloadPolicy)), /PDF export from the tablet is not enabled in this stage/);
  });
});
