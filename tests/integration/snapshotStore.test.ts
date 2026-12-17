// Stage 1C-5: the storage boundary, in fresh temporary directories only
// (never the project directory, never a real data directory). Synthetic
// identifiers and small synthetic PDFs.

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import {
  MAX_SNAPSHOTS_PER_DOCUMENT,
  MAX_TOTAL_USAGE_BYTES,
  acquireExportLock,
  beginStaging,
  discardStaging,
  docKeyFor,
  finishStagedPdf,
  inspectStorage,
  openSnapshotStore,
  preflightExport,
  publishStaging,
  releaseExportLock,
  stagingPublished,
  validateStagedPdf,
  writeStagedManifest,
} from '../../src/storage/snapshotStore.ts';
import type { ExportPreflight, SnapshotStore, Staging, StorageTestHooks } from '../../src/storage/snapshotStore.ts';
import { TOOL_VERSION, serializeManifest } from '../../src/storage/manifest.ts';
import type { ManifestV1 } from '../../src/storage/manifest.ts';
import { BridgeError } from '../../src/errors.ts';
import { syntheticPdf } from '../fixtures/syntheticPdf.ts';
import { SENTINEL_NAME } from '../fixtures/synthetic.ts';
import { allTempRootsRemoved, listFiles, makeTempRoot, removeTempRoot } from '../helpers/tempDir.ts';

after(() => assert.ok(allTempRootsRemoved(), 'a temporary directory was left behind'));

const DOC = '00000000-0000-4000-8000-000000000001';
const KEY = docKeyFor(DOC);
const PDF = syntheticPdf({ padBytes: 8 * 1024 });
const CAP = 1024 * 1024;
const PLENTY = { freeBytes: 100 * 1024 * 1024 * 1024 };

function refused(reason?: string | RegExp) {
  return (err: unknown) => {
    assert.ok(err instanceof BridgeError, String(err));
    assert.equal(err.code, 'STORAGE_REFUSED', `${err.code}: ${err.message}`);
    if (typeof reason === 'string') assert.equal(err.details.reason, reason);
    else if (reason !== undefined) assert.match(String(err.details.reason), reason);
    return true;
  };
}

async function withRoot<T>(fn: (root: string) => Promise<T>): Promise<T> {
  const root = makeTempRoot();
  try {
    return await fn(root);
  } finally {
    removeTempRoot(root);
  }
}

async function open(root: string, hooks: StorageTestHooks = {}): Promise<SnapshotStore> {
  return openSnapshotStore({ testRoot: root, testHooks: { ...PLENTY, ...hooks } });
}

function manifestFor(staging: Staging, staged: { bytes: number; sha256: string }, overrides: Partial<ManifestV1> = {}): ManifestV1 {
  return {
    schema: 1,
    snapshotId: staging.snapshotId,
    docId: DOC,
    docType: 'DocumentType',
    parentId: null,
    modifiedClientBefore: '2026-01-01T00:00:00.000Z',
    modifiedClientAfter: '2026-01-01T00:00:00.000Z',
    sourceMetadataEqual: true,
    exportedAt: new Date().toISOString(),
    bytes: staged.bytes,
    sha256: staged.sha256,
    contentType: 'application/pdf',
    formatValidation: { method: 'basic', version: '1.7', header: 'pass', noMarkupSignature: 'pass', size: 'pass', eofMarker: 'pass', startxref: 'pass', xrefTarget: 'pass' },
    sameBytesAs: null,
    toolVersion: TOOL_VERSION,
    firmwareNote: null,
    ...overrides,
  };
}

/** Runs the whole storage sequence for one synthetic PDF. */
async function stageAndPublish(store: SnapshotStore, bytes: Uint8Array = PDF, chunk = 1000) {
  const preflight = await preflightExport(store, DOC, CAP);
  const lock = await acquireExportLock(store);
  try {
    const staging = await beginStaging(store, lock, preflight, new AbortController().signal);
    for (let i = 0; i < bytes.byteLength; i += chunk) await staging.sink.write(bytes.subarray(i, i + chunk));
    const staged = await finishStagedPdf(staging);
    const format = await validateStagedPdf(staging);
    await writeStagedManifest(staging, manifestFor(staging, staged));
    const result = await publishStaging(staging);
    return { staging, staged, format, result, preflight };
  } finally {
    await releaseExportLock(lock);
  }
}

