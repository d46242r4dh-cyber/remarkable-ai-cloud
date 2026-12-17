// Stage 1C-5: pure storage path rules and the schema-1 manifest. No I/O.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DOC_KEY,
  RUN_ID,
  SNAPSHOT_ID,
  checkRootPath,
  componentChain,
  docDir,
  docKeyFromDigest,
  fileIn,
  isStrictlyInside,
  isUnderAnyRoot,
  lockPath,
  samePath,
  snapshotDir,
  snapshotIdFor,
  stagingDir,
} from '../../src/storage/storagePaths.ts';
import {
  MANIFEST_MAX_BYTES,
  TOOL_VERSION,
  checkManifest,
  parseManifest,
  serializeManifest,
} from '../../src/storage/manifest.ts';
import type { ManifestV1 } from '../../src/storage/manifest.ts';
import { SENTINEL_NAME } from '../fixtures/synthetic.ts';

const ROOT = 'C:\\Synthetic\\data';
const RUN = 'a'.repeat(32);
const KEY = '0123456789abcdef';
const SNAP = '20261213T101500123Z-0123456789abcdef';

function refusedWith(reason: string) {
  return (err: unknown) => (err as { storageReason?: unknown }).storageReason === reason;
}

describe('generated names', () => {
  test('docKey is the first 16 hex characters of a SHA-256 digest; anything else is refused', () => {
    assert.equal(docKeyFromDigest('f'.repeat(64)), 'f'.repeat(16));
    assert.match(docKeyFromDigest('0123456789abcdef'.repeat(4)), DOC_KEY);
    for (const bad of ['', 'F'.repeat(64), 'f'.repeat(63), 'g'.repeat(64), `${'f'.repeat(64)}\n`]) {
      assert.throws(() => docKeyFromDigest(bad), refusedWith('invalid digest'));
    }
  });

  test('snapshotId is a UTC timestamp plus 64 random bits', () => {
    const id = snapshotIdFor(new Date('2026-12-13T10:15:00.123Z'), '0123456789abcdef');
    assert.equal(id, SNAP);
    assert.match(id, SNAPSHOT_ID);
    assert.throws(() => snapshotIdFor(new Date('x'), '0123456789abcdef'));
    assert.throws(() => snapshotIdFor(new Date(), '0123456789ABCDEF'));
    assert.throws(() => snapshotIdFor(new Date(), '../../evil-name'));
  });
});

describe('data root rules', () => {
  test('only absolute, normalized drive paths are accepted', () => {
    assert.equal(checkRootPath('C:\\Users\\synthetic\\AppData\\Local\\Temp\\x'), 'C:\\Users\\synthetic\\AppData\\Local\\Temp\\x');
    const bad = [
      '', 'data', '.\\data', 'C:data', 'C:/Synthetic/data', 'C:\\Synthetic\\data\\', 'C:\\Synthetic\\..\\data',
      'C:\\Synthetic\\.\\data', '\\\\server\\share\\data', '\\\\?\\C:\\data', '\\\\.\\C:\\data', 'C:\\Syn|thetic',
      'C:\\Synthetic\\data:stream', 'C:\\Synthetic\\da\x00ta', `C:\\${'x'.repeat(220)}`,
    ];
    for (const root of bad) assert.throws(() => checkRootPath(root), undefined, JSON.stringify(root));
  });

  test('containment is strict and case-insensitive', () => {
    assert.equal(isStrictlyInside(ROOT, `${ROOT}\\staging`), true);
    assert.equal(isStrictlyInside(ROOT, 'c:\\SYNTHETIC\\DATA\\staging'), true);
    assert.equal(isStrictlyInside(ROOT, ROOT), false);
    assert.equal(isStrictlyInside(ROOT, 'C:\\Synthetic\\database'), false, 'prefix is not containment');
    assert.equal(isStrictlyInside(ROOT, 'C:\\Synthetic'), false);
    assert.equal(isStrictlyInside(ROOT, 'D:\\Synthetic\\data\\x'), false);
    assert.equal(samePath('C:\\A\\b', 'c:\\a\\B'), true);
    assert.equal(samePath('C:\\A\\b', 'C:\\A\\bc'), false);
  });

  test('synchronized-folder detection compares whole components, case-insensitively', () => {
    const roots = ['C:\\Users\\synthetic\\OneDrive'];
    assert.equal(isUnderAnyRoot('C:\\Users\\synthetic\\OneDrive', roots), true);
    assert.equal(isUnderAnyRoot('c:\\users\\SYNTHETIC\\onedrive\\Projects\\data', roots), true);
    assert.equal(isUnderAnyRoot('C:\\Users\\synthetic\\OneDriveBackup\\data', roots), false);
    assert.equal(isUnderAnyRoot('C:\\Users\\synthetic\\data', roots), false);
    assert.equal(isUnderAnyRoot('C:\\x', ['relative\\path', '']), false, 'non-absolute roots are ignored');
  });
});

