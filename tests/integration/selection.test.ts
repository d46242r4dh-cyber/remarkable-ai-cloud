// Stage 1C-4: notebook selection and the export authorization foundation, over
// loopback mock servers with SYNTHETIC trees and SYNTHETIC allowlist entries.
// No allowlist file is read or written; no download is performed.

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { createClientForPolicy } from '../../src/device/usbWebClient.ts';
import type { UsbWebClient } from '../../src/device/usbWebClient.ts';
import { listFolder, listRoot, resolveFolderPath } from '../../src/device/discovery.ts';
import { closeCommandContext, createCommandContext } from '../../src/device/commandContext.ts';
import type { CommandContext } from '../../src/device/commandContext.ts';
import { documentIdValue, parseDocumentId } from '../../src/device/identifiers.ts';
import type { DocumentId } from '../../src/device/identifiers.ts';
import { isSelectionCurrent, selectById, selectByName, selectedId } from '../../src/device/selection.ts';
import type { ExpectedKind, Selection } from '../../src/device/selection.ts';
import {
  EXPORT_MAX_FOLDER_DEPTH,
  MAX_ALLOWLIST_ENTRIES,
  authorizeExport,
  createExportAllowlist,
  redeemExportAuthorization,
} from '../../src/device/exportAuthorization.ts';
import type { ExportAllowlist, ExportAuthorization } from '../../src/device/exportAuthorization.ts';
import { createLoopbackExperimentPolicy } from '../../src/safety/networkGuard.ts';
import { BridgeError } from '../../src/errors.ts';
import { SENTINEL_NAME } from '../fixtures/synthetic.ts';
import { STAMP, chainTree, doc, folder, sid, treeHandler } from '../fixtures/syntheticTree.ts';
import type { Raw, Tree } from '../fixtures/syntheticTree.ts';
import { noOpenServers, startMockTablet } from '../helpers/mockTablet.ts';
import type { MockTablet } from '../helpers/mockTablet.ts';

after(() => assert.ok(noOpenServers(), 'a mock server was left open'));

const id = (n: number): DocumentId => parseDocumentId(sid(n));

async function withTree(tree: Tree, fn: (mock: MockTablet, client: UsbWebClient) => Promise<void>, budget = 9): Promise<void> {
  const mock = await startMockTablet(treeHandler(tree, 'trailing-slash'));
  try {
    const policy = createLoopbackExperimentPolicy(mock.port, 'nested-listing-trailing-slash', budget);
    await fn(mock, createClientForPolicy(policy, { timeoutMs: 2000 }));
  } finally {
    await mock.close();
  }
}

function refused(fn: () => unknown, reason?: RegExp, code = 'SELECTION_REFUSED'): BridgeError {
  let caught: unknown;
  assert.throws(fn, (err: unknown) => {
    caught = err;
    assert.ok(err instanceof BridgeError, `expected BridgeError, got ${String(err)}`);
    assert.equal(err.code, code, err.message);
    if (reason) assert.match(err.message, reason);
    return true;
  });
  return caught as BridgeError;
}

const unknownType: Raw = { ...doc(40, 1, 'Template Thing'), Type: 'TemplateType' };
const conflicting: Raw = { ...doc(41, 1), VisibleName: 'Conflict A', VissibleName: 'Conflict B' };
const noParent: Raw = (() => { const r = doc(42, 1, 'Orphan'); delete r.Parent; return r; })();
const noStamp: Raw = (() => { const r = doc(43, 1, 'No Stamp'); delete r.ModifiedClient; return r; })();

/** root: folder 1 "Work", folder 2 "Work Copy"; folder 1: documents and edge cases. */
const sampleTree = (): Tree => new Map<number | null, Raw[]>([
  [null, [folder(1, null, 'Work'), folder(2, null, 'Work Copy'), doc(3, null, 'Root Note')]],
  [1, [
    doc(10, 1, 'Lab Notes Synthetic'),
    doc(11, 1, 'Twin'),
    doc(12, 1, 'Twin'),
    folder(13, 1, 'Sub Folder'),
    unknownType,
    conflicting,
    noParent,
    noStamp,
  ]],
  [2, [doc(20, 2, 'Lab Notes Synthetic')]],
  [13, []],
]);

