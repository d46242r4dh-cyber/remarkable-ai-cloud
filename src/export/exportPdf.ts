// PDF export orchestration (Stage 1C-5, plan §7.2, Part J). One export of one
// allowlisted document within one command context. No CLI command uses this
// yet (production export commands are a later step).
//
// Sequence (each step refuses before the next; nothing is retried):
//    1. validate the command context
//    2. validate the inputs that need no request: allowlisted document and its
//       folder path, client able to list and download, request budget
//    3. storage preflight (no tablet request on failure)
//    4. acquire the export lock
//    5. fresh-listing evidence: root + one listing per folder level, exact ID
//       selection of a document in the allowlisted folder
//    6. export authorization, created from the fresh selection
//    7. private staging directory and part file
//    8. authorization redeemed (single use) immediately before the download;
//       its download grant is consumed by the client before the request
//    9. authorized download streamed into staging (SHA-256 while streaming)
//   10. byte counts cross-checked; basic PDF format validation
//   11. post-export listing of the parent folder
//   12. identity, kind and parent re-verified
//   13. ModifiedClient before/after evaluated (D-H1)
//   14. manifest prepared in staging; context re-checked; atomic publication
//   15. staging discarded on any failure; lock released (always)
//
// Not published when: identity or kind changes, the parent is inconsistent,
// the post-export listing fails, a known ModifiedClient differs, ModifiedClient
// changes between known and unknown, the download is incomplete, the PDF
// validation fails, the command is cancelled or its deadline passes before
// publication, or a limit is exceeded. Equal ModifiedClient values or equal
// hashes are NOT proof that a notebook is unchanged (D-017).

import { BridgeError } from '../errors.ts';
import {
  assertContextActive,
  commandRequestsRemaining,
  commandSignal,
  isContextActive,
} from '../device/commandContext.ts';
import type { CommandContext } from '../device/commandContext.ts';
import { currentEvidenceRecord, evidenceEntries, listFolder, listRoot, resolveFolderPath } from '../device/discovery.ts';
import type { ListingEvidence } from '../device/discovery.ts';
import { allowlistedFolderPath, authorizeExport, redeemExportAuthorization } from '../device/exportAuthorization.ts';
import type { ExportAllowlist } from '../device/exportAuthorization.ts';
import { documentIdValue, isDocumentId } from '../device/identifiers.ts';
import type { DocumentId } from '../device/identifiers.ts';
import type { ModifiedClient, PrivateEntry } from '../device/privateListing.ts';
import { selectById } from '../device/selection.ts';
import { downloadAccessFor, downloadLimits, listingAccessFor } from '../device/usbWebClient.ts';
import type { DownloadLimits, DownloadSink, UsbWebClient } from '../device/usbWebClient.ts';
import { readNativeNotebook, summarizeNotebook } from '../extraction/nativeNotebook.ts';
import type { NativeSummary } from '../extraction/nativeNotebook.ts';
import { TOOL_VERSION } from '../storage/manifest.ts';
import type { ManifestV1 } from '../storage/manifest.ts';
import {
  acquireExportLock,
  beginStaging,
  discardStaging,
  finishStagedPdf,
  preflightExport,
  publishStaging,
  releaseExportLock,
  validateStagedPdf,
  writeNativeCapture,
  writeStagedManifest,
  NATIVE_CAPTURE_MAX_BYTES,
} from '../storage/snapshotStore.ts';
import type { ExportLock, NativeCaptureRoot, SnapshotStore, Staging } from '../storage/snapshotStore.ts';
import type { PdfFormatResult } from './pdfFormat.ts';

export interface ExportOptions {
  /** Download limits; may only lower the approved values (size cap up to 256 MiB). */
  readonly limits?: DownloadLimits;
}

export interface ExportOutcome {
  readonly published: true;
  readonly snapshotId: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly sourceMetadataEqual: true | 'unknown';
  readonly formatValidation: PdfFormatResult;
  readonly sameBytesAs: string | null;
  readonly readOnlyApplied: boolean;
  /** The command was cancelled while the (uninterruptible) publication ran: the snapshot is complete. */
  readonly cancelledAfterPublication: boolean;
  readonly requestsUsed: number;
}

/**
 * Request-free and file-free check that a client can export at all: it must
 * have listing access and ENABLED grant-gated download access. The production
 * client has no download access (no download endpoint is promoted) and
 * physical download access is disabled in this stage, so the export command
 * is refused here, before any file or tablet access (Stage 1C-6, Part F).
 */
