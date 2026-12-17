// P1f section H measurement (CLOUD container, not a laptop): base64 of gray8 bitmaps up to the
// maximum permitted size. Compares the pre-P1f encoder, a chunked string variant, the adopted
// preallocated encoder and Node's Buffer (reference only: not used by runtime modules).
//   node --expose-gc tests/fixtures/recognition/perfBase64.ts
import { base64 } from '../../../src/recognition/index.ts';
import { base64Legacy } from './base64Legacy.ts';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** Chunked variant: encodes 48 KiB at a time into strings and joins them (evaluated, not adopted). */
function base64Chunked(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let s = 0; s < bytes.length; s += 49_152) {
    const end = Math.min(bytes.length, s + 49_152);
    const codes = new Array<string>(Math.ceil((end - s) / 3));
    let k = 0;
    for (let i = s; i < end; i += 3) {
      const a = bytes[i]!, b = bytes[i + 1], c = bytes[i + 2];
      codes[k++] = B64[a >> 2]! + B64[((a & 3) << 4) | ((b ?? 0) >> 4)]! + (b === undefined ? '=' : B64[((b & 15) << 2) | ((c ?? 0) >> 6)]!) + (c === undefined ? '=' : B64[c & 63]!);
    }
    parts.push(codes.join(''));
  }
  return parts.join('');
}
const gc = (globalThis as { gc?: () => void }).gc ?? (() => undefined);
let seed = 9;
const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed >>> 24; };
function measure(f: () => string): { ms: number; heapDeltaKB: number; externalDeltaKB: number } {
  let best = { ms: Infinity, heapDeltaKB: 0, externalDeltaKB: 0 };
  for (let r = 0; r < 3; r++) {
    gc(); const m0 = process.memoryUsage(); const t = performance.now();
    const out = f();
    const ms = performance.now() - t; const m1 = process.memoryUsage();
    if (out.length < 0) throw new Error('unreachable');
    if (ms < best.ms) best = { ms: Math.round(ms * 10) / 10, heapDeltaKB: Math.round((m1.heapUsed - m0.heapUsed) / 1024), externalDeltaKB: Math.round((m1.external + m1.arrayBuffers - m0.external - m0.arrayBuffers) / 1024) };
  }
  return best;
}
const rows: unknown[] = [];
for (const side of [256, 512, 1024, 2048]) {
  const img = Uint8Array.from({ length: side * side }, rnd);
  const ref = Buffer.from(img).toString('base64');
  const identical = base64(img) === ref && base64Legacy(img) === ref && base64Chunked(img) === ref;
  rows.push({ image: `${side}x${side}`, bytes: img.length, identical,
    legacy: measure(() => base64Legacy(img)), chunked: measure(() => base64Chunked(img)), p1f: measure(() => base64(img)),
    bufferReferenceOnly: measure(() => Buffer.from(img.buffer, img.byteOffset, img.byteLength).toString('base64')) });
}
console.log(JSON.stringify({ environment: 'cloud container (NOT a laptop measurement)', node: process.version, rows }, null, 1));
