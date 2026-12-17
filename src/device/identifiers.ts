// Strict tablet document identifiers (Stage 1C, STAGE-1C-TECHNICAL-PLAN.md §4.2).
//
// SECURITY:
//   - Only an exact lowercase UUID string (8-4-4-4-12 hex digits, 36 characters)
//     is accepted. No trimming, case folding, normalization or conversion: any
//     other input, including String objects and objects with a custom toString,
//     is refused.
//   - A validated identifier is an opaque, frozen token. Its value is held in a
//     private WeakMap, so forged, copied (spread), serialized (JSON) or
//     structurally similar objects are not identifiers. TypeScript types are a
//     convenience only; security comes from this runtime provenance check.
//   - A syntactically valid identifier proves nothing about whether a notebook
//     exists or is authorized for any operation.
//
// PRIVACY: errors never contain the rejected input; tokens do not reveal their
// value through String(), JSON.stringify() or enumeration.

import { BridgeError } from '../errors.ts';

const DOCUMENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DOCUMENT_ID_LENGTH = 36;

/** Opaque validated identifier. Obtain only through parseDocumentId(). */
export interface DocumentId {
  readonly __documentIdBrand?: never;
}

const issued = new WeakMap<object, string>();

function invalid(): BridgeError {
  return new BridgeError('POLICY_VIOLATION', 'Network policy violation: invalid document identifier', {
    reason: 'invalid document identifier',
  });
}

/** Validates an exact lowercase UUID string and returns an opaque identifier token. Throws otherwise. */
export function parseDocumentId(input: unknown): DocumentId {
  if (typeof input !== 'string') throw invalid();
  if (input.length !== DOCUMENT_ID_LENGTH || !DOCUMENT_ID_PATTERN.test(input)) throw invalid();
  const token: DocumentId = Object.freeze(Object.create(null) as DocumentId);
  issued.set(token, input);
  return token;
}

/** True only for tokens issued by parseDocumentId() in this process. */
export function isDocumentId(value: unknown): value is DocumentId {
  return typeof value === 'object' && value !== null && issued.has(value);
}

/** The identifier string of an issued token. Throws for anything else. For endpoint construction only. */
export function documentIdValue(id: DocumentId): string {
  const value = typeof id === 'object' && id !== null ? issued.get(id) : undefined;
  if (value === undefined) throw invalid();
  return value;
}
