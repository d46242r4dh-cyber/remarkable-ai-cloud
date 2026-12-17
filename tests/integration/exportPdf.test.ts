// Stage 1C-5: export orchestration end to end, against loopback mock tablets
// serving SYNTHETIC trees and SYNTHETIC PDFs, into fresh temporary store roots.
// No physical tablet, no real data directory, no real notebook content.

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { compareModifiedClient, exportPdf, exportRequestCount } from '../../src/export/exportPdf.ts';
import type { ExportOptions } from '../../src/export/exportPdf.ts';
import { createClientForPolicy } from '../../src/device/usbWebClient.ts';
import type { UsbWebClient } from '../../src/device/usbWebClient.ts';
import { createLoopbackExportTestPolicy, createLoopbackTestPolicy, experimentBudgetRemaining } from '../../src/safety/networkGuard.ts';
import type { NetworkPolicy } from '../../src/safety/networkGuard.ts';
import { closeCommandContext, commandRequestsUsed, createCommandContext } from '../../src/device/commandContext.ts';
import type { CommandContext } from '../../src/device/commandContext.ts';
import { createExportAllowlist } from '../../src/device/exportAuthorization.ts';
import type { ExportAllowlist } from '../../src/device/exportAuthorization.ts';
import { parseDocumentId } from '../../src/device/identifiers.ts';
import type { DocumentId } from '../../src/device/identifiers.ts';
import { docKeyFor, inspectStorage, openSnapshotStore } from '../../src/storage/snapshotStore.ts';
import type { SnapshotStore, StorageTestHooks } from '../../src/storage/snapshotStore.ts';
import { parseManifest } from '../../src/storage/manifest.ts';
import { BridgeError } from '../../src/errors.ts';
import { STAMP, doc, folder, sid } from '../fixtures/syntheticTree.ts';
import type { Raw, Tree } from '../fixtures/syntheticTree.ts';
import { syntheticPdf } from '../fixtures/syntheticPdf.ts';
import { SENTINEL_NAME } from '../fixtures/synthetic.ts';
import { noOpenServers, withMockTablet } from '../helpers/mockTablet.ts';
import type { MockTablet } from '../helpers/mockTablet.ts';
import { allTempRootsRemoved, listFiles, makeTempRoot, removeTempRoot } from '../helpers/tempDir.ts';

after(() => {
  assert.ok(noOpenServers(), 'a mock server was left open');
  assert.ok(allTempRootsRemoved(), 'a temporary directory was left behind');
});

const PDF = syntheticPdf({ padBytes: 16 * 1024 });
const PLENTY: StorageTestHooks = { freeBytes: 100 * 1024 * 1024 * 1024 };
const LATER = '2026-01-02T00:00:00.000Z';

/** A tablet whose tree can change between requests; serves the PDF at the download path. */
interface Tablet {
  tree: Tree;
  pdf: (id: string) => ((req: IncomingMessage, res: ServerResponse) => void) | null;
  /** Called with the request index (0-based) before answering; may mutate the tree. */
  onRequest?: (index: number, url: string) => void;
  /** Listing status override for a request index. */
  failListingAt?: number;
}

function servePdf(bytes: Uint8Array, headers: Record<string, string | number> = {}) {
  return (_req: IncomingMessage, res: ServerResponse) => {
    res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': bytes.byteLength, ...headers });
    res.end(bytes);
  };
}

function tabletHandler(tablet: Tablet, form: 'trailing-slash' | 'no-slash') {
  let index = 0;
  return (req: IncomingMessage, res: ServerResponse) => {
    const i = index++;
    const url = req.url ?? '';
    tablet.onRequest?.(i, url);
    const download = /^\/download\/([0-9a-f-]{36})\/placeholder$/.exec(url);
    if (download !== null) {
      const handler = tablet.pdf(download[1]!);
      if (handler === null) {
        res.writeHead(404, { 'content-type': 'application/json' });
        res.end('[]');
      } else {
        handler(req, res);
      }
      return;
    }
    let key: number | null | undefined;
    if (url === '/documents/') key = null;
    else {
      for (const k of tablet.tree.keys()) {
        if (k === null) continue;
        const p = form === 'trailing-slash' ? `/documents/${sid(k)}/` : `/documents/${sid(k)}`;
        if (p === url) key = k;
      }
    }
    if (key === undefined || tablet.failListingAt === i) {
      res.writeHead(tablet.failListingAt === i ? 500 : 404, { 'content-type': 'application/json' });
      res.end('[]');
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(tablet.tree.get(key) ?? []));
  };
}