async function inWork(fn: (ctx: CommandContext, work: Awaited<ReturnType<typeof listFolder>>, client: UsbWebClient, mock: MockTablet) => Promise<void> | void): Promise<void> {
  await withTree(sampleTree(), async (mock, client) => {
    const ctx = createCommandContext();
    const work = await resolveFolderPath(ctx, client, [id(1)], { includeNames: true });
    await fn(ctx, work, client, mock);
  });
}

const allowlistFor = (docN: number, path: number[]): ExportAllowlist =>
  createExportAllowlist([{ docId: sid(docN), folderPath: path.map(sid) }]);

describe('selection by identifier', () => {
  test('selects exactly the entry with that ID in the fresh listing', async () => {
    await inWork((ctx, work) => {
      const selection = selectById(ctx, work, id(10), 'document');
      assert.equal(documentIdValue(selectedId(ctx, selection)), sid(10));
      assert.ok(isSelectionCurrent(selection));
      assert.deepEqual(Reflect.ownKeys(selection), []);
    });
  });

  test('an identifier not in the fresh listing is refused (no historical-ID selection)', async () => {
    await inWork((ctx, work) => {
      refused(() => selectById(ctx, work, id(20), 'document'), /not found in the fresh listing/);
      refused(() => selectById(ctx, work, id(999), 'document'), /not found/);
    });
  });

  test('raw strings and forged identifiers are refused', async () => {
    await inWork((ctx, work) => {
      for (const bad of [sid(10), {}, { value: sid(10) }]) {
        refused(() => selectById(ctx, work, bad as unknown as DocumentId, 'document'), /invalid identifier/);
      }
    });
  });

  test('a folder is never treated as a document, nor a document as a folder', async () => {
    await inWork((ctx, work) => {
      refused(() => selectById(ctx, work, id(13), 'document'), /folder, not a document/);
      refused(() => selectById(ctx, work, id(10), 'folder'), /document, not a folder/);
    });
  });

  test('unknown entry types and unusable entries cannot be selected', async () => {
    await inWork((ctx, work) => {
      refused(() => selectById(ctx, work, id(40), 'document'), /unknown entry type/);
      refused(() => selectById(ctx, work, id(42), 'document'), /unusable/);
    });
  });

  test('the expected kind must be exactly document or folder', async () => {
    await inWork((ctx, work) => {
      for (const kind of ['other', 'Document', '', undefined]) {
        refused(() => selectById(ctx, work, id(10), kind as ExpectedKind), /invalid expected entry kind/);
      }
    });
  });
});

describe('selection by exact name', () => {
  test('selects the single exact match within the explicitly listed folder', async () => {
    await inWork((ctx, work) => {
      assert.equal(documentIdValue(selectedId(ctx, selectByName(ctx, work, 'Lab Notes Synthetic', 'document'))), sid(10));
    });
  });

  test('duplicate names are ambiguous and the first match is never chosen', async () => {
    await inWork((ctx, work) => refused(() => selectByName(ctx, work, 'Twin', 'document'), /ambiguous/));
  });

  test('no fuzzy, case-insensitive, trimmed or prefix matching', async () => {
    await inWork((ctx, work) => {
      for (const near of ['lab notes synthetic', 'Lab Notes Synthetic ', 'Lab Notes', 'Lab  Notes Synthetic', 'Lab Notes Synthetic​']) {
        refused(() => selectByName(ctx, work, near, 'document'), /not found/);
      }
    });
  });

  test('conflicting VisibleName / VissibleName for a matching entry are refused', async () => {
    await inWork((ctx, work) => {
      refused(() => selectByName(ctx, work, 'Conflict A', 'document'), /conflicting names/);
      refused(() => selectByName(ctx, work, 'Conflict B', 'document'), /conflicting names/);
    });
  });

  test('names in other folders are not considered', async () => {
    await withTree(sampleTree(), async (_mock, client) => {
      const ctx = createCommandContext();
      const root = await listRoot(ctx, client, { includeNames: true });
      refused(() => selectByName(ctx, root, 'Lab Notes Synthetic', 'document'), /not found/);
    });
  });

  test('name selection requires a listing fetched with names; folders and unknown types are refused', async () => {
    await withTree(sampleTree(), async (_mock, client) => {
      const ctx = createCommandContext();
      const work = await resolveFolderPath(ctx, client, [id(1)]);
      refused(() => selectByName(ctx, work, 'Lab Notes Synthetic', 'document'), /names were not retained/);
    });
    await inWork((ctx, work) => {
      refused(() => selectByName(ctx, work, 'Sub Folder', 'document'), /folder, not a document/);
      refused(() => selectByName(ctx, work, 'Template Thing', 'document'), /unknown entry type/);
      refused(() => selectByName(ctx, work, 'Orphan', 'document'), /unusable/);
      for (const bad of ['', 7, null]) refused(() => selectByName(ctx, work, bad as string, 'document'), /invalid name/);
    });
  });
});

