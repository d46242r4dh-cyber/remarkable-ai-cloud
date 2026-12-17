// E3e: the `rmdoc-download` experiment (native notebook archive) through the real client
// request path, under sequence-bound LOOPBACK policies, against a mock tablet serving a
// SYNTHETIC tree and SYNTHETIC .rmdoc archives, with temporary roots. Route verification is a
// counted test stand-in. No physical tablet, no real data directory.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createExperimentClient, downloadAccessFor } from '../../src/device/usbWebClient.ts';
import { endpointRequest } from '../../src/device/endpoints.ts';
import { parseDocumentId } from '../../src/device/identifiers.ts';
import type { DocumentId } from '../../src/device/identifiers.ts';
import { createCommandContext } from '../../src/device/commandContext.ts';
import { createExportAllowlist } from '../../src/device/exportAuthorization.ts';
import { createExperimentPolicy, createLoopbackSequenceExperimentPolicy, experimentSequenceStatus } from '../../src/safety/networkGuard.ts';
import { describePlan, planExperiment } from '../../src/experiment/experimentPlan.ts';
import type { ExperimentPlan } from '../../src/experiment/experimentPlan.ts';
import { runExperiment } from '../../src/experiment/runExperiment.ts';
import { exportPdf } from '../../src/export/exportPdf.ts';
import { readNativeNotebook } from '../../src/extraction/nativeNotebook.ts';
import { NATIVE_ARCHIVE_FILE, NATIVE_MANIFEST_FILE, openNativeCaptureRoot, openSnapshotStore, verifyPrivateFolder, writeNativeCapture } from '../../src/storage/snapshotStore.ts';
import { readPlainFileIn, readPlainJsonIn, selectNativeCapture } from '../../scripts/e3e/captureInput.ts';
import { Stop } from '../../scripts/e3c/privateInput.ts';
import type { StorageLocationQuery } from '../../src/storage/snapshotStore.ts';
import type { StorageLocationReport } from '../../src/device/windowsRouteQuery.ts';
import { BridgeError } from '../../src/errors.ts';
import { STAMP, doc, sid } from '../fixtures/syntheticTree.ts';
import { rmV6, rmdoc, zip } from '../fixtures/syntheticRmdoc.ts';
import { noOpenServers, withMockTablet } from '../helpers/mockTablet.ts';
import type { MockTablet } from '../helpers/mockTablet.ts';
import { allTempRootsRemoved, listFiles, makeTempRoot, removeTempRoot } from '../helpers/tempDir.ts';

after(() => {
  assert.ok(noOpenServers(), 'a mock server was left open');
  assert.ok(allTempRootsRemoved(), 'a temporary directory was left behind');
});

const id = (n: number): DocumentId => parseDocumentId(sid(n));
const DOC = 1000;
const PAGE = '00000000-0000-4000-8000-0000000000a1';
const strokes = Array.from({ length: 3 }, (_, i) => ({ points: [{ x: i, y: 1 }, { x: i + 1, y: 2 }, { x: i + 2, y: 3 }] }));
const ARCHIVE = rmdoc(sid(DOC), [{ id: PAGE, strokes }]);
const allowlist = () => createExportAllowlist([{ docId: sid(DOC), folderPath: [] }]);
const PAGE2 = '00000000-0000-4000-8000-0000000000a2';
const enc = (o: unknown) => Uint8Array.from(Buffer.from(JSON.stringify(o), 'utf8'));
const contentFor = (ids: readonly string[]) => enc({ cPages: { pages: ids.map((p, i) => ({ id: p, idx: { timestamp: '1:2', value: `b${i}` } })) }, fileType: 'notebook' });
/** The page and an uppercase-spelled blank page file of the same page. */
function withAlias(aliasFirst: boolean): Uint8Array {
  const page = { name: `${sid(DOC)}/${PAGE}.rm`, data: rmV6(strokes) };
  const alias = { name: `${sid(DOC)}/${PAGE.toUpperCase()}.rm`, data: rmV6([]) };
  return zip([{ name: `${sid(DOC)}.content`, data: contentFor([PAGE]) }, { name: `${sid(DOC)}.metadata`, data: enc({}) }, ...(aliasFirst ? [alias, page] : [page, alias])]);
}
/** #21 X1/X2: the control page with one more block appended (an anchored tree node, or a highlight glyph). */
const u32le = (v: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return [...b]; };
const extraBlock = (type: number, body: number[]) => [...u32le(body.length), 0, 1, 1, type, ...body];
function pageWithBlock(block: number[]): Uint8Array {
  return zip([{ name: `${sid(DOC)}.content`, data: contentFor([PAGE]) }, { name: `${sid(DOC)}.metadata`, data: enc({}) }, { name: `${sid(DOC)}/${PAGE}.rm`, data: Uint8Array.from([...rmV6(strokes), ...block]) }]);
}
const ANCHORED = pageWithBlock(extraBlock(0x02, [0x1f, 0, 11, 0x7c, ...u32le(3), 0x1f, 1, 5]));
const HIGHLIGHT = pageWithBlock(extraBlock(0x03, [0x1f, 0, 11]));
function corruptMetadata(): Uint8Array {
  return zip([{ name: `${sid(DOC)}.content`, data: contentFor([PAGE]) }, { name: `${sid(DOC)}.metadata`, data: enc({}), corruptCrc: true }, { name: `${sid(DOC)}/${PAGE}.rm`, data: rmV6(strokes) }]);
}

