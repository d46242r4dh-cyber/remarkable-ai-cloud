// Bounded, explicit notebook discovery (Stage 1C-4, STAGE-1C-TECHNICAL-PLAN.md §5).
//
// Navigation is one explicit listing at a time: the root listing, then a folder
// listing only for a folder that appears exactly once as a usable folder in the
// fresh listing of its parent fetched EARLIER IN THE SAME COMMAND. There is no
// recursive scanning, background discovery, polling or retry.
//
// Limits: folder depth <= MAX_FOLDER_DEPTH (8); requests <= 10 per command
// (CommandContext); entries <= 10,000 and bytes <= 5 MiB per listing.
//
// Every request goes through the client's guarded path: proxy refusal, endpoint
// policy authorization (and experiment budget), full USB route verification and
// the secure single-use connection. The nested-listing form is never chosen
// here: discovery uses the single form the client's policy permits, and the
// production policy permits none, so nested navigation under production is
// refused before any request (D-H2: no form chosen yet).
//
// Integrity (fail closed): duplicate IDs in a listing, an entry whose valid
// Parent is not the listed folder, or an ID already seen higher up the path
// (cycle / repeated identifier) refuse the listing.
//
// Evidence: each successful listing yields an opaque ListingEvidence token bound
// to its command context. It is CURRENT only while the context is open and
// uncancelled, it is the latest listing of that folder in the context, and every
// ancestor listing is current too.

import { BridgeError } from '../errors.ts';
import { assertContextActive, commandRequestsRemaining, commandSignal, consumeCommandRequest, isContextActive } from './commandContext.ts';
import type { CommandContext } from './commandContext.ts';
import { endpointRequest } from './endpoints.ts';
import { documentIdValue, isDocumentId } from './identifiers.ts';
import type { DocumentId } from './identifiers.ts';
import { parsePrivateListing } from './privateListing.ts';
import type { PrivateEntry, PrivateListing, PrivateListingSummary } from './privateListing.ts';
import { listingAccessFor } from './usbWebClient.ts';
import type { UsbWebClient } from './usbWebClient.ts';

export const MAX_FOLDER_DEPTH = 8;

/** Opaque fresh-listing evidence. Obtain only through the listing functions below. */
export interface ListingEvidence {
  readonly __listingEvidenceBrand?: never;
}

export interface DiscoveryOptions {
  /** Keep names privately in the (final) listing, for selection by exact name. Default false. */
  readonly includeNames?: boolean;
}

export interface EvidenceRecord {
  readonly ctx: CommandContext;
  /** The client (and so the endpoint policy) that fetched this listing. */
  readonly client: UsbWebClient;
  /** Folder that was listed; null for the root. */
  readonly folderId: DocumentId | null;
  /** Folder IDs from the root down to the listed folder (length = depth). */
  readonly chain: readonly DocumentId[];
  readonly listing: PrivateListing;
  /** Values of every valid ID seen in this listing and all ancestor listings. */
  readonly seenIds: ReadonlySet<string>;
  readonly parent: ListingEvidence | null;
}

const evidenceRecords = new WeakMap<object, EvidenceRecord>();
/** Per context: the latest evidence for each listed folder ('' = root). */
const latestByContext = new WeakMap<object, Map<string, ListingEvidence>>();

function refused(reason: string): BridgeError {
  return new BridgeError('SELECTION_REFUSED', `Refused: ${reason}`, { reason });
}

function inconsistent(reason: string, details: Record<string, number> = {}): BridgeError {
  return new BridgeError('LISTING_INCONSISTENT', `Listing refused: ${reason}`, { reason, ...details });
}

function limit(kind: string, details: Record<string, number>): BridgeError {
  return new BridgeError('DISCOVERY_LIMIT', `Discovery limit reached: ${kind}`, { limit: kind, ...details });
}

function folderKey(folderId: DocumentId | null): string {
  return folderId === null ? '' : documentIdValue(folderId);
}

function recordOf(evidence: ListingEvidence): EvidenceRecord {
  const record = typeof evidence === 'object' && evidence !== null ? evidenceRecords.get(evidence) : undefined;
  if (record === undefined) throw refused('invalid listing evidence');
  return record;
}

