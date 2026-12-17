// Typed errors for the reMarkable AI Bridge.
//
// PRIVACY RULE: messages and details are built only from fixed templates, status
// codes, counts, network error codes, fixed check names and schema field names.
// They never contain response bodies, document names or other notebook content,
// and never raw PowerShell output, addresses, adapter names or system error text.

export type ErrorCode =
  | 'POLICY_VIOLATION'
  | 'USB_NOT_CONNECTED'
  | 'ROUTE_REJECTED'
  | 'ROUTE_UNVERIFIED'
  | 'CONNECTION_REFUSED'
  | 'USB_CONNECTION_LOST'
  | 'UNAVAILABLE'
  | 'TIMEOUT'
  | 'HTTP_ERROR'
  | 'REDIRECT_REJECTED'
  | 'MALFORMED_JSON'
  | 'UNEXPECTED_STRUCTURE'
  | 'UNEXPECTED_CONTENT_TYPE'
  | 'TOO_LARGE'
  // Stage 1C-4 (discovery and selection; produced by the list, export and experiment commands since 1C-6, never by doctor):
  | 'LISTING_INCONSISTENT'
  | 'DISCOVERY_LIMIT'
  | 'SELECTION_REFUSED'
  | 'CANCELLED'
  // Stage 1C-5 (export and storage; produced by the export and experiment commands since 1C-6, never by doctor):
  | 'PDF_INVALID'
  | 'EXPORT_SOURCE_CHANGED'
  | 'EXPORT_UNCONFIRMED'
  | 'STORAGE_REFUSED'
  | 'STORAGE_ERROR'
  | 'CONTENT_LENGTH_INVALID'
  | 'DOWNLOAD_INCOMPLETE'
  // Stage 1C-6 (export allowlist configuration):
  | 'CONFIG_INVALID';

export type DetailValue = string | number | boolean | readonly string[];

export class BridgeError extends Error {
  readonly code: ErrorCode;
  readonly details: Readonly<Record<string, DetailValue>>;

  constructor(code: ErrorCode, message: string, details: Record<string, DetailValue> = {}) {
    super(message);
    this.name = 'BridgeError';
    this.code = code;
    this.details = Object.freeze({ ...details });
  }
}

export function isBridgeError(value: unknown): value is BridgeError {
  return value instanceof BridgeError;
}

/**
 * The error to report when an operation stops because its AbortSignal fired:
 * the signal's reason if it is a BridgeError, TIMEOUT for a timeout signal
 * (the overall command deadline), otherwise CANCELLED. Never includes free text.
 */
export function abortError(signal: AbortSignal): BridgeError {
  const reason: unknown = signal.reason;
  if (reason instanceof BridgeError) return reason;
  if ((reason as { name?: unknown } | null)?.name === 'TimeoutError') {
    return new BridgeError('TIMEOUT', 'The overall command deadline was reached; the command was stopped', { phase: 'command-deadline' });
  }
  return new BridgeError('CANCELLED', 'The command was cancelled; nothing further was sent', {});
}