interface Serve {
  readonly body?: Uint8Array;
  readonly contentType?: string;
  readonly postListingStamp?: string;
  /** Leaves ModifiedClient out of the listing before and/or after the download. */
  readonly omitStamp?: 'both' | 'before' | 'after';
}

/** Root listing (with the target), the archive at the rmdoc path; `postListingStamp` changes ModifiedClient after the download. */
function tablet(serve: Serve = {}) {
  let downloaded = false;
  return (req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? '';
    if (url === `/download/${sid(DOC)}/rmdoc`) {
      downloaded = true;
      const body = serve.body ?? ARCHIVE;
      res.writeHead(200, { 'content-type': serve.contentType ?? 'application/zip', 'content-length': body.byteLength });
      res.end(body);
      return;
    }
    if (url === '/documents/') {
      const entry: Record<string, unknown> = { ...doc(DOC, null), ModifiedClient: downloaded && serve.postListingStamp !== undefined ? serve.postListingStamp : STAMP };
      if (serve.omitStamp === 'both' || serve.omitStamp === (downloaded ? 'after' : 'before')) delete entry.ModifiedClient;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify([entry]));
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end('[]');
  };
}

function counted(mock: MockTablet, plan: ExperimentPlan) {
  let routeChecks = 0;
  const policy = createLoopbackSequenceExperimentPolicy(mock.port, plan.experiment, plan.steps, {
    hooks: { verifyRoute: async () => { routeChecks++; return { localAddress: '127.0.0.1' }; } },
  });
  return { policy, routeChecks: () => routeChecks };
}

/** A temporary root with an (existing) native folder; the store creates nothing. */
async function withRoot<T>(fn: (root: string, native: Awaited<ReturnType<typeof openNativeCaptureRoot>>) => Promise<T>): Promise<T> {
  const root = makeTempRoot();
  try {
    fs.mkdirSync(path.join(root, 'native'));
    return await fn(root, await openNativeCaptureRoot({ testRoot: path.join(root, 'native') }));
  } finally {
    removeTempRoot(root);
  }
}

const urls = (mock: MockTablet) => mock.requests.map((r) => r.url);
/** Everything below the native root (folders end in a slash). */
const stored = (root: string) => (fs.existsSync(path.join(root, 'native')) ? listFiles(path.join(root, 'native')) : []);

describe('rmdoc-download: plan and physical gate', () => {
  test('the plan is the E2 sequence with the archive form, and says where the archive is kept', () => {
    const plan = planExperiment('rmdoc-download', [], id(DOC));
    assert.equal(plan.kind, 'rmdoc-download');
    assert.deepEqual(plan.steps.map((s) => s.template), ['listRoot', 'downloadRmdocCandidate', 'listRoot']);
    const text = describePlan(plan).join('\n');
    assert.match(text, /native notebook archive \(\.rmdoc\) download/);
    assert.match(text, /post-export listing/);
    assert.match(text, /private native folder/);
    assert.ok(!text.includes(sid(DOC)), 'no identifier in the plan text');
  });

  test('a physical policy is refused before any request, and its download access is disabled', async () => {
    const plan = planExperiment('rmdoc-download', [id(1)], id(DOC), 'listFolderCandidateTrailingSlash');
    const policy = createExperimentPolicy('rmdoc-download', plan.steps);
    const access = downloadAccessFor(createExperimentClient(policy));
    assert.equal(access.enabled, false);
    assert.equal(access.format, 'rmdoc');
    await assert.rejects(runExperiment(plan, policy), (err: unknown) =>
      err instanceof BridgeError && err.code === 'POLICY_VIOLATION' && err.details.reason === 'physical experiments are not enabled in this stage');
    assert.equal(experimentSequenceStatus(policy)!.position, 0, 'nothing authorized');
    assert.equal(experimentSequenceStatus(policy)!.halted, true);
  });
});