/** True when the evidence is genuine, its context is active and it (and every ancestor) is the latest listing. */
export function isEvidenceCurrent(evidence: unknown): boolean {
  let current: unknown = evidence;
  for (let i = 0; i <= MAX_FOLDER_DEPTH && current !== null; i++) {
    const record = typeof current === 'object' && current !== null ? evidenceRecords.get(current) : undefined;
    if (record === undefined || !isContextActive(record.ctx)) return false;
    if (latestByContext.get(record.ctx)?.get(folderKey(record.folderId)) !== current) return false;
    current = record.parent;
  }
  return current === null;
}

/**
 * Returns the evidence record after checking that it is current and belongs to
 * ctx. Throws CANCELLED for a cancelled context, SELECTION_REFUSED otherwise.
 * For the selection module only.
 */
export function currentEvidenceRecord(ctx: CommandContext, evidence: ListingEvidence): EvidenceRecord {
  assertContextActive(ctx);
  const record = recordOf(evidence);
  if (record.ctx !== ctx) throw refused('listing evidence belongs to another command');
  if (!isEvidenceCurrent(evidence)) throw refused('listing evidence is stale');
  return record;
}

/** Counts only (safe for default diagnostics). */
export function evidenceSummary(evidence: ListingEvidence): PrivateListingSummary & { readonly depth: number } {
  const record = recordOf(evidence);
  return Object.freeze({ ...record.listing.summary, depth: record.chain.length });
}

/** Private entries of a current listing (for selection and the future list command). */
export function evidenceEntries(ctx: CommandContext, evidence: ListingEvidence): readonly PrivateEntry[] {
  return currentEvidenceRecord(ctx, evidence).listing.entries;
}

function checkParents(listing: PrivateListing, folderId: DocumentId | null): void {
  const expected = folderId === null ? null : documentIdValue(folderId);
  let mismatches = 0;
  for (const entry of listing.entries) {
    if (entry.parent.kind === 'root') {
      if (expected !== null) mismatches++;
    } else if (entry.parent.kind === 'folder') {
      if (expected === null || documentIdValue(entry.parent.id) !== expected) mismatches++;
    }
    // 'missing' / 'invalid' parents: the entry is unusable (never selected), not a mismatch.
  }
  if (mismatches > 0) throw inconsistent('parent mismatch', { mismatches });
}

function checkRepeated(listing: PrivateListing, seen: ReadonlySet<string>): Set<string> {
  const next = new Set(seen);
  let repeated = 0;
  for (const entry of listing.entries) {
    if (entry.id === null) continue;
    const value = documentIdValue(entry.id);
    if (seen.has(value)) repeated++;
    next.add(value);
  }
  if (repeated > 0) throw inconsistent('repeated identifier (cycle)', { repeated });
  return next;
}

async function fetchListing(
  ctx: CommandContext,
  client: UsbWebClient,
  folderId: DocumentId | null,
  options: DiscoveryOptions,
): Promise<PrivateListing> {
  const access = listingAccessFor(client);
  let request;
  if (folderId === null) {
    request = endpointRequest('listRoot');
  } else {
    if (access.folderTemplate === null) {
      throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: nested listing not permitted by this policy', {
        reason: 'nested listing not permitted by this policy',
      });
    }
    request = endpointRequest(access.folderTemplate, folderId);
  }
  consumeCommandRequest(ctx); // checks the context (closed / cancelled) and the per-command limit
  const data = await access.getListing(request, commandSignal(ctx));
  assertContextActive(ctx); // cancelled while waiting: the response is discarded
  return parsePrivateListing(data, { includeNames: options.includeNames === true });
}

function issue(record: EvidenceRecord): ListingEvidence {
  const evidence: ListingEvidence = Object.freeze(Object.create(null) as ListingEvidence);
  evidenceRecords.set(evidence, Object.freeze(record));
  let latest = latestByContext.get(record.ctx);
  if (latest === undefined) {
    latest = new Map();
    latestByContext.set(record.ctx, latest);
  }
  latest.set(folderKey(record.folderId), evidence);
  return evidence;
}

