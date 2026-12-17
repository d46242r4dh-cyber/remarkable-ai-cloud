// Snapshot manifest, schema 1 (Stage 1C-5, plan §9.5). Pure: no I/O.
//
// A manifest holds identifiers and metadata only, never notebook names
// (decision 4). Manifests and identifiers are private data: they stay in the
// data directory and are never printed by default, committed or put in
// development checkpoints.

export const MANIFEST_SCHEMA = 1;
export const TOOL_VERSION = '0.1.0';
/** Upper bound for a manifest file; anything larger is reported as corrupt. */
export const MANIFEST_MAX_BYTES = 64 * 1024;

export type CheckValue = 'pass' | 'fail' | 'not-checked';

export interface ManifestV1 {
  readonly schema: 1;
  readonly snapshotId: string;
  readonly docId: string;
  readonly docType: 'DocumentType';
  /** Folder identifier, or null for the root. */
  readonly parentId: string | null;
  /** null when the listing had no valid ModifiedClient value. */
  readonly modifiedClientBefore: string | null;
  readonly modifiedClientAfter: string | null;
  /** true: known and equal (not proof the notebook is unchanged); "unknown": unknown before and after. */
  readonly sourceMetadataEqual: true | 'unknown';
  readonly exportedAt: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly contentType: 'application/pdf';
  readonly formatValidation: {
    readonly method: 'basic';
    readonly version: string | null;
    readonly header: CheckValue;
    readonly noMarkupSignature: CheckValue;
    readonly size: CheckValue;
    readonly eofMarker: CheckValue;
    readonly startxref: CheckValue;
    readonly xrefTarget: CheckValue;
  };
  /** An earlier snapshot of the same document with identical bytes (recorded only; nothing is deduplicated). */
  readonly sameBytesAs: string | null;
  readonly toolVersion: string;
  /** Tablet firmware note; null: not available from the listing interface. */
  readonly firmwareNote: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ISO_UTC = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?Z$/;
const SNAPSHOT_ID = /^[0-9]{8}T[0-9]{9}Z-[0-9a-f]{16}$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const VERSION = /^(1\.[0-7]|2\.0)$/;
const KEYS = [
  'schema', 'snapshotId', 'docId', 'docType', 'parentId', 'modifiedClientBefore', 'modifiedClientAfter',
  'sourceMetadataEqual', 'exportedAt', 'bytes', 'sha256', 'contentType', 'formatValidation', 'sameBytesAs',
  'toolVersion', 'firmwareNote',
] as const;
const CHECK_KEYS = ['method', 'version', 'header', 'noMarkupSignature', 'size', 'eofMarker', 'startxref', 'xrefTarget'] as const;

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function exactKeys(v: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(v);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(v, k));
}
function isCheck(v: unknown): v is CheckValue {
  return v === 'pass' || v === 'fail' || v === 'not-checked';
}
function nullableIso(v: unknown): boolean {
  return v === null || (typeof v === 'string' && ISO_UTC.test(v));
}

/** Strict schema-1 check. Returns the manifest or null (reported as corrupt; never repaired). */
export function checkManifest(value: unknown): ManifestV1 | null {
  if (!isObj(value) || !exactKeys(value, KEYS)) return null;
  const v = value;
  if (v.schema !== MANIFEST_SCHEMA) return null;
  if (typeof v.snapshotId !== 'string' || !SNAPSHOT_ID.test(v.snapshotId)) return null;
  if (typeof v.docId !== 'string' || !UUID.test(v.docId)) return null;
  if (v.docType !== 'DocumentType') return null;
  if (v.parentId !== null && (typeof v.parentId !== 'string' || !UUID.test(v.parentId) || v.parentId === v.docId)) return null;
  if (!nullableIso(v.modifiedClientBefore) || !nullableIso(v.modifiedClientAfter)) return null;
  if (v.sourceMetadataEqual === true) {
    if (v.modifiedClientBefore === null || v.modifiedClientBefore !== v.modifiedClientAfter) return null;
  } else if (v.sourceMetadataEqual === 'unknown') {
    if (v.modifiedClientBefore !== null || v.modifiedClientAfter !== null) return null;
  } else {
    return null;
  }
  if (typeof v.exportedAt !== 'string' || !ISO_UTC.test(v.exportedAt)) return null;
  if (typeof v.bytes !== 'number' || !Number.isSafeInteger(v.bytes) || v.bytes < 1) return null;
  if (typeof v.sha256 !== 'string' || !SHA256_HEX.test(v.sha256)) return null;
  if (v.contentType !== 'application/pdf') return null;
  const f = v.formatValidation;
  if (!isObj(f) || !exactKeys(f, CHECK_KEYS) || f.method !== 'basic') return null;
  if (f.version !== null && (typeof f.version !== 'string' || !VERSION.test(f.version))) return null;
  if (!CHECK_KEYS.slice(2).every((k) => isCheck(f[k]))) return null;
  if (v.sameBytesAs !== null && (typeof v.sameBytesAs !== 'string' || !SNAPSHOT_ID.test(v.sameBytesAs))) return null;
  if (typeof v.toolVersion !== 'string' || !/^[0-9]+\.[0-9]+\.[0-9]+$/.test(v.toolVersion)) return null;
  if (v.firmwareNote !== null && (typeof v.firmwareNote !== 'string' || v.firmwareNote.length > 100)) return null;
  return value as unknown as ManifestV1;
}

/** Parses manifest bytes (UTF-8 JSON). Returns null for anything that is not a valid schema-1 manifest. */
export function parseManifest(bytes: Uint8Array): ManifestV1 | null {
  if (bytes.byteLength === 0 || bytes.byteLength > MANIFEST_MAX_BYTES) return null;
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  try {
    return checkManifest(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Serializes a manifest after checking it (refuses to write an invalid one). */
export function serializeManifest(manifest: ManifestV1): Uint8Array {
  if (checkManifest(manifest) === null) throw new TypeError('invalid manifest');
  const bytes = new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}\n`);
  if (bytes.byteLength > MANIFEST_MAX_BYTES) throw new TypeError('manifest too large');
  return bytes;
}
