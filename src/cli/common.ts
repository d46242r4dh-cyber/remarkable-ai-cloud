// Shared command-line infrastructure for list, export and experiment (Stage 1C-6).
//
// PRIVACY (Part K): commands print fixed messages, counts, codes and timings
// only. BridgeError messages and details are built from fixed templates
// (errors.ts); unexpected errors are replaced by a fixed generic message.
// Names and identifiers appear only in the explicit `list --show-names`
// display, which is refused unless the output is an interactive terminal.
// Nothing is logged or persisted by the command line.

import { BridgeError, isBridgeError } from '../errors.ts';
import type { DetailValue } from '../errors.ts';
import { EXIT as DOCTOR_EXIT, GENERIC_INTERNAL_MESSAGE } from './doctor.ts';

/** Exit codes: 0-4 exactly as doctor (Stage 1B), plus 5 and 6 (Stage 1C-6). */
export const EXIT = Object.freeze({
  ...DOCTOR_EXIT,
  /** Refused by a selection, export, storage or configuration rule; nothing was published. */
  REFUSED: 5,
  /** Stopped by Ctrl+C or by the overall command deadline. */
  STOPPED: 6,
});

export function exitForError(error: BridgeError): number {
  switch (error.code) {
    case 'CANCELLED':
      return EXIT.STOPPED;
    case 'TIMEOUT':
      return error.details.phase === 'command-deadline' ? EXIT.STOPPED : EXIT.UNAVAILABLE;
    case 'USB_NOT_CONNECTED':
    case 'CONNECTION_REFUSED':
    case 'USB_CONNECTION_LOST':
    case 'UNAVAILABLE':
      return EXIT.UNAVAILABLE;
    case 'POLICY_VIOLATION':
    case 'ROUTE_REJECTED':
    case 'ROUTE_UNVERIFIED':
      return EXIT.POLICY;
    case 'SELECTION_REFUSED':
    case 'DISCOVERY_LIMIT':
    case 'EXPORT_SOURCE_CHANGED':
    case 'EXPORT_UNCONFIRMED':
    case 'STORAGE_REFUSED':
    case 'STORAGE_ERROR':
    case 'CONFIG_INVALID':
      return EXIT.REFUSED;
    default:
      // HTTP_ERROR, REDIRECT_REJECTED, MALFORMED_JSON, UNEXPECTED_*, TOO_LARGE,
      // LISTING_INCONSISTENT, PDF_INVALID, CONTENT_LENGTH_INVALID, DOWNLOAD_INCOMPLETE
      return EXIT.INVALID_RESPONSE;
  }
}

/** Fixed hints for the Stage 1C codes (doctor keeps its own hints for the Stage 1B codes). */
export const HINTS: Readonly<Record<string, string>> = Object.freeze({
  USB_NOT_CONNECTED: 'Connect the USB cable, then wake and unlock the tablet. Nothing was sent.',
  ROUTE_REJECTED: 'The route to the tablet does not go directly through its USB connection. Nothing was sent.',
  ROUTE_UNVERIFIED: 'The USB route could not be checked. Nothing was sent.',
  CONNECTION_REFUSED: 'The tablet refused the connection: unlock it and check that its USB web interface is on.',
  USB_CONNECTION_LOST: 'The USB connection disappeared during the request. Check the cable.',
  UNAVAILABLE: 'The connection to the tablet failed. Check the cable, wake and unlock the tablet.',
  TIMEOUT: 'A time limit was reached. Nothing was retried.',
  POLICY_VIOLATION: 'Blocked by the network policy or a stage gate before anything was sent.',
  LISTING_INCONSISTENT: 'A listing contradicted itself (parent, duplicate or cycle). Nothing was kept.',
  DISCOVERY_LIMIT: 'A depth or request limit was reached. Nothing further was sent.',
  SELECTION_REFUSED: 'The request was refused by an exact selection or export rule. Nothing was exported.',
  CANCELLED: 'Stopped by Ctrl+C. Nothing further was sent and nothing incomplete was kept.',
  PDF_INVALID: 'The download did not pass basic PDF format validation. Nothing was kept.',
  EXPORT_SOURCE_CHANGED: 'The notebook changed during the export. Nothing was published; run the export again if wanted.',
  EXPORT_UNCONFIRMED: 'The post-export listing failed, so the export could not be confirmed. Nothing was published.',
  STORAGE_REFUSED: 'A storage rule refused the operation. Nothing was written.',
  STORAGE_ERROR: 'A storage operation failed. This run\'s incomplete files were removed; nothing else was touched.',
  CONTENT_LENGTH_INVALID: 'The download did not declare an exact length. Nothing was kept.',
  DOWNLOAD_INCOMPLETE: 'The download ended early or had the wrong length. Nothing was kept.',
  CONFIG_INVALID: 'The export allowlist file is missing or invalid. It is never created or changed by this tool.',
});