describe('rmdoc-download under an exact sequence (loopback)', () => {
  test('d = 0: root listing, archive, root listing; the archive and its manifest are kept read-only', async () => {
    await withMockTablet(tablet(), async (mock) => {
      await withRoot(async (root, nativeRoot) => {
        const plan = planExperiment('rmdoc-download', [], id(DOC));
        const { policy, routeChecks } = counted(mock, plan);
        const report = await runExperiment(plan, policy, { allowlist: allowlist(), nativeRoot });
        assert.equal(report.error, null, report.error?.message);
        assert.equal(report.result?.kind, 'rmdoc-download');
        assert.deepEqual(urls(mock), ['/documents/', `/download/${sid(DOC)}/rmdoc`, '/documents/']);
        assert.equal(routeChecks(), 3);
        assert.equal(report.requestsUsed, 3);
        const r = report.result as Extract<typeof report.result, { kind: 'rmdoc-download' }>;
        assert.equal(r.bytes, ARCHIVE.byteLength);
        assert.equal(r.contentType, 'application/zip');
        assert.equal(r.sourceMetadataEqual, true);
        assert.deepEqual({ pages: r.structure.pages, ink: r.structure.inkStrokes, points: r.structure.points, versions: r.structure.pointVersions },
          { pages: 1, ink: 3, points: 9, versions: [2] });
        assert.deepEqual(stored(root), [`${r.captureId}/`, `${r.captureId}/${NATIVE_MANIFEST_FILE}`, `${r.captureId}/${NATIVE_ARCHIVE_FILE}`].sort());
        const file = path.join(root, 'native', r.captureId, NATIVE_ARCHIVE_FILE);
        const kept = fs.readFileSync(file);
        assert.deepEqual(new Uint8Array(kept), ARCHIVE);
        assert.equal(createHash('sha256').update(kept).digest('hex'), r.sha256);
        assert.equal(readNativeNotebook(kept).pages.length, 1);
        assert.ok(r.readOnlyApplied);
        assert.equal(fs.statSync(file).mode & 0o200, 0, 'read-only');
        const manifest = JSON.parse(fs.readFileSync(path.join(root, 'native', r.captureId, NATIVE_MANIFEST_FILE), 'utf8'));
        assert.equal(manifest.kind, 'rmdoc-capture');
        assert.equal(manifest.docId, sid(DOC));
        assert.equal(manifest.sha256, r.sha256);
        assert.equal(manifest.modifiedClientBefore, STAMP);
        assert.equal(manifest.modifiedClientAfter, STAMP);
        assert.ok(!JSON.stringify(r).includes(sid(DOC)), 'the outcome carries no identifier');
      });
    });
  });

  const failures: Array<[string, Serve, string, Record<string, unknown>, number]> = [
    ['an archive of another document', { body: rmdoc(sid(DOC + 1), [{ id: PAGE, strokes }]) }, 'UNEXPECTED_STRUCTURE', { check: 'document-identifier' }, 2],
    ['a body that is not an archive', { body: new Uint8Array(400).fill(7) }, 'UNEXPECTED_STRUCTURE', { check: 'zip-end-record' }, 2],
    ['an error page (HTML)', { contentType: 'text/html' }, 'UNEXPECTED_CONTENT_TYPE', { check: 'content-type', observed: 'text/html' }, 2],
    ['a document changed during the download', { postListingStamp: '2026-02-02T00:00:00.000Z' }, 'EXPORT_SOURCE_CHANGED', { reason: 'modified-client-changed' }, 3],
    // C1's C8: the capture requires KNOWN equality; unavailable on both sides is indeterminate.
    ['ModifiedClient unavailable before and after', { omitStamp: 'both' }, 'EXPORT_SOURCE_CHANGED', { reason: 'modified-client-unknown' }, 3],
    ['ModifiedClient unavailable before only', { omitStamp: 'before' }, 'EXPORT_SOURCE_CHANGED', { reason: 'metadata-availability-changed' }, 3],
    ['ModifiedClient unavailable after only', { omitStamp: 'after' }, 'EXPORT_SOURCE_CHANGED', { reason: 'metadata-availability-changed' }, 3],
    // O-N1 / S9-NR3: missing and partly readable pages never pass as a capture.
    ['a listed page with no page file (missing first page beside ink)', { body: rmdoc(sid(DOC), [{ id: PAGE2 }, { id: PAGE, strokes }]) }, 'UNEXPECTED_STRUCTURE', { check: 'incomplete-notebook', missingPages: 1 }, 2],
    ['a missing last page beside ink', { body: rmdoc(sid(DOC), [{ id: PAGE, strokes }, { id: PAGE2 }]) }, 'UNEXPECTED_STRUCTURE', { check: 'incomplete-notebook', missingPages: 1 }, 2],
    ['a page with content the reader does not interpret', { body: rmdoc(sid(DOC), [{ id: PAGE, strokes, rm: { extraBlocks: true } }]) }, 'UNEXPECTED_STRUCTURE', { check: 'incomplete-notebook', incompletePages: 1 }, 2],
    // #21, A11 X1 and X2: an anchored group or a highlight glyph is content the reader does not interpret.
    ['an anchored group (X1)', { body: ANCHORED }, 'UNEXPECTED_STRUCTURE', { check: 'incomplete-notebook', incompletePages: 1 }, 2],
    ['a highlight-glyph block (X2)', { body: HIGHLIGHT }, 'UNEXPECTED_STRUCTURE', { check: 'incomplete-notebook', incompletePages: 1 }, 2],
    ['no page order in the archive (file-name fallback)', { body: rmdoc(sid(DOC), [{ id: PAGE, strokes }], { content: 'none' }) }, 'UNEXPECTED_STRUCTURE', { check: 'incomplete-notebook', fallbackPageOrder: true }, 2],
    // S9-NR1: a case-variant page file, in either order, is ambiguous and refused before any page is read.
    ['a page followed by its uppercase blank alias', { body: withAlias(false) }, 'UNEXPECTED_STRUCTURE', { check: 'zip-duplicate-entry' }, 2],
    ['an uppercase blank alias followed by the page', { body: withAlias(true) }, 'UNEXPECTED_STRUCTURE', { check: 'zip-duplicate-entry' }, 2],
    ['a corrupt metadata member', { body: corruptMetadata() }, 'UNEXPECTED_STRUCTURE', { check: 'zip-crc' }, 2],
  ];
  for (const [what, serve, code, details, requests] of failures) {
    test(`${what} is refused and nothing is kept`, async () => {
      await withMockTablet(tablet(serve), async (mock) => {
        await withRoot(async (root, nativeRoot) => {
          const plan = planExperiment('rmdoc-download', [], id(DOC));
          const { policy } = counted(mock, plan);
          const report = await runExperiment(plan, policy, { allowlist: allowlist(), nativeRoot });
          assert.equal(report.result, null);
          assert.equal(report.error?.code, code, report.error?.message);
          for (const [k, v] of Object.entries(details)) assert.equal(report.error!.details[k], v, k);
          assert.equal(report.requestsUsed, requests);
          assert.equal(mock.requests.length, requests, 'no retry');
          assert.deepEqual(stored(root), []);
        });
      });
    });
  }

  test('the native folder: test roots inside the temporary directory only; never created; production refused in tests', async () => {
    const refusedWith = (reason: RegExp) => (err: unknown) => err instanceof BridgeError && err.code === 'STORAGE_REFUSED' && reason.test(String(err.details.reason));
    await assert.rejects(openNativeCaptureRoot({ testRoot: 'C:\\rm-bridge-not-temp\\native' }), refusedWith(/inside the temporary directory/));
    await assert.rejects(openNativeCaptureRoot(), refusedWith(/not available to the test runner/));
    const root = makeTempRoot();
    try {
      await assert.rejects(openNativeCaptureRoot({ testRoot: path.join(root, 'native') }), refusedWith(/native folder missing/));
      assert.equal(fs.existsSync(path.join(root, 'native')), false, 'nothing created');
    } finally {
      removeTempRoot(root);
    }
  });

  test('without the native folder the experiment is refused before any request', async () => {
    await withMockTablet(tablet(), async (mock) => {
      const plan = planExperiment('rmdoc-download', [], id(DOC));
      const { policy } = counted(mock, plan);
      const report = await runExperiment(plan, policy, { allowlist: allowlist() });
      assert.equal(report.error?.code, 'SELECTION_REFUSED');
      assert.equal(mock.connectionsSeen(), 0);
    });
  });

  test('the archive form is reachable only through the capture: no probe, no PDF export', async () => {
    await withMockTablet(tablet(), async (mock) => {
      await withRoot(async (root) => {
        const plan = planExperiment('rmdoc-download', [], id(DOC));
        const { policy } = counted(mock, plan);
        const client = createExperimentClient(policy);
        await assert.rejects(client.requestEndpoint!(endpointRequest('downloadRmdocCandidate', id(DOC))),
          (err: unknown) => err instanceof BridgeError && err.code === 'POLICY_VIOLATION' && /notebook archive downloads require/.test(err.message));
        const store = await openSnapshotStore({ testRoot: root, testHooks: { freeBytes: 100 * 1024 ** 3 } });
        const ctx = createCommandContext({ maxRequests: 3 });
        await assert.rejects(exportPdf(ctx, client, allowlist(), id(DOC), store),
          (err: unknown) => err instanceof BridgeError && err.details.reason === 'not a PDF download policy');
        assert.equal(mock.connectionsSeen(), 0);
      });
    });
  });
});