/** Writes a valid snapshot directory directly (fixture for retention tests). */
function writeSnapshot(root: string, index: number, docId = DOC): string {
  const snapshotId = `20260101T000000${String(index).padStart(3, '0')}Z-${index.toString(16).padStart(16, '0')}`;
  const dir = path.join(root, 'snapshots', docKeyFor(docId), snapshotId);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'export.pdf'), PDF);
  const m = {
    schema: 1, snapshotId, docId, docType: 'DocumentType', parentId: null,
    modifiedClientBefore: null, modifiedClientAfter: null, sourceMetadataEqual: 'unknown',
    exportedAt: '2026-01-01T00:00:00.000Z', bytes: PDF.byteLength, sha256: createHash('sha256').update(PDF).digest('hex'),
    contentType: 'application/pdf',
    formatValidation: { method: 'basic', version: '1.7', header: 'pass', noMarkupSignature: 'pass', size: 'pass', eofMarker: 'pass', startxref: 'pass', xrefTarget: 'pass' },
    sameBytesAs: null, toolVersion: TOOL_VERSION, firmwareNote: null,
  } as ManifestV1;
  fs.writeFileSync(path.join(dir, 'manifest.json'), serializeManifest(m));
  return dir;
}

function snapshotHash(files: string[], root: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of files) {
    if (f.endsWith('/')) continue;
    out.set(f, createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex'));
  }
  return out;
}

describe('opening the store', () => {
  test('production storage is not enabled in this stage (no data directory is created)', async () => {
    await assert.rejects(openSnapshotStore(), refused('production storage is not enabled in this stage'));
    assert.equal(fs.existsSync(new URL('../../data', import.meta.url)), false, 'no data directory in the project');
  });

  test('a test root must be a normalized drive path inside the temporary directory', async () => {
    const outside = path.dirname(fs.realpathSync.native(os.tmpdir())); // exists, outside the temporary directory
    await assert.rejects(openSnapshotStore({ testRoot: outside }), refused('test root must be inside the temporary directory'));
    await assert.rejects(openSnapshotStore({ testRoot: fs.realpathSync.native(os.tmpdir()) }), refused('test root must be inside the temporary directory'), 'the temporary directory itself');
    for (const bad of ['relative\\dir', '\\\\server\\share\\x', 'C:\\x\\..\\y']) {
      await assert.rejects(openSnapshotStore({ testRoot: bad }), refused());
    }
  });

  test('a root inside a synchronized (OneDrive) folder is refused', async () => {
    await withRoot(async (root) => {
      const saved = process.env.OneDrive;
      process.env.OneDrive = path.dirname(root);
      try {
        await assert.rejects(open(root), refused('data root is inside a synchronized folder'));
      } finally {
        if (saved === undefined) delete process.env.OneDrive;
        else process.env.OneDrive = saved;
      }
    });
  });

  test('a junction as the root, or below a junction, is refused', async () => {
    await withRoot(async (base) => {
      const target = path.join(base, 'target');
      fs.mkdirSync(target);
      fs.mkdirSync(path.join(target, 'inner'));
      const link = path.join(base, 'link');
      fs.symlinkSync(target, link, 'junction');
      await assert.rejects(open(link), refused('reparse point in storage path'));
      await assert.rejects(open(path.join(link, 'inner')), refused('storage path is redirected'));
    });
  });

  test('a missing root is an error, never created', async () => {
    await withRoot(async (base) => {
      const missing = path.join(base, 'missing');
      await assert.rejects(open(missing), (err: unknown) => err instanceof BridgeError);
      assert.equal(fs.existsSync(missing), false);
    });
  });
});

