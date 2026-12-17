// Stage 1C-4: bounded discovery through the real client request path, against
// loopback mock servers serving SYNTHETIC folder trees. Route verification is a
// test stand-in; the real Windows query and the tablet are never used.

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createClientForPolicy, createUsbWebClient, listingAccessFor } from '../../src/device/usbWebClient.ts';
import type { UsbWebClient } from '../../src/device/usbWebClient.ts';
import {
  MAX_FOLDER_DEPTH,
  evidenceEntries,
  evidenceSummary,
  isEvidenceCurrent,
  listFolder,
  listRoot,
  resolveFolderPath,
} from '../../src/device/discovery.ts';
import type { ListingEvidence } from '../../src/device/discovery.ts';
import { closeCommandContext, commandRequestsUsed, createCommandContext } from '../../src/device/commandContext.ts';
import type { CommandContext } from '../../src/device/commandContext.ts';
import { parseDocumentId } from '../../src/device/identifiers.ts';
import type { DocumentId } from '../../src/device/identifiers.ts';
import { selectByName, selectedId } from '../../src/device/selection.ts';
import {
  createLoopbackExperimentPolicy,
  createLoopbackTestPolicy,
  experimentBudgetRemaining,
} from '../../src/safety/networkGuard.ts';
import type { ExperimentName, NetworkPolicy } from '../../src/safety/networkGuard.ts';
import { BridgeError } from '../../src/errors.ts';
import { SENTINEL_NAME } from '../fixtures/synthetic.ts';
import { chainTree, doc, folder, sid, treeHandler } from '../fixtures/syntheticTree.ts';
import type { Raw, Tree } from '../fixtures/syntheticTree.ts';
import { noOpenServers, startMockTablet } from '../helpers/mockTablet.ts';
import type { MockTablet } from '../helpers/mockTablet.ts';

after(() => assert.ok(noOpenServers(), 'a mock server was left open'));

const id = (n: number): DocumentId => parseDocumentId(sid(n));

interface Env {
  mock: MockTablet;
  client: UsbWebClient;
  policy: NetworkPolicy;
  urls: () => string[];
  routeChecks: () => number;
}

interface EnvOptions {
  form?: 'trailing-slash' | 'no-slash';
  budget?: number;
  production?: boolean;
  onRequest?: (url: string) => void | Promise<void>;
  maxBytes?: number;
}

async function withTree(tree: Tree, options: EnvOptions, fn: (env: Env) => Promise<void>): Promise<void> {
  const form = options.form ?? 'trailing-slash';
  const mock = await startMockTablet(treeHandler(tree, form, options.onRequest));
  try {
    let routeChecks = 0;
    const hooks = { verifyRoute: async () => { routeChecks++; return { localAddress: '127.0.0.1' }; } };
    const experiment: ExperimentName = form === 'trailing-slash' ? 'nested-listing-trailing-slash' : 'nested-listing-no-slash';
    const policy = options.production === true
      ? createLoopbackTestPolicy(mock.port, hooks)
      : createLoopbackExperimentPolicy(mock.port, experiment, options.budget ?? 9, hooks);
    const client = createClientForPolicy(policy, { timeoutMs: 2000, ...(options.maxBytes ? { maxBytes: options.maxBytes } : {}) });
    await fn({ mock, client, policy, urls: () => mock.requests.map((r) => r.url), routeChecks: () => routeChecks });
  } finally {
    await mock.close();
  }
}

async function rejectsCode(promise: Promise<unknown>, code: string, reason?: RegExp): Promise<BridgeError> {
  let caught: unknown;
  await assert.rejects(promise, (err: unknown) => {
    caught = err;
    assert.ok(err instanceof BridgeError, `expected BridgeError, got ${String(err)}`);
    assert.equal(err.code, code, err.message);
    if (reason) assert.match(err.message, reason);
    return true;
  });
  return caught as BridgeError;
}

function tree(entries: [number | null, Raw[]][]): Tree {
  return new Map(entries);
}

