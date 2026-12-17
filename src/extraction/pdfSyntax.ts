// E3a: bounded PDF syntax (tokenizer and object values). Pure: no I/O, no imports
// beyond the project's error type (Buffer is used only for latin1 decoding).
//
// Supports the subset needed for vector handwriting pages: null, booleans,
// numbers, names (with #xx escapes), literal and hex strings, arrays,
// dictionaries, indirect references, comments and content-stream operators.
// Every call is bounded: input length, nesting depth, string length and a
// shared work budget. Anything outside the subset is refused, never guessed.

import { BridgeError } from '../errors.ts';

export interface PdfName { readonly type: 'name'; readonly name: string }
export interface PdfString { readonly type: 'string'; readonly bytes: string }
export interface PdfRef { readonly type: 'ref'; readonly num: number; readonly gen: number }
export interface PdfDict { readonly type: 'dict'; readonly map: ReadonlyMap<string, PdfValue> }
export interface PdfOperator { readonly type: 'op'; readonly op: string }
export type PdfValue = null | boolean | number | PdfName | PdfString | PdfRef | PdfDict | readonly PdfValue[];

export const MAX_NESTING = 32;
export const MAX_STRING_BYTES = 65_536;
export const MAX_NAME_BYTES = 127;

/** A shared, decreasing work budget: one unit per token. Exhaustion refuses the input. */
export class WorkBudget {
  #left: number;
  constructor(units: number) {
    this.#left = units;
  }
  spend(units = 1): void {
    this.#left -= units;
    if (this.#left < 0) throw pdfLimit('work');
  }
  get left(): number {
    return this.#left;
  }
}

export function pdfInvalid(reason: string, extra: Record<string, string | number> = {}): BridgeError {
  return new BridgeError('PDF_INVALID', 'The PDF could not be processed safely', { reason, ...extra });
}
export function pdfUnsupported(feature: string): BridgeError {
  return new BridgeError('PDF_INVALID', 'The PDF uses a structure this extractor does not support', { reason: 'unsupported', feature });
}
export function pdfLimit(limit: string): BridgeError {
  return new BridgeError('TOO_LARGE', 'The PDF exceeds a processing limit', { limit });
}

const WS = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIM = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]);
export const isWhite = (c: number) => WS.has(c);
const isRegular = (c: number) => !WS.has(c) && !DELIM.has(c);