describe('export allowlist validation (synthetic entries only)', () => {
  test('accepts a valid allowlist of IDs only', () => {
    assert.equal(EXPORT_MAX_FOLDER_DEPTH, 7);
    createExportAllowlist([{ docId: sid(10), folderPath: [sid(1)] }, { docId: sid(3), folderPath: [] }]);
    createExportAllowlist([{ docId: sid(99), folderPath: Array.from({ length: 7 }, (_, i) => sid(i + 1)) }]);
  });

  test('refuses malformed allowlists, with errors that name no identifier', () => {
    const cases: [unknown, RegExp][] = [
      [{}, /not an array/],
      [[], /entry count/],
      [Array.from({ length: MAX_ALLOWLIST_ENTRIES + 1 }, (_, i) => ({ docId: sid(i + 1), folderPath: [] })), /entry count/],
      [[null], /not an object/],
      [[new (class Entry { docId = sid(10); folderPath = []; })()], /not an object/],
      [[{ docId: sid(10) }], /exactly docId and folderPath/],
      [[{ docId: sid(10), folderPath: [], name: SENTINEL_NAME }], /exactly docId and folderPath/],
      [[{ docId: sid(0xabc).toUpperCase(), folderPath: [] }], /invalid identifier/],
      [[{ docId: sid(10), folderPath: [` ${sid(1)}`] }], /invalid identifier/],
      [[{ docId: sid(10), folderPath: sid(1) }], /not an array/],
      [[{ docId: sid(10), folderPath: Array.from({ length: 8 }, (_, i) => sid(i + 1)) }], /too deep/],
      [[{ docId: sid(10), folderPath: [sid(1), sid(1)] }], /repeats/],
      [[{ docId: sid(10), folderPath: [sid(10)] }], /repeats/],
      [[{ docId: sid(10), folderPath: [] }, { docId: sid(10), folderPath: [sid(1)] }], /duplicate docId/],
    ];
    for (const [data, reason] of cases) {
      const err = refused(() => createExportAllowlist(data), reason);
      const text = `${err.message} ${JSON.stringify(err.details)}`;
      assert.ok(!text.includes('00000000-0000-4000-8000') && !text.includes(SENTINEL_NAME), text);
    }
  });

  test('allowlists are opaque and cannot be forged', async () => {
    const real = allowlistFor(10, [1]);
    assert.deepEqual(Reflect.ownKeys(real), []);
    assert.equal(JSON.stringify(real), '{}');
    await inWork((ctx, work) => {
      const selection = selectById(ctx, work, id(10), 'document');
      for (const forged of [{}, { ...real }, Object.create(real as object), [{ docId: sid(10), folderPath: [sid(1)] }]]) {
        refused(() => authorizeExport(ctx, forged as ExportAllowlist, selection), /invalid allowlist/);
      }
    });
  });
});

