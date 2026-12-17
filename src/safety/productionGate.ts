// Production data gate (Agent 1, batch B2 preparation).
//
// The ONE path by which the CLI reaches production storage, and the checks
// every operation on real notebook data must pass first (export now; upload in
// B3 must call assertProductionDataAccess before any tablet request):
//
//   1. code location protected (safety/codeLocation.ts): the bridge runs from a
//      folder that no other local account can change, replace or redirect;
//   2. private data folder verified (storage/snapshotStore.ts,
//      verifyProductionStorageRoot): <LocalAppData>\reMarkableAIBridge\data,
//      cross-checked against the Windows known folder, local fixed NTFS, no
//      reparse point, owned by the current user, no write access for others;
//   3. the data folder exists (the owner creates it; the tool never does).
//
// Order matters: the code check comes first, so code that other accounts
// could have altered never decides about storage. Every refusal is
// STORAGE_REFUSED with fixed reason tokens only (no paths). Cancellation is
// reported as CANCELLED, never as a verdict. Read-only: nothing is created,
// repaired or changed. Production storage itself remains disabled: after the
// gate, openProductionSnapshotStore() still refuses until a reviewed change
// sets PRODUCTION_STORAGE_ENABLED (activation plan: docs/B1-B2-DEVICE-BATCH.md).

import { BridgeError, abortError } from '../errors.ts';
import { assertCodeLocationProtected } from './codeLocation.ts';
import type { CodeLocationDeps } from './codeLocation.ts';
import { openNativeCaptureRoot, openProductionSnapshotStore, verifyProductionStorageRoot } from '../storage/snapshotStore.ts';
import type { NativeCaptureRoot, SnapshotStore, StorageRootDeps, StorageRootVerification } from '../storage/snapshotStore.ts';

export interface ProductionGateDeps {
  /** Replaces the code-location query (tests). */
  readonly codeLocation?: Omit<CodeLocationDeps, 'signal'>;
  /** Replaces the storage query (tests). */
  readonly storage?: Omit<StorageRootDeps, 'signal'>;
  /** Replaces the whole storage verification (tests only: the real data folder is never created). */
  readonly verifyStorage?: (deps: StorageRootDeps) => Promise<StorageRootVerification>;
  /** Replaces the final store opening (tests only; production storage is disabled). */
  readonly open?: (verification: StorageRootVerification) => Promise<SnapshotStore>;
}

function checkAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) throw abortError(signal);
}

/**
 * Checks 1-3 above, in order. Throws STORAGE_REFUSED (or CANCELLED/TIMEOUT)
 * unless all pass. Required before any operation on real notebook data.
 */
export async function assertProductionDataAccess(signal?: AbortSignal, deps: ProductionGateDeps = {}): Promise<StorageRootVerification> {
  const withSignal = signal === undefined ? {} : { signal };
  checkAborted(signal);
  await assertCodeLocationProtected({ ...deps.codeLocation, ...withSignal });
  checkAborted(signal);
  const storage = await (deps.verifyStorage ?? verifyProductionStorageRoot)({ ...deps.storage, ...withSignal });
  checkAborted(signal);
  if (storage.verdict !== 'ok') {
    throw new BridgeError('STORAGE_REFUSED', 'Storage refused: the private data folder failed verification', {
      reason: 'storage location not verified',
      reasons: storage.reasons,
    });
  }
  if (storage.dataRoot !== 'present') {
    throw new BridgeError('STORAGE_REFUSED', 'Storage refused: the private data folder does not exist (the owner creates it)', {
      reason: 'data folder missing',
    });
  }
  return storage;
}

/**
 * The CLI's only route to production storage: the gate (checks 1-4), then the
 * store, opened with the gate's own fresh verification (single use; only one
 * made by the real query counts) and refused while PRODUCTION_STORAGE_ENABLED
 * is false. Checks 5-6 follow in the caller: the allowlist is read from the
 * opened store and strictly validated, each export is authorized from fresh
 * listings, and only then does the store write (staging, publication).
 */
export async function openProductionStore(signal?: AbortSignal, deps: ProductionGateDeps = {}): Promise<SnapshotStore> {
  const verification = await assertProductionDataAccess(signal, deps);
  checkAborted(signal);
  return (deps.open ?? openProductionSnapshotStore)(verification);
}

/**
 * E3e: the production native folder (`<LocalAppData>\reMarkableAIBridge\native`, beside the
 * data root), after the same gate: code location first, then the verified data root, then the
 * folder's own checks (present, plain, not synchronized). Creates nothing.
 */
export async function openProductionNativeRoot(signal?: AbortSignal, deps: ProductionGateDeps = {}): Promise<NativeCaptureRoot> {
  await assertProductionDataAccess(signal, deps);
  checkAborted(signal);
  // S9-ST2: the native folder's own location is verified with the real Windows query, before any read or write.
  return openNativeCaptureRoot(signal === undefined ? {} : { signal });
}
