// Production data gate (Agent 1, B2 preparation): fail-closed ordering of the
// code-location check, the storage verification and the (still disabled)
// production store. Synthetic reports only; the real PowerShell queries are
// never run, and the real data folder is never created.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { CodeLocationReport, StorageLocationReport } from '../../src/device/windowsRouteQuery.ts';
import { BridgeError } from '../../src/errors.ts';
import { assertProductionDataAccess, openProductionStore } from '../../src/safety/productionGate.ts';
import type { ProductionGateDeps } from '../../src/safety/productionGate.ts';
import { productionDataRoot } from '../../src/storage/snapshotStore.ts';
import { realAppFolderState } from '../helpers/realDataState.ts';
import type { SnapshotStore, StorageRootVerification } from '../../src/storage/snapshotStore.ts';

const CODE_OK: CodeLocationReport = Object.freeze({
  driveType: 'Fixed', ready: true, fileSystem: 'NTFS', components: 5, reparsePoints: 0, ownerIsCurrentUser: true,
  targetWriteRules: 0, ancestorReplaceRules: 0, ancestorUntrustedOwners: 0, treeItems: 250, treeReparsePoints: 0,
  treeWritableItems: 0, treeTruncated: false,
});
const LOCATION_OK: StorageLocationReport = Object.freeze({
  driveType: 'Fixed', ready: true, fileSystem: 'NTFS', components: 6, reparsePoints: 0,
  ownerIsCurrentUser: true, rules: 4, broadWriteRules: 0, otherWriteRules: 0, belowLocalAppData: 2,
});
const STORAGE_OK: StorageRootVerification = Object.freeze({ verdict: 'ok', reasons: [], dataRoot: 'present', location: LOCATION_OK });
const FAKE_STORE = Object.freeze(Object.create(null)) as SnapshotStore;
const SYNTHETIC_CODE_ROOT = 'C:\\Users\\synthetic\\source\\bridge';

/** Records the order of every step the gate takes. */
function harness(over: { code?: Partial<CodeLocationReport> | 'fail'; storage?: Partial<StorageRootVerification>; onCode?: () => void } = {}) {
  const calls: string[] = [];
  const deps: ProductionGateDeps = {
    codeLocation: {
      codeRoot: SYNTHETIC_CODE_ROOT,
      query: async () => {
        calls.push('code');
        over.onCode?.();
        if (over.code === 'fail') throw new Error('query failed');
        return Object.freeze({ ...CODE_OK, ...over.code });
      },
    },
    verifyStorage: async () => {
      calls.push('storage');
      return Object.freeze({ ...STORAGE_OK, ...over.storage });
    },
    open: async () => {
      calls.push('open');
      return FAKE_STORE;
    },
  };
  return { calls, deps };
}

function refusedWith(reason: string, reasons?: readonly string[]) {
  return (err: unknown) => {
    assert.ok(err instanceof BridgeError, String(err));
    assert.equal(err.code, 'STORAGE_REFUSED');
    assert.equal(err.details.reason, reason);
    if (reasons !== undefined) assert.deepEqual(err.details.reasons, reasons);
    assert.ok(!JSON.stringify(err.details).includes('synthetic'), 'no path in the details');
    return true;
  };
}

