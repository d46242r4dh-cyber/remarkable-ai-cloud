// Private notebook metadata model (Stage 1C-4, STAGE-1C-TECHNICAL-PLAN.md §5, §6).
//
// This is SEPARATE from the Stage 1B privacy-safe listing (listing.ts), which is
// unchanged and still the only model used by `doctor`. The private model keeps,
// per entry: a validated identifier, the entry kind, the parent reference,
// ModifiedClient when well-formed, and, only when the caller explicitly asks for
// it (selection by name), the VisibleName / VissibleName values.
//
// EVIDENCE (FIELD_EVIDENCE below): the field NAMES were observed in the root
// listing on the tested firmware (Stage 1B tests); value formats, the root Parent
// value, DocumentType entries and nested listings are UNVERIFIED. Unavailable or
// malformed metadata is represented as unknown, never guessed.
//
// PRIVACY: names are held in a private WeakMap and are never enumerable,
// serializable or part of any error. Errors carry only fixed reasons and counts.
// Nothing here performs I/O; listings are never persisted.

import { BridgeError } from '../errors.ts';
import { documentIdValue, isDocumentId, parseDocumentId } from './identifiers.ts';
import type { DocumentId } from './identifiers.ts';

/** Stage 1B / plan §5 limit: entries per listing. */
export const MAX_LISTING_ENTRIES = 10_000;

/** What is known about each field (V = observed on the device, U = unverified). */
export const FIELD_EVIDENCE = Object.freeze({
  ID: 'V: present in the root listing; UUID format of real values unverified (P1 counts it)',
  Type: 'V: present; CollectionType observed; DocumentType and other values unverified',
  Parent: 'V: present; value used for root entries unverified (assumed empty string, fail closed otherwise)',
  ModifiedClient: 'V: present; value format unverified (non-ISO values are treated as unknown)',
  VisibleName: 'V: present; agreement with VissibleName unverified',
  VissibleName: 'V: present; agreement with VisibleName unverified',
  nestedListings: 'U: format and fields of folder listings unverified (candidate endpoints)',
  notAssumed: 'page count, version, size and tags are never assumed to be available',
} as const);

export type EntryKind = 'folder' | 'document' | 'other';

export type ParentRef =
  | { readonly kind: 'root' }
  | { readonly kind: 'folder'; readonly id: DocumentId }
  | { readonly kind: 'missing' }
  | { readonly kind: 'invalid' };

export type ModifiedClient =
  | { readonly status: 'known'; readonly value: string }
  | { readonly status: 'unknown'; readonly reason: 'missing' | 'malformed' };

/** not-retained: names were not requested for this listing. */
export type NameStatus = 'not-retained' | 'present' | 'missing' | 'invalid' | 'conflict';

export interface PrivateEntry {
  /** Validated identifier, or null when the ID was missing or not an exact lowercase UUID. */
  readonly id: DocumentId | null;
  readonly kind: EntryKind;
  /** False when the type field was missing or not a string (kind is then 'other'). */
  readonly typeValid: boolean;
  readonly parent: ParentRef;
  readonly modifiedClient: ModifiedClient;
  readonly nameStatus: NameStatus;
  /** True only with a valid ID, a valid type and a root or folder parent. Unusable entries are never selected. */
  readonly usable: boolean;
}

export interface PrivateListingSummary {
  readonly entryCount: number;
  readonly folders: number;
  readonly documents: number;
  readonly other: number;
  readonly unusable: number;
  readonly invalidIds: number;
  readonly modifiedClientUnknown: number;
  readonly nameConflicts: number;
  readonly namesRetained: boolean;
}

export interface PrivateListing {
  readonly entries: readonly PrivateEntry[];
  readonly summary: PrivateListingSummary;
}

export interface PrivateListingOptions {
  /** Retain VisibleName / VissibleName privately (only for selection by exact name). Default false. */
  readonly includeNames?: boolean;
}

interface StoredNames {
  readonly visible?: string;
  readonly vissible?: string;
}

const entryNames = new WeakMap<object, StoredNames>();

// Strict ISO 8601 UTC timestamp; anything else is "malformed" (format unverified on the device).
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/;