describe('layout', () => {
  test('every path is built from validated generated names and stays inside the root', () => {
    assert.equal(stagingDir(ROOT, RUN), `${ROOT}\\staging\\${RUN}`);
    assert.equal(docDir(ROOT, KEY), `${ROOT}\\snapshots\\${KEY}`);
    assert.equal(snapshotDir(ROOT, KEY, SNAP), `${ROOT}\\snapshots\\${KEY}\\${SNAP}`);
    assert.equal(lockPath(ROOT), `${ROOT}\\export.lock`);
    assert.match(RUN, RUN_ID);
  });

  test('names that are not generated are refused (no traversal, no notebook names)', () => {
    for (const run of ['..', '..\\..\\x', 'A'.repeat(32), 'a'.repeat(31), SENTINEL_NAME]) {
      assert.throws(() => stagingDir(ROOT, run), refusedWith('invalid run id'), run);
    }
    for (const key of ['..', 'ABCDEF0123456789', '0123456789abcde', SENTINEL_NAME]) {
      assert.throws(() => docDir(ROOT, key), refusedWith('invalid doc key'), key);
    }
    for (const id of ['..', `${SNAP}\\..`, SENTINEL_NAME, SNAP.toUpperCase()]) {
      assert.throws(() => snapshotDir(ROOT, KEY, id), refusedWith('invalid snapshot id'), id);
    }
    for (const name of ['..\\export.pdf', 'other.pdf', 'manifest.json\\..', SENTINEL_NAME]) {
      assert.throws(() => fileIn(`${ROOT}\\staging\\${RUN}`, name), refusedWith('unexpected file name'), name);
    }
  });

  test('componentChain lists every component from the root down', () => {
    assert.deepEqual([...componentChain(ROOT, snapshotDir(ROOT, KEY, SNAP))], [
      ROOT, `${ROOT}\\snapshots`, `${ROOT}\\snapshots\\${KEY}`, `${ROOT}\\snapshots\\${KEY}\\${SNAP}`,
    ]);
    assert.deepEqual([...componentChain(ROOT, ROOT)], [ROOT]);
    assert.throws(() => componentChain(ROOT, 'C:\\Synthetic\\other'), refusedWith('path escapes the data root'));
  });
});

function manifest(overrides: Partial<Record<keyof ManifestV1, unknown>> = {}): ManifestV1 {
  return {
    schema: 1,
    snapshotId: SNAP,
    docId: '00000000-0000-4000-8000-000000000001',
    docType: 'DocumentType',
    parentId: null,
    modifiedClientBefore: '2026-01-01T00:00:00.000Z',
    modifiedClientAfter: '2026-01-01T00:00:00.000Z',
    sourceMetadataEqual: true,
    exportedAt: '2026-12-13T10:15:00.123Z',
    bytes: 1234,
    sha256: 'a'.repeat(64),
    contentType: 'application/pdf',
    formatValidation: {
      method: 'basic', version: '1.7', header: 'pass', noMarkupSignature: 'pass', size: 'pass', eofMarker: 'pass', startxref: 'pass', xrefTarget: 'pass',
    },
    sameBytesAs: null,
    toolVersion: TOOL_VERSION,
    firmwareNote: null,
    ...overrides,
  } as ManifestV1;
}

describe('manifest schema 1', () => {
  test('a valid manifest round-trips through serialize and parse', () => {
    const m = manifest();
    const bytes = serializeManifest(m);
    assert.deepEqual(parseManifest(bytes), m);
    assert.ok(bytes.byteLength < MANIFEST_MAX_BYTES);
  });

  test('the tool version matches package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };
    assert.equal(TOOL_VERSION, pkg.version);
  });

  test('unknown, missing or name-like keys are refused (no names in manifests)', () => {
    assert.equal(checkManifest({ ...manifest(), VissibleName: SENTINEL_NAME }), null);
    assert.equal(checkManifest({ ...manifest(), name: SENTINEL_NAME }), null);
    const { sha256: _omit, ...missing } = manifest();
    assert.equal(checkManifest(missing), null);
    assert.throws(() => serializeManifest({ ...manifest(), name: SENTINEL_NAME } as unknown as ManifestV1), /invalid manifest/);
  });

  test('metadata equality must be consistent with the recorded values', () => {
    assert.equal(checkManifest(manifest({ sourceMetadataEqual: false })), null, 'false is never published');
    assert.equal(checkManifest(manifest({ modifiedClientAfter: '2026-01-02T00:00:00.000Z' })), null);
    assert.equal(checkManifest(manifest({ sourceMetadataEqual: 'unknown' })), null, 'unknown needs both values absent');
    assert.ok(checkManifest(manifest({ sourceMetadataEqual: 'unknown', modifiedClientBefore: null, modifiedClientAfter: null })));
    assert.equal(checkManifest(manifest({ modifiedClientBefore: null, modifiedClientAfter: null })), null, 'true needs known values');
  });

  test('field formats are strict', () => {
    const bad: Partial<Record<keyof ManifestV1, unknown>>[] = [
      { schema: 2 }, { snapshotId: '../x' }, { docId: 'ABC' }, { docType: 'CollectionType' }, { parentId: 'x' },
      { parentId: '00000000-0000-4000-8000-000000000001' }, { exportedAt: 'yesterday' }, { bytes: 0 }, { bytes: 1.5 },
      { sha256: 'A'.repeat(64) }, { contentType: 'text/html' }, { sameBytesAs: 'x' }, { toolVersion: 'dev' },
      { firmwareNote: 'x'.repeat(101) }, { formatValidation: { method: 'full' } },
    ];
    for (const override of bad) assert.equal(checkManifest(manifest(override)), null, JSON.stringify(override));
  });

  test('parseManifest refuses empty, oversized, non-UTF-8 and non-JSON bytes', () => {
    assert.equal(parseManifest(new Uint8Array(0)), null);
    assert.equal(parseManifest(new Uint8Array(MANIFEST_MAX_BYTES + 1).fill(0x20)), null);
    assert.equal(parseManifest(new Uint8Array([0xff, 0xfe, 0x7b])), null);
    assert.equal(parseManifest(new TextEncoder().encode('{"schema":1')), null);
  });
});