describe('rmdoc-download: explicit blank pages (control)', () => {
  test('a page file with no stroke is a blank page, read in full, and is captured', async () => {
    await withMockTablet(tablet({ body: rmdoc(sid(DOC), [{ id: PAGE, strokes }, { id: PAGE2, strokes: [] }]) }), async (mock) => {
      await withRoot(async (root, nativeRoot) => {
        const plan = planExperiment('rmdoc-download', [], id(DOC));
        const { policy } = counted(mock, plan);
        const report = await runExperiment(plan, policy, { allowlist: allowlist(), nativeRoot });
        assert.equal(report.error, null, report.error?.message);
        const r = report.result as Extract<typeof report.result, { kind: 'rmdoc-download' }>;
        assert.deepEqual({ pages: r.structure.pages, blank: r.structure.blankPages, missing: r.structure.missingPages, complete: r.structure.complete }, { pages: 2, blank: 1, missing: 0, complete: true });
        assert.equal(stored(root).length, 3);
      });
    });
  });
});

// S9-ST1 (A6 #5, C1's C2): success requires both files read-only; otherwise refused, nothing kept,
// and a failed cleanup is reported, never hidden behind success.
describe('rmdoc-download: the capture is kept only when both files are read-only (S9-ST1)', () => {
  const kindOf = (p: unknown) => (typeof p !== 'string' ? null : p.endsWith(NATIVE_ARCHIVE_FILE) ? 'archive' : p.endsWith(NATIVE_MANIFEST_FILE) ? 'manifest' : null);
  async function run(t: { mock: { method: Function; restoreAll(): void } }, fault: { readOnlyFails?: 'archive' | 'manifest'; readBackWritable?: boolean; cleanupFails?: boolean }) {
    const chmod = fs.promises.chmod, unlink = fs.promises.unlink, rmdir = fs.promises.rmdir;
    let readOnlyFaults = 0, cleanupFaults = 0;
    const eperm = () => Object.assign(new Error('simulated'), { code: 'EPERM' });
    t.mock.method(fs.promises, 'chmod', async (p: string, mode: number) => {
      if ((mode & 0o222) === 0 && fault.readOnlyFails !== undefined && kindOf(p) === fault.readOnlyFails) { readOnlyFaults++; throw eperm(); }
      if ((mode & 0o222) === 0 && fault.readBackWritable === true && kindOf(p) === 'manifest') { readOnlyFaults++; return undefined; } // "succeeds" without effect
      return chmod(p, mode);
    });
    if (fault.cleanupFails === true) {
      t.mock.method(fs.promises, 'unlink', async (p: string) => { if (kindOf(p) !== null) { cleanupFaults++; throw eperm(); } return unlink(p); });
      t.mock.method(fs.promises, 'rmdir', async (p: string) => { cleanupFaults++; void rmdir; throw eperm(); });
    }
    try {
      return await withMockTablet(tablet(), async (mock) => {
        const root = makeTempRoot();
        try {
          fs.mkdirSync(path.join(root, 'native'));
          const nativeRoot = await openNativeCaptureRoot({ testRoot: path.join(root, 'native') });
          const plan = planExperiment('rmdoc-download', [], id(DOC));
          const { policy } = counted(mock, plan);
          const report = await runExperiment(plan, policy, { allowlist: allowlist(), nativeRoot });
          t.mock.restoreAll();
          return { report, kept: stored(root), readOnlyFaults, cleanupFaults };
        } finally {
          t.mock.restoreAll();
          const clear = (p: string) => { for (const n of fs.readdirSync(p)) { const q = path.join(p, n); if (fs.lstatSync(q).isDirectory()) clear(q); else fs.chmodSync(q, 0o644); } };
          clear(root);
          removeTempRoot(root);
        }
      });
    } finally {
      t.mock.restoreAll();
    }
  }
  for (const which of ['archive', 'manifest'] as const) {
    test(`when the ${which} cannot be made read-only, the run is refused and nothing of it is kept`, async (t) => {
      const r = await run(t as never, { readOnlyFails: which });
      assert.ok(r.readOnlyFaults > 0, 'non-vacuity');
      assert.equal(r.report.result, null);
      assert.equal(r.report.error?.code, 'STORAGE_ERROR');
      assert.equal(r.report.error?.details.phase, 'native-read-only');
      assert.equal(r.report.error?.details.cleanup, undefined);
      assert.deepEqual(r.kept, []);
    });
  }
  test('a read-only step that reports success but leaves a file writable is caught by reading the mode back', async (t) => {
    const r = await run(t as never, { readBackWritable: true });
    assert.ok(r.readOnlyFaults > 0, 'non-vacuity');
    assert.equal(r.report.result, null);
    assert.equal(r.report.error?.details.phase, 'native-read-only');
    assert.deepEqual(r.kept, []);
  });
  test('when removing the refused run fails too, the refusal says so (residual files are never a success)', async (t) => {
    const r = await run(t as never, { readOnlyFails: 'archive', cleanupFails: true });
    assert.ok(r.readOnlyFaults > 0 && r.cleanupFaults > 0, 'non-vacuity');
    assert.equal(r.report.result, null);
    assert.equal(r.report.error?.code, 'STORAGE_ERROR');
    assert.equal(r.report.error?.details.cleanup, 'incomplete');
    assert.match(r.report.error!.message, /may remain \(not a capture\)/);
  });
});

