// Export authorization foundation (Stage 1C-4, STAGE-1C-TECHNICAL-PLAN.md §6).
//
// No download is implemented here. This module decides whether a selection may
// be exported by a FUTURE export step, and hands it over exactly once.
//
// Export allowlist: entries { docId, folderPath: [folderId, ...] } with IDs only
// (no names). It is validated in memory from data the caller supplies; this
// module never reads a file. The real allowlist file is created only by the
// owner in a later approved step (never by the code or tests here).
//
// authorizeExport() requires, in one command context:
//   1. a current selection (fresh listing evidence from this command);
//   2. the entry is a usable DocumentType entry;
//   3. its ID is on the allowlist;
//   4. the folder path walked in this command equals the allowlisted folderPath
//      exactly (same IDs, same order), and the entry's Parent is the last folder;
//   5. folder depth <= EXPORT_MAX_FOLDER_DEPTH (7): the export sequence then
//      needs at most 1 + 7 + 1 + 1 = 10 requests (plan §13).
// The resulting ExportAuthorization is opaque, bound to the context and can be
// redeemed once; it becomes invalid when its evidence goes stale or the
// command ends. There is no known-ID fallback.

import { BridgeError } from '../errors.ts';
import { assertContextActive } from './commandContext.ts';
import type { CommandContext } from './commandContext.ts';
import { MAX_FOLDER_DEPTH } from './discovery.ts';
import { documentIdValue, parseDocumentId } from './identifiers.ts';
import type { DocumentId } from './identifiers.ts';
import type { ModifiedClient } from './privateListing.ts';
import { currentSelectionRecord } from './selection.ts';
import { issueDownloadGrant } from './downloadGrant.ts';
import type { DownloadGrant } from './downloadGrant.ts';
import type { Selection } from './selection.ts';

/** Export folder depth limit (stricter than discovery's MAX_FOLDER_DEPTH of 8). */
export const EXPORT_MAX_FOLDER_DEPTH = MAX_FOLDER_DEPTH - 1;
export const MAX_ALLOWLIST_ENTRIES = 100;

/** Opaque validated allowlist. Obtain only through createExportAllowlist(). */
export interface ExportAllowlist {
  readonly __exportAllowlistBrand?: never;
}

/** Opaque single-use export authorization. Obtain only through authorizeExport(). */
export interface ExportAuthorization {
  readonly __exportAuthorizationBrand?: never;
}

/** What a future export step receives (once). */
export interface ExportTarget {
  readonly docId: DocumentId;
  /** Parent folder, or null for the root. */
  readonly parentId: DocumentId | null;
  readonly folderPath: readonly DocumentId[];
  readonly modifiedClientBefore: ModifiedClient;
  /** Single-use download grant for exactly this document in this command (1C-5). */
  readonly grant: DownloadGrant;
}

interface AllowlistEntry {
  readonly docId: string;
  readonly folderPath: readonly string[];
}

interface AuthorizationRecord {
  readonly ctx: CommandContext;
  readonly selection: Selection;
  redeemed: boolean;
}

const allowlists = new WeakMap<object, ReadonlyMap<string, AllowlistEntry>>();
const authorizations = new WeakMap<object, AuthorizationRecord>();

function invalidAllowlist(reason: string, details: Record<string, number> = {}): BridgeError {
  return new BridgeError('SELECTION_REFUSED', `Export allowlist refused: ${reason}`, { reason, ...details });
}