interface Run {
  mock: MockTablet;
  root: string;
  store: SnapshotStore;
  ctx: CommandContext;
  client: UsbWebClient;
  policy: NetworkPolicy;
}

async function scenario<T>(
  tablet: Tablet,
  options: { form?: 'trailing-slash' | 'no-slash'; folders?: boolean; budget?: number; hooks?: StorageTestHooks; ctx?: CommandContext },
  fn: (run: Run) => Promise<T>,
): Promise<T> {
  const form = options.form ?? 'trailing-slash';
  return withMockTablet(tabletHandler(tablet, form), async (mock) => {
    const root = makeTempRoot();
    try {
      const store = await openSnapshotStore({ testRoot: root, testHooks: { ...PLENTY, ...(options.hooks ?? {}) } });
      const template = options.folders === false ? null : form === 'trailing-slash' ? 'listFolderCandidateTrailingSlash' : 'listFolderCandidateNoSlash';
      const policy = createLoopbackExportTestPolicy(mock.port, template, options.budget ?? 20);
      const client = createClientForPolicy(policy);
      const ctx = options.ctx ?? createCommandContext();
      return await fn({ mock, root, store, ctx, client, policy });
    } finally {
      removeTempRoot(root);
    }
  });
}

/** Root contains folder 1 (and a decoy doc); folder 1 contains doc 100 (target) and doc 101. */
function nestedTree(): Tree {
  return new Map<number | null, Raw[]>([
    [null, [folder(1, null), doc(50, null, SENTINEL_NAME)]],
    [1, [doc(100, 1, SENTINEL_NAME), doc(101, 1)]],
  ]);
}

function rootTree(): Tree {
  return new Map<number | null, Raw[]>([[null, [doc(100, null, SENTINEL_NAME), folder(1, null)]]]);
}

const TARGET = parseDocumentId(sid(100));

function allow(docN: number, pathNs: number[]): ExportAllowlist {
  return createExportAllowlist([{ docId: sid(docN), folderPath: pathNs.map(sid) }]);
}

function only(id: DocumentId, bytes: Uint8Array = PDF) {
  return (requested: string) => (requested === sid(100) && id === TARGET ? servePdf(bytes) : null);
}

function code(expected: string, extra: (e: BridgeError) => boolean = () => true) {
  return (err: unknown) => {
    assert.ok(err instanceof BridgeError, String(err));
    assert.equal(err.code, expected, `${err.code}: ${err.message} ${JSON.stringify(err.details)}`);
    assert.ok(extra(err), JSON.stringify(err.details));
    return true;
  };
}

/** Nothing published, no staging left, no lock left. */
function assertNothingKept(root: string): void {
  const files = listFiles(root).filter((f) => !f.endsWith('/'));
  assert.deepEqual(files, [], `files left: ${files.join(', ')}`);
}

function setStamp(tree: Tree, key: number | null, n: number, value: unknown): void {
  const entries = tree.get(key)!;
  const index = entries.findIndex((e) => e.ID === sid(n));
  const copy = { ...entries[index]! };
  if (value === undefined) delete copy.ModifiedClient;
  else copy.ModifiedClient = value;
  entries[index] = copy;
}

async function exportIt(run: Run, allowlist: ExportAllowlist, options: ExportOptions = {}) {
  return exportPdf(run.ctx, run.client, allowlist, TARGET, run.store, options);
}