const basic = (): Tree => tree([
  [null, [folder(1, null, 'Alpha'), folder(2, null, 'Beta'), doc(3, null, 'Root Note')]],
  [1, [folder(11, 1, 'Inner'), doc(12, 1, 'Alpha Note')]],
  [11, [doc(111, 11, 'Deep Note')]],
  [2, []],
]);

describe('root listing', () => {
  test('a production-policy client lists the root once, with counts only in the summary', async () => {
    await withTree(basic(), { production: true }, async (env) => {
      const ctx = createCommandContext();
      const evidence = await listRoot(ctx, env.client);
      assert.deepEqual(env.urls(), ['/documents/']);
      assert.equal(env.routeChecks(), 1, 'route verified before the request');
      assert.equal(commandRequestsUsed(ctx), 1);
      const summary = evidenceSummary(evidence);
      assert.deepEqual({ entryCount: summary.entryCount, folders: summary.folders, documents: summary.documents, depth: summary.depth }, { entryCount: 3, folders: 2, documents: 1, depth: 0 });
      assert.equal(evidenceEntries(ctx, evidence).length, 3);
      assert.ok(!JSON.stringify(summary).includes(sid(1)));
    });
  });

  test('root entries whose Parent names a folder are inconsistent', async () => {
    await withTree(tree([[null, [folder(1, null), doc(2, 1)]]]), {}, async (env) => {
      await rejectsCode(listRoot(createCommandContext(), env.client), 'LISTING_INCONSISTENT', /parent mismatch/);
    });
  });
});

describe('nested navigation', () => {
  test('explicit navigation sends exactly one listing per level, in order', async () => {
    await withTree(basic(), {}, async (env) => {
      const ctx = createCommandContext();
      const root = await listRoot(ctx, env.client);
      const alpha = await listFolder(ctx, env.client, root, id(1));
      const inner = await listFolder(ctx, env.client, alpha, id(11));
      assert.deepEqual(env.urls(), ['/documents/', `/documents/${sid(1)}/`, `/documents/${sid(11)}/`]);
      assert.equal(env.routeChecks(), 3);
      assert.equal(evidenceSummary(inner).depth, 2);
      assert.equal(evidenceSummary(inner).documents, 1);
      assert.equal(experimentBudgetRemaining(env.policy), 6);
    });
  });

  test('the no-slash form is used only by its own experiment client', async () => {
    await withTree(basic(), { form: 'no-slash' }, async (env) => {
      const ctx = createCommandContext();
      await listFolder(ctx, env.client, await listRoot(ctx, env.client), id(1));
      assert.deepEqual(env.urls(), ['/documents/', `/documents/${sid(1)}`]);
    });
  });

  test('resolveFolderPath walks the root plus one listing per level', async () => {
    await withTree(basic(), {}, async (env) => {
      const ctx = createCommandContext();
      const evidence = await resolveFolderPath(ctx, env.client, [id(1), id(11)]);
      assert.equal(evidenceSummary(evidence).depth, 2);
      assert.equal(env.urls().length, 3);
    });
  });

  test('navigation by exact folder name within the listed folder', async () => {
    await withTree(basic(), {}, async (env) => {
      const ctx = createCommandContext();
      const root = await listRoot(ctx, env.client, { includeNames: true });
      const alpha = selectByName(ctx, root, 'Alpha', 'folder');
      const listed = await listFolder(ctx, env.client, root, selectedId(ctx, alpha));
      assert.equal(evidenceSummary(listed).entryCount, 2);
    });
  });
});