function refused(reason: string): BridgeError {
  return new BridgeError('SELECTION_REFUSED', `Export not authorized: ${reason}`, { reason });
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function idString(value: unknown, entryIndex: number): string {
  try {
    parseDocumentId(value);
  } catch {
    throw invalidAllowlist('invalid identifier', { entry: entryIndex });
  }
  return value as string;
}

/**
 * Validates allowlist data (already parsed JSON, supplied by the caller):
 * an array of 1..100 objects with exactly the keys docId and folderPath.
 * Errors name only the entry index, never an identifier.
 */
export function createExportAllowlist(data: unknown): ExportAllowlist {
  if (!Array.isArray(data)) throw invalidAllowlist('not an array');
  if (data.length < 1 || data.length > MAX_ALLOWLIST_ENTRIES) {
    throw invalidAllowlist('entry count out of range', { maxEntries: MAX_ALLOWLIST_ENTRIES });
  }
  const entries = new Map<string, AllowlistEntry>();
  data.forEach((item, index) => {
    if (!isPlainRecord(item)) throw invalidAllowlist('entry is not an object', { entry: index });
    const keys = Reflect.ownKeys(item);
    if (keys.length !== 2 || !Object.hasOwn(item, 'docId') || !Object.hasOwn(item, 'folderPath')) {
      throw invalidAllowlist('entry must have exactly docId and folderPath', { entry: index });
    }
    const docId = idString(item.docId, index);
    const path = item.folderPath;
    if (!Array.isArray(path)) throw invalidAllowlist('folderPath is not an array', { entry: index });
    if (path.length > EXPORT_MAX_FOLDER_DEPTH) {
      throw invalidAllowlist('folderPath too deep', { entry: index, maxDepth: EXPORT_MAX_FOLDER_DEPTH });
    }
    const folderPath = path.map((value) => idString(value, index));
    if (new Set(folderPath).size !== folderPath.length || folderPath.includes(docId)) {
      throw invalidAllowlist('folderPath repeats an identifier', { entry: index });
    }
    if (entries.has(docId)) throw invalidAllowlist('duplicate docId', { entry: index });
    entries.set(docId, Object.freeze({ docId, folderPath: Object.freeze(folderPath) }));
  });
  const allowlist: ExportAllowlist = Object.freeze(Object.create(null) as ExportAllowlist);
  allowlists.set(allowlist, entries);
  return allowlist;
}

/** Schema version of the allowlist file (1C-6). */
export const ALLOWLIST_FILE_SCHEMA = 1;

/**
 * Validates the parsed allowlist FILE (Stage 1C-6): exactly
 *   { "schema": 1, "entries": [ { "docId": "<uuid>", "folderPath": ["<uuid>", ...] }, ... ] }
 * with no other key at any level, 1..100 entries, valid identifiers, no
 * duplicates. The file is read only by the storage boundary (fixed location,
 * bounded size); this function only checks its parsed content. Errors are
 * CONFIG_INVALID with a fixed reason and at most an entry index.
 */
export function parseExportAllowlistFile(data: unknown): ExportAllowlist {
  const invalid = (reason: string, details: Record<string, number> = {}) =>
    new BridgeError('CONFIG_INVALID', `Export allowlist file refused: ${reason}`, { reason, ...details });
  if (!isPlainRecord(data)) throw invalid('not an object');
  const keys = Reflect.ownKeys(data);
  if (keys.length !== 2 || !Object.hasOwn(data, 'schema') || !Object.hasOwn(data, 'entries')) {
    throw invalid('file must have exactly schema and entries');
  }
  if (data.schema !== ALLOWLIST_FILE_SCHEMA) throw invalid('unsupported schema');
  try {
    return createExportAllowlist(data.entries);
  } catch (err) {
    if (err instanceof BridgeError && err.code === 'SELECTION_REFUSED') {
      const details: Record<string, number> = {};
      for (const [k, v] of Object.entries(err.details)) if (k !== 'reason' && typeof v === 'number') details[k] = v;
      throw invalid(String(err.details.reason), details);
    }
    throw err;
  }
}

/** Checks every export condition and returns a single-use authorization bound to ctx. */
export function authorizeExport(ctx: CommandContext, allowlist: ExportAllowlist, selection: Selection): ExportAuthorization {
  assertContextActive(ctx);
  const entries = typeof allowlist === 'object' && allowlist !== null ? allowlists.get(allowlist) : undefined;
  if (entries === undefined) throw refused('invalid allowlist');
  const record = currentSelectionRecord(ctx, selection);

  if (record.kind !== 'document' || record.entry.kind !== 'document' || !record.entry.usable) {
    throw refused('selection is not a document');
  }
  const docId = documentIdValue(record.id);
  const allowed = entries.get(docId);
  if (allowed === undefined) throw refused('document is not on the export allowlist');

  const walked = record.folderPath.map((id) => documentIdValue(id));
  if (walked.length > EXPORT_MAX_FOLDER_DEPTH) throw refused('folder path too deep for export');
  if (walked.length !== allowed.folderPath.length || walked.some((id, i) => id !== allowed.folderPath[i])) {
    throw refused('folder path does not match the allowlist');
  }
  const parent = record.entry.parent;
  const expectedParent = walked.length === 0 ? null : walked[walked.length - 1]!;
  const parentOk = expectedParent === null
    ? parent.kind === 'root'
    : parent.kind === 'folder' && documentIdValue(parent.id) === expectedParent;
  if (!parentOk) throw refused('parent does not match the allowlisted folder');

  const authorization: ExportAuthorization = Object.freeze(Object.create(null) as ExportAuthorization);
  authorizations.set(authorization, { ctx, selection, redeemed: false });
  return authorization;
}

/**
 * Hands the authorized target to the (future) export step exactly once. The
 * context must still be active and the selection's evidence still current.
 */
export function redeemExportAuthorization(ctx: CommandContext, authorization: ExportAuthorization): ExportTarget {
  const record = typeof authorization === 'object' && authorization !== null ? authorizations.get(authorization) : undefined;
  if (record === undefined) throw refused('invalid authorization');
  if (record.ctx !== ctx) throw refused('authorization belongs to another command');
  if (record.redeemed) throw refused('authorization already used');
  const selection = currentSelectionRecord(ctx, record.selection); // active context, current evidence
  record.redeemed = true;
  const parent = selection.entry.parent;
  return Object.freeze({
    docId: selection.id,
    parentId: parent.kind === 'folder' ? parent.id : null,
    folderPath: selection.folderPath,
    modifiedClientBefore: selection.entry.modifiedClient,
    grant: issueDownloadGrant(ctx, selection.id),
  });
}

/**
 * The allowlisted folder path for a document, as validated identifiers, or
 * null when the document is not on the allowlist. No request is involved:
 * used by export preflight so that a non-allowlisted document never causes a
 * tablet request. Being on the allowlist authorizes nothing by itself.
 */
export function allowlistedFolderPath(allowlist: ExportAllowlist, docId: DocumentId): readonly DocumentId[] | null {
  const entries = typeof allowlist === 'object' && allowlist !== null ? allowlists.get(allowlist) : undefined;
  if (entries === undefined) throw refused('invalid allowlist');
  const allowed = entries.get(documentIdValue(docId));
  if (allowed === undefined) return null;
  return Object.freeze(allowed.folderPath.map((id) => parseDocumentId(id)));
}