function inconsistent(reason: string, details: Record<string, number> = {}): BridgeError {
  return new BridgeError('LISTING_INCONSISTENT', `Listing refused: ${reason}`, { reason, ...details });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function ownField(obj: Record<string, unknown>, ...names: string[]): unknown {
  for (const name of names) if (Object.hasOwn(obj, name)) return obj[name];
  return undefined;
}

function classify(type: string): EntryKind {
  if (type === 'CollectionType') return 'folder';
  if (type === 'DocumentType') return 'document';
  return 'other';
}

function tryId(value: unknown): DocumentId | null {
  try {
    return parseDocumentId(value);
  } catch {
    return null;
  }
}

function parentOf(item: Record<string, unknown>): ParentRef {
  if (!Object.hasOwn(item, 'Parent') && !Object.hasOwn(item, 'parent')) return { kind: 'missing' };
  const raw = ownField(item, 'Parent', 'parent');
  if (raw === '') return Object.freeze({ kind: 'root' });
  const id = tryId(raw);
  return id === null ? Object.freeze({ kind: 'invalid' }) : Object.freeze({ kind: 'folder', id });
}

function modifiedClientOf(item: Record<string, unknown>): ModifiedClient {
  if (!Object.hasOwn(item, 'ModifiedClient')) return Object.freeze({ status: 'unknown', reason: 'missing' });
  const raw = item.ModifiedClient;
  if (typeof raw !== 'string' || !ISO_UTC.test(raw) || Number.isNaN(Date.parse(raw))) {
    return Object.freeze({ status: 'unknown', reason: 'malformed' });
  }
  return Object.freeze({ status: 'known', value: raw });
}

function namesOf(item: Record<string, unknown>): { status: NameStatus; names: StoredNames | null } {
  const hasVisible = Object.hasOwn(item, 'VisibleName');
  const hasVissible = Object.hasOwn(item, 'VissibleName');
  if (!hasVisible && !hasVissible) return { status: 'missing', names: null };
  const visible = item.VisibleName;
  const vissible = item.VissibleName;
  const valid = (v: unknown) => typeof v === 'string' && v !== '';
  if ((hasVisible && !valid(visible)) || (hasVissible && !valid(vissible))) {
    // Keep any valid spelling so that name selection can still detect a possible match and fail closed.
    return {
      status: 'invalid',
      names: { ...(valid(visible) ? { visible: visible as string } : {}), ...(valid(vissible) ? { vissible: vissible as string } : {}) },
    };
  }
  if (hasVisible && hasVissible && visible !== vissible) {
    return { status: 'conflict', names: { visible: visible as string, vissible: vissible as string } };
  }
  return { status: 'present', names: hasVisible ? { visible: visible as string } : { vissible: vissible as string } };
}

/**
 * Builds the private model from parsed listing JSON. Throws (fixed reasons,
 * counts only) for a non-array, more than MAX_LISTING_ENTRIES entries or
 * duplicate identifiers. Individual malformed entries are kept as unusable.
 */
export function parsePrivateListing(data: unknown, options: PrivateListingOptions = {}): PrivateListing {
  if (!Array.isArray(data)) {
    throw new BridgeError('UNEXPECTED_STRUCTURE', 'Listing response is not a JSON array', {});
  }
  if (data.length > MAX_LISTING_ENTRIES) {
    throw new BridgeError('TOO_LARGE', `Listing has more than ${MAX_LISTING_ENTRIES} entries`, {
      entryCount: data.length,
      maxEntries: MAX_LISTING_ENTRIES,
    });
  }
  const includeNames = options.includeNames === true;

  // Duplicate identifiers refuse the whole listing, compared case-insensitively
  // over every string ID (valid or not), so near-duplicates also fail closed.
  const seen = new Set<string>();
  let duplicates = 0;
  for (const item of data) {
    if (!isPlainObject(item)) continue;
    const raw = ownField(item, 'ID', 'id');
    if (typeof raw !== 'string') continue;
    const key = raw.toLowerCase();
    if (seen.has(key)) duplicates++;
    else seen.add(key);
  }
  seen.clear();
  if (duplicates > 0) throw inconsistent('duplicate identifiers', { duplicates });

  const entries: PrivateEntry[] = [];
  let folders = 0;
  let documents = 0;
  let other = 0;
  let unusable = 0;
  let invalidIds = 0;
  let modifiedClientUnknown = 0;
  let nameConflicts = 0;

  for (const item of data) {
    const obj = isPlainObject(item) ? item : {};
    const id = tryId(ownField(obj, 'ID', 'id'));
    const type = ownField(obj, 'Type', 'type');
    const typeValid = typeof type === 'string';
    const kind = typeValid ? classify(type) : 'other';
    const parent = parentOf(obj);
    const modifiedClient = modifiedClientOf(obj);
    const named = includeNames ? namesOf(obj) : { status: 'not-retained' as NameStatus, names: null };
    const usable = id !== null && typeValid && (parent.kind === 'root' || parent.kind === 'folder');

    const entry: PrivateEntry = Object.freeze({ id, kind, typeValid, parent, modifiedClient, nameStatus: named.status, usable });
    if (named.names !== null) entryNames.set(entry, Object.freeze(named.names));
    entries.push(entry);

    if (id === null) invalidIds++;
    if (!usable) unusable++;
    if (kind === 'folder') folders++;
    else if (kind === 'document') documents++;
    else other++;
    if (modifiedClient.status === 'unknown') modifiedClientUnknown++;
    if (named.status === 'conflict') nameConflicts++;
  }

  return Object.freeze({
    entries: Object.freeze(entries),
    summary: Object.freeze({
      entryCount: entries.length,
      folders,
      documents,
      other,
      unusable,
      invalidIds,
      modifiedClientUnknown,
      nameConflicts,
      namesRetained: includeNames,
    }),
  });
}

/**
 * Exact name comparison (no trimming, case folding or Unicode normalization).
 *   match      - the entry's single unambiguous name equals the candidate
 *   conflict   - the entry has conflicting or invalid names and one of them equals the candidate
 *   no-match   - no retained name equals the candidate
 *   unavailable- names were not retained or are missing
 */
export function matchEntryName(entry: PrivateEntry, candidate: string): 'match' | 'conflict' | 'no-match' | 'unavailable' {
  const names = entryNames.get(entry);
  if (names === undefined) return 'unavailable';
  const hit = names.visible === candidate || names.vissible === candidate;
  if (!hit) return 'no-match';
  return entry.nameStatus === 'present' ? 'match' : 'conflict';
}

/**
 * The entry's single unambiguous retained name, or null (names not retained,
 * missing, invalid or conflicting). For the explicit `list --show-names`
 * terminal display ONLY (statically enforced); never logged or stored.
 */
export function retainedName(entry: PrivateEntry): string | null {
  const names = entryNames.get(entry);
  if (names === undefined || entry.nameStatus !== 'present') return null;
  return names.visible ?? names.vissible ?? null;
}

/** Equality of two identifiers by value (both must be issued tokens). */
export function sameId(a: DocumentId | null, b: DocumentId | null): boolean {
  if (a === null || b === null || !isDocumentId(a) || !isDocumentId(b)) return false;
  return documentIdValue(a) === documentIdValue(b);
}