// S9-ST2: the native folder's own location is verified (Windows query; a stand-in here) before it is opened.
describe('the native folder location is verified before any read or write (S9-ST2)', () => {
  const GOOD: StorageLocationReport = Object.freeze({
    driveType: 'Fixed', ready: true, fileSystem: 'NTFS', components: 5, reparsePoints: 0,
    ownerIsCurrentUser: true, rules: 4, broadWriteRules: 0, otherWriteRules: 0, belowLocalAppData: 2,
  });
  const standIn = (over: Partial<StorageLocationReport> | 'throws', seen: string[]): StorageLocationQuery => async (target) => {
    seen.push(target);
    if (over === 'throws') throw new Error('query failed');
    return Object.freeze({ ...GOOD, ...over });
  };
  /** <temp>\<base>\reMarkableAIBridge\native, as in production (two levels below LocalAppData). */
  async function withNative<T>(fn: (base: string, native: string) => Promise<T>): Promise<T> {
    const base = makeTempRoot();
    try {
      const native = path.join(base, 'reMarkableAIBridge', 'native');
      fs.mkdirSync(native, { recursive: true });
      return await fn(base, native);
    } finally {
      removeTempRoot(base);
    }
  }
  test('a verified folder opens; the query is made on the native folder itself', async () => {
    await withNative(async (base, native) => {
      const seen: string[] = [];
      await openNativeCaptureRoot({ testRoot: native, testBase: base, query: standIn({}, seen) });
      assert.deepEqual(seen, [native]);
    });
  });
  const bad: Array<[string, Partial<StorageLocationReport> | 'throws', string]> = [
    ['writable by broad groups', { broadWriteRules: 1 }, 'writable-by-broad-groups'],
    ['writable by another account', { otherWriteRules: 1 }, 'writable-by-other-accounts'],
    ['owned by another account', { ownerIsCurrentUser: false }, 'owner-not-current-user'],
    ['on a reparse point', { reparsePoints: 1 }, 'reparse-point-in-path'],
    ['not on a fixed NTFS drive', { driveType: 'Removable', fileSystem: 'FAT32' }, 'not-fixed-drive'],
    ['not where LocalAppData is', { belowLocalAppData: -1 }, 'local-app-data-mismatch'],
    ['unverifiable (the query fails)', 'throws', 'location-unverified'],
  ];
  for (const [what, over, reason] of bad) {
    test(`a native folder ${what} is refused, with nothing written or read`, async () => {
      await withNative(async (base, native) => {
        fs.writeFileSync(path.join(native, 'marker'), 'x');
        const before = listFiles(native);
        await assert.rejects(openNativeCaptureRoot({ testRoot: native, testBase: base, query: standIn(over, []) }),
          (e: unknown) => e instanceof BridgeError && e.code === 'STORAGE_REFUSED' && (e.details.reasons as string[]).includes(reason));
        assert.deepEqual(listFiles(native), before);
      });
    });
  }
  test('a missing component, or a folder outside the stand-in base, is refused by the verification', async () => {
    await withNative(async (base, native) => {
      const v = await verifyPrivateFolder(path.join(native, 'absent'), base, { query: standIn({}, []) });
      assert.equal(v.verdict, 'refused');
      assert.deepEqual(v.reasons, ['folder-missing']);
      const outside = await verifyPrivateFolder('C:\\elsewhere\\native', base, { query: standIn({}, []) });
      assert.deepEqual(outside.reasons, ['path-form']);
    });
  });
});

