// Parsing and validation of the USB web interface document listing.
//
// The listing is expected to be a JSON array of entry objects. Field names are
// based on community documentation and are UNVERIFIED on the tested firmware, so the
// parser is tolerant: it accepts `ID`/`id` and `Type`/`type`, ignores unknown
// fields, and classifies unknown types as "other".
//
// PRIVACY: validated entries keep only an ID and a kind. Document names and all
// other values are discarded. Only RECOGNIZED field names (the fixed list below)
// are ever reported; any other field name is counted but never shown, because a
// firmware could in principle use a notebook name as a field name.

import { BridgeError } from '../errors.ts';

export type EntryKind = 'folder' | 'document' | 'other';

export interface ListingEntry {
  readonly id: string;
  readonly kind: EntryKind;
}

export interface ListingSummary {
  readonly entryCount: number;
  readonly folders: number;
  readonly documents: number;
  readonly other: number;
  /** Recognized schema field names seen across entries (never values). */
  readonly fieldNames: readonly string[];
  /** Number of distinct unrecognized field names (names withheld), capped at MAX_TRACKED_UNKNOWN_FIELDS. */
  readonly unknownFieldCount: number;
}

export interface ValidatedListing {
  readonly entries: readonly ListingEntry[];
  readonly summary: ListingSummary;
}

/**
 * Field names that may be reported. Based on community documentation of the
 * USB web interface listing (including the documented "VissibleName" spelling)
 * plus plausible casing variants. UNVERIFIED on the tested firmware: the first manual
 * tablet test will show how many fields fall outside this list.
 */
export const RECOGNIZED_FIELD_NAMES: readonly string[] = Object.freeze([
  'ID', 'id',
  'Type', 'type',
  'VissibleName', 'VisibleName', 'visibleName',
  'Parent', 'parent',
  'ModifiedClient', 'modifiedClient', 'LastModified', 'lastModified',
  'Bookmarked', 'bookmarked',
  'CurrentPage', 'currentPage',
  'fileType', 'FileType',
  'pageCount', 'PageCount',
  'sizeInBytes', 'SizeInBytes',
  'Version', 'version',
  'Tags', 'tags',
  'lastOpened', 'LastOpened',
]);

// Private lookup copy: callers cannot add names to it at runtime.
const RECOGNIZED_FIELDS: ReadonlySet<string> = new Set(RECOGNIZED_FIELD_NAMES);

const MAX_TRACKED_UNKNOWN_FIELDS = 1000;

/** Decodes UTF-8 (BOM tolerated) and parses JSON without leaking content in errors. */
export function parseListingBody(body: Uint8Array): unknown {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(body);
  } catch {
    throw new BridgeError('MALFORMED_JSON', 'Listing response is not valid UTF-8 text', {
      bytes: body.byteLength,
    });
  }
  try {
    return JSON.parse(text);
  } catch {
    // The JSON.parse message can quote response content, so it is deliberately dropped.
    throw new BridgeError('MALFORMED_JSON', 'Listing response is not valid JSON', {
      bytes: body.byteLength,
    });
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function describeType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function ownField(obj: Record<string, unknown>, ...names: string[]): unknown {
  for (const name of names) {
    if (Object.hasOwn(obj, name)) return obj[name];
  }
  return undefined;
}

function classify(type: string): EntryKind {
  if (type === 'CollectionType') return 'folder';
  if (type === 'DocumentType') return 'document';
  return 'other';
}

export function validateListing(data: unknown): ValidatedListing {
  if (!Array.isArray(data)) {
    throw new BridgeError('UNEXPECTED_STRUCTURE', 'Listing response is not a JSON array', {
      topLevelType: describeType(data),
      topLevelFieldCount: isPlainObject(data) ? Object.keys(data).length : 0,
    });
  }

  const fieldNames = new Set<string>();
  const unknownFields = new Set<string>();
  const entries: ListingEntry[] = [];
  let invalidEntries = 0;
  let folders = 0;
  let documents = 0;
  let other = 0;

  for (const item of data) {
    if (!isPlainObject(item)) {
      invalidEntries++;
      continue;
    }
    for (const key of Object.keys(item)) {
      if (RECOGNIZED_FIELDS.has(key)) fieldNames.add(key);
      else if (unknownFields.size < MAX_TRACKED_UNKNOWN_FIELDS) unknownFields.add(key);
    }
    const id = ownField(item, 'ID', 'id');
    const type = ownField(item, 'Type', 'type');
    if (typeof id !== 'string' || id.trim() === '' || typeof type !== 'string') {
      invalidEntries++;
      continue;
    }
    const kind = classify(type);
    if (kind === 'folder') folders++;
    else if (kind === 'document') documents++;
    else other++;
    entries.push(Object.freeze({ id, kind }));
  }

  const sortedFields = Object.freeze([...fieldNames].sort());
  const unknownFieldCount = unknownFields.size;
  unknownFields.clear();

  if (invalidEntries > 0) {
    throw new BridgeError(
      'UNEXPECTED_STRUCTURE',
      `${invalidEntries} of ${data.length} listing entries lack a recognizable ID or type`,
      { invalidEntries, entryCount: data.length, fieldNames: sortedFields, unknownFieldCount },
    );
  }

  return Object.freeze({
    entries: Object.freeze(entries),
    summary: Object.freeze({
      entryCount: entries.length,
      folders,
      documents,
      other,
      fieldNames: sortedFields,
      unknownFieldCount,
    }),
  });
}