describe('successful export', () => {
  test('a document in a folder: exact request sequence, manifest schema 1, read-only snapshot', async () => {
    const tablet: Tablet = { tree: nestedTree(), pdf: only(TARGET) };
    await scenario(tablet, {}, async (run) => {
      const outcome = await exportIt(run, allow(100, [1]));
      assert.equal(outcome.published, true);
      assert.equal(outcome.bytes, PDF.byteLength);
      assert.equal(outcome.sha256, createHash('sha256').update(PDF).digest('hex'));
      assert.equal(outcome.sourceMetadataEqual, true);
      assert.equal(outcome.formatValidation.ok, true);
      assert.equal(outcome.sameBytesAs, null);
      assert.equal(outcome.readOnlyApplied, true);
      assert.equal(outcome.cancelledAfterPublication, false);
      assert.equal(outcome.requestsUsed, exportRequestCount(1));
      assert.deepEqual(run.mock.requests.map((r) => `${r.method} ${r.url}`), [
        'GET /documents/',
        `GET /documents/${sid(1)}/`,
        `GET /download/${sid(100)}/placeholder`,
        `GET /documents/${sid(1)}/`,
      ]);
      assert.equal(commandRequestsUsed(run.ctx), 4);
      const dir = path.join(run.root, 'snapshots', docKeyFor(sid(100)), outcome.snapshotId);
      assert.deepEqual(fs.readFileSync(path.join(dir, 'export.pdf')), PDF);
      const manifest = parseManifest(fs.readFileSync(path.join(dir, 'manifest.json')));
      assert.ok(manifest);
      assert.equal(manifest.docId, sid(100));
      assert.equal(manifest.parentId, sid(1));
      assert.equal(manifest.modifiedClientBefore, STAMP);
      assert.equal(manifest.modifiedClientAfter, STAMP);
      assert.equal(manifest.sourceMetadataEqual, true);
      assert.equal(manifest.snapshotId, outcome.snapshotId);
      assert.equal(manifest.sha256, outcome.sha256);
      assert.equal(manifest.formatValidation.xrefTarget, 'pass');
      assert.equal(manifest.firmwareNote, null);
      assert.deepEqual(listFiles(path.join(run.root, 'staging')), [], 'no staging left');
      assert.equal(fs.existsSync(path.join(run.root, 'export.lock')), false, 'lock released');
    });
  });

  test('a document in the root (no-slash form policy): parent null, post-export root listing', async () => {
    const tablet: Tablet = { tree: rootTree(), pdf: only(TARGET) };
    await scenario(tablet, { form: 'no-slash' }, async (run) => {
      const outcome = await exportIt(run, allow(100, []));
      assert.equal(outcome.requestsUsed, 3);
      assert.deepEqual(run.mock.requests.map((r) => r.url), ['/documents/', `/download/${sid(100)}/placeholder`, '/documents/']);
      const dir = path.join(run.root, 'snapshots', docKeyFor(sid(100)), outcome.snapshotId);
      assert.equal(parseManifest(fs.readFileSync(path.join(dir, 'manifest.json')))!.parentId, null);
    });
  });

  test('a root document also exports with a policy that has no nested-listing form', async () => {
    const tablet: Tablet = { tree: rootTree(), pdf: only(TARGET) };
    await scenario(tablet, { folders: false }, async (run) => {
      assert.equal((await exportIt(run, allow(100, []))).published, true);
    });
  });

  test('unknown ModifiedClient before and after: published as "unknown" (not proof of anything)', async () => {
    const tree = rootTree();
    setStamp(tree, null, 100, undefined);
    await scenario({ tree, pdf: only(TARGET) }, {}, async (run) => {
      const outcome = await exportIt(run, allow(100, []));
      assert.equal(outcome.sourceMetadataEqual, 'unknown');
      const manifest = parseManifest(fs.readFileSync(path.join(run.root, 'snapshots', docKeyFor(sid(100)), outcome.snapshotId, 'manifest.json')))!;
      assert.equal(manifest.modifiedClientBefore, null);
      assert.equal(manifest.modifiedClientAfter, null);
    });
  });

  test('a second export with identical bytes records sameBytesAs and keeps both snapshots', async () => {
    const tablet: Tablet = { tree: rootTree(), pdf: only(TARGET) };
    await scenario(tablet, {}, async (run) => {
      const first = await exportIt(run, allow(100, []));
      const ctx2 = createCommandContext();
      const second = await exportPdf(ctx2, run.client, allow(100, []), TARGET, run.store);
      assert.equal(second.sameBytesAs, first.snapshotId);
      assert.notEqual(second.snapshotId, first.snapshotId);
      assert.equal((await inspectStorage(run.store)).snapshots, 2);
    });
  });

  test('no names reach the store, the outcome or the manifest', async () => {
    const tablet: Tablet = { tree: nestedTree(), pdf: only(TARGET) };
    await scenario(tablet, {}, async (run) => {
      const outcome = await exportIt(run, allow(100, [1]));
      assert.ok(!JSON.stringify(outcome).includes(SENTINEL_NAME));
      for (const file of listFiles(run.root).filter((f) => !f.endsWith('/'))) {
        const text = fs.readFileSync(path.join(run.root, file)).toString('latin1');
        assert.ok(!text.includes(SENTINEL_NAME) && !text.includes('Synthetic Notebook'), file);
        assert.ok(!text.includes('VissibleName') && !text.includes('VisibleName'), file);
      }
    });
  });

  test('errors carry no names, identifiers, paths or raw tablet text', async () => {
    const html = Buffer.from(`<html>${SENTINEL_NAME}${'x'.repeat(500)}</html>`, 'latin1');
    const tree = nestedTree();
    await scenario({ tree, pdf: only(TARGET, html) }, {}, async (run) => {
      const errors: unknown[] = [];
      await exportIt(run, allow(100, [1])).catch((e: unknown) => errors.push(e));
      await exportPdf(createCommandContext(), run.client, allow(101, []), TARGET, run.store).catch((e: unknown) => errors.push(e));
      assert.equal(errors.length, 2);
      for (const err of errors) {
        assert.ok(err instanceof BridgeError);
        const text = `${err.message} ${JSON.stringify(err.details)}`;
        for (const secret of [SENTINEL_NAME, sid(100), sid(1), run.root, 'Synthetic Notebook']) assert.ok(!text.includes(secret), `${err.code} leaks ${secret}`);
      }
    });
  });
});