export function assertExportCapable(client: UsbWebClient): void {
  listingAccessFor(client);
  let enabled = false;
  try {
    enabled = downloadAccessFor(client).enabled;
  } catch {
    enabled = false;
  }
  if (!enabled) {
    throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: PDF export from the tablet is not enabled in this stage', {
      reason: 'PDF export from the tablet is not enabled in this stage',
    });
  }
}

/** Device requests of one export at folder depth d: (1 + d) listings, 1 download, 1 post-export listing. */
export function exportRequestCount(depth: number): number {
  return depth + 3;
}

function refused(reason: string): BridgeError {
  return new BridgeError('SELECTION_REFUSED', `Export refused: ${reason}`, { reason });
}

function changed(reason: string): BridgeError {
  return new BridgeError('EXPORT_SOURCE_CHANGED', `Not published: the document changed during the export (${reason})`, { reason });
}

/** D-H1 evaluation of ModifiedClient before and after. Exported for tests. */
export function compareModifiedClient(before: ModifiedClient, after: ModifiedClient): true | 'unknown' {
  if (before.status === 'known' && after.status === 'known') {
    if (before.value !== after.value) throw changed('modified-client-changed');
    return true;
  }
  if (before.status === 'unknown' && after.status === 'unknown') return 'unknown';
  // known -> unknown or unknown -> known: the listings disagree about the
  // metadata itself, so stability cannot be assessed.
  throw changed('metadata-availability-changed');
}

function postExportEntry(ctx: CommandContext, evidence: ListingEvidence, docIdValue: string): PrivateEntry {
  const matches = evidenceEntries(ctx, evidence).filter((e) => e.id !== null && documentIdValue(e.id) === docIdValue);
  if (matches.length === 0) throw changed('entry-missing');
  if (matches.length > 1) throw changed('entry-duplicated');
  return matches[0]!;
}

function isDeadlineOrCancel(err: unknown): boolean {
  return err instanceof BridgeError && (err.code === 'CANCELLED' || (err.code === 'TIMEOUT' && err.details.phase === 'command-deadline'));
}

/**
 * Steps 11-13 of an export, shared with the native notebook capture (E3e): one
 * post-export listing of the parent folder; identity, kind and parent; then
 * ModifiedClient before and after (D-H1). Throws EXPORT_SOURCE_CHANGED or
 * EXPORT_UNCONFIRMED, after which nothing may be kept.
 */
export async function confirmSourceAfterDownload(
  ctx: CommandContext,
  client: UsbWebClient,
  evidence: ListingEvidence,
  target: { readonly parentId: DocumentId | null; readonly modifiedClientBefore: ModifiedClient },
  docIdValue: string,
): Promise<{ readonly entry: PrivateEntry; readonly sourceMetadataEqual: true | 'unknown' }> {
  // 11. Post-export listing of the parent folder (one request).
  let after: ListingEvidence;
  try {
    const record = currentEvidenceRecord(ctx, evidence);
    after = record.parent === null
      ? await listRoot(ctx, client)
      : await listFolder(ctx, client, record.parent, record.folderId!);
  } catch (err) {
    if (isDeadlineOrCancel(err) || !isContextActive(ctx)) throw err;
    // A listing that arrived but contradicts itself (parent mismatch, duplicate) is
    // evidence about the source, not a failure to confirm.
    if (err instanceof BridgeError && err.code === 'LISTING_INCONSISTENT') throw changed('listing-inconsistent');
    const cause = err instanceof BridgeError ? err.code : 'unknown';
    throw new BridgeError('EXPORT_UNCONFIRMED', 'Not published: the post-export listing failed', { cause });
  }

  // 12. Identity, kind and parent.
  const entry = postExportEntry(ctx, after, docIdValue);
  if (!entry.usable || entry.kind !== 'document') throw changed('identity-changed');
  const parentOk = target.parentId === null
    ? entry.parent.kind === 'root'
    : entry.parent.kind === 'folder' && documentIdValue(entry.parent.id) === documentIdValue(target.parentId);
  if (!parentOk) throw changed('parent-changed');

  // 13. ModifiedClient before/after (D-H1).
  return { entry, sourceMetadataEqual: compareModifiedClient(target.modifiedClientBefore, entry.modifiedClient) };
}

