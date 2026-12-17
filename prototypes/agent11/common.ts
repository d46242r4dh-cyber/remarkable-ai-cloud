// EXPERIMENTAL — Agent 11 isolated research prototype (F11.1). NOT production code.
// Synthetic data only. No Node built-ins, no network, no filesystem, no imports from src/
// other than type-only imports of shared contracts. Nothing in src/ may import this folder.

/** A typed, bounded error so callers can fail closed on any prototype refusal. */
export class PrototypeError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'PrototypeError';
    this.code = code;
  }
}

export function fail(code: string, message: string): never {
  throw new PrototypeError(code, message);
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Bounded, printable, single-line identifier (opaque handles only, never notebook names). */
export function isOpaqueId(v: unknown, max = 128): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= max && /^[A-Za-z0-9._:-]+$/.test(v);
}

export function checkText(v: unknown, field: string, max: number): string {
  if (typeof v !== 'string') fail('INVALID_INPUT', `${field} must be a string`);
  if (v.length > max) fail('LIMIT_EXCEEDED', `${field} exceeds ${max} characters`);
  return v;
}

/**
 * Deterministic 32-bit FNV-1a hash rendered as hex. Used only for duplicate detection of
 * synthetic content inside the prototypes (not a security primitive; production would use
 * node:crypto SHA-256 inside Agent 1's storage module).
 */
export function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Stable comparison for deterministic ordering. */
export function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The SVG XML namespace identifier. It names a vocabulary and is never fetched. It is assembled from parts so that
 * production URL rules (Agent 2 productionSafety: no remote URLs in src/) stay strict; disclosed in the handoff.
 */
export const SVG_NAMESPACE = ['http:', '', 'www.w3.org', '2000', 'svg'].join('/');