// #21, A11 X3: a multi-layer page is read in full and captured; only its stroke order is marked
// uncertain (the order-dependent validation refuses it: tests/unit/nativeValidation.test.ts).
describe('rmdoc-download: a page with more than one layer (control, #21 X3)', () => {
  test('is captured, and the structure reports its stroke order as uncertain', async () => {
    await withMockTablet(tablet({ body: rmdoc(sid(DOC), [{ id: PAGE, strokes, rm: { layerOf: (i) => i % 2 } }]) }), async (mock) => {
      await withRoot(async (root, nativeRoot) => {
        const plan = planExperiment('rmdoc-download', [], id(DOC));
        const { policy } = counted(mock, plan);
        const report = await runExperiment(plan, policy, { allowlist: allowlist(), nativeRoot });
        assert.equal(report.error, null, report.error?.message);
        const r = report.result as Extract<typeof report.result, { kind: 'rmdoc-download' }>;
        assert.deepEqual({ complete: r.structure.complete, layers: r.structure.layers, orderUncertain: r.structure.orderUncertainPages }, { complete: true, layers: 2, orderUncertain: 1 });
        assert.equal(stored(root).length, 3);
      });
    });
  });
});

// #21 (S9-ST1b; A6 7790751394, C1 7793105981): the recognition script takes only a valid capture.
// A capture-named folder counts only with exactly two plain, read-only files that match each other
// and its own name; anything else is a refused run's remnant: excluded, counted, never read.
describe('recognition input: only a valid capture is taken (#21, S9-ST1b)', () => {
  const DOCID = sid(DOC);
  /** One real capture through the experiment; returns its folder name. */
  async function capture(nativeRoot: Awaited<ReturnType<typeof openNativeCaptureRoot>>): Promise<string> {
    return withMockTablet(tablet(), async (mock) => {
      const plan = planExperiment('rmdoc-download', [], id(DOC));
      const report = await runExperiment(plan, counted(mock, plan).policy, { allowlist: allowlist(), nativeRoot });
      assert.equal(report.error, null, report.error?.message);
      return (report.result as Extract<typeof report.result, { kind: 'rmdoc-download' }>).captureId;
    });
  }
  const stops = (native: string, pattern: RegExp) => assert.throws(() => selectNativeCapture(native, DOCID), (e: unknown) => e instanceof Stop && pattern.test(e.message));
  const writable = (p: string) => fs.chmodSync(p, 0o644);
  const manifestOf = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, NATIVE_MANIFEST_FILE), 'utf8'));
  const rewriteManifest = (dir: string, change: (m: Record<string, unknown>) => void) => {
    const f = path.join(dir, NATIVE_MANIFEST_FILE), m = manifestOf(dir);
    change(m); writable(f); fs.writeFileSync(f, JSON.stringify(m)); fs.chmodSync(f, 0o444);
  };

  test('control: one real capture is taken, with both files read-only and nothing excluded', async () => {
    await withRoot(async (root, nativeRoot) => {
      const cid = await capture(nativeRoot);
      const c = selectNativeCapture(path.join(root, 'native'), DOCID);
      assert.equal(c.captureId, cid);
      assert.deepEqual({ excluded: c.excluded, other: c.other }, { excluded: 0, other: 0 });
      assert.equal(readNativeNotebook(c.bytes).documentId, DOCID);
      assert.throws(() => selectNativeCapture(path.join(root, 'native'), sid(DOC + 1)), (e: unknown) => e instanceof Stop && /not the E2 notebook/.test(e.message));
    });
  });

  const remnants: [string, (dir: string, cid: string) => void][] = [
    ['a writable archive', (d) => writable(path.join(d, NATIVE_ARCHIVE_FILE))],
    ['a writable manifest', (d) => writable(path.join(d, NATIVE_MANIFEST_FILE))],
    ['no manifest', (d) => { writable(path.join(d, NATIVE_MANIFEST_FILE)); fs.unlinkSync(path.join(d, NATIVE_MANIFEST_FILE)); }],
    ['no archive', (d) => { writable(path.join(d, NATIVE_ARCHIVE_FILE)); fs.unlinkSync(path.join(d, NATIVE_ARCHIVE_FILE)); }],
    ['an empty folder', (d) => { for (const n of fs.readdirSync(d)) { writable(path.join(d, n)); fs.unlinkSync(path.join(d, n)); } }],
    ['an extra file', (d) => fs.writeFileSync(path.join(d, 'extra.txt'), 'x')],
    ['an archive that does not match the manifest', (d) => { const f = path.join(d, NATIVE_ARCHIVE_FILE); writable(f); fs.appendFileSync(f, Buffer.from([0])); fs.chmodSync(f, 0o444); }],
    ['a manifest of another capture folder', (d) => rewriteManifest(d, (m) => { m.captureId = '20000101T000000000Z-0000000000000000'; })],
    ['a manifest without known-equal source metadata', (d) => rewriteManifest(d, (m) => { delete m.sourceMetadataEqual; })],
    ['a manifest that is not JSON', (d) => { const f = path.join(d, NATIVE_MANIFEST_FILE); writable(f); fs.writeFileSync(f, '{'); fs.chmodSync(f, 0o444); }],
    ['a manifest that is a folder', (d) => { const f = path.join(d, NATIVE_MANIFEST_FILE); writable(f); fs.unlinkSync(f); fs.mkdirSync(f); }],
  ];
  for (const [what, damage] of remnants) {
    test(`${what}: the folder is excluded; with no other capture nothing is processed, and beside a valid capture that one is taken`, async () => {
      await withRoot(async (root, nativeRoot) => {
        const native = path.join(root, 'native');
        const bad = await capture(nativeRoot);
        damage(path.join(native, bad), bad);
        stops(native, /found 0 \(1 excluded as refused-run remnants, 0 other entries\)/);
        const good = await capture(nativeRoot);
        const c = selectNativeCapture(native, DOCID);
        assert.equal(c.captureId, good);
        assert.equal(c.excluded, 1);
      });
    });
  }

  test('the remnant of a refused run whose cleanup failed (real store path) is excluded', async (t) => {
    await withRoot(async (root, nativeRoot) => {
      const native = path.join(root, 'native');
      const chmod = fs.promises.chmod;
      const eperm = () => Object.assign(new Error('simulated'), { code: 'EPERM' });
      t.mock.method(fs.promises, 'chmod', async (p: string, mode: number) => {
        if ((mode & 0o222) === 0 && String(p).endsWith(NATIVE_MANIFEST_FILE)) throw eperm();
        return chmod(p, mode);
      });
      t.mock.method(fs.promises, 'unlink', async () => { throw eperm(); });
      t.mock.method(fs.promises, 'rmdir', async () => { throw eperm(); });
      const sha = createHash('sha256').update(ARCHIVE).digest('hex');
      await assert.rejects(writeNativeCapture(nativeRoot, ARCHIVE, (captureId) => ({ schema: 1, kind: 'rmdoc-capture', captureId, docId: DOCID, sourceMetadataEqual: true, bytes: ARCHIVE.length, sha256: sha })),
        (e: unknown) => e instanceof BridgeError && e.details.cleanup === 'incomplete');
      t.mock.restoreAll();
      assert.equal(fs.readdirSync(native).length, 1, 'non-vacuity: the refused run left its folder');
      stops(native, /found 0 \(1 excluded/);
    });
  });

  test('a capture folder reached through a junction is never a candidate', async () => {
    await withRoot(async (root, nativeRoot) => {
      const native = path.join(root, 'native');
      const cid = await capture(nativeRoot);
      const elsewhere = path.join(root, 'elsewhere');
      fs.mkdirSync(elsewhere);
      fs.renameSync(path.join(native, cid), path.join(elsewhere, cid));
      fs.symlinkSync(path.join(elsewhere, cid), path.join(native, cid), 'junction');
      stops(native, /found 0 \(0 excluded as refused-run remnants, 1 other entries\)/);
      fs.unlinkSync(path.join(native, cid)); // the junction only
    });
  });
});