export const name = (n: string): PdfName => ({ type: 'name', name: n });
export const isName = (v: PdfValue | undefined, n?: string): v is PdfName =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && (v as PdfName).type === 'name' && (n === undefined || (v as PdfName).name === n);
export const isDict = (v: PdfValue | undefined): v is PdfDict =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && (v as PdfDict).type === 'dict';
export const isRef = (v: PdfValue | undefined): v is PdfRef =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && (v as PdfRef).type === 'ref';
export const isNum = (v: PdfValue | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

/** Tokenizer over a byte buffer. Positions are byte offsets. */
export class Lexer {
  readonly buf: Uint8Array;
  pos: number;
  readonly end: number;
  readonly budget: WorkBudget;

  constructor(buf: Uint8Array, start: number, end: number, budget: WorkBudget) {
    this.buf = buf;
    this.pos = start;
    this.end = end;
    this.budget = budget;
  }

  skipSpace(): void {
    const b = this.buf;
    while (this.pos < this.end) {
      const c = b[this.pos]!;
      if (WS.has(c)) this.pos++;
      else if (c === 0x25) { // % comment to end of line
        while (this.pos < this.end && b[this.pos] !== 0x0a && b[this.pos] !== 0x0d) this.pos++;
      } else break;
    }
  }

  atEnd(): boolean {
    this.skipSpace();
    return this.pos >= this.end;
  }

  /** Reads one value; bare keywords become operators (content streams) or keywords (obj/R/stream). */
  readValue(depth = 0, allowOperators = false): PdfValue | PdfOperator {
    if (depth > MAX_NESTING) throw pdfLimit('nesting');
    this.budget.spend();
    this.skipSpace();
    if (this.pos >= this.end) throw pdfInvalid('unexpected-end');
    const b = this.buf;
    const c = b[this.pos]!;
    if (c === 0x2f) return this.readName();
    if (c === 0x28) return this.readLiteralString();
    if (c === 0x3c) {
      if (b[this.pos + 1] === 0x3c) return this.readDict(depth, allowOperators);
      return this.readHexString();
    }
    if (c === 0x5b) {
      this.pos++;
      const items: PdfValue[] = [];
      for (;;) {
        this.skipSpace();
        if (this.pos >= this.end) throw pdfInvalid('unterminated-array');
        if (b[this.pos] === 0x5d) { this.pos++; return Object.freeze(items); }
        const v = this.readValue(depth + 1, false);
        if (isOp(v)) {
          if (v.op === 'R') { this.foldRef(items); continue; }
          throw pdfInvalid('keyword-in-array');
        }
        items.push(v);
      }
    }
    if (c === 0x2b || c === 0x2d || c === 0x2e || (c >= 0x30 && c <= 0x39)) return this.readNumber();
    if (c === 0x5d || c === 0x3e || c === 0x29 || c === 0x7b || c === 0x7d) throw pdfInvalid('unexpected-delimiter');
    // keyword
    const start = this.pos;
    while (this.pos < this.end && isRegular(b[this.pos]!)) this.pos++;
    if (this.pos - start > 32) throw pdfInvalid('keyword-too-long');
    const word = latin1(b, start, this.pos);
    if (word === 'null') return null;
    if (word === 'true') return true;
    if (word === 'false') return false;
    return { type: 'op', op: word };
  }

  /** Replaces the last two integers of `items` by a reference (after reading "R"). */
  private foldRef(items: PdfValue[]): void {
    const gen = items.pop();
    const num = items.pop();
    if (!Number.isSafeInteger(num) || !Number.isSafeInteger(gen) || (num as number) < 0 || (gen as number) < 0) throw pdfInvalid('bad-reference');
    items.push(Object.freeze({ type: 'ref', num: num as number, gen: gen as number }));
  }

  private readDict(depth: number, allowOperators: boolean): PdfDict {
    this.pos += 2;
    const items: PdfValue[] = [];
    for (;;) {
      this.skipSpace();
      if (this.pos >= this.end) throw pdfInvalid('unterminated-dict');
      if (this.buf[this.pos] === 0x3e && this.buf[this.pos + 1] === 0x3e) {
        this.pos += 2;
        break;
      }
      const v = this.readValue(depth + 1, allowOperators);
      if (isOp(v)) {
        if (v.op === 'R') { this.foldRef(items); continue; }
        throw pdfInvalid('keyword-in-dict');
      }
      items.push(v);
      if (items.length > 4096) throw pdfLimit('dict-size');
    }
    if (items.length % 2 !== 0) throw pdfInvalid('dict-missing-value');
    const map = new Map<string, PdfValue>();
    for (let i = 0; i < items.length; i += 2) {
      const k = items[i]!;
      if (!isName(k)) throw pdfInvalid('dict-key-not-name');
      map.set(k.name, items[i + 1]!);
    }
    return Object.freeze({ type: 'dict', map });
  }

  private readName(): PdfName {
    const b = this.buf;
    this.pos++;
    let out = '';
    while (this.pos < this.end && isRegular(b[this.pos]!)) {
      let c = b[this.pos]!;
      if (c === 0x23) {
        const hex = latin1(b, this.pos + 1, this.pos + 3);
        if (!/^[0-9a-fA-F]{2}$/.test(hex)) throw pdfInvalid('bad-name-escape');
        c = parseInt(hex, 16);
        this.pos += 3;
      } else this.pos++;
      out += String.fromCharCode(c);
      if (out.length > MAX_NAME_BYTES) throw pdfInvalid('name-too-long');
    }
    return Object.freeze({ type: 'name', name: out });
  }

  private readNumber(): number {
    const b = this.buf;
    const start = this.pos;
    this.pos++;
    while (this.pos < this.end && ((b[this.pos]! >= 0x30 && b[this.pos]! <= 0x39) || b[this.pos] === 0x2e)) this.pos++;
    const text = latin1(b, start, this.pos);
    if (text.length > 40 || !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) throw pdfInvalid('bad-number');
    const n = Number(text);
    if (!Number.isFinite(n) || Math.abs(n) > 1e12) throw pdfInvalid('bad-number');
    return n;
  }

  private readLiteralString(): PdfString {
    const b = this.buf;
    this.pos++;
    let depth = 1;
    let out = '';
    while (this.pos < this.end) {
      const c = b[this.pos++]!;
      if (c === 0x5c) {
        const n = b[this.pos++];
        if (n === undefined) break;
        const map: Record<number, string> = { 0x6e: '\n', 0x72: '\r', 0x74: '\t', 0x62: '\b', 0x66: '\f', 0x28: '(', 0x29: ')', 0x5c: '\\' };
        if (map[n] !== undefined) out += map[n];
        else if (n >= 0x30 && n <= 0x37) {
          let oct = String.fromCharCode(n);
          while (oct.length < 3 && b[this.pos]! >= 0x30 && b[this.pos]! <= 0x37) oct += String.fromCharCode(b[this.pos++]!);
          out += String.fromCharCode(parseInt(oct, 8) & 0xff);
        } else if (n === 0x0d) { if (b[this.pos] === 0x0a) this.pos++; } else if (n !== 0x0a) out += String.fromCharCode(n);
      } else if (c === 0x28) { depth++; out += '('; } else if (c === 0x29) {
        if (--depth === 0) return Object.freeze({ type: 'string', bytes: out });
        out += ')';
      } else out += String.fromCharCode(c);
      if (out.length > MAX_STRING_BYTES) throw pdfLimit('string');
    }
    throw pdfInvalid('unterminated-string');
  }

  private readHexString(): PdfString {
    const b = this.buf;
    this.pos++;
    let hex = '';
    while (this.pos < this.end && b[this.pos] !== 0x3e) {
      const c = b[this.pos++]!;
      if (WS.has(c)) continue;
      const ch = String.fromCharCode(c);
      if (!/[0-9a-fA-F]/.test(ch)) throw pdfInvalid('bad-hex-string');
      hex += ch;
      if (hex.length > MAX_STRING_BYTES * 2) throw pdfLimit('string');
    }
    if (this.pos >= this.end) throw pdfInvalid('unterminated-string');
    this.pos++;
    if (hex.length % 2 === 1) hex += '0';
    let out = '';
    for (let i = 0; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
    return Object.freeze({ type: 'string', bytes: out });
  }
}

export function isOp(v: PdfValue | PdfOperator): v is PdfOperator {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && (v as PdfOperator).type === 'op';
}

export function latin1(b: Uint8Array, start: number, end: number): string {
  const s0 = Math.max(0, start);
  const e0 = Math.min(end, b.length);
  return e0 <= s0 ? '' : Buffer.from(b.buffer, b.byteOffset + s0, e0 - s0).toString('latin1');
}