describe('production data gate', () => {
  test('all checks pass: code location, then storage, then the store (in that order)', async () => {
    const { calls, deps } = harness();
    assert.equal(await openProductionStore(undefined, deps), FAKE_STORE);
    assert.deepEqual(calls, ['code', 'storage', 'open']);
  });

  const exposed: [string, Partial<CodeLocationReport>, string][] = [
    ['code folder writable by others', { targetWriteRules: 1 }, 'code-folder-writable-by-others'],
    ['ancestor replaceable by others', { ancestorReplaceRules: 1 }, 'ancestor-replaceable-by-others'],
    ['ancestor owned by others', { ancestorUntrustedOwners: 1 }, 'ancestor-owned-by-others'],
    ['code files writable by others', { treeWritableItems: 3 }, 'code-files-writable-by-others'],
    ['reparse point in the code tree', { treeReparsePoints: 1 }, 'reparse-point-in-code-tree'],
    ['reparse point above the code', { reparsePoints: 1 }, 'reparse-point-in-path'],
    ['code tree too large to verify', { treeTruncated: true }, 'code-tree-too-large'],
    ['network drive', { driveType: 'Network' }, 'not-fixed-drive'],
    ['FAT file system', { fileSystem: 'FAT32' }, 'not-ntfs'],
    ['another owner', { ownerIsCurrentUser: false }, 'owner-not-current-user'],
  ];
  for (const [name, report, reason] of exposed) {
    test(`unsafe code location refuses before storage is examined: ${name}`, async () => {
      const { calls, deps } = harness({ code: report });
      await assert.rejects(openProductionStore(undefined, deps), refusedWith('code location not protected', [reason]));
      assert.deepEqual(calls, ['code'], 'storage and store never reached');
    });
  }

  test('an unverifiable code location fails closed (location-unverified)', async () => {
    const { calls, deps } = harness({ code: 'fail' });
    await assert.rejects(assertProductionDataAccess(undefined, deps), refusedWith('code location not protected', ['location-unverified']));
    assert.deepEqual(calls, ['code']);
  });

  test('a refused storage verification stops before the store, passing only reason tokens', async () => {
    const { calls, deps } = harness({ storage: { verdict: 'refused', reasons: ['local-app-data-mismatch', 'writable-by-broad-groups'] } });
    await assert.rejects(openProductionStore(undefined, deps), refusedWith('storage location not verified', ['local-app-data-mismatch', 'writable-by-broad-groups']));
    assert.deepEqual(calls, ['code', 'storage']);
  });

  test('a verified but missing data folder is refused, never created', async () => {
    const { calls, deps } = harness({ storage: { dataRoot: 'missing' } });
    await assert.rejects(openProductionStore(undefined, deps), refusedWith('data folder missing'));
    assert.deepEqual(calls, ['code', 'storage']);
  });

  test('cancellation before, during and after the code check is CANCELLED, never a verdict', async () => {
    const before = new AbortController();
    before.abort();
    const a = harness();
    await assert.rejects(openProductionStore(before.signal, a.deps), (err: unknown) => err instanceof BridgeError && err.code === 'CANCELLED');
    assert.deepEqual(a.calls, []);

    const during = new AbortController();
    const b = harness({ onCode: () => during.abort() });
    await assert.rejects(openProductionStore(during.signal, b.deps), (err: unknown) => err instanceof BridgeError && err.code === 'CANCELLED');
    assert.deepEqual(b.calls, ['code'], 'storage not examined after cancellation');
  });

  test('the signal reaches both queries', async () => {
    const controller = new AbortController();
    const seen: (AbortSignal | undefined)[] = [];
    const deps: ProductionGateDeps = {
      codeLocation: { codeRoot: SYNTHETIC_CODE_ROOT, query: async (_t, options) => { seen.push(options.signal); return CODE_OK; } },
      verifyStorage: async (d) => { seen.push(d.signal); return STORAGE_OK; },
      open: async () => FAKE_STORE,
    };
    await openProductionStore(controller.signal, deps);
    assert.deepEqual(seen, [controller.signal, controller.signal]);
  });

  test('default store (activated): a gate that used a substituted storage verification cannot open production storage', async () => {
    const { deps } = harness();
    const { open: _ignored, ...withoutOpen } = deps;
    await assert.rejects(openProductionStore(undefined, withoutOpen), /needs a verification by the real storage query/);
  });

  test('default storage verification (real derivation, read-only) refuses a query that disagrees with the known folder', async () => {
    const realBefore = realAppFolderState();
    const { deps } = harness();
    const { verifyStorage: _ignored, ...realStorage } = deps;
    const real = { ...realStorage, storage: { query: async () => Object.freeze({ ...LOCATION_OK, belowLocalAppData: -1 }) } };
    await assert.rejects(assertProductionDataAccess(undefined, real), refusedWith('storage location not verified'));
    assert.deepEqual(realAppFolderState(), realBefore, 'nothing created or changed');
  });
});

// B2 activation preparation: production storage is still disabled, and even the
// opening function refuses anything but a fresh, genuine verification.
describe('production store opening (activated 2026-12-14, owner-authorized)', () => {
  test('forged, copied or missing verifications never open production storage', async () => {
    const { PRODUCTION_STORAGE_ENABLED, openProductionSnapshotStore } = await import('../../src/storage/snapshotStore.ts');
    assert.equal(PRODUCTION_STORAGE_ENABLED, true);
    for (const forged of [STORAGE_OK, { ...STORAGE_OK }, Object.freeze({ verdict: 'ok', reasons: [], dataRoot: 'present', location: null }), null, undefined, {}]) {
      await assert.rejects(openProductionSnapshotStore(forged as never), /needs a verification by the real storage query/);
    }
  });

  test('a verification made with an injected query is refused by the opener, even when ok and present', async () => {
    const { openProductionSnapshotStore, verifyTestStorageRoot } = await import('../../src/storage/snapshotStore.ts');
    const { makeTempRoot, removeTempRoot } = await import('../helpers/tempDir.ts');
    const temp = makeTempRoot();
    try {
      fs.mkdirSync(path.join(temp, 'reMarkableAIBridge', 'data'), { recursive: true });
      const v = await verifyTestStorageRoot(temp, { query: async () => Object.freeze({ ...LOCATION_OK, belowLocalAppData: 2 }) });
      assert.equal(v.verdict, 'ok');
      assert.equal(v.dataRoot, 'present');
      await assert.rejects(openProductionSnapshotStore(v), /needs a verification by the real storage query/);
    } finally {
      removeTempRoot(temp);
    }
  });

  test('the store opener receives exactly the gate verification object', async () => {
    const seen: unknown[] = [];
    const { deps } = harness();
    await openProductionStore(undefined, { ...deps, open: async (v) => { seen.push(v); return FAKE_STORE; } });
    assert.equal(seen.length, 1);
    assert.equal((seen[0] as StorageRootVerification).verdict, 'ok');
    assert.equal((seen[0] as StorageRootVerification).dataRoot, 'present');
  });

  test('a verification made with an injected query never becomes an opening token', async () => {
    const { verifyProductionStorageRoot } = await import('../../src/storage/snapshotStore.ts');
    const { openProductionSnapshotStore } = await import('../../src/storage/snapshotStore.ts');
    const realBefore = realAppFolderState();
    // Agree with the derivation whatever exists (the owner may have prepared the folder),
    // so the verification can be ok: it must still never open production storage.
    const dataRoot = productionDataRoot();
    const depth = fs.existsSync(dataRoot) ? 2 : fs.existsSync(path.win32.dirname(dataRoot)) ? 1 : 0;
    const v = await verifyProductionStorageRoot({ query: async () => Object.freeze({ ...LOCATION_OK, belowLocalAppData: depth }) });
    await assert.rejects(openProductionSnapshotStore(v), /needs a verification by the real storage query/);
    assert.deepEqual(realAppFolderState(), realBefore, 'nothing created or changed');
  });
});