/** Fetches the root listing (one request) and returns its evidence. */
export async function listRoot(ctx: CommandContext, client: UsbWebClient, options: DiscoveryOptions = {}): Promise<ListingEvidence> {
  assertContextActive(ctx);
  const listing = await fetchListing(ctx, client, null, options);
  checkParents(listing, null);
  const seenIds = checkRepeated(listing, new Set());
  return issue({ ctx, client, folderId: null, chain: Object.freeze([]), listing, seenIds, parent: null });
}

/**
 * Lists one folder (one request). The folder must appear exactly once as a
 * usable folder entry in `parent`, a current listing from the same command.
 */
export async function listFolder(
  ctx: CommandContext,
  client: UsbWebClient,
  parent: ListingEvidence,
  folderId: DocumentId,
  options: DiscoveryOptions = {},
): Promise<ListingEvidence> {
  const parentRecord = currentEvidenceRecord(ctx, parent);
  if (parentRecord.client !== client) throw refused('listing evidence belongs to another client');
  if (!isDocumentId(folderId)) throw refused('invalid folder identifier');
  const depth = parentRecord.chain.length + 1;
  if (depth > MAX_FOLDER_DEPTH) throw limit('depth', { maxDepth: MAX_FOLDER_DEPTH });
  const value = documentIdValue(folderId);
  if (parentRecord.chain.some((id) => documentIdValue(id) === value)) throw inconsistent('repeated identifier (cycle)', { repeated: 1 });

  const matches = parentRecord.listing.entries.filter((e) => e.id !== null && documentIdValue(e.id) === value);
  if (matches.length === 0) throw refused('folder not found in the fresh parent listing');
  if (matches.length > 1) throw refused('folder identifier is ambiguous');
  const entry = matches[0]!;
  if (!entry.usable) throw refused('folder entry is unusable');
  if (entry.kind !== 'folder') throw refused('entry is not a folder');

  const listing = await fetchListing(ctx, client, folderId, options);
  // The parent listing must still be current after the wait (not superseded, not closed).
  if (!isEvidenceCurrent(parent)) throw refused('listing evidence is stale');
  checkParents(listing, folderId);
  const seenIds = checkRepeated(listing, parentRecord.seenIds);
  return issue({
    client,
    ctx,
    folderId: entry.id,
    chain: Object.freeze([...parentRecord.chain, entry.id!]),
    listing,
    seenIds,
    parent,
  });
}

/**
 * Resolves a folder path of validated IDs from the root: the root listing plus
 * one listing per level (1 + path.length requests). The whole path and the
 * request budget are checked before the first request. Names apply to the
 * final listing only.
 */
export async function resolveFolderPath(
  ctx: CommandContext,
  client: UsbWebClient,
  path: readonly DocumentId[],
  options: DiscoveryOptions = {},
): Promise<ListingEvidence> {
  assertContextActive(ctx);
  if (!Array.isArray(path) || !path.every((id) => isDocumentId(id))) throw refused('invalid folder path');
  if (path.length > MAX_FOLDER_DEPTH) throw limit('depth', { maxDepth: MAX_FOLDER_DEPTH });
  const values = path.map((id) => documentIdValue(id));
  if (new Set(values).size !== values.length) throw refused('invalid folder path');
  if (1 + path.length > commandRequestsRemaining(ctx)) {
    throw limit('requests', { needed: 1 + path.length });
  }
  // 1C-6: a nested path under a policy without a nested-listing form (the
  // production policy) is refused before the root request, not after it.
  if (path.length > 0 && listingAccessFor(client).folderTemplate === null) {
    throw new BridgeError('POLICY_VIOLATION', 'Network policy violation: nested listing not permitted by this policy', {
      reason: 'nested listing not permitted by this policy',
    });
  }
  let evidence = await listRoot(ctx, client, path.length === 0 ? options : {});
  for (let i = 0; i < path.length; i++) {
    evidence = await listFolder(ctx, client, evidence, path[i]!, i === path.length - 1 ? options : {});
  }
  return evidence;
}