describe('integrity failures', () => {
  test('a folder listing with a foreign Parent is inconsistent', async () => {
    const t = tree([[null, [folder(1, null)]], [1, [doc(12, 1), doc(13, 99)]]]);
    await withTree(t, {}, async (env) => {
      const ctx = createCommandContext();
      await rejectsCode(listFolder(ctx, env.client, await listRoot(ctx, env.client), id(1)), 'LISTING_INCONSISTENT', /parent mismatch/);
    });
  });

  test('a folder listing with root-level entries is inconsistent', async () => {
    const t = tree([[null, [folder(1, null)]], [1, [doc(12, null)]]]);
    await withTree(t, {}, async (env) => {
      const ctx = createCommandContext();
      await rejectsCode(listFolder(ctx, env.client, await listRoot(ctx, env.client), id(1)), 'LISTING_INCONSISTENT', /parent mismatch/);
    });
  });

  test('a folder that contains itself (cycle) is refused', async () => {
    const t = tree([[null, [folder(1, null)]], [1, [folder(1, 1)]]]);
    await withTree(t, {}, async (env) => {
      const ctx = createCommandContext();
      await rejectsCode(listFolder(ctx, env.client, await listRoot(ctx, env.client), id(1)), 'LISTING_INCONSISTENT', /repeated identifier/);
    });
  });

  test('an identifier already seen higher up the path is refused', async () => {
    const t = tree([[null, [folder(1, null), doc(3, null)]], [1, [folder(2, 1)]], [2, [{ ...doc(3, 2) }]]]);
    await withTree(t, {}, async (env) => {
      const ctx = createCommandContext();
      const root = await listRoot(ctx, env.client);
      const f1 = await listFolder(ctx, env.client, root, id(1));
      await rejectsCode(listFolder(ctx, env.client, f1, id(2)), 'LISTING_INCONSISTENT', /repeated identifier/);
    });
  });

  test('navigating back into an ancestor is refused before any request', async () => {
    const t = tree([[null, [folder(1, null)]], [1, [folder(2, 1)]], [2, []]]);
    await withTree(t, {}, async (env) => {
      const ctx = createCommandContext();
      const f1 = await listFolder(ctx, env.client, await listRoot(ctx, env.client), id(1));
      const before = env.urls().length;
      await rejectsCode(listFolder(ctx, env.client, f1, id(1)), 'LISTING_INCONSISTENT', /repeated identifier/);
      assert.equal(env.urls().length, before);
    });
  });

  test('duplicate identifiers in a listing are refused', async () => {
    await withTree(tree([[null, [folder(1, null), doc(1, null)]]]), {}, async (env) => {
      await rejectsCode(listRoot(createCommandContext(), env.client), 'LISTING_INCONSISTENT', /duplicate identifiers/);
    });
  });

  test('a listing with more than 10,000 entries is refused', async () => {
    const many = Array.from({ length: 10_001 }, (_, i) => doc(i + 1, null));
    await withTree(tree([[null, many]]), {}, async (env) => {
      await rejectsCode(listRoot(createCommandContext(), env.client), 'TOO_LARGE');
    });
  });

  test('a listing above 5 MiB is refused even when the client allows more', async () => {
    const big = Array.from({ length: 9_000 }, (_, i) => ({ ...doc(i + 1, null), Padding: 'x'.repeat(600) }));
    await withTree(tree([[null, big]]), { maxBytes: 50 * 1024 * 1024 }, async (env) => {
      await rejectsCode(listRoot(createCommandContext(), env.client), 'TOO_LARGE');
    });
  });
});