describe('refusals before any tablet request', () => {
  test('a document not on the allowlist: no request, no storage change', async () => {
    await scenario({ tree: rootTree(), pdf: only(TARGET) }, {}, async (run) => {
      await assert.rejects(exportIt(run, allow(101, [])), code('SELECTION_REFUSED', (e) => e.details.reason === 'document is not on the export allowlist'));
      assert.equal(run.mock.connectionsSeen(), 0);
      assertNothingKept(run.root);
    });
  });

  test('a folder path the policy cannot list: no request', async () => {
    await scenario({ tree: nestedTree(), pdf: only(TARGET) }, { folders: false }, async (run) => {
      await assert.rejects(exportIt(run, allow(100, [1])), code('POLICY_VIOLATION'));
      assert.equal(run.mock.connectionsSeen(), 0);
    });
  });

  test('a client without download access: no request', async () => {
    await withMockTablet(tabletHandler({ tree: rootTree(), pdf: only(TARGET) }, 'trailing-slash'), async (mock) => {
      const root = makeTempRoot();
      try {
        const store = await openSnapshotStore({ testRoot: root, testHooks: PLENTY });
        const client = createClientForPolicy(createLoopbackTestPolicy(mock.port));
        await assert.rejects(exportPdf(createCommandContext(), client, allow(100, []), TARGET, store), code('POLICY_VIOLATION'));
        assert.equal(mock.connectionsSeen(), 0);
      } finally {
        removeTempRoot(root);
      }
    });
  });

  test('not enough command requests left for the whole sequence: no request', async () => {
    const ctx = createCommandContext({ maxRequests: 3 });
    await scenario({ tree: nestedTree(), pdf: only(TARGET) }, { ctx }, async (run) => {
      await assert.rejects(exportIt(run, allow(100, [1])), code('DISCOVERY_LIMIT', (e) => e.details.needed === 4));
      assert.equal(run.mock.connectionsSeen(), 0);
    });
  });

  test('storage preflight failures (lock present, low disk space): no request, lock not broken', async () => {
    await scenario({ tree: rootTree(), pdf: only(TARGET) }, {}, async (run) => {
      fs.writeFileSync(path.join(run.root, 'export.lock'), 'stale');
      await assert.rejects(exportIt(run, allow(100, [])), code('STORAGE_REFUSED'));
      assert.equal(fs.readFileSync(path.join(run.root, 'export.lock'), 'utf8'), 'stale');
      assert.equal(run.mock.connectionsSeen(), 0);
    });
    await scenario({ tree: rootTree(), pdf: only(TARGET) }, { hooks: { freeBytes: 1024 } }, async (run) => {
      await assert.rejects(exportIt(run, allow(100, [])), code('STORAGE_REFUSED', (e) => e.details.reason === 'not enough free disk space'));
      assert.equal(run.mock.connectionsSeen(), 0);
    });
  });

  test('a closed or cancelled context: no request', async () => {
    const closed = createCommandContext();
    closeCommandContext(closed);
    await scenario({ tree: rootTree(), pdf: only(TARGET) }, { ctx: closed }, async (run) => {
      await assert.rejects(exportIt(run, allow(100, [])), code('SELECTION_REFUSED'));
      assert.equal(run.mock.connectionsSeen(), 0);
    });
  });
});