describe('export authorization', () => {
  test('an allowlisted document in its allowlisted folder is authorized and redeemed once', async () => {
    await inWork((ctx, work) => {
      const authorization = authorizeExport(ctx, allowlistFor(10, [1]), selectByName(ctx, work, 'Lab Notes Synthetic', 'document'));
      const target = redeemExportAuthorization(ctx, authorization);
      assert.equal(documentIdValue(target.docId), sid(10));
      assert.equal(documentIdValue(target.parentId!), sid(1));
      assert.deepEqual(target.folderPath.map(documentIdValue), [sid(1)]);
      assert.deepEqual(target.modifiedClientBefore, { status: 'known', value: STAMP });
      refused(() => redeemExportAuthorization(ctx, authorization), /already used/);
    });
  });

  test('missing ModifiedClient is carried as unknown, not guessed', async () => {
    await inWork((ctx, work) => {
      const target = redeemExportAuthorization(ctx, authorizeExport(ctx, allowlistFor(43, [1]), selectById(ctx, work, id(43), 'document')));
      assert.deepEqual(target.modifiedClientBefore, { status: 'unknown', reason: 'missing' });
    });
  });

  test('root documents are authorized with an empty folder path', async () => {
    await withTree(sampleTree(), async (_mock, client) => {
      const ctx = createCommandContext();
      const root = await listRoot(ctx, client);
      const target = redeemExportAuthorization(ctx, authorizeExport(ctx, allowlistFor(3, []), selectById(ctx, root, id(3), 'document')));
      assert.equal(target.parentId, null);
      assert.deepEqual(target.folderPath, []);
    });
  });

  test('documents not on the allowlist are refused', async () => {
    await inWork((ctx, work) => {
      refused(() => authorizeExport(ctx, allowlistFor(10, [1]), selectById(ctx, work, id(43), 'document')), /not on the export allowlist/);
    });
  });

  test('the walked folder path must equal the allowlisted path exactly', async () => {
    await inWork((ctx, work) => {
      const selection = selectById(ctx, work, id(10), 'document');
      for (const path of [[], [2], [1, 13], [13]]) {
        refused(() => authorizeExport(ctx, allowlistFor(10, path), selection), /folder path does not match/);
      }
    });
  });

  test('the same document ID in a different folder does not satisfy the allowlist', async () => {
    // Document 20 lives in folder 2; an allowlist placing it in folder 1 must not authorize it.
    await withTree(sampleTree(), async (_mock, client) => {
      const ctx = createCommandContext();
      const f2 = await resolveFolderPath(ctx, client, [id(2)]);
      refused(() => authorizeExport(ctx, allowlistFor(20, [1]), selectById(ctx, f2, id(20), 'document')), /folder path does not match/);
    });
  });

  test('folders cannot be authorized for export', async () => {
    await inWork((ctx, work) => {
      const folderSelection = selectById(ctx, work, id(13), 'folder');
      refused(() => authorizeExport(ctx, createExportAllowlist([{ docId: sid(13), folderPath: [sid(1)] }]), folderSelection), /not a document/);
    });
  });

  test('depth 7 is exportable; deeper documents are not', async () => {
    await withTree(chainTree(7), async (_mock, client) => {
      const ctx = createCommandContext();
      const path = Array.from({ length: 7 }, (_, i) => i + 1);
      const deepest = await resolveFolderPath(ctx, client, path.map(id));
      authorizeExport(ctx, allowlistFor(1007, path), selectById(ctx, deepest, id(1007), 'document'));
    });
    await withTree(chainTree(8), async (_mock, client) => {
      const ctx = createCommandContext();
      const path = Array.from({ length: 8 }, (_, i) => i + 1);
      const deepest = await resolveFolderPath(ctx, client, path.map(id));
      const selection = selectById(ctx, deepest, id(1008), 'document');
      refused(() => authorizeExport(ctx, allowlistFor(1008, path.slice(0, 7)), selection), /too deep/);
    });
  });
});