describe('staging and atomic publication', () => {
  test('one snapshot: streamed, hashed, validated, manifest written, published with one rename', async () => {
    await withRoot(async (root) => {
      const store = await open(root);
      const { staging, staged, format, result } = await stageAndPublish(store);
      assert.equal(staged.bytes, PDF.byteLength);
      assert.equal(staged.sha256, createHash('sha256').update(PDF).digest('hex'));
      assert.equal(format.ok, true);
      assert.equal(result.snapshotId, staging.snapshotId);
      assert.equal(stagingPublished(staging), true);
      const dir = `snapshots/${KEY}/${staging.snapshotId}`;
      assert.deepEqual(listFiles(root), ['snapshots/', `snapshots/${KEY}/`, `${dir}/`, `${dir}/export.pdf`, `${dir}/manifest.json`, 'staging/']);
      assert.deepEqual(fs.readFileSync(path.join(root, dir, 'export.pdf')), PDF);
      assert.equal(result.readOnlyApplied, true);
      assert.equal(fs.statSync(path.join(root, dir, 'export.pdf')).mode & 0o222, 0, 'read-only attribute');
      const report = await inspectStorage(store);
      assert.equal(report.snapshots, 1);
      assert.equal(report.corrupt, 0);
      assert.equal(report.anomalies, 0);
      assert.equal(report.lockPresent, false, 'lock released');
      assert.equal(report.usageBytes, PDF.byteLength + fs.statSync(path.join(root, dir, 'manifest.json')).size);
    });
  });

  test('a second export creates a new snapshot; nothing is overwritten; equal bytes are recorded only', async () => {
    await withRoot(async (root) => {
      const store = await open(root);
      const first = await stageAndPublish(store);
      const before = snapshotHash(listFiles(root), root);
      const second = await stageAndPublish(store);
      assert.notEqual(first.result.snapshotId, second.result.snapshotId);
      for (const [file, hash] of before) assert.equal(snapshotHash([file], root).get(file), hash, `${file} changed`);
      assert.equal(second.preflight.earlierHashes.get(first.staged.sha256), first.result.snapshotId);
      assert.equal((await inspectStorage(store)).snapshots, 2);
    });
  });

  test('the manifest contains no names and must match the staged file', async () => {
    await withRoot(async (root) => {
      const store = await open(root);
      const preflight = await preflightExport(store, DOC, CAP);
      const lock = await acquireExportLock(store);
      const staging = await beginStaging(store, lock, preflight, new AbortController().signal);
      await staging.sink.write(PDF);
      const staged = await finishStagedPdf(staging);
      await assert.rejects(writeStagedManifest(staging, manifestFor(staging, staged, { sha256: 'b'.repeat(64) })), refused('manifest does not match the staged file'));
      await assert.rejects(writeStagedManifest(staging, manifestFor(staging, staged, { bytes: staged.bytes + 1 })), refused('manifest does not match the staged file'));
      await assert.rejects(writeStagedManifest(staging, manifestFor(staging, staged, { docId: '00000000-0000-4000-8000-000000000002' })), refused('manifest does not match the document directory'));
      await assert.rejects(writeStagedManifest(staging, { ...manifestFor(staging, staged), name: SENTINEL_NAME } as unknown as ManifestV1), /invalid manifest/);
      await writeStagedManifest(staging, manifestFor(staging, staged));
      await publishStaging(staging);
      await releaseExportLock(lock);
      for (const file of listFiles(root).filter((f) => !f.endsWith('/'))) {
        assert.ok(!fs.readFileSync(path.join(root, file)).toString('latin1').includes(SENTINEL_NAME), file);
      }
    });
  });

  test('the size cap is enforced while streaming; the run discards only its own staging', async () => {
    await withRoot(async (root) => {
      const store = await open(root);
      const preflight = await preflightExport(store, DOC, 2000);
      const lock = await acquireExportLock(store);
      const staging = await beginStaging(store, lock, preflight, new AbortController().signal);
      await staging.sink.write(PDF.subarray(0, 1500));
      await assert.rejects(staging.sink.write(PDF.subarray(1500, 2600)), (err: unknown) => err instanceof BridgeError && err.code === 'TOO_LARGE');
      await assert.rejects(staging.sink.write(PDF.subarray(0, 1)), (err: unknown) => err instanceof BridgeError && err.code === 'STORAGE_ERROR', 'no writes after a failure');
      assert.equal(await discardStaging(staging), true);
      assert.equal(await releaseExportLock(lock), true);
      assert.deepEqual(listFiles(root), ['staging/']);
    });
  });

  test('a disk write failure is reported without paths; the staging is discarded', async () => {
    await withRoot(async (root) => {
      const store = await open(root, { failWriteAtBytes: 3000 });
      const preflight = await preflightExport(store, DOC, CAP);
      const lock = await acquireExportLock(store);
      const staging = await beginStaging(store, lock, preflight, new AbortController().signal);
      await staging.sink.write(PDF.subarray(0, 2000));
      await assert.rejects(staging.sink.write(PDF.subarray(2000, 4000)), (err: unknown) => {
        assert.ok(err instanceof BridgeError && err.code === 'STORAGE_ERROR');
        assert.equal(err.details.fsCode, 'ENOSPC');
        assert.ok(!`${err.message}${JSON.stringify(err.details)}`.includes(root), 'no path in the error');
        return true;
      });
      assert.equal(await discardStaging(staging), true);
      await releaseExportLock(lock);
      assert.deepEqual(listFiles(root), ['staging/']);
    });
  });

  test('cancellation stops writing; one write at a time', async () => {
    await withRoot(async (root) => {
      const store = await open(root);
      const preflight = await preflightExport(store, DOC, CAP);
      const lock = await acquireExportLock(store);
      const controller = new AbortController();
      const staging = await beginStaging(store, lock, preflight, controller.signal);
      const first = staging.sink.write(PDF.subarray(0, 1000));
      await assert.rejects(staging.sink.write(PDF.subarray(1000, 2000)), (err: unknown) => err instanceof BridgeError && err.code === 'STORAGE_ERROR');
      await first.catch(() => undefined);
      controller.abort();
      await assert.rejects(staging.sink.write(PDF.subarray(0, 10)), (err: unknown) => err instanceof BridgeError && (err.code === 'CANCELLED' || err.code === 'STORAGE_ERROR'));
      assert.equal(await discardStaging(staging), true);
      await releaseExportLock(lock);
      await assert.rejects(beginStaging(store, await acquireExportLock(store), preflight, controller.signal), (err: unknown) => err instanceof BridgeError && err.code === 'CANCELLED');
    });
  });

  test('a directory appearing at the destination before the rename: nothing is replaced, nothing published', async () => {
    await withRoot(async (root) => {
      let planted = '';
      const store = await open(root, {
        beforePublishRename: (destination) => {
          planted = destination;
          fs.mkdirSync(destination);
          fs.writeFileSync(path.join(destination, 'keep'), 'existing');
        },
      });
      await assert.rejects(stageAndPublish(store), refused('publication destination exists'));
      assert.equal(fs.readFileSync(path.join(planted, 'keep'), 'utf8'), 'existing');
      assert.deepEqual(fs.readdirSync(planted), ['keep']);
    });
  });

  test('an existing entry at the destination is refused by the final check', async () => {
    await withRoot(async (root) => {
      const store = await open(root);
      const preflight = await preflightExport(store, DOC, CAP);
      const lock = await acquireExportLock(store);
      const staging = await beginStaging(store, lock, preflight, new AbortController().signal);
      await staging.sink.write(PDF);
      const staged = await finishStagedPdf(staging);
      await writeStagedManifest(staging, manifestFor(staging, staged));
      fs.mkdirSync(path.join(root, 'snapshots', KEY), { recursive: true });
      const destination = path.join(root, 'snapshots', KEY, staging.snapshotId);
      fs.writeFileSync(destination, 'a file, not a snapshot');
      await assert.rejects(publishStaging(staging), refused('publication destination exists'));
      assert.equal(fs.readFileSync(destination, 'utf8'), 'a file, not a snapshot', 'the file was not replaced');
      assert.equal(await discardStaging(staging), true);
      await releaseExportLock(lock);
    });
  });

  test('a staging directory that changed is not published', async () => {
    await withRoot(async (root) => {
      const store = await open(root);
      const preflight = await preflightExport(store, DOC, CAP);
      const lock = await acquireExportLock(store);
      const staging = await beginStaging(store, lock, preflight, new AbortController().signal);
      await staging.sink.write(PDF);
      const staged = await finishStagedPdf(staging);
      await writeStagedManifest(staging, manifestFor(staging, staged));
      const dir = path.join(root, 'staging', fs.readdirSync(path.join(root, 'staging'))[0]!);
      fs.writeFileSync(path.join(dir, 'extra'), 'x');
      await assert.rejects(publishStaging(staging), refused('staging directory changed'));
      assert.equal(await discardStaging(staging), false, 'unexpected entries are left in place');
      assert.ok(fs.existsSync(path.join(dir, 'extra')));
      await releaseExportLock(lock);
    });
  });

  test('a hard-linked staged file is not published', async () => {
    await withRoot(async (root) => {
      const store = await open(root);
      const preflight = await preflightExport(store, DOC, CAP);
      const lock = await acquireExportLock(store);
      const staging = await beginStaging(store, lock, preflight, new AbortController().signal);
      await staging.sink.write(PDF);
      const dir = path.join(root, 'staging', fs.readdirSync(path.join(root, 'staging'))[0]!);
      const outside = path.join(root, 'outside-link');
      fs.linkSync(path.join(dir, 'export.pdf.part'), outside);
      await assert.rejects(finishStagedPdf(staging), refused('staged file changed'));
      fs.unlinkSync(outside);
      assert.equal(await discardStaging(staging), true);
      await releaseExportLock(lock);
    });
  });
});