// #21 (C1, A6 nit): the capture manifest and review-data.json are read only as plain files whose
// resolved path is the path itself, from the object checked.
describe('recognition input: plain files only (#21)', () => {
  test('a plain file is read; missing, folder, oversized, writable, separator names and redirected paths are refused', () => {
    const root = makeTempRoot();
    try {
      const dir = path.join(root, 'run');
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'review-data.json'), JSON.stringify({ lines: [] }));
      fs.mkdirSync(path.join(dir, 'sub.json'));
      const ok = readPlainFileIn(dir, 'review-data.json', 1024);
      assert.ok(Buffer.isBuffer(ok));
      assert.deepEqual(readPlainJsonIn(dir, 'review-data.json', 1024, 'x'), { lines: [] });
      assert.equal(readPlainFileIn(dir, 'none.json', 1024), 'missing');
      assert.equal(readPlainFileIn(dir, 'sub.json', 1024), 'not-plain');
      assert.equal(readPlainFileIn(dir, 'review-data.json', 4), 'too-large');
      assert.equal(readPlainFileIn(dir, 'review-data.json', 1024, { readOnly: true }), 'writable');
      assert.equal(readPlainFileIn(dir, '..\\run\\review-data.json', 1024), 'not-plain');
      assert.equal(readPlainFileIn(dir, 'sub.json/../review-data.json', 1024), 'not-plain');
      // The same folder reached through a junction: the resolved path differs.
      const via = path.join(root, 'via');
      fs.symlinkSync(dir, via, 'junction');
      assert.equal(readPlainFileIn(via, 'review-data.json', 1024), 'redirected');
      assert.throws(() => readPlainJsonIn(via, 'review-data.json', 1024, 'reference run: review-data.json'), (e: unknown) => e instanceof Stop && /\(redirected\)/.test(e.message));
      fs.unlinkSync(via);
      fs.writeFileSync(path.join(dir, 'bad.json'), '{');
      assert.throws(() => readPlainJsonIn(dir, 'bad.json', 1024, 'x'), (e: unknown) => e instanceof Stop && /not valid JSON/.test(e.message));
    } finally {
      removeTempRoot(root);
    }
  });

  test('a file symbolic link is refused (where this account may create one)', (t) => {
    const root = makeTempRoot();
    try {
      fs.writeFileSync(path.join(root, 'target.json'), '{}');
      try { fs.symlinkSync(path.join(root, 'target.json'), path.join(root, 'link.json'), 'file'); } catch { t.skip('file symbolic links need a privilege this account lacks'); return; }
      assert.equal(readPlainFileIn(root, 'link.json', 1024), 'not-plain');
      fs.unlinkSync(path.join(root, 'link.json'));
    } finally {
      removeTempRoot(root);
    }
  });
});
