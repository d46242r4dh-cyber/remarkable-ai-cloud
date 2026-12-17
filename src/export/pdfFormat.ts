// Basic PDF format validation (Stage 1C-5, plan §7.3). Pure: no I/O, no
// node: imports. It inspects three bounded byte windows that the storage
// boundary reads from the staged file:
//   head  the first HEAD_WINDOW bytes (or the whole file if smaller)
//   tail  the last TAIL_WINDOW bytes (or the whole file if smaller)
//   xref  XREF_WINDOW bytes starting at the startxref offset (read only after
//         parseStartxref() accepted the offset)
//
// Checks: header version, no markup/JSON signature, minimum and maximum size,
// %%EOF at the end (trailing whitespace only), startxref with a bounded
// decimal offset inside the file and before the startxref keyword, and an
// xref table or cross-reference stream object at that offset.
//
// These checks detect obvious truncation, error pages and many corrupt files.
// They DO NOT guarantee that a PDF is readable, complete, correctly rendered
// or safe. PDFs are never executed, rendered or opened. Page counting, full
// parsing and rendered visual verification are deferred (C-18), not removed.

export const PDF_MIN_BYTES = 100;
export const HEAD_WINDOW = 1024;
export const TAIL_WINDOW = 2048;
export const XREF_WINDOW = 64;
const MAX_OFFSET_DIGITS = 15;

export type CheckResult = 'pass' | 'fail' | 'not-checked';

export interface PdfFormatChecks {
  readonly header: CheckResult;
  readonly noMarkupSignature: CheckResult;
  readonly size: CheckResult;
  readonly eofMarker: CheckResult;
  readonly startxref: CheckResult;
  readonly xrefTarget: CheckResult;
}

export interface PdfFormatResult {
  readonly ok: boolean;
  /** e.g. "1.7"; null if the header check failed. */
  readonly version: string | null;
  readonly checks: PdfFormatChecks;
  /** First failed check, or null. Fixed tokens only. */
  readonly failure: string | null;
}

export interface PdfWindows {
  /** Total file size in bytes. */
  readonly size: number;
  readonly head: Uint8Array;
  readonly tail: Uint8Array;
  /** Bytes at the startxref offset; null when not read (offset rejected). */
  readonly xref: Uint8Array | null;
  /** Size cap that applied to the download. */
  readonly maxBytes: number;
}

/** Bytes as a string of the same length (one char per byte; never decoded as text). */
function bytesToChars(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]!);
  return out;
}

const HEADER = /%PDF-(1\.[0-7]|2\.0)(?![0-9])/;
const WHITESPACE = /^[\x00\t\n\f\r ]*$/;
const MARKUP = /<!doctype|<html|<\?xml|<head|<body|<\/html>/i;
const LEADING = /^[\x00\t\n\f\r ]*([\s\S])/;

/**
 * Finds the offset named by the last startxref keyword in the tail. Returns
 * the offset only when it is a bounded decimal number with 0 < N < position
 * of that keyword in the file (the cross-reference data precedes it).
 */
export function parseStartxref(tail: Uint8Array, size: number): number | null {
  if (!Number.isSafeInteger(size) || size < 1 || tail.length > size) return null;
  const text = bytesToChars(tail);
  const at = text.lastIndexOf('startxref');
  if (at < 0) return null;
  const match = /^startxref[\x00\t\n\f\r ]+([0-9]+)[\x00\t\n\f\r ]+%%EOF/.exec(text.slice(at));
  if (match === null || match[1]!.length > MAX_OFFSET_DIGITS) return null;
  const offset = Number(match[1]);
  const keywordPosition = size - tail.length + at;
  if (!Number.isSafeInteger(offset) || offset <= 0 || offset >= keywordPosition) return null;
  return offset;
}

function eofAtEnd(tail: Uint8Array): boolean {
  const text = bytesToChars(tail);
  const at = text.lastIndexOf('%%EOF');
  return at >= 0 && WHITESPACE.test(text.slice(at + 5));
}

function xrefAt(window: Uint8Array): boolean {
  const text = bytesToChars(window);
  return /^xref[\x00\t\n\f\r ]/.test(text) || /^[0-9]{1,10}[\x00\t\n\f\r ]+[0-9]{1,5}[\x00\t\n\f\r ]+obj(?![A-Za-z0-9])/.test(text);
}

/** Basic PDF format validation over bounded windows. Never throws for any input bytes. */
export function validatePdfFormat(input: PdfWindows): PdfFormatResult {
  const { size, head, tail, xref, maxBytes } = input;
  const headText = bytesToChars(head.subarray(0, HEAD_WINDOW));
  const tailText = bytesToChars(tail.subarray(Math.max(0, tail.length - TAIL_WINDOW)));

  const headerMatch = HEADER.exec(headText);
  const header: CheckResult = headerMatch !== null ? 'pass' : 'fail';
  const leading = LEADING.exec(headText)?.[1];
  const markup = leading === '<' || leading === '{' || leading === '[' || MARKUP.test(headText) || MARKUP.test(tailText);
  const noMarkupSignature: CheckResult = markup ? 'fail' : 'pass';
  const sizeOk = Number.isSafeInteger(size) && size >= PDF_MIN_BYTES && size <= maxBytes
    && head.length === Math.min(size, HEAD_WINDOW) && tail.length === Math.min(size, TAIL_WINDOW);
  const sizeCheck: CheckResult = sizeOk ? 'pass' : 'fail';
  const eofMarker: CheckResult = sizeOk && eofAtEnd(tail) ? 'pass' : 'fail';
  const offset = sizeOk ? parseStartxref(tail, size) : null;
  const startxref: CheckResult = offset !== null ? 'pass' : 'fail';
  let xrefTarget: CheckResult = 'not-checked';
  if (offset !== null && xref !== null) xrefTarget = xrefAt(xref.subarray(0, XREF_WINDOW)) ? 'pass' : 'fail';
  else if (offset !== null) xrefTarget = 'fail'; // the window must be supplied for an accepted offset

  const checks: PdfFormatChecks = Object.freeze({ header, noMarkupSignature, size: sizeCheck, eofMarker, startxref, xrefTarget });
  const order: [keyof PdfFormatChecks, string][] = [
    ['size', 'size'],
    ['noMarkupSignature', 'markup-signature'],
    ['header', 'header'],
    ['eofMarker', 'eof-marker'],
    ['startxref', 'startxref'],
    ['xrefTarget', 'xref-target'],
  ];
  const failed = order.find(([key]) => checks[key] !== 'pass');
  return Object.freeze({
    ok: failed === undefined,
    version: headerMatch?.[1] ?? null,
    checks,
    failure: failed === undefined ? null : failed[1],
  });
}
