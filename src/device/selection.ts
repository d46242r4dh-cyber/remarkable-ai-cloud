// Notebook and folder selection (Stage 1C-4, STAGE-1C-TECHNICAL-PLAN.md §5, §6).
//
// A selection is made ONLY against a current fresh-listing evidence token from
// the same command (discovery.ts), by:
//   - an explicitly supplied validated identifier (exact), or
//   - an exact name within that explicitly listed folder (names retained only
//     on request; no trimming, case folding, normalization or fuzzy matching).
//
// Fail closed: not found, ambiguous (duplicate names), conflicting or invalid
// VisibleName / VissibleName for a matching entry, unusable entries, unknown
// entry types, a folder where a document is expected (and vice versa) and
// parent inconsistencies are all refused. The first match is never chosen
// automatically. An identifier alone (for example a historical one) never
// yields a selection: it must be found in a fresh listing.
//
// Selections are opaque tokens; they stay valid only while their evidence is
// current (see discovery.ts). PRIVACY: errors carry fixed reasons only.

import { BridgeError } from '../errors.ts';
import type { CommandContext } from './commandContext.ts';
import { currentEvidenceRecord, isEvidenceCurrent } from './discovery.ts';
import type { ListingEvidence } from './discovery.ts';
import { documentIdValue, isDocumentId } from './identifiers.ts';
import type { DocumentId } from './identifiers.ts';
import { matchEntryName } from './privateListing.ts';
import type { PrivateEntry } from './privateListing.ts';

export type ExpectedKind = 'document' | 'folder';

/** Opaque selection. Obtain only through selectById() or selectByName(). */
export interface Selection {
  readonly __selectionBrand?: never;
}

export interface SelectionRecord {
  readonly ctx: CommandContext;
  readonly evidence: ListingEvidence;
  readonly entry: PrivateEntry;
  readonly id: DocumentId;
  readonly kind: ExpectedKind;
  /** Folder IDs from the root to the folder containing the entry. */
  readonly folderPath: readonly DocumentId[];
}

const selections = new WeakMap<object, SelectionRecord>();

function refused(reason: string): BridgeError {
  return new BridgeError('SELECTION_REFUSED', `Refused: ${reason}`, { reason });
}

function checkExpected(expected: unknown): ExpectedKind {
  if (expected !== 'document' && expected !== 'folder') throw refused('invalid expected entry kind');
  return expected;
}

function finish(ctx: CommandContext, evidence: ListingEvidence, entry: PrivateEntry, expected: ExpectedKind): Selection {
  const record = currentEvidenceRecord(ctx, evidence);
  if (!entry.usable || entry.id === null) throw refused('entry is unusable');
  if (entry.kind === 'other') throw refused('unknown entry type');
  if (entry.kind !== expected) throw refused(expected === 'document' ? 'entry is a folder, not a document' : 'entry is a document, not a folder');
  // Parent consistency (already enforced by discovery; checked again here).
  const parentOk = record.folderId === null
    ? entry.parent.kind === 'root'
    : entry.parent.kind === 'folder' && documentIdValue(entry.parent.id) === documentIdValue(record.folderId);
  if (!parentOk) throw refused('parent relationship inconsistent');
  const selection: Selection = Object.freeze(Object.create(null) as Selection);
  selections.set(selection, Object.freeze({ ctx, evidence, entry, id: entry.id, kind: expected, folderPath: record.chain }));
  return selection;
}

/** Selects the entry with exactly this identifier in a current listing of the same command. */
export function selectById(ctx: CommandContext, evidence: ListingEvidence, id: DocumentId, expected: ExpectedKind): Selection {
  const kind = checkExpected(expected);
  const record = currentEvidenceRecord(ctx, evidence);
  if (!isDocumentId(id)) throw refused('invalid identifier');
  const value = documentIdValue(id);
  const matches = record.listing.entries.filter((e) => e.id !== null && documentIdValue(e.id) === value);
  if (matches.length === 0) throw refused('identifier not found in the fresh listing');
  if (matches.length > 1) throw refused('identifier is ambiguous');
  return finish(ctx, evidence, matches[0]!, kind);
}

/** Selects the single entry whose name is exactly `name` in a current listing fetched with names. */
export function selectByName(ctx: CommandContext, evidence: ListingEvidence, name: string, expected: ExpectedKind): Selection {
  const kind = checkExpected(expected);
  const record = currentEvidenceRecord(ctx, evidence);
  if (typeof name !== 'string' || name === '') throw refused('invalid name');
  if (!record.listing.summary.namesRetained) throw refused('names were not retained for this listing');
  const matches: PrivateEntry[] = [];
  let conflicts = 0;
  for (const entry of record.listing.entries) {
    const result = matchEntryName(entry, name);
    if (result === 'match') matches.push(entry);
    else if (result === 'conflict') conflicts++;
  }
  if (conflicts > 0) throw refused('conflicting names for a matching entry');
  if (matches.length === 0) throw refused('name not found in the fresh listing');
  if (matches.length > 1) throw refused('name is ambiguous');
  return finish(ctx, evidence, matches[0]!, kind);
}

/** True while the selection is genuine and its evidence is current. */
export function isSelectionCurrent(selection: unknown): boolean {
  const record = typeof selection === 'object' && selection !== null ? selections.get(selection) : undefined;
  return record !== undefined && isEvidenceCurrent(record.evidence);
}

/** The selection record after checking it is genuine, current and from ctx. For export authorization. */
export function currentSelectionRecord(ctx: CommandContext, selection: Selection): SelectionRecord {
  const record = typeof selection === 'object' && selection !== null ? selections.get(selection) : undefined;
  if (record === undefined) throw refused('invalid selection');
  if (record.ctx !== ctx) throw refused('selection belongs to another command');
  currentEvidenceRecord(ctx, record.evidence); // throws if cancelled, closed or stale
  return record;
}

/** The selected identifier (opaque token), e.g. to list a selected folder. */
export function selectedId(ctx: CommandContext, selection: Selection): DocumentId {
  return currentSelectionRecord(ctx, selection).id;
}