describe('preflight, retention and reporting (never deletes, moves or repairs)', () => {
  test('an existing lock (another export or a stale lock) refuses the export and is never broken', async () => {
    await withRoot(async (root) => {
      const store = await open(root);
      fs.writeFileSync(path.join(root, 'export.lock'), 'stale');
      await assert.rejects(preflightExport(store, DOC, CAP), refused(/export lock present/));
      await assert.rejects(acquireExportLock(store), refused(/export lock present/));
      assert.equal(fs.readFileSync(path.join(root, 'export.lock'), 'utf8'), 'stale');
    });
  });

  test('two cooperating exports cannot hold the lock at once', async () => {
    await withRoot(async (root) => {
      const store = await open(root);
      const results = await Promise.allSettled([acquireExportLock(store), acquireExportLock(store), acquireExportLock(store)]);
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
      for (const r of results) if (r.status === 'fulfilled') await releaseExportLock(r.value);
    });
  });

  test('a lock is released only by its own run', async () => {
    await withRoot(async (root) => {
      const store = await open(root);
      const lock = await acquireExportLock(store);
      fs.writeFileSync(path.join(root, 'export.lock'), '{"runId":"someone-else"}');
      assert.equal(await releaseExportLock(lock), false);
      assert.ok(fs.existsSync(path.join(root, 'export.lock')));
    });
  });

  test('the per-document snapshot limit (20, any state) refuses a new export', async () => {
    await withRoot(async (root) => {
      for (let i = 1; i <= MAX_SNAPSHOTS_PER_DOCUMENT; i++) writeSnapshot(root, i);
      const store = await open(root);
      const report = await inspectStorage(store);
      assert.equal(report.snapshots, 20);
      await assert.rejects(preflightExport(store, DOC, CAP), refused('snapshot limit reached for this document'));
      assert.ok(await preflightExport(store, '00000000-0000-4000-8000-000000000002', CAP), 'other documents are not affected');
    });
  });

  test('the total usage limit (1 GiB, including the size cap) refuses a new export', async () => {
    await withRoot(async (root) => {
      writeSnapshot(root, 1);
      const store = await open(root);
      const usage = (await inspectStorage(store)).usageBytes;
      await assert.rejects(preflightExport(store, DOC, MAX_TOTAL_USAGE_BYTES - usage), refused('storage usage limit would be exceeded'));
      assert.ok(await preflightExport(store, DOC, MAX_TOTAL_USAGE_BYTES - usage - 64 * 1024));
    });
  });

  test('free disk space must cover the size cap plus 1 GiB', async () => {
    await withRoot(async (root) => {
      const store = await open(root, { freeBytes: CAP + 1024 * 1024 * 1024 - 1 });
      await assert.rejects(preflightExport(store, DOC, CAP), refused('not enough free disk space'));
      const ok = await open(root, { freeBytes: CAP + 1024 * 1024 * 1024 });
      assert.ok(await preflightExport(ok, DOC, CAP));
      const real = await openSnapshotStore({ testRoot: root });
      assert.ok(await preflightExport(real, DOC, CAP), 'measured free space on the test volume');
    });
  });

  test('leftovers, part files and corrupt snapshots are reported, counted in usage, and left untouched', async () => {
    await withRoot(async (root) => {
      const leftover = path.join(root, 'staging', 'b'.repeat(32));
      fs.mkdirSync(leftover, { recursive: true });
      fs.writeFileSync(path.join(leftover, 'export.pdf.part'), Buffer.alloc(500));
      const other = '00000000-0000-4000-8000-000000000003';
      const bad = writeSnapshot(root, 1, other);
      fs.writeFileSync(path.join(bad, 'manifest.json'), '{"schema":1');
      const before = snapshotHash(listFiles(root), root);
      const store = await open(root);
      const report = await inspectStorage(store);
      assert.equal(report.stagingLeftovers, 1);
      assert.equal(report.partFiles, 1);
      assert.equal(report.corrupt, 1);
      assert.equal(report.snapshots, 0);
      assert.ok(report.usageBytes >= 500 + PDF.byteLength, 'staging and corrupt data count against usage');
      await assert.rejects(preflightExport(store, other, CAP), refused('unverifiable snapshot in this document directory'));
      const { result } = await stageAndPublish(store);
      assert.ok(result.snapshotId);
      for (const [file, hash] of before) assert.equal(snapshotHash([file], root).get(file), hash, `${file} changed`);
      assert.ok(fs.existsSync(path.join(leftover, 'export.pdf.part')));
    });
  });

  test('limits are re-checked under the lock before staging (usage that appeared after preflight)', async () => {
    await withRoot(async (root) => {
      const store = await open(root);
      const usage = (await inspectStorage(store)).usageBytes;
      const preflight = await preflightExport(store, DOC, MAX_TOTAL_USAGE_BYTES - usage - 64 * 1024);
      const lock = await acquireExportLock(store);
      fs.mkdirSync(path.join(root, 'staging', 'c'.repeat(32)), { recursive: true });
      fs.writeFileSync(path.join(root, 'staging', 'c'.repeat(32), 'export.pdf.part'), Buffer.alloc(10));
      await assert.rejects(beginStaging(store, lock, preflight, new AbortController().signal), refused('storage usage limit would be exceeded'));
      await releaseExportLock(lock);
    });
  });

  test('a snapshot filed under another document key is unverifiable and refuses exports of that key', async () => {
    await withRoot(async (root) => {
      const dir = writeSnapshot(root, 1, '00000000-0000-4000-8000-000000000005');
      const wrong = path.join(root, 'snapshots', KEY, path.basename(dir));
      fs.mkdirSync(path.dirname(wrong), { recursive: true });
      fs.renameSync(dir, wrong);
      const store = await open(root);
      assert.equal((await inspectStorage(store)).corrupt, 1);
      await assert.rejects(preflightExport(store, DOC, CAP), refused('unverifiable snapshot in this document directory'));
    });
  });


  test('a snapshot whose PDF size disagrees with its manifest is corrupt', async () => {
    await withRoot(async (root) => {
      const dir = writeSnapshot(root, 1);
      fs.appendFileSync(path.join(dir, 'export.pdf'), 'x');
      const report = await inspectStorage(await open(root));
      assert.equal(report.corrupt, 1);
    });
  });

  test('unexpected entries, links and hard links are anomalies that refuse exports', async () => {
    await withRoot(async (root) => {
      fs.writeFileSync(path.join(root, 'unexpected.txt'), 'x');
      const store = await open(root);
      assert.equal((await inspectStorage(store)).anomalies, 1);
      await assert.rejects(preflightExport(store, DOC, CAP), refused('unexpected entries in the data directory'));
    });
    await withRoot(async (root) => {
      const dir = writeSnapshot(root, 1);
      fs.linkSync(path.join(dir, 'export.pdf'), path.join(path.dirname(path.dirname(dir)), 'hardlink.pdf'));
      const report = await inspectStorage(await open(root));
      assert.ok(report.anomalies >= 1);
    });
  });

  test('a junction inside the data root is refused and its target is never written', async () => {
    await withRoot(async (root) => {
      const elsewhere = makeTempRoot();
      try {
        fs.symlinkSync(elsewhere, path.join(root, 'snapshots'), 'junction');
        const store = await open(root);
        await assert.rejects(preflightExport(store, DOC, CAP), refused('reparse point in storage path'));
        assert.deepEqual(fs.readdirSync(elsewhere), []);
      } finally {
        fs.unlinkSync(path.join(root, 'snapshots'));
        removeTempRoot(elsewhere);
      }
    });
    await withRoot(async (root) => {
      const elsewhere = makeTempRoot();
      try {
        fs.symlinkSync(elsewhere, path.join(root, 'staging'), 'junction');
        const store = await open(root);
        await assert.rejects(stageAndPublish(store), refused('reparse point in storage path'));
        assert.deepEqual(fs.readdirSync(elsewhere), []);
      } finally {
        fs.unlinkSync(path.join(root, 'staging'));
        removeTempRoot(elsewhere);
      }
    });
  });

  test('the walk is bounded: too many entries refuse the export', async () => {
    await withRoot(async (root) => {
      for (let i = 1; i <= 3; i++) writeSnapshot(root, i);
      const store = await open(root, { maxWalkEntries: 5 });
      await assert.rejects(inspectStorage(store), refused('too many entries in the data directory'));
    });
  });

  test('invalid handles are refused', async () => {
    const fake = Object.freeze(Object.create(null)) as never;
    await assert.rejects(inspectStorage(fake), refused('invalid store'));
    await assert.rejects(releaseExportLock(fake), refused('invalid lock'));
    await assert.rejects(publishStaging(fake), refused('invalid staging'));
    void ({} as ExportPreflight);
  });
});