describe('missing and ambiguous folders', () => {
  test('a folder not in the fresh parent listing is refused before any request', async () => {
    await withTree(basic(), {}, async (env) => {
      const ctx = createCommandContext();
      const root = await listRoot(ctx, env.client);
      await rejectsCode(listFolder(ctx, env.client, root, id(11)), 'SELECTION_REFUSED', /not found/);
      await rejectsCode(listFolder(ctx, env.client, root, id(3)), 'SELECTION_REFUSED', /not a folder/);
      assert.deepEqual(env.urls(), ['/documents/']);
    });
  });

  test('a missing level in a folder path stops the walk at that level', async () => {
    await withTree(basic(), {}, async (env) => {
      await rejectsCode(resolveFolderPath(createCommandContext(), env.client, [id(1), id(77)]), 'SELECTION_REFUSED', /not found/);
      assert.equal(env.urls().length, 2);
    });
  });

  test('ambiguous folder names are refused and nothing is listed', async () => {
    const t = tree([[null, [folder(1, null, 'Twin'), folder(2, null, 'Twin')]]]);
    await withTree(t, {}, async (env) => {
      const ctx = createCommandContext();
      const root = await listRoot(ctx, env.client, { includeNames: true });
      assert.throws(() => selectByName(ctx, root, 'Twin', 'folder'), /name is ambiguous/);
      assert.equal(env.urls().length, 1);
    });
  });

  test('unusable folder entries (missing Parent) are never navigated', async () => {
    const noParent = folder(1, null);
    delete noParent.Parent;
    await withTree(tree([[null, [noParent]], [1, []]]), {}, async (env) => {
      const ctx = createCommandContext();
      await rejectsCode(listFolder(ctx, env.client, await listRoot(ctx, env.client), id(1)), 'SELECTION_REFUSED', /unusable/);
      assert.equal(env.urls().length, 1);
    });
  });

  test('invalid folder paths are refused before any request', async () => {
    await withTree(basic(), {}, async (env) => {
      const ctx = createCommandContext();
      for (const path of [[sid(1)], [{}], [id(1), id(1)], 'x', null]) {
        await rejectsCode(resolveFolderPath(ctx, env.client, path as unknown as DocumentId[]), 'SELECTION_REFUSED', /invalid folder path/);
      }
      assert.equal(env.urls().length, 0);
    });
  });
});

describe('limits', () => {
  test('depth 8 is reachable; depth 9 is refused before any request', async () => {
    assert.equal(MAX_FOLDER_DEPTH, 8);
    await withTree(chainTree(9), {}, async (env) => {
      const ctx = createCommandContext();
      const path8 = Array.from({ length: 8 }, (_, i) => id(i + 1));
      const deepest = await resolveFolderPath(ctx, env.client, path8);
      assert.equal(evidenceSummary(deepest).depth, 8);
      assert.equal(env.urls().length, 9);
      await rejectsCode(listFolder(ctx, env.client, deepest, id(9)), 'DISCOVERY_LIMIT', /depth/);
      assert.equal(env.urls().length, 9);
    });
  });

  test('a path deeper than 8 is refused before the first request', async () => {
    await withTree(chainTree(9), {}, async (env) => {
      const path9 = Array.from({ length: 9 }, (_, i) => id(i + 1));
      await rejectsCode(resolveFolderPath(createCommandContext(), env.client, path9), 'DISCOVERY_LIMIT', /depth/);
      assert.equal(env.urls().length, 0);
    });
  });

  test('the per-command request limit is checked before the walk starts', async () => {
    await withTree(chainTree(3), {}, async (env) => {
      const ctx = createCommandContext({ maxRequests: 3 });
      await rejectsCode(resolveFolderPath(ctx, env.client, [id(1), id(2), id(3)]), 'DISCOVERY_LIMIT', /requests/);
      assert.equal(env.urls().length, 0);
    });
  });

  test('the per-command limit stops step-by-step navigation without sending more', async () => {
    await withTree(chainTree(3), {}, async (env) => {
      const ctx = createCommandContext({ maxRequests: 2 });
      const f1 = await listFolder(ctx, env.client, await listRoot(ctx, env.client), id(1));
      await rejectsCode(listFolder(ctx, env.client, f1, id(2)), 'DISCOVERY_LIMIT', /requests/);
      assert.equal(env.urls().length, 2);
      assert.equal(env.routeChecks(), 2);
    });
  });

  test('an exhausted experiment budget stops navigation before transport', async () => {
    await withTree(chainTree(3), { budget: 2 }, async (env) => {
      const ctx = createCommandContext();
      const f1 = await listFolder(ctx, env.client, await listRoot(ctx, env.client), id(1));
      await rejectsCode(listFolder(ctx, env.client, f1, id(2)), 'POLICY_VIOLATION', /budget exhausted/);
      assert.equal(env.urls().length, 2);
      assert.equal(env.routeChecks(), 2);
    });
  });

  test('10 requests per command cover the root plus 8 levels plus one more', async () => {
    await withTree(chainTree(8), { budget: 9 }, async (env) => {
      const ctx = createCommandContext();
      await resolveFolderPath(ctx, env.client, Array.from({ length: 8 }, (_, i) => id(i + 1)));
      assert.equal(commandRequestsUsed(ctx), 9);
    });
  });
});