/**
 * Exports one allowlisted document to a new snapshot. Resolves only with a
 * published snapshot; every other outcome is a BridgeError and leaves no
 * snapshot and no staging of this run.
 */
export async function exportPdf(
  ctx: CommandContext,
  client: UsbWebClient,
  allowlist: ExportAllowlist,
  docId: DocumentId,
  store: SnapshotStore,
  options: ExportOptions = {},
): Promise<ExportOutcome> {
  // 1-2. Context and request-free input checks.
  assertContextActive(ctx);
  if (!isDocumentId(docId)) throw refused('invalid identifier');
  const folderPath = allowlistedFolderPath(allowlist, docId);
  if (folderPath === null) throw refused('document is not on the export allowlist');
  const limits = downloadLimits(options.limits ?? {});
  const listing = listingAccessFor(client);
  if (folderPath.length > 0 && listing.folderTemplate === null) {
    throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: nested listing not permitted by this policy', {
      reason: 'nested listing not permitted by this policy',
    });
  }
  const download = downloadAccessFor(client);
  // E3e: an export takes the PDF form only (the native archive has its own path, captureNativeNotebook).
  if (download.format !== 'pdf') {
    throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: not a PDF download policy', { reason: 'not a PDF download policy' });
  }
  // Stage 1C-7A: a client whose download access is disabled (physical policies
  // in this stage) is refused here, before the first listing request, so an
  // export or download experiment can never spend a tablet request it cannot finish.
  assertExportCapable(client);
  const needed = exportRequestCount(folderPath.length);
  if (needed > commandRequestsRemaining(ctx)) {
    throw new BridgeError('DISCOVERY_LIMIT', `Discovery limit reached: requests (${needed} needed for this export)`, {
      limit: 'requests',
      needed,
    });
  }
  const docIdValue = documentIdValue(docId);
  const requestsBefore = commandRequestsRemaining(ctx);
  const signal = commandSignal(ctx);

  // 3. Storage preflight: no tablet request on failure.
  const preflight = await preflightExport(store, docIdValue, limits.maxBytes);
  assertContextActive(ctx);

  // 4. One export at a time.
  const lock: ExportLock = await acquireExportLock(store);
  let staging: Staging | null = null;
  let published = false;
  try {
    // 5. Fresh-listing evidence and exact selection.
    const evidence = await resolveFolderPath(ctx, client, folderPath);
    const selection = selectById(ctx, evidence, docId, 'document');

    // 6. Authorization from the fresh selection (checks allowlist and path again).
    const authorization = authorizeExport(ctx, allowlist, selection);

    // 7. Private staging (limits re-checked under the lock).
    staging = await beginStaging(store, lock, preflight, signal);

    // 8. Redeem immediately before the download: single use, never reusable.
    const target = redeemExportAuthorization(ctx, authorization);

    // 9. Authorized, streamed download.
    const received = await download.download(ctx, target.grant, target.docId, staging.sink, limits);
    assertContextActive(ctx);

    // 10. Cross-check counts; basic PDF format validation.
    const staged = await finishStagedPdf(staging);
    if (staged.bytes !== received.bytes || staged.bytes !== received.declaredLength) {
      throw new BridgeError('DOWNLOAD_INCOMPLETE', 'Download incomplete: byte counts disagree; nothing is kept', { reason: 'byte counts disagree' });
    }
    const format = await validateStagedPdf(staging);
    if (!format.ok) {
      throw new BridgeError('PDF_INVALID', `Not a valid PDF by basic format validation (${format.failure})`, { check: format.failure ?? 'unknown' });
    }
    assertContextActive(ctx);

    // 11-13. Post-export listing; identity, kind and parent; ModifiedClient (D-H1).
    const { entry, sourceMetadataEqual } = await confirmSourceAfterDownload(ctx, client, evidence, target, docIdValue);

    // 14. Manifest, final checks, publication.
    const sameBytesAs = preflight.earlierHashes.get(staged.sha256) ?? null;
    const manifest: ManifestV1 = {
      schema: 1,
      snapshotId: staging.snapshotId,
      docId: docIdValue,
      docType: 'DocumentType',
      parentId: target.parentId === null ? null : documentIdValue(target.parentId),
      modifiedClientBefore: target.modifiedClientBefore.status === 'known' ? target.modifiedClientBefore.value : null,
      modifiedClientAfter: entry.modifiedClient.status === 'known' ? entry.modifiedClient.value : null,
      sourceMetadataEqual,
      exportedAt: new Date().toISOString(),
      bytes: staged.bytes,
      sha256: staged.sha256,
      contentType: 'application/pdf',
      formatValidation: { method: 'basic', version: format.version, ...format.checks },
      sameBytesAs,
      toolVersion: TOOL_VERSION,
      firmwareNote: null,
    };
    await writeStagedManifest(staging, manifest);
    assertContextActive(ctx); // last cancellation point: after this the rename is not interrupted
    const result = await publishStaging(staging);
    published = true;
    return Object.freeze({
      published: true,
      snapshotId: result.snapshotId,
      bytes: staged.bytes,
      sha256: staged.sha256,
      sourceMetadataEqual,
      formatValidation: format,
      sameBytesAs,
      readOnlyApplied: result.readOnlyApplied,
      cancelledAfterPublication: signal.aborted,
      requestsUsed: requestsBefore - commandRequestsRemaining(ctx),
    });
  } finally {
    // 15. Cleanup of this run only; never anything else.
    if (staging !== null && !published) await discardStaging(staging);
    await releaseExportLock(lock).catch(() => false); // a lock left in place is reported by the next inspection
  }
}