// Agent 1 (export recovery review): failures part-way through must not leave
// anything of this run behind that would block or confuse later exports.
describe('interrupted-operation recovery (Agent 1)', () => {
  test('a failed lock write removes its own half-written lock; the next export can lock', async () => {
    await withRoot(async (root) => {
      const failing = await open(root, { failLockWrite: true });
      await assert.rejects(acquireExportLock(failing), (err: unknown) => {
        assert.ok(err instanceof BridgeError);
        assert.equal(err.code, 'STORAGE_ERROR');
        assert.equal(err.details.phase, 'lock');
        assert.ok(!JSON.stringify(err.details).includes(root), 'no path');
        return true;
      });
      assert.equal(fs.existsSync(path.join(root, 'export.lock')), false, 'no stale lock left');
      assert.equal((await inspectStorage(failing)).lockPresent, false);
      const store = await open(root);
      const lock = await acquireExportLock(store);
      assert.equal(await releaseExportLock(lock), true);
    });
  });

  test('a foreign lock is still never broken by a failing or succeeding run', async () => {
    await withRoot(async (root) => {
      fs.writeFileSync(path.join(root, 'export.lock'), '{"schema":1,"runId":"' + 'f'.repeat(32) + '"}\n');
      for (const hooks of [{ failLockWrite: true }, {}]) {
        await assert.rejects(acquireExportLock(await open(root, hooks)), refused(/export lock present/));
      }
      assert.ok(fs.readFileSync(path.join(root, 'export.lock'), 'utf8').includes('f'.repeat(32)), 'foreign lock untouched');
    });
  });

  test('a staging directory that fails its check right after creation is removed again', async () => {
    await withRoot(async (root) => {
      const store = await open(root, { afterStagingMkdir: () => { throw Object.assign(new Error('simulated'), { code: 'EIO' }); } });
      const preflight = await preflightExport(store, DOC, CAP);
      const lock = await acquireExportLock(store);
      await assert.rejects(beginStaging(store, lock, preflight, new AbortController().signal), (err: unknown) =>
        err instanceof BridgeError && err.code === 'STORAGE_ERROR' && err.details.phase === 'staging');
      assert.equal(await releaseExportLock(lock), true);
      assert.deepEqual(listFiles(root), ['staging/'], 'no leftover staging directory, no lock');
      assert.equal((await inspectStorage(store)).stagingLeftovers, 0);
    });
  });

  test('a refusal raised by that check is passed through unchanged, and the directory is still removed', async () => {
    await withRoot(async (root) => {
      const store = await open(root, { afterStagingMkdir: () => { throw new BridgeError('STORAGE_REFUSED', 'Storage refused: synthetic', { reason: 'synthetic' }); } });
      const preflight = await preflightExport(store, DOC, CAP);
      const lock = await acquireExportLock(store);
      await assert.rejects(beginStaging(store, lock, preflight, new AbortController().signal), refused('synthetic'));
      await releaseExportLock(lock);
      assert.deepEqual(listFiles(root), ['staging/']);
    });
  });
});