describe('endpoint policies', () => {
  test('B1 promotion: a production-policy client lists a folder with the trailing-slash form only, one route check per request', async () => {
    await withTree(basic(), { production: true }, async (env) => {
      const ctx = createCommandContext();
      const root = await listRoot(ctx, env.client);
      await listFolder(ctx, env.client, root, id(1));
      assert.deepEqual(env.urls(), ['/documents/', `/documents/${sid(1)}/`]);
      assert.equal(env.routeChecks(), 2);
      assert.equal(commandRequestsUsed(ctx), 2);
    });
  });

  test('a production-policy client still refuses an identifier that is not a folder of the fresh parent listing, before any request', async () => {
    await withTree(basic(), { production: true }, async (env) => {
      const ctx = createCommandContext();
      const root = await listRoot(ctx, env.client);
      await rejectsCode(listFolder(ctx, env.client, root, id(9999)), 'SELECTION_REFUSED', /not found in the fresh parent listing/);
      assert.deepEqual(env.urls(), ['/documents/']);
      assert.equal(commandRequestsUsed(ctx), 1);
    });
  });

  test('the production client permits exactly the promoted nested-listing form', () => {
    assert.equal(listingAccessFor(createUsbWebClient()).folderTemplate, 'listFolderCandidateTrailingSlash');
  });

  test('unknown client objects are refused', async () => {
    const fake = { target: 'x', listRoot: async () => { throw new Error('never'); } } as unknown as UsbWebClient;
    await rejectsCode(listRoot(createCommandContext(), fake), 'POLICY_VIOLATION', /unknown client/);
  });

  test('evidence from one client cannot seed navigation with another client', async () => {
    await withTree(basic(), {}, async (env) => {
      const other = createClientForPolicy(createLoopbackExperimentPolicy(env.mock.port, 'nested-listing-trailing-slash', 9));
      const ctx = createCommandContext();
      const root = await listRoot(ctx, env.client);
      await rejectsCode(listFolder(ctx, other, root, id(1)), 'SELECTION_REFUSED', /another client/);
      assert.equal(env.urls().length, 1);
    });
  });
});

describe('evidence freshness and command contexts', () => {
  test('re-listing a folder makes earlier evidence (and its descendants) stale', async () => {
    await withTree(basic(), {}, async (env) => {
      const ctx = createCommandContext();
      const root1 = await listRoot(ctx, env.client);
      const alpha = await listFolder(ctx, env.client, root1, id(1));
      assert.ok(isEvidenceCurrent(root1) && isEvidenceCurrent(alpha));
      await listRoot(ctx, env.client);
      assert.equal(isEvidenceCurrent(root1), false);
      assert.equal(isEvidenceCurrent(alpha), false, 'derived from a superseded parent listing');
      await rejectsCode(listFolder(ctx, env.client, root1, id(2)), 'SELECTION_REFUSED', /stale/);
    });
  });

  test('evidence from another command, a closed command or a forged token is refused', async () => {
    await withTree(basic(), {}, async (env) => {
      const ctxA = createCommandContext();
      const ctxB = createCommandContext();
      const rootA = await listRoot(ctxA, env.client);
      await rejectsCode(listFolder(ctxB, env.client, rootA, id(1)), 'SELECTION_REFUSED', /another command/);
      for (const forged of [{}, Object.create(rootA as object), { ...rootA }]) {
        await rejectsCode(listFolder(ctxA, env.client, forged as ListingEvidence, id(1)), 'SELECTION_REFUSED', /invalid listing evidence/);
      }
      closeCommandContext(ctxA);
      assert.equal(isEvidenceCurrent(rootA), false);
      assert.throws(() => evidenceEntries(ctxA, rootA), /closed/);
      assert.equal(env.urls().length, 1);
    });
  });

  test('invalid, closed or cancelled contexts send nothing', async () => {
    await withTree(basic(), {}, async (env) => {
      await rejectsCode(listRoot({} as CommandContext, env.client), 'SELECTION_REFUSED', /invalid command context/);
      const closed = createCommandContext();
      closeCommandContext(closed);
      await rejectsCode(listRoot(closed, env.client), 'SELECTION_REFUSED', /closed/);
      const controller = new AbortController();
      controller.abort();
      await rejectsCode(listRoot(createCommandContext({ signal: controller.signal }), env.client), 'CANCELLED');
      assert.equal(env.urls().length, 0);
      assert.equal(env.routeChecks(), 0);
    });
  });
});