// ---- E3e: the native notebook archive (.rmdoc) ------------------------------
//
// Mirrors exportPdf step for step (allowlist, fresh-listing selection, single-use export
// authorization and download grant, guarded download, post-download listing with identity,
// parent and ModifiedClient checks). It differs only in what it keeps: the archive is held
// in memory (bounded), validated in full and matched to the requested document identifier,
// and only then written by the store to the native folder, never into the snapshot store.
// Physical use needs the `rmdoc-download` experiment, the owner's separate approval and the
// open stage gate.

export interface NativeCaptureOutcome {
  readonly published: true;
  readonly captureId: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly contentType: string;
  /** Always true: the capture requires known, equal ModifiedClient values (C1's C8). */
  readonly sourceMetadataEqual: true;
  readonly structure: NativeSummary;
  /** Always true: a capture whose files cannot both be made read-only is refused (S9-ST1). */
  readonly readOnlyApplied: true;
  readonly requestsUsed: number;
}

function memorySink(maxBytes: number): { sink: DownloadSink; bytes(): Uint8Array; total(): number } {
  const chunks: Uint8Array[] = [];
  let total = 0;
  return {
    sink: {
      async write(chunk: Uint8Array) {
        total += chunk.byteLength;
        if (total > maxBytes) throw new BridgeError('TOO_LARGE', `Response exceeded the ${maxBytes}-byte limit`, { maxBytes });
        chunks.push(chunk.slice()); // a copy: the transport reuses its buffers
      },
    },
    bytes: () => {
      const out = new Uint8Array(total);
      let at = 0;
      for (const c of chunks) { out.set(c, at); at += c.length; }
      return out;
    },
    total: () => total,
  };
}

/**
 * Captures the native archive of one allowlisted document into an opened native folder.
 * Resolves only with a written capture; every other outcome is a BridgeError and leaves
 * nothing of this run on disk.
 */