/** Terminal input and output of a command (injected by tests; the process terminal in production). */
export interface Terminal {
  out(line: string): void;
  err(line: string): void;
  /** stdout is an interactive terminal (required for --show-names). */
  readonly outputIsTerminal: boolean;
  /** stdin is an interactive terminal (required for experiment confirmation). */
  readonly inputIsTerminal: boolean;
  /** Reads one line (bounded), or null at end of input, on overlength or after the confirmation time limit. */
  readLine(signal: AbortSignal): Promise<string | null>;
}

/** Characters never written to the terminal: C0/C1 controls, DEL, bidirectional overrides and isolates. */
const UNSAFE_TERMINAL_TEXT = /[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g;
const MAX_DISPLAY_LENGTH = 200;

/** Neutralizes control and bidirectional characters (terminal injection) and bounds the length. */
export function terminalSafe(text: string): string {
  const cleaned = text.replace(UNSAFE_TERMINAL_TEXT, '?');
  return cleaned.length > MAX_DISPLAY_LENGTH ? `${cleaned.slice(0, MAX_DISPLAY_LENGTH)}...` : cleaned;
}

function formatDetail(value: DetailValue): string {
  return Array.isArray(value) ? (value.length === 0 ? '(none)' : value.join(', ')) : String(value);
}

export function row(term: Terminal, label: string, value: string): void {
  term.out(`  ${label.padEnd(14)} ${value}`);
}

/** Prints a failure: code, fixed message, fixed details and hint (never raw error text). */
export function printFailure(term: Terminal, error: unknown): number {
  if (!isBridgeError(error)) {
    row(term, 'Result', `INTERNAL - ${GENERIC_INTERNAL_MESSAGE}`);
    return EXIT.INTERNAL;
  }
  row(term, 'Result', `${error.code} - ${error.message}`);
  for (const [key, value] of Object.entries(error.details)) {
    if (key === 'reason') continue;
    row(term, key, formatDetail(value));
  }
  const hint = HINTS[error.code];
  if (hint) row(term, 'Hint', hint);
  return exitForError(error);
}

/** JSON form of a failure (fixed fields only). */
export function failurePayload(error: unknown): Record<string, unknown> {
  if (!isBridgeError(error)) return { ok: false, exitCode: EXIT.INTERNAL, code: 'INTERNAL', message: GENERIC_INTERNAL_MESSAGE };
  return { ok: false, exitCode: exitForError(error), code: error.code, message: error.message, details: error.details };
}

/**
 * The command's cancellation source. Production: the first Ctrl+C (SIGINT)
 * aborts the command, the second is absorbed while it removes its own staging
 * and lock, and a third reaches Node's default (immediate exit). The handler
 * is removed when the command ends, so no listener outlives it. Tests pass
 * their own signal instead.
 */
export function commandCancellation(external: AbortSignal | undefined): { readonly signal: AbortSignal; dispose(): void } {
  if (external !== undefined) return Object.freeze({ signal: external, dispose: () => {} });
  // Agent 1 recovery fix: the first Ctrl+C cancels; the second is absorbed so
  // the command can finish removing its own staging and lock (cleanup is
  // short, and the overall command deadline still bounds the command). Only a
  // third Ctrl+C falls through to Node's default immediate exit.
  const controller = new AbortController();
  let presses = 0;
  const onInterrupt = () => {
    presses += 1;
    controller.abort();
    if (presses >= 2) process.removeListener('SIGINT', onInterrupt);
  };
  process.on('SIGINT', onInterrupt);
  return Object.freeze({ signal: controller.signal, dispose: () => { process.removeListener('SIGINT', onInterrupt); } });
}

export { GENERIC_INTERNAL_MESSAGE, BridgeError };
