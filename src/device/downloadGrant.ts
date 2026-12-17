// Download grants (Stage 1C-5): the only key the client accepts for a PDF download.
//
// A grant is issued ONLY by exportAuthorization.ts when a valid export
// authorization is redeemed (allowlisted document, exact folder path, current
// fresh-listing evidence, DocumentType, same command). It is bound to that
// command context and to that document identifier, and is consumed by the
// client immediately before the download request; it can be used once.
// The production-safety test enforces that only exportAuthorization.ts issues
// grants and only usbWebClient.ts consumes them.
//
// Grants are opaque tokens in a private WeakMap; look-alike objects are refused.
// They become invalid when the command context is closed or its signal fires.

import { BridgeError } from '../errors.ts';
import { assertContextActive } from './commandContext.ts';
import type { CommandContext } from './commandContext.ts';
import { documentIdValue, isDocumentId } from './identifiers.ts';
import type { DocumentId } from './identifiers.ts';

/** Opaque single-use download grant. */
export interface DownloadGrant {
  readonly __downloadGrantBrand?: never;
}

interface GrantRecord {
  readonly ctx: CommandContext;
  readonly docId: string;
  used: boolean;
}

const grants = new WeakMap<object, GrantRecord>();

function refused(reason: string): BridgeError {
  return new BridgeError('SELECTION_REFUSED', `Download not authorized: ${reason}`, { reason });
}

/** For exportAuthorization.ts only (statically enforced). */
export function issueDownloadGrant(ctx: CommandContext, docId: DocumentId): DownloadGrant {
  assertContextActive(ctx);
  if (!isDocumentId(docId)) throw refused('invalid identifier');
  const grant: DownloadGrant = Object.freeze(Object.create(null) as DownloadGrant);
  grants.set(grant, { ctx, docId: documentIdValue(docId), used: false });
  return grant;
}

function check(ctx: CommandContext, grant: DownloadGrant, docId: DocumentId): GrantRecord {
  const record = typeof grant === 'object' && grant !== null ? grants.get(grant) : undefined;
  if (record === undefined) throw refused('invalid download grant');
  if (record.ctx !== ctx) throw refused('download grant belongs to another command');
  assertContextActive(ctx);
  if (record.used) throw refused('download grant already used');
  if (!isDocumentId(docId) || documentIdValue(docId) !== record.docId) throw refused('download grant is for another document');
  return record;
}

/** Non-consuming check (genuine, same command, unused, same document). */
export function checkDownloadGrant(ctx: CommandContext, grant: DownloadGrant, docId: DocumentId): void {
  check(ctx, grant, docId);
}

/** Marks the grant used. For usbWebClient.ts only (statically enforced), immediately before the request. */
export function consumeDownloadGrant(ctx: CommandContext, grant: DownloadGrant, docId: DocumentId): void {
  check(ctx, grant, docId).used = true;
}