export async function captureNativeNotebook(
  ctx: CommandContext,
  client: UsbWebClient,
  allowlist: ExportAllowlist,
  docId: DocumentId,
  root: NativeCaptureRoot,
  options: ExportOptions = {},
): Promise<NativeCaptureOutcome> {
  // 1-2. Context and request-free input checks.
  assertContextActive(ctx);
  if (!isDocumentId(docId)) throw refused('invalid identifier');
  const folderPath = allowlistedFolderPath(allowlist, docId);
  if (folderPath === null) throw refused('document is not on the export allowlist');
  const limits = downloadLimits({ ...(options.limits ?? {}), maxBytes: Math.min(options.limits?.maxBytes ?? NATIVE_CAPTURE_MAX_BYTES, NATIVE_CAPTURE_MAX_BYTES) });
  const listing = listingAccessFor(client);
  if (folderPath.length > 0 && listing.folderTemplate === null) {
    throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: nested listing not permitted by this policy', {
      reason: 'nested listing not permitted by this policy',
    });
  }
  const download = downloadAccessFor(client);
  if (download.format !== 'rmdoc') {
    throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: not a notebook archive download policy', { reason: 'not a notebook archive download policy' });
  }
  if (!download.enabled) {
    throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: notebook archive download from the tablet is not enabled in this stage', {
      reason: 'notebook archive download from the tablet is not enabled in this stage',
    });
  }
  const needed = exportRequestCount(folderPath.length);
  if (needed > commandRequestsRemaining(ctx)) {
    throw new BridgeError('DISCOVERY_LIMIT', `Discovery limit reached: requests (${needed} needed for this capture)`, { limit: 'requests', needed });
  }
  const docIdValue = documentIdValue(docId);
  const requestsBefore = commandRequestsRemaining(ctx);

  // 3-5. Fresh-listing evidence, exact selection, authorization.
  const evidence = await resolveFolderPath(ctx, client, folderPath);
  const selection = selectById(ctx, evidence, docId, 'document');
  const authorization = authorizeExport(ctx, allowlist, selection);

  // 6-7. Redeem immediately before the download (single use); bounded download into memory.
  const target = redeemExportAuthorization(ctx, authorization);
  const memory = memorySink(limits.maxBytes);
  const received = await download.download(ctx, target.grant, target.docId, memory.sink, limits);
  assertContextActive(ctx);

  // 8. Byte counts, full structure validation, and the archive's own document identifier.
  if (memory.total() !== received.bytes || memory.total() !== received.declaredLength) {
    throw new BridgeError('DOWNLOAD_INCOMPLETE', 'Download incomplete: byte counts disagree; nothing is kept', { reason: 'byte counts disagree' });
  }
  const bytes = memory.bytes();
  const notebook = readNativeNotebook(bytes);
  if (notebook.documentId !== docIdValue) {
    throw new BridgeError('UNEXPECTED_STRUCTURE', 'The archive is not the requested notebook; nothing is kept', { check: 'document-identifier' });
  }
  if (notebook.pages.length === 0) throw new BridgeError('UNEXPECTED_STRUCTURE', 'The archive holds no page; nothing is kept', { check: 'no-pages' });
  const structure = summarizeNotebook(notebook);
  // A missing page, content the reader does not interpret, or a fallback page order: the
  // capture would not be a complete record of the notebook (O-N1, S9-NR3). Counts only.
  if (!notebook.complete) {
    throw new BridgeError('UNEXPECTED_STRUCTURE', 'The archive is not a complete, fully readable notebook; nothing is kept', {
      check: 'incomplete-notebook',
      missingPages: structure.missingPages,
      incompletePages: structure.incompletePages,
      fallbackPageOrder: structure.pageOrder === 'file-names',
    });
  }
  assertContextActive(ctx);

  // 9-11. Post-download listing; identity, kind and parent; ModifiedClient (D-H1).
  const { entry, sourceMetadataEqual } = await confirmSourceAfterDownload(ctx, client, evidence, target, docIdValue);
  // The capture must show that the notebook did not change while it was read: ModifiedClient
  // known before and after, and equal. Unavailable on both sides is indeterminate, so refused
  // (C1's C8; the PDF export keeps D-H1's reported 'unknown').
  if (sourceMetadataEqual !== true) throw changed('modified-client-unknown');

  // 12. The store writes the capture (exclusive creation, read-only).
  assertContextActive(ctx); // last cancellation point
  const written = await writeNativeCapture(root, bytes, (captureId, sha256) => ({
    schema: 1,
    kind: 'rmdoc-capture',
    captureId,
    docId: docIdValue,
    parentId: target.parentId === null ? null : documentIdValue(target.parentId),
    modifiedClientBefore: target.modifiedClientBefore.status === 'known' ? target.modifiedClientBefore.value : null,
    modifiedClientAfter: entry.modifiedClient.status === 'known' ? entry.modifiedClient.value : null,
    sourceMetadataEqual,
    capturedAt: new Date().toISOString(),
    bytes: bytes.length,
    sha256,
    contentType: received.contentType,
    structure,
    toolVersion: TOOL_VERSION,
  }));
  return Object.freeze({
    published: true as const,
    captureId: written.captureId,
    bytes: bytes.length,
    sha256: written.sha256,
    contentType: received.contentType,
    sourceMetadataEqual: true as const,
    structure,
    readOnlyApplied: written.readOnlyApplied,
    requestsUsed: requestsBefore - commandRequestsRemaining(ctx),
  });
}