describe('fresh-listing evidence and provenance', () => {
  test('re-listing the folder makes selections and authorizations stale', async () => {
    await inWork(async (ctx, work, client) => {
      const selection = selectById(ctx, work, id(10), 'document');
      const authorization = authorizeExport(ctx, allowlistFor(10, [1]), selection);
      const root = await listRoot(ctx, client); // supersedes the root listing the work folder came from
      void root;
      assert.equal(isSelectionCurrent(selection), false);
      refused(() => authorizeExport(ctx, allowlistFor(10, [1]), selection), /stale/);
      refused(() => redeemExportAuthorization(ctx, authorization), /stale/);
    });
  });

  test('stale evidence cannot produce new selections', async () => {
    await inWork(async (ctx, work, client) => {
      await resolveFolderPath(ctx, client, [id(1)]);
      refused(() => selectById(ctx, work, id(10), 'document'), /stale/);
    });
  });

  test('forged, copied or proxied selections are refused', async () => {
    await inWork((ctx, work) => {
      const real = selectById(ctx, work, id(10), 'document');
      for (const forged of [{}, { ...real }, Object.create(real as object), new Proxy(real as object, {}), JSON.parse(JSON.stringify(real))]) {
        refused(() => authorizeExport(ctx, allowlistFor(10, [1]), forged as Selection), /invalid selection/);
        assert.equal(isSelectionCurrent(forged), false);
      }
    });
  });

  test('forged or copied authorizations are refused', async () => {
    await inWork((ctx, work) => {
      const real = authorizeExport(ctx, allowlistFor(10, [1]), selectById(ctx, work, id(10), 'document'));
      for (const forged of [{}, { ...real }, Object.create(real as object), new Proxy(real as object, {})]) {
        refused(() => redeemExportAuthorization(ctx, forged as ExportAuthorization), /invalid authorization/);
      }
      redeemExportAuthorization(ctx, real); // the genuine one is still usable once
    });
  });

  test('selections and authorizations cannot cross command contexts', async () => {
    await withTree(sampleTree(), async (_mock, client) => {
      const ctxA = createCommandContext();
      const ctxB = createCommandContext();
      const workA = await resolveFolderPath(ctxA, client, [id(1)]);
      const selection = selectById(ctxA, workA, id(10), 'document');
      const authorization = authorizeExport(ctxA, allowlistFor(10, [1]), selection);
      refused(() => selectById(ctxB, workA, id(10), 'document'), /another command/);
      refused(() => authorizeExport(ctxB, allowlistFor(10, [1]), selection), /another command/);
      refused(() => redeemExportAuthorization(ctxB, authorization), /another command/);
    });
  });

  test('a closed command invalidates its selections and authorizations', async () => {
    await inWork((ctx, work) => {
      const selection = selectById(ctx, work, id(10), 'document');
      const authorization = authorizeExport(ctx, allowlistFor(10, [1]), selection);
      closeCommandContext(ctx);
      assert.equal(isSelectionCurrent(selection), false);
      refused(() => authorizeExport(ctx, allowlistFor(10, [1]), selection), /closed/);
      refused(() => redeemExportAuthorization(ctx, authorization), /closed/);
    });
  });

  test('a cancelled command invalidates its selections and authorizations', async () => {
    await withTree(sampleTree(), async (_mock, client) => {
      const controller = new AbortController();
      const ctx = createCommandContext({ signal: controller.signal });
      const work = await resolveFolderPath(ctx, client, [id(1)]);
      const authorization = authorizeExport(ctx, allowlistFor(10, [1]), selectById(ctx, work, id(10), 'document'));
      controller.abort();
      refused(() => redeemExportAuthorization(ctx, authorization), undefined, 'CANCELLED');
    });
  });

  test('invalid command contexts are refused', async () => {
    await inWork((ctx, work) => {
      const selection = selectById(ctx, work, id(10), 'document');
      for (const forged of [{}, null, Object.create(ctx as object)]) {
        refused(() => selectById(forged as CommandContext, work, id(10), 'document'), /invalid command context/);
        refused(() => authorizeExport(forged as CommandContext, allowlistFor(10, [1]), selection), /invalid command context/);
      }
    });
  });

  test('the allowlist alone never authorizes anything: refusals before any listing send nothing', async () => {
    await withTree(sampleTree(), async (mock) => {
      const ctx = createCommandContext();
      refused(() => authorizeExport(ctx, allowlistFor(10, [1]), {} as Selection), /invalid selection/);
      assert.equal(mock.requests.length, 0);
    });
  });
});

describe('privacy of selection and authorization', () => {
  test('selections, authorizations and targets do not serialize names', async () => {
    await withTree(new Map<number | null, Raw[]>([[null, [doc(5, null, SENTINEL_NAME)]]]), async (_mock, client) => {
      const ctx = createCommandContext();
      const root = await listRoot(ctx, client, { includeNames: true });
      const selection = selectByName(ctx, root, SENTINEL_NAME, 'document');
      const authorization = authorizeExport(ctx, allowlistFor(5, []), selection);
      const target = redeemExportAuthorization(ctx, authorization);
      for (const value of [selection, authorization, target]) {
        assert.ok(!JSON.stringify(value).includes(SENTINEL_NAME));
        assert.ok(!inspect(value, { depth: 6, showHidden: true }).includes(SENTINEL_NAME));
      }
    });
  });

  test('refusal messages contain no names or identifiers', async () => {
    await inWork((ctx, work) => {
      for (const attempt of [
        () => selectByName(ctx, work, SENTINEL_NAME, 'document'),
        () => selectByName(ctx, work, 'Twin', 'document'),
        () => authorizeExport(ctx, allowlistFor(10, [2]), selectById(ctx, work, id(10), 'document')),
        () => authorizeExport(ctx, allowlistFor(11, [1]), selectById(ctx, work, id(10), 'document')),
      ]) {
        const err = refused(attempt);
        const text = `${err.message} ${JSON.stringify(err.details)}`;
        assert.ok(!text.includes(SENTINEL_NAME) && !text.includes('Twin') && !text.includes('00000000-0000-4000-8000'), text);
      }
    });
  });
});