describe('cancellation between requests', () => {
  test('cancelling before the next level sends nothing further', async () => {
    await withTree(basic(), {}, async (env) => {
      const controller = new AbortController();
      const ctx = createCommandContext({ signal: controller.signal });
      const root = await listRoot(ctx, env.client);
      controller.abort();
      await rejectsCode(listFolder(ctx, env.client, root, id(1)), 'CANCELLED');
      assert.deepEqual(env.urls(), ['/documents/']);
      assert.equal(isEvidenceCurrent(root), false);
    });
  });

  test('a listing whose response arrives after cancellation is discarded (no evidence returned)', async () => {
    const controller = new AbortController();
    const onRequest = (url: string) => { if (url !== '/documents/') controller.abort(); };
    await withTree(basic(), { onRequest }, async (env) => {
      const ctx = createCommandContext({ signal: controller.signal });
      const root = await listRoot(ctx, env.client);
      await rejectsCode(listFolder(ctx, env.client, root, id(1)), 'CANCELLED');
      assert.equal(env.urls().length, 2, 'the in-flight request completed, but its result was discarded');
    });
  });

  test('a parent listing superseded while a folder listing is in flight makes the result stale', async () => {
    let supersede: (() => Promise<unknown>) | null = null;
    const onRequest = async (url: string) => { if (url !== '/documents/' && supersede) { const s = supersede; supersede = null; await s(); } };
    await withTree(basic(), { onRequest }, async (env) => {
      const ctx = createCommandContext();
      const root = await listRoot(ctx, env.client);
      supersede = () => listRoot(ctx, env.client);
      await rejectsCode(listFolder(ctx, env.client, root, id(1)), 'SELECTION_REFUSED', /stale/);
    });
  });

  test('cancelling while a listing is in flight discards its result and stops the walk', async () => {
    const controller = new AbortController();
    const onRequest = (url: string) => { if (url !== '/documents/') controller.abort(); };
    await withTree(basic(), { onRequest }, async (env) => {
      const ctx = createCommandContext({ signal: controller.signal });
      await rejectsCode(resolveFolderPath(ctx, env.client, [id(1), id(11)]), 'CANCELLED');
      assert.deepEqual(env.urls(), ['/documents/', `/documents/${sid(1)}/`]);
    });
  });
});

describe('privacy of discovery errors', () => {
  test('errors carry no identifiers and no names', async () => {
    const t = tree([[null, [folder(1, null, SENTINEL_NAME)]], [1, [doc(12, 99, SENTINEL_NAME)]]]);
    await withTree(t, {}, async (env) => {
      const ctx = createCommandContext();
      const root = await listRoot(ctx, env.client, { includeNames: true });
      for (const attempt of [
        () => listFolder(ctx, env.client, root, id(1)),
        () => listFolder(ctx, env.client, root, id(5)),
        async () => selectByName(ctx, root, SENTINEL_NAME, 'document'),
      ]) {
        try {
          await attempt();
          assert.fail('expected an error');
        } catch (err) {
          assert.ok(err instanceof BridgeError);
          const text = `${err.message} ${JSON.stringify(err.details)}`;
          assert.ok(!text.includes(SENTINEL_NAME) && !text.includes('00000000-0000-4000-8000'), text);
        }
      }
    });
  });
});