describe('not published (D-H1 and identity checks); nothing of the run is kept', () => {
  test('ModifiedClient changed between the listings', async () => {
    const tree = rootTree();
    await scenario({ tree, pdf: only(TARGET), onRequest: (i) => { if (i === 2) setStamp(tree, null, 100, LATER); } }, {}, async (run) => {
      await assert.rejects(exportIt(run, allow(100, [])), code('EXPORT_SOURCE_CHANGED', (e) => e.details.reason === 'modified-client-changed'));
      assert.equal(run.mock.requests.length, 3);
      assertNothingKept(run.root);
    });
  });

  test('ModifiedClient known before, unknown after (and the reverse)', async () => {
    for (const [before, afterValue] of [[STAMP, undefined], [undefined, STAMP], [STAMP, 'not-a-date']] as const) {
      const tree = rootTree();
      setStamp(tree, null, 100, before);
      await scenario({ tree, pdf: only(TARGET), onRequest: (i) => { if (i === 2) setStamp(tree, null, 100, afterValue); } }, {}, async (run) => {
        await assert.rejects(exportIt(run, allow(100, [])), code('EXPORT_SOURCE_CHANGED', (e) => e.details.reason === 'metadata-availability-changed'));
        assertNothingKept(run.root);
      });
    }
  });

  test('the entry disappears, changes kind or moves to another parent', async () => {
    const cases: [string, (tree: Tree) => void][] = [
      ['entry-missing', (tree) => tree.set(1, [doc(101, 1)])],
      ['identity-changed', (tree) => tree.set(1, [folder(100, 1), doc(101, 1)])],
      // moved: the folder listing now names another parent for the entry
      ['listing-inconsistent', (tree) => tree.set(1, [doc(100, 7), doc(101, 1)])],
    ];
    for (const [reason, mutate] of cases) {
      const tree = nestedTree();
      await scenario({ tree, pdf: only(TARGET), onRequest: (i) => { if (i === 3) mutate(tree); } }, {}, async (run) => {
        await assert.rejects(exportIt(run, allow(100, [1])), code('EXPORT_SOURCE_CHANGED', (e) => e.details.reason === reason));
        assertNothingKept(run.root);
      });
    }
  });

  test('the post-export listing fails: EXPORT_UNCONFIRMED', async () => {
    await scenario({ tree: rootTree(), pdf: only(TARGET), failListingAt: 2 }, {}, async (run) => {
      await assert.rejects(exportIt(run, allow(100, [])), code('EXPORT_UNCONFIRMED', (e) => e.details.cause === 'HTTP_ERROR'));
      assertNothingKept(run.root);
    });
  });

  test('a body that is not a PDF despite the header: PDF_INVALID', async () => {
    const html = Buffer.from(`<html><body>${'x'.repeat(500)}</body></html>`, 'latin1');
    await scenario({ tree: rootTree(), pdf: only(TARGET, html) }, {}, async (run) => {
      await assert.rejects(exportIt(run, allow(100, [])), code('PDF_INVALID', (e) => e.details.check === 'markup-signature'));
      assert.equal(run.mock.requests.length, 2, 'no post-export listing after a failed validation');
      assertNothingKept(run.root);
    });
  });

  test('a truncated PDF (valid header, cut tail): PDF_INVALID', async () => {
    const cut = PDF.subarray(0, PDF.byteLength - 40);
    await scenario({ tree: rootTree(), pdf: only(TARGET, cut) }, {}, async (run) => {
      await assert.rejects(exportIt(run, allow(100, [])), code('PDF_INVALID'));
      assertNothingKept(run.root);
    });
  });

  test('an incomplete download: DOWNLOAD_INCOMPLETE', async () => {
    const pdf = () => (_req: IncomingMessage, res: ServerResponse) => {
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': PDF.byteLength });
      res.write(PDF.subarray(0, 5000), () => setTimeout(() => res.socket?.destroy(), 20));
    };
    await scenario({ tree: rootTree(), pdf }, {}, async (run) => {
      await assert.rejects(exportIt(run, allow(100, [])), code('DOWNLOAD_INCOMPLETE'));
      assertNothingKept(run.root);
    });
  });

  test('a download above the size cap: TOO_LARGE before the body', async () => {
    await scenario({ tree: rootTree(), pdf: only(TARGET) }, {}, async (run) => {
      await assert.rejects(exportIt(run, allow(100, []), { limits: { maxBytes: PDF.byteLength - 1 } }), code('TOO_LARGE'));
      assertNothingKept(run.root);
    });
  });

  test('cancellation during the download: CANCELLED, nothing kept, lock released', async () => {
    const controller = new AbortController();
    const ctx = createCommandContext({ signal: controller.signal });
    const pdf = () => (_req: IncomingMessage, res: ServerResponse) => {
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': PDF.byteLength });
      res.write(PDF.subarray(0, 1000));
      setTimeout(() => controller.abort(), 50);
    };
    await scenario({ tree: rootTree(), pdf }, { ctx }, async (run) => {
      await assert.rejects(exportIt(run, allow(100, [])), code('CANCELLED'));
      assertNothingKept(run.root);
    });
  });

  test('the overall deadline during the export: TIMEOUT (command-deadline), nothing kept', async () => {
    const ctx = createCommandContext({ deadlineMs: 400 });
    const pdf = () => (_req: IncomingMessage, res: ServerResponse) => {
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': PDF.byteLength });
      res.write(PDF.subarray(0, 1000)); // then stalls (idle timeout is 15 s; the deadline fires first)
    };
    await scenario({ tree: rootTree(), pdf }, { ctx }, async (run) => {
      await assert.rejects(exportIt(run, allow(100, [])), code('TIMEOUT', (e) => e.details.phase === 'command-deadline'));
      assertNothingKept(run.root);
    });
  });

  test('cancellation after the manifest is written but before publication: nothing published', async () => {
    const controller = new AbortController();
    const ctx = createCommandContext({ signal: controller.signal });
    const hooks: StorageTestHooks = { afterManifest: () => controller.abort() };
    await scenario({ tree: rootTree(), pdf: only(TARGET) }, { ctx, hooks }, async (run) => {
      await assert.rejects(exportIt(run, allow(100, [])), code('CANCELLED'));
      assert.equal(run.mock.requests.length, 3, 'the whole sequence ran up to publication');
      assertNothingKept(run.root);
    });
  });

  test('cancellation during the post-export listing: CANCELLED (not reported as unconfirmed)', async () => {
    const controller = new AbortController();
    const ctx = createCommandContext({ signal: controller.signal });
    const tree = rootTree();
    await scenario({ tree, pdf: only(TARGET), onRequest: (i) => { if (i === 2) controller.abort(); } }, { ctx }, async (run) => {
      await assert.rejects(exportIt(run, allow(100, [])), code('CANCELLED'));
      assertNothingKept(run.root);
    });
  });

  test('cancellation while a listing request is waiting for its response', async () => {
    await withMockTablet(() => {}, async (mock) => {
      const root = makeTempRoot();
      try {
        const store = await openSnapshotStore({ testRoot: root, testHooks: PLENTY });
        const client = createClientForPolicy(createLoopbackExportTestPolicy(mock.port, null, 5));
        const controller = new AbortController();
        const ctx = createCommandContext({ signal: controller.signal });
        setTimeout(() => controller.abort(), 100);
        const t0 = performance.now();
        await assert.rejects(exportPdf(ctx, client, allow(100, []), TARGET, store), code('CANCELLED'));
        assert.ok(performance.now() - t0 < 2000, 'stopped before the 5 s listing timeout');
        assertNothingKept(root);
      } finally {
        removeTempRoot(root);
      }
    });
  });

  test('a publication collision: refused, the existing directory untouched, nothing of the run kept', async () => {
    let planted = '';
    const hooks: StorageTestHooks = {
      beforePublishRename: (destination) => {
        planted = destination;
        fs.mkdirSync(destination);
      },
    };
    await scenario({ tree: rootTree(), pdf: only(TARGET) }, { hooks }, async (run) => {
      await assert.rejects(exportIt(run, allow(100, [])), code('STORAGE_REFUSED', (e) => e.details.reason === 'publication destination exists'));
      assert.deepEqual(fs.readdirSync(planted), []);
      assert.deepEqual(listFiles(path.join(run.root, 'staging')), []);
      assert.equal(fs.existsSync(path.join(run.root, 'export.lock')), false);
    });
  });

  test('the authorization is not reusable after a failed export (a new command must start over)', async () => {
    const html = Buffer.from(`<html>${'x'.repeat(500)}</html>`, 'latin1');
    await scenario({ tree: rootTree(), pdf: only(TARGET, html) }, {}, async (run) => {
      await assert.rejects(exportIt(run, allow(100, [])), code('PDF_INVALID'));
      const used = run.mock.requests.length;
      // the same context can start a fresh export only with fresh evidence and a fresh authorization
      await assert.rejects(exportIt(run, allow(100, [])), code('PDF_INVALID'));
      assert.equal(run.mock.requests.length, used + 2, 'the second attempt re-listed before downloading');
      assert.equal(experimentBudgetRemaining(run.policy), 20 - run.mock.requests.length);
    });
  });
});

describe('ModifiedClient transitions (unit)', () => {
  const known = (value: string) => ({ status: 'known', value }) as const;
  const unknown = { status: 'unknown', reason: 'missing' } as const;
  test('equal known values: true; both unknown: "unknown"; anything else is refused', () => {
    assert.equal(compareModifiedClient(known(STAMP), known(STAMP)), true);
    assert.equal(compareModifiedClient(unknown, { status: 'unknown', reason: 'malformed' }), 'unknown');
    assert.throws(() => compareModifiedClient(known(STAMP), known(LATER)), code('EXPORT_SOURCE_CHANGED', (e) => e.details.reason === 'modified-client-changed'));
    assert.throws(() => compareModifiedClient(known(STAMP), unknown), code('EXPORT_SOURCE_CHANGED', (e) => e.details.reason === 'metadata-availability-changed'));
    assert.throws(() => compareModifiedClient(unknown, known(STAMP)), code('EXPORT_SOURCE_CHANGED', (e) => e.details.reason === 'metadata-availability-changed'));
  });
});
